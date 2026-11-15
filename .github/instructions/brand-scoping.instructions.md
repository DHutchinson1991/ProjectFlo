---
description: "Use when working on brand-scoped or multi-tenant features, X-Brand-Context header, BrandProvider, or tenant data isolation."
---

# Project Flo — Brand Scoping Rules

Cursor rules in `.cursor/rules/` win if this file disagrees.

## Transport

- Canonical header: `X-Brand-Context`. Never introduce `X-Brand-Id` or other variants.
- `brandId` query params are legacy compatibility only — do not add to new endpoints.

## Frontend

- `BrandProvider` lives at `packages/frontend/src/features/platform/brand/BrandProvider.tsx`.
- `packages/frontend/src/shared/api/client/request.ts` sets `X-Brand-Context` on authenticated requests unless `skipBrandContext` is set.
- React Query keys must include brand context so cache invalidates on brand switch. Do not use SWR for this.

## Backend

- Controllers resolve brand ID consistently using one shared pattern.
- Do not reimplement header/query fallback logic differently in each controller.
- Services must apply brand filter on all tenant-scoped queries.
- Tenant-scoped list endpoints must fail fast if brand scope is missing, or explicitly document why it's optional.

## Safety checklist (before merging)

- [ ] Frontend request includes `Authorization` and `X-Brand-Context` for tenant-scoped endpoints.
- [ ] No new `brandId` query parameters added.
- [ ] Backend controller resolves brand ID via shared pattern.
- [ ] Backend service query applies brand filter.
- [ ] Header name is `X-Brand-Context` (not variants).
- [ ] Query cache invalidation considers brand-switch behavior.
