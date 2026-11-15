'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { ROOT } = require('./load-env');

const BACKEND_DIR = path.join(ROOT, 'packages', 'backend');
const SERVER_NAME = 'projectflo';
const DEV_PORTS = { port: 51213, dbPort: Number(process.env.PROJECTFLO_DB_PORT || 51214), shadowPort: 51215 };
const DATABASE_NAME = 'projectflo';
const SHADOW_DATABASE_NAME = 'projectflo_shadow';
const PID_FILE = path.join(__dirname, '.prisma-keep.pid');
const LOG_FILE = path.join(__dirname, 'prisma-dev.log');
const API_HEALTH_URL = process.env.PROJECTFLO_API_HEALTH_URL || 'http://127.0.0.1:3002/api/health';

function pnpmArgs(args) {
    return ['--yes', 'pnpm@8.15.9', ...args];
}

function stripAnsi(value) {
    return String(value).replace(/\x1B\[[0-9;]*[A-Za-z]/g, '').replace(/\x1B\]8;;[^\x07]*\x07/g, '');
}

function prismaDev(args) {
    return spawnSync('npx', pnpmArgs(['--filter', 'backend', 'exec', '--', 'prisma', 'dev', ...args]), {
        cwd: BACKEND_DIR,
        encoding: 'utf8',
        shell: process.platform === 'win32',
        env: process.env,
        timeout: 8000,
        killSignal: 'SIGKILL',
    });
}

function shellArg(value) {
    const text = String(value);
    if (process.platform !== 'win32') return text;
    if (/[\s"&|<>^%]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
}

function prismaExecute(url, sql) {
    const args = pnpmArgs(['--filter', 'backend', 'exec', '--', 'prisma', 'db', 'execute', '--url', url, '--stdin']);
    return spawnSync(
        'npx',
        process.platform === 'win32' ? args.map(shellArg) : args,
        {
            cwd: BACKEND_DIR,
            encoding: 'utf8',
            shell: process.platform === 'win32',
            env: process.env,
            input: sql,
            timeout: 8000,
            killSignal: 'SIGKILL',
        },
    );
}

function tcpUrl(database) {
    return `postgres://postgres:postgres@127.0.0.1:${DEV_PORTS.dbPort}/${database}?sslmode=disable&connection_limit=3&pgbouncer=true&connect_timeout=0&max_idle_connection_lifetime=0&pool_timeout=0&socket_timeout=0`;
}

function shadowUrl(database) {
    return `postgres://postgres:postgres@localhost:${DEV_PORTS.shadowPort}/${database}?sslmode=disable&connection_limit=2`;
}

function listDevServer() {
    const result = prismaDev(['ls']);
    const text = stripAnsi(`${result.stdout || ''}\n${result.stderr || ''}`);
    return {
        advertised: /projectflo\s+running/i.test(text),
        raw: text,
        status: result.status,
    };
}

function prismaDataDir() {
    const root = process.env.LOCALAPPDATA || process.env.HOME || '';
    return path.join(root, 'prisma-dev-nodejs', 'Data');
}

function removePath(target) {
    try {
        fs.rmSync(target, { recursive: true, force: true });
    } catch {
        // ignore
    }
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

function killTree(pid) {
    if (!pid || !pidAlive(pid)) return;
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        return;
    }
    try {
        process.kill(pid, 'SIGTERM');
    } catch {
        // ignore
    }
}

function clearPrismaLocks({ force = false } = {}) {
    const dataDir = prismaDataDir();
    const serverJson = path.join(dataDir, SERVER_NAME, 'server.json');
    const streamDir = path.join(dataDir, 'durable-streams', SERVER_NAME);

    if (fs.existsSync(serverJson) && !force) {
        try {
            const state = JSON.parse(fs.readFileSync(serverJson, 'utf8'));
            if (state.pid && pidAlive(state.pid)) return false;
        } catch {
            // unreadable lock — treat as stale
        }
    }

    removePath(path.join(streamDir, 'server.lock'));
    removePath(path.join(streamDir, 'server.lock.lock'));
    if (fs.existsSync(serverJson)) {
        try {
            const state = JSON.parse(fs.readFileSync(serverJson, 'utf8'));
            if (!state.pid || !pidAlive(state.pid) || force) {
                fs.unlinkSync(serverJson);
            }
        } catch {
            removePath(serverJson);
        }
    }
    return true;
}

function tcpOpen(port, host = '127.0.0.1', timeoutMs = 1500) {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host });
        const done = (ok) => {
            socket.removeAllListeners();
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(timeoutMs, () => done(false));
        socket.once('connect', () => done(true));
        socket.once('error', () => done(false));
    });
}

/** 'ok' | 'saturated' (connection limit reached) | 'silent' (no reply) | 'closed' | 'invalid' */
function probePostgres(port = DEV_PORTS.dbPort, host = '127.0.0.1', timeoutMs = 4000) {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host });
        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            socket.removeAllListeners();
            socket.destroy();
            resolve(result);
        };
        socket.setTimeout(timeoutMs, () => finish('silent'));
        socket.once('error', () => finish('closed'));
        socket.once('close', () => finish('closed'));
        socket.once('connect', () => {
            const params = Buffer.from('user\0postgres\0database\0template1\0\0');
            const length = 8 + params.length;
            const packet = Buffer.alloc(length);
            packet.writeInt32BE(length, 0);
            packet.writeInt32BE(196608, 4);
            params.copy(packet, 8);
            socket.write(packet);
        });
        // R = authentication request, E = error response. pglite-socket answers a full server
        // (10 connections) with plain "Too many connections", which Prisma reports as P1001.
        socket.once('data', (chunk) => {
            if (chunk[0] === 0x52 || chunk[0] === 0x45) finish('ok');
            else if (String(chunk).startsWith('Too many connections')) finish('saturated');
            else finish('invalid');
        });
    });
}

async function postgresSpeaks(port, host, timeoutMs) {
    return (await probePostgres(port, host, timeoutMs)) === 'ok';
}

async function protocolHealthy() {
    const tcp = await tcpOpen(DEV_PORTS.dbPort);
    if (!tcp) return false;
    return postgresSpeaks();
}

/** true: the running API ran SELECT 1. false: it answered 503. null: no API or no answer. */
async function apiRunsSql(timeoutMs = 5000) {
    try {
        const response = await fetch(`${API_HEALTH_URL}`, { signal: AbortSignal.timeout(timeoutMs) });
        if (response.status === 200) return true;
        if (response.status === 503) return false;
        return null;
    } catch {
        return null;
    }
}

/**
 * Serving = port open and SQL gets through. The running API's SELECT 1 decides when it answers:
 * - a fresh probe can go unanswered while the API holds its connections (a false "dead");
 * - the probe only checks the handshake, which prisma dev kept answering for two minutes
 *   while every query failed with P1001 (a false "alive").
 * The handshake probe decides only when no API answers.
 */
async function isHealthy() {
    if (!(await tcpOpen(DEV_PORTS.dbPort))) return false;
    const api = await apiRunsSql(8000);
    if (api !== null) return api;
    return postgresSpeaks();
}

function readSupervisorPid() {
    try {
        const pid = Number.parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
        return Number.isNaN(pid) ? null : pid;
    } catch {
        return null;
    }
}

function writeSupervisorPid(pid) {
    fs.writeFileSync(PID_FILE, String(pid), 'utf8');
}

function clearSupervisorPid() {
    removePath(PID_FILE);
}

function supervisorAlive() {
    const pid = readSupervisorPid();
    return pidAlive(pid) ? pid : null;
}

function stopAdvertisedServer() {
    prismaDev(['stop', SERVER_NAME]);
    clearPrismaLocks({ force: true });
}

module.exports = {
    BACKEND_DIR,
    DATABASE_NAME,
    DEV_PORTS,
    LOG_FILE,
    PID_FILE,
    ROOT,
    SERVER_NAME,
    SHADOW_DATABASE_NAME,
    apiRunsSql,
    postgresSpeaks,
    probePostgres,
    clearPrismaLocks,
    clearSupervisorPid,
    isHealthy,
    killTree,
    listDevServer,
    pidAlive,
    prismaDev,
    prismaExecute,
    protocolHealthy,
    readSupervisorPid,
    shadowUrl,
    stopAdvertisedServer,
    stripAnsi,
    supervisorAlive,
    tcpOpen,
    tcpUrl,
    writeSupervisorPid,
};
