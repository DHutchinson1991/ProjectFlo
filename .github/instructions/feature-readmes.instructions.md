---
description: "Use when creating new backend modules, frontend features, or when asked to add or update a feature README."
---

# Feature README Convention

Feature status, acceptance criteria, and the next action live in `docs/feature-register.md`. A feature README holds invariants that the code must keep. It is not a file inventory and it is not a completion record.

Existing READMEs that list every file are historical. Trust the code when they disagree. The inquiries README is a known example.

## Required sections

```markdown
# Feature Name

## What this module does
One-paragraph summary.

## Key files
| File | Purpose |
|------|---------|
| `feature.service.ts` | Core business logic |

## Business rules / invariants
Bullet list of non-negotiable rules an agent must respect.

## Related modules
- **Backend**: `../other-module` — what it provides
- **Frontend**: `features/domain/feature` — where it's consumed
- **Reference docs**: `PRICING_TOTALS_REFERENCE.md` (if applicable)
```

## Rules

- Keep READMEs under 80 lines. Lead with invariants.
- Update the README only when a business invariant changes. Do not rewrite the file list on every edit.
- Record implementation status in `docs/feature-register.md` and `docs/progress.md`.
- Do not duplicate placement rules from `.cursor/rules/` or `.github/instructions/`.
- If a README needs to reference a rule, add a one-line pointer: `"Rules in <file>.instructions.md § <section>"`.
- Do not duplicate content that belongs in a root-level reference doc. Point to it instead.
- Backend READMEs cross-reference the frontend feature that consumes the API.
- Frontend READMEs cross-reference the backend module that provides the API.
