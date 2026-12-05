#!/bin/bash
# PreToolUse hook: refuses a billing write whose amount is over the limit.
# Claude Code permission rules match the tool name only. This hook reads the arguments.
LIMIT_CENTS=100000
amount=$(jq -r '.tool_input.amount_cents // 0')
if [ "$amount" -gt "$LIMIT_CENTS" ]; then
  jq -n --arg reason "amount_cents $amount is over the $LIMIT_CENTS limit. A person makes this change in the billing app." \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $reason}}'
fi
