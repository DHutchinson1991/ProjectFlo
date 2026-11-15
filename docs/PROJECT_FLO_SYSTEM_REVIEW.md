# Project Flo system review

Saved 12 Nov 2026 from a read-only investigation of the repository documents, Prisma schema, and implementation. No screens were re-opened and no tests were re-run for this document.

This is the cross-system picture for journey-led product review. Current status of a single feature is the [feature register](feature-register.md), read together with the later sections of the [verification log](verification-log.md). Where those disagree with an older page, the later log section is the evidence. Historical findings are kept and labeled.

## Evidence labels

- **Observed** — recorded in `docs/verification-log.md` or `docs/progress.md`.
- **Code** — read from the schema, routes, or services. Not re-executed for this document.
- **Register** — `docs/feature-register.md`.
- **Stale doc** — an older page whose summary sentence was already superseded by a later log section. The old page is kept.

## Product

**Product definition, stated 12 Nov 2026.** Project Flo is an events-videography operating system. Moonrise Films is a wedding brand on that system, and it is the brand the local walk uses. The product is not limited to weddings.

**Code that matches that definition.** `inquiries.event_category` is a freeform string. Convert builds the project name from that category rather than always assuming a wedding (`inquiry-lifecycle.service.ts`). Seeds create Moonrise as the full brand and Layer5 as a thin second brand. The walked booking is a wedding because it is a Moonrise wedding, not because every event in the schema is a wedding.

**What was actually exercised.** One Moonrise wedding: inquiry 298, “Pass Two”, package 67 “Pass 2 Wedding Package”, estimate and quote 166 at £1,151.97, proposal 166 accepted, contract 166 signed, project 133 “Pass Two’s Wedding” on Sat 12 Jun 2027. SMTP was unset. No card was charged. Birthday, corporate, and other event categories exist as data fields. They were not walked.

The root README previously described the whole product as wedding videography. That sentence is corrected. Older feature names such as “wedding-day schedule” refer to the Moonrise booking that was tested.

Nothing is Release Ready. Two features are Verified: customers (PF-16) and the wedding-day schedule (PF-19), both on this booking.

---

## 1. Architecture

pnpm workspace. Next.js 14 App Router on port 3001. NestJS 11 on port 3002. Controllers are mounted at `api/*` with no global prefix. Prisma Postgres. TanStack Query for server state. Brand scope is the `X-Brand-Context` header, set by `packages/frontend/src/shared/api/client/request.ts` together with the bearer token. Local data comes from `pnpm agent:ready`. `docker-compose.yml` is unused.

Backend buckets under `packages/backend/src`:

| Bucket | Owns |
|---|---|
| platform | Auth, users, brands, roles, audit, notifications |
| catalog | Packages, pricing, workflow templates, presets |
| workflow | Inquiries, wizard, clients, projects, crew, equipment, locations, tasks, calendar, proposals |
| content | Films, scenes, moments, schedule, blueprints, planning |
| finance | Estimates, quotes, contracts, invoices, payment schedules, Stripe |
| ai | Gemma (LM Studio), blocking, scene orchestration, ComfyUI. Shared infrastructure, not a product area |

Frontend routes are thin pages in `packages/frontend/src/app`. Feature UI lives in `src/features/<bucket>/<feature>/`. Studio sidebar (`StudioSidebar.tsx`): Dashboard, Inquiries, Customers, Projects, Services, Tasks, Assets (Crew, Locations, Equipment), Settings. Films and Calendar are routes and are not sidebar items. Settings is hidden unless the user can manage the studio.

Scale measured 9 Nov (`docs/application-scale.md`): about 2,096 application files and 280k lines; schema about 233 models and 69 enums; 46 pages; 85 controllers. The booking path is a thin walk through a much larger production system. Content (films, schedule, blueprints) is the largest backend area.

**Implemented and observed on one Moonrise wedding.** The spine above, plus a customer row, a 12-activity wedding day, and two unpaid invoices (£575.99 and £575.98).

**Present in code, not treated as ready.** Stripe test payments, outbound mail, LM Studio planning, ComfyUI shot renders, a fresh public wizard submission, and client-portal payment.

The repository’s older sequence, in `docs/roadmap.md`, finished one Moonrise wedding before films, AI, Stripe, and mail. That sequence is a historical plan. The resume point is journey-led review in `docs/progress.md`: Studio Foundations and Customer Identity, then Initial Inquiry. A mobile app, multi-currency, and a new analytics product are explicitly out of the old plan.

```mermaid
flowchart LR
  subgraph client [Next.js client :3001]
    Routes["app/(studio) and app/(portal)"]
    Features["features: platform, catalog, workflow, content, finance"]
    Query["TanStack Query"]
    Http["shared/api client"]
    Routes --> Features --> Query --> Http
  end

  subgraph api [NestJS API :3002]
    Platform["platform: auth, brands, users"]
    Catalog["catalog: packages, pricing"]
    Workflow["workflow: inquiries, proposals, projects"]
    Content["content: films, schedule, blueprints"]
    Finance["finance: estimates, quotes, contracts, invoices"]
    AI["ai: gemma, comfyui, blocking"]
  end

  Http -->|Authorization + X-Brand-Context| Platform
  Http --> Catalog
  Http --> Workflow
  Http --> Content
  Http --> Finance
  Content -.-> AI

  Platform --> DB[("Prisma Postgres")]
  Catalog --> DB
  Workflow --> DB
  Content --> DB
  Finance --> DB

  Finance -.-> Stripe["Stripe listen in pnpm dev"]
  AI -.-> LM["LM Studio :1234"]
  AI -.-> Comfy["ComfyUI launcher"]
  Platform -.-> Mail["Outbound mail"]
```

Solid lines were implemented. Dashed lines exist in code and were not confirmed by a live call in the verification log. `docs/architecture.md` drew the same split. One earlier break, the wizard calling `/brands/...` without the `api/` prefix, was fixed the same day: those two GETs returned 200. The early verification section that records the 404 is kept as the record of the failure.

---

## 2. Feature capability inventory

Status words: **Functional** means the main client and API path exists. **Partial** means a known business gap. **Verified** means a relevant spec and a realistic walk were both observed.

When this investigation was first read, `docs/status.md` counted Partial 13 and Functional 15, with crew and instance films still Partial. The 12 Nov verification section and the register rows for PF-21 and PF-25 were updated before this document was saved. Current counts on `docs/status.md` are Partial 11, Functional 17, Verified 2, Release Ready 0. The inventory below uses the later status and keeps the earlier finding in the limits column.

### Studio access

| ID | What it does | UI | API | Models | Status and limits |
|---|---|---|---|---|---|
| PF-01 Login | Studio user gets a JWT session | `/login` auto-submits the dev account. Also forgot/reset password and accept-invite | `api/auth` | `UserAccount`, `AuthSession`, `AuthToken`, `contacts` | Functional. Auto-login to Moonrise observed 9 Nov. Auth specs exist and were not re-run that pass |
| PF-02 Brands | One brand per request | Header brand switcher, Moonrise Films | `api/brands` | `brands`, `BrandMember` | Functional. Inquiry 298 reads were scoped with `X-Brand-Context: 1`. Inquiries have no `brand_id`; ownership is `contact.brand_id` (code). Projects do have `brand_id` |
| PF-03 Shell | Product navigation | `StudioSidebar`, `StudioHeader` | — | — | Functional. Eight sidebar items observed |
| PF-04 Home | Open inquiries, proposals, next event, notices | `/dashboard`, `StudioHome` | `api/studio` | reads inquiries, proposals, projects | Functional. Observed summary: next wedding Mary Jackson & Grace Hopper, 12 Dec 2026; 8 open inquiries. Loads with `useEffect`, which breaks the TanStack Query rule for new code. Not a user-facing failure by itself |
| PF-05 Settings | Company, users, roles, portal, proposals, contracts, payments | `/settings`: Profile, Brand, Payment Details, Meetings, Roles, Users, Social Links, Client Portal, Proposals, Contracts | `api/user-accounts`, `api/roles`, `api/brands`, brand settings | `brands`, `brand_settings`, `brand_finance_settings`, `SystemRole`, `permissions`, `UserAccount` | Functional. Screen was not opened in the verification log. Invite send was deliberately not exercised |
| PF-06 Notices and audit | Record changes and show notices | Settings audit panel; home unread count was 0 | `api/notifications`; audit module | `notifications`, `audit_log` | Partial. Modules exist. No spec. No notice was created during the walk |

### Sales spine

| ID | What a person can do | UI | API | Models | Connections and limits |
|---|---|---|---|---|---|
| PF-07 Public wizard | A client answers an intake form that should create an inquiry | `/inquiry-wizard`, `/inquiry-wizard/[token]`, studio preview | `api/inquiry-wizard`, `api/inquiry-wizard/share` | `inquiry_wizard_templates`, `inquiry_wizard_questions`, `inquiry_wizard_submissions` | Partial. Welcome screen “Your film starts here” observed. Brand settings calls were fixed to `/api/brands/...` and returned 200. **A new submission was not run.** Inquiry 298 was not created by that submit |
| PF-08 Command centre | Operator sees the client, date, venue, guests, and deal state | `/inquiries`, `/inquiries/[id]`. Tabs: Inquiry, Discovery, Proposal, Schedule. Deal bar: Package, Estimate, Quote, Proposal, Accepted, Contract | `api/inquiries` | `inquiries` | Functional. 298 is Booked after the later walk. The saved screenshot is earlier: status New, only Package and Estimate ready, venue “Location unknown”. Couple names were later saved as Bride Alex Morgan and Groom Jordan Lee. **No venue was ever stored**, because there is no wizard submission with a venue |
| PF-09 Package on the deal | Selected package drives scope and payment terms | `PackageScopeCard`, `/inquiries/[id]/package` | inquiry package selection | `inquiries.selected_package_id`, `source_package_id`, `package_contents_snapshot` | Functional. Package 67, 50/50 template. Selecting a package copies that default onto an unsigned inquiry (workflow doc). Attach action has no direct spec |
| PF-10 Estimates | Line items and milestones from the package | Inquiry tab estimates card | `api/inquiries/:id/estimates` | `estimates`, `estimate_items`, `estimate_payment_milestones`, `estimate_snapshots` | Functional. Estimate 166 is £1,151.97; milestones £575.99 and £575.98. Specs passed 9 Nov. Early quote line “Tasks” was later refreshed to “Pass 2 Wedding Package” |
| PF-11 Quotes | Quote total matches the estimate | Proposal tab | `api/inquiries/:id/quotes` | `quotes`, `quote_items`, `quote_payment_milestones` | Functional. Quote 166 is primary and matches. Deposit £575.99 |
| PF-12 Proposals | Client-ready proposal; Accept stays saved | Inquiry proposals; public `/proposals/[token]` | `api/inquiries/:id/proposals`, `api/proposals/share` | `proposals`, `proposal_section_views`, `proposal_section_notes` | Functional. Proposal 166 accepted. Greeting “Dear Pass Two,”. `booking-flow.spec.ts` mocks the database. Public page was opened. Send did not deliver mail |
| PF-13 Contracts | Signing sets status Signed | `/sign/[token]` | `api/inquiries/:id/contracts`, `api/signing` | `contracts`, `contract_signers`, `contract_templates`, `contract_clauses` | Functional. Contract 166 Signed by both signers. **Rendered HTML still says a 25% deposit.** A new preview uses £575.99 then £575.98. Signed HTML was left unchanged on purpose |
| PF-17 Projects | Booked event keeps client, date, and package | `/projects`, `/projects/[id]` | `api/projects`, `POST api/inquiries/:id/convert` | `projects` | Functional. Project 133 matches. Convert requires an accepted proposal and a signed contract (code and spec). Spec mocks the database. List UI labels the Booking phase as Planning |

### Money and the client

| ID | Capability | UI | API | Models | Limits |
|---|---|---|---|---|---|
| PF-14 Invoices | Deposit and balance invoices from the milestones | Proposal tab invoices | `api/inquiries/:id/invoices` | `invoices`, `invoice_items`, `payments` | Functional. INV-298-1 £575.99 and INV-298-2 £575.98 stay issued and unpaid. `email_attempted_at` and `email_accepted_at` are null. Accept and convert no longer flip Draft to Sent. An earlier log line called them Sent; the register’s later statement is unpaid and not emailed |
| PF-15 Stripe | Test-mode payment recording | No walked payment UI | `api/stripe` | `payments`, brand `stripe_account_id` | Partial. Listener is started by `pnpm dev`. No webhook was called. No charge was taken |
| PF-29 Portal | Client opens a portal without studio chrome | `/portal`, `/portal/[token]`, payments page | `api/client-portal` | `projects.portal_token` (moved off the inquiry at convert) | Partial. Routes exist. A token was not opened in the log. No portal spec |

### Studio operations

| ID | Capability | UI | API | Models | Limits |
|---|---|---|---|---|---|
| PF-16 Customers | The inquiry contact appears as a customer with their project | `/clients` | `api/clients` | `clients`, `client_users`, `contacts` | **Verified.** `/clients` shows Pass Two, 1 project, “Pass Two’s Wedding”. `ensure-client.spec.ts` passed |
| PF-18 Discovery and calendar | Book, move, and remove a discovery call | Inquiry discovery card; `/calendar` is not in the sidebar | `api/calendar` | `calendar_events`, wizard `DISCOVERY_CALL` submissions | Functional. Call booked Thu 12 Nov 10:00, moved to Fri 13 Nov 11:00, then deleted. Calendar followed. Inquiry stayed Booked. `schedule_discovery_call` returned to To_Do. Specs mock the database |
| PF-19 Wedding-day schedule | Inquiry and project show the same day | Project schedule tab | `api/schedule/projects/:id/instance-event-days` | `ProjectEventDay`, `ProjectActivity` | **Verified** on the Moonrise wedding day. 1 day, 12 activities, Bridal Prep through Send Off, owned by project 133. Speeches & Toasts has no location, matching the inquiry |
| PF-20 Tasks | Booking creates and then archives inquiry-phase tasks | `/tasks`, `/task-library`, `/workflows` | `api/inquiries/:id/tasks`, `api/task-library`, `api/workflows` | `task_library`, `workflow_templates`, `workflow_template_tasks`, `inquiry_tasks`, `project_tasks` | Partial. Inquiry 298’s five open Inquiry-phase tasks are Archived. Booking-phase tasks stay. The global drawer still includes overdue tasks from other seed inquiries (114 overdue was observed). The 12 Nov log also records ceremony coverage tasks and post-production review tasks. The library still has no always-on Production-phase tasks |
| PF-21 Crew and equipment | Name crew and cameras for the event | Inquiry availability; project schedule; `/crew`, `/equipment` | `api/inquiries/:id/crew-availability`, `api/crew`, `api/equipment` | `Crew`, `job_roles`, `equipment`, `ProjectCrewSlot` | Functional as of the 12 Nov log. Earlier the same project showed Andy Galloway as Director and four empty roles. Later: Corri Lee edits; Daniel Hutchinson produces, records sound, and films; Andy stays director because he was already booked that day. Canon EOS R5 remains. `pick-crew-for-role.spec.ts` passed and does not hit the database, so this is not Verified |
| PF-22 Locations | Venue library and floor plans | `/locations` | `api/locations`, floor-plan controllers | `LocationsLibrary`, `LocationSpace`, `FloorPlan` | Partial. Floor-plan geometry specs exist. Inquiry 298 has no venue record. Opening a venue from the inquiry was not walked |

### Catalogue and production

| ID | Capability | UI | API | Models | Limits |
|---|---|---|---|---|---|
| PF-23 Packages | Configure a sellable package | `/packages`, `/packages/new`, `/packages/[id]`, list | `api/packages`, `api/package-templates`, `api/package-sets` | `service_packages`, `PackageEventDay`, `PackageActivity`, `PackageFilm`, `PackageDeliverable`, `PackageCrewSlot` | Functional. 6 packages observed via API. Designer was not opened. The walk used seeded package 67 |
| PF-24 Films | Scenes, moments, and beats on a film template | `/films`, `/films/[id]`, `/films/new` | `api/films` | `Film`, `FilmScene`, `SceneMoment`, `SceneBeat` | Partial. 15 films via API. Not a sidebar item. Scene editing on the booked film was not walked |
| PF-25 Instance films | A booked project gets its own film copy | `/packages/[id]/film/[itemId]`, `/instance-films/[id]`, project schedule deliverables | `api/instance-films` | `ProjectFilm` and the project scene/moment/beat tables | Functional as of the 12 Nov log. Earlier, package 67 and project 133 had no film. The package builder stores a template id and does not create film rows. A Wedding film was then placed on package 67 and project 133: one deliverable, one scene. The other activities are not that scene |
| PF-26 Day blueprints | A package day points at a blueprint version | Package blueprint tab; inquiry pill links to `/packages/:id?mode=edit&tab=blueprint` | `api/day-blueprints` | `DayBlueprint`, `DayBlueprintVersion`, `DayBlueprintDay`, `DayBlueprintActivity` | Partial. Pill “Pass 2 Wedding Day v1” was seen. Many unit specs on disk. Drift against the live package was not re-checked. Package rows are snapshots; runtime must not read the live blueprint (schema comment) |
| PF-27 Subjects, music, coverage | People, tracks, and camera coverage on a film | `/subjects-templates` and film editors | `api/subjects`, `api/music`, `api/coverage` | `SubjectTemplate`, `SubjectRole`, `FilmMusicTrack`, `coverage` | Partial. Ceremony video and audio coverage tasks exist on 12 Jun (12 Nov log). Subjects, music, and the coverage designer were not opened |
| PF-28 AI planning | Fill a day plan when LM Studio is up | `/ai-playground`; package AI runs panel | `api/ai/gemma`, `api/ai/blocking`, package planning controllers | `DayBlueprintAiRun`, `DayBlueprintAiProposal`, `service_packages.planning_status` | Partial. Specs on disk. LM Studio was not called. Optional for the booking walk |
| PF-30 ComfyUI | Render shot previews | Frame-rendering pipeline | `api/content/shot-previews` | `ShotPreview` | Partial. Launcher exists. No render was produced |

---

## 3. Pre-inquiry foundations and how they feed the pipeline

These are the systems an inquiry depends on before a client arrives. The next review pass is Studio Foundations and Customer Identity, then Initial Inquiry. This section is the evidence that pass starts from.

**Stable enough to carry the walked Moonrise wedding:** brand scoping on Moonrise, login, a seeded package with a 50/50 payment template, estimate and quote generation, proposal accept, contract sign, convert, customer row, and schedule handover. “Stable” here means the path exists and was exercised on inquiry 298. It is not Release Ready: permission failures, failed saves, and a second brand were not recorded.

**Studio and brand (code).** `brands` holds identity, address, currency (default USD; Moonrise quotes are in pounds), tax, bank details, Stripe Connect ids, crew payment defaults, inquiry validity days, and cancellation tiers. `brand_settings` is a key/value table (`brand_id`, `key`, `value`). `brand_finance_settings` holds on-site half-day and full-day hour thresholds. `BrandMember` links `Crew` to a brand. Seeds create Moonrise fully and Layer5 as a thin second brand.

**Settings the operator can edit (code, screen not opened in the log).** Profile, Brand, Payment Details, Meetings, Roles, Users, Social Links, Client Portal, Proposals, Contracts. Permissions gate sections: `manage_brand`, `manage_settings`, `manage_users`. Global Admin sees everything.

**Auth (code).** `UserAccount` hangs off `contacts`. JWT access plus `AuthSession` refresh tokens. Invite and reset tokens are `AuthToken`. Roles are `SystemRole` plus `permissions` through `role_permissions`. The sidebar checks `view_studio` and the manage permissions. Mail for invites and password reset is `platform/auth/mail.service.ts`. With `SMTP_HOST` unset, mail is logged and not delivered (observed on proposal send).

**Contacts, customers, organisations.** Pipeline identity is the contact. The wizard submission stores `contact_id` and optional `inquiry_id`. Convert calls `ensureClientForInquiry`, sets `contacts.type` to `Client`, and creates `projects.client_id`. `client_users` can hold a separate client login. **There is no organisation, company, or household table.** `contacts.company_name` is a string. `contacts_type` is `Client_Lead`, `Client`, `Crew`, or `Vendor`. On the Moonrise wedding, a couple is one contact plus a partner name read from wizard responses (`readPartnerFromSubmissions`), plus Bride and Groom subject names on the schedule. That split is why “Pass Two” is the contact label while Alex Morgan and Jordan Lee are subject names. Other event types would use the same contact and client tables. No second shape was found.

**Services and packages (code).** Sellable unit is `service_packages`, brand-scoped, with `contents` JSON, `offer_order`, optional package template, day-blueprint lineage, `workflow_template_id`, and `payment_schedule_template_id`. Structured children are package days, activities, moments, crew slots, films, and deliverables. Brand-level `EventDay` presets are the source for activity types. Inheritance comment in the schema: Film defaults, then package overrides, then project actuals.

**Pricing and payment rules (observed plus code).** `payment_schedule_templates` and `payment_schedule_rules` (`PERCENT` or `FIXED`; triggers such as `AFTER_BOOKING` and `BEFORE_EVENT`). Package 67 uses template 1, “50/50 Split”. The inquiry keeps `preferred_payment_schedule_template_id`. Estimate and quote store their own milestones, so a later template edit does not rewrite a signed booking (workflow doc). Task library prices (`Hourly` or `Fixed`, skill rates, payment brackets) are a second pricing system used for effort and crew cost. The walked quote is a package line, not a sum of task rates.

**Forms (code).** One wizard system, two stages on `inquiry_wizard_templates.stage`:

- `INTAKE` — public form. Submit can create or link an inquiry (`InquiryWizardLinkService`).
- `DISCOVERY_CALL` — studio script. Submission can store `call_notes`, `transcript`, `sentiment`, and `call_duration_seconds`.

Questions have `field_key`, `field_type`, `options`, `condition_json`, `script_hint`, and `visibility`. **`condition_json` is saved by the template service and typed on the client. No evaluator was found in the wizard UI or backend.** Conditional questions are stored, not applied. Intake submit itself is unverified: the welcome screen loaded, and no submission was created.

Discovery UI on the inquiry (feature README): story card, sales card, transcript card. Sentiment is structured JSON the operator records. It is not a Gemma call. The wizard module does not import `GemmaService`.

**Workflows and tasks (code plus observed).** `workflow_templates` select `task_library` rows via `workflow_template_tasks`, with phase, hour override, and assignee role. Packages point at a default workflow. Task triggers include `always`, `per_project`, `per_film`, and others. On convert, open Inquiry-phase tasks are archived and all inquiry tasks gain `project_id`. Booking-phase tasks stay active. The 10 Nov log said the library has no always-on Production-phase tasks. The 12 Nov log then records ceremony coverage tasks and post-production review tasks on project 133, created by wedding sync after crew assignment, not by an always-on production template.

**Proposal, contract, and communication templates.**

- Proposals: section defaults are edited in Settings (`ProposalSettings`) and stored through brand settings. A proposal row holds `content` JSON, `share_token`, status, and section view analytics.
- Contracts: first-class `contract_templates`, `contract_clauses`, and `contract_template_clauses`, with `{{payment.deposit_amount}}` style tokens. The Booking Deposit template was updated. Contract 166’s saved HTML was not regenerated.
- Communications: `communications_log` exists. There is no email-template model in the schema. Outbound mail is the auth mail service. Proposal send was called and did not deliver.

**AI that touches intake.** None was found. Gemma (`api/ai/gemma` chat and models, default `http://localhost:1234/v1`) is used by day-blueprint generation, activity planning, shot direction, and frame prompting. Blocking and ComfyUI sit on the same production path. `/ai-playground` is a studio route. These were not called. Treat them as unverified integrations.

**Foundation maturity**

| Foundation | Maturity |
|---|---|
| Moonrise brand, login, header scope | Exercised. Permission denial and Layer5 isolation were not re-tested |
| Brand business defaults on `brands` and `brand_settings` | Implemented. Settings screens not opened in the log |
| Contact → client promotion | Verified on Pass Two |
| Organisation relationships | Not in the schema |
| Seeded package and 50/50 terms | Exercised on package 67 |
| Wizard intake submit | Unverified. Welcome screen only |
| Conditional questions | Field only. No runtime |
| Discovery call booking | Exercised, then deleted. Questionnaire save depth not fully recorded |
| Workflow task generation | Partial. Inquiry-phase archive observed. Drawer polluted by other seeds. Ceremony coverage appeared only after the 12 Nov crew assignment |
| Proposal and contract templates | Exercised, with the stale 25% signed HTML |
| Intake AI | Not implemented on this path |

---

## 4. Journeys

The walked instance is inquiry 298 → project 133, a Moonrise wedding. The same stages are the events pipeline. Stages the product names and stages the operator actually sees are not the same list.

| Stage | Customer | Operator | Data collected | Where it lives | What is copied or transformed | When it changes | Gap |
|---|---|---|---|---|---|---|---|
| Studio setup | Nothing | Seeds and settings define brand, team, roles, payment templates, contract clauses | Brand profile, settings keys, roles | `brands`, `brand_settings`, `UserAccount`, `SystemRole` | Later documents read these defaults | A template edit does not rewrite signed HTML or agreed milestones | Settings walk not done. Invite mail not sent |
| Service configuration | Sees the package later on the proposal | Builds packages, days, activities, optional films and blueprints | Package name, price contents, days, crew slots, payment template, blueprint version | `service_packages` and package-scope rows; blueprint lineage ids | Inquiry selection snapshots contents and copies the payment template onto an unsigned inquiry | Resync is explicit. Package runtime is not supposed to read the live blueprint | Package 67’s film row was absent until one was added on 12 Nov. The builder still does not create those rows by itself |
| Inquiry | Public wizard, if they submit | Command centre | Contact, date, guests, package, notes, lead source, event category | `contacts`, `inquiries`, `inquiry_wizard_submissions.responses` JSON | Link service creates the inquiry from a submission. 298 did not come from a new submit | Deal bar recomputes from package, estimate, quote, proposal, contract | Venue never arrived. Contact display name and Bride/Groom names are different fields |
| Discovery | No separate customer page was walked | Discovery tab, call card, calendar | Call time, script answers, notes, transcript, sentiment JSON | `calendar_events`; `inquiry_wizard_submissions` where `stage = DISCOVERY_CALL` | Call task can return to To_Do if the event is deleted | Delete removed the Pass Two call. Inquiry stayed Booked | Calendar is off the sidebar. The call was removed, so the booking no longer has one |
| Scoping | Package block on the proposal | Package card and `/inquiries/[id]/package` | Selected package, snapshot JSON, schedule clone | `selected_package_id`, `source_package_id`, `package_contents_snapshot`, inquiry-owned `ProjectEventDay` rows | Schedule is a clone of the package, owned by the inquiry until convert | Schedule sync is a destructive re-clone | Speeches & Toasts has no location |
| Estimate | Totals appear on the proposal | Inquiry tab estimate card | Lines, tax, deposit, milestones | `estimates` and children | Lines come from the package. Milestones come from the copied schedule | Refresh replaced a “Tasks” line with the package line | Two pricing systems (package price and task rates) can diverge if someone regenerates carelessly |
| Quote | Same total | Proposal tab | Primary quote, items, milestones | `quotes` | Copied from the estimate. First quote becomes primary | Kept equal to the estimate after refresh | No single automated test covers the whole walk |
| Proposal | `/proposals/[token]`: story, package, price, Accept | Generate and send | `content` JSON, share token, section dwell time | `proposals`, `proposal_section_views` | Greeting is built from the contact name (“Dear Pass Two,”) | Accept sets status Accepted. Send did not email | Public screenshot on disk is the marketing stats section, taken before accept |
| Contract | `/sign/[token]` | Generate from clause templates | Rendered HTML, signers | `contracts`, `contract_signers` | Clause tokens render milestone amounts for a new preview | Status Signed. HTML is frozen | Signed copy still says 25% |
| Booking | Portal token moves to the project | Convert | Project name, booking date, phase Booking | `projects` | See convert list below | Inquiry status Booked and `archived_at` set. Contact becomes Client | Convert is the only place these records are joined |
| Project | Portal route exists; token was not opened | `/projects/133` | Client, date, package, notes, guest count | `projects` plus transferred schedule | Schedule ownership moves from inquiry to project | Phase stays Booking. List label says Planning | Coverage tasks exist for the ceremony only |
| Production | Nothing delivered | Crew and camera on the project schedule | Director, editor, producer, sound, camera, one Wedding film | `ProjectCrewSlot`, equipment assignments, `ProjectFilm` | Availability reads the project schedule. Wedding sync runs when crew is assigned on a booked project | 10 Nov log: four roles empty and no film. 12 Nov log: three people, five roles, one film, one scene | Other activities are not linked to a crew role the library expects |
| Editing | Nothing | Phase enum includes `Post_Production` | Review tasks on 15 Jun and 17 Jun | `project_tasks`, `inquiry_tasks` | Created with the 12 Nov wedding sync | — | The film scene is not the full activity set. No edit timeline was walked |
| Delivery | Nothing | Phase enum includes `Delivery`. Delivery tasks are present (progress note) | Invoices remain unpaid | `invoices` | Milestones copied earlier | No payment, no email | Stripe and portal pay not exercised |

**Convert copies and rewires (code, `inquiry-lifecycle.service.ts`).** Requires a package, an Accepted proposal, and a Signed contract. Then it:

- Ensures a `clients` row.
- Creates the project with contact, brand, category, date, guest count, notes, package id, contents snapshot, and the inquiry’s portal token.
- Transfers schedule rows to the project, or clones the package if no schedule exists.
- Sets `project_id` on proposals, estimates, quotes, invoices, and contracts. Draft or Sent estimates and quotes become Accepted.
- Archives open Inquiry-phase tasks, links all inquiry tasks to the project, sets the inquiry to Booked, archives it, clears its portal token, and sets the contact type to Client.
- After the transaction, `weddingSync.syncProject` runs.

**Repeated or split facts**

- Person: `contacts` name, wizard partner name, and Bride/Groom `real_name` on schedule subjects.
- Money: package contents, estimate items, quote items, invoice items, and the frozen sentence inside signed HTML.
- Schedule: package rows, inquiry-owned project-schedule rows, then the same rows after ownership moves to the project.
- Venue: wizard response helper `readVenueFromResponses` can pass a name into a package clone, but 298 has no submission, so the command centre stays “Location unknown”. That fact does not get invented later.
- Film: a package template id is not a `PackageFilm` row. The 12 Nov copy onto the project worked only after a film row existed.

---

## 5. Data architecture

`inquiries` has no `brand_id`. Brand isolation for a deal is `inquiries.contact.brand_id`. `projects.brand_id` is written at convert.

```mermaid
erDiagram
  brands ||--o{ contacts : has
  brands ||--o{ service_packages : sells
  brands ||--o{ workflow_templates : defines
  brands ||--o{ payment_schedule_templates : defines
  brands ||--o{ inquiry_wizard_templates : publishes
  brands ||--o| brand_finance_settings : configures
  brands ||--o{ brand_settings : key_values
  contacts ||--o| UserAccount : login
  contacts ||--o| Crew : crew_profile
  contacts ||--o| clients : customer
  contacts ||--o{ inquiries : leads
  clients ||--o{ projects : books
  inquiries ||--o| projects : converts_to
  inquiries }o--o| service_packages : selected_package
  service_packages }o--o| payment_schedule_templates : default_terms
  service_packages }o--o| workflow_templates : default_workflow
  service_packages }o--o| DayBlueprint : lineage_only
  inquiries ||--o{ inquiry_wizard_submissions : answers
  inquiry_wizard_templates ||--o{ inquiry_wizard_questions : asks
  inquiry_wizard_templates ||--o{ inquiry_wizard_submissions : receives
  inquiries ||--o{ estimates : prices
  inquiries ||--o{ quotes : offers
  inquiries ||--o{ proposals : presents
  inquiries ||--o{ contracts : signs
  inquiries ||--o{ invoices : bills
  projects ||--o{ ProjectEventDay : schedule
  ProjectEventDay ||--o{ ProjectActivity : activities
  service_packages ||--o{ PackageEventDay : package_days
  service_packages ||--o{ PackageFilm : package_films
  projects ||--o{ ProjectFilm : instance_films
  workflow_templates ||--o{ workflow_template_tasks : includes
  task_library ||--o{ workflow_template_tasks : source
  inquiries ||--o{ inquiry_tasks : checklist
  projects ||--o{ project_tasks : work
```

```mermaid
flowchart LR
  subgraph catalog [Catalogue stays editable]
    Blueprint[DayBlueprint]
    Package[service_packages]
    PayTpl[payment_schedule_templates]
    Tasks[workflow_templates]
  end
  subgraph deal [Deal records]
    Contact[contacts]
    Inquiry[inquiries]
    Snapshot[package_contents_snapshot]
    Schedule[ProjectEventDay owned by inquiry]
    Estimate[estimates]
    Quote[quotes]
    Proposal[proposals]
    Contract[contracts HTML frozen]
  end
  subgraph booked [After convert]
    Client[clients]
    Project[projects]
    Owned[same schedule rows now project_id]
    Invoices[invoices unpaid]
  end
  Blueprint -.->|lineage id only| Package
  Package -->|select copies terms and snapshot| Inquiry
  Package -->|clone days| Schedule
  PayTpl --> Estimate
  Estimate --> Quote
  Quote --> Proposal
  Proposal --> Contract
  Inquiry --> Client
  Schedule -->|transfer ownership| Owned
  Quote --> Invoices
  Tasks -->|generate then archive inquiry phase| Inquiry
```

Models that exist and were not on this walk: floor plans and space slots, film scene spatial positions, shot previews, equipment rentals, `client_feedback_surveys`, `communications_log`, `documents`, crew payment templates, package sets. They are in the schema. They are not part of the observed booking.

There is no `organisations` model. Do not infer one from `contacts.company_name`.

---

## 6. AI and automation

| Capability | Where | What it does | Evidence |
|---|---|---|---|
| Gemma chat | `api/ai/gemma`, `GemmaService` | Serial queue to LM Studio, default `http://localhost:1234/v1` | Code. Not called |
| Day blueprint generation | `content/day-blueprints` | Proposes a day structure | Specs on disk. Not called |
| Activity planning | `content/activity-planning` | Package and single-activity planners, blocking | Specs on disk. Not called |
| Shot direction and frame prompts | `content/scene-preparation`, `content/frame-rendering` | Prompt and composite stills | Code. Not called |
| ComfyUI | `ai/comfyui`, `tools/comfy-launcher.js` | Image generation for shot previews | Not called. `pnpm dev` can start the launcher |
| Stripe | `finance/stripe` | Test-mode charges and webhooks | Not called. `pnpm dev` starts `stripe:listen` |
| Mail | `platform/auth/mail.service.ts` | Invites, password mail, and proposal send when SMTP is set | Proposal send was attempted with SMTP unset and was not delivered |
| Task generation | workflow templates and wedding sync | Inquiry tasks at the deal; ceremony coverage after crew assignment on a booked project | Observed in part. See PF-20 and the 12 Nov log |
| Deal documents | estimate, quote, proposal, contract services | Copy package price into commercial records and freeze signed HTML | Observed on inquiry 298 |

Intake has no model call. Discovery `sentiment` is operator-entered JSON.

---

## 7. Verified functionality and known defects

**Verified**

- PF-16 Customers. Pass Two on `/clients` with project 133. `ensure-client.spec.ts` passed 9 Nov.
- PF-19 Wedding-day schedule. 12 activities on project 133. `schedule-handover.spec.ts` passed 9 Nov.

**Observed and still Functional, not Verified**

Login, brand header, shell, home, the booked deal from package through project, invoices unpaid, discovery call book/move/delete, and, from the 12 Nov log, named crew and one Wedding film. Accept, sign, and convert have `booking-flow.spec.ts`, which mocks the database.

**Confirmed defects**

- Signed contract 166 still contains the old 25% deposit sentence. New previews use the milestone amounts. The signed HTML was intentionally not rewritten.
- Inquiry 298 has no venue. The command centre cannot show one without a wizard submission that contains it.
- The global task drawer includes a large overdue set from other seed inquiries, so it is not a reliable “what is next” list. This remained true on 12 Nov.
- Studio home still loads with `useEffect` and a direct client get. That violates the current data-fetch rule. The page itself loaded.
- The inquiry feature README says the client approval card was removed. The register says `ClientApprovalCard.tsx` is still exported, and Mark Qualified still exists in header actions.
- The package builder does not create film rows from a template id. The 12 Nov film exists because a row was added. The gap in the builder remains.

**Historical findings that a later log superseded**

- 10 Nov: four crew roles on project 133 were empty, and package 67 had no film. 12 Nov: those roles are filled and one Wedding film with one scene is on the package and the project. The 10 Nov section of the verification log is kept. It is not the current crew or film state.
- 9 Nov morning: wizard brand URLs 404, and inquiry 298 had no quote. Later the same day the URLs returned 200 and quote 166 existed. `docs/application-scale.md` section 4 still describes the morning. It is a snapshot, not the current booking.
- `docs/feature-register.md` once opened with “No feature is Verified”. PF-16 and PF-19 in the same file are Verified. The opening line is corrected. The rows that recorded the earlier gaps stay.

**Incomplete**

- Only the ceremony has coverage tasks. The other activities are not linked to a crew role the library expects (progress, 12 Nov).
- The Wedding film has one scene, not the full activity set.
- `condition_json` is never evaluated.
- No organisation model.
- Calendar and films are implemented routes omitted from the sidebar.
- Stripe, mail delivery, LM Studio, and ComfyUI are wired and were not exercised.
- Wizard submit was not run.

**Unverified, and not therefore broken**

- Auth specs not re-run.
- Settings screens not opened.
- `booking-flow.spec.ts` mocks Prisma, so accept, sign, and convert stay Functional even though the browser walk happened.
- Portal token not opened.
- Layer5 tenant isolation not re-checked.
- Floor-plan specs do not prove a venue walk.
- Blueprint unit specs were not re-run against package 67’s pill.
- `pick-crew-for-role.spec.ts` does not hit the database.

**UX and product questions**

- One contact versus two people versus schedule subjects: which name is canonical on proposals, contracts, and the portal?
- How should a non-wedding event identify its client when the Moonrise UI says Bride and Groom?
- Should a missing venue block booking? Convert does not require one.
- Should the task drawer be per event or a studio-wide queue?
- Is Calendar a primary nav item?
- After booking, the inquiry is archived. Operators continue on the project. The inquiry page can still show production crew because availability follows the project. That dual surface needs a product decision.
- Project phase `Booking` is labeled Planning in the project list.

**Architectural risks (code)**

- Deal brand scope depends on the contact, while the project stores its own `brand_id`. A contact moved between brands would not match a project that already copied the old brand.
- Three copies of price (package contents, estimate, quote, plus frozen contract HTML) can drift. The 25% sentence is the evidence.
- `project-package-clone.service.ts` is about 1,300 lines and is the booking copy path for schedule and films.
- `X-Brand-Context` and Prisma are shared by every module.
- `pnpm dev` starts Stripe listen and ComfyUI beside the app, which makes optional integrations look like part of the booking path.
- Several high-level pages lagged the verification log. Section 9 lists which page is authoritative.

---

## 8. Screenshots and code references

The app was not running during the investigation, so no new screenshots were taken. Two images already in the repo were inspected. Both are from the 9 Nov session, before the booking was finished.

`docs/verification/inquiry-298-command-center.png` shows Project Flo Studio, brand Moonrise Films, user Daniel Hutchinson. Sidebar matches the eight items. Inquiry “Pass Two”, status New, email `pass2.check@example.com`, deal bar with only Package and Estimate ready. Tabs Inquiry, Discovery, Proposal, Schedule. Event date Sat 12 Jun 2027, type Wedding, venue “Location unknown”. The later log says this same inquiry became Booked with the full deal bar. This image does not show that later state.

`docs/verification/proposal-298-public.png` shows the public proposal’s marketing band: “And we know exactly how to tell that story.”, 5.0 Google reviews, 8 years, 150+ weddings, 50+ venues. The log separately records that the same page showed Pass 2 Wedding Package and £1,151.97, and that Accept was present and then clicked in a later step. This crop does not show the price or the Accept button.

Screens not captured: settings, customers, package designer, discovery after the call, project 133, schedule, crew, invoices.

Code and documents this review used:

- `docs/feature-register.md`, `docs/verification-log.md`, `docs/progress.md`, `docs/workflows.md`, `docs/architecture.md`, `docs/status.md`, `docs/application-scale.md`
- `packages/backend/prisma/schema.prisma` models `brands`, `contacts`, `inquiries`, `clients`, `projects`, `service_packages`, `inquiry_wizard_*`, `estimates`, `quotes`, `proposals`, `contracts`
- `packages/backend/src/workflow/inquiries/services/inquiry-lifecycle.service.ts`
- `packages/backend/src/workflow/inquiry-wizard/README.md`
- `packages/frontend/src/features/platform/studio-layout/components/StudioSidebar.tsx`
- `packages/frontend/src/features/platform/settings/screens/SettingsScreen.tsx`
- `packages/backend/src/ai/gemma/gemma.controller.ts`

---

## 9. Authoritative documents and open questions

Use these, in this order, when a page disagrees:

| Question | Read |
|---|---|
| What was actually exercised, including superseded attempts | `docs/verification-log.md`. Later sections win |
| Status of one feature | `docs/feature-register.md` |
| Counts | `docs/status.md` |
| How the systems connect | This document |
| What to review next | `docs/progress.md` |
| How big the tree was on 9 Nov, and what that morning’s pass had not yet done | `docs/application-scale.md`. Section 4 is a snapshot |
| The old booking-spine order | `docs/roadmap.md`. Historical plan, not the resume point |

**Open questions for the next review**

1. Which record is the client: the contact, the wizard partner, the Bride and Groom subjects, or, for a non-wedding, something else that does not exist yet?
2. Is a venue required before an event can be booked, and where should it be stored if the wizard is skipped?
3. Are conditional wizard questions a product requirement? The column exists and nothing reads it.
4. After convert, should the operator live on the inquiry, the project, or both?
5. What should the task list mean: this event’s next task, or every seed inquiry’s overdue row?
6. Is the commercial source of truth the package price, the estimate, or the signed contract HTML?
7. Studio foundations (brand defaults, roles, payment rules, templates) were not opened in the browser. Which of those defaults actually flow into a new inquiry, and which are display-only?

Crew assignment and the single Wedding film on project 133 are recorded above. They are not the next product-review task.
