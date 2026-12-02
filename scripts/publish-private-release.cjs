// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync, spawnSync } = require("node:child_process");

const repository = "yildizmustafa58/TrakCut";
const artifactNames = ["TrakCut-linux-x64", "TrakCut-mac-arm64-test", "TrakCut-mac-x64-test", "TrakCut-windows-x64-test"];

function validateSource(repo, run, workflow, artifacts, metadata) {
  if (repo.full_name !== repository || repo.private !== true) {
    throw new Error("Publishing is permitted only in the private yildizmustafa58/TrakCut repository");
  }
  if (run.repository?.full_name !== repository || run.head_repository?.full_name !== repository ||
      run.head_branch !== "main" || !["push", "workflow_dispatch"].includes(run.event) ||
      run.status !== "completed" || run.conclusion !== "success" || !/^[a-f0-9]{40}$/.test(run.head_sha || "")) {
    throw new Error("The source must be a successful completed main-branch run from this repository");
  }
  if (workflow.path !== ".github/workflows/desktop-packages.yml") {
    throw new Error("The source run was not produced by the desktop packages workflow");
  }
  const actual = artifacts.map(item => item.name).sort();
  if (JSON.stringify(actual) !== JSON.stringify([...artifactNames].sort()) ||
      artifacts.some(item => item.expired || !Number.isSafeInteger(item.size_in_bytes) || item.size_in_bytes <= 0)) {
    throw new Error("Four complete, unexpired platform artifacts are required");
  }
  if (metadata.name !== "trakcut" || !/^\d+\.\d+\.\d+$/.test(metadata.version || "")) {
    throw new Error("The source commit must contain valid TrakCut version metadata");
  }
  return metadata.version;
}

async function digestFile(file) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function parseChecksums(text) {
  return text.trim().split(/\r?\n/).map(line => {
    const match = /^([a-f0-9]{64}) {2}([^\\/\x00-\x1f]+)$/.exec(line);
    if (!match || match[2] === "." || match[2] === "..") throw new Error("Invalid package checksum line");
    return { sha256: match[1], name: match[2] };
  });
}

function expectedPackages(version) {
  return {
    "TrakCut-linux-x64": [`TrakCut-${version}-linux-x86_64.AppImage`, `TrakCut-${version}-linux-amd64.deb`],
    "TrakCut-mac-arm64-test": [`TrakCut-${version}-mac-arm64.dmg`],
    "TrakCut-mac-x64-test": [`TrakCut-${version}-mac-x64.dmg`],
    "TrakCut-windows-x64-test": [`TrakCut-${version}-windows-x64.exe`],
  };
}

function gh(args, options = {}) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], ...options });
}

function api(endpoint) {
  return JSON.parse(gh(["api", endpoint]));
}

function optionalApi(endpoint) {
  const result = spawnSync("gh", ["api", endpoint], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (result.status === 0) return JSON.parse(result.stdout);
  if (result.stderr.includes("HTTP 404")) return null;
  throw new Error("GitHub metadata could not be read");
}

function assertPrivate() {
  const repo = api(`repos/${repository}`);
  if (repo.full_name !== repository || repo.private !== true) throw new Error("Repository must remain private");
  return repo;
}

async function main() {
  if (process.env.GITHUB_REPOSITORY !== repository || process.env.GITHUB_REF !== "refs/heads/main" ||
      process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" || !process.env.GH_TOKEN) {
    throw new Error("Use the manually dispatched private-release workflow on main");
  }
  const runId = process.env.SOURCE_RUN_ID || "";
  if (!/^\d{1,20}$/.test(runId)) throw new Error("A numeric source run ID is required");
  const repo = assertPrivate();
  const run = api(`repos/${repository}/actions/runs/${runId}`);
  const workflow = api(`repos/${repository}/actions/workflows/${run.workflow_id}`);
  const artifactResponse = api(`repos/${repository}/actions/runs/${runId}/artifacts?per_page=100`);
  if (artifactResponse.total_count !== 4) throw new Error("Exactly four source artifacts are required");
  const contents = api(`repos/${repository}/contents/package.json?ref=${run.head_sha}`);
  const metadata = JSON.parse(Buffer.from(contents.content, "base64").toString("utf8"));
  const version = validateSource(repo, run, workflow, artifactResponse.artifacts, metadata);
  const tag = `v${version}`;
  const existingTag = optionalApi(`repos/${repository}/git/ref/tags/${tag}`);
  if (existingTag && (existingTag.object.type !== "commit" || existingTag.object.sha !== run.head_sha)) {
    throw new Error("Existing release tag refers to a different source commit; it will not be moved");
  }
  const existingRelease = optionalApi(`repos/${repository}/releases/tags/${tag}`) ||
    api(`repos/${repository}/releases?per_page=100`).find(item => item.tag_name === tag);
  if (existingRelease && existingRelease.target_commitish !== run.head_sha) {
    throw new Error("Existing release has a different source target; it will not be replaced");
  }

  const work = path.resolve("release", `private-release-${runId}`);
  const downloads = path.join(work, "downloads");
  const output = path.join(work, "assets");
  fs.mkdirSync(output, { recursive: true });
  console.log(`Verified private source ${runId} at ${run.head_sha}. Downloading four platform artifacts.`);
  gh(["run", "download", runId, "--repo", repository, "--dir", downloads]);

  const packages = expectedPackages(version);
  const prepared = new Map();
  async function collect(source) {
    const name = path.basename(source);
    if (!fs.lstatSync(source).isFile()) throw new Error("Release assets must be regular files");
    // Windows checkouts may use CRLF; shared guides are distributed as UTF-8/LF.
    const guide = name.endsWith(".md") ? fs.readFileSync(source, "utf8").replace(/\r\n/g, "\n") : null;
    const sha256 = guide === null ? await digestFile(source) : crypto.createHash("sha256").update(guide, "utf8").digest("hex");
    if (prepared.has(name)) {
      if (prepared.get(name).sha256 !== sha256) throw new Error(`Conflicting asset ${name}`);
      return;
    }
    const destination = path.join(output, name);
    if (guide === null) fs.copyFileSync(source, destination);
    else fs.writeFileSync(destination, guide, "utf8");
    prepared.set(name, { name, sha256, size: fs.statSync(destination).size });
  }

  for (const artifact of artifactNames) {
    const directory = path.join(downloads, artifact);
    const entries = fs.readdirSync(directory);
    if (entries.some(name => !fs.lstatSync(path.join(directory, name)).isFile())) {
      throw new Error("Unexpected directory or symbolic link in platform artifact");
    }
    const checksumFiles = entries.filter(name => /^SHA256SUMS-.*\.txt$/.test(name));
    const provenanceFiles = entries.filter(name => /^TrakCut-Provenance-.*\.json$/.test(name));
    if (checksumFiles.length !== 1 || provenanceFiles.length !== 1) throw new Error("Missing or ambiguous package verification files");
    const checksums = parseChecksums(fs.readFileSync(path.join(directory, checksumFiles[0]), "utf8"));
    if (JSON.stringify(checksums.map(item => item.name).sort()) !== JSON.stringify([...packages[artifact]].sort())) {
      throw new Error(`Unexpected package set in ${artifact}: ${checksums.map(item => item.name).join(", ")}`);
    }
    const provenance = JSON.parse(fs.readFileSync(path.join(directory, provenanceFiles[0]), "utf8"));
    if (provenance.payload?.version !== version || provenance.payload?.git?.commit !== run.head_sha ||
        provenance.payload?.git?.workingTreeDirty !== false) throw new Error("Package provenance does not match the successful source commit");
    for (const item of checksums) {
      const file = path.join(directory, item.name);
      const digest = await digestFile(file);
      const recorded = provenance.payload.artifacts.find(entry => entry.path === `release/${item.name}`);
      if (digest !== item.sha256 || recorded?.sha256 !== digest || recorded.bytes !== fs.statSync(file).size) {
        throw new Error(`Package integrity verification failed for ${item.name}`);
      }
      await collect(file);
    }
    for (const name of [checksumFiles[0], provenanceFiles[0], "README.md", "WINDOWS.md", "MACOS.md", "LINUX.md"]) {
      await collect(path.join(directory, name));
    }
  }

  console.log("Five installers and their source provenance passed SHA-256 verification.");
  const sums = [...prepared.values()].sort((a, b) => a.name.localeCompare(b.name))
    .map(item => `${item.sha256}  ${item.name}`).join("\n");
  const sumsPath = path.join(work, "SHA256SUMS.txt");
  fs.writeFileSync(sumsPath, `${sums}\n`);
  await collect(sumsPath);
  const notes = `TrakCut ${version} — private pilot desktop packages\n\n` +
    `Windows x64 EXE; Linux x64 AppImage and DEB; macOS Apple Silicon and Intel DMGs.\n\n` +
    `Installation: download the matching installer and WINDOWS.md, MACOS.md or LINUX.md. ` +
    `README.md contains shared installation and build information. Verify the downloaded file against SHA256SUMS.txt.\n\n` +
    `Windows packages have no publisher certificate. Mac packages are ad hoc signed and are not Apple-notarized. ` +
    `These are pilot packages, not signed production installers.\n\n` +
    `Source commit: ${run.head_sha}\nSource build: ${run.html_url}\n` +
    `All four platform build jobs passed. This does not substitute for graphical installation testing on end-user devices.\n\n` +
    `This release is in a private repository and requires authorized repository access. ` +
    `Release assets do not use the Actions artifact expiration period. Repository visibility has not been changed. ` +
    `Making the repository public in the future would also expose its published release files.\n\n` +
    `Citation DOI 10.5281/zenodo.24710925 identifies the separate frozen 0.3.4 archive, not this ${version} distribution. ` +
    `TrakCut source code is released under the MIT License; third-party materials retain their own terms.\n`;
  const notesFile = path.join(work, "release-notes.txt");
  fs.writeFileSync(notesFile, notes);
  assertPrivate();
  let release = existingRelease;
  if (!existingRelease) {
    const payloadFile = path.join(work, "create-draft.json");
    fs.writeFileSync(payloadFile, JSON.stringify({ tag_name: tag, target_commitish: run.head_sha,
      name: `TrakCut ${version} — Private pilot`, body: notes, draft: true, prerelease: true, make_latest: "false" }));
    release = JSON.parse(gh(["api", "--method", "POST", `repos/${repository}/releases`, "--input", payloadFile]));
  }
  const releaseEndpoint = `repos/${repository}/releases/${release.id}`;
  release = api(releaseEndpoint);
  const remoteAssets = new Map(release.assets.map(item => [item.name, item]));
  const unexpected = release.assets.filter(item => !prepared.has(item.name));
  if (unexpected.length) throw new Error("Existing release includes unexpected assets; no files will be deleted");
  for (const item of prepared.values()) {
    const remote = remoteAssets.get(item.name);
    if (remote) {
      if (remote.size !== item.size || remote.digest !== `sha256:${item.sha256}`) throw new Error("Existing asset differs; it will not be overwritten");
      continue;
    }
    if (!release.draft) throw new Error("Published release is incomplete; it will not be modified");
    gh(["release", "upload", tag, path.join(output, item.name), "--repo", repository]);
    console.log(`Uploaded ${item.name}`);
  }
  release = api(releaseEndpoint);
  if (release.assets.length !== prepared.size || release.assets.some(item => item.state !== "uploaded" ||
      item.digest !== `sha256:${prepared.get(item.name)?.sha256}` || item.size !== prepared.get(item.name)?.size)) {
    throw new Error("Uploaded release assets did not verify; draft is left unpublished");
  }
  assertPrivate();
  if (release.draft) gh(["release", "edit", tag, "--repo", repository, "--draft=false", "--prerelease", "--latest=false"]);
  release = api(releaseEndpoint);
  if (release.draft || !release.prerelease) throw new Error("Private pilot release was not published correctly");
  const publishedTag = api(`repos/${repository}/git/ref/tags/${tag}`);
  if (publishedTag.object.sha !== run.head_sha) throw new Error("Published tag does not match the source build");
  assertPrivate();
  console.log(`Verified private prerelease ${release.html_url}: ${release.assets.length} assets, source ${run.head_sha}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `## Private release ready\n\n[TrakCut ${version}](${release.html_url})\n\n` +
      `${release.assets.length} release assets verified with SHA-256. Repository is private.\n\n` +
      `Source build: [${runId}](${run.html_url})\n`);
  }
}

if (require.main === module) main().catch(error => {
  // Avoid dumping child-process output: the Actions token must remain server-side.
  const detail = error.stderr ? String(error.stderr).trim().split("\n").slice(0, 2).join(" ") : error.message.split("\n")[0];
  console.error(`Private release failed: ${detail.replaceAll(process.env.GH_TOKEN || "__unset_token__", "[redacted]").slice(0, 1200)}`);
  process.exitCode = 1;
});
module.exports = { validateSource, parseChecksums, expectedPackages };
