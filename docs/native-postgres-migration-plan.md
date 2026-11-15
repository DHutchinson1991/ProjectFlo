# Native PostgreSQL migration plan (local development)

Status: **Cut over 14 Nov 2026, 19:21 UTC (user-approved 19:03). The shared database is native PostgreSQL 17 `projectflo_dev`; PGlite is retired and archived. The go decision was recorded on the database, API and health evidence. The browser walks wait on a frontend syntax error, which is outside the database work.** Earlier milestones: Phase 1 13:12 UTC, Phase 2 13:40 UTC, rehearsal passed 14:03 UTC.

**Current operating procedures are in `docs/database-operations.md`.** That file supersedes this plan wherever they differ. In particular:
- storage is E:, not M:;
- roles are separated (`projectflo_migrator` owns the schema, `projectflo_app` has rows only);
- secrets other than the app password are in DPAPI, not `.env`;
- rollback is as described in section 6 below;
- the cutover is scripted in `tools/db/cutover.js`.

Readiness work 14 Nov, 17:30–18:30 UTC:
- **Roles separated** and verified: `verify-privileges.js` passed, and `verify-prisma-guards.js` showed that `migrate reset`, `db push --force-reset`/`--accept-data-loss`, `migrate resolve` and `migrate deploy` are all refused for the app URL.
- **Text-exact transfer** (`tools/db/transfer.js`): from the Phase 2 cold copy, 239/239 tables and 6,269/6,269 rows with identical fingerprints, 0 catalog differences, 17 identical migrations, 0 foreign-key orphans.
- **`20261114023000` on rehearsal** through `db:migrate:apply`: backup, verified restore, deploy as migrator, then a schema check passed.
- **App-role API on `:3012`:**
  - Health checks all pass, including the inquiry list, now that the column exists.
  - Soak with writes: 23,632 requests, 3,376 writes, 0 failures.
  - The killed lock-holding client left 0 locks.
- **`express` declared** in the backend: a bare `node dist/main.js` starts.
- **Backups and monitoring** run under Task Scheduler. The first daily backup was verified, with a copy on M:.

Decisions:
- data and backups both on E:;
- the Streams store is archived to E: during the Phase 2 stop;
- Agent 3 is the migration owner;
- Agent 3 schedules the windows and announces them in `docs/progress.md` at least 15 minutes ahead.

Because data and backups share one physical disk, a copy off E: is still recommended. E: also holds Adobe Premiere media caches, so watch its free space closely.

Phase 1 result:
- **Install:** PostgreSQL 17.12 (EDB installer, SHA-256 and EnterpriseDB signature verified), service `postgresql-x64-17` running, Automatic, NetworkService, data `E:\PostgreSQL\17\data`.
- **Network and auth:** listens on `127.0.0.1` and `::1` only; `pg_hba` allows localhost with scram only.
- **Logging and time zone:** bounded logs (`postgresql-%a.log`, truncate on rotation, 1 day / 50 MB), slow statements over 1 s and lock waits logged, time zone UTC.
- **Databases:** role `projectflo_app` (not superuser) owns `projectflo_dev`, `projectflo_shadow`, `projectflo_test` and `projectflo_rehearsal`. All are UTF8 with collation `C`, `CONNECT` revoked from PUBLIC, and all empty.
- **Secrets:** passwords live in the gitignored root `.env` (`PROJECTFLO_PG_SUPERUSER_PASSWORD`, `PROJECTFLO_PG_APP_PASSWORD`).
- **Concurrency check:** `pgbench`, 20 clients for 30 s on `projectflo_test`: 298,213 transactions, 0 failed, 2.0 ms average. Tables removed afterwards.
- **Not touched:** the app still runs on `prisma dev` `:51214`, and `packages/backend/.env` is unchanged.

Phase 2 result (window 13:35:47–13:40:20 UTC, 4 min 33 s downtime):
- **Before the stop:** live CSV fingerprint backup `.local/db-backups/2026-11-14-phase2`: 239 tables, 6,269 rows. E: had 208.4 GB free.
- **Cold snapshot** with the watcher and supervisor stopped, so nothing could restart the database:
  - `E:\ProjectFloBackups\pglite\2026-11-14-phase2\projectflo`
  - `M:\ProjectFloBackups\pglite\2026-11-14-phase2\projectflo` (a separate physical drive)
  - Each copy has `SHA256SUMS.txt`: 3,373 files, 0 mismatches.
- **Streams store:**
  - Archived to `E:\ProjectFloArchive\prisma-streams\2026-11-14\projectflo`, outside every database directory: 4 files, 15.08 GB, hash-verified.
  - The original store was a separate SQLite file outside `.pglite`. It was removed only after verification, which freed 15.08 GB on C:.
  - The supervisor now caps the Streams backlog at 1 GB (`DS_LOCAL_BACKLOG_MAX_BYTES`).
- **Restart:** done through WMI, so the database runs outside every Windows job. `verify-manifest` on `:51214` returned `MANIFEST_MATCH`, and the original database kept all its records.

Phase 3–5 rehearsal result (14 Nov, 13:45–14:03 UTC):
- **pg_dump against `prisma dev` is not usable for data.**
  - It hangs at connect because pglite-socket never answers libpq's SSL request. `PGSSLMODE=disable` and `PGGSSENCMODE=disable` fix the hang.
  - All connections share one PGlite session. pg_dump's read-only snapshot transaction then makes `prisma dev`'s own WAL-capture queries fail, and `prisma dev` exits. This crashed the snapshot copy, never the live server.
  - pg_dump also leaves an empty `search_path` and prepared statements behind for the next connection.
  - Schema-only pg_dump works.
- **Export method:**
  - Schema came from `pg_dump --schema-only -n public` on a running copy of the verified cold snapshot (port 51243, never `:51214`). The `prisma_dev_wal` triggers and the public-schema entries were filtered out.
  - Data came from the project's CSV fingerprint backup, loaded in a single transaction. Sequence values were copied from the source.
  - Tools: `.local/migration-recovery/restore-native.js` (only writes to `projectflo_rehearsal` or `projectflo_restore_check`) and `compare-databases.js`.
- **Record comparison, snapshot copy against `projectflo_rehearsal`: `COMPARE_PASS`.**
  - 239 of 239 tables and 6,269 of 6,269 rows matched, with identical md5 fingerprints per table.
  - Catalogs had 0 differences: 2,422 columns, 741 constraints, 872 indexes, 74 enums and 237 sequences.
  - 237 of 237 sequence values were identical, and none was behind its max id. All 502 foreign keys had 0 orphans.
  - The target has no extra objects. The source's only extras are `_prisma_dev_wal` and its 239 capture triggers, which were deliberately not copied.
  - Spot records were identical: inquiries 298, 463, 496, 529, 530, 595, 596 and 630 with their clients, and project 133 linked to inquiry 298.
- **Migration history:**
  - `_prisma_migrations` was identical on both sides (17 rows).
  - `prisma migrate status` reports only `20261114023000_inquiry_column_location_intelligence` pending, as on the live database.
  - `migrate diff` from the 17 applied migrations to the rehearsal database found no difference. No migration was reapplied, rewritten or marked applied.
- **Application compatibility:**
  - An isolated API on `:3012` ran against `projectflo_rehearsal` with Stripe keys blanked.
  - The health check matched the live API exactly. SQL, login, refresh rotation, brands, inquiries 298 and 630, and the missing-inquiry 404 all passed. The inquiry list returned 500 on both, because of the pending `customer_snapshot` column.
  - Soak test: 3 parallel clients for 4 minutes made 56,273 requests, including 8,039 writes (`PATCH /api/packages/595`). All returned 200.
  - Killed-client test: a separate `psql` client held a row lock mid-transaction and was killed. Requests waited at most 4.95 s, the lock was released immediately, and 0 locks remained. On PGlite this same case stalls the server.
- **Not yet done:** a browser booking walk on PostgreSQL 17. This happens at cutover against the real frontend, before the old database is retired.
- **Cleanup:** the rehearsal API and the snapshot server were stopped, and the disposable `projectflo-snapcheck` data was removed. Both cold copies and the Streams archive are kept.

Cutover risks:
1. **Writes after the snapshot.** The live database keeps changing, so cutover needs a write freeze, a fresh fingerprint backup and a fresh cold copy. Then the restore and `compare-databases` run again against `projectflo_dev`. The rehearsal result does not carry over automatically.
2. **Pending migration `20261114023000`.** Apply it once, either on the live database before the freeze or on `projectflo_dev` after the restore, through the normal migrate command and with its owner. Never apply it in both.
3. ~~`express` is not declared~~ Fixed 14 Nov: `express` 5.1.0 is a backend dependency, and a bare `node dist/main.js` starts.
4. **PGlite-only behaviour.** Code that relied on the shared session, for example a session setting expected to persist across requests, will behave differently. None was seen in the soak or the health check.
5. **Data and backups share E:.** Every backup is now copied to M: with its hash re-checked, and restored into `projectflo_restore_check` for verification.
6. **No `db:watch` is running** until the next `pnpm dev`. Until cutover, a supervisor exit means an outage with no automatic respawn.

The original proposal follows. Phase 2 and the Phase 3–5 rehearsal are done (results above). Cutover (Phase 6 onward) needs separate approval. The current Prisma Postgres (`prisma dev`) database on `127.0.0.1:51214` stays the source of truth until cutover is approved and verified. Production (Render) is out of scope and untouched.

Evidence gathered 14 Nov 2026, read-only.

## 1. Root-cause assessment

### What runs today

| Item | Value |
|---|---|
| Prisma ORM / CLI | 6.9.0 (`prisma`, `@prisma/client`) |
| Database engine | PGlite 0.4.3: PostgreSQL **17.5 compiled to 32-bit WebAssembly**, inside one Node process |
| Wire server | `@electric-sql/pglite-socket` 0.1.3 via `@prisma/cli-dev` 0.16.28 (`prisma dev`) |
| Where the data lives | database `template1` (the proxy answers every database name with it), 33 MB; `.pglite` dir 94 MB |
| Catalog | 239 tables, 502 foreign keys, 237 sequences, 74 enums, 0 functions/views in `public`, only `plpgsql` extension, encoding UTF8, collation `C`, time zone `Etc/GMT0` |
| Migrations | 18 directories; 17 applied in `_prisma_migrations` (last `20261114120000_optional_schedule_sections`, includes `20261114010000_moment_coverage_and_links`). `20261114023000_inquiry_column_location_intelligence` is **not applied** |
| Project 133 | present: "Pass Two's Wedding", inquiry 298 |
| Extra objects | schema `_prisma_dev_wal` (table `events`, functions `capture_event`, `install_all_triggers`) and trigger `prisma_dev_wal_capture` on **all 239 tables** |

### Why it is unstable (structural, not configuration)

1. **One session for every connection.** pglite-socket queues all clients onto a single PGlite session. While any client is inside a transaction, every other connection waits (`isInTransaction` + `lastHandlerId` in `QueryQueueManager`). One slow Prisma transaction stalls the API, scripts and specs together. Prepared statements collide across clients (`prepared statement "s3" already exists`, recorded 13 Nov), which is why the URL needs `pgbouncer=true`.
2. **Hard limit of 10 connections** with a plain-text `Too many connections` reply that Prisma reports as P1001.
3. **Upstream server defects.** Leaked connection slots on client reset, and a queue that wedges after a failed query. Both are patched in our pinned install, but the patches are local and fragile.
4. **`COPY` desynchronises the session.** Recorded 13 Nov: a `COPY` forced a restart. This blocks standard tools (`pg_dump` and `psql \copy`) against the live server.
5. **The host process crashes.** On Node 24 / Windows, `prisma dev` aborted natively (0xC0000409); moved to Node 22.
6. **The database's lifetime is tied to a terminal.** `prisma dev` is an ordinary child process. It lived in the Windows job of whatever shell launched it, and the 05:11 outage was that job being torn down. Fixed going forward (WMI launch), but the database is still an app-level process, not an OS service.
7. **Uncontrolled disk growth from Prisma Streams.** Every write fires `prisma_dev_wal_capture` into `_prisma_dev_wal.events`, and query insights are streamed as well. Both are fed to a SQLite store at `%LOCALAPPDATA%\prisma-dev-nodejs\Data\durable-streams\projectflo`: **15.4 GB** for a 33 MB database. It hit its 10 GB backlog cap at 09:19. It now rejects every append (about 800 log lines a minute) and still grows about 0.8 MB a minute. Project Flo does not use Streams.
8. **C: free space is volatile.** It read 6.6 GB at 11:2x and 57 GB at 12:0x. The data, the Streams store and Windows temp are all on C:.

Items 1, 2, 4 and 7 are inherent to `prisma dev` / PGlite: an embedded, single-user database exposed over a socket. They can be mitigated but not removed. That is the case for a native server.

## 2. Recommended architecture

- **PostgreSQL 17** (latest 17.x minor), the EDB Windows build, installed as the Windows service `postgresql-x64-17`, start type Automatic. It matches the current major version (17.5), so the logical dump restores without a version downgrade. It is within Prisma 6.9's supported range; 18 is not needed and is less proven with Prisma 6.9.
- The service is independent of Next.js, NestJS, `pnpm dev` and Cursor. Project Flo scripts **never start, stop, reset or recreate it**; they only check it.
- Listens on `127.0.0.1` and `::1` only, port 5432 (currently free). `pg_hba.conf`: localhost only, `scram-sha-256`. No remote access.
- Databases, all created `ENCODING 'UTF8' LOCALE 'C' TEMPLATE template0` to keep today's `C` collation and index ordering, with time zone `UTC`:
  - `projectflo_dev`: development, the target of the restore.
  - `projectflo_shadow`: Prisma shadow database for `migrate dev`.
  - `projectflo_test`: tests only; may be wiped by test tooling, never by dev tooling.
- Roles: `projectflo_app` (login, owns the three databases, not superuser), plus `postgres` (superuser, for admin only). Passwords are generated, stored in the gitignored root `.env` / `packages/backend/.env`, and never printed or logged.
- One URL shape:
  - `DATABASE_URL=postgresql://projectflo_app:<secret>@127.0.0.1:5432/projectflo_dev?connection_limit=10&pool_timeout=20`
  - `SHADOW_DATABASE_URL=…/projectflo_shadow`
  - `TEST_DATABASE_URL=…/projectflo_test`
  - Remove `pgbouncer=true`, `connect_timeout=0` and `socket_timeout=0`, which existed only for the proxy. `max_connections` = 100.
- Prisma ORM, `schema.prisma` and every migration file are unchanged. `_prisma_migrations` is carried over verbatim (same checksums). Nothing is marked applied by hand.
- No Prisma Streams and no change-capture triggers: they are excluded from the restore.
- `prisma dev`, `keep-db` and the Streams store are retired only after the rollback window, with approval.

### Storage placement (original proposal, superseded)

Decided and implemented: PostgreSQL data at `E:\PostgreSQL\17\data`, backups at `E:\ProjectFloBackups`, and every backup copied to `M:\ProjectFloBackups`. E: also holds the Adobe caches; the monitor watches its free space. The table below is the original proposal.

| Disk | Device | Free | Health | Proposed use |
|---|---|---|---|---|
| C: | ADATA SX6000PNP NVMe | 57 GB (volatile) | Healthy | nothing new |
| M: | SanDisk SSD PLUS 1 TB SATA (disk 0), NTFS | 393 GB | Healthy | **PostgreSQL data dir** `M:\PostgreSQL\17\data` + latest local backup |
| E: | WD Blue 500 GB SATA (disk 2), NTFS | 209 GB | Healthy | **backup set** `E:\ProjectFloBackups\postgres` (separate physical disk) |
| L: | Seagate 8 TB HDD, exFAT | 3.4 TB | **Warning** | not used (exFAT has no journal; volume health warning) |

M: is reliable and large enough. A write-through test sustained 86 MB/s, which covers a 33 MB database many times over. Backups must not sit only on the same physical disk as the data, so the full retention set goes to E: and M: keeps the latest copy for fast restores.

## 3. Backup and restore strategy

- **Logical backups:** `pg_dump -Fc` of `projectflo_dev`.
  - Run by Windows Task Scheduler as the user, independent of `pnpm dev`: nightly at 02:00, and on demand with `pnpm db:backup`.
  - **Mandatory before every migration**: the migration owner's command runs it first.
- **Retention:** 14 daily, 8 weekly, 6 monthly, and pre-migration dumps for 30 days. Pruned only by the backup tool, and only after a newer backup has passed verification.
- **Restore verification, every backup:**
  - Restore into `projectflo_restore_check`.
  - Compare per-table `count(*)` and row fingerprints (`md5` of the row text) against a manifest taken in the same snapshot.
  - Compare `_prisma_migrations` rows and run `prisma migrate diff` from the restored database to `schema.prisma`.
  - Then drop `projectflo_restore_check`.
  - A backup that fails verification is flagged and never counts toward retention.
- **Manifest next to each dump:** row counts, fingerprints, migration rows, dump SHA-256, server version.
- The existing CSV fingerprint backups in `.local/db-backups/` are kept as they are.

## 4. Migration and cutover procedure

Each phase ends with a recorded result in `docs/progress.md`. Any failed check stops the procedure; the current database is never the target of a write.

**Phase 0: approval and notice (no impact).** Agents 1 and 2 are told the schedule. No infrastructure operations happen outside the announced windows.

**Phase 1: install (no impact on the running app; needs the user for one UAC prompt).**
1. Install PostgreSQL 17.x from the EDB installer (via `winget install PostgreSQL.PostgreSQL.17` or the signed EDB download). Verify the publisher signature.
2. Data dir `M:\PostgreSQL\17\data`, port 5432, service Automatic.
3. Apply the config: `listen_addresses = 'localhost'` and the logging settings in section 5.
4. Create the roles and the three databases.
5. Confirm with a fresh connection `SELECT version()`, and that `pg_postmaster_start_time()` survives a `pnpm dev` restart.

**Phase 2: cold snapshot of the current database (window about 2 minutes, announced).**
1. Live read-only CSV fingerprint backup with the proven `.local/migration-recovery/backup.js` (`SELECT` only).
2. `keep-db --stop`, then copy `%LOCALAPPDATA%\prisma-dev-nodejs\Data\projectflo` to `M:\ProjectFloBackups\pglite-<timestamp>`, with a SHA-256 manifest. This copy is the full rollback artifact.
3. `keep-db --daemon`. Confirm the live manifest still matches, and that `pnpm dev:health` passes.
4. Optional, with approval: move the 15.4 GB Streams store to `M:\ProjectFloBackups\durable-streams-<timestamp>` during the same stop. It is recreated empty with the 1 GB cap.

**Phase 3: export from the copy, never from the live server.**
1. Serve the **copy** with PGlite on a spare port (for example 51244).
2. Run `pg_dump` 17 against it: `--schema=public`, `-Fc`. That leaves out `_prisma_dev_wal` but keeps `_prisma_migrations`.
3. If `COPY` desynchronises the copy (the known proxy defect), fall back to the proven `SELECT`→`INSERT` path (`backup.js` / `restore.js`, 0 mismatches over 234 tables on 13 Nov), retargeted to native PostgreSQL.

**Phase 4: restore into a rehearsal database.**
1. `pg_restore` into `projectflo_rehearsal`, using a TOC list (`pg_restore -l`) with the 239 `prisma_dev_wal_capture` trigger entries removed.
2. Foreign keys are created after the data, so every foreign key is validated by the server during the restore.

**Phase 5: verify the rehearsal** (section 7 checklist, items 1–9).

**Phase 6: application rehearsal.** No effect on Agents 1 and 2.
1. A second API on port 3012 and a frontend on port 3011, pointed at `projectflo_rehearsal`.
2. Backend specs, `dev:health` adapted to those ports, and the write soak.
3. A multi-process test, a client killed mid-transaction, and the real booking walk in the browser.

**Phase 7: cutover (window about 15 minutes, announced; Agents 1 and 2 stop writing).**
1. `pnpm dev:stop` (the old database stays running).
2. A final CSV fingerprint backup, then a final cold copy as in Phase 2.
3. Export and restore again into `projectflo_dev` (fresh, because data changed after the rehearsal), with the same exclusions.
4. Verify that every count and fingerprint equals the final manifest, and that `_prisma_migrations` equals the 17 rows.
5. Save the old `packages/backend/.env` as `packages/backend/.env.pglite-rollback` (gitignored).
6. Write the native URLs. Switch `dev-log.js` `ensureDatabase` to "service running + fresh-connection `SELECT 1`", and stop it launching `keep-db`.
7. `pnpm dev`, `pnpm dev:health`, login, project 133 and a booking-flow walk. Then announce that agents can resume.
8. `keep-db --stop`. The old data dir and code stay in place, unused.

**Phase 8: soak and retire.**
- 72 hours of normal use with monitoring.
- After 14 days without rollback, and with approval, archive and remove the PGlite data dir, the Streams store and `keep-db`.

The pending migration `20261114023000` stays pending throughout. It is applied only by the migration owner, through `prisma migrate deploy`, after a pre-migration backup, never as part of cutover.

## 5. Disk-space management, monitoring and logs

- `pnpm db:monitor`, also a Task Scheduler job every 10 minutes, outside `pnpm dev`. It writes a status file and a Windows Application event, and a toast on error. It checks:
  - service running;
  - a **fresh** connection completes `SELECT 1` and a write and rollback on a health table within 2 s;
  - free space on C:, M: and E: (warning below 20 GB, critical below 10 GB);
  - `projectflo_dev` size (warning above 1 GB, or growth above 50% in 24 h);
  - PostgreSQL log dir size (warning above 500 MB);
  - last verified backup age (warning above 26 h);
  - connection count (warning above 80 of 100).
- `pnpm dev:health` and the `pnpm dev` banner show the latest monitor status.
- PostgreSQL logs:
  - `logging_collector = on`, `log_filename = 'postgresql-%a.log'`, `log_truncate_on_rotation = on`, `log_rotation_age = 1d`, `log_rotation_size = 50MB`. That is seven daily files, overwritten weekly, so bounded.
  - `log_min_duration_statement = 1000`, `log_connections` and `log_disconnections` off, and `log_lock_waits` on.
- Project Flo logs: `dev.log` is already truncated on each start. `prisma-dev.log` is retired with `prisma dev`. Monitor and backup logs keep 14 days.

## 6. Rollback

- **Before cutover:** nothing in the app has changed. Drop the rehearsal databases if wanted; the service can be uninstalled.
Corrected 14 Nov. Once native PostgreSQL takes a write, PGlite is stale. Switching back loses those writes, and replaying them is not a reliable general method: IDs, sequences and foreign keys diverge. So the design is:

- **After the switch, before go:** `tools/db/cutover.js rollback-config` restores `packages/backend/.env` only while every table in `projectflo_dev` still has the fingerprint taken right after the transfer. It refuses as soon as anything has been written, including a login. That rollback loses nothing, because nothing new exists.
- **Go/no-go comes before agents resume writing.** Agent 3 runs health, the inquiry/booking/production walks and the migration, then records `cutover.js go --confirm`. The walk's own writes (logins, test edits) close the lossless rollback. The decision point is therefore the health checks and read-only browser checks, before the first write.
- **After go, or after any native write: roll forward.** Fix the problem on native, or restore a verified native backup (`docs/database-operations.md`, Restoring). There is no lossless path back to PGlite. The PGlite data dir and both cold copies are kept as historical archives only.

## 7. Verification checklist and acceptance criteria

The rehearsal (Phase 5–6) and the cutover (Phase 7) must each pass all of these:

1. 239 public tables. Per-table `count(*)` equals the source for every table. Row fingerprints are 0 mismatches.
2. 502 foreign keys, 237 sequences, 74 enums, indexes and unique constraints are equal in number and definition (catalog diff). Every sequence's next value is above the table's max id.
3. `_prisma_migrations`: the same 17 rows, names, checksums, `finished_at` and `applied_steps_count`. `prisma migrate status` reports exactly one pending migration (`20261114023000`), the same as today. `prisma migrate diff` from the restored database to the live source schema is empty.
4. No `_prisma_dev_wal` schema and no `prisma_dev_wal_capture` triggers.
5. Spot records equal source values: accounts and users, brands, inquiries 298, 463, 496, 529, 530, 595, 596 and 630 with their client ids, project 133 with inquiry 298, contracts and signed documents, payments, invoices, films, moment coverage and links, location records, packages 595 and 596.
6. Auth: login, refresh rotation and logout through the API. Wrong-password and database-down errors behave as today.
7. Reads and writes through the API: the 6-minute soak with writes gives 0 non-2xx, plus a realistic create, update and delete on disposable records.
8. Multi-process: two API processes, a Prisma CLI command and a spec run, connected at once for 30 minutes, with 0 connection errors. A client killed mid-transaction leaves the others unaffected.
9. Independence: restarting Next.js, NestJS, `pnpm dev` and Cursor leaves `pg_postmaster_start_time()` unchanged.
10. Booking walk in the browser (inquiry → proposal → contract → booked project) on the rehearsal stack, then again after cutover.
11. Backup: `pnpm db:backup` and a verified restore-check pass. The scheduled task runs once unattended.
12. Monitor: each alert is fired once deliberately (low-disk threshold override, stopped connection target) and observed.

## 8. Decisions needing approval

1. **Install PostgreSQL 17 as a Windows service.** Admin rights are needed: the user clicks one UAC prompt, because agents run unelevated.
2. **Storage:** data on M:, backups on E:, latest copy on M:. The alternative is data on C: (faster NVMe, but volatile free space) with backups on M:.
3. **Two maintenance windows:** Phase 2 (about 2 minutes of database stop) and Phase 7 (about 15 minutes of write freeze), at times that suit Agents 1 and 2.
4. **The 15.4 GB Streams store:** move it to M: in the Phase 2 stop (recommended) or leave it until retirement. Deletion only after the 14-day window.
5. **One migration owner** who applies migrations to `projectflo_dev` after a pre-migration backup. Proposed: Agent 3 applies; feature agents write migration files and request deployment. Includes the pending `20261114023000`, which its owner must request.
6. **URL change for every agent's environment** (`packages/backend/.env`, `tools/dev/ready.js`, `env.example`), and retiring `pgbouncer=true`.
7. **Final removal** of the PGlite data dir and `keep-db` after the 14-day soak.

### Risks

- `pg_dump` against PGlite is untested here. The fallback path is proven, and the export only ever touches a copy.
- Source data lives in `template1`. The restore targets `projectflo_dev` explicitly; no one should point tools at `template1` after cutover.
- Records written between the final snapshot and the URL switch would be lost, which is why writes are frozen during Phase 7.
- Defender real-time scanning of `M:\PostgreSQL` can slow I/O. An exclusion for the data dir is optional and needs approval.
