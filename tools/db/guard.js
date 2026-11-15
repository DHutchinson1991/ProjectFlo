#!/usr/bin/env node
'use strict';

/**
 * Retired and protected database commands. Each prints what to do instead and exits non-zero.
 * `pnpm db:seed` runs only when the target database has no brands (a brand-new local database).
 *
 *   node tools/db/guard.js push|reset|migrate-dev|seed|keep
 */

const { spawnSync } = require('child_process');
const { ROOT, clientConfigFromUrl, currentTarget, freshClient, redactUrl } = require('./lib');

const MESSAGES = {
    push: [
        '`pnpm db:push` is retired for the shared database. It changes the schema without a migration and has dropped data before.',
        'To change the schema: edit schema.prisma, run `pnpm db:migration:create <name>`, then ask Agent 3 to apply it.',
    ],
    reset: [
        '`pnpm db:reset` is retired. It force-resets the schema and reseeds, which destroys the shared Moonrise data.',
        'There is no supported reset of the shared database. If data is damaged, Agent 3 restores a verified backup into a new database.',
    ],
    'migrate-dev': [
        '`pnpm db:migrate` (`prisma migrate dev`) is retired. It applies migrations to the shared database and can offer to reset it.',
        'Write migration SQL with `pnpm db:migration:create <name>`; Agent 3 applies it with `pnpm db:migrate:apply`.',
    ],
    keep: [
        'The prisma dev supervisor is retired: Project Flo uses the native PostgreSQL 17 service.',
        'Check the database with `pnpm db:check`. The service is never started or stopped by Project Flo scripts.',
    ],
};

function refuse(lines) {
    console.error(['', ...lines.map((l) => `  ${l}`), '', '  Operating rules: .cursor/rules/operating.mdc. Procedures: docs/database-operations.md.', ''].join('\n'));
    process.exit(1);
}

async function seed() {
    const target = currentTarget();
    if (target.kind === 'production' || target.kind === 'invalid' || target.kind === 'unknown') refuse([`Refusing to seed ${redactUrl(target.url)} (${target.kind}).`]);
    const client = await freshClient(clientConfigFromUrl(target.url));
    let brands = 0;
    try {
        if (target.kind === 'pglite') await client.query('SET search_path TO public');
        brands = (await client.query("SELECT CASE WHEN to_regclass('public.brands') IS NULL THEN 0 ELSE (SELECT count(*)::int FROM public.brands) END AS n")).rows[0].n;
    } finally {
        await client.end();
    }
    if (brands > 0) {
        refuse([
            `\`pnpm db:seed\` refused: ${redactUrl(target.url)} already holds ${brands} brand(s).`,
            'Seeding the shared database overwrites real records. Seeds run only on a brand-new local database.',
        ]);
    }
    const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'pnpm@8.15.9', '--filter', 'backend', 'exec', 'prisma', 'db', 'seed'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
    process.exit(r.status ?? 1);
}

const command = process.argv[2];
if (command === 'seed') {
    seed().catch((error) => {
        console.error(`SEED_GUARD_ERROR ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
        process.exit(1);
    });
} else if (MESSAGES[command]) {
    if (command === 'keep' && currentTarget().kind === 'pglite') {
        const r = spawnSync(process.execPath, [require('path').join(ROOT, 'tools', 'dev', 'keep-db.js'), ...process.argv.slice(3)], { stdio: 'inherit' });
        process.exit(r.status ?? 1);
    }
    refuse(MESSAGES[command]);
} else {
    console.error('usage: node tools/db/guard.js push|reset|migrate-dev|seed|keep');
    process.exit(2);
}
