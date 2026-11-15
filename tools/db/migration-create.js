#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:migration:create <name>` — for feature agents. Writes the SQL that turns the existing
 * migrations into the current schema.prisma, as a new migration folder. It never connects to the
 * shared development database; the SQL is built in the disposable projectflo_shadow database.
 * Applying it to the shared database is Agent 3's job (`pnpm db:migrate:apply`).
 */

const fs = require('fs');
const path = require('path');
const { BACKEND_DIR, MIGRATIONS_DIR, migrationFolders } = require('./lib');
const { prisma, shadowUrl } = require('./prisma-cli');

const raw = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!raw) {
    console.error('usage: pnpm db:migration:create <short_snake_case_name>   e.g. inquiry_venue_notes');
    process.exit(2);
}
const name = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
if (!name || name.length > 60) {
    console.error('Name must be 1–60 characters of letters, digits and underscores.');
    process.exit(2);
}

const r = prisma(['migrate', 'diff', '--from-migrations', MIGRATIONS_DIR, '--to-schema-datamodel', path.join(BACKEND_DIR, 'prisma', 'schema.prisma'), '--shadow-database-url', shadowUrl(), '--script']);
if (r.status !== 0) {
    console.error(`MIGRATION_CREATE_FAILED ${(r.stderr || r.stdout).trim().split('\n').slice(-4).join(' | ')}`);
    process.exit(1);
}
const sql = r.stdout.trim();
if (!sql || /^-- This is an empty migration\.?$/m.test(sql) && sql.split('\n').filter((l) => l.trim() && !l.startsWith('--')).length === 0) {
    console.log('No schema changes: schema.prisma already matches the existing migrations. Nothing written.');
    process.exit(0);
}

const now = new Date();
const ts = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
const latest = migrationFolders().pop();
if (latest && latest.name.slice(0, 14) >= ts) {
    console.error(`MIGRATION_CREATE_FAILED the newest migration (${latest.name}) is not older than ${ts}. Check the system clock.`);
    process.exit(1);
}
const folder = path.join(MIGRATIONS_DIR, `${ts}_${name}`);
fs.mkdirSync(folder);
fs.writeFileSync(path.join(folder, 'migration.sql'), `${sql}\n`);

const destructive = sql.match(/^\s*(DROP\s+(TABLE|COLUMN|TYPE|INDEX)|ALTER\s+TABLE\s+\S+\s+DROP|TRUNCATE|DELETE\s+FROM)[^\n]*/gim) || [];
console.log(`Created ${path.relative(process.cwd(), path.join(folder, 'migration.sql'))}`);
if (destructive.length) {
    console.log('It contains destructive statements. Use the two-step deprecate-then-remove pattern unless the user approved data loss:');
    for (const line of destructive) console.log(`  ${line.trim()}`);
}
console.log('Next: review the SQL, run the feature specs, then ask Agent 3 in docs/progress.md to apply it (`pnpm db:migrate:apply`). Do not apply it yourself.');
