const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ashta", Object.freeze({
  getSystemSummary: () => ipcRenderer.invoke("system:summary"),
  open: key => ipcRenderer.invoke("app:open", key),
  copyInstruction: text => ipcRenderer.invoke("instruction:copy", text)
}));