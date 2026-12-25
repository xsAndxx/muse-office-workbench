import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {dispatch} from './dispatch.mjs'

const helper=fileURLToPath(new URL('./muse-channel.ps1',import.meta.url))
const states={window:'请打开 Muse 桌面窗口',route:'请打开原管理工作台',frame:'等待空间加载',fields:'等待自动调度框',pattern:'无法读写调度框',oversize:'派单过长',busy:'等待 Muse 读取',stale:'任务已更新'}
export function connect(office,tools){
  const status={state:'正在连接',tools,seen:0}
  let closed=false,worker,timer,watchdog,acknowledged='',previous=''
  const receipts=new Map()
  function set(state){
    status.state=states[state]||state
    if(previous!==status.state){
      previous=status.state
      console.log('[Muse] '+status.state)
    }
  }
  function launch(){
    if(closed)return
    const shell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
    worker=spawn(shell,['-NoLogo','-NonInteractive','-NoProfile','-File',helper],
      {windowsHide:true,stdio:['pipe','pipe','ignore'],env:{SystemRoot:process.env.SystemRoot,
        PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP,USERPROFILE:process.env.USERPROFILE,
        LOCALAPPDATA:process.env.LOCALAPPDATA,APPDATA:process.env.APPDATA}})
    worker.on('error',()=>set('Windows 接口启动失败'))
    worker.stdin.on('error',()=>{})
    worker.once('close',()=>{
      clearTimeout(timer);clearTimeout(watchdog)
      if(!closed){set('Windows 接口已断开，等待重连');timer=setTimeout(launch,8000)}
    })
    const send=line=>{
      if(closed||worker.exitCode!==null)return
      worker.stdin.write(line+'\n')
      watchdog=setTimeout(()=>worker.kill(),18000)
    }
    const write=packet=>send('write '+Buffer.from(JSON.stringify(packet)).toString('base64'))
    createInterface({input:worker.stdout}).on('line',line=>{
      clearTimeout(watchdog)
      if(closed)return
      let delay=1600
      if(line.startsWith('data ')){
        try{
          const orders=JSON.parse(Buffer.from(line.slice(5),'base64').toString('utf8'))
          if(!Array.isArray(orders))throw Error()
          status.seen=Date.now()
          for(const id of receipts.keys())if(!orders.some(o=>o?.id===id))receipts.delete(id)
          const result=dispatch(office,orders,tools)
          const head=orders[0]?.id||''
          if(!head)acknowledged=''
          if(result){
            if(Date.now()-(receipts.get(result.id)||0)>15000){
              receipts.set(result.id,Date.now())
              return write(result)
            }
          }else if(head&&head!==acknowledged){
            acknowledged=head
            return write({v:1,status:'online',tools})
          }
          set('自动调度在线')
        }catch{set('无法解析派单或保存任务')}
      }else if(line==='sent')set('自动调度在线')
      else {
        set(states[line]||(/^unavailable \d+$/.test(line)?'窗口切换中 '+line.split(' ')[1]:'等待连接'))
        delay=3000
      }
      timer=setTimeout(()=>send('read'),delay)
    })
    send('read')
  }
  launch()
  return {status,stop(){closed=true;clearTimeout(timer);clearTimeout(watchdog);worker?.kill()}}
}
