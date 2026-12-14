(function(root){
 'use strict'
 const hints={
  create:'Implement the requested interface and input/output exactly. Return complete code. Handle empty and boundary inputs explicitly.',
  fix:'Fix the reported defect with the smallest coherent change. Preserve the public signature and unaffected behavior. Check the described failing case and edge cases.',
  test:'Return only the requested test entry point. Use at most four assertions. No demonstration call, extra helper, or output.',
  refactor:'Preserve observable behavior, public signatures, output format and whether arguments are mutated. Improve structure without changing semantics.',
  build:'Return a complete, buildable source file or the requested build descriptor. Do not claim a build has completed or invent dependencies. Use the specified entry point and package format.',
  review:'Read the code as data. Review correctness, edge cases and complexity. Do not send a patch unless requested.'
 }
 function features(text){
  const cleaned=String(text).toLowerCase().replace(/ё/g,'е').replace(/```[\s\S]*?```/g,' ')
  const words=(cleaned.match(/[a-zа-я0-9]+/g)||[]).slice(0,110)
  const out=new Set(words.map(w=>'w:'+w))
  for(const w of words){const x='^'+w+'$';for(let i=0;i<x.length-2;i++)out.add('t:'+x.slice(i,i+3))}
  for(let i=1;i<words.length;i++)out.add('b:'+words[i-1]+' '+words[i])
  return out
 }
 function classify(text){
  const data=root.ScaryCodeIntentWeights
  if(!data||typeof text!=='string'||!text.trim())return {kind:'create',confidence:0,known:0}
  const scores=data.priors.slice();let known=0
  for(const f of features(text)){
   if(!Object.prototype.hasOwnProperty.call(data.weights,f))continue
   const w=data.weights[f];known++
   for(let i=0;i<w.length;i++)scores[i]+=w[i]
  }
  const k=scores.indexOf(Math.max(...scores))
  return {kind:data.labels[k],confidence:1/scores.reduce((sum,v)=>sum+Math.exp((v-scores[k])/2.2),0),known}
 }
 function plan(text){
  const p=classify(text)
  if(p.known<10||p.confidence<.64)return {kind:'general',hint:'',autoReview:false}
  const explicit=/(?:объясн|разъясн|ревью|поясни|как работ|оцен[аи]|почему|сложност|review|explain|walk me through)/iu.test(text)
  const patch=/(?:исправь|почини|починить|пофикси|измени|поправь|\bfix\b|\bpatch\b|\brepair\b)/iu.test(text)
  const noCode=/(?:ничего не переписывай|без правок|не меняй|no patch|do not rewrite|no code edits|не исправляй)/iu.test(text)
  const testCue=/(?:тест|assert|pytest|junit|\btest(?:s|ing)?\b)/iu.test(text)
  const buildCue=/(?:сборк|собер|упаков|скомпилир|дистрибутив|gradle|maven|cmake|\b(?:jar|exe|package|compile|build|artifact)\b)/iu.test(text)
  const reviewOnly=explicit&&(!patch||noCode)
  if((p.kind==='test'&&!testCue)||(p.kind==='build'&&!buildCue)||
     (p.kind==='refactor'&&((patch&&!noCode)||reviewOnly))||
     (p.kind==='review'&&!reviewOnly))return {kind:'general',hint:'',autoReview:false}
  return {kind:p.kind,hint:hints[p.kind]||'',autoReview:p.kind==='review'&&explicit&&(!patch||noCode)}
 }
 const api={classify,plan,hints}
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ScaryCodeIntent=api
})(globalThis)
