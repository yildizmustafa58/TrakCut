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

fs.writeFileSync(
  path.join(cacheRoot, "rebase-enzymes.json"),
  JSON.stringify({ enzymes: [{ name: "UNTRUSTED", motif: "AAAA" }] }),
);

const { fetchText, isTrustedUpdateUrl, startServer, stopServer } = require("../server");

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
  assert.equal(isTrustedUpdateUrl("https://github.com/owner/app/releases"), true);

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
  delete process.env.TRAKCUT_UPDATE_MANIFEST_URL;

  const refreshResponses = [];
  for (let index = 0; index < 3; index += 1) {
    refreshResponses.push(await fetch(`${service.url}/api/rebase/refresh`));
  }
  assert.deepEqual(refreshResponses.map((response) => response.status), [200, 200, 429]);
  assert.ok(Number(refreshResponses[2].headers.get("retry-after")) > 0);

  let healthStatus = 0;
  for (let index = 0; index < 121; index += 1) {
    healthStatus = (await fetch(`${service.url}/api/health`)).status;
  }
  assert.equal(healthStatus, 429);
});
