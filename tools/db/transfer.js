#!/usr/bin/env node
'use strict';

/**
 * PGlite (prisma dev) → native PostgreSQL 17 transfer, from a verified cold copy. Agent 3 only.
 *
 *   node tools/db/transfer.js <coldCopyDir> <projectflo_rehearsal|projectflo_dev> [--replace]
 *
 * 1. Serve a scratch copy of <coldCopyDir> with prisma dev on 51243–51245 (never :51214).
 * 2. Schema: pg_dump --schema-only of public, minus prisma dev's WAL-capture triggers; pg_restore
 *    as projectflo_migrator. (pg_dump of data is unsafe on PGlite: its read-only snapshot makes
 *    prisma dev exit.)
 * 3. Data: per table, every value as canonical text (`json_agg` of `col::text`), cast back with the
 *    column's exact type, in one transaction with triggers off; sequences copied value for value.
 * 4. Compare: tables, per-table row fingerprints, catalog, migration rows, key records; foreign key
 *    orphans; sequences ahead of max(id); no extra objects. Prints TRANSFER_PASS or TRANSFER_FAIL.
 * projectflo_dev must be empty; --replace is accepted only for projectflo_rehearsal.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { BACKEND_DIR, ROLES, ROOT, freshClient, nativeConfig, quoteIdent, rootEnv, runPgTool, verifyIdentity, writeJson } = require('./lib');
const { applyGrants } = require('./provision');
const { compareMeasurements, measure, nonPublicObjects, orphanForeignKeys, sequencePositions } = require('./integrity');

const SERVE = { name: 'projectflo-transfer', port: 51243, dbPort: 51244, shadowPort: 51245 };
const MARKERS = { projectflo_rehearsal: 'projectflo:rehearsal', projectflo_dev: 'projectflo:local-development' };
const PRISMA_DATA = path.join(process.env.LOCALAPPDATA || '', 'prisma-dev-nodejs', 'Data');

function log(line) {
    console.log(`${new Date().toISOString()} ${line}`);
}

function tcpOpen(port) {
    return new Promise((resolve) => {
        const s = net.connect({ port, host: '127.0.0.1' });
        const done = (ok) => {
            s.destroy();
            resolve(ok);
        };
        s.setTimeout(1500, () => done(false));
        s.once('connect', () => done(true));
        s.once('error', () => done(false));
    });
}

function sourceConfig() {
    return { host: '127.0.0.1', port: SERVE.dbPort, user: 'postgres', password: 'postgres', database: 'template1', ssl: false, connectionTimeoutMillis: 10000 };
}

async function serveCopy(coldCopyDir) {
    if (!fs.existsSync(path.join(coldCopyDir, '.pglite'))) throw new Error(`${coldCopyDir} is not a prisma dev data directory (no .pglite)`);
    for (const port of [SERVE.port, SERVE.dbPort, SERVE.shadowPort]) if (await tcpOpen(port)) throw new Error(`port ${port} is busy`);
    const scratch = path.join(PRISMA_DATA, SERVE.name);
    fs.rmSync(scratch, { recursive: true, force: true });
    fs.rmSync(path.join(PRISMA_DATA, 'durable-streams', SERVE.name), { recursive: true, force: true });
    fs.cpSync(coldCopyDir, scratch, { recursive: true });
    for (const stale of ['server.json', path.join('.pglite', 'postmaster.pid')]) fs.rmSync(path.join(scratch, stale), { force: true });
    const node = rootEnv().PROJECTFLO_PRISMA_DEV_NODE || process.execPath;
    const child = spawn(node, [path.join(BACKEND_DIR, 'node_modules', 'prisma', 'build', 'index.js'), 'dev', '@0.16.28', '--name', SERVE.name, '--port', String(SERVE.port), '--db-port', String(SERVE.dbPort), '--shadow-db-port', String(SERVE.shadowPort)], {
        cwd: BACKEND_DIR,
        env: { ...process.env, DS_LOCAL_BACKLOG_MAX_BYTES: String(64 * 1024 * 1024) },
        stdio: ['ignore', 'ignore', 'ignore'],
        windowsHide: true,
    });
    const started = Date.now();
    while (Date.now() - started < 120000) {
        if (child.exitCode !== null) throw new Error(`prisma dev for the copy exited with ${child.exitCode}`);
        if (await tcpOpen(SERVE.dbPort)) {
            try {
                const c = await freshClient(sourceConfig());
                await c.query('SELECT 1');
                await c.end();
                log(`serving the cold copy on :${SERVE.dbPort} (pid ${child.pid})`);
                return { child, scratch };
            } catch {
                // not ready yet
            }
        }
        await new Promise((r) => setTimeout(r, 1500));
    }
    child.kill();
    throw new Error('the copy did not start serving within 120 s');
}

function stopServing(served) {
    if (!served) return;
    try {
        process.kill(served.child.pid);
    } catch {
        // already gone
    }
}

async function prepareTarget(target, replace) {
    const owner = await freshClient(nativeConfig(target, ROLES.owner));
    try {
        await verifyIdentity(owner, { database: target, marker: MARKERS[target] });
        const tables = (await owner.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
        if (tables > 0 && !(replace && target === 'projectflo_rehearsal')) throw new Error(`${target} already has ${tables} tables${target === 'projectflo_dev' ? '; the cutover target must be empty' : '; pass --replace'}`);
        if (tables > 0) {
            await owner.query('DROP SCHEMA public CASCADE');
            await owner.query('CREATE SCHEMA public AUTHORIZATION pg_database_owner');
            await owner.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
            log(`emptied ${target}`);
        }
    } finally {
        await owner.end();
    }
}

async function restoreSchema(target, work) {
    const reset = await freshClient(sourceConfig());
    await reset.query('DEALLOCATE ALL');
    await reset.query('RESET ALL');
    await reset.end();
    const dump = path.join(work, 'schema.dump');
    const d = runPgTool('pg_dump', ['-h', '127.0.0.1', '-p', String(SERVE.dbPort), '-U', 'postgres', '-d', 'template1', '-n', 'public', '--schema-only', '-Fc', '-f', dump], { password: 'postgres', timeoutMs: 120000 });
    if (d.status !== 0) throw new Error(`pg_dump --schema-only failed: ${(d.stderr || d.error?.message || '').trim().split('\n')[0]}`);
    const l = runPgTool('pg_restore', ['-l', dump]);
    const excluded = { triggers: 0, schemaEntries: 0 };
    const kept = l.stdout.split(/\r?\n/).filter((line) => {
        if (/\bTRIGGER\b.*prisma_dev_wal/.test(line)) return (excluded.triggers += 1) && false;
        if (/ SCHEMA - public | COMMENT - SCHEMA public /.test(line)) return (excluded.schemaEntries += 1) && false;
        return true;
    });
    const list = path.join(work, 'schema.list');
    fs.writeFileSync(list, kept.join('\n'));
    const owner = nativeConfig(target, ROLES.owner);
    const r = runPgTool('pg_restore', ['-h', '127.0.0.1', '-p', '5432', '-U', ROLES.owner, '-d', target, '--no-owner', `--role=${ROLES.owner}`, '--exit-on-error', '--single-transaction', '-L', list, dump], { password: owner.password, timeoutMs: 300000 });
    if (r.status !== 0) throw new Error(`pg_restore failed: ${(r.stderr || '').trim().split('\n').slice(0, 3).join(' | ')}`);
    log(`schema restored as ${ROLES.owner}; excluded ${excluded.triggers} prisma_dev_wal triggers and ${excluded.schemaEntries} public-schema entries`);
}

async function copyData(target) {
    const source = await freshClient(sourceConfig());
    const loader = await freshClient(nativeConfig(target, 'postgres'));
    let rows = 0;
    try {
        await source.query('SET search_path TO public');
        const tables = (await source.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).rows.map((r) => r.table_name);
        await loader.query('BEGIN');
        await loader.query('SET LOCAL session_replication_role = replica');
        for (const table of tables) {
            const q = quoteIdent(table);
            // Every value travels as its canonical text form and is cast back with the column's exact
            // type, so a jsonb 'null' stays distinct from SQL NULL (json_populate_recordset merges them).
            const cols = (await loader.query(
                `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type FROM pg_attribute a
                 WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum`,
                [`public.${q}`],
            )).rows;
            const textList = cols.map((c) => `${quoteIdent(c.name)}::text`).join(', ');
            const { n, data } = (await source.query(`SELECT count(*)::int AS n, coalesce(json_agg(ARRAY[${textList}]), '[]'::json)::text AS data FROM public.${q}`)).rows[0];
            if (!n) continue;
            const castList = cols.map((c, i) => `(r->>${i})::${c.type}`).join(', ');
            const inserted = await loader.query(`INSERT INTO public.${q} (${cols.map((c) => quoteIdent(c.name)).join(', ')}) SELECT ${castList} FROM json_array_elements($1::json) r`, [data]);
            if (inserted.rowCount !== n) throw new Error(`${table}: inserted ${inserted.rowCount} of ${n}`);
            rows += n;
        }
        const sequences = (await source.query("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' ORDER BY 1")).rows;
        for (const { sequencename } of sequences) {
            const s = (await source.query(`SELECT last_value::text AS v, is_called FROM public.${quoteIdent(sequencename)}`)).rows[0];
            await loader.query('SELECT setval($1::regclass, $2::bigint, $3)', [`public.${quoteIdent(sequencename)}`, s.v, s.is_called]);
        }
        await loader.query('COMMIT');
        log(`data copied: ${tables.length} tables, ${rows} rows, ${sequences.length} sequences`);
    } catch (error) {
        await loader.query('ROLLBACK').catch(() => {});
        throw error;
    } finally {
        await source.end().catch(() => {});
        await loader.end().catch(() => {});
    }
}

async function compare(target) {
    const source = await freshClient(sourceConfig());
    const dest = await freshClient(nativeConfig(target, ROLES.owner));
    try {
        await source.query('SET search_path TO public');
        const expected = await measure(source);
        const actual = await measure(dest);
        const comparison = compareMeasurements(expected, actual);
        const fks = await orphanForeignKeys(dest);
        const seqs = await sequencePositions(dest);
        const extras = await nonPublicObjects(dest);
        const pass = comparison.pass && !fks.orphans.length && !seqs.behind.length && !extras.length;
        return { pass, comparison, foreignKeys: { checked: fks.checked, orphans: fks.orphans }, sequences: { checked: seqs.checked, behind: seqs.behind }, targetExtras: extras };
    } finally {
        await source.end();
        await dest.end();
    }
}

async function main() {
    const [coldCopyDir, target] = process.argv.slice(2);
    const replace = process.argv.includes('--replace');
    if (!coldCopyDir || !MARKERS[target]) {
        console.error('usage: node tools/db/transfer.js <coldCopyDir> <projectflo_rehearsal|projectflo_dev> [--replace]');
        process.exit(2);
    }
    await prepareTarget(target, replace);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-transfer-'));
    let served;
    try {
        served = await serveCopy(path.resolve(coldCopyDir));
        await restoreSchema(target, work);
        await copyData(target);
        const grants = await freshClient(nativeConfig(target, ROLES.owner));
        await applyGrants(grants);
        await grants.end();
        const report = await compare(target);
        const file = path.join(ROOT, '.local', 'transfer-reports', `${target}-${Date.now()}.json`);
        writeJson(file, { coldCopyDir, target, at: new Date().toISOString(), ...report });
        const c = report.comparison;
        log(`tables ${c.tables.actual}/${c.tables.expected}, rows ${c.rows.actual}/${c.rows.expected} (${c.rows.tablesMismatched} tables mismatched), catalog differences ${Object.values(c.catalog).reduce((n, x) => n + x.differences, 0)}, migrations ${c.migrations.actual} identical=${c.migrations.identical}, key records mismatched ${c.keyRecords.mismatched.length}, FK ${report.foreignKeys.checked} checked / ${report.foreignKeys.orphans.length} orphaned, sequences behind ${report.sequences.behind.length}, extras ${report.targetExtras.length}`);
        log(`report ${file}`);
        console.log(report.pass ? 'TRANSFER_PASS' : 'TRANSFER_FAIL');
        process.exitCode = report.pass ? 0 : 1;
    } finally {
        stopServing(served);
        await new Promise((r) => setTimeout(r, 2000));
        fs.rmSync(work, { recursive: true, force: true });
        if (served) {
            fs.rmSync(served.scratch, { recursive: true, force: true });
            fs.rmSync(path.join(PRISMA_DATA, 'durable-streams', SERVE.name), { recursive: true, force: true });
        }
    }
}

main().catch((error) => {
    console.error(`TRANSFER_ERROR ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
    process.exit(1);
});
