# Business workflows

Implemented means the screen and the API module both exist. Unverified means this pass did not complete that step with saved data. Broken means a step failed when exercised. See [verification-log.md](verification-log.md) before treating a solid arrow as a passing test.

## 1. Inquiry to booked project

This is the business spine. The deal bar on the inquiry is Package, Estimate, Quote, Proposal, Accepted, Contract.

```mermaid
flowchart LR
  Couple["Couple opens /inquiry-wizard"] --> Inquiry["Inquiry /inquiries/id"]
  Inquiry --> Package["Package and its payment terms"]
  Package --> Estimate["Estimate from package lines"]
  Estimate --> Quote["Quote totals match estimate"]
  Quote --> Proposal["Public /proposals/token"]
  Proposal --> Accept["Accept sticks"]
  Accept --> Sign["Sign /sign/token"]
  Sign --> Project["Project keeps client, date, package"]
```

| Step | Route or API | State |
|---|---|---|
| Wizard | `/inquiry-wizard`, `api/inquiry-wizard` | Welcome settings now use `/api/brands/:id/...`. Inquiry 298 was not created by a new submission. |
| Command center | `/inquiries/[id]`, `DealReadinessBar` | Inquiry 298 is Booked. Package through Contract were completed. |
| Package | `service_packages.payment_schedule_template_id` | Pass 2 Wedding Package uses the 50/50 template. Selecting a package copies that default onto an unsigned inquiry. |
| Estimate | Inquiry tab, `api/inquiries/:id/estimates` | Estimate 166 is £1,151.97. Milestones are £575.99 and £575.98. |
| Quote | Proposal tab, `api/inquiries/:id/quotes` | Quote 166 is primary and matches the estimate. |
| Proposal | `/proposals/[token]`, `api/proposals/share` | Proposal 166 was accepted. Greeting is "Dear Pass Two,". |
| Contract | `/sign/[token]`, `api/signing` | Contract 166 is Signed. Its saved HTML still says 25%. A new preview uses the milestone amounts. |
| Project | `/projects/[id]`, `api/projects` | Project 133 keeps the client, date, and package. |

`/dashboard` loads `/api/studio/summary` and is a studio summary. It is not the start of this walk.

## 2. Customers, schedule, and the wedding day

```mermaid
flowchart LR
  Inquiry["Inquiry"] --> Customer["Customers /clients"]
  Inquiry --> Call["Discovery call"]
  Call -.-> Calendar["Calendar /calendar"]
  Package["Package days"] --> Schedule["Inquiry schedule"]
  Schedule --> Project["Project schedule, same 12 activities"]
  Inquiry --> Tasks["Active tasks /tasks"]
  Project --> Tasks
  Crew["Crew and equipment"] -.-> Schedule
  Venue["Locations"] -.-> Schedule
```

The calendar route exists and is not in the sidebar. Project 133's Wedding Day has the same 12 activities. Crew on the inquiry and the project schedule match: Andy Galloway directs, Corri Lee edits, and Daniel Hutchinson produces, records sound, and operates the camera. One Canon EOS R5 is assigned.

## 3. Production

```mermaid
flowchart LR
  Package["Pass 2 package"] --> Day["Wedding Day activities"]
  Package --> Film["Wedding film"]
  Film --> Instance["Project 133 film"]
  Day --> Crew["Assigned crew"]
  Crew --> Cover["Ceremony video and audio coverage"]
  Cover --> Edit["Review raw footage"]
  Edit --> Deliver["Delivery tasks"]
```

The booked project now has the Wedding film and two ceremony coverage tasks on 12 Jun. Post-production already has "Review raw footage quality" on 15 Jun and "Review raw footage & organise" on 17 Jun. Delivery tasks exist. Shot rendering and a finished edit are not connected yet.

## 4. Finance and the client

```mermaid
flowchart LR
  Package["Package payment template"] --> Estimate["Agreed milestones"]
  Estimate --> Quote["Quote"]
  Quote --> Schedule["Same milestones"]
  Schedule --> Invoice["Unpaid invoices"]
  Invoice -.-> Stripe["Stripe"]
  Proposal["Proposal"] --> Portal["Client portal /portal/token"]
  Contract["Signed contract"] --> Portal
  Invoice --> Portal
```

The package template is the default. The inquiry, estimate, and quote keep the agreed milestones, so a later template edit does not rewrite a signed booking. Inquiry 298 invoices are £575.99 and £575.98, both unpaid. Stripe was not called. Portal and proposal routes were opened. No payment was taken.

## 5. Automation

Mail, Stripe webhooks, Gemma planning, and ComfyUI rendering are integration edges. They are started or referenced by `pnpm dev`. This pass did not send mail, create a Stripe charge, or run a planning job. Treat them as unverified, not as broken and not as ready.
