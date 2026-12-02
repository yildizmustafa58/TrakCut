// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { version } = require("../package.json");
const release = path.resolve(__dirname, "../release");
const pattern = new RegExp(`^TrakCut-(?:Setup-|Test-)?${version.replaceAll(".", "\\.")}(?:[-.].*)?\\.(?:exe|dmg|AppImage|deb)$`);
const files = fs.readdirSync(release, { withFileTypes: true })
  .filter(entry => entry.isFile() && pattern.test(entry.name)).map(entry => entry.name).sort();
if (!files.length) throw new Error(`No desktop packages for ${version} were found`);
(async () => {
  const lines = [];
  for (const name of files) {
    const hash = crypto.createHash("sha256");
    for await (const chunk of fs.createReadStream(path.join(release, name))) hash.update(chunk);
    lines.push(`${hash.digest("hex")}  ${name}`);
  }
  const file = path.join(release, `SHA256SUMS-${version}-${process.platform}-${process.arch}.txt`);
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`Created ${file} for ${files.length} package(s). Hashes verify file integrity, not publisher identity.`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
