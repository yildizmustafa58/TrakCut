const assert = require("node:assert/strict");
const test = require("node:test");
const { readHmacKey, authenticatePayload, verifyAuthentication } = require("../scripts/create-provenance.cjs");

test("provenance HMAC rejects changed records and a different key", () => {
  const key = readHmacKey(Buffer.alloc(32, 17).toString("base64"));
  const payload = { application: "TrakCut", version: "test", sourceTreeSha256: "test digest" };
  const record = { payload, authentication: authenticatePayload(payload, key) };
  assert.equal(verifyAuthentication(record, key), true);
  assert.equal(verifyAuthentication({ ...record, payload: { ...payload, version: "changed" } }, key), false);
  assert.equal(verifyAuthentication(record, Buffer.alloc(32, 18)), false);
  assert.equal(verifyAuthentication({ payload, authentication: null }, key), false);
  assert.equal(verifyAuthentication(null, key), false);
});

test("provenance does not silently accept a short HMAC key", () => {
  assert.equal(readHmacKey(""), null);
  assert.throws(() => readHmacKey(Buffer.alloc(16).toString("base64")), /at least 32 random bytes/);
});
