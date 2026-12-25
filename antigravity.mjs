// A fresh, non-interactive turn. All variable content travels over stdin.
export function antigravityRequest(prompt){
  const deny=['command','unsandboxed','read_file','write_file','read_url','execute_url','mcp'].map(k=>k+'(*)')
  const args=['--input-format','stream-json','--output-format','stream-json',
    '--mode','plan','--no-server','--disable-slash-commands','--print-timeout','165s',
    '--settings',JSON.stringify({permissions:{deny}})]
  const input=JSON.stringify({event:'user',message:{content:prompt}})+'\n'
  return {args,input}
}

export function antigravityResult(raw){
  const invalid='Antigravity 未返回有效终稿，请检查客户端版本及登录状态'
  let events
  try{events=raw.split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s))}
  catch{throw Error(invalid)}
  const results=events.filter(e=>e?.event==='result')
  if(results.length!==1)throw Error(invalid)
  const r=results[0].result
  if(r?.status!=='SUCCESS'||typeof r.response!=='string'||!r.response.trim()){
    const error=JSON.stringify(r||{})
    if(/quota|rate.limit|resource.exhausted|429/i.test(error))throw Error('Antigravity 额度或请求频率受限')
    if(/unauthenticated|authentication required|login required|401/i.test(error))throw Error('请先登录 Antigravity CLI')
    if(/permission|denied/i.test(error))throw Error('Antigravity 未获所需权限，仅支持文本任务')
    throw Error(invalid)
  }
  return r.response.trim()
}
