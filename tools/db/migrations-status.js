#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:migrations:status` — read-only. Applied, pending and failed migrations, checksum
 * agreement with the files, and drift between the database and its applied migrations.
 * The drift check builds the applied migrations in the disposable projectflo_shadow database.
 */

const { clientConfigFromUrl, compareMigrationHistory, currentTarget, freshClient, migrationFolders, readMigrationRows, redactUrl } = require('./lib');
const { driftCheck } = require('./prisma-cli');

(async () => {
    const target = currentTarget();
    if (!['pglite', 'native-dev'].includes(target.kind)) {
        console.error(`MIGRATIONS_STATUS_REFUSED target is ${target.kind} (${target.reason}). Only the shared development database is checked here.`);
        process.exit(1);
    }
    const client = await freshClient(clientConfigFromUrl(target.url));
    let history;
    try {
        if (target.kind === 'pglite') await client.query('SET search_path TO public');
        history = compareMigrationHistory(migrationFolders(), await readMigrationRows(client));
    } finally {
        await client.end();
    }
    console.log(`Target      ${redactUrl(target.url)} (${target.kind})`);
    console.log(`Applied     ${history.applied.length}`);
    console.log(`Pending     ${history.pending.length ? history.pending.join(', ') : 'none'}`);
    if (history.failed.length) console.log(`FAILED      ${history.failed.join(', ')}  (do not retry; tell Agent 3)`);
    if (history.checksumMismatch.length) console.log(`CHECKSUM    ${history.checksumMismatch.join(', ')}  (an applied migration file was edited; restore it from git)`);
    if (history.unknownApplied.length) console.log(`UNKNOWN     ${history.unknownApplied.join(', ')}  (applied in the database, no folder on disk)`);

    const drift = process.argv.includes('--no-drift') ? null : driftCheck(target.url, history.applied);
    if (drift) console.log(`Drift       ${drift.drift === false ? 'none — ' : drift.drift ? 'DRIFT — ' : 'UNKNOWN — '}${drift.detail}`);
    if (drift?.drift) console.log(drift.sql);
    if (history.pending.length) console.log('Pending migrations are applied to the shared database only by Agent 3 with `pnpm db:migrate:apply`.');
    const ok = history.ok && drift?.drift !== true;
    console.log(ok ? 'MIGRATIONS_STATUS_OK' : 'MIGRATIONS_STATUS_PROBLEM');
    process.exit(ok ? 0 : 1);
})().catch((error) => {
    console.error(`MIGRATIONS_STATUS_ERROR ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
    process.exit(1);
});
