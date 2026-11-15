# Project Flo application scale

Measured 9 Nov 2026 from the source tree. Counts are physical lines, including blanks and comments. `node_modules`, `.next`, `dist`, `coverage`, and generated clients are excluded. `*.spec.ts` files are reported as tests, not as application code. This page does not repeat the audit. Status meanings stay in [feature-register.md](feature-register.md).

## 1. Size

| Area | Files | Physical lines | What was counted |
|---|---:|---:|---|
| Frontend `packages/frontend/src` | 1,226 | 185,699 | `.ts`, `.tsx`, `.js`, `.jsx`, `.css`. Includes 4 spec files that have no test script |
| Backend application `packages/backend/src` | 853 | 90,529 | `.ts`, excluding `*.spec.ts` |
| Shared `packages/shared/src` | 17 | 3,411 | Types used by both packages |
| **Application code** | **2,096** | **279,639** | The three rows above |
| Database schema | 1 | 6,235 | `schema.prisma`: 233 models, 69 enums |
| Seeds | 18 | 8,116 | `prisma/seeds` |
| Migration SQL | 12 | 7,339 | History. Not day-to-day application code |
| Backend tests | 75 | 7,921 | `*.spec.ts` |
| Dev tools `tools/` | 15 | 4,123 | `agent:ready`, auth inject, Comfy and Stripe launchers |

About 80,900 of the frontend feature lines are workflow UI. About 39,000 of the backend lines are content (films, schedule, blueprints, planning). The booking walk is a thin path through a much larger production system.

| | Frontend features | Backend `src` |
|---|---:|---:|
| platform | 9,072 lines, 6 folders | 5,128 lines, 6 folders |
| catalog | 34,301 lines, 4 folders | 8,483 lines, 7 folders |
| workflow | 80,895 lines, 13 folders | 24,525 lines, 12 folders |
| content | 43,754 lines, 15 folders | 39,017 lines, 21 folders |
| finance | 12,695 lines, 12 folders | 8,489 lines, 11 folders |
| ai | 415 lines, 2 folders | 5,013 lines, 4 folders |

Business grouping: **30 features** in the register. Code grouping: **52** frontend feature folders and **61** backend module folders. API surface: **85** controller files, **226** service files, **46** pages, **161** hooks.

The largest files are the practical bottleneck. Several are far past the backend's 250-line service guidance:

| Lines | File | Why it matters |
|---:|---|---|
| 2,670 | `ai/blocking/blocking-director.service.ts` | AI planning changes ripple from here |
| 2,615 | `workflow/crew/screens/CrewManagementScreen.tsx` | Crew UI is one screen |
| 1,716 | `catalog/packages/.../PackageAiRunsPanel.tsx` | Package designer mixed with AI runs |
| 1,476 | `platform/settings/.../PaymentScheduleSettings.tsx` | Settings and finance share one panel |
| 1,466 | `content/scene-preparation/.../scene-preparation.service.ts` | Shot pipeline |
| 1,342 | `workflow/projects/project-package-clone.service.ts` | How a package becomes a project |
| 1,171 | `content/schedule/schedule.controller.ts` | One controller for many schedule owners |

Shared chokepoints, not just large files:

- `X-Brand-Context` and `PrismaService`. A brand or schema mistake shows up in every module.
- The inquiry deal bar. It reads package, estimate, quote, proposal, and contract together.
- `project-package-clone.service.ts`. Booking copies a package into a project. Schedule and films hang off that copy.
- `pnpm dev` starts Stripe listen and ComfyUI beside the app. Those processes are easy to confuse with the booking walk.

## 2. Tests and gaps

| Suite | State |
|---|---|
| Backend Jest | 75 specs. Content has 33, finance 13, workflow 13, catalog 9, platform 6, ai 1 |
| Re-run on 9 Nov 2026 | `estimates.service.spec.ts` and `quotes.service.spec.ts` only. 10 tests passed |
| Frontend | 4 spec files (package tab helpers and blueprint layout). `packages/frontend/package.json` has no `test` script, so root `pnpm test` does not run them |
| End-to-end | No booking walk is automated. `test:e2e` exists for the backend and was not run |
| Browser | Login, inquiries, inquiry 298, dashboard, projects, and the wizard welcome. Recorded in [verification-log.md](verification-log.md) |

The tested mass sits in day blueprints and spatial layout. The untested mass is the workflow UI, crew, tasks, the client portal, Stripe, and instance films. A green blueprint spec does not protect the quote.

## 3. Integrations

| System | In the tree | Confidence |
|---|---|---|
| Prisma Postgres | Local database via `pnpm agent:ready` | Used by the running API |
| JWT session and `X-Brand-Context` | Auth and the shared HTTP client | Login and one inquiry GET observed |
| Stripe | `finance/stripe`, `stripe:listen` in `pnpm dev` | Not called |
| Mail | `platform/auth/mail.service.ts` | Spec on disk. No message sent |
| LM Studio / Gemma | `ai/gemma`, `pnpm dev` probes port 1234 | Not called |
| ComfyUI | `ai/comfyui`, frame rendering | Not called |
| Maps | Leaflet and address search in the location UI | Not opened this pass |

## 4. Feature completion

This table is the morning snapshot of 9 Nov 2026, taken before the quote, the accepted proposal, the signed contract, project 133, and the 10–12 Nov notes in the verification log. The rows are kept so that pass is not lost. Where a later log section records a step, that later section is the current evidence. Current status is the [feature register](feature-register.md). The sentence below, “No feature is Verified”, was true for this snapshot and was superseded the same day for Customers and the wedding-day schedule.

Maturity is the register status as it stood that morning: the code path exists, or it exists with a known gap. Confidence is separate. **Observed** means a browser or API read on 9 Nov 2026. **Unit-passed** means a spec was executed that day. **Specs on disk** means the file exists and was not run. **Not opened** means neither.

No feature is Verified in this snapshot. Verified still requires a relevant automated test and a realistic walk, both observed.

| ID | Maturity | Confidence | Already present | Missing | Done when |
|---|---|---|---|---|---|
| PF-01 Login | Functional | Observed. Auth specs not re-run | Auto-login into Moonrise | A re-run of the auth specs | Login specs pass and a fresh session opens `/inquiries` |
| PF-02 Brands | Functional | Observed on the inquiry GET | Header `X-Brand-Context`, brand switcher | Guard spec not re-run | A request without the header fails, and Moonrise succeeds |
| PF-03 Shell | Functional | Observed | The eight sidebar items | No automated test | Sidebar matches this list after a layout change |
| PF-04 Studio home | Functional | Observed | Next wedding, open inquiries, empty proposals | Loads with `useEffect`, not TanStack Query | Summary matches `/api/studio` after reload |
| PF-05 Settings | Functional | Specs on disk. Screen not opened | Company, users, roles, portal settings | Invite flow untested | A read-only settings open, with no invite sent |
| PF-06 Notices and audit | Partial | Not opened | Modules and a home notice count of 0 unread | No spec | One local change shows in audit without email |
| PF-07 Wizard | Partial | Observed welcome. Settings calls broken | Welcome screen and submission specs on disk | `api/` missing on two brand URLs. No submit | Those URLs return 200 or an intentional empty body, then one local submit creates an inquiry and sends no mail |
| PF-08 Inquiry | Functional | Observed | Deal bar, couple card, date | Venue and names empty on 298 | Couple, date, venue, and guests visible on the inquiry under test |
| PF-09 Package on the deal | Functional | Observed on 298 | Package 67, "Pass 2 Wedding Package" | Attach action has no direct spec | `selected_package_id` is the seeded package the estimate used |
| PF-10 Estimates | Functional | Unit-passed and observed | One estimate, £1,151.97 | Line origin not checked against the package | Lines trace to that package and the service spec still passes |
| PF-11 Quotes | Functional | Unit-passed. No row in the live list | Quote API returns 200 and an empty list | No quote on any of the 18 inquiries | One quote total equals that estimate |
| PF-12 Proposals | Functional | Specs on disk. Not opened | Public route and inquiry tab | Accept not clicked. Only a hero spec | Public page shows the same total, and Accept survives reload |
| PF-13 Contracts | Functional | Specs on disk. Not opened | Sign route and contract API | Nothing signed. 298 has zero contracts | Status is Signed on the inquiry under test |
| PF-14 Invoices | Partial | Specs on disk. Not opened | Invoice and schedule services | No deposit on 298 | A local deposit row exists and Stripe is not called |
| PF-15 Stripe | Partial | Not opened | Controller and the dev listener | No test-mode event | A test-mode webhook updates that deposit. No live charge |
| PF-16 Customers | Functional | API count only (22) | Client API and list route | The 298 couple was not found in the list | The same names appear on `/clients` |
| PF-17 Projects | Functional | List observed. Detail not opened | 4 active projects, package name on the list | None of those 4 is inquiry 298 | The project for this inquiry matches client, date, and package |
| PF-18 Discovery and calendar | Partial | Not opened | Discovery card on 298, calendar API | No slot booked | One local slot appears on `/calendar` |
| PF-19 Schedule | Partial | Not opened | Schedule tab and a large schedule API | Inquiry and project lists not compared | One activity list matches on both |
| PF-20 Tasks | Partial | Count observed, cause unknown | Task drawer, library, workflows | 114 overdue, 43 due today, 34/550. No task-service spec | This wedding has its own task, distinct from the overdue pile |
| PF-21 Crew and equipment | Partial | Not opened | Screens and APIs. Crew screen is 2,615 lines | No crew service spec | The wedding names one crew role and one camera |
| PF-22 Locations | Partial | Not opened. 298 venue unknown | Location library and floor-plan editor | Geometry specs are not a venue walk | The inquiry venue opens a location record |
| PF-23 Packages | Functional | API count only (6) | Designer, wizard, seeded Wedding Package | Designer not opened this pass | The deal uses a seeded package without editing the designer |
| PF-24 Films | Partial | API count only (15) | Film routes and scene spec | Designer not opened | One package film opens. It is not a sidebar item |
| PF-25 Instance films | Partial | Not opened | Project film routes | No instance-film spec | The booked project has its own film record |
| PF-26 Day blueprints | Partial | Pill seen on 298 ("Pass 2 Wedding Day v1") | Large blueprint suite, many specs on disk | Specs not re-run. Drift not checked | The inquiry pill matches the selected package version |
| PF-27 Subjects, music, coverage | Partial | Not opened | Modules and some spatial specs | Not needed for the quote | Deferred until one film opens |
| PF-28 AI planning | Partial | Not opened | Gemma, blocking, activity planning, many specs on disk | LM Studio not called | One local plan runs only if LM Studio answers |
| PF-29 Client portal | Partial | Not opened | Portal routes and a 1,244-line screen | No portal spec. No token opened | A local token opens the same package and total. No payment |
| PF-30 ComfyUI | Partial | Not opened | Client, launcher, frame rendering | No render spec | Deferred until planning. Not part of the booking walk |

## 5. How to develop it

Use a **hybrid**. Finish one business step at a time, and inside that step touch only the module that owns it. Do not sweep a bucket (all of content, all of workflow) and do not start a new product area.

Stabilise these before widening the work:

1. The wizard's brand URLs (`/api/brands/...`). They 404 today.
2. The quote on inquiry 298. The walk stops there in the live data.
3. The deal bar on that same inquiry, rechecked after every batch so a later step cannot hide an earlier regression.

Batch size: **one outcome**, usually one feature folder plus its API. Re-open inquiry 298 at the end. If the batch edits `finance/`, re-run the estimate and quote service specs. Do not also edit films, floor plans, or the blocking director in that batch.

Context between sessions is `docs/progress.md`, plus one line in the feature register and the verification log. A new session should not re-measure the tree.

More test infrastructure, in this order, not up front:

1. Keep the existing Jest specs. Run the ones the batch touches.
2. Add one API-level booking check when the quote exists: create or read the quote, assert the total, send no mail.
3. A browser walk of that same inquiry, written into the verification log. That pair is what "Verified" means.
4. Do not add a frontend test runner, Playwright suite, or coverage gate before that quote exists. The 4 frontend spec files can wait until someone is already in those helpers.

## 6. Readiness

```mermaid
flowchart TD
  Repair["Repair: wizard brand URLs"] --> Quote["Ready: quote on inquiry 298"]
  Quote --> Proposal["Next: public proposal"]
  Proposal --> Close["Then: Accept, Sign, project"]
  Close --> Deposit["Then: local deposit"]
  Deposit --> Stripe["Blocked: Stripe test mode"]
  Close --> Schedule["Then: schedule, customer, tasks"]
  Repair -.-> WizardSubmit["Wizard submit, after the URL fix"]
  Planning["Blocked: LM Studio plan"] -.-> Render["Blocked: ComfyUI"]
```

| | Features |
|---|---|
| Ready now | PF-11 quote, using the estimate already on inquiry 298 |
| Repair first | PF-07 wizard URLs, before any new submission |
| After the quote | Proposal, contract, project, customer, deposit |
| Blocked on an external system | Stripe, mail to a real inbox, LM Studio, ComfyUI |
| Do not start | A new module, a content-builder pass, or a floor-plan pass |
