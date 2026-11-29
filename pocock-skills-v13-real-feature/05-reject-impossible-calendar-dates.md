# 05: Reject impossible calendar dates

Spec: `.scratch/partial-payments/spec.md` (user story 12: "a **Payment** with a malformed received date to be rejected")

**What to build:** A `receivedOn` or `dueDate` that has the `YYYY-MM-DD` shape but names a day that doesn't exist, such as `2026-02-30` or `2026-13-01`, is rejected with 400 on that field. Today `parseOptionalCalendarDate` (`src/domain/dates.ts`) checks only the shape, so these dates are stored and then compared as strings in `isOverdue` and shown on **Payments**. The check is shared, so fixing it there covers both fields.

Found during the partial-payments run: the ticket 02 implementer reported it, and it was left out of the code review.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `POST /invoices/:id/payments` with `receivedOn` `2026-02-30`, `2026-13-01` or `2026-04-31` returns 400 with field `receivedOn`, and no **Payment** is recorded.
- [ ] A real leap day (`2028-02-29`) is accepted as `receivedOn`. `2026-02-29` is rejected.
- [ ] Creating an **Invoice** with `dueDate` `2026-02-30` returns 400 with field `dueDate`.
- [ ] Valid dates are still stored exactly as given.
- [ ] Every test goes through `handle()`.
