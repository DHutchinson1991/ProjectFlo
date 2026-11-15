# Verification log

9 Nov 2026. Local app already listening on port 3001 and port 3002. Moonrise brand id 1. No email was sent, no proposal was accepted, no contract was signed, and no payment was taken.

## What was exercised

| Check | Result |
|---|---|
| `/login` auto-submits the dev account and lands on `/inquiries` | Passed. Session belonged to Daniel Hutchinson, brand Moonrise Films |
| Sidebar | Dashboard, Inquiries, Customers, Projects, Services, Tasks, Assets, Settings. Films and calendar are absent, as the shell intends |
| `GET /api/inquiries` with `X-Brand-Context: 1` | 200. 18 inquiries |
| Inquiry 298 command center | Loaded. Deal bar: Package and Estimate ready. Quote, Proposal, Accepted, and Contract not ready. Screenshot: [inquiry-298-command-center.png](verification/inquiry-298-command-center.png) |
| `GET /api/inquiries/298/estimates` | 200, 1 estimate |
| Quotes, proposals, contracts for 298 | 200, each an empty list |
| `/dashboard` | Loaded a studio summary, not a welcome line. Next wedding: Mary Jackson & Grace Hopper, 12 Dec 2026. 8 open inquiries, 0 proposals waiting, 0 contracts out |
| `GET /api/projects` | 200, 4 active projects. The list labels the Booking phase as Planning, which matches `project-phases.ts` |
| `GET /api/clients` | 200, 22 clients |
| `GET /api/packages` | 200, 6 packages |
| `GET /api/films` | 200, 15 films |
| `/inquiry-wizard` | Welcome screen rendered: "Your film starts here". Not submitted |
| Estimate and quote unit specs | `npx jest --testPathPattern="estimates.service.spec\|quotes.service.spec"` — 2 suites, 10 tests, passed |

Failed API calls seen while the wizard loaded:

- `GET http://localhost:3002/brands/1/welcome-settings` → 404
- `GET http://localhost:3002/brands/1/settings/max_cameras_per_operator` → 404

The Nest controllers are `/api/brands/:brandId/welcome-settings` and `/api/brands/:brandId/settings/:key`. The wizard client in `features/workflow/inquiry-wizard/api/index.ts` omits `api/`. The settings feature uses the correct prefix.

No failed `/api/...` responses were recorded on the inquiry page itself.

## What this does not prove

- A new inquiry can be submitted without sending mail.
- A quote can be created and match the estimate.
- Accept and Sign persist.
- A project created from inquiry 298 keeps the same client, date, and package.
- Stripe, mail, LM Studio, and ComfyUI work.
- The 114 overdue tasks are real work rather than stale generated rows.

Nothing is marked Verified. The unit tests and the browser walk are different kinds of evidence, and both are required.

## Implementation pass — inquiry 298

Same day, after the scale note. No email, no Accept click, no signature, no payment.

| Check | Result |
|---|---|
| Wizard `GET /api/brands/1/settings/max_cameras_per_operator` | 200. Was 404 before the `api/` prefix fix |
| Wizard `GET /api/brands/1/welcome-settings` | 200. Welcome screen still says "Your film starts here" |
| Inquiry 298 after that fix | Still loads. Package, Estimate, and later Quote show as ready |
| New quote, Save Draft | `POST /api/inquiries/298/quotes` returned 201. Quote 166, status Draft, line "Tasks" × 1, total 1151.97. `POST /send` was not called |
| Estimate and quote service specs | 2 suites, 10 tests, passed |
| Generate Proposal | `POST /api/inquiries/298/proposals` returned 201. Proposal 166, status Draft, title "Event Proposal – Pass Two" |
| Public token | Page shows Pass Two, Pass 2 Wedding Package, and £1,151.97. Accept Proposal is on the page and was not clicked |
| `/proposals/not-a-real-token` | One 404, then "Proposal Not Found" and the sentence "This proposal could not be found or may have expired." |
| Proposal hero and contract service specs | 2 suites, 5 tests, passed. Signing was not exercised |

The public letter says "Dear Pass". The package block shows Deposit £442.63 while the inquiry schedule is £575.99 and £575.98. Draft invoices INV-298-1 and INV-298-2 exist and Paid is £0.00. Those invoices were not charged.

## Booking completion — inquiry 298

Later the same night, still on local Moonrise data. `SMTP_HOST` is unset, so mail is logged and not delivered. No Stripe charge was made.

| Check | Result |
|---|---|
| Estimate refresh | Line is now "Pass 2 Wedding Package" at 1151.97, not "Tasks" |
| Schedule reapplied at the current total | Estimate deposit 575.99. Milestones 575.99 and 575.98 |
| Quote 166 | Primary. Same line and total. Deposit 575.99. Same two milestones |
| Greeting | Public page says "Dear Pass Two," |
| Proposal accept | Status Accepted. `POST /api/inquiries/298/proposals/166/send` did not send mail |
| Contract 166 | Signed on `/sign/[token]` by Pass Two. Both signers signed |
| Convert | `POST /api/inquiries/298/convert` returned 201. Inquiry status Booked |
| Project 133 | `/projects/133` shows "Pass Two's Wedding", Sat 12 Jun 2027, package "Pass 2 Wedding Package" |
| Couple names | Bride Alex Morgan and Groom Jordan Lee saved on the inquiry subjects |
| Automated tests | `offer-price.spec`, `proposal-hero.spec`, and `quotes.service.spec` passed, including the new greeting, deposit, package-line, and first-quote-primary cases |

The signed contract document still contains the 25% deposit sentence. That rendered HTML was not rewritten.

## Schedule handover and payment terms — project 133

Same night, after the booking was accepted. Local Moonrise data only.

| Check | Result |
|---|---|
| Project event days | `GET /api/schedule/projects/133/event-days` and `instance-event-days` return Wedding Day 364, owned by project 133 |
| Activities | 12, in order, Bridal Prep 08:00 through Send Off 21:15. Speeches & Toasts has no location, matching the inquiry |
| Schedule tab | `/projects/133` Schedule shows "1 days · 12 activities" and the timeline |
| Customers | `/clients` shows Pass Two, 1 project, link "Pass Two's Wedding" |
| Package terms | Package 67 `payment_schedule_template_id` is 1, "50/50 Split" |
| Contract preview | Booking Deposit preview says £575.99 due 9 November 2026 and £575.98 due 13 May 2027. It does not say 25% |
| Signed contract 166 | Status Signed. Rendered HTML still contains 25%. Not overwritten |
| Invoices | INV-298-1 £575.99 and INV-298-2 £575.98, status Sent, amount paid 0, no payment rows |
| Tests | `agreed-payment-terms.spec.ts`, `schedule-handover.spec.ts`, `booking-flow.spec.ts`, and `ensure-client.spec.ts` passed |

The schedule tab paints "No Schedule Data" for a moment because loading used to start false. It now starts loading when a project or inquiry is selected.

## Discovery, invoices, and tasks — 10 Nov 2026

| Check | Result |
|---|---|
| Book | Inquiry 298 discovery card, Thursday 12 Nov, 10:00–10:20, video call, status Scheduled |
| Calendar | `/calendar` November month view showed "Pass Two - Discovery Call" on the 12th |
| Reschedule | Same card moved to Friday 13 Nov, 11:00–11:20. The calendar cell moved to the 13th |
| Cancel | Delete removed the card and the calendar entry. Inquiry status stayed Booked |
| Task | `schedule_discovery_call` for inquiry 298 is To_Do after the delete |
| Invoices | INV-298-1 £575.99 and INV-298-2 £575.98 remain Sent, unpaid, with no email attempt and no provider acceptance |
| Tasks | Overdue rows are inquiry templates on example.com contacts. Repeated names such as Review Inquiry. No project-task rows in that overdue set |

`calendar-discovery.service.spec.ts`, `calendar-events.service.spec.ts`, `invoice-standing.spec.ts`, and `booking-flow.spec.ts` passed. Those service tests mock the database, so discovery and invoices stay Functional.

## Production planning — project 133

| Check | Result |
|---|---|
| Wedding Day | 1 day, 12 activities, owned by project 133 |
| Crew after the fix | Availability loads. Andy Galloway is Director. Editor, Producer, Sound Engineer, and Videographer have no person |
| Camera | One assignment, Canon EOS R5, dated 12 Jun |
| Films | Package 67 has no package films. Project 133 has no film instance |
| Production tasks | Creative, pre-production, post, and delivery tasks exist. The library has no always-on Production-phase tasks |
| Inquiry tasks | Five open Inquiry-phase tasks on inquiry 298 are Archived. Booking-phase tasks remain |
| Jest | The same suites exited with `--detectOpenHandles` and no open timer was printed |

The earlier "worker failed to exit" line did not identify a timer in these specs. `forceExit` was not added.

## Crew and film — project 133, 12 Nov 2026

| Check | Result |
|---|---|
| Crew choice | Corri Lee edits. Daniel Hutchinson produces, records sound, and films. Andy Galloway stays director because he is already booked that day |
| Inquiry | Availability says all clear and lists those three people |
| Project schedule | Same names, plus Wedding film as one deliverable with one scene |
| Production | Ceremony — Video Coverage and Ceremony — Audio Coverage, both 12 Jun |
| Post-production | Review raw footage quality on 15 Jun, and review and organise on 17 Jun |
| Tests | `pick-crew-for-role.spec.ts` and `wedding-sync.logic.spec.ts` passed, 9 tests |

The package builder does not create film rows. The copy onto a booked project works once a package film exists.

## Customer accounts — 12 Nov 2026

| Check | Result |
|---|---|
| Migration | Additive. 22 existing accounts became Individual. Each has one primary membership. Every inquiry received `client_id`. `clients.contact_id` is no longer unique |
| Inquiry 298 | Still client 232, project 133, contract 166 Signed, 2 invoices, project portal token present |
| Pass Two | Display name Pass Two, brand 1, primary `pass2.check@example.com` |
| Second person | Riley Quinn added in the customer dialog. Additional, not primary. Not a signer |
| Second account | Case Studio, account 331, Individual. Riley is also a non-primary member there. Pass Two was not merged |
| Tests | `ensure-client.spec.ts` and `booking-flow.spec.ts`: 7 passed |

## Inquiry wizard — 12 Nov 2026

Public wizard `/inquiry-wizard/moonrise`, birthday path, no call booked.

| Check | Result |
|---|---|
| Stage 1 | "What's the occasion?" Wedding and Birthday only |
| Submission | Inquiry 397, Casey Morgan, Friday 20 November 2026, guests 30–80, Noah Ellis stored as birthday person text, Instagram, 50/50 template id 1, no package |
| Account | Client 332, Individual, brand 1, Casey is the only member and the primary. Contact type Client_Lead |
| Noah Ellis | No contact row. `noah_contacts` count 0 |
| Packages | The package step said no packages are available for this event type |
| Studio route `/inquiry-wizard` | Opens the same flow at "Your film starts here", inside the studio chrome. It is not a question editor |

No customer email was delivered. No payment was taken.

## Event dates — 12 Nov 2026

| Check | Result |
|---|---|
| Backup | 234 public tables written to `.local/db-backups/2026-11-12` |
| Existing dates | Inquiry 298 stayed 12 Jun 2027 Exact. Inquiry 397 stayed 20 Nov 2026 Exact |
| New rule | A season is `Approximate` with no `wedding_date`. Unknown stores no day. Only Exact dates book or conflict |
| Tests | `event-date.spec.ts`, `booking-flow.spec.ts` (refuses an approximate booking), `inquiry-wizard-link.service.spec.ts` (season does not become a date) |
| Migration status | Still 13 unrecorded files, plus the date-state SQL. They were not marked applied. The diff against a replayed history does not match the live schema |

## Wedding identity and returning inquiries — 13 Nov 2026

Inquiry 397 and inquiry 298 were not edited. No schema change. One synthetic returning submit created inquiry 430 on Casey Morgan's existing contact and left it unattached.

| Check | Result |
|---|---|
| Getting married | Public Moonrise wizard, Yes. Partner name can be left blank and Continue reaches the ceremony venue |
| Third party | No, relationship Wedding Planner. Both couple names left blank. Continue reaches the same venue screen |
| One account, several accounts, other brand | `public-email-match.spec.ts` and `inquiry-wizard-link.service.spec.ts`. Same-brand matches are not attached. Another brand does not create an inquiry. Notes have account ids, not names |
| Original answers | The link spec expects `getting_married` and `partner_first_name` on the stored wizard payload |
| Public response | Live submit for `casey.morgan.birthday@example.com` returned only `{"received":true}`. Inquiry 430 was filed on contact 531, `client_id` stayed null, Casey Morgan was not renamed, and the review note is `Account ids: 332.` Inquiry 397 was not edited |
| Abuse limit | `public-submit-limit.spec.ts`: 8 submits in the window, then wait |
| Browser | Walked on `http://localhost:3001/inquiry-wizard/moonrise` after sign-in. Venue screen left as it is |

## Migration verification — 13 Nov 2026

The earlier repair was checked again. Development was not reset. Production was not contacted.

| Check | Result |
|---|---|
| Status | `prisma migrate status` on port 51214: 15 migrations, schema up to date |
| Checksums | All 15 files match `_prisma_migrations`. Development rows have `applied_steps_count` 0 |
| Schema | Diff from the live database to `schema.prisma` was empty |
| Data | Contracts 6, payments 3, invoices 11, clients 24, projects 5, inquiries 26. Inquiry 430 was updated after the backup. `auth_sessions` is 131, was 128 |
| Fresh apply | Port 51215, previously empty. Deploy applied all 15 files. Diff to the schema was empty. Those rows have `applied_steps_count` 1. A probe table was created there and then dropped. Port 51214 stayed up to date |
| Production | Render CLI is not installed. No production credential is in the workspace. Deploy stays blocked |

## Guest step — 13 Nov 2026

No code change.

| Check | Result |
|---|---|
| Wedding | How big is the celebration? Under 50, 50 – 150, 150 – 300, 300+. Skip is available |
| Birthday | How many guests? Under 30, 30 – 80, 80 – 150, 150+. Skip is available |
| Unknown or exact | Neither screen has an unknown card or a typed number |

## Guest answers — 13 Nov 2026

No schema change. No new inquiry was submitted.

| Check | Result |
|---|---|
| Ranges | Wedding cards unchanged: Under 50, 50 – 150, 150 – 300, 300+. Birthday cards unchanged: Under 30, 30 – 80, 80 – 150, 150+ |
| Not sure | A fifth card, We're not sure yet, stores `guest_count_state: unknown` and does not write a headcount |
| Planning estimate | Closed ranges only. 50 – 150 is about 100. Under 50 and 300+ are not turned into a number |
| Confirmed count | A plain integer only. Clone and project create use `confirmed_guest_count` or a plain integer, not a range midpoint |
| Package default | The wizard no longer writes `typical_guest_count` into the customer's answer |
| Tests | `guest-count.spec.ts` and `booking-flow.spec.ts` passed |
| Browser | Public Moonrise wedding reached the new card, then the contact step |

## Package recommendations — 13 Nov 2026

No schema change. LM Studio was not called. The submits from the same day are in the next section.

| Check | Result |
|---|---|
| Order | A public Moonrise wedding reached How would you like to proceed? with no email field. Decide later then reached Hi Alex! Where should we send your recommendation? |
| One package | Wedding Package at £2,858.50. Headline: The package we offer. The sentence matches the card price. The card was not selected |
| Budget | £500 – £800 left the package visible and said the price is above a range that stops at £800. £2,500 – £5,000 said the same price is inside the range, still without naming a personalised best fit. Skip still opens the packages |
| No package | A birthday with no package said there isn't a ready-made package, and still offered Decide later, Build your own, and Design it with us |
| Design it with us | One note. Continue stayed on that screen until the note had text. The screen says nothing is priced until the package is agreed |
| Build your own | Opens What would you like us to film? |
| Answers | Going back from the note returned to the fork. The contact greeting still used the name entered earlier |
| Tests | `package-recommendation.spec.ts` passed: single package, strong match, several fits, no budget, open-ended budget, every package above the range, no package, budget change |

## Public submits — 13 Nov 2026

No schema change. No email was sent. No payment was taken. Moonrise’s package price was not edited.

| Check | Result |
|---|---|
| Wedding with a package | Inquiry 463. Occasion wedding, date unknown, guests 50 – 150, budget £2,500 – £5,000, package 1 chosen on the card. Notes: Please film the speeches. Lead source Instagram. Account 364 created for a new email. Confirmation: All done! Your inquiry has been submitted. We'll be in touch soon. |
| Above budget | The same visit, before the final budget, showed £2,858.50 as above a range that stops at £800. The card stayed visible and was not selected |
| Birthday without a package | Inquiry 496. Design it with us. Brief: A short film of the party, with the cake and the speeches. No drone. Extra note: Please avoid flash. Both are in `inquiries.notes` and the brief is `bespoke_brief` on the submission. `selected_package_id` is null. Outcome `bespoke`, `recommendedId` null |
| Contact | First name and email were enough. Phone was left empty on both. Casey’s last name is empty. Alex’s last name is still Lead from the earlier placeholder |
| Payment | The birthday payment screen listed 50/50, 25/75, 3-Way, and Full Upfront, with no package total and nothing selected. The wedding screen showed the package estimate. No payment preference was stored on either inquiry |
| Review | Inquiry 496’s review showed the unknown date and venue as Not decided yet, guests as We're not sure yet, the brief, the extra note, and the email. The public review has no Create Inquiry toggle |
| Unknown guests | Inquiry 496’s `guest_count` column is an empty string. The server now leaves that column unset when `guest_count_state` is unknown. Not re-submitted |
| Studio page | `/inquiries/496` showed the studio shell and Loading inquiry, then returned to login. `/api/auth/login` and `/api/auth/refresh` returned 500 while Prisma reported it could not reach `127.0.0.1:51214`. A later direct login to the API returned 200. The command centre contents were not read |
| Tests | The three wizard specs passed again: 26 tests |
| Not walked | The studio wizard from welcome to submit. Command centre display is Agent 4’s |

## Returning customer and Build your own — 13 Nov 2026

No schema change. No email was sent. No payment was taken. No catalogue package was created.

| Check | Result |
|---|---|
| Returning email | Inquiry 529. Same address as inquiry 463. Confirmation stayed “All done! Your inquiry has been submitted. We'll be in touch soon.” The page did not name account 364 |
| Contact | Contact 562 reused. First name Alex. Last name still Lead. Phone still empty. A blank last name on this submit did not clear the stored surname |
| Account | Inquiry 529 `client_id` is null. Inquiry 463 stays on account 364. Submission review note: Existing contact. Confirm before linking. Account ids: 364. |
| Decide later | Path pick, selected package `none`, `selected_package_id` null. Guest state unknown left `guest_count` null. Date state Unknown |
| Build your own | Inquiry 530. Activities 4 and 10 (Ceremony, Speeches & Toasts). Films: feature, plus Ceremony as an activity film. One videographer, one camera. Coverage on the review was ~2 hours. Nothing was pre-ticked. The public builder did not show the studio blueprint editor |
| Package | Inquiry 530 `selected_package_id` is null. The payment screen showed the four schedules and no package total |
| Notes | “Please use a lapel mic for the ceremony and the speeches.” is on the inquiry. Last name on the new contact is empty |
| New email | Contact 628 and Individual account 430 were created for Jordan. That is the new-address path, not the returning-contact path |

## Venue choices — 13 Nov 2026

No schema change. No new inquiry was submitted.

| Check | Result |
|---|---|
| Three choices | Public wedding wizard shows I know the venue, I know roughly where, and We haven't decided yet |
| Area map | Tiles load from `tile.openstreetmap.org`. The API-key watermark is gone |
| Unknown ceremony | Continue reaches Is the reception at the same place? |
| Different reception | No, somewhere different opens Where's the reception? with the same three choices |
| Library | Prefill writes slot text only. It does not create a LocationsLibrary row or geocode a public answer |
| Tests | `location-answers.spec.ts`, `wizard-response-facts.spec.ts`, `couple-name.spec.ts` (16 passed) |

## Signed-in studio wizard — 13 Nov 2026

No schema change. No email was sent. No payment was taken. The command centre was not opened. Submit on the browser review was not pressed.

| Check | Result |
|---|---|
| Sign-in | `/inquiry-wizard` asked for a new session, then signed in as Daniel Hutchinson on Moonrise Films and showed “Your film starts here” |
| Occasion | The first load said no event types were configured. Package sets store Wedding and Birthday as `event_category`. The studio cards now read that category. After reload the screen showed A Wedding and A Birthday. Continue with nothing selected stayed on the occasion |
| Date | Calendar for an exact date, then seasons and years 2026–2029, then “I don't know the date yet”. Continue reached the name screen |
| Name and role | Continue without a first name stayed. Morgan, Yes, and a blank partner reached the ceremony |
| Venue and guests | Unknown ceremony changed the line to “You can tell us the place later.” Reception offered same place, somewhere different, and Not sure yet. Guests offered the four wedding ranges and We're not sure yet. Back returned from the fork to the guest screen |
| Package | Budget is optional. £2,500 – £5,000 then showed “The package we offer” and Wedding Package at £2,858.50 inside that range. The review later showed that package selected |
| Payment | Four schedules, with the £2,858.50 estimate. 50/50 is labelled Recommended on the card. Nothing was stored as a payment preference on inquiry 595 |
| Later screens | Notes, referral, and the discovery-call offer. “Not right now” reached “Hi Morgan! Where should we send your recommendation?” |
| Contact | First name was already Morgan. Last name and phone are optional. Email is required. Continue without an email stayed. There is no search box and no account picker on this screen |
| Review | Wedding, date not decided, guests 50 – 150, venue not decided, reception not sure, the package and the comparison sentence, Morgan Hale, and Create Inquiry checked. Submit was enabled and was not pressed |
| Reload | A reload returned to the welcome screen. `morgan.walk.only.20261113@example.com` is not in the database |
| New studio inquiry | Inquiry 595, submission 430. Contact 694, account 496, `client_id` 496, package 1, date Unknown, guests 50 – 150, notes and Referral / Studio desk stored. `recommendedId` null. Draft estimate 331. No project |
| Existing contact | Inquiry 596, submission 431. Contact 562 surname stayed Lead. Linked to account 364. Package null. Date Approximate. No estimate and no project. Inquiry 529 `client_id` is still null |
| Two accounts | Riley Quinn, contact 529, accounts 232 and 331. Submit without a choice returned 409 `ACCOUNT_SELECTION_REQUIRED`. The inquiry count did not change |
| Tests | Five specs passed: 37 tests |
| Not walked | The studio builder was not opened. Birthday was only shown as a card. A second brand was not used. A double submit was not sent. The task drawer covers the Back button at this window size; the button’s own action still returned to the previous screen |

## Shared environment restore — 13 Nov 2026 (Agent 1)

No schema change. No reset. No reseed. Inquiry 298 / project 133 / contract 166 preserved.

| Check | Result |
|---|---|
| Orphan Nest watches | Finished-session trees from terminals 395975, 395976, 180795 and one stray Cursor `start:dev` stopped. One Nest watch under `pnpm dev` owns `:3002` |
| Postgres | `keep-db` supervisor. Health requires TCP **and** protocol. Transient protocol-dead-with-TCP-open still happens on Windows; watch now defers restart until three consecutive failures |
| Repeatable check | `pnpm dev:health` / `node tools/dev/health-check.js` — login, refresh (`refresh_token` body), Moonrise brand, inquiry 298 |
| Ops doc | [local-dev-operations.md](local-dev-operations.md) |
| Handoff | Agent 2 may use the shared `:3001` / `:3002` / `:51214` stack. Do not start another API |

## Wizard persistence + command centre — 13 Nov 2026 (Agent 1)

Evidence mix: **real API/DB**, **browser**, **jest** (no mocks for the live checks below).

| Check | Result |
|---|---|
| Specs | Wizard set 37 passed. Discovery/command-centre/commercial-readiness 20 passed. `booking-flow.spec.ts` 8 passed after idempotency fix |
| API fixtures | 463 pkg1+est265 Draft £2858.50; 496 no pkg/est; 529 `client_id` null; 530 acct430 no pkg; 595 pkg1+est331 Draft £2858.50; 596 acct364 Approximate; 298 Booked |
| Browser `/inquiries/595` | Morgan Hale, Account 496, Date unknown, package + estimate £2,858.50, deal bar Package+Estimate |
| Browser `/inquiries/496` | Casey, Design it with us, customer brief visible, no auto price, assign package offered |
| Browser `/inquiries/529` | Alex Lead, **No customer account linked**, Decide later, declined discovery copy |
| PF-07 status | Stays **Partial**. Studio browser submit on the review screen and studio builder were still not walked in this session |

## Discovery + commercial + synthetic booking — 13 Nov 2026 (Agent 1)

| Check | Result | Evidence type |
|---|---|---|
| Discovery book on 595 | Calendar event 298, Mon 16 Nov, confirmed, crew 1 | Real API + DB |
| Reschedule + outcome notes | Moved to 10:00; outcome notes stored | Real API |
| Browser discovery card | After refresh: Confirmed, Reschedule/Delete; inquiry status **Discovery Call** | Browser |
| Quote from estimate (595) | Quote 199 Draft £2858.50 = estimate 331 | Real API |
| Milestones (595) | apply-schedule → Booking Deposit £1429.25 + Final Balance £1429.25 | Real API |
| Public proposal preview | `/proposals/0bfa8f50-…` shows Morgan Hale wedding, Wedding Package, line items, £2,858.50. Accept button present (not pressed on 595) | Browser |
| Proposal create prerequisite | Respond requires status **Sent** (Draft → 403) | Real API |
| Synthetic 562 | Exact 2027-09-18, pkg1, est298, quote200, proposal200 Sent→Accepted, contract200 Signed | Real API (explicit synthetic fixture) |
| Convert 562 | `POST /api/inquiries/562/convert` → project **199**. client 463, package 1, date 2027-09-18 match | Real API + DB |
| Idempotent convert | After fix: second convert → 400 `already been converted` (was 404 while archived) | Real API + jest |
| Preserve | Inquiry 298 Booked; contract 166 Signed untouched | Real API |
| Currency quirk | Public proposal package header showed `US$2,858.50` while line items used £ | Browser |
| Skip-discovery rule | Not invented. Still needs product approval | Policy |
| No mail / no charge | SMTP off; no Stripe charge | Observed |
| Bespoke 496 package attach | `PUT /api/inquiries/496` `{selected_package_id:1}` → pkg+source 1. Brief `bespoke_brief` preserved. Draft estimate 364 £2858.50 present (catalogue price, not brief-derived) | Real API |

## Studio wizard browser submit + builder — 13 Nov 2026 (Agent 1)

Evidence: **browser** + **real DB**. PF-07 stays **Partial** (public birthday studio path, second-brand, double-submit, and full Verified bar still open).

| Check | Result | Evidence |
|---|---|---|
| Multi-account Riley | Studio submit with account **232** (Pass Two) after earlier 409 → inquiry **628**, `client_id` 232, no package | Real API/DB |
| Studio catalogue package (API) | Taylor API → inquiry **629**, package 1, account 529 | Real API/DB |
| Studio builder + review Submit (browser) | `/inquiry-wizard` walked welcome → event → guests → package builder (template 1) → contact Taylor Browser → review → **Submit** | Browser |
| Persist | Inquiry **630**, contact 728, account 530, package **365** `Custom Package — Taylor` (`created_from_package_template_id` 1, inactive), guests 50–150, date Unknown, lead Referral | Real DB |
| List UI | `/inquiries` search `taylor.studio.browser` shows Taylor Browser, Custom Package — Taylor, £880.83 | Browser |
| Env note mid-session | `:3002` briefly closed (Nest EADDRINUSE restart); keep-db PID file had drifted to empty orphans while Postgres lived under another supervisor. Orphans cleared; PID retargeted to 27824; one `--watch` kept. `keep-db` now adopts a living supervisor when protocol is healthy | Ops |

## Calendar + 496 package card + release checks — 13 Nov 2026 (Agent 1)

| Check | Result | Evidence |
|---|---|---|
| `/calendar` Morgan discovery | Event **298** titled “Discovery call - Morgan Hale (synthetic Agent1)”, Mon 16 Nov 10:00–10:30, Status confirmed, Meet link present, description names inquiry 595 | Browser |
| `/inquiries/496` after attach | Casey, Account 397, Value £2,858.50; deal bar Package+Estimate; brief “A short film of the party…” preserved; Wedding Package £2,858.50 + Draft estimate AUTO-496-… £2,858.50; “Design it with us” label still shown above deliberate catalogue attach (no auto-price from brief) | Browser |
| Brand isolation | `GET /api/inquiries/298` with `X-Brand-Context: 99999` → **404** | Real API |
| Invalid package attach | After fix: `PUT` `selected_package_id:999999` → **404** Package not found; 496 stayed on package 1 | Real API + code |
| Duplicate convert | `POST /api/inquiries/562/convert` → **400** already converted | Real API |
| Preserve | Inquiry 298 Booked client 232; contract **166** Signed | Real API |
| keep-db harden | Adopt living supervisor on PID drift; wait on TCP-open protocol flap before replace; fail streak 5 / 8s poll. Still flaps under load; Nest can briefly leave `:3002` | Ops |
| Second `pnpm dev` | A second concurrently tree appeared mid-session (`37424`). Risk of Nest/port fights. Agent 2: do not start another full `pnpm dev` | Ops |

## Discovery questionnaire draft and next action — 14 Nov 2026 (Agent 1)

Approved option 2. Spec was already green (`inquiry-wizard-submission.service.spec.ts`, 8 tests, not re-run). Live walk on Moonrise after `pnpm dev:health` was green.

Inquiry **630** (Taylor Browser). Before the walk: 22 tasks, Discovery Call **1171** To Do due 20 Nov 2026, Send Proposal **1176** To Do due 23 Nov 2026, Prepare Contract **1175** To Do due 22 Nov 2026, Review Inquiry **1168** In Progress due 14 Nov 2026. No discovery submission. Quotes 0, proposals 0.

| Check | Result | Evidence |
|---|---|---|
| Declined call | Inquiry tab said "Client declined a discovery call". Discovery tab said "No notes yet" | Browser, inquiry 630, before any save |
| Scheduled call | Inquiry 595 shows a confirmed video call, Mon 16 Nov, 10:00–10:30. Discovery tab still says "No notes yet" and offers Start Discovery Call. No `DISCOVERY_CALL` submission | Browser and `GET /api/inquiry-wizard/submissions/by-inquiry/595?stage=DISCOVERY_CALL` empty |
| Save draft | Venue note "They chose the garden because it stays light in the evening." and Wedding vibe Intimate. Card showed Draft. Discovery Call stayed To Do | Browser, then reload |
| Reload | Same Draft chip, same venue sentence, same Intimate vibe | Browser reload of `/inquiries/630` |
| Mark complete | Card became Completed. Header: **Next** "Send proposal · Send samples" and "Follow up 4 Dec 2026". Venue sentence still there | Browser, then reload |
| Discovery task | Task 1171 Discovery Call Completed at 2026-11-14T00:26:56.880Z. Its due date stayed 20 Nov. Parent stage 1170 Discovery also Completed; it had no other child | `GET /api/inquiries/630/tasks` |
| Due dates | Send Proposal 1176 due moved to `2026-12-04T12:00:00.000Z` and stayed To Do. Prepare Contract 1175 and Review Inquiry 1168 were unchanged | Same task list |
| No duplicates | Still 22 tasks. No second Discovery Call. No "Send samples" task | Same task list |
| Nothing sent | Quotes 0. Proposals 0. Estimate stayed the existing draft | `GET /api/inquiries/630/quotes` and `/proposals` |

## Proposal currency — 14 Nov 2026 (Agent 1)

The package header used the catalogue currency. Moonrise package 1 is stored as USD. Quote 199 on inquiry 595 is GBP £2,858.50.

`readProposalCurrency` prefers the quote. `proposal-currency.spec.ts` — 3 passed. Preview ` /proposals/0bfa8f50-ba8a-4db2-94c4-82dc71586ede?preview=true ` rendered £2,858.50, the line items, and the £1,429.25 deposit. The page text contained no `US$`. Accept was not pressed. Nothing was sent.

## Production coverage walk — 14 Nov 2026 (Agent 2)

Disposable inactive package **PF coverage walk**, id 595. Created in the package wizard. No email and no payment. Project 133 and the library Wedding film were not edited. The migration was not run again.

| Check | Result |
|---|---|
| Wedding day | Created. Ceremony is its own activity. Speeches is a moment inside Reception, not a separate activity. The day-design choices do not offer a Speeches activity |
| Day kit | Two cameras, Canon XA60 #1 and #2, and two microphones, Rode Wireless GO II and Sennheiser MKE 600. Stored on the wedding day |
| Ceremony coverage | The activity panel saved `camera-1`, `camera-2`, `audio-1`, and `audio-2` |
| Inheritance | Exchange of vows and the other ceremony moments stayed Inherit. First kiss was opened and the four day slots were locked |
| Custom coverage | First kiss was set to Custom Coverage with only `camera-2`. The database confirmed that before the next step |
| Activity change after custom | Removing Audio 2 showed “Could not save this activity coverage.” The development database at `127.0.0.1:51214` had become unreachable |
| Films, removal, restore, relink, refresh, booking | Not reached |

Legacy booked films, read before the database dropped: 80 project film moments are Linked through a library source. None have a project scheduled-moment link. Project 133’s Vows moment is one of those. They were not rewritten. A booked film that still has only the library pointer now says it is a legacy catalogue reference, not this wedding’s scheduled moment.

Package creation had been failing because new day-design moments were sent as Required or Preferred. Moments now use Key or Standard. That fix is what allowed package 595 to be created.

This is not Verified and not Release Ready.

## Production planning walk — 15 Nov 2026 (Agent 2)

Disposable inactive package **PF section walk**, id 628, on native PostgreSQL 17. Created in the package wizard. No email and no payment. Project 133, library film 1, and package 595 were not edited. The 18 applied migrations were not run again.

| Check | Result |
|---|---|
| Reception section | Created with the wedding starter. Speeches is a separate activity with three speech moments. Ceremony has no section |
| Move and remove | Send-off was moved into Reception and back out, and both moves survived a reload. Remove heading left the reception activities and Speeches moments in place. The heading was added again and the five reception activities were moved back. The day now shows Reception before Send-off |
| Coverage | Ceremony activity and Speeches activity hold different slot sets. First kiss is custom camera 2. Exchange of vows inherits and followed a later Ceremony change. First kiss did not |
| Ceremony film | The wizard created “Ceremony Film, PF section walk” with one realtime Ceremony scene and seven linked moments, including First kiss at 60 seconds. Seen on the package Content tab |
| Highlights film | Film 268’s First kiss beat remains on Getting Ready Montage. That was the scene named in its create request. Film 269, created by picking First kiss inside Ceremony Highlights, stored the beat on Ceremony Highlights, linked to scheduled moment 213. Film 268 was not moved |
| Content Builder | The Ceremony film and the Highlights film both show scheduled First kiss. The Ceremony usage is real-time, 60 seconds, custom camera 2. The Highlights usage is Montage and keeps its own scene. A new sourced beat is saved as Linked |
| Speeches | The activity detail warns that no camera is covering Speeches. The two microphones stayed selected and no camera was added |
| Remove, restore, relink, one film | The removal confirmation named the films, zero subject actions, and zero floor-plan positions. Needs review kept the edits. Restore returned the links. Relink changed only the Ceremony film usage. Remove from this film deleted only film 269’s beat. A reload kept the remaining links and the custom camera |
| Independent edits | Ceremony First kiss is 36 seconds, with music “Canon in D” and the note “Hold the kiss. Do not cut to the guests until they separate.” Highlights First kiss is 12 seconds on Getting Ready Montage, with scene music “Holocene” by Bon Iver. Both remain linked to scheduled moment 213, and the scheduled moment stays custom camera 2. Reloading each film kept those values. A montage beat has no notes field |
| Shot list on film 529 | Opened `/instance-films/529` and did not edit it. The shot list shows Ceremony and Vows. The floor plan says no space is assigned. Nothing was written onto project 133 |
| Booking and catalogue isolation | Inquiry 665 became project 332. Primary estimate 432 was quoted at £1,367.59 GBP with a £683.80 deposit. Duplicate estimate 433 was left as the unused draft and later marked Accepted with the primary when the proposal was accepted. Proposal 234 was accepted in the client portal. Contract 234 was signed in pounds (£683.80 and £683.79). The booked Content Builder shows the 36-second ceremony note and the 12-second Getting Ready beat, both Linked to the wedding's First kiss, custom camera 2. Catalogue and project edits did not cross over. Not Verified |
| Booked film titles and camera counts | Project 332 schedule: Ceremony cameras 1, audio 2, no missing-video warning. Speeches cameras —, audio 2, and the panel still says no camera is covering it. First kiss remains Custom Coverage camera 2, and the Ceremony activity count stays 1. The First kiss connection panel names Ceremony Film, PF section walk and PF section walk — Highlights, both Linked. Not Verified until booked music and montage-beat notes are applied and rechecked |

`schedule-section.layout.spec.ts` — 5 passed, including the recreated heading staying with its activities. That test does not make this walk Verified.

## Release blockers remaining — 13 Nov 2026 (Agent 1)

| Blocker | Notes |
|---|---|
| PF-07 not Verified | Studio browser submit + builder walked (630). Still Partial: no second-brand walk, no deliberate double-submit, no full Verified criteria met |
| Prisma protocol flap | TCP/protocol mismatch still flaps under load; sessions bounce to login when Nest loses DB mid-request |
| Production Prisma history | Uninspected; Render deploy prohibited; build still seeds after migrate deploy |
| Wizard double-submit | Not deliberately walked this session |
| Public proposal currency | Fixed 14 Nov: preview of proposal 199 shows £ throughout. Package 1 remains stored as USD |
| Skip-discovery policy | Needs product approval before coding a skip rule |
| Agent 2 film clone | Project 199 booking does not prove PackageFilm → ProjectFilm clone |
| SMTP / Stripe live | Intentionally off |
| Dual `pnpm dev` risk | Confirm only one concurrently owns `:3001`/`:3002` |

## Inquiry column and venue research — 15 Nov 2026 (Agent 1)

Disposable inquiry 661, Rowan Column, `rowan.column.661@example.com`. Wedding, date unknown, ceremony Combermere Abbey, reception not decided, discovery call declined. No email was sent. Inquiry 298, project 133, and contract 166 were not opened. The location-intelligence migration was not applied again.

| Check | Result |
|---|---|
| Snapshot follows the answers | After the date fix, the paragraph says the date is still unknown and the location is Combermere Abbey. Saving the discovery draft adds “They chose Intimate” and the evening speeches. Sales notes (budget stretch, “Comparing two other studios”) stay out of the paragraph |
| Planning priorities | Venue, their story, most excited, must-have moments, and film style show the customer’s words. The sales assessment does not |
| Manual snapshot | Edited to “Studio wording: Rowan and Quinn want a quiet lake wedding. Leave this sentence as I wrote it.” Reload kept it. A later must-have change left the sentence in place and showed “Newer answers are saved.” Cancelling the confirm kept the edit. Accepting replaced it and returned the chip to Automatic |
| Specific venue and library reuse | Ceremony shows Combermere Abbey Estate, Whitchurch Road, the Commons photograph, “The original uploader was Espresso Addict… CC BY-SA 2.5”, and “Stately home.” One library row. The note says OpenStreetMap is about 3.7 km from the studio pin and the pin is unchanged |
| Map and photograph | The interactive map is above the photograph. Both were on screen together |
| Unknown reception | “No location yet.” |
| Refresh | Refresh information left the discrepancy note and still one Combermere row |
| Availability and package | Availability reads “No assigned equipment needs review yet.” Package still shows “Design it with us” and the customer brief |
| Studio photograph | New library row Column Test Barn, id 67. The upload stays disabled until “I have permission to store this photograph” is checked. After upload the row says Studio-owned and `field_locks.photo` is true |

Specs observed passing the same day: `customer-snapshot.spec.ts`, `venue-identity.spec.ts`, `inquiry-wizard-link.service.spec.ts` (18 tests), then snapshot and submission specs again (11 tests).

Not walked in that pass: an approximate area, an ambiguous venue choice, ceremony and reception at two different venues, and a booked project. Not Verified. Not Release Ready.

## Inquiry column remaining paths — 15 Nov 2026 (Agent 1)

Continued from inquiry 661. No customer email address was used. No payment was taken. The location-intelligence migration was not applied again. Project 133, inquiry 298, and signed contract 166 were read after the new booking and were unchanged (updated 9 Nov 2026; contract 166 still Signed).

| Check | Result |
|---|---|
| Snapshot wording | Inquiry 661, after Update from latest answers, reads “They prefer an intimate wedding atmosphere” and “They want the evening speeches and the first dance kept.” The date stays unknown. It does not say “They chose Intimate” |
| Pin discrepancy | Inquiry 661 ceremony chip says Needs review. The note still says OpenStreetMap is about 3.7 km from the studio pin and the pin is unchanged. The action is Keep the studio pin. It was not pressed. The chip does not say Verified |
| Approximate area | Inquiry 662 ceremony is Telford and Wrekin. The chip says Approximate. The map has no marker. The text says no building pin or photograph is attached |
| Two venues | Inquiry 662 reception is Hawkstone Hall, a different place from the ceremony. It has its own map pin, a CC BY-SA 2.0 photograph credited to Steve McShane, and the chip Needs review. The note says the single map result stays unconfirmed |
| Ambiguous venue | Inquiry 663, ceremony “Village Hall” with no selected pin. Before a choice, the column says Choose a venue, location id is empty, and three Village Hall candidates are listed. After choosing the Kidbrooke hall, the chip is Needs review and the note says the pin is not confirmed |
| Commercial path | Inquiry 662 used the Wedding Package at £2,858.50. The estimate and a draft quote were created in the inquiry. Proposal 232 was generated and sent. Avery accepted it on the client portal. The contract was signed on the signing page by typing the name and agreeing to the terms. Convert then opened project 331. No status was written by hand |
| Project handover | Project 331 is “Avery Field & Quinn's wedding”, wedding date 12 June 2027, package Wedding Package, inquiry 662. The summary includes the intimate atmosphere and the first dance. Priorities show the venue story, their story, the vows, the first dance, and documentary style. Sales notes (comparing two studios, budget stretch, the private walkthrough) are not on the project, the client proposal, or the contract. The schedule’s Location 1 is “Telford and Wrekin, England, United Kingdom” and is not linked to a library row |
| After booking | A date edit on booked inquiry 662 was rejected, and the inquiry date stayed 12 June 2027. A manual snapshot edit was saved. Project 331 kept 12 June 2027 and Wedding Package. The project summary follows the inquiry snapshot, so the edited sentence appeared there. The schedule location name stayed Telford and Wrekin |
| Reception on the project | Hawkstone Hall remains the inquiry reception. The package had one location slot, so the project schedule does not have a second place |

The project tab looks up booked location slots from the project after conversion. That change is in the column service. The running API had not reloaded it when the project tab was checked, so the tab did not yet list the agreed location even though the schedule did.

The signed contract’s deposit line shows US$1,429.25. The quote and proposal for the same inquiry show £2,858.50. The number is half the quote. The currency symbol on the contract was not changed.

Not Verified. Not Release Ready. PF-07 stays Partial.

## Inquiry booking integration — 15 Nov 2026 (Agent 1)

The four gaps left by the inquiry 662 booking were repaired and checked on the same disposable records. No customer email was sent. No payment was taken. PostgreSQL was not restarted. The API reloaded through the existing Nest watcher. Project 133, inquiry 298, and signed contract 166 were read again and were unchanged.

| Check | Result |
|---|---|
| Contract currency | The signed contract 232 still contains US$1,429.25 and its `updated_at` is still 15 Nov 2026 01:48 UTC. A new preview of the same inquiry, before any further signing, formats the deposit and both instalments as £1,429.25. A disposable EUR estimate 431 and draft quote 233 on inquiry 663 preview as €400.00 and €600.00. Neither preview was signed |
| Ceremony and reception | Project 331 schedule Location 1 remains Telford and Wrekin, with its existing activity. Location 2 is Hawkstone Hall, with no activity. Ceremony stays Approximate. Reception stays Needs review. Confirm this venue was not pressed |
| Project display | After the API reload, the project overview and the schedule both show Telford and Wrekin and Hawkstone Hall |
| Customer snapshot | The project kept the description saved at booking while the inquiry snapshot was changed to “Newer customer line: they now want a second dance.” That sentence appeared on the project only after Bring newer customer information. The wedding date stayed 12 June 2027 and the package stayed Wedding Package |
| Inquiry link | Inquiry 662 opens from the project and still shows the ceremony, the reception, and the newer snapshot |
| Sales notes | Comparing studios, the budget stretch, and the private walkthrough are not on the project description |

`proposal-currency.spec.ts`, `booking-brief.spec.ts`, and `booking-flow.spec.ts` passed: 3 suites, 18 tests.

The signed contract 232 is left as the historical document. The amounts are the agreed pounds; the dollar symbol was stored in the rendered document. It was not rewritten. A corrected copy would be a new unsigned contract. PF-08 is Verified for this handover. Not Release Ready. PF-07 stays Partial.

## Signed GBP contract — 15 Nov 2026 (Agent 1)

A separate disposable booking, inquiry 666 for Casey Pound, was used only for this check. Contract 232 was not opened for edit. Its `updated_at` stayed 15 Nov 2026 01:48 UTC and its stored text still says US$. Contract 166 stayed Signed, updated 9 Nov 2026.

| Check | Result |
|---|---|
| Quote | Quote 234, Accepted, GBP, total £2,858.50, deposit £1,429.25 |
| Instalments | 50/50 Split. Booking Deposit £1,429.25 and Final Balance £1,429.25. The two amounts equal the quote total |
| Before signing | The signing page showed £1,429.25 for the deposit and both instalments, and no US$ |
| After signing | Contract 233 status Signed. Casey Pound signed in the browser. The stored `rendered_html` still contains those three pound amounts and no US$ |
| Download | Download HTML from the signed contract produced a file with the same £1,429.25 deposit and final balance, and no US$ |
| Left alone | Sync from template is disabled on the signed contract. No payment was taken. The two invoices, INV-666-1 and INV-666-2, are Draft, GBP, and were not emailed |

Recorded on PF-13. PF-08 was not reopened. Not Release Ready.

## Event Plan — 15 Nov 2026 (Agent 2)

No customer email was sent. No payment was taken. No migration was applied. Project 332, package 628, and inquiry 663 were edited only with values that were then restored or removed. Inquiry 397 was opened earlier the same day and was not edited.

| Check | Result |
|---|---|
| Inquiry 663 sections | No section rows on the inquiry or on package 1. The plan stays one flat day. A heading "Check heading" was added and removed. The 12 activities stayed |
| Inquiry 663 editing | Activity "ZZ check" saved description "Disposable note". After reload the note was still there, then the activity was removed. Escape discarded an unsaved change and restored the saved note |
| Inquiry 663 moment | A disposable moment was removed, which marked it removed, and then restored. It had no film usage. The row was then deleted so the inquiry was left without it |
| Project 332 structure | No start times. The schedule says it is the planned order, not a clock. Reception holds Drinks reception through Evening party. Bridal prep through Couple portraits, and Send-off, have no section |
| Project 332 music | First kiss shows Canon in D on Ceremony Film and Holocene by Bon Iver on the Highlights beat. The kiss note is shown and is not an editable field here. Artist "Pachelbel" was saved, reloaded, and cleared. Beat note "Check note" was saved, reloaded, and cleared. Catalogue music and the other film were unchanged. The scheduled moment stayed 60 seconds with a null description |
| Cancel, Escape, close | Cancel and Escape restored Canon in D after it was typed as "Canon check". Selecting another moment discarded an unsaved beat note |
| Package 628 | Edit view shows RECEPTION in the same place. Add activity and Remove heading are absent because the package is blueprint-backed |
| Width | Desktop columns 200px, 1055px, 280px. At 1100px the middle column was 596px. At 390px the grid was one column |
| Multiple days | No inquiry or project in the local database has more than one event day |

Automated the same day: `event-plan-model.spec.ts` 7 tests; `schedule-section.layout.spec.ts` and `moment-lifecycle.spec.ts` 11 tests; `project-music-copy.spec.ts` and `booking-flow.spec.ts` 10 tests. All passed.

Not Verified. Not Release Ready. Relink and Remove from this film were not used on a filmed moment. PF-19's project 133 schedule remains the verified schedule.

Later the same day, the plan stopped warning on a bare time overlap. A warning now requires the same crew slot or the same camera or microphone. Day equipment and crew-slot kit are offered as choices and are not written as coverage. `event-plan-model.spec.ts` passed with 10 tests. That change was not opened in the browser.

Same day, after the crew and moment change: inquiry 663 Event Plan shows a readiness summary, Preview missing moments, and No coverage. The preview says Ceremony stays on Vows and nothing will be added. It was not applied. Content shows Wedding film, one real-time Ceremony scene, and Vows. Disposable packages 630 and 631 were created through the API and deleted. The wedding package took blueprint moments, assigned the only free camera, left an overlapping camera as a requirement, linked the videographer and not the editor, and kept a second day empty. The birthday Ceremony did not receive wedding moments. `moment-suggestions.spec.ts` and `coverage-defaults.spec.ts` passed (9). `event-plan-model.spec.ts` passed (13). Production Planning and Content stay Not Verified. The package-to-booking browser walk and the filmed-moment relink walk were not run.

## Final inquiry verification — 15 Nov 2026 (Agent 1)

Disposable inquiry 668, Riley Due, riley.due.verify@example.com. No customer email was sent. No payment was taken. Inquiry 663 was opened read-only. Signed contracts 232, 233, 234 and 235 were not rewritten.

| Check | Result |
|---|---|
| Past due date | Unsigned contract 236 said the Final Balance of £683.79 was calculated for 26 October 2026 and asked for a due date before signing. The signing page explained that, and Sign Contract stayed disabled |
| Agreed date | Agree date on the Agreement step set milestone 344 to 1 December 2026. The unsigned document then said the balance is due on 1 December 2026 and no longer said the date was already past |
| Signing | Riley Due signed in the browser. The page said the signature is recorded and an email copy was not sent. Contract 236 is Signed. Stored HTML keeps £683.80, £683.79 and 1 December 2026. A further due-date change returned 400, "Signed contracts keep their payment dates." |
| Extra contract | Accepting proposal 236 in-app, which convert requires, created contract 237 and marked it Sent. It has the same pound amounts and 1 December date. It was not signed and no email was sent |
| Euro quote | Inquiry 663 quote 233 stays Draft, primary, EUR, €1,000.00. Its stored deposit is €400.00. Nothing on 663 was saved |
| Euro payment terms | The panel had been showing a fresh 50/50 split, €500.00 and €500.00. It now reads the stored milestones: €400.00 on 20 Nov 2026 and €600.00 on 15 Dec 2026. Those two amounts equal the quote total. No £ |
| Euro preview | An unsaved preview of template 1 says €400.00 deposit and €600.00 final balance, due 15 December 2026. It contains no £. It was not composed or signed |
| Content before booking | Inquiry 668 listed four films. Each Open film link went to an instance film, `/instance-films/870` through `/instance-films/873` |
| Content after booking | Convert created project 334 with those four films. Content then linked each row to `/projects/334` and said the film work continues on the project |
| Older signed contracts | Contract 232 `updated_at` 2026-11-15T01:48:21.683Z, HTML length 4195, still US$. Contract 233 2026-11-15T10:50:42.385Z, length 4191. Contract 234 2026-11-15T11:02:38.354Z, length 4193. Contract 235 2026-11-15T13:36:23.829Z, length 4193. All remain Signed |

`agreed-payment-terms.spec.ts` passed, 7 tests. Frontend `inquiry-workspace.spec.ts`, `discovery-response-merge.spec.ts` and `payment-schedule-amounts.spec.ts` passed, 14 tests, and the payment-amount file passed again with 4 tests after the stored-schedule display change.

Verified for this inquiry journey: the past-due signing block, agreed payment dates and signing, the euro quote, payment terms and preview, and Content handover. Not Release Ready. Event Plan and production readiness stay with Agent 2 and are not Verified.

## One agreement — 15 Nov 2026 (Agent 1)

Inquiry 668, proposal 236, "Event Proposal – Riley Due", is Accepted. Contract 236, "Riley Due verification agreement", was already Signed. Creating that proposal composed contract 237, "Professional Services Agreement", because proposal creation always composed a new draft. Accepting the proposal then sent 237, because it looked only at the newest contract and 237 was still a draft. The client portal also takes the newest Sent or Signed contract, so 237 hid the signed agreement. This was accidental duplicate creation, not the intended workflow. Contracts 236 and 237 were not edited or deleted. The studio list still shows both, so the history stays auditable.

The correction: a proposal composes a contract only when the inquiry has none. Accepting a proposal that is already Accepted changes nothing. Acceptance leaves a signed contract signed, leaves a sent contract as the one waiting for a signature, and sends an existing draft only when nothing has been sent or signed. The portal shows the signed agreement when one exists.

| Check | Result |
|---|---|
| Already signed | Inquiry 669, Casey Agreement. Contract 238 was signed in the browser as Casey Agreement. Creating proposal 237, accepting it, accepting it again, then creating and accepting proposal 238 left one contract. It stayed Signed, `updated_at` 2026-11-15T16:01:07.937Z, HTML length 4193 |
| First agreement | Inquiry 671, Noah First. Creating the proposal composed one Draft, contract 239. Accepting it sent that same contract. Accepting again left it Sent. No second contract |
| Client view | Casey's portal says the contract is signed and does not offer Review & Sign. The portal payload names "Casey agreement check" and `is_contract_signed` is true |
| Studio history | The Agreement step for inquiry 669 lists "Casey agreement check" and does not list a second Professional Services Agreement |
| Left alone | Contracts 232, 233, 234, 235 and 236 kept the same status, `updated_at` and HTML length. Contract 237 stayed Sent with the same timestamp and length |

`agreement-selection.spec.ts` passed, 6 tests. No email was sent. No payment was taken. Not Release Ready.
