const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { X509Certificate } = require("node:crypto");
const test = require("node:test");

const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), "trakcut-security-"));
process.env.TRAKCUT_CACHE_DIR = cacheRoot;
process.env.TRAKCUT_REBASE_BASE_URL = "http://insecure.invalid/rebase/";
process.env.TRAKCUT_TRUSTED_CLIENT_IP_HEADER = "cf-connecting-ip";

fs.writeFileSync(
  path.join(cacheRoot, "rebase-enzymes.json"),
  JSON.stringify({ enzymes: [{ name: "UNTRUSTED", motif: "AAAA" }] }),
);

const {
  clientAddress,
  fetchText,
  getCached,
  isAllowedEnsemblRequest,
  isTrustedManifestUrl,
  isTrustedReleaseAssetUrl,
  isTrustedReleasePageUrl,
  isTrustedUpdateUrl,
  setCached,
  startServer,
  stopServer,
} = require("../server");

test("rate limiting only trusts the configured client IP with a Cloudflare edge marker", () => {
  const forgedHeaders = { "cf-connecting-ip": "198.51.100.23" };
  const request = { headers: forgedHeaders, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(clientAddress(request), "127.0.0.1");
  assert.equal(clientAddress({
    headers: { ...forgedHeaders, "cf-ray": "230b030023ae2822-SJC" },
    socket: request.socket,
  }), "198.51.100.23");
  assert.equal(clientAddress({
    headers: { "cf-connecting-ip": "not-an-ip", "cf-ray": "230b030023ae2822-SJC" },
    socket: request.socket,
  }), "127.0.0.1");
});

test("update URLs are restricted to the TrakCut repository and release assets", () => {
  assert.equal(isTrustedManifestUrl("https://raw.githubusercontent.com/yildizmustafa58/TrakCut/main/latest.json"), true);
  assert.equal(isTrustedManifestUrl("https://raw.githubusercontent.com/yildizmustafa58/TrakCut/dev/latest.json"), false);
  assert.equal(isTrustedManifestUrl("https://raw.githubusercontent.com/yildizmustafa58/TrakCut/main/release/latest.json"), false);
  assert.equal(isTrustedManifestUrl("https://raw.githubusercontent.com/attacker/TrakCut/main/latest.json"), false);
  assert.equal(isTrustedManifestUrl("https://raw.githubusercontent.com/yildizmustafa58/OtherRepo/main/latest.json"), false);
  assert.equal(isTrustedReleaseAssetUrl("https://github.com/yildizmustafa58/TrakCut/releases/download/v0.2.8/TrakCut-Setup-0.2.8.exe", "0.2.8"), true);
  assert.equal(isTrustedReleaseAssetUrl("https://github.com/yildizmustafa58/TrakCut/releases/download/v0.2.8/Other-App.exe", "0.2.8"), false);
  assert.equal(isTrustedReleaseAssetUrl("https://github.com/yildizmustafa58/TrakCut/releases/download/v0.2.7/TrakCut-Setup-0.2.8.exe", "0.2.8"), false);
  assert.equal(isTrustedReleaseAssetUrl("https://github.com/attacker/TrakCut/releases/download/v0.2.8/evil.exe", "0.2.8"), false);
  assert.equal(isTrustedReleaseAssetUrl("https://objects.githubusercontent.com/release-assets/file.exe", "0.2.8"), false);
  assert.equal(isTrustedReleasePageUrl("https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.2.8", "0.2.8"), true);
  assert.equal(isTrustedReleasePageUrl("https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.2.7", "0.2.8"), false);
  assert.equal(isTrustedUpdateUrl("https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.2.8"), true);
  assert.equal(isTrustedUpdateUrl("https://github.com/yildizmustafa58/TrakCut/releases/latest"), false);
});

test("Ensembl proxy restricts query types and bounds genomic regions", () => {
  assert.equal(isAllowedEnsemblRequest("/variation/human/rs243865", new URLSearchParams()), true);
  assert.equal(isAllowedEnsemblRequest("/sequence/region/human/1:100..1200:1", new URLSearchParams()), true);
  assert.equal(isAllowedEnsemblRequest("/overlap/region/human/1:100-200", new URLSearchParams("feature=regulatory")), true);
  assert.equal(isAllowedEnsemblRequest("/overlap/region/human/1:1-1000001", new URLSearchParams("feature=gene")), false);
  assert.equal(isAllowedEnsemblRequest("/overlap/region/human/1:1-100", new URLSearchParams("feature=gene&feature=transcript")), false);
  assert.equal(isAllowedEnsemblRequest("/lookup/id/ENSG00000141510", new URLSearchParams("expand=1")), false);
});

test("API cache evicts values above its byte budget", async () => {
  const cache = new Map();
  setCached(cache, "small", Promise.resolve({ sequence: "ACGT" }), 1000, 10, 32);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(getCached(cache, "small"));
  setCached(cache, "large", Promise.resolve({ sequence: "A".repeat(100) }), 1000, 10, 32);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(getCached(cache, "large"), undefined);
});

test("security controls reject plaintext upstreams and ignore legacy catalogs", async (t) => {
  const issuerCertificate = new X509Certificate(
    fs.readFileSync(path.join(__dirname, "..", "assets", "zerossl-ecc-dv-ssl-ca-2.pem"), "utf8"),
  );
  const trustedRoots = tls.getCACertificates("default").map((pem) => new X509Certificate(pem));
  assert.equal(issuerCertificate.fingerprint256, "BE:C8:4F:CE:0D:AA:42:3F:3B:3E:ED:38:EA:48:06:6C:C5:61:8F:52:44:AD:65:CD:9F:86:24:A8:13:FA:4C:3D");
  assert.ok(trustedRoots.some((root) => issuerCertificate.issuer === root.subject && issuerCertificate.verify(root.publicKey)));

  const service = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(async () => {
    await stopServer();
    fs.rmSync(cacheRoot, { recursive: true, force: true });
  });

  await assert.rejects(fetchText("http://127.0.0.1:1/plaintext"), /HTTPS/);
  assert.equal(isTrustedUpdateUrl("http://github.com/owner/app/releases"), false);
  assert.equal(isTrustedUpdateUrl("https://attacker.example/app.exe"), false);
  assert.equal(isTrustedUpdateUrl("https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.2.8"), true);

  const catalogResponse = await fetch(`${service.url}/api/rebase/enzymes`);
  assert.equal(catalogResponse.status, 200);
  assert.equal(catalogResponse.headers.get("strict-transport-security"), "max-age=31536000");
  const catalog = await catalogResponse.json();
  const bundledCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "assets", "rebase-enzymes.json"), "utf8"));
  assert.equal(catalog.source, "REBASE bundled snapshot");
  assert.equal(catalog.count, bundledCatalog.enzymes.length);
  assert.equal(catalog.enzymes.some((enzyme) => enzyme.name === "UNTRUSTED"), false);

  process.env.TRAKCUT_UPDATE_MANIFEST_URL = "http://127.0.0.1:1/latest.json";
  const updateResponse = await fetch(`${service.url}/api/app/update-check`);
  assert.equal(updateResponse.status, 400);
  process.env.TRAKCUT_UPDATE_MANIFEST_URL = "https://attacker.example/latest.json";
  const untrustedManifestResponse = await fetch(`${service.url}/api/app/update-check`);
  assert.equal(untrustedManifestResponse.status, 400);
  process.env.TRAKCUT_UPDATE_MANIFEST_URL = "https://raw.githubusercontent.com/attacker/TrakCut/main/latest.json";
  const wrongRepositoryResponse = await fetch(`${service.url}/api/app/update-check`);
  assert.equal(wrongRepositoryResponse.status, 400);
  delete process.env.TRAKCUT_UPDATE_MANIFEST_URL;

  const refreshResponses = [];
  for (let index = 0; index < 3; index += 1) {
    refreshResponses.push(await fetch(`${service.url}/api/rebase/refresh`));
  }
  assert.deepEqual(refreshResponses.map((response) => response.status), [200, 200, 429]);
  assert.ok(Number(refreshResponses[2].headers.get("retry-after")) > 0);

  const oversizedEnsemblRegionResponse = await fetch(`${service.url}/api/ensembl/overlap/region/human/1:1-1000001?feature=gene`);
  assert.equal(oversizedEnsemblRegionResponse.status, 403);

  let healthStatus = 0;
  for (let index = 0; index < 121; index += 1) {
    healthStatus = (await fetch(`${service.url}/api/health`)).status;
  }
  assert.equal(healthStatus, 429);
});
