const { app, BrowserWindow, protocol, net, Menu } = require("electron");
const path = require("node:path"),
  { pathToFileURL } = require("node:url");
const WWW = path.join(__dirname, "www");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "game",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);
app.commandLine.appendSwitch("force_high_performance_gpu");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.whenReady().then(() => {
  protocol.handle("game", (req) => {
    const file = path.normalize(path.join(WWW, decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(WWW + path.sep)
      ? net.fetch(pathToFileURL(file).toString())
      : new Response("", { status: 403 });
  });
  Menu.setApplicationMenu(null);
  const w = new BrowserWindow({
    width: 1600,
    height: 900,
    backgroundColor: "#0c1216",
    title: "Almaty Drive",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("before-input-event", (e, i) => {
    if (i.type === "keyDown" && i.key === "F11") w.setFullScreen(!w.isFullScreen());
  });
  w.maximize();
  w.loadURL("game://app/index.html");
});
app.on("window-all-closed", () => app.quit());
