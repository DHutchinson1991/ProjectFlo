#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:migrate:apply` — Agent 3 only. Applies authorised pending migrations to the shared
 * development database. Needs the migrator credential from the DPAPI store; the app credential
 * that feature agents use cannot run DDL or write _prisma_migrations.
 *
 *   pnpm db:migrate:apply                                  dry run: checks 1–5, prints pending SQL, changes nothing
 *   pnpm db:migrate:apply --approve <name>[,<name>...]     full procedure
 *   options: --database projectflo_rehearsal (rehearse), --skip-generate
 *
 *  1 target identity   2 fresh connection   3 history   4 drift   5 pending SQL
 *  6 verified pre-migration backup   7 no other migration running   8 apply only the approved set
 *  9 verify history, drift and schema.prisma   10 grants   11 Prisma Client   12 API check + record
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
    DEV_MARKER,
    OPS_DIR,
    ROLES,
    ROOT,
    compareMigrationHistory,
    currentTarget,
    freshClient,
    migrationFolders,
    nativeConfig,
    nativeUrl,
    readMigrationRows,
    sha256File,
    verifyIdentity,
} = require('./lib');
const { driftCheck, prisma, schemaFileDiff } = require('./prisma-cli');
const { applyGrants } = require('./provision');
const { copyOffsite, takeBackup, verifyRestore } = require('./backup');

const PRISMA_ADVISORY_LOCK = 72707369;
const TARGETS = { projectflo_dev: DEV_MARKER, projectflo_rehearsal: 'projectflo:rehearsal' };
const LOCK_FILE = path.join(OPS_DIR, 'ops', 'migrate.lock');
const LOG_FILE = path.join(OPS_DIR, 'ops', 'migration-log.jsonl');

function arg(name) {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : null;
}

function step(n, text) {
    console.log(`[${n}] ${text}`);
}

function stop(message) {
    console.error(`MIGRATE_APPLY_STOPPED ${message}`);
    process.exit(1);
}

function acquireFileLock() {
    fs.mkdirSync(path.dirname(LOCK_FILE), { recursive: true });
    try {
        fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: 'wx' });
    } catch {
        const held = fs.readFileSync(LOCK_FILE, 'utf8');
        let alive = false;
        try {
            process.kill(JSON.parse(held).pid, 0);
            alive = true;
        } catch {
            // holder is gone
        }
        if (alive) stop(`another migration is running (${held})`);
        fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    }
    process.on('exit', () => fs.rmSync(LOCK_FILE, { force: true }));
}

async function main() {
    const database = arg('--database') || 'projectflo_dev';
    if (!TARGETS[database]) stop(`--database must be one of ${Object.keys(TARGETS).join(', ')}`);
    const approved = (arg('--approve') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const dryRun = approved.length === 0;

    const appTarget = currentTarget();
    if (database === 'projectflo_dev' && appTarget.kind !== 'native-dev') {
        stop(`the app's DATABASE_URL is ${appTarget.kind} (${appTarget.reason}). Migrations are applied to projectflo_dev only after the PostgreSQL 17 cutover.`);
    }

    step(1, `target ${database} on 127.0.0.1:5432`);
    let owner;
    try {
        owner = nativeConfig(database, ROLES.owner);
    } catch (error) {
        stop(`${error.message} Only Agent 3 holds the migrator credential; feature agents request migrations in docs/progress.md.`);
    }
    const client = await freshClient(owner);
    let history;
    try {
        const id = await verifyIdentity(client, { database, marker: TARGETS[database] });
        step(2, `fresh connection ok: ${id.db} as ${id.usr}, PostgreSQL ${id.ver}, marker ${id.marker}`);
        history = compareMigrationHistory(migrationFolders(), await readMigrationRows(client));
    } finally {
        await client.end();
    }
    if (!history.ok) stop(`[3] migration history problem: ${JSON.stringify({ checksumMismatch: history.checksumMismatch, failed: history.failed, unknownApplied: history.unknownApplied })}`);
    step(3, `history ok: ${history.applied.length} applied, ${history.pending.length} pending`);

    const ownerUrl = nativeUrl(database, ROLES.owner);
    const drift = driftCheck(ownerUrl, history.applied);
    if (drift.drift !== false) stop(`[4] ${drift.detail}${drift.sql ? `\n${drift.sql}` : ''}`);
    step(4, 'no drift: the database equals its applied migrations');

    if (!history.pending.length) {
        console.log('Nothing pending. MIGRATE_APPLY_NOTHING_TO_DO');
        return;
    }
    const folders = new Map(migrationFolders().map((f) => [f.name, f]));
    for (const name of history.pending) {
        const f = folders.get(name);
        const sql = fs.readFileSync(f.file, 'utf8');
        const destructive = sql.match(/^\s*(DROP\s+(TABLE|COLUMN|TYPE)|ALTER\s+TABLE\s+\S+\s+DROP|TRUNCATE|DELETE\s+FROM)[^\n]*/gim) || [];
        step(5, `pending ${name}  sha256 ${sha256File(f.file).slice(0, 16)}…  ${sql.split('\n').length} lines${destructive.length ? `  DESTRUCTIVE: ${destructive.map((d) => d.trim()).join(' | ')}` : ''}`);
        if (process.argv.includes('--show-sql') || dryRun) console.log(sql.replace(/^/gm, '      '));
        if (destructive.length && !process.argv.includes('--allow-destructive')) stop(`${name} contains destructive statements; needs explicit user approval and --allow-destructive`);
    }
    if (dryRun) {
        console.log(`Dry run only. To apply: pnpm db:migrate:apply${database !== 'projectflo_dev' ? ` --database ${database}` : ''} --approve ${history.pending.join(',')}`);
        return;
    }
    const unexpected = history.pending.filter((n) => !approved.includes(n));
    const unknown = approved.filter((n) => !history.pending.includes(n));
    if (unexpected.length || unknown.length) {
        stop(`the approved list must equal the pending set. Not approved: ${unexpected.join(', ') || 'none'}; approved but not pending: ${unknown.join(', ') || 'none'}`);
    }

    acquireFileLock();
    const backup = await takeBackup({ database, kind: 'premigration' });
    copyOffsite(backup);
    const verification = await verifyRestore(backup.dumpFile, backup.manifest);
    if (!verification.pass) stop(`[6] pre-migration backup did not restore cleanly: ${JSON.stringify(verification.comparison.rows)}`);
    backup.manifest.verification = { ...verification, checkedAt: new Date().toISOString() };
    fs.writeFileSync(backup.manifestFile, JSON.stringify(backup.manifest, null, 2));
    step(6, `verified pre-migration backup ${backup.dumpFile}`);

    const lockCheck = await freshClient(owner);
    try {
        const held = (await lockCheck.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = $1 AND granted", [PRISMA_ADVISORY_LOCK])).rows[0].n;
        if (held) stop('[7] another Prisma migration holds the migration lock');
    } finally {
        await lockCheck.end();
    }
    step(7, 'no other migration running');

    const deploy = prisma(['migrate', 'deploy'], { env: { DATABASE_URL: ownerUrl } });
    console.log(deploy.stdout.trim().split('\n').filter((l) => /migration|Applying|applied|Error/i.test(l)).map((l) => `      ${l.trim()}`).join('\n'));
    if (deploy.status !== 0) stop(`[8] prisma migrate deploy failed: ${deploy.stderr.trim().split('\n').slice(-4).join(' | ')}. Restore point: ${backup.dumpFile}`);
    step(8, `applied ${approved.join(', ')}`);

    const after = await freshClient(owner);
    let afterHistory;
    try {
        afterHistory = compareMigrationHistory(migrationFolders(), await readMigrationRows(after));
        await applyGrants(after);
    } finally {
        await after.end();
    }
    const afterDrift = driftCheck(ownerUrl, afterHistory.applied);
    const schemaDiff = schemaFileDiff(ownerUrl);
    if (!afterHistory.ok || afterHistory.pending.length || afterDrift.drift !== false) {
        stop(`[9] post-check failed: pending ${afterHistory.pending.join(', ') || 'none'}, drift ${afterDrift.detail}. Restore point: ${backup.dumpFile}`);
    }
    step(9, `verified: ${afterHistory.applied.length} applied, 0 pending, no drift; schema.prisma ${schemaDiff.differs ? 'has edits not yet in a migration (not applied)' : 'matches the database'}`);
    step(10, 'grants re-applied for projectflo_app');

    if (!process.argv.includes('--skip-generate')) {
        const gen = spawnSync(process.execPath, [path.join(__dirname, 'generate.js')], { cwd: ROOT, stdio: 'inherit', windowsHide: true });
        if (gen.status !== 0) console.log('[11] WARNING: Prisma Client generation failed; run `pnpm db:generate`.');
        else step(11, 'Prisma Client generated');
    }

    let api = 'not checked (not the app database)';
    if (database === 'projectflo_dev') {
        try {
            const res = await fetch('http://127.0.0.1:3002/api/health', { signal: AbortSignal.timeout(5000) });
            api = `/api/health ${res.status}`;
        } catch {
            api = 'API not running';
        }
    }
    step(12, `API: ${api}`);
    const entry = { at: new Date().toISOString(), database, applied: approved, backup: backup.dumpFile, schemaPrismaDiffers: schemaDiff.differs, api };
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, `${JSON.stringify(entry)}\n`);
    console.log(`MIGRATE_APPLY_OK ${approved.join(', ')} on ${database}. Record it in docs/progress.md; restart the API (\`pnpm dev:stop\`, \`pnpm dev\`) so it loads the new client.`);
}

main().catch((error) => {
    console.error(`MIGRATE_APPLY_ERROR ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
    process.exit(1);
});
