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
  const paint = { text: [], bands: [] };
  const drawing = {
    clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    fillRect(...args) { paint.bands.push(args); },
    fillText(text) { paint.text.push(text); },
  };
  const canvas = { getContext: () => drawing, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } };
  const context = vm.createContext({
    selectedDesign: null,
    currentState: { natural: [{ enzyme: "EcoTest", allele: "C", motif: "AC", fragments: [999] }] },
    enzymes: [{ name: "EcoTest", motif: "AC" }],
    chooseFeaturedDesign: (state) => state.featured || null,
    variantDisplayId: (snp) => snp.id,
    t: (key, values = {}) => ({ allele: `Allele ${values.allele}`, ladder: "Ladder", gelSimulationNote: "In silico simulation; not an experimental gel", gelUncut: "Uncut", gelNoResults: "No analysis", gelTitleSelected: `Gel for ${values.enzyme}`, gelTitleDefault: "Virtual gel" }[key] || key),
    document: { querySelector: () => canvas },
    alleleSequenceValue: (_snp, allele) => allele === "DEL" ? "" : allele,
    alleleSequence: (snp, allele) => `${snp.flankLeft}${allele === "DEL" ? "" : allele}${snp.flankRight}`,
    alleleSequenceLength: (snp, allele) => snp.flankLeft.length + (allele === "DEL" ? 0 : allele.length) + snp.flankRight.length,
    findMotifPositions: (sequence, motif) => Array.from({ length: sequence.length - motif.length + 1 }, (_, index) => index).filter((index) => sequence.slice(index, index + motif.length) === motif),
    cutCoordinatesForPositions: (_enzyme, positions) => positions.map((index) => index + 1),
  });
  const functions = ["drawGel", "buildGelLanes", "bandsForSelectedDesign", "fragmentsFromCuts", "gelLadderBands", "gelBandLabels", "bandToY", "mapDesignChangesToAllele", "mapAllelePosition", "variantRangeForAllele", "applyAbsoluteChanges"];
  vm.runInContext(functions.map(appFunction).join("\n"), context);
  return { context, paint, canvas };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("61 bp products receive a useful 10–100 bp ladder instead of a 1 kb ladder", () => {
  const { context } = harness();
  assert.deepEqual(plain(context.gelLadderBands(61)), [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  for (const length of [101, 251, 999, 2500, 10000]) {
    const bands = plain(context.gelLadderBands(length));
    assert.ok(bands.length >= 4);
    assert.ok(Math.max(...bands) >= length, `ladder spans ${length} bp`);
    assert.equal(new Set(bands).size, bands.length);
    assert.ok(bands.every((value, index) => index === 0 || value > bands[index - 1]));
  }
});

test("gel migration is logarithmic and preserves distinct short fragment positions", () => {
  const { context } = harness();
  const scale = { min: 1, max: 100, top: 100, bottom: 500 };
  assert.equal(context.bandToY(100, scale), 100);
  assert.equal(context.bandToY(1, scale), 500);
  assert.ok(Math.abs(context.bandToY(10, scale) - 300) < 0.000001);
  assert.ok(context.bandToY(3, scale) > context.bandToY(4, scale));
});

test("nearby labels are separated with real band coordinates unchanged; equal fragments co-migrate", () => {
  const { context } = harness();
  const scale = { min: 1, max: 100, top: 100, bottom: 500 };
  const labels = plain(context.gelBandLabels([100, 99, 98, 97, 50, 50, 1], scale));
  assert.equal(labels.length, 6);
  assert.equal(labels.find((entry) => entry.bp === 50).count, 2);
  labels.forEach((label, index) => {
    assert.equal(label.bandY, context.bandToY(label.bp, scale));
    assert.ok(label.labelY >= scale.top && label.labelY <= scale.bottom);
    if (index) assert.ok(label.labelY - labels[index - 1].labelY >= 17.99999);
  });
  assert.ok(labels.some((label) => label.labelY !== label.bandY), "collision resolution moves labels, never bands");
});

test("natural gel uses the supplied analysis, not global previous-result fragments", () => {
  const { context } = harness();
  const state = { snp: { id: "rs1", flankLeft: "GG", flankRight: "TT", alleles: ["C", "T"] }, natural: [{ enzyme: "EcoTest", allele: "C", motif: "AC", fragments: [3, 2] }], featured: { type: "natural", enzyme: "EcoTest", motif: "AC" } };
  const lanes = plain(context.buildGelLanes(state));
  assert.deepEqual(lanes[1].bands, [3, 2]);
  assert.deepEqual(lanes[2].bands, [5]);
  assert.equal(lanes[2].uncut, true);
  assert.ok(!lanes.flatMap((lane) => lane.bands).includes(999));
});

test("default gel never combines distinct enzymes or fabricates engineered half-lengths", () => {
  const { context } = harness();
  const state = { snp: { id: "rs1", flankLeft: "GG", flankRight: "TT", alleles: ["C", "T"] }, natural: [{ enzyme: "EcoTest", allele: "C", motif: "AC", fragments: [3, 2] }, { enzyme: "Other", allele: "T", motif: "TT", fragments: [4, 1] }], engineered: [{ enzyme: "Other", allele: "T" }], featured: { type: "natural", enzyme: "EcoTest", motif: "AC" } };
  assert.deepEqual(plain(context.buildGelLanes(state)).slice(1).map((lane) => lane.bands), [[3, 2], [5]]);
  delete state.featured;
  assert.deepEqual(plain(context.buildGelLanes(state)).slice(1).map((lane) => lane.bands), [[5], [5]]);
});

test("natural gel digests non-target alleles with the same enzyme including background sites", () => {
  const { context } = harness();
  const state = { natural: [] };
  const snp = { flankLeft: "ACGG", flankRight: "TT", alleles: ["C", "T"] };
  const design = { type: "natural", enzyme: "EcoTest", motif: "AC", allele: "C" };
  assert.deepEqual(plain(context.bandsForSelectedDesign(snp, "T", design, 7, state)), [6, 1]);
});

test("engineered gel applies the selected mismatch consistently to every allele", () => {
  const { context } = harness();
  const state = { snp: { id: "rs1", flankLeft: "GG", flankRight: "TT", alleles: ["C", "T"] }, natural: [] };
  const design = { type: "engineered", enzyme: "EcoTest", enzymeMotif: "AC", allele: "C", locus: 2, changes: [{ index: 0, from: "G", to: "A" }] };
  context.selectedDesign = design;
  const lanes = plain(context.buildGelLanes(state));
  assert.deepEqual(lanes[1].bands, [3, 2]);
  assert.deepEqual(lanes[2].bands, [5]);
  for (const lane of lanes.slice(1)) assert.equal(lane.bands.reduce((sum, bp) => sum + bp, 0), 5);
});

test("gel retains deletion allele product length and does not copy the reference length", () => {
  const { context } = harness();
  const state = { snp: { id: "rs2", flankLeft: "GG", flankRight: "TT", alleles: ["AACT", "DEL"] }, natural: [] };
  assert.deepEqual(plain(context.buildGelLanes(state)).slice(1).map((lane) => lane.bands), [[8], [4]]);
});

test("canvas grows to fit every allele lane and includes scientific simulation metadata in the export", () => {
  const { context, canvas, paint } = harness();
  const state = { snp: { id: "rs123", gene: "TEST", flankLeft: "GG", flankRight: "TT", alleles: ["A", "C", "G", "T", "AA", "DEL"] }, natural: [] };
  context.drawGel(state);
  assert.ok(canvas.width >= 7 * 192 + 80);
  assert.ok(canvas.height >= 560);
  assert.match(canvas.attributes["aria-label"], /rs123.*In silico simulation; not an experimental gel/);
  assert.match(canvas.textContent, /Allele DEL: 4 bp/);
  assert.ok(paint.text.some((text) => /In silico simulation/.test(text)), "exported pixels include the simulation note");
  assert.ok(paint.text.some((text) => /TrakCut.*rs123.*TEST/.test(text)), "exported pixels identify the analyzed variant");
});

test("empty gel has an accessible no-results state rather than dereferencing missing analysis", () => {
  const { context, canvas, paint } = harness();
  assert.deepEqual(plain(context.buildGelLanes(null)), []);
  context.drawGel(null);
  assert.match(canvas.attributes["aria-label"], /Virtual gel/);
  assert.ok(paint.text.includes("No analysis"));
});
