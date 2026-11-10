const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const zlib = require("node:zlib");
const { X509Certificate } = require("node:crypto");
const test = require("node:test");
const packageMetadata = require("../package.json");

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
  getCompressedStaticBody,
  getCached,
  isAllowedHostHeader,
  isAllowedEnsemblRequest,
  normalizeRateLimitAddress,
  releaseRemoteRequest,
  sendApiError,
  isTrustedManifestUrl,
  isTrustedReleaseAssetUrl,
  isTrustedReleasePageUrl,
  isTrustedUpdateUrl,
  setCached,
  startServer,
  stopServer,
  tryAcquireRemoteRequest,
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

test("IPv6 rate-limit identities are grouped by /64 without merging distinct /64s", () => {
  assert.equal(
    normalizeRateLimitAddress("2001:db8:abcd:12::1"),
    normalizeRateLimitAddress("2001:0db8:abcd:0012:ffff::abcd"),
  );
  assert.notEqual(
    normalizeRateLimitAddress("2001:db8:abcd:12::1"),
    normalizeRateLimitAddress("2001:db8:abcd:13::1"),
  );
  assert.equal(normalizeRateLimitAddress("::ffff:192.0.2.9"), "ipv4:192.0.2.9");
});

test("remote requests are capped per client independently of the global cap", () => {
  const client = normalizeRateLimitAddress("203.0.113.42");
  const otherClient = normalizeRateLimitAddress("203.0.113.43");
  assert.deepEqual(Array.from({ length: 4 }, () => tryAcquireRemoteRequest(client)), [true, true, true, true]);
  assert.equal(tryAcquireRemoteRequest(client), false);
  assert.equal(tryAcquireRemoteRequest(otherClient), true);
  for (let index = 0; index < 4; index += 1) releaseRemoteRequest(client);
  releaseRemoteRequest(otherClient);
  assert.equal(tryAcquireRemoteRequest(client), true);
  releaseRemoteRequest(client);
});

test("host allowlist accepts only the local listener and production Render hostname", () => {
  assert.equal(isAllowedHostHeader("127.0.0.1:4173", 4173), true);
  assert.equal(isAllowedHostHeader("localhost:4173", 4173), true);
  assert.equal(isAllowedHostHeader("trakcut.onrender.com", 4173), true);
  assert.equal(isAllowedHostHeader("evil.example", 4173), false);
  assert.equal(isAllowedHostHeader("localhost:4174", 4173), false);
  assert.equal(isAllowedHostHeader("trakcut.onrender.com:443", 4173), false);
  assert.equal(isAllowedHostHeader("evil.example@localhost:4173", 4173), false);
});

test("static gzip output is reused until the source body changes", () => {
  const source = Buffer.from("TrakCut static response ".repeat(100), "utf8");
  const compressed = getCompressedStaticBody(source, "/security-test");
  assert.strictEqual(getCompressedStaticBody(source, "/security-test"), compressed);
  assert.equal(zlib.gunzipSync(compressed).equals(source), true);
  const changed = getCompressedStaticBody(Buffer.from("updated static body"), "/security-test");
  assert.notStrictEqual(changed, compressed);
});

test("Windows installer builds fail closed unless code signing is configured", () => {
  assert.equal(packageMetadata.build.forceCodeSigning, true);
});

test("API errors disclose a generic message while retaining server diagnostics", () => {
  const originalConsoleError = console.error;
  let logged = "";
  let responseBody = "";
  let responseStatus = 0;
  console.error = (message) => { logged = String(message); };
  try {
    sendApiError(
      { method: "GET", headers: {} },
      {
        writeHead(status) { responseStatus = status; },
        end(body) { responseBody = String(body); },
        destroy() {},
        headersSent: false,
      },
      502,
      new Error("secret upstream host details"),
      "security test",
      "Uzak veri isteği başarısız oldu.",
    );
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(responseStatus, 502);
  assert.equal(responseBody.includes("secret upstream host details"), false);
  assert.match(responseBody, /Uzak veri isteği başarısız oldu/);
  assert.match(logged, /secret upstream host details/);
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

  const rejectedHostStatus = await new Promise((resolve, reject) => {
    const target = new URL(`${service.url}/api/health`);
    const request = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: "GET",
      headers: { Host: "evil.example" },
    }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
    });
    request.on("error", reject);
    request.end();
  });
  assert.equal(rejectedHostStatus, 421);
  const acceptedHostResponse = await fetch(`${service.url}/api/health`, {
    headers: { Host: `127.0.0.1:${service.port}` },
  });
  assert.equal(acceptedHostResponse.status, 200);
  const traversalResponse = await new Promise((resolve, reject) => {
    const target = new URL(service.url);
    const request = http.request({
      hostname: target.hostname,
      port: target.port,
      path: "/assets/../server.js",
      method: "GET",
      headers: { Host: `127.0.0.1:${service.port}` },
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, body }));
    });
    request.on("error", reject);
    request.end();
  });
  assert.equal(traversalResponse.status, 400);
  assert.equal(traversalResponse.body.includes("createServer"), false);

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

  const refreshUrl = `${service.url}/api/rebase/refresh`;
  const getRefresh = await fetch(refreshUrl);
  assert.equal(getRefresh.status, 405);
  assert.equal(getRefresh.headers.get("allow"), "POST");
  assert.equal((await fetch(refreshUrl, { method: "POST" })).status, 403);
  const sendRefresh = (address) => fetch(refreshUrl, {
    method: "POST",
    headers: {
      "X-TrakCut-Refresh": "1", Origin: service.url, "Sec-Fetch-Site": "same-origin",
      "CF-Ray": "230b030023ae2822-SJC", "CF-Connecting-IP": address,
    },
  });
  const firstRefresh = await sendRefresh("198.51.100.1");
  assert.equal(firstRefresh.status, 503, "insecure upstream is refused");
  assert.equal((await firstRefresh.json()).reason, "unavailable");
  const otherClientRefresh = await sendRefresh("198.51.100.2");
  assert.equal(otherClientRefresh.status, 429, "the failed attempt starts the same shared cooldown");
  assert.equal((await otherClientRefresh.json()).code, "REBASE_COOLDOWN");
  assert.ok(Number(otherClientRefresh.headers.get("retry-after")) > 0);

  const oversizedEnsemblRegionResponse = await fetch(`${service.url}/api/ensembl/overlap/region/human/1:1-1000001?feature=gene`);
  assert.equal(oversizedEnsemblRegionResponse.status, 403);

  let healthStatus = 0;
  for (let index = 0; index < 121; index += 1) {
    healthStatus = (await fetch(`${service.url}/api/health`)).status;
  }
  assert.equal(healthStatus, 429);
});
