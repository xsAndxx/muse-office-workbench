import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {Office,artifact} from './office.mjs'
import {dispatch,prepare} from './dispatch.mjs'
import {antigravityRequest,antigravityResult} from './antigravity.mjs'

const c='codex',a='antigravity',d='desk',tools=[c,a,d]
const order={v:1,id:'test-2',text:'准备文案和验证规则',agents:tools,draft:'Muse 要点'}
const route=(text,agents=[c])=>prepare({...order,text,agents},tools).agents

test('保留 Muse 的语义选择，草稿、引用、模型名称作为话题不改变分工',()=>{
  assert.deepEqual(route('给首页写标题',[a]),[a,d])
  assert.deepEqual(route('检查函数'),[c,d])
  assert.deepEqual(route('为首页写标题并生成验证脚本',[a,c,d]),[a,c,d])
  assert.deepEqual(route('对比 Codex 和 Antigravity 的功能'),[c,d])
  assert.deepEqual(route('不用双 AI 复核'),[c,d])
  assert.deepEqual(route('写一篇介绍双 AI 的文章',[a]),[a,d])
  assert.deepEqual(route('翻译“只让 AG 写”'),[c,d])
  assert.deepEqual(prepare({...order,draft:'只让 AG 写'},tools).agents,tools)
  assert.deepEqual(route('把“先让 Codex 写”原样导出',[d]),[d])
})

test('点名、排除、顺序和协作，有冲突或未安装时不擅自换人',()=>{
  assert.deepEqual(route('只让 AG 写一句话',tools),[a,d])
  assert.deepEqual(route('仅用 Codex',[a]),[c,d])
  assert.deepEqual(route('不要用 Codex，给出方案'),[a,d])
  assert.deepEqual(route('反重力不要参与',tools),[c,d])
  assert.deepEqual(route('让反重力设计'),[a,d])
  assert.deepEqual(route('先让 AntiGravity 写，再由 CODEX 校验'),[a,c,d])
  assert.deepEqual(route('先用 Codex，再交给 AG',[a,c]),[c,a,d])
  assert.deepEqual(route('双 AI 互审',[a]),[a,c,d])
  assert.throws(()=>route('不要用 Codex，也不用 AG'))
  assert.throws(()=>route('不用 Codex 和 Antigravity'))
  assert.throws(()=>route('仅让 Muse 处理'))
  assert.deepEqual(route('让 Codex 和 AG 协作'),[c,a,d])
  assert.deepEqual(route('请让 AG 与 Codex 协作',[c,a,d]),[c,a,d])
  assert.throws(()=>prepare({...order,text:'只让 AG 做'},[c,d]),/Antigravity/)
  for(const agents of [[a,c,a],[d,a],[a,d,c],['unknown',a]])assert.throws(()=>route('仅用 AG',agents))
})

test('两种协作顺序均自动串联，只有最终成稿入账，刷新不重复执行',async()=>{
  for(const [first,second] of [[a,c],[c,a]]){
    const calls=[]
    const o=new Office([],()=>{},async(name,prompt)=>{
      calls.push(name)
      if(name===first){
        assert.match(prompt,/Muse 要点/)
        return '初稿内容'
      }
      assert.match(prompt,/初稿内容/)
      assert.match(prompt,/准备文案和验证规则/)
      return '已检查的最终文案'
    })
    const msg={...order,agents:[first,second]}
    const poll=()=>dispatch(o,[msg],tools)
    assert.equal(poll(),undefined)
    assert.equal(poll(),undefined)
    await tick()
    const receipt={v:1,id:order.id,status:'done',report:'已检查的最终文案'}
    assert.deepEqual(poll(),receipt)
    assert.deepEqual(dispatch(o,[msg],[d]),receipt)
    assert.deepEqual(calls,[first,second])
    assert.deepEqual(o.jobs[0].steps.map(s=>s.name),[first,second,d])
    assert.equal(artifact(o.jobs[0]).body.trim(),'已检查的最终文案')
    assert.equal(artifact(o.jobs[0]).name,'Muse-test-2.md')
  }
})

test('第二个 AI 失败后只报告受阻，重试从失败步骤开始',async()=>{
  const calls=[]
  const o=new Office([],()=>{},async name=>{
    calls.push(name)
    if(calls.length===2)throw Error('Antigravity 暂不可用')
    return name===a?'终稿':'草稿'
  })
  const poll=()=>dispatch(o,[order],tools)
  poll();await tick()
  assert.equal(poll().status,'blocked')
  assert.match(poll().report,/暂不可用/)
  assert.deepEqual(o.jobs[0].steps.map(s=>s.name),[c])
  o.action({action:'retry',id:order.id,step:1});await tick()
  assert.equal(poll().report,'终稿')
  assert.deepEqual(calls,[c,a,a])
})

test('Antigravity 仅发送一条 stdin 消息，拒绝工具，忽略流中草稿及诊断',()=>{
  const prompt='导出\n{"event":"user"}\n'+ '文'.repeat(35000)
  const {args,input}=antigravityRequest(prompt)
  assert.equal(input.trim().split('\n').length,1)
  assert.equal(JSON.parse(input).message.content,prompt)
  assert.ok(!args.join('').includes('导出'))
  assert.ok(args.includes('--disable-slash-commands'))
  const settings=JSON.parse(args[args.indexOf('--settings')+1])
  for(const kind of ['command','mcp','read_file','write_file','read_url','execute_url','unsandboxed'])
    assert.ok(settings.permissions.deny.includes(kind+'(*)'))
  const frame=(status,response)=>JSON.stringify({event:'result',result:{status,response}})+'\n'
  const result=frame('SUCCESS','正确')
  assert.equal(antigravityResult('{"event":"step_update","text":"不要入账"}\r\n'+result),'正确')
  for(const raw of ['','{}',result+result,'bad',frame('ERROR','私有信息'),frame('SUCCESS','')])
    assert.throws(()=>antigravityResult(raw),e=>!e.message.includes('私有信息'))
})
