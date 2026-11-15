#!/usr/bin/env node
'use strict';

/**
 * PGlite (prisma dev) → native PostgreSQL 17 cutover of the shared development database. Agent 3 only.
 *
 *   node tools/db/cutover.js preflight            read-only readiness checks
 *   node tools/db/cutover.js run --approve-cutover
 *   node tools/db/cutover.js status
 *   node tools/db/cutover.js go --confirm          record the go decision; ends config rollback
 *   node tools/db/cutover.js rollback-config       only before go, only if native has no new writes
 *
 * run: preflight → stop app servers (PostgreSQL untouched) → measure live PGlite → stop PGlite →
 * cold copy to E: and M: with SHA256SUMS → transfer.js into projectflo_dev → compare with the live
 * measurement → verified `cutover` backup → save packages/backend/.env as .env.pglite-rollback-<stamp>
 * → write native DATABASE_URL / SHADOW_DATABASE_URL (app role) → db:check.
 * Until the config is written, a failure leaves the checkout on PGlite and empties projectflo_dev,
 * which nothing has used yet. The PGlite data directory is never modified or deleted.
 *
 * After writes land on native, switching back to PGlite would lose them, so rollback-config refuses
 * once any table other than auth_sessions differs from the transferred state. Recovery after that is
 * roll-forward: native backups and restore (docs/database-operations.md).
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');
const lib = require('./lib');
const { compareMeasurements, measure } = require('./integrity');

const { BACKEND_ENV, OFFSITE_DIR, OPS_DIR, ROLES, ROOT, clientConfigFromUrl, compareMigrationHistory, currentTarget, freshClient, migrationFolders, nativeConfig, nativeUrl, readJson, readMigrationRows, readSecret, serviceStatus, sha256File, stamp, verifyIdentity, writeJson } = lib;

const STATE_FILE = path.join(OPS_DIR, 'ops', 'cutover.json');
const REPORT_DIR = path.join(OPS_DIR, 'ops', 'cutover');
const PGLITE_DATA = path.join(process.env.LOCALAPPDATA || '', 'prisma-dev-nodejs', 'Data', 'projectflo');
const APP_PORTS = [3001, 3002];
const PGLITE_PORTS = [51213, 51214, 51215];
const TRANSFER_PORTS = [51243, 51244, 51245];
const MIN_FREE_GB = 5;
const APP_PARAMS = '?connection_limit=10&pool_timeout=20';
// Login and refresh write only these rows; losing them on rollback means signing in again, nothing more.
const DISPOSABLE_TABLES = ['auth_sessions'];

function log(line) {
    console.log(`${new Date().toISOString()} ${line}`);
}

function redact(text) {
    return String(text).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]');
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

async function waitClosed(ports, timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const open = [];
        for (const p of ports) if (await tcpOpen(p)) open.push(p);
        if (!open.length) return [];
        await new Promise((r) => setTimeout(r, 2000));
    }
    const open = [];
    for (const p of ports) if (await tcpOpen(p)) open.push(p);
    return open;
}

function freeGb(drive) {
    const r = lib.runPowerShell(`(Get-PSDrive -Name '${drive}').Free`);
    return Number(String(r.stdout).trim()) / 1024 ** 3;
}

function node(script, args, { inherit = true } = {}) {
    return spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: inherit ? 'inherit' : 'pipe',
        windowsHide: true,
    });
}

function keepDbWatchRunning() {
    const r = lib.runPowerShell("@(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'keep-db\\.js\"?\\s+--watch' }).Count");
    return Number(String(r.stdout).trim()) > 0;
}

function state() {
    return readJson(STATE_FILE) || { phase: 'not-started' };
}

function saveState(next) {
    writeJson(STATE_FILE, { ...next, updatedAt: new Date().toISOString() });
}

async function nativeTableCount(database) {
    const c = await freshClient(nativeConfig(database, ROLES.owner));
    try {
        await verifyIdentity(c, { database, marker: lib.DEV_MARKER });
        return (await c.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
    } finally {
        await c.end();
    }
}

async function pgliteClient(target) {
    const c = await freshClient({ ...clientConfigFromUrl(target.url), connectionTimeoutMillis: 10000 });
    await c.query('SET search_path TO public');
    return c;
}

async function preflight({ quiet = false } = {}) {
    const checks = [];
    const add = (name, ok, detail) => checks.push({ name, ok, detail });
    const target = currentTarget();
    const s = state();

    add('checkout on PGlite', target.kind === 'pglite', `${target.kind}: ${target.reason}`);
    add('no switched cutover pending', s.phase !== 'switched', `state ${s.phase}`);
    const svc = serviceStatus();
    add('PostgreSQL 17 service running', svc.status === 'Running', `${svc.status} / ${svc.startType}`);
    for (const secret of ['pg-superuser', 'pg-migrator', 'pg-monitor']) {
        let ok = false;
        try {
            ok = Boolean(readSecret(secret));
        } catch {
            ok = false;
        }
        add(`secret ${secret} readable`, ok, ok ? 'DPAPI' : 'missing or unreadable');
    }
    add('app password present', Boolean(lib.rootEnv().PROJECTFLO_PG_APP_PASSWORD), 'root .env');
    try {
        const n = await nativeTableCount('projectflo_dev');
        add('projectflo_dev identity and empty', n === 0, `${n} public tables`);
    } catch (error) {
        add('projectflo_dev identity and empty', false, redact(error.message));
    }
    try {
        const c = await freshClient(nativeConfig('projectflo_shadow', ROLES.app));
        await c.query('SELECT 1');
        await c.end();
        add('projectflo_shadow reachable as app', true, 'ok');
    } catch (error) {
        add('projectflo_shadow reachable as app', false, redact(error.message));
    }
    add('PGlite data directory present', fs.existsSync(path.join(PGLITE_DATA, '.pglite')), PGLITE_DATA);
    if (target.kind === 'pglite') {
        try {
            const c = await pgliteClient(target);
            const history = compareMigrationHistory(migrationFolders(), await readMigrationRows(c));
            await c.end();
            add('PGlite reachable, migration history consistent', history.ok, `${history.applied.length} applied, pending ${history.pending.join(', ') || 'none'}`);
        } catch (error) {
            add('PGlite reachable, migration history consistent', false, redact(error.message));
        }
    }
    const node22 = lib.rootEnv().PROJECTFLO_PRISMA_DEV_NODE;
    add('Node for prisma dev copy', Boolean(node22 && fs.existsSync(node22)), node22 ? 'configured' : 'PROJECTFLO_PRISMA_DEV_NODE unset');
    const busy = [];
    for (const p of TRANSFER_PORTS) if (await tcpOpen(p)) busy.push(p);
    add('transfer ports free', !busy.length, busy.length ? `busy ${busy.join(', ')}` : TRANSFER_PORTS.join(', '));
    add('no migration in progress', !fs.existsSync(path.join(OPS_DIR, 'ops', 'migrate.lock')), 'migrate.lock');
    for (const drive of ['E', 'M']) {
        const gb = freeGb(drive);
        add(`${drive}: free space`, gb >= MIN_FREE_GB, `${gb.toFixed(1)} GB`);
    }
    const restore = readJson(path.join(OPS_DIR, 'postgres', 'last-restore-check.json'));
    add('backup restore pipeline proven', Boolean(restore?.pass), restore ? `${restore.dump} at ${restore.checkedAt}` : 'no restore check recorded');

    const ok = checks.every((c) => c.ok);
    if (!quiet) {
        for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name} — ${c.detail}`);
        console.log(ok ? 'CUTOVER_PREFLIGHT_OK' : 'CUTOVER_PREFLIGHT_FAIL');
    }
    return { ok, checks };
}

function hashFiles(root) {
    const out = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full);
            else out.push(`${full.slice(root.length)}|${sha256File(full).toUpperCase()}`);
        }
    };
    walk(root);
    return out.sort();
}

function coldCopy(tag) {
    const day = new Date().toISOString().slice(0, 10);
    const name = `${day}-cutover-${tag}`;
    const primary = path.join(OPS_DIR, 'pglite', name);
    const offsite = path.join(OFFSITE_DIR, 'pglite', name);
    for (const dir of [primary, offsite]) {
        if (fs.existsSync(dir)) throw new Error(`${dir} already exists`);
        fs.cpSync(PGLITE_DATA, path.join(dir, 'projectflo'), { recursive: true });
    }
    const sums = hashFiles(PGLITE_DATA);
    const primarySums = hashFiles(path.join(primary, 'projectflo'));
    const offsiteSums = hashFiles(path.join(offsite, 'projectflo'));
    if (sums.join('\n') !== primarySums.join('\n')) throw new Error('E: cold copy differs from the PGlite data directory');
    if (sums.join('\n') !== offsiteSums.join('\n')) throw new Error('M: cold copy differs from the PGlite data directory');
    for (const dir of [primary, offsite]) fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`);
    log(`cold copy ${sums.length} files to ${primary} and ${offsite} (hashes verified)`);
    return { primary: path.join(primary, 'projectflo'), offsite: path.join(offsite, 'projectflo'), files: sums.length };
}

async function emptyNativeDev() {
    if (currentTarget().kind !== 'pglite' || state().phase === 'switched') throw new Error('refusing to empty projectflo_dev: it may be in use');
    const c = await freshClient(nativeConfig('projectflo_dev', ROLES.owner));
    try {
        await verifyIdentity(c, { database: 'projectflo_dev', marker: lib.DEV_MARKER });
        await c.query('DROP SCHEMA public CASCADE');
        await c.query('CREATE SCHEMA public AUTHORIZATION pg_database_owner');
        await c.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    } finally {
        await c.end();
    }
    const grants = await freshClient(nativeConfig('projectflo_dev', ROLES.owner));
    await require('./provision').applyGrants(grants);
    await grants.end();
    log('projectflo_dev emptied (it never served the application)');
}

function upsertEnv(file, values) {
    let text = fs.readFileSync(file, 'utf8');
    for (const [key, value] of Object.entries(values)) {
        const line = `${key}="${value}"`;
        const re = new RegExp(`^${key}=.*$`, 'm');
        text = re.test(text) ? text.replace(re, () => line) : `${text.replace(/\s*$/, '\n')}${line}\n`;
    }
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
}

function tableHashes(m) {
    return Object.fromEntries(m.tables.map((t) => [t.table, `${t.rows}:${t.hash}`]));
}

async function run() {
    if (!process.argv.includes('--approve-cutover')) throw new Error('run requires --approve-cutover (the user must approve the cutover first)');
    const pre = await preflight();
    if (!pre.ok) throw new Error('preflight failed');
    const tag = stamp();
    const target = currentTarget();
    let configWritten = false;
    let transferStarted = false;
    saveState({ phase: 'running', startedAt: new Date().toISOString(), tag });
    try {
        log('stopping app servers (dev:stop; PostgreSQL and PGlite stay up)');
        node('tools/dev/dev-session.js', ['--stop']);
        const open = await waitClosed(APP_PORTS, 60000);
        if (open.length) throw new Error(`app ports still open: ${open.join(', ')}`);
        if (keepDbWatchRunning()) throw new Error('a keep-db --watch process is still running and would restart PGlite');

        log('measuring live PGlite (frozen)');
        const live = await pgliteClient(target);
        const liveMeasure = await measure(live);
        await live.end();
        writeJson(path.join(REPORT_DIR, `${tag}-pglite-live.json`), liveMeasure);
        log(`live PGlite: ${liveMeasure.tables.length} tables, ${liveMeasure.totalRows} rows, ${liveMeasure.migrations.length} migrations`);

        log('stopping PGlite (keep-db --stop)');
        node('tools/dev/keep-db.js', ['--stop']);
        const stillOpen = await waitClosed(PGLITE_PORTS, 30000);
        if (stillOpen.length) throw new Error(`PGlite ports still open: ${stillOpen.join(', ')}`);
        await new Promise((r) => setTimeout(r, 3000));

        const copy = coldCopy(tag);

        transferStarted = true;
        log('transferring the cold copy into projectflo_dev');
        const t = node('tools/db/transfer.js', [copy.primary, 'projectflo_dev']);
        if (t.status !== 0) throw new Error(`transfer.js exited ${t.status}`);

        const dest = await freshClient(nativeConfig('projectflo_dev', ROLES.owner));
        const nativeMeasure = await measure(dest);
        await dest.end();
        const comparison = compareMeasurements(liveMeasure, nativeMeasure);
        writeJson(path.join(REPORT_DIR, `${tag}-native-after-transfer.json`), nativeMeasure);
        writeJson(path.join(REPORT_DIR, `${tag}-live-vs-native.json`), comparison);
        if (!comparison.pass) throw new Error(`native projectflo_dev differs from the live PGlite measurement (${comparison.rows.tablesMismatched} tables mismatched)`);
        log(`live PGlite = native projectflo_dev: ${nativeMeasure.totalRows} rows, ${nativeMeasure.tables.length} tables, ${nativeMeasure.migrations.length} migrations`);

        log('verified cutover backup of projectflo_dev');
        const b = node('tools/db/backup.js', ['--kind', 'cutover', '--database', 'projectflo_dev']);
        if (b.status !== 0) throw new Error(`backup.js exited ${b.status}`);

        const rollbackEnv = `${BACKEND_ENV}.pglite-rollback-${tag}`;
        fs.copyFileSync(BACKEND_ENV, rollbackEnv);
        upsertEnv(BACKEND_ENV, {
            DATABASE_URL: nativeUrl('projectflo_dev', ROLES.app, APP_PARAMS),
            SHADOW_DATABASE_URL: nativeUrl('projectflo_shadow', ROLES.app),
        });
        configWritten = true;
        log(`packages/backend/.env now targets native projectflo_dev; previous file saved as ${path.basename(rollbackEnv)}`);

        const check = node('tools/db/check.js', []);
        saveState({
            phase: 'switched',
            tag,
            switchedAt: new Date().toISOString(),
            rollbackEnv,
            coldCopy: copy,
            nativeBaseline: tableHashes(nativeMeasure),
            nativeBaselineMigrations: nativeMeasure.migrations.length,
            dbCheckPassed: check.status === 0,
            go: null,
        });
        console.log(check.status === 0 ? 'CUTOVER_SWITCHED' : 'CUTOVER_SWITCHED_DB_CHECK_FAILED');
        console.log('Next: pnpm dev, pnpm dev:health, browser walks, then `node tools/db/cutover.js go --confirm`.');
        console.log('Before go: `node tools/db/cutover.js rollback-config` returns to PGlite only while native has no new writes.');
    } catch (error) {
        if (!configWritten) {
            if (transferStarted) await emptyNativeDev().catch((e) => log(`could not empty projectflo_dev: ${redact(e.message)}`));
            saveState({ phase: 'aborted', tag, abortedAt: new Date().toISOString(), reason: redact(error.message) });
            log('checkout still targets PGlite; `pnpm dev` restarts it with its data unchanged');
        }
        throw error;
    }
}

async function rollbackConfig() {
    const s = state();
    if (s.phase !== 'switched') throw new Error(`nothing to roll back (state ${s.phase})`);
    if (s.go) throw new Error(`the go decision was recorded at ${s.go.at}; recover with native backup/restore instead`);
    const open = [];
    for (const p of APP_PORTS) if (await tcpOpen(p)) open.push(p);
    if (open.length) throw new Error(`stop the app first (pnpm dev:stop); ports open: ${open.join(', ')}`);
    const c = await freshClient(nativeConfig('projectflo_dev', ROLES.owner));
    const now = await measure(c);
    await c.end();
    const current = tableHashes(now);
    const differing = Object.keys({ ...current, ...s.nativeBaseline }).filter((t) => current[t] !== s.nativeBaseline[t]);
    const disposable = differing.filter((t) => DISPOSABLE_TABLES.includes(t));
    const changed = differing.filter((t) => !DISPOSABLE_TABLES.includes(t));
    if (disposable.length) log(`ignoring login sessions written on native (${disposable.join(', ')}); users sign in again after rollback`);
    if (changed.length || now.migrations.length !== s.nativeBaselineMigrations) {
        writeJson(path.join(REPORT_DIR, `${s.tag}-rollback-refused.json`), { at: new Date().toISOString(), changed });
        throw new Error(`native projectflo_dev has new writes in ${changed.length} tables (${changed.slice(0, 8).join(', ')}${changed.length > 8 ? ', …' : ''}); returning to PGlite would lose them. Roll forward instead.`);
    }
    fs.copyFileSync(s.rollbackEnv, BACKEND_ENV);
    saveState({ ...s, phase: 'rolled-back', rolledBackAt: new Date().toISOString() });
    console.log('CUTOVER_ROLLED_BACK packages/backend/.env targets PGlite again; `pnpm dev` restarts it. projectflo_dev keeps the transferred copy.');
}

function go() {
    const s = state();
    if (s.phase !== 'switched') throw new Error(`no switched cutover to confirm (state ${s.phase})`);
    if (!process.argv.includes('--confirm')) throw new Error('go requires --confirm');
    const check = node('tools/db/check.js', []);
    if (check.status !== 0) throw new Error('db:check fails; not recording go');
    saveState({ ...s, go: { at: new Date().toISOString() } });
    console.log('CUTOVER_GO recorded. Config rollback is closed; recovery is native backup/restore.');
}

async function main() {
    const cmd = process.argv[2];
    if (cmd === 'preflight') process.exitCode = (await preflight()).ok ? 0 : 1;
    else if (cmd === 'run') await run();
    else if (cmd === 'status') console.log(JSON.stringify({ ...state(), nativeBaseline: undefined }, null, 2));
    else if (cmd === 'go') go();
    else if (cmd === 'rollback-config') await rollbackConfig();
    else {
        console.error('usage: node tools/db/cutover.js preflight | run --approve-cutover | status | go --confirm | rollback-config');
        process.exitCode = 2;
    }
}

module.exports = { tableHashes, upsertEnv };

if (require.main === module) {
    main().catch((error) => {
        console.error(`CUTOVER_ERROR ${redact(error.message)}`);
        process.exit(1);
    });
}
