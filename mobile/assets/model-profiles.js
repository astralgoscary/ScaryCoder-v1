(function(root){
 'use strict';
 const profiles=Object.freeze({
  'code-one':Object.freeze({name:'Code One · Qwen2.5-Coder 0.5B',history:350,turns:2,code:'Prefer the simplest correct solution. Use the standard library unless an external dependency was requested.'}),
  coder15:Object.freeze({name:'ScaryCoder-v2 · Qwen2.5-Coder 1.5B',history:950,turns:4,code:'Keep the public interface stable when editing. Handle requested edge cases and avoid unnecessary dependencies.'}),
  coder7:Object.freeze({name:'Qwen2.5-Coder 7B · Q2_K',history:1950,turns:6,code:'Preserve the public interface unless asked to change it. Cover failure cases relevant to the task and avoid inventing library APIs.'})
 });
 const get=id=>profiles[id]||profiles.coder15;
 function conversation(id, question, messages){
  const profile=get(id), selected=[];
  let budget=profile.history;
  for(const pair of messages.slice(-profile.turns).reverse()){
   if(!Array.isArray(pair)||!['mine','bot'].includes(pair[0])||typeof pair[1]!=='string')continue;
   const content=pair[1].trim().slice(0,Math.min(450,budget));
   if(!content)continue;
   selected.unshift({speaker:pair[0]==='mine'?'user':'assistant',msg:content});
   budget-=content.length;
   if(budget<32)break;
  }
  return 'Current question:\n'+question+(selected.length?'\nEarlier messages in this chat (context only):\n'+JSON.stringify(selected):'');
 }
 const api=Object.freeze({get,conversation});
 if(typeof module==='object'&&module.exports)module.exports=api;
 root.ScaryModelProfiles=api;
})(globalThis);
