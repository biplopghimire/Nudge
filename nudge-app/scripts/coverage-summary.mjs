// Prints Jest's coverage totals as a Markdown table, for the GitHub Actions job summary.
// Run after `npm run test:coverage` (which writes coverage/coverage-summary.json).
import { readFileSync } from "node:fs";

const MINIMUM = 90; // matches coverageThreshold in package.json (lines and statements)
const { total } = JSON.parse(readFileSync("coverage/coverage-summary.json", "utf8"));

const rows = [
  ["Lines", total.lines, true],
  ["Statements", total.statements, true],
  ["Functions", total.functions, false],
  ["Branches", total.branches, false],
].map(([name, { pct, covered, total: all }, required]) => {
  const status = required ? (pct >= MINIMUM ? "✅" : "❌") : "";
  return `| ${name} | ${pct.toFixed(2)}% | ${covered} / ${all} | ${required ? `${MINIMUM}% ${status}` : "—"} |`;
});

console.log(
  [
    `### App test coverage: ${total.lines.pct.toFixed(1)}% of lines`,
    "",
    "| | Coverage | Covered | Minimum |",
    "|---|---:|---:|---:|",
    ...rows,
  ].join("\n")
);
