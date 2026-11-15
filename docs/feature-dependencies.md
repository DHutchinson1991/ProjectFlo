# Feature dependencies

An arrow means the feature on the left cannot finish its outcome without the one on the right.

| Line | Meaning |
|---|---|
| Thick green | Implemented, and a browser or API read saw it work |
| Grey | Implemented in code. Not walked end to end |
| Dashed amber | Present as an integration, and intentionally not called |

```mermaid
flowchart TD
  Login["PF-01 Login"] --> Brand["PF-02 Brand"]
  Brand --> Inquiry["PF-08 Inquiry"]
  Inquiry --> Estimate["PF-10 Estimate"]
  Brand --> Wizard["PF-07 Wizard"]
  Wizard --> Inquiry
  Packages["PF-23 Packages"] --> Deal["PF-09 Package"]
  Inquiry --> Deal
  Deal --> Estimate
  Estimate --> Quote["PF-11 Quote"]
  Quote --> Proposal["PF-12 Proposal"]
  Proposal --> Contract["PF-13 Contract"]
  Contract --> Project["PF-17 Project"]
  Quote --> Invoice["PF-14 Invoice"]
  Invoice -.-> Stripe["PF-15 Stripe"]
  Proposal --> Portal["PF-29 Portal"]
  Packages --> Blueprint["PF-26 Blueprints"]
  Blueprint -.-> Planning["PF-28 Planning"]
  Planning -.-> Render["PF-30 ComfyUI"]

  linkStyle 0,1,2,3,8,9,10,11 stroke:#0f766e,stroke-width:3px
  linkStyle 4,5,6,7,12,14,15 stroke:#64748b,stroke-width:1.5px
  linkStyle 13,16,17 stroke:#a16207,stroke-width:1.5px,stroke-dasharray:5 4
```

Green links were seen on inquiry 298: login, the brand header, the estimate, the wizard settings, the quote, the accepted proposal, the signed contract, and project 133. The project schedule and the Customers row were also seen. Stripe, LM Studio, and ComfyUI stay dashed. The fuller business map is in [workflows.md](workflows.md).

## How to read the groups

| Group | Features | Depends on |
|---|---|---|
| Studio access | Login, brand, shell, home, settings | A Moonrise user and `X-Brand-Context` |
| Booking spine | Wizard, inquiry, package, estimate, quote, proposal, contract, project | A seeded package and the inquiry id |
| Studio operations | Customers, discovery, schedule, tasks, crew, locations | An inquiry or a project |
| Production | Packages, films, instance films, blueprints, subjects, AI | A package, and for AI a reachable LM Studio |
| Money leaving the building | Invoices, Stripe, portal, mail | A quote or contract. Do not exercise live charges or real email |

Settings, users, and roles (PF-05) gate who may write. Notifications and audit (PF-06) record what happened. They sit beside the spine rather than inside one step.
