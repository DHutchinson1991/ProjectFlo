---
description: "Use when configuring deployments, CI/CD pipelines, build scripts, or environment setup for production, staging, or preview environments."
---

# ProjectFlo — Deployment Conventions

## Agent rules
- **Always read this file before asking the user any question about environments, hosting, or infrastructure.** The full stack is documented here — do not ask what is already known.
- Production DATABASE_URL is managed by Render and is not stored locally. To run a one-off command against the Render DB, instruct the user to use the **Render Dashboard → ProjectFlo service → Shell tab**. The `DATABASE_URL` env var is already available there.
- Render is configured via **Render Blueprint** (`render.yaml`). Infrastructure changes (new services, env vars, DB config) must be made in `render.yaml`, not manually in the Render dashboard.

## Infrastructure

| Component | Platform | Config file |
|-----------|----------|-------------|
| Backend API | Render | `render.yaml` |
| Frontend | Vercel | `vercel.json`, Vercel dashboard |
| Database | Render PostgreSQL 15 | `render.yaml` (database section) |
| Local DB | Native PostgreSQL 17 after the cutover (`prisma dev` before it) | `docs/database-operations.md` |

## CI/CD (GitHub Actions)

| Workflow | Trigger | Steps |
|----------|---------|-------|
| `.github/workflows/ci.yml` | Push to `master`/`develop`, PRs | Lint (hard) → Typecheck (soft) → Test → Build |
| `.github/workflows/deploy.yml` | Push/PR to `master` | Deploy frontend (Vercel `project-flo`) → Deploy backend (Render) |

### Frontend Vercel project

Production frontend is **`project-flo`** → https://project-flo-five.vercel.app.

| | |
|--|--|
| Team slug | `dans-projects-3af68515` |
| Org ID | `team_2oNUVd5sVAXW5hx8fne3MSxz` |
| Project ID | `prj_41eYwpK4GKPwB42B252xbUbRICh6` |
| Root Directory | `packages/frontend` |

`deploy.yml` deploys from the **monorepo root** with both org and project IDs set (CLI requires both together). Deploying from `packages/frontend` with bare `vercel deploy --yes` auto-links a wrong project named `frontend` and fails with `NEXT_NO_VERSION`.

Secrets: `VERCEL_TOKEN` required; `VERCEL_ORG_ID` / `VERCEL_PROJECT_ID` optional overrides (workflow falls back to the IDs above).

## Build commands

### Backend (Render)

```bash
corepack enable && pnpm install && npm run build && npx prisma migrate deploy && npx prisma db seed
```

Start: `node dist/main`

### Frontend (Vercel)

Vercel auto-detects Next.js. Build output: `.next/`.

## Pre-deploy checklist

- [ ] `pnpm build` passes locally (both packages).
- [ ] `pnpm test` passes.
- [ ] `pnpm lint` passes (CI will block on failures).
- [ ] New migrations are committed and tested against a fresh database.
- [ ] No hardcoded `localhost` URLs in code destined for production.
- [ ] Environment variables for new features are added to Render/Vercel dashboards.

## Branch → environment mapping

| Branch | Environment | Auto-deploy |
|--------|-------------|-------------|
| `master` | Production | Yes (Render + Vercel) |
| `develop` | — | CI only (no deploy) |
| Feature branches | Vercel preview | Yes (Vercel PR previews) |

## Local development

```bash
npx pnpm@8.15.9 install       # Install all deps
npx pnpm@8.15.9 db:check      # Which local database is live, and is it healthy
npx pnpm@8.15.9 dev           # Start both apps
```

The local database is native PostgreSQL 17 (`projectflo_dev`) after the cutover. Before it, the legacy `prisma dev` server runs under the `keep-db` supervisor. See `docs/database-operations.md`. `docker-compose.yml` is leftover and not used. Production remains Render PostgreSQL.

Ports: Frontend = 3001, Backend = 3002, Prisma Studio = 5555.
