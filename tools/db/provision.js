#!/usr/bin/env node
'use strict';

/**
 * Agent 3 only. Idempotent role, ownership and privilege setup on the native PostgreSQL 17 service.
 *
 *   node tools/db/provision.js                 roles, secrets, databases, owners, grants, markers
 *   node tools/db/provision.js --grants <db>   re-apply table/sequence grants (after a migration)
 *
 * Roles:
 *   projectflo_migrator  owns the shared databases and every schema object; the only role that can run DDL there.
 *   projectflo_app       the application: data changes only (no CREATE, ALTER, DROP, TRUNCATE), read-only _prisma_migrations.
 *   projectflo_monitor   pg_monitor membership for health checks; no table access.
 * projectflo_shadow and projectflo_test are disposable and owned by projectflo_app so feature agents
 * can generate migration SQL and run tests without elevated credentials.
 *
 * Elevated passwords live only in the DPAPI store (%LOCALAPPDATA%\ProjectFlo\secrets). Never printed.
 */

const crypto = require('crypto');
const { DEV_MARKER, NATIVE_DATABASES, ROLES, freshClient, nativeConfig, quoteIdent, readSecret, rootEnv, writeSecret } = require('./lib');

const OWNED_BY_MIGRATOR = ['projectflo_dev', 'projectflo_rehearsal', 'projectflo_restore_check'];
const OWNED_BY_APP = ['projectflo_shadow', 'projectflo_test'];
const MARKERS = {
    projectflo_dev: DEV_MARKER,
    projectflo_rehearsal: 'projectflo:rehearsal',
    projectflo_restore_check: 'projectflo:restore-check',
    projectflo_shadow: 'projectflo:shadow',
    projectflo_test: 'projectflo:test',
};

function ensureSuperuserSecret() {
    if (readSecret('pg-superuser', { required: false })) return;
    const legacy = rootEnv().PROJECTFLO_PG_SUPERUSER_PASSWORD;
    if (!legacy) throw new Error('No superuser secret and no PROJECTFLO_PG_SUPERUSER_PASSWORD to import.');
    writeSecret('pg-superuser', legacy);
    console.log('Imported the superuser password into the DPAPI store. Remove PROJECTFLO_PG_SUPERUSER_PASSWORD from the root .env.');
}

function ensureGeneratedSecret(name) {
    const existing = readSecret(name, { required: false });
    if (existing) return { value: existing, created: false };
    const value = crypto.randomBytes(24).toString('base64url');
    writeSecret(name, value);
    return { value, created: true };
}

async function superClient(database = 'postgres') {
    const client = await freshClient(nativeConfig(database, 'postgres'));
    // Keep password-bearing statements out of the server log.
    await client.query('SET log_min_duration_statement = -1');
    await client.query("SET log_statement = 'none'");
    return client;
}

async function ensureRole(client, role, password, options) {
    const exists = (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount > 0;
    const verb = exists ? 'ALTER' : 'CREATE';
    await client.query(`${verb} ROLE ${quoteIdent(role)} ${options} PASSWORD ${client.escapeLiteral(password)}`);
    return !exists;
}

/** Table and sequence privileges for the app and monitor roles. Safe to repeat. */
async function applyGrants(client) {
    const app = quoteIdent(ROLES.app);
    const owner = quoteIdent(ROLES.owner);
    const monitor = quoteIdent(ROLES.monitor);
    await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await client.query(`GRANT USAGE ON SCHEMA public TO ${app}, ${monitor}`);
    await client.query(`REVOKE CREATE ON SCHEMA public FROM ${app}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${app}`);
    await client.query(`REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM ${app}`);
    await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${app}`);
    await client.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${app}`);
    await client.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${app}`);
    const hasHistory = (await client.query("SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS ok")).rows[0].ok;
    if (hasHistory) {
        await client.query(`REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public._prisma_migrations FROM ${app}`);
        await client.query(`GRANT SELECT ON public._prisma_migrations TO ${app}`);
    }
}

async function ensureDatabase(admin, db) {
    const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db])).rowCount > 0;
    if (exists) return;
    const owner = OWNED_BY_MIGRATOR.includes(db) ? ROLES.owner : ROLES.app;
    await admin.query(`CREATE DATABASE ${quoteIdent(db)} OWNER ${quoteIdent(owner)} ENCODING 'UTF8' LOCALE 'C' TEMPLATE template0`);
    console.log(`created database ${db}`);
}

/** Objects created by the app role move to the migrator. REASSIGN also moves database ownership; owners are reset afterwards. */
async function reassignObjects(db) {
    const client = await superClient(db);
    try {
        await client.query(`REASSIGN OWNED BY ${quoteIdent(ROLES.app)} TO ${quoteIdent(ROLES.owner)}`);
    } finally {
        await client.end();
    }
}

async function provisionDatabase(db) {
    const owner = OWNED_BY_MIGRATOR.includes(db) ? ROLES.owner : ROLES.app;
    const client = await superClient(db);
    try {
        await client.query(`ALTER DATABASE ${quoteIdent(db)} OWNER TO ${quoteIdent(owner)}`);
        await client.query(`ALTER SCHEMA public OWNER TO pg_database_owner`);
        await client.query(`REVOKE ALL ON DATABASE ${quoteIdent(db)} FROM PUBLIC`);
        await client.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${quoteIdent(db)} TO ${quoteIdent(ROLES.app)}`);
        await client.query(`GRANT CONNECT ON DATABASE ${quoteIdent(db)} TO ${quoteIdent(ROLES.monitor)}, ${quoteIdent(ROLES.owner)}`);
        await client.query(`COMMENT ON DATABASE ${quoteIdent(db)} IS ${client.escapeLiteral(MARKERS[db])}`);
        if (OWNED_BY_MIGRATOR.includes(db)) await applyGrants(client);
    } finally {
        await client.end();
    }
    return owner;
}

async function main() {
    const args = process.argv.slice(2);
    ensureSuperuserSecret();

    if (args[0] === '--grants') {
        const db = args[1];
        if (!OWNED_BY_MIGRATOR.includes(db)) throw new Error(`--grants needs one of ${OWNED_BY_MIGRATOR.join(', ')}`);
        const client = await freshClient(nativeConfig(db, ROLES.owner));
        try {
            await applyGrants(client);
        } finally {
            await client.end();
        }
        console.log(`grants applied in ${db}`);
        return;
    }

    const migrator = ensureGeneratedSecret('pg-migrator');
    const monitor = ensureGeneratedSecret('pg-monitor');
    const appPassword = rootEnv().PROJECTFLO_PG_APP_PASSWORD;
    if (!appPassword) throw new Error('PROJECTFLO_PG_APP_PASSWORD is missing from the root .env');

    const admin = await superClient('postgres');
    try {
        await ensureRole(admin, ROLES.owner, migrator.value, 'LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10');
        await ensureRole(admin, ROLES.monitor, monitor.value, 'LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5');
        await ensureRole(admin, ROLES.app, appPassword, 'LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 60');
        await admin.query(`GRANT pg_monitor TO ${quoteIdent(ROLES.monitor)}`);
        // A forgotten open transaction must not hold row locks for the whole team.
        await admin.query(`ALTER ROLE ${quoteIdent(ROLES.app)} SET idle_in_transaction_session_timeout = '10min'`);
        for (const db of Object.keys(NATIVE_DATABASES)) await ensureDatabase(admin, db);
        for (const db of OWNED_BY_MIGRATOR) await reassignObjects(db);
        const owners = {};
        for (const db of Object.keys(NATIVE_DATABASES)) owners[db] = await provisionDatabase(db);
        const summary = Object.entries(owners).map(([db, owner]) => `${db}=${owner}`).join(' ');
        console.log(`roles: ${ROLES.owner}${migrator.created ? ' (new)' : ''}, ${ROLES.app}, ${ROLES.monitor}${monitor.created ? ' (new)' : ''}`);
        console.log(`owners: ${summary}`);
        console.log('PROVISION_OK');
    } finally {
        await admin.end();
    }
}

module.exports = { applyGrants, OWNED_BY_MIGRATOR, OWNED_BY_APP };

if (require.main === module) {
    main().catch((error) => {
        console.error(`PROVISION_FAILED ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
        process.exit(1);
    });
}
