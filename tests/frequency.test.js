const assert = require("node:assert/strict");
const test = require("node:test");
const {
  parseNcbiTopmedGlobalFrequencies,
  parseNcbiGlobalFrequencies,
} = require("../server");

function record(study, row, allele, count, total, version = 1) {
  return {
    study_name: study,
    study_version: version,
    local_row_id: row,
    observation: { inserted_sequence: allele },
    allele_count: count,
    total_count: total,
  };
}

function refsnp(...frequencies) {
  return { primary_snapshot_data: { allele_annotations: [{ frequency: frequencies }] } };
}

test("TOPMed percentages use one coherent row and denominator", () => {
  const model = parseNcbiTopmedGlobalFrequencies(refsnp(
    record("TOPMED", 1, "C", 90, 100),
    record("TOPMED", 1, "T", 10, 100),
    record("TOPMED", 2, "C", 120, 200),
    record("TOPMED", 2, "T", 80, 200),
  ));
  assert.equal(model.source, "NCBI TOPMed Global");
  assert.equal(model.total, 200);
  assert.equal(model.basis, "allele_count");
  assert.equal(model.values.C.percent, 60);
  assert.equal(model.values.T.percent, 40);
});

test("inconsistent allele counts are not displayed as percentages", () => {
  const json = refsnp(
    record("TOPMED", 1, "C", 80, 100),
    record("TOPMED", 1, "T", 40, 100),
  );
  assert.equal(parseNcbiTopmedGlobalFrequencies(json), null);
  assert.equal(parseNcbiGlobalFrequencies(json), null);
});

test("missing allele counts are not interpreted as zero", () => {
  const missingCount = record("TOPMED", 1, "T", 5, 100);
  delete missingCount.allele_count;
  const json = refsnp(record("TOPMED", 1, "C", null, 100), missingCount);
  assert.equal(parseNcbiTopmedGlobalFrequencies(json), null);
  assert.equal(parseNcbiGlobalFrequencies(json), null);
});

test("the fallback keeps the selected study label and its own sample size", () => {
  const model = parseNcbiGlobalFrequencies(refsnp(
    record("Study_A", 1, "C", 9, 10),
    record("Study_A", 1, "T", 1, 10),
    record("GnomAD_genomes", 2, "C", 150, 200),
    record("GnomAD_genomes", 2, "T", 50, 200),
  ));
  assert.equal(model.source, "NCBI GnomAD_genomes");
  assert.equal(model.total, 200);
  assert.equal(model.values.T.percent, 25);
});
