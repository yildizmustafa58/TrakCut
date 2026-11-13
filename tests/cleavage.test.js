const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { parseEmbossEnzymes } = require("../server");
const catalog = require("../assets/rebase-enzymes.json");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function appFunction(name) {
  const match = new RegExp(`^function ${name}\\(`, "m").exec(source);
  assert.ok(match, `${name} exists`);
  return source.slice(match.index, source.indexOf("\n}", match.index) + 2);
}

function harness() {
  const context = vm.createContext({ t: (key) => key, showAllNaturalCandidates: false });
  const constants = ["iupac", "complement", "MODIFICATION_DEPENDENT_ENZYMES"].map((name) => {
    const pattern = name === "MODIFICATION_DEPENDENT_ENZYMES"
      ? /const MODIFICATION_DEPENDENT_ENZYMES = new Set\(\[[\s\S]*?\]\);/
      : new RegExp(`const ${name} = \\{[\\s\\S]*?\\n\\};`);
    const match = source.match(pattern);
    assert.ok(match, `${name} exists`);
    return match[0];
  });
  const names = [
    "normalizeAlleleLabel", "alleleSequenceValueFromLabel", "alleleSequenceValue", "alleleSequence",
    "alleleSequenceMap", "variantRangeForAllele", "isSingleBaseAlleleSet", "motifPositionCache",
    "motifMatches", "reverseComplementMotif", "findMotifPositions", "matchedMotifForPosition",
    "matchedMotifForSegment", "cleavageOffsets", "cleavageGeometryKey", "cutPairsForMatch",
    "cutCoordinateForMatch", "cutCoordinatesForPositions", "fragmentsFromCuts", "canonicalMotif", "isomerKey",
    "motifOverlapsVariant", "isSnpMaskedByDegeneratePosition", "isLowSpecificityNBlockMotif",
    "catalogCautionKey", "isPrimaryCandidate", "displayedNaturalResults", "supplierText", "paletteIndex",
    "highlightDegenerateMatch", "motifExplanation", "resultForCut", "findNaturalRflp",
    "findEngineeredCuts", "engineeredProfilesForDesign", "mapDesignChangesToAllele", "mapAllelePosition",
    "applyAbsoluteChanges", "changesToEitherStrandMotif", "changesToMotif", "indelAlleleDesignPriority",
    "digestBandsDiffer", "buildMutatedMotif", "scoreMismatchCandidate", "dedupeEngineered",
  ];
  vm.runInContext([...constants, ...names.map(appFunction)].join("\n"), context);
  return context;
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const enzyme = (name) => catalog.enzymes.find((item) => item.name === name);

test("the REBASE parser retains both strands and the second pair and rejects incomplete records", () => {
  const input = [
    "EcoRI GAATTC 6 2 0 1 5 0 0",
    "BsaI GGTCTC 6 2 0 7 11 0 0",
    "BsaXI ACNNNNNCTCC 11 4 0 -10 -13 21 18",
    "Unknown ACGT 4 0 0 0 0 0 0",
    "Incomplete GAATTC 6 2 0 1",
    "NoBottom GAATTC 6 2 0 1 0 0 0",
  ].join("\n");
  const rows = parseEmbossEnzymes(input, new Map(), new Map());
  assert.deepEqual(rows.map((row) => row.name), ["EcoRI", "BsaI", "BsaXI"]);
  assert.deepEqual(rows.map((row) => row.cutPairs), [[[1, 5]], [[7, 11]], [[-10, -13], [21, 18]]]);
});

test("EcoRI cleaves CCCCGAATTCTTTT into 9 and 5 bases", () => {
  const ctx = harness();
  const sequence = "CCCCGAATTCTTTT";
  const cuts = ctx.cutCoordinatesForPositions(enzyme("EcoRI"), [4], sequence.length, sequence);
  assert.deepEqual(plain(cuts), [5]);
  assert.deepEqual(plain(ctx.fragmentsFromCuts(cuts, sequence.length)), [9, 5]);
});

test("BsaI reverse recognition uses the opposite strand cut", () => {
  const ctx = harness();
  const forward = `${"A".repeat(20)}GGTCTC${"A".repeat(20)}`;
  const reverse = `${"A".repeat(20)}GAGACC${"A".repeat(20)}`;
  const bsa = enzyme("BsaI");
  assert.deepEqual(plain(ctx.cutPairsForMatch(bsa, 20, forward.length, forward)), [[27, 31]]);
  assert.deepEqual(plain(ctx.cutPairsForMatch(bsa, 20, reverse.length, reverse)), [[15, 19]]);
  assert.deepEqual(plain(ctx.fragmentsFromCuts(ctx.cutCoordinatesForPositions(bsa, [20], reverse.length, reverse), reverse.length)), [31, 15]);
});

test("BsaXI uses both cut pairs in either orientation", () => {
  const ctx = harness();
  const forward = `${"G".repeat(20)}ACAAAAACTCC${"G".repeat(25)}`;
  const reverse = `${"G".repeat(20)}GGAGTTTTTGT${"G".repeat(25)}`;
  const bsa = enzyme("BsaXI");
  assert.equal(forward.length, 56);
  assert.deepEqual(plain(ctx.cutPairsForMatch(bsa, 20, forward.length, forward)), [[11, 8], [41, 38]]);
  assert.deepEqual(plain(ctx.fragmentsFromCuts(ctx.cutCoordinatesForPositions(bsa, [20], forward.length, forward), forward.length)), [30, 15, 11]);
  assert.deepEqual(plain(ctx.cutPairsForMatch(bsa, 20, reverse.length, reverse)), [[43, 40], [13, 10]]);
  assert.deepEqual(plain(ctx.fragmentsFromCuts(ctx.cutCoordinatesForPositions(bsa, [20], reverse.length, reverse), reverse.length)), [30, 13, 13]);
});

test("natural analysis carries both BsaXI cuts into the reported allele profile", () => {
  const ctx = harness();
  const snp = { alleles: ["A", "T"], flankLeft: "G".repeat(20), flankRight: `CAAAAACTCC${"G".repeat(25)}` };
  const hits = ctx.findNaturalRflp(snp, [enzyme("BsaXI")]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].allele, "A");
  assert.deepEqual(plain(hits[0].cutCoordinates), [11, 41]);
  assert.deepEqual(plain(hits[0].fragments), [30, 15, 11]);
});

test("engineered HinfI designs check for additional sites beyond the default window", () => {
  const ctx = harness();
  const hinf = enzyme("HinfI");
  const narrow = {
    alleles: ["A", "T"],
    flankLeft: `${"A".repeat(29)}G`,
    flankRight: `ACC${"A".repeat(27)}`,
  };
  const wideWithoutExtraSite = {
    ...narrow,
    flankLeft: "A".repeat(10) + narrow.flankLeft,
    flankRight: narrow.flankRight + "A".repeat(10),
  };
  const wideWithExtraSite = {
    ...wideWithoutExtraSite,
    flankRight: narrow.flankRight + "GACTCAAAAA",
  };

  const narrowSequence = ctx.alleleSequence(narrow, "A");
  const wideSequence = ctx.alleleSequence(wideWithExtraSite, "A");
  assert.equal(narrowSequence.length, 61);
  assert.equal(wideSequence.length, 81);
  assert.deepEqual(plain(ctx.findMotifPositions(narrowSequence, hinf.motif)), []);
  assert.deepEqual(plain(ctx.findMotifPositions(wideSequence, hinf.motif)), [71]);

  const designs = ctx.findEngineeredCuts(narrow, [hinf], 1);
  assert.equal(designs.length, 1);
  assert.equal(designs[0].allele, "A");
  assert.equal(designs[0].motif, "GAATC");
  assert.equal(ctx.findEngineeredCuts(wideWithoutExtraSite, [hinf], 1).length, 1);
  assert.equal(ctx.findEngineeredCuts(wideWithExtraSite, [hinf], 1).length, 0);
});

test("a missing strand cut outside the window does not invent a double-strand break", () => {
  const ctx = harness();
  const short = `${"A".repeat(20)}GGTCTC${"A".repeat(4)}`;
  assert.deepEqual(plain(ctx.cutPairsForMatch(enzyme("BsaI"), 20, short.length, short)), []);
  assert.deepEqual(plain(ctx.fragmentsFromCuts(ctx.cutCoordinatesForPositions(enzyme("BsaI"), [20], short.length, short), short.length)), [30]);
  assert.deepEqual(plain(ctx.cleavageOffsets(enzyme("MboI"))), [[0, 4]]);
});

test("isoschizomer grouping respects both strands and reverse orientation", () => {
  const ctx = harness();
  assert.notEqual(ctx.isomerKey({ name: "A", motif: "GAATTC", cutPairs: [[1, 5]] }),
    ctx.isomerKey({ name: "B", motif: "GAATTC", cutPairs: [[1, 4]] }));
  assert.equal(ctx.isomerKey({ name: "A", motif: "GGTCTC", cutPairs: [[7, 11]] }),
    ctx.isomerKey({ name: "B", motif: "GAGACC", cutPairs: [[-6, -2]] }));
});

test("the pinned 722-record snapshot has 572 primary candidates and warns for BisI", () => {
  const ctx = harness();
  assert.equal(catalog.schemaVersion, 2);
  assert.equal(catalog.enzymes.length, 722);
  assert.equal(catalog.enzymes.filter((item) => item.cuts === 4).length, 27);
  assert.deepEqual(catalog.cleavageSource.unavailableRecords, ["LpnPI"]);
  assert.deepEqual(enzyme("LpnPI").cutPairs, []);
  assert.equal(enzyme("LpnPI").cleavageAvailable, false);
  assert.equal(catalog.enzymes.filter((item) => !ctx.catalogCautionKey(item)).length, 572);
  for (const name of ["BlsI", "GluI", "PkrI", "KroI", "MteI", "AoxI", "PcsI", "BisI", "AspBHI", "SgrTI"]) {
    assert.equal(ctx.catalogCautionKey(enzyme(name)), "modificationDependent", name);
  }
  const snp = { alleles: ["G", "A"], flankLeft: "AAAAA", flankRight: "CAGCAAAAA" };
  const results = ctx.findNaturalRflp(snp, [enzyme("BisI")]);
  assert.equal(results.length, 1);
  assert.equal(results[0].catalogCaution, "modificationDependent");
  assert.equal(ctx.displayedNaturalResults(results).length, 0);
  ctx.showAllNaturalCandidates = true;
  assert.equal(ctx.displayedNaturalResults(results).length, 1);
  ctx.compareByAlleleFrequency = () => 0;
  ctx.mergeCatalogSuppliers = () => {};
  vm.runInContext(appFunction("groupNaturalResults"), ctx);
  const groups = ctx.groupNaturalResults(ctx.findNaturalRflp(snp, [enzyme("BisI"), enzyme("GluI")]), snp);
  assert.equal(groups.length, 2);
  assert.equal(groups.find((group) => group.enzymeNames.includes("BisI")).commercial, false);
  assert.equal(groups.find((group) => group.enzymeNames.includes("GluI")).commercial, true);
});

test("exploratory rows display the modified-substrate warning without opening details", () => {
  const ctx = harness();
  const body = { innerHTML: "", querySelectorAll: () => [] };
  const group = { representative: { catalogCaution: "modificationDependent", motif: "GCNGC" },
    enzymeNames: ["BisI"], results: [{ warningClass: "" }], commercial: false };
  Object.assign(ctx, {
    showAllNaturalCandidates: true,
    document: { querySelector: (selector) => selector === "#naturalResults" ? body : null },
    groupNaturalResults: () => [group], setText: () => {}, labelResultCells: () => {},
    naturalGroupClasses: () => "", naturalGroupTitle: () => "", enzymeNamesHtml: (names) => names.join(" / "),
    groupedIsomerBadge: () => "", naturalGroupAllelesHtml: () => "", supplierBadge: () => "Research",
    naturalGroupMatchHtml: () => "", escapeHtml: (value) => String(value),
  });
  vm.runInContext(appFunction("renderNatural"), ctx);
  ctx.renderNatural([{}]);
  assert.match(body.innerHTML, /BisI/);
  assert.match(body.innerHTML, /substrate-warning">modificationDependent<\/span>/);
  assert.match(body.innerHTML, /Research/);
});
