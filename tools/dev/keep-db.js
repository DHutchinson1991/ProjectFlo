#!/usr/bin/env node

/**
 * Keep local Prisma Postgres alive on Windows.
 *
 * `prisma dev --detach` / `prisma dev start` advertise "running" then die.
 * This supervisor owns a real `prisma dev` child (no --detach) and restarts
 * it when TCP is up but the Postgres protocol is dead.
 *
 *   node tools/dev/keep-db.js            # foreground supervisor
 *   node tools/dev/keep-db.js --daemon   # start detached supervisor, wait until healthy, exit
 *   node tools/dev/keep-db.js --watch    # ensure daemon, stay as a status line (for `pnpm dev`)
 *   node tools/dev/keep-db.js --stop
 *   node tools/dev/keep-db.js --status
 */

'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const {
    BACKEND_DIR,
    DEV_PORTS,
    LOG_FILE,
    ROOT,
    SERVER_NAME,
    clearPrismaLocks,
    clearSupervisorPid,
    isHealthy,
    killTree,
    listDevServer,
    pidAlive,
    protocolHealthy,
    readSupervisorPid,
    stopAdvertisedServer,
    supervisorAlive,
    tcpOpen,
    writeSupervisorPid,
} = require('./prisma-local');

const CHECK_MS = 5000;
const HEALTHY_WAIT_MS = 60000;
const START_GRACE_MS = 8000;

function parseArgs(argv) {
    return {
        daemon: argv.includes('--daemon'),
        watch: argv.includes('--watch'),
        stop: argv.includes('--stop'),
        status: argv.includes('--status'),
    };
}

function log(message) {
    const line = `[db] ${message}`;
    console.log(line);
    try {
        fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
    } catch {
        // ignore log write failures
    }
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function prismaStartCommand() {
    return [
        'npx',
        '--yes',
        'pnpm@8.15.9',
        '--filter',
        'backend',
        'exec',
        '--',
        'prisma',
        'dev',
        '--name',
        SERVER_NAME,
        '--port',
        String(DEV_PORTS.port),
        '--db-port',
        String(DEV_PORTS.dbPort),
        '--shadow-db-port',
        String(DEV_PORTS.shadowPort),
    ];
}

function spawnPrismaChild() {
    const [command, ...args] = prismaStartCommand();
    const child = spawn(command, args, {
        cwd: BACKEND_DIR,
        env: process.env,
        shell: process.platform === 'win32',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    const onChunk = (chunk) => {
        const text = String(chunk).trim();
        if (text) log(text.replace(/\r/g, ''));
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);
    child.on('exit', (code, signal) => {
        log(`prisma dev exited code=${code} signal=${signal || ''}`);
    });
    return child;
}

async function waitForHealthy(timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (await isHealthy()) return true;
        await sleep(1000);
    }
    return false;
}

async function restartPrisma(state) {
    log('Stopping Prisma Postgres (advertised-running-but-dead is common on Windows)...');
    if (state.child && pidAlive(state.child.pid)) {
        killTree(state.child.pid);
        state.child = null;
    }
    stopAdvertisedServer();
    await sleep(750);
    clearPrismaLocks({ force: true });
    log('Starting prisma dev in supervisor (no --detach)...');
    state.child = spawnPrismaChild();
    await sleep(START_GRACE_MS);
}

async function ensurePrisma(state) {
    if (await isHealthy()) {
        log('Prisma Postgres protocol is healthy.');
        return true;
    }

    const advertised = listDevServer().advertised;
    const tcp = await tcpOpen(DEV_PORTS.dbPort);
    if (advertised || tcp) {
        log(`Zombie Prisma Postgres (ls=${advertised ? 'running' : 'down'} tcp=${tcp}). Restarting.`);
    }
    await restartPrisma(state);
    const ok = await waitForHealthy(HEALTHY_WAIT_MS);
    if (!ok) log('Prisma Postgres did not become healthy in time.');
    return ok;
}

async function runSupervisor() {
    writeSupervisorPid(process.pid);
    log(`Supervisor pid ${process.pid}`);
    const state = { child: null };
    let backoffMs = 2000;

    const shutdown = () => {
        log('Supervisor stopping.');
        if (state.child && pidAlive(state.child.pid)) killTree(state.child.pid);
        if (readSupervisorPid() === process.pid) clearSupervisorPid();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    await ensurePrisma(state);

    while (true) {
        const healthy = await isHealthy();
        if (healthy) {
            backoffMs = 2000;
        } else {
            log('Health check failed — restarting Prisma Postgres.');
            await restartPrisma(state);
            const recovered = await waitForHealthy(Math.min(HEALTHY_WAIT_MS, backoffMs * 8));
            if (!recovered) {
                backoffMs = Math.min(backoffMs * 2, 15000);
                log(`Still unhealthy. Next retry in ${backoffMs}ms.`);
                await sleep(backoffMs);
            }
        }
        await sleep(CHECK_MS);
    }
}

function psQuote(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

function spawnDaemon() {
    if (process.platform === 'win32') {
        // Start-Process breaks away from the console job. Node `detached` still
        // dies with the parent terminal on Windows (`prisma dev --detach` has the same bug).
        const command = [
            'Start-Process',
            '-FilePath', psQuote(process.execPath),
            '-ArgumentList', psQuote(__filename),
            '-WorkingDirectory', psQuote(ROOT),
            '-WindowStyle', 'Hidden',
        ].join(' ');
        const result = spawnSync('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', command], {
            windowsHide: true,
            encoding: 'utf8',
        });
        if (result.status !== 0) {
            throw new Error(`Failed to spawn supervisor: ${result.stderr || result.stdout || result.status}`);
        }
        log('Spawned detached supervisor via Start-Process');
        return null;
    }

    const out = fs.openSync(LOG_FILE, 'a');
    const child = spawn(process.execPath, [__filename], {
        cwd: ROOT,
        detached: true,
        stdio: ['ignore', out, out],
        env: process.env,
    });
    child.unref();
    log(`Spawned detached supervisor pid ${child.pid}`);
    return child.pid;
}

async function waitForSupervisorPid(timeoutMs = 15000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const pid = supervisorAlive();
        if (pid) return pid;
        await sleep(250);
    }
    return null;
}

async function ensureDaemon() {
    const existing = supervisorAlive();
    if (existing && (await isHealthy())) {
        log(`Supervisor already running (pid ${existing}) and protocol is healthy.`);
        return existing;
    }
    if (existing) {
        log(`Supervisor pid ${existing} is alive but Postgres is unhealthy. Replacing it.`);
        killTree(existing);
        clearSupervisorPid();
        stopAdvertisedServer();
    }
    spawnDaemon();
    await waitForSupervisorPid();
    const ok = await waitForHealthy(HEALTHY_WAIT_MS);
    const pid = supervisorAlive();
    if (!ok) {
        throw new Error('Detached Prisma supervisor started but Postgres never became healthy. See tools/dev/prisma-dev.log');
    }
    log(`Prisma Postgres is healthy under supervisor pid ${pid || '(pending)'}.`);
    return pid;
}

async function printStatus() {
    const supervisor = supervisorAlive();
    const listed = listDevServer();
    const tcp = await tcpOpen(DEV_PORTS.dbPort);
    const protocol = await protocolHealthy();
    console.log(JSON.stringify({
        supervisorPid: supervisor,
        advertisedRunning: listed.advertised,
        tcpOpen: tcp,
        protocolHealthy: protocol,
        healthy: protocol,
        ports: DEV_PORTS,
        logFile: LOG_FILE,
    }, null, 2));
    process.exit(protocol ? 0 : 1);
}

async function stopAll() {
    const supervisor = supervisorAlive();
    if (supervisor) {
        log(`Stopping supervisor pid ${supervisor}`);
        killTree(supervisor);
        clearSupervisorPid();
    }
    stopAdvertisedServer();
    log('Prisma Postgres stopped.');
}

async function watchDaemon() {
    await ensureDaemon();
    log('Watching detached Prisma supervisor. Ctrl+C leaves the database running.');
    process.on('SIGINT', () => process.exit(0));
    process.on('SIGTERM', () => process.exit(0));
    while (true) {
        const supervisor = supervisorAlive();
        const healthy = await isHealthy();
        if (!supervisor || !healthy) {
            log('Supervisor/database dropped — restarting daemon.');
            try {
                await ensureDaemon();
            } catch (error) {
                log(error.message || String(error));
            }
        }
        await sleep(CHECK_MS);
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    if (options.status) {
        await printStatus();
        return;
    }
    if (options.stop) {
        await stopAll();
        return;
    }
    if (options.daemon) {
        await ensureDaemon();
        return;
    }
    if (options.watch) {
        await watchDaemon();
        return;
    }
    await runSupervisor();
}

main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
});
