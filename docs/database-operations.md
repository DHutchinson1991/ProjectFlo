# Database operations

The detailed procedures behind `.cursor/rules/operating.mdc`. The rule is the summary and wins on conflict; this file is the runbook. Owner: Agent 3.

## Which database is live

Native PostgreSQL 17 (`native-dev`) has been live since the cutover on 14 Nov 2026 at 19:21 UTC; the go decision is recorded. `pnpm db:check` prints the mode on its first line. Do not infer it from memory or old docs.

| Mode | Meaning |
|---|---|
| `native-dev` | Native PostgreSQL 17, database `projectflo_dev` on `127.0.0.1:5432`. This is the live development database. |
| `pglite` | The retired `prisma dev` server on `127.0.0.1:51214`. `keep-db` now refuses to start it. Its data is an archive. |

The cutover changes one thing in the checkout: `DATABASE_URL` and `SHADOW_DATABASE_URL` in `packages/backend/.env`. Only Agent 3 runs it, and only with the user's approval (`tools/db/cutover.js`).

## Native PostgreSQL 17

- Windows service `postgresql-x64-17`, automatic start, port 5432, listening on localhost only.
- Data directory `E:\PostgreSQL\17\data`. Binaries `C:\Program Files\PostgreSQL\17\bin`.
- E: also holds the Adobe caches. The monitor warns below 20 GB free and goes critical below 10 GB.

| Database | Purpose | Owner | Comment marker |
|---|---|---|---|
| `projectflo_dev` | Shared development data | `projectflo_migrator` | `projectflo:local-development` |
| `projectflo_shadow` | Prisma shadow database (diffs, drift checks) | `projectflo_app` | `projectflo:shadow` |
| `projectflo_test` | Disposable test data | `projectflo_app` | `projectflo:test` |
| `projectflo_rehearsal` | Migration rehearsals | `projectflo_migrator` | `projectflo:rehearsal` |
| `projectflo_restore_check` | Backup restore verification | `projectflo_migrator` | `projectflo:restore-check` |

Every tool connects with a fresh connection and checks identity before acting: database name, PostgreSQL 17, a local server address, and the comment marker. A URL on a remote host (Render or any non-local host) is classified as production and refused. After the cutover, a PGlite URL is refused too.

### Roles

| Role | Used by | Can |
|---|---|---|
| `projectflo_app` | The API, Prisma Client, all feature agents | Read and write rows; use sequences; read `_prisma_migrations`. Cannot create, alter, drop or truncate tables in `projectflo_dev`, or write migration history. Owns shadow and test. Connection limit 60; idle-in-transaction timeout 10 min. |
| `projectflo_migrator` | `db:migrate:apply`, backups, transfer (Agent 3) | Owns `projectflo_dev`, rehearsal and restore-check: DDL and migration history. Connection limit 10. |
| `projectflo_monitor` | `db:monitor` | `pg_monitor`; connect only. |
| `postgres` | `tools/db/provision.js`, transfer (Agent 3) | Superuser. Never in an app URL. |

So `prisma migrate reset`, `db push --force-reset`, `db push --accept-data-loss`, `migrate resolve` and `migrate deploy` fail with a permission error when run with the app URL. `node tools/db/verify-prisma-guards.js` proves this against the rehearsal database by running the real Prisma CLI; `node tools/db/verify-privileges.js` probes each privilege inside rolled-back transactions.

### Secrets

- `projectflo_app`: `PROJECTFLO_PG_APP_PASSWORD` in the root `.env` (gitignored). After the cutover it is also inside `DATABASE_URL` in `packages/backend/.env`, because Prisma needs it there.
- `postgres`, `projectflo_migrator`, `projectflo_monitor`: DPAPI files in `%LOCALAPPDATA%\ProjectFlo\secrets\*.dpapi`, readable only by this Windows user.

Limitation: DPAPI protects against other Windows users and copied files, not against processes running as this user. An agent session can technically decrypt the migrator secret. The script refusals and the Cursor rules reduce mistakes; they are not a security boundary between agents on this Windows account. Tools never print passwords or full URLs; URLs are redacted to `//[credentials]@`.

A real separation needs a second Windows account that owns the migrator secret (DPAPI for that account only) and runs `db:migrate:apply`. That change needs the user, because it creates an account and a scheduled-task identity. It is not in place.

## Commands

| Command | Who | What it does |
|---|---|---|
| `pnpm dev` | Anyone | Starts the API, the web app, Stripe listen and ComfyUI. Checks the PostgreSQL service is running and the identity is correct. Never starts, creates or restarts PostgreSQL, and never starts `prisma dev`. An expired Stripe CLI key logs a message and exits that one process; the rest keep running. |
| `pnpm dev:status` | Anyone | Session pid, port owners, Nest watchers. Read-only. |
| `pnpm dev:stop` | Anyone, after telling the other agents | Stops this checkout's app servers only. Never stops PostgreSQL, `keep-db` or `prisma dev`. |
| `pnpm dev:health` | Anyone | End-to-end health: database, SQL, login, refresh, brands, inquiries. |
| `pnpm db:check` | Anyone | Mode, redacted target, service, fresh connection timings, identity, migration state, app ports, monitor and backup status. Read-only. Exit code 1 on failure. |
| `pnpm db:migrations:status` | Anyone | Applied, pending, edited, failed and unknown migrations, plus drift (database against its applied migrations, rebuilt in `projectflo_shadow`). Read-only. |
| `pnpm db:generate` | Anyone | `prisma generate`, safe while the API runs on Windows (moves the locked engine aside instead of killing processes). Restart the API afterwards to load the new client. |
| `pnpm db:migration:create <name>` | Feature agents | Writes a new migration folder from `schema.prisma` using the shadow database. Never applies it. |
| `pnpm db:backup` | Anyone | Verified manual backup of `projectflo_dev` (native mode). |
| `pnpm db:restore:check` | Anyone | Restores the newest backup into `projectflo_restore_check` and compares it. |
| `pnpm db:monitor` | Anyone | One monitoring pass; prints the status. |
| `pnpm db:migrate:apply` | **Agent 3 only** | The migration workflow below. |

Blocked by `tools/db/guard.js` (exit 1 with guidance): `pnpm db:push`, `pnpm db:reset`, `pnpm db:migrate`. `pnpm db:seed` runs only when the brands table is empty. Running the Prisma CLI directly is not guarded by scripts; on native PostgreSQL the app role's permissions stop the destructive commands.

Agent 3 tools (not for feature agents): `tools/db/provision.js`, `tools/db/transfer.js`, `tools/db/cutover.js`, `tools/db/register-tasks.ps1`. `pnpm db:keep`, `pnpm db:stop` and `keep-db` are retired and refuse to start the old database.

Tests for the tools' pure logic (URL classification, migration history, retention, comparison, env rewrite), from `packages/backend`:

```bash
npx jest --rootDir ../.. --testRegex 'tools[\\/](dev|db)[\\/].*\.test\.js$' --testPathIgnorePatterns node_modules
```

## Migration workflow

### Feature agents (Agents 1 and 2)

1. Edit `packages/backend/prisma/schema.prisma`.
2. `pnpm db:migration:create <short_snake_name>`. It writes `prisma/migrations/<yyyymmddHHMMSS>_<name>/migration.sql` and warns about destructive statements.
3. Read the SQL. Prefer additive changes. A drop, rename or type change needs the user's explicit approval and a data-preservation plan written in the migration.
4. Run `pnpm db:migrations:status`; the new migration shows as pending.
5. Ask Agent 3 to apply it, in `docs/progress.md` or the chat: the migration name, what it changes, whether it is destructive, and which feature waits on it.
6. Until it is applied, code that needs the new columns does not work against the shared database. Do not work around this with `db push`, raw DDL, or editing `_prisma_migrations`.

Never edit a migration that has been applied anywhere. Never rename or delete migration folders. Never mark a migration applied without running it.

### Agent 3: `pnpm db:migrate:apply`

Without `--approve` it is a dry run: it prints the pending migrations, flags destructive SQL and changes nothing.

```bash
pnpm db:migrate:apply                                          # dry run
pnpm db:migrate:apply --approve 20261114023000_inquiry_column_location_intelligence
```

The script, in order:

1. Confirms the target is native `projectflo_dev` (it refuses PGlite and production) and checks identity.
2. Reads the migrator secret.
3. Checks history: edited, failed or unknown migrations stop it.
4. Requires the `--approve` list to equal the pending set exactly.
5. Refuses destructive SQL unless `--allow-destructive` is given (only with the user's approval).
6. Checks drift before applying.
7. Takes a pre-migration backup, copies it to M: and verifies a restore.
8. Takes a lock file (`E:\ProjectFloBackups\ops\migrate.lock`) and checks the Prisma advisory lock is free.
9. Runs `prisma migrate deploy` as `projectflo_migrator`.
10. Checks history and drift again, and that `schema.prisma` matches the database.
11. Reapplies grants for the app role and runs `db:generate`.
12. Checks `/api/health` and appends to `E:\ProjectFloBackups\ops\migration-log.jsonl`.

Restart the API after a migration so it loads the new client. Migrations never run at application startup. `prisma migrate deploy` neither detects drift nor generates the client; the script does both separately.

Rehearse risky migrations first: `node tools/db/migrate-apply.js --database projectflo_rehearsal --approve <names>`.

## Backups

| Kind | When | Retention |
|---|---|---|
| `daily` | Task Scheduler, 02:00 | 14 newest, plus 8 weekly and 6 monthly |
| `manual` | `pnpm db:backup` | 10 newest |
| `premigration` | Every `db:migrate:apply` | 30 days, at least 3 |
| `cutover` | The cutover | Never pruned automatically |

- Primary copy: `E:\ProjectFloBackups\postgres\<kind>\<db>-<UTC stamp>.dump` (pg_dump custom format) plus `.manifest.json` (sha256, row counts, per-table fingerprints, catalog, migrations, key records).
- Second copy on another physical disk: `M:\ProjectFloBackups\postgres\<kind>`. The hash is re-checked after the copy.
- The dump and the measurements come from the same repeatable-read snapshot.
- Every backup is restored into `projectflo_restore_check` and compared with the measurements taken during the backup: tables, rows and fingerprints, catalog, migrations, key records, foreign-key orphans, and sequences behind `max(id)`. The restore database is emptied afterwards. Only verified backups count towards retention.
- Status files: `E:\ProjectFloBackups\postgres\last-backup.json`, `last-restore-check.json`, `backup-log.jsonl`.
- The scheduled job backs up `projectflo_dev`.
- PGlite cold copies (`E:\ProjectFloBackups\pglite\<date>-<label>\` with `SHA256SUMS.txt`, mirrored on M:) are kept until 28 Nov 2026. Do not delete the old PGlite data directory before then.

### Restoring

Restoring over `projectflo_dev` replaces shared data. Only Agent 3 does it, with the user's approval, after a fresh backup of the current state:

1. Stop the app (`pnpm dev:stop`) and tell the other agents.
2. `pnpm db:backup`.
3. Verify the chosen dump: `node tools/db/backup.js --verify-latest`, or `verifyRestore` from `tools/db/backup.js` for an older dump.
4. As `projectflo_migrator`: empty the `public` schema of `projectflo_dev`, then `pg_restore --no-owner --role=projectflo_migrator` using a TOC list without the `SCHEMA - public` entries (the same steps `verifyRestore` uses).
5. `node tools/db/provision.js --grants projectflo_dev`, then `pnpm db:check`, `pnpm db:migrations:status` and `pnpm dev:health`.

## Monitoring

Task Scheduler runs `ProjectFlo-DB-Monitor` every 10 minutes and `ProjectFlo-DB-Backup` daily at 02:00. Both run as this user (interactive logon, limited rights) through `tools/db/run-hidden.vbs`, independent of Cursor and `pnpm dev`. Task arguments contain no credentials. Re-register them with `powershell -File tools/db/register-tasks.ps1`.

| Check | Warning | Critical |
|---|---|---|
| Service, fresh connection, `SELECT 1` | Connection over 1 s | Down or failing |
| Free space on C:, E:, M: | Under 20 GB | Under 10 GB |
| Connections (percentage of `max_connections`) | 70% | 90% |
| Query running | Over 300 s | — |
| Lock wait | Over 30 s | Over 300 s |
| Idle in transaction | Over 600 s | — |
| Database size | Over 2 GB, or growth over 50% in 24 h | — |
| PostgreSQL logs | Over 500 MB | — |
| Last verified backup | Older than 26 h | Older than 50 h |
| Last restore check | Older than 8 days | — |

The monitor writes `E:\ProjectFloBackups\monitor\status.json` on every run. It appends to `monitor.log` only when the set of problems changes, plus a heartbeat every 6 hours. Exit codes: 0 ok, 1 warning, 2 critical, 3 the monitor itself failed. It never repairs anything; problems go to Agent 3.

## Cutover and recovery

`node tools/db/cutover.js preflight` is read-only. `run --approve-cutover` is run only after the user approves it. The steps:

1. Preflight checks.
2. `dev:stop`.
3. Measure the frozen live PGlite database.
4. Stop PGlite.
5. Cold copy to E: and M:, with hashes verified.
6. Transfer into `projectflo_dev` (text-exact values; per-table fingerprints compared).
7. Compare with the live measurement.
8. Take a verified `cutover` backup.
9. Save `packages/backend/.env` as `.env.pglite-rollback-<stamp>`, then write the native URLs.
10. Run `db:check`.

Any failure before step 9 leaves the checkout on PGlite with its data unchanged, and empties `projectflo_dev`, which never served the app.

After the switch: `pnpm dev`, `pnpm dev:health`, apply pending migrations with `db:migrate:apply`, run the browser walks, then `cutover.js go --confirm`.

Rollback is honest about writes. `cutover.js rollback-config` returns the checkout to PGlite only while two things hold:

- the go decision is unrecorded;
- every table in `projectflo_dev` has the same fingerprint as right after the transfer, apart from `auth_sessions`. Logins write only that table, and losing it just means signing in again.

Once any other row has been written on native, it refuses: PGlite is then stale, and switching back would lose those writes. Recovery after that point is roll-forward on native: fix the issue, or restore a native backup as above. There is no lossless path back to PGlite after native writes.

Completed 14 Nov 2026 at 19:21 UTC. The go decision is recorded, so `rollback-config` no longer applies. Recovery is a native backup restore.

## Legacy infrastructure (audited 14 Nov 2026)

CI (`.github/workflows/ci.yml`) lints and typechecks; it does not start a database. `db-schema.yml` runs `prisma generate` against a placeholder URL. `deploy.yml` deploys the frontend to Vercel. `render.yaml` is production and stays as it is. None of them reference `docker-compose.yml`, `prisma dev` or `keep-db`.

| Item | Decision | Why |
|---|---|---|
| Native PostgreSQL 17, `tools/db/*`, Task Scheduler jobs | Keep | The supported development database. |
| `docker-compose.yml` (Postgres 15) | Deprecate | Not used by `pnpm dev`, CI, tests or deploy. Removal waits for approval; the file is harmless while nothing starts it. |
| `keep-db.js`, `pnpm db:keep`, `pnpm db:stop` | Deprecate | They refuse to start. The code stays until the PGlite retention date so a recovery start (`PROJECTFLO_ALLOW_PGLITE=1`) is still possible. |
| PGlite data dir, cold copies on E: and M:, `.env.pglite-rollback-*`, Streams archive | Archive until 28 Nov 2026 | The approved retention window. Do not delete before then. |
| `docs/native-postgres-migration-plan.md`, `docs/local-dev-operations.md` PGlite sections | Archive | Historical. The runbook in this file wins. |
| `db:status` | Keep | Alias of `db:check`. |
| `.local/migration-recovery/*` | Archive | Gitignored transfer and rehearsal scripts. Not a second way to run the app. |
| Prisma migration history, `render.yaml` | Keep | Production deploys replay this history. |
