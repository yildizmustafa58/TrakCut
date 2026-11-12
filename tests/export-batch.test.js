const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function appFunction(name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, "m").exec(source);
  assert.ok(match, `${name} exists`);
  const end = source.indexOf("\n}", match.index);
  assert.ok(end > match.index);
  return source.slice(match.index, end + 2);
}

function harness(extra = {}) {
  const nodes = new Map([
    ["#batchInput", { value: "rs1, rs2, rs3" }],
    ["#scanDepth", { value: "2" }],
    ["#enzymeSet", { value: "all" }],
    ["#runBatch", { disabled: false }],
  ]);
  const state = {
    document: { querySelector: (selector) => nodes.get(selector) },
    URL,
    window: { setTimeout: queueMicrotask },
    PUBLIC_TRAKCUT_URL: "https://trakcut.onrender.com/",
    MAX_BATCH_VARIANTS: 10,
    MODIFICATION_DEPENDENT_ENZYMES: new Set(["dpni", "mspji", "sgei", "fspei"]),
    showAllNaturalCandidates: false,
    batchRunning: false,
    batchStopRequested: false,
    batchRows: [],
    siteData: { version: "0.2.13", rebasePinned: false },
    enzymeCatalogPinned: false,
    submitButton: { disabled: false },
    getSelectedFlankSize: () => 30,
    ensureEnzymeCatalog: async () => {},
    enzymes: [],
    withIsomerMetadata: (enzymes) => enzymes,
    catalogProvenance: (enzymeSet) => ({ enzymeSet }),
    findNaturalRflp: () => [],
    findEngineeredCuts: () => [],
    buildPrioritizedDesigns: () => [],
    chooseFeaturedDesign: () => null,
    groupNaturalResults: () => [],
    setBatchStatus(key, params) { state.lastStatus = { key, params }; },
    renderBatch() {},
    ...extra,
  };
  const context = vm.createContext(state);
  const columns = /const ANALYSIS_PROVENANCE_COLUMNS = \[[\s\S]*?\];/.exec(source)[0];
  vm.runInContext([columns, ...[
    "analysisError", "analysisErrorKey", "normalizeSnpInput", "parseBatchInput",
    "runBatchAnalysis", "setVariantInLocation", "shareableVariantUrl", "csvCell",
    "catalogCautionKey", "isPrimaryCandidate", "displayedNaturalResults",
    "supplierEntries", "supplierListText", "mergeCatalogSuppliers",
    "refreshEnzymeCatalogFromServer",
    "buildAnalysisCsvRows", "ensemblReportedReleases", "analysisProvenanceValues", "downloadBatchCsv",
  ].map(appFunction)].join("\n"), context);
  return { context, nodes };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test("sharing never copies a custom sequence, local origin, or incidental URL parameters", () => {
  const { context } = harness();
  assert.equal(context.shareableVariantUrl("RS1801133"), "https://trakcut.onrender.com/?rs=rs1801133");
  assert.equal(context.shareableVariantUrl("ACT[C/T]GGT"), "");
  assert.equal(context.shareableVariantUrl("rs123&tracking=1"), "");
  let replaced;
  context.window.location = { href: "http://127.0.0.1:4173/index.html?lang=tr&rs=rs1" };
  context.window.history = { replaceState(_state, _title, url) { replaced = url.href; } };
  context.setVariantInLocation("ACGT[C/T]ACGT");
  assert.equal(replaced, "http://127.0.0.1:4173/index.html?lang=tr");
});

test("CSV cells quote embedded punctuation and neutralize spreadsheet formula prefixes", () => {
  const { context } = harness();
  assert.equal(context.csvCell('Nippon "Gene", Co.'), '"Nippon ""Gene"", Co."');
  assert.equal(context.csvCell("=1+1"), '"\'=1+1"');
  assert.equal(context.csvCell("  @SUM(A1)"), '"\'  @SUM(A1)"');
  assert.equal(context.csvCell("\tunsafe"), '"\'\tunsafe"');
  assert.equal(context.csvCell("-1"), '"\'-1"');
  assert.equal(context.csvCell(-1), '"-1"');
});

test("default natural results exclude short motifs, known substrate requirements and noncommercial records", () => {
  const { context } = harness();
  const candidates = [
    { name: "DpnI", motif: "GATC", commercial: true },
    { name: "DpnII", motif: "GATC", commercial: true },
    { name: "YkrI", motif: "C", commercial: false },
    { name: "MspJI", motif: "CNNR", commercial: true },
    { name: "ResearchI", motif: "GAGCTC", commercial: false },
  ].map((enzyme) => ({ ...enzyme, catalogCaution: context.catalogCautionKey(enzyme) }));
  assert.deepEqual(candidates.map((item) => item.catalogCaution),
    ["modificationDependent", "", "shortMotif", "modificationDependent", "noCatalogSupplier"]);
  assert.deepEqual(plain(context.displayedNaturalResults(candidates)).map((item) => item.name), ["DpnII"]);
  context.showAllNaturalCandidates = true;
  assert.equal(context.displayedNaturalResults(candidates).length, candidates.length);
});

test("merged suppliers retain names aligned to their REBASE codes", () => {
  const { context } = harness();
  const group = { supplierCodes: ["N", "B"], suppliers: ["New England Biolabs", "B"] };
  context.mergeCatalogSuppliers(group, { supplierCodes: ["B", "R"], suppliers: ["Thermo Fisher Scientific", "Promega Corporation"] });
  assert.equal(context.supplierListText(group), "New England Biolabs / Thermo Fisher Scientific / Promega Corporation");
});

test("batch input normalizes, deduplicates, and rejects over-limit or invalid inputs", () => {
  const { context } = harness();
  assert.deepEqual(plain(context.parseBatchInput("RS18, 18\nrs00018; rs99")), ["rs18", "rs99"]);
  assert.throws(() => context.parseBatchInput("rs42 AAA[C/T]CCC"), { code: "batchInvalid" });
  assert.throws(() => context.parseBatchInput(Array.from({ length: 11 }, (_, i) => `rs${i + 1}`).join(" ")), { code: "batchLimit" });
});

test("batch work is sequential and does not send later variants after a rate-limit response", async () => {
  const lookups = [];
  let active = 0;
  const { context } = harness({
    async parseSnpInput(id) {
      assert.equal(++active, 1);
      lookups.push(id);
      await Promise.resolve();
      active -= 1;
      if (id === "rs2") throw Object.assign(new Error("Busy"), { code: "UPSTREAM_BUSY" });
      return { id };
    },
  });
  await context.runBatchAnalysis();
  assert.deepEqual(lookups, ["rs1", "rs2"]);
  assert.deepEqual(plain(context.batchRows).map((row) => row.status), ["batchComplete", "upstreamBusy"]);
  assert.equal(context.lastStatus.key, "batchProviderBusy");
  assert.equal(context.submitButton.disabled, false);
});

test("stop after current keeps the completed row and sends no further variant requests", async () => {
  let completeLookup;
  let firstStarted;
  const started = new Promise((resolve) => { firstStarted = resolve; });
  const lookups = [];
  const { context } = harness({
    parseSnpInput(id) {
      lookups.push(id);
      firstStarted();
      return new Promise((resolve) => { completeLookup = () => resolve({ id }); });
    },
  });
  const batch = context.runBatchAnalysis();
  await started;
  context.batchStopRequested = true;
  completeLookup();
  await batch;
  assert.deepEqual(lookups, ["rs1"]);
  assert.equal(context.batchRows.length, 1);
  assert.equal(context.lastStatus.key, "batchStopped");
});

test("single and batch exports preserve the analyzed records' provenance", () => {
  let batchCsv;
  const { context } = harness({
    variantSourceText: () => "provider",
    groupNaturalResults: () => [{ enzymeNames: ["TestI"], results: [{
      motif: "GAATTC", allele: "A", position: 1, fragments: [3, 3],
    }] }],
    downloadCsv: (rows) => { batchCsv = rows; },
  });
  const retrievedAtUtc = "2026-11-12T11:00:00.000Z";
  const snp = { provenance: {
    dbsnp: { build: "157", retrievedAtUtc },
    ensemblVariant: { releases: [116], retrievedAtUtc },
    ensemblSequence: { releases: [117], retrievedAtUtc, releaseReportedAtUtc: retrievedAtUtc },
  } };
  const catalog = { pinned: true, count: 722, sha256: "f".repeat(64) };
  const rows = context.buildAnalysisCsvRows({ snp, catalog, prioritized: [] }, [], "0.2.13");
  context.batchRows = [{ id: "rs42", snp, catalog }, { id: "rs43", catalog }];
  context.downloadBatchCsv();
  const dataRow = (table, index) => Object.fromEntries(table[0].map((name, col) => [name, table[index][col]]));
  for (const table of [rows, batchCsv]) {
    assert.equal(table[0].length, table[1].length);
    const record = dataRow(table, 1);
    assert.equal(record.dbsnp_last_update_build_id, "157");
    assert.equal(record.ensembl_variant_reported_releases, "116");
    assert.equal(record.ensembl_sequence_reported_releases, "117");
    assert.equal(record.ensembl_sequence_release_reported_at_utc, retrievedAtUtc);
    assert.equal(record.catalog_count, 722);
    assert.equal(record.catalog_enzymes_sha256, catalog.sha256);
    assert.equal(record.catalog_pinned, "true");
  }
  assert.equal(dataRow(batchCsv, 2).dbsnp_last_update_build_id, undefined);
  assert.equal(dataRow(batchCsv, 2).ensembl_sequence_reported_releases, undefined);
});

test("the manual REBASE button uses POST and preserves the catalog on shared cooldown", async () => {
  const calls = [];
  const status = [];
  const { context } = harness({
    refreshEnzymesButton: { disabled: false },
    t: (key, params = {}) => `${key}:${params.seconds ?? ""}`,
    setStatus: (message) => status.push(message),
    applyEnzymeCatalog: () => assert.fail("cooldown must not replace the catalog"),
    async fetch(url, options) {
      calls.push({ url, options });
      return {
        ok: false, status: 429, headers: { get: () => "497" },
        json: async () => ({ code: "REBASE_COOLDOWN" }),
      };
    },
  });
  await context.refreshEnzymeCatalogFromServer();
  assert.equal(calls[0].url, "/api/rebase/refresh");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers["X-TrakCut-Refresh"], "1");
  assert.equal(status.at(-1), "enzymeUpdateCooldown:497");
  assert.equal(context.refreshEnzymesButton.disabled, false);
});
