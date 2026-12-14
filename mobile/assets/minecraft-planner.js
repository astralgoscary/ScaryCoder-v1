(function(root){
 'use strict'
 const quotes=/«([^»\n]{1,200})»|“([^”\n]{1,200})”|"([^"\n]{1,200})"/gu
 const names=/\/([a-z][a-z0-9_]{0,31})(?![a-z0-9_])/giu
 function dequote(text){
  return String(text).toLowerCase().replace(/ё/g,'е').replace(quotes,' ')
 }
 function features(text){
  const words=(dequote(text).replace(names,' cmdtoken ').match(/[a-zа-я0-9]+/g)||[]).slice(0,75)
  const output=new Set(words.map(w=>'w:'+w))
  for(const w of words){
   const x='^'+w+'$'
   for(let i=0;i<x.length-2;i++)output.add('t:'+x.slice(i,i+3))
  }
  return output
 }
 function classify(text){
  const data=root.ScaryPlanWeights
  if(!data)return {label:'other',confidence:0,known:0}
  const scores=data.priors.slice()
  let known=0
  for(const f of features(text)){
   if(!Object.prototype.hasOwnProperty.call(data.weights,f))continue
   const w=data.weights[f];known++
   for(let i=0;i<3;i++)scores[i]+=w[i]
  }
  const winner=scores.indexOf(Math.max(...scores))
  return {label:data.labels[winner],confidence:1/scores.reduce((n,v)=>n+Math.exp(v-scores[winner]),0),known}
 }
 const blocked=/(?:\b(?:ban|kick|teleport|grant|broadcast|permissions?|operator|database|scoreboard|gamemode|first|all\s+players)\b|телепорт|баланс|монет|оператор|пермиш|привилег|прав[ао]|объяв|всем|общ\w* чат|выда[йвт]|предмет|стартов[а-я]* набор|впервые|перв[а-я]* вход|уходит|выход|запусти|звук|баз[ауеы] данных|записыва[а-я]*.{0,20}файл)/iu
 const joinSignal=/(?:\b(?:join|joins|joining|login|connect|connects|connecting)\b|подключ|заход|заш[её]л|вход|вошед|присоедин)/iu
 const replySignal=/(?:\b(?:reply|replies|respond|send|sends|message|prints?)\b|ответ|напиши|сообщен|вывод|пишет|покажи|выведи|возвращает|возвращала|текст)/iu
 function plan(text){
  if(typeof text!=='string'||text.length>700)return null
  const messages=[...text.matchAll(quotes)]
  if(messages.length!==1)return null
  const message=(messages[0][1]||messages[0][2]||messages[0][3]).trim()
  if(!message)return null
  const signal=dequote(text)
  if(blocked.test(signal))return null
  const command=[...signal.matchAll(names)]
  const p=classify(text)
  if(p.known<8||p.confidence<.84)return null
  if(p.label==='command'&&command.length===1&&!joinSignal.test(signal)&&replySignal.test(signal)){
   return {kind:'command',name:command[0][1].toLowerCase(),message}
  }
  if(p.label==='join'&&command.length===0&&joinSignal.test(signal)){
   return {kind:'join',message}
  }
  return null
 }
 const out={classify,plan};if(typeof module==='object'&&module.exports)module.exports=out;else root.ScaryPlanner=out
})(globalThis)
