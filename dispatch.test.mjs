import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {Office,artifact} from './office.mjs'
import {dispatch,prepare} from './dispatch.mjs'

const tools=['codex','desk']
const sample={v:1,id:'task-alpha',text:'整理成一行',draft:'会议要点',agents:['codex'],format:'md'}
const make=run=>new Office([],()=>{},run)
test('自动接收初稿、复核、生成文件并按编号报告，刷新不重复调用',async()=>{
  let runs=0
  const o=make(async(name,prompt)=>{
    runs++
    assert.equal(name,'codex')
    assert.match(prompt,/整理成一行/)
    assert.match(prompt,/会议要点/)
    return '核对后的一行'
  })
  const poll=()=>dispatch(o,[sample],tools)
  assert.equal(poll(),undefined)
  assert.equal(poll(),undefined)
  await tick()
  const receipt={v:1,id:sample.id,status:'done',report:'核对后的一行'}
  assert.deepEqual(poll(),receipt)
  assert.deepEqual(o.jobs[0].steps.map(s=>s.name),tools)
  assert.match(artifact(o.jobs[0]).body,/核对后的一行/)
  const saved=JSON.parse(JSON.stringify(o.jobs))
  const restarted=new Office(saved,()=>{},()=>assert.fail())
  assert.deepEqual(dispatch(restarted,[sample],tools),receipt)
  assert.equal(runs,1)
})
test('不接受未授权选项、非法顺序、超限内容或手动交接',()=>{
  for(const agents of [['antigravity'],['muse'],['model'],['removed'],['desk','codex'],['codex','codex'],['shell']])
    assert.throws(()=>prepare({...sample,agents},tools))
  assert.throws(()=>prepare(sample,['desk']))
  assert.throws(()=>prepare({...sample,draft:'x'.repeat(16001)},tools))
  assert.throws(()=>prepare({...sample,format:'exe'},tools))
  assert.throws(()=>prepare({...sample,id:'../jobs'},tools))
})
test('编号碰撞不能读取本地任务结果，也不覆盖原记录',()=>{
  const o=make(()=>assert.fail())
  const local=o.add({...sample,agents:['desk'],text:'本地资料',source:'muse'})
  assert.equal(local.source,undefined)
  const reply=dispatch(o,[sample],tools)
  assert.equal(reply.status,'blocked')
  assert.doesNotMatch(reply.report,/本地资料/)
  assert.equal(o.jobs.length,1)
})
test('自动 CSV 直接使用初稿，修改同号请求不回传旧结果',()=>{
  const o=make(()=>assert.fail())
  const msg={...sample,agents:['desk'],format:'csv',draft:'内容\t状态\n计划\t已确认'}
  dispatch(o,[msg],tools)
  assert.match(artifact(o.jobs[0]).body,/计划,已确认/)
  assert.equal(artifact(o.jobs[0]).name,'Muse-task-alpha.csv')
  assert.equal(dispatch(o,[{...msg,draft:'替换'}],tools).status,'blocked')
})
test('工具报错只返回受阻，不反复提交，未完成步骤不冒充成稿',async()=>{
  let count=0
  const o=make(async()=>{count++;throw Error('连接中断')})
  dispatch(o,[sample],tools)
  await tick()
  for(let n=0;n<3;n++)assert.deepEqual(dispatch(o,[sample],tools),
    {v:1,id:sample.id,report:'连接中断',status:'blocked'})
  assert.equal(count,1)
  assert.equal(o.jobs[0].steps.length,0)
})
test('空队列和异常输入不能创建任务，政策上限后拒绝新调用',()=>{
  const o=make(()=>assert.fail())
  for(const input of [[],null,{},[null],[{}]])dispatch(o,input,tools)
  assert.equal(o.jobs.length,0)
  const msg={...sample,agents:['desk']}
  for(let n=0;n<10;n++)dispatch(o,[{...msg,id:'task-'+n}],tools)
  assert.equal(dispatch(o,[msg],tools).status,'blocked')
  assert.equal(o.jobs.length,10)
})
