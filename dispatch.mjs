import {active,check,agents} from './office.mjs'

// Only the local bridge can mark a job as originating in Muse. Never accept
// that claim from the HTTP client or read an order from an ordinary chat.
export function prepare(order,tools){
  const {id,text,draft='',format='md'}=order
  check(order.v===1 && typeof id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id),'派单编号或版本无效')
  check(typeof text==='string' && text.trim() && text.length<=12000,'任务须为 1–12000 字')
  check(typeof draft==='string' && draft.length<=16000,'初稿最多 16000 字')
  check(['md','csv'].includes(format),'自动交付仅支持 Markdown 或 CSV')
  const chain=order.agents
  check(Array.isArray(chain)&&chain.length>0&&chain.length<=2&&new Set(chain).size===chain.length,'执行步骤为空、重复或超限')
  for(const k of chain){
    check(['codex','desk'].includes(k),'此工具不能自动执行')
    check(tools.includes(k),agents[k]+' 未启用或未安装')
  }
  check(!chain.includes('desk')||chain.at(-1)==='desk','文件工具须在最后一步')
  check(tools.includes('desk'),'本机文件工具未启用')
  return {id,text:text.trim(),draft:draft.trim(),format,agents:chain.includes('desk')?chain:[...chain,'desk']}
}

export function dispatch(office,orders,tools,now=Date.now()){
  if(!Array.isArray(orders)||orders.length>50)return
  for(const order of orders){
    const id=order?.id
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))continue
    const receipt=(report,status='blocked')=>({v:1,id,status,report})
    try{
      const job=office.jobs.find(j=>j.id===id)
      const plan=prepare(order,job?['codex','desk']:tools)
      if(job){
        check(job.source==='muse'&&job.text===plan.text&&job.draft===plan.draft&&
          job.format===plan.format&&job.agents.join()===plan.agents.join(),'任务编号冲突，未发送其他任务的结果')
        if(active.includes(job.status))continue
        return receipt(job.report,job.status==='done'?'done':'blocked')
      }
      const recent=office.jobs.filter(j=>j.source==='muse'&&now-j.created<600000)
      if(recent.length>=10)return receipt('十分钟内已接收十单，已暂停新增调用。请稍后重新派发。')
      if(office.jobs.some(j=>j.source==='muse'&&active.includes(j.status)))continue
      office.add(plan,true)
    }catch(e){return receipt(e.code?'本机服务读写失败':e.message)}
  }
}
