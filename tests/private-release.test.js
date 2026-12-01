const assert = require("node:assert/strict");
const test = require("node:test");
const { validateSource, parseChecksums, expectedPackages } = require("../scripts/publish-private-release.cjs");

function fixture() {
  const name = "yildizmustafa58/TrakCut";
  return [
    { full_name: name, private: true },
    { repository: { full_name: name }, head_repository: { full_name: name }, head_branch: "main", event: "push", status: "completed", conclusion: "success", head_sha: "a".repeat(40) },
    { path: ".github/workflows/desktop-packages.yml" },
    Object.keys(expectedPackages("0.3.5")).map(name => ({ name, size_in_bytes: 100, expired: false })),
    { name: "trakcut", version: "0.3.5" },
  ];
}

test("release promotion requires a private repository and a successful trusted build", () => {
  assert.equal(validateSource(...fixture()), "0.3.5");
  for (const change of [
    args => { args[0].private = false; },
    args => { args[1].conclusion = "failure"; },
    args => { args[1].event = "pull_request"; },
    args => { args[1].head_repository.full_name = "outside/fork"; },
    args => { args[1].head_branch = "other"; },
    args => { args[2].path = ".github/workflows/ci.yml"; },
    args => { args[3][0].expired = true; },
    args => { args[3].pop(); },
    args => { args[3][0].name = "unexpected"; },
  ]) {
    const args = fixture();
    change(args);
    assert.throws(() => validateSource(...args));
  }
});

test("package verification accepts only flat filenames and complete SHA-256 values", () => {
  const hash = "b".repeat(64);
  assert.deepEqual(parseChecksums(`${hash}  TrakCut-test.exe\n`), [{ name: "TrakCut-test.exe", sha256: hash }]);
  for (const file of ["../secret", "dir/file.exe", "dir\\file.exe", "..", ".", "bad\x00file"]) {
    assert.throws(() => parseChecksums(`${hash}  ${file}\n`));
  }
  assert.throws(() => parseChecksums("invalid  file.exe\n"));
});
