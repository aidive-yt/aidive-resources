// Fails when a test name or an identifier in src/ or test/ uses a term that GLOSSARY.md lists under _Avoid_.
// Matching is by whole phrase (plural allowed), case-insensitive; identifiers are split on camelCase and _.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const TEST_CALLS = new Set(["it", "test", "describe"]);

function avoidedTerms(glossary) {
  const terms = [];
  let preferred = null;
  for (const line of glossary.split("\n")) {
    const heading = line.match(/^\*\*(.+?)\*\*:\s*$/);
    if (heading) preferred = heading[1];
    const avoid = line.match(/^_Avoid_:\s*(.+)$/);
    if (avoid) {
      for (const term of avoid[1].split(",")) terms.push({ term: words(term), preferred });
    }
  }
  return terms;
}

function words(text) {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function* tsFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* tsFiles(path);
    else if (entry.name.endsWith(".ts")) yield path;
  }
}

function* namesIn(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = function* (node) {
    if (ts.isIdentifier(node)) yield { node, text: node.text };
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(ts.isPropertyAccessExpression(node.expression) ? node.expression.expression : node.expression) &&
      TEST_CALLS.has((ts.isPropertyAccessExpression(node.expression) ? node.expression.expression : node.expression).text)
    ) {
      const title = node.arguments[0];
      if (title && (ts.isStringLiteral(title) || ts.isNoSubstitutionTemplateLiteral(title))) yield { node: title, text: title.text };
    }
    for (const child of node.getChildren(source)) yield* visit(child);
  };
  for (const found of visit(source)) {
    const { line } = source.getLineAndCharacterOfPosition(found.node.getStart(source));
    yield { line: line + 1, text: found.text };
  }
}

const terms = avoidedTerms(readFileSync("GLOSSARY.md", "utf8"));
const problems = [];
for (const dir of ["src", "test"]) {
  for (const file of tsFiles(dir)) {
    for (const { line, text } of namesIn(file)) {
      const padded = ` ${words(text)} `;
      for (const { term, preferred } of terms) {
        if (padded.includes(` ${term} `) || padded.includes(` ${term}s `)) {
          problems.push(`${file}:${line}  "${text}" uses "${term}"; GLOSSARY.md says use "${preferred}"`);
        }
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} glossary problem(s).`);
  process.exit(1);
}
