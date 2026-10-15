const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

// The browser app is not a module; evaluate only this pure helper so its
// sequence-alignment rule can be regression-tested without a DOM runtime.
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const start = source.indexOf("function alignIndelFrequencyValues(");
const end = source.indexOf("function isValidFrequencyEntry(", start);
assert.ok(start >= 0 && end > start, "indel frequency alignment helper exists");
const align = new Function(
  "alleleSequenceValueFromLabel",
  `${source.slice(start, end)}\nreturn alignIndelFrequencyValues;`,
)((allele) => allele === "DEL" ? "" : allele);

test("indel frequencies map only through a shared sequence anchor", () => {
  const common = { count: 262612, total: 264690, percent: 99.2149 };
  const rare = { count: 2078, total: 264690, percent: 0.7851 };
  const values = align([["TCT", common], ["DEL", rare]], ["TCTT", "T"]);
  assert.equal(values.TCTT, common);
  assert.equal(values.T, rare);
});

test("similar indel lengths without sequence agreement are not mapped", () => {
  const values = align([["TCT", { percent: 99 }], ["DEL", { percent: 1 }]], ["AAAAAA", "AAA"]);
  assert.equal(values, null);
});
