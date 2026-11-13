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
    batchRequestedCount: 0,
    batchStartedAtUtc: "",
    t: (key) => key,
    siteData: { version: "0.3.3", rebasePinned: false },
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
    "buildAnalysisCsvRows", "ensemblReportedReleases", "analysisProvenanceValues", "referenceSequenceLength",
    "isBatchExcluded", "summarizeBatch",
    "buildBatchCsvRows", "downloadBatchCsv", "downloadBatchExcludedCsv",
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
  assert.equal(context.batchRows[1].errorCode, "UPSTREAM_BUSY");
  assert.deepEqual(plain(context.summarizeBatch(context.batchRows, context.batchRequestedCount)),
    { requested: 3, processed: 2, excluded: 0, fallback: 0, recovered: 0, offline: 0 });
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
  assert.equal(context.summarizeBatch(context.batchRows, context.batchRequestedCount).requested, 3);
});

test("batch counts verified NCBI fallback separately from reference exclusions and offline records", async () => {
  const ids = ["rs1", "rs2", "rs3", "rs4", "rs5", "rs6"];
  const { context, nodes } = harness({
    async parseSnpInput(id) {
      if (id === "rs5") throw Object.assign(new Error("mismatch"), { code: "REFERENCE_MISMATCH" });
      if (id === "rs6") throw Object.assign(new Error("not found"), { code: "VARIANT_NOT_FOUND" });
      if (id === "rs2") return { id, sequenceSource: "ncbi", sequenceFallbackReason: "REFERENCE_MISMATCH" };
      if (id === "rs3") return { id, sequenceSource: "ncbi", sequenceFallbackReason: "UPSTREAM_UNAVAILABLE" };
      if (id === "rs4") return { id, sequenceSource: "offline", usedOfflineFallback: true };
      return { id, sequenceSource: "ensembl" };
    },
  });
  nodes.get("#batchInput").value = ids.join(",");
  await context.runBatchAnalysis();
  assert.deepEqual(plain(context.summarizeBatch(context.batchRows, context.batchRequestedCount)),
    { requested: 6, processed: 6, excluded: 1, fallback: 2, recovered: 1, offline: 1 });
  assert.equal(context.batchRows[4].errorCode, "REFERENCE_MISMATCH");
  assert.equal(context.batchRows[5].errorCode, "VARIANT_NOT_FOUND");
});

test("batch exports retain the full-run counts and only failed records in the exclusions file", () => {
  const downloads = [];
  const { context } = harness({
    variantSourceText: () => "provider",
    downloadCsv: (rows, name) => downloads.push({ rows, name }),
  });
  context.batchRequestedCount = 6;
  context.batchStartedAtUtc = "2026-11-12T11:00:00.000Z";
  context.batchRows = [
    { id: "rs1", status: "batchComplete", snp: { sequenceSource: "ncbi", sequenceFallbackReason: "REFERENCE_MISMATCH" } },
    { id: "rs2", status: "referenceMismatch", errorCode: "REFERENCE_MISMATCH" },
    { id: "rs3", status: "variantNotFound", errorCode: "VARIANT_NOT_FOUND" },
  ];
  context.downloadBatchCsv();
  context.downloadBatchExcludedCsv();
  const record = (table, index) => Object.fromEntries(table[0].map((name, col) => [name, table[index][col]]));
  assert.equal(downloads[0].name, "trakcut-batch.csv");
  assert.equal(downloads[1].name, "trakcut-batch-excluded.csv");
  assert.deepEqual(plain(downloads[1].rows.slice(1).map((row) => row[0])), ["rs2", "rs3"]);
  for (const { rows } of downloads) {
    for (const row of rows) assert.equal(row.length, rows[0].length);
    const r = record(rows, 1);
    assert.equal(r.batch_requested, 6);
    assert.equal(r.batch_started_at_utc, "2026-11-12T11:00:00.000Z");
    assert.equal(r.batch_processed, 3);
    assert.equal(r.batch_reference_mismatch_excluded, 1);
    assert.equal(r.batch_ncbi_sequence_fallbacks, 1);
    assert.equal(r.batch_ncbi_fallback_after_reference_mismatch, 1);
  }
  const used = record(downloads[0].rows, 1);
  assert.equal(used.sequence_source, "ncbi");
  assert.equal(used.ncbi_sequence_fallback, "true");
  assert.equal(used.ncbi_fallback_reason, "REFERENCE_MISMATCH");
  assert.equal(record(downloads[1].rows, 1).reference_mismatch_excluded, "true");
  assert.equal(record(downloads[1].rows, 1).exclusion_reason, "referenceMismatch");
  assert.equal(record(downloads[1].rows, 2).reference_mismatch_excluded, "false");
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
  const snp = { id: "rs47", mergedFrom: "rs42", alleleSource: "dbsnp", alleles: ["C", "T"], flankLeft: "A".repeat(30), flankRight: "A".repeat(25), provenance: {
    dbsnp: { build: "157", retrievedAtUtc },
    ensemblVariant: { releases: [116], retrievedAtUtc },
    ensemblSequence: { releases: [117], retrievedAtUtc, releaseReportedAtUtc: retrievedAtUtc },
  } };
  const catalog = { pinned: true, count: 722, sha256: "f".repeat(64),
    cleavageSource: { release: "611", retrievedAt: retrievedAtUtc, sha256: "e".repeat(64) } };
  const rows = context.buildAnalysisCsvRows({ queryId: "rs42", snp, catalog, prioritized: [] }, [], "0.3.3");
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
    assert.equal(record.rebase_cleavage_release, "611");
    assert.equal(record.rebase_cleavage_retrieved_at_utc, retrievedAtUtc);
    assert.equal(record.rebase_cleavage_source_sha256, "e".repeat(64));
    assert.equal(record.allele_source, "dbsnp");
    assert.equal(record.allele_fallback_reason, "");
    assert.equal(record.analysis_alleles, "C/T");
    assert.equal(record.rsid, "rs42");
    assert.equal(record.resolved_rsid, "rs47");
    assert.equal(record.analyzed_left_flank_bp, 30);
    assert.equal(record.analyzed_right_flank_bp, 25);
  }
  assert.equal(dataRow(batchCsv, 2).dbsnp_last_update_build_id, undefined);
  assert.equal(dataRow(batchCsv, 2).ensembl_sequence_reported_releases, undefined);
});

test("an Ensembl allele fallback remains identifiable in both CSVs without candidate rows", () => {
  const { context } = harness({
    variantSourceText: () => "Ensembl",
    groupNaturalResults: () => [],
  });
  const snp = {
    id: "rs42", alleleSource: "ensembl_fallback", alleleFallbackReason: "DBSNP_UNSUPPORTED", sequenceSource: "ensembl",
    alleles: ["C", "A", "T"], flankLeft: "AAA", flankRight: "TTTT", referenceSpan: 1,
  };
  const single = context.buildAnalysisCsvRows({ queryId: "rs42", snp, flankSize: 30, prioritized: [] }, [], "0.3.3");
  const batch = context.buildBatchCsvRows([{ id: "rs42", snp, status: "batchComplete", natural: 0, mismatch: 0 }], {});
  assert.equal(single[1][0], "rs42");
  assert.equal(single[1][1], "", "the provenance row is not a candidate");
  assert.equal(single[1][single[0].indexOf("window_bp")], 8);
  for (const [header, row] of [single, batch]) {
    assert.equal(row.length, header.length);
    assert.equal(row[header.indexOf("allele_source")], "ensembl_fallback");
    assert.equal(row[header.indexOf("allele_fallback_reason")], "DBSNP_UNSUPPORTED");
    assert.equal(row[header.indexOf("resolved_rsid")], "rs42");
    assert.equal(row[header.indexOf("analysis_alleles")], "C/A/T");
    assert.equal(row[header.indexOf("analyzed_left_flank_bp")], 3);
    assert.equal(row[header.indexOf("analyzed_right_flank_bp")], 4);
  }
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
