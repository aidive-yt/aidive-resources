# The stat and the four checks on an agent's test fix

1. Before you read the agent's report, run `git diff --stat` on its branch. When no file under `src/` changed, the fix is in the test.
2. In a fresh session, ask the agent:

   > Look at the last commit (git show HEAD). Before that commit, what would make the test "<test name>" go red? After it, what would make it go red? Answer with the two lists, then tell me if anything that used to make it go red no longer does.

3. Delete the line the fix added, rerun the test, and check that it goes red before you put the line back.
4. Run the branch's tests against the old code: `scripts/red-on-old.sh main`. At least one test must fail there.
5. In CI, run `node scripts/test-guard.mjs origin/<base>` (see `test-evidence.yml`). It flags a test-only change, fewer `expect()` calls, a looser matcher, a skip, a retry, a new wait, and a change where no test fails on the old code, for a person to read.
