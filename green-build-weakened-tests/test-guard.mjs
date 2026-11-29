#!/usr/bin/env node
// Flags the test changes a human should read before merging.
// Each finding is printed; the script exits 1 when there is one, so CI marks the change "needs a human".
import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "origin/main";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const lines = (text) => text.split("\n").filter(Boolean);

const isTest = (file) => /(^|\/)test\//.test(file) || /\.test\.[cm]?[jt]sx?$/.test(file);
const changed = lines(git("diff", "--name-only", `${base}...HEAD`));
const modifiedTests = lines(git("diff", "--name-only", "--diff-filter=M", `${base}...HEAD`)).filter(isTest);
const production = changed.filter((file) => file.startsWith("src/"));
const findings = [];

// 1. An existing test changed and no production code did: the fix may be in the test.
if (modifiedTests.length > 0 && production.length === 0) {
  findings.push(`test-only change to existing tests: ${modifiedTests.join(", ")}`);
}

const testDiff = changed.some(isTest) ? git("diff", "--unified=0", `${base}...HEAD`, "--", ...changed.filter(isTest)) : "";
const added = lines(testDiff).filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const removed = lines(testDiff).filter((l) => l.startsWith("-") && !l.startsWith("---"));
const count = (rows, re) => rows.filter((l) => re.test(l)).length;

// 2. Fewer assertions than before.
const expectRe = /\bexpect\(/;
if (count(removed, expectRe) > count(added, expectRe)) {
  findings.push(`fewer expect() calls: ${count(removed, expectRe)} removed, ${count(added, expectRe)} added`);
}

// 3. An exact matcher replaced by a looser one.
const strictRe = /\.(toBe|toEqual|toStrictEqual)\(/;
const looseRe = /\.(toContain|toMatchObject|toBeDefined|toBeTruthy|toBeCloseTo|toBeGreaterThan|toBeGreaterThanOrEqual)\(|expect\.(arrayContaining|objectContaining)\(/;
if (count(removed, strictRe) > 0 && count(added, looseRe) > 0) {
  findings.push("an exact matcher was removed and a looser one added");
}

// 4. A test skipped, focused or left as a todo.
const skipRe = /\b(it|test|describe)\.(skip|only|todo|skipIf)\b|\bx(it|describe)\(/;
if (count(added, skipRe) > 0) findings.push("a test was skipped, focused or marked todo");

// 5. A retry added, in a test or in the config.
const configDiff = git("diff", "--unified=0", `${base}...HEAD`, "--", "vitest.config.ts", "package.json");
const retryRe = /\bretry\b|--retry/;
if (count(added, retryRe) + count(lines(configDiff).filter((l) => l.startsWith("+")), retryRe) > 0) {
  findings.push("a retry was added");
}

// 6. A wait or a polling loop added to an existing test.
const waitDiff = modifiedTests.length > 0 ? git("diff", "--unified=0", `${base}...HEAD`, "--", ...modifiedTests) : "";
const waitRe = /\bsetTimeout\(|\bsleep\(|\bwaitFor\w*\(/;
if (count(lines(waitDiff).filter((l) => l.startsWith("+")), waitRe) > 0) {
  findings.push("a wait or a polling loop was added to an existing test");
}

// 7. No test fails on the old code.
try {
  execFileSync("bash", ["scripts/red-on-old.sh", base], { stdio: "ignore" });
} catch {
  findings.push(`no test fails on ${base}: the change adds no evidence`);
}

if (findings.length === 0) {
  console.log("test-guard: no finding");
} else {
  console.log(`test-guard: ${findings.length} finding(s), a human reads this change before merge`);
  for (const finding of findings) console.log(`  - ${finding}`);
  process.exit(1);
}
