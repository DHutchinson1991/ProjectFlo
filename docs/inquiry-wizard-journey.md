# Inquiry wizard journey review

Recorded 12 Nov 2026. The shared customer accounts and inquiry 397 stay as they are. This page does not replace the wizard.

## Approved direction

1. The occasion list shows only the types enabled for the selected brand.
2. Public visitors see the existing branded welcome screen before occasion selection. That screen already exists on the studio route. The public route still starts on occasion.
3. An inquiry can be submitted with no package. "Decide later" stays for bespoke work.
4. The wizard stays a designed flow. Questions, options, conditions, and field mappings that belong to a screen become configurable through the existing template. The screens are not replaced by a generic form.

## Occasions and packages

The public share loads `package_sets` for the template's brand. Each set has an `event_category`. The occasion cards are the distinct categories on those sets. Wedding and Birthday appear for Moonrise because those sets exist. Corporate does not, even though the screen code knows the word.

A set can exist without a package in its slots. Birthday did: the occasion was offered, and the package step said none were available. "Decide later" is the way through that step.

Later package cards are active `service_packages` whose category string matches the chosen occasion. The date does not filter them. `brands.service_types` is not what this list reads.

## Screen and template

The public and studio flows are hardcoded screens. The template's question rows are stored and are not what those screens render. `condition_json` is saved and not evaluated. Discovery, inside an inquiry, is the place that renders template questions.

| Screen | Stays designed | Can be driven by the template |
|---|---|---|
| Welcome | Layout, brand mark, motion | Headline, subtitle, button, time estimate. Already read from welcome settings |
| Occasion | Card layout | Which categories, label, icon, description |
| Date | Calendar and season layout | Whether a flexible date is offered, season names, year span |
| People and contact | The step structure for a wedding, birthday, or other occasion | Prompts, required flags, role options |
| Venue, guests, budget, source | The picker layout | Options and whether the step is shown |
| Package | Package cards and "Decide later" | Which packages, empty-state copy |
| Payment | The schedule cards | The brand's active payment templates. Already loaded that way |
| Call | The offer layout | Whether a call is offered |
| Summary | The review layout | Which answers are shown, from the field keys |

## Stage 2: Event date

Opened on the public Moonrise wizard after Birthday was chosen. Title: "When is the Birthday?"

The calendar is a month view. Continue is blocked until a date is chosen. "I don't have an exact date yet" switches to Spring, Summer, Autumn, and Winter, plus 2026 through 2029. Choosing Summer 2026 shows "Estimated timeframe / Summer 2026". "I know my exact date" returns to the calendar.

Two values are written:

- `wedding_date_approx` — the label, such as `Summer 2026`. Cleared if a calendar day is picked.
- `wedding_date` — a real day. A season writes the first day of that season. Summer 2026 becomes 1 June 2026. Winter uses December of the previous year, because December is stored as month 11 and the code subtracts a year when that month is first.

The inquiry column `inquiries.wedding_date` receives `wedding_date`. The season label stays in the submission JSON. The summary shows the label when it is present, and the formatted day otherwise. The command centre can read both. Crew conflict and date conflict checks use only `inquiries.wedding_date`. They do not know the date was a season placeholder. Inquiry conflicts are not limited to the brand. Project conflicts are.

Packages do not change because of the date. The booked project later copies `inquiries.wedding_date` onto the project and the schedule.

Limits seen in the code and on the screen:

- A flexible date still occupies one calendar day downstream.
- The date step does not check whether that day is already booked.
- Past days can be selected. The calendar shows them.
- Seasons and the four-year span are fixed in the screen, not in the template.

## Decisions still open for this stage

These were answered on 12 Nov 2026. See the implementation note below.

1. A season stays a label. It is not written into `inquiries.wedding_date`.
2. Only an exact date is used for conflicts, reservations, and booking.
3. Seasons stay Spring, Summer, Autumn, and Winter. A brand can set `booking_horizon_months` in brand settings. The default is 36. Public inquiries cannot use a past day.
4. A studio operator can enter a past date when creating or editing a record. The public form cannot.

## Date states in place

`inquiries.date_state` is Exact, Approximate, or Unknown. `event_timeframe` keeps the season label, including after an exact day is chosen later. Existing rows that already had a day, including inquiry 298 and inquiry 397, were marked Exact and their days were not changed.

Booking an inquiry now requires an exact day. A season or an unknown date cannot become a project. The public calendar still blocks past days, and the server rejects a past public date as well.

## Stage 3: Who the inquiry is for

Approved and in the existing wizard as of 13 Nov 2026. The screens, chips, and Back / Continue bar are unchanged. Birthday inquiries still ask **Are you the birthday star?** and keep that person's name as text.

### Wedding

After the date, the wizard still asks **First, what's your name?** The next screen is **Are you one of the people getting married?** Yes or No is required.

Yes keeps that name and asks **What's your partner's name?** once. The partner's first and last name may be left blank.

No asks **What's your relationship to the couple?** and **Tell us about the happy couple**. The relationship uses the existing list (Wedding Planner, parents, and the rest). Both people's names may be left blank, together or one at a time. Couple type is optional and only changes the field labels.

Those answers stay on the submission. The wizard does not create a contact, an account membership, a contract signer, or portal access for a partner or for the couple. The inquirer's own email, on the later contact step, is still the only person the inquiry is filed under. A brand-new email still gets one Individual account. A known email does not.

### Returning people

A public submit always answers `{ received: true }`. The page says **All done! Your inquiry has been submitted. We'll be in touch soon.** It does not open a portal, show a meeting link, or name an account. That is the same sentence for a new email and a known email. A portal link or a missing one would tell the visitor which of those they are.

| Situation | What the public response does | What the studio keeps |
|---|---|---|
| New email | The same confirmation | New contact, new Individual account, new inquiry |
| Email already on one or more accounts in this brand | The same confirmation. No account names | The inquiry is filed on the existing contact and is not attached to an account. Review notes list the account ids for the studio to confirm |
| Email belongs to another brand | The same confirmation. No brand name | No inquiry is created, so the other brand's contact is not reused. The submission is kept with a note that the email matches someone outside this brand |
| Someone enquiring for another person | The same confirmation | Only the booker's email can become the contact. Partner and couple names stay on the submission |

The contact's name is not overwritten when the email already exists. Eight submits from one address in fifteen minutes get **Please wait a moment and try again.** Account-selection errors that still include names are for the studio create path. If one reaches the public route, the response is **We could not complete that submission. Please try again.**

A same-brand match is visible on that inquiry's review notes. A cross-brand hold has no inquiry, so it is not on an inquiry review screen. The submission row is the record until the studio confirms a link. Linking still needs a signed-in studio user or a verified login. An unverified email match is not enough.

### Tests

`public-email-match.spec.ts`, `public-submit-limit.spec.ts`, `inquiry-crud.public-account.spec.ts`, and `inquiry-wizard-link.service.spec.ts` cover one account, several accounts, another brand, a reused contact, and the original partner answers. The public Moonrise wizard was walked for Yes with a blank partner name, and for No as a wedding planner with both names blank. Both reached **Where's the ceremony?**

## Stage 4: Venue

Approved and in the existing wizard as of 13 Nov 2026. No schema change. The search, the area map, and the wizard chrome are the ones already there.

The step opens with **I know the venue**, **I know roughly where**, and **We haven't decided yet**. A picked search result is customer-confirmed: the name, address, and coordinates stay on the submission, and no `LocationsLibrary` row is created. A name typed without a pick is proposed, and its coordinates are cleared. A map tap stores the area label only. Unknown continues.

Every wedding then asks **Is the reception at the same place?** Yes reuses the ceremony answer, including when that answer is still unknown. No opens the same three choices for the reception. Not sure yet leaves the reception undecided. Birthdays keep one location step.

The Leaflet tiles now come from OpenStreetMap. The Carto voyager URL was drawing an API-key watermark.

A public place is written onto an empty schedule slot as text when a package already has slots. It is not geocoded and it is not filed in the location library. An area, an unknown place, or a reception that is different or undecided is not copied onto every activity.

### Earlier inspection, superseded

The notes below describe the venue step before the three choices and the reception question were added. The behaviour in the opening of this stage replaces them.

### Current customer experience

A wedding asks **Where's the ceremony?** A birthday asks **Where's the party?** The subtitle says the answer helps plan travel and logistics for the crew. The step can be skipped, so a confirmed venue is not required.

The first view is a search box. Four labels sit under it: Hotel name, Church or chapel, Restaurant, Barn or estate. They are hints, not searches. **I don't have a venue yet** leaves the search and opens a map of the UK. The map says to tap a general area. **I have a venue — search for it** returns to the search. A chosen search result replaces the form with a satellite picture and the place name. A tapped area replaces the map with a **General area** card.

### What already exists

Approximate area selection is partly built. `UKRegionMap` is a Leaflet map centred on the UK. A tap calls Nominatim reverse geocode and stores the label in `venue_region`, then clears the venue name, address, and coordinates. On 13 Nov the Carto tiles drew the country and stamped **API KEY REQUIRED** across them. The tap-to-name path is there. The basemap is not reliable. A new map is not required.

Search uses Photon, biased toward the middle of Britain, and keeps the first eight matches. Choosing one stores `venue_name`, `venue_details`, `venue_address`, `venue_lat`, and `venue_lng`. Typing without choosing a row still writes the typed text into `venue_details`.

The location library already has `LocationsLibrary.precision` of `EXACT` or `APPROXIMATE`. Studio address cards can set that. A package can hold up to five location slots, and activities such as Ceremony and Reception can sit on different slots. The intake template already has `ceremony_location` and `reception_location`. The public screen never asks the second question.

There is no mileage or travel-cost calculator. Coordinates feed maps, floor plans, and the schedule label. The travel sentence on the venue step is a promise the product does not calculate yet.

### What a public answer does today

```mermaid
flowchart TD
  answer["Wizard answers in the submission"] --> match["Name match or new LocationsLibrary row"]
  match --> slot["One name copied onto every activity on the day"]
  area["venue_region only"] --> kept["Kept on the submission"]
  kept --> ignored["Inquiry venue card and slot prefill do not read it"]
```

Both prefill paths create a library row when they have a place name, and they mark it `EXACT` when geocoding returns coordinates. `applyVenueToDay` then writes that one name onto every activity on the day. A rough area is not turned into a library row, because prefill never reads `venue_region`. It is also missing from the inquiry venue card, which reads `venue_name`, `venue_details`, and `ceremony_location` only.

### What shipped

The screen keeps its type, search, and map, and opens with three choices:

1. **I know the venue.** The current search. A selected result is a customer-confirmed place. A name typed and not selected is a proposed place and stays text.
2. **I know roughly where.** The current map. The label stays in `venue_region`. Coordinates are not stored, so the area is not an exact venue.
3. **We haven't decided yet.** Clears the place fields and continues.

For a wedding only, one follow-up: **Is the reception at the same place?** Yes copies the ceremony answer. No asks the same three choices once and stores them on `reception_location` or a reception area field already available as response text. A birthday, and any other single-place event, stops after the first place.

A public submit must not create a `LocationsLibrary` row and must not set `precision` to `EXACT`. A name that matches an existing library record can be noted for the studio, the same way a returning email is noted. The studio confirms the link. An area stays text until someone in the studio files it as `APPROXIMATE`.

No new table or column. Certainty can live on the submission JSON beside the fields that already exist. The Carto watermark is a tile-address change on the map that is already there, not a new map.

### Definition of done

- Continue works with no place, a selected venue, a typed unmatched name, or an area.
- A selected venue keeps its name, address, and coordinates on the submission and does not create a library row.
- An unmatched name and an area are still on the submission after submit.
- An area has no coordinates and is not shown as a verified venue.
- A wedding can keep one place or add a reception place. A birthday asks once.
- The wizard chrome, search, and map stay. Guests still follow the venue.
- No Prisma migration.

### Decisions, now approved

The four questions that were open here were approved and built: a selected result is customer-confirmed and stays off the location library, an unmatched name is kept, the existing map uses OpenStreetMap tiles, and every wedding is asked about the reception even when the ceremony place is unknown.

## Stage 5: Guests

Approved and in the existing cards as of 13 Nov 2026. No schema change.

The wedding cards are still Intimate, Classic, Grand, and Epic. The birthday cards are still Small, Medium, Large, and Big Party. Both gained **We're not sure yet**. Skip still leaves the step blank, and that blank is not the same as the not-sure answer.

The customer's range or not-sure answer stays on the submission. A range is copied to `inquiries.guest_count`. Not sure and Skip leave that column empty. A closed range such as 50 – 150 can be shown on the inquiry as a planning estimate (the midpoint). "Under 50" and "300+" stay words. Neither becomes a confirmed headcount.

A package's typical guest count is no longer written into the customer's answer. The studio enters an exact number in **Confirmed headcount** on the inquiry, which is stored on the submission as `confirmed_guest_count` and does not replace the range. The project field of the same name accepts only a plain integer. Package cloning uses that integer for the Guests schedule subject. A range no longer becomes that subject's count.

The Guests subject remains a group count on the schedule, not a named person. Quotes and invoices still do not read the guest count.

## Stage 6: Contact

The fields were not redesigned. On the public wizard this screen now comes after the package choice, so a visitor can look at packages without an email. The studio wizard already asked for contact at the end.

The screen is still **Where should we send your recommendation?** The subtitle says the details will not be shared. The fields are first name, last name, email, and phone. First name and email are required. Last name and phone are optional. A blank last name is stored as an empty string. It is not replaced with the placeholder surname Lead. Those values become the inquirer contact. The returning-email rules from Stage 3 still apply: a known address is not attached to an account from this form, and the public response stays a generic confirmation. A not-sure guest answer does not change this screen.

## Package recommendations

The first version is in the existing package screen as of 13 Nov 2026. No schema change, and LM Studio is not used.

Public visitors reach the package fork before they are asked for an email. Budget is optional. Browse Our Packages, Decide later, Build your own, and Design it with us are all available. Design it with us is one note, and it does not create a price. Switching paths keeps the answers already entered.

Matching uses only active packages for this brand and occasion. A catalogue tier is not treated as a reason to prefer a package. Guest counts are not used to rank, because a package’s typical guest count is not a suitability range. A budget with an upper limit marks each declared price as inside or above that limit. Above-budget packages stay visible.

One package, or several that the budget does not separate, is shown as the package or packages on offer, not as a personalised best fit. Moonrise’s single wedding package uses that wording. One package inside the range and another above it is named as the fit, with the price difference stated. No package, or every priced package above the range, offers the bespoke routes and does not select a package. The result is stored on the submission as `package_recommendation` when the inquiry is sent. `recommendedId` is not written as the customer’s selection. The customer’s own answers are not replaced, and prices are not changed.

A second click on the selected budget clears it. Changing the occasion clears a selected catalogue package and its payment plan. Leaving Browse Our Packages does the same. Payment terms are pre-filled only when the selected package names its own schedule and that schedule is active. The brand default is not applied. Decide later, Design it with us, and Build your own stay empty.

## Migration recovery

Local history was repaired on 13 Nov 2026 without replaying SQL and without a reset. `0_baseline` was not rewritten. The evidence, the new forward migration, and the production plan that has not been executed are in [database-migration-recovery.md](database-migration-recovery.md). Do not deploy that migration to Render until the production inspection in that document is done.

## Public screen order

Confirmed in the running wizard on 13 Nov 2026. The public route starts on the occasion. There is still no welcome screen.

Wedding, browse packages: occasion, date, names and role, venue, reception, guests, fork, budget, packages, contact, payment preference, notes, referral, discovery-call offer, review.

Birthday, design it with us: occasion, date, birthday-star question, venue, guests, fork, brief, contact, payment preference, notes, referral, discovery-call offer, review. Budget is not asked on this path. A birthday asks for the place once.

Build your own replaces the package screens with the existing builder. The public builder lists activity presets and does not mount the studio day-blueprint or AI controls. It does not create a service package. Wedding presets are present. The birthday template currently has none, so that builder says no presets were found and can still continue. Nothing is pre-ticked.

## Studio screen order

Confirmed on the signed-in route `/inquiry-wizard` on 13 Nov 2026, brand Moonrise Films. The studio shell stays around the wizard. There is a welcome screen. Contact is after the discovery-call offer and immediately before review. Past dates are allowed. Create Inquiry is on the review and starts checked.

Wedding, browse packages: welcome, occasion, date, name, role, partner, ceremony, reception, guests, fork, budget, packages, payment, notes, referral, discovery-call offer, contact, review.

Exact date is a calendar. Approximate date offers Spring, Summer, Autumn, and Winter with a year. Unknown date is a separate choice and does not write `wedding_date`. Ceremony choices are a known venue, a rough area, and not decided. Reception can be the same place, a different place, or not sure. Guest cards match the public wedding cards, including We're not sure yet.

The occasion cards come from each package set’s category. Wedding and Birthday both appeared after that mapping. The studio builder and Design it with us are on the fork. This visit did not enter the builder, so it did not create a catalogue package.

There is no contact search on the contact screen. First name and email are required. Last name and phone are optional. A contact who already belongs to more than one account is not chosen automatically. The submit response lists the accounts and the user picks one before the next submit. One matching account is linked. A new email creates the contact and an Individual account.

Reload returns to the welcome screen. Answers are not stored until submit. The review Submit button was left unpressed. The browser walk email was not stored.

## Verified on 13 Nov 2026

Inquiry 463, wedding, new address `alex.wizard.a.20261113@example.com`. Unknown date, guest range 50 – 150, package 1 selected by the customer, budget £2,500 – £5,000, notes “Please film the speeches.”, lead source Instagram. `wedding_date` is null and `date_state` is Unknown. The recommendation outcome is `available`, the headline is “The package we offer”, and `recommendedId` is null. A new Individual account 364 was created and the inquiry is linked to it. The public confirmation did not name the account. The contact last name on this row is still Lead, because that placeholder was in the server at submit time. Later submits store a blank last name.

Inquiry 496, birthday, new address `casey.wizard.b.20261113@example.com`. Design it with us. The brief and “Please avoid flash.” are both on the submission and in `inquiries.notes`. No package is selected. The recommendation outcome is `bespoke`. Date and guest state are unknown. Last name and phone are empty. Account 397 was created for this new address. The review screen showed “Not decided yet” for the date and venue, and “We're not sure yet” for guests. `inquiries.guest_count` on this row is an empty string because the server still copied the raw answer. Inquiry 529, submitted after that change, left the column null.

`package-recommendation.spec.ts`, `package-offer.spec.ts`, `wizard-response-facts.spec.ts`, `inquiry-crud.public-account.spec.ts`, and `inquiry-wizard-link.service.spec.ts` passed together: 37 tests. The multi-package, equal-fit, no-package, brand, and stale-id cases are in those fixtures. Moonrise still has one wedding package, so those cases were not walked in the browser.

Inquiry 595, studio wedding, new address `morgan.studio.e.20261113@example.com`. Contact 694, last name Hale, phone empty. Individual account 496, brand 1, and `client_id` 496. Date Unknown, ceremony unknown, reception unsure, guests 50 – 150, budget £2,500 – £5,000, package 1 selected, recommendation outcome `available`, headline “The package we offer”, `recommendedId` null. Notes and lead source Referral / Studio desk are on the inquiry. No payment preference. Draft estimate 331 exists because a package was selected. No project.

Inquiry 596, studio wedding for the existing Alex address. Contact 562, surname still Lead. `client_id` 364, the only account. Date Approximate, Summer 2027, `wedding_date` null. Selected package `none`, `selected_package_id` null, no estimate, no project.

Riley Quinn, contact 529, belongs to Pass Two and Case Studio. A studio submit without an account returned 409 `ACCOUNT_SELECTION_REQUIRED` and the inquiry count did not change. Inquiry 529 still has `client_id` null.

## Where a bespoke brief goes

```mermaid
flowchart TD
  brief[Customer brief or builder answers]
  submission[Submission JSON]
  notes[Inquiry notes]
  card[Package card]
  scope[Studio scopes a package]
  estimate[Estimate and quote]
  plan[Project schedule]

  brief --> submission
  submission --> notes
  submission --> card
  card --> scope
  scope --> estimate
  scope --> plan
```

The brief and the builder answers are kept on the submission. Design it with us also copies the brief and the extra note into the inquiry notes. The package card reads `bespoke_brief` from the submission and labels the path Design it with us. Nothing in that path selects a package or writes a price. Scoping, the estimate, and the project schedule still start when the studio agrees a package. Those later steps were not run for 463 or 496.

The public builder does not create a catalogue package. The studio builder can. That difference stays.

## Journey status

| Connection | Status |
|---|---|
| Public wedding through package, contact, and submit | Working. Inquiry 463 |
| Public birthday, Design it with us, through submit | Working. Inquiry 496 |
| Recommendation reasons on the public package screen | Working for the single Moonrise package. Other catalogue shapes are fixture-tested |
| Unknown date, venue, and guests | Working. Inquiry 529 stored an unknown guest answer as a null `guest_count` |
| Public Build your own through submit | Working. Inquiry 530. Ceremony and Speeches, feature film, ceremony film, one videographer, one camera. No package id |
| Returning customer | Working. Inquiry 529 reused contact 562, left the surname, and did not attach account 364. The public confirmation did not name the account |
| Studio wizard | Working through submit on the API. Inquiry 595. The signed-in screens were walked through review and Submit was not pressed. The command centre is a separate owner |
| Discovery, estimate, quote, and project for 463 and 496 | Not started. Both inquiries are New |

## Decisions locked (3 Dec 2026)

1. Public welcome ships on the public route (same Welcome screen as studio).
2. Discovery-call offer copy is softened so it does not overclaim personalised plans or 48-hour booking rates.
3. Public Build your own stays submission-only. It does not create a catalogue package. The studio builder can.
4. Birthday builder gets activity presets (mirror wedding preset shape). Public submit still does not create a package.
5. Budget stays only on Browse Our Packages.
6. Payment step: when a selected package has its own active plan, show only that plan. Otherwise show active brand schedules (bespoke / decide-later / build).
7. Existing contacts whose last name is already Lead are left as they are. A later real last name can replace it. A blank last name does not.
8. Partner and couple names stay on the submission. They are not auto-created as contacts, signers, or portal users.
9. Venue copy does not promise travel-cost calculation. No mileage calculator in this pass.
10. Customers list backfill must not auto-link inquiries left unlinked for account confirmation.
11. Studio can skip discovery with a required reason; that completes `schedule_discovery_call`. Declined intake alone does not.
12. Template-driven wizard screens stay deferred. Discovery remains the template-question surface.
