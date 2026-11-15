# PF-08 Studio inquiry integration (Agent 4)

Updated 13 Nov 2026. Agent 4 owns the studio command centre through booking after a wizard submission exists. Wizard collection stays with Agent 1. Film and production stay with Agent 2.

## Existing architecture

- Detail route: `/inquiries/[id]` → `InquiryDetailScreen`
- Tabs: Inquiry, Discovery, Proposal, Schedule (Schedule appears when a package is on the deal)
- Inquiry GET: `GET /api/inquiries/:id` (`InquiryQueryService.findOne`), brand-scoped via contact brand + `X-Brand-Context`
- Intake answers: `GET /api/inquiry-wizard/submissions/by-inquiry/:inquiryId?stage=INTAKE`
- Presentation mapper: `readCommandCenterFacts` in `packages/frontend/.../mappers/command-center-facts.ts`
- Deal bar: Package → Estimate → Quote → Proposal → Accepted → Contract
- Booking convert: `InquiryLifecycleService` requires package, accepted proposal, signed contract, and an **Exact** event date

## BATCH A — Environment

| Check | Result |
|---|---|
| Postgres `127.0.0.1:51214` | Healthy under `keep-db` supervisor (TCP + protocol). Restored 13 Nov by Agent 1 |
| API `:3002` | One listener under the `pnpm dev` Nest watch. Login / refresh / inquiry GETs 200 with Moonrise brand `1` |
| Frontend `:3001` | Listening |
| Extra Nest watches | Cleared (finished-session orphans stopped). **Do not start another API** |
| Auth refresh | Works when `refresh_token` is posted in the JSON body |
| Repeatable check | `pnpm dev:health` / `node tools/dev/health-check.js`. Ops notes: [local-dev-operations.md](../local-dev-operations.md) |

## Verified data paths (463 / 496)

### Inquiry 463 — Wedding / Alex

| Field | DB / API | Command centre |
|---|---|---|
| Contact | Alex Lead, contact 562 | Shown |
| Account | `client_id` 364 Individual | `New · Account 364 · Alex Lead` |
| Occasion | `event_category` wedding | Wedding chip |
| Date | `date_state=Unknown`, `wedding_date=null` | **Date unknown** (not a fake confirmed day) |
| Venue | `venue_certainty=unknown` | Location unknown |
| Guests | `50 – 150` | Chip + planning estimate ~100 |
| Budget | submission `£2,500 – £5,000` | Package card |
| Package | `selected_package_id=1`, path `pick` | Package selected |
| Notes | Please film the speeches | Special requests |
| Estimate | Draft 265, £2,858.50, primary | Deal bar Estimate ready; Estimates card shows Wedding Package lines |
| Quote / Proposal / Contract | none | Deal bar not ready |
| Discovery call | none booked; card says client declined | Schedule Call disabled until a date is picked |

### Inquiry 496 — Birthday / Casey

| Field | DB / API | Command centre |
|---|---|---|
| Contact | Casey, contact 595 | Shown |
| Account | `client_id` 397 Individual | `New · Account 397 · Casey` |
| Occasion | birthday | Birthday chip |
| Date | Unknown | Date unknown |
| Guests | column `""`, submission `guest_count_state=unknown` | **We're not sure yet** |
| Package | null, path `assist` | Design it with us |
| Brief | bespoke_brief on submission | Customer brief (no auto package) |
| Recommendation | outcome `bespoke` | Recommendation evidence + “Not a selected package” |
| Notes | brief + Please avoid flash | Special requests = flash note; brief on package card |
| Commercial | no estimate/quote | Proposal tab: create estimate first |
| Discovery | Start Discovery Call available | No discovery submission yet |

## Defects found and fixed (Agent 4 files)

1. **`findOne` omitted `date_state`, `event_timeframe`, `client_id`, and `client`**  
   Fixed in `inquiry-query.service.ts`. Live API now returns them for 463/496.

2. **Frontend mapper dropped `source_package_id`, date state, and account**  
   Fixed in `inquiry-api.ts`, `inquiry.ts`, `inquiry-mappers.ts`. Unknown/Approximate dates never become `event_date`.

3. **Command centre treated unknown dates / unknown venues as confirmed**  
   Fixed in `command-center-facts.ts` + `EventDetailsCard.tsx`.

4. **Account not visible in the header**  
   Fixed in `ContactInfo.tsx`.

5. **Detail screen used list+`[0]` for intake submission**  
   Switched to `getSingleByInquiryId` in `InquiryDetailScreen.tsx`.

6. **Recommendation looked like a selection when no package was chosen**  
   Clarified copy in `PackageScopeCard.tsx`.

## Automated tests observed

| Suite | Result |
|---|---|
| `command-center-facts.spec.ts` | PASS (includes 463/496-shaped cases) |
| `event-date.spec.ts` | PASS |
| `guest-count.spec.ts` | PASS |
| `wizard-response-facts.spec.ts` | PASS |
| `booking-flow.spec.ts` | PASS |
| `quotes.service.spec.ts` | PASS |
| `estimates.service.spec.ts` | PASS |
| `schedule-handover.spec.ts` | PASS |
| `ensure-client.spec.ts` | PASS |

Combined focused runs: **41 + 22** tests observed green in this session (some suites overlapped).

## Browser evidence

- `/inquiries/463` walked after studio login: account 364, Date unknown, Wedding, 50–150, speeches note, package selected, budget, estimate £2,858.50, deal bar Package+Estimate.
- `/inquiries/496` walked: account 397, Birthday, We're not sure yet, Design it with us, brief, recommendation evidence, no package selected, Discovery tab shows Start Discovery Call, Proposal tab blocks quotes until an estimate exists.
- Screenshots captured in the agent browser session (not copied into `docs/verification/` to avoid colliding with Agent 1’s verification log ownership).

## Flows blocked / not tested

| Flow | Status |
|---|---|
| Full quote → proposal → accept → sign → convert on 463/496 | Not run. Would mutate commercial records and requires an Exact date first |
| Discovery call booking on 463/496 | Not booked (would write calendar rows on shared DB) |
| Stripe / email | Forbidden |
| Production migration history | Out of scope; left uninspected |
| Agent 1 wizard re-submit of mapping fixes | Not Agent 4 |

## Studio → booking integration gaps

1. **Exact event date required** before convert (`confirmedEventDate`). 463 and 496 are Unknown.
2. **496 has no package** — studio must assign or scope a package before estimate/quote. Brief must not auto-price.
3. **463 has package + estimate** — next commercial steps are quote, proposal, accept, contract. Do not auto-accept or email.
4. **Discovery** is ready to start but empty for both; intake discovery preference is declined/absent on 463.
5. **Schedule tab** only appears once a package is attached (expected for 496).

## Dependencies

### AGENT 4 → AGENT 1 | INTEGRATION REQUEST

No blocking wizard code change required for the command centre display of 463/496.

Optional data cleanup (not a code change): inquiry 496 still has `guest_count=''` from the earlier submit. Agent 1 already fixed the write path for future submits. A re-submit or one-off nulling of that column would tidy the raw column; the UI already shows “We're not sure yet” from `guest_count_state`.

Shared caution: `inquiry-crud.service.ts` and `inquiry-wizard-link.service.ts` remain wizard-owned for create/mapping. Agent 4 only changed `inquiry-query.service.ts` read shaping.

### Agent 2

No film/production dependency blocks PF-08 presentation. Package film clone for booked projects remains Agent 2 / later spine work.

## Product decisions needing approval

1. Should the studio be allowed to convert with Approximate timeframe after a human confirms, or always Exact only? (Code today: Exact only.)
2. For Design-it-with-us inquiries, is the next studio step always “assign catalogue package” or “create bespoke package in the designer”? (Code today: assign existing package; no auto create.)
3. Should intake “discovery declined” lock Schedule Call, or only disable until the studio picks a slot? (Card currently says declined and disables until a date is picked.)

## Remaining work (executable next)

1. On inquiry **463** only: set an Exact date in the Event card, generate Quote from estimate 265, prepare Proposal — stop before Accept/email/pay.
2. On inquiry **496**: assign a package deliberately (or open bespoke scoping), then estimate — do not invent price from the brief.
3. Walk Discovery Start → questionnaire on a **synthetic** inquiry if shared calendar must stay clean.
4. Coordinated API process cleanup when Agent 1 is idle.
5. Agent 1 (or docs owner) can fold this evidence into `docs/progress.md` / verification log when ready.

## Source files changed — first Agent 4 pass

- `packages/backend/src/workflow/inquiries/services/inquiry-query.service.ts`
- `packages/backend/src/workflow/inquiries/command-center-facts.spec.ts`
- `packages/frontend/src/features/workflow/inquiries/mappers/command-center-facts.ts`
- `packages/frontend/src/features/workflow/inquiries/mappers/inquiry-mappers.ts`
- `packages/frontend/src/features/workflow/inquiries/types/inquiry.ts`
- `packages/frontend/src/features/workflow/inquiries/types/inquiry-api.ts`
- `packages/frontend/src/features/workflow/inquiries/components/event-details-card/EventDetailsCard.tsx`
- `packages/frontend/src/features/workflow/inquiries/components/command-center-header/ContactInfo.tsx`
- `packages/frontend/src/features/workflow/inquiries/components/package-scope-card/PackageScopeCard.tsx`
- `packages/frontend/src/features/workflow/inquiries/screens/InquiryDetailScreen.tsx`
- `docs/feature-plans/PF-08-studio-inquiry-integration.md` (this file)

---

## Extended session — commercial workflow & booking reliability (13 Nov evening)

### BATCH 1 — Stabilise

| Check | Result |
|---|---|
| Prior fixes still present | Yes (`date_state`/`client` on findOne, mapper, command-centre facts, single submission load) |
| Inquiries 463 / 496 / 298 | Intact when API reachable: 463 Unknown+pkg1+acct364; 496 Unknown+no pkg+acct397; 298 Booked Exact pkg67 acct232 |
| Ports | Intermittent: Postgres `51214` and API `3002` both flap. TCP listen can be up while Prisma still returns P1001 |
| Duplicate Nest watches | Still present (`395975` / `395976`). Watch restarts hit `EADDRINUSE` |

**Coordinated maintenance request (do not execute while Agent 1 is active):**

1. Pause Agent 1 browser/API use briefly.
2. Stop the extra `nest start --watch` shells so only one Nest process owns `:3002` (prefer the `pnpm dev` backend child).
3. Confirm Prisma can `SELECT 1` on `127.0.0.1:51214`.
4. Do **not** reseed or reset. Do **not** start a second API.
5. Resume Agent 1, then Agent 4 live journeys.

### BATCH 2 — Discovery & calendar

Existing behaviour verified in code + tasks:

- 463 intake `discovery_call_interest=no` → card shows Declined; `schedule_discovery_call` stays **To_Do** (not falsely completed).
- 496 has no preference → unspecified; schedule task To_Do.
- Booking a `DISCOVERY_CALL` calendar event completes `schedule_discovery_call`; deleting the last call reopens it (`calendar-events.service`).
- Qualify still requires discovery schedule task Completed (no new “skip discovery” override shipped).

Changes:

- Added `discovery-call-state.ts` preference/workflow helper.
- Discovery card shows Declined chip and clarifies declined ≠ completed.
- Specs: `discovery-call-state.spec.ts`, calendar create completes schedule task.

**Product decision (unchanged, still pending):** studio-controlled continuation when discovery is unnecessary, with a recorded reason. Existing behaviour preserved.

### BATCH 3 — Package scoping & estimates

- Selected vs recommended remains distinct (`packageSelected` vs recommendation evidence).
- Bespoke brief is never auto-priced; Package card now links to `/inquiries/[id]/package` for deliberate scoping.
- Two supported approaches (both existing): (1) assign catalogue package via selector; (2) open package review / designer path. Creating a wholly new catalogue package from a free-text brief is **not** automatic.
- Estimate auto-sync on package attach remains in `InquiryPackageService` (`syncDraftEstimate`). Sent/Accepted estimates are not rewritten by that path.

### BATCH 4 — Quote & proposal

- `QuotesService.createFromEstimate` skips if a quote exists; copies estimate lines + milestones; first quote is primary.
- Specs added for skip-if-exists and line-total consistency (£2,858.50 fixture shaped like 463).
- Live create-from-estimate UI path uses QuoteBuilderDialog import-from-estimate (no dedicated `/from-estimate` HTTP route).
- No Accept / email / contract mutation on real customer inquiries.

### BATCH 5 — Booking & handover

Mocked `booking-flow.spec.ts` now also covers:

- Unknown date refused (no invented date).
- Already-Booked duplicate convert refused.
- Approximate date refused (existing).
- Prerequisites: accepted proposal + signed contract (existing).

Project-film clone after convert remains dependent on package film rows (Agent 2 / PF-24). Interface dependency recorded; Agent 2 files untouched.

### BATCH 6 — Regression

Focused green run this session: **6 suites / 35 tests**  
`discovery-call-state`, `commercial-readiness`, `calendar-events.service.spec`, `booking-flow`, `quotes.service.spec`, `command-center-facts`.

### BATCH 7 — E2E journeys

| Journey | Evidence level |
|---|---|
| 463 inspect | Earlier session: real DB + UI. Re-checked via API when up. Unknown date preserved. Not re-mutated |
| 496 inspect | Earlier session: real DB + UI. Brief / no-package preserved. Not auto-priced |
| Synthetic booking | Inquiry **562** created (`Agent4 Synthetic…`, Exact `2027-09-18`, email `agent4.synthetic.1794607193219@example.com`, notes mark it safe to mutate). Follow-up GET/quote failed when API dropped mid-flight. Do not confuse with inquiry 298. Continue commercial steps on **562** once env is stable |
| Quote/proposal Accept/sign | Mocks only (+ existing historical 298/166 left untouched) |

### Proposed status lines for Agent 1’s docs (do not overwrite)

- PF-08: still Functional; command-centre presentation of 463/496 observed; not Verified for full booking spine on those inquiries.
- PF-18: discovery decline no longer confused with completion in UI helpers; calendar schedule task rules covered by unit specs; live reschedule walk blocked by env.
- PF-09–PF-17: commercial pipeline unit coverage expanded; live synthetic convert blocked pending coordinated API/DB stabilisation.

### Source files changed — extended session

- `packages/frontend/src/features/workflow/inquiries/mappers/discovery-call-state.ts` (new)
- `packages/frontend/src/features/workflow/inquiries/hooks/use-discovery-call-card.ts`
- `packages/frontend/src/features/workflow/inquiries/components/discovery-call-card/DiscoveryCallCard.tsx`
- `packages/frontend/src/features/workflow/inquiries/components/package-scope-card/PackageScopeCard.tsx`
- `packages/backend/src/workflow/inquiries/discovery-call-state.spec.ts` (new)
- `packages/backend/src/workflow/inquiries/commercial-readiness.spec.ts` (new)
- `packages/backend/src/workflow/calendar/services/calendar-events.service.spec.ts`
- `packages/backend/src/workflow/inquiries/booking-flow.spec.ts`
- `packages/backend/src/finance/quotes/quotes.service.spec.ts`
- `docs/feature-plans/PF-08-studio-inquiry-integration.md`

### Precise continuation point

When the coordinated maintenance above is done and `:3002` + Prisma are stable:

1. Create `Agent4 Synthetic…` inquiry with Exact `2027-09-18`, package 1, unique email.
2. Confirm draft estimate → import quote → draft proposal (no Accept).
3. Optionally book a discovery call on that synthetic inquiry only; confirm calendar + task.
4. For convert coverage, use a second synthetic with Accept/sign only on that fixture — never on 463/496/298.
