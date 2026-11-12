const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

test("validation always serves the bundled catalog even when a refreshed cache exists", async (t) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "trakcut-pinned-"));
  t.after(() => fs.rmSync(cacheDir, { recursive: true, force: true }));
  process.env.TRAKCUT_CACHE_DIR = cacheDir;
  process.env.TRAKCUT_REBASE_PINNED = "1";
  fs.writeFileSync(path.join(cacheDir, "rebase-enzymes.json"), JSON.stringify({
    sourceUrl: "https://rebase.neb.com/rebase/emboss_e.txt",
    transport: "https",
    savedAt: "2026-11-12T00:00:00Z",
    enzymes: [{ name: "CachedI", motif: "GAATTC" }],
  }));
  const bundled = require("../assets/rebase-enzymes.json");
  const { startServer, stopServer } = require("../server");
  const { url } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(stopServer);
  const remote = t.mock.method(https, "get", () => assert.fail("pinned mode should not fetch REBASE"));

  const info = await (await fetch(`${url}/api/app/info`)).json();
  assert.equal(info.rebasePinned, true);
  assert.equal(JSON.stringify(info).includes("trakcut@trakya.edu.tr"), false);
  const result = await fetch(`${url}/api/rebase/enzymes`);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const catalog = await result.json();
  assert.equal(catalog.pinned, true);
  assert.equal(catalog.refreshedAt, bundled.savedAt);
  assert.equal(catalog.count, bundled.enzymes.length);
  assert.equal(catalog.schemaVersion, 2);
  assert.deepEqual(catalog.cleavageSource, bundled.cleavageSource);
  assert.equal(catalog.sha256, createHash("sha256").update(JSON.stringify(bundled.enzymes)).digest("hex"));
  assert.deepEqual(catalog.enzymes, bundled.enzymes);

  const refresh = await fetch(`${url}/api/rebase/refresh`, {
    method: "POST", headers: { "X-TrakCut-Refresh": "1", Origin: url },
  });
  assert.equal(refresh.status, 409);
  assert.equal((await refresh.json()).code, "REBASE_PINNED");
  assert.equal(remote.mock.callCount(), 0);
});
