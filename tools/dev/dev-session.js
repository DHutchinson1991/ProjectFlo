#!/usr/bin/env node
'use strict';

/**
 * One `pnpm dev` session at a time.
 *
 * Two `pnpm dev` trees each run `nest start --watch`; every file save makes both rebuild and
 * race for :3002 (EADDRINUSE), and the loser's crash looks like a broken API.
 *
 *   node tools/dev/dev-session.js --status   # who owns :3001 / :3002, is a session recorded
 *   node tools/dev/dev-session.js --stop     # stop Project Flo app servers; the database stays up
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./load-env');

const SESSION_FILE = path.join(__dirname, '.dev-session.json');
const APP_PORTS = { frontend: 3001, api: 3002 };

/** Command lines of Project Flo app servers. The database supervisor and prisma dev are never matched. */
const APP_SERVER_PATTERNS = [
    /tools[\\/]dev-log\.js/i,
    /concurrently\.js.*db:watch/i,
    /@nestjs[\\/]cli[\\/]bin[\\/]nest\.js"?\s+start/i,
    /nest\.js"?\s+start\s+--watch/i,
    /backend[\\/]dist[\\/]main/i,
    /next[\\/]dist[\\/]bin[\\/]next"?\s+dev/i,
    /next[\\/]dist[\\/]server[\\/]lib[\\/]start-server\.js/i,
    /tools[\\/]stripe-listen\.js/i,
    /tools[\\/]comfy-launcher\.js/i,
    // The `db:watch` status line belongs to `pnpm dev`; the detached supervisor does not.
    /keep-db\.js"?\s+--watch/i,
];
const NEVER_STOP = /keep-db\.js"?\s*$|keep-db\.js"?\s+--(daemon|stop|status)|prisma[\\/]build[\\/]index\.js|prisma\s+dev/i;

function parseNetstatListeners(text) {
    const byPort = new Map();
    for (const raw of String(text).split(/\r?\n/)) {
        const parts = raw.trim().split(/\s+/);
        if (parts.length < 5 || !/^TCP/i.test(parts[0]) || !/LISTEN/i.test(parts[3])) continue;
        const port = Number(parts[1].slice(parts[1].lastIndexOf(':') + 1));
        const pid = Number(parts[4]);
        if (!Number.isInteger(port) || !Number.isInteger(pid) || pid <= 0) continue;
        if (!byPort.has(port)) byPort.set(port, new Set());
        byPort.get(port).add(pid);
    }
    return byPort;
}

function listeners(ports) {
    if (process.platform !== 'win32') {
        const result = new Map();
        for (const port of ports) {
            const out = spawnSync('sh', ['-c', `lsof -nP -iTCP:${port} -sTCP:LISTEN -t 2>/dev/null`], { encoding: 'utf8' });
            const pids = String(out.stdout || '').split(/\s+/).map(Number).filter((pid) => pid > 0);
            if (pids.length) result.set(port, new Set(pids));
        }
        return result;
    }
    const out = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
    const all = parseNetstatListeners(out.stdout || '');
    return new Map([...all].filter(([port]) => ports.includes(port)));
}

function redact(commandLine) {
    return String(commandLine || '')
        .replace(/postgres(ql)?:\/\/\S+/gi, 'postgres://[redacted]')
        .replace(/((?:password|secret|token)[^=\s]*=)\S+/gi, '$1[redacted]');
}

function processTable() {
    if (process.platform !== 'win32') return [];
    const out = spawnSync(
        'powershell.exe',
        [
            '-NoProfile',
            '-Command',
            'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress',
        ],
        { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
    );
    try {
        const rows = JSON.parse(out.stdout || '[]');
        return (Array.isArray(rows) ? rows : [rows]).map((row) => ({
            pid: row.ProcessId,
            ppid: row.ParentProcessId,
            name: row.Name,
            commandLine: row.CommandLine || '',
        }));
    } catch {
        return [];
    }
}

function isAppServer(commandLine) {
    if (!commandLine || NEVER_STOP.test(commandLine)) return false;
    return APP_SERVER_PATTERNS.some((pattern) => pattern.test(commandLine));
}

function belongsToRepo(commandLine) {
    const repo = ROOT.replace(/\\/g, '/').toLowerCase();
    const text = String(commandLine).replace(/\\/g, '/').toLowerCase();
    return text.includes(repo) || /tools\/dev-log\.js|tools\/stripe-listen\.js|tools\/comfy-launcher\.js|tools\/dev\/keep-db\.js/.test(text);
}

function pidAlive(pid) {
    if (!pid) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

function readSession() {
    try {
        const session = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
        return session && pidAlive(session.pid) ? session : null;
    } catch {
        return null;
    }
}

function writeSession(pid) {
    fs.writeFileSync(SESSION_FILE, JSON.stringify({ pid, startedAt: new Date().toISOString() }, null, 2));
}

function clearSession(pid) {
    try {
        const current = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
        if (pid && current.pid !== pid) return;
    } catch {
        // missing or unreadable: remove below
    }
    try {
        fs.unlinkSync(SESSION_FILE);
    } catch {
        // already gone
    }
}

function describeListeners(table = processTable()) {
    const byPid = new Map(table.map((row) => [row.pid, row]));
    const found = listeners(Object.values(APP_PORTS));
    const lines = [];
    for (const [name, port] of Object.entries(APP_PORTS)) {
        const pids = [...(found.get(port) || [])];
        if (!pids.length) continue;
        for (const pid of pids) {
            const row = byPid.get(pid);
            const command = row ? redact(row.commandLine).slice(0, 160) : '(unknown)';
            lines.push(`  :${port} (${name}) pid ${pid} ${command}`);
        }
    }
    return { busy: lines.length > 0, lines };
}

/** Exit early with a useful message when another session already serves the studio. */
function assertNoRunningSession() {
    const session = readSession();
    const table = processTable();
    const { busy, lines } = describeListeners(table);
    if (!session && !busy) return;

    const message = ['', 'Project Flo is already running. Not starting a second backend or frontend.'];
    if (session) message.push(`  Recorded \`pnpm dev\` session: pid ${session.pid}, started ${session.startedAt}`);
    if (lines.length) message.push('  Port owners:', ...lines);
    message.push(
        '',
        '  Use it:     http://localhost:3001   (check with `pnpm dev:health`)',
        '  Replace it: `pnpm dev:stop`, then `pnpm dev`. The database is not stopped.',
        '',
    );
    console.error(message.join('\n'));
    process.exit(1);
}

function killTree(pid) {
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        return;
    }
    try {
        process.kill(-pid, 'SIGTERM');
    } catch {
        try {
            process.kill(pid, 'SIGTERM');
        } catch {
            // gone
        }
    }
}

function stopAppServers() {
    const session = readSession();
    const table = processTable();
    const targets = table.filter((row) => row.pid !== process.pid && isAppServer(row.commandLine) && belongsToRepo(row.commandLine));
    const targetPids = new Set(targets.map((row) => row.pid));
    // Kill tree roots first so watchers cannot respawn children mid-stop.
    const roots = targets.filter((row) => !targetPids.has(row.ppid));
    if (session) killTree(session.pid);
    for (const row of roots) {
        console.log(`Stopping pid ${row.pid} ${redact(row.commandLine).slice(0, 120)}`);
        killTree(row.pid);
    }
    for (const row of targets) {
        if (pidAlive(row.pid)) killTree(row.pid);
    }
    clearSession();
    const after = describeListeners();
    if (after.busy) {
        console.log('Still listening (not a Project Flo app server, left alone):');
        console.log(after.lines.join('\n'));
        return 1;
    }
    console.log('Project Flo app servers stopped. :3001 and :3002 are free. The database was not touched (`pnpm db:status`).');
    return 0;
}

function printStatus() {
    const session = readSession();
    const table = processTable();
    const { lines } = describeListeners(table);
    const watchers = table.filter((row) => /nest\.js"?\s+start\s+--watch/i.test(row.commandLine) && belongsToRepo(row.commandLine));
    console.log(session ? `pnpm dev session: pid ${session.pid}, started ${session.startedAt}` : 'pnpm dev session: none recorded');
    console.log(lines.length ? `Port owners:\n${lines.join('\n')}` : 'Port owners: :3001 and :3002 are free');
    console.log(`Nest watchers: ${watchers.length}${watchers.length > 1 ? '  <-- more than one; run `pnpm dev:stop` then `pnpm dev`' : ''}`);
    return watchers.length > 1 ? 1 : 0;
}

module.exports = {
    APP_PORTS,
    SESSION_FILE,
    assertNoRunningSession,
    belongsToRepo,
    clearSession,
    isAppServer,
    parseNetstatListeners,
    readSession,
    redact,
    writeSession,
};

if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.includes('--stop')) process.exit(stopAppServers());
    process.exit(printStatus());
}
