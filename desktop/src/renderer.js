let cfg = null;
let selected = 'codex';
const $ = id => document.getElementById(id);

function renderStaff() {
  const box = $('staff'); box.innerHTML = '';
  // 只显示已授权上岗的员工；Muse 预留位单独标注未接入。
  cfg.employees.filter(e => e.configured || e.id === 'muse').forEach(e => {
    const d = document.createElement('div');
    d.className = 'emp' + (e.id === selected ? ' sel' : '');
    d.innerHTML = `<span class="dot" style="background:${e.configured ? '#2e9e6b' : '#c9a96a'}"></span>${e.name}` +
      `<div class="sub">${e.configured ? e.status : '未接入（预留）'} · 额度${e.quota || '未知'}</div>`;
    d.onclick = () => { selected = e.id; renderStaff(); $('input').focus(); };
    box.appendChild(d);
  });
}
function addMsg(who, text, me) {
  const d = document.createElement('div');
  d.className = 'msg ' + (me ? 'me' : 'them');
  d.innerHTML = (me ? '' : `<div class="who">${who}</div>`) + text.replace(/</g, '&lt;');
  $('msgs').appendChild(d);
  $('msgs').scrollTop = $('msgs').scrollHeight;
  cfg.messages.push({ who, text, me }); window.office.saveConfig(cfg);
}
async function send() {
  const text = $('input').value.trim(); if (!text) return;
  $('input').value = '';
  addMsg('老大', text, true);
  const emp = cfg.employees.find(e => e.id === selected);
  addMsg(emp.name, '接单，处理中…', false);
  const r = await window.office.dispatch(selected, text);
  addMsg(emp.name, (r.ok ? '完成：' : '卡住：') + r.text, false);
}
$('send').onclick = send;
$('input').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });

$('btnAdd').onclick = () => $('dlgAdd').showModal();
$('addCancel').onclick = () => $('dlgAdd').close();
$('addOk').onclick = async () => {
  const emp = {
    id: 'emp-' + Date.now(), name: $('fName').value.trim(), type: $('fType').value,
    channel: $('fChannel').value, status: '待命', quota: '未知', configured: false
  };
  if (!emp.name) { $('addHint').textContent = '请填名称'; return; }
  if (emp.channel === 'local-cli') emp.command = $('fTarget').value.trim();
  if (emp.channel === 'api') emp.baseUrl = $('fTarget').value.trim();
  if ($('fSecret').value) await window.office.setSecret('emp:' + emp.id, $('fSecret').value);
  $('addHint').textContent = '核验中…';
  const r = await window.office.verifyEmployee(emp);
  if (!r.ok) { $('addHint').textContent = '授权未通过，未上岗：' + r.text; return; }
  emp.configured = true;
  cfg.employees.push(emp);
  await window.office.saveConfig(cfg);
  renderStaff(); $('dlgAdd').close();
  addMsg(emp.name, '授权成功，已上岗。', false);
};

function renderMcp() {
  $('mcpList').innerHTML = cfg.mcpServers.map(s =>
    `<div class="mcpitem"><b>${s.name}</b> · ${s.enabled ? '已启用' : '未启用'}<br><span style="color:#8a938e">${s.command}</span></div>`).join('')
    || '<div class="hint">暂无 MCP server</div>';
}
$('btnMcp').onclick = () => { renderMcp(); $('dlgMcp').showModal(); };
$('mcpClose').onclick = () => $('dlgMcp').close();
$('mcpAdd').onclick = async () => {
  const s = { name: $('mName').value.trim(), command: $('mCmd').value.trim(), args: [], env: {}, enabled: false };
  if (!s.name || !s.command) { $('mcpHint').textContent = '请填名称和命令'; return; }
  $('mcpHint').textContent = '测试中（真实启动 server）…';
  const r = await window.office.testMcp(s);
  if (!r.ok) { $('mcpHint').textContent = '测试失败，未启用：' + r.text; return; }
  s.enabled = true;
  cfg.mcpServers.push(s);
  await window.office.saveConfig(cfg);
  renderMcp();
  $('mcpHint').textContent = `已启用，工具：${r.tools.join(', ') || '无'}`;
};

(async () => {
  cfg = await window.office.loadConfig();
  renderStaff();
  (cfg.messages || []).slice(-50).forEach(m => {
    const d = document.createElement('div');
    d.className = 'msg ' + (m.me ? 'me' : 'them');
    d.innerHTML = (m.me ? '' : `<div class="who">${m.who}</div>`) + String(m.text).replace(/</g, '&lt;');
    $('msgs').appendChild(d);
  });
  if (!cfg.messages || !cfg.messages.length) {
    addMsg('Muse', '老大，桌面版就绪。点上方员工点名派活；我本体暂无公开桌面通道，预留位已留好，不假装连通。', false);
  }
})();
