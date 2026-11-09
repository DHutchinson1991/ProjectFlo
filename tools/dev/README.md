# Local studio bootstrap

Docker is not used for the local database. `pnpm agent:ready` starts a detached Prisma Postgres supervisor (`tools/dev/keep-db.js`), writes env files, pushes the schema, and seeds Moonrise.

Do not use `prisma dev --detach` or `prisma dev start` on Windows — those advertise "running" then die. The supervisor owns a real `prisma dev` child and restarts it if the protocol goes dead.

```
npx pnpm@8.15.9 db:keep     # start detached supervisor
npx pnpm@8.15.9 db:status
npx pnpm@8.15.9 db:stop
```

```
npx pnpm@8.15.9 agent:ready
npx pnpm@8.15.9 --filter @projectflo/shared build
npx pnpm@8.15.9 --filter backend run start:dev
npx pnpm@8.15.9 --filter frontend run dev
```

Login: `info@dhutchinson.co.uk` / `ProjectFloDev!` — Moonrise is selected automatically.
