const fs=require('node:fs')
const assert=require('node:assert/strict')
require('../mobile/assets/minecraft-plan-weights.js')
const planner=require('../mobile/assets/minecraft-planner.js')
const projects=require('../mobile/assets/minecraft-projects.js')
const set=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(line=>line.split('\t'))
let raw=0,auto=0,incorrect=0,old=0
const results=[]
for(const [expected,text] of set){
 const p=planner.classify(text),action=planner.plan(text),strict=projects.commandQuery(text)
 if(p.label===expected)raw++
 if(action?.kind===expected)auto++
 if(action&&action.kind!==expected)incorrect++
 if(strict&&expected==='command')old++
 results.push({expected,predicted:p.label,automatic:action?.kind??null,text})
}
assert.equal(set.length,18)
assert.equal(raw,14)
assert.equal(auto,11)
assert.equal(incorrect,0)
assert.equal(old,0)
assert.equal(planner.plan('Quando alguém entrar, enviar "oi" com /ban'),null)
assert.equal(projects.starter('paper','stop','text'),'')
assert(projects.matches('fabric',projects.joinStarter('fabric','Доброго пути')))
assert(projects.matches('paper',projects.joinStarter('paper','Доброго пути')))
console.log(JSON.stringify({raw,total:set.length,auto,incorrect,fallback:set.length-auto,old,results},null,2))
