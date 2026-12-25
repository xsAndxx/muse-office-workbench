import http from 'node:http'
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { join, resolve, delimiter } from 'node:path'
import { Office, agents, check, artifact } from './office.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
function binary(id){
  const exe=id+(process.platform==='win32'?'.exe':'')
  return (process.env.PATH||'').split(delimiter).filter(Boolean).map(d=>join(d,exe)).find(p=>existsSync(p))
}
const engines={codex:binary('codex'),claude:binary('claude')}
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
  const args=name==='codex'?['exec','--sandbox','read-only','--ephemeral','--skip-git-repo-check','--ignore-user-config','--no-subagents','--color','never','-']:
    ['-p','--tools','','--strict-mcp-config','--no-session-persistence','--permission-mode','dontAsk','--output-format','text']
  const env={...process.env}
  for(const key of ['OFFICE_KEY','OFFICE_ENDPOINT','OFFICE_MODEL'])delete env[key]
  return new Promise((ok,fail)=>{
    const child=spawn(engines[name],args,{cwd:join(root,'.data','work'),env,windowsHide:true,signal,timeout:180000,shell:false})
    let out='',reason=''
    child.on('error',()=>fail(new Error(agents[name]+' 进程中断或无法启动')))
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      out+=chunk
      if(out.length>33000){reason='输出过长，请缩小任务范围';child.kill()}
    })
    child.stderr.on('data',chunk=>{
      if(/401|unauthorized|not logged in|login required|sign in/i.test(String(chunk)))reason='请先在客户端登录'
      if(/rate limit|quota exceeded|429/i.test(String(chunk)))reason='额度或请求频率受限'
    })
    child.stdin.on('error',()=>{})
    child.stdin.end(prompt)
    child.on('close',(code,sig)=>{
      if(code===0&&!reason)ok(out)
      else fail(new Error(agents[name]+' · '+(reason||(sig?'执行超时或被中断':'调用失败（'+code+'），请检查版本、登录与网络'))))
    })
  })
}
export function createServer(dir=join(root,'.data'),runner=execute){
  mkdirSync(join(dir,'work'),{recursive:true})
  const path=join(dir,'tasks.json')
  const office=new Office(existsSync(path)?JSON.parse(readFileSync(path,'utf8')):[],jobs=>{
    writeFileSync(path+'.tmp',JSON.stringify(jobs),{mode:0o600})
    renameSync(path+'.tmp',path)
  },runner)
  const files={'/':'index.html','/desk.js':'desk.js','/scene.js':'scene.js','/style.css':'style.css',
    '/round.js':'node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js',
    '/three.module.js':'node_modules/three/build/three.module.js','/three.core.js':'node_modules/three/build/three.core.js'}
  return http.createServer(async(req,res)=>{
    const send=(obj,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(obj))
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    const host='127.0.0.1:'+req.socket.localPort
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host||
      req.headers['sec-fetch-site']==='cross-site'&&req.url!=='/')return send({error:'仅限本机同源访问'},403)
    try{
      const url=new URL(req.url,'http://'+host), route=url.pathname
      if(req.method==='GET'&&Object.hasOwn(files,route)){
        const file=files[route]
        let body=readFileSync(join(root,file))
        if(route==='/round.js')body=body.toString().replace("from 'three'","from './three.module.js'")
        res.writeHead(200,{'Content-Type':({'js':'text/javascript','html':'text/html','css':'text/css'})[file.split('.').pop()]+'; charset=utf-8'})
        return res.end(body)
      }
      if(req.method==='GET'&&route==='/api/jobs')return send({jobs:office.jobs,tools:{
        muse:'空间交接',antigravity:'客户端交接',model:model&&endpoint?'已配置':'未配置',
        desk:'本地可用',codex:engines.codex?'检测到 CLI':'未发现',claude:engines.claude?'检测到 CLI':'未发现'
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
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.OFFICE_PORT||3840)
  createServer().listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
}
