# Project Flo Copilot Instructions

Cursor rules in `.cursor/rules/` are the operating authority. The copy of this file from before 9 Nov 2026 is in `docs/archive/copilot-instructions.md`.

## Core rules
- Read the relevant instruction file before acting. The current user request and `.cursor/rules/` win when they disagree with this file.
- Log systemic mistakes in `.github/error-ledger.md`.
- For refactors, follow `refactoring-safety.instructions.md`.
- Update a feature README only when a business invariant changes. Status lives in `docs/feature-register.md`.

## Architecture guardrails
- Frontend domain code belongs in `features/<bucket>/<feature>/`. Route shells stay in `app/`. `shared/` is for cross-bucket primitives.
- Backend feature code belongs under exactly one of `platform`, `catalog`, `workflow`, `content`, or `finance`. `ai/` is model infrastructure.
- Use typed feature APIs and TanStack Query hooks. Do not add SWR or ad-hoc `fetch()` calls.
- Do not add new code to `src/lib/` or `src/types/`.
- Brand context: `features/platform/brand/BrandProvider.tsx` → `X-Brand-Context` in `shared/api/client/request.ts` → controller → service.
- Use `PrismaService` for backend DB access. Controllers are mounted at `api/*`.

## Local app
- Frontend `http://localhost:3001`. API `http://localhost:3002`. Brand: Moonrise.
- Agents may start the local app with `pnpm dev` and may run a feature's tests.
- Bootstrap auth with `pnpm agent:login` (same script as `pnpm auth:inject`). Dev credentials come from `packages/frontend/.env.local`.
- Do not send real customer email, take a real payment, or point work at the Render production database.

## Key references
- `.cursor/rules/operating.mdc` for how to choose, verify, and report work
- `.cursor/rules/architecture.mdc` for placement
- `docs/README.md` for the feature register, maps, and recovery plan
- `Commands.instructions.md` for the command tables. Ignore any archived process cap.
