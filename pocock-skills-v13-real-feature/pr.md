## Summary

Implements `.scratch/partial-payments/spec.md` (tickets 01-04). An **Invoice** now carries its **Payments**, and **Amount paid** and **Balance due** are always computed from them, never stored.

```diff
 POST /invoices/:id/pay            # pay in full
-  status = paid
+  record one Payment for the Balance due, received today
+  status = paid                    # because Balance due hit 0
+POST /invoices/:id/payments        # new: { amount, receivedOn? } → 201
+  refuse unless Open                         → 409
+  refuse amount < 1 or > Balance due         → 400 (field amount)
+  append Payment; Paid once Balance due = 0
 POST /invoices/:id/void
   refuse Paid / Void                → 409
+  refuse if any Payment             → 409
 GET /reports/outstanding
-  totals[currency] += total
+  totals[currency] += Balance due
```

Every invoice response gains `payments`, `amountPaid` and `balanceDue`.

```diff
 src/
 ├── domain/
+│   ├── dates.ts          # toCalendarDate, parseOptionalCalendarDate
 │   ├── invoice.ts        # Payment, computeAmounts, recordPayment; markPaid records a Payment
 │   └── validation.ts     # parseNewPayment
 ├── http/handlers/
 │   ├── invoices.ts       # POST /invoices/:id/payments
 │   └── reports.ts        # sums Balance due
 └── store/migrations.ts   # schemaVersion 1 → 2
```

The v1 → v2 migration runs on load. A **Paid** **Invoice** gets one **Payment** for its total, received on the date of its `paidAt`. Every other **Invoice** gets no **Payments**. A zero-total **Invoice** never gets a 0-cent **Payment**: it gets none, both in the migration and through `/pay`.

## Evidence

All tests go through `handle()` with an in-memory store and a fixed clock. The migration tests use a file-backed store in a temp directory.

- **Before** (`main`, with this branch's tests copied in): 33 failed, 38 passed.
  ```text
  × recording a payment > records a payment smaller than the balance due and keeps the invoice open
  × pay in full on a partly paid invoice > records one payment for exactly the balance due and marks the invoice paid
  × voiding an invoice > refuses to void a partly paid open invoice and leaves it open with its payments
  × outstanding report with partly paid invoices > totals the balance due, not the invoice total
  × store > migrates a v1 file so paid invoices carry one full payment and others carry none
  …
  ```
  **After** (`feature/partial-payments`): `Test Files 9 passed (9)`, `Tests 71 passed (71)`. `tsc --noEmit` is clean. The 34 tests that existed before still pass with their assertions unchanged. Only the domain-test fixture gained `payments: []`.

- The key cases, as pseudocode:
  ```text
  open €100.00 invoice
  POST /payments { amount: 3000 }  → 201, status open, amountPaid 3000, balanceDue 7000
  GET /reports/outstanding         → totals.EUR 7000   (was 10000)
  POST /void                       → 409, invoice still open with its Payment
  POST /pay                        → 200, payments [3000, 7000], balanceDue 0, status paid
  ```

## Merge Danger

**Door:** one-way

The first time the app loads a data file after this merge, it rewrites the file at `schemaVersion: 2`. A build from before this change refuses any file whose version is newer than its own ("store file schemaVersion 2 is newer than this build"). Rolling back the code therefore also means restoring a v1 backup of the data file, and any **Payments** recorded since then would be lost. Back up the data file before deploying.

**Blast Radius:** API consumers and finance figures.

- **Outstanding report:** totals drop as soon as **Payments** are recorded. This is intended, but finance will see the change.
- **Void:** `POST /invoices/:id/void` returns 409 for an **Open** **Invoice** that has received a **Payment**. Previously that call succeeded.
- **Pay in full:** the 409 message from `/pay` changed to "…only open invoices can receive payments". The status code is the same. This only matters to clients that match on the message text.
- **Invoice responses:** the new fields are additive. Clients with strict response schemas may reject them.
- **Zero-total invoices:** an **Open** **Invoice** with a total of zero becomes **Paid** through `/pay` with no **Payment**. `GLOSSARY.md` still defines **Open** as having a **Balance due** above zero, which such an **Invoice** doesn't. One or the other should be settled.
