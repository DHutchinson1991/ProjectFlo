# Migration reconciliation plan

Written 13 Nov 2026. Local development was repaired later the same day. This file remains the production inspection checklist. Do not run it against Render until that work is explicitly approved. The repair and the deployment plan are in [database-migration-recovery.md](database-migration-recovery.md).

## What was known before the local repair

Before the repair, local `_prisma_migrations` was absent, so `prisma migrate status` listed every file as unapplied. The live local schema was ahead of a replay of those files: it had wizard tables, customer accounts, date states, `auth_sessions`, `auth_tokens`, and `package_deliverables`. It did not have `needs_assessment_*` or `_deprecated_discovery_questionnaire_*`. Replaying the folder on that database would have failed. The repair did not replay it. Current local status is in [database-migration-recovery.md](database-migration-recovery.md).

Render's build runs `prisma migrate deploy` only. Replacing `0_baseline` changes its checksum. If production has already recorded that checksum, the next deploy fails before any new SQL runs.

The local backup from 12 Nov is `.local/db-backups/2026-11-12` (234 tables). It is not a production backup.

## What to inspect, and nothing else

Use a read-only connection to the production database. Do not run `migrate dev`, `migrate reset`, `migrate resolve`, `db push`, or `db execute` against it.

1. Read `_prisma_migrations`: `migration_name`, `checksum`, `finished_at`, `rolled_back_at`, `applied_steps_count`. Copy the rows out. Do not update them.
2. Compare `checksum` for `0_baseline` with the checksum Prisma computes for the file in git. A difference means production and this folder have already diverged, and the file must not be replaced on its own.
3. List the production tables and columns that the local drift cares about: `client_contacts`, `inquiries.client_id`, `inquiries.date_state`, `inquiries.event_timeframe`, `auth_sessions`, `auth_tokens`, `package_deliverables`, and whether `needs_assessment_*` still exists.
4. Decide from those facts which git files match objects that are already in production, and which files were never applied there. Write that list down before generating any new baseline.

## Reconciliation, after the inspection

Do this in one change, with the production row list attached.

- If production's `0_baseline` checksum matches git, keep that file. Add a follow-up migration only for objects that are in git and missing in production. Do not mark a file applied unless its SQL effects are already present.
- If the checksum does not match, leave the current file in place until the production history is copied. A new baseline is a separate deploy plan: record the old checksum, replace the folder only when production's `_prisma_migrations` is updated in the same release, and do not replay SQL that production already has.
- Local development stays on `prisma db execute` for additive SQL until `_prisma_migrations` and the files describe the same database. Do not point that work at the Render database.

Stage 3 of the inquiry wizard did not need a schema change, so it did not add a migration.
