(function(root){
 'use strict'
 function features(s){
  const words=(String(s).toLowerCase().replace(/ё/g,'е').match(/[a-zа-я0-9]+/g)||[]).slice(0,110)
  const out=new Set(words.map(w=>'w:'+w))
  for(const w of words){const x='^'+w+'$';for(let i=0;i<x.length-2;i++)out.add('t:'+x.slice(i,i+3))}
  for(let i=1;i<words.length;i++)out.add('b:'+words[i-1]+' '+words[i])
  return out
 }
 function classify(text){
  const data=root.ScaryBuildTargetWeights
  if(!data||typeof text!=='string'||!text.trim())return {kind:'other',confidence:0,known:0}
  const scores=data.priors.slice();let known=0
  for(const f of features(text)){
   if(!Object.prototype.hasOwnProperty.call(data.weights,f))continue
   const w=data.weights[f];known++
   for(let i=0;i<w.length;i++)scores[i]+=w[i]
  }
  const k=scores.indexOf(Math.max(...scores))
  return {kind:data.labels[k],confidence:1/scores.reduce((sum,v)=>sum+Math.exp((v-scores[k])/2.2),0),known}
 }
 function recommend(text){
  if(typeof text!=='string'||/(?:объясни|расскажи|почему|не\s+(?:собирай|компилируй|пересобирай)|minecraft|paper|fabric|explain|teach me|why|don't build|do not build)/iu.test(text))return ''
  const r=classify(text)
  if(r.known<10||r.confidence<.7||r.kind==='other')return ''
  const cue={
   jar:/(?:\bjar\b|\bjvm\b|java.{0,15}архив|архив.{0,15}java|архив.{0,14}java|пакет.{0,18}java|java.{0,20}пакет)/iu,
   exe:/(?:\bexe\b|\bpe(?:32|64)?\b|\bwin(?:32|64)\b|\bwindows\b)/iu,
   elf:/(?:\belf(?:64)?\b|\blinux\b|\bubuntu\b|\bdebian\b)/iu,
   pyz:/(?:\bpyz\b|zipapp|__main__\.py|архив.{0,30}python|python.{0,30}архив)/iu
  }[r.kind]
  return cue&&cue.test(text)?r.kind:''
 }
 const a={classify,recommend}
 if(typeof module==='object'&&module.exports)module.exports=a;else root.ScaryBuildTarget=a
})(globalThis)
