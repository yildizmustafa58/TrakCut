const assert = require("node:assert/strict");
const test = require("node:test");
const { formats } = require("../assets/citation-tools.js");
const metadata = require("../assets/citation.json");

test("all archive citation exports identify the frozen Zenodo release", () => {
  const citations = formats(metadata, "0.3.5", true);
  assert.equal(citations.version, "0.3.4");
  for (const kind of ["apa", "vancouver", "bibtex", "endnote"]) {
    assert.ok(citations[kind].includes("0.3.4"));
    assert.ok(citations[kind].includes("10.5281/zenodo.24710925"));
    assert.ok(!citations[kind].includes("0.3.5"));
  }
  assert.match(citations.bibtex, /doi = \{10.5281\/zenodo\.24710925\}/);
  assert.match(citations.endnote, /%0 Computer Program\n/);
});

test("a later runtime version never inherits the earlier release DOI", () => {
  const citations = formats(metadata, "0.3.5", false);
  for (const kind of ["apa", "vancouver", "bibtex", "endnote"]) {
    assert.ok(citations[kind].includes("0.3.5"));
    assert.ok(citations[kind].includes(metadata.repository));
    assert.ok(!citations[kind].includes("10.5281/"));
  }
  assert.throws(() => formats(metadata, "", false), /version is required/);
});
