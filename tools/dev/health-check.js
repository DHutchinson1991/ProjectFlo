#!/usr/bin/env node
'use strict';

/**
 * Repeatable local stack check for Project Flo agents.
 * Does not start or stop services. Does not reset the database.
 */

const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./load-env');

const API = process.env.PROJECTFLO_API_URL || 'http://127.0.0.1:3002';
const FRONTEND_PORT = Number(process.env.PROJECTFLO_FRONTEND_PORT || 3001);
const API_PORT = Number(process.env.PROJECTFLO_API_PORT || 3002);
const DB_TARGET = require('../db/lib').currentTarget();
const DB_PORT = Number(process.env.PROJECTFLO_DB_PORT || DB_TARGET.port || 51214);
const EMAIL = process.env.ADMIN_EMAIL || 'info@dhutchinson.co.uk';
const PASSWORD = process.env.ADMIN_PASSWORD || 'ProjectFloDev!';

function tcpOpen(port, host = '127.0.0.1') {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host });
        const done = (ok) => {
            socket.removeAllListeners();
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(1500);
        socket.on('connect', () => done(true));
        socket.on('timeout', () => done(false));
        socket.on('error', () => done(false));
    });
}

function countListeners(port) {
    if (process.platform !== 'win32') {
        const result = spawnSync('sh', ['-c', `ss -lptn 'sport = :${port}' 2>/dev/null | tail -n +2 | wc -l`], {
            encoding: 'utf8',
        });
        return Number((result.stdout || '').trim()) || 0;
    }
    const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `netstat -ano | findstr LISTENING | findstr :${port}`], {
        encoding: 'utf8',
        windowsHide: true,
    });
    const lines = String(result.stdout || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    const pids = new Set();
    for (const line of lines) {
        const parts = line.split(/\s+/);
        const pid = parts[parts.length - 1];
        if (/^\d+$/.test(pid)) pids.add(pid);
    }
    return pids.size;
}

function extractJsonObject(text) {
    const start = text.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let i = start; i < text.length; i += 1) {
        const ch = text[i];
        if (inString) {
            if (escape) escape = false;
            else if (ch === '\\') escape = true;
            else if (ch === '"') inString = false;
            continue;
        }
        if (ch === '"') {
            inString = true;
            continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
            depth -= 1;
            if (depth === 0) return text.slice(start, i + 1);
        }
    }
    return null;
}

function dbStatus() {
    const result = spawnSync(process.execPath, [path.join(__dirname, 'keep-db.js'), '--status'], {
        cwd: ROOT,
        encoding: 'utf8',
        windowsHide: true,
    });
    const text = `${result.stdout || ''}\n${result.stderr || ''}`;
    const jsonText = extractJsonObject(text);
    if (!jsonText) return { raw: text.trim(), parsed: null };
    try {
        return { raw: jsonText, parsed: JSON.parse(jsonText) };
    } catch {
        return { raw: text.trim(), parsed: null };
    }
}

/** Native PostgreSQL: the service is running and a brand-new connection passes the identity check. */
async function nativeDatabaseCheck() {
    const { serviceStatus, freshClient, clientConfigFromUrl, verifyIdentity } = require('../db/lib');
    const service = serviceStatus();
    if (service.status !== 'Running') return { ok: false, detail: `postgresql-x64-17 ${service.status}` };
    let client;
    try {
        client = await freshClient(clientConfigFromUrl(DB_TARGET.url));
        const id = await verifyIdentity(client);
        return { ok: true, detail: `postgresql-x64-17 Running; new connection to ${id.db} as ${id.usr}` };
    } catch (error) {
        return { ok: false, detail: String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]') };
    } finally {
        if (client) await client.end().catch(() => {});
    }
}

async function jsonFetch(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            'content-type': 'application/json',
            ...(options.headers || {}),
        },
    });
    const text = await response.text();
    let body = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { ok: response.ok, status: response.status, body };
}

const KNOWN_INQUIRIES = (process.env.PROJECTFLO_CHECK_INQUIRIES || '298,630')
    .split(',')
    .map((id) => Number(id.trim()))
    .filter(Number.isInteger);
const MISSING_INQUIRY = 999999999;
const RELOADS = 5;

async function timed(fn) {
    const started = Date.now();
    const result = await fn().catch((error) => ({ ok: false, status: error.message }));
    return { ...result, ms: Date.now() - started };
}

async function inquiryChecks(auth, { pass, fail }) {
    const list = await jsonFetch(`${API}/api/inquiries`, { headers: auth });
    const rows = Array.isArray(list.body) ? list.body : list.body?.data || [];
    if (list.ok && rows.length > 0) pass('inquiry_list', `${rows.length} inquiries`);
    else fail('inquiry_list', `status=${list.status} rows=${rows.length}`);

    for (const id of KNOWN_INQUIRIES) {
        const detail = await jsonFetch(`${API}/api/inquiries/${id}`, { headers: auth });
        const tasks = await jsonFetch(`${API}/api/inquiries/${id}/tasks`, { headers: auth });
        if (detail.ok && detail.body?.id === id && tasks.ok) {
            pass(`inquiry_${id}`, `status=${detail.body.status} client_id=${detail.body.client_id} tasks=${Array.isArray(tasks.body) ? tasks.body.length : '?'}`);
        } else {
            fail(`inquiry_${id}`, `detail=${detail.status} tasks=${tasks.status} ${detail.body?.message || ''}`.trim());
        }
    }

    const missing = await jsonFetch(`${API}/api/inquiries/${MISSING_INQUIRY}`, { headers: auth });
    if (missing.status === 404) pass('inquiry_missing', `404 for ${MISSING_INQUIRY}`);
    else fail('inquiry_missing', `status=${missing.status} (want 404)`);

    const [firstId] = KNOWN_INQUIRIES;
    if (firstId == null) return;
    const reloads = [];
    for (let i = 0; i < RELOADS; i += 1) {
        reloads.push(await timed(() => jsonFetch(`${API}/api/inquiries/${firstId}`, { headers: auth })));
        reloads.push(await timed(async () => {
            const page = await fetch(`http://127.0.0.1:${FRONTEND_PORT}/inquiries/${firstId}`);
            return { ok: page.ok, status: page.status };
        }));
    }
    const bad = reloads.filter((r) => !r.ok);
    const slowest = Math.max(...reloads.map((r) => r.ms));
    if (bad.length === 0) pass('reloads', `${RELOADS}x API + page for inquiry ${firstId}, slowest ${slowest}ms`);
    else fail('reloads', `${bad.length}/${reloads.length} failed: ${bad.map((r) => r.status).join(', ')}`);
}

function prismaDevPids() {
    if (process.platform !== 'win32') return [];
    const query = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'prisma[\\\\/]build[\\\\/]index\\.js.*\\bdev\\b.*projectflo' } | ForEach-Object { $_.ProcessId }";
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', query], { encoding: 'utf8', windowsHide: true });
    return String(result.stdout || '').split(/\s+/).filter((pid) => /^\d+$/.test(pid));
}

/**
 * Opt-in (--outage-drill): stops prisma dev once and expects the supervisor to bring it back.
 * During the outage the API must answer 503, not 401; afterwards the same session must work.
 * Interrupts every agent on the shared database for about 15 seconds.
 */
async function outageDrill(auth, refreshToken, { pass, fail }) {
    const pids = prismaDevPids();
    if (pids.length === 0) {
        fail('outage_drill', 'prisma dev process not found');
        return;
    }
    for (const pid of pids) spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { windowsHide: true });

    let sawUnavailable = false;
    let sawUnauthorized = false;
    let recoveredAfterMs = null;
    const started = Date.now();
    while (Date.now() - started < 120000) {
        const probe = await jsonFetch(`${API}/api/inquiries/${KNOWN_INQUIRIES[0] ?? 298}`, { headers: auth })
            .catch(() => ({ ok: false, status: 'unreachable' }));
        if (probe.status === 503) sawUnavailable = true;
        if (probe.status === 401) sawUnauthorized = true;
        if (probe.ok && Date.now() - started > 3000) {
            recoveredAfterMs = Date.now() - started;
            break;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const refresh = refreshToken
        ? await jsonFetch(`${API}/api/auth/refresh`, { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) })
        : { ok: false, status: 'no token' };

    const detail = `503 seen=${sawUnavailable} 401 seen=${sawUnauthorized} recovered=${recoveredAfterMs == null ? 'no' : `${recoveredAfterMs}ms`} refresh=${refresh.status}`;
    if (recoveredAfterMs != null && !sawUnauthorized && refresh.ok) pass('outage_drill', detail);
    else fail('outage_drill', detail);
}

async function main() {
    const checks = [];
    const fail = (name, detail) => {
        checks.push({ name, ok: false, detail });
    };
    const pass = (name, detail) => {
        checks.push({ name, ok: true, detail });
    };

    if (DB_TARGET.kind === 'native-dev') {
        const native = await nativeDatabaseCheck();
        if (native.ok) pass('database', native.detail);
        else fail('database', native.detail);
    } else {
        const db = dbStatus();
        if (db.parsed?.healthy) pass('database', `supervisor=${db.parsed.supervisorPid} protocolHealthy=${db.parsed.protocolHealthy} apiRunsSql=${db.parsed.apiRunsSql}`);
        else fail('database', db.parsed ? JSON.stringify(db.parsed) : db.raw);
    }

    const frontendOpen = await tcpOpen(FRONTEND_PORT);
    if (frontendOpen) pass('frontend_tcp', `:${FRONTEND_PORT}`);
    else fail('frontend_tcp', `:${FRONTEND_PORT} closed`);

    const apiListeners = countListeners(API_PORT);
    const apiOpen = await tcpOpen(API_PORT);
    if (apiOpen && apiListeners === 1) pass('api_listener', `one process on :${API_PORT}`);
    else if (apiOpen) fail('api_listener', `${apiListeners || 'unknown'} listeners on :${API_PORT} (want 1)`);
    else fail('api_listener', `:${API_PORT} closed`);

    const dbListeners = countListeners(DB_PORT);
    if (dbListeners >= 1) pass('db_listener', `:${DB_PORT} listening`);
    else fail('db_listener', `:${DB_PORT} not listening`);

    let accessToken = null;
    let refreshToken = null;
    let brandId = null;

    if (apiOpen) {
        const health = await jsonFetch(`${API}/api/health`).catch((error) => ({ ok: false, status: error.message }));
        if (health.ok && health.body?.database === 'up') pass('api_sql', `API pid ${health.body.pid} ran SELECT 1`);
        else fail('api_sql', `status=${health.status} ${health.body?.code || ''}`.trim());

        const login = await jsonFetch(`${API}/api/auth/login`, {
            method: 'POST',
            body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
        });
        if (login.ok && login.body?.access_token && login.body?.refresh_token) {
            accessToken = login.body.access_token;
            refreshToken = login.body.refresh_token;
            pass('login', EMAIL);
        } else {
            fail('login', `status=${login.status} body=${JSON.stringify(login.body)}`);
        }

        if (refreshToken) {
            const refresh = await jsonFetch(`${API}/api/auth/refresh`, {
                method: 'POST',
                body: JSON.stringify({ refresh_token: refreshToken }),
            });
            if (refresh.ok && refresh.body?.access_token) {
                accessToken = refresh.body.access_token;
                refreshToken = refresh.body.refresh_token || null;
                pass('refresh', 'refresh_token body accepted');
            } else {
                fail('refresh', `status=${refresh.status} body=${JSON.stringify(refresh.body)}`);
            }
        }

        if (accessToken) {
            const brands = await jsonFetch(`${API}/api/brands`, {
                headers: { authorization: `Bearer ${accessToken}` },
            });
            const list = Array.isArray(brands.body) ? brands.body : brands.body?.data || [];
            const moonrise = list.find((b) => /moonrise/i.test(b?.name || '')) || list[0];
            if (brands.ok && moonrise?.id != null) {
                brandId = moonrise.id;
                pass('brands', `${moonrise.name} id=${moonrise.id}`);
            } else {
                fail('brands', `status=${brands.status}`);
            }
        }

        if (accessToken && brandId != null) {
            const auth = { authorization: `Bearer ${accessToken}`, 'x-brand-context': String(brandId) };
            await inquiryChecks(auth, { pass, fail });
            if (process.argv.includes('--outage-drill')) {
                await outageDrill(auth, refreshToken, { pass, fail });
            }
        }
    }

    const ok = checks.every((c) => c.ok);
    const report = {
        ok,
        checkedAt: new Date().toISOString(),
        scope: 'Startup, auth and inquiry retrieval only. A pass does not prove every studio feature works.',
        checks,
    };
    console.log(JSON.stringify(report, null, 2));
    process.exit(ok ? 0 : 1);
}

main().catch((error) => {
    console.error(JSON.stringify({ ok: false, error: String(error?.stack || error) }, null, 2));
    process.exit(1);
});
