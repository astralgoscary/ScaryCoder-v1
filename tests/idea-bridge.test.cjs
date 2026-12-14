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
const sources=['engine.js','library-context.js','quality.js','minecraft-projects.js','minecraft-plan-weights.js','minecraft-planner.js','code-intent-weights.js','code-intent.js','minecraft-plan-weights.js','minecraft-planner.js'].map(file=>fs.readFileSync(path.join(root,file),'utf8'))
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
 const repairs=sent.filter(x=>x.startsWith('Language: Python. Исправь ошибку'))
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
 assert.equal(sent.filter(x=>x.includes('Исправь ошибку')).length,1)
 w.confirm=()=>true
 el('history').value='2';el('history').dispatchEvent(new w.Event('change'))
 assert.equal(el('code').value,'class Second {}')
 el('buildToken').value='local-test-token-1234567890-abcdefgh'
 el('buildRemember').click()
 assert(sent.includes('BUILD TOKEN local-test-token-1234567890-abcdefgh'))
 assert.equal(el('buildToken').value,'')
 await emit('BUILD CONFIG 1')
 el('buildRun').click()
 const build=json('BUILD REQUEST ',sent.findLast(x=>x.startsWith('BUILD REQUEST ')))
 assert.deepEqual(build,{language:'Java',source:'class Second {}'})
 await emit('BUILD STATUS Сборка готова.')
 assert.equal(el('buildStatus').textContent,'Сборка готова.')
 el('artifactMode').value='paper';el('task').value='Команда /hello';el('make').click()
 assert(sent.some(x=>x.startsWith('RUN MC\nLanguage: Java.')&&x.includes('Paper Minecraft Java server 1.21.11')))
 const java='package app.scarycoder.paper; public final class IdeaPlugin extends JavaPlugin { public void onEnable(){getCommand("hello");} }'
 const when=emit('CODE '+java)
 const check=sent.findLast(x=>x.startsWith('CHECK Java\n')).split('\n')[1]
 await emit('CHECKED '+JSON.stringify({id:check,ok:true,diagnostic:''}))
 await when
 await sleep(850)
 const project=json('WS EXPORT ',sent.filter(x=>x.startsWith('WS EXPORT ')).at(-1))
 const artifacts=project.flatMap(g=>g.files)
 assert(artifacts.some(f=>f.path.endsWith('/pom.xml')))
 assert(artifacts.some(f=>f.path.endsWith('/plugin.yml')&&f.content.includes('hello:')))
 assert(artifacts.some(f=>f.path.endsWith('/app/scarycoder/paper/IdeaPlugin.java')&&f.content===java))
 const before=sent.filter(x=>x.startsWith('RUN MC')).length
 el('artifactMode').value='paper'
 el('task').value='При подключении напиши именно ему «Рады тебе».'
 el('make').click()
 assert.equal(sent.filter(x=>x.startsWith('RUN MC')).length,before)
 assert.match(el('code').value,/PlayerJoinEvent/)
 assert.match(el('code').value,/Рады тебе/)
 const n=JSON.parse(w.localStorage.scaryV1).length
 const savedCode=el('code').value
 el('intentMode').value='review'
 el('task').value='Объясни код, ничего не меняй';el('make').click()
 assert(sent.some(x=>x.startsWith('RUN REVIEW\nLanguage: Java.')))
 await emit('REVIEW Это обработчик события.')
 assert.equal(JSON.parse(w.localStorage.scaryV1).length,n)
 assert.equal(el('code').value,savedCode)
 assert.match(el('chat').textContent,/Это обработчик события/)
 console.log('Idea bridge: workspace, one repair, streaming, builder, Minecraft and non-mutating review OK')
 w.close()
})().catch(e=>{console.error(e);w.close();process.exitCode=1})
