const { app, BrowserWindow, ipcMain, shell, clipboard } = require("electron");
const path = require("node:path");
const os = require("node:os");
const { execFile } = require("node:child_process");

const LINKS = {
  smk: "https://ashta66.github.io/SMKcompanion/chat.html",
  twitch: "https://www.twitch.tv/yotoycarred",
  kick: "https://kick.com/yotoycarred",
  worker: "https://smk-kick-auth.ashta66.workers.dev",
  repo: "https://github.com/Ashta66/SMKcompanion",
  gaycha: "https://github.com/Ashta66/Gaycha-Club",
  terranova: "https://github.com/Ashta66/Terra-Nova",
  voyage: "https://github.com/Ashta66/voyagemadrid"
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 700,
    backgroundColor: "#070b14",
    title: "ASHTA UNIVERSE",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, "index.html"));
}

ipcMain.handle("system:summary", async () => {
  const base = {
    hostname: os.hostname(),
    platform: process.platform,
    release: os.release(),
    arch: os.arch(),
    cpus: os.cpus().length,
    totalMemory: os.totalmem(),
    freeMemory: os.freemem(),
    uptime: os.uptime()
  };
  if (process.platform !== "win32") return { ...base, drives: [], note: "Inventaire des disques disponible sur Windows." };
  const script = "Get-Volume | Where-Object { $_.DriveLetter } | Select-Object DriveLetter,FileSystemLabel,FileSystem,Size,SizeRemaining | ConvertTo-Json -Compress";
  const drives = await new Promise(resolve => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeout: 8000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error || !stdout.trim()) return resolve([]);
        try {
          const parsed = JSON.parse(stdout);
          resolve((Array.isArray(parsed) ? parsed : [parsed]).map(d => ({
            letter: String(d.DriveLetter || ""),
            label: String(d.FileSystemLabel || ""),
            filesystem: String(d.FileSystem || ""),
            size: Number(d.Size || 0),
            free: Number(d.SizeRemaining || 0)
          })));
        } catch { resolve([]); }
      });
  });
  return { ...base, drives };
});

ipcMain.handle("app:open", async (_event, key) => {
  const url = LINKS[key];
  if (!url) return { ok: false, error: "Destination non autorisée." };
  await shell.openExternal(url);
  return { ok: true };
});

ipcMain.handle("instruction:copy", async (_event, value) => {
  if (typeof value !== "string" || value.trim().length < 1 || value.length > 20000) {
    return { ok: false, error: "Instruction vide ou trop longue." };
  }
  clipboard.writeText(value);
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });