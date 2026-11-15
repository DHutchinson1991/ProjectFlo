#!/usr/bin/env node
'use strict';

/**
 * Proves the role separation on a native database. Every write runs inside a transaction that is
 * rolled back, so the database is left exactly as it was.
 *
 *   node tools/db/verify-privileges.js [projectflo_rehearsal|projectflo_dev]
 */

const { ROLES, freshClient, nativeConfig } = require('./lib');

const db = process.argv[2] || 'projectflo_rehearsal';

async function attempt(client, sql) {
    await client.query('BEGIN');
    try {
        await client.query(sql);
        return { allowed: true };
    } catch (error) {
        return { allowed: false, code: error.code, message: error.message.split('\n')[0] };
    } finally {
        await client.query('ROLLBACK');
    }
}

const APP_EXPECTATIONS = [
    { name: 'read rows', sql: 'SELECT count(*) FROM public.inquiries', allowed: true },
    { name: 'update a row', sql: 'UPDATE public.brands SET name = name WHERE id = (SELECT min(id) FROM public.brands)', allowed: true },
    { name: 'insert and delete', sql: "WITH s AS (SELECT nextval(pg_get_serial_sequence('public.brands', 'id'))) SELECT 1", allowed: true },
    { name: 'create table', sql: 'CREATE TABLE public.pf_privilege_probe (id int)', allowed: false },
    { name: 'alter table', sql: 'ALTER TABLE public.inquiries ADD COLUMN pf_probe int', allowed: false },
    { name: 'drop table', sql: 'DROP TABLE public.brands CASCADE', allowed: false },
    { name: 'truncate', sql: 'TRUNCATE public.brands CASCADE', allowed: false },
    { name: 'drop schema (reset)', sql: 'DROP SCHEMA public CASCADE', allowed: false },
    { name: 'write migration history', sql: "INSERT INTO public._prisma_migrations (id, checksum, migration_name, started_at, applied_steps_count) VALUES ('probe', 'x', 'probe', now(), 0)", allowed: false },
    { name: 'delete migration history', sql: 'DELETE FROM public._prisma_migrations', allowed: false },
    { name: 'read migration history', sql: 'SELECT count(*) FROM public._prisma_migrations', allowed: true },
];

const OWNER_EXPECTATIONS = [
    { name: 'create table', sql: 'CREATE TABLE public.pf_privilege_probe (id int)', allowed: true },
    { name: 'alter table', sql: 'ALTER TABLE public.inquiries ADD COLUMN pf_probe int', allowed: true },
];

async function check(role, expectations) {
    const client = await freshClient(nativeConfig(db, role));
    const results = [];
    try {
        for (const e of expectations) {
            const r = await attempt(client, e.sql);
            results.push({ role, check: e.name, expected: e.allowed ? 'allowed' : 'refused', actual: r.allowed ? 'allowed' : `refused (${r.code})`, ok: r.allowed === e.allowed });
        }
    } finally {
        await client.end();
    }
    return results;
}

(async () => {
    const results = [...(await check(ROLES.app, APP_EXPECTATIONS)), ...(await check(ROLES.owner, OWNER_EXPECTATIONS))];
    for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.role.padEnd(20)} ${r.check.padEnd(26)} expected ${r.expected.padEnd(8)} got ${r.actual}`);
    const ok = results.every((r) => r.ok);
    console.log(ok ? `PRIVILEGES_OK ${db}` : `PRIVILEGES_FAIL ${db}`);
    process.exit(ok ? 0 : 1);
})().catch((error) => {
    console.error(`PRIVILEGES_ERROR ${error.message}`);
    process.exit(1);
});
