import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {get} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate as tick} from 'node:timers/promises'
import {Office,artifact} from './office.mjs'
import {createServer} from './server.mjs'
const order={v:1,id:'task-1',text:'归纳重点',agents:['codex','model'],format:'md'}
test('两个执行方按顺序收到前一步产物，最终稿进入回执',async()=>{
 const calls=[]
 const office=new Office([],()=>{},async(name,prompt)=>{
   calls.push([name,prompt])
   return name==='codex'?'初稿':'校订完毕'
 })
 const job=office.add(order)
 await tick()
 assert.deepEqual(calls.map(c=>c[0]),order.agents)
 assert.match(calls[1][1],/初稿/)
 assert.equal(job.report,'校订完毕')
 assert.equal(job.status,'done')
 assert.ok(job.unread)
 assert.match(artifact(job).body,/校订完毕/)
})
test('待人工交接不冒充完成，校验任务号和步骤，拒绝重复',async()=>{
 const office=new Office([],()=>{},async(name,prompt)=>{
   assert.equal(name,'antigravity')
   assert.match(prompt,/校对/)
   return '终稿'
 })
 const job=office.add({...order,agents:['muse','antigravity','desk']})
 const reply={action:'reply',id:job.id,step:0,output:'校对'}
 assert.equal(job.status,'handoff')
 assert.throws(()=>office.add(order),/已存在/)
 assert.throws(()=>office.action({...reply,id:'task-2'}),/找不到/)
 office.action(reply)
 assert.throws(()=>office.action(reply),/进度/)
 assert.equal(job.status,'running')
 await tick()
 assert.equal(job.report,'终稿')
})
test('失败不继续，重试只恢复该步骤，完成后不重复执行',async()=>{
 let calls=0
 const o=new Office([],()=>{},async()=>{if(++calls===2)throw Error('断线');return 'ok'})
 const j=o.add(order);await tick()
 assert.equal(j.status,'blocked')
 assert.equal(j.report,'断线')
 const retry={id:j.id,step:1,action:'retry'}
 o.action(retry);await tick()
 assert.equal(j.status,'done')
 assert.equal(calls,3)
 assert.throws(()=>o.action({...retry,step:2}))
})
test('取消中断当前任务，丢弃迟到回复，后续队列继续',async()=>{
 let release
 const o=new Office([],()=>{},()=>new Promise(r=>{release=r}))
 const a=o.add(order),b=o.add({...order,agents:['desk'],id:'b'})
 assert.equal(b.status,'queued')
 o.action({id:a.id,step:0,action:'cancel'})
 release('晚到');await tick()
 assert.equal(a.status,'cancelled')
 assert.equal(a.steps.length,0)
 assert.equal(b.status,'done')
})
test('服务重启时不重复发送在途请求，手动交接保留',()=>{
 const o=new Office([{status:'running'},{status:'handoff'}],()=>{},()=>assert.fail())
 assert.equal(o.jobs[0].status,'blocked')
 assert.equal(o.jobs[1].status,'handoff')
})
test('只接受列出的执行器和合法时间，文件格式正确',()=>{
 const o=new Office([],()=>{},()=>assert.fail())
 for(const agents of [['__proto__'],['toString'],['shell'],[],['x']])assert.throws(()=>o.add({...order,agents}))
 assert.throws(()=>o.add({...order,format:'ics',start:'2026-00-12'}))
 const a=o.add({...order,agents:['desk'],format:'ics',start:'2026-01-01',end:'2026-01-03'})
 assert.match(artifact(a).body,/BEGIN:VEVENT/i)
})
test('本机同源派单、文件下载、持久化与静态文件边界',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'muse-office-test-'))
 const s=createServer(dir,()=>assert.fail())
 t.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})})
 s.listen(0,'127.0.0.1');await once(s,'listening')
 const base='http://127.0.0.1:'+s.address().port
 const submit=origin=>fetch(base+'/api/jobs',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({...order,agents:['desk'],format:'csv',text:'名称\t结果\n文档\t通过'})})
 assert.equal((await submit('https://example.org')).status,403)
 assert.equal((await submit(base)).status,200)
 assert.equal((await submit(base)).status,400)
 const file=await fetch(base+'/api/file?id=task-1')
 assert.match(await file.text(),/文档,通过/)
 for(const path of ['/','/style.css','/desk.js','/scene.js','/three.module.js','/three.core.js','/round.js'])assert.equal((await fetch(base+path)).status,200)
 for(const path of ['/.data/tasks.json','/server.mjs','/.git/config'])assert.equal((await fetch(base+path)).status,404)
  assert.equal(readFileSync(join(dir,'tasks.json'),'utf8'),readFileSync(join(dir,'tasks.json.bak'),'utf8'))
  writeFileSync(join(dir,'tasks.json'),Buffer.alloc(4))
 const again=createServer(dir,()=>assert.fail())
 t.after(()=>again.close())
 again.listen(0,'127.0.0.1');await once(again,'listening')
 const stored=await (await fetch('http://127.0.0.1:'+again.address().port+'/api/jobs')).json()
 assert.equal(stored.jobs[0].status,'done')
})

test('从 Muse 点击可下载完成的自动单，跨站请求不能读取队列、嵌入或下载本地手动单',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'muse-download-'))
 const row={...order,agents:['desk'],title:'示例',status:'done',steps:[],report:'作品'}
 writeFileSync(join(dir,'tasks.json'),JSON.stringify([row,{...row,id:'auto',source:'muse'}]))
 const s=createServer(dir,()=>assert.fail())
 t.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})})
 s.listen(0,'127.0.0.1');await once(s,'listening')
 const base='http://127.0.0.1:'+s.address().port
 const visit=(path,extra={})=>new Promise((ok,fail)=>{
   get(base+path,{headers:{'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document','sec-fetch-user':'?1',...extra}},r=>{
     r.resume();ok(r.statusCode)
   }).on('error',fail)
 })
 const file='/api/file?id=auto'
 assert.equal(await visit(file),200)
 assert.equal(await visit('/api/jobs'),403)
 assert.equal(await visit('/api/file?id=task-1'),403)
 assert.equal(await visit(file,{'sec-fetch-dest':'iframe'}),403)
 assert.equal(await visit(file,{'sec-fetch-mode':'cors'}),403)
 assert.equal(await visit(file,{'sec-fetch-user':'?0'}),403)
})
