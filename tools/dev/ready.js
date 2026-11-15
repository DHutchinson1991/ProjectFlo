#!/usr/bin/env node

/**
 * Agent / local studio bootstrap.
 *
 * Docker is not the local database anymore. This starts the detached
 * Prisma Postgres supervisor (`keep-db.js`), writes env files, applies
 * the schema, seeds Moonrise when needed, and logs in as the global admin.
 *
 * Usage:
 *   node tools/dev/ready.js
 *   node tools/dev/ready.js --db-only
 *   node tools/dev/ready.js --skip-seed
 *   node tools/dev/ready.js --force-seed
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv } = require('./load-env');

const BACKEND_DIR = path.join(ROOT, 'packages', 'backend');
const FRONTEND_DIR = path.join(ROOT, 'packages', 'frontend');
const DEV_PORTS = { port: 51213, dbPort: 51214, shadowPort: 51215 };
const DATABASE_NAME = 'projectflo';
const SHADOW_DATABASE_NAME = 'projectflo_shadow';
const DEFAULTS = {
    ADMIN_EMAIL: 'info@dhutchinson.co.uk',
    ADMIN_PASSWORD: 'ProjectFloDev!',
    ADMIN_SEED_PASSWORD: 'ProjectFloDev!',
    API_BASE_URL: 'http://localhost:3002',
    JWT_SECRET: 'projectflo-local-dev-jwt-secret',
    JWT_REFRESH_SECRET: 'projectflo-local-dev-refresh-secret',
};

function parseArgs(argv) {
    return {
        dbOnly: argv.includes('--db-only'),
        skipSeed: argv.includes('--skip-seed'),
        forceSeed: argv.includes('--force-seed'),
    };
}

function log(message) {
    console.log(message);
}

function shellArg(value) {
    const text = String(value);
    if (process.platform !== 'win32') return text;
    // cmd.exe treats & | < > ^ as operators when shell:true does not quote args.
    if (/[\s"&|<>^%]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
}

function run(command, args, options = {}) {
    const useShell = process.platform === 'win32';
    const result = spawnSync(useShell && /\s/.test(command) ? `"${command}"` : command, useShell ? args.map(shellArg) : args, {
        cwd: options.cwd || ROOT,
        encoding: 'utf8',
        shell: useShell,
        env: { ...process.env, ...(options.env || {}) },
        input: options.input,
        stdio: options.stdio || 'pipe',
    });
    if (result.status !== 0 && options.throwOnError !== false) {
        const output = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
        throw new Error(`${command} ${args.join(' ')} failed${output ? `:\n${output}` : ''}`);
    }
    return result;
}

function pnpmArgs(args) {
    return ['--yes', 'pnpm@8.15.9', ...args];
}

function copyIfMissing(examplePath, destPath) {
    if (fs.existsSync(destPath)) return false;
    fs.copyFileSync(examplePath, destPath);
    return true;
}

function upsertEnvValue(filePath, key, value) {
    const line = `${key}=${value}`;
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, `${line}\n`, 'utf8');
        return;
    }
    const current = fs.readFileSync(filePath, 'utf8');
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    const next = pattern.test(current) ? current.replace(pattern, line) : `${current.replace(/\s*$/, '')}\n${line}\n`;
    fs.writeFileSync(filePath, next, 'utf8');
}

function ensureEnvFiles() {
    const created = [];
    if (copyIfMissing(path.join(ROOT, 'env.example'), path.join(ROOT, '.env'))) created.push('.env');
    if (copyIfMissing(path.join(BACKEND_DIR, 'env.example'), path.join(BACKEND_DIR, '.env'))) created.push('packages/backend/.env');
    if (copyIfMissing(path.join(FRONTEND_DIR, 'env.example'), path.join(FRONTEND_DIR, '.env.local'))) {
        created.push('packages/frontend/.env.local');
    }
    if (created.length) log(`Created ${created.join(', ')} from examples.`);
    loadEnv({ override: false });
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (!process.env[key]) process.env[key] = value;
    }
}

function startDevServer() {
    log('Starting local Prisma Postgres supervisor (survives closed terminals)...');
    // shell:true splits "C:\Program Files\..." into a bad command. Node's path is absolute.
    const started = spawnSync(process.execPath, [path.join(__dirname, 'keep-db.js'), '--daemon'], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: 'inherit',
        env: process.env,
    });
    if (started.status !== 0) {
        throw new Error('Local Prisma Postgres supervisor failed. Check tools/dev/prisma-dev.log');
    }
}

function tcpUrl(database) {
    return `postgres://postgres:postgres@127.0.0.1:${DEV_PORTS.dbPort}/${database}?sslmode=disable&connection_limit=3&pgbouncer=true&connect_timeout=0&max_idle_connection_lifetime=0&pool_timeout=0&socket_timeout=0`;
}

function shadowUrl(database) {
    return `postgres://postgres:postgres@localhost:${DEV_PORTS.shadowPort}/${database}?sslmode=disable&connection_limit=2`;
}

function prismaExecute(url, sql) {
    return run(
        'npx',
        pnpmArgs(['--filter', 'backend', 'exec', 'prisma', 'db', 'execute', '--url', url, '--stdin']),
        { cwd: BACKEND_DIR, input: sql, throwOnError: false },
    );
}

function ensureAppDatabases() {
    const adminUrl = tcpUrl('template1');
    for (const name of [DATABASE_NAME, SHADOW_DATABASE_NAME]) {
        const created = prismaExecute(adminUrl, `CREATE DATABASE ${name};`);
        const output = `${created.stdout || ''} ${created.stderr || ''}`;
        if (created.status === 0) {
            log(`Created database ${name}.`);
        } else if (/already exists/i.test(output)) {
            log(`Database ${name} already exists.`);
        } else {
            log(`Could not create ${name} via prisma db execute; using TCP URL anyway.`);
        }
    }
}

function writeDatabaseUrls() {
    const databaseUrl = tcpUrl(DATABASE_NAME);
    const shadowDatabaseUrl = shadowUrl(SHADOW_DATABASE_NAME);
    const backendEnv = path.join(BACKEND_DIR, '.env');
    upsertEnvValue(backendEnv, 'DATABASE_URL', `"${databaseUrl}"`);
    upsertEnvValue(backendEnv, 'SHADOW_DATABASE_URL', `"${shadowDatabaseUrl}"`);
    process.env.DATABASE_URL = databaseUrl;
    process.env.SHADOW_DATABASE_URL = shadowDatabaseUrl;
    log(`DATABASE_URL → ${databaseUrl}`);
}

async function canConnect(url) {
    try {
        const result = prismaExecute(url, 'SELECT 1;');
        return result.status === 0;
    } catch {
        return false;
    }
}

function ensureDatabase() {
    const existing = process.env.DATABASE_URL;
    if (existing && !existing.includes('51214') && !existing.includes('prisma+postgres')) {
        log('Using existing DATABASE_URL from env.');
        return;
    }

    startDevServer();
    log('Local Prisma Postgres is running (projectflo).');
    ensureAppDatabases();
    writeDatabaseUrls();
}

function prisma(args) {
    return run('npx', pnpmArgs(['--filter', 'backend', 'exec', 'prisma', ...args]), {
        cwd: BACKEND_DIR,
        stdio: 'inherit',
        env: {
            DATABASE_URL: process.env.DATABASE_URL,
            SHADOW_DATABASE_URL: process.env.SHADOW_DATABASE_URL,
            ADMIN_EMAIL: process.env.ADMIN_EMAIL,
            ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
            ADMIN_SEED_PASSWORD: process.env.ADMIN_SEED_PASSWORD,
        },
    });
}

function ensureSharedPackage() {
    log('Building @projectflo/shared...');
    run('npx', pnpmArgs(['--filter', '@projectflo/shared', 'build']), { stdio: 'inherit' });
}

/**
 * Never pushes or resets: the shared database's schema changes only through Agent 3's migration
 * procedure. A brand-new empty local database gets the existing migrations with `migrate deploy`.
 */
async function publicTableCount(url) {
    const { freshClient, clientConfigFromUrl } = require('../db/lib');
    const client = await freshClient(clientConfigFromUrl(url));
    try {
        return (await client.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
    } finally {
        await client.end();
    }
}

async function ensureSchema() {
    log('Generating Prisma client...');
    run(process.execPath, [path.join(ROOT, 'tools', 'db', 'generate.js')], { stdio: 'inherit' });
    if ((await publicTableCount(process.env.DATABASE_URL)) === 0) {
        log('Empty local database: applying the existing migrations (migrate deploy)...');
        prisma(['migrate', 'deploy']);
        return;
    }
    log('Schema is managed by migrations. Status:');
    run(process.execPath, [path.join(ROOT, 'tools', 'db', 'migrations-status.js'), '--no-drift'], { stdio: 'inherit', throwOnError: false });
}

function moonriseExists() {
    const result = prismaExecute(
        process.env.DATABASE_URL,
        `SELECT name FROM brands WHERE name ILIKE '%moonrise%' LIMIT 1;`,
    );
    return result.status === 0 && /moonrise/i.test(`${result.stdout || ''} ${result.stderr || ''}`);
}

function ensureSeed(force) {
    if (!force && moonriseExists()) {
        log('Moonrise Films already seeded.');
        return;
    }
    log('Seeding system + Moonrise Films...');
    run('npx', pnpmArgs(['db:seed']), {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
            DATABASE_URL: process.env.DATABASE_URL,
            SHADOW_DATABASE_URL: process.env.SHADOW_DATABASE_URL,
            ADMIN_EMAIL: process.env.ADMIN_EMAIL,
            ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
            ADMIN_SEED_PASSWORD: process.env.ADMIN_SEED_PASSWORD,
        },
    });
}

async function loginIfBackendUp() {
    const baseURL = process.env.API_BASE_URL || DEFAULTS.API_BASE_URL;
    try {
        const response = await fetch(`${baseURL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: process.env.ADMIN_EMAIL,
                password: process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD,
            }),
        });
        if (!response.ok) {
            log(`Backend is up but login failed (${response.status}). Start seed or check password.`);
            return null;
        }
        const auth = await response.json();
        const brandsRes = await fetch(`${baseURL}/api/brands`, {
            headers: { Authorization: `Bearer ${auth.access_token}` },
        });
        const brandsPayload = brandsRes.ok ? await brandsRes.json() : [];
        const brands = Array.isArray(brandsPayload) ? brandsPayload : brandsPayload.data || brandsPayload.brands || [];
        const moonrise = brands.find((brand) => /moonrise/i.test(brand?.name || ''));
        const tokenDir = path.join(ROOT, '.auth', 'tokens');
        fs.mkdirSync(tokenDir, { recursive: true });
        fs.writeFileSync(path.join(tokenDir, 'development.txt'), auth.access_token, 'utf8');
        log(`Logged in as ${auth.user?.email || process.env.ADMIN_EMAIL}`);
        if (moonrise) log(`Moonrise brand id: ${moonrise.id}`);
        return { auth, moonrise };
    } catch {
        log('Backend is not running yet. After `pnpm dev`, open http://localhost:3001/login — fields are prefilled.');
        return null;
    }
}

function printSummary(session) {
    log('');
    log('Studio access');
    log(`  Email     ${process.env.ADMIN_EMAIL}`);
    log(`  Password  ${process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD}`);
    log('  Brand     Moonrise Films (auto-selected)');
    log('  Frontend  http://localhost:3001/inquiries');
    log('  Backend   http://localhost:3002');
    log(`  Database  ${require('../db/lib').currentTarget().kind === 'native-dev' ? 'native PostgreSQL 17 service, projectflo_dev' : 'local Prisma Postgres via `prisma dev` (retired at the PostgreSQL 17 cutover)'}; check with \`pnpm db:check\``);
    if (session?.moonrise) {
        log('');
        log('Browser console (already-open tab):');
        log(`  localStorage.setItem('authToken','${session.auth.access_token}'); localStorage.setItem('refreshToken','${session.auth.refresh_token || ''}'); localStorage.setItem('projectflo_current_brand','${session.moonrise.id}'); localStorage.setItem('userProfile', '${JSON.stringify({
            id: session.auth.user?.id,
            email: session.auth.user?.email,
            roles: session.auth.user?.roles || ['Global Admin'],
            role: session.auth.user?.roles?.[0] || 'Global Admin',
        })}'); localStorage.removeItem('projectflo_session_only_flag'); document.cookie='projectflo_session_only=; Path=/; Max-Age=0; SameSite=Lax'; location.assign('/inquiries');`);
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    ensureEnvFiles();
    ensureDatabase();
    if (!(await canConnect(process.env.DATABASE_URL))) {
        throw new Error(`Cannot query ${process.env.DATABASE_URL}`);
    }
    log('Database connection OK.');
    if (options.dbOnly) {
        printSummary(null);
        return;
    }
    ensureSharedPackage();
    await ensureSchema();
    if (!options.skipSeed) ensureSeed(options.forceSeed);
    const session = await loginIfBackendUp();
    printSummary(session);
}

main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
});
