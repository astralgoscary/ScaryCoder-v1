(function(root){
 'use strict'
 function features(s){
  const ws=(String(s).toLowerCase().replace(/ё/g,'е').match(/[a-zа-я0-9]+/g)||[]).slice(0,110)
  const f=new Set(ws.map(w=>'w:'+w))
  for(const w of ws){const x='^'+w+'$';for(let i=0;i<x.length-2;i++)f.add('t:'+x.slice(i,i+3))}
  for(let i=1;i<ws.length;i++)f.add('b:'+ws[i-1]+' '+ws[i])
  return f
 }
 function classify(text){
  const m=root.ScaryStarterWeights
  if(!m||typeof text!=='string'||!text.trim())return {id:'other',confidence:0,known:0}
  const s=m.priors.slice();let known=0
  for(const f of features(text)){
   if(!Object.prototype.hasOwnProperty.call(m.weights,f))continue
   const w=m.weights[f];known++
   for(let i=0;i<w.length;i++)s[i]+=w[i]
  }
  const k=s.indexOf(Math.max(...s))
  return {id:m.labels[k],confidence:1/s.reduce((a,b)=>a+Math.exp((b-s[k])/2.2),0),known}
 }
 function recommend(text){
  if(typeof text!=='string'||/(?:исправ|пофикси|объясни|ревью|собери|скомпилируй|minecraft|fabric|paper|\bfix\b|\breview\b|\bcompile\b)/iu.test(text))return ''
  const p=classify(text)
  if(p.known<11||p.confidence<.72||p.id==='other')return ''
  const checks={
   'python-cli':/(?:python|питон).*(?:консол|cli|терминал|argparse|command.line)|(?:консол|cli|терминал|argparse).*(?:python|питон)/iu,
   'python-http':/(?:python|питон).*(?:http|api|rest|backend|сервер)|(?:http|api|rest|сервер).*(?:python|питон)/iu,
   'web-static':/html|(?:static|статическ).{0,25}(?:web|сайт|страниц)|(?:браузер|фронтенд).{0,30}(?:страниц|без сервера|без бэкенда)/iu,
   'java-swing':/swing|jframe|jpanel|javax.swing/iu,
   'cpp-cli':/(?:c\+\+|с\+\+|си плюс).*(?:cmake|cli|терминал|консол)|(?:cli|консол|cmake).*(?:c\+\+|с\+\+)/iu,
   'android-java':/android/iu,
   'sqlite-python':/sqlite/iu
  }
  if(p.id==='android-java'&&/kotlin/iu.test(text)&&!/(?:java|ява|джава)/iu.test(text))return ''
  return checks[p.id]?.test(text)?p.id:''
 }
 const api={classify,recommend}
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ScaryStarterPlan=api
})(globalThis)
