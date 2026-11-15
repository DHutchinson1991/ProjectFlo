'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ROOT, parseEnvFile } = require('../dev/load-env');

const BACKEND_DIR = path.join(ROOT, 'packages', 'backend');
const BACKEND_ENV = path.join(BACKEND_DIR, '.env');
const ROOT_ENV = path.join(ROOT, '.env');
const MIGRATIONS_DIR = path.join(BACKEND_DIR, 'prisma', 'migrations');
const PG_BIN = process.env.PROJECTFLO_PG_BIN || 'C:\\Program Files\\PostgreSQL\\17\\bin';
const PG_SERVICE = 'postgresql-x64-17';
const SECRETS_DIR = path.join(process.env.LOCALAPPDATA || os.homedir(), 'ProjectFlo', 'secrets');
const OPS_DIR = process.env.PROJECTFLO_OPS_DIR || 'E:\\ProjectFloBackups';
const OFFSITE_DIR = process.env.PROJECTFLO_OFFSITE_DIR || 'M:\\ProjectFloBackups';

/** Database names on the native service and what each is for. */
const NATIVE_DATABASES = {
    projectflo_dev: 'shared development',
    projectflo_shadow: 'Prisma shadow',
    projectflo_test: 'tests',
    projectflo_rehearsal: 'migration rehearsal',
    projectflo_restore_check: 'backup restore verification',
};
const DEV_MARKER = 'projectflo:local-development';
const ROLES = { owner: 'projectflo_migrator', app: 'projectflo_app', monitor: 'projectflo_monitor' };
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const PGLITE_PORTS = new Set([51213, 51214, 51215]);

function parseUrl(url) {
    if (!url) return null;
    try {
        const u = new URL(url);
        return {
            host: u.hostname,
            port: Number(u.port || 5432),
            database: decodeURIComponent(u.pathname.replace(/^\//, '')),
            user: decodeURIComponent(u.username),
            params: Object.fromEntries(u.searchParams),
        };
    } catch {
        return null;
    }
}

/**
 * Classifies a connection target without connecting.
 * production: anything not on this machine. pglite: the retired `prisma dev` server.
 * native-dev: the shared development database on the local service.
 */
function classifyUrl(url) {
    const p = parseUrl(url);
    if (!p) return { kind: 'invalid', reason: 'not a postgres URL' };
    if (/render\.com|amazonaws\.com|neon\.tech|supabase\.co|azure\.com/i.test(p.host)) {
        return { kind: 'production', reason: `remote host ${p.host}`, ...p };
    }
    if (!LOCAL_HOSTS.has(p.host)) return { kind: 'production', reason: `non-local host ${p.host}`, ...p };
    if (PGLITE_PORTS.has(p.port) || p.params.pgbouncer === 'true') return { kind: 'pglite', reason: `prisma dev port ${p.port}`, ...p };
    if (p.port !== 5432) return { kind: 'unknown', reason: `unexpected local port ${p.port}`, ...p };
    if (p.database === 'projectflo_dev') return { kind: 'native-dev', reason: 'native shared development database', ...p };
    if (NATIVE_DATABASES[p.database]) return { kind: 'native-other', reason: NATIVE_DATABASES[p.database], ...p };
    return { kind: 'unknown', reason: `unexpected database ${p.database}`, ...p };
}

function redactUrl(url) {
    return String(url || '').replace(/\/\/[^@/]*@/, '//[credentials]@');
}

function backendEnv() {
    return parseEnvFile(BACKEND_ENV);
}

function rootEnv() {
    return parseEnvFile(ROOT_ENV);
}

/** Database mode of the checkout, read from packages/backend/.env. */
function currentTarget() {
    const env = backendEnv();
    const url = process.env.PROJECTFLO_DATABASE_URL_OVERRIDE || env.DATABASE_URL;
    return { url, shadowUrl: env.SHADOW_DATABASE_URL, ...classifyUrl(url) };
}

function runPowerShell(script, input) {
    return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        encoding: 'utf8',
        input,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
    });
}

/** Secrets are DPAPI-encrypted for the current Windows user. They are never printed. */
function secretPath(name) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`bad secret name ${name}`);
    return path.join(SECRETS_DIR, `${name}.dpapi`);
}

function writeSecret(name, value) {
    fs.mkdirSync(SECRETS_DIR, { recursive: true });
    const result = runPowerShell(
        '$v = [Console]::In.ReadToEnd(); ConvertTo-SecureString -String $v -AsPlainText -Force | ConvertFrom-SecureString',
        value,
    );
    if (result.status !== 0 || !result.stdout.trim()) throw new Error(`could not protect secret ${name}`);
    fs.writeFileSync(secretPath(name), result.stdout.trim(), 'utf8');
}

function readSecret(name, { required = true } = {}) {
    const file = secretPath(name);
    if (!fs.existsSync(file)) {
        if (required) throw new Error(`secret ${name} is not provisioned (${file}). Ask Agent 3.`);
        return null;
    }
    const result = runPowerShell(
        '$b = [Console]::In.ReadToEnd().Trim(); $s = ConvertTo-SecureString $b; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))',
        fs.readFileSync(file, 'utf8'),
    );
    if (result.status !== 0) throw new Error(`could not read secret ${name} for this Windows user`);
    return result.stdout.replace(/\r?\n$/, '');
}

function nativeConfig(database, role) {
    const secretByRole = {
        [ROLES.owner]: () => readSecret('pg-migrator'),
        [ROLES.monitor]: () => readSecret('pg-monitor'),
        postgres: () => readSecret('pg-superuser'),
        [ROLES.app]: () => rootEnv().PROJECTFLO_PG_APP_PASSWORD,
    };
    if (!secretByRole[role]) throw new Error(`unknown role ${role}`);
    return {
        host: '127.0.0.1',
        port: 5432,
        database,
        user: role,
        password: secretByRole[role](),
        connectionTimeoutMillis: 5000,
        statement_timeout: 60000,
        application_name: 'projectflo-ops',
    };
}

function nativeUrl(database, role, params = '') {
    const cfg = nativeConfig(database, role);
    return `postgresql://${encodeURIComponent(cfg.user)}:${encodeURIComponent(cfg.password)}@127.0.0.1:5432/${database}${params}`;
}

function pg() {
    try {
        return require('pg');
    } catch {
        throw new Error('The `pg` package is missing. Run `pnpm install` at the repository root.');
    }
}

/** A brand-new connection, never a pooled one. */
async function freshClient(config) {
    const { Client } = pg();
    const client = new Client(config);
    await client.connect();
    return client;
}

function clientConfigFromUrl(url) {
    const p = parseUrl(url);
    const u = new URL(url);
    return {
        host: p.host,
        port: p.port,
        database: p.database,
        user: p.user,
        password: decodeURIComponent(u.password),
        ssl: false,
        connectionTimeoutMillis: 5000,
        application_name: 'projectflo-ops',
    };
}

function serviceStatus() {
    if (process.platform !== 'win32') return { exists: false, status: 'unsupported' };
    const r = runPowerShell(`$s = Get-Service -Name '${PG_SERVICE}' -ErrorAction SilentlyContinue; if ($s) { "$($s.Status)|$($s.StartType)" }`);
    const [status, startType] = String(r.stdout || '').trim().split('|');
    return { exists: Boolean(status), status: status || 'missing', startType: startType || null };
}

/**
 * Proves which server and database a connection reached, using the server's own answers.
 * Throws with a plain reason when anything differs from the expected shared development database.
 */
async function verifyIdentity(client, { database = 'projectflo_dev', marker = DEV_MARKER } = {}) {
    const { rows } = await client.query(`
        SELECT current_database() AS db, current_user AS usr, current_setting('server_version_num')::int AS ver,
               coalesce(host(inet_server_addr()), 'local-socket') AS addr, inet_server_port() AS port,
               shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS marker`);
    const row = rows[0];
    const problems = [];
    if (row.db !== database) problems.push(`connected to database ${row.db}, expected ${database}`);
    if (row.ver < 170000 || row.ver >= 180000) problems.push(`server version ${row.ver}, expected PostgreSQL 17`);
    if (!['127.0.0.1', '::1', 'local-socket'].includes(row.addr)) problems.push(`server address ${row.addr} is not local`);
    if (marker && row.marker !== marker) problems.push(`database comment is ${JSON.stringify(row.marker)}, expected ${marker}`);
    if (problems.length) {
        const error = new Error(`Database identity check failed: ${problems.join('; ')}`);
        error.identity = row;
        throw error;
    }
    return row;
}

/** Migration folders on disk with Prisma's checksum (sha256 of migration.sql). */
function migrationFolders() {
    const crypto = require('crypto');
    return fs
        .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => {
            const file = path.join(MIGRATIONS_DIR, d.name, 'migration.sql');
            const sql = fs.existsSync(file) ? fs.readFileSync(file) : null;
            return { name: d.name, file, checksum: sql ? crypto.createHash('sha256').update(sql).digest('hex') : null };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** Compares `_prisma_migrations` with the folders. Pure; used by status, apply and tests. */
function compareMigrationHistory(folders, rows) {
    const byName = new Map(rows.map((r) => [r.migration_name, r]));
    const folderNames = new Set(folders.map((f) => f.name));
    const applied = [];
    const pending = [];
    const checksumMismatch = [];
    const failed = [];
    for (const f of folders) {
        const row = byName.get(f.name);
        if (!row) {
            pending.push(f.name);
            continue;
        }
        if (!row.finished_at || row.rolled_back_at) failed.push(f.name);
        else applied.push(f.name);
        if (row.checksum !== f.checksum) checksumMismatch.push(f.name);
    }
    const unknownApplied = rows.filter((r) => !folderNames.has(r.migration_name)).map((r) => r.migration_name);
    const ok = !checksumMismatch.length && !failed.length && !unknownApplied.length;
    return { ok, applied, pending, checksumMismatch, failed, unknownApplied };
}

async function readMigrationRows(client) {
    const { rows } = await client.query(
        'SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count FROM public._prisma_migrations ORDER BY started_at',
    );
    return rows;
}

function pgTool(name) {
    const exe = path.join(PG_BIN, process.platform === 'win32' ? `${name}.exe` : name);
    if (!fs.existsSync(exe)) throw new Error(`${name} not found at ${exe}`);
    return exe;
}

/** Runs a PostgreSQL client tool with the password in the child environment only. */
function runPgTool(name, args, { password, timeoutMs = 10 * 60 * 1000, input } = {}) {
    return spawnSync(pgTool(name), args, {
        encoding: 'utf8',
        windowsHide: true,
        input,
        timeout: timeoutMs,
        maxBuffer: 256 * 1024 * 1024,
        env: { ...process.env, PGPASSWORD: password || '', PGSSLMODE: 'disable', PGGSSENCMODE: 'disable', PGCONNECT_TIMEOUT: '10' },
    });
}

function stamp(date = new Date()) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function sha256File(file) {
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256');
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(1024 * 1024);
    try {
        let n;
        while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
    } finally {
        fs.closeSync(fd);
    }
    return hash.digest('hex');
}

function writeJson(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, file);
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return null;
    }
}

function quoteIdent(name) {
    return `"${String(name).replace(/"/g, '""')}"`;
}

module.exports = {
    BACKEND_DIR,
    BACKEND_ENV,
    DEV_MARKER,
    MIGRATIONS_DIR,
    NATIVE_DATABASES,
    OFFSITE_DIR,
    OPS_DIR,
    PG_BIN,
    PG_SERVICE,
    ROLES,
    ROOT,
    ROOT_ENV,
    SECRETS_DIR,
    backendEnv,
    classifyUrl,
    clientConfigFromUrl,
    compareMigrationHistory,
    currentTarget,
    freshClient,
    migrationFolders,
    nativeConfig,
    nativeUrl,
    parseUrl,
    pg,
    quoteIdent,
    readJson,
    readMigrationRows,
    readSecret,
    redactUrl,
    rootEnv,
    runPgTool,
    runPowerShell,
    serviceStatus,
    sha256File,
    stamp,
    verifyIdentity,
    writeJson,
    writeSecret,
};
