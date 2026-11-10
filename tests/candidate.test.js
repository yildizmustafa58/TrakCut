const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function appFunction(name) {
  const match = new RegExp(`^function ${name}\\(`, "m").exec(source);
  assert.ok(match, `${name} exists`);
  const end = source.indexOf("\n}", match.index);
  assert.ok(end > match.index, `${name} has a top-level closing brace`);
  return source.slice(match.index, end + 2);
}

function harness() {
  const nodes = new Map();
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, { hidden: false, innerHTML: "", disabled: true });
    return nodes.get(selector);
  };
  const context = vm.createContext({
    selectedDesign: null,
    enzymes: [{ name: "EcoTest", motif: "AC" }],
    document: { querySelector: node },
    t: (key, values = {}) => key === "allele" ? `Allele ${values.allele}` : key,
    alleleSequenceValue: (_snp, allele) => allele === "DEL" ? "" : allele,
    alleleSequence: (snp, allele) => `${snp.flankLeft}${allele === "DEL" ? "" : allele}${snp.flankRight}`,
    alleleSequenceLength: (snp, allele) => snp.flankLeft.length + (allele === "DEL" ? 0 : allele.length) + snp.flankRight.length,
    findMotifPositions: (sequence, motif) => Array.from({ length: sequence.length - motif.length + 1 }, (_, index) => index).filter((index) => sequence.slice(index, index + motif.length) === motif),
    cutCoordinatesForPositions: (_enzyme, positions) => positions.map((index) => index + 1),
  });
  vm.runInContext([
    "chooseFeaturedDesign", "isPrimaryCandidate", "renderFeaturedCandidate", "enzymeNamesHtml", "escapeHtml", "scoreValue",
    "supplierEntries", "supplierListText",
    "buildGelLanes", "bandsForSelectedDesign", "fragmentsFromCuts", "gelLadderBands",
    "mapDesignChangesToAllele", "mapAllelePosition", "variantRangeForAllele", "applyAbsoluteChanges",
  ].map(appFunction).join("\n"), context);
  return { context, node };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function natural(enzyme, extraCuts = [], priority = 0, allele = "C") {
  return { enzyme, motif: "AC", commercial: true, priority, allele, nonSnpCuts: extraCuts, supplierCodes: ["N"], fragments: [3, 2] };
}

function engineered(enzyme, changeCount, score, priority = 0) {
  return { type: "engineered", enzyme, commercial: true, changeCount, scoreText: `${score}/100`, priority, motif: "AC", enzymeMotif: "AC", allele: "C", locus: 2, changes: [{ index: 0, from: "G", to: "A" }], supplierCodes: ["N"] };
}

function analysis(naturalHits = [], designs = []) {
  return { snp: { id: "rs1", flankLeft: "GG", flankRight: "TT", alleles: ["C", "T"] }, natural: naturalHits, prioritized: designs };
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test("featured candidate prefers a commercial natural digest over mismatch or research-only hits", () => {
  const { context } = harness();
  const state = analysis([
    { ...natural("Research", [], 999), commercial: false },
    natural("EcoTest", [1], 1),
  ], [engineered("Engineered", 1, 100, 999)]);
  const candidate = context.chooseFeaturedDesign(state);
  assert.equal(candidate.enzyme, "EcoTest");
  assert.equal(candidate.type, "natural");
  assert.equal(candidate.extraCutCount, 1);
});

test("fewer target-allele background cuts outrank catalog priority", () => {
  const { context } = harness();
  const candidate = context.chooseFeaturedDesign(analysis([
    natural("HighCatalogPriority", [1, 4], 999),
    natural("CleanerDigest", [], 1),
  ]));
  assert.equal(candidate.enzyme, "CleanerDigest");
  assert.equal(candidate.extraCutCount, 0);
});

test("a catalog-listed enzyme requiring modified DNA cannot become the featured candidate", () => {
  const { context } = harness();
  const candidate = context.chooseFeaturedDesign(analysis([
    { ...natural("DpnI", [], 999), catalogCaution: "modificationDependent" },
    natural("DpnII", [1], 1),
  ]));
  assert.equal(candidate.enzyme, "DpnII");
});

test("natural extra-cut ranking considers the worst target allele of the same enzyme and motif", () => {
  const { context } = harness();
  const candidate = context.chooseFeaturedDesign(analysis([
    natural("MixedTargets", [], 999, "C"),
    natural("MixedTargets", [2, 4], 999, "G"),
    natural("CleanerDigest", [2], 1),
  ]));
  assert.equal(candidate.enzyme, "CleanerDigest");
  assert.equal(candidate.extraCutCount, 1);
});

test("candidate ranking is deterministic and does not mutate or reorder frozen scientific inputs", () => {
  const { context } = harness();
  const state = deepFreeze(analysis([natural("Zulu", [], 10), natural("Alpha", [], 10, "T"), natural("Alpha", [], 10, "C")], [engineered("One", 1, 99)]));
  const original = JSON.stringify(state);
  const first = context.chooseFeaturedDesign(state);
  const second = context.chooseFeaturedDesign(state);
  assert.deepEqual(plain(first), plain(second));
  assert.equal(first.enzyme, "Alpha");
  assert.equal(first.allele, "C");
  assert.notEqual(first, state.natural[2], "the natural feature is a presentation clone");
  assert.equal(JSON.stringify(state), original);
  assert.equal(context.chooseFeaturedDesign(analysis([...state.natural].reverse())).allele, "C");
});

test("mismatch fallback ranks fewest changes before highest score before catalog priority", () => {
  const { context } = harness();
  const state = analysis([], [
    engineered("TwoChanges", 2, 100, 999),
    engineered("OneLowScore", 1, 60, 999),
    engineered("OneHighScore", 1, 90, 1),
    engineered("OneHighScorePriority", 1, 90, 10),
    { ...engineered("ResearchOnly", 1, 100, 1000), commercial: false },
  ]);
  assert.equal(context.chooseFeaturedDesign(state).enzyme, "OneHighScorePriority");
  assert.equal(context.chooseFeaturedDesign(analysis([], [state.prioritized[0], state.prioritized[1]])).enzyme, "OneLowScore");
});

test("no eligible commercial result yields no featured candidate, not a fabricated recommendation", () => {
  const { context, node } = harness();
  assert.equal(context.chooseFeaturedDesign(null), null);
  assert.equal(context.chooseFeaturedDesign({}), null);
  const state = analysis([{ ...natural("Research"), commercial: false }], [{ ...engineered("Research", 1, 90), commercial: false }]);
  assert.equal(context.chooseFeaturedDesign(state), null);
  context.renderFeaturedCandidate(state);
  assert.equal(node("#featuredCandidate").hidden, true);
  assert.equal(node("#featuredCandidate").innerHTML, "");
  context.renderFeaturedCandidate(null);
  assert.equal(node("#downloadGelButton").disabled, true);
});

test("featured candidate escapes enzyme names, motifs, suppliers and allele labels", () => {
  const { context, node } = harness();
  const malicious = '<img src=x onerror="alert(1)">';
  const hit = { ...natural(malicious), motif: "<svg/onload=x>", supplierCodes: ["<script>x</script>"] };
  const state = analysis([hit]);
  state.snp.alleles = ["<b>C</b>"];
  hit.allele = state.snp.alleles[0];
  context.renderFeaturedCandidate(state);
  const html = node("#featuredCandidate").innerHTML;
  assert.doesNotMatch(html, /<img|<script|<svg|<b>/);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;svg\/onload=x&gt;/);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.match(html, /Allele &lt;b&gt;C&lt;\/b&gt;/);
});

test("natural featured fragment summaries use exactly the gel's single-enzyme allele profiles", () => {
  const { context, node } = harness();
  const state = analysis([natural("EcoTest")]);
  context.renderFeaturedCandidate(state);
  const html = node("#featuredCandidate").innerHTML;
  const lanes = plain(context.buildGelLanes(state)).slice(1);
  for (const lane of lanes) {
    assert.ok(html.includes(`<strong>${lane.label}</strong>: ${lane.bands.join(" / ")} bp`));
  }
  assert.match(html, /featuredNaturalBasis/);
  assert.match(html, /featuredCaution/);
});

test("mismatch featured summaries and gel share calculated fragments, not half-length placeholders", () => {
  const { context, node } = harness();
  const state = analysis([], [engineered("EcoTest", 1, 90)]);
  state.snp.flankLeft = "G";
  state.snp.flankRight = "TTTTT";
  state.prioritized[0].locus = 1;
  context.renderFeaturedCandidate(state);
  const lanes = plain(context.buildGelLanes(state)).slice(1);
  assert.deepEqual(lanes.map((lane) => lane.bands), [[6, 1], [7]]);
  for (const lane of lanes) {
    assert.ok(node("#featuredCandidate").innerHTML.includes(`<strong>${lane.label}</strong>: ${lane.bands.join(" / ")} bp`));
  }
  assert.match(node("#featuredCandidate").innerHTML, /featuredEngineeredBasis/);
});
