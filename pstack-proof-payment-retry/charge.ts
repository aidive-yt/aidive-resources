import { Gateway, GatewayTimeoutError } from "./gateway.js";
import { InvoiceStore } from "../store/invoices.js";

export const MAX_ATTEMPTS = 3;

export function idempotencyKey(invoiceId: string): string {
  return `invoice:${invoiceId}`;
}

// Charges an open invoice. A timeout is retried with the same idempotency
// key, because the processor may have run the charge before the timeout.
export async function chargeInvoice(
  invoiceId: string,
  gateway: Gateway,
  store: InvoiceStore,
): Promise<"paid" | "failed"> {
  const invoice = store.get(invoiceId);
  if (invoice.status === "paid") return "paid";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { chargeId } = await gateway.charge({
        invoiceId,
        amountCents: invoice.amountCents,
        idempotencyKey: idempotencyKey(invoiceId),
      });
      store.markPaid(invoiceId, chargeId);
      return "paid";
    } catch (err) {
      if (err instanceof GatewayTimeoutError && attempt < MAX_ATTEMPTS) continue;
      store.markFailed(invoiceId);
      return "failed";
    }
  }
  store.markFailed(invoiceId);
  return "failed";
}
