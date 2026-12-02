/* Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. */
"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assets = path.join(__dirname, "..", "assets");
const fonts = path.join(assets, "fonts");

test("self-hosted variable fonts have valid WOFF2 headers and match their recorded hashes", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(fonts, "manifest.json"), "utf8"));
  assert.equal(manifest.length, 4);
  assert.deepEqual(new Set(manifest.map(record => record.family)), new Set(["Roboto", "Roboto Mono"]));
  for (const record of manifest) {
    const data = fs.readFileSync(path.join(fonts, record.file));
    assert.equal(data.subarray(0, 4).toString("ascii"), "wOF2", record.file);
    assert.equal(data.readUInt32BE(8), data.length, record.file);
    assert.equal(data.length, record.bytes, record.file);
    assert.equal(crypto.createHash("sha256").update(data).digest("hex"), record.sha256, record.file);
    assert.equal(record.weight, "400 700");
    assert.equal(record.style, "normal");
    assert.equal(new URL(record.url).hostname, "fonts.gstatic.com");
  }
});

test("each font family includes Latin and Latin Extended coverage for Turkish glyphs", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(fonts, "manifest.json"), "utf8"));
  for (const family of ["Roboto", "Roboto Mono"]) {
    const familyFonts = manifest.filter(record => record.family === family);
    assert.deepEqual(new Set(familyFonts.map(record => record.subset)), new Set(["latin", "latin-ext"]));
    const ranges = familyFonts.flatMap(record => record.unicodeRange.split(/,\s*/)).map(range => {
      const [start, end = start] = range.replace("U+", "").split("-");
      return [parseInt(start, 16), parseInt(end, 16)];
    });
    for (const glyph of "ÇĞİÖŞÜçğıöşü") {
      const codepoint = glyph.codePointAt(0);
      assert(ranges.some(([start, end]) => codepoint >= start && codepoint <= end), `${family}: ${glyph}`);
    }
  }
});

test("font licenses preserve the upstream copyright and SIL OFL terms", () => {
  for (const [file, name] of [["OFL-Roboto.txt", "The Roboto Project Authors"], ["OFL-RobotoMono.txt", "The Roboto Mono Project Authors"]]) {
    const license = fs.readFileSync(path.join(fonts, file), "utf8");
    assert(license.includes(name));
    assert(license.includes("SIL OPEN FONT LICENSE Version 1.1"));
    assert(license.includes("PERMISSION & CONDITIONS"));
    assert(license.includes("TERMINATION"));
    assert(license.includes("DISCLAIMER"));
  }
});

test("lossless logo retains original dimensions and is smaller than the PNG", () => {
  const original = fs.readFileSync(path.join(assets, "trackcut.png"));
  const webp = fs.readFileSync(path.join(assets, "trakcut-logo.webp"));
  assert.equal(webp.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(webp.subarray(8, 12).toString("ascii"), "WEBP");
  assert.equal(webp.subarray(12, 16).toString("ascii"), "VP8L");
  assert.equal(webp[20], 0x2f);
  const dimensions = webp.readUInt32LE(21);
  assert.equal((dimensions & 0x3fff) + 1, original.readUInt32BE(16));
  assert.equal(((dimensions >>> 14) & 0x3fff) + 1, original.readUInt32BE(20));
  assert.equal((dimensions >>> 28) & 1, 1, "alpha channel retained");
  assert(webp.length < original.length);
});

test("sharing image is a genuine 1200 by 630 PNG", () => {
  const image = fs.readFileSync(path.join(assets, "trakcut-social.png"));
  assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});

test("DNA favicon is a small standalone vector without active or remote content", () => {
  const icon = fs.readFileSync(path.join(assets, "favicon.svg"), "utf8");
  assert.match(icon, /viewBox="0 0 64 64"/);
  assert.match(icon, /<path/);
  assert.doesNotMatch(icon, /<script|<image|<foreignObject|\bon\w+\s*=|href\s*=/i);
  assert(icon.length < 2000);
});
