#!/usr/bin/env bash
# Runs this branch's tests against the production code of a base commit.
# A fix proves something only when at least one of its tests fails on the old code.
set -uo pipefail
base="${1:-origin/main}"
old="$(mktemp -d)"
git worktree add --quiet --detach "$old" "$base"
rm -rf "$old/test" && cp -R test "$old/test"
ln -s "$PWD/node_modules" "$old/node_modules"
(cd "$old" && node_modules/.bin/vitest run)
status=$?
git worktree remove --force "$old"
if [ "$status" -eq 0 ]; then
  echo "red-on-old: every test also passes on $base. No test fails on the old code."
  exit 1
fi
echo "red-on-old: at least one test fails on $base and passes on this branch."
