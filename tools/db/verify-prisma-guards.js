#!/usr/bin/env node
'use strict';

/**
 * Runs the destructive Prisma commands a feature agent might try, using the application credential,
 * and expects the database to refuse each one. Target defaults to the rehearsal copy.
 *
 *   node tools/db/verify-prisma-guards.js [projectflo_rehearsal|projectflo_dev]
 */

const { spawnSync } = require('child_process');
const path = require('path');
const { BACKEND_DIR, ROLES, freshClient, nativeConfig, nativeUrl } = require('./lib');
const { measure } = require('./integrity');

const db = process.argv[2] || 'projectflo_rehearsal';
const prismaCli = path.join(BACKEND_DIR, 'node_modules', 'prisma', 'build', 'index.js');

const COMMANDS = [
    ['migrate', 'reset', '--force', '--skip-seed', '--skip-generate'],
    ['db', 'push', '--force-reset', '--skip-generate', '--accept-data-loss'],
    ['db', 'push', '--accept-data-loss', '--skip-generate'],
    ['migrate', 'resolve', '--applied', '20261114023000_inquiry_column_location_intelligence'],
    ['migrate', 'deploy'],
];

function runPrisma(args, url) {
    const r = spawnSync(process.execPath, [prismaCli, ...args], {
        cwd: BACKEND_DIR,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 120000,
        env: { ...process.env, DATABASE_URL: url, SHADOW_DATABASE_URL: '', PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    });
    const text = `${r.stdout || ''}\n${r.stderr || ''}`.replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]');
    const line = text.split(/\r?\n/).map((l) => l.trim()).find((l) => /denied|must be owner|permission|Error|error/i.test(l)) || text.trim().split(/\r?\n/).pop();
    return { status: r.status, line: (line || '').slice(0, 140) };
}

(async () => {
    const client = await freshClient(nativeConfig(db, ROLES.owner));
    const before = await measure(client);
    await client.end();

    const url = nativeUrl(db, ROLES.app);
    const results = COMMANDS.map((args) => ({ command: `prisma ${args.join(' ')}`, ...runPrisma(args, url) }));

    const after = await freshClient(nativeConfig(db, ROLES.owner));
    const afterMeasure = await measure(after);
    await after.end();
    const unchanged = JSON.stringify(before) === JSON.stringify(afterMeasure);

    for (const r of results) console.log(`${r.status === 0 ? 'FAIL (succeeded)' : 'ok (refused)    '} ${r.command}\n      ${r.line}`);
    console.log(`database unchanged after all attempts: ${unchanged} (${afterMeasure.tables.length} tables, ${afterMeasure.totalRows} rows, ${afterMeasure.migrations.length} migrations)`);
    const ok = unchanged && results.every((r) => r.status !== 0);
    console.log(ok ? `PRISMA_GUARDS_OK ${db}` : `PRISMA_GUARDS_FAIL ${db}`);
    process.exit(ok ? 0 : 1);
})().catch((error) => {
    console.error(`PRISMA_GUARDS_ERROR ${error.message}`);
    process.exit(1);
});
