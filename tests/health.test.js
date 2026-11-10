const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const packageMetadata = require("../package.json");
const { startServer, stopServer } = require("../server");

function requestHealth(service, method) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: "127.0.0.1",
      port: service.port,
      path: "/api/health",
      method,
      headers: { Host: `127.0.0.1:${service.port}`, "Accept-Encoding": "identity" },
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks),
      }));
      response.on("error", reject);
    });
    request.setTimeout(10000, () => request.destroy(new Error("Local health test timed out")));
    request.on("error", reject);
    request.end();
  });
}

test("the public health endpoint supports GET and free-monitor HEAD requests", async (t) => {
  const service = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(stopServer);
  const expectedBody = Buffer.from(JSON.stringify({ ok: true, version: packageMetadata.version }));

  await t.test("GET returns an uncached JSON liveness response and the package version", async () => {
    const response = await requestHealth(service, "GET");
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body.toString("utf8")), { ok: true, version: packageMetadata.version });
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(Number(response.headers["content-length"]), expectedBody.length);
    assert.equal(response.headers["x-content-type-options"], "nosniff");
  });

  await t.test("HEAD returns 200 with no body while preserving GET representation and security headers", async () => {
    const getResponse = await requestHealth(service, "GET");
    const headResponse = await requestHealth(service, "HEAD");
    assert.equal(headResponse.status, 200);
    assert.equal(headResponse.body.length, 0);
    for (const header of [
      "content-type",
      "content-length",
      "cache-control",
      "x-content-type-options",
      "referrer-policy",
      "x-frame-options",
      "cross-origin-opener-policy",
      "cross-origin-resource-policy",
      "strict-transport-security",
      "permissions-policy",
    ]) {
      assert.ok(getResponse.headers[header], `${header} must be present on GET`);
      assert.equal(headResponse.headers[header], getResponse.headers[header], header);
    }
    assert.equal(Number(headResponse.headers["content-length"]), expectedBody.length);
  });
});
