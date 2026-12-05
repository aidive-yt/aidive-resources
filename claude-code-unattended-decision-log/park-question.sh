#!/bin/bash
# PreToolUse hook on AskUserQuestion: write the question to QUESTIONS.md, then deny the call
# with a reason that tells Claude what to do instead of waiting.
input=$(cat)
{
  echo
  echo "## $(date '+%Y-%m-%d %H:%M') — asked while nobody was here"
  echo "$input" | jq -r '.tool_input.questions[] | "- \(.question)\n" + ([.options[] | "  - option: \(.label)"] | join("\n"))'
} >> "$CLAUDE_PROJECT_DIR/QUESTIONS.md"
jq -n '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: "Nobody is here to answer. The question is parked in QUESTIONS.md. Add your recommended option under it, log the call in DECISIONS.md if you go ahead with it, and keep working on what it does not block."
  }
}'
