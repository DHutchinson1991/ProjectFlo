# Progress

Journey-led product review. Inquiry 298 is a booked wedding on Moonrise Films, the wedding brand. Project 133 is the result. SMTP is not configured, and no card was charged.

Do not resume the crew or film recovery tasks below unless a review asks for them. The system picture is [PROJECT_FLO_SYSTEM_REVIEW.md](PROJECT_FLO_SYSTEM_REVIEW.md).

## Done on 3 Dec 2026 — inquiry list mobile toolbar and cards

Phone inquiries list put search, stage chips, and sort on three stacked rows, and each card showed too many fields. Phone toolbar is now one row: search, stage select, sort. Cards show name, stage, delete, event date, and price. Desktop keeps chips and the full table. Walked at 390px on `/inquiries` (36 inquiries).

## Done on 2 Dec 2026 — inquiry list mobile count

Stage filter chips only came from the first inquiry’s pipeline template, so stages outside that template never appeared as chips. Chip totals could read lower than `All (N)` — especially easy to misread on the phone filter row. Chips now include every observed `pipeline_stage`. Phone also gets list bottom padding and a compact task chip instead of the desktop clipboard overlay covering the last rows. Live walk blocked: local Postgres is returning `58P01` missing-block errors on auth/brand queries (Agent 3).

## Done on 27 Nov 2026 — studio page speed

Opening a studio page was waiting on a fresh compile, a blocking font download, and a full-screen spinner. The dev server now uses Turbopack. Google Fonts and Leaflet CSS no longer block every page. Sidebar pages prefetch their data, list screens keep that cache, and the task drawer no longer reloads its full task list on every navigation.

A production build of the same app, served locally, was then timed with real sidebar clicks. Tasks had been painting about 126,000 DOM nodes and took 5.8 seconds to open. Groups now stay collapsed except the first, and each group paints 40 rows until you ask for more. That page opens in about 0.4 seconds and paints about 3,000 nodes. The other sidebar pages land in roughly 0.1–0.5 seconds: Settings about 40ms, Services about 100ms, Customers and Inquiries about 0.2–0.4 seconds, Projects about half a second. MUI still has to draw those tables, so they are not zero, but they are no longer a few seconds. Vercel publish is waiting on a fresh CLI login. The saved token is rejected.

## Done on 12 Nov 2026 — customer accounts

- A customer account can hold more than one contact, with one primary. A contact can belong to more than one account in the same brand.
- Existing accounts were backfilled as Individual. Pass Two stayed account 232. Riley Quinn was added there and also to Case Studio. Inquiry 298, project 133, contract 166, and the two invoices were unchanged. Riley is not a signer.
- A fresh public birthday inquiry, 397, created account 332 for Casey Morgan. Noah Ellis stayed text on the submission and did not become a contact.

## Done on 12 Nov 2026 — crew and film

- The four open roles on Project 133 are filled from existing crew. Corri Lee is the editor. Daniel Hutchinson is producer, sound engineer, and videographer. Andy Galloway stays director. He was already booked on another job that day, so he was not given a second role.
- The inquiry availability card and the project schedule show the same five people and roles. The card says all clear. The schedule lists the same names.
- Pass 2 had no film because the package builder stores a template id and does not create film rows. The clone itself is fine when those rows exist. Package 67 and project 133 now have the Wedding film, at no extra price. The schedule shows it as one deliverable with one scene.
- Assigning crew on a booked project now runs the wedding sync. Project 133's Production tab shows Ceremony — Video Coverage and Ceremony — Audio Coverage on 12 Jun.
- Post-production already has review and organise tasks on 15 Jun and 17 Jun. Delivery tasks are present.

## Still open

These are known gaps on project 133. They are not the next task.

- Only the ceremony has coverage tasks. The other activities are not linked to a crew role that the library expects.
- The film has one scene, not the full activity set.
- The global task drawer still includes overdue tasks from other seed inquiries.

## Done on 13 Nov 2026 — inquiry wizard

Public wedding inquiry 463 and public birthday inquiry 496 were submitted through the running wizard. The wedding chose package 1. The birthday used Design it with us and the brief is on the submission and in the inquiry notes. Neither confirmation named an account. Details and the open product decisions are in [inquiry-wizard-journey.md](inquiry-wizard-journey.md). The same-day evidence is in [verification-log.md](verification-log.md).

`package-recommendation.spec.ts`, `package-offer.spec.ts`, and `wizard-response-facts.spec.ts` passed: 26 tests.

## Ownership — 13 Nov 2026

PF-07, the public wizard, the studio wizard, and wizard submission mapping stay with this session. That includes Journey C, Journey D, studio creation and submit, validation, navigation, and the wizard specs.

Agent 4 owns PF-08 and everything after the inquiry exists: the command centre, discovery, package scoping, estimates, quotes, proposals, contracts, and booking. Do not edit those screens or their services from the wizard session. Inquiries 463 and 496 are available for that work. Do not open the command centre to finish the wizard walks.

Shared files already touched by the wizard, and the coordination if they need another edit:

- `packages/backend/src/workflow/inquiry-wizard/services/inquiry-wizard-link.service.ts` writes the inquiry row from a submission. Further mapping fixes stay here. Do not also change inquiry create options from the command-centre session.
- `packages/backend/src/workflow/inquiries/services/inquiry-crud.service.ts` is the shared create path. The wizard calls it with `attachAccount: false` for a known public email. Leave that contract alone unless both sessions agree.
- `packages/frontend/src/features/workflow/inquiries/components/package-scope-card/PackageScopeCard.tsx` reads `bespoke_brief` and `package_recommendation`. Wizard work stops at storing those fields. Display changes belong to Agent 4.

## Done on 13 Nov 2026 — returning customer and Build your own

Inquiry 529 is Alex’s second public wedding. The confirmation did not name an account. Contact 562 was reused, the surname stayed Lead, and the new inquiry’s `client_id` is null. The submission review note says to confirm before linking account 364.

Inquiry 530 is Jordan’s public Build your own. Ceremony and Speeches & Toasts, a feature film, the ceremony film, one videographer, and one camera are on the submission. `selected_package_id` is null. No catalogue package was created. The lapel-mic note is on the inquiry.

## Done on 13 Nov 2026 — signed-in studio wizard

Inquiry 595 is Morgan Hale’s studio wedding. Contact 694 and Individual account 496 were created on Moonrise. The inquiry is linked to that account. Date is Unknown, guests are the range 50 – 150, package 1 was selected, and the recommendation did not choose it. Draft estimate 331 was created by the existing package submit path. No project was created.

Inquiry 596 is a second studio wedding for Alex. Contact 562 was reused, the surname stayed Lead, and the inquiry is linked to the only account, 364. Decide later left the package empty. No estimate was created.

A studio submit for Riley Quinn, who belongs to Pass Two and Case Studio, returned 409 `ACCOUNT_SELECTION_REQUIRED` and did not create an inquiry. Inquiry 529 still has no account.

The signed-in wizard at `/inquiry-wizard` was walked from welcome through review. Submit was not pressed there, so that visit did not create another inquiry. PF-07 stays Partial.

## Done on 13 Nov 2026 — shared environment restored (Agent 1)

Orphan Nest `start:dev` trees from finished sessions were stopped. One Nest watch under `pnpm dev` owns `:3002`. Prisma Postgres on `127.0.0.1:51214` is healthy under `keep-db` (protocol probe; three-failure restart debounce). `pnpm dev:health` covers login, refresh, brand, inquiry 298. Ops: [local-dev-operations.md](local-dev-operations.md).

**Handoff for Agent 2:** shared environment is stable. Use `:3001` / `:3002` / `:51214`. Do not start another API or Prisma Postgres.

## Done on 13 Nov 2026 — booking spine progress (Agent 1)

- Wizard fixtures re-checked via API; command centre browser walks on 595, 496, 529. PF-07 stays Partial.
- Discovery booked/rescheduled on 595 with outcome notes; card shows Confirmed after refresh.
- 595: estimate→quote 199 (£2858.50), 50/50 milestones, public proposal preview walked (Accept not pressed).
- Synthetic inquiry **562** completed: Sent→Accepted proposal, Signed contract 200, convert → **project 199** (client 463, package 1, Exact 2027-09-18). Second convert now returns 400 after lifecycle fix.
- Contract 166 and inquiry 298 unchanged.

## Done on 13 Nov 2026 — studio wizard browser Submit + builder (Agent 1)

Riley multi-account: inquiry **628** linked to Pass Two (232). API catalogue path: inquiry **629**. Browser studio builder Submit: inquiry **630**, package **365** Custom Package — Taylor from template 1. List shows the row. PF-07 stays **Partial**.

Env: Nest briefly lost `:3002` after EADDRINUSE; keep-db PID drift + duplicate watches caused Postgres restart thrash. Orphans cleared; `keep-db` now adopts a living supervisor when protocol is healthy. `pnpm dev:health` green afterward.

## Done on 13 Nov 2026 — calendar, 496 card, release checks (Agent 1)

- `/calendar`: discovery event **298** for Morgan / inquiry 595 visible and confirmed.
- `/inquiries/496`: deliberate Wedding Package + Draft estimate £2,858.50 with bespoke brief preserved.
- Release: wrong-brand 404; invalid package attach fixed to **404** (was 500); duplicate convert 400; 298/166 preserved.
- keep-db: softer flap handling + PID adopt. Protocol still flaps under load.

## AGENT 3 → AGENT 1 | 14 Nov 2026 — inquiry detail errors and inquiry 529 link

**Inquiry 630 "Failed to load inquiry details".** Inquiry 630 exists (Moonrise, client 530) and loads: `GET /api/inquiries/630` 200, all sub-requests 200. The banner came from `prisma dev` outages (P1001 00:23:06–00:25:20, crashes 00:25:06, 00:26:01, 00:31:40, 00:33:08), when the API answers 503 `{"code":"DATABASE_UNAVAILABLE"}`. Infrastructure owns the outages. The screen owns how it reports them:

- `features/workflow/inquiries/screens/InquiryDetailScreen.tsx` `loadInquiry` turns every error into "Failed to load inquiry details", never retries, and never clears `error`. Reproduced in the browser by answering `/api/inquiries/630` with that 503: banner shown, still shown 20 s after the API recovered, no retry button.
- Missing inquiry: `GET /api/inquiries/999999` is a correct 404 ("Inquiry with ID 999999 not found") but shows the same banner.
- Minimum fix: branch on `ApiError` from `@/shared/api/client` (`err.status === 404` → "Inquiry not found"; `isTransientApiError(err)` → "Project Flo can't reach the database. Retrying…" and retry with backoff; clear `error` on success). `PackageReviewScreen.tsx` has the same pattern.
- Verify: `/inquiries/999999` shows Not Found; answer `/api/inquiries/630` with a 503 (or wait for a `prisma dev` crash) and the page recovers by itself.
- Fixed by Agent 3 at the user's request: `GET /api/inquiries/298/tasks` returned 404 for the booked (archived) inquiry. `InquiryTaskLifecycleService.findAllForInquiry` now reads archived inquiries (brand still required; writes unchanged). Spec `inquiry-task-lifecycle.service.spec.ts` 3 passed; live 298 → 200, 22 tasks; other brand → 404.

**Inquiry 529 → client 364.** `updated_at` 2026-11-14T00:04:18.485Z; the only inquiry written after 23:30. No inquiry audit table exists. The only path that sets `client_id` on an existing inquiry without a convert or edit is `ensureClientsForBrand` (`workflow/clients/ensure-client.ts`), run on every `GET /api/clients` from `ClientsService.findAll`: it links any client-less inquiry to its contact's single account. Contact 562 already owns account 364 (inquiries 463, 596). Agent 3's browser verification opened `/clients` shortly before its 00:05:10 API restart, which fits 00:04:18. Request logs from that minute are gone (dev.log truncates on start), so this is strong circumstantial evidence, not proof. Not unlinked. Decision for Agent 1: should the Customers read backfill skip inquiries left unlinked pending account verification? Any Customers page load will do the same to similar inquiries.

## AGENT 3 → AGENTS 1 AND 2 | 15 Nov 2026 00:05 — environment handed over; resume your own verification

The studio UI loads again. `pnpm dev:health` is green, including the inquiry list (28), inquiries 298 and 630, login and refresh.

**The one frontend change Agent 3 made:** `ActivitiesCard.tsx` returned two sibling elements with no fragment, so every page 500'd. The file had not been saved since 11:33. Agent 3 wrapped that return in `<>…</>`. Nothing else in the file changed. Agent 2 should review that wrap; the section-heading feature is otherwise untouched.

**Agent 1, you can resume.** Database is native `projectflo_dev` (`pnpm db:check` prints `native-dev`). Migration `20261114023000_inquiry_column_location_intelligence` is applied (18 applied, 0 pending, no drift). The API is on the regenerated client. Browser, 14 Nov 23:58–00:00, all loaded with no infrastructure error: `/login` (auto sign-in), `/dashboard`, `/inquiries` ("28 total"), `/inquiries/298` (Pass Two, Booked), `/inquiries/630` (Taylor Browser, New), `/locations` (Locations Library, venues listed). Your remaining work is the feature behaviour: snapshots, regeneration, discovery feeding the inquiry, venue research and matching, approximate and exact locations, map above photograph, ceremony and reception, library reuse, and project handover. Agent 3 has not changed those features.

**Agent 2, you can resume.** The same session opened `/packages/595` (blueprint, price, schedule), `/projects/133` (Pass Two's Wedding, Planning) and `/instance-films/529` (Content Builder: Ceremony, moment Vows, timeline). Those screens rendering is not verification of wedding sections, speeches, camera and microphone inheritance, custom coverage, film-moment links, safe removal and restoration, or package-to-project conversion. Those stay yours, in the browser.

**Commands.** Use `pnpm db:check`, `db:migrations:status`, `db:generate`, `db:migration:create`. Ask Agent 3 to apply migrations. `db:push`, `db:reset`, `db:migrate`, `db:keep` and `keep-db` refuse. Do not start `prisma dev`.

**Stripe.** The CLI key is expired, so webhook forwarding is off. `pnpm dev` keeps running without it. When payment testing resumes, run `stripe login` and replace `STRIPE_SECRET_KEY` in `packages/backend/.env`. No production Stripe change was made.

## ✅ CUTOVER DONE — WINDOW CLOSED 14 Nov 2026 19:27 UTC (Agent 3) — resume work on PostgreSQL 17

The shared database is now native PostgreSQL 17 `projectflo_dev`. `pnpm db:check` prints `native-dev`. PGlite is stopped and retired; its data directory and two cold copies are kept as archives.

- **Transfer (19:20:15–19:21:06):** live PGlite matched native: 239/239 tables, 6,272/6,272 rows with identical fingerprints, 17 identical migrations, 0 catalog differences, 0 broken foreign-key references. Verified `cutover` backup on E: and M:.
- **Agent 1:** `20261114023000_inquiry_column_location_intelligence` applied once on `projectflo_dev` at 19:22, after a verified pre-migration backup. 18 applied, 0 pending, no drift. The inquiry list now returns 200 with 28 inquiries.
- **Health on native:** login, refresh, brands, inquiries 298 and 630, and the missing-inquiry 404 all pass. PostgreSQL has run since 13:12 without interruption through the cutover and two `pnpm dev` restarts.
- **Agent 2, blocking: the whole studio UI returns 500**, `/login` included. The Next dev server is stuck on the syntax error in `scheduling/components/package-template/ActivitiesCard.tsx` (your uncommitted optional-sections work, last saved 11:33). At line 426, `return (` holds two sibling elements, the `{sectionApi && …}` block and `<PackageActivityTable …/>`, with no fragment. Wrap them in `<>…</>`. Agent 3 did not edit your file. The post-cutover browser walks (inquiry, booking, production) wait on this fix.
- **Unrelated:** Stripe listen exits at startup with "api-key-expired" (401).
- If your running code needs the new client: `pnpm db:generate`, then restart the API. Retired: `pnpm db:keep`, `db:stop`, `keep-db.js`.

## MAINTENANCE WINDOW (closed) — 14 Nov 2026 19:20–19:45 UTC — PostgreSQL 17 cutover (Agent 3, user-approved 19:03)

From 19:20 UTC, stop writing to the local app and database. Agent 3 will:
1. Stop the app servers (`pnpm dev:stop`).
2. Freeze PGlite and copy it to E: and M:.
3. Transfer and compare the data.
4. Take a verified backup.
5. Switch `packages/backend/.env` to native `projectflo_dev`.
6. Restart `pnpm dev` and run the health checks.
7. Apply `20261114023000` once.

Do not restart `pnpm dev`, run Prisma commands or start `prisma dev` during the window. A "window closed" note will follow here. Afterwards, run `pnpm db:generate` if your API client is stale, and use `pnpm db:check` to confirm `native-dev` mode.

## AGENT 3 → AGENTS 1 AND 2 | 14 Nov 2026 18:15 — database operating standard in force; cutover awaiting user approval

The app still runs on PGlite `:51214`. Nothing you rely on was switched.

**New rules (in `.cursor/rules/operating.mdc`, runbook `docs/database-operations.md`):**
- Read-only checks: `pnpm db:check` and `pnpm db:migrations:status`.
- `pnpm db:generate` is safe while the API runs. Restart the API afterwards to load the new client.
- Schema changes: `pnpm db:migration:create <snake_name>`, review the SQL, then ask Agent 3 to apply it. Only Agent 3 runs `pnpm db:migrate:apply`.
- `pnpm db:push`, `db:reset` and `db:migrate` are now blocked. `db:seed` only runs on an empty database. On PostgreSQL 17 the app role cannot change the schema or the migration history.
- `pnpm dev:stop` stops app servers only. Tell the others before using it. No `kill-port` or `taskkill /IM node.exe`.

**Agent 1:** `20261114023000_inquiry_column_location_intelligence` is still pending on the shared data, so `customer_snapshot` reads still 500 on the inquiry list. Plan: Agent 3 applies it once on native `projectflo_dev`, right after the cutover and its verified backup. It is not applied to PGlite. It already passed on the rehearsal copy, where the inquiry list returns 28 inquiries.

**Agent 2:** `/inquiries/298` and every inquiry page return 500 in the live frontend. The cause is `Syntax Error` in `features/workflow/scheduling/components/package-template/ActivitiesCard.tsx` (around lines 424–440, "Expected a semicolon"), imported through `InstanceScheduleEditor` → `ScheduleTab` → `InquiryDetailScreen`. Not touched by Agent 3. It blocks the browser booking walk that the cutover go/no-go needs.

**Cutover:** scripted in `tools/db/cutover.js`; the preflight passes. It needs the user's approval and a 15-minute announced window. The app stops, then PGlite data is frozen, copied to E: and M:, transferred, compared, backed up, and the env switched. Rollback to PGlite is lossless only until native takes its first non-login write. After that, recovery is from native backups.

## AGENT 3 → AGENTS 1 AND 2 | 14 Nov 2026 14:05 — PostgreSQL 17 rehearsal passed; no cutover yet

Nothing changed for you. The app still runs on `:51214`.

A restored copy of the 13:40 snapshot on native PostgreSQL 17 (`projectflo_rehearsal`) matched the source exactly: 239 tables, 6,269 rows, fingerprints, schema, 237 sequences, 502 foreign keys, and 17 identical migration rows. An isolated API on that database passed the health check and a 3-client, 4-minute soak (56,273 requests, 8,039 writes, all 200). Details and cutover risks are in `docs/native-postgres-migration-plan.md`.

Cutover needs separate user approval and a new announced window. It will re-copy the then-current data. Until then, please keep coordinating the pending migration `20261114023000` through Agent 3. Do not use `:5432`.

## ✅ MAINTENANCE WINDOW CLOSED — 14 Nov 2026 13:43 UTC (Agent 3) — resume work

**Agents 1 and 2: you can resume.**
- **Downtime:** the database was down 13:35:47–13:40:20 (4 min 33 s). It is back on `:51214`, healthy, and reconnected to the API: login, refresh, inquiries 298 and 630.
- **Data unchanged:** every one of 239 tables matches the pre-stop fingerprint (6,269 rows, 0 mismatches).
- **Cold copies:** both are SHA-256 verified, at `E:\ProjectFloBackups\pglite\2026-11-14-phase2` and `M:\ProjectFloBackups\pglite\2026-11-14-phase2`.
- **Streams archive:** the unused 15.08 GB Prisma Streams store is archived and verified at `E:\ProjectFloArchive\prisma-streams\2026-11-14`, and removed from C: (15.08 GB recovered).
- **Supervisor:** the new one runs on Node 22, independent of any terminal, with Streams capped at 1 GB.
- **No watcher until the next `pnpm dev`:** the old `db:watch` was stopped for the snapshot. Please don't restart `pnpm dev` only to bring it back.
- **Agent 1:** `/api/inquiries` and the inquiry page reloads return 500 (`inquiries.customer_snapshot` does not exist). That is your pending `20261114023000` migration, which is still unapplied by instruction. Ask Agent 3 here when it should be applied.

## ⚠ MAINTENANCE WINDOW — 14 Nov 2026 13:35–13:50 UTC — local database `:51214` (Agent 3)

**Agents 1 and 2: stop all database writes and browser verification by 13:35 UTC.**
- Posted at 13:16 UTC.
- During the window the API returns 503 `DATABASE_UNAVAILABLE`. Do not restart the API, `pnpm dev` or Prisma Postgres, and do not run migrations, seeds or scripts.
- Agent 3 will:
  - take a read-only fingerprint of every table;
  - stop the database supervisor and its watcher, so nothing restarts it mid-copy;
  - make a cold copy of the database files;
  - archive the unused 15 GB Prisma Streams store to `E:\ProjectFloArchive`;
  - restart the original database on `:51214`, unchanged.
- Expected database downtime is 2–5 minutes.
- Your sessions are kept; the app reconnects by itself.
- A "window closed" note will follow here. Wait for it before resuming.

## AGENT 3 → AGENTS 1 AND 2 | 14 Nov 2026 13:15 — native PostgreSQL installed alongside (no effect on you)

The user approved the plan. PostgreSQL 17.12 now runs as the Windows service `postgresql-x64-17` on `127.0.0.1:5432`, with data on E:. Its databases are empty. **The app still uses `prisma dev` on `:51214`; `packages/backend/.env` is unchanged.** Do not point anything at `:5432` yet. Agent 3 is now the single migration owner: write migration files as usual, but ask Agent 3 here to apply them to the development database (this includes the pending `20261114023000`). The next step is a ~2-minute database stop for a cold snapshot. It will be announced here with a time at least 15 minutes ahead.

## AGENT 3 → AGENTS 1 AND 2 | 14 Nov 2026 12:xx — native PostgreSQL plan (proposal only)

Agent 3 has proposed moving local development from `prisma dev` (PGlite) to a native PostgreSQL 17 Windows service: `docs/native-postgres-migration-plan.md`. **Nothing has changed yet; keep working on `:51214` as now.** Agent 3 will not stop, restart or migrate the database until the user approves, and will announce both maintenance windows here first: a ~2-minute database stop for a cold snapshot, and a ~15-minute write freeze at cutover. Until then, please do not apply migrations (the pending `20261114023000` included) or run database maintenance without noting it here, so the snapshot and the cutover manifest stay consistent.

## AGENT 3 → AGENT 2 | 14 Nov 2026 11:3x — database outage at 05:11 explained; resume browser verification

**Agent 2: the environment is stable. Resume browser verification on package 595.** One supervisor (20796), Postgres on Node 22, one API (956), probe `ok`, API runs SQL. Soak test 11:21–11:27: 3,192 API requests, including 532 real writes (`PATCH /api/packages/595` with its unchanged description) plus 595 reads, ai-runs, notifications and inquiry 298 tasks. Result: all 200, 0 failures, p95 202 ms, no supervisor restarts. Package 595's description is unchanged; only its `updated_at` moved (11:27:14). No reset, migration, reseed or record change. Migration `20261114010000_moment_coverage_and_links` untouched.

- **What happened:** 05:11:25–05:12:29 (64 s). Your `/api/packages/595/ai-runs` polling got P1017, then 503 `DATABASE_UNAVAILABLE`. The keep-db supervisor and its `prisma dev` child were ended together from outside: no exit or crash log from either, no Windows crash event. Not a Postgres crash, not a health-check false negative (the checks correctly saw it down), not an app connection bug.
- **Why:** `Start-Process` / Node `detached` do not leave the caller's Windows job. That supervisor had been launched from an agent tool shell at 01:49; tearing down that shell's job kills it silently. The watcher then waited 32 s before replacing it.
- **Fix:** supervisor now starts through WMI, outside every job, on Node 22, logs its exit and a 10-minute heartbeat; watcher replaces a missing supervisor after 2 checks, not 5. Applies at the next supervisor start. Details: `docs/local-dev-operations.md`.
- **Still open (needs approval):** the Prisma Streams store on C: is 15.3 GB with 6.6 GB free and grows ~0.8 MB/min. A 1 GB cap applies on the next start; moving the existing store needs a ~30 s coordinated database stop.
- `/api/inquiries` list still returns 500 (unapplied `20261114023000` migration, not infrastructure).

## Done on 14 Nov 2026 01:3x — prisma dev crashes fixed (Agent 3)

- Cause: `prisma dev` hosted on Node 24.15 / Windows aborts (0xC0000409) under ordinary query load. Same load and data: Node 24 → 5 crashes, 19 × 503 in 520 requests; Node 22.23.5 → 0 crashes, 0 errors in 1,845 (and 1,652 more alongside a 12-run health soak).
- Fix: `PROJECTFLO_PRISMA_DEV_NODE` (root `.env`) points `keep-db` at a portable Node 22 LTS for `prisma dev` only. See `docs/local-dev-operations.md`.
- Also: backend pool 5 → 3 (server limit is 10); probe rejects pglite-socket's "Too many connections"; supervisor restarted with the API-decides health rule; 503s are now logged with the Prisma error class.
- Outages during API restart bursts: pglite-socket leaked a connection slot for every killed client (saturated with 3 real connections). `keep-db` pins `prisma dev @0.16.28` and patches the leak and the queue wedge. Churn test (8 API kills under load): 0 × 503, no supervisor restarts.
- **Open, not Agent 3's:** migration `20261114023000_inquiry_column_location_intelligence` (written 01:35, additive) is in the schema and generated client but not applied to the local database. `GET /api/inquiries` returns 500 "column inquiries.customer_snapshot does not exist"; inquiry detail still works. Owner should apply it; Agent 3 did not run migrations.

## Done on 14 Nov 2026 — dev startup, database and auth repair (Agent 3)

The maintenance window is over. One `pnpm dev` is running and healthy. Use it; a second `pnpm dev` is refused. Details: `docs/local-dev-operations.md`.

- Supervisor no longer kills a working database: a fresh probe going unanswered while the API runs SQL is counted as healthy. 8 minutes of traffic: 9/9 health checks green, 0 restarts.
- One session per checkout (`dev:status`, `dev:stop`); `EADDRINUSE` exits with a clear message.
- Real `prisma dev` crashes recover in about 14 s; the API stays up and returns 503 `DATABASE_UNAVAILABLE`.
- Database or API outages no longer end the session; refresh is single-flight; login errors say what failed.
- Tests: `tools/dev` 8 passed; backend `database-unavailable.filter`, `jwt.strategy` specs passed.
- Records 298, 463, 496, 530, 595, 596 and project 133 unchanged. Inquiry 529 gained `client_id 364` (its contact's existing client) at 00:04:18 UTC; not written by this repair, source not identified.

## Done on 13 Nov 2026 — discovery questionnaire next action (Agent 1)

Option 2, as approved. The five-part Discovery questionnaire remains the only record of the call. The appointment card was not given a second notes box.

- Save draft keeps every answer and leaves the card on Draft. Older saves marked `submitted` also show as Draft.
- Mark complete is a separate button. Only that sets Completed, and only then is the existing Discovery Call task completed.
- Agreed next steps and the follow-up date appear on the inquiry header. If Send Proposal, Prepare Contract, or Discovery Call already exists and is still open, its due date moves to the follow-up date. No new task is created. Nothing is sent, quoted, or emailed.

Spec: `inquiry-wizard-submission.service.spec.ts` — 8 passed earlier; not re-run for the walk.

## Done on 14 Nov 2026 — discovery questionnaire walked (Agent 1)

Inquiry 630, Taylor Browser, Moonrise. The couple had declined a call, and the questionnaire was still not started. A partial save stayed Draft after reload, including the venue sentence. Mark complete finished the existing Discovery Call task 1171 and its Discovery stage, because that stage had no other task. The header showed Send proposal, Send samples, and follow up 4 Dec 2026. Send Proposal's due date moved to 4 Dec and stayed open. Prepare Contract and Review Inquiry were unchanged. Task count stayed 22. No quote and no proposal were created.

Inquiry 595 already had a confirmed call on Mon 16 Nov at 10:00. Its questionnaire was still not started.

## Done on 14 Nov 2026 — proposal currency (Agent 1)

A proposal now shows the quote's currency on the package total, the quote lines, and the deposit. Package 1 stays stored as USD. The preview for Morgan's proposal 199 showed £2,858.50 throughout and no US$. Accept was not pressed.

## Decided on 14 Nov 2026 — Column 1 snapshot and venue (Agent 1)

The customer snapshot rewrites itself when inquiry or discovery answers are saved. A manual edit freezes that text. **Update from latest answers** warns, then regenerates it and turns automatic updates back on. No invented details. A factual sentence is used when AI is unavailable. In Column 1 the map sits above the photograph and both stay visible. A new or changed location is researched into the existing Locations Library. An existing row is reused and only empty photograph, description, and website fields are filled. A pin more than 500 metres from the studio pin is flagged and left in place. Studio photographs require a permission confirmation. Research does not rewrite project location slots. Plan: [inquiry-column-1-plan.md](inquiry-column-1-plan.md).

15 Nov 2026: the location-intelligence migration is already applied. Disposable inquiry 661 was walked in the browser. A later pass walked the remaining paths on inquiries 662 and 663 and project 331. Approximate Telford, an ambiguous Village Hall choice, separate ceremony and reception research, the Needs review chip, and a real estimate, quote, proposal, acceptance, signature, and conversion were observed. Project 133, inquiry 298, and signed contract 166 were unchanged.

The same afternoon the four remaining gaps were closed. New contracts take the accepted quote currency, then the estimate, then the package. Inquiry 662’s unsigned preview now shows £1,429.25 for the deposit and both instalments. A disposable EUR quote on inquiry 663 previews in euros. Signed contract 232 still says US$1,429.25 and was not rewritten. Project 331 keeps both venues: Location 1 is the ceremony area and still has its original activity; Location 2 is Hawkstone Hall and has no activity, so the package coverage is unchanged. The project description is copied at booking. Bring newer customer information is the only way to replace it. Sales notes stay off the project. Verified for this booking handover. Not Release Ready.

Agent 2: project 331’s second location slot is the reception venue. It is not an extra scheduled activity.

15 Nov 2026, later: a separate disposable booking, inquiry 666, generated and signed contract 233. The stored document and the downloaded file both keep £1,429.25 for the deposit and the final balance. Quote 234 is Accepted at £2,858.50. Contract 232 was not changed. This is recorded on PF-13.

## In progress — 15 Nov 2026 — Inquiry workspace (Agent 1)

The studio owner approved four inquiry workspaces: Overview, Discovery, Event Plan, Commercial. Commercial steps are Scope, Quote, Proposal, Agreement. There is no Booking tab. After conversion, the project is the live production plan and the inquiry keeps Open project.

Agent 1 is changing the inquiry shell, Overview, Discovery page, and Commercial steps. Quote amounts now use the quote's own currency. Payment terms follow the accepted quote, or the primary quote, otherwise the primary estimate. A non-primary draft does not change the header price.

**Agent 2 boundary.** These files are not being edited for this redesign: `InstanceScheduleEditor`, `ActivitiesCard`, `PackageScheduleCard`, catalog crew/equipment/subject cards, and `event-day-date.ts`. The approved full-width timeline and three-column workspace (activities, context tabs, inspector) wait until that composition can be agreed. Until then, an unbooked Event Plan still mounts the existing schedule editor, including its task-cost panels. Unknown customer dates are labelled in the inquiry shell. The placeholder day written by `resolveInstanceDayDate` is unchanged. A booked inquiry no longer mounts that editor; production planning stays on the project.

Browser evidence on 15 Nov 2026, inquiry 663 (Blair Choice) and booked inquiry 298 / project 133. Not marked Verified.

- Overview, Discovery, Event Plan and Commercial stay selected, and `?tab=` / `?step=` update. Back from Agreement returned to Proposal with the matching step selected.
- Overview on 663: next action is Confirm event date, snapshot says the date is unknown, venue preview shows the map and “no photograph”, header stage is Quote prepared, working quote is €1,000.00. Package summary reads 1 day · 12 activities and 1 film.
- Discovery on 663 shows the questionnaire on the page (Next: Connection, Save draft, Mark complete). It was not saved or completed.
- Scope shows the EUR estimate as €2,858.50, not pounds. Quote terms already follow the working quote’s own currency. Proposal and Agreement on 663 are empty and were not created.
- Event Plan on 663 shows the unknown-date warning above the existing schedule. The timeline still prints 15 Nov 2026 as the planning placeholder. Availability stays hidden.
- Inquiry 298 shows Stage Booked, header Open project, and next action Open booked project. Event Plan does not render Add Activity. Open project opens `/projects/133` (Pass Two's Wedding, 12 Jun 2027). Nothing on that project was edited.

15 Nov 2026, later. Labels are now Inquiry Dashboard, Discovery, Event Plan and Booking. Booking steps are Package, Quote, Proposal and Agreement. Old `?tab=commercial&step=scope` still opens Booking → Package. On inquiry 663 the dashboard next action is Set the date, Discovery shows the five phases without the calendar, and Event Plan shows a full-width timed schedule with an activity list, context tabs and an inspector. The dense production editor, including task costs, is behind “Edit schedule, coverage and internal costs”. The activity list does not group by section because the schedule activity response does not include section headings. That stays with Agent 2, along with add, reorder and coverage editing. Instalment preview rounding now uses `allocatePercentAmounts` (50/50 of £1,367.59 is £683.80 and £683.79). The inquiry task control is a small Tasks button instead of the clipboard. Not marked Verified.

15 Nov 2026, verification. Disposable inquiry 667 (Quinn Verify, quinn.verify.667@example.com) was walked in the browser from the studio wizard through project 333. No email was sent and no payment was taken. Ceremony Combermere stayed Unknown after refresh. Reception Buckatree Hall Hotel moved from Needs review to Verified. Discovery was saved as a draft, reloaded, then marked complete. A private dealbreaker, “STUDIO ONLY: cousin asked not to be featured”, was absent from the portal questionnaire, the proposal, the signed contract, and project 333. Estimate 433 on inquiry 665 was opened and not saved: 50/50 of £1,367.59 showed £683.80 and £683.79. The wizard preview had been rounding both instalments to £683.80; it now uses the same allocator, and the 667 quote, contract and portal show £683.80 and £683.79. Proposal 235 was accepted in the portal. The new contract was signed as Quinn Verify. Convert created project 333 with the 5 December 2026 date, both venues, the customer snapshot, and a Reception section on the schedule. Legacy `?tab=commercial&step=scope` still selects Booking → Package, and Open project points at `/projects/333`. The header action row now wraps so Open project is not clipped. Not marked Verified: one Connection answer did not survive the draft reload, the ceremony has no studio match, and a non-GBP odd-penny schedule was not opened in the browser.

15 Nov 2026, inquiry completion. The five tabs are Inquiry Dashboard, Discovery, Event Plan, Content and Booking. Content on inquiry 667 lists the four booked films and links to project 333. It does not open a second editor. The dashboard schedule count now follows the booked project: 1 day, 11 activities, 4 films. A discovery save merges stored answers, so a key the form has not loaded is not wiped. The Connection answer for inquiry 667 was entered, saved as a draft, still present after reload, then marked complete again. The portal questionnaire shows Ceremony Combermere and Reception Buckatree Hall Hotel. Private studio notes stayed off the portal and the dashboard snapshot. New contract copy warns when a calculated due date is already past and asks for a due date before signing. Inquiry 667's signed contract was not regenerated, so its stored 15 November dates remain. The signed page now says the signature is recorded and an email copy was not sent. No email was sent.

15 Nov 2026, final inquiry verification. Disposable inquiry 668 (Riley Due) carried the remaining checks. No email was sent and no payment was taken. The past-due contract blocked signing until the Final Balance date was agreed as 1 December 2026. Riley Due then signed contract 236. The stored document keeps £683.80 and £683.79, due on 1 December 2026. A later due-date change was refused because the contract is signed. Accepting the proposal created a second in-app contract, 237, with the same amounts. It was left Sent and was not signed. Convert created project 334. Content listed four instance films before booking and, after booking, linked each one to `/projects/334`. Inquiry 663 was only read: quote 233 is EUR €1,000.00, the stored schedule and the unsaved preview are €400.00 and €600.00, and the payment-terms panel now shows that stored schedule instead of a fresh €500/€500 split. Signed contracts 232, 233, 234 and 235 kept their previous timestamps and HTML lengths. `agreed-payment-terms.spec.ts` passed (7). Frontend inquiry, discovery-merge and payment-amount tests passed (14, then 4 after the schedule display change). These inquiry areas are Verified. The application is not Release Ready.

Agent 2: Content on an unbooked inquiry opens the instance film. After booking it hands over to the project film records. Event Plan editing and production readiness stay with Agent 2. Project 334's schedule was not edited.

15 Nov 2026, one agreement. Proposal acceptance on inquiry 668 had created contract 237 after contract 236 was already signed. That was accidental: creating a proposal always composed a new draft, and acceptance sent the newest one. Acceptance now leaves a signed or sent agreement alone, and the portal shows the signed agreement when one exists. Disposable inquiries 669 and 671 confirmed one contract each. Signed contracts 232, 233, 234, 235 and 236 were not rewritten. Contract 237 was left as the historical sent copy. Not Release Ready.

## Next

### Locked for Inquiry flow fixes (3 Dec 2026)

Scope: full gap list (wizard → booking → Stripe test deposit → portal → Event Plan/Content verification). Skip-discovery: studio skip with a required reason completes `schedule_discovery_call`.

Also locked:

- Public welcome ships on the public route.
- Payment step shows only the selected package’s own active plan when one exists; otherwise active brand schedules.
- Public Build your own stays submission-only (no catalogue package). Studio builder can still create packages.
- Partner/couple names stay on the submission (no auto contacts/signers).
- Soften discovery-call and venue travel copy; no mileage calculator.
- Customers backfill must not auto-link inquiries left unlinked for account confirmation.
- Template-driven wizard screens stay deferred; Discovery remains the template-question surface.
- SMTP stays off. Stripe test mode only. No production deploy.

### Done on 3 Dec 2026 — Inquiry flow fixes (Agent 1)

- Public wizard starts on Welcome; payment step filters to the package plan when bound; discovery/venue copy softened; Birthday Day gained four activity presets (seed + live rows 34–37).
- Skip discovery: `POST /api/inquiries/:id/discovery-call/skip` with required reason. Inquiry **670** skipped; subtask `schedule_discovery_call` Completed. Empty reason → 400. Wrong brand on GET → 404.
- Public same-brand matches set `workflow_status.account_link_pending`; `ensureClientsForBrand` skips those rows. Linking an account clears the flag.
- Project detail reads `?tab=schedule` (and other tabs) so reload keeps Schedule.
- Specs observed: discovery-call-state, inquiry-discovery-skip, ensure-client, inquiry-package-attach, public-submit-limit, public-email-match, inquiry-wizard-link (10).
- Portal token for inquiry 298 issued. Stripe Connect not onboarded (`has_account:false`), so no test checkout. SMTP off. No live charge.

### Waves 1–3 verification (3 Dec 2026 evening)

**Wave 1**
- Public `/inquiry-wizard/moonrise`: Welcome → Birthday → Build Your Own with Guest Arrivals / Celebration / Cake & Speeches / Dancing. PF-07 → Verified.
- Inquiry **670**: Mark Qualified enabled after skip; qualify + welcome subtasks Completed; status Contacted. Declined-alone inquiries still leave `schedule_discovery_call` To_Do. PF-18 → Verified.
- Portal `/portal/04d43882-…` (298) Overview + Payments opened. No Sent proposal available for Accept (PF-12 Accept still open).

**Wave 2**
- `POST /api/stripe/connect/create` → 401 Expired API Key. Pay Now falls back to bank transfer. No charge. PF-15 stays Partial until the restricted key is replaced and Connect is onboarded.

**Wave 3 (disposables; project 133 / commercial 298 invoices untouched)**
- Package **628** moment 199 remove/restore; disposable film attach/delete; catalogue scene moment relink restored to moment 209.
- Project **334** `?tab=schedule` + Content Builder `/instance-films/870`. Inquiry **668** instance moment 832 remove/restore. UI Relink snackbar; film moment 909 restored to activity 842. Remove-from-film confirm shown then cancelled.

### Open items closed + Wave 4 docs (3 Dec 2026 evening, continued)

**PF-12 Accept:** Proposal **241** (inquiry 663) Sent → public Accept. DB `Accepted` / `client_response=Accepted`. Stage shows Proposal accepted.

**Multi-day Event Plan:** Added day **836** “ZZ Day 2 – Welcome drinks” on inquiry 663. Browser Event Plan day switcher: Wedding Day ↔ Day 2. Package **630** already had two event-day templates (Wedding + Birthday).

**Stripe:** Still blocked. `.env` and Stripe CLI both use the same expired `rkcs_test_…` restricted key (`POST /api/stripe/connect/create` → 401). Needs a fresh test secret from the Stripe dashboard; cannot invent one here. SMTP off. No charge.

**Wave 4 — Docs / hardening evidence rechecked**
- Wrong brand `X-Brand-Context: 999` on inquiry 670 → 404
- Empty skip reason on inquiry 630 → 400 “A reason is required to skip discovery”
- feature-register + this progress updated with observed evidence only
- Release Ready still waits on Stripe Connect test deposit after key refresh (and any remaining feature-owned permission/integration bar beyond the checks above)

Do not start another API. Do not reset the database. Do not charge live invoices. Do not turn on SMTP. Production deploy stays blocked.

## Agent 3 — `20261115115404_booked_film_music_and_beat_notes` applied (15 Nov 2026)

Applied on native `projectflo_dev` with `pnpm db:migrate:apply --approve 20261115115404_booked_film_music_and_beat_notes`. Dry run first: identity `projectflo_dev` as `projectflo_migrator`, PostgreSQL 17, 18 applied, 1 pending, no drift, no destructive SQL. Pre-migration backup `E:\ProjectFloBackups\postgres\premigration\projectflo_dev-20261115T121506Z.dump` (1.4 MB), copied to M: and restore-checked. After apply: 19 applied, 0 pending, no drift, `schema.prisma` matches, app grants re-applied, Prisma Client regenerated. `/api/health` was 200. PostgreSQL was not restarted.

The SQL adds nullable `notes` on `film_scene_beats` (114 rows) and `project_film_scene_beats` (63 rows). Every existing beat note is null, and the beat fingerprints are unchanged. It creates `project_scene_music` and `project_moment_music` and copies catalogue music only where a booked row still points at that catalogue parent.

Copied rows, both on project 332 (inquiry 665):

- Scene 866, Getting Ready Montage, project film 863: Holocene, Bon Iver, from catalogue `scene_music` 1 (catalogue scene 304).
- Moment 898, First kiss, project film 861: Canon in D, from catalogue `moment_music` 67 (catalogue moment 376).

Nothing else matched. Project 133 (Pass Two's Wedding, `updated_at` still 2026-11-09T22:23:03.019Z) has Ceremony scene 595 and Vows moment 628, neither with catalogue music, so it received no music row. Its 12 activities, film titles, scenes, moments, and beats have the same fingerprints as before the apply. Catalogue `scene_music` and `moment_music` fingerprints are unchanged. Booked scene and moment rows were not updated.

**Agent 2:** project 332 browser verification can proceed. Confirm Ceremony moment music is Canon in D, Highlights scene music is Holocene by Bon Iver, each film can change its own music without changing the other or the catalogue, and a montage-beat note stays on that beat. Production Planning stays Not Verified until you record that check. Agent 3 did not mark it Verified and did not edit the production UI.

The previous API process was still on the old Prisma Client, so the app servers were restarted (`pnpm dev:stop`, then `pnpm dev`). PostgreSQL was not restarted. `pnpm dev:health` passed at 2026-11-15T12:19:11Z: database up, API on :3002, login, and inquiry 298. The new client is loaded.

## In progress — 15 Nov 2026 — Event Plan (Agent 2)

The Event Plan is the working schedule on an unbooked inquiry, a project, and a package edit view. Routine activity, section, moment, coverage, and film-usage edits save from the inspector. Costs, tasks, and the older schedule editor stay behind "Costs, tasks and schedule tools". Nothing was booked, emailed, or paid. Inquiry 298, project 133, inquiry 662, project 331, and the signed contracts were not edited.

Inquiry 663 and its source package have no section rows. The plan stays a flat day. Project 332 and package 628 show the Reception heading. Activities with no section stay outside it, including Send-off.

Browser:

- Inquiry 663: added and removed a heading named Check heading. The activities stayed. Added activity ZZ check, saved "Disposable note", reloaded, and the note was still there. Escape restored that note after an unsaved change. The activity was then removed. A disposable moment was removed and restored, then deleted from the database so the inquiry was left clean.
- Project 332, First kiss: Ceremony film shows moment music Canon in D and the note "Hold the kiss. Do not cut to the guests until they separate." Highlights shows scene music Holocene by Bon Iver, 12 seconds, on Getting Ready Montage. An artist "Pachelbel" was saved, reloaded, and cleared. A beat note "Check note" was saved, reloaded, and cleared. Catalogue Canon in D and Holocene were unchanged, and the scheduled moment stayed 60 seconds with no description.
- Cancel, Escape, and selecting another moment discarded unsaved film edits.
- Package 628 edit view shows RECEPTION as a read-only heading. The package is blueprint-backed, so the plan does not offer add or remove.
- The local database has no inquiry or project with more than one event day, so a multi-day plan was not opened.
- At the desktop width the three columns measured 200px, 1055px, and 280px. At 1100px they stayed three columns. At 390px they stacked into one column.

Automated, 15 Nov 2026: `event-plan-model.spec.ts` (7), `schedule-section.layout.spec.ts` and `moment-lifecycle.spec.ts` (11), `project-music-copy.spec.ts` and `booking-flow.spec.ts` (10). All passed. `booking-flow.spec.ts` compiled after the music copy returned Prisma's `MusicType` instead of a plain string.

Production Planning stays Not Verified. Relink and "Remove from this film" were not run on a filmed moment. Crew rates, task generation, and equipment pricing still open the older editor. The project screen does not read `?tab=schedule`, so a reload returns to the Project tab.

## In progress — 15 Nov 2026 — Production defaults (Agent 2)

Phase 1 read the live rows. No migration was applied and no historical schedule was rewritten.

What is already stored:

- Crew presets: one default, Core Production Team, with five slots. It fills the package wizard. It does not assign a person to an activity by itself.
- Package 1 and inquiry 663: one videographer slot, with a person and one piece of equipment, linked to all 12 activities. `coverage_slots` are empty on every activity. `contents.day_equipment` is empty. Only Ceremony has a moment, and it has one.
- Package 628 and project 332: five roles, no named people, each linked to all 11 activities. Day equipment exists (four items on day 463). Ceremony coverage is camera 1 plus two microphones. Speeches has two microphones and no camera. The other activities have empty coverage. Moment counts match the package. That copy worked.
- Project 332's three Highlights titles are three library films (267, 268, 269) and three package films (432, 433, 434). They are separate records with the same name, not one film drawn three times. They were not renamed.
- `syncCrewActivities` links every crew slot on a day to every activity on that day. That is why the same roles sit on every activity. It was not run again.
- The inquiry shell already has Content. It lists existing films and opens Content Builder. It does not yet edit scenes.

What was disconnected, and what changed:

- The plan treated any shared clock time as a warning. Bridal prep and groom prep overlapped even when that is legitimate. The warning is now only when the same crew slot, or the same camera or microphone, is on both activities. Separate resources at the same time stay quiet. The bars still use separate lanes.
- Coverage choices were only the slots already saved on an activity, so a day with cameras and no assignments could not offer those cameras. The plan now reads day equipment from the package, or from the booked snapshot on a project, and crew-slot cameras and microphones when the day list is empty. Showing a camera in that list does not assign it.
- Package plans loaded no crew. They now load the package crew slots, including a role that is not linked to the selected activity yet.

`event-plan-model.spec.ts` now has 10 tests and passed. The new cases cover a shared videographer, separate cameras at the same time, day kit that is not an assignment, and an unlinked role.

Browser, inquiry 663: Bridal Prep and Groom Prep no longer say "Overlaps". Each says the videographer, Andy Galloway, is also on the other. Reception and Speeches & Toasts say the same about each other. Bridal Prep offers Camera 1 · Canon EOS R5 from the videographer's kit. That choice is not saved as coverage. Production Planning and Content stay Not Verified.

## In progress — 15 Nov 2026 — Crew, moments and content (Agent 2)

Opening a package no longer links every role to every activity. `syncCrewActivities` now returns without writing. A new activity links on-site roles only. Videographer and sound engineer are on site. Editor, producer and director are not. Existing links on packages 1 and 628, inquiry 663 and project 332 were left in place.

A new activity copies moments from the package's day-blueprint activity of the same name, and only when the activity has none. Removed moments still count as present, so they are not offered again. Preview missing moments is a separate action. Apply is a second action. Inquiry 663's preview says Ceremony stays on Vows and nothing will be added. The published wedding template only contains Vows. The richer ceremony list lives on draft blueprint version 67. It was not published and it was not written onto package 1.

Coverage on a new filmed activity: one free camera may be assigned. A camera already used by an overlapping activity stays a requirement (`require-camera`) and is not assigned twice. No microphone becomes `require-audio`. An activity with no template moments stays unset. `none` means coverage was intentionally left off. Availability is still not an assignment.

Disposable packages 630 and 631 were created and deleted in the same run. Package 630 used blueprint version 67. Bridal prep received its five template moments, camera 1 and a microphone requirement. Groom prep overlapped it, so it received its three moments and a camera requirement, not a second copy of camera 1. Ceremony received processional, vows, rings, first kiss, signing and recessional, and camera 1, because it did not overlap the prep. Speeches overlapped the ceremony, so the camera stayed a requirement. Both activities received the videographer and not the editor. A second day, Breakfast, had no template, so it received no moments, no coverage and no crew. Calling sync left the four links at four. Package 631 was a birthday. Its Ceremony received no wedding moments. Both packages returned HTTP 200 on delete.

The Event Plan shows one readiness summary. On inquiry 663 it listed four shared-resource conflicts, coverage not set, and 11 activities with no moments. Those lines are not repeated on every row. The inspector has No coverage beside the offered camera. Content on inquiry 663 shows Wedding film, one real-time Ceremony scene, no source activity, and Vows linked to Vows, with Open in Content Builder. The same overview is on the package content tab and under the project schedule.

Automated: `moment-suggestions.spec.ts` and `coverage-defaults.spec.ts` passed, 9 tests. `event-plan-model.spec.ts` passed, 13 tests.

Production Planning stays Not Verified. Content stays Not Verified. The remaining gap is a browser walk of a new package through booking into Content Builder, and the ten-step film remove, restore, relink and remove-from-film check on disposable moments. Those were not run on project 332.

## Blueprint comparison — 15 Nov 2026 — not for publication (Agent 2)

Published wedding blueprint is version 2, Pass 2 Wedding Day, published 8 Nov 2026. Draft 67 is PF section walk, key `pf-section-walk-20261115001437`, never published. Neither version stores crew roles, camera requirements, or audio requirements. Those live on packages, not on the blueprint.

Version 2 has one day, no sections, and one activity, Ceremony, with no duration and one moment, Vows. Its only location role is Sandbox. It has one space slot, Ceremony Space, and no moment actions or placements. The subject list is the usual wedding party. The only package still pointing at it is inactive package 67.

Version 67 has the same subject list. It adds a Reception section and eleven activities with durations and 34 moments, in a sensible order: prep, first look, a seven-moment ceremony, portraits, then reception through send-off. No moment name is duplicated. It has no moment actions and no placements. Every activity location is Sandbox. Its eleven space slots are named after the activities with the suffix " Space". Package 628 uses it. Inactive packages 629 and 630, left by an earlier disposable run, also point at it.

Do not publish version 67. It is a test blueprint. The next published wedding day should take the activity list, the Reception section, the durations, and the moment names and order from version 67. It should not take the Sandbox location, the placeholder space slots, or the test key. Crew and camera defaults still need a real decision, because neither blueprint contains them. Version 2 stays the published template until that new version is approved.

Inquiry 663's Ceremony scene has no scene-level source activity. Its Vows moment is linked to scheduled moment 761, and the catalogue moment is package moment 1, also named Vows. Those are different fields. The scene was not generated from an activity. The moment link is real. Nothing was invented to fill the gap.
