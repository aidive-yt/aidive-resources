---------------------------- MODULE ChargeInvoice ----------------------------
(* chargeInvoice() in src/payments/charge.ts, run by several callers for the
   same invoice (inv_1), plus the nightly retryFailedInvoices() job in
   src/jobs/retry-failed.ts, against a card processor that may time out before
   or after it runs the charge.

   One TLA+ step = the code between two awaits. JavaScript runs that code
   without interleaving, so each step below is indivisible in the real code.

   Code map:
     CallerStarts        charge.ts  store.get + paid check + first gateway.charge
     NightStarts         retry-failed.ts  store.list() snapshot + `status !== "failed"`
                                    check, then chargeInvoice up to its first
                                    await (store.get + paid check + first
                                    gateway.charge): one sync block for one
                                    invoice. Nights run one after another.
                                    After this a night is a chargeInvoice
                                    call: the Caller* actions below.
     CallerGetsPaid      charge.ts  store.markPaid after gateway.charge resolves
     CallerRetries       charge.ts  catch GatewayTimeoutError, attempt < MAX_ATTEMPTS,
                                    `continue` straight into the next gateway.charge
     CallerGivesUp       charge.ts  catch, any other case -> store.markFailed
     Processor*          gateway.ts contract: at most one charge per idempotency
                                    key; a repeated key gets the first result;
                                    a timeout may come before or after the charge
                                    (test/fake-gateway.ts Step) *)
EXTENDS Naturals, Sequences, TLC

CONSTANTS
  Callers,        \* concurrent or repeated chargeInvoice("inv_1") calls
  MaxAttempts,    \* MAX_ATTEMPTS in src/payments/charge.ts
  KeyOf(_, _),    \* idempotency key sent by caller c on attempt a
  NumNights,      \* runs of retryFailedInvoices (src/jobs/retry-failed.ts)
  NightKeyOf(_, _), \* idempotency key sent by the job on night n, attempt a
  Dedupes         \* TRUE: the processor honours idempotency keys (gateway.ts)

Nights == 1..NumNights
Actors == Callers \cup Nights   \* everything that sends charge requests
\* Keys are strings, as in the code, so TLC can compare any two of them.

VARIABLES
  status,   \* InvoiceStore status of inv_1: "open" | "paid" | "failed"
  pc,       \* per actor: "idle" | "waiting" | "done"
  attempt,  \* per actor: chargeInvoice's loop variable `attempt`
  net,      \* per actor: "none" | "sent" | "ok" | "timeout" | "declined"
  sentKey,  \* per actor: key on the request in flight
  byKey,    \* processor: keys that already ran a charge
  charges   \* processor: charges actually made to the card for inv_1

vars == <<status, pc, attempt, net, sentKey, byKey, charges>>

\* idempotencyKey(invoiceId) in charge.ts: one key per invoice.
InvoiceKey(c, a) == "invoice:inv_1"
\* Broken variant for the self-test: a fresh key on every attempt.
AttemptKey(c, a) == "invoice:inv_1:" \o ToString(c) \o "-" \o ToString(a)
\* Broken variant for the self-test: the job before 8bd671b sent
\* `invoice:${invoice.id}:night-${night}`, a new key each night.
PerNightKey(n, a) == "invoice:inv_1:night-" \o ToString(n)

Init ==
  /\ status = "open"
  /\ pc = [x \in Actors |-> "idle"]
  /\ attempt = [x \in Actors |-> 0]
  /\ net = [x \in Actors |-> "none"]
  /\ sentKey = [x \in Actors |-> "none"]
  /\ byKey = {}
  /\ charges = 0

Send(c, a) ==
  /\ attempt' = [attempt EXCEPT ![c] = a]
  /\ net' = [net EXCEPT ![c] = "sent"]
  /\ sentKey' = [sentKey EXCEPT ![c] = IF c \in Nights THEN NightKeyOf(c, a) ELSE KeyOf(c, a)]

\* ---- the caller: chargeInvoice ----

CallerStarts(c) ==
  /\ pc[c] = "idle"
  /\ IF status = "paid"
       THEN /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ UNCHANGED <<attempt, net, sentKey>>
       ELSE /\ pc' = [pc EXCEPT ![c] = "waiting"]
            /\ Send(c, 1)
  /\ UNCHANGED <<status, byKey, charges>>

CallerGetsPaid(c) ==
  /\ net[c] = "ok"
  /\ status' = "paid"
  /\ pc' = [pc EXCEPT ![c] = "done"]
  /\ net' = [net EXCEPT ![c] = "none"]
  /\ UNCHANGED <<attempt, sentKey, byKey, charges>>

CallerRetries(c) ==
  /\ net[c] = "timeout"
  /\ attempt[c] < MaxAttempts
  /\ Send(c, attempt[c] + 1)
  /\ UNCHANGED <<status, pc, byKey, charges>>

CallerGivesUp(c) ==
  /\ \/ net[c] = "declined"
     \/ net[c] = "timeout" /\ attempt[c] >= MaxAttempts
  /\ status' = "failed"
  /\ pc' = [pc EXCEPT ![c] = "done"]
  /\ net' = [net EXCEPT ![c] = "none"]
  /\ UNCHANGED <<attempt, sentKey, byKey, charges>>

\* ---- the nightly job: retryFailedInvoices, for inv_1 ----
\* Only its start differs from chargeInvoice; see the code map.

NightStarts(n) ==
  /\ pc[n] = "idle"
  /\ \A m \in Nights : m < n => pc[m] = "done"
  /\ IF status = "failed"
       THEN /\ pc' = [pc EXCEPT ![n] = "waiting"]
            /\ Send(n, 1)
       ELSE /\ pc' = [pc EXCEPT ![n] = "done"]
            /\ UNCHANGED <<attempt, net, sentKey>>
  /\ UNCHANGED <<status, byKey, charges>>

\* ---- the card processor ----

Fresh(c) == ~Dedupes \/ sentKey[c] \notin byKey

ProcessorTimesOutBeforeCharge(c) ==
  /\ net[c] = "sent"
  /\ net' = [net EXCEPT ![c] = "timeout"]
  /\ UNCHANGED <<status, pc, attempt, sentKey, byKey, charges>>

ChargeOnce(c) ==
  /\ net[c] = "sent"
  /\ Fresh(c)
  /\ byKey' = byKey \union {sentKey[c]}
  /\ charges' = charges + 1
  /\ UNCHANGED <<status, pc, attempt, sentKey>>

ProcessorChargesAndAnswers(c) ==
  /\ ChargeOnce(c)
  /\ net' = [net EXCEPT ![c] = "ok"]

ProcessorChargesThenTimesOut(c) ==
  /\ ChargeOnce(c)
  /\ net' = [net EXCEPT ![c] = "timeout"]

ProcessorReplays(c) ==
  /\ net[c] = "sent"
  /\ ~Fresh(c)
  /\ net' \in {[net EXCEPT ![c] = "ok"], [net EXCEPT ![c] = "timeout"]}
  /\ UNCHANGED <<status, pc, attempt, sentKey, byKey, charges>>

ProcessorDeclines(c) ==
  /\ net[c] = "sent"
  /\ Fresh(c)
  /\ net' = [net EXCEPT ![c] = "declined"]
  /\ UNCHANGED <<status, pc, attempt, sentKey, byKey, charges>>

AllDone == \A x \in Actors : pc[x] = "done"
Finished == AllDone /\ UNCHANGED vars

Next ==
  \/ \E c \in Callers : CallerStarts(c)
  \/ \E n \in Nights : NightStarts(n)
  \/ \E x \in Actors :
       \/ CallerGetsPaid(x)
       \/ CallerRetries(x)
       \/ CallerGivesUp(x)
  \/ \E x \in Actors :
       \/ ProcessorTimesOutBeforeCharge(x)
       \/ ProcessorChargesAndAnswers(x)
       \/ ProcessorChargesThenTimesOut(x)
       \/ ProcessorReplays(x)
       \/ ProcessorDeclines(x)
  \/ Finished

Spec == Init /\ [][Next]_vars

\* ---- properties ----

\* The card is charged at most once for the invoice.
NoDoubleCharge == charges <= 1

\* Once every call has returned, the invoice says "paid" exactly when the
\* card was charged.
InvoiceMatchesCard == AllDone => ((status = "paid") <=> (charges = 1))

TypeOK ==
  /\ status \in {"open", "paid", "failed"}
  /\ pc \in [Actors -> {"idle", "waiting", "done"}]
  /\ attempt \in [Actors -> 0..MaxAttempts]
  /\ net \in [Actors -> {"none", "sent", "ok", "timeout", "declined"}]
=============================================================================
