# Local studio bootstrap

Docker is not used for the local database. The database rules and commands are in `docs/database-operations.md`. `pnpm db:check` shows which database is live: native PostgreSQL 17 after the cutover, the legacy `prisma dev` server before it.

```
npx pnpm@8.15.9 db:check     # mode, identity, migrations, health (read-only)
npx pnpm@8.15.9 dev          # one session per checkout; a second start is refused
npx pnpm@8.15.9 dev:status
npx pnpm@8.15.9 dev:health
npx pnpm@8.15.9 dev:stop     # app servers only; the database keeps running
```

On native PostgreSQL, `pnpm dev` checks the Windows service and never starts or restarts it. `agent:ready` writes missing env files, seeds Moonrise if missing, and applies migrations only to an empty database; it never pushes the schema.

Legacy `prisma dev` (before the cutover only): the `keep-db.js` supervisor owns a real `prisma dev` child and restarts it when it exits or stops serving SQL. Do not use `prisma dev --detach` or `prisma dev start` on Windows. `pnpm db:stop` stops the supervisor.

Login: `info@dhutchinson.co.uk` / `ProjectFloDev!` — Moonrise is selected automatically.

Operations, health rules and recovery: `docs/local-dev-operations.md`.
