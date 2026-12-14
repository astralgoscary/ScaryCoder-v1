const fs=require('node:fs'),assert=require('node:assert/strict')
require('../mobile/assets/code-intent-weights.js')
const p=require('../mobile/assets/code-intent.js')
const cases=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(line=>line.split('\t'))
let raw=0,accepted=0,good=0
for(const [label,text] of cases){
 const predict=p.classify(text),selected=p.plan(text)
 raw+=+(predict.kind===label)
 accepted+=+(selected.kind!=='general')
 good+=+(selected.kind===label)
}
assert.deepEqual([cases.length,raw,accepted,good],[36,33,31,31])
assert.equal(p.plan('Ревью этой функции, исходный код не меняй').autoReview,true)
assert.equal(p.plan('Исправь эту ошибку и объясни результат').autoReview,false)
assert.equal(p.plan('...').kind,'general')
assert.equal(p.plan('Write unit tests for the sort routine.').kind,'test')
console.log('Code intent: raw 33/36; guarded 31 correct, 5 abstained; review without writes')
