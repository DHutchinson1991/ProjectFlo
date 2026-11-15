---
description: "Use when creating Prisma migrations, writing backfill scripts, running data migrations, or maintaining database schema changes."
---

# ProjectFlo — Migrations & Backfill Scripts

## Prisma migrations

The authoritative workflow is in `.cursor/rules/operating.mdc` and `docs/database-operations.md`. In short:

### Workflow

1. Edit `packages/backend/prisma/schema.prisma`.
2. `pnpm db:migration:create <short_snake_name>`. It writes the migration folder from the schema using the shadow database, and never applies anything.
3. Review the SQL, then `pnpm db:migrations:status` (the new migration shows as pending).
4. Ask Agent 3 to apply it. Only Agent 3 runs `pnpm db:migrate:apply`, which backs up, checks drift, runs `prisma migrate deploy` as the migrator role, then generates and checks health.
5. `pnpm db:generate` if your API needs the new client before Agent 3's run regenerates it; restart the API.

Do not use `prisma migrate dev`, `prisma db push`, `prisma migrate reset` or `prisma migrate resolve` against the shared database. `pnpm db:push`, `db:reset` and `db:migrate` are blocked.

### Naming

- Folder: `<yyyymmddHHMMSS>_<snake_case_name>` (the repository convention), for example `20261114023000_inquiry_column_location_intelligence`.
- Descriptive: `add_equipment_availability`, not `update` or `fix`.

### Rules

- Never hand-edit, rename or delete a migration after it has been applied to any database.
- One logical change per migration.
- Additive first: new columns nullable or defaulted; backfills in the same migration.
- Destructive changes (drop column, drop table, type change) need the user's approval and two steps: deprecate, then remove in a later migration with the data preserved first.

### Baseline and history

Do not squash migrations or regenerate `0_baseline`: its checksum may already be recorded on Render. Do not delete rows from `_prisma_migrations` or mark migrations applied without running them. The 13 Nov 2026 repair kept `0_baseline` and added `20261113160000_reconcile_pushed_schema`; see `docs/database-migration-recovery.md`. Render builds run `prisma migrate deploy` only. Never add `prisma migrate resolve ... || true` to `render.yaml`.

If any Prisma command says "We need to reset the public schema", abort and tell Agent 3.

---

## Backfill scripts

Located in `packages/backend/scripts/`. Run manually via `node scripts/<name>.js` from the backend directory.

### Naming conventions

| Prefix | Purpose | Example |
|--------|---------|---------|
| `backfill-*` | Fill missing data after schema change | `backfill-task-due-dates.js` |
| `migrate-*` | Transform existing data to new shape | `migrate-inquiry-statuses-qualified.js` |
| `seed-*` | Create reference/lookup data | `seed-montage-system.js` |
| `check-*` | Read-only validation / audit | `check-task-integrity.js` |
| `cleanup-*` | Remove orphaned or stale data | `cleanup-orphaned-tasks.js` |
| `update-*` | Bulk update existing records | `update-payment-brackets.js` |

### Idempotency

All scripts **must** be safe to run multiple times:

- Use `upsert()` instead of `create()` when possible.
- Use `findUnique()` → conditional update to skip already-processed rows.
- Guard with `if (existing) return;` at the record level.
- Log the count of skipped vs. processed records.

### Script template

```js
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const records = await prisma.feature.findMany({ where: { /* needs backfill */ } });
  console.log(`Found ${records.length} records to process`);

  let processed = 0, skipped = 0;
  for (const record of records) {
    // idempotency check
    if (record.alreadyMigrated) { skipped++; continue; }
    await prisma.feature.update({ where: { id: record.id }, data: { /* ... */ } });
    processed++;
  }
  console.log(`Done. Processed: ${processed}, Skipped: ${skipped}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
```

### Safety

- Always test on a local database first.
- For destructive scripts (`cleanup-*`, `delete-*`): add a dry-run mode that logs what would be deleted without executing.
- Backfill scripts should not depend on the NestJS application context — use raw PrismaClient.
- Backfills that touch shared data are announced in `docs/progress.md` first; take `pnpm db:backup` before a bulk update or delete.
