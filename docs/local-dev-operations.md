# Local development operations

Owner: Agent 3 (infrastructure). Updated 14 Nov 2026.

This is the shared Moonrise development stack. Do not start a second API. Do not reset or reseed the database. Do not point work at the Render production database.

**Database rules, commands and the PostgreSQL 17 procedures are in `docs/database-operations.md`.** The sections below about `prisma dev` and `keep-db` are historical. Since the cutover on 14 Nov 2026 at 19:21 UTC, `pnpm dev` checks the native service and `keep-db` refuses to start.

## Intended topology

| Service | How it runs | Port |
|---|---|---|
| Prisma Postgres (data) | `tools/dev/keep-db.js` supervisor (`pnpm db:keep` / `agent:ready` / `pnpm dev`) | `127.0.0.1:51214` |
| Prisma control / shadow | same supervisor | `51213` / `51215` |
| Nest API | one `nest start --watch` under `pnpm dev` | `3002` |
| Next.js | `next dev -p 3001` under `pnpm dev` | `3001` |

`docker-compose.yml` is unused. Local data lives in Prisma Postgres (`%LOCALAPPDATA%\prisma-dev-nodejs\Data\projectflo`), not Docker.

## Starting

```bash
npx pnpm@8.15.9 agent:ready   # first time on a machine, or after env changes
npx pnpm@8.15.9 dev
```

`pnpm dev` (`tools/dev-log.js`) runs one sequence:

1. Refuses to start if another `pnpm dev` session from this checkout is alive (`tools/dev/.dev-session.json`) or anything already listens on `3001`/`3002`. It prints the owners and exits 1. It never kills them.
2. Starts or adopts the database supervisor (`keep-db.js --daemon`) and runs a real `SELECT 1` with the backend's `DATABASE_URL`.
3. Starts API, frontend, Stripe listen, ComfyUI and the `db:watch` watcher.
4. Waits for `GET /api/health` (API runs `SELECT 1`) and `/login`, then runs `tools/dev/health-check.js` and prints **Project Flo is ready**.

Login defaults (frontend `.env.local`): `info@dhutchinson.co.uk`, Moonrise brand, `http://localhost:3001` (`/login?manual=1` skips auto-login).

## Status, stop, health

```bash
pnpm dev:status    # session pid, who owns 3001/3002, number of Nest watchers (exit 1 if more than one)
pnpm dev:stop      # stops this checkout's pnpm dev app servers; leaves the database running
pnpm dev:health    # DB, single API listener, API SQL, login, refresh, brand, inquiry list,
                   # inquiries 298 and 630 (+ tasks), missing inquiry = 404, 5 API + page reloads
pnpm db:check      # (alias db:status) database mode, identity, migrations, app and backup status
node tools/dev/keep-db.js --status   # PGlite only: supervisor pid, tcpOpen, protocolHealthy, probe, healthy
```

Agent 3 only, in an announced window: `node tools/dev/health-check.js --outage-drill` (stops `prisma dev` once and interrupts every agent for about 15 s) and `pnpm db:stop` (takes the shared PGlite database down).

A green `/api/health` or `dev:health` proves startup, auth and inquiry retrieval only. It is not proof that every studio feature works. Override the inquiries checked with `PROJECTFLO_CHECK_INQUIRIES=298,630`.

`dev:stop` matches only processes started from this checkout and never stops `keep-db.js` (the supervisor) or `prisma dev`. Command lines are redacted before printing.

## How database health is decided

`healthy` = TCP open on `51214` **and** SQL gets through. When the API answers, its `/api/health` `SELECT 1` (bounded to 5 s) decides. The startup-packet probe decides only when no API is running, because it only checks the handshake: on 14 Nov 00:23–00:25 `prisma dev` kept answering the handshake while every API query failed with P1001.

The supervisor restarts `prisma dev`:

- immediately when the child process exits (native crash, exit `3221226505` / `0xC0000409`);
- after 2 failed checks when the port is closed;
- after 5 failed checks when the port is open but neither the probe nor the API gets SQL through.

A watcher (`db:watch`) never replaces a living supervisor; it only restarts a missing one.

## Root causes repaired (Nov 2026)

1. **The supervisor killed a working database.** While the API holds its connections, `prisma dev` can leave a new connection unanswered for several seconds. The probe treated that as dead and restarted Postgres every few minutes. Evidence: 14 Nov 00:05:37–00:06:10 the probe failed 5 times while the API served logins and inquiries; the API's first error (P1017) was at the exact millisecond of the supervisor's restart. Fix: API SQL counts as healthy (`prisma-local.js` `isHealthy`). After the fix: 8 minutes of traffic, 0 failed checks, 0 restarts.
2. **Two `pnpm dev` trees** each ran a Nest watcher racing for `3002` (`EADDRINUSE`). Fix: session guard in `dev-log.js` / `tools/dev/dev-session.js`; `main.ts` exits with a clear message on `EADDRINUSE`.
3. **Real `prisma dev` crashes** (`0xC0000409`) were recovered slowly: the supervisor waited for ~40 s of probes, and the watcher killed the supervisor mid-restart. Fix: restart on child exit; watcher defers to a living supervisor. Measured recovery: 14 s.
4. **The API died after 8 failed connects** and `nest --watch` does not respawn without a file change. A duplicate `PrismaService` in `InvoicesModule` doubled the wait. Fix: the API listens anyway and reconnects in the background; database errors return 503 `DATABASE_UNAVAILABLE`.
5. **Database outages looked like session expiry.** `JwtStrategy` turned database errors into 401, refresh then failed, and the client cleared tokens. Parallel refreshes could also trip refresh-token reuse detection and revoke the session. Fix: `JwtStrategy` rethrows non-auth errors; the client refreshes single-flight (Web Locks), keeps tokens when the API or database is unavailable, and shows "Cannot reach the Project Flo API… Your session is kept — retrying…". Login distinguishes wrong password, API unreachable, database unavailable and server error.

## Recovery without destroying data

1. `pnpm dev:status` and `pnpm db:check` (read-only).
2. Database unhealthy: report it to Agent 3 with the `db:check` output. Agent 3 investigates the PostgreSQL 17 service. Do not start `keep-db` or `prisma dev`.
3. `pnpm dev` refused because a session is running: use that session, or `pnpm dev:stop` if it is yours and finished, then `pnpm dev`.
4. Logged out unexpectedly: check `pnpm dev:health` first. Outages no longer clear tokens; a real logout means the refresh token was rejected.

Do not reseed, reset, migrate or replace the database to fix connectivity.

## Connection limit (14 Nov 2026)

`prisma dev` (downloaded at run time as `@prisma/cli-dev@latest` into `%LOCALAPPDATA%\Temp\@prisma`; currently `@prisma/dev` 0.25.2, `pglite-socket` 0.1.3) accepts **10** connections. Over the limit it writes plain `Too many connections` and hangs up: Prisma reports P1001, and the old probe counted that reply as healthy. PGlite runs one query at a time, so extra connections add no throughput.

- Backend pool is `connection_limit=3` (was 5, held permanently), leaving room for watcher restarts that overlap, agent scripts, specs and `prisma db execute`.
- The probe accepts only a Postgres reply (`R` authentication or `E` error).

## `prisma dev` must run on Node 22 (Windows)

Hosted on Node 24.15, `prisma dev` aborts natively (exit `3221226505` / `0xC0000409`, only `undefined` logged) under ordinary query load. Measured on 14 Nov with the same database and the same 3-minute inquiry API load:

| Host node | Requests | 5xx | Crashes |
|---|---|---|---|
| 24.15.0 | 520 | 19 | 5 |
| 22.23.5 | 1,845 | 0 | 0 |

`prisma dev ls` alone (29 runs) caused none. The rest of the stack stays on the system Node.

Setup per machine (no admin, system Node untouched):

1. Download the Node 22 LTS `win-x64` zip from nodejs.org, check it against `SHASUMS256.txt`, extract to `%LOCALAPPDATA%\projectflo-node\`.
2. Root `.env` (gitignored): `PROJECTFLO_PRISMA_DEV_NODE=C:\Users\<you>\AppData\Local\projectflo-node\node-v22.23.5-win-x64\node.exe`
3. `node tools/dev/keep-db.js --stop` then `pnpm dev`. `prisma-dev.log` shows `Starting prisma dev with …node-v22…`.

Without the setting on Node 24 / Windows, the supervisor logs a warning and uses the system Node.

## Supervisor launched outside every Windows job (14 Nov 2026)

**Incident 05:11:25–05:12:29 (64 s, during Agent 2's package 595 browser check).** The supervisor and its `prisma dev` child died at the same moment with no log line from either: no `prisma dev exited`, no restart attempt, no `exiting`. A living supervisor always logs its child's exit, so both were ended from outside together. No Windows crash event. The watcher waited 5 checks (32 s), started a new supervisor, which found the old server dead (`advertised-running-but-dead`) and restarted it. No data lost.

Cause: `Start-Process` and Node `detached` do **not** leave the caller's Windows job (checked with `IsProcessInJob`: every process, including the "detached" supervisor, was in a job). The supervisor that died had been launched from an agent tool shell at 01:49; the one the `pnpm dev` watcher launched is still running. Tearing down the launching shell's job kills the supervisor and its child with no trace. The exact trigger at 05:11 was not recorded (supervisor stderr was discarded).

Fix (`keep-db.js`):

1. `spawnDaemon` creates the supervisor through WMI `Win32_Process.Create`: parent `WmiPrvSE`, in no job (verified), so no terminal or agent shell can take it down. Falls back to `Start-Process` if WMI fails. A WMI-created process gets the user's registry environment, so its settings come from the root `.env` or defaults.
2. The supervisor runs on `PROJECTFLO_PRISMA_DEV_NODE` (Node 22) when set.
3. It logs uncaught errors, its own exit, and a heartbeat every 10 minutes. A death with no `exiting` line means an external kill or a native crash.
4. The watcher restarts a missing supervisor after 2 checks (was 5) and logs which pid vanished.

Takes effect the next time the supervisor is started (next `pnpm dev`, or `keep-db --stop` + `--daemon` in a coordinated window). The running supervisor shares the `pnpm dev` session's job, so it can only die with that session.

## Prisma Streams backlog on C: (14 Nov 2026)

`prisma dev` also runs Prisma Streams (WAL change feed and query insights on `:51216`). Project Flo does not use it. Its store, `%LOCALAPPDATA%\prisma-dev-nodejs\Data\durable-streams\projectflo\durable-streams.sqlite`, reached **15.3 GB** (the Postgres data in `.pglite` is 93 MB) on a C: drive with 6.6 GB free. From 09:19 the backlog hit its 10 GB default cap: every append is rejected (HTTP 429) and logged, about 800 lines a minute. The store still grows about 0.8 MB a minute. SQL is unaffected, but a full C: would stop Postgres.

- `keep-db` now starts `prisma dev` with `DS_LOCAL_BACKLOG_MAX_BYTES` = 1 GB (unless set) and logs Streams lines at most once per 5 minutes with a suppressed count. Both take effect on the next supervisor start.
- The existing 15 GB store is not trimmed by a lower cap. Moving it off C: needs `prisma dev` stopped, so it waits for a coordinated window and approval.

## Known limits
- `keep-db` patches two upstream `pglite-socket` 0.1.x defects in its pinned install; if a future version changes that code, `prisma-dev.log` says "code not recognised" and the supervisor's health rule remains the safety net.

## Pinned `prisma dev` and pglite-socket fixes (14 Nov 2026)

`keep-db` starts `prisma dev @0.16.28`, so the Prisma CLI installs `@prisma/cli-dev@0.16.28` once into `%TEMP%\@prisma\cli-dev@0.16.28` instead of fetching `@latest` into a new folder every day. Before each start it patches that install (logged in `prisma-dev.log`):

1. **Connection slot leak.** A client that dies (`ECONNRESET`, for example the Nest watcher killing the API) goes through `handleError`, which detaches before `close` fires, so the server never frees the slot. After about four API restarts the 10 slots were gone and every new connection got "Too many connections" (Prisma P1001), while the old API kept working. Evidence: `probe: "saturated"` with only 3 real connections open. After the fix: 8 API kills under load, probe `ok` each time, 0 × 503.
2. **Queue wedge.** `processQueue` returns on a failed query without clearing `processing`, so every later query waits forever. Fixed to continue with the next query.

`node tools/dev/keep-db.js --status` shows `probe`: `ok`, `saturated` (connection limit), `silent` (no reply), `closed` or `invalid`.
- The Stripe CLI listener needs a fresh `stripe login` (401 at start); the rest of the stack does not depend on it.

## Preserve

- Inquiries 298, 463, 496, 529, 530, 595, 596 and project 133
- Contract 166 signed HTML
- Existing local migration history
