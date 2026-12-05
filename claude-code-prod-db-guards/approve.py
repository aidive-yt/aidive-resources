#!/usr/bin/env python3
"""UserPromptSubmit hook: when the user types `approve <hash>`, record the approval.
It runs on the user's own prompt, so no tool call of the agent can create one."""
import json, os, re, sys, datetime

event = json.load(sys.stdin)
m = re.search(r"\bapprove\s+([0-9a-f]{12})\b", event.get("prompt", ""))
if m:
    root = os.environ.get("CLAUDE_PROJECT_DIR", event.get("cwd", "."))
    folder = os.path.join(root, ".dbplan", "approved")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, m.group(1)), "w") as f:
        f.write(datetime.datetime.now().isoformat(timespec="seconds") + "\n")
    print(f"The user approved plan {m.group(1)} in their own prompt.")
sys.exit(0)
