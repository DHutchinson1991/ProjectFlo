# Feature status

Counted from [feature-register.md](feature-register.md) on 9 Nov 2026. These counts are statuses, not percentages.

| Status | Count | Meaning in this repo |
|---|---|---|
| Not Started | 0 | Every product area below has code |
| Scaffolded | 0 | No area is only an empty route |
| Partial | 11 | Behavior exists and a business gap is already known |
| Functional | 17 | Main client and API path exists. Not proven end to end |
| Verified | 2 | Customers and the wedding-day schedule, on the Pass 2 booking |
| Release Ready | 0 | None |

```mermaid
flowchart LR
  subgraph ready [Not reached]
    V["Verified 2"]
    R["Release Ready 0"]
  end
  subgraph built [In the tree]
    F["Functional 17"]
    P["Partial 11"]
  end
  F -.-> V
  P -.-> F
  V -.-> R
```

## Functional

Login, brands, studio shell, studio home, settings, inquiry command center, package on the deal, estimates, quotes, proposals, contracts, projects, service packages, invoices and deposits, discovery and calendar, crew and equipment, project film instance.

## Partial

Public wizard, notifications and audit, Stripe, tasks, locations and floor plans, films, day blueprints, subjects and music, AI planning, client portal, ComfyUI.

## Verified

Customers. Wedding-day schedule. Both were walked on project 133 and covered by a passing spec on 9 Nov 2026.

## Unverified connections

Accept, signing, and convert now have `booking-flow.spec.ts`. Those tests mock the database, so proposals, contracts, and projects stay Functional. Stripe, mail, LM Studio, and ComfyUI were not called.

Browser notes are in [verification-log.md](verification-log.md). Update this page when a status changes. Do not add a completion percentage.

## Ready, blocked, and waiting

```mermaid
flowchart LR
  Project["Project 133"] --> Schedule["12 activities verified"]
  Schedule --> Invoices["£575.99 and £575.98 unpaid"]
  Invoices --> Next["Production notes on this project"]
```

The diagram records project 133's booking state, including the later crew and film notes in the verification log. It is not the resume point. Resume in [progress.md](progress.md): Studio Foundations and Customer Identity, then Initial Inquiry.

Inquiry 298 is Booked. The signed contract still contains the old 25% sentence. New contracts use the package milestones. No payment was taken. SMTP is off. The venue is still missing because the inquiry has no wizard submission.
