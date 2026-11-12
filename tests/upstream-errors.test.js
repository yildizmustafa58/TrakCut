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

function stubUpstream(t, { status = 200, body = "{}", error, timeout = false }) {
  return t.mock.method(https, "get", (_url, _options, onResponse) => {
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
