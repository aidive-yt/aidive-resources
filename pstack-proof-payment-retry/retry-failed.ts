import { chargeInvoice } from "../payments/charge.js";
import { Gateway } from "../payments/gateway.js";
import { InvoiceStore } from "../store/invoices.js";

// Runs every night: gives each failed invoice one more try through
// chargeInvoice, so it reuses the invoice's idempotency key. A "failed"
// invoice may already have been charged (the answer timed out), and a new key
// would let the processor charge the card a second time.
export async function retryFailedInvoices(gateway: Gateway, store: InvoiceStore): Promise<number> {
  let recovered = 0;
  for (const invoice of store.list()) {
    if (invoice.status !== "failed") continue;
    if ((await chargeInvoice(invoice.id, gateway, store)) === "paid") recovered++;
  }
  return recovered;
}
