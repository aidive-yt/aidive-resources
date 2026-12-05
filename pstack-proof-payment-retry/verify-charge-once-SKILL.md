---
name: verify-charge-once
description: Check that a change to invoice charging still never charges a card twice for one invoice, even when the card processor times out and chargeInvoice or the nightly retry job retries. Use when a change touches src/payments/charge.ts, src/payments/gateway.ts, src/store/invoices.ts, src/jobs/retry-failed.ts, idempotency keys, retries, or how invoices get charged.
---

# Verify: one charge per invoice

**Property.** A card is charged at most once for an invoice, whatever the processor does (answers, declines, times out before or after charging) and however many `chargeInvoice` calls run for that invoice, concurrently or one after another, and however many nights the `retryFailedInvoices` job runs.

**Harm if broken.** The customer pays twice for one invoice.

**Why it holds.** Every request for an invoice carries the same key, `idempotencyKey(invoiceId)` = `invoice:<id>`. The key does not depend on the attempt or the call, and the processor runs at most one charge per key (the contract in `src/payments/gateway.ts`). The `status === "paid"` check is **not** what prevents double charges. The key is.

The nightly `retryFailedInvoices` job charges only through `chargeInvoice`, so it sends the same key. Any path that charges a card must do the same. A `failed` invoice may already be charged (its answer timed out), so a new key for a "retry" is a double charge. See "Fixed bug" below.

## Run it

```sh
pnpm exec vitest run test/charge.conformance.test.ts   # real code, ~2s, no extra tools
verification/charge/run.sh                              # TLC model check, needs Java 11+
```

`run.sh` downloads `tla2tools.jar` v1.7.4 from the tlaplus GitHub release into `verification/.tools/` (gitignored) on first use. It exits 0 only when all of the following are true:

- `PASS  NoDoubleCharge holds on the current design` (chargeInvoice + the nightly job)
- `PASS  NoDoubleCharge holds for chargeInvoice alone (no nightly job)`
- all three self-tests report `PASS ... (caught: Invariant NoDoubleCharge is violated)`. They prove the check can fail: one gives each `chargeInvoice` attempt a fresh key, one uses a processor that ignores keys, and one gives the nightly job a new key each night (the bug fixed in `8bd671b`).
- a `NOTE` line reports the open finding below. It does not affect the exit code.

`run.sh` checks the model, not the code. A green `run.sh` after a code change means nothing until the sync diff below shows the model still matches. A code change that breaks the property shows up in the conformance test and in that diff, not in TLC.

Read every TLC result, passing or failing, with the pstack `/statechart` skill on `verification/charge/ChargeInvoice.tla`, with the `.cfg` you are investigating and the view `verification/charge/view.mjs`. For a violation it gives the shortest path in plain words. For a pass it draws how the invoice and card move between states. Put its output in a scratch folder, not the repo.

## What is covered

| Check | Covers |
| --- | --- |
| `verification/charge/ChargeInvoice.tla` + `NoDoubleCharge.cfg` | `chargeInvoice`, `idempotencyKey`, `MAX_ATTEMPTS` in `src/payments/charge.ts`; the processor contract in `src/payments/gateway.ts` (`Gateway.charge`, `GatewayTimeoutError`, `CardDeclinedError`); `InvoiceStore.get/markPaid/markFailed` in `src/store/invoices.ts` |
| same model, `NightStarts` + `Caller*` actions on nights | `retryFailedInvoices` in `src/jobs/retry-failed.ts`: the `store.list()` snapshot and `status !== "failed"` check, then its `chargeInvoice` call, with the invoice key (`NightKeyOf <- InvoiceKey`). Nights run one after another; `chargeInvoice` calls may interleave with them. |
| `ChargeInvoiceOnly.cfg` | The same model with `NumNights = 0`: `chargeInvoice` alone, the scope before `7d3c679` |
| `broken-night-key.cfg` | Self-test: the job with a new key each night (`PerNightKey`, the code at `7d3c679`). Must fail. |
| `test/charge.conformance.test.ts` | The real `chargeInvoice` code: one key per invoice across all attempts and calls, at most `MAX_ATTEMPTS` requests, retries only on timeouts, ≤1 charge for every outcome sequence over two back-to-back calls (4^6 scripts), and `MAX_ATTEMPTS` equal to `MaxAttempts` in the model. The real `retryFailedInvoices`: requests only for a `failed` invoice, always with `idempotencyKey`, then `chargeInvoice`'s behavior (requests, retries, final status, the returned count) for every outcome sequence of one night. ≤1 charge for every outcome sequence over call, night 1, call, night 2, with the first `3 * MAX_ATTEMPTS` requests scripted (4^9 scripts) and later ones answered `ok`. |

**Last confirmed in sync at commit `8bd671b`.** Move this commit forward only after you have reread the covered code at the new commit, confirmed that the model's code map (the header of `ChargeInvoice.tla`) still matches it step for step, and seen `run.sh` and the conformance test pass. To see whether the verification may be stale, run:

```sh
git diff 8bd671b -- src/payments/charge.ts src/payments/gateway.ts src/store/invoices.ts src/jobs/retry-failed.ts
git grep -n 'gateway.charge\|\.charge(\|markPaid\|markFailed' -- src   # new paths to the guarded state
```

## Scope and bounds

- Model: 2 callers for one invoice (this covers concurrent calls and a re-run after `failed`), 2 nights of the retry job (each a full `chargeInvoice` with up to `MaxAttempts` requests), `MaxAttempts = 3`, and every processor behavior at each request. One TLA+ step is the code between two `await`s, which JavaScript runs without interleaving. The job is modelled for one invoice; its loop over other invoices adds `await`s between invoices but touches no state of `inv_1`.
- **Assumed, not verified:** the processor keeps the promise in `gateway.ts`, one charge per key forever. Real processors may expire keys (Stripe's expire after 24 hours). A retry or re-run after expiry could charge again. The model does not cover time.
- Assumed, not verified: two nights of the job never overlap (the model starts night n+1 only after night n is done). Nothing in the code enforces this; it depends on the scheduler, which is not in the repo.
- Not covered: code paths that charge cards other than `chargeInvoice` and `retryFailedInvoices` (none exist at `8bd671b`), whatever schedules the nightly job, refunds, amount changes between calls, and more than one process sharing the store (`InvoiceStore` is in-memory).

## Fixed bug: the nightly job double-charged (`7d3c679`, fixed in `8bd671b`)

At `7d3c679`, `retryFailedInvoices` charged each `failed` invoice under `invoice:<id>:night-<night>`, a key the processor had never seen. But `failed` does not mean "not charged". `chargeInvoice` marks an invoice failed after `timeout-after-charge`, and a concurrent `chargeInvoice` can still charge it. TLC's shortest path, replayed on the real code: calls A and B send `invoice:inv_1`; the processor declines A, so A calls `markFailed`; the job sees `failed` and sends its night key; the processor charges for B, then charges again for the job. Sequential versions: one call ends `failed` with the card charged and the next night charges again; or night 1 charges but times out, and night 2 charges again.

`8bd671b` makes the job call `chargeInvoice`. `broken-night-key.cfg` and the conformance test's key check keep the old shape caught. Don't make a failure pass by weakening `NoDoubleCharge`, by dropping the nights, or by setting `NightKeyOf` to anything other than what the code sends.

Side effect of the fix to keep in mind: the job now uses the invoice key, so a processor that caches a *decline* per key (the old job's comment assumed one does) would replay that decline every night. `gateway.ts` says a repeated key replays the first *charge*, and the model follows `gateway.ts`. A real processor's behavior on declines is not verified.

## Open finding (not the guarded property)

`InvoiceMatchesCard.cfg` checks that once every call has returned, the invoice says `paid` exactly when the card was charged. **This fails on the current code** (confirmed by TLC and replayed against the real code at `dbbf98b`). TLC's shortest path:

1. Call A starts `chargeInvoice("inv_1")`.
2. Call B starts `chargeInvoice("inv_1")` before A's request comes back.
3. The processor declines A's request.
4. The processor charges the card for B's request.
5. B's answer arrives first, so `store.markPaid`.
6. A's decline arrives, so `store.markFailed` overwrites `paid`. The card is charged, but the invoice says `failed`.

There is a single-call version with no concurrency. The processor charges the card but the answer times out (`timeout-after-charge`). The two retries time out before they reach the processor. `MAX_ATTEMPTS` is reached, so the call runs `store.markFailed` on an invoice whose card was charged.

The customer is not double-charged: a later `chargeInvoice` reuses the same key and gets the earlier charge back. Since `8bd671b` the nightly job does this for every `failed` invoice, so the wrong status lasts at most until the next night (if the job runs). Until then, the invoice is wrong. This finding has not been fixed. Don't "fix" it by weakening `InvoiceMatchesCard`.

Model note: a decline does not reserve the key. That covers more behavior than a processor that caches declines per key, and it can only add charge attempts, so it costs `NoDoubleCharge` nothing.

## When a check fails

1. Run `/statechart` on the failing config and read the shortest path.
2. Replay that path against the real code: add a case to `test/charge.conformance.test.ts` (one `Outcome` per processor step, one `chargeInvoice` call per caller). If the real code double-charges too, it is a **real bug**: report it with the path in code terms. If the real code does not, the **model is wrong**: fix the model to match the code, never the other way round.
3. If the conformance test fails, the real code broke a fact that the model assumes, such as one key per invoice. That is a real regression unless the change is intended.

## When the change is intended

If you change retries, keys, the store, the nightly job, or the gateway contract on purpose, or add another path that charges cards, update the model in the same change:

- Mirror each new `await` boundary as its own action, and update the code map in the `ChargeInvoice.tla` header.
- Keep `MaxAttempts` in all `.cfg` files equal to `MAX_ATTEMPTS`. The conformance test checks `NoDoubleCharge.cfg`.
- If the key derivation changes, update `InvoiceKey` or `NightKey`. Keys are TLA+ strings so TLC can compare any two. Keep `AttemptKey` as a broken variant that must still be caught.
- Keep both self-tests failing as expected, and run `run.sh` and the conformance test.
- Then move the sync commit above.
