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
const os = require('os');
const path = require('path');
const { parseEnvFile } = require('./load-env');
const {
    BACKEND_DIR,
    DEV_PORTS,
    LOG_FILE,
    ROOT,
    SERVER_NAME,
    apiRunsSql,
    probePostgres,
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

const CHECK_MS = 8000;
const HEALTHY_WAIT_MS = 90000;
const START_GRACE_MS = 10000;
/** Require this many consecutive failed probes before killing Postgres. */
const FAIL_STREAK_BEFORE_RESTART = 5;
const TCP_CLOSED_STREAK_BEFORE_RESTART = 2;
/** With no supervisor nobody else will recover Postgres; one recheck only covers a handoff in flight. */
const MISSING_SUPERVISOR_CHECKS = 2;
/** A healthy supervisor is otherwise silent; heartbeats bracket when a silent death happened. */
const HEARTBEAT_MS = 10 * 60 * 1000;
/**
 * Prisma Streams (WAL feed and query insights, unused by Project Flo) keeps a local backlog under
 * %LOCALAPPDATA%\prisma-dev-nodejs\Data\durable-streams. Its 10 GB default filled C: on 14 Nov.
 */
const STREAMS_BACKLOG_MAX_BYTES = String(1024 * 1024 * 1024);
const STREAMS_LOG_EVERY_MS = 5 * 60 * 1000;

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

/**
 * PROJECTFLO_PRISMA_DEV_NODE (env or root .env): node executable that hosts `prisma dev`.
 * Under Node 24.15 on Windows, prisma dev (PGlite) aborts with 0xC0000409 under ordinary query load.
 */
function prismaDevNode() {
    const configured = process.env.PROJECTFLO_PRISMA_DEV_NODE
        || parseEnvFile(path.join(ROOT, '.env')).PROJECTFLO_PRISMA_DEV_NODE;
    if (!configured) {
        if (process.platform === 'win32' && Number(process.versions.node.split('.')[0]) >= 24) {
            log('prisma dev is running on Node 24, which crashes it on Windows. Set PROJECTFLO_PRISMA_DEV_NODE to a Node 22 node.exe (docs/local-dev-operations.md).');
        }
        return null;
    }
    if (fs.existsSync(configured)) return configured;
    log(`PROJECTFLO_PRISMA_DEV_NODE not found (${configured}); using the system node.`);
    return null;
}

/** Pinned so the Prisma CLI installs it once instead of fetching `@latest` into a new temp dir daily. */
const CLI_DEV_VERSION = '0.16.28';
const CLI_DEV_DIR = path.join(os.tmpdir(), '@prisma', `cli-dev@${CLI_DEV_VERSION}`);
/** Upstream pglite-socket 0.1.x defects, patched in the pinned install (both builds share the code). */
const PGLITE_SOCKET_FIXES = [
    {
        // processQueue returns on a failed query without clearing `processing`: every later query
        // and every new connection waits forever (TCP open, no reply).
        name: 'queue wedge',
        bug: 's.reject(t);return}',
        fix: 's.reject(t);continue}',
    },
    {
        // A client that dies (ECONNRESET, e.g. the Nest watcher killing the API) goes through
        // handleError, which detaches before "close" fires, so the slot is never freed. After ~10
        // leaked slots every new connection gets "Too many connections" (Prisma P1001).
        name: 'connection slot leak',
        bug: 'this.log(`handler #${t.handlerId}: error:`,o)})',
        fix: 'this.log(`handler #${t.handlerId}: error:`,o);this.handlers.delete(t)})',
    },
];

function ensureCliDev() {
    const pkg = path.join(CLI_DEV_DIR, 'node_modules', '@prisma', 'cli-dev', 'package.json');
    if (!fs.existsSync(pkg)) {
        log(`Installing @prisma/cli-dev@${CLI_DEV_VERSION} into ${CLI_DEV_DIR}`);
        const result = spawnSync('npm', [
            'install', `@prisma/cli-dev@${CLI_DEV_VERSION}`, '--no-save',
            '--prefix', CLI_DEV_DIR, '--userconfig', CLI_DEV_DIR, '--loglevel', 'error',
        ], { encoding: 'utf8', shell: process.platform === 'win32', windowsHide: true, timeout: 180000 });
        if (result.status !== 0) {
            log(`Could not install @prisma/cli-dev@${CLI_DEV_VERSION}; prisma dev will fetch it itself.`);
            return;
        }
    }
    patchPgliteSocket();
}

function patchPgliteSocket() {
    const dist = path.join(CLI_DEV_DIR, 'node_modules', '@electric-sql', 'pglite-socket', 'dist');
    if (!fs.existsSync(dist)) {
        log('pglite-socket not found in the pinned @prisma/cli-dev; fixes not applied.');
        return;
    }
    const files = fs.readdirSync(dist).filter((file) => /\.(c?js)$/.test(file)).map((file) => path.join(dist, file));
    for (const { name, bug, fix } of PGLITE_SOCKET_FIXES) {
        let patched = 0;
        let present = 0;
        for (const file of files) {
            const source = fs.readFileSync(file, 'utf8');
            if (source.includes(fix)) present += 1;
            if (!source.includes(bug)) continue;
            fs.writeFileSync(file, source.split(bug).join(fix));
            patched += 1;
        }
        if (patched) log(`pglite-socket ${name} fix applied to ${patched} file(s).`);
        else if (!present) log(`pglite-socket ${name} code not recognised; fix not applied.`);
    }
}

function prismaStartCommand() {
    ensureCliDev();
    const devArgs = [
        'dev',
        `@${CLI_DEV_VERSION}`,
        '--name',
        SERVER_NAME,
        '--port',
        String(DEV_PORTS.port),
        '--db-port',
        String(DEV_PORTS.dbPort),
        '--shadow-db-port',
        String(DEV_PORTS.shadowPort),
    ];
    const node = prismaDevNode();
    if (node) {
        const cli = require.resolve('prisma/build/index.js', { paths: [BACKEND_DIR] });
        return { command: node, args: [cli, ...devArgs], shell: false };
    }
    return {
        command: 'npx',
        args: ['--yes', 'pnpm@8.15.9', '--filter', 'backend', 'exec', '--', 'prisma', ...devArgs],
        shell: process.platform === 'win32',
    };
}

function spawnPrismaChild(state) {
    const { command, args, shell } = prismaStartCommand();
    log(`Starting prisma dev with ${command === 'npx' ? 'the system node' : command}`);
    const child = spawn(command, args, {
        cwd: BACKEND_DIR,
        env: { DS_LOCAL_BACKLOG_MAX_BYTES: STREAMS_BACKLOG_MAX_BYTES, ...process.env },
        shell,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    let streamsNoise = { loggedAt: 0, suppressed: 0 };
    const onChunk = (chunk) => {
        const text = String(chunk).trim().replace(/\r/g, '');
        if (!text) return;
        // Once the Streams backlog is full it rejects every append and logs each one (~800 lines/min).
        if (/^\[(streams|backpressure)\]/.test(text)) {
            if (Date.now() - streamsNoise.loggedAt < STREAMS_LOG_EVERY_MS) {
                streamsNoise.suppressed += 1;
                return;
            }
            const note = streamsNoise.suppressed ? ` (${streamsNoise.suppressed} similar lines suppressed)` : '';
            streamsNoise = { loggedAt: Date.now(), suppressed: 0 };
            log(`${text.split('\n')[0]}${note}`);
            return;
        }
        log(text);
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);
    child.on('exit', (code, signal) => {
        log(`prisma dev exited code=${code} signal=${signal || ''}`);
        // prisma dev on Windows crashes with 0xC0000409 under connection churn. Waiting for
        // probe failures turned each crash into a 40-90s outage; the loop restarts at once instead.
        if (state && state.child === child) state.childExitedAt = Date.now();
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
    state.childExitedAt = null;
    state.child = spawnPrismaChild(state);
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
    const state = { child: null, childExitedAt: null };
    let backoffMs = 2000;
    let failStreak = 0;

    const shutdown = () => {
        log('Supervisor stopping.');
        if (state.child && pidAlive(state.child.pid)) killTree(state.child.pid);
        if (readSupervisorPid() === process.pid) clearSupervisorPid();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    process.on('uncaughtException', (error) => {
        log(`Supervisor uncaught exception: ${error && error.stack ? error.stack : error}`);
        process.exit(1);
    });
    process.on('unhandledRejection', (reason) => {
        log(`Supervisor unhandled rejection: ${reason && reason.stack ? reason.stack : reason}`);
    });
    // Not reached on a native abort or an external kill; a death with no exit line means one of those.
    process.on('exit', (code) => log(`Supervisor pid ${process.pid} exiting code=${code}.`));

    await ensurePrisma(state);
    let lastHeartbeat = Date.now();

    while (true) {
        if (Date.now() - lastHeartbeat >= HEARTBEAT_MS) {
            lastHeartbeat = Date.now();
            log(`Heartbeat: supervisor pid ${process.pid}, prisma dev pid ${state.child ? state.child.pid : 'none'}.`);
        }
        if (state.childExitedAt) {
            state.childExitedAt = null;
            state.child = null;
            if (await isHealthy()) {
                // "Skipped! already running": another prisma dev owns the ports and is serving.
                log('prisma dev exited but Postgres is still serving — leaving it.');
            } else {
                log('prisma dev crashed — restarting immediately.');
                failStreak = 0;
                await restartPrisma(state);
                await waitForHealthy(HEALTHY_WAIT_MS);
                continue;
            }
        }
        const healthy = await isHealthy();
        if (healthy) {
            failStreak = 0;
            backoffMs = 2000;
        } else {
            failStreak += 1;
            // Port closed with prisma dev still alive means it stopped serving, not a slow probe.
            const limit = (await tcpOpen(DEV_PORTS.dbPort)) ? FAIL_STREAK_BEFORE_RESTART : TCP_CLOSED_STREAK_BEFORE_RESTART;
            if (failStreak < limit) {
                log(`Health check failed (${failStreak}/${limit}) — waiting before restart.`);
            } else {
                log('Health check failed repeatedly — restarting Prisma Postgres.');
                failStreak = 0;
                await restartPrisma(state);
                const recovered = await waitForHealthy(Math.min(HEALTHY_WAIT_MS, backoffMs * 8));
                if (!recovered) {
                    backoffMs = Math.min(backoffMs * 2, 15000);
                    log(`Still unhealthy. Next retry in ${backoffMs}ms.`);
                    await sleep(backoffMs);
                }
            }
        }
        await sleepUnlessCrashed(state, CHECK_MS);
    }
}

async function sleepUnlessCrashed(state, ms) {
    const until = Date.now() + ms;
    while (Date.now() < until && !state.childExitedAt) {
        await sleep(250);
    }
}

function psQuote(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Start-Process and Node `detached` both leave the child in the caller's Windows job, so the
 * supervisor and prisma dev die silently together when the launching terminal or agent shell
 * is torn down (14 Nov 05:11). WMI creates the process under WmiPrvSE, outside every job.
 * A WMI-created process gets the user's registry environment, not the caller's; settings it
 * needs must come from the root .env (PROJECTFLO_PRISMA_DEV_NODE) or defaults.
 */
function spawnDaemonOutsideJob(nodePath) {
    const commandLine = `"${nodePath}" "${__filename}"`;
    const script = [
        '$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 };',
        `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${psQuote(commandLine)}; CurrentDirectory = ${psQuote(ROOT)}; ProcessStartupInformation = $si };`,
        'if ($r.ReturnValue -ne 0) { Write-Error "Win32_Process.Create returned $($r.ReturnValue)"; exit 1 }',
        '$r.ProcessId',
    ].join(' ');
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true,
        encoding: 'utf8',
    });
    const pid = Number.parseInt(String(result.stdout || '').trim(), 10);
    if (result.status !== 0 || !Number.isInteger(pid)) {
        log(`WMI launch failed (${String(result.stderr || result.status).trim().split(/\r?\n/)[0]}); falling back to Start-Process.`);
        return null;
    }
    log(`Spawned supervisor pid ${pid} via WMI (outside the caller's job) on ${nodePath}`);
    return pid;
}

function spawnDaemon() {
    if (process.platform === 'win32') {
        const nodePath = prismaDevNode() || process.execPath;
        const pid = spawnDaemonOutsideJob(nodePath);
        if (pid) return pid;
        const command = [
            'Start-Process',
            '-FilePath', psQuote(nodePath),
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

function listKeepDbSupervisorPids() {
    if (process.platform !== 'win32') {
        const pid = supervisorAlive();
        return pid ? [pid] : [];
    }
    const result = spawnSync(
        'powershell.exe',
        [
            '-NoProfile',
            '-Command',
            "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'keep-db\\.js' -and $_.CommandLine -notmatch '--watch|--status|--stop|--daemon' } | ForEach-Object { $_.ProcessId }",
        ],
        { encoding: 'utf8', windowsHide: true },
    );
    const text = `${result.stdout || ''}`;
    return text
        .split(/\r?\n/)
        .map((line) => Number.parseInt(line.trim(), 10))
        .filter((pid) => Number.isInteger(pid) && pid > 0);
}

/**
 * When Postgres is healthy but the PID file points at an empty orphan (or is
 * missing), adopt a living keep-db supervisor instead of spawning another one.
 * Duplicate supervisors fighting over :51214 caused the Windows restart thrash.
 */
function adoptHealthySupervisor(preferredPid) {
    if (preferredPid && pidAlive(preferredPid)) {
        writeSupervisorPid(preferredPid);
        return preferredPid;
    }
    const candidates = listKeepDbSupervisorPids();
    const pick = candidates.find((pid) => pidAlive(pid)) || null;
    if (pick) {
        writeSupervisorPid(pick);
        log(`Adopted living keep-db supervisor pid ${pick} (PID file had drifted).`);
    }
    return pick;
}

async function ensureDaemon() {
    if (await isHealthy()) {
        const existing = supervisorAlive();
        if (existing) {
            log(`Supervisor already running (pid ${existing}) and protocol is healthy.`);
            return existing;
        }
        const adopted = adoptHealthySupervisor(null);
        if (adopted) {
            log(`Postgres was healthy with no PID file; adopted supervisor pid ${adopted}.`);
            return adopted;
        }
        log('Postgres protocol is healthy with no keep-db supervisor process; leaving DB alone.');
        return null;
    }

    const existing = supervisorAlive();
    if (existing) {
        // A living supervisor is mid-restart. Killing it here was the second restart that
        // doubled each outage (watch and supervisor both replacing prisma dev at once).
        log(`Supervisor pid ${existing} is restarting Postgres — waiting for it rather than replacing it.`);
        const recovered = await waitForHealthy(HEALTHY_WAIT_MS);
        if (recovered) {
            log(`Postgres recovered under supervisor pid ${existing}.`);
            return existing;
        }
        log(`Supervisor pid ${existing} did not recover Postgres in ${HEALTHY_WAIT_MS / 1000}s. Replacing it.`);
        killTree(existing);
        clearSupervisorPid();
        stopAdvertisedServer();
    }
    // Drop empty orphan keep-db supervisors so a fresh daemon owns the ports.
    // Only when TCP is already down — otherwise we risk killing the process that still holds data.
    if (!(await tcpOpen(DEV_PORTS.dbPort))) {
        for (const orphan of listKeepDbSupervisorPids()) {
            if (pidAlive(orphan)) {
                log(`Stopping orphan keep-db supervisor pid ${orphan} before restart.`);
                killTree(orphan);
            }
        }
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
    const probe = tcp ? await probePostgres() : 'closed';
    const protocol = probe === 'ok';
    const apiSql = await apiRunsSql();
    const healthy = tcp && (apiSql !== null ? apiSql : protocol);
    console.log(JSON.stringify({
        supervisorPid: supervisor,
        advertisedRunning: listed.advertised,
        tcpOpen: tcp,
        protocolHealthy: protocol,
        probe,
        apiRunsSql: apiSql,
        healthy,
        ports: DEV_PORTS,
        logFile: LOG_FILE,
    }, null, 2));
    process.exit(healthy ? 0 : 1);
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
    let failStreak = 0;
    let lastSupervisor = supervisorAlive();
    while (true) {
        let supervisor = supervisorAlive();
        if (lastSupervisor && supervisor !== lastSupervisor && !pidAlive(lastSupervisor)) {
            log(`Supervisor pid ${lastSupervisor} is gone. If no "exiting" line precedes this, it was killed externally or crashed natively.`);
        }
        lastSupervisor = supervisor;
        const healthy = await isHealthy();
        if (healthy) {
            failStreak = 0;
            if (!supervisor) {
                supervisor = adoptHealthySupervisor(null);
            }
        } else if (supervisor) {
            // The supervisor owns restarts. The watch only steps in when the supervisor is gone.
            failStreak = 0;
            log(`Postgres unhealthy; supervisor pid ${supervisor} is handling it.`);
        } else {
            failStreak += 1;
            const reason = 'supervisor missing';
            if (failStreak < MISSING_SUPERVISOR_CHECKS) {
                log(`Watch saw ${reason} (${failStreak}/${MISSING_SUPERVISOR_CHECKS}) — deferring restart.`);
            } else {
                log(`Supervisor/database dropped (${reason}) — restarting daemon.`);
                failStreak = 0;
                try {
                    await ensureDaemon();
                } catch (error) {
                    log(error.message || String(error));
                }
            }
        }
        await sleep(CHECK_MS);
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    // The shared database is native PostgreSQL 17. This supervisor stays in the tree for the
    // PGlite retention window, but it no longer starts. --status and --stop still work.
    if (!options.status && !options.stop && process.env.PROJECTFLO_ALLOW_PGLITE !== '1') {
        console.error('keep-db is retired. Development uses native PostgreSQL 17 (`pnpm db:check`). Starting prisma dev requires PROJECTFLO_ALLOW_PGLITE=1, and only Agent 3 does that.');
        process.exit(1);
    }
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
