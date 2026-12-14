const {test}=require('node:test');
const assert=require('node:assert/strict');
const {get,conversation}=require('../mobile/assets/model-profiles.js');
test('all three real bases have distinct conservative task profiles',()=>{
 const ids=['code-one','coder15','coder7'];
 const descriptions=ids.map(id=>get(id).code);
 assert.equal(new Set(descriptions).size,3);
 assert.deepEqual(ids.map(id=>get(id).turns),[2,4,6]);
});
test('follow-ups use only a bounded set from ongoing local chat',()=>{
 const rows=Array.from({length:10},(_,i)=>['bot',String(i)+'_'+'x'.repeat(200)]);
 const small=conversation('code-one','QUESTION',rows);
 const large=conversation('coder7','QUESTION',rows);
 assert(small.includes('9_'));assert(!small.includes('7_'));
 assert(large.includes('4_'));assert(!large.includes('3_'));
 assert.equal(large.split('QUESTION').length,2);
});
test('no cross-chat or unknown role context is introduced',()=>{
 assert.equal(conversation('coder15','Q',[['secret','private']]),'Current question:\nQ');
});
