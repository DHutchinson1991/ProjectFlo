#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:monitor` — infrastructure health from brand-new connections. Read-only; never repairs.
 * Runs from Windows Task Scheduler every 10 minutes, independent of Cursor and `pnpm dev`.
 *
 * Writes E:\ProjectFloBackups\monitor\status.json every run. Appends to monitor.log only when the
 * level changes, plus a heartbeat every 6 hours, so a persistent problem is logged once.
 *
 *   node tools/db/monitor.js [--json] [--quiet]
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { OPS_DIR, ROLES, currentTarget, freshClient, nativeConfig, readJson, serviceStatus, writeJson } = require('./lib');

const MONITOR_DIR = path.join(OPS_DIR, 'monitor');
const STATUS_FILE = path.join(MONITOR_DIR, 'status.json');
const LOG_FILE = path.join(MONITOR_DIR, 'monitor.log');
const HISTORY_FILE = path.join(MONITOR_DIR, 'size-history.json');
const BACKUP_DIR = path.join(OPS_DIR, 'postgres');
const LEVELS = ['ok', 'warning', 'critical'];
const T = {
    diskWarnGb: Number(process.env.PROJECTFLO_MONITOR_DISK_WARN_GB || 20),
    diskCritGb: Number(process.env.PROJECTFLO_MONITOR_DISK_CRIT_GB || 10),
    connectWarnMs: 1000,
    connectionsWarnPct: 70,
    connectionsCritPct: 90,
    longQueryWarnSec: 300,
    lockWaitWarnSec: 30,
    lockWaitCritSec: 300,
    idleTxWarnSec: 600,
    dbSizeWarnMb: 2048,
    growthWarnPct: 50,
    logDirWarnMb: 500,
    backupWarnHours: 26,
    backupCritHours: 50,
    restoreCheckWarnDays: 8,
    heartbeatHours: 6,
};

function worst(levels) {
    return levels.reduce((w, l) => (LEVELS.indexOf(l) > LEVELS.indexOf(w) ? l : w), 'ok');
}

function diskFree() {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Name -in 'C','E','M' } | ForEach-Object { \"$($_.Name)|$($_.Free)\" }"], { encoding: 'utf8', windowsHide: true });
    return String(r.stdout || '')
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
            const [drive, free] = line.trim().split('|');
            return { drive, freeGb: Number(free) / 1024 ** 3 };
        });
}

function hoursSince(iso) {
    return iso ? (Date.now() - new Date(iso).getTime()) / 3600000 : Infinity;
}

async function databaseChecks(add) {
    const started = Date.now();
    let client;
    try {
        client = await freshClient({ ...nativeConfig('projectflo_dev', ROLES.monitor), application_name: 'projectflo-monitor' });
    } catch (error) {
        add('connect', 'critical', `A new connection to projectflo_dev failed: ${error.message}`);
        return;
    }
    try {
        const connectMs = Date.now() - started;
        add('connect', connectMs > T.connectWarnMs ? 'warning' : 'ok', `new connection in ${connectMs} ms`);
        const q = Date.now();
        await client.query('SELECT 1');
        add('sql', 'ok', `SELECT 1 in ${Date.now() - q} ms`);

        const conn = (await client.query(`SELECT count(*)::int AS used, current_setting('max_connections')::int AS max FROM pg_stat_activity WHERE backend_type = 'client backend'`)).rows[0];
        const pct = Math.round((conn.used / conn.max) * 100);
        add('connections', pct >= T.connectionsCritPct ? 'critical' : pct >= T.connectionsWarnPct ? 'warning' : 'ok', `${conn.used} of ${conn.max} connections (${pct}%)`);

        const activity = (await client.query(`
            SELECT
              count(*) FILTER (WHERE state = 'active' AND now() - query_start > make_interval(secs => $1))::int AS long_queries,
              coalesce(max(extract(epoch FROM now() - query_start)) FILTER (WHERE wait_event_type = 'Lock'), 0)::int AS lock_wait_sec,
              count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS lock_waiters,
              count(*) FILTER (WHERE state LIKE 'idle in transaction%' AND now() - state_change > make_interval(secs => $2))::int AS idle_tx
            FROM pg_stat_activity WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()`, [T.longQueryWarnSec, T.idleTxWarnSec])).rows[0];
        add('long_queries', activity.long_queries ? 'warning' : 'ok', `${activity.long_queries} queries running over ${T.longQueryWarnSec / 60} min`);
        add('lock_waits', activity.lock_wait_sec >= T.lockWaitCritSec ? 'critical' : activity.lock_wait_sec >= T.lockWaitWarnSec ? 'warning' : 'ok', `${activity.lock_waiters} waiting on locks, longest ${activity.lock_wait_sec} s`);
        add('idle_transactions', activity.idle_tx ? 'warning' : 'ok', `${activity.idle_tx} sessions idle in a transaction over ${T.idleTxWarnSec / 60} min`);

        const sizes = (await client.query(`SELECT datname, pg_database_size(datname)::bigint AS bytes FROM pg_database WHERE datname LIKE 'projectflo%' ORDER BY 1`)).rows;
        const dev = sizes.find((s) => s.datname === 'projectflo_dev');
        const devMb = dev ? Number(dev.bytes) / 1024 / 1024 : 0;
        const history = readJson(HISTORY_FILE) || [];
        const dayAgo = history.filter((h) => hoursSince(h.at) >= 24).pop();
        const growthPct = dayAgo && dayAgo.devMb > 50 ? Math.round(((devMb - dayAgo.devMb) / dayAgo.devMb) * 100) : 0;
        history.push({ at: new Date().toISOString(), devMb: Math.round(devMb * 10) / 10 });
        writeJson(HISTORY_FILE, history.filter((h) => hoursSince(h.at) < 24 * 35).filter((h, i, a) => i === a.length - 1 || hoursSince(h.at) > 24 || i % 6 === 0));
        add('database_size', devMb > T.dbSizeWarnMb || growthPct > T.growthWarnPct ? 'warning' : 'ok', `projectflo_dev ${devMb.toFixed(1)} MB${dayAgo ? `, ${growthPct >= 0 ? '+' : ''}${growthPct}% in 24 h` : ''}; all projectflo databases ${(sizes.reduce((n, s) => n + Number(s.bytes), 0) / 1024 / 1024).toFixed(0)} MB`);

        const logs = (await client.query('SELECT count(*)::int AS files, coalesce(sum(size), 0)::bigint AS bytes FROM pg_ls_logdir()')).rows[0];
        const logMb = Number(logs.bytes) / 1024 / 1024;
        add('server_logs', logMb > T.logDirWarnMb ? 'warning' : 'ok', `${logs.files} log files, ${logMb.toFixed(1)} MB`);
    } catch (error) {
        add('sql', 'critical', `query failed on a new connection: ${error.message}`);
    } finally {
        await client.end().catch(() => {});
    }
}

function backupChecks(add, mode) {
    const last = readJson(path.join(BACKUP_DIR, 'last-backup.json'));
    const restore = readJson(path.join(BACKUP_DIR, 'last-restore-check.json'));
    if (mode !== 'native-dev') {
        add('backup', 'ok', `app still on ${mode}; scheduled native backups of projectflo_dev begin at cutover${last ? ` (last: ${last.database} ${last.finishedAt})` : ''}`);
    } else {
        const verified = last && last.verified && last.database === 'projectflo_dev';
        const age = verified ? hoursSince(last.finishedAt) : Infinity;
        add('backup', age > T.backupCritHours ? 'critical' : age > T.backupWarnHours ? 'warning' : 'ok', verified ? `last verified backup ${age.toFixed(1)} h ago` : 'no verified backup of projectflo_dev. Run `pnpm db:backup`.');
    }
    const restoreAgeDays = restore ? hoursSince(restore.checkedAt) / 24 : Infinity;
    const restoreLevel = !restore ? (mode === 'native-dev' ? 'warning' : 'ok') : !restore.pass ? 'critical' : restoreAgeDays > T.restoreCheckWarnDays ? 'warning' : 'ok';
    add('restore_check', restoreLevel, restore ? `${restore.pass ? 'passed' : 'FAILED'} ${restoreAgeDays.toFixed(1)} days ago (${restore.dump})` : 'no restore check recorded');
}

function writeLog(status, previous) {
    fs.mkdirSync(MONITOR_DIR, { recursive: true });
    try {
        if (fs.statSync(LOG_FILE).size > 5 * 1024 * 1024) fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
    } catch {
        // no log yet
    }
    const changed = !previous || previous.level !== status.level || previous.problemKey !== status.problemKey;
    const heartbeatDue = !previous?.lastLoggedAt || hoursSince(previous.lastLoggedAt) >= T.heartbeatHours;
    if (!changed && !heartbeatDue) return previous.lastLoggedAt;
    const problems = status.checks.filter((c) => c.level !== 'ok').map((c) => `${c.level.toUpperCase()} ${c.name}: ${c.detail}`);
    fs.appendFileSync(LOG_FILE, `${status.checkedAt} ${status.level.toUpperCase()} ${changed ? 'changed' : 'heartbeat'}: ${status.summary}${problems.length ? `\n  ${problems.join('\n  ')}` : ''}\n`);
    return status.checkedAt;
}

async function main() {
    const checks = [];
    const add = (name, level, detail) => checks.push({ name, level, detail });
    const target = currentTarget();

    const service = serviceStatus();
    add('service', service.status === 'Running' ? (service.startType === 'Automatic' ? 'ok' : 'warning') : 'critical', `postgresql-x64-17 ${service.status} (${service.startType})`);
    if (service.status === 'Running') await databaseChecks(add);
    for (const d of diskFree()) {
        add(`disk_${d.drive}`, d.freeGb < T.diskCritGb ? 'critical' : d.freeGb < T.diskWarnGb ? 'warning' : 'ok', `${d.drive}: ${d.freeGb.toFixed(1)} GB free`);
    }
    backupChecks(add, target.kind);

    const level = worst(checks.map((c) => c.level));
    const problems = checks.filter((c) => c.level !== 'ok');
    const summary = problems.length ? problems.map((c) => `${c.name}: ${c.detail}`).join('; ') : `PostgreSQL 17 healthy; app database mode ${target.kind}`;
    const previous = readJson(STATUS_FILE);
    const problemKey = problems.map((c) => `${c.name}:${c.level}`).join(',');
    const status = { checkedAt: new Date().toISOString(), level, summary, problemKey, appDatabaseMode: target.kind, checks };
    status.lastLoggedAt = writeLog(status, previous);
    writeJson(STATUS_FILE, status);

    if (process.argv.includes('--json')) console.log(JSON.stringify(status, null, 2));
    else if (!process.argv.includes('--quiet')) {
        for (const c of checks) console.log(`${c.level === 'ok' ? 'ok      ' : c.level.toUpperCase().padEnd(8)} ${c.name.padEnd(18)} ${c.detail}`);
        console.log(`MONITOR_${level.toUpperCase()}`);
    }
    process.exit(level === 'critical' ? 2 : level === 'warning' ? 1 : 0);
}

main().catch((error) => {
    console.error(`MONITOR_ERROR ${error.message}`);
    process.exit(3);
});
