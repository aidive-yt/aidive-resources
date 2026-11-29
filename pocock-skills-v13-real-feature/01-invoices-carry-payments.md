# 01: Invoices carry their Payments (schema v2, pay-in-full records a Payment)

Spec: `.scratch/partial-payments/spec.md`

**What to build:** Every **Invoice** has a list of **Payments**, and every invoice response shows `payments`, `amountPaid` and `balanceDue`. "Pay in full" (`POST /invoices/:id/pay`) now records one **Payment** for the current **Balance due**, received today, and the **Invoice** becomes **Paid** as before. Existing data files are migrated from schemaVersion 1 to 2 on load. A **Paid** **Invoice** gets one **Payment** for its full total, received on the date part of its `paidAt`. Every other **Invoice** gets no **Payments**. After this ticket, every **Paid** **Invoice**, old or new, has **Payments** that add up to its total.

This is the groundwork for the rest of the feature. The `Invoice` shape change and the migration ship together so that files already on disk keep loading.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A newly created **Draft** and a newly issued **Open** **Invoice** show `payments: []`, `amountPaid: 0` and `balanceDue` equal to `total`.
- [ ] `POST /invoices/:id/pay` on an **Open** **Invoice** returns it **Paid**, with `paidAt` set from the app clock, one **Payment** whose amount equals the total and whose `receivedOn` is today's date, `amountPaid` equal to the total, and `balanceDue: 0`.
- [ ] `/pay` still returns 409 for **Draft**, **Paid** and **Void** **Invoices**, and 404 for unknown ones.
- [ ] `payments`, `amountPaid` and `balanceDue` appear on every endpoint that returns an invoice (create, get, list, issue, pay, void).
- [ ] Loading a schemaVersion 1 data file through `createApp` with a file-backed store shows: a previously **Paid** **Invoice** with one full **Payment** dated its `paidAt` and `balanceDue: 0`; **Open**, **Draft** and **Void** **Invoices** with no **Payments**. The file on disk is rewritten at schemaVersion 2.
- [ ] Every test goes through `handle()`. Existing tests still pass, with domain-test invoice fixtures updated for the new shape.
