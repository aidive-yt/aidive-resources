// Pins the facts that verification/charge/ChargeInvoice.tla assumes about the
// real chargeInvoice and retryFailedInvoices, and checks "at most one charge
// per invoice" on the real code for every processor outcome sequence across
// two back-to-back calls, with and without the nightly job.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chargeInvoice, idempotencyKey, MAX_ATTEMPTS } from "../src/payments/charge.js";
import { retryFailedInvoices } from "../src/jobs/retry-failed.js";
import { CardDeclinedError, ChargeRequest, ChargeResult, Gateway, GatewayTimeoutError } from "../src/payments/gateway.js";
import { InvoiceStore } from "../src/store/invoices.js";

type Outcome = "ok" | "timeout-before-charge" | "timeout-after-charge" | "declined";
const OUTCOMES: Outcome[] = ["ok", "timeout-before-charge", "timeout-after-charge", "declined"];

// The gateway.ts contract: one charge per idempotency key, repeats replayed.
class ScriptedProcessor implements Gateway {
  requests: ChargeRequest[] = [];
  charges = 0;
  private byKey = new Map<string, ChargeResult>();
  constructor(private script: Outcome[]) {}

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    const outcome = this.script[this.requests.length] ?? "ok";
    this.requests.push(req);
    if (outcome === "timeout-before-charge") throw new GatewayTimeoutError();
    let result = this.byKey.get(req.idempotencyKey);
    if (!result) {
      if (outcome === "declined") throw new CardDeclinedError();
      result = { chargeId: `ch_${++this.charges}` };
      this.byKey.set(req.idempotencyKey, result);
    }
    if (outcome === "timeout-after-charge") throw new GatewayTimeoutError();
    return result;
  }
}

function scripts(length: number): Outcome[][] {
  if (length === 0) return [[]];
  return scripts(length - 1).flatMap((s) => OUTCOMES.map((o) => [...s, o]));
}

function storeWith(status: "open" | "paid" | "failed" = "open") {
  const store = new InvoiceStore();
  store.add({ id: "inv_1", customerId: "cus_1", amountCents: 4900, status, ...(status === "paid" ? { chargeId: "ch_0" } : {}) });
  return store;
}

describe("chargeInvoice conforms to the TLA+ model", () => {
  it("uses the model's MaxAttempts", () => {
    const cfg = readFileSync(new URL("../verification/charge/NoDoubleCharge.cfg", import.meta.url), "utf8");
    expect(Number(/MaxAttempts\s*=\s*(\d+)/.exec(cfg)![1])).toBe(MAX_ATTEMPTS);
  });

  it("never charges the card twice, for any outcomes over two calls", async () => {
    for (const script of scripts(2 * MAX_ATTEMPTS)) {
      const store = storeWith();
      const processor = new ScriptedProcessor(script);
      await chargeInvoice("inv_1", processor, store);
      await chargeInvoice("inv_1", processor, store);

      const keys = new Set(processor.requests.map((r) => r.idempotencyKey));
      expect(keys.size, `one key per invoice, script ${script}`).toBe(1);
      expect(processor.charges, `script ${script}`).toBeLessThanOrEqual(1);
    }
  });

  it("sends at most MAX_ATTEMPTS requests per call and retries only timeouts", async () => {
    for (const script of scripts(MAX_ATTEMPTS)) {
      const processor = new ScriptedProcessor(script);
      await chargeInvoice("inv_1", processor, storeWith());
      const firstStop = script.findIndex((o) => o !== "timeout-before-charge" && o !== "timeout-after-charge");
      const expected = firstStop === -1 ? MAX_ATTEMPTS : firstStop + 1;
      expect(processor.requests.length, `script ${script}`).toBe(expected);
    }
  });
});

describe("retryFailedInvoices conforms to the TLA+ model", () => {
  it("charges only a failed invoice, with the invoice key (NightKeyOf = InvoiceKey)", async () => {
    for (const status of ["open", "paid", "failed"] as const) {
      const processor = new ScriptedProcessor([]);
      await retryFailedInvoices(processor, storeWith(status));
      expect(processor.requests.length, status).toBe(status === "failed" ? 1 : 0);
    }
    const processor = new ScriptedProcessor(["declined"]);
    const store = storeWith("failed");
    await retryFailedInvoices(processor, store);
    await retryFailedInvoices(processor, store);
    expect(processor.requests.map((r) => r.idempotencyKey)).toEqual([idempotencyKey("inv_1"), idempotencyKey("inv_1")]);
  });

  it("then behaves as chargeInvoice: retries only timeouts, marks paid or failed (Caller* actions)", async () => {
    for (const script of scripts(MAX_ATTEMPTS)) {
      const store = storeWith("failed");
      const processor = new ScriptedProcessor(script);
      const recovered = await retryFailedInvoices(processor, store);
      const firstStop = script.findIndex((o) => o !== "timeout-before-charge" && o !== "timeout-after-charge");
      expect(processor.requests.length, `script ${script}`).toBe(firstStop === -1 ? MAX_ATTEMPTS : firstStop + 1);
      // A request that is not a timeout gets an answer when it charges, or
      // when an earlier timeout-after-charge already used the key (a replay).
      const paid = firstStop !== -1 && (script[firstStop] === "ok" || processor.charges === 1);
      expect(store.get("inv_1").status, `script ${script}`).toBe(paid ? "paid" : "failed");
      expect(recovered, `script ${script}`).toBe(paid ? 1 : 0);
    }
  });
});

describe("NoDoubleCharge on the real code, with the nightly job", () => {
  it("never charges the card twice: call, night 1, call, night 2", async () => {
    for (const script of scripts(3 * MAX_ATTEMPTS)) {
      const store = storeWith();
      const processor = new ScriptedProcessor(script);
      await chargeInvoice("inv_1", processor, store);
      await retryFailedInvoices(processor, store);
      await chargeInvoice("inv_1", processor, store);
      await retryFailedInvoices(processor, store);
      expect(processor.charges, `script ${script}`).toBeLessThanOrEqual(1);
    }
  });
});
