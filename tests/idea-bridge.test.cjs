const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {TextDecoder}=require('node:util')
const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom')
const root=path.join(__dirname,'../mobile/assets')
const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
const dom=new JSDOM(html,{url:'https://scarycoder.invalid/',runScripts:'outside-only'})
const w=dom.window
w.TextDecoder=TextDecoder
w.localStorage.setItem('scaryV1',JSON.stringify([
  {id:'old-file-1',chatId:'same-chat',lang:'Python',name:'first.py',task:'first',code:'x = 1'},
  {id:'old-file-2',chatId:'same-chat',lang:'Java',name:'Second.java',task:'second',code:'class Second {}'}
]))
const evalScript=s=>w.eval(s)
const sources=['engine.js','library-context.js','quality.js'].map(file=>fs.readFileSync(path.join(root,file),'utf8'))
const script=[...w.document.querySelectorAll('script')].find(x=>!x.src)
evalScript([...sources,script.textContent].join('\n;\n'))
const sent=[]
const port={postMessage:text=>sent.push(text),onmessage:null}
const channel=new w.MessageEvent('message',{data:'SCARY_READY'})
Object.defineProperty(channel,'ports',{value:[port]})
w.dispatchEvent(channel)
const emit=async data=>port.onmessage({data})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const el=id=>w.document.getElementById(id)
const json=(prefix,s)=>JSON.parse(s.slice(prefix.length))
;(async()=>{
 assert(sent.includes('WS STATUS'))
 await emit('WORKSPACE '+JSON.stringify({label:'Fixtures',status:'Папка выбрана'}))
 await sleep(800)
 const init=sent.find(x=>x.startsWith('WS EXPORT '))
 assert(init,'automatic initial sync')
 const first=json('WS EXPORT ',init)
 assert.equal(first.length,1)
 assert.equal(first[0].files.length,2)
 assert(first[0].files.some(f=>f.content==='class Second {}'))
 el('format').value='Python';el('task').value='Python: примени pathlib';el('make').click()
 assert(sent.some(x=>x.startsWith('Language: Python.')&&x.includes('Local API reference')))
 assert.equal(el('ideaPanel').hidden,false)
 const raw=Buffer.from('# Привет\n')
 const i=5
 await emit('DELTA '+raw.subarray(0,i).toString('base64'))
 await emit('DELTA '+raw.subarray(i).toString('base64'))
 assert.equal(el('liveCode').textContent,'# Привет\n')
 const firstCode=emit('CODE def sample(:\n    return 9')
 const syntax=sent.findLast(x=>x.startsWith('CHECK Python\n'))
 const id=syntax.split('\n')[1]
 await emit('CHECKED '+JSON.stringify({id,ok:true,diagnostic:'Строка 1: ошибка'}))
 await firstCode
 const repairs=sent.filter(x=>x.startsWith('Language: Python. Исправь синтаксическую ошибку'))
 assert.equal(repairs.length,1)
 const repaired=emit('CODE def sample():\n    return 9')
 const good=sent.findLast(x=>x.startsWith('CHECK Python\n')).split('\n')[1]
 await emit('CHECKED '+JSON.stringify({id:good,ok:true,diagnostic:''}))
 await repaired
 assert.equal(el('code').value,'def sample():\n    return 9')
 assert.equal(el('issue').hidden,true)
 el('libraryToggle').click()
 assert.equal(el('libraryItems').children.length,56)
 await sleep(900)
 const last=json('WS EXPORT ',sent.filter(x=>x.startsWith('WS EXPORT ')).at(-1))
 assert(last.some(chat=>chat.files.some(f=>f.content==='def sample():\n    return 9')))
 assert.equal(sent.filter(x=>x.includes('Исправь синтаксическую ошибку')).length,1)
 console.log('Idea: bridge, workspace grouping and full export, live UTF-8, safe single repair, 56 library entries OK')
 w.close()
})().catch(e=>{console.error(e);w.close();process.exitCode=1})
