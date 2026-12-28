// MCP 客户端（stdio, JSON-RPC）：启动 server、initialize、tools/list、tools/call。
const { spawn } = require('child_process');

class McpClient {
  constructor(cfg) { this.cfg = cfg; this.id = 0; this.pending = new Map(); this.buf = ''; }
  start() {
    const parts = String(this.cfg.command || '').split(/\s+/).filter(Boolean);
    if (!parts.length) throw new Error('MCP server 未配置命令');
    this.child = spawn(parts[0], [...parts.slice(1), ...(this.cfg.args || [])], {
      shell: process.platform === 'win32',
      env: { ...process.env, ...(this.cfg.env || {}) }
    });
    this.child.stdout.on('data', d => {
      this.buf += d.toString();
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id != null && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            msg.error ? reject(new Error(msg.error.message || 'MCP error')) : resolve(msg.result);
          }
        } catch { /* 忽略非 JSON 输出 */ }
      }
    });
    this.child.on('error', e => { for (const p of this.pending.values()) p.reject(e); this.pending.clear(); });
    return this.request('initialize', {
      protocolVersion: '2024-11-05', capabilities: {},
      clientInfo: { name: 'muse-office-desktop', version: '0.1.0' }
    }).then(r => { this.notify('notifications/initialized'); return r; });
  }
  request(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('MCP 请求超时')); }, 30000);
    });
  }
  notify(method) { this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'); }
  listTools() { return this.request('tools/list', {}); }
  callTool(name, args) { return this.request('tools/call', { name, arguments: args || {} }); }
  stop() { if (this.child) this.child.kill(); }
}

const clients = new Map();
async function testServer(cfg) {
  const c = new McpClient(cfg);
  try {
    await c.start();
    const tools = await c.listTools();
    return { ok: true, tools: (tools.tools || []).map(t => t.name) };
  } finally { c.stop(); }
}
module.exports = { McpClient, clients, testServer };
