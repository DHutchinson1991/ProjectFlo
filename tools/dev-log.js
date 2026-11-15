const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parseEnvFile } = require('./dev/load-env');
const { assertNoRunningSession, clearSession, writeSession } = require('./dev/dev-session');

const LOG_FILE = path.join(__dirname, '..', 'dev.log');
const BACKEND_ENV = path.join(__dirname, '..', 'packages', 'backend', '.env');
const API_URL = 'http://127.0.0.1:3002';
const FRONTEND_URL = 'http://127.0.0.1:3001';
const READY_TIMEOUT_MS = 4 * 60 * 1000;

// ── LM Studio (Gemma) connection check with auto-fallback ───────
const LOCAL_LM_URL = 'http://127.0.0.1:1234/v1';

function readBackendEnvUrl() {
  try {
    const envPath = path.join(__dirname, '..', 'packages', 'backend', '.env');
    const envContent = fs.readFileSync(envPath, 'utf8');
    const match = envContent.match(/^LMSTUDIO_URL=(.+)$/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

async function tryConnect(url) {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${url}/models`, { signal: controller.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    return (data.data ?? []).map((m) => m.id);
  } catch {
    return null;
  }
}

async function resolveLmStudio() {
  const remoteUrl = readBackendEnvUrl();
  const isRemote = remoteUrl && remoteUrl !== LOCAL_LM_URL;

  if (isRemote) {
    console.log(`\x1b[36m🔍 Trying remote LM Studio at ${remoteUrl} …\x1b[0m`);
    const models = await tryConnect(remoteUrl);
    if (models) {
      console.log(`\x1b[32m✔  LM Studio connected (remote) — ${models.length} model(s): ${models.join(', ') || '(none)'}\x1b[0m`);
      return remoteUrl;
    }
    console.log(`\x1b[33m⚠  Remote LM Studio unreachable — trying local fallback at ${LOCAL_LM_URL} …\x1b[0m`);
  } else {
    console.log(`\x1b[36m🔍 Trying local LM Studio at ${LOCAL_LM_URL} …\x1b[0m`);
  }

  const localModels = await tryConnect(LOCAL_LM_URL);
  if (localModels) {
    console.log(`\x1b[32m✔  LM Studio connected (local) — ${localModels.length} model(s): ${localModels.join(', ') || '(none)'}\x1b[0m`);
    return LOCAL_LM_URL;
  }

  console.log(`\x1b[33m⚠  LM Studio unreachable on both remote and local — AI features will be unavailable\x1b[0m`);
  return remoteUrl || LOCAL_LM_URL;
}
// ────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  console.error(`\x1b[31m✖  ${message}\x1b[0m`);
  clearSession(process.pid);
  process.exit(1);
}

/** Native PostgreSQL 17 runs as a Windows service; `pnpm dev` only checks it and never starts, stops or restarts it. */
async function ensureNativeDatabase(target) {
  const { serviceStatus, freshClient, clientConfigFromUrl, verifyIdentity } = require('./db/lib');
  console.log('\x1b[36m🐘 Checking the PostgreSQL 17 service (not started or restarted by pnpm dev)…\x1b[0m');
  const service = serviceStatus();
  if (service.status !== 'Running') {
    fail(`PostgreSQL service postgresql-x64-17 is ${service.status}. pnpm dev does not start it. Run \`pnpm db:check\` and tell Agent 3.`);
  }
  let client;
  try {
    client = await freshClient(clientConfigFromUrl(target.url));
    const id = await verifyIdentity(client);
    console.log(`\x1b[32m✔  ${id.db} answered on a new connection as ${id.usr} (PostgreSQL ${id.ver})\x1b[0m`);
  } catch (error) {
    fail(`The shared development database did not pass its check: ${String(error.message).replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')}`);
  } finally {
    if (client) await client.end().catch(() => {});
  }
}

/** The existing database is started or reused, then must answer real SQL before the API starts. */
async function ensureDatabase() {
  const target = require('./db/lib').currentTarget();
  if (target.kind === 'native-dev') return ensureNativeDatabase(target);
  if (target.kind !== 'pglite') {
    fail(`packages/backend/.env DATABASE_URL is ${target.kind} (${target.reason}). pnpm dev only runs against the shared development database.`);
  }
  console.log('\x1b[36m🐘 Ensuring local Prisma Postgres (existing data is reused, never reset)…\x1b[0m');
  const daemon = spawnSync(process.execPath, [path.join(__dirname, 'dev', 'keep-db.js'), '--daemon'], {
    stdio: 'inherit',
    windowsHide: true,
  });
  if (daemon.status !== 0) fail('Prisma Postgres did not become healthy. See tools/dev/prisma-dev.log');

  const databaseUrl = parseEnvFile(BACKEND_ENV).DATABASE_URL;
  if (!databaseUrl) fail('packages/backend/.env has no DATABASE_URL. Run `pnpm agent:ready` once.');
  const { prismaExecute } = require('./dev/prisma-local');
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = prismaExecute(databaseUrl, 'SELECT 1;');
    if (result.status === 0) {
      console.log('\x1b[32m✔  Database answered SELECT 1 using the backend DATABASE_URL\x1b[0m');
      return;
    }
    await sleep(3000);
  }
  fail('Database accepted TCP but did not answer SELECT 1 with the backend DATABASE_URL.');
}

async function waitFor(name, check) {
  const started = Date.now();
  let last = '';
  while (Date.now() - started < READY_TIMEOUT_MS) {
    try {
      const result = await check();
      if (result === true) return { ok: true };
      last = result || last;
    } catch (error) {
      last = error.cause?.code || error.message;
    }
    await sleep(2000);
  }
  return { ok: false, detail: `${name} not ready after ${READY_TIMEOUT_MS / 1000}s (${last || 'no response'})` };
}

/** Ready means SQL through the API, a real login and refresh, and the studio page — not "Nest started". */
async function reportReadiness() {
  const api = await waitFor('API', async () => {
    const res = await fetch(`${API_URL}/api/health`);
    if (res.ok) return true;
    return `HTTP ${res.status}${res.status === 503 ? ' database unavailable' : ''}`;
  });
  if (!api.ok) {
    console.error(`\x1b[31m✖  ${api.detail}\x1b[0m`);
    return;
  }
  const studio = await waitFor('Studio', async () => {
    const res = await fetch(`${FRONTEND_URL}/login`);
    return res.status < 500 ? true : `HTTP ${res.status}`;
  });
  if (!studio.ok) {
    console.error(`\x1b[31m✖  ${studio.detail}\x1b[0m`);
    return;
  }
  const health = spawnSync(process.execPath, [path.join(__dirname, 'dev', 'health-check.js')], { encoding: 'utf8', windowsHide: true });
  let report = null;
  try {
    report = JSON.parse(health.stdout);
  } catch {
    // fall through
  }
  if (!report) {
    console.error('\x1b[31m✖  Readiness check produced no report. Run `pnpm dev:health`.\x1b[0m');
    return;
  }
  for (const check of report.checks) {
    const mark = check.ok ? '\x1b[32m✔' : '\x1b[31m✖';
    console.log(`${mark}  ${check.name}: ${check.detail}\x1b[0m`);
  }
  console.log(
    report.ok
      ? '\x1b[32m✔  Project Flo is ready: http://localhost:3001\x1b[0m'
      : '\x1b[31m✖  Project Flo started with failures above. Run `pnpm dev:health` after fixing.\x1b[0m',
  );
}

async function main() {
  assertNoRunningSession();
  writeSession(process.pid);
  process.on('exit', () => clearSession(process.pid));

  // Truncate log on each start
  fs.writeFileSync(LOG_FILE, `=== pnpm dev started at ${new Date().toISOString()} ===\n`);

  await ensureDatabase();
  // Backend reads LMSTUDIO_URL from packages/backend/.env
  await resolveLmStudio();
  startServices();
  void reportReadiness();
}

function startServices() {
  const logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
  const child = spawn('pnpm', ['run', 'dev:services'], {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: true,
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, FORCE_COLOR: '1' },
  });

  child.stdout.on('data', (data) => {
    process.stdout.write(data);
    logStream.write(data);
  });

  child.stderr.on('data', (data) => {
    process.stderr.write(data);
    logStream.write(data);
  });

  child.on('exit', (code) => {
    logStream.write(`\n=== Exited with code ${code} at ${new Date().toISOString()} ===\n`);
    logStream.end();
    process.exit(code ?? 0);
  });

  process.on('SIGINT', () => {
    child.kill('SIGINT');
  });
  process.on('SIGTERM', () => {
    child.kill('SIGTERM');
  });
}

main().catch((error) => fail(error.message || String(error)));
