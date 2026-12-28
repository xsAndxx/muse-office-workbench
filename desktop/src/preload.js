const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('office', {
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: cfg => ipcRenderer.invoke('config:save', cfg),
  setSecret: (key, value) => ipcRenderer.invoke('secret:set', key, value),
  dispatch: (employeeId, task) => ipcRenderer.invoke('dispatch', employeeId, task),
  verifyEmployee: emp => ipcRenderer.invoke('employee:verify', emp),
  testMcp: cfg => ipcRenderer.invoke('mcp:test', cfg)
});
