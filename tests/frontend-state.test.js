const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

// Exercise the real browser lifecycle without starting its DOM event handlers
// or using live NCBI/Ensembl data. Deferred responses make request races repeatable.
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function appFunction(name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, "m").exec(source);
  assert.ok(match, `${name} exists`);
  const end = source.indexOf("\n}", match.index);
  assert.ok(end > match.index, `${name} has a top-level closing brace`);
  return source.slice(match.index, end + 2);
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function element() {
  const classes = new Set();
  return {
    value: "",
    textContent: "old result",
    innerHTML: "old result",
    title: "old tooltip",
    className: "",
    disabled: false,
    hidden: false,
    attributes: {},
    classList: {
      add: (...values) => values.forEach((value) => classes.add(value)),
      remove: (...values) => values.forEach((value) => classes.delete(value)),
      contains: (value) => classes.has(value),
      toggle(value, active) {
        const shouldAdd = active === undefined ? !classes.has(value) : active;
        if (shouldAdd) classes.add(value);
        else classes.delete(value);
        return shouldAdd;
      },
    },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    focus() { this.focused = true; },
  };
}

const lifecycleFunctions = [
  "runAnalysis", "setAnalysisBusy", "setAnalysisStatus", "renderAnalysisStatus",
  "analysisErrorKey", "setStatus", "resetAnalysisView", "normalizeSnpInput",
  "isValidSnpInput", "variantDisplayId", "renderLoadingResults",
];

function harness(extraFunctions = []) {
  const nodes = new Map();
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, element());
    return nodes.get(selector);
  };
  const calls = { gelCleared: 0, rendered: [], errors: [], timers: new Map(), nextTimerId: 0 };
  node("#gelCanvas").getContext = () => ({ clearRect() { calls.gelCleared += 1; } });
  node("#scanDepth").value = "1";
  node("#enzymeSet").value = "common";
  const context = vm.createContext({
    currentLanguage: "tr",
    currentState: { snp: { id: "rs1801133" }, enzymeCount: 30 },
    selectedDesign: { id: "old-design" },
    analysisRequestId: 0,
    analysisStatus: { key: "ready", params: {}, tone: "" },
    batchRunning: false,
    siteData: { rebasePinned: false },
    siteDataReady: Promise.resolve(),
    enzymeCatalogPinned: false,
    showAllNaturalCandidates: false,
    submitCompletionTimer: undefined,
    submitButton: element(),
    submitButtonLabel: element(),
    snpInput: node("#snpInput"),
    statusLine: node("#statusLine"),
    MAX_SNP_INPUT_LENGTH: 10000,
    enzymes: [{ name: "TestI", set: "common" }],
    document: { querySelector: node },
    console: { error: (error) => calls.errors.push(error) },
    window: {
      setTimeout(callback) { const id = ++calls.nextTimerId; calls.timers.set(id, callback); return id; },
      clearTimeout(id) { calls.timers.delete(id); },
    },
    parseAlleles: (value) => value.split("/"),
    resizeSnpInput() {},
    getSelectedFlankSize: () => 20,
    ensureEnzymeCatalog: async () => {},
    withIsomerMetadata: (values) => values,
    findNaturalRflp: () => [{ enzyme: "TestI" }],
    findEngineeredCuts: () => [],
    buildPrioritizedDesigns: () => [],
    renderSnp(snp) { node("#snpTitle").textContent = snp.id; calls.rendered.push(snp.id); },
    renderNatural(results) { node("#naturalResults").innerHTML = results.map((entry) => entry.enzyme).join(","); },
    renderEngineered() {},
    drawGel() {},
    renderFeaturedCandidate() {},
    renderSiteData() {},
    renderResultActions() {},
    setText(selector, text) { node(selector).textContent = text; },
    catalogProvenance: (enzymeSet) => ({ enzymeSet }),
    enzymeSourceText: () => "test catalog",
  });
  const translationsStart = source.indexOf("const translations = {");
  const translationsEnd = source.indexOf("\nfunction t(", translationsStart);
  assert.ok(translationsStart >= 0 && translationsEnd > translationsStart);
  vm.runInContext([
    source.slice(translationsStart, translationsEnd),
    appFunction("t"),
    ...[...new Set([...lifecycleFunctions, ...extraFunctions])].map(appFunction),
  ].join("\n"), context);
  context.snpInput.value = "rs243865";
  return { context, node, calls };
}

function assertPreviousResultsCleared(h) {
  assert.equal(h.context.currentState, null);
  assert.equal(h.context.selectedDesign, null);
  for (const selector of ["#snpTitle", "#geneName", "#alleles", "#literatureName", "#contextLength", "#sourceName"]) {
    assert.equal(h.node(selector).textContent, "", `${selector} is cleared`);
  }
  assert.equal(h.node("#regionName").title, "");
  assert.equal(h.node("#sequenceBox").innerHTML, "");
  for (const selector of ["#naturalResults", "#oneBaseDesignResults", "#twoBaseDesignResults"]) {
    assert.doesNotMatch(h.node(selector).innerHTML, /old result|TestI/);
  }
  assert.equal(h.node("#sourceDetail").hidden, true);
  assert.ok(h.calls.gelCleared >= 1, "the previous virtual gel is cleared");
}

test("starting an analysis clears old SNP results, tables and gel while the response is pending", async () => {
  const h = harness();
  const pending = deferred();
  h.context.parseSnpInput = () => pending.promise;
  const work = h.context.runAnalysis();
  assertPreviousResultsCleared(h);
  assert.equal(h.context.analysisStatus.key, "analyzing");
  assert.equal(h.context.submitButton.disabled, true);
  assert.equal(h.context.submitButton.classList.contains("is-loading"), true);
  assert.equal(h.node("#analysisWorkspace").attributes["aria-busy"], "true");
  pending.resolve({ id: "rs243865" });
  await work;
  assert.equal(h.node("#snpTitle").textContent, "rs243865");
  assert.equal(h.context.analysisStatus.key, "analyzed");
  assert.equal(h.context.submitButton.disabled, false);
  assert.equal(h.node("#analysisWorkspace").attributes["aria-busy"], "false");
});

test("empty, invalid and oversized queries clear previous scientific results", async (t) => {
  for (const [input, key] of [["", "emptyInput"], ["xyz", "invalidInput"], ["r".repeat(10001), "maxInput"]]) {
    await t.test(key, async () => {
      const h = harness();
      h.context.snpInput.value = input;
      h.context.parseSnpInput = () => assert.fail("invalid input must not fetch a variant");
      await h.context.runAnalysis();
      assertPreviousResultsCleared(h);
      assert.equal(h.context.analysisStatus.key, key);
      assert.equal(h.context.analysisStatus.tone, "error");
      assert.equal(h.context.snpInput.attributes["aria-invalid"], "true");
      assert.equal(h.context.statusLine.classList.contains("status-error"), true);
      assert.equal(h.context.submitButton.disabled, false);
    });
  }
});

test("an unavailable or missing variant leaves no previous results and uses a specific error status", async (t) => {
  for (const [code, key] of [["VARIANT_NOT_FOUND", "variantNotFound"], ["NETWORK_FAILURE", "liveDataUnavailable"]]) {
    await t.test(code, async () => {
      const h = harness();
      h.context.snpInput.value = "rs0";
      h.context.parseSnpInput = async () => { throw Object.assign(new Error("internal details"), { code }); };
      await h.context.runAnalysis();
      assertPreviousResultsCleared(h);
      assert.equal(h.context.analysisStatus.key, key);
      assert.doesNotMatch(h.context.statusLine.textContent, /internal details/);
      assert.equal(h.context.submitButton.disabled, false);
      assert.equal(h.context.submitButton.classList.contains("is-loading"), false);
    });
  }
});

test("an old successful response cannot publish results or unlock a newer pending analysis", async () => {
  const h = harness();
  const oldResponse = deferred();
  const latestResponse = deferred();
  h.context.parseSnpInput = (input) => input === "rs243865" ? oldResponse.promise : latestResponse.promise;
  const oldWork = h.context.runAnalysis();
  h.context.snpInput.value = "rs1801133";
  const latestWork = h.context.runAnalysis();
  oldResponse.resolve({ id: "rs243865" });
  await oldWork;
  assertPreviousResultsCleared(h);
  assert.deepEqual(h.calls.rendered, []);
  assert.equal(h.context.analysisStatus.key, "analyzing");
  assert.equal(h.context.submitButton.disabled, true);
  assert.equal(h.node("#analysisWorkspace").attributes["aria-busy"], "true");
  latestResponse.resolve({ id: "rs1801133" });
  await latestWork;
  assert.deepEqual(h.calls.rendered, ["rs1801133"]);
  assert.equal(h.context.submitButton.disabled, false);
});

test("an old rejection cannot erase a newer success or replace its status and controls", async () => {
  const h = harness();
  const oldResponse = deferred();
  h.context.parseSnpInput = (input) => input === "rs243865" ? oldResponse.promise : Promise.resolve({ id: input });
  const oldWork = h.context.runAnalysis();
  h.context.snpInput.value = "rs1801133";
  await h.context.runAnalysis();
  const latestStatus = h.context.statusLine.textContent;
  oldResponse.reject(Object.assign(new Error("old request failed"), { code: "VARIANT_NOT_FOUND" }));
  await oldWork;
  assert.equal(h.context.currentState.snp.id, "rs1801133");
  assert.equal(h.node("#snpTitle").textContent, "rs1801133");
  assert.equal(h.context.statusLine.textContent, latestStatus);
  assert.equal(h.context.analysisStatus.key, "analyzed");
  assert.equal(h.context.submitButton.classList.contains("is-complete"), true);
  assert.equal(h.context.snpInput.attributes["aria-invalid"], "false");
});

test("an invalid newer query also invalidates the pending previous analysis", async () => {
  const h = harness();
  const pending = deferred();
  h.context.parseSnpInput = () => pending.promise;
  const oldWork = h.context.runAnalysis();
  h.context.snpInput.value = "xyz";
  await h.context.runAnalysis();
  pending.resolve({ id: "rs243865" });
  await oldWork;
  assertPreviousResultsCleared(h);
  assert.deepEqual(h.calls.rendered, []);
  assert.equal(h.context.analysisStatus.key, "invalidInput");
  assert.equal(h.context.submitButton.disabled, false);
  assert.equal(h.context.submitButton.classList.contains("is-complete"), false);
});

test("a stale enzyme-catalog completion cannot calculate or render the old variant", async () => {
  const h = harness();
  const catalog = deferred();
  const latestResponse = deferred();
  h.context.parseSnpInput = (input) => input === "rs243865" ? Promise.resolve({ id: input }) : latestResponse.promise;
  h.context.ensureEnzymeCatalog = () => catalog.promise;
  const oldWork = h.context.runAnalysis();
  await Promise.resolve();
  h.context.snpInput.value = "rs1801133";
  const latestWork = h.context.runAnalysis();
  catalog.resolve();
  await oldWork;
  assert.deepEqual(h.calls.rendered, []);
  assert.equal(h.context.submitButton.disabled, true);
  latestResponse.resolve({ id: "rs1801133" });
  await latestWork;
  assert.deepEqual(h.calls.rendered, ["rs1801133"]);
});

test("error categories distinguish nonexistent variants, unavailable services and invalid input", () => {
  const { context } = harness();
  for (const [code, key] of [
    ["VARIANT_NOT_FOUND", "variantNotFound"], ["UPSTREAM_BUSY", "upstreamBusy"],
    ["RATE_LIMITED", "upstreamBusy"], ["NO_GRCH38_MATCH", "noGrch38Match"],
    ["REFERENCE_MISMATCH", "referenceMismatch"],
    ["ALLELES_UNAVAILABLE", "singleBaseAllelesMissing"], ["INVALID_INPUT", "invalidInput"],
    ["NETWORK_FAILURE", "liveDataUnavailable"],
  ]) assert.equal(context.analysisErrorKey({ code }), key);
});

test("status rerendering translates custom variants and retains error state", () => {
  const { context } = harness();
  context.currentState = { snp: { id: "custom", isCustom: true }, enzymeCount: 4 };
  context.setAnalysisStatus("analyzed");
  assert.match(context.statusLine.textContent, /Özel varyant/);
  context.currentLanguage = "en";
  context.renderAnalysisStatus();
  assert.match(context.statusLine.textContent, /Custom variant/);
  context.setAnalysisStatus("variantNotFound", { id: "rs0" }, "error");
  context.currentLanguage = "tr";
  context.renderAnalysisStatus();
  assert.match(context.statusLine.textContent, /rs0/);
  assert.equal(context.statusLine.classList.contains("status-error"), true);
  assert.equal(context.snpInput.attributes["aria-invalid"], "true");
});

test("frequency percentages follow the current locale without changing their numerical meaning", () => {
  const { context } = harness(["formatFrequencyPercent"]);
  for (const [language, ordinary, uncommon, tiny] of [
    ["tr", "%82,6", "%0,79", "<%0,01"], ["en", "82.6%", "0.79%", "<0.01%"],
  ]) {
    context.currentLanguage = language;
    assert.equal(context.formatFrequencyPercent(82.6), ordinary);
    assert.equal(context.formatFrequencyPercent(0.7851), uncommon);
    assert.equal(context.formatFrequencyPercent(0.001), tiny);
  }
});

test("the same literature region descriptor renders translated tooltip text after a language switch", () => {
  const { context } = harness(["regionDetail", "regionLabel"]);
  const region = {
    tone: "promoter",
    literatureNotation: "-1306 C>T",
    baseRegion: {
      tone: "intron",
      detailKey: "intronDetail",
      detailParams: { feature: "ENST00000219070" },
    },
  };
  const original = JSON.stringify(region);
  const tr = context.regionDetail(region);
  assert.match(tr, /Literatürde -1306 C>T/);
  assert.match(tr, /Ensembl sınıflaması: İntron/);
  assert.match(tr, /ENST00000219070 gen\/transkript içinde/);
  context.currentLanguage = "en";
  const en = context.regionDetail(region);
  assert.match(en, /Reported in the literature as -1306 C>T/);
  assert.match(en, /Ensembl classification: Intron/);
  assert.match(en, /ENST00000219070 within gene\/transcript/);
  assert.equal(JSON.stringify(region), original, "changing display language does not alter biological annotations");
});

test("nested transcript notes and unavailable region tooltips use the current language", () => {
  const { context } = harness(["regionDetail", "regionLabel"]);
  const promoter = {
    tone: "promoter", detailKey: "promoterDetail",
    detailParams: { feature: "MMP2", distance: 1306 }, transcriptFeature: "ENST00000219070",
  };
  assert.match(context.regionDetail(promoter), /ayrıca ENST00000219070 transkript/);
  const unavailable = { tone: "unavailable", detailKey: "regionFetchFailed" };
  assert.equal(context.regionLabel(unavailable), "Bölge verisi alınamadı");
  assert.match(context.regionDetail(unavailable), /geçici olarak alınamadı/);
  context.currentLanguage = "en";
  assert.match(context.regionDetail(promoter), /ENST00000219070 transcript/);
  assert.equal(context.regionLabel(unavailable), "Region data unavailable");
  assert.match(context.regionDetail(unavailable), /temporarily unavailable/);
  const literature = { tone: "promoter", literatureNotation: "-1306 C>T", baseRegion: unavailable };
  assert.match(context.regionDetail(literature), /Ensembl classification: Region data unavailable/);
  assert.doesNotMatch(context.regionDetail(literature), /\{(?:feature|note|distance)\}/);
});

test("enzyme row warning tooltips are regenerated from cut data in the selected language", () => {
  const { context } = harness(["resultWarningText", "naturalGroupTitle"]);
  const result = { nonSnpCuts: [0, 27], sequenceLength: 81, matchExplanation: "N=A/C/G/T; A" };
  const group = { enzymeNames: ["TestI", "TestII"], results: [result] };
  const original = JSON.stringify(group);
  const tr = context.naturalGroupTitle(group);
  assert.match(tr, /Dikkat: bu enzim 81 bp pencerede SNP dışı 2/);
  assert.match(tr, /\(1, 28\)/);
  context.currentLanguage = "en";
  const en = context.naturalGroupTitle(group);
  assert.match(en, /Caution: this enzyme also cuts 2 non-SNP site\(s\) in the 81 bp window/);
  assert.match(en, /TestI \/ TestII/);
  assert.match(en, /N=A\/C\/G\/T; A/);
  assert.equal(context.resultWarningText({ nonSnpCuts: [], sequenceLength: 81 }), "");
  assert.equal(JSON.stringify(group), original, "localization does not recalculate or change cut positions");
});

test("incomplete region queries cannot turn missing annotations into an intergenic claim", async () => {
  const { context } = harness(["fetchFunctionalRegion"]);
  context.PROMOTER_WINDOW_BP = 2000;
  let classified = 0;
  context.classifyFunctionalRegion = () => { classified += 1; return { tone: "intergenic" }; };
  context.fetchEnsemblFeatures = async (_chromosome, _start, _end, types) => ({
    features: [], completedTypes: types.filter((type) => type !== "regulatory"),
  });
  const mapping = { start: 10000, seq_region_name: "1" };
  const partial = await context.fetchFunctionalRegion(mapping);
  assert.equal(partial.tone, "unavailable");
  assert.equal(partial.detailKey, "regionFetchFailed");
  assert.equal(classified, 0);
  context.fetchEnsemblFeatures = async (_chromosome, _start, _end, types) => ({ features: [], completedTypes: types });
  const complete = await context.fetchFunctionalRegion(mapping);
  assert.equal(complete.tone, "intergenic");
  assert.equal(classified, 1, "a complete empty response may be classified as intergenic");
  context.fetchEnsemblFeatures = async () => { throw new Error("upstream unavailable"); };
  const failed = await context.fetchFunctionalRegion(mapping);
  assert.equal(failed.tone, "unavailable");
  assert.equal(classified, 1);
});

test("a late catalog fallback does not overwrite a newer invalid query or successful analysis", async (t) => {
  for (const newerInput of ["xyz", "rs1801133"]) {
    await t.test(newerInput, async () => {
      const h = harness(["ensureEnzymeCatalog"]);
      const catalog = deferred();
      const catalogStarted = deferred();
      h.context.enzymeCatalogState = "local";
      h.context.enzymeCatalogPromise = null;
      h.context.starterEnzymes = [{ name: "TestI", set: "common" }];
      h.context.restoreEnzymeCatalogFromStorage = () => false;
      h.context.loadEnzymeCatalog = () => { catalogStarted.resolve(); return catalog.promise; };
      h.context.parseSnpInput = async (input) => ({ id: input });
      h.node("#enzymeSet").value = "all";
      const oldWork = h.context.runAnalysis();
      await catalogStarted.promise;
      h.node("#enzymeSet").value = "common";
      h.context.snpInput.value = newerInput;
      await h.context.runAnalysis();
      const status = h.context.statusLine.textContent;
      const invalid = h.context.snpInput.attributes["aria-invalid"];
      catalog.reject(new Error("late catalog failure"));
      await oldWork;
      assert.equal(h.context.statusLine.textContent, status);
      assert.equal(h.context.snpInput.attributes["aria-invalid"], invalid);
      assert.equal(h.context.submitButton.disabled, false);
      assert.equal(h.context.analysisStatus.key, newerInput === "xyz" ? "invalidInput" : "analyzed");
      if (newerInput === "xyz") assertPreviousResultsCleared(h);
      else assert.equal(h.context.currentState.snp.id, newerInput);
    });
  }
});

test("validation mode rejects an unavailable pinned catalog even for the fast panel", async () => {
  const { context } = harness(["ensureEnzymeCatalog", "analysisError"]);
  context.siteData.rebasePinned = true;
  context.enzymeCatalogPromise = null;
  context.restoreEnzymeCatalogFromStorage = () => assert.fail("validation must ignore browser storage");
  context.loadEnzymeCatalog = async () => { throw new Error("catalog unavailable"); };
  await assert.rejects(context.ensureEnzymeCatalog("common"), { code: "REBASE_PINNED_UNAVAILABLE" });
  assert.equal(context.enzymeCatalogPromise, null);
  context.loadEnzymeCatalog = async () => { context.enzymeCatalogPinned = true; };
  await context.ensureEnzymeCatalog("common");
});

function liveLookupHarness({ ncbiError = "VARIANT_NOT_FOUND", variation, variationError } = {}) {
  const h = harness([
    "fetchSnpFromEnsembl", "fetchSnpFromEnsemblLive", "expectedReferenceSequence", "analysisError",
    "buildAnalysisAlleles", "parseAlleles", "uniqueAlleleLabels", "normalizeAlleleLabel",
    "buildAlleleSequenceByLabel", "alleleSequenceValueFromLabel", "isSingleBaseAlleleSet",
    "chooseBestMapping", "mappingFromNcbi", "setBoundedCache", "withSoftTimeout",
    "variantSourceText", "alleleSourceText", "regionDetail", "regionLabel",
  ]);
  Object.assign(h.context, {
    OPTIONAL_REMOTE_TIMEOUT_MS: 6000,
    GENE_REMOTE_TIMEOUT_MS: 25000,
    REGION_REMOTE_TIMEOUT_MS: 20000,
    ENSEMBL_BASE_URL: "/api/ensembl",
    snpResultCache: new Map(),
    MAX_CLIENT_CACHE_ENTRIES: 10,
    fetchNcbiAlleles: async () => { throw Object.assign(new Error(ncbiError), { code: ncbiError }); },
    fetchJson: async (url) => {
      if (url.startsWith("/api/ncbi/placement/")) throw Object.assign(new Error(ncbiError), { code: ncbiError });
      if (url.includes("/sequence/")) {
        return {
          seq: `${"A".repeat(20)}C${"G".repeat(20)}`,
          trakcutProvenance: { releases: [117], retrievedAtUtc: "2026-11-12T11:00:00.000Z" },
        };
      }
      if (variationError) throw Object.assign(new Error(variationError), { code: variationError });
      return variation;
    },
    fetchGeneName: async () => "TESTGENE",
    fetchPubMedLiterature: async () => null,
    fetchFunctionalRegion: async () => ({ tone: "coding", detailKey: "codingDetail", detailParams: { feature: "TESTGENE" } }),
    remapAlleleFrequenciesForAnalysis: (model) => model,
    regionWithLiteratureContext: (region) => region,
    displayAlleleText: (alleles) => (alleles || []).join("/"),
  });
  return h;
}

test("a confirmed Ensembl record without a GRCh38 placement is not reported missing because NCBI returned 404", async () => {
  const { context } = liveLookupHarness({ variation: { name: "rs42", mappings: [] } });
  await assert.rejects(context.fetchSnpFromEnsemblLive("rs42", 20), { code: "NO_GRCH38_MATCH" });
});

test("live lookup distinguishes confirmed absence, total network failure and service saturation", async (t) => {
  for (const [ncbiError, variationError, expected] of [
    ["VARIANT_NOT_FOUND", "VARIANT_NOT_FOUND", "VARIANT_NOT_FOUND"],
    ["UPSTREAM_UNAVAILABLE", "UPSTREAM_UNAVAILABLE", "UPSTREAM_UNAVAILABLE"],
    ["UPSTREAM_UNAVAILABLE", "UPSTREAM_BUSY", "UPSTREAM_BUSY"],
  ]) {
    await t.test(expected, async () => {
      const { context } = liveLookupHarness({ ncbiError, variationError });
      await assert.rejects(context.fetchSnpFromEnsemblLive("rs42", 20), { code: expected });
    });
  }
});

test("a successful Ensembl placement remains analyzable when NCBI reports a missing record", async () => {
  const { context } = liveLookupHarness({ variation: {
    name: "rs42",
    trakcutProvenance: { releases: [116], retrievedAtUtc: "2026-11-12T10:00:00.000Z" },
    mappings: [{ assembly_name: "GRCh38", coord_system: "chromosome", seq_region_name: "1", start: 100, end: 100, allele_string: "C/T" }],
  } });
  const snp = await context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(snp.id, "rs42");
  assert.deepEqual([...snp.alleles], ["C", "T"]);
  assert.equal(snp.flankLeft, "A".repeat(20));
  assert.equal(snp.flankRight, "G".repeat(20));
  assert.equal(snp.region.tone, "coding");
  assert.deepEqual([...snp.provenance.ensemblVariant.releases], [116]);
  assert.deepEqual([...snp.provenance.ensemblSequence.releases], [117]);
  assert.equal(snp.provenance.dbsnp, undefined);
  assert.equal(snp.alleleSource, "ensembl_fallback");
  assert.equal(snp.alleleFallbackReason, "VARIANT_NOT_FOUND");
});

function referenceCheckHarness({ reference = "C", referenceSpan = 1, ensemblSequence, ensemblError, ncbiSequence, ncbiAvailable = true } = {}) {
  const mapping = {
    assembly_name: "GRCh38", coord_system: "chromosome", seq_region_name: "1",
    start: 100, end: 100 + Math.max(referenceSpan, 1) - 1, allele_string: `${reference || "-"}/T`, strand: 1,
  };
  const ncbi = {
    id: "rs42", chromosome: "1", position1: 100, referenceSpan,
    referenceSequence: reference, reference: reference || "DEL", seqId: "NC_000001.11", assembly: "GRCh38",
    alternates: ["T"], activeAlternates: ["T"], observedAlleles: [reference || "DEL", "T"],
  };
  const h = liveLookupHarness({ variation: { name: "rs42", mappings: [mapping] } });
  const defaultSeq = `${"A".repeat(20)}${reference || "C"}${"G".repeat(20)}`;
  const expectedRightEnd = 100 + Math.max(referenceSpan, 1) - 1 + 20;
  const backup = {
    seq: ncbiSequence || defaultSeq, seqId: ncbi.seqId, assembly: "GRCh38", chromosome: "1",
    position1: 100, referenceSpan, leftStart: 80, rightEnd: expectedRightEnd, placement: ncbi,
  };
  let fallbackCalls = 0;
  h.context.fetchNcbiAlleles = async () => {
    if (!ncbiAvailable) throw Object.assign(new Error("unavailable"), { code: "UPSTREAM_UNAVAILABLE" });
    return ncbi;
  };
  h.context.fetchJson = async (url) => {
    if (url.startsWith("/api/ncbi/placement/")) {
      if (!ncbiAvailable) throw Object.assign(new Error("unavailable"), { code: "UPSTREAM_UNAVAILABLE" });
      return ncbi;
    }
    if (url.startsWith("/api/ncbi/sequence/")) {
      fallbackCalls += 1;
      if (ncbiSequence === null) throw Object.assign(new Error("unavailable"), { code: "UPSTREAM_UNAVAILABLE" });
      return backup;
    }
    if (url.includes("/sequence/region/")) {
      if (ensemblError) throw Object.assign(new Error("sequence unavailable"), { code: ensemblError });
      return { seq: ensemblSequence ?? defaultSeq };
    }
    return { name: "rs42", mappings: [mapping] };
  };
  return { ...h, mapping, ncbi, getFallbackCalls: () => fallbackCalls };
}

test("slow RefSNP placement determines analysis alleles regardless of optional metadata timing", async (t) => {
  for (const enrichmentIsLate of [false, true]) {
    await t.test(enrichmentIsLate ? "optional metadata times out" : "optional metadata responds", async () => {
      const h = referenceCheckHarness();
      const placement = deferred();
      const enrichment = deferred();
      const retrievedAtUtc = "2026-11-12T10:00:00.000Z";
      Object.assign(h.ncbi, {
        retrievedAtUtc, dbsnpLastUpdateBuildId: "157",
        alternates: ["G"], activeAlternates: ["G"], observedAlleles: ["C"],
      });
      const metadata = {
        ...h.ncbi,
        alternates: ["A"], activeAlternates: ["A"], observedAlleles: ["C", "A"],
        alleleFrequencies: { source: "ALFA" },
      };
      const fetchJson = h.context.fetchJson;
      let sequenceRequested = false;
      h.context.fetchJson = (url) => {
        if (url.startsWith("/api/ncbi/placement/")) return placement.promise;
        if (url.includes("/sequence/region/")) sequenceRequested = true;
        return fetchJson(url);
      };
      h.context.fetchNcbiAlleles = () => enrichment.promise;
      if (!enrichmentIsLate) enrichment.resolve(metadata);

      const request = h.context.fetchSnpFromEnsemblLive("rs42", 20);
      for (const expire of h.calls.timers.values()) expire();
      await new Promise(setImmediate);
      assert.equal(sequenceRequested, false, "the Ensembl record cannot start analysis while RefSNP is pending");

      placement.resolve(h.ncbi);
      await new Promise(setImmediate);
      if (enrichmentIsLate) {
        for (const expire of h.calls.timers.values()) expire();
      }
      const snp = await request;
      assert.deepEqual([...snp.alleles], ["C", "G"]);
      assert.equal(snp.alleleFrequencies?.source, enrichmentIsLate ? undefined : "ALFA");
      assert.equal(snp.alleleSource, "dbsnp");
      assert.equal(snp.alleleFallbackReason, "");
      assert.equal(snp.provenance.dbsnp.build, "157");
      assert.equal(snp.provenance.dbsnp.retrievedAtUtc, retrievedAtUtc);
      if (enrichmentIsLate) enrichment.resolve(metadata);
    });
  }
});

test("Ensembl fallback is identified and does not prevent a RefSNP retry", async () => {
  const h = referenceCheckHarness();
  const fetchJson = h.context.fetchJson;
  let placementCalls = 0;
  h.ncbi.alternates = ["G"];
  h.ncbi.activeAlternates = ["G"];
  h.ncbi.observedAlleles = ["C", "G"];
  h.context.fetchJson = async (url) => {
    if (url.startsWith("/api/ncbi/placement/") && ++placementCalls === 1) {
      throw h.context.analysisError("UPSTREAM_TIMEOUT");
    }
    return fetchJson(url);
  };

  const fallback = await h.context.fetchSnpFromEnsembl("rs42", 20);
  assert.deepEqual([...fallback.alleles], ["C", "T"]);
  assert.equal(fallback.alleleSource, "ensembl_fallback");
  assert.equal(fallback.alleleFallbackReason, "UPSTREAM_TIMEOUT");
  assert.match(h.context.variantSourceText(fallback), /Ensembl yedek alel kümesi/);
  h.context.currentLanguage = "en";
  assert.match(h.context.variantSourceText(fallback), /Ensembl fallback allele set/);
  assert.equal(h.context.snpResultCache.size, 0);

  const recovered = await h.context.fetchSnpFromEnsembl("rs42", 20);
  assert.deepEqual([...recovered.alleles], ["C", "G"]);
  assert.equal(recovered.alleleSource, "dbsnp");
  assert.equal(recovered.alleleFallbackReason, "");
  assert.equal(await h.context.fetchSnpFromEnsembl("rs42", 20), recovered);
  assert.equal(placementCalls, 2);
});

test("merged rsID keeps the current RefSNP identity and excludes unrelated Ensembl variant metadata", async () => {
  const h = referenceCheckHarness();
  h.ncbi.id = "rs43";
  h.ncbi.alternates = ["G"];
  h.ncbi.activeAlternates = ["G"];
  h.ncbi.observedAlleles = ["C", "G"];
  const snp = await h.context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(snp.id, "rs43");
  assert.equal(snp.mergedFrom, "rs42");
  assert.deepEqual([...snp.alleles], ["C", "G"]);
  assert.equal(snp.alleleSource, "dbsnp");
  assert.equal(snp.provenance.ensemblVariant, undefined);
  assert.equal(snp.sourceParts.some((part) => part.key === "sourceEnsembl"), false);
  assert.match(h.context.variantSourceText(snp), /rs42.*rs43.*birleştirmiş/);
});

test("unsupported dbSNP records report an explicit reason when Ensembl provides alleles", async () => {
  const mapping = {
    assembly_name: "GRCh38", coord_system: "chromosome", seq_region_name: "1",
    start: 100, end: 100, allele_string: "C/T", strand: 1,
  };
  const { context } = liveLookupHarness({
    ncbiError: "DBSNP_UNSUPPORTED", variation: { name: "rs42", mappings: [mapping] },
  });
  const snp = await context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(snp.alleleSource, "ensembl_fallback");
  assert.equal(snp.alleleFallbackReason, "DBSNP_UNSUPPORTED");
  assert.deepEqual([...snp.alleles], ["C", "T"]);
  assert.match(context.alleleSourceText(snp), /güncel destek bildirmiyor/);
  context.currentLanguage = "en";
  assert.match(context.alleleSourceText(snp), /no current support/);
  await assert.rejects(context.fetchSnpFromEnsemblLive("rs43", 20), { code: "DBSNP_UNSUPPORTED" });
});

test("Ensembl reference is validated for SNVs and deletions", async (t) => {
  for (const reference of ["C", "AACT"]) {
    await t.test(reference, async () => {
      const h = referenceCheckHarness({ reference, referenceSpan: reference.length });
      const snp = await h.context.fetchSnpFromEnsemblLive("rs42", 20);
      assert.equal(h.getFallbackCalls(), 0);
      assert.equal(snp.referenceAllele, reference);
      assert.equal(snp.sequenceSource, "ensembl");
      assert.equal(snp.sequenceFallbackReason, "");
      assert.equal(snp.flankLeft, "A".repeat(20));
      assert.equal(snp.flankRight, "G".repeat(20));
    });
  }
  const insertion = referenceCheckHarness({ reference: "", referenceSpan: 0 });
  const snp = await insertion.context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(snp.referenceAllele, "DEL");
  assert.equal(snp.referenceSpan, 0);
  assert.equal(insertion.getFallbackCalls(), 0);
});

test("a mismatched Ensembl reference uses a verified NCBI sequence or fails explicitly", async () => {
  const mismatch = `${"A".repeat(20)}T${"G".repeat(20)}`;
  const goodBackup = `${"A".repeat(20)}C${"G".repeat(20)}`;
  const recovered = referenceCheckHarness({ ensemblSequence: mismatch, ncbiSequence: goodBackup });
  const snp = await recovered.context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(recovered.getFallbackCalls(), 1);
  assert.equal(snp.referenceAllele, "C");
  assert.equal(snp.sequenceSource, "ncbi");
  assert.equal(snp.sequenceFallbackReason, "REFERENCE_MISMATCH");
  assert.ok(snp.sourceParts.some((part) => part.key === "sourceNcbiSequenceFallback"));

  const temporarilyUnavailable = referenceCheckHarness({ ensemblError: "UPSTREAM_UNAVAILABLE" });
  const fallback = await temporarilyUnavailable.context.fetchSnpFromEnsemblLive("rs42", 20);
  assert.equal(fallback.sequenceSource, "ncbi");
  assert.equal(fallback.sequenceFallbackReason, "UPSTREAM_UNAVAILABLE");

  const unavailable = referenceCheckHarness({ ensemblSequence: mismatch, ncbiSequence: null });
  await assert.rejects(unavailable.context.fetchSnpFromEnsemblLive("rs42", 20), { code: "REFERENCE_MISMATCH" });
  const badBackup = referenceCheckHarness({ ensemblSequence: mismatch, ncbiSequence: mismatch });
  await assert.rejects(badBackup.context.fetchSnpFromEnsemblLive("rs42", 20), { code: "REFERENCE_MISMATCH" });
});

test("the Ensembl reference allele is checked when NCBI is unavailable and its orientation is known", async () => {
  const mismatch = `${"A".repeat(20)}T${"G".repeat(20)}`;
  const h = referenceCheckHarness({ ensemblSequence: mismatch, ncbiSequence: null, ncbiAvailable: false });
  await assert.rejects(h.context.fetchSnpFromEnsemblLive("rs42", 20), { code: "REFERENCE_MISMATCH" });
  assert.equal(h.getFallbackCalls(), 1);
});

test("reference mismatches and explicit dbSNP record statuses cannot silently use an offline record", async () => {
  const { context } = harness(["parseSnpInput", "analysisError"]);
  context.snpDatabase = { rs42: { id: "rs42", flankLeft: `${"A".repeat(20)}C`, flankRight: `G${"T".repeat(20)}` } };
  context.ensureOfflineVariantCatalog = async () => {};
  for (const code of ["REFERENCE_MISMATCH", "DBSNP_UNSUPPORTED", "DBSNP_WITHDRAWN", "DBSNP_MERGE_AMBIGUOUS"]) {
    context.fetchSnpFromEnsembl = async () => { throw context.analysisError(code); };
    await assert.rejects(context.parseSnpInput("rs42", 20), { code });
  }
  context.fetchSnpFromEnsembl = async () => { throw context.analysisError("UPSTREAM_UNAVAILABLE"); };
  const fallback = await context.parseSnpInput("rs42", 20);
  assert.equal(fallback.usedOfflineFallback, true);
  assert.equal(fallback.sequenceSource, "offline");
  assert.equal(fallback.alleleSource, "offline");
  assert.equal(fallback.alleleFallbackReason, "UPSTREAM_UNAVAILABLE");
  assert.equal(fallback.flankLeft, `${"A".repeat(19)}C`);
  assert.equal(fallback.flankRight, `G${"T".repeat(19)}`);
  assert.equal(context.snpDatabase.rs42.flankLeft.length, 21);
  assert.equal(context.snpDatabase.rs42.flankRight.length, 21);
});

test("same-rsID retries fetch annotations again after unavailable regions, including literature overlays", async (t) => {
  for (const region of [{ tone: "unavailable" }, { tone: "promoter", baseRegion: { tone: "unavailable" } }]) {
    await t.test(region.tone, async () => {
      const { context } = harness(["fetchSnpFromEnsembl"]);
      context.snpResultCache = new Map();
      context.setBoundedCache = (cache, key, value) => cache.set(key, value);
      let fetches = 0;
      context.fetchSnpFromEnsemblLive = async () => ({ id: "rs42", region: ++fetches === 1 ? region : { tone: "coding" } });
      await context.fetchSnpFromEnsembl("rs42", 20);
      assert.equal(context.snpResultCache.size, 0, "transient region failure is not cached");
      const recovered = await context.fetchSnpFromEnsembl("rs42", 20);
      assert.equal(recovered.region.tone, "coding");
      await context.fetchSnpFromEnsembl("rs42", 20);
      assert.equal(fetches, 2, "a complete result is reused normally");
    });
  }
});

test("source provenance descriptors and their region details translate at render time", () => {
  const { context } = harness(["variantSourceText", "regionDetail", "regionLabel"]);
  const snp = {
    sourceParts: [{ key: "sourceEnsembl", params: { alleles: "C/T", assembly: "GRCh38", region: "1:80..120" }, includeRegion: true }],
    region: { tone: "coding", detailKey: "codingDetail", detailParams: { feature: "TESTGENE" } },
    usedOfflineFallback: true,
  };
  const before = JSON.stringify(snp);
  const tr = context.variantSourceText(snp);
  assert.match(tr, /Ensembl alelleri C\/T/);
  assert.match(tr, /Bölge Ekzon \(CDS\): TESTGENE kodlayan ekzon içinde/);
  assert.match(tr, /yerel yedek kullanıldı/);
  context.currentLanguage = "en";
  const en = context.variantSourceText(snp);
  assert.match(en, /Ensembl alleles C\/T/);
  assert.match(en, /Region Exon \(CDS\): TESTGENE within coding exon/);
  assert.match(en, /local fallback used/);
  assert.equal(JSON.stringify(snp), before);
});

function queueHarness(extraFunctions = []) {
  const h = harness(["withRemoteRequestSlot", ...extraFunctions]);
  h.context.MAX_BROWSER_REMOTE_REQUESTS = 3;
  h.context.activeBrowserRemoteRequests = 0;
  h.context.browserRemoteRequestQueue = [];
  return h;
}

test("remote browser requests stay within three active tasks and queued tasks start in FIFO order", async () => {
  const { context } = queueHarness();
  const responses = Array.from({ length: 6 }, deferred);
  const started = Array.from({ length: 6 }, deferred);
  const order = [];
  let active = 0;
  let peak = 0;
  const requests = responses.map((response, index) => context.withRemoteRequestSlot(() => {
    order.push(index);
    peak = Math.max(peak, ++active);
    started[index].resolve();
    return response.promise.finally(() => { active -= 1; });
  }));
  await started[2].promise;
  assert.deepEqual(order, [0, 1, 2]);
  assert.equal(context.activeBrowserRemoteRequests, 3);
  assert.equal(context.browserRemoteRequestQueue.length, 3);
  for (let index = 0; index < 3; index += 1) {
    responses[index].resolve(index);
    await started[index + 3].promise;
    assert.deepEqual(order, Array.from({ length: index + 4 }, (_, position) => position));
  }
  responses.slice(3).forEach((response, index) => response.resolve(index + 3));
  assert.deepEqual(await Promise.all(requests), [0, 1, 2, 3, 4, 5]);
  assert.equal(peak, 3);
  assert.equal(active, 0);
  assert.equal(context.activeBrowserRemoteRequests, 0);
  assert.equal(context.browserRemoteRequestQueue.length, 0);
});

test("synchronous throws and rejected remote tasks release slots so queued work can finish", async () => {
  const { context } = queueHarness();
  const held = deferred();
  const fourthStarted = deferred();
  const fifthStarted = deferred();
  const requests = [
    context.withRemoteRequestSlot(() => { throw new Error("synchronous failure"); }),
    context.withRemoteRequestSlot(() => Promise.reject(new Error("asynchronous failure"))),
    context.withRemoteRequestSlot(() => held.promise),
    context.withRemoteRequestSlot(() => { fourthStarted.resolve(); return "fourth"; }),
    context.withRemoteRequestSlot(() => { fifthStarted.resolve(); return "fifth"; }),
  ];
  const outcomes = Promise.allSettled(requests);
  await Promise.all([fourthStarted.promise, fifthStarted.promise]);
  held.resolve("held");
  const results = await outcomes;
  assert.deepEqual(results.map((result) => result.status), ["rejected", "rejected", "fulfilled", "fulfilled", "fulfilled"]);
  assert.match(results[0].reason.message, /synchronous failure/);
  assert.match(results[1].reason.message, /asynchronous failure/);
  assert.equal(context.activeBrowserRemoteRequests, 0);
  assert.equal(context.browserRemoteRequestQueue.length, 0);
});

test("queued fetches get no timeout until admitted and aborting a fetch releases its slot and timer", async () => {
  const h = queueHarness(["fetchWithTimeout", "analysisError"]);
  h.context.AbortController = AbortController;
  h.context.CRITICAL_REMOTE_TIMEOUT_MS = 1000;
  const responses = Array.from({ length: 4 }, deferred);
  const started = Array.from({ length: 4 }, deferred);
  const fetched = [];
  const signals = [];
  h.context.fetch = (url, options) => {
    const index = Number(url.slice(1));
    fetched.push(url);
    signals[index] = options.signal;
    options.signal.addEventListener("abort", () => responses[index].reject(options.signal.reason), { once: true });
    started[index].resolve();
    return responses[index].promise;
  };
  const requests = responses.map((_, index) => h.context.fetchWithTimeout(`/${index}`, {}, 1000));
  const outcomes = Promise.allSettled(requests);
  await started[2].promise;
  assert.deepEqual(fetched, ["/0", "/1", "/2"]);
  assert.equal(h.calls.timers.size, 3, "the queued fourth request has no running timeout");
  assert.equal(h.context.browserRemoteRequestQueue.length, 1);
  h.calls.timers.get(1)();
  await started[3].promise;
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[0].reason.code, "UPSTREAM_TIMEOUT");
  assert.equal(h.calls.timers.has(1), false, "the aborted fetch timer was cleaned up");
  assert.equal(h.calls.timers.size, 3, "the admitted fourth request now has its own timeout");
  assert.deepEqual(fetched, ["/0", "/1", "/2", "/3"]);
  responses.slice(1).forEach((response) => response.resolve({ ok: true }));
  const results = await outcomes;
  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].reason.code, "UPSTREAM_TIMEOUT");
  assert.deepEqual(results.slice(1).map((result) => result.status), ["fulfilled", "fulfilled", "fulfilled"]);
  assert.equal(h.calls.timers.size, 0);
  assert.equal(h.context.activeBrowserRemoteRequests, 0);
  assert.equal(h.context.browserRemoteRequestQueue.length, 0);
});

test("fetch timeouts and slots are cleaned up after synchronous and asynchronous fetch failures", async (t) => {
  for (const synchronous of [true, false]) {
    await t.test(synchronous ? "synchronous fetch throw" : "rejected fetch", async () => {
      const h = queueHarness(["fetchWithTimeout", "analysisError"]);
      h.context.AbortController = AbortController;
      h.context.CRITICAL_REMOTE_TIMEOUT_MS = 1000;
      h.context.fetch = () => {
        const error = new Error("fetch failed");
        if (synchronous) throw error;
        return Promise.reject(error);
      };
      await assert.rejects(h.context.fetchWithTimeout("/failure"), /fetch failed/);
      assert.equal(h.calls.timers.size, 0);
      assert.equal(h.context.activeBrowserRemoteRequests, 0);
      h.context.fetch = async () => ({ ok: true });
      assert.equal((await h.context.fetchWithTimeout("/recovery")).ok, true);
      assert.equal(h.calls.timers.size, 0);
      assert.equal(h.context.activeBrowserRemoteRequests, 0);
    });
  }
});

test("loading skeletons and staged progress cannot be revived by a superseded query", async () => {
  const h = harness();
  const pending = deferred();
  let report;
  h.context.parseSnpInput = (_input, _flank, onProgress) => { report = onProgress; return pending.promise; };
  const work = h.context.runAnalysis();
  assert.match(h.node("#naturalResults").innerHTML, /loading-row/);
  assert.equal(h.node("#featuredCandidate").hidden, true);
  assert.equal(h.node("#downloadGelButton").disabled, true);
  report("loadingContext", 2);
  assert.equal(h.context.analysisStatus.stage, 2);
  assert.equal(h.node("#analysisProgress").value, 2);
  assert.equal(h.node("#analysisProgress").hidden, false);
  h.context.snpInput.value = "xyz";
  await h.context.runAnalysis();
  assert.equal(h.node("#analysisProgress").hidden, true);
  assert.doesNotMatch(h.node("#naturalResults").innerHTML, /loading-row/);
  report("loadingEnzymes", 3);
  pending.resolve({ id: "rs243865" });
  await work;
  assert.equal(h.context.analysisStatus.key, "invalidInput");
  assert.equal(h.context.statusLine.attributes.role, "alert");
  assert.equal(h.node("#gelCanvas").attributes["aria-label"], h.context.t("virtualGel"));
  assertPreviousResultsCleared(h);
});

test("only temporary lookup failures offer retry and each error kind has accessible feedback", async (t) => {
  for (const [code, retryable, iconClass] of [
    ["UPSTREAM_UNAVAILABLE", true, "status-retryable"],
    ["UPSTREAM_BUSY", true, "status-retryable"],
    ["REFERENCE_MISMATCH", true, "status-retryable"],
    ["VARIANT_NOT_FOUND", false, "status-not-found"],
  ]) {
    await t.test(code, async () => {
      const h = harness();
      h.context.parseSnpInput = async () => { throw Object.assign(new Error("private upstream detail"), { code }); };
      await h.context.runAnalysis();
      assert.equal(h.node("#retryAnalysisButton").hidden, !retryable);
      assert.equal(h.context.statusLine.classList.contains(iconClass), true);
      assert.equal(h.context.statusLine.attributes["aria-live"], "assertive");
      h.context.currentLanguage = "en";
      h.context.renderAnalysisStatus();
      assert.equal(h.node("#retryAnalysisButton").hidden, !retryable);
      assertPreviousResultsCleared(h);
    });
  }
});

test("mismatch locus is a real motif coordinate, and the score is explicitly heuristic", () => {
  const { context } = harness(["designLocusText", "designTableHeaders"]);
  const design = { type: "engineered", locus: 12, changes: [{ index: 1, from: "C", to: "T" }], locusText: "frozen old text" };
  const snapshot = JSON.stringify(design);
  assert.equal(context.designLocusText(design), "12");
  assert.equal(context.designTableHeaders().length, 10);
  assert.equal(context.designTableHeaders()[9], "Detay");
  assert.equal(context.designTableHeaders()[6], "Sezgisel puan");
  context.currentLanguage = "en";
  assert.equal(context.designTableHeaders()[9], "Details");
  assert.equal(context.designTableHeaders()[6], "Heuristic score");
  assert.equal(context.designLocusText(design), "12");
  assert.equal(JSON.stringify(design), snapshot);
});
