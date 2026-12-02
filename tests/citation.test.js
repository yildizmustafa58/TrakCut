const assert = require("node:assert/strict");
const test = require("node:test");
const { formats } = require("../assets/citation-tools.js");
const metadata = require("../assets/citation.json");
const kinds = ["apa", "vancouver", "mdpi", "bibtex", "endnote"];

test("default and current citations use the 0.3.5 Zenodo DOI in every format", () => {
  const citations = formats(metadata, "0.3.5", true);
  assert.equal(citations.version, "0.3.5");
  for (const kind of kinds) {
    assert.ok(citations[kind].includes("0.3.5"));
    assert.ok(citations[kind].includes("10.5281/zenodo.24717437"));
    assert.ok(!citations[kind].includes("10.5281/zenodo.24710925"));
    assert.equal(formats(metadata, "0.3.5", false)[kind], citations[kind]);
  }
  assert.match(citations.bibtex, /doi = \{10.5281\/zenodo\.24717437\}/);
  assert.match(citations.endnote, /%0 Computer Program\n/);
});

test("selecting the earlier 0.3.4 archive preserves its own DOI", () => {
  const citations = formats(metadata, "0.3.5", "0.3.4");
  assert.equal(citations.version, "0.3.4");
  for (const kind of kinds) {
    assert.ok(citations[kind].includes("0.3.4"));
    assert.ok(citations[kind].includes("10.5281/zenodo.24710925"));
    assert.ok(!citations[kind].includes("10.5281/zenodo.24717437"));
    assert.ok(!citations[kind].includes("Budak"));
  }
});

test("a later runtime version never inherits the earlier release DOI", () => {
  const citations = formats(metadata, "0.3.6", false);
  for (const kind of kinds) {
    assert.ok(citations[kind].includes("0.3.6"));
    assert.ok(citations[kind].includes(metadata.repository));
    assert.ok(!citations[kind].includes("10.5281/"));
  }
  assert.throws(() => formats(metadata, "", false), /version is required/);
});

test("all current citation exports keep Metin Budak first and Mustafa Yildiz second", () => {
  const citations = formats(metadata, "0.3.5");
  assert.match(citations.apa, /^Budak, M\., & Yildiz, M\. \(2026\)/);
  assert.match(citations.vancouver, /^Budak M, Yildiz M\./);
  assert.match(citations.mdpi, /^Budak, M\.; Yildiz, M\. TrakCut:/);
  assert.match(citations.bibtex, /author = \{Budak, Metin and Yildiz, Mustafa\}/);
  assert.match(citations.endnote, /%A Budak, Metin\n%A Yildiz, Mustafa\n/);
  const cff = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "CITATION.cff"), "utf8");
  assert.match(cff, /authors:\s*\n  - family-names: Budak\s*\n    given-names: Metin[\s\S]*?  - family-names: Yildiz\s*\n    given-names: Mustafa/);
  assert.match(cff, /version: "0\.3\.5"/);
});
