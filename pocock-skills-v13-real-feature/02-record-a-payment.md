# 02: Record a Payment against an Open Invoice

Spec: `.scratch/partial-payments/spec.md`

**What to build:** A back-office clerk records a **Payment** against an **Open** **Invoice** with `POST /invoices/:id/payments`, body `{ amount, receivedOn? }`. `amount` is in integer cents. `receivedOn` is a `YYYY-MM-DD` date and defaults to today from the app clock. The response is 201 with the updated invoice. The **Invoice** stays **Open** while a **Balance due** remains, and becomes **Paid** (with `paidAt` set) as soon as its **Payments** cover the total. "Pay in full" on a partly paid **Invoice** settles only the remaining **Balance due**.

**Blocked by:** 01 (Invoices carry their Payments)

**Status:** ready-for-agent

- [ ] A **Payment** smaller than the **Balance due** returns 201. The **Invoice** stays `open`, the **Payment** is listed with its amount and `receivedOn`, and `amountPaid` and `balanceDue` are updated.
- [ ] Several **Payments** that add up exactly to the total leave the **Invoice** `paid`, with `paidAt` set and `balanceDue: 0`.
- [ ] Leaving out `receivedOn` records today's date from the app clock. An explicit valid date is stored as given.
- [ ] A zero, negative, fractional or non-numeric `amount` returns 400 with field `amount`.
- [ ] An `amount` above the **Balance due** returns 400 with field `amount`, and nothing is recorded.
- [ ] A malformed `receivedOn` returns 400 with field `receivedOn`.
- [ ] A **Payment** against a **Draft**, **Paid** or **Void** **Invoice** returns 409. Against an unknown **Invoice** it returns 404.
- [ ] `POST /invoices/:id/pay` on a partly paid **Invoice** records one **Payment** for exactly the remaining **Balance due** and makes it `paid`.
- [ ] Every test goes through `handle()`.
