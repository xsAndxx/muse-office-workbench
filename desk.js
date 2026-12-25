import {drawOffice} from './scene.js'
const $=s=>document.querySelector(s)
const names={muse:'Muse',codex:'Codex',antigravity:'Antigravity',model:'自选模型',desk:'本地工具'}
const palette={muse:'#199681',codex:'#3c74a7',antigravity:'#678c68',model:'#9679c6',desk:'#a87539'}
const status={queued:'排队中',running:'执行中',handoff:'待回执',done:'已完成',blocked:'受阻',cancelled:'已取消'}
const colors={running:'#08ad7f',done:'#129276',blocked:'#d55834',handoff:'#f2a31b',queued:'#3483ab',cancelled:'#9dadb0'}
const muse='https://muse.ai/library/artifacts/guan-li-gong-zuo-tai'
const icons={sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
plug:'M9 2v6m6-6v6M5 8h14v2a7 7 0 0 1-14 0zM12 17v5',inbox:'M3 14l3-10h12l3 10v6H3zM3 14h5l1 2h6l1-2h5',plus:'M4 12h16M12 4v16',minus:'M4 12h16',reset:'M3 11l9-8 9 8M6 9v12h12V9',arrow:'M12 21V3m-7 7 7-7 7 7',close:'M5 5l14 14M19 5 5 19',down:'M5 9l7 7 7-7',next:'M9 5l7 7-7 7'}
const svg=(k,n=18)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=svg(e.dataset.icon))
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const panel=$('#panel'),content=$('#contents'),input=$('#prompt')
const button=(key,text,cls='')=>'<button type="button" class="'+cls+'" data-action="'+key+'">'+text+'</button>'
const dot=color=>'<i class="dot" style="--color:'+color+'"></i>'
const link='<a href="'+muse+'" target="_blank" rel="noopener noreferrer">打开 Muse ↗</a>'
const time=dt=>new Date(dt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
let current='',list=[],tools={},focusId,leader='muse',draft={},filter='',setCam=()=>{},busy=false
let toastTimer
function notice(text){
 let tip=$('#toast');(panel.open?panel:document.body).append(tip)
 tip.textContent=text;tip.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>tip.hidden=true,3400)
}
function show(page,title,html){
 current=page;$('#title').textContent=title;content.innerHTML=html
 if(!panel.open)panel.showModal()
 panel.scrollTop=0
}
panel.onclose=()=>{current='';document.body.append($('#toast'))}
$('#close').onclick=()=>panel.close()
panel.onclick=e=>{if(e.target===panel&&e.clientX<panel.getBoundingClientRect().left)panel.close()}
const tags={}
for(const key of Object.keys(names)){
 const b=document.createElement('button');b.className='tag';b.onclick=()=>person(key)
 $('#labels').append(b);tags[key]=b
}
function pick(key){
 leader=key
 $('#leader').innerHTML=dot(palette[key])+names[key]+svg('down',13)
 input.placeholder=key==='muse'?'跟 Muse 说，或者粘贴派单…':key==='desk'?'输入要保存的内容…':'给 '+names[key]+' 布置任务…'
}
pick('muse')
const phases=['自动','白天','黄昏','夜晚']
let phase=Number(localStorage.getItem('office-light'))||0
function period(){
 const h=new Date().getHours()
 return phases[phase===0?h<6||h>=20?3:h>=17?2:1:phase]
}
$('#period').textContent=phases[phase]
$('#sun').onclick=()=>{phase=(phase+1)%4;localStorage.setItem('office-light',phase);$('#period').textContent=phases[phase]}
try{setCam=drawOffice(person,tags,period)}catch{
 $('#labels').className='fallback';notice('当前浏览器无法启动 WebGL，已切换工具列表')
}
async function api(path,body){
 const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const v=await r.json()
 if(!r.ok)throw Error(v.error||'请求未成功')
 return v
}
const working=j=>['queued','running','handoff'].includes(j.status)
const owner=j=>j.agents[Math.min(j.steps.length,j.agents.length-1)]
const label=j=>status[j.status]+' · '+(names[owner(j)]||'历史工具')
const jobNow=()=>list.find(j=>j.id===focusId)
let refreshing,known={}
async function refresh(){
 if(refreshing)await refreshing
 refreshing=load()
 try{await refreshing}finally{refreshing=null}
}
async function load(){
 try{
 const data=await api('jobs')
 list=data.jobs;tools=data.tools
 const count=list.filter(j=>j.unread).length
 $('#count').hidden=!count;$('#count').textContent=count
 $('#summary').textContent=(data.bridge?data.bridge.state+' · ':'')+list.filter(j=>j.status==='running').length+' 执行中 · '+list.filter(j=>j.status==='handoff').length+' 待回执'
 for(const [k,b] of Object.entries(tags)){
 const j=list.find(j=>owner(j)===k&&working(j))||list.find(j=>owner(j)===k&&j.unread)
 const state=j?.status||''
 if(b.dataset.state!==state){
 b.dataset.state=state;b.innerHTML=dot(colors[state]||palette[k])+names[k]+(state?'<strong>'+status[state]+'</strong>':'')
 }
 }
 const last=list.filter(j=>j.unread||working(j)).sort((x,y)=>y.updated-x.updated)[0]
 $('#last').hidden=!last
 if(last){
 $('#last').innerHTML=dot(colors[last.status])+'<span>'+label(last)+' · '+esc(last.title)+'</span>'+svg('next',13)
 $('#last').onclick=()=>detail(last.id)
 }
 for(const j of list)if(known[j.id]!==undefined&&known[j.id]!==j.status&&j.unread){
 if(document.hidden&&window.Notification?.permission==='granted')new Notification('Muse Office · '+label(j),{body:j.title,tag:j.id})
 else notice(label(j)+' · '+j.title)
 }
 if(current==='detail'&&jobNow()&&known[focusId]!==jobNow().status)detail(focusId)
 if(current==='tasks')renderList()
 known=Object.fromEntries(list.map(j=>[j.id,j.status]))
 }catch{$('#summary').textContent='本机服务断开 · 正在重连'}
}
const how={
 muse:'请在 Muse 管理工作台说出需求。自动派单由本机接收，完成后原路汇报。本机直接发给 Muse 的任务仍需手动交接。',
 codex:'使用本机 Codex CLI 只读模式整理或复核内容。需登录，使用模型额度。',
 antigravity:'通过已登录的 Antigravity CLI 自动创作、设计或复核文本，使用账号额度。',
 model:'可连接 OpenAI 兼容接口。在服务环境中设置 OFFICE_ENDPOINT、OFFICE_MODEL 及可选 OFFICE_KEY，重启后生效。',
 desk:'无需模型。原文保存为 Markdown、制表符分列的 CSV 或日历事件。'
}
const icon=k=>'<span class="icon" style="--color:'+palette[k]+'">'+names[k][0]+'</span>'
const team=()=>Object.keys(names).map(k=>button('person:'+k,icon(k)+'<div>'+names[k]+'<small>'+tools[k]+'</small></div>'+svg('next',14),'row')).join('')
function chooser(){
 show('tools','选择执行工具',team()+'<p>检测到 CLI 仅表示找到程序，登录与剩余额度请在对应客户端查看。</p><div class="btns">'+link+button('notify','开启桌面回报')+'</div>')
}
$('#tools').onclick=$('#leader').onclick=chooser
function person(key){
 const items=list.filter(j=>j.agents.includes(key))
 show('person',names[key]+' · '+(tools[key]||'检查中'),'<p>'+how[key]+'</p><div class="btns">'+
 button('pick:'+key,'交给 '+names[key],'primary')+(key==='muse'?link:'')+button('focus:'+key,'定位工位')+
 '</div><h3>工位记录</h3>'+rows(items)+button('tools','全部工具'))
}
function rows(items){
 return items.map(j=>button('job:'+list.indexOf(j),dot(colors[j.status])+'<div><strong>'+esc(j.title)+'</strong><small>'+label(j)+' · '+time(j.updated)+'</small></div>'+(j.unread?'<span class="badge">新</span>':'')+svg('next',13),'row')).join('')||'<p>暂无任务</p>'
}
let query=''
function renderList(){
 const area=$('#rows')
 if(!area)return
 area.innerHTML=rows(list.filter(j=>(!filter||filter==='open'&&working(j)||filter==='unread'&&j.unread||j.status===filter)&&[j.text,j.report,j.title,j.id].join(' ').toLowerCase().includes(query.toLowerCase())))
}
function board(){
 show('tasks','任务与回执','<input type="search" id="search" placeholder="搜索标题、编号和结果" aria-label="搜索任务" value="'+esc(query)+'"><div class="btns">'+
 Object.entries({'':'全部',open:'在办',unread:'未读',blocked:'受阻',done:'完成'}).map(([k,v])=>button('filter:'+k,v,k===filter?'on':'')).join('')+'</div><div id="rows"></div>')
 $('#search').oninput=e=>{query=e.target.value;renderList()};renderList()
}
$('#tasks').onclick=()=>{query='';filter='';board()}
function detail(id){
 focusId=id
 const j=jobNow()
 if(!j)return board()
 const k=owner(j)
 const done=j.status==='done',wait=j.status==='handoff',blocked=j.status==='blocked'
 show('detail',label(j),'<strong>'+esc(j.title)+'</strong><p>'+time(j.created)+' · '+j.agents.map(a=>names[a]||'历史工具').join(' → ')+' → '+j.format.toUpperCase()+'</p>'+
 (j.source==='muse'?'<p>Muse 自动派单 · 结果将回到原工作台</p>'+(j.draft?'<details><summary>Muse 初稿</summary><pre class="readout">'+esc(j.draft)+'</pre></details>':''):'')+'<details><summary>派单内容 · '+esc(j.id)+'</summary><pre class="readout">'+esc(j.text)+'</pre></details>'+
 j.steps.slice(0,done?-1:undefined).map(s=>'<details><summary>'+(names[s.name]||'历史工具')+' 已交接 · '+time(s.at)+'</summary><pre class="readout">'+esc(s.output)+'</pre></details>').join('')+
 (j.report?'<h3>'+(wait?'交给 '+names[k]:done?'工作汇报':'处理说明')+'</h3><pre class="readout">'+esc(j.report)+'</pre>':'<p>等待程序返回结果，可关闭此面板，稍后在回执箱查看。</p>')+
 (wait?'<div class="btns">'+button('copy','复制任务','primary')+(k==='muse'?link:'')+'</div><label for="reply">把 '+names[k]+' 的实际回复粘贴在这里</label><textarea id="reply" maxlength="32000"></textarea><p>核对编号和结果后确认。后续工具会收到原始任务及这份回复。</p><div class="btns">'+button('reply','确认并继续','primary')+button('block','报告受阻')+'</div>':'')+
 '<div class="btns">'+(done?'<a class="primary" href="/api/file?id='+encodeURIComponent(id)+'" download>下载 '+j.format.toUpperCase()+'</a>'+button('copy','复制结果'):'')+
 (blocked&&j.agents.every(k=>Object.hasOwn(names,k))&&!j.source?button('retry','重试当前步骤','primary'):'')+((done||blocked)&&!j.source?button('receipt','复制 Muse 回执'):'')+
 (working(j)?button('cancel','停止任务'):'')+button('board','全部任务')+'</div>')
 if(j.unread)api('action',{id,action:'read'}).catch(e=>notice(e.message))
}

function compose(){
 const raw=input.value.trim()
 if(!raw){input.focus();notice('请先输入任务或粘贴 Muse 派单');return}
 draft={text:raw,agents:[leader],format:/日历|日程|\.ics/i.test(raw)?'ics':/表格|csv/i.test(raw)?'csv':'md'}
 if(raw.startsWith('{')){
 try{
 const p=JSON.parse(raw)
 if(p.v!==1||typeof p.text!=='string'||!p.text.trim()||typeof p.id!=='string'||!Array.isArray(p.agents)||!p.agents.length||p.agents.length>6||!p.agents.every(a=>typeof a==='string'&&Object.hasOwn(names,a))||!['md','ics','csv'].includes(p.format))throw Error()
 const match=list.find(j=>j.id===p.id)
 if(match){notice('编号已存在，已打开记录');return detail(match.id)}
 draft={id:p.id,text:p.text,agents:p.agents,format:p.format}
 }catch{notice('派单格式不正确，请检查编号、内容、工具和文件类型');return}
 }
 show('plan',draft.id?'确认 Muse 派单':'确认派单',
 (draft.id?'<p>编号 '+esc(draft.id)+'</p>':'')+'<textarea id="text" aria-label="任务" maxlength="12000">'+esc(draft.text)+'</textarea>'+
 '<h3>协作顺序</h3><div id="steps" class="btns"></div><p>点击已选步骤可移除。后一个工具会收到原任务和上一步的结果，负责复核并交付最终稿。</p>'+
 '<div class="btns">'+Object.keys(names).map(k=>button('add:'+k,'＋ '+names[k])).join('')+'</div>'+
 '<label for="format">交付文件</label><select id="format"><option value="md">Markdown 文档</option><option value="csv">CSV 表格</option><option value="ics">日历事件 ICS</option></select>'+
 '<div id="date" class="line"><div><label for="start">开始时间</label><input id="start" type="datetime-local"></div><div><label for="end">结束时间</label><input id="end" type="datetime-local"></div></div>'+
 '<p id="disclose"></p>'+button('dispatch','确认派发','primary large'))
 $('#format').value=draft.format;$('#format').onchange=steps;steps()
}
function steps(){
 $('#steps').innerHTML=draft.agents.map((k,i)=>button('remove:'+i,(i+1)+' · '+names[k]+' ×','on')).join('')
 $('#date').hidden=$('#format').value!=='ics'
 $('#disclose').textContent=[...new Set(draft.agents.map(k=>how[k]))].join(' ')
}
$('#send').onclick=compose
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();compose()}}
async function copy(str){
 try{await navigator.clipboard.writeText(str);notice('已复制')}
 catch{notice('复制失败，请允许当前页面访问剪贴板')}
}
async function run(cmd){
 const [action,key]=cmd.split(':')
 switch(action){
 case 'pick':pick(key);panel.close();input.focus();return
 case 'focus':setCam(({muse:2,desk:1,codex:3,model:1,antigravity:3})[key]);panel.close();return
 case 'person':person(key);return
 case 'tools':chooser();return
 case 'board':board();return
 case 'notify':if(!window.Notification)return notice('浏览器不支持通知');return notice(await Notification.requestPermission()==='granted'?'已开启，保持页面打开即可':'未开启，仍可在回执箱查看')
 case 'filter':filter=key;board();return
 case 'job':return detail(list[Number(key)].id)
 case 'add':if(draft.agents.length===6)return notice('每单最多 6 步')
 draft.agents.push(key);steps();return
 case 'remove':draft.agents.splice(+key,1);steps();return
 case 'dispatch':{
 const plan={...draft,text:$('#text').value,format:$('#format').value}
 if(plan.format==='ics'){
 if(!$('#start').value||!$('#end').value)return notice('请设置日历起止时间')
 plan.start=new Date($('#start').value).toISOString();plan.end=new Date($('#end').value).toISOString()
 }
 const {id}=await api('jobs',plan)
 input.value='';await refresh();detail(id);return
 }
 }
 const j=jobNow()
 if(action==='copy')return copy(j.report)
 if(action==='receipt')return copy(JSON.stringify({v:1,id:j.id,status:j.status,report:j.report}))
 if(action==='retry'&&!confirm('上一次请求可能已提交，重试可能消耗模型额度，是否继续？'))return
 await api('action',{action,id:j.id,step:j.steps.length,output:$('#reply')?.value})
 await refresh()
}
content.onclick=async e=>{
 const b=e.target.closest('[data-action]')
 if(!b||busy)return
 busy=true
 try{await run(b.dataset.action)}catch(err){notice(err.message)}finally{busy=false}
}
refresh()
setInterval(()=>{if(!refreshing)refresh()},2200)
