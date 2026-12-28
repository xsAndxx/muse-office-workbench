// 本地配置存储：普通配置存 JSON，密钥用 Electron safeStorage 加密后单独存。
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const dir = () => app.getPath('userData');
const cfgFile = () => path.join(dir(), 'config.json');
const secFile = () => path.join(dir(), 'secrets.json');

const DEFAULTS = {
  employees: [
    { id: 'muse', name: 'Muse', type: 'AI 总调度', status: '待命', quota: '未知', channel: 'muse', configured: false },
    { id: 'codex', name: 'Codex', type: 'AI 编程工具', status: '待命', quota: '未知', channel: 'local-cli', command: 'codex', configured: true },
    { id: 'antigravity', name: 'Antigravity', type: 'AI 编程工具', status: '待命', quota: '未知', channel: 'local-cli', command: 'antigravity', configured: true },
    { id: 'gmail', name: 'Gmail', type: '邮箱', status: '待命', quota: '未知', channel: 'mcp', configured: true },
    { id: 'github', name: 'GitHub', type: '代码仓库', status: '待命', quota: '未知', channel: 'mcp', configured: true },
    { id: 'gitlab', name: '公司 GitLab', type: '代码仓库', status: '待命', quota: '未知', channel: 'api', baseUrl: 'https://git.deveapp.cn', configured: true }
  ],
  mcpServers: [],
  messages: [],
  theme: 'auto' // auto 跟随系统 / light / dark
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function loadConfig() {
  const cfg = readJson(cfgFile(), null);
  if (!cfg) { writeJson(cfgFile(), DEFAULTS); return structuredClone(DEFAULTS); }
  return { ...structuredClone(DEFAULTS), ...cfg };
}
function saveConfig(cfg) { writeJson(cfgFile(), cfg); return cfg; }

function setSecret(key, value) {
  const all = readJson(secFile(), {});
  if (!value) { delete all[key]; }
  else if (safeStorage.isEncryptionAvailable()) {
    all[key] = { enc: safeStorage.encryptString(value).toString('base64') };
  } else {
    throw new Error('系统安全存储不可用，拒绝明文保存密钥');
  }
  writeJson(secFile(), all);
}
function getSecret(key) {
  const all = readJson(secFile(), {});
  if (!all[key] || !all[key].enc) return '';
  try { return safeStorage.decryptString(Buffer.from(all[key].enc, 'base64')); } catch { return ''; }
}
function hasSecret(key) { return !!getSecret(key); }

module.exports = { loadConfig, saveConfig, setSecret, getSecret, hasSecret };
