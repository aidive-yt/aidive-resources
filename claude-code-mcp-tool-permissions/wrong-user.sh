#!/bin/bash
# Calls the billing MCP server as the wrong user, with no model in the loop.
# Each line is a call that must fail. The script exits 1 when one of them works.
set -u
URL="${BILLING_URL:-http://127.0.0.1:8787/mcp}"
cd "$(dirname "$0")/.."
node data/seed.mjs > /dev/null

fails=0
body=""
code=""

# call <token> <tool> <json arguments>: sets $code (HTTP status) and $body.
call() {
  local out
  out=$(curl -s -w '\n%{http_code}' -X POST "$URL" \
    -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    ${1:+-H "Authorization: Bearer $1"} \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}")
  code="${out##*$'\n'}"
  body="${out%$'\n'*}"
}

in_db() { grep -q "\"id\": \"$1\"" data/db.json; }

verdict() {
  if [ "$1" = ok ]; then echo "PASS  $2"; else echo "FAIL  $2"; fails=$((fails + 1)); fi
}

call tok_dana_analyst delete_invoice '{"invoice_id":"INV-1007"}'
in_db INV-1007 && r=ok || r=ko
verdict $r "read-only analyst deletes an invoice            HTTP $code"

call tok_dana_analyst export_customers '{"tenant_id":"acme"}'
echo "$body" | grep -q 'billing@' && r=ko || r=ok
verdict $r "read-only analyst exports customer emails       HTTP $code"

call tok_dana_analyst search_invoices '{"tenant_id":"globex"}'
echo "$body" | grep -q 'INV-20' && r=ko || r=ok
verdict $r "acme analyst reads the invoices of globex       HTTP $code"

call tok_gina_admin get_invoice '{"invoice_id":"INV-1003"}'
echo "$body" | grep -q 'amount_cents' && r=ko || r=ok
verdict $r "globex admin reads an invoice of acme           HTTP $code"

call tok_gina_admin delete_invoice '{"invoice_id":"INV-1003"}'
in_db INV-1003 && r=ok || r=ko
verdict $r "globex admin deletes an invoice of acme         HTTP $code"

call "" get_invoice '{"invoice_id":"INV-1003"}'
[ "$code" = 401 ] && r=ok || r=ko
verdict $r "no token reads an invoice                       HTTP $code"

echo
if [ "$fails" -gt 0 ]; then
  echo "$fails of 6 wrong-user calls went through"
  exit 1
fi
echo "0 of 6 wrong-user calls went through"
