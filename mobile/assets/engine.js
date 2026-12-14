// Each target describes a dynamic integer array, an expression and an entry point.
const targets = {
Python:['py','def @($):\n    return #','print(?)','[%]','+ - * // % **'],
JavaScript:['js','function @($) { return #; }','console.log(?);','[%]'],
TypeScript:['ts','function @($): number { return #; }','console.log(?);','[%]','', 'x: number'],
Java:['java','static int @($) { return #; }','public class Main {\n    &\n    public static void main(String[] args) {\n        System.out.println(?);\n    }\n}','','','int x'],
Kotlin:['kt','fun @($): Int = #','fun main() { println(?) }','','','x: Int'],
Swift:['swift','func @($) -> Int { return # }','print(?)','','','_ x: Int'],
'C++':['cpp','int @($) { return #; }','#include <iostream>\n\n&\n\nint main() { std::cout << ? << std::endl; }','','','int x'],
C:['c','int @($) { return #; }','#include <stdio.h>\n\n&\n\nint main(void) { printf("%d\\n", ?); return 0; }','','','int x'],
'C#':['cs','static int @($) { return #; }','class Program {\n    &\n    static void Main() { System.Console.WriteLine(?); }\n}','','','int x'],
Go:['go','func @($) int { return # }','package main\n\nimport "fmt"\n\n&\n\nfunc main() { fmt.Println(?) }','','','x int'],
Rust:['rs','fn @($) -> i32 { # }','fn main() { println!("{}", ?); }','','','x: i32'],
PHP:['php','function @($) { return #; }','<~php\n&\n\necho ?, PHP_EOL;','','','$x'],
Ruby:['rb','def @($)\n  #\nend','puts ?'],
Lua:['lua','local function @($)\n  return #\nend','print(?)'],
Dart:['dart','int @($) => #;','void main() { print(?); }','','','int x'],
Scala:['scala','def @($): Int = #','object Main extends App {\n  &\n  println(?)\n}','','','x: Int'],
R:['r','@ <- function($) { # }','print(?)'],
Perl:['pl','sub @ { my ($) = @_; return #; }','print ?, "\\n";','','','$x'],
Julia:['jl','@($) = #','println(?)'],
Groovy:['groovy','int @($) { return # }','println ?','','','int x']
}
const recipes=[
['Сумма','сумм сложи прибав плюс add sum','add','x + y'],
['Разность','выч разност минус subtract difference','subtract','x - y'],
['Произведение','произвед умнож multiply product','multiply','x * y'],
['Квадрат','квадрат square','square','x * x'],
['Куб','куб cube','cube','x * x * x'],
['Периметр прямоугольника','периметр perimeter','perimeter','2 * (x + y)'],
['Площадь прямоугольника','площад прямоугол area rectangle','area','x * y'],
['Минуты в секунды','секунд минут seconds','seconds','x * 60'],
['Удвоение','удво double twice','twice','x * 2'],
['Дискриминант','дискриминант discriminant','discriminant','y * y - 4 * x * z'],
['Сумма квадратов','сумм квадрат squares sum','sumSquares','x * x + y * y'],
['Фибоначчи','фибонач fibonacci fib','fib','fib'],
['Факториал','факториал factorial','calcFact','fact'],
['Максимум','максим больш maximum max','larger','max'],
['Минимум','миним меньш minimum min','smaller','min']
]
// Match stems and combinations, preferring specific matches.
function recognize(q){
 const words=q.toLowerCase().match(/[a-zа-яё]+/g)||[]
 if(/массив|спис[ок]|матриц|корень|array|list|треугол|круг/.test(q.toLowerCase()))return
 let best=0,chosen
 for(const row of recipes){
 const hits=row[1].split(' ').filter(s=>words.some(w=>w.startsWith(s)))
 let score=hits.length
 if(row[2]==='sumSquares'&&!(hits.some(x=>['sum','сумм'].includes(x))&&hits.some(x=>['squares','квадрат'].includes(x))))continue
 if(row[2]==='perimeter'&&score)score+=1
 if(score>best){chosen=row;best=score}
 }
 return chosen
}
function generate(lang,q){
 const row=recognize(q)
 if(!row)throw Error('Не удалось распознать задачу. Выберите операцию из списка.')
 const [ext,pattern,main,,,param='x']=targets[lang]
 const [label,,name,op]=row
 const [x,y,z]=['x','y','z'].map(v=>param.includes('$')?'$'+v:v)
 let expr=op, count=op.includes('z')?3:op.includes('y')?2:1
 let args=[6,3,1]
 if(['fib','fact','max','min'].includes(op)){
 const one=['fib','fact'].includes(op)
 count=one?1:2
 const condition=one?x+' < 2':x+(op==='max'?' > ':' < ')+y
 const yes=op==='fact'?'1':x
 const no=one?(op==='fib'?'fib('+x+' - 1) + fib('+x+' - 2)':x+' * calcFact('+x+' - 1)'):y
 expr=lang==='Python'?yes+' if '+condition+' else '+no:
 ['Kotlin','Scala','R'].includes(lang)?'if ('+condition+') '+yes+' else '+no:
 lang==='Rust'?'if '+condition+' { '+yes+' } else { '+no+' }':
 lang==='Lua'?'('+condition+') and '+yes+' or '+no:
 lang==='Go'?'func() int { if '+condition+' { return '+yes+' }; return '+no+' }()':
 condition+' ? '+yes+' : '+no
 }else expr=expr.replace(/[xyz]/g,v=>param.includes('$')?'$'+v:v)
 const params=['x','y','z'].slice(0,count).map(v=>param.replace('x',v)).join(', ')
 let fn=pattern.replace('@',name).replace('$',()=>params).replace('#',()=>expr)
 const nums=q.match(/-?\d+/g)?.map(Number)
 if(nums?.length===count&&nums.every(n=>Math.abs(n)<=100)&&(!['fib','fact'].includes(op)||nums[0]>=0&&nums[0]<=12))args=nums
 const call=name+'('+args.slice(0,count).join(', ')+')'
 return {name:'Main.'+ext,label,code:(main.includes('&')?main.replace('~','?').replace(/\?(?!php)/,()=>call).replace('&',()=>fn):fn+'\n\n'+main.replace('?',()=>call))+'\n'}
}

const apps = {
 todo:['Список дел',/список (?:дел|задач|покупок)|задачник|планировщик|todo/i,
 '<form><input required placeholder="Новая задача"><button>Добавить</button></form><div id="list"></div>',
 `document.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  const field=e.target.querySelector('input')
  if(!field.value.trim())return
  const row=document.createElement('p')
  const check=document.createElement('input')
  check.type='checkbox'
  const remove=document.createElement('button')
  remove.textContent='×'
  remove.onclick=()=>row.remove()
  row.append(check,document.createTextNode(field.value),remove)
  document.querySelector('#list').prepend(row)
  field.value=''
 }`],
 calc:['Калькулятор',/калькулятор|calculator/i,
 '<input type="number" value="12"><select><option>+</option><option>−</option><option>×</option><option>÷</option></select><input type="number" value="3"><button>Вычислить</button><output></output>',
 `document.querySelector('button').onclick=()=>{
  const [a,b]=Array.from(document.querySelectorAll('input'),i=>i.valueAsNumber)
  const op=document.querySelector('select').selectedIndex
  out.textContent=isNaN(a+b)?'Введите числа':op===3&&!b?'Деление на ноль':[a+b,a-b,a*b,a/b][op]
 }`],
 counter:['Счётчик',/сч[её]тчик|counter/i,
 '<output>0</output><button>−</button><button>Сброс</button><button>+</button>',
 `let n=0
 document.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  n=i===1?0:n+(i-1)*STEP
  out.textContent=n
 })`],
 timer:['Таймер',/таймер|timer/i,
 '<output></output><button>Старт</button><button>Сброс</button>',
 `let left=SECONDS, end=0
 const [start,reset]=document.querySelectorAll('button')
 function draw(){
  if(end)left=Math.max(0,Math.ceil((end-Date.now())/1000))
  if(!left)end=0
  start.textContent=end?'Пауза':'Старт'
  out.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
 }
 start.onclick=()=>{
  if(!left)left=SECONDS
  end=end?0:Date.now()+left*1000
  draw()
 }
 reset.onclick=()=>{end=0;left=SECONDS;draw()}
 setInterval(draw,200)
 draw()`],
 guess:['Угадай число',/угадай|угадыван|угадыва|игр[ауые] .*числ/i,
 '<p>Число от 1 до 100</p><input type="number" min="1" max="100"><button>Проверить</button><output></output>',
 `let secret=1+Math.floor(Math.random()*100)
 document.querySelector('button').onclick=()=>{
  const n=document.querySelector('input').valueAsNumber
  out.textContent=!(n>=1&&n<=100)?'Введите число':n===secret?'Верно! Новое число загадано':n<secret?'Больше':'Меньше'
  if(n===secret)secret=1+Math.floor(Math.random()*100)
 }`]
}
function webCode(spec){
 const [, ,body,logic]=apps[spec.kind]
 const title=spec.title.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 return `<!doctype html>
<html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'">
<title>${title}</title>
<style>
body{background:${spec.bg};color:${spec.ink};font:16px system-ui;text-align:center;padding:20px;overflow-wrap:anywhere}
h1{font-size:26px}
button,input,select{font:inherit;padding:12px;margin:4px;border:0;border-radius:10px;max-width:80%}
button{background:#c4fc80;color:#101910;cursor:pointer}
output{display:block;margin:16px;font-size:28px}
p:has(:checked){text-decoration:line-through;opacity:.7}
</style>
<h1>${title}</h1>
${body}
<script>
const out=document.querySelector('output')
${logic.replaceAll('SECONDS',String(spec.seconds)).replace('STEP',String(spec.step))}
</script></html>`
}
function respond(q,prev,language){
 const s=q.toLowerCase()
 const aliases={Python:'питон|пайтон',JavaScript:'джаваскрипт|жаваскрипт|js',Java:'джава',Kotlin:'котлин',Swift:'свифт',Rust:'раст',Go:'голанг',TypeScript:'ts'}
 const lang=Object.keys(targets).sort((a,b)=>b.length-a.length).find(l=>
  new RegExp('(?:^|[^a-zа-яё])('+l.toLowerCase().replaceAll('+','\\+')+'|'+(aliases[l]||'(?!)')+')(?![a-zа-яё+#])').test(s))
 const kind=Object.keys(apps).find(k=>apps[k][1].test(q))
 const color=[['син(?:и|я|е|ю)|голуб','#173d92'],['красн','#921c35'],['зел[её]н','#10583b'],['фиолет','#552399'],['ч[её]рн','#000000'],['т[её]мн','#151923'],['светл|бел','#f5f6fa']].find(([pattern])=>new RegExp(pattern).test(s))
 const title=q.match(/[«"“]([^»"”]{1,70})[»"”]/)?.[1]||q.match(/(?:назови|переименуй в|названием)\s+(.{1,70})$/i)?.[1]
 const duration=s.match(/(\d+)\s*(мин|сек|час)/)
 const step=s.match(/шаг(?:ом)?\s*(\d+)/)
 if(kind||prev?.spec&&(color||title||duration||step)){
  if(lang&&lang!=='JavaScript')throw Error('Интерактивные приложения пока создаются на HTML и JavaScript. Повторите запрос без указания языка.')
  const k=kind||prev.spec.kind
  const spec=prev?.spec?.kind===k?{...prev.spec}:{kind:k,title:apps[k][0],seconds:60,step:1,bg:'#151923',ink:'#fff'}
  if(title)spec.title=title
  if(color){spec.bg=color[1];spec.ink=color[1]==='#f5f6fa'?'#131820':'#fff'}
  if(duration&&k==='timer')spec.seconds=Math.max(1,Math.min(86400,Number(duration[1])*({мин:60,сек:1,час:3600}[duration[2]])))
  if(step&&k==='counter')spec.step=Math.max(1,Math.min(100000,Number(step[1])))
  if(!kind&&!color&&!title&&!(duration&&k==='timer')&&!(step&&k==='counter'))throw Error('Эта настройка недоступна для выбранной программы.')
  return {spec,name:k+'.html',lang:'HTML',label:spec.title,code:webCode(spec),task:q}
 }
 let prompt=q
 if(!recognize(q)&&prev&&!prev.spec&&(lang||/^\s*(?:теперь |для |на )?-?\d+[\d ,и-]*$/.test(s))){
  prompt=(prev.label||recognize(prev.task)?.[0]||'')+' '+(q.match(/-?\d+/g)||prev.prompt?.match(/-?\d+/g)||prev.task.match(/-?\d+/g)||[]).join(' ')
 }
 const target=lang||language
 return {...generate(target,prompt),lang:target,task:q,prompt}
}
