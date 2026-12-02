// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "..");

function readHmacKey(value) {
  if (!value) return null;
  const encoded = String(value).trim();
  const key = Buffer.from(encoded, "base64");
  if (key.length < 32 || key.toString("base64") !== encoded) {
    throw new Error("TRAKCUT_PROVENANCE_HMAC_KEY must be canonical base64 encoding at least 32 random bytes");
  }
  return key;
}

function authenticatePayload(payload, key) {
  if (!key) return null;
  return {
    algorithm: "HMAC-SHA256",
    encoding: "UTF-8 JSON.stringify(payload)",
    digest: crypto.createHmac("sha256", key).update(JSON.stringify(payload), "utf8").digest("hex"),
  };
}

function verifyAuthentication(record, key) {
  if (!key || !record?.payload || typeof record.payload !== "object" ||
      record.authentication?.algorithm !== "HMAC-SHA256" ||
      record.authentication?.encoding !== "UTF-8 JSON.stringify(payload)" ||
      !/^[a-f0-9]{64}$/i.test(String(record.authentication?.digest || ""))) return false;
  const actual = authenticatePayload(record.payload, key).digest;
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(record.authentication.digest, "hex"));
}

function digestFile(relativePath) {
  const bytes = fs.readFileSync(path.join(projectRoot, relativePath));
  return { path: relativePath.replace(/\\/g, "/"), bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
}

function assetFiles(directory, prefix = "assets") {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isSymbolicLink()) throw new Error("Source records do not follow asset symbolic links");
    const relativePath = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return assetFiles(path.join(directory, entry.name), relativePath);
    return entry.isFile() ? [relativePath] : [];
  });
}

function gitState() {
  const gitEnvironment = { ...process.env };
  delete gitEnvironment.TRAKCUT_PROVENANCE_HMAC_KEY;
  const options = { encoding: "utf8", windowsHide: true, env: gitEnvironment, stdio: ["ignore", "pipe", "ignore"] };
  try {
    const commit = execFileSync("git", ["-C", projectRoot, "rev-parse", "HEAD"], options).trim();
    const status = execFileSync("git", ["-C", projectRoot, "status", "--porcelain", "--untracked-files=normal"], options);
    return { commit, workingTreeDirty: Boolean(status.trim()) };
  } catch {
    return { commit: null, workingTreeDirty: null };
  }
}

function createRecord(requireInstaller) {
  const metadata = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  const sourcePaths = [
    "LICENSE", "README.md", "app.js", "server.js", "styles.css", "index.html",
    "electron/main.cjs", "CITATION.cff", "package.json", "package-lock.json", "scripts/create-provenance.cjs",
    ...assetFiles(path.join(projectRoot, "assets")),
  ].sort();
  const files = sourcePaths.map(digestFile);
  const installerPath = `release/TrakCut-Setup-${metadata.version}.exe`;
  const hasInstaller = fs.existsSync(path.join(projectRoot, installerPath));
  if (requireInstaller && !hasInstaller) throw new Error("Expected versioned Windows installer is missing");
  const artifactPattern = new RegExp(`^TrakCut-(?:Setup-|Test-)?${metadata.version.replaceAll(".", "\\.")}(?:[-.].*)?\\.(?:exe|dmg|AppImage|deb)$`);
  const releaseDirectory = path.join(projectRoot, "release");
  const artifacts = fs.existsSync(releaseDirectory)
    ? fs.readdirSync(releaseDirectory, { withFileTypes: true })
      .filter(entry => entry.isFile() && artifactPattern.test(entry.name))
      .map(entry => digestFile(`release/${entry.name}`)) : [];
  const payload = {
    schemaVersion: 1,
    application: "TrakCut",
    applicationId: metadata.build.appId,
    version: metadata.version,
    recordId: crypto.randomUUID(),
    generatedAt: new Date().toISOString(),
    git: gitState(),
    sourceTreeSha256: crypto.createHash("sha256").update(JSON.stringify(files)).digest("hex"),
    files,
    artifacts,
  };
  return { payload, authentication: authenticatePayload(payload, readHmacKey(process.env.TRAKCUT_PROVENANCE_HMAC_KEY)) };
}

function main(args) {
  if (args[0] === "--verify") {
    if (!args[1]) throw new Error("Provide a provenance JSON path after --verify");
    const record = JSON.parse(fs.readFileSync(path.resolve(args[1]), "utf8"));
    const key = readHmacKey(process.env.TRAKCUT_PROVENANCE_HMAC_KEY);
    if (!verifyAuthentication(record, key)) throw new Error("HMAC verification failed or no HMAC key was configured");
    console.log("HMAC matches this record. It is not an independent timestamp or a public-key signature.");
    return;
  }
  if (args.some((argument) => argument !== "--require-installer")) throw new Error("Unsupported provenance option");
  const record = createRecord(args.includes("--require-installer"));
  const outputDirectory = path.join(projectRoot, "release");
  fs.mkdirSync(outputDirectory, { recursive: true });
  const fileName = `TrakCut-Provenance-${record.payload.version}-${record.payload.recordId}.json`;
  const outputPath = path.join(outputDirectory, fileName);
  fs.writeFileSync(outputPath, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  console.log(`Created ${outputPath}`);
  console.log(record.authentication ? "HMAC included; keep the key private." : "Unsigned record; no independent timestamp has been obtained.");
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`Provenance failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { readHmacKey, authenticatePayload, verifyAuthentication };
