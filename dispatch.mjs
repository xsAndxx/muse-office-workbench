import {active,check,agents} from './office.mjs'

const ai=['codex','antigravity']
const supported=[...ai,'desk']
const verb='(?:交给|安排|指定|调用|使用|派给|找|请|由|让|给|用)?\\s*@?'
const negative=new RegExp('(?:不要|不用|无需|别|禁止|不再|排除|跳过|不需要|不|without\\s*)'+verb+'$','i')
const single=new RegExp('(?:仅限|仅|只|只需)'+verb+'$')
const sequenceWord=new RegExp('(?:先|再|然后|最后|接着)'+verb+'$')

// Keep Muse's semantic choice. Only explicit instructions in the user's
// own words can override it. Never route on a generated draft or AI output.
function route(text,plan){
  if(!plan.length)return plan
  const source=text.replace(/“[^”]*”|「[^」]*」|"[^"]*"/g,' ')
  const excluded=new Set(),named=[],only=new Set()
  check(!/(?:只|仅)(?:让|用|由|交给)?\s*Muse\b/i.test(source),'已指定仅 Muse 处理，未调用外部 AI')
  let ordered=false,previousEnd=0,previousExcluded=false
  for(const m of source.matchAll(/\b(?:codex|antigravity|ag)\b|反重力/gi)){
    const name=m[0].toLowerCase()==='codex'?'codex':'antigravity'
    const before=source.slice(Math.max(0,m.index-24),m.index).trimEnd()
    const after=source.slice(m.index+m[0].length).trimStart()
    const joined=previousEnd>0&&/^\s*(?:和|及|与|、|或|或者|以及|\+|&|\/)\s*$/.test(source.slice(previousEnd,m.index))
    previousEnd=m.index+m[0].length
    if(negative.test(before)||(joined&&previousExcluded)
      ||/^(?:不要参与|不参与|不用参与|别参与)/.test(after)){
      excluded.add(name)
      previousExcluded=true
      continue
    }
    previousExcluded=false
    if(joined&&named.length&&!named.includes(name))named.push(name)
    const exclusive=single.test(before)||/^only$/i.test(before)
    const sequence=sequenceWord.test(before)||/^(?:先|再|最后)/.test(after)
    if(exclusive)only.add(name)
    if(sequence)ordered=true
    if(exclusive||sequence||/(?:交给|安排|指定|调用|使用|派给|找|请|由|让|给|用|@)$/.test(before)
        ||/^(?:负责|来|撰写|写|做|出稿|复核|审核|检查|润色|设计|处理|执行|生成|验证)/.test(after))
      if(!named.includes(name))named.push(name)
  }
  check(only.size<=1&&![...only].some(k=>excluded.has(k)),'指定工具互相冲突，请明确执行方')
  if(only.size&&named.length<2)return [...only]
  const allowed=ai.filter(k=>!excluded.has(k))
  check(allowed.length,'已排除全部外部 AI，请改用仅 Muse 处理')
  if(excluded.size)return allowed
  if(named.length===2&&ordered)return named
  if(/(?:双\s*AI|两(?:个|位|者|边)\s*(?:AI)?)\s*(?:一起|协作|合作|互审|复核)/i.test(source)
    && !/(?:不|别|禁止|无需)/.test(source))
    return plan.length===2?plan:[...new Set([...named,...plan,...ai])]
  if(named.length&&plan.length===1)return named
  return plan
}

// Only the local bridge can mark a job as originating in Muse. Never accept
// that claim from the HTTP client or read an order from an ordinary chat.
export function prepare(order,tools){
  const {id,text,draft='',format='md'}=order
  check(order.v===1 && typeof id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id),'派单编号或版本无效')
  check(typeof text==='string' && text.trim() && text.length<=12000,'任务须为 1–12000 字')
  check(typeof draft==='string' && draft.length<=16000,'初稿最多 16000 字')
  check(['md','csv'].includes(format),'自动交付仅支持 Markdown 或 CSV')
  const chain=order.agents
  check(Array.isArray(chain)&&chain.length>0&&chain.length<=3&&new Set(chain).size===chain.length,'执行步骤为空、重复或超限')
  check(chain.every(k=>supported.includes(k)),'此工具不能自动执行')
  check(!chain.includes('desk')||chain.at(-1)==='desk','文件工具须在最后一步')
  const models=route(text,chain.filter(k=>k!=='desk'))
  for(const k of models)check(tools.includes(k),agents[k]+' 未启用或未安装')
  check(tools.includes('desk'),'本机文件工具未启用')
  return {id,text:text.trim(),draft:draft.trim(),format,agents:[...models,'desk']}
}

export function dispatch(office,orders,tools,now=Date.now()){
  if(!Array.isArray(orders)||orders.length>50)return
  for(const order of orders){
    const id=order?.id
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))continue
    const receipt=(report,status='blocked')=>({v:1,id,status,report})
    try{
      const job=office.jobs.find(j=>j.id===id)
      const plan=prepare(order,job?supported:tools)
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
