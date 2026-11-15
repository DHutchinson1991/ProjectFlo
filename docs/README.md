# Project Flo development maps

Project Flo is an events-videography operating system. Moonrise Films is the wedding brand used for local proof. These pages describe the application that is in the repository. They are not a second product.

## Authoritative now

Read these when pages disagree. A later section of the verification log supersedes an earlier section of the same log.

| Page | Authority |
|---|---|
| [System review](PROJECT_FLO_SYSTEM_REVIEW.md) | Cross-system picture: product, capabilities, foundations, journeys, data, AI, defects, and open questions. Saved 12 Nov 2026 |
| [Verification log](verification-log.md) | What was exercised in the browser and in specs. Later sections are the current evidence |
| [Feature register](feature-register.md) | Status of each feature. PF-16 and PF-19 are Verified. Nothing is Release Ready |
| [Status](status.md) | Counts rolled up from the register |
| [Progress](progress.md) | Where to resume. Shared local env restored 13 Nov; booking spine continues |
| [Local development operations](local-dev-operations.md) | Stable startup, `pnpm dev:health`, orphan Nest cleanup, Postgres recovery |
| [Inquiry wizard journey](inquiry-wizard-journey.md) | Approved wizard decisions, occasions and packages, and the venue stage under review |
| [Database migration recovery](database-migration-recovery.md) | Local history repair, rehearsal evidence, and the production plan that has not been run |
| [Migration reconciliation plan](migration-reconciliation-plan.md) | Read-only production inspection steps. Local repair is recorded in the recovery note |

## Supporting maps

| Page | What it answers |
|---|---|
| [Architecture](architecture.md) | Client, API, database, and external systems |
| [Feature dependencies](feature-dependencies.md) | Which business modules call which |
| [Workflows](workflows.md) | Inquiry through booking, production, and finance |
| [Application scale](application-scale.md) | How big the tree was on 9 Nov, and where the tests are |

## Historical plans

These pages keep an earlier order of work. They are not the resume point. Progress is.

| Page | What it recorded |
|---|---|
| [Roadmap](roadmap.md) | Booking spine, then the rest of the Moonrise wedding, then automation |
| [Recovery plan](recovery-plan.md) | The three passes, as small verifiable tasks |
| [Application scale, section 4](application-scale.md) | The morning of 9 Nov, before the quote, the signature, and project 133 |

Status words:

1. **Not Started** — no implementation.
2. **Scaffolded** — a shell only.
3. **Partial** — real behavior, with a known gap.
4. **Functional** — the main path exists in the client and the API. That is not proof it works.
5. **Verified** — a relevant automated test and a realistic end-to-end walk were both observed.
6. **Release Ready** — Verified, and the permissions, error handling, data integrity, and integrations for that feature were checked.

Two features are Verified: Customers and the wedding-day schedule, both on the Moonrise Pass 2 booking. Nothing is Release Ready. A screen, a controller, or an un-run spec file is not enough. An older copy of this page said nothing was Verified. That sentence was already behind the register.
