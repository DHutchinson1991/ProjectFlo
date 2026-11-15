#!/usr/bin/env node
'use strict';

/**
 * The `db` lane of `pnpm dev`. Before the cutover it is the prisma dev watcher (keep-db --watch).
 * On native PostgreSQL it only reports: a fresh-connection check every 5 minutes, logged when the
 * state changes. It never starts, stops or restarts the PostgreSQL service.
 */

const path = require('path');
const { spawn } = require('child_process');
const { clientConfigFromUrl, currentTarget, freshClient, serviceStatus } = require('./lib');

const target = currentTarget();

if (target.kind === 'pglite') {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'dev', 'keep-db.js'), '--watch'], { stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
} else {
    let last = null;
    const tick = async () => {
        let state;
        const svc = serviceStatus();
        try {
            const client = await freshClient(clientConfigFromUrl(target.url));
            await client.query('SELECT 1');
            await client.end();
            state = `PostgreSQL 17 ok (${target.database}, service ${svc.status})`;
        } catch (error) {
            state = `PostgreSQL 17 UNAVAILABLE (${svc.status}): ${error.message}. Not restarting it; tell Agent 3. \`pnpm db:check\` shows details.`;
        }
        if (state !== last) console.log(`${new Date().toISOString()} ${state}`);
        last = state;
    };
    tick();
    setInterval(tick, 5 * 60 * 1000);
}
