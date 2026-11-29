# Spec: Partial payments

Status: ready-for-agent

## Problem Statement

Our **Customers** pay their **Invoices** in several instalments, but Ledgerly only knows one way to settle an **Invoice**: mark it **Paid** in full. The back office cannot record that a **Customer** has paid part of an **Invoice**, so it cannot tell how much is still owed on it. The outstanding report adds up each **Open** **Invoice**'s full total, so it overstates what customers still owe as soon as any money has come in.

## Solution

The back office records each **Payment** against an **Open** **Invoice** as it arrives: an amount and the date it was received. Each **Invoice** shows how much has been paid and its **Balance due**. When the **Payments** cover the **Invoice**'s total, the **Invoice** becomes **Paid** on its own. The outstanding report adds up **Balance due** instead of totals, so it shows what is actually left to pay. The existing "pay in full" action keeps working for bank reconciliation: it records one **Payment** for whatever **Balance due** is left.

## User Stories

1. As a back-office clerk, I want to record a **Payment** against an **Open** **Invoice**, so that money received in instalments is reflected in Ledgerly.
2. As a back-office clerk, I want to give each **Payment** an amount in cents, so that amounts are exact and consistent with the rest of the system.
3. As a back-office clerk, I want to give the date a **Payment** was received, so that the record matches the bank statement even when I enter it later.
4. As a back-office clerk, I want the received date to default to today when I leave it out, so that recording a payment that just arrived is quick.
5. As a back-office clerk, I want an **Invoice** to become **Paid** automatically when its **Payments** cover its total, so that I don't have to mark it paid separately.
6. As a back-office clerk, I want the **Invoice** to stay **Open** while a **Balance due** remains, so that it keeps appearing among what customers owe.
7. As a back-office clerk, I want to see an **Invoice**'s amount paid so far, so that I can answer a **Customer** asking what we have received.
8. As a back-office clerk, I want to see an **Invoice**'s **Balance due**, so that I can tell a **Customer** exactly what is left to pay.
9. As a back-office clerk, I want to see the list of **Payments** on an **Invoice**, with amounts and received dates, so that I can reconcile them against the bank statement.
10. As a back-office clerk, I want a **Payment** larger than the **Balance due** to be rejected, so that we never record more money than is owed.
11. As a back-office clerk, I want a **Payment** of zero, a negative amount, or a fractional number of cents to be rejected, so that only real, exact amounts are recorded.
12. As a back-office clerk, I want a **Payment** with a malformed received date to be rejected, so that **Payment** records stay trustworthy.
13. As a back-office clerk, I want a **Payment** against a **Draft** **Invoice** to be refused, so that money is only taken against issued **Invoices**.
14. As a back-office clerk, I want a **Payment** against a **Paid** **Invoice** to be refused, so that a settled **Invoice** cannot be overpaid.
15. As a back-office clerk, I want a **Payment** against a **Void** **Invoice** to be refused, so that cancelled **Invoices** don't collect money.
16. As a back-office clerk, I want a **Payment** against an unknown **Invoice** to return "not found", so that typos in the **Invoice** id are obvious.
17. As a back-office clerk, I want voiding an **Invoice** that has received a **Payment** to be refused, so that money a **Customer** has paid is never stranded on a cancelled **Invoice**.
18. As a back-office clerk, I want to still void a **Draft** or an **Open** **Invoice** that has received no **Payment**, so that cancelling a mistaken **Invoice** works as before.
19. As the bank reconciliation process, I want "pay in full" to keep working on an **Open** **Invoice**, so that my integration doesn't break.
20. As the bank reconciliation process, I want "pay in full" on an **Invoice** that already has some **Payments** to settle only the **Balance due**, so that the **Customer** is never charged twice.
21. As the bank reconciliation process, I want "pay in full" to record a **Payment** rather than just change the status, so that every **Paid** **Invoice**'s **Payments** add up to its total.
22. As a finance manager, I want the outstanding report to add up **Balance due** per currency, so that it shows what customers actually still owe.
23. As a finance manager, I want an **Invoice** that is partly paid to still count in the report's open count, so that the count matches the number of **Invoices** still owed money.
24. As a finance manager, I want a partly paid **Invoice** past its due date to still count as **Overdue**, so that late instalments are chased.
25. As a finance manager, I want **Paid**, **Draft** and **Void** **Invoices** to stay out of the report, so that it only reflects money still owed.
26. As an operator, I want existing data files to be migrated automatically on load, so that nobody has to edit production files by hand.
27. As an operator, I want every **Invoice** already **Paid** before this change to show one **Payment** for its full total, dated when it was paid, so that history stays consistent with the new model.
28. As an operator, I want every other existing **Invoice** to start with no **Payments**, so that its **Balance due** equals its total.
29. As an API consumer, I want the invoice list and single-invoice responses to include amount paid and **Balance due**, so that I don't have to compute them myself.

## Implementation Decisions

- **Invoice domain module.** An **Invoice** gains a `payments` list. Each **Payment** has an `amount` (integer cents, ≥ 1) and a `receivedOn` calendar date (`YYYY-MM-DD`). **Payments** take their currency from the **Invoice** and store none of their own.
- **Recording a Payment** is a pure domain function. It takes an **Invoice**, an amount, a received date and the current time, and returns a new **Invoice** without changing the one passed in. It refuses any **Invoice** that isn't **Open** (`ConflictError`, 409) and any amount above the **Balance due** (`ValidationError`, 400, field `amount`). When the new **Payment** brings the **Balance due** to zero, it sets status `paid` and `paidAt` to the current time.
- **Amount paid and Balance due** are always computed from the **Payments**, never stored. The existing totals computation is extended, or joined by a helper, to produce `amountPaid` (sum of **Payments**) and `balanceDue` (total minus `amountPaid`).
- **Pay in full** (the existing domain function behind `POST /invoices/:id/pay`) now records one **Payment** for the current **Balance due**, received today, using the same rule as recording a **Payment**. It still refuses any **Invoice** that isn't **Open** (409).
- **Voiding** also refuses any **Invoice** with at least one **Payment** (`ConflictError`, 409). The existing rules are unchanged: **Draft** and **Open** can be voided, **Paid** and **Void** cannot.
- **New endpoint**: `POST /invoices/:id/payments` with body `{ amount, receivedOn? }`. On success it returns `201` and the updated invoice view. Unknown **Invoice** → 404. A bad amount or a malformed `receivedOn` → 400 with the offending field. Wrong status → 409. If `receivedOn` is left out, it defaults to the current date from the app clock.
- **Invoice view** (every endpoint that returns an invoice) gains `payments`, `amountPaid` and `balanceDue` alongside the existing `subtotal`, `discount` and `total`.
- **Outstanding report**: `totals` becomes the sum of `balanceDue` per currency over **Open** **Invoices**. `count` and `overdue` are computed as before. The response shape is unchanged.
- **Schema change**: the stored file moves from `schemaVersion` 1 to 2. Migration v1 → v2 adds `payments` to every invoice. A `paid` invoice gets one **Payment** whose `amount` is its computed total and whose `receivedOn` is the date part of its `paidAt`. Every other invoice gets an empty list. The migration runs on load, like v0 → v1.
- **Payments live inside the Invoice** in the stored file, not in a separate collection. They have no identity outside their **Invoice**.

## Testing Decisions

- **One seam: the app's `handle(method, path, body)`.** Every behaviour in this spec is tested through it, with an in-memory store and a fixed clock, as the existing API tests do. The domain functions get no tests of their own; the API tests cover them, which leaves the domain internals free to change.
- **A good test** sets up data through the API (create a customer, create and issue an invoice, record payments), then checks only what is externally visible: status codes, error codes and fields, the invoice view (`status`, `paidAt`, `payments`, `amountPaid`, `balanceDue`) and the report body. It never looks at stored objects or internal functions.
- **What to cover**:
  - A single partial payment.
  - Several payments that reach the total exactly.
  - Overpayment.
  - A payment on a draft, a paid and a void invoice.
  - An unknown invoice.
  - Invalid amounts and dates.
  - The default `receivedOn`.
  - Voiding with and without payments.
  - `/pay` on a fresh invoice and on a partly paid one.
  - The report with a mix of partly paid, paid, overdue and multi-currency invoices.
- **Migration** is tested on the same seam. Write a v1 data file to a temporary directory, open it with the file-backed store, pass that store to `createApp`, and check through `GET /invoices/:id` that a previously paid invoice shows one full payment and a zero `balanceDue`, and that an open invoice shows no payments. Also check that the file on disk was rewritten at schemaVersion 2.
- **Prior art**:
  - The invoice API tests and outstanding-report tests, with their shared helpers for seeding a customer and an open invoice.
  - The existing store tests, for how a data file is set up in a temp directory.
- **Existing tests to update**:
  - Domain tests that call `markPaid` or build invoices without `payments` will need adjusting, because the `Invoice` shape changes.
  - The existing `/pay` and report tests should keep passing unchanged in their assertions.

## Out of Scope

- Refunds, reversing or deleting a **Payment**, and editing a recorded **Payment**.
- Overpayments, credit notes and customer credit balances.
- **Payments** in a currency other than the **Invoice**'s.
- Payment methods, bank references and other metadata on a **Payment** beyond amount and received date.
- A separate "partially paid" status. A partly paid **Invoice** is simply **Open**.
- Per-customer or per-invoice breakdowns in the outstanding report.
- Validating `receivedOn` against the issue date or rejecting future dates.

## Further Notes

- Vocabulary follows `GLOSSARY.md`: **Payment** (not instalment or partial payment), **Balance due** (not remaining or outstanding amount), **Outstanding** for the report's per-currency total.
- `paidAt` records when the **Invoice** became **Paid** (the time the covering **Payment** was recorded). It can differ from the last **Payment**'s `receivedOn`.
