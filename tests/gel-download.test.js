const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const start = source.indexOf("async function downloadGel(");
const end = source.indexOf("\n}", start);
assert.ok(start >= 0 && end > start);

function harness() {
  const log = { links: [], rendered: [], errors: [], messages: [], revoked: [] };
  let finishEncoding;
  let encodingStarted;
  const ready = new Promise((resolve) => { encodingStarted = resolve; });
  const canvas = { toBlob(callback, type) { assert.equal(type, "image/png"); finishEncoding = callback; encodingStarted(); } };
  const context = vm.createContext({
    currentState: { snp: { id: "rs243865" } },
    selectedDesign: { enzyme: "EnzymeA" },
    currentLanguage: "tr",
    document: {
      fonts: { ready: Promise.resolve() },
      querySelector: () => canvas,
      createElement: () => ({ click() { log.links.push(this); }, remove() {} }),
      body: { append() {} },
    },
    drawGel: () => log.rendered.push(context.selectedDesign?.enzyme),
    chooseFeaturedDesign: () => ({ enzyme: "Featured" }),
    URL: { createObjectURL: () => "blob:test", revokeObjectURL: (url) => log.revoked.push(url) },
    window: { setTimeout: (callback) => callback() },
    console: { error: (error) => log.errors.push(error) },
    t: (key) => key,
    setStatus: (...values) => log.messages.push(values),
  });
  vm.runInContext(source.slice(start, end + 2), context);
  return { context, log, ready, finish: (blob) => { assert.ok(finishEncoding); finishEncoding(blob); } };
}

test("PNG filename uses the enzyme and language captured at the actual drawing time", async () => {
  const h = harness();
  const work = h.context.downloadGel();
  await h.ready;
  h.context.selectedDesign = { enzyme: "EnzymeB" };
  h.context.currentLanguage = "en";
  h.finish({ type: "image/png" });
  await work;
  assert.deepEqual(h.log.rendered, ["EnzymeA"]);
  assert.equal(h.log.links[0].download, "TrakCut-rs243865-EnzymeA-tr.png");
  assert.deepEqual(h.log.revoked, ["blob:test"]);
});

test("an old export is not downloaded after the user starts another analysis", async () => {
  const h = harness();
  const work = h.context.downloadGel();
  await h.ready;
  h.context.currentState = null;
  h.finish({ type: "image/png" });
  await work;
  assert.equal(h.log.links.length, 0);
});

test("failed PNG encoding gives an explicit error without discarding scientific results", async () => {
  const h = harness();
  const state = h.context.currentState;
  const work = h.context.downloadGel();
  await h.ready;
  h.finish(null);
  await work;
  assert.equal(h.context.currentState, state);
  assert.equal(h.log.links.length, 0);
  assert.deepEqual(h.log.messages, [["gelDownloadFailed", "error"]]);
});
