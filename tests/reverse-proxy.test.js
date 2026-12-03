const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

// Each probe gets a fresh process so startup-only configuration cannot leak
// into the existing Cloudflare/security tests or another configuration case.
const worker = String.raw`
  const http = require("node:http");
  const input = JSON.parse(process.argv[1]);
  const logs = [];
  const warnings = [];
  console.log = (...parts) => logs.push(parts.join(" "));
  console.warn = (...parts) => warnings.push(parts.join(" "));
  const api = require("./server.js");

  function request(port, spec) {
    return new Promise((resolve, reject) => {
      const outgoing = http.request({
        hostname: "127.0.0.1", port, path: spec.path || "/api/health",
        method: spec.method || "GET",
        headers: { Host: spec.host || "127.0.0.1:" + port, ...spec.headers },
      }, incoming => {
        incoming.setEncoding("utf8");
        let body = "";
        incoming.on("data", chunk => { body += chunk; });
        incoming.on("end", () => resolve({ status: incoming.statusCode, headers: incoming.headers, body }));
        incoming.on("error", reject);
      });
      outgoing.setTimeout(5000, () => outgoing.destroy(new Error("Local proxy probe timed out")));
      outgoing.on("error", reject);
      outgoing.end();
    });
  }

  (async () => {
    const service = await api.startServer({ host: "127.0.0.1", port: 0 });
    try {
      const result = {
        hosts: (input.hosts || []).map(host => api.isAllowedHostHeader(host, 4173)),
        origins: (input.origins || []).map(headers => api.requestOrigin({ headers })),
        clients: (input.clients || []).map(spec => api.clientAddress({
          headers: spec.headers || {}, socket: { remoteAddress: spec.peer },
        })),
        responses: [], logs, warnings,
      };
      result.normalizedClients = result.clients.map(api.normalizeRateLimitAddress);
      for (const spec of input.requests || []) result.responses.push(await request(service.port, spec));
      if (input.rateLimit) {
        const { host, first, sameGroup, differentGroup } = input.rateLimit;
        const call = ip => request(service.port, { host, headers: { "X-Forwarded-For": "192.0.2.99, " + ip } });
        result.initialRateStatuses = [];
        for (let index = 0; index < 120; index++) result.initialRateStatuses.push((await call(first)).status);
        result.sameGroupRateStatus = (await call(sameGroup)).status;
        result.differentGroupRateStatus = (await call(differentGroup)).status;
      }
      process.stdout.write(JSON.stringify(result));
    } finally {
      await api.stopServer();
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
`;

function probe(overrides = {}, input = {}) {
  const env = { ...process.env };
  for (const key of [
    "TRAKCUT_PUBLIC_HOSTS", "TRAKCUT_TRUST_PROXY", "TRAKCUT_TRUSTED_CLIENT_IP_HEADER",
    "RENDER_EXTERNAL_HOSTNAME", "TRAKCUT_PUBLIC_CONTACT", "TRAKCUT_SECURITY_EXPIRES",
  ]) delete env[key];
  Object.assign(env, {
    TRAKCUT_REBASE_PINNED: "1",
    TRAKCUT_PUBLIC_CONTACT: "security@lab.example",
    TRAKCUT_SECURITY_EXPIRES: new Date(Date.now() + 30 * 86400000).toISOString().replace(".000Z", "Z").replace(/\.\d{3}Z$/, "Z"),
  }, overrides);
  const child = spawnSync(process.execPath, ["-e", worker, JSON.stringify(input)], {
    cwd: path.join(__dirname, ".."), env, encoding: "utf8", timeout: 15000,
    maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

test("public-host and proxy options are off by default without extra startup output", () => {
  const result = probe({}, {
    hosts: ["127.0.0.1:4173", "localhost:4173", "trakcut.onrender.com", "new.lab.example", "localhost:4174", "trakcut.onrender.com:443"],
    origins: [{ host: "trakcut.onrender.com" }, { host: "localhost:4173" }, { host: "127.0.0.1:4173" }],
    clients: [{ peer: "127.0.0.1", headers: { "x-forwarded-for": "198.51.100.8" } }],
    requests: [{}, { host: "new.lab.example" }, { host: "trakcut.onrender.com" }],
  });
  assert.deepEqual(result.hosts, [true, true, true, false, false, false]);
  assert.deepEqual(result.origins, ["https://trakcut.onrender.com", "http://localhost:4173", "http://127.0.0.1:4173"]);
  assert.deepEqual(result.clients, ["127.0.0.1"]);
  assert.deepEqual(result.logs, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.responses.map(response => response.status), [200, 421, 200]);
  assert.equal(result.responses[0].body, '{"ok":true,"version":"0.3.5"}');
  assert.equal(result.responses[2].body, result.responses[0].body);
  assert.equal(result.responses[1].body, "Misdirected request");
});

test("configured bare hosts work while explicit ports, unknown hosts and URL syntax fail", () => {
  const result = probe({ TRAKCUT_PUBLIC_HOSTS: " New.Lab.Example, ,second.lab.example,NEW.LAB.EXAMPLE," }, {
    hosts: ["new.lab.example", "NEW.LAB.EXAMPLE", "second.lab.example", "new.lab.example:443", "new.lab.example:80", "unknown.lab.example", "new.lab.example/", "new.lab.example@unknown.lab.example", "%6eew.lab.example"],
    requests: [
      { host: "new.lab.example" }, { host: "second.lab.example" },
      { host: "new.lab.example:443" }, { host: "new.lab.example:80" }, { host: "unknown.lab.example" },
      { host: "new.lab.example", path: "/api/app/info" }, { host: "new.lab.example", path: "/index.html" },
    ],
  });
  assert.deepEqual(result.hosts, [true, true, true, false, false, false, false, false, false]);
  assert.deepEqual(result.responses.map(response => response.status), [200, 200, 421, 421, 421, 200, 200]);
  const info = JSON.parse(result.responses[5].body);
  assert.equal(info.version, "0.3.5");
  assert.equal(info.rebasePinned, true);
  assert.match(result.responses[6].headers["content-security-policy"], /(?:^|;\s*)connect-src 'self'(?:;|$)/);
  assert.equal(result.logs.length, 1);
  assert.equal(result.logs[0], "[TrakCut] Public hosts: trakcut.onrender.com, new.lab.example, second.lab.example; loopback proxy trust: off.");
  assert.deepEqual(result.warnings, []);
});

test("invalid configured hosts are ignored with warnings that cannot disclose raw credentials", () => {
  const invalid = [
    "port.lab.example:443", "defaultport.lab.example:80", "path.lab.example/path",
    "https://user:do-not-log-this@scheme.lab.example", "*.wildcard.lab.example",
    "under_score.lab.example", "-bad.lab.example", "bad-.lab.example", "empty..lab.example",
    "trailing.lab.example.", "white space.lab.example", "injected.lab.example\nFake-Header: value",
    `${"a".repeat(64)}.lab.example`, `${"a.".repeat(126)}aa`, "localhost", "127.0.0.1", "[::1]", "::1",
  ];
  const result = probe({ TRAKCUT_PUBLIC_HOSTS: ["valid.lab.example", " ", ...invalid].join(",") }, {
    hosts: ["valid.lab.example", ...invalid, "port.lab.example", "scheme.lab.example", "wildcard.lab.example"],
    requests: [{ host: "port.lab.example" }, { host: "valid.lab.example" }],
  });
  assert.deepEqual(result.hosts, [true, ...Array(invalid.length + 3).fill(false)]);
  assert.deepEqual(result.responses.map(response => response.status), [421, 200]);
  assert.equal(result.warnings.length, invalid.length);
  assert(result.warnings.every(warning => warning.includes("Ignoring invalid TRAKCUT_PUBLIC_HOSTS entry")));
  assert(!result.warnings.join("\n").includes("do-not-log-this"));
  assert(!result.logs.join("\n").includes("do-not-log-this"));
  assert.equal(result.logs[0], "[TrakCut] Public hosts: trakcut.onrender.com, valid.lab.example; loopback proxy trust: off.");
});

test("requestOrigin uses HTTPS for configured hosts and never trusts a supplied scheme", () => {
  const result = probe({ TRAKCUT_PUBLIC_HOSTS: "new.lab.example" }, {
    origins: [
      { host: "new.lab.example", "x-forwarded-proto": "http" },
      { host: "NEW.LAB.EXAMPLE", "x-forwarded-proto": "http" },
      { host: "trakcut.onrender.com", "x-forwarded-proto": "http" },
      { host: "localhost:4173", "x-forwarded-proto": "https" },
      { host: "127.0.0.1:4173", "x-forwarded-proto": "https" },
    ],
  });
  assert.deepEqual(result.origins, [
    "https://new.lab.example", "https://new.lab.example", "https://trakcut.onrender.com",
    "http://localhost:4173", "http://127.0.0.1:4173",
  ]);
});

test("new-host security.txt has a matching HTTPS Canonical and refresh keeps its same-origin guard", () => {
  const result = probe({ TRAKCUT_PUBLIC_HOSTS: "new.lab.example,second.lab.example" }, {
    requests: [
      { host: "new.lab.example", path: "/.well-known/security.txt" },
      { host: "second.lab.example", path: "/.well-known/security.txt" },
      { host: "trakcut.onrender.com", path: "/.well-known/security.txt" },
      { path: "/.well-known/security.txt" },
      { host: "new.lab.example", path: "/api/rebase/refresh", method: "POST", headers: { "X-TrakCut-Refresh": "1", Origin: "https://new.lab.example", "Sec-Fetch-Site": "same-origin" } },
      { host: "new.lab.example", path: "/api/rebase/refresh", method: "POST", headers: { "X-TrakCut-Refresh": "1", Origin: "http://new.lab.example", "Sec-Fetch-Site": "same-origin" } },
    ],
  });
  for (const [index, host] of ["new.lab.example", "second.lab.example", "trakcut.onrender.com"].entries()) {
    assert.equal(result.responses[index].status, 200);
    assert(result.responses[index].body.endsWith(`Canonical: https://${host}/.well-known/security.txt\r\n`));
  }
  assert.equal(result.responses[3].status, 200);
  assert(!result.responses[3].body.includes("Canonical:"));
  assert.equal(result.responses[4].status, 409);
  assert.equal(JSON.parse(result.responses[4].body).code, "REBASE_PINNED");
  assert.equal(result.responses[5].status, 403);
});

test("loopback proxy trust uses only the right-most validated forwarded IP for all three loopback peers", () => {
  const result = probe({ TRAKCUT_TRUST_PROXY: "loopback" }, {
    clients: ["127.0.0.1", "::1", "::ffff:127.0.0.1"].map(peer => ({
      peer, headers: { "x-forwarded-for": "203.0.113.99, not-an-ip, 198.51.100.7 " },
    })),
  });
  assert.deepEqual(result.clients, ["198.51.100.7", "198.51.100.7", "198.51.100.7"]);
  assert.equal(result.logs[0], "[TrakCut] Public hosts: trakcut.onrender.com; loopback proxy trust: on.");
});

test("non-loopback peers cannot influence the client identity with X-Forwarded-For", () => {
  const peers = ["198.51.100.4", "::ffff:198.51.100.4", "2001:db8::4"];
  const result = probe({ TRAKCUT_TRUST_PROXY: "loopback" }, {
    clients: peers.map(peer => ({ peer, headers: { "x-forwarded-for": "203.0.113.99, 192.0.2.4" } })),
  });
  assert.deepEqual(result.clients, peers);
});

test("a missing or invalid last forwarded entry falls back to the socket instead of a spoofed earlier entry", () => {
  const values = [undefined, "", "198.51.100.7,", "198.51.100.7, invalid", "198.51.100.7:443", "[2001:db8::1]", ["198.51.100.7"], 42];
  const result = probe({ TRAKCUT_TRUST_PROXY: "loopback" }, {
    clients: values.map(value => ({ peer: "127.0.0.1", headers: { "x-forwarded-for": value } })),
  });
  assert.deepEqual(result.clients, values.map(() => "127.0.0.1"));
});

test("X-Forwarded-For is ignored when proxy trust is unset or an unsupported option", () => {
  const input = { clients: [{ peer: "127.0.0.1", headers: { "x-forwarded-for": "198.51.100.7" } }] };
  assert.deepEqual(probe({}, input).clients, ["127.0.0.1"]);
  assert.deepEqual(probe({ TRAKCUT_TRUST_PROXY: "true" }, input).clients, ["127.0.0.1"]);
});

test("forwarded IPv6 clients retain /64 grouping and mapped IPv4 identities", () => {
  const result = probe({ TRAKCUT_TRUST_PROXY: "loopback" }, {
    clients: ["2001:db8:abcd:12::1", "2001:0db8:abcd:0012:ffff::abcd", "2001:db8:abcd:13::1", "::ffff:192.0.2.9"].map(ip => ({ peer: "127.0.0.1", headers: { "x-forwarded-for": ip } })),
  });
  assert.equal(result.normalizedClients[0], result.normalizedClients[1]);
  assert.notEqual(result.normalizedClients[0], result.normalizedClients[2]);
  assert.equal(result.normalizedClients[3], "ipv4:192.0.2.9");
});

test("Cloudflare stays unchanged by default and local proxy identity takes precedence only when opted in", () => {
  const clients = [
    { peer: "127.0.0.1", headers: { "cf-ray": "230b030023ae2822-SJC", "cf-connecting-ip": "198.51.100.23", "x-forwarded-for": "192.0.2.8" } },
    { peer: "127.0.0.1", headers: { "cf-ray": "230b030023ae2822-SJC", "cf-connecting-ip": "198.51.100.23", "x-forwarded-for": "invalid" } },
    { peer: "203.0.113.7", headers: { "cf-ray": "230b030023ae2822-SJC", "cf-connecting-ip": "198.51.100.23", "x-forwarded-for": "192.0.2.8" } },
  ];
  assert.deepEqual(probe({ TRAKCUT_TRUSTED_CLIENT_IP_HEADER: "cf-connecting-ip" }, { clients }).clients,
    ["198.51.100.23", "198.51.100.23", "198.51.100.23"]);
  assert.deepEqual(probe({ TRAKCUT_TRUSTED_CLIENT_IP_HEADER: "cf-connecting-ip", TRAKCUT_TRUST_PROXY: "loopback" }, { clients }).clients,
    ["192.0.2.8", "127.0.0.1", "198.51.100.23"]);
});

test("the live rate limiter uses the forwarded IPv6 /64 rather than merging all local proxy requests", () => {
  const result = probe({ TRAKCUT_PUBLIC_HOSTS: "new.lab.example", TRAKCUT_TRUST_PROXY: "loopback" }, {
    rateLimit: { host: "new.lab.example", first: "2001:db8:abcd:12::1", sameGroup: "2001:db8:abcd:12::2", differentGroup: "2001:db8:abcd:13::1" },
  });
  assert.deepEqual(result.initialRateStatuses, Array(120).fill(200));
  assert.equal(result.sameGroupRateStatus, 429);
  assert.equal(result.differentGroupRateStatus, 200);
});
