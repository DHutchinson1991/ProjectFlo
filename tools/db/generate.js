#!/usr/bin/env node
'use strict';

/**
 * `pnpm db:generate` — Prisma Client generation that works while the API is running on Windows.
 *
 * A running API keeps query_engine-windows.dll.node loaded, so `prisma generate` cannot replace it
 * (EPERM on rename) and leaves a 21 MB .tmp file behind. Windows does allow renaming a loaded DLL:
 * the engine in use is moved aside, generate writes a fresh one, and the running API keeps the copy
 * it already loaded until it restarts. No process is stopped.
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib');

const ENGINE = 'query_engine-windows.dll.node';

function clientDirs() {
    const store = path.join(ROOT, 'node_modules', '.pnpm');
    if (!fs.existsSync(store)) return [];
    return fs
        .readdirSync(store)
        .filter((name) => name.startsWith('@prisma+client@'))
        .map((name) => path.join(store, name, 'node_modules', '.prisma', 'client'))
        .filter((dir) => fs.existsSync(dir));
}

/** Removes leftovers from earlier failed generates; anything still loaded is skipped. */
function removeLeftovers(dir) {
    let removed = 0;
    let bytes = 0;
    for (const name of fs.readdirSync(dir)) {
        if (!name.startsWith(`${ENGINE}.tmp`) && !name.startsWith(`${ENGINE}.inuse-`)) continue;
        const file = path.join(dir, name);
        try {
            const size = fs.statSync(file).size;
            fs.unlinkSync(file);
            removed += 1;
            bytes += size;
        } catch {
            // still loaded by a running process
        }
    }
    return { removed, bytes };
}

function isLocked(file) {
    if (!fs.existsSync(file)) return false;
    try {
        fs.closeSync(fs.openSync(file, 'r+'));
        return false;
    } catch (error) {
        return ['EBUSY', 'EPERM', 'EACCES'].includes(error.code);
    }
}

function apiProcesses() {
    if (process.platform !== 'win32') return [];
    const r = spawnSync(
        'powershell.exe',
        ['-NoProfile', '-Command', "Get-NetTCPConnection -State Listen -LocalPort 3002 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique"],
        { encoding: 'utf8', windowsHide: true },
    );
    return String(r.stdout || '').split(/\s+/).filter((pid) => /^\d+$/.test(pid));
}

function main() {
    const moved = [];
    for (const dir of clientDirs()) {
        const { removed, bytes } = removeLeftovers(dir);
        if (removed) console.log(`Removed ${removed} leftover engine file(s), ${(bytes / 1024 / 1024).toFixed(0)} MB, from earlier failed generates.`);
        const engine = path.join(dir, ENGINE);
        if (isLocked(engine)) {
            const aside = `${engine}.inuse-${Date.now()}`;
            fs.renameSync(engine, aside);
            moved.push({ engine, aside });
            console.log('The running API holds the query engine; moved it aside so generate can write a fresh one.');
        }
    }

    const pnpm = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const result = spawnSync(pnpm, ['--yes', 'pnpm@8.15.9', '--filter', 'backend', 'exec', 'prisma', 'generate'], {
        cwd: ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        windowsHide: true,
    });

    if (result.status !== 0) {
        for (const { engine, aside } of moved) {
            if (!fs.existsSync(engine) && fs.existsSync(aside)) fs.renameSync(aside, engine);
        }
        console.error('GENERATE_FAILED: Prisma Client was not regenerated; the previous engine is back in place.');
        process.exit(result.status || 1);
    }

    const apis = apiProcesses();
    console.log('GENERATE_OK');
    if (apis.length) {
        console.log(`The API (pid ${apis.join(', ')}) still runs the client it loaded at start. It picks up the new client when the Nest watcher restarts it (any backend source save), or after \`pnpm dev:stop\` and \`pnpm dev\`.`);
    }
}

main();
