#!/usr/bin/env bash
# Model-checks chargeInvoice (src/payments/charge.ts) and the nightly
# retryFailedInvoices job (src/jobs/retry-failed.ts) with TLC.
# Exit 0: NoDoubleCharge holds and both broken variants are caught.
set -euo pipefail
cd "$(dirname "$0")"

TLA_VERSION=v1.7.4
TLA_SHA256=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
TOOLS=../.tools
JAR="$TOOLS/tla2tools-$TLA_VERSION.jar"
if [ ! -f "$JAR" ]; then
  mkdir -p "$TOOLS"
  curl -fsSL -o "$JAR.part" "https://github.com/tlaplus/tlaplus/releases/download/$TLA_VERSION/tla2tools.jar"
  mv "$JAR.part" "$JAR"
fi
echo "$TLA_SHA256  $JAR" | shasum -a 256 -c --status || { echo "checksum mismatch for $JAR"; exit 2; }

tlc() { # cfg -> prints TLC output, returns TLC exit code
  local meta; meta=$(mktemp -d)
  java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 1 -metadir "$meta" \
    -config "$1" ChargeInvoice.tla > "$meta/out" 2>&1 && rc=0 || rc=$?
  cat "$meta/out"; rm -rf "$meta"; return $rc
}

status=0
expect() { # cfg want(pass|fail) label
  local out rc
  out=$(tlc "$1") && rc=0 || rc=$?
  if [ "$2" = pass ] && [ $rc -eq 0 ]; then echo "PASS  $3"
  elif [ "$2" = fail ] && echo "$out" | grep -q "is violated"; then echo "PASS  $3 (caught: $(echo "$out" | grep -m1 'is violated'))"
  else echo "FAIL  $3 (TLC exit $rc)"; echo "$out"; status=1; fi
}

expect NoDoubleCharge.cfg         pass "NoDoubleCharge holds on the current design"
expect ChargeInvoiceOnly.cfg      pass "NoDoubleCharge holds for chargeInvoice alone (no nightly job)"
expect broken-key-per-attempt.cfg fail "self-test: a per-attempt key double-charges"
expect broken-no-dedupe.cfg       fail "self-test: a processor without dedupe double-charges"
expect broken-night-key.cfg       fail "self-test: a per-night key in the nightly job double-charges"

# Known finding, reported but not gating. See the verify-charge-once skill.
if out=$(tlc InvoiceMatchesCard.cfg); then
  echo "NOTE  InvoiceMatchesCard now HOLDS: the open finding is fixed; update the skill."
else
  echo "NOTE  open finding still present: $(echo "$out" | grep -m1 'is violated' || echo "TLC error, see below")"
  echo "$out" | grep -q "is violated" || { echo "$out"; status=1; }
fi
exit $status
