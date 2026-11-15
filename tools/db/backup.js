#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:backup` — native PostgreSQL custom-format backup with a verified restore.
 *
 *   node tools/db/backup.js [--kind manual|daily|premigration|cutover] [--database projectflo_dev] [--no-verify]
 *   node tools/db/backup.js --verify-latest            restore-check the newest dump again
 *
 * 1. One REPEATABLE READ snapshot: the manifest (row counts, fingerprints, catalog, migrations,
 *    key records) and `pg_dump --snapshot` see exactly the same data.
 * 2. Dump + manifest to E:\ProjectFloBackups\postgres\<kind>, SHA-256 recorded.
 * 3. Copy to M:\ProjectFloBackups\postgres\<kind> (separate physical disk), hash re-checked.
 * 4. Restore into projectflo_restore_check and compare with the manifest, foreign keys and sequences.
 * 5. Only a verified backup counts; retention prunes older files only after that.
 * Never touches the source database beyond reading it. Credentials stay in the child environment.
 */

const fs = require('fs');
const path = require('path');
const {
    DEV_MARKER,
    OFFSITE_DIR,
    OPS_DIR,
    ROLES,
    freshClient,
    nativeConfig,
    readJson,
    runPgTool,
    sha256File,
    stamp,
    verifyIdentity,
    writeJson,
} = require('./lib');
const { compareMeasurements, measure, orphanForeignKeys, sequencePositions } = require('./integrity');

const BACKUP_ROOT = path.join(OPS_DIR, 'postgres');
const OFFSITE_ROOT = path.join(OFFSITE_DIR, 'postgres');
const RESTORE_DB = 'projectflo_restore_check';
const SOURCES = { projectflo_dev: DEV_MARKER, projectflo_rehearsal: 'projectflo:rehearsal' };
// `cutover` has no retention rule: the first native backup is never pruned automatically.
const KINDS = ['manual', 'daily', 'premigration', 'cutover'];
const RETENTION = {
    daily: { keepNewest: 14, keepWeekly: 8, keepMonthly: 6 },
    manual: { keepNewest: 10 },
    premigration: { keepDays: 30, keepNewest: 3 },
};

function arg(name, fallback) {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : fallback;
}

function log(line) {
    console.log(`${new Date().toISOString()} ${line}`);
}

function appendLog(entry) {
    fs.mkdirSync(BACKUP_ROOT, { recursive: true });
    fs.appendFileSync(path.join(BACKUP_ROOT, 'backup-log.jsonl'), `${JSON.stringify(entry)}\n`);
}

async function takeBackup({ database, kind }) {
    const dir = path.join(BACKUP_ROOT, kind);
    fs.mkdirSync(dir, { recursive: true });
    const base = `${database}-${stamp()}`;
    const dumpFile = path.join(dir, `${base}.dump`);
    const owner = nativeConfig(database, ROLES.owner);

    const client = await freshClient(owner);
    let manifest;
    try {
        await verifyIdentity(client, { database, marker: SOURCES[database] });
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const snapshot = (await client.query('SELECT pg_export_snapshot() AS s')).rows[0].s;
        const dump = runPgTool('pg_dump', ['-h', '127.0.0.1', '-p', '5432', '-U', ROLES.owner, '-d', database, '-Fc', '--snapshot', snapshot, '-f', dumpFile], { password: owner.password });
        if (dump.status !== 0) throw new Error(`pg_dump exit ${dump.status}: ${(dump.stderr || dump.error?.message || '').trim().split('\n')[0]}`);
        const measured = await measure(client);
        const server = (await client.query("SELECT current_setting('server_version') AS v")).rows[0].v;
        await client.query('COMMIT');
        manifest = {
            format: 'projectflo-backup/1',
            database,
            kind,
            createdAt: new Date().toISOString(),
            serverVersion: server,
            dump: path.basename(dumpFile),
            bytes: fs.statSync(dumpFile).size,
            sha256: sha256File(dumpFile),
            measure: measured,
        };
    } finally {
        await client.end().catch(() => {});
    }
    const manifestFile = path.join(dir, `${base}.manifest.json`);
    writeJson(manifestFile, manifest);
    log(`dump ${path.basename(dumpFile)} ${(manifest.bytes / 1024 / 1024).toFixed(1)} MB, ${manifest.measure.tables.length} tables, ${manifest.measure.totalRows} rows, ${manifest.measure.migrations.length} migrations`);
    return { dumpFile, manifestFile, manifest };
}

function copyOffsite({ dumpFile, manifestFile, manifest }) {
    const dir = path.join(OFFSITE_ROOT, manifest.kind);
    fs.mkdirSync(dir, { recursive: true });
    const dumpCopy = path.join(dir, path.basename(dumpFile));
    fs.copyFileSync(dumpFile, dumpCopy);
    fs.copyFileSync(manifestFile, path.join(dir, path.basename(manifestFile)));
    const ok = sha256File(dumpCopy) === manifest.sha256;
    if (!ok) throw new Error(`offsite copy hash mismatch: ${dumpCopy}`);
    log(`copied to ${dir} (hash verified)`);
    return dumpCopy;
}

async function emptyRestoreTarget(client) {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public AUTHORIZATION pg_database_owner');
    await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
}

/** Restores a dump into projectflo_restore_check and compares it with its manifest. */
async function verifyRestore(dumpFile, manifest) {
    if (sha256File(dumpFile) !== manifest.sha256) throw new Error(`dump hash differs from manifest: ${dumpFile}`);
    const owner = nativeConfig(RESTORE_DB, ROLES.owner);
    const admin = await freshClient(owner);
    try {
        await verifyIdentity(admin, { database: RESTORE_DB, marker: 'projectflo:restore-check' });
        await emptyRestoreTarget(admin);
    } finally {
        await admin.end();
    }

    const listed = runPgTool('pg_restore', ['-l', dumpFile]);
    if (listed.status !== 0) throw new Error(`pg_restore -l failed: ${listed.stderr}`);
    const toc = listed.stdout.split(/\r?\n/).filter((line) => !/ SCHEMA - public | COMMENT - SCHEMA public /.test(line));
    const listFile = `${dumpFile}.restore.list`;
    fs.writeFileSync(listFile, toc.join('\n'));
    try {
        const restore = runPgTool(
            'pg_restore',
            ['-h', '127.0.0.1', '-p', '5432', '-U', ROLES.owner, '-d', RESTORE_DB, '--no-owner', `--role=${ROLES.owner}`, '--exit-on-error', '--single-transaction', '-L', listFile, dumpFile],
            { password: owner.password },
        );
        if (restore.status !== 0) throw new Error(`pg_restore exit ${restore.status}: ${(restore.stderr || '').trim().split('\n').slice(0, 3).join(' | ')}`);
    } finally {
        fs.rmSync(listFile, { force: true });
    }

    const check = await freshClient(owner);
    try {
        const restored = await measure(check);
        const comparison = compareMeasurements(manifest.measure, restored);
        const fks = await orphanForeignKeys(check);
        const seqs = await sequencePositions(check);
        const pass = comparison.pass && !fks.orphans.length && !seqs.behind.length;
        await emptyRestoreTarget(check);
        return { pass, comparison, foreignKeys: { checked: fks.checked, orphans: fks.orphans.length }, sequences: { checked: seqs.checked, behind: seqs.behind.length } };
    } finally {
        await check.end();
    }
}

/** Pure: which backup bases to delete for one kind. `entries` = [{ base, createdAt, verified }]. */
function selectForDeletion(kind, entries, now = new Date()) {
    const rule = RETENTION[kind];
    const verified = entries.filter((e) => e.verified).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!rule || !verified.length) return [];
    const keep = new Set(verified.slice(0, rule.keepNewest || 0).map((e) => e.base));
    keep.add(verified[0].base);
    if (rule.keepWeekly || rule.keepMonthly) {
        const weeks = new Map();
        const months = new Map();
        for (const e of verified) {
            const d = new Date(e.createdAt);
            const week = `${d.getUTCFullYear()}-${Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / (7 * 86400000))}`;
            const month = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
            if (!weeks.has(week)) weeks.set(week, e.base);
            if (!months.has(month)) months.set(month, e.base);
        }
        [...weeks.values()].slice(0, rule.keepWeekly || 0).forEach((b) => keep.add(b));
        [...months.values()].slice(0, rule.keepMonthly || 0).forEach((b) => keep.add(b));
    }
    if (rule.keepDays) {
        const cutoff = now.getTime() - rule.keepDays * 86400000;
        verified.filter((e) => new Date(e.createdAt).getTime() >= cutoff).forEach((e) => keep.add(e.base));
    }
    // Unverified backups are never counted, and are removed once a newer verified one exists.
    return entries.filter((e) => !keep.has(e.base) && (e.verified || e.createdAt < verified[0].createdAt)).map((e) => e.base);
}

function pruneDir(dir, kind) {
    if (!fs.existsSync(dir)) return [];
    const entries = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.manifest.json'))
        .map((f) => {
            const m = readJson(path.join(dir, f)) || {};
            return { base: f.replace(/\.manifest\.json$/, ''), createdAt: m.createdAt || '', verified: Boolean(m.verification?.pass) };
        });
    const doomed = selectForDeletion(kind, entries);
    for (const base of doomed) {
        for (const suffix of ['.dump', '.manifest.json']) fs.rmSync(path.join(dir, `${base}${suffix}`), { force: true });
    }
    return doomed;
}

function latestManifest() {
    const all = [];
    for (const kind of KINDS) {
        const dir = path.join(BACKUP_ROOT, kind);
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.manifest.json'))) {
            const m = readJson(path.join(dir, f));
            if (m) all.push({ file: path.join(dir, f), manifest: m });
        }
    }
    return all.sort((a, b) => b.manifest.createdAt.localeCompare(a.manifest.createdAt))[0] || null;
}

async function main() {
    if (process.argv.includes('--verify-latest')) {
        const latest = latestManifest();
        if (!latest) throw new Error('no backups found');
        const dumpFile = path.join(path.dirname(latest.file), latest.manifest.dump);
        const verification = await verifyRestore(dumpFile, latest.manifest);
        writeJson(path.join(BACKUP_ROOT, 'last-restore-check.json'), { checkedAt: new Date().toISOString(), dump: latest.manifest.dump, ...verification });
        log(`restore check ${verification.pass ? 'PASS' : 'FAIL'} ${latest.manifest.dump}`);
        process.exit(verification.pass ? 0 : 1);
    }

    const kind = arg('--kind', 'manual');
    // Until the cutover the shared data lives in PGlite, which pg_dump cannot read safely; the
    // scheduled job exercises the full pipeline on the rehearsal copy of that data instead.
    const native = require('./lib').currentTarget().kind === 'native-dev';
    const scheduledSource = native ? 'projectflo_dev' : 'projectflo_rehearsal';
    const database = arg('--database', process.argv.includes('--scheduled') ? scheduledSource : 'projectflo_dev');
    if (!native && !process.argv.includes('--database') && !process.argv.includes('--scheduled')) {
        throw new Error('the shared data is still in PGlite, so projectflo_dev is not live yet; backups of it start at the cutover. Pass --database projectflo_rehearsal to exercise the pipeline.');
    }
    if (!KINDS.includes(kind)) throw new Error(`--kind must be one of ${KINDS.join(', ')}`);
    if (!SOURCES[database]) throw new Error(`--database must be one of ${Object.keys(SOURCES).join(', ')}`);

    const started = new Date();
    const taken = await takeBackup({ database, kind });
    const offsite = copyOffsite(taken);
    let verification = null;
    if (!process.argv.includes('--no-verify')) {
        verification = await verifyRestore(taken.dumpFile, taken.manifest);
        log(`restore check ${verification.pass ? 'PASS' : 'FAIL'}: rows ${verification.comparison.rows.actual}/${verification.comparison.rows.expected}, tables mismatched ${verification.comparison.rows.tablesMismatched}, migrations identical ${verification.comparison.migrations.identical}, key records mismatched ${verification.comparison.keyRecords.mismatched.length}, FK orphans ${verification.foreignKeys.orphans}, sequences behind ${verification.sequences.behind}`);
        taken.manifest.verification = { ...verification, checkedAt: new Date().toISOString() };
        writeJson(taken.manifestFile, taken.manifest);
        writeJson(path.join(path.dirname(offsite), path.basename(taken.manifestFile)), taken.manifest);
    }
    const pass = Boolean(verification?.pass);
    const pruned = pass ? [...pruneDir(path.join(BACKUP_ROOT, kind), kind), ...pruneDir(path.join(OFFSITE_ROOT, kind), kind)] : [];
    const summary = {
        finishedAt: new Date().toISOString(),
        startedAt: started.toISOString(),
        database,
        kind,
        dump: taken.dumpFile,
        offsite,
        bytes: taken.manifest.bytes,
        rows: taken.manifest.measure.totalRows,
        tables: taken.manifest.measure.tables.length,
        migrations: taken.manifest.measure.migrations.length,
        verified: pass,
        pruned: pruned.length,
    };
    writeJson(path.join(BACKUP_ROOT, 'last-backup.json'), summary);
    if (pass) writeJson(path.join(BACKUP_ROOT, 'last-restore-check.json'), { checkedAt: new Date().toISOString(), dump: taken.manifest.dump, ...verification });
    appendLog(summary);
    console.log(pass ? `BACKUP_OK ${taken.dumpFile}` : verification ? 'BACKUP_UNVERIFIED (restore check failed)' : `BACKUP_WRITTEN_UNVERIFIED ${taken.dumpFile}`);
    process.exit(pass || !verification ? 0 : 1);
}

module.exports = { RETENTION, selectForDeletion, verifyRestore, takeBackup, copyOffsite, BACKUP_ROOT };

if (require.main === module) {
    main().catch((error) => {
        const message = String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]');
        appendLog({ finishedAt: new Date().toISOString(), error: message });
        console.error(`BACKUP_FAILED ${message}`);
        process.exit(1);
    });
}
