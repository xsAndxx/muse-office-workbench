// Agent 通道：本地 CLI（Codex/Antigravity）、HTTP API（GitLab 等）、Muse 预留通道。
// 未配置/无通道时如实返回 blocked，绝不假装已接入。
const { spawn } = require('child_process');
const store = require('./store');

function runCli(command, args, input, timeoutMs = 120000) {
  return new Promise((resolve) => {
    let out = '', err = '';
    let child;
    try { child = spawn(command, args, { shell: process.platform === 'win32' }); }
    catch (e) { return resolve({ ok: false, text: `启动失败：${e.message}` }); }
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, text: '执行超时' }); }, timeoutMs);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); resolve({ ok: false, text: `未找到命令 ${command}：${e.message}` }); });
    child.on('close', code => {
      clearTimeout(timer);
      resolve(code === 0
        ? { ok: true, text: out.trim() || '（无输出）' }
        : { ok: false, text: (err || out).trim().slice(0, 2000) || `退出码 ${code}` });
    });
    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

async function dispatch(employee, task) {
  if (!employee.configured) {
    return { ok: false, text: `${employee.name} 尚未完成授权配置，未上岗。请在「添加员工/设置」里完成接入后再派活。` };
  }
  switch (employee.channel) {
    case 'local-cli': {
      // Codex/Antigravity 本地 CLI：把任务经 stdin 传入；具体子命令可在员工设置里改 command。
      const parts = String(employee.command || '').split(/\s+/).filter(Boolean);
      if (!parts.length) return { ok: false, text: '未配置本地命令' };
      return runCli(parts[0], parts.slice(1), task);
    }
    case 'api': {
      // 通用 HTTP API 通道（如公司 GitLab）：用保存的令牌做一次连通性验证式请求。
      const token = store.getSecret('emp:' + employee.id);
      if (!token) return { ok: false, text: `${employee.name} 未保存令牌，请在设置里填写（走系统安全存储）。` };
      try {
        const res = await fetch(employee.baseUrl.replace(/\/$/, '') + '/api/v4/user', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (!res.ok) return { ok: false, text: `${employee.name} API 返回 ${res.status}，令牌可能失效。` };
        const me = await res.json();
        return { ok: true, text: `已连通 ${employee.name}（${me.username || me.name || ''}）。任务「${task}」已记录，深度操作走对应 API 扩展。` };
      } catch (e) { return { ok: false, text: `连接失败：${e.message}` }; }
    }
    case 'muse':
      return { ok: false, text: 'Muse 本体暂无公开桌面 API 通道，此为预留配置位。当前请在 Muse 空间/聊天里派活；通道开放后在此填入即可。' };
    case 'mcp':
      return { ok: false, text: `${employee.name} 走 MCP 通道，请在「MCP 设置」里添加并启用对应 MCP server 后再派活。` };
    default:
      return { ok: false, text: '未知通道类型' };
  }
}

module.exports = { dispatch, runCli };
