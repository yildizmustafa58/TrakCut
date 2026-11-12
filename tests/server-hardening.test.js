const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { Readable } = require("node:stream");
const test = require("node:test");

const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "trakcut-hardening-"));
process.env.TRAKCUT_CACHE_DIR = cacheDir;
process.env.TRAKCUT_REBASE_BASE_URL = "https://catalog.example/rebase/";
process.env.TRAKCUT_TRUSTED_CLIENT_IP_HEADER = "cf-connecting-ip";
delete process.env.TRAKCUT_REBASE_PINNED;
delete process.env.TRAKCUT_NCBI_EMAIL;
const { fetchText, startServer, stopServer } = require("../server");

function mockHttps(t, responder) {
  return t.mock.method(https, "get", (url, _options, onResponse) => {
    const request = new EventEmitter();
    request.setTimeout = () => request;
    request.destroy = (error) => {
      if (error) process.nextTick(() => request.emit("error", error));
      return request;
    };
    process.nextTick(() => {
      try {
        const { status = 200, body = "", headers = {} } = responder(new URL(url));
        const stream = Readable.from([body]);
        Object.assign(stream, { statusCode: status, headers });
        onResponse(stream);
      } catch (error) {
        request.emit("error", error);
      }
    });
    return request;
  });
}

function refsnpFixture(rsNumber) {
  const seqId = "NC_000001.11";
  return JSON.stringify({
    refsnp_id: rsNumber,
    last_update_build_id: "157",
    primary_snapshot_data: {
      placements_with_allele: [{
        is_ptlp: true,
        seq_id: seqId,
        placement_annot: {
          seq_type: "refseq_chromosome",
          mol_type: "genomic",
          is_aln_opposite_orientation: false,
          seq_id_traits_by_assembly: [{ assembly_name: "GRCh38.p14" }],
        },
        alleles: ["A", "G"].map((base) => ({
          allele: { spdi: { seq_id: seqId, position: 100, deleted_sequence: "A", inserted_sequence: base } },
        })),
      }],
      allele_annotations: [],
    },
  });
}

test("the server hardens catalog refresh and keeps successful variant data reusable", async (t) => {
  const { url } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(async () => {
    await stopServer();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });
  t.mock.method(console, "error", () => {});

  await t.test("catalog reads are side-effect free; one POST refresh applies across client addresses", async (t) => {
    const now = Date.now();
    t.mock.timers.enable({ apis: ["Date"], now });
    const catalogFiles = {
      "/rebase/emboss_e.txt": "# REBASE version 611\nSampleI GAATTC 6 2 0 1 5 0 0\n",
      "/rebase/type2.txt": "header\n<1>SampleI\n<5>N\n",
      "/rebase/emboss_s.txt": "N New England Biolabs\n",
    };
    const upstream = mockHttps(t, (target) => {
      assert.equal(target.hostname, "catalog.example");
      assert.ok(catalogFiles[target.pathname]);
      return { body: catalogFiles[target.pathname] };
    });
    const endpoint = `${url}/api/rebase/refresh`;
    const headers = { "X-TrakCut-Refresh": "1", Origin: url, "Sec-Fetch-Site": "same-origin" };
    const refresh = (address, overrides = {}) => fetch(endpoint, {
      method: "POST",
      headers: { ...headers, "CF-Ray": "230b030023ae2822-SJC", "CF-Connecting-IP": address, ...overrides },
    });
    for (const method of ["GET", "HEAD"]) {
      assert.equal((await fetch(`${url}/api/rebase/enzymes`, { method })).status, 200);
      const rejected = await fetch(endpoint, { method });
      assert.equal(rejected.status, 405);
      assert.equal(rejected.headers.get("allow"), "POST");
    }
    assert.equal((await fetch(endpoint, { method: "POST", headers: { Origin: url } })).status, 403);
    assert.equal((await refresh("198.51.100.1", { Origin: "https://elsewhere.example" })).status, 403);
    assert.equal((await refresh("198.51.100.1", { "Sec-Fetch-Site": "cross-site" })).status, 403);
    assert.equal((await fetch(endpoint, { method: "POST", headers, body: "unused" })).status, 400);
    assert.equal(upstream.mock.callCount(), 0);

    const fresh = await refresh("198.51.100.1");
    assert.equal(fresh.status, 200);
    const catalog = await fresh.json();
    assert.equal(catalog.updated, true);
    assert.deepEqual(catalog.enzymes.map((enzyme) => enzyme.name), ["SampleI"]);
    assert.deepEqual(catalog.enzymes[0].cutPairs, [[1, 5]]);
    assert.equal(catalog.schemaVersion, 2);
    assert.equal(catalog.cleavageSource.release, "611");
    assert.equal(upstream.mock.callCount(), 3);
    const limited = await refresh("198.51.100.2");
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "600");
    assert.equal((await limited.json()).code, "REBASE_COOLDOWN");
    assert.equal(upstream.mock.callCount(), 3);

    t.mock.timers.tick(600000);
    assert.equal((await refresh("198.51.100.3")).status, 200);
    assert.equal(upstream.mock.callCount(), 6);
  });

  await t.test("security.txt is served only with a valid explicitly configured public contact and expiry", async () => {
    const endpoint = `${url}/.well-known/security.txt`;
    const prevContact = process.env.TRAKCUT_PUBLIC_CONTACT;
    const prevExpiry = process.env.TRAKCUT_SECURITY_EXPIRES;
    const expires = new Date(Date.now() + 30 * 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
    try {
      delete process.env.TRAKCUT_PUBLIC_CONTACT;
      delete process.env.TRAKCUT_SECURITY_EXPIRES;
      assert.equal((await fetch(endpoint)).status, 404);
      const defaultInfo = await (await fetch(`${url}/api/app/info`)).json();
      assert.equal(defaultInfo.publicContact, "");
      assert.equal(defaultInfo.hasSecurityContact, false);
      process.env.TRAKCUT_PUBLIC_CONTACT = "security@lab.example\nContact: mailto:wrong@lab.example";
      process.env.TRAKCUT_SECURITY_EXPIRES = expires;
      assert.equal((await fetch(endpoint)).status, 404);

      process.env.TRAKCUT_PUBLIC_CONTACT = "security@lab.example";
      const response = await new Promise((resolve, reject) => {
        http.get(endpoint, { headers: { Host: "trakcut.onrender.com" } }, (incoming) => {
          incoming.setEncoding("utf8");
          let body = "";
          incoming.on("data", (chunk) => { body += chunk; });
          incoming.on("error", reject);
          incoming.on("end", () => resolve({ status: incoming.statusCode, headers: incoming.headers, body }));
        }).on("error", reject);
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers["content-type"], "text/plain; charset=utf-8");
      assert.equal(response.headers["cross-origin-opener-policy"], "same-origin");
      assert.deepEqual(response.body.trim().split("\r\n"), [
        "Contact: mailto:security@lab.example",
        `Expires: ${expires}`,
        "Preferred-Languages: tr, en",
        "Canonical: https://trakcut.onrender.com/.well-known/security.txt",
      ]);
      const head = await fetch(endpoint, { method: "HEAD" });
      assert.equal(head.status, 200);
      assert.equal(await head.text(), "");
      const info = await (await fetch(`${url}/api/app/info`)).json();
      assert.equal(info.publicContact, "security@lab.example");
      assert.equal(info.hasSecurityContact, true);

      process.env.TRAKCUT_SECURITY_EXPIRES = "2026-02-30T00:00:00Z";
      assert.equal((await fetch(endpoint)).status, 404);
    } finally {
      if (prevContact === undefined) delete process.env.TRAKCUT_PUBLIC_CONTACT;
      else process.env.TRAKCUT_PUBLIC_CONTACT = prevContact;
      if (prevExpiry === undefined) delete process.env.TRAKCUT_SECURITY_EXPIRES;
      else process.env.TRAKCUT_SECURITY_EXPIRES = prevExpiry;
    }
  });

  await t.test("only transient 502/503 responses are retried within the request budget", async (t) => {
    let retryAttempts = 0;
    const upstream = mockHttps(t, (target) => {
      if (target.pathname === "/info/data") return { body: '{"releases":[116]}' };
      if (target.pathname.endsWith("rs112")) {
        return ++retryAttempts === 1 ? { status: 502 } : { body: '{"name":"rs112","mappings":[]}' };
      }
      if (target.pathname.endsWith("rs113")) return { status: 503, headers: { "retry-after": "60" } };
      if (target.pathname.endsWith("rs114")) return { status: 404 };
      return { status: 502 };
    });
    const api = (id) => fetch(`${url}/api/ensembl/variation/human/${id}`);
    assert.equal((await api("rs112")).status, 200);
    assert.equal(retryAttempts, 2);
    assert.equal((await api("rs113")).status, 503);
    assert.equal((await api("rs114")).status, 404);
    await assert.rejects(fetchText("https://catalog.example/elsewhere"), { upstreamStatus: 502 });
    await assert.rejects(fetchText("https://rest.ensembl.org/short-budget", 40), { upstreamStatus: 502 });
    assert.equal(upstream.mock.callCount(), 7, "only the successful variant acquires release metadata");
  });

  await t.test("validated NCBI placements and flank-specific sequences survive beyond ten minutes but expire after 24 hours", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const upstream = mockHttps(t, (target) => {
      if (target.hostname === "api.ncbi.nlm.nih.gov") return { body: refsnpFixture("150") };
      assert.equal(target.hostname, "eutils.ncbi.nlm.nih.gov");
      assert.equal(target.searchParams.get("tool"), "TrakCut");
      assert.equal(target.searchParams.get("email"), "trakcut@trakya.edu.tr");
      const span = Number(target.searchParams.get("seq_stop")) - Number(target.searchParams.get("seq_start")) + 1;
      return { body: `>NC_000001.11\n${"A".repeat(span)}\n` };
    });
    const sequence = (flank) => fetch(`${url}/api/ncbi/sequence/rs150?flank=${flank}`);
    const first = await sequence(18);
    assert.equal(first.status, 200);
    const original = await first.json();
    assert.equal(original.seq.length, 37);
    assert.equal(original.placement.dbsnpLastUpdateBuildId, "157");
    assert.equal(original.placement.retrievedAtUtc, new Date().toISOString());
    assert.equal(upstream.mock.callCount(), 2);
    t.mock.timers.tick(11 * 60000);
    assert.deepEqual(await (await sequence(18)).json(), original);
    assert.equal(upstream.mock.callCount(), 2);
    assert.equal((await (await sequence(19)).json()).seq.length, 39);
    assert.equal(upstream.mock.callCount(), 3, "new flank reuses the validated placement only");
    t.mock.timers.tick(24 * 3600000);
    assert.equal((await sequence(18)).status, 200);
    assert.equal(upstream.mock.callCount(), 5, "expired placement and sequence are both reacquired");
  });

  await t.test("cached Ensembl records retain the release and times observed when retrieved", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 11 * 60000 });
    let sequenceAttempts = 0;
    let releases = [116, 115, 116, "wrong", -1];
    mockHttps(t, (target) => {
      if (target.pathname === "/info/data") return { body: JSON.stringify({ releases }) };
      if (target.pathname.startsWith("/variation/")) return { body: '{"name":"rs151","mappings":[]}' };
      return { body: ++sequenceAttempts === 1 ? '{"seq":"Z"}' : '{"seq":"AC"}' };
    });
    assert.deepEqual(await (await fetch(`${url}/api/ensembl/info/data`)).json(), { releases: [116, 115] });
    assert.equal((await fetch(`${url}/api/ensembl/info/data?callback=unsafe`)).status, 403);
    const endpoint = `${url}/api/ensembl/sequence/region/human/1:1..2:1`;
    assert.equal((await fetch(endpoint)).status, 502);
    const sequence = await (await fetch(endpoint)).json();
    assert.deepEqual(sequence, {
      seq: "AC",
      trakcutProvenance: {
        releases: [116, 115],
        retrievedAtUtc: new Date().toISOString(),
        releaseReportedAtUtc: new Date().toISOString(),
      },
    });
    t.mock.timers.tick(11 * 60000);
    releases = [117];
    const variant = await (await fetch(`${url}/api/ensembl/variation/human/rs151`)).json();
    assert.deepEqual(variant.trakcutProvenance.releases, [117]);
    assert.ok(variant.trakcutProvenance.retrievedAtUtc > sequence.trakcutProvenance.retrievedAtUtc);
    assert.deepEqual(await (await fetch(endpoint)).json(), sequence);
    assert.equal(sequenceAttempts, 2);
  });
});
