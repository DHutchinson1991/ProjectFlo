# Project Flo feature register

Updated through 13 Nov 2026. Status comes from the code in the tree plus the [verification log](verification-log.md). PF-16 and PF-19 are Verified. No feature is Release Ready. Local database migration history was repaired the same day; feature statuses below did not change. The evidence is [database-migration-recovery.md](database-migration-recovery.md).

This file previously opened with “No feature is Verified”. That sentence was already behind the PF-16 and PF-19 rows. The cross-system picture is [PROJECT_FLO_SYSTEM_REVIEW.md](PROJECT_FLO_SYSTEM_REVIEW.md).

**Verified** requires a relevant automated test observed passing and a realistic end-to-end workflow observed passing.

**Release Ready** requires Verified plus the permissions, error handling, data integrity, and integrations that feature owns.

Unit specs listed below exist on disk. They were not executed in this pass, so they are evidence of coverage, not of a green run.

## Register

| ID | Feature | Outcome | Status | Implementation | Automated tests on disk | Next action |
|---|---|---|---|---|---|---|
| PF-01 | Studio login | A Moonrise user gets a session and can open the studio | Functional | `/login`, `api/auth` login, refresh, logout | `auth.service.spec.ts`, guard specs, `mail.service.spec.ts`. Auto-login observed 9 Nov 2026 | Keep the session off production. Still not Verified: the auth specs were not re-run |
| PF-02 | Brands and tenancy | Every studio request is scoped to one brand | Functional | `platform/brands`, `BrandProvider`, `X-Brand-Context` | `brand-member.guard.spec.ts` | Confirm the Moonrise header on one inquiry GET |
| PF-03 | Studio shell | Navigation matches the product, not a second sitemap | Functional | `StudioSidebar`, `StudioHeader` | None found | Sidebar check is in the verification log |
| PF-04 | Studio home | The owner sees open inquiries, proposals, the next wedding, and notices | Functional | `/dashboard`, `StudioHome`, `api/studio` | None found | Replace the `useEffect` fetch with a TanStack Query hook when that screen is next edited |
| PF-05 | Settings, users, roles | The studio can manage company, users, roles, and portal settings | Functional | `/settings`, `api/user-accounts`, `api/roles` | `user-accounts.service.spec.ts`, `user-accounts.controller.spec.ts` | Walk settings read-only. Do not send an invite |
| PF-06 | Notifications and audit | Changes are recorded and the owner can see notices | Partial | `platform/notifications`, `platform/audit`, settings audit panel | None found | Confirm a notice appears on the home summary without creating one by email |
| PF-07 | Public inquiry wizard | A couple submits a real inquiry | Verified | `/inquiry-wizard`, `/inquiry-wizard/[token]`, studio `/inquiry-wizard`, `api/inquiry-wizard` | 3 Dec 2026 evening browser: `/inquiry-wizard/moonrise` Welcome → Get Your Estimate → Birthday → unknown date → birthday star → venue undecided → guests not sure → Build Your Own. Builder showed Guest Arrivals, Celebration, Cake & Speeches, Dancing. Specs and earlier submits still stand | Not Release Ready. Full public Submit on this welcome path was not pressed again tonight |
| PF-08 | Inquiry command center | Couple, date, venue, guests, and deal state are visible on one inquiry | Verified | `/inquiries`, `/inquiries/[id]`, `DealReadinessBar`, Column 1 snapshot and venue profile | `proposal-currency.spec.ts`, `booking-brief.spec.ts`, and `booking-flow.spec.ts` passed 15 Nov (18 tests). Earlier the same day, snapshot, venue identity, and wizard-link specs passed | Inquiries 661, 662, and 663 and project 331 were walked. New contract previews use the quote currency. Project 331 keeps the ceremony and the reception, and its description changes only when newer customer information is brought across. Signed contract 232 still shows US$ and was not rewritten. Not Release Ready |
| PF-09 | Package on the deal | A seeded Moonrise package is the package on that inquiry | Functional | `PackageScopeCard`, `/inquiries/[id]/package` | Live attach on 496 via `PUT` selected_package_id=1; brief preserved. Browser `/inquiries/496` shows Wedding Package + Draft £2,858.50 with bespoke brief intact. Invalid package id now 404. `inquiry-package-attach.spec.ts` covers the 404 path (3 Dec) | Still needs a live attach regression in one automated Nest update test before Verified |
| PF-10 | Estimates | Line items come from that package | Functional | Inquiry estimates card, `api/inquiries/:id/estimates` | `estimates.service.spec.ts` passed on 9 Nov 2026 (with the quote spec, 10 tests) | Confirm the £1,151.97 estimate on inquiry 298 is generated from package 67, not typed in |
| PF-11 | Quotes | Quote totals match the estimate | Functional | Proposal tab quotes, `api/inquiries/:id/quotes` | Quote 166 is primary. Line "Pass 2 Wedding Package" × 1 at £1,151.97. Deposit £575.99 matches the first milestone. Specs passed. The whole walk is not one automated test | Keep the quote total equal to the estimate after any package refresh |
| PF-12 | Proposals | The couple can open a client-ready proposal and Accept stays saved | Verified | Inquiry proposals, `/proposals/[token]`, `api/proposals/share` | 3 Dec evening: proposal **241** on inquiry 663 created+Sent, public `/proposals/8b311945-…` Accept → UI “You’re all set!”, `status=Accepted` / `client_response=Accepted` persisted. Earlier currency preview walks stand | Not Release Ready |
| PF-13 | Contracts and signing | Status becomes Signed | Verified | `/sign/[token]`, `api/inquiries/:id/contracts`, `api/signing` | `proposal-currency.spec.ts` covers quote currency over the package. Contract 166 and signed contract 232 were not rewritten | 15 Nov: disposable inquiry 666, quote 234, contract 233. Generated and signed in the browser. Stored HTML and the downloaded file both show £1,429.25 deposit and £1,429.25 final balance. No US$. Not Release Ready |
| PF-14 | Invoices and deposits | A deposit or invoice exists for the booked wedding | Functional | `api/inquiries/:id/invoices`, payment schedules | INV-298-1 £575.99 and INV-298-2 £575.98 stay issued, unpaid, and not emailed. `email_attempted_at` and `email_accepted_at` are null. Accept and convert no longer flip Draft to Sent | Do not take a Stripe payment |
| PF-15 | Stripe | A test-mode payment can be recorded without a live charge | Partial | `api/stripe`, `finance/stripe`, `stripe:listen` in `pnpm dev` | 3 Dec evening: Connect status still `has_account:false`. `POST /api/stripe/connect/create` 401 Expired API Key (`rkcs_test_…`). Portal Pay Now on INV-298-1 shows bank-transfer instructions, not Checkout. No charge attempted | Replace the expired Stripe restricted key, onboard Connect in test mode, then pay one disposable deposit. SMTP stays off |
| PF-16 | Customers | The couple from the inquiry appears in Customers | Verified | `/clients`, `api/clients`, `client_contacts` memberships | `ensure-client.spec.ts` passed 9 Nov 2026 and again on 3 Dec with `isAccountLinkPending`. Public same-brand matches set `account_link_pending` so Customers backfill will not auto-link | Do not infer Couple or Business from names. The studio must choose when a person already belongs to two accounts |
| PF-17 | Projects | The booked project keeps the same client, date, and package | Functional | `/projects`, `/projects/[id]`, `api/projects` | Project 133 preserved. Live synthetic convert: inquiry 562 → project 199. 3 Dec: `/projects/[id]?tab=schedule` keeps Schedule. Evening walk: `/projects/334?tab=schedule` opened Schedule with Bridal prep moments and film cards | Not Release Ready |
| PF-18 | Discovery and calendar | A discovery call can be booked and seen on the calendar | Verified | Inquiry discovery card, Discovery tab questionnaire, `/calendar`, `POST /api/inquiries/:id/discovery-call/skip` | 3 Dec evening: `/inquiries/670` Mark Qualified enabled after skip; qualify + welcome subtasks Completed (1052/1053); status Contacted. Declined-interest inquiries 667/663/662/661/630/629/628/529 still leave `schedule_discovery_call` To_Do. Specs stand | Not Release Ready. Calendar booking walk is separate |
| PF-19 | Wedding-day schedule | The inquiry and the project show the same wedding-day activities | Verified | Event Plan on the inquiry, project schedule, and package edit. The older editor remains behind the costs disclosure | `event-plan-model.spec.ts` passed 15 Nov 2026 (13 tests). 3 Dec evening: project 334 Schedule + Content Builder film lifecycle. Multi-day: inquiry **663** Event Plan shows Wedding Day + ZZ Day 2 – Welcome drinks; day switch works (Day 2 empty). Package **630** already has Wedding Day + Birthday Day templates | Project 133 left alone |
| PF-20 | Tasks and templates | Booking creates active tasks from the workflow template | Partial | `/tasks`, `/task-library`, `/workflows` | Convert now archives open Inquiry-phase tasks and keeps the rows. Inquiry 298's five open Inquiry-phase tasks are Archived. Booking-phase tasks stay. Seed inquiries were not bulk-changed | The global drawer still includes other seed inquiries |
| PF-21 | Crew and equipment | The wedding can name crew and cameras | Functional | Inquiry availability, project schedule, `api/inquiries/:id/crew-availability` | Project 133: Andy Galloway director, Corri Lee editor, Daniel Hutchinson producer, sound, and camera. Andy was already booked elsewhere that day, so he was not given another role. Canon EOS R5 remains. `pick-crew-for-role.spec.ts` passed | Not Verified: the picker spec does not hit the database |
| PF-22 | Locations and floor plans | The venue on the inquiry is a location the wedding can open | Partial | `/locations`, floor-plan editor, `api/locations`, studio photograph upload | Venue identity spec passed 15 Nov | Combermere stayed one library row. Telford is an area with no pin or photograph. Village Hall stayed unconfirmed until a candidate was chosen. Column Test Barn holds a studio photograph. Not Verified |
| PF-23 | Service packages | Moonrise has a seeded wedding package the deal can select | Functional | `/packages`, package wizard, `api/packages` | Creation pipeline and blueprint resync specs | Use the seeded package on the walk before editing the designer |
| PF-24 | Films and the film designer | A package film has scenes, moments, and beats | Partial | `/films`, `/films/[id]` | `scenes.service.spec.ts` | Open one film from a package. Not a sidebar item |
| PF-25 | Content builder and instance films | A booked project has its own film instance | Functional | Project schedule deliverables, `project_films` | 3 Dec evening: `/instance-films/870` (Ceremony Film on project 334) opened with shot list, Relink, Remove from this film. Relink to Bride's processional showed Relinked; film moment 909 restored to activity moment 842 | Not Release Ready |
| PF-26 | Day blueprints | A package day has a blueprint the inquiry can point at | Partial | Day blueprint services and package tab | Many blueprint unit specs | Confirm the inquiry blueprint pill points at the selected package |
| PF-27 | Subjects, music, coverage | People, tracks, and camera coverage exist for a film | Partial | Subjects, music, coverage modules and routes | Moment recording and spatial specs | Defer until one film opens cleanly |
| PF-28 | AI planning and shot tools | Planning can fill a day when LM Studio is up | Partial | `content/activity-planning`, `ai/gemma`, `ai/blocking`, `/ai-playground` | Planner, blocking, and blueprint generator specs | Run one local plan only when LM Studio responds. Do not require it for the booking walk |
| PF-29 | Client portal | The couple can open their portal without the studio chrome | Functional | `/portal`, `/portal/[token]`, payments page, `api/client-portal` | 3 Dec evening browser: `/portal/04d43882-…` for inquiry 298 Overview + Payments. Deposit INV-298-1 £575.99 overdue with Pay Now → bank details (no Stripe Checkout). Earlier questionnaire walks on 667 remain | Stripe Checkout blocked until Connect key works. No Sent proposal for Accept tonight |
| PF-30 | ComfyUI rendering | Shot previews can render through ComfyUI | Partial | `ai/comfyui`, `frame-rendering`, `tools/comfy-launcher.js` | None found | Leave until PF-28. Do not block the booking walk |

## Definition of done for the booking spine

The spine is PF-07 through PF-13 plus PF-17. It is done for a demo when all of these are true on one Moonrise inquiry:

- The wizard created that inquiry and no customer email was required to prove it.
- Couple, date, venue, and guest count are visible on `/inquiries/[id]`.
- `selected_package_id` is a seeded Moonrise wedding package.
- An estimate exists and its lines come from that package.
- A quote exists and its total equals the estimate total.
- The public proposal shows the same package and total, and Accept remains after reload.
- The contract status is Signed after `/sign/[token]`.
- `/projects/[id]` shows the same client, date, and package.
- The deal bar shows Package, Estimate, Quote, Proposal, Accepted, and Contract ready.

That demo done-state is still **Functional**, not Verified, until the walk and the related specs are both observed. It becomes Release Ready only after brand checks, permission checks, failed-save behavior, and the "no mail / no live charge" checks are recorded.

## Known defects and drift

| Item | Evidence | Effect |
|---|---|---|
| Signed contract 166 still says 25% | Its rendered HTML was signed with the old clause. The Booking Deposit template now uses `{{payment.deposit_amount}}` and the agreed milestones. A preview for inquiry 298 reads £575.99 then £575.98 | Do not rewrite the signed record. New contracts follow the package schedule |
| Inquiry 298 has no venue | The command center still has no location. This inquiry has no wizard submission with a venue | Couple names were saved on the Bride and Groom subjects. A venue was not invented |
| Active tasks are mostly overdue | The studio shell showed 114 overdue, 43 due today, and 34 of 550 complete | The task drawer is not a usable "what is next" signal until those numbers are explained |
| Inquiry feature README inventories files and says the client approval card was removed | `ClientApprovalCard.tsx` is still exported. `HeaderActions.tsx` still renders Mark Qualified | Agents who trust that README will edit the wrong card |
| Studio home loads with `useEffect` and `apiClient.get` | `StudioHome.tsx` | Works against the rule for new server state. Not a user-facing defect by itself |
| Root README previously marked this product complete | Archived at `docs/archive/README-2026-11-09.md` | Corrected in the live README |
| Copilot instructions forbade starting the app and running tests | Archived | Corrected. Live rules are `.cursor/rules/` |
| `docker-compose.yml` still describes Postgres 15 | Present. Not referenced by `pnpm dev`, CI, tests or `deploy.yml` | Deprecated. Do not start it. Removal waits for approval |
| Local database operations (Agent 3) | Native PostgreSQL 17 live. 19/19 migrations, no drift, after `20261115115404_booked_film_music_and_beat_notes` on 15 Nov 2026. The apply copied two catalogue music rows onto project 332 only and left project 133, catalogue music, and film titles unchanged | Functional for the shared environment. Production Planning is not Verified by this migration |
| Event Plan redesign (Agent 2, 15 Nov) | The plan edits activities, headings, moments, and booked film music and beat notes, with Save, Cancel, and Escape. Inquiry 663, project 332, and package 628 were used and restored. 3 Dec evening: package/instance remove+restore, film attach/delete on disposable film, Content Builder Relink on instance film 870; Remove-from-film confirm observed. Costs stay behind the older editor | Lifecycle exercised on disposables 628 / 334 / 668. Not Release Ready |
| Inquiry journey (Agent 1, 15 Nov) | Five tabs, inquiry 667 data integrity, past-due signing block, agreed due dates, euro quote and contract preview, Content handover, and one agreement per booking. Inquiry 668's later contract 237 was an accidental second agreement and was left in place | Verified for those inquiry areas. Not Release Ready. Event Plan stays with Agent 2 and is not Verified |

## Priority

The numbered list below is the 9 Nov plan. The verification log records that inquiry 298 then completed package through project, and the 12 Nov section records crew names and one Wedding film. Current work is the journey-led review in [progress.md](progress.md): Studio Foundations and Customer Identity, then Initial Inquiry. Do not resume crew or film recovery from this list.

Historical order, kept as the record of that plan:

1. Walk PF-08 on an existing inquiry and record the deal bar. Do not send mail.
2. Close the gaps PF-09 to PF-13 and PF-17 on that same inquiry.
3. PF-16 and PF-19 are verified on this booking. PF-14 has the two unpaid invoices. Next is PF-18, then PF-20.
4. Production and AI features stay behind the spine unless the user names them.
