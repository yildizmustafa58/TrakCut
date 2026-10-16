const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

process.env.TRAKCUT_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "trakcut-static-"));

const { startServer, stopServer } = require("../server");

// Raw requests: fetch() and browsers normalize "..", attackers do not.
function rawGet(port, requestPath) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: "127.0.0.1", port, path: requestPath, method: "GET" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, body }));
    });
    request.on("error", reject);
    request.end();
  });
}

test("static server never exposes files outside the public allowlist", async (t) => {
  const { port } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(() => stopServer());

  const attacks = [
    "/assets/../server.js",
    "/assets/%2e%2e/server.js",
    "/assets/..%2fserver.js",
    "/assets/%2E%2E%2Fpackage.json",
    "/assets/..%5cserver.js",
    "/assets/./../README.md",
    "/assets/%2e%2e/.git/config",
    "/assets/%2e%2e/electron/main.cjs",
    "/assets//../server.js",
    "/../package.json",
    "/server.js",
    "/package.json",
    "/.git/config",
  ];
  for (const attack of attacks) {
    const { status, body } = await rawGet(port, attack);
    assert.ok(status >= 400, `${attack} returned ${status}`);
    assert.ok(!body.includes("require(") && !body.includes("\"devDependencies\""), `${attack} leaked source`);
  }

  assert.equal((await rawGet(port, "/assets/rebase-enzymes.json")).status, 200);
  assert.equal((await rawGet(port, "/index.html")).status, 200);
});

test("malformed paths are rejected without crashing the server", async (t) => {
  const { port } = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(() => stopServer());

  for (const attack of ["/assets/%00.json", "/index.html%00.js", "/assets/a%00/../b", "/%E0%A4%A"]) {
    const { status } = await rawGet(port, attack);
    assert.ok(status >= 400 && status < 500, `${attack} returned ${status}`);
  }
  assert.equal((await rawGet(port, "/api/health")).status, 200, "server must still be alive");
});
