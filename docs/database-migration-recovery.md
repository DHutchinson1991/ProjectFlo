# Database migration recovery

13 Nov 2026. Local development history is repaired. Render production was not contacted and was not modified.

Prisma is 6.9.0 (`prisma` and `@prisma/client`). The migration lock provider is PostgreSQL. `schema.prisma` uses `DATABASE_URL` and `SHADOW_DATABASE_URL`. There is no separate direct URL.

## What was compared

| Source | Result |
|---|---|
| Migration files before this repair | 14 directories, `0_baseline` through `20261112170000_inquiry_date_states` |
| Development database before repair | PostgreSQL 17.5 (Prisma Postgres on 127.0.0.1:51214). 234 public tables. Schema matches `schema.prisma`. `_prisma_migrations` was absent, so `prisma migrate status` listed all 14 files as unapplied |
| Replay of those 14 files | Succeeds on an empty database. The result does not match `schema.prisma` |
| Fresh deploy of the 14 files plus the new reconcile migration | Matches `schema.prisma`. Checksums match the files |
| Render production | Not inspected. No production credential is stored in this workspace, the Render CLI is not installed, and the Docker daemon was not running |

The Prisma proxy answers `current_database()` with `template1` for every database name on a port. `prisma migrate status` prints the database name from the URL (`projectflo`). Ports keep the databases separate: 51214 is development, 51215 is its shadow, and the rehearsal servers used other ports.

`0_baseline` was not edited. Its SHA-256 is `23e5de2168486fdd11ee3f069389cd7056c675118a81d6c5c7b029663402ab06`.

## Why the 14 files are not the whole schema

Replaying them and diffing to `schema.prisma` produces one forward change:

- Add `auth_token_kind`, `auth_tokens`, `auth_sessions`, and `package_deliverables`.
- Add columns on `day_blueprint_ai_runs`, `invoices`, `service_packages`, and `user_accounts`.
- Replace the unique index `system_roles_name_key` with `system_roles_brand_id_name_key`.
- Drop `_deprecated_discovery_questionnaire_templates`, `_deprecated_discovery_questionnaire_questions`, and `_deprecated_discovery_questionnaire_submissions` after the unify migration renames them.

Development already had the destination. It did not have `needs_assessment_*` or the deprecated discovery tables. Those tables exist only when the 14 files are replayed from empty. The development database was built by schema pushes and direct SQL, not by that replay.

Customer-account and date-state columns were already present (`clients.brand_id`, `clients.account_type`, `client_contacts`, `inquiries.client_id`, `inquiries.date_state`, `inquiries.event_timeframe`). Replaying those two files on development would fail because the objects exist.

## Recovery chosen

Keep every historical file, including `0_baseline`. Add one new migration, `20261113160000_reconcile_pushed_schema`, containing the diff above plus a guard: if any deprecated discovery table still has rows, the migration raises and does not drop them.

That file is the path for an empty database and for any database that has actually applied the 14 files. It is not replayed onto a database that already matches `schema.prisma`.

Development was already at that schema, and `_prisma_migrations` did not exist. The repair inserted history rows and did not execute the migration SQL. Each row matches the shape written by `prisma migrate resolve --applied`: `finished_at` set, `rolled_back_at` null, `logs` empty, `applied_steps_count` 0, checksum equal to the SHA-256 of the file. A real `migrate deploy` records `applied_steps_count` 1. Prisma treats both as applied.

`prisma migrate resolve --applied` wrote the first rehearsal row and then failed on this proxy with `prepared statement "s3" already exists`. The remaining rows were inserted to the same shape. After that, `prisma migrate status` reported the schema up to date. The same insert procedure was used on development only after the rehearsal passed.

## Backup

Read-only CSV backup, 234 tables, 4,402 rows:

`.local/db-backups/2026-11-13-pre-recovery`

Row fingerprints are `count(*)` plus `md5` of each row's text, ordered by that hash. The development database matched this manifest before the repair, after the repair, and again after a later supervisor restart. Counts that matter for the booking records stayed at inquiries 26, clients 24, contracts 6, payments 3, invoices 11, projects 5, brands 1, user accounts 4.

`COPY` against the Prisma proxy desynchronised the session and the supervisor restarted Prisma Postgres. The restart did not drop the data directory. Later restores used `INSERT`. The 12 Nov JSON backup is still at `.local/db-backups/2026-11-12` and was not used as the restore source.

## Rehearsal

Disposable Prisma Postgres only. Development port 51214 was not a target until the checks below passed.

1. Replay plus the reconcile SQL on the shadow port matched `schema.prisma` (`prisma migrate diff` exit 0, empty script).
2. `migrate deploy` of all 15 files onto empty port 51225 applied every file. The diff to `schema.prisma` was empty. All 15 checksums matched the files, with `applied_steps_count` 1.
3. The 13 Nov backup restored onto empty port 51234 with 0 fingerprint mismatches (234 tables, 2,356 columns, 722 constraints, 851 indexes, 71 enums). The diff to `schema.prisma` was empty. `_prisma_migrations` was absent, so status listed all 15 files as unapplied. That is the original mismatch, with data present.
4. History rows were recorded without running SQL. The manifest still matched. Status reported up to date. After a restart that cleared a poisoned prepared-statement session, the diff was empty again.
5. A disposable probe migration created `schema_rehearsal_probe` and inserted one row. Deploy applied only that file. The 234-table manifest still matched. Contracts, payments, invoices, and inquiries were unchanged. The probe directory was then deleted and is not part of the maintained history.

## Development after repair

`prisma migrate status` on 127.0.0.1:51214:

`15 migrations found in prisma/migrations. Database schema is up to date!`

The diff from the live database to `schema.prisma` is empty. All 15 checksums match. The manifest still matches, including the contract, payment, and invoice rows.

An empty `migrate dev --create-only` trial created `20261113154126_future_check` and then the proxy closed the connection (`P1017`). The supervisor restarted Prisma Postgres. The data and the 15 history rows were still there. The empty migration was not applied and the directory was removed. Status is up to date again. Do not treat a connection drop as a reason to reset.

Application checks after that restart:

- `POST /api/auth/login` returned 200 for the local dev user.
- `GET /api/brands` returned Moonrise Films.
- `GET /api/projects/133` returned project 133 with client 232.
- `GET /api/clients` returned 24 clients, the same count as the table.
- The studio signed in at `http://localhost:3001`. Inquiries opened on Moonrise Films with the All (19) filter. The inquiries table still has 26 rows; the list is filtered. Project 133 opened as Pass Two's Wedding, 12 Jun 2027, Pass 2 Wedding Package, 1 estimate, 1 quote, 2 invoices, 1 contract.

Jest, mocked database, 6 suites, 25 tests passed: `booking-flow.spec.ts`, `ensure-client.spec.ts`, `event-date.spec.ts`, `invoice-standing.spec.ts`, `schedule-handover.spec.ts`, `agreed-payment-terms.spec.ts`.

## Local rollback

Do not run `prisma migrate reset`, `db push --force-reset`, or the historical SQL against development.

If the history rows are wrong and the schema and business data are still good, `DROP TABLE "_prisma_migrations"` returns development to the pre-repair catalog. Take a fresh fingerprint first. Do not do this as a routine step. The current rows match the files and status is clean.

If business data is damaged, restore `.local/db-backups/2026-11-13-pre-recovery` onto a new database and compare fingerprints before replacing development. The restore script used for the rehearsal is `.local/migration-recovery/restore.js`. It refuses port 51214.

## Production plan

Approved 13 Nov 2026. The Render build command was changed in `render.yaml`. The production database was not modified. No production credential is available in this workspace, so the inspection below is still required before a deploy is pushed.

The build no longer runs `prisma migrate resolve --applied 0_baseline || true`. It builds, runs `prisma migrate deploy`, then seeds. A checksum mismatch or a migration that does not apply fails the deploy. `|| true` no longer hides that.

The old command recorded `0_baseline` as applied without running it when history was missing, then deployed later files against whatever schema was there. If production had already recorded `0_baseline`, the failed resolve was ignored and deploy ran only migrations that were not recorded.

### Before any production write

1. Take a Render backup and prove it restores on a separate database. The local CSV backup is not a production backup.
2. Read `_prisma_migrations` only: `migration_name`, `checksum`, `finished_at`, `rolled_back_at`, `applied_steps_count`.
3. Compare the `0_baseline` checksum with `23e5de2168486fdd11ee3f069389cd7056c675118a81d6c5c7b029663402ab06`.
4. Record whether these objects exist, and whether the deprecated discovery tables have any rows: `client_contacts`, `clients.brand_id`, `clients.account_type`, `inquiries.client_id`, `inquiries.date_state`, `inquiries.event_timeframe`, `auth_sessions`, `auth_tokens`, `package_deliverables`, `needs_assessment_*`, `_deprecated_discovery_questionnaire_*`.
5. Record row counts for `contracts`, `contract_signers`, `payments`, `invoices`, `inquiries`, and `clients`.

### How to choose

- Checksum of `0_baseline` differs from the file: stop. Do not replace the file and do not deploy this history.
- Recorded history is a prefix of the 15 files, checksums match, and the database matches a replay of that prefix: deploy may run the remaining files. The reconcile migration aborts if the deprecated discovery tables contain rows. Signed contracts and finance tables are not in its SQL.
- The schema already matches `schema.prisma` but history is missing or incomplete: do not run the SQL. After the backup, mark a file applied only when its objects are already present. Do not mark `0_baseline` applied on an empty database.
- History is missing and the baseline tables are missing: `migrate deploy` runs `0_baseline` and creates the schema. Do not mark that file applied by hand on an empty database.

### Deploy sequence, after approval

1. Backup, and confirm the decision above in writing.
2. Deploy one release with the current `render.yaml`. `migrate deploy` applies only migrations that are not already recorded. Do not add `resolve --applied 0_baseline || true` back.
3. If a migration fails, PostgreSQL rolls that migration back. Do not reset. Restore the backup if a committed migration left the wrong schema or changed rows.
4. After deploy, read `_prisma_migrations`, repeat the row counts, and sign in and open one known project.

## Independent verification — 13 Nov 2026, later the same day

The repair above was checked again without repeating it. Development port 51214 was not reset, and its migration rows were not rewritten. Production was not contacted.

| Check | Result |
|---|---|
| `render.yaml` | Build runs `prisma migrate deploy` and then `prisma db seed`. `migrate resolve` and `\|\| true` are absent |
| Migration folder | 15 directories, `0_baseline` through `20261113160000_reconcile_pushed_schema`. The rehearsal probe and the empty future-check directory are not in the folder |
| `0_baseline` checksum | Matches `23e5de2168486fdd11ee3f069389cd7056c675118a81d6c5c7b029663402ab06` |
| `prisma migrate status` on 51214 | 15 migrations found. Database schema is up to date |
| History rows | 15 rows, every checksum matches its file, `finished_at` set, `rolled_back_at` null, `applied_steps_count` 0. That is the inserted history, not a deploy that executed the SQL |
| Live schema versus `schema.prisma` | `prisma migrate diff` produced an empty script |
| Business counts | inquiries 26, clients 24, contracts 6, payments 3, invoices 11, projects 5, brands 1, user accounts 4 |
| Backup fingerprint | 232 of 234 tables still match `.local/db-backups/2026-11-13-pre-recovery`. `auth_sessions` grew from 128 to 131. Inquiry 430 is the only inquiry with `updated_at` after the backup; that row is the synthetic returning-inquiry probe, not a migration rewrite |
| Fresh database | Empty database on port 51215. `prisma migrate deploy` applied all 15 files. The diff to `schema.prisma` was empty. Those rows have `applied_steps_count` 1 |
| Later SQL | A one-row probe table was created on port 51215 only, then dropped. Port 51214 did not have the table. Status on 51214 stayed up to date, and inquiries stayed at 26 |

History being up to date is not the same fact as the schema matching. Both were checked. On development they agree. On the fresh database they also agree, and the history there was produced by executing the SQL.

`applied_steps_count` 0 on development is expected for rows inserted by `migrate resolve` style. Prisma still treats them as applied. A database that actually ran the files, such as the port 51215 rehearsal, records 1.

### Production remains blocked

No Render credential is in this workspace, and the Render CLI is not installed. Production `_prisma_migrations` has not been read. Do not deploy.

`migrate deploy` is not safe just because the build no longer hides errors. What it would run depends on production's recorded history:

- Checksum of a recorded file differs from the repository: deploy fails before SQL. Stop, and do not replace `0_baseline`.
- No history, and the tables already exist: the first file, `0_baseline`, does not apply to a non-empty database. That is the failure mode seen when deploy was pointed at a schema that already had tables.
- History is the first 14 files and their checksums match: deploy runs only `20261113160000_reconcile_pushed_schema`. That file drops the deprecated discovery tables after counting their rows, replaces `system_roles_name_key` with a brand-scoped unique index, and creates `auth_tokens`, `auth_sessions`, and `package_deliverables`. It fails if those deprecated tables are missing, or if the auth objects already exist. Signed contracts and invoice rows are not in its statements. A failed migration rolls back that migration. Do not reset.
- Schema already matches and history is only marked, as on development: do not execute the SQL. Mark a file applied only after a backup, and only when its objects are already present.

The build also runs `prisma db seed` after deploy. That seed upserts Moonrise catalog, team roles, and brand membership. It is a production write even when no migration runs. The recommendation from the later Stage 5 pass is to remove it from the routine build and run it only as an explicit bootstrap. `render.yaml` has not been changed. Confirm that choice before any deploy. This verification did not change the seed.

The older error-ledger entry that says to put `prisma migrate resolve --applied 0_baseline || true` back into `render.yaml` is superseded. Do not follow it. `.github/instructions/migrations.instructions.md` matches the current build command.

### Read-only production commands, when a credential exists

Run these from `packages/backend` with `DATABASE_URL` set to a read-only production connection in the shell, not pasted into chat or a log. Do not run `migrate deploy`, `migrate resolve`, `migrate reset`, or `db execute` against production.

```
npx prisma migrate status
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code --script
```

Then, still read-only, select `migration_name`, `checksum`, `finished_at`, `rolled_back_at`, and `applied_steps_count` from `_prisma_migrations`. Compare `0_baseline` with the checksum above. Record whether `client_contacts`, `auth_sessions`, `auth_tokens`, `package_deliverables`, and `_deprecated_discovery_questionnaire_templates` exist, and the row counts for `contracts`, `payments`, `invoices`, `inquiries`, and `clients`.

Local development can take a new migration from this history. Do not reset 51214 to create one. Production deploy stays blocked until the checks above are done and the plan is approved.
