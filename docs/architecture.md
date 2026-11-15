# Project Flo system architecture

Project Flo is a pnpm workspace. The studio UI is a Next.js 14 client. The API is NestJS 11. The API talks to PostgreSQL through Prisma: native PostgreSQL 17 locally after the cutover (`docs/database-operations.md`). Server state in the client is TanStack Query. Brand scope is the `X-Brand-Context` header.

Solid lines below are implemented connections. Dashed lines are present in code and were not confirmed against a running request in the verification log.

```mermaid
flowchart LR
  subgraph client [Next.js client :3001]
    Routes["app/(studio) and app/(portal)"]
    Features["features: platform, catalog, workflow, content, finance"]
    Query["TanStack Query"]
    Http["shared/api client"]
    Routes --> Features --> Query --> Http
  end

  subgraph api [NestJS API :3002]
    Platform["platform: auth, brands, users"]
    Catalog["catalog: packages, pricing"]
    Workflow["workflow: inquiries, proposals, projects"]
    Content["content: films, schedule, blueprints"]
    Finance["finance: estimates, quotes, contracts, invoices"]
    AI["ai: gemma, comfyui, blocking"]
  end

  Http -->|Authorization + X-Brand-Context| Platform
  Http --> Catalog
  Http --> Workflow
  Http --> Content
  Http --> Finance
  Content -.-> AI

  Platform --> DB[("PostgreSQL")]
  Catalog --> DB
  Workflow --> DB
  Content --> DB
  Finance --> DB

  Finance -.-> Stripe["Stripe listen in pnpm dev"]
  AI -.-> LM["LM Studio :1234"]
  AI -.-> Comfy["ComfyUI launcher"]
  Platform -.-> Mail["Outbound mail"]
```

## What each box is

| Piece | Where | Role |
|---|---|---|
| Routes | `packages/frontend/src/app` | Thin pages. Studio groups are `(platform)`, `(workflow)`, and `(content)`. Public pages are `(portal)`. |
| Features | `packages/frontend/src/features` | Screens, hooks, and feature API modules. |
| HTTP | `packages/frontend/src/shared/api/client/request.ts` | Adds the bearer token and `X-Brand-Context`. |
| Theme | `packages/frontend/src/shared/theme` | Material UI theme and tokens. |
| API | `packages/backend/src` | Controllers are mounted at `api/*`. There is no global prefix. |
| Database | Prisma schema in `packages/backend/prisma` | Local: native PostgreSQL 17 service after the cutover, legacy `prisma dev` before it; `pnpm db:check` shows which. Runbook: `docs/database-operations.md`. `docker-compose.yml` is unused. |
| Seeds | `packages/backend/prisma/seeds/index.ts` | System data, then Moonrise, then a small Layer5 brand. |
| Gemma | `packages/backend/src/ai/gemma` | Planning model. `pnpm dev` checks `LMSTUDIO_URL`, then `127.0.0.1:1234`. |
| ComfyUI | `packages/backend/src/ai/comfyui` and `tools/comfy-launcher.js` | Image generation. Not confirmed in this pass. |
| Stripe | `packages/backend/src/finance/stripe` | Started by `pnpm dev` as `stripe:listen`. No payment was made. |
| Mail | `packages/backend/src/platform/auth/mail.service.ts` | Invites and password mail. No message was sent. |

## Request path

A studio page reads the session from `features/platform/auth`, the brand from `features/platform/brand/BrandProvider.tsx`, and data through a feature hook. The hook calls the shared client. The Nest controller resolves the brand, and the service filters with Prisma.

`app/providers/AuthProvider.tsx` only re-exports the feature auth provider. Do not look for `src/lib/api.ts` or `app/providers/BrandProvider.tsx`. They are gone.

One connection is broken in the running app. The inquiry wizard requests `/brands/:id/welcome-settings` and `/brands/:id/settings/:key`. Those 404. The controllers are under `/api/brands/...`. See the verification log.
