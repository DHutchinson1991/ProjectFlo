---
description: "Use when creating, editing, or running seed files, or when adding new reference data to the database."
applyTo: "packages/backend/prisma/seeds/**"
---

# Project Flo — Seed Data

The live seed reference is `packages/backend/prisma/seeds/README.md`. If this file disagrees with that README, the README and `index.ts` win.

`index.ts` is the only orchestrator. It runs system seeds, then Moonrise seeds, then `layer5-platform.seed.ts`. There is no `moonrise-complete-setup` or `layer5-complete-setup` file.

Name new seeds by bucket: `system-platform.seed.ts`, `moonrise-workflow.seed.ts`, `layer5-platform.seed.ts`. Register them in `index.ts` and update the seeds README in the same change.

Run seeds from the repo root with `pnpm db:seed`. `pnpm agent:ready` seeds Moonrise when the local database is missing that brand.

The previous four-layer orchestrator note is archived at `docs/archive/seed-data.instructions.md`.
