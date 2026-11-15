# Three-pass recovery plan

Project Flo already contains the studio, the booking spine, production tools, and finance. These passes finish that application. They do not replace it.

A task is done only when its acceptance check has been seen. Update `docs/feature-register.md` and `docs/progress.md` after each one. Do not mark Verified without both an automated test and a realistic walk.

Execution, from the scale measurement: one outcome per batch, in the feature that owns it. The tree is about 280,000 lines, and most of that is workflow UI and content planning. Do not schedule a content or floor-plan batch in the same session as a booking step. After each batch, reload inquiry 298. If the batch edits `finance/`, re-run the estimate and quote service specs. The first three batches are the wizard URL repair, the quote on inquiry 298, and a read-only open of the public proposal.

## Pass 1 — Audit and stabilise

The instruction conflict and the first browser pass are done. What remains:

| Task | Acceptance |
|---|---|
| P1.1 Point the wizard at `/api/brands/:id/welcome-settings` and `/api/brands/:id/settings/:key` | Those two requests return 200, or a deliberate empty settings payload, on the Moonrise brand. The welcome screen still renders |
| P1.2 Record why inquiry 298 has no venue and no couple names | Either the fields save from the command center, or the gap is traced to the wizard payload. No customer email |
| P1.3 Explain the task drawer counts (114 overdue, 43 due today, 34/550) | A short note in the register says whether those rows are stale seed data or real Moonrise work |
| P1.4 Run the inquiry, proposal, and contract specs that already exist | The command output is pasted into `docs/verification-log.md`. A failure is recorded, not ignored |

## Pass 2 — Complete the existing wedding

Stay on one Moonrise inquiry. Inquiry 298 is the current candidate because it already has a package and an estimate.

| Task | Depends on | Acceptance |
|---|---|---|
| P2.1 Create the quote from the estimate | P1 if the estimate lines are wrong | Quote total equals £1,151.97, or the register explains a real pricing difference. `quotes.service.spec.ts` still passes |
| P2.2 Open the public proposal | P2.1 | `/proposals/[token]` shows the same package and total. No Accept yet |
| P2.3 Accept on the public page | P2.2 | Reload still shows Accepted. The deal bar turns Proposal and Accepted ready. Local data only |
| P2.4 Sign the contract | P2.3 | Status is Signed. The deal bar turns Contract ready. Nothing is emailed |
| P2.5 Open the project | P2.4 | Client, date, and package match inquiry 298 |
| P2.6 Find the couple in Customers | P2.5 | `/clients` shows the same people |
| P2.7 Show the wedding-day schedule on the inquiry and the project | P2.5 | One activity list matches on both |
| P2.8 Add a local deposit row | P2.1 | An invoice or payment-schedule row exists. Stripe is not called |
| P2.9 Book a discovery slot and see it on `/calendar` | None, but do it after the quote so the walk stays one story | The slot is visible. The calendar stays off the sidebar |
| P2.10 Confirm an active task after booking | P2.5 | At least one task is tied to this project, separate from the 114 overdue pile |

## Pass 3 — Automation, integration, and release

| Task | Depends on | Acceptance |
|---|---|---|
| P3.1 Dev mail | P2.3 | An invite or proposal notice is captured in a local mailbox or log. No real customer is addressed |
| P3.2 Stripe test mode | P2.8 | A test-mode event updates the local invoice. No live key and no live charge |
| P3.3 One planning run | LM Studio responds | One package day gains a plan. If LM Studio is down, record that and stop. Do not block P2 |
| P3.4 Permission check on the spine | P2.5 | A user without studio write cannot change the inquiry. The brand header is required |
| P3.5 Regression walk | P2.1 through P2.5 | The nine-step walk in `.cursor/rules/demo-master-plan.mdc` is repeated and written into the verification log |
| P3.6 Release notes for the spine | P3.4 and P3.5 | PF-07 through PF-13 and PF-17 can be considered for Verified. Release Ready still needs the error and data-integrity notes filled in |

## Starting point

P1.1, then P2.1 on inquiry 298. P2.1 is the highest-value unblocked product task. P1.1 is a small defect on the wizard and should land first so the next submission does not 404 its settings.
