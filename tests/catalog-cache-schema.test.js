const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

test("a legacy cache without opposite-strand coordinates is never reused", async (t) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "trakcut-legacy-catalog-"));
  process.env.TRAKCUT_CACHE_DIR = cacheDir;
  delete process.env.TRAKCUT_REBASE_PINNED;
  fs.writeFileSync(path.join(cacheDir, "rebase-enzymes.json"), JSON.stringify({
    transport: "https", sourceUrl: "https://rebase.neb.com/rebase/emboss_e.txt",
    enzymes: [{ name: "Legacy", motif: "GAATTC", cut: 1, cuts: 2 }],
  }));
  const { startServer, stopServer } = require("../server");
  const { url } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(async () => { await stopServer(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
  const catalog = await (await fetch(`${url}/api/rebase/enzymes`)).json();
  assert.equal(catalog.source, "REBASE bundled snapshot");
  assert.equal(catalog.schemaVersion, 2);
  assert.equal(catalog.count, 722);
  assert.equal(catalog.cleavageSource.release, "611");
  assert.deepEqual(catalog.enzymes.find((enzyme) => enzyme.name === "EcoRI").cutPairs, [[1, 5]]);
  assert.equal(catalog.enzymes.some((enzyme) => enzyme.name === "Legacy"), false);
});
