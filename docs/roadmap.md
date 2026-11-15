# Development roadmap

Historical plan. The order below is the booking spine, then the rest of that Moonrise wedding, then automation. Dates are not assigned. Inquiry 298 later completed that spine; the verification log is the record. The resume point is [progress.md](progress.md): Studio Foundations and Customer Identity, then Initial Inquiry. Do not treat the “Now” table as the next task.

```mermaid
flowchart TD
  Now["Now: one Moonrise wedding, same client, date, package, totals"]
  Now --> Ops["Then: customer, schedule, deposit, calendar, tasks, crew, venue"]
  Ops --> Prod["Then: package film, blueprint, instance film"]
  Prod --> Auto["Then: mail safety, Stripe test mode, LM Studio, ComfyUI, release checks"]
```

## Now

| Work | Blocked by | Done when |
|---|---|---|
| Read one inquiry deal bar | A running local API and a Moonrise session | The six labels are recorded as ready or not |
| Package, estimate, quote on that inquiry | The inquiry and a seeded package | Quote total equals estimate total |
| Public proposal and Accept | The quote | Accept survives reload |
| Sign the contract | The accepted proposal | Status is Signed |
| Open the project | The signed contract | Client, date, and package match the inquiry |

## Then

| Work | Blocked by | Done when |
|---|---|---|
| Customer row | The inquiry's couple | The same names are on `/clients` |
| Wedding-day schedule | The selected package | The same activities show on the inquiry and the project |
| Deposit | The quote | A local invoice or schedule row exists and was not charged |
| Discovery call and calendar | Studio settings for the meeting link | The call is on `/calendar` |
| Active tasks | Booking | At least one task exists after the project is created |
| Crew, camera, venue | Seed data | The wedding can name all three |

## Later

Films, the content builder, instance films, floor-plan editing, AI planning, ComfyUI, the payments portal, and external calendar sync. They have substantial code. They are not the default next task.

## Explicitly out of the current plan

A mobile app, multi-currency, and a new analytics product. The old README listed them as planned. They are not in the recovery plan.
