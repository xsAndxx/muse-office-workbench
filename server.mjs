import http from 'node:http'
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn, execFileSync } from 'node:child_process'
import { join, resolve, delimiter } from 'node:path'
import { homedir } from 'node:os'
import { antigravityRequest, antigravityResult } from './antigravity.mjs'
import { Office, agents, check, artifact } from './office.mjs'
import { connect } from './bridge.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
function binary(id){
  const exe=id+(process.platform==='win32'?'.exe':'')
  return (process.env.PATH||'').split(delimiter).filter(Boolean).map(d=>join(d,exe)).find(p=>existsSync(p))
}
function codexPath(){
  const path=binary('codex')
  if(path||process.platform!=='win32')return path
  try{
    const dir=execFileSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command','(Get-AppxPackage OpenAI.Codex).InstallLocation'],{encoding:'utf8',timeout:7000,windowsHide:true}).trim()
    const exe=join(dir,'app','resources','codex.exe')
    if(dir&&existsSync(exe))return exe
  }catch{}
}
const agy=join(homedir(),'.gemini','bin',process.platform==='win32'?'agy.exe':'agy')
const engines={codex:codexPath(),antigravity:existsSync(agy)?agy:binary('agy')}
function localProxy(){
  if(process.platform!=='win32'||process.env.HTTPS_PROXY||process.env.ALL_PROXY)return
  try{
    const read=name=>execFileSync(join(process.env.SystemRoot,'System32','reg.exe'),
      ['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings','/v',name],
      {encoding:'utf8',windowsHide:true,timeout:3000,stdio:['ignore','pipe','ignore']}).trim()
    if(!/\s0x1$/.test(read('ProxyEnable')))return
    const proxy=read('ProxyServer').match(/\s(127\.0\.0\.1:\d{1,5})$/)?.[1]
    if(proxy)return 'http://'+proxy
  }catch{}
}
const model=process.env.OFFICE_MODEL, endpoint=process.env.OFFICE_ENDPOINT
async function execute(name,prompt,signal){
  if(name==='model'){
    check(endpoint&&model,'启动前设置 OFFICE_ENDPOINT 和 OFFICE_MODEL')
    const u=new URL(endpoint)
    check(u.protocol==='https:'||['localhost','127.0.0.1'].includes(u.hostname),'仅允许本机或 HTTPS 模型地址')
    const headers={'Content-Type':'application/json'}
    if(process.env.OFFICE_KEY)headers.Authorization='Bearer '+process.env.OFFICE_KEY
    const response=await fetch(u,{method:'POST',headers,redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(180000)]),
      body:JSON.stringify({model,stream:false,messages:[{role:'user',content:prompt}]})})
    check(response.ok,'模型请求失败，HTTP '+response.status)
    return (await response.json()).choices?.[0]?.message?.content
  }
  check(engines[name],'未在服务进程的 PATH 中找到 '+agents[name])
  const ag=name==='antigravity'
  const {args,input}=ag?antigravityRequest(prompt):{input:prompt,args:['exec','--sandbox','read-only','--ephemeral','--skip-git-repo-check','--ignore-user-config',
    '--no-subagents','--no-read-memories','--web-search','disabled','--disable','shell_tool','--disable','unified_exec',
    '--disable','apps','--disable','plugins','--color','never','-']}
  const env={...process.env}
  for(const key of ['OFFICE_KEY','OFFICE_ENDPOINT','OFFICE_MODEL'])delete env[key]
  if(name==='codex'||ag){
    const proxy=localProxy()
    if(proxy)Object.assign(env,{HTTPS_PROXY:proxy,HTTP_PROXY:proxy,NO_PROXY:env.NO_PROXY||'localhost,127.0.0.1'})
    for(const key of Object.keys(env))if(/^CODEX_(THREAD|MCP_PARENT|TASK_|SESSION_|APP_TOOLS|TOOL_CALL)/.test(key))delete env[key]
  }
  return new Promise((ok,fail)=>{
    const child=spawn(engines[name],args,{cwd:join(root,'.data','work'),env,windowsHide:true,signal,timeout:180000,shell:false})
    let out='',reason='',network=false
    child.on('error',()=>fail(new Error(agents[name]+' 进程中断或无法启动')))
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      out+=chunk
      if(out.length>(ag?4*1024*1024:33000)){reason='输出过长，请缩小任务范围';child.kill()}
    })
    child.stderr.on('data',chunk=>{
      if(/timed out|connection refused|error sending request|network is unreachable|failed to connect/i.test(String(chunk)))network=true
      if(/\b401\b|unauthorized|not logged in|login required|authentication required|unauthenticated/i.test(String(chunk)))reason='请先登录对应 CLI'
      if(/rate limit exceeded|quota exceeded|\b429\b/i.test(String(chunk)))reason='额度或请求频率受限'
    })
    child.stdin.on('error',()=>{})
    child.stdin.end(input)
    child.on('close',(code,sig)=>{
      if(ag&&out.trim()&&!sig){
        try{
          const result=antigravityResult(out)
          if(code===0)return ok(result)
        }catch(e){if(!reason&&!network)return fail(e)}
      }
      if(!ag&&code===0&&out.trim()&&out.length<=33000)ok(out)
      else fail(new Error(agents[name]+' · '+(reason||(network?'模型连接失败，请核对本机网络与代理':sig?'执行超时或被中断':'调用失败（'+code+'），请检查版本、登录与网络'))))
    })
  })
}
export function createServer(dir=join(root,'.data'),runner=execute,auto=[]){
  mkdirSync(join(dir,'work'),{recursive:true})
  const path=join(dir,'tasks.json')
  const readJobs=file=>{
    const rows=JSON.parse(readFileSync(file,'utf8'))
    check(Array.isArray(rows),'无效的任务记录')
    return rows
  }
  let jobs=[]
  if(existsSync(path)){
    try{jobs=readJobs(path)}
    catch(error){
      if(!existsSync(path+'.bak'))throw error
      jobs=readJobs(path+'.bak')
      renameSync(path,path+'.damaged-'+Date.now())
      writeFileSync(path,JSON.stringify(jobs),{mode:0o600,flush:true})
      console.warn('已保留损坏的任务文件并从本机备份恢复')
    }
  }else if(existsSync(path+'.bak'))jobs=readJobs(path+'.bak')
  const office=new Office(jobs,jobs=>{
    const json=JSON.stringify(jobs)
    writeFileSync(path+'.tmp',json,{mode:0o600,flush:true})
    renameSync(path+'.tmp',path)
    writeFileSync(path+'.bak.tmp',json,{mode:0o600,flush:true})
    renameSync(path+'.bak.tmp',path+'.bak')
  },runner)
  const files={'/':'index.html','/desk.js':'desk.js','/scene.js':'scene.js','/style.css':'style.css',
    '/round.js':'node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js',
    '/three.module.js':'node_modules/three/build/three.module.js','/three.core.js':'node_modules/three/build/three.core.js'}
  let bridge
  const server=http.createServer(async(req,res)=>{
    const send=(obj,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(obj))
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    const host='127.0.0.1:'+req.socket.localPort
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)
      return send({error:'仅限本机同源访问'},403)
    try{
      const url=new URL(req.url,'http://'+host), route=url.pathname
      const external=req.headers['sec-fetch-site']==='cross-site'
      if(external&&req.url!=='/'){
        // Only a user-activated, top-level browser download of an automatic
        // delivery. Never allow cross-site fetch, frame, job list or mutation.
        const nav=req.method==='GET'&&route==='/api/file'&&req.headers['sec-fetch-mode']==='navigate'&&
          req.headers['sec-fetch-dest']==='document'&&req.headers['sec-fetch-user']==='?1'
        const job=nav&&office.jobs.find(j=>j.id===url.searchParams.get('id'))
        if(!job||job.source!=='muse'||job.status!=='done')return send({error:'仅限本机同源访问'},403)
      }
      if(req.method==='GET'&&Object.hasOwn(files,route)){
        const file=files[route]
        let body=readFileSync(join(root,file))
        if(route==='/round.js')body=body.toString().replace("from 'three'","from './three.module.js'")
        res.writeHead(200,{'Content-Type':({'js':'text/javascript','html':'text/html','css':'text/css'})[file.split('.').pop()]+'; charset=utf-8'})
        return res.end(body)
      }
      if(req.method==='GET'&&route==='/api/jobs')return send({jobs:office.jobs,bridge:bridge?.status,tools:{
        muse:bridge?.status.state||'未开启自动调度',antigravity:engines.antigravity?'检测到 CLI':'未发现',model:model&&endpoint?'已配置':'未配置',
        desk:'本地可用',codex:engines.codex?'检测到 CLI':'未发现'
      }})
      if(req.method==='GET'&&route==='/api/file'){
        const job=office.jobs.find(j=>j.id===url.searchParams.get('id'))
        check(job?.status==='done','尚未交付')
        const {name,mime,body}=artifact(job)
        res.writeHead(200,{'Content-Type':mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name)})
        return res.end(body)
      }
      if(req.method==='POST'&&['/api/jobs','/api/action'].includes(route)){
        check(req.headers.origin==='http://'+host&&req.headers['content-type']==='application/json','请求来源或类型不正确')
        let raw=''
        req.setEncoding('utf8')
        for await(const part of req){raw+=part;check(raw.length<=70000,'请求过长')}
        const input=JSON.parse(raw)
        if(route==='/api/jobs')return send({id:office.add(input).id})
        office.action(input)
        return send({ok:true})
      }
      send({error:'无此路径'},404)
    }catch(e){send({error:e.code?'服务读写失败，请检查目录和文件权限':e.message},400)}
  })
  server.once('listening',()=>{
    if(process.platform==='win32'&&auto.length){
      const tools=['codex','antigravity','desk'].filter(k=>auto.includes(k)&&
        (k==='desk'||engines[k]))
      bridge=connect(office,tools)
    }
  })
  server.once('close',()=>bridge?.stop())
  return server
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.OFFICE_PORT||3840)
  const settings=join(root,'.data','auto.json')
  const auto=existsSync(settings)?JSON.parse(readFileSync(settings,'utf8').replace(/^\uFEFF/,'')).tools:[]
  check(Array.isArray(auto),'auto.json 的 tools 必须是数组')
  const base='http://127.0.0.1:'+port
  const existing=await fetch(base+'/api/jobs',{signal:AbortSignal.timeout(2000)}).catch(()=>null)
  if(existing)throw Error('端口已在使用，请先关闭旧服务。')
  createServer(undefined,undefined,auto).listen(port,'127.0.0.1',()=>console.log(base))
}
