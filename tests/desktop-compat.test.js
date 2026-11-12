const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

test("Electron sets its writable cache directory before loading the server", async () => {
  const events = new EventEmitter();
  const app = Object.assign(events, {
    getPath: () => path.join("user", "TrakCut"),
    getVersion: () => "0.2.13",
    setName() {},
    setAboutPanelOptions() {},
    whenReady: () => Promise.resolve(),
    quit() {},
  });
  const calls = {};
  const processMock = { platform: "darwin", env: {} };
  const server = {
    async startServer(options) {
      calls.start = options;
      return { url: "http://127.0.0.1:54321" };
    },
    async stopServer() {},
  };
  class Window {
    constructor() {
      this.webContents = {
        session: { setPermissionRequestHandler() {} },
        on() {},
        setWindowOpenHandler() {},
      };
    }
    async loadURL(url) { calls.url = url; }
    static getAllWindows() { return []; }
  }
  const electron = {
    app,
    BrowserWindow: Window,
    Menu: {
      buildFromTemplate(template) { calls.menu = template; return template; },
      setApplicationMenu() {},
    },
    dialog: { showErrorBox(_title, message) { throw new Error(message); } },
    shell: { openExternal() {} },
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "electron", "main.cjs"), "utf8");
  vm.runInNewContext(source, {
    process: processMock,
    URL,
    __dirname: path.join(__dirname, "..", "electron"),
    require(name) {
      if (name === "electron") return electron;
      if (name === "../server") {
        calls.cacheDirAtImport = processMock.env.TRAKCUT_CACHE_DIR;
        return server;
      }
      return require(name);
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.cacheDirAtImport, path.join("user", "TrakCut", "cache"));
  assert.equal(calls.start.host, "127.0.0.1");
  assert.equal(calls.start.port, 0);
  assert.equal(calls.start.desktopPlatform, "darwin");
  assert.equal(calls.url, "http://127.0.0.1:54321/index.html?lang=en");
  assert.ok(calls.menu[0].submenu.some((entry) => entry.role === "quit"));
});

test("Linux and macOS desktop instances do not offer the Windows update manifest", async (t) => {
  const { startServer, stopServer } = require("../server");
  const previousManifest = process.env.TRAKCUT_UPDATE_MANIFEST_URL;
  process.env.TRAKCUT_UPDATE_MANIFEST_URL = "http://127.0.0.1:1/latest.json";
  t.after(async () => {
    await stopServer();
    if (previousManifest === undefined) delete process.env.TRAKCUT_UPDATE_MANIFEST_URL;
    else process.env.TRAKCUT_UPDATE_MANIFEST_URL = previousManifest;
  });

  for (const platform of ["linux", "darwin", "win32", ""]) {
    const { url } = await startServer({ host: "127.0.0.1", port: 0, desktopPlatform: platform });
    const response = await fetch(`${url}/api/app/update-check`);
    assert.equal(response.status, platform === "linux" || platform === "darwin" ? 200 : 400);
    const result = await response.json();
    if (platform === "linux" || platform === "darwin") {
      assert.equal(result.configured, false);
      assert.equal(result.updateAvailable, false);
    }
    await stopServer();
  }
});
