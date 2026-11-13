const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const http = require("node:http");
const https = require("node:https");
const { Readable } = require("node:stream");
const test = require("node:test");
const { startServer, stopServer, tryAcquireRemoteRequest, releaseRemoteRequest, grch38ChromosomeRefSeq } = require("../server");

test("GRCh38 chromosome accessions use the assembly's actual RefSeq versions", () => {
  const accessions = [
    "NC_000001.11", "NC_000002.12", "NC_000003.12", "NC_000004.12", "NC_000005.10", "NC_000006.12",
    "NC_000007.14", "NC_000008.11", "NC_000009.12", "NC_000010.11", "NC_000011.10", "NC_000012.12",
    "NC_000013.11", "NC_000014.9", "NC_000015.10", "NC_000016.10", "NC_000017.11", "NC_000018.10",
    "NC_000019.10", "NC_000020.11", "NC_000021.9", "NC_000022.11", "NC_000023.11", "NC_000024.10",
  ];
  accessions.forEach((accession, index) => {
    const chromosome = index === 22 ? "X" : index === 23 ? "Y" : String(index + 1);
    assert.equal(grch38ChromosomeRefSeq(chromosome, "GRCh38.p14"), accession);
  });
  assert.equal(grch38ChromosomeRefSeq("1", "GRCh37"), null);
  assert.equal(grch38ChromosomeRefSeq("1", ""), null);
  assert.equal(grch38ChromosomeRefSeq("MT", "GRCh38"), null);
  assert.equal(grch38ChromosomeRefSeq("25", "GRCh38"), null);
});

function stubUpstream(t, reply) {
  return t.mock.method(https, "get", (url, _options, onResponse) => {
    const { status = 200, body = "{}", error, timeout = false } =
      typeof reply === "function" ? reply(new URL(url)) : reply;
    const request = new EventEmitter();
    request.destroy = (failure) => {
      if (failure) process.nextTick(() => request.emit("error", failure));
      return request;
    };
    request.setTimeout = (_duration, callback) => {
      if (timeout) process.nextTick(callback);
      return request;
    };
    if (!timeout) process.nextTick(() => {
      if (error) request.emit("error", error);
      else {
        const response = Readable.from([body]);
        response.statusCode = status;
        onResponse(response);
      }
    });
    return request;
  });
}

function getJson(port, requestPath) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: "127.0.0.1", port, path: requestPath }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode, body: JSON.parse(body), raw: body }));
    }).on("error", reject);
  });
}

test("variant API distinguishes confirmed absence from temporary provider failures without leaking details", async (t) => {
  const diagnostics = [];
  t.mock.method(console, "error", (message) => diagnostics.push(String(message)));
  const { port } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(stopServer);

  await t.test("NCBI 404 is an unknown rsID, including placement and sequence routes", async (t) => {
    stubUpstream(t, { status: 404, body: '{"error":"sensitive provider diagnostic"}' });
    for (const route of ["refsnp/rs0", "placement/rs0", "sequence/rs0?flank=100"]) {
      const result = await getJson(port, `/api/ncbi/${route}`);
      assert.equal(result.status, 404);
      assert.equal(result.body.code, "VARIANT_NOT_FOUND");
      assert.equal(result.body.error, "Bu rsID bulunamadı.");
      assert.equal(result.raw.includes("sensitive"), false);
    }
  });

  await t.test("confirmed absence cannot silently return an old bundled variant", async (t) => {
    stubUpstream(t, { status: 404 });
    const result = await getJson(port, "/api/ncbi/refsnp/rs1801133");
    assert.equal(result.status, 404);
    assert.equal(result.body.code, "VARIANT_NOT_FOUND");
    assert.equal(result.body.id, undefined);
  });

  await t.test("offline records returned by the normal API use GRCh38 accessions", async (t) => {
    stubUpstream(t, { error: Object.assign(new Error("unavailable"), { code: "EACCES" }) });
    for (const [id, accession, reference] of [
      ["rs999923", "NC_000001.11", "T"], ["rs999848", "NC_000002.12", "T"],
      ["rs2285053", "NC_000016.10", "C"], ["rs6265", "NC_000011.10", "C"],
      ["rs999967", "NC_000019.10", "A"],
    ]) {
      const result = await getJson(port, `/api/ncbi/refsnp/${id}`);
      assert.equal(result.status, 200);
      assert.equal(result.body.seqId, accession);
      assert.equal(result.body.reference, reference);
      assert.deepEqual(result.body.refseqAccessions, [accession]);
      assert.match(result.body.source, /offline/i);
      if (id === "rs999967") {
        assert.equal(result.body.flankLeft, "TGTCACCCGAGCCTCATGGGTGGCT");
        assert.equal(result.body.flankRight, "GGAATACAGGCGTAGTCATGTAGGT");
      }
    }
  });

  await t.test("Ensembl's exact structured 400 identifies the requested missing rsID", async (t) => {
    stubUpstream(t, { status: 400, body: '{"error":"rs0 not found for human"}' });
    const result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 404);
    assert.equal(result.body.code, "VARIANT_NOT_FOUND");
  });

  await t.test("arbitrary or mismatched Ensembl 400s do not become unknown variants", async (t) => {
    const upstream = stubUpstream(t, { status: 400, body: '{"error":"rs1 not found for human"}' });
    let result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    upstream.mock.restore();
    stubUpstream(t, { status: 400, body: "sensitive proxy HTML diagnostic" });
    result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    assert.equal(result.raw.includes("sensitive"), false);
  });

  await t.test("a missing annotation endpoint is not a missing variant", async (t) => {
    stubUpstream(t, { status: 404 });
    const result = await getJson(port, "/api/ensembl/overlap/region/human/1:100-200?feature=gene");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
  });

  await t.test("upstream throttling and unavailable service return retryable 503", async (t) => {
    const upstream = stubUpstream(t, { status: 429 });
    let result = await getJson(port, "/api/ncbi/refsnp/rs0");
    assert.equal(result.status, 503);
    assert.equal(result.body.code, "UPSTREAM_BUSY");
    upstream.mock.restore();
    stubUpstream(t, { status: 503 });
    result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 503);
    assert.equal(result.body.code, "UPSTREAM_BUSY");
  });

  await t.test("TLS errors remain unavailable and appear only in server diagnostics", async (t) => {
    stubUpstream(t, { error: Object.assign(new Error("sensitive TLS issuer details"), { code: "CERT_HAS_EXPIRED" }) });
    const result = await getJson(port, "/api/ncbi/refsnp/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    assert.equal(result.raw.includes("sensitive"), false);
    assert.equal(diagnostics.some((line) => line.includes("sensitive TLS issuer details")), true);
  });

  await t.test("timeouts have a distinct retryable code", async (t) => {
    stubUpstream(t, { timeout: true });
    const result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_TIMEOUT");
    const health = await getJson(port, "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
  });

  await t.test("malformed successful JSON cannot be mistaken for absence", async (t) => {
    stubUpstream(t, { body: "sensitive malformed response" });
    const result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    assert.equal(result.raw.includes("sensitive"), false);
  });

  await t.test("missing chromosome placement is incomplete data, not proof of an unknown rsID", async (t) => {
    stubUpstream(t, { body: '{"refsnp_id":"0","primary_snapshot_data":{"placements_with_allele":[]}}' });
    const result = await getJson(port, "/api/ncbi/placement/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
  });

  await t.test("all NCBI routes resolve a merge chain and use the current record", async (t) => {
    const accession = "NC_000001.11";
    const records = {
      "12300": { merged_snapshot_data: { merged_into: ["12301"] } },
      "12301": { merged_snapshot_data: { merged_into: ["12302"] } },
      "12302": {
        last_update_build_id: "157",
        primary_snapshot_data: {
          placements_with_allele: [{
            is_ptlp: true,
            seq_id: accession,
            placement_annot: {
              seq_type: "refseq_chromosome", mol_type: "genomic", is_aln_opposite_orientation: false,
              seq_id_traits_by_assembly: [{ assembly_name: "GRCh38.p14" }],
            },
            alleles: ["A", "G"].map((base) => ({
              allele: { spdi: { seq_id: accession, position: 100, deleted_sequence: "A", inserted_sequence: base } },
            })),
          }],
          allele_annotations: [],
        },
      },
    };
    const upstreamCalls = [];
    stubUpstream(t, (url) => {
      upstreamCalls.push(`${url.hostname}${url.pathname}`);
      if (url.hostname === "api.ncbi.nlm.nih.gov") {
        const id = url.pathname.split("/").at(-1);
        assert.ok(records[id]);
        return { body: JSON.stringify({ refsnp_id: id, ...records[id] }) };
      }
      if (url.pathname.endsWith("/efetch.fcgi")) {
        assert.equal(url.searchParams.get("id"), accession);
        return { body: `>${accession}\n${"C".repeat(18)}A${"T".repeat(18)}\n` };
      }
      return { body: "{}" };
    });
    const placement = await getJson(port, "/api/ncbi/placement/rs12300");
    const full = await getJson(port, "/api/ncbi/refsnp/rs12300");
    const sequence = await getJson(port, "/api/ncbi/sequence/rs12300?flank=18");
    assert.equal(placement.status, 200);
    assert.equal(full.status, 200);
    assert.equal(sequence.status, 200);
    for (const model of [placement.body, full.body, sequence.body.placement]) {
      assert.equal(model.id, "rs12302");
      assert.equal(model.dbsnpLastUpdateBuildId, "157");
      assert.equal(model.retrievedAtUtc, placement.body.retrievedAtUtc);
      assert.deepEqual(model.alleles, ["A", "G"]);
    }
    assert.deepEqual(upstreamCalls.filter((call) => call.startsWith("api.ncbi.nlm.nih.gov")),
      ["12300", "12301", "12302"].map((id) => `api.ncbi.nlm.nih.gov/variation/v0/refsnp/${id}`));
    assert.ok(upstreamCalls.includes("www.ncbi.nlm.nih.gov/snp/rs12302"));
  });

  await t.test("unsupported, withdrawn and multi-target records have distinct response codes", async (t) => {
    const records = {
      "12303": { unsupported_snapshot_data: { alleles_from_previous_support: [{ inserted_sequence: "A" }] } },
      "12304": { withdrawn_snapshot_data: {} },
      "12305": { merged_snapshot_data: { merged_into: ["12306", "12307"] } },
    };
    const calls = [];
    stubUpstream(t, (url) => {
      const id = url.pathname.split("/").at(-1);
      calls.push(id);
      assert.ok(records[id]);
      return { body: JSON.stringify({ refsnp_id: id, ...records[id] }) };
    });
    for (const [id, status, code] of [
      ["12303", 422, "DBSNP_UNSUPPORTED"], ["12304", 410, "DBSNP_WITHDRAWN"],
      ["12305", 422, "DBSNP_MERGE_AMBIGUOUS"],
    ]) {
      const result = await getJson(port, `/api/ncbi/placement/rs${id}`);
      assert.equal(result.status, status);
      assert.equal(result.body.code, code);
      assert.equal(result.body.alleles, undefined);
    }
    assert.deepEqual(calls, ["12303", "12304", "12305"]);
  });

  await t.test("invalid, looping, and missing merge targets cannot produce a variant model", async (t) => {
    const targetsById = {
      "12308": ["12309"],
      "12309": ["12308"],
      "12310": [["12311"]],
      "12312": ["12313"],
    };
    const calls = [];
    stubUpstream(t, (url) => {
      const id = url.pathname.split("/").at(-1);
      calls.push(id);
      if (id === "12313") return { status: 404 };
      return { body: JSON.stringify({ refsnp_id: id, merged_snapshot_data: { merged_into: targetsById[id] } }) };
    });
    for (const id of ["12308", "12310", "12312"]) {
      const result = await getJson(port, `/api/ncbi/placement/rs${id}`);
      assert.equal(result.status, 502);
      assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    }
    assert.deepEqual(calls, ["12308", "12309", "12310", "12312", "12313"]);
  });

  await t.test("oversized error pages are discarded without turning into a missing variant", async (t) => {
    stubUpstream(t, { status: 400, body: JSON.stringify({ error: "rs0 not found for human", padding: "x".repeat(9000) }) });
    const result = await getJson(port, "/api/ensembl/variation/human/rs0");
    assert.equal(result.status, 502);
    assert.equal(result.body.code, "UPSTREAM_UNAVAILABLE");
    assert.equal(result.raw.includes("padding"), false);
  });

  await t.test("full remote capacity returns retryable busy without reaching a provider", async () => {
    const acquired = [];
    try {
      while (tryAcquireRemoteRequest("")) acquired.push(true);
      const result = await getJson(port, "/api/ensembl/variation/human/rs0");
      assert.equal(result.status, 503);
      assert.equal(result.body.code, "UPSTREAM_BUSY");
    } finally {
      acquired.forEach(() => releaseRemoteRequest(""));
    }
  });
});
