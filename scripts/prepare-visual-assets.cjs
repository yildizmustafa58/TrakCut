/* Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. */
"use strict";

// Build-time only. Requires sharp in the build environment (or NODE_PATH).
// No external font service is contacted by TrakCut at runtime.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");
const root = path.resolve(__dirname, "..");
const assets = path.join(root, "assets");
const fontDirectory = path.join(assets, "fonts");
const latinRange = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const extendedRange = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF";
const fonts = [
  { file: "roboto-latin.woff2", family: "Roboto", subset: "latin", url: "https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3yUBA.woff2" },
  { file: "roboto-latin-ext.woff2", family: "Roboto", subset: "latin-ext", url: "https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3KUBGEe.woff2" },
  { file: "roboto-mono-latin.woff2", family: "Roboto Mono", subset: "latin", url: "https://fonts.gstatic.com/s/robotomono/v31/L0x5DF4xlVMF-BfR8bXMIjhLq38.woff2" },
  { file: "roboto-mono-latin-ext.woff2", family: "Roboto Mono", subset: "latin-ext", url: "https://fonts.gstatic.com/s/robotomono/v31/L0x5DF4xlVMF-BfR8bXMIjhFq3-OXg.woff2" },
];

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Asset download failed (${response.status}): ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function main() {
  await fs.mkdir(fontDirectory, { recursive: true });
  const manifest = [];
  for (const font of fonts) {
    const data = await download(font.url);
    if (data.subarray(0, 4).toString("ascii") !== "wOF2") throw new Error(`Not a WOFF2 font: ${font.file}`);
    await fs.writeFile(path.join(fontDirectory, font.file), data);
    manifest.push({ ...font, style: "normal", weight: "400 700", unicodeRange: font.subset === "latin" ? latinRange : extendedRange, sha256: crypto.createHash("sha256").update(data).digest("hex"), bytes: data.length });
  }
  for (const [family, directory] of [["Roboto", "roboto"], ["RobotoMono", "robotomono"]]) {
    const license = await download(`https://raw.githubusercontent.com/google/fonts/main/ofl/${directory}/OFL.txt`);
    if (!license.toString("utf8").includes("SIL OPEN FONT LICENSE Version 1.1")) throw new Error("Unexpected font license");
    await fs.writeFile(path.join(fontDirectory, `OFL-${family}.txt`), license);
  }
  await fs.writeFile(path.join(fontDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  // Preserve every visible pixel, the alpha channel, and the source dimensions.
  await sharp(path.join(assets, "trackcut.png")).webp({ lossless: true, effort: 6 }).toFile(path.join(assets, "trakcut-logo.webp"));

  await sharp(path.join(assets, "trakcut-social.svg"))
    .png({ compressionLevel: 9, palette: false }).toFile(path.join(assets, "trakcut-social.png"));
  console.log("Prepared four self-hosted variable WOFF2 fonts, font licenses, lossless logo, and 1200 x 630 social preview.");
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
