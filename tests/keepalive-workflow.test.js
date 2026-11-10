const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const workflowsRoot = path.join(__dirname, "..", ".github", "workflows");
const keepalive = fs.readFileSync(path.join(workflowsRoot, "render-keepalive.yml"), "utf8");
const ci = fs.readFileSync(path.join(workflowsRoot, "ci.yml"), "utf8");

function curlCommand(workflow) {
  const lines = workflow.split(/\r?\n/);
  let lineIndex = lines.findIndex((line) => /^\s*curl\s/.test(line));
  assert.ok(lineIndex >= 0, "the keep-alive must invoke curl directly");
  let command = lines[lineIndex].trim();
  while (command.endsWith("\\")) {
    lineIndex += 1;
    assert.ok(lineIndex < lines.length, "curl line continuation must have a following line");
    command = `${command.slice(0, -1).trimEnd()} ${lines[lineIndex].trim()}`;
  }
  return command;
}

function numericOption(command, option) {
  const escapedOption = option.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [...command.matchAll(new RegExp(`(?:^|\\s)${escapedOption}\\s+(\\d+)(?=\\s|$)`, "g"))];
  assert.equal(matches.length, 1, `${option} must have exactly one unambiguous value`);
  return Number(matches[0][1]);
}

test("Render health checks tolerate slow cold starts with a bounded retry budget", () => {
  const command = curlCommand(keepalive);
  assert.equal(numericOption(command, "--connect-timeout"), 30);
  assert.equal(numericOption(command, "--max-time"), 120);
  assert.equal(numericOption(command, "--retry"), 6);
  assert.equal(numericOption(command, "--retry-delay"), 20);
  assert.equal(numericOption(command, "--retry-max-time"), 300);
  for (const option of ["--fail", "--silent", "--show-error", "--retry-all-errors"]) {
    assert.match(command, new RegExp(`(?:^|\\s)${option}(?=\\s|$)`));
  }
});

test("the keep-alive job leaves room for an in-progress transfer beyond the retry window", () => {
  const command = curlCommand(keepalive);
  const jobTimeout = keepalive.match(/^\s{4}timeout-minutes:\s*(\d+)\s*$/m);
  assert.ok(jobTimeout, "set an explicit job timeout rather than the six-hour default");
  const timeoutSeconds = Number(jobTimeout[1]) * 60;
  // curl checks --retry-max-time before a new retry; it does not abort an
  // attempt already in flight, which can still consume --max-time seconds.
  const transferBudget = numericOption(command, "--retry-max-time") + numericOption(command, "--max-time");
  assert.ok(timeoutSeconds >= transferBudget + 30, "leave headroom for the final request and job setup");
  assert.ok(timeoutSeconds <= 600, "a helper ping must not run unboundedly");
});

test("only the production HTTPS health endpoint can be requested", () => {
  const command = curlCommand(keepalive);
  const guard = keepalive.match(/case\s+"\$TRAKCUT_RENDER_URL"\s+in\s+([\s\S]*?)\besac\b/);
  assert.ok(guard, "validate the configurable URL before sending any request");
  assert.match(guard[1], /^\s*https:\/\/trakcut\.onrender\.com\|https:\/\/trakcut\.onrender\.com\/\)\s*;;/);
  assert.match(guard[1], /\*\)[\s\S]*?\bexit\s+1\b/);
  assert.ok(keepalive.indexOf(guard[0]) < keepalive.search(/^\s*curl\s/m));
  assert.ok(command.endsWith('"${TRAKCUT_RENDER_URL%/}/api/health"'));
  assert.doesNotMatch(command, /(?:^|\s)(?:--insecure|-k|--location|-L)(?=\s|$)/);
});

test("scheduled and manual runs are preserved and a missing target skips the ping", () => {
  assert.match(keepalive, /^\s{2}schedule:\s*$/m);
  assert.match(keepalive, /^\s*-\s*cron:\s*"3,13,23,33,43,53 \* \* \* \*"\s*$/m);
  assert.match(keepalive, /^\s{2}workflow_dispatch:\s*$/m);
  assert.match(keepalive, /if:\s*\$\{\{\s*vars\.TRAKCUT_RENDER_URL\s*!=\s*''\s*\}\}/);
});

test("an exhausted health check remains a visible failure without token permissions", () => {
  assert.doesNotMatch(keepalive, /^\s*continue-on-error:\s*(?:true|\$\{\{)/m);
  assert.doesNotMatch(curlCommand(keepalive), /\|\|\s*(?:true|:)|;\s*exit\s+0/);
  assert.match(keepalive, /^permissions: \{\}\s*$/m);
});

test("both workflows use a known Ubuntu runner and CI still tests push and pull requests", () => {
  for (const workflow of [keepalive, ci]) {
    assert.match(workflow, /^\s*runs-on:\s*ubuntu-24\.04\s*$/m);
    assert.doesNotMatch(workflow, /^\s*runs-on:\s*ubuntu-latest\s*$/m);
  }
  assert.match(ci, /^\s{2}push:\s*$/m);
  assert.match(ci, /^\s{2}pull_request:\s*$/m);
  assert.match(ci, /^\s*uses:\s*actions\/checkout@[a-f0-9]{40}\s+# v7\.\d+\.\d+\s*$/m);
  assert.match(ci, /^\s*uses:\s*actions\/setup-node@[a-f0-9]{40}\s+# v7\.\d+\.\d+\s*$/m);
  assert.match(ci, /^\s*persist-credentials: false\s*$/m);
  assert.match(ci, /^\s*node-version:\s*["']?24["']?\s*$/m);
  assert.match(ci, /^\s*run:\s*npm ci --ignore-scripts\s*$/m);
  assert.match(ci, /^\s*run:\s*npm test\s*$/m);
});
