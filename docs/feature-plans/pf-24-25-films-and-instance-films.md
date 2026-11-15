# PF-24 / PF-25 — Films & instance films

| Field | Value |
|---|---|
| Feature IDs | PF-24 (Films / film designer), PF-25 (Instance films on booked projects) |
| Plan version | 0.9.1 |
| Lifecycle | Native PostgreSQL 17. Inquiry 665 booked as project 332 from package 628. Agent 3 applied `20261115115404_booked_film_music_and_beat_notes`. The Event Plan showed Canon in D and Holocene by Bon Iver, saved and restored a moment artist and a beat note, and left the catalogue unchanged. Relink and Remove from this film were not run on those rows. Not Verified. |
| Owner (spec) | Agent 2 (fresh session replacing Agent 3) |
| Owner (impl) | Agent 2 — Plan A re-verified; film designer P0 repairs in progress |
| Product Owner | User |
| Created | 13 Nov 2026 |
| Updated | 15 Nov 2026 |

## Current implementation status

| ID | Register status | Code-checked view | This plan target |
|---|---|---|---|
| PF-24 | Partial | Library film CRUD and designer exist; package attach is inconsistent | Functional path: catalogue package always has real `PackageFilm` rows for sold films |
| PF-25 | Functional | Works when `PackageFilm` already exists; booking often copies nothing | Functional → Verified candidates: package → project/inquiry clone + open instance editor |

Do not mark Verified or Release Ready without observed automated tests and a realistic end-to-end walk.

---

## Approved product decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Scope sequence | **A then B.** This plan delivers reliable catalogue package → booked instance films (**A**). Scene-per-activity expansion (**B**) is an explicit follow-on, not acceptance-gating for A. |
| 2 | Canonical film source on a booked wedding | **A.** Selected package `PackageFilm` rows via booking/package clone. `placeBooked` is not the spine; it remains a side path for Build-your-own / empty package films (Agent 1 territory). |
| 3 | Inquiry Build-your-own (`film_preferences` → empty `items`) | **A.** Out of scope for Agent 2. Documented Agent 1 integration. |
| 4 | “Instance film ready” | **A.** Schedule shows deliverable; `/instance-films/[id]` opens; library structure deep-cloned; edits do not write back to library. Sparse scene count is acceptable for A. |
| 5 | JSON film item without `PackageFilm` row | **A.** Auto-repair on package save and before clone: create missing junction rows and backfill `config.package_film_id`. |

---

## Source-code evidence (recon summary)

### Exists and reusable

- Library: `packages/frontend/src/features/content/films/**`, `packages/backend/src/content/films/**`, routes `/films`, `/films/[id]`, `/films/new`
- Package junction API: `SchedulePackageService.createPackageFilm`, `POST /api/schedule/packages/:id/films`, create-content wizard `SchedulePackageContentCreationService.createForPackage`
- Booking clone: `ProjectPackageCloneService` steps 8–9b → `ProjectFilm` + schedules + `ProjectFilmCloneService.cloneFilmContent`
- Instance editor: `/instance-films/[id]`, `InstanceFilmEditorScreen`, `packages/backend/src/content/instance-films/**`
- Frontend save sync attempt: `usePackageActions.handleSave` creates missing `PackageFilm` when `referenceId` present

### Gaps

1. `inquiry-package-creator.service.ts` writes `{ items: [], film_preferences }` — Agent 1, out of scope.
2. `PackageFilmConfigScreen` sets `linked_film_id` / `template_film_id` without creating `PackageFilm` / `package_film_id`.
3. Package `duplicate` copies `package_films` but leaves stale `package_film_id` values in `contents` JSON; does not copy `PackageFilmSceneSchedule`.
4. `ScheduleProjectService.initializeProjectFromPackage` / `copyFilmsFromPackage` create `ProjectFilm` + schedules **without** deep clone (weaker than booking path). Booking itself uses `clonePackageToProject` / `clonePackageToInquiry`.
5. Tests: `scenes.service.spec.ts` only in this area; no observed package→project film regression test.
6. Films route is not a sidebar item (no change required unless PO asks later).

### Concrete historical example

Pass 2 / package 67 had priced “Wedding film” deliverable energy but missing `PackageFilm` → project 133 got no film until rows were added manually. After rows existed, clone worked; schedule showed one Wedding film with one scene.

---

## Product definition

### Personas

- Studio owner / producer configuring Moonrise catalogue packages
- Studio operator opening production on a booked wedding (project schedule → film)

### Purpose / business outcome

A sold catalogue package that includes a film must produce an editable project (or inquiry) film instance after package selection / booking clone — without manual database repair.

### Existing journey (broken)

1. Studio adds or links a film in package UI (sometimes JSON only).
2. Couple books / package is cloned to inquiry or project.
3. Clone looks for `PackageFilm` (preferring `contents.items[].config.package_film_id`).
4. No rows → no `ProjectFilm` → schedule “No films linked” (unless `placeBooked` side path fires from builder data).

### Approved target journey (A)

1. Studio adds or configures a film on a **catalogue** package.
2. Every film content item has a real `PackageFilm` and `config.package_film_id` after save (auto-repair if historically missing).
3. Selecting / cloning that package onto an inquiry or project creates `ProjectFilm` with `package_film_id`, scene schedules, and deep-cloned instance content.
4. Operator opens `/instance-films/{projectFilmId}` from the project (or inquiry) schedule deliverables.
5. Edits stay on instance tables; library `Film` unchanged.

### Functional requirements

1. Creating a film via package create-content continues to create `Film` + `PackageFilm` and write `package_film_id` into contents.
2. Linking via `PackageFilmConfigScreen` must create/ensure `PackageFilm` and write `package_film_id`.
3. Package save must ensure every `type: 'film'` item with a resolvable film id has a junction row and backfilled `package_film_id` (idempotent).
4. Before package→owner clone, missing junctions for film items are repaired (same ensure logic), so clone cannot silently drop sold films that exist only in JSON.
5. Clone continues to deep-clone instance content when `PackageFilm` exists.
6. Package duplicate remaps `contents.items[].config.package_film_id` (and related film ids if needed) to the new junction ids; copies package film scene schedules when present.
7. Instance editor opens for a cloned project film and loads instance scenes/tracks.
8. Brand isolation: all film/package operations remain brand-scoped via existing patterns / `X-Brand-Context`.

### Edge cases / failure behaviour

- Film item with neither `referenceId` nor `linked_film_id`: do not invent a film; surface a clear error on save/ensure (operator must pick or create a film).
- Duplicate `PackageFilm` unique `(package_id, film_id)`: reuse existing row; backfill JSON id.
- Clone with empty film items and empty junctions: no films created (correct); Build-your-own recovery remains Agent 1 / `placeBooked`.
- Instance clone already has scenes: `InstanceFilmCloneService` / clone paths stay idempotent where already designed that way.

### Explicit out of scope (this plan)

- Inquiry wizard Build-your-own → `film_preferences` / `builder_films` materialisation (Agent 1)
- Changing `placeBooked` into the canonical booking path
- Scene-per-activity expansion on project 133 (Follow-on B)
- Subjects / music / coverage designer (PF-27)
- AI planning / ComfyUI (PF-28 / PF-30)
- Sidebar nav for Films
- Prisma schema migrations (prefer none)
- SMTP, Stripe, production deploy
- Shared progress / feature-register edits during Agent 1 active work (propose only; coordinate later)

### Follow-on B (documented, not acceptance for A)

Expand instance (or package) film scenes so they cover the wedding-day activity set rather than a single scene. Separate product decisions required (source of truth: library template vs package activities vs blueprint).

---

## Technical design

### Data model (existing — no migration planned)

```
Film (library)
  └── PackageFilm (package_id, film_id)  ← junction sold with package
        └── referenced by contents.items[].config.package_film_id
  └── ProjectFilm (project_id | inquiry_id, film_id, package_film_id?)
        └── ProjectFilmScene / moments / beats / tracks… (instance copies)
```

Contents film item shape (`ServicePackageItem`):

- `type: 'film'`
- `referenceId` — film id shown in content UI
- `config.linked_film_id` — package-owned linked film when configured
- `config.template_film_id` — template used to seed linked film
- `config.package_film_id` — **required after ensure** for clone filtering

### Preferred implementation approach

Add a small **backend ensure** helper (catalog or schedule package service) used by:

1. Package update/save path (or dedicated ensure endpoint called from save)
2. Package film config / link flow
3. Immediately before `ProjectPackageCloneService` film clone step (shared-file touch — see ownership)

Frontend keeps calling ensure/sync but must not be the only enforcement (browser can skip save).

### Components / services to reuse

| Piece | Path |
|---|---|
| Create package film | `schedule-package.service.ts` → `createPackageFilm` |
| Create-content wizard | `schedule-package-content-creation.service.ts` |
| Booking clone | `project-package-clone.service.ts` |
| Deep clone | `project-film-clone.service.ts` |
| Instance APIs | `content/instance-films/**` |
| Package actions UI | `usePackageActions.ts`, `PackageDetailScreen.tsx` |
| Film link screen | `PackageFilmConfigScreen.tsx`, `packageFilmLinker` utils |
| Schedule deliverables | `scheduling/.../instance/DeliverablesCard.tsx` |
| Package duplicate | `packages.service.ts` → `duplicate` |

### API / validation

- Prefer extending existing `POST /api/schedule/packages/:id/films` and package update rather than new public surface, unless a dedicated `POST .../films/ensure-from-contents` keeps controllers thin.
- Ensure is idempotent; brand-check package ownership.
- Do not accept cross-brand `film_id`.

### Loading / empty / error

- Package content: film rows visible only when film resolves; after ensure, junction exists so clone works even if list UI was stale.
- Schedule: empty state “No films linked” only when ensure+clone correctly found nothing.
- Instance editor: existing loading/error states; must not 404 after successful clone.

### Integration dependencies

- Package select on inquiry → `clonePackageToInquiry` (workflow)
- Convert/booking → `clonePackageToProject` (workflow)
- Agent 1 continues wizard; do not edit inquiry package creator in this plan

### Backwards compatibility

- Packages that already have correct junctions: ensure is no-op.
- Historical JSON-only film items: repaired on save or at clone.
- `placeBooked` left intact for empty-film owners.

### Performance / a11y

- Ensure loops film items only (small N).
- No new schema indexes required for N packages/films at Moonrise scale.
- Do not regress instance editor keyboard/focus behaviour; no redesign.

---

## Implementation batches

### Batch 1 — Ensure `PackageFilm` integrity (catalogue)

**Outcome:** Every catalogue package film content item can be repaired to a real junction + `package_film_id` without manual SQL.

**Files / modules (Agent 2 owns):**

- `packages/backend/src/content/schedule/services/schedule-package.service.ts` (or new sibling ensure service under schedule/packages)
- DTOs under `content/schedule/dto` if a dedicated ensure endpoint is added
- `packages/frontend/src/features/catalog/packages/screens/PackageFilmConfigScreen.tsx`
- `packages/frontend/src/features/catalog/packages/hooks/usePackageActions.ts`
- Related linker utils if needed: `packages/frontend/src/features/catalog/packages/utils/packageFilmLinker*`

**Changes:**

1. Backend idempotent ensure: for each `contents.items` film with resolvable `linked_film_id` or `referenceId`, find-or-create `PackageFilm`, write `package_film_id` back into contents, persist.
2. Wire package save / update to run ensure (backend-preferred).
3. Fix `PackageFilmConfigScreen` to create/ensure junction when linking a film from template.
4. Keep frontend save sync as defence in depth, aligned with backend behaviour.

**Dependencies:** None from Agent 1.

**Tests:**

- Unit/service spec: ensure creates row + backfills id; second call no duplicate; unique constraint reuse; missing film id errors clearly.

**Acceptance:**

- Save a package that has a film item without `package_film_id` → row exists and JSON updated.
- Config/link flow leaves `package_film_id` set.

**Evidence:** Spec pass output; before/after package JSON + `package_films` for one Moonrise package (e.g. pattern like package 67).

---

### Batch 2 — Clone reliability + package duplicate remap

**Outcome:** Package → inquiry/project clone always includes ensured package films with deep instance content; duplicate packages keep coherent film ids.

**Files / modules:**

- `packages/backend/src/workflow/projects/project-package-clone.service.ts` (**shared with Agent 1** — minimal touch: call ensure before film clone step only)
- `packages/backend/src/catalog/packages/packages.service.ts` → `duplicate`
- Optionally align `schedule-project.service.ts` `copyFilmsFromPackage` to call `cloneFilmContent` when that API is still used — only if low risk; booking path is the priority

**Changes:**

1. Before film clone step, run ensure on source package contents (or accept pre-ensured contents from caller).
2. Preserve deep clone via `ProjectFilmCloneService`.
3. On package duplicate: remap `contents` film `package_film_id` (and `linked_film_id` if copied films differ — today duplicate shares `film_id`, so remap junction ids in JSON); copy `PackageFilmSceneSchedule` rows to new package films.

**Dependencies:** Batch 1 ensure API/helper.

**Tests:**

- Spec: package with JSON film item and no junction → clone to project (or inquiry) creates `ProjectFilm` + instance scenes.
- Spec: duplicate remaps `package_film_id` in contents to new ids.
- Do not mutate shared booking demo records destructively in parallel with Agent 1; use fixtures/mocks or isolated package ids.

**Acceptance:**

- Selecting a catalogue package with films onto an inquiry/project yields schedule deliverables.
- Opening `/instance-films/{id}` shows cloned structure.
- Duplicate package film items point at new junction ids.

**Evidence:** Spec output; API or browser walk on a **non–Agent-1-contested** package/project when possible.

---

### Batch 3 — Instance open path + regression harness

**Outcome:** Operator path from schedule deliverable → instance editor is reliable; automated regression covers A definition of done.

**Files / modules:**

- `packages/frontend/src/features/workflow/scheduling/components/instance/DeliverablesCard.tsx` / `InstanceScheduleEditor.tsx` (only if navigation/params broken)
- `packages/frontend/src/features/content/films/screens/InstanceFilmEditorScreen.tsx` (fix only if clone leaves editor unable to load)
- `packages/backend/src/content/instance-films/**` (fix only if API gaps block load)
- New or extended `*.spec.ts` under schedule/packages/projects as appropriate

**Changes:**

1. Verify navigation query params (`projectId` / `inquiryId`) still match instance API providers.
2. Fix only defects that block A (open + load + no library write-back).
3. Add focused regression tests for ensure + clone + instance scene presence.

**Dependencies:** Batches 1–2.

**Tests:** Automated as above; browser walk checklist below.

**Acceptance:** Matches Definition of Done (A).

**Evidence:** Test log + browser notes (URLs, package id, project/inquiry id, screenshot optional).

---

### Batch 4 — Feature plan progress + proposed central-doc updates

**Outcome:** This plan records verification evidence; proposed register/progress wording ready for coordination (Agent 3 updates this file; does not edit shared register while Agent 1 may be writing).

**Files:**

- `docs/feature-plans/pf-24-25-films-and-instance-films.md` only (Agent 2 may append implementation progress section when reporting)

**Proposed later coordination (do not apply until agreed):**

- feature-register PF-24/PF-25 next-action and status only after evidence
- progress.md note that catalogue film attach is Agent 2 complete / follow-on B remaining

---

## Definition of Done (A)

Observable acceptance:

1. Catalogue package: add/configure film → `PackageFilm` exists and `contents` has `package_film_id`.
2. Historical JSON-only film item: save or clone ensure repairs junction.
3. Clone package to inquiry or project → `ProjectFilm` with `package_film_id`, deep-cloned instance scenes/tracks as applicable.
4. Project/inquiry schedule shows the film deliverable.
5. `/instance-films/{id}` opens and loads instance data.
6. Edit on instance does not mutate library `Film` scenes (spot-check one field).
7. Brand-scoped: cannot attach another brand’s film via ensure (existing guard or new assertion).
8. Automated regression for ensure + clone path passes and is observed.
9. Realistic browser or API walk recorded in this plan’s verification section.
10. No regression to booking convert when package has no films (still allowed empty).
11. Agent 1 inquiry wizard / `inquiry-package-creator` untouched.
12. No schema migration, no git commits by Agent 2 unless PO asks, no production DB.

Follow-on B is **not** required for A acceptance.

---

## File ownership

### Agent 2 may edit

- `packages/backend/src/content/films/**` (only if required for attach bugs)
- `packages/backend/src/content/schedule/services/schedule-package*.ts` and related DTOs/controllers for ensure
- `packages/backend/src/content/instance-films/**` (load bugs only)
- `packages/backend/src/catalog/packages/packages.service.ts` (`duplicate` remap / schedules)
- `packages/frontend/src/features/catalog/packages/**` (film attach/save/config)
- `packages/frontend/src/features/content/films/**` (instance open fixes only)
- `packages/frontend/src/features/workflow/scheduling/components/instance/**` (deliverable navigation fixes only)
- Specs adjacent to the above
- `docs/feature-plans/pf-24-25-films-and-instance-films.md` (progress/evidence append)

### Shared — coordinate / minimal diff

- `packages/backend/src/workflow/projects/project-package-clone.service.ts`
- `packages/backend/src/workflow/projects/project-film-clone.service.ts` (prefer reuse, avoid drive-by refactors)

### Agent 1 owned — do not edit

- Inquiry wizard frontend/backend
- `inquiry-package-creator.service.ts` and Build-your-own DTOs
- Proposal/contract/invoice/Stripe paths
- `docs/progress.md`, `docs/feature-register.md` (propose only)

### Prohibited

- Git worktrees, branch switches, commits, merges, resets, stashes (unless PO explicitly orders Agent 2 otherwise)
- Prisma schema/migrations
- `docker-compose` / production database
- Starting/stopping shared dev servers if Agent 1 is using them (prefer attach to running stack)
- Parallel DB resets or tests that wipe Agent 1’s inquiries

---

## Risks and blockers

| Risk | Mitigation |
|---|---|
| Touching `project-package-clone.service.ts` while Agent 1 works booking | Minimal ensure call only; no convert-flow redesign; report if conflict |
| Auto-ensure links wrong film id from stale `referenceId` | Prefer `linked_film_id` then `referenceId`; refuse if neither |
| Package duplicate historically broken JSON | Batch 2 remap required |
| Over-scope into scene-per-activity | Follow-on B only |
| Shared local DB / port contention | No `agent:ready` reset; no extra API on 3002 |

---

## Implementation progress

| Batch | Status | Notes |
|---|---|---|
| 1 Ensure integrity | Done (re-verified) | Ensure helper + brand isolation assertion; package save/ensure endpoints intact |
| 2 Clone + duplicate | Done (re-verified) | Clone ensure + ProjectFilm reuse + deep clone idempotency confirmed via DB fixture |
| 3 Instance path + tests | Done (re-verified) | Specs green; project 133 left untouched this session |
| 4 Evidence | Partial | Automated + DB fixtures PASS; HTTP/browser still blocked (Nest Prisma connect fails on shared :3002) |
| Film designer P0 | In progress | Scene partial-update wipe fixed; track generate overwrite-safe; instance editor adapter routing expanded; film delete blocked when linked |
| Follow-on B | Implemented (explicit) | Button on the package Content tab. One scene per activity. A same-named scene is reused, so Ceremony is not duplicated. Second click creates nothing. Shared films are copied for this package only. Empty schedules do not copy the film. Spec: 5 passed. Database walk on a disposable package: PASS (one Ceremony, booking inherited the four scenes, library film and project 133 unchanged). Browser: button visible and click showed Generating…; the session then expired. Full click-through waits on Agent 3. |

### Changed files (Plan A — prior session)

- `packages/backend/src/catalog/packages/services/ensure-package-films.ts` (new)
- `packages/backend/src/catalog/packages/services/ensure-package-films.spec.ts` (new)
- `packages/backend/src/catalog/packages/packages.service.ts`
- `packages/backend/src/catalog/packages/packages.controller.ts`
- `packages/backend/src/workflow/projects/project-package-clone.service.ts`
- `packages/backend/src/workflow/projects/project-film-clone.service.ts`
- `packages/backend/src/workflow/projects/project-film-clone.service.spec.ts` (new)
- `packages/backend/src/content/schedule/services/schedule-package.service.ts`
- `packages/backend/src/content/schedule/services/schedule-project.service.ts`
- `packages/frontend/src/features/catalog/packages/api/service-packages.api.ts`
- `packages/frontend/src/features/catalog/packages/screens/PackageFilmConfigScreen.tsx`
- `packages/backend/scripts/pf-24-25-verify-ensure.ts` (verification fixture)
- `packages/backend/scripts/pf-24-25-inspect-133.ts` (read/repair helper for instance clone)

### Changed files (Agent 2 session — Plan A verify + designer P0)

- `packages/backend/src/catalog/packages/services/ensure-package-films.spec.ts` (brand isolation test)
- `packages/backend/src/content/scenes/services/scenes-crud.service.ts` (partial PATCH preserves shot_count/duration)
- `packages/backend/src/content/scenes/scenes.service.spec.ts`
- `packages/backend/src/content/films/films.service.ts` (safe generateTracks; delete guard)
- `packages/backend/src/content/films/films.controller.ts` (pass overwrite)
- `packages/backend/src/content/films/films.service.generate-tracks.spec.ts` (new)
- `packages/backend/src/content/films/services/film-equipment.service.ts` (transactional configureEquipment)
- `packages/backend/scripts/pf-24-25-verify-clone-isolation.ts` (new disposable clone/edit fixture)
- `packages/frontend/src/features/content/films/hooks/useFilmData.ts`
- `packages/frontend/src/features/content/films/types/film-api.types.ts`
- `packages/frontend/src/features/content/films/components/FilmApiContext.tsx`
- `packages/frontend/src/features/content/films/screens/InstanceFilmEditorScreen.tsx`
- `packages/frontend/src/features/content/films/screens/NewFilmScreen.tsx`
- `packages/frontend/src/features/content/content-builder/hooks/scenes/useSceneOperations.ts`
- `packages/frontend/src/features/content/content-builder/hooks/scenes/useSceneRecordingSetup.ts`
- `packages/frontend/src/features/content/content-builder/hooks/moments/useSceneMomentInteractions.ts`
- `packages/frontend/src/features/content/content-builder/hooks/beats/useSceneBeatInteractions.ts`
- `packages/frontend/src/features/content/content-builder/hooks/useCreateSceneForm.ts`

Wizard / `inquiry-package-creator` / signed commercial records / schema / project 133: untouched.

## Verification evidence

### Automated

Prior session (13 Nov 2026): 14 tests PASS.

Agent 2 re-run (13 Nov 2026 evening):

```
PASS ensure-package-films.spec.ts (6 tests — includes brand isolation)
PASS project-film-clone.service.spec.ts (1 test)
PASS booking-flow.spec.ts
PASS scenes.service.spec.ts (includes partial update preserve)
PASS films.service.generate-tracks.spec.ts (3 tests)
Test Suites: 5 passed; Tests: 21 passed
```

### Database walk (realistic, non-HTTP)

Script `scripts/pf-24-25-verify-ensure.ts` (re-run Agent 2):

- Disposable package ensure created=1 then created=0; `package_film_id` backfilled; remap OK
- Project 133 film rows unchanged (ProjectFilm 529 still 1 instance scene)

Script `scripts/pf-24-25-verify-clone-isolation.ts` (new, Agent 2):

- Disposable package → ProjectFilm → deep clone: 1 scene, 2 tracks, 14 subjects
- Second clone skipped (idempotent)
- Instance scene renamed; library Film 1 scene names unchanged
- Fixture cleaned up; project 133 not mutated

### Browser / HTTP API

Still blocked. Frontend `:3001` responds 200. Login to `:3002` fails (`Unable to connect`). Nest watchers map routes then Prisma connect attempts 1–8 fail. Agent 2 will not start/stop/restart shared processes. Remaining for Verified: Agent 1 restores a single healthy API, then browser walk on an **isolated** package/project (prefer not re-touching 133).

## DoD checklist (A)

| # | Criterion | Status |
|---|---|---|
| 1 | Catalogue film → PackageFilm + package_film_id | Met (code + DB fixture) |
| 2 | JSON-only repair on save/clone | Met |
| 3 | Clone → ProjectFilm + deep clone | Met (code); historical 133 repaired |
| 4 | Schedule deliverable | Existing UI; film row present on 133 |
| 5 | Instance editor open | Code path unchanged; HTTP not walked |
| 6 | Instance edits ≠ library | Deep clone copies; library scene count unchanged after repair |
| 7 | Brand check on ensure | Met in helper |
| 8 | Automated regression | Met (14 tests observed) |
| 9 | Realistic walk | Partial (DB scripts; not browser) |
| 10 | Empty-film booking still OK | Non-strict ensure; booking-flow still PASS |
| 11 | Agent 1 wizard untouched | Met |
| 12 | No schema/git/prod | Met |

## Remaining work

- When local API is stable: isolated browser walk (catalogue film → package ensure → synthetic booking clone → instance edit ≠ library). Prefer disposable fixtures over project 133.
- Finish film designer P1: brand ownership on film/scene/instance routes; remaining MomentPanel/ScenePanel/SceneBlock library API bypasses; dead frontend endpoints.
- Coordinate proposed feature-register / progress.md updates with Agent 1
- Follow-on B product decisions (below) before any scene-per-activity work

## Exact continuation point

1. Agent 1: restore Nest on `:3002` with working Prisma (shared env).
2. Agent 2: run browser Batch 2 on disposable package/project; then finish remaining content-builder library bypasses (MomentPanel, ScenePanel, SceneBlock, SceneSettingsPanel).
3. PO: answer Follow-on B Q1 (source of truth for scenes) — see below.

## Follow-on B assessment (do not implement yet)

**Exists today**

- Package / project day activities are a full wedding-day set (project 133: 12 activities)
- Library / instance film structure is freeform scenes (Wedding film still **1** scene after Plan A)
- `PackageFilmSceneSchedule.package_activity_id` / `ProjectFilmSceneSchedule.project_activity_id` can link a scene to an activity when set
- Create-content wizard can build scenes from selected activities; many catalogue films were not built that way

**Gap**

- Plan A does not generate scenes for every activity
- Linking is optional and incomplete on project 133

**Product decisions needed before B**

1. Source of truth for scenes: expand library template, expand per package, or expand only on the project instance?
2. One scene per activity, or group activities (e.g. prep montage)?
3. Backfill existing booked projects (133) or only new packages going forward?
4. Who may run expansion: automatic on clone, package save, or explicit studio action?

**Recommendation:** Separate plan after browser verification of A; default to explicit studio action on package film (not silent rewrite of booked projects).

### Product decision (13 Nov 2026, studio owner)

When designing a filming package, the studio wants a button **Generate filming scenes from schedule**. Example: a day with Bridal Preparation, Ceremony, Speeches and First Dance should gain a filming scene for each of those parts when the button is clicked.

- Explicit only. Nothing runs on save, clone, or booking.
- Existing scenes stay. Activities that already have a scene are skipped.
- Booked weddings are not rewritten.
- One scene per schedule activity (matches the example). Moments already written on that activity are copied onto the new scene. No AI-invented coverage.
- If the film is also used by another package, the action copies the film for this package first so the other package’s film is left alone.

### Product decision (13 Nov 2026, moments on a new scene)

New filming scenes stay empty unless that schedule activity already lists moments. Those moment names are copied. Project Flo does not add a starter list such as processional, vows, kiss, and recessional. A separate suggest action can be added later, only when the studio asks for it.

### Product decision (14 Nov 2026, cameras)

Cameras already allocated to the package or booked job cover the filming plan. A new moment uses the primary allocated camera (Camera 1 when that slot has equipment). The studio can add or remove cameras afterwards, and a saved choice is not replaced. No camera is invented, and an inactive or unallocated camera is not treated as available. A warning appears only when the job has no camera, or a saved camera is not one of the cameras on the job. Shot type stays a separate choice.

---

## Proposed central-doc updates (coordinate later)

- PF-24: Partial → Functional (catalogue attach integrity)
- PF-25: keep Functional until browser walk; note deep-clone repair on project 133
- progress.md: Plan A catalogue film attach landed; Follow-on B not started

---

## Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 13 Nov 2026 | Initial plan from recon + PO decisions (Q1 A then B, Q2 A, Q3 A, Q4 A, Q5 A). Lifecycle AWAITING APPROVAL. |
| 0.2 | 13 Nov 2026 | Plan A implemented in-session. Lifecycle IN REVIEW. Evidence: 14 automated tests + DB fixture/ensure + project 133 deep-clone repair. Browser blocked by shared API instability. Follow-on B assessed, not built. |
| 0.3 | 13 Nov 2026 | Agent 2: Plan A independently re-verified (21 tests + ensure + clone-isolation fixtures). Film designer P0: scene PATCH wipe, track generate overwrite safety, instance filmApi routing for create/reorder/moments/beats/recording setup, film delete conflict when linked. Browser still blocked on shared API. Follow-on B still awaiting PO. |
| 0.4 | 13 Nov 2026 | PO: explicit “Generate filming scenes from schedule” while designing a package. One scene per activity, no silent changes to existing films’ booked weddings. Implementation: `generateFilmingScenesFromSchedule` + film designer banner. |
| 0.5 | 13 Nov 2026 | Ceremony name reuse so a template Ceremony is not duplicated. Database walk PASS. Browser click started, then the shared session expired. Next product choice: empty scenes versus suggested moments. |
| 0.6 | 14 Nov 2026 | Cross-feature investigation of schedule, coverage, films, and the Content Builder. Design recorded. Not approved to build until the inheritance question is answered. |
| 0.7 | 14 Nov 2026 | Inheritance and missing-source review approved. Deletion behaviour investigated. One implementation plan covering schedule, coverage, films, Content Builder, and booked projects. Not approved to build. |
| 0.8 | 14 Nov 2026 | Approved in principle with three safeguards: confirm-and-recover deletion, Content Builder link states, and a data-preserving migration proposal. Schema not executed. |
| 0.8.1 | 14 Nov 2026 | Local migration `20261114010000_moment_coverage_and_links` rehearsed on a restored copy at port 51240, then applied to development port 51214 only. Project 133 stayed at 1 scene. A synthetic ceremony/highlights walk kept a saved audio choice, applied two cameras and two microphones to an inheriting moment, preserved subject actions, floor-plan positions and music on removal, and restored the link. |
| 0.8.2 | 14 Nov 2026 | Content Builder on Wedding film / Ceremony / Vows shows Ceremony, real-time, Inherit from Activity, and Linked, with Restore, Relink, and both remove actions. A disposable booking linked its film usage to its own First Kiss and left the catalogue custom camera and project 133 unchanged. Those synthetic rows were deleted. |
| 0.8.3 | 14 Nov 2026 | Browser package 595, PF coverage walk, was created inactive. Ceremony coverage saved four day slots. First kiss was customised to camera 2 and the other ceremony moments stayed inherited. The database then became unreachable, so the activity-change check, films, removal, and the booking journey were not completed. Not Verified. |
| 0.9 | 14 Nov 2026 | Speeches is an activity. A section is an optional label on activities, not a second schedule. Reception can group Drinks reception, Wedding breakfast, Speeches, First dance, and Evening party. Ceremony stays an activity with no section. No schema change in this revision. Existing rows are not converted. |
| 0.9.1 | 14 Nov 2026 | Section migration applied on development port 51214 after a backup and an empty rehearsal database. It did not convert existing rows. Package 595 Reception is still one activity. Project 133 still has 1 scene. A rolled-back check moved an activity under a heading and removed the heading without dropping its moment. Prisma client generate is blocked by the running API, so the new screens are not loaded. Browser walk and booking are not done. Not Verified. |

---

## Cross-feature production plan (approved 14 Nov 2026, version 0.8)

Status: approved in principle. Schema changes wait on the migration proposal in section 17. No production change, no rewrite of an existing migration, and no database reset. This section extends PF-24/PF-25. It is not a second plan.

A real-time film linked to an activity follows that activity’s moments in schedule order. A montage film only includes moments the studio adds.

### 1. What already exists

The wedding day, its activities, and the moments on those activities are real records. A filming scene can point at one activity. A scene moment can point at one schedule moment. A scene is either moments (real-time) or montage. A montage scene can name another activity or moment as an audio source. Crew on a day can be marked as covering an activity, and that crew slot can hold equipment. A booked project receives its own copy of the schedule and of each film. Editing that copy does not write back to the package or the library film.

The Content Builder is the timeline inside one film (`/films/[id]` and the booked-film editor). It is not a workspace that starts from the wedding day.

### 2. Relationship evidence

| # | Relationship | Status | Evidence |
|---|---|---|---|
| 1 | Moment belongs to an activity and a day | Working in the schedule | `PackageActivityMoment` → `PackageActivity` → `PackageEventDay`. Same shape on a booked project. |
| 2 | One activity in more than one film | Partially connected | `PackageFilmSceneSchedule.package_activity_id` can point many scenes at one activity. Nothing in the builder lists those films together. |
| 3 | One activity, more than one scene | Partially connected | Same schedule table. Generate creates one scene per activity per film, not a shared scene. |
| 4 | One schedule moment in more than one film | Partially connected | `SceneMoment.package_activity_moment_id` is not unique, so many film moments may point at one schedule moment. Generate copies a new film moment instead of sharing one row. |
| 5 | Film-specific edit of a shared moment | Missing as a workspace | Each film owns its own scene moments. There is no screen that shows “Vows in the ceremony film” beside “Vows in the highlights film.” |
| 6 | Montage versus real-time | Implemented, unverified in the browser | `FilmScene.mode` is `MOMENTS` or `MONTAGE`, with montage styles including Highlights. |
| 7 | Activity-level cameras and audio | Partially connected | Crew slots link to activities and carry equipment. That is not the film’s Camera 1 / Audio 1 coverage list. |
| 8 | Moment inherits activity coverage, with an override | Missing | Moment cameras live on the film moment. A new moment receives only the primary allocated camera. It does not inherit the activity’s set. |
| 9 | Content Builder shows the real schedule | Partially connected | With a package in the address, scene settings can show the day time and pick an activity. The timeline itself is the film, not the day. |
| 10 | Saves use the real relationships | Partially connected | Scene, moment, and coverage saves go to the film. The activity link is a schedule row. Booked films save on the project copy. |
| 11 | Scenes link to activities, not just names | Partially connected | Generate sets `source_activity_id` and the package schedule link, and reuses a same-named scene. A renamed activity does not rename the scene by itself. |
| 12 | Package plan transfers to a new booking | Implemented, database-verified for films and scenes | Clone copies the package film onto the project. Browser booking walk not completed this session. |
| 13 | Booked edits stay off the package and library | Implemented, database-verified | Deep clone, then an instance edit, left library film 1 unchanged. |
| 14 | Schedule edits preserve existing scenes | Implemented for generate | A second generate adds nothing. Other schedule edits are not proven to keep scene links. |
| 15 | Shared ceremony is not duplicated | Missing for picture | Highlights would get its own copied moments today. Audio layering can point at a source moment without copying it. |

Copied names are not treated as a link unless `package_activity_id`, `source_activity_id`, or `package_activity_moment_id` is set.

### 3. What deletion does today

Removing a moment from the package schedule calls `deleteActivityMoment`, which deletes `PackageActivityMoment`. The database then sets these links to null and keeps the film rows:

- `SceneMoment.package_activity_moment_id`
- `SceneBeat.source_moment_id`
- `SceneAudioSource.source_moment_id`

Music on the film moment, the beat’s name and length, and the audio source’s notes survive. Nothing records that the source was removed, so a beat that was never linked looks the same as a beat whose kiss was deleted. There is no relink action.

The same delete cascades the schedule moment’s subject actions (`PackageActivityMomentAction`) and its floor-plan overrides (`SpaceSlotMomentCamera`, `SpaceSlotMomentSubject`). Music, beat length, and audio notes survive only because their foreign keys are set to null. There is no confirmation screen and no restore.

Safe deletion, now required: the schedule remove does not issue that delete. It sets `removed_at` on the scheduled moment after a confirmation that lists every dependent film usage (film name, real-time or montage), subject action, floor-plan camera position, floor-plan subject position, and audio source. The moment, its actions, and its floor-plan positions stay in the database. Film pointers stay pointed at it, and those usages become Needs review. Restore puts the moment back on the schedule and clears review on usages that still point at it. Remove from one film deletes only that film usage. A catalogue remove does not set `removed_at` on any booked wedding.

Removing one film moment calls `SceneMoment` delete. That removes that film’s moment, its music, and its recording setup. It does not delete the scheduled moment, and it does not delete another film’s moment that points at the same kiss.

A booked wedding’s schedule moment is `ProjectActivityMoment`. Deleting it deletes only that row. Project film moments point at the library `SceneMoment` they were cloned from, not at the wedding’s own moment, so the wedding delete cannot mark the film edit.

Highlights creation copies the moment name into a beat and does not set `source_moment_id`, even though the beat column exists. Audio creation does set `source_moment_id`. A copied name is not a link.

### 4. Proposed experience

Open Ceremony and see its day, time, moments, the cameras and microphones for that activity, and every film that uses each moment. The Ceremony film lists those moments in schedule order. The Highlights film lists only the moments added to it, with its own length, music, and notes.

The First Kiss exists once on the Ceremony. Both films point at it. Changing cameras on the kiss changes what both films are filming. Changing the highlights length or music does not change the ceremony film or the schedule.

Inherit from Activity and Custom Coverage are shown on the scheduled moment. Restore inheritance copies the activity’s cameras and microphones again. A custom moment, including one with every camera removed, stays as saved.

Remove the kiss from the Ceremony schedule only after a confirmation that names the Ceremony film, the Highlights film, the subject actions, and the floor-plan positions that depend on it. The kiss leaves the schedule. The films keep their edits, marked Needs review, and those usages are not confirmed coverage. The kiss, its actions, and its floor-plan positions remain recoverable. Restore puts it back. Relink points a film usage at another scheduled moment. Remove from this film deletes only that film’s usage.

Remove the kiss from the Highlights film only, and the Ceremony, the Ceremony film, and any other film keep it.

A booked wedding follows the same rules on its own copy. Editing the catalogue package does not change weddings already booked.

### 5. Content Builder

Keep the film timeline. For the selected activity and for each moment, list every film that uses it, whether that use is real-time or montage, and the link state.

Three states, shown differently:

- Linked. The usage points at a scheduled moment that is still on the schedule.
- Not linked. The film element was created without a scheduled moment, or it is an older row whose pointer was already empty. This is not an error.
- Needs review. The scheduled moment was removed, or the pointer was lost after it had been set. This is not confirmed coverage.

Actions on a usage, where they apply: Relink, Remove from this film, Restore inherited coverage. Restore inheritance is on the scheduled moment, not on an unlinked film element. Do not add a second editor.

### 6. Coverage

Three layers, one equipment vocabulary. Slot keys already used by equipment notes (`camera-1`, `audio-1`) are the cameras and microphones.

- Day: crew slots and their equipment. A slot with no equipment is not available.
- Activity: which of those allocated slots cover the activity. Ceremony can use cameras 1 and 2 and both audio sources. Speeches can use cameras 1 and 3 and audio 2. This is the intended coverage, stored as slot keys on the activity. Crew-slot-to-activity assignment stays “who is there”, not a second camera list.
- Moment: Inherit from Activity, or Custom Coverage as an explicit set of those same slot keys. Empty custom means the equipment was removed on purpose.

Film tracks named Camera N and Audio N display that coverage inside a film. Shot type stays on the film usage. The primary-camera seed already written for a brand-new film moment remains only until the activity set exists; it must not overwrite Custom Coverage.

Changing a package activity updates that package’s inheriting moments. Changing a booked wedding’s activity updates that wedding’s inheriting moments. Neither write crosses the other.

### 7. One moment, two films

The scheduled moment is the source. A film usage points at it.

- Real-time scene linked to an activity: one usage per scheduled moment, in schedule order. A new scheduled moment appears there. It does not appear in a montage until added.
- Montage: a beat or scene moment with `source_moment_id` / `package_activity_moment_id` set, plus that film’s length, music, and notes.
- Audio: the existing `SceneAudioSource` link, with the same review behaviour when the source disappears.

Generate and the film-creation wizard must set the source id. A copied name is not enough.

### 8. Package and booked project

Booking still deep-copies the package onto the project. The copy includes activity slot coverage, each moment’s inherit or custom set, and each film usage’s link rewritten to the project’s own activity moment. After that, the project is independent.

Catalogue deletes do not mark or edit booked films. A delete on the booked wedding marks only that wedding’s film usages.

### 9. Code touched after approval

- Schedule moment remove and project moment remove: `schedule-package-activity.service.ts`, `schedule-instance.service.ts`. Return the dependency list, then set `removed_at` and mark linked usages Needs review. Do not delete the row.
- Film moment delete stays a single-film delete: `moments-crud.service.ts` and the instance moment service.
- Highlights and feature creation: `schedule-package-content-creation.service.ts` and `FilmCreationWizard.tsx`. Store the source moment id on beats.
- Generate: `generate-filming-scenes-from-schedule.ts`. Keep the existing source id, and do not copy a second wedding moment.
- Coverage reads and writes: activity slot keys, moment coverage mode, Content Builder scene and moment panels, `useFilmTrackSync.ts`.
- Clone: the existing project clone path, only to copy the new fields and retarget links onto project rows. No change to commercial booking rules.
- Content Builder: `packages/frontend/src/features/content/content-builder`, from `FilmDetailScreen` and `InstanceFilmEditorScreen`.

### 10. Data model

Approved only with this plan. Existing links stay. Add:

- Activity coverage slot keys on `PackageActivity` and `ProjectActivity`.
- `coverage_mode` (`INHERIT` or `CUSTOM`), custom slot keys, and `removed_at` on `PackageActivityMoment` and `ProjectActivityMoment`.
- `link_state` (`LINKED`, `UNLINKED`, `NEEDS_REVIEW`) on `SceneMoment`, `SceneBeat`, `SceneAudioSource`, `ProjectFilmSceneMoment`, and `ProjectFilmSceneBeat`.
- `ProjectFilmSceneMoment` and `ProjectFilmSceneBeat` gain a nullable link to `ProjectActivityMoment`. The old link to the library scene moment remains as trace of the clone, not as the live wedding moment.
- A new `ProjectSceneAudioSource` table, copied at booking from `SceneAudioSource`, so a booked wedding’s vows-over-montage link is its own row. Existing bookings are not backfilled from the catalogue.

Removing a schedule moment sets `removed_at` and `link_state` to `NEEDS_REVIEW` on usages that still point at it. It does not null those pointers and does not delete actions or floor-plan rows. `camera_subject_plan` stays an AI snapshot, not the live coverage. Existing rows whose pointer is already null stay `UNLINKED`.

### 11. Dependencies

Day blueprints and the package schedule own activities and moments. The package designer owns films and generate. Content Builder is the place those meet. Project schedule and project films are the booked copies. AI may suggest moments and must not create coverage or film usages on its own. Post-production reads the same film usages and must treat Needs review as not ready to deliver.

### 12. Batches

A. After the migration in section 17 is applied locally: store the source id wherever a film usage is created from a scheduled moment. Schedule remove confirms, sets `removed_at`, and marks Needs review. Relink, Remove from this film, and Restore to schedule. No coverage UI yet.
B. Activity slot coverage and moment inherit / custom, on the package and on a booked wedding’s own activities, with catalogue changes isolated.
C. Content Builder shows, on the existing timeline, which films use the activity and each moment, the real-time or montage treatment, and Linked, Not linked, or Needs review. Relink, Remove from this film, and Restore inherited coverage are on that same surface.
D. Real-time scenes follow the activity order. Montage stays a selection. New schedule moments enter the real-time film only.
E. Shot type, subjects, and editing tasks read the linked moment. A usage in review is not confirmed coverage.
F. Disposable package walk and a new booking. Do not touch historical project 133.

### 13. Verification

Automated tests for: two films pointing at one moment; remove from one film; schedule remove keeps the moment, its actions, and its floor-plan rows, and sets Needs review; an empty pointer stays Not linked; relink; restore to the schedule; custom coverage survives an activity change; inheriting coverage updates; a package change does not change an existing booking; a booking’s own activity change updates only that booking. Then one browser walk of the same story, including the confirmation list. Tests alone are not Verified.

### 14. Done

From the wedding day the studio can open an activity, see its cameras and microphones, see each moment, see which films use it and how, save, reload, and get the same plan. Removing a scheduled moment never discards a film edit. Removing it from one film never removes it from the wedding. A booked wedding stays independent of the catalogue.

### 15. Risks

A copied beat name being treated as linked. Marking every empty pointer as Needs review. An empty camera list meaning both “inheriting” and “removed”. Writing coverage onto film tracks per film and drifting between Ceremony and Highlights. Applying this migration to production before its history is cleared. Editing an existing migration file. Clone edits that spill into Agent 1 booking rules. The shared app being down, which blocks the browser walk but not the automated tests.

### 16. Decisions

| Decision | Status |
|---|---|
| Generate scenes explicitly, one per activity, booked weddings unchanged | Approved |
| New scenes stay empty unless the schedule already lists moments | Approved |
| New film moments use the primary allocated camera until activity coverage exists; a saved custom set is not overwritten | Approved, narrowed by the inheritance decision |
| Activity cameras and microphones: inheriting moments update; a custom moment keeps its choices, including equipment removed on purpose. Inherit from Activity or Custom Coverage, with restore. Multiple cameras and microphones. A booked wedding’s own activity can update its inheriting moments. A catalogue change never updates weddings already booked. | Approved 14 Nov 2026 |
| One scheduled moment can feed a Ceremony film and a Highlights film. The ceremony film follows schedule order. Highlights keeps its own edit. | Approved 14 Nov 2026 |
| Removing a scheduled moment keeps film edits, music, and notes, marks them Needs review, and they are not confirmed coverage until relinked or removed from that film. Removing a moment from one film does not change the schedule or other films. | Approved 14 Nov 2026 |
| Before that remove, show the films, subject actions, floor-plan positions, and other dependents. Keep those rows recoverable. Restore returns the moment to the schedule. | Approved 14 Nov 2026 |
| Content Builder distinguishes Linked, Not linked, and Needs review, and offers Relink, Remove from this film, and Restore inherited coverage. | Approved 14 Nov 2026 |
| Schema change is a new additive migration only, rehearsed locally, with the rollback in section 17. No production change, no rewrite of the 15 existing migrations, no reset. | Approved 14 Nov 2026. The coverage migration has been applied locally and must not be rerun. |
| Speeches is an activity. A section only groups activities. Ceremony does not need a section. Existing Reception rows stay activities until the studio splits them. | Approved 14 Nov 2026. Design is section 18. Not built. |

### 17. Migration proposal

Applied once to local development on 14 Nov 2026. Do not apply `20261114010000_moment_coverage_and_links` again on this database. The original 15 files from `0_baseline` through `20261113160000_reconcile_pushed_schema` stay byte-for-byte. Production was not inspected and is not a target. `migrate reset`, `db push --force-reset`, and `migrate resolve` against an old file are not part of this change.

One new migration, created with `prisma migrate dev --create-only` on local development only, after a read-only backup of the same kind as `.local/db-backups/2026-11-13-pre-recovery`. The SQL is additive.

| Change | Existing rows |
|---|---|
| `coverage_slots text[] not null default '{}'` on `package_activities` and `project_activities` | Every activity gains an empty list. Names, times, and crew assignments stay. |
| Enum `coverage_mode` (`INHERIT`, `CUSTOM`), column default `INHERIT`, plus `custom_coverage_slots text[] not null default '{}'` and nullable `removed_at` on `package_activity_moments` and `project_activity_moments` | Every moment stays on the schedule, inheriting, with no custom slots. Names, notes, `camera_subject_plan`, actions, and floor-plan rows stay. |
| Enum `moment_link_state` (`LINKED`, `UNLINKED`, `NEEDS_REVIEW`) on `film_scene_moments`, `film_scene_beats`, `scene_audio_sources`, `project_film_scene_moments`, `project_film_scene_beats` | Backfill `LINKED` where the source pointer is already set. Every other row stays `UNLINKED`. No pointer is cleared. Music, duration, and notes stay. |
| Nullable `project_activity_moment_id` on `project_film_scene_moments` and `project_film_scene_beats` | Null on every existing booked film usage. Historical project 133 is not rewritten to match its catalogue. |
| New empty table `project_scene_audio_sources` | No existing row is copied into it. Later bookings copy audio sources. Weddings already booked are left as they are. |

Nothing in the migration deletes a row, updates a name, or changes an existing foreign key.

Rollback is a forward-fix only if the new columns have been used by the app. Before that, the down SQL drops `project_scene_audio_sources`, the new columns, and the two enums, in that order. Tables and columns that exist today are not in the down SQL. If the down SQL cannot be applied because Prisma has already recorded the migration, a later migration drops only those new objects. The 15 historical files are not edited to force a checksum change.

Local apply happens only after the generated SQL matches this table and `prisma migrate diff` from the database to the schema is empty apart from this change. Production waits until its own migration history has been cleared by a separate, explicit decision.

### 18. Optional sections

Approved 14 Nov 2026 and built. Migration `20261114120000_optional_schedule_sections` was applied once to development port 51214 on 14 Nov 2026. Backup: `.local/db-backups/2026-11-14-pre-sections` (236 tables, 6268 rows). The SQL was rehearsed by `migrate deploy` on an empty database at port 51247, which was then stopped. The file adds heading tables and a nullable pointer. It does not update existing activities, moments, film links, or camera assignments, and it does not rerun the coverage migration.

After apply, package 595 still has Reception as one activity (id 435, 6 moments, no section). Ceremony on that package still has its four coverage slots. Project 133 still has 1 scene and no sectioned activities. A later transaction moved a different Ceremony under a temporary heading, removed the heading, confirmed the moment was still there, and rolled back.

`20261114023000_inquiry_column_location_intelligence` is still pending. It was not applied to development.

The running API answered on port 3002, and `prisma generate` could not replace the query engine because that process holds the file. The new section routes and the regenerated client are not loaded. The browser walk, section editing in the app, and a real booking are not done. This is not Verified.

The schedule the studio wants is Event → Day → optional Section → Activity → Moment. Reception is a section of the wedding day. Speeches is an activity inside that section, with its own cameras, microphones, crew, films, and moments, such as Best man’s speech. Drinks reception, Wedding breakfast, First dance, and Evening party are further activities in the same section. Ceremony stays an activity with no section above it.

Today there is no section. `PackageActivity` hangs directly on `PackageEventDay`. Moments, coverage slots, crew assignments, floor-plan assignments, and `PackageFilmSceneSchedule.package_activity_id` all point at that activity. The wedding-day starter in the day designer stores Speeches as one moment of the Reception activity. A booked project copies those activity rows. Film scenes are generated from activities, not from a group above them.

A section is a label and an order on the day. It does not own coverage, crew, moments, or a film scene. The activity remains the thing that is filmed.

**Data, when this is built.** One new table on the package day, one on the booked day, and one on the day-blueprint day. Each row is a name, an order, and optional start and end times. `PackageActivity`, `ProjectActivity`, and `DayBlueprintActivity` gain a nullable section pointer. Deleting a section sets that pointer to null and leaves the activities where they are. No existing activity, moment, film link, coverage list, or camera assignment is updated. In particular, a current Reception activity is not turned into a section, and its Speeches moment is not moved. Package 595 and project 133 stay as they are.

New packages created after the day-designer starter changes get Reception as a section and Speeches as an activity. A studio that wants the same split on a package that already exists does it as an explicit edit: add the section, add the Speeches activity, and move or recreate the moments. That edit is not part of the migration.

**Screens.** The day timeline and the activity list show a section heading only when an activity has one. Ceremony continues to appear as a single row. The day designer’s wedding starter offers the Reception section and its activities, and Speeches is no longer a moment suggestion under one Reception block. Coverage, crew, and “Inherit from Activity” stay on the activity. The Content Builder does not gain a second timeline. When a moment’s activity sits in a section, the existing connection panel can show that section name beside the activity. Generate filming scenes still makes one scene per activity. A Reception section does not become a scene. A Speeches activity can.

**Booking.** The existing activity copy gains the section pointer. Sections are copied first, then each new activity points at the new wedding’s section. An activity with no section copies exactly as it does now. A catalogue change still does not rewrite a wedding already booked.

**Not in this change.** A second activity tree. Coverage or crew stored on the section. A film scene whose source is the section. An automatic split of saved Reception rows. A rewrite of the coverage migration or of the original 15 migrations.

### 19. Browser evidence — 15 Nov 2026

Native PostgreSQL 17 is the development database. `pnpm db:check` printed `native-dev`. All 18 migrations were already applied. None were rerun. Project 133 and library film 1 were not edited. Package 595 was not edited. The disposable package is **PF section walk**, id 628.

| Check | Result |
|---|---|
| Wedding starter | Reception is a section. Speeches is its own activity, with Best man's speech, Father of the bride's speech, and Maid of honour's speech. Ceremony and Send-off sit outside the section |
| Section removal | Remove heading cleared the section and left Speeches and its three moments in place |
| Section restore | Reception was added again and Drinks reception, Wedding breakfast, Speeches, First dance, and Evening party were moved back into it. Send-off stayed outside. A recreated heading was landing after Send-off; the day layout now places a heading with its earliest activity. That layout test passed |
| Coverage | Ceremony saved camera 1, audio 1, and audio 2. Speeches saved audio 1 and audio 2. First kiss stayed Custom Coverage on camera 2 only |
| Inheritance | After Ceremony lost camera 2, Exchange of vows still showed Inherit and followed the new activity set. First kiss stayed on camera 2 |
| Ceremony film | Activity film “Ceremony Film, PF section walk” (film 266) created in the wizard: one Ceremony scene, seven moments, First kiss linked to scheduled moment 213, duration 60 seconds. The first attempt failed because scene creation inserted those moments twice. The second create succeeded in the browser |
| Highlights placement | Film 268’s First kiss beat is on Getting Ready Montage because that create request named scene 0. A later create, film 269, picked First kiss inside the Ceremony Highlights card only. The beat was stored on Ceremony Highlights, sourced from scheduled moment 213, and linked. Getting Ready on that film stayed empty. Film 268 was left where it was |
| Content Builder | Opening First kiss in the Ceremony film shows Custom Coverage camera 2, both realtime Ceremony films as Linked, and the Highlights beat with its own scene and Montage treatment. Opening the Highlights film shows the same scheduled moment as Montage. A sourced beat is now marked Linked when it is created. Ceremony has no section, and the panel says Ceremony |
| Speeches coverage | Speeches still has the two microphones and no camera. The activity detail shows that no camera is covering it, and no camera was assigned |
| Remove and restore | Removing First kiss asked for confirmation and named the realtime films, both Highlights films, zero subject actions, and zero floor-plan positions. After confirmation the moment left the schedule, custom camera 2 and the 60-second edit remained, and every usage became Needs review. Restore put the moment back and returned those usages to Linked |
| Relink and remove from one film | Relink on the Ceremony film pointed that film’s First kiss usage at Signing and left the Highlights beats on First kiss. The Ceremony usage was then pointed back at First kiss. Remove from this film on film 269 deleted only that Ceremony Highlights beat. The schedule moment and the other films stayed |
| Reload | After a reload, First kiss is still on the Ceremony film and on film 268’s Getting Ready Montage, both Linked, still custom camera 2. Film 269’s beat stayed removed |
| Independent edits | Ceremony film 266, scene moment 376: 36 seconds, music “Canon in D”, note “Hold the kiss. Do not cut to the guests until they separate.” Highlights film 268, beat 166: 12 seconds, still on Getting Ready Montage, scene music “Holocene” by Bon Iver. Both stay linked to scheduled moment 213. First kiss remains Custom Coverage on camera 2. A montage beat has no notes field, so the editing note is on the Ceremony moment only. Both films were reloaded and the values stayed. The Ceremony duration is unchanged by the Highlights edit |
| Booking and catalogue isolation | Inquiry 665, package 628, became project 332. Two draft estimates both totalled £1,367.59. Primary estimate 432 (AUTO-665) was used because its 50/50 is £683.80 plus £683.79. Duplicate EST-B4F6 (433) was left in place; its displayed schedule is £683.80 plus £683.80. Quote 235, proposal 234, and signed contract 234 use pounds. The booked day has Reception, Speeches as its own activity, ceremony coverage camera 1 plus two microphones, Speeches on microphones only, and First kiss custom camera 2. Ceremony film 861 and Highlights film 863 point at project moment 776, not catalogue moment 213. Ceremony First kiss is 36 seconds with the kiss note. Highlights First kiss is 12 seconds on Getting Ready Montage. Changing the booked beat to 13 seconds left catalogue beat 166 at 12. Changing the catalogue beat to 14 left the booked beat at 12. Both were restored to 12. Canon in D and Holocene did not copy. Inquiry 662 and project 331 were not used |
| Film 529 shot list | Re-opened read-only. The shot list shows Ceremony and the Vows moment. The floor plan still says no space is assigned. Project 133 has no floor-plan slots, and none were added |

This is not Verified and not Release Ready.

Remaining before Verified:

- Agent 3 needs to apply `packages/backend/prisma/migrations/20261115115404_booked_film_music_and_beat_notes/migration.sql`, then `pnpm db:generate`. It is additive. It adds nullable `notes` on `film_scene_beats` and `project_film_scene_beats`, creates `project_scene_music` and `project_moment_music`, and copies existing catalogue music onto booked scenes and moments by `source_scene_id` and `source_moment_id`. It does not update catalogue music, film names, or project 133's schedule. Do not apply it from this task.
- Agent 3 applied that migration on 15 Nov 2026. Scene 866 is Holocene / Bon Iver and moment 898 is Canon in D, both on project 332. A later Event Plan pass saved and then cleared artist "Pachelbel" on moment 898 and beat note "Check note" on beat 67. Both rows are back to the copied values. Catalogue music was not written.
- Still open before Verified: relink, and Remove from this film, on a disposable filmed moment. Do not do that on project 332's ceremony or highlights rows.
- Closing the moment editor used to save. Cancel, Escape, and the close icon now discard. Typing 99 seconds on the booked First kiss and cancelling left the stored duration at 36.

Checked on 15 Nov 2026, project 332, without repeating the booking:

- The First kiss connection panel reads "Ceremony Film, PF section walk · Ceremony · Real-time · Linked" and "PF section walk — Highlights · Getting Ready Montage · Montage · Linked". It no longer says Wedding film for both. Custom coverage is still camera-2. The ceremony row is still 36 seconds with the kiss note.
- The schedule grid counts activity coverage. Ceremony is cameras 1 and audio 2, with no missing-video warning. Speeches is cameras — and audio 2. The Speeches panel still says no camera is covering it. First kiss stays Custom Coverage on camera 2. Ceremony's activity count stays 1.

Commercial discrepancy for Agent 1, not edited here: estimate 433's preview shows two £683.80 instalments (sum £1,367.60) against a £1,367.59 total. Estimate 432, the one quoted and signed, shows £683.80 and £683.79. `PaymentScheduleRows` rounds each 50% on its own when no milestones are stored. `allocatePercentAmounts` in `packages/shared/src/pricing.ts` already puts the leftover penny on the last instalment, and Payment Terms plus the payment-schedule service use that. Quote 235 and contract 234 used estimate 432.
