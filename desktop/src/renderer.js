// QQ/微信群聊式派活台：左侧会话/员工列表，右侧群聊，@点名派活。
let cfg = null;
let selected = 'codex';          // 群聊里点名的派活对象（无 @ 时用它）
let activeConv = 'group';        // 当前会话：'group'=工作台群，否则为员工 id（私聊）
let groupUnread = 0;
let unread = {};                 // employeeId -> 未读数
let busy = {};                   // employeeId -> 是否处理中
let appVersion = '';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 头像：员工拟人形象图（与工作台空间同一套 AI娘资产，头部裁切）；无对应形象时用精致渐变兜底，不用品牌 Logo
const AVATARS = {
  'muse': 'muse', 'codex': 'codex', 'antigravity': 'antigravity', 'gmail': 'gmail',
  'github': 'github', '公司 gitlab': 'companygit', 'gitlab': 'companygit', '老大': 'boss',
  'chatgpt': 'chatgpt', 'gemini': 'gemini', 'deepseek': 'deepseek', '豆包': 'doubao'
};
const TYPE_AVATARS = {
  '邮箱': 'gmail', '代码仓库': 'github', '服务器': 'server', '提醒/待办': 'reminder',
  '设计/图片': 'design', '文档/表格': 'sheet', '浏览器调研': 'research'
};
const GENERICS = ['generic1', 'generic2', 'generic3', 'secretary', 'writer', 'present', 'translate', 'account', 'archive', 'liaison'];
const GRADS = ['linear-gradient(135deg,#0e8a72,#0a5c50)', 'linear-gradient(135deg,#3b6ea5,#274b73)',
  'linear-gradient(135deg,#8a6db8,#5e4390)', 'linear-gradient(135deg,#c98a4b,#9a5f2c)'];
function hashOf(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function avatarFile(name) {
  const key = String(name || '').trim().toLowerCase();
  if (AVATARS[key]) return AVATARS[key];
  const emp = cfg && cfg.employees.find(e => e.name === name);
  if (emp && TYPE_AVATARS[emp.type]) return TYPE_AVATARS[emp.type];
  return GENERICS[hashOf(key) % GENERICS.length];
}
function avatarHtml(name, dotClass) {
  const dot = dotClass ? `<span class="dot ${dotClass}"></span>` : '';
  if (name === '群') {  // 群头像：前四名员工形象拼贴
    const files = (cfg ? visibleEmployees().slice(0, 4).map(e => avatarFile(e.name)) : []);
    while (files.length < 4) files.push(GENERICS[files.length]);
    return `<div class="ava collage">${files.map(f => `<img src="${window.AVATAR_DATA[f]}" alt="">`).join('')}${dot}</div>`;
  }
  return `<div class="ava" style="background:${GRADS[hashOf(name) % GRADS.length]}"><img src="${window.AVATAR_DATA[avatarFile(name)]}" alt="${esc(name)}" onerror="this.remove()">${dot}</div>`;
}
function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts), now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return '昨天 ' + hm;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}
function visibleEmployees() {
  // 只显示已授权上岗的员工；Muse 预留位标注未接入。
  return cfg.employees.filter(e => e.configured || e.id === 'muse');
}
const convOf = m => m.conv || 'group';   // 旧消息无 conv 字段 = 群聊
const msgsOf = conv => (cfg.messages || []).filter(m => convOf(m) === conv);
function lastMsgOf(emp) { const ms = msgsOf(emp.id); return ms[ms.length - 1] || null; }
const CHANNEL_LABEL = { 'local-cli': '本地 CLI', 'api': 'HTTP API', 'mcp': 'MCP', 'muse': 'Muse 通道（预留）' };
function quotaHtml(e) {
  const q = String(e.quota || '未知');
  const pct = /^(\d+(\.\d+)?)%$/.test(q) ? parseFloat(q) : null;
  return `<div class="quotaRow"><span>额度</span><b>${esc(q)}</b></div>` +
    (pct !== null ? `<div class="quotaBar"><i style="width:${Math.min(100, pct)}%"></i></div>` : '');
}
function openConv(conv) {
  activeConv = conv;
  if (conv === 'group') groupUnread = 0; else { unread[conv] = 0; selected = conv; }
  renderSide(); renderTarget(); renderMsgs(); $('input').focus();
}

function renderSide() {
  const emps = visibleEmployees();
  const inGroup = activeConv === 'group';
  const peer = inGroup ? null : cfg.employees.find(e => e.id === activeConv);
  $('groupName').textContent = inGroup ? `工作台群（${emps.length + 1}）` : (peer ? peer.name : '私聊');
  $('memberLine').textContent = inGroup
    ? ['老大', ...emps.map(e => e.name + (busy[e.id] ? '·忙' : e.configured ? '' : '·未接入'))].join('、')
    : peer ? `${peer.type} · ${busy[peer.id] ? '处理中…' : peer.configured ? '待命' : '未接入（预留）'}` : '';
  $('btnMembers').textContent = inGroup ? '群成员' : '员工详情';
  $('input').placeholder = inGroup ? '发消息派活，输入 @ 点名员工…' : `私聊派活给 ${peer ? peer.name : ''}…`;

  // 左侧 = 会话列表：工作台群置顶 + 每位员工私聊，按最近消息排序
  const gLast = msgsOf('group').slice(-1)[0];
  $('groupConv').innerHTML =
    `<div class="conv pin${inGroup ? ' sel' : ''}" id="groupConvItem">${avatarHtml('群')}<div class="mid">
       <div class="nm">工作台群<span class="tag">置顶</span></div>
       <div class="preview">${gLast ? esc((gLast.me ? '老大：' : gLast.who + '：') + gLast.text) : '暂无消息'}</div>
     </div><div class="tm">${gLast ? fmtTime(gLast.ts).split(' ').pop() : ''}</div>
     ${groupUnread ? `<span class="badge">${groupUnread > 99 ? '99+' : groupUnread}</span>` : ''}</div>`;
  $('groupConvItem').onclick = () => openConv('group');

  const kw = $('search').value.trim().toLowerCase();
  $('convList').innerHTML = '';
  emps.filter(e => !kw || e.name.toLowerCase().includes(kw))
    .slice().sort((a, b) => ((lastMsgOf(b) || {}).ts || 0) - ((lastMsgOf(a) || {}).ts || 0))
    .forEach(e => {
      const lm = lastMsgOf(e);
      const dot = busy[e.id] ? 'busy' : e.configured ? '' : 'off';
      const d = document.createElement('div');
      d.className = 'conv' + (activeConv === e.id ? ' sel' : '');
      d.innerHTML = avatarHtml(e.name, dot) +
        `<div class="mid"><div class="nm">${esc(e.name)}${e.configured ? '' : '<span class="tag">未接入</span>'}</div>
         <div class="preview">${busy[e.id] ? '处理中…' : lm ? esc((lm.me ? '老大：' : '') + lm.text) : '点开私聊派活 · ' + esc(e.type)}</div></div>
         <div class="tm">${lm ? fmtTime(lm.ts).split(' ').pop() : ''}</div>` +
        (unread[e.id] ? `<span class="badge">${unread[e.id] > 99 ? '99+' : unread[e.id]}</span>` : '');
      d.onclick = () => openConv(e.id);
      $('convList').appendChild(d);
    });
  renderRightPanel(emps);
  const sel = inGroup ? cfg.employees.find(e => e.id === selected) : peer;
  $('modelPickName').textContent = sel ? '@' + sel.name : '未点名';
}
function renderRightPanel(emps) {
  // 右侧与左侧分工：群聊=群公告+成员角色/状态/额度；私聊=该员工详情卡
  const box = $('rightInner');
  if (activeConv !== 'group') {
    const e = cfg.employees.find(x => x.id === activeConv);
    if (!e) { box.innerHTML = ''; return; }
    const tasks = (cfg.messages || []).filter(m => m.me && m.target === e.id).slice(-5).reverse();
    box.innerHTML =
      `<div class="detailCard">${avatarHtml(e.name, busy[e.id] ? 'busy' : e.configured ? '' : 'off')}
        <div class="detailName">${esc(e.name)}</div>
        <div class="detailSub">${esc(e.type)}${e.configured ? '' : ' · 未接入（预留位）'}</div>
        <span class="roleTag ${e.id === 'muse' ? 'green' : ''}">${e.id === 'muse' ? '调度' : e.configured ? '员工' : '未接入'}</span>
      </div>
      <div class="mpLabel">接入信息</div>
      <div class="infoCard">
        <div class="infoRow"><span>状态</span><b>${busy[e.id] ? '处理中…' : e.configured ? '待命' : '未接入'}</b></div>
        <div class="infoRow"><span>通道</span><b>${esc(CHANNEL_LABEL[e.channel] || e.channel || '未知')}</b></div>
        ${e.command ? `<div class="infoRow"><span>命令</span><b class="mono">${esc(e.command)}</b></div>` : ''}
        ${e.baseUrl ? `<div class="infoRow"><span>地址</span><b class="mono">${esc(e.baseUrl)}</b></div>` : ''}
        ${quotaHtml(e)}
      </div>
      <div class="mpLabel">最近任务</div>
      ${tasks.length ? tasks.map(t => `<div class="taskItem">${esc(t.text)}<div class="taskTm">${fmtTime(t.ts)}</div></div>`).join('')
        : '<div class="taskEmpty">暂无派活记录，在下方输入即可私聊派活。</div>'}
      <button class="detailBtn" id="backGroup">回到工作台群</button>`;
    $('backGroup').onclick = () => openConv('group');
    return;
  }
  const rows = [{ name: '老大', role: '群主', sub: '派活', cls: '' },
    ...emps.map(e => ({
      name: e.name, id: e.id, emp: e,
      role: e.id === 'muse' ? '调度' : e.configured ? '员工' : '未接入',
      sub: busy[e.id] ? '处理中…' : e.configured ? `${e.type} · 额度${e.quota || '未知'}` : '预留位',
      cls: e.id === 'muse' ? 'green' : ''
    }))];
  box.innerHTML =
    `<div class="announce"><b>群公告</b>老大一句话派活，Muse 调度，员工在群里回话汇报。只显示已授权上岗的员工；点成员可私聊。</div>
     <div class="mpLabel">群成员 ${emps.length + 1}</div><div id="memberList"></div>`;
  rows.forEach(m => {
    const d = document.createElement('div');
    d.className = 'member';
    d.title = m.id ? '点开与 ' + m.name + ' 私聊' : '';
    d.innerHTML = avatarHtml(m.name, m.emp ? (busy[m.id] ? 'busy' : m.emp.configured ? '' : 'off') : '') +
      `<div class="mn">${esc(m.name)}<div class="ms">${esc(m.sub)}</div></div><span class="roleTag ${m.cls}">${m.role}</span>`;
    if (m.id) d.onclick = () => openConv(m.id);
    $('memberList').appendChild(d);
  });
}

function renderTarget() {
  const emp = activeConv === 'group' ? cfg.employees.find(e => e.id === selected) : null;
  $('targetChip').classList.toggle('show', !!emp);
  if (emp) $('targetName').textContent = '@' + emp.name;
}
$('targetClear').onclick = () => { selected = null; renderSide(); renderTarget(); };

let lastSepTs = 0;
function renderMsg(m) {
  const box = $('msgs');
  if (m.ts && m.ts - lastSepTs > 5 * 60 * 1000) {
    const s = document.createElement('div');
    s.className = 'timesep'; s.textContent = fmtTime(m.ts);
    box.appendChild(s); lastSepTs = m.ts;
  }
  const d = document.createElement('div');
  d.className = 'row' + (m.me ? ' me' : '');
  const text = esc(m.text).replace(/@([^\s@]+)/g, '<span class="at">@$1</span>');
  d.innerHTML = avatarHtml(m.me ? '老大' : m.who) +
    `<div class="body"><div class="who"><b>${esc(m.me ? '老大' : m.who)}</b>${m.ts ? ' · ' + fmtTime(m.ts) : ''}</div>
     <div class="bubble">${text}</div></div>`;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
  return d;
}
function renderMsgs() {
  $('msgs').innerHTML = '';
  lastSepTs = 0;
  if (activeConv === 'group') {
    const welcome = document.createElement('div');
    welcome.className = 'welcome';
    welcome.innerHTML = '<div class="wtitle">老大，今天<em>派什么活</em>？</div>' +
      '<p>一句话派活，Muse 调度，员工在群里回话汇报。<br>输入 @ 点名，或点左侧会话私聊派活。</p><div class="wline"></div>';
    $('msgs').appendChild(welcome);
  }
  msgsOf(activeConv).slice(-100).forEach(renderMsg);
  $('msgs').scrollTop = $('msgs').scrollHeight;
}
function addMsg(who, text, me, target, conv) {
  const m = { who, text, me, target: target || null, conv: conv || activeConv, ts: Date.now() };
  cfg.messages.push(m);
  if (cfg.messages.length > 500) cfg.messages = cfg.messages.slice(-500);
  window.office.saveConfig(cfg);
  if (m.conv === activeConv) renderMsg(m);
  else if (!me) {
    if (m.conv === 'group') groupUnread++;
    else unread[m.conv] = (unread[m.conv] || 0) + 1;
  }
  renderSide();
  return m;
}
function showTyping(emp, conv) {
  if (conv !== activeConv) return { remove() {} };
  const d = document.createElement('div');
  d.className = 'row';
  d.innerHTML = avatarHtml(emp.name) +
    `<div class="body"><div class="who"><b>${esc(emp.name)}</b> · 正在输入</div>
     <div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  $('msgs').appendChild(d);
  $('msgs').scrollTop = $('msgs').scrollHeight;
  return d;
}

function parseMentions(text) {
  const names = [...text.matchAll(/@([^\s@]+)/g)].map(m => m[1]);
  const emps = visibleEmployees().filter(e => names.includes(e.name));
  return [...new Map(emps.map(e => [e.id, e])).values()];
}

async function send() {
  const text = $('input').value.trim(); if (!text) return;
  $('input').value = ''; autoGrow(); syncSend();
  const conv = activeConv;
  let targets = parseMentions(text);
  if (!targets.length) {
    const emp = cfg.employees.find(e => e.id === (conv === 'group' ? selected : conv));
    if (emp) targets = [emp];
  }
  addMsg('老大', text, true, targets[0] && targets[0].id, conv);
  if (!targets.length) {
    addMsg('Muse', '老大，输入 @ 选择派给谁，或点左侧会话私聊派活。', false, null, conv);
    return;
  }
  for (const emp of targets) {           // 多 @ 依次派活，逐个回话
    busy[emp.id] = true; renderSide();
    const typing = showTyping(emp, conv);
    try {
      const r = await window.office.dispatch(emp.id, text);
      typing.remove();
      addMsg(emp.name, (r.ok ? '完成：' : '卡住：') + r.text, false, null, conv);
    } catch (e) {
      typing.remove();
      addMsg(emp.name, '卡住：' + e.message, false, null, conv);
    } finally {
      busy[emp.id] = false; renderSide();
    }
  }
}
function autoGrow() {
  const el = $('input');
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}
function syncSend() { $('send').disabled = !$('input').value.trim(); }
$('send').onclick = send;
$('search').addEventListener('input', renderSide);

// @ 选择菜单：输入 @ 弹出员工列表，↑↓ 选择、Enter/点击确认、Esc 关闭
let atState = null; // {start, items, index}
function closeAt() { atState = null; $('atMenu').classList.remove('show'); }
function openAt(start, kw) {
  const items = visibleEmployees().filter(e => !kw || e.name.toLowerCase().includes(kw.toLowerCase()));
  if (!items.length) return closeAt();
  atState = { start, items, index: 0 };
  renderAt();
}
function renderAt() {
  const menu = $('atMenu');
  menu.innerHTML = '';
  atState.items.forEach((e, i) => {
    const d = document.createElement('div');
    d.className = 'atItem' + (i === atState.index ? ' on' : '');
    d.innerHTML = avatarHtml(e.name) +
      `<div><div>${esc(e.name)}</div><div class="sub">${e.configured ? esc(e.type) : '未接入（预留）'}</div></div>`;
    d.onmousedown = ev => { ev.preventDefault(); pickAt(e); };
    menu.appendChild(d);
  });
  menu.classList.add('show');
}
function pickAt(emp) {
  const el = $('input');
  const before = el.value.slice(0, atState.start);
  const after = el.value.slice(el.selectionStart);
  el.value = `${before}@${emp.name} ${after}`;
  const pos = before.length + emp.name.length + 2;
  el.focus(); el.setSelectionRange(pos, pos);
  selected = emp.id;
  closeAt(); autoGrow(); syncSend(); renderSide(); renderTarget();
}
$('input').addEventListener('input', () => {
  autoGrow(); syncSend();
  const el = $('input');
  const upto = el.value.slice(0, el.selectionStart);
  const m = upto.match(/@([^\s@]*)$/);
  if (m) openAt(el.selectionStart - m[0].length, m[1]); else closeAt();
});
$('input').addEventListener('keydown', e => {
  if (atState) {
    if (e.key === 'ArrowDown') { e.preventDefault(); atState.index = (atState.index + 1) % atState.items.length; renderAt(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); atState.index = (atState.index - 1 + atState.items.length) % atState.items.length; renderAt(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAt(atState.items[atState.index]); return; }
    if (e.key === 'Escape') { closeAt(); return; }
  }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
});

// 深色模式：跟随系统为默认，手动切换后记住
function applyTheme() {
  const dark = cfg.theme === 'dark' ||
    (cfg.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('dark', dark);
  $('btnTheme').textContent = dark ? '浅色' : '深色';
}
$('btnTheme').onclick = async () => {
  cfg.theme = document.body.classList.contains('dark') ? 'light' : 'dark';
  document.querySelectorAll('#sideHead .me img, #rail .me img').forEach(i => { i.src = window.AVATAR_DATA.boss; });
  applyTheme(); await window.office.saveConfig(cfg);
};

// 检查更新 UI
let toastTimer = null;
function toast(text) {
  const t = $('toast');
  t.textContent = text; t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = 'none'; }, 3500);
}
function showUpdateBar(text, actionLabel, action) {
  $('updateText').textContent = text;
  const btn = $('updateAction');
  btn.style.display = actionLabel ? '' : 'none';
  btn.textContent = actionLabel || '';
  btn.onclick = action || null;
  $('updateBar').classList.add('show');
}
$('updateDismiss').onclick = () => $('updateBar').classList.remove('show');
$('btnUpdate').onclick = async () => {
  toast('正在检查更新…');
  const r = await window.office.checkUpdate();
  if (!r.ok) toast(r.text || '检查更新失败');
};
window.office.onUpdateEvent(ev => {
  if (ev.type === 'available') {
    showUpdateBar(`发现新版本 v${ev.version}（当前 v${ev.current}）`, '下载更新', async () => {
      showUpdateBar('正在下载更新… 0%', '', null);
      const r = await window.office.downloadUpdate();
      if (!r.ok) { $('updateBar').classList.remove('show'); toast('下载失败：' + r.text); }
    });
  } else if (ev.type === 'progress') {
    showUpdateBar(`正在下载更新… ${ev.percent}%`, '', null);
  } else if (ev.type === 'downloaded') {
    showUpdateBar(`新版本 v${ev.version} 已下载好`, '重启安装', () => window.office.installUpdate());
  } else if (ev.type === 'not-available') {
    if (ev.manual) toast(`已是最新版本 v${ev.current}`);
  } else if (ev.type === 'error') {
    if (ev.manual) toast('检查更新失败：' + ev.text);
  }
});

// 添加员工 / MCP（逻辑不变）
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
  selected = emp.id;
  renderSide(); renderTarget(); $('dlgAdd').close();
  addMsg(emp.name, '授权成功，已上岗。', false, null, 'group');
};

function renderMcp() {
  $('mcpList').innerHTML = cfg.mcpServers.map(s =>
    `<div class="mcpitem"><b>${esc(s.name)}</b> · ${s.enabled ? '已启用' : '未启用'}<br><span style="color:var(--sub)">${esc(s.command)}</span></div>`).join('')
    || '<div class="hint2">暂无 MCP server</div>';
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


// 三栏导航 / 成员栏 / 悬浮输入工具条
$('btnMembers').onclick = () => $('memberPanel').classList.toggle('open');
$('railAdd').onclick = () => $('dlgAdd').showModal();
$('btnPlus').onclick = () => $('dlgAdd').showModal();
$('railMcp').onclick = () => { renderMcp(); $('dlgMcp').showModal(); };
$('railChat').onclick = () => $('input').focus();
$('railTheme').onclick = () => $('btnTheme').click();
$('railUpdate').onclick = () => $('btnUpdate').click();
$('modelPick').onclick = () => {
  const el = $('input');
  el.focus();
  if (!/@[^\s@]*$/.test(el.value)) { el.value += (el.value && !el.value.endsWith(' ') ? ' ' : '') + '@'; }
  el.dispatchEvent(new Event('input'));
};
// 添加员工：插件市场式预置卡片
const PRESETS = [
  ['Codex', 'AI 编程工具', 'local-cli', 'codex', '本地 CLI 派活写代码'],
  ['Antigravity', 'AI 编程工具', 'local-cli', 'antigravity', '创意 / 设计 / 文案'],
  ['Gmail', '邮箱', 'mcp', '', '邮箱收发（MCP 接入）'],
  ['GitHub', '代码仓库', 'mcp', '', '仓库 / 提交 / PR（MCP）'],
  ['公司 GitLab', '代码仓库', 'api', 'https://git.deveapp.cn', '公司仓库 API + 令牌'],
  ['Muse', 'AI 聊天', 'muse', '', '调度中枢（通道预留）']
];
$('presetGrid').innerHTML = PRESETS.map((p, i) =>
  `<button class="preset" data-i="${i}">${avatarHtml(p[0])}<span><b>${p[0]}</b><span>${p[4]}</span></span><span class="plus">＋</span></button>`).join('');
$('presetGrid').querySelectorAll('.preset').forEach(btn => {
  btn.onclick = () => {
    const p = PRESETS[Number(btn.dataset.i)];
    $('fType').value = p[1]; $('fName').value = p[0];
    $('fChannel').value = p[2]; $('fTarget').value = p[3];
    $('addHint').textContent = '已填入 ' + p[0] + '，核验成功后上岗。';
  };
});
const MCP_PRESETS = [
  ['github', 'npx -y @modelcontextprotocol/server-github', 'GitHub 仓库工具'],
  ['filesystem', 'npx -y @modelcontextprotocol/server-filesystem', '本地文件读写'],
  ['memory', 'npx -y @modelcontextprotocol/server-memory', '知识图谱记忆'],
  ['fetch', 'npx -y @modelcontextprotocol/server-fetch', '网页抓取']
];
$('mcpPresetGrid').innerHTML = MCP_PRESETS.map((p, i) =>
  `<button class="preset" data-i="${i}"><span><b>${p[0]}</b><span>${p[2]}</span></span><span class="plus">＋</span></button>`).join('');
$('mcpPresetGrid').querySelectorAll('.preset').forEach(btn => {
  btn.onclick = () => {
    const p = MCP_PRESETS[Number(btn.dataset.i)];
    $('mName').value = p[0]; $('mCmd').value = p[1];
    $('mcpHint').textContent = '已填入 ' + p[0] + '，点「添加并测试」真实启动验证。';
  };
});

(async () => {
  cfg = await window.office.loadConfig();
  cfg.messages = cfg.messages || [];
  if (!cfg.employees.find(e => e.id === selected)) {
    const first = visibleEmployees()[0];
    selected = first ? first.id : null;
  }
  document.querySelectorAll('#sideHead .me img, #rail .me img').forEach(i => { i.src = window.AVATAR_DATA.boss; });
  applyTheme();
  appVersion = await window.office.appVersion().catch(() => '');
  if (appVersion) $('verText').textContent = '管理工作台 v' + appVersion;
  renderSide(); renderTarget(); renderMsgs();
  if (!cfg.messages.length) {
    addMsg('Muse', '老大，就绪。群里输入 @ 点名派活，或点左侧会话与员工私聊；我本体暂无公开桌面通道，预留位已留好，不假装连通。', false, null, 'group');
  }
  $('input').focus();
})();
