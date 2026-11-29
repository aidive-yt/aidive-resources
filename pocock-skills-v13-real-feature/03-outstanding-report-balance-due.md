# 03: Outstanding report shows Balance due

Spec: `.scratch/partial-payments/spec.md`

**What to build:** The outstanding report (`GET /reports/outstanding`) shows what customers actually still owe. `totals` adds up each **Open** **Invoice**'s **Balance due** per currency, instead of its total. `count` and `overdue` keep their meaning: a partly paid **Invoice** is still **Open**, so it counts, and it counts as **Overdue** when its due date has passed. The response shape doesn't change.

**Blocked by:** 02 (Record a Payment against an Open Invoice)

**Status:** ready-for-agent

- [ ] With an **Open** €100.00 **Invoice** that has a €30.00 **Payment**, the EUR total is 7000 cents.
- [ ] Partly paid **Invoices** count in `count`, and in `overdue` when past their due date.
- [ ] Totals stay separate per currency when partly paid **Invoices** exist in more than one currency.
- [ ] **Paid** (including those paid through several **Payments**), **Draft** and **Void** **Invoices** stay out of the report.
- [ ] The existing report tests pass unchanged. Every test goes through `handle()`.
