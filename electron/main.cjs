// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
const path = require("path");
const { app, BrowserWindow, Menu, dialog, shell } = require("electron");

let mainWindow;
let serverInfo;
let applicationServer;
const allowedExternalHosts = new Set([
  "www.ncbi.nlm.nih.gov",
  "pubmed.ncbi.nlm.nih.gov",
  "rest.ensembl.org",
  "rebase.neb.com",
  "github.com",
  "raw.githubusercontent.com",
  "objects.githubusercontent.com",
  "doi.org",
  "zenodo.org",
  "trakcut.onrender.com",
]);

function isAllowedExternalUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "mailto:") {
      return true;
    }
    return parsed.protocol === "https:" && allowedExternalHosts.has(parsed.hostname);
  } catch {
    return false;
  }
}

function isInternalAppUrl(url) {
  try {
    return new URL(url).origin === new URL(serverInfo.url).origin;
  } catch {
    return false;
  }
}

async function createWindow() {
  if (!applicationServer) {
    process.env.TRAKCUT_CACHE_DIR = path.join(app.getPath("userData"), "cache");
    applicationServer = require("../server");
  }
  serverInfo = await applicationServer.startServer({
    host: "127.0.0.1",
    port: 0,
    desktopPlatform: process.platform,
  });

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    title: "TrakCut",
    icon: path.join(__dirname, "..", "assets", "trackcut.png"),
    backgroundColor: "#eef5f2",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isInternalAppUrl(url)) {
      return;
    }

    event.preventDefault();
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  await mainWindow.loadURL(`${serverInfo.url}/index.html?lang=en`);
  installApplicationMenu();
}

function installApplicationMenu() {
  const template = [
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "close" },
      ],
    },
    {
      label: "About",
      submenu: [
        {
          label: "TrakCut About / Update",
          click: () => openAboutPanel(),
        },
      ],
    },
  ];

  if (process.platform === "darwin") {
    template.unshift({
      label: "TrakCut",
      submenu: [
        { label: "About TrakCut", click: () => openAboutPanel() },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    });
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openAboutPanel() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.executeJavaScript(
    "window.dispatchEvent(new Event('trakcut-open-about'))",
    true,
  ).catch(() => undefined);
}

app.setName("TrakCut");
app.setAboutPanelOptions({
  applicationName: "TrakCut",
  applicationVersion: app.getVersion(),
  copyright: "© 2026 Mustafa Yildiz and Metin Budak. YıldızLab. MIT License.",
  authors: ["Mustafa Yildiz", "Metin Budak"],
  website: "https://trakcut.onrender.com/",
});

app.whenReady().then(createWindow).catch((error) => {
  dialog.showErrorBox("TrakCut baslatilamadi", error.message || String(error));
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch((error) => {
      dialog.showErrorBox("TrakCut baslatilamadi", error.message || String(error));
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", (event) => {
  if (!serverInfo) {
    return;
  }

  event.preventDefault();
  serverInfo = null;
  applicationServer.stopServer()
    .catch(() => undefined)
    .finally(() => {
      serverInfo = null;
      app.quit();
    });
});
