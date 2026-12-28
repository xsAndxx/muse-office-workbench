// 应用程序检查更新：electron-updater + GitHub Releases。
// 发布方式：推送 v* tag 触发 CI，electron-builder --publish always 把安装包与
// latest.yml 发到 GitHub Release；已安装的旧版启动后自动检查，也可手动检查。
// 开发模式（未打包）下 electron-updater 不可用，如实提示，不假装检查成功。
const { app } = require('electron');

let autoUpdater = null;
let getWindow = () => null;
let manualCheck = false; // 区分手动/自动：手动检查无新版也要给提示

function send(payload) {
  const win = getWindow();
  if (win && !win.isDestroyed()) win.webContents.send('update:event', payload);
}

function init(windowGetter) {
  getWindow = windowGetter;
  if (!app.isPackaged) return; // 开发模式不初始化，避免报错刷屏
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (e) {
    console.error('electron-updater 加载失败', e);
    return;
  }
  autoUpdater.autoDownload = false;        // 先提示老大，点了再下载
  autoUpdater.autoInstallOnAppQuit = true; // 下载完没立刻重启，退出时自动装

  autoUpdater.on('checking-for-update', () => send({ type: 'checking', manual: manualCheck }));
  autoUpdater.on('update-available', info => {
    manualCheck = false;
    send({ type: 'available', version: info.version, current: app.getVersion() });
  });
  autoUpdater.on('update-not-available', info => {
    const wasManual = manualCheck; manualCheck = false;
    send({ type: 'not-available', version: info.version, current: app.getVersion(), manual: wasManual });
  });
  autoUpdater.on('download-progress', p => {
    send({ type: 'progress', percent: Math.round(p.percent || 0) });
  });
  autoUpdater.on('update-downloaded', info => {
    send({ type: 'downloaded', version: info.version });
  });
  autoUpdater.on('error', err => {
    const wasManual = manualCheck; manualCheck = false;
    send({ type: 'error', text: String((err && err.message) || err), manual: wasManual });
  });

  // 启动后延迟几秒自动检查一次，不打扰首屏
  setTimeout(() => { check(false).catch(() => {}); }, 4000);
}

async function check(manual) {
  if (!app.isPackaged) {
    return { ok: false, dev: true, text: `开发模式（未打包）无法检查更新，当前版本 v${app.getVersion()}。打包安装后即可自动更新。` };
  }
  if (!autoUpdater) return { ok: false, text: '更新模块未初始化' };
  manualCheck = !!manual;
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (e) {
    manualCheck = false;
    return { ok: false, text: String((e && e.message) || e) };
  }
}

async function download() {
  if (!autoUpdater) return { ok: false, text: '更新模块未初始化' };
  try { await autoUpdater.downloadUpdate(); return { ok: true }; }
  catch (e) { return { ok: false, text: String((e && e.message) || e) }; }
}

function install() {
  if (!autoUpdater) return { ok: false, text: '更新模块未初始化' };
  autoUpdater.quitAndInstall();
  return { ok: true };
}

module.exports = { init, check, download, install };
