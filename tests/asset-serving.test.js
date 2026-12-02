/* Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { startServer, stopServer } = require("../server");
const root = path.join(__dirname, "..");

function requestBytes(service, requestPath) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: "127.0.0.1",
      port: service.port,
      path: requestPath,
      headers: { Host: `127.0.0.1:${service.port}`, "Accept-Encoding": "identity" },
      method: "GET",
    }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.setTimeout(10000, () => request.destroy(new Error("Local asset test timed out")));
    request.on("error", reject);
    request.end();
  });
}

function assertCachedAsset(response, file, mimeType) {
  assert.equal(response.status, 200, file);
  assert.equal(response.headers["content-type"], mimeType, file);
  assert.equal(response.headers["x-content-type-options"], "nosniff", file);
  assert.match(response.headers["cache-control"], /^public, max-age=[1-9]\d*$/, file);
  assert.equal(response.headers["cross-origin-resource-policy"], "same-origin", file);
  assert(response.body.equals(fs.readFileSync(path.join(root, file))), `${file}: exact binary bytes`);
}

test("self-hosted presentation assets are served correctly without weakening source isolation", async t => {
  const service = await startServer({ host: "127.0.0.1", port: 0 });
  t.after(stopServer);

  await t.test("all four WOFF2 fonts have the correct MIME type and exact binary body", async () => {
    for (const name of ["roboto-latin", "roboto-latin-ext", "roboto-mono-latin", "roboto-mono-latin-ext"]) {
      const file = `assets/fonts/${name}.woff2`;
      const response = await requestBytes(service, `/${file}`);
      assertCachedAsset(response, file, "font/woff2");
      assert.equal(response.body.subarray(0, 4).toString("ascii"), "wOF2");
    }
  });

  await t.test("lossless WebP logo has the correct MIME type and exact binary body", async () => {
    const file = "assets/trakcut-logo.webp";
    const response = await requestBytes(service, `/${file}`);
    assertCachedAsset(response, file, "image/webp");
    assert.equal(response.body.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(response.body.subarray(8, 12).toString("ascii"), "WEBP");
  });

  await t.test("social preview and standalone favicon are available and cacheable", async () => {
    assertCachedAsset(await requestBytes(service, "/assets/trakcut-social.png"), "assets/trakcut-social.png", "image/png");
    assertCachedAsset(await requestBytes(service, "/assets/favicon.svg"), "assets/favicon.svg", "image/svg+xml; charset=utf-8");
  });

  await t.test("HTML is small, references local assets, and retains same-origin font CSP", async () => {
    const response = await requestBytes(service, "/index.html");
    assert.equal(response.status, 200);
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["cross-origin-opener-policy"], "same-origin");
    assert.equal(response.headers["cache-control"], "no-store");
    assert.match(response.headers["content-security-policy"], /(?:^|;\s*)font-src 'self'(?:;|$)/);
    assert(response.body.length < 25000, `HTML is ${response.body.length} bytes`);
    const html = response.body.toString("utf8");
    assert.doesNotMatch(html, /data:image\/[^;]+;base64,/i);
    assert.doesNotMatch(html, /fonts\.(?:googleapis|gstatic)\.com/i);
    assert.match(html, /class="brand-logo" src="assets\/trakcut-logo\.webp"/);
    assert.match(html, /href="assets\/favicon\.svg"/);
    assert.match(html, /property="og:image"\s+content="https:\/\/trakcut\.onrender\.com\/assets\/trakcut-social\.png\?v=\d+"/);
    assert.doesNotMatch(html, /silent mutation scanning|mismatch primer design|primer score|myildiz@live\.com/i);
  });

  await t.test("server, Electron, package, and Git source routes remain private", async () => {
    for (const requestPath of ["/server.js", "/package.json", "/package-lock.json", "/README.md", "/.git/config", "/.git/HEAD", "/electron/main.cjs", "/scripts/prepare-visual-assets.cjs"]) {
      const response = await requestBytes(service, requestPath);
      assert.equal(response.status, 404, requestPath);
      assert.equal(response.headers["cache-control"], "no-store", requestPath);
      assert.equal(response.body.toString("utf8"), "Not found", requestPath);
    }
    for (const requestPath of ["/assets/../server.js", "/assets/%2e%2e/.git/config", "/assets/fonts/..%2f..%2fpackage.json", "/assets/%00.woff2"]) {
      const response = await requestBytes(service, requestPath);
      assert.equal(response.status, 400, requestPath);
      assert.equal(response.headers["cache-control"], "no-store", requestPath);
    }
    assert.equal((await requestBytes(service, "/api/health")).status, 200);
  });
});
