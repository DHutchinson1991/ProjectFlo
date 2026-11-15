#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:check` — read-only. Which server and database the app uses, whether a brand-new
 * connection answers SQL, migration status, the PostgreSQL service and the app processes.
 * Exit 0 when the shared database is usable, 1 otherwise.
 *
 *   node tools/db/check.js [--json]
 */

const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');
const {
    OPS_DIR,
    clientConfigFromUrl,
    compareMigrationHistory,
    currentTarget,
    freshClient,
    migrationFolders,
    readJson,
    readMigrationRows,
    redactUrl,
    serviceStatus,
    verifyIdentity,
} = require('./lib');

function tcpOpen(port, host = '127.0.0.1', timeoutMs = 1500) {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host });
        const done = (ok) => {
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(timeoutMs, () => done(false));
        socket.once('connect', () => done(true));
        socket.once('error', () => done(false));
    });
}

async function apiHealth() {
    try {
        const res = await fetch('http://127.0.0.1:3002/api/health', { signal: AbortSignal.timeout(5000) });
        const body = await res.json().catch(() => ({}));
        return { status: res.status, database: body.database, pid: body.pid };
    } catch {
        return { status: 'unreachable' };
    }
}

async function inspectDatabase(target) {
    const out = { connect: 'failed' };
    const started = Date.now();
    let client;
    try {
        const config = clientConfigFromUrl(target.url);
        client = await freshClient(config);
        out.connect = 'ok';
        out.connectMs = Date.now() - started;
        if (target.kind === 'pglite') await client.query('SET search_path TO public');
        const q = Date.now();
        await client.query('SELECT 1');
        out.selectMs = Date.now() - q;
        if (target.kind === 'native-dev') {
            const id = await verifyIdentity(client);
            out.identity = { database: id.db, user: id.usr, version: id.ver, address: id.addr, marker: id.marker };
        } else {
            const { rows } = await client.query("SELECT current_database() AS db, current_user AS usr, current_setting('server_version') AS ver");
            out.identity = { database: rows[0].db, user: rows[0].usr, version: rows[0].ver };
        }
        out.migrations = compareMigrationHistory(migrationFolders(), await readMigrationRows(client));
    } catch (error) {
        out.error = String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]');
    } finally {
        if (client) await client.end().catch(() => {});
    }
    return out;
}

function pgliteSupervisor() {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'dev', 'keep-db.js'), '--status'], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    const text = r.stdout || '';
    const start = text.indexOf('{');
    try {
        return JSON.parse(text.slice(start));
    } catch {
        return null;
    }
}

async function main() {
    const json = process.argv.includes('--json');
    const target = currentTarget();
    const report = {
        checkedAt: new Date().toISOString(),
        mode: target.kind,
        target: { url: redactUrl(target.url), reason: target.reason },
        service: serviceStatus(),
    };

    if (target.kind === 'production' || target.kind === 'invalid' || target.kind === 'unknown') {
        report.ok = false;
        report.problem = `packages/backend/.env DATABASE_URL is ${target.kind} (${target.reason}). Local work must use the shared development database. Ask Agent 3.`;
    } else {
        report.database = await inspectDatabase(target);
        if (target.kind === 'pglite') report.pgliteSupervisor = pgliteSupervisor();
        report.ok = report.database.connect === 'ok' && !report.database.error;
    }
    report.app = { frontend3001: await tcpOpen(3001), api3002: await tcpOpen(3002), apiHealth: await apiHealth() };
    report.monitor = readJson(path.join(OPS_DIR, 'monitor', 'status.json'));
    report.lastBackup = readJson(path.join(OPS_DIR, 'postgres', 'last-backup.json'));

    if (json) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        const m = report.database?.migrations;
        const lines = [
            `Database mode   ${report.mode}${report.mode === 'pglite' ? '  (prisma dev :51214 — retired after the PostgreSQL 17 cutover)' : ''}`,
            `Target          ${report.target.url}`,
            `Service         ${report.service.exists ? `postgresql-x64-17 ${report.service.status} (${report.service.startType})` : 'postgresql-x64-17 not installed'}`,
        ];
        if (report.problem) lines.push(`PROBLEM         ${report.problem}`);
        if (report.database) {
            const d = report.database;
            lines.push(d.connect === 'ok' ? `Fresh connect   ok in ${d.connectMs} ms, SELECT 1 in ${d.selectMs} ms` : `Fresh connect   FAILED: ${d.error}`);
            if (d.identity) lines.push(`Identity        db=${d.identity.database} user=${d.identity.user} version=${d.identity.version}${d.identity.marker ? ` marker=${d.identity.marker}` : ''}`);
            if (d.error && d.connect === 'ok') lines.push(`PROBLEM         ${d.error}`);
        }
        if (m) {
            lines.push(`Migrations      ${m.applied.length} applied, ${m.pending.length} pending${m.pending.length ? ` (${m.pending.join(', ')})` : ''}`);
            if (!m.ok) lines.push(`PROBLEM         history: checksum mismatch ${JSON.stringify(m.checksumMismatch)}, failed ${JSON.stringify(m.failed)}, unknown ${JSON.stringify(m.unknownApplied)}`);
            if (m.pending.length) lines.push('                Pending migrations are applied only by Agent 3 (`pnpm db:migrate:apply`). Ask; do not apply them yourself.');
        }
        const a = report.app;
        lines.push(`App             frontend :3001 ${a.frontend3001 ? 'up' : 'down'}, API :3002 ${a.api3002 ? 'up' : 'down'}, /api/health ${a.apiHealth.status}${a.apiHealth.database ? ` database=${a.apiHealth.database}` : ''}`);
        if (report.monitor) lines.push(`Monitor         ${report.monitor.level} at ${report.monitor.checkedAt}: ${report.monitor.summary}`);
        if (report.lastBackup) lines.push(`Last backup     ${report.lastBackup.verified ? 'verified' : 'NOT verified'} ${report.lastBackup.finishedAt} ${report.lastBackup.database}`);
        lines.push(report.ok ? 'DB_CHECK_OK' : 'DB_CHECK_FAIL');
        console.log(lines.join('\n'));
    }
    process.exit(report.ok ? 0 : 1);
}

main().catch((error) => {
    console.error(`DB_CHECK_ERROR ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
    process.exit(1);
});
