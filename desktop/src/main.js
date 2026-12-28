const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const store = require('./store');
const agents = require('./agents');
const mcp = require('./mcp');
const updater = require('./updater');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080, height: 780, minWidth: 760, minHeight: 560,
    title: '管理工作台',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  updater.init(() => mainWindow); // 启动后自动检查 GitHub Releases 更新
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.handle('config:load', () => {
  const cfg = store.loadConfig();
  cfg.employees = cfg.employees.map(e => ({ ...e, hasSecret: store.hasSecret('emp:' + e.id) }));
  return cfg;
});
ipcMain.handle('config:save', (_e, cfg) => store.saveConfig(cfg));
ipcMain.handle('secret:set', (_e, key, value) => { store.setSecret(key, value); return true; });

ipcMain.handle('dispatch', async (_e, employeeId, task) => {
  const cfg = store.loadConfig();
  const emp = cfg.employees.find(e => e.id === employeeId);
  if (!emp) return { ok: false, text: '员工不存在' };
  return agents.dispatch(emp, task);
});

// 添加员工授权核验：按通道真实验证，成功才标记 configured 上岗。
ipcMain.handle('employee:verify', async (_e, emp) => {
  if (emp.channel === 'local-cli') {
    const cmd = String(emp.command || '').split(/\s+/)[0];
    const r = await agents.runCli(cmd, ['--version'], '', 15000);
    return r.ok ? { ok: true, text: r.text.split('\n')[0] } : { ok: false, text: `本地命令不可用：${r.text}` };
  }
  if (emp.channel === 'api') {
    const token = store.getSecret('emp:' + emp.id);
    if (!token) return { ok: false, text: '请先填写令牌' };
    try {
      const res = await fetch(emp.baseUrl.replace(/\/$/, '') + '/api/v4/user', { headers: { Authorization: 'Bearer ' + token } });
      return res.ok ? { ok: true, text: 'API 授权成功' } : { ok: false, text: `API 返回 ${res.status}` };
    } catch (err) { return { ok: false, text: err.message }; }
  }
  if (emp.channel === 'muse') return { ok: false, text: 'Muse 本体暂无公开桌面 API 通道，预留配置位，暂不能上岗验证。' };
  return { ok: false, text: '该通道请先在 MCP 设置里添加并测试 server。' };
});

ipcMain.handle('mcp:test', async (_e, cfg) => {
  try { return await mcp.testServer(cfg); }
  catch (err) { return { ok: false, text: err.message }; }
});

// 检查更新：手动检查 / 下载 / 重启安装；进度经 update:event 推给界面。
ipcMain.handle('update:check', () => updater.check(true));
ipcMain.handle('update:download', () => updater.download());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('app:version', () => app.getVersion());
