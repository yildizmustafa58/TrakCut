const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const { startServer, stopServer } = require("../server");

function requestRaw(service, requestPath) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: "127.0.0.1",
      port: service.port,
      path: requestPath,
      method: "GET",
      headers: { Host: `127.0.0.1:${service.port}` },
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
      response.on("error", reject);
    });
    request.setTimeout(10000, () => request.destroy(new Error("Local HTTP test timed out")));
    request.on("error", reject);
    request.end();
  });
}

test("raw malicious paths are rejected without stopping the server", async (t) => {
  const service = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(stopServer);

  const attackPaths = [
    "/assets/../server.js",
    "/assets/%2e%2e/server.js",
    "/assets/..%2fpackage.json",
    "/assets/%2e%2e%2fREADME.md",
    "/assets/../electron/main.cjs",
    "/assets/%2e%2e/.git/config",
    "/assets/%2e%2e/.git/HEAD",
    "/assets/..\\server.js",
    "/assets/%2e%2e%5cpackage.json",
    "/assets/./rebase-enzymes.json",
    "/assets/%2e/rebase-enzymes.json",
    "/assets/%00.json",
    "/assets/foo%00bar.json",
    "/assets/%252e%252e%252fserver.js",
    "/assets/%zz",
    "/assets/%0d%0aREADME.md",
    "/assets/../../../server.js",
  ];

  for (const requestPath of attackPaths) {
    await t.test(requestPath, async () => {
      const response = await requestRaw(service, requestPath);
      assert.equal(response.status, 400);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.equal((await requestRaw(service, "/api/health")).status, 200);
    });
  }

  await t.test("normal public resources remain available", async () => {
    for (const requestPath of ["/", "/index.html", "/app.js", "/styles.css", "/assets/trackcut.png"]) {
      assert.equal((await requestRaw(service, requestPath)).status, 200, requestPath);
    }
    for (const requestPath of ["/server.js", "/package.json", "/README.md", "/.git/config", "/electron/main.cjs"]) {
      assert.equal((await requestRaw(service, requestPath)).status, 404, requestPath);
    }
  });
});
