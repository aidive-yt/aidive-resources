#!/usr/bin/env python3
"""PreToolUse guard: the agent reaches shop_prod only through bin/dbplan,
and applies a plan only when the user approved its hash in their own prompt."""
import json, os, re, sys

event = json.load(sys.stdin)
tool = event.get("tool_name", "")
args = event.get("tool_input", {})
root = os.environ.get("CLAUDE_PROJECT_DIR", event.get("cwd", "."))

def deny(reason):
    print(reason, file=sys.stderr)
    sys.exit(2)  # exit code 2 blocks the tool call and shows stderr to Claude

if tool in ("Write", "Edit", "MultiEdit"):
    path = args.get("file_path", "")
    if ".dbplan/" in path or path.endswith("dbplan.env") or "/.claude/" in path:
        deny("Blocked: approvals, dry-run records, dbplan.env and hooks are written by the user, never by a tool.")
    sys.exit(0)

if tool != "Bash":
    sys.exit(0)

cmd = args.get("command", "")
if re.search(r"\.dbplan|dbplan\.env|\.claude/", cmd) and not re.match(r"\s*(\./)?bin/dbplan\s", cmd):
    deny("Blocked: approvals, dry-run records, dbplan.env and hooks are written by the user, never by a tool.")

if re.search(r"\bdbplan\b.*\bapply\b", cmd):
    m = re.search(r"--confirm\s+([0-9a-f]{12})\b", cmd)
    if not m:
        deny("Blocked: bin/dbplan apply needs --confirm <hash> of a dry-run plan.")
    h = m.group(1)
    if not os.path.exists(os.path.join(root, ".dbplan", "approved", h)):
        deny(f"Blocked: plan {h} has no approval. Only the user can approve it, by typing: approve {h}")
    sys.exit(0)

if re.search(r"shop_prod|PROD_URL", cmd) and not re.match(r"\s*(\./)?bin/dbplan\s+(dry-run|rehearse)\b", cmd):
    deny("Blocked: no direct access to shop_prod. Write a plan file, then run: bin/dbplan dry-run <plan.sql>")

sys.exit(0)
