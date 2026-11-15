'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { BACKEND_DIR, MIGRATIONS_DIR, ROLES, nativeUrl } = require('./lib');

const PRISMA_CLI = path.join(BACKEND_DIR, 'node_modules', 'prisma', 'build', 'index.js');

function redact(text) {
    return String(text || '').replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]');
}

/** Runs the Prisma CLI with explicit URLs in the child environment only. */
function prisma(args, { env = {}, timeoutMs = 5 * 60 * 1000 } = {}) {
    const r = spawnSync(process.execPath, [PRISMA_CLI, ...args], {
        cwd: BACKEND_DIR,
        encoding: 'utf8',
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1', ...env },
    });
    return { status: r.status, stdout: redact(r.stdout), stderr: redact(r.stderr) };
}

/** The disposable native shadow database, owned by the app role. */
function shadowUrl() {
    return nativeUrl('projectflo_shadow', ROLES.app);
}

/** A temporary migrations directory holding only the named migrations. */
function migrationsSubset(names) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-migrations-'));
    fs.copyFileSync(path.join(MIGRATIONS_DIR, 'migration_lock.toml'), path.join(dir, 'migration_lock.toml'));
    for (const name of names) fs.cpSync(path.join(MIGRATIONS_DIR, name), path.join(dir, name), { recursive: true });
    return dir;
}

/**
 * Drift = the database schema differs from what its applied migrations produce.
 * `prisma migrate diff --exit-code`: 0 no difference, 2 difference, 1 error.
 */
function driftCheck(databaseUrl, appliedNames) {
    const dir = migrationsSubset(appliedNames);
    try {
        const r = prisma(['migrate', 'diff', '--from-migrations', dir, '--to-url', databaseUrl, '--shadow-database-url', shadowUrl(), '--script', '--exit-code']);
        if (r.status === 0) return { drift: false, detail: 'database schema equals its applied migrations' };
        if (r.status === 2) return { drift: true, detail: 'database schema differs from its applied migrations', sql: r.stdout.trim().slice(0, 4000) };
        return { drift: null, detail: `drift check could not run: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | ')}` };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/** Database compared with schema.prisma (uncommitted model edits show up here). */
function schemaFileDiff(databaseUrl) {
    const r = prisma(['migrate', 'diff', '--from-url', databaseUrl, '--to-schema-datamodel', path.join(BACKEND_DIR, 'prisma', 'schema.prisma'), '--script', '--exit-code']);
    return { status: r.status, differs: r.status === 2, sql: r.stdout.trim().slice(0, 4000), error: r.status === 1 ? r.stderr.trim().split('\n').slice(-3).join(' | ') : null };
}

module.exports = { PRISMA_CLI, driftCheck, migrationsSubset, prisma, redact, schemaFileDiff, shadowUrl };
