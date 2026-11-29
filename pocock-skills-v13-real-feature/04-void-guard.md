# 04: Refuse voiding an Invoice that has received a Payment

Spec: `.scratch/partial-payments/spec.md`

**What to build:** Voiding (`POST /invoices/:id/void`) an **Invoice** that has at least one **Payment** is refused, so money a **Customer** has paid is never stranded on a cancelled **Invoice**. **Draft** **Invoices** and **Open** **Invoices** with no **Payments** can still be voided. Refunds stay out of scope.

**Blocked by:** 02 (Record a Payment against an Open Invoice)

**Status:** ready-for-agent

- [ ] Voiding a partly paid **Open** **Invoice** returns 409, and the **Invoice** stays `open` with its **Payments** intact.
- [ ] Voiding a **Draft**, or an **Open** **Invoice** with no **Payments**, still succeeds.
- [ ] Voiding a **Paid** or **Void** **Invoice** still returns 409.
- [ ] Every test goes through `handle()`.
