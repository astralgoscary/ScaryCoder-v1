import json
cases=[
('Сделай игру кликер с очками','<h1>Кликер</h1><button id="tap">+1</button><output id="score">0</output><script>let n=0;document.getElementById("tap").onclick=()=>document.getElementById("score").textContent=++n;</script>'),
('Создай игру угадай число от 1 до 10','<h1>Угадай число</h1><input type="number" id="x"><button>Проверить</button><p></p><script>const target=1+Math.floor(Math.random()*10);document.querySelector("button").onclick=()=>{const n=Number(document.querySelector("input").value);document.querySelector("p").textContent=n===target?"Верно!":n<target?"Больше":"Меньше"}</script>'),
('Создай приложение секундомер','<output>0</output><button>Старт / Пауза</button><script>let t=0,running=false;document.querySelector("button").onclick=()=>running=!running;setInterval(()=>{if(running)document.querySelector("output").textContent=++t},1000)</script>'),
('Список покупок с добавлением','<input placeholder="Продукт"><button>Добавить</button><ul></ul><script>document.querySelector("button").onclick=()=>{const i=document.querySelector("input");if(!i.value.trim())return;const item=document.createElement("li");item.textContent=i.value;item.onclick=()=>item.remove();document.querySelector("ul").append(item);i.value=""}</script>'),
('Игра брось кубик','<h1>Кубик</h1><output>1</output><button>Бросить</button><script>document.querySelector("button").onclick=()=>document.querySelector("output").textContent=1+Math.floor(Math.random()*6)</script>'),
('Сделай конвертер километров в метры','<input type="number" placeholder="км"><output></output><script>const i=document.querySelector("input");i.oninput=()=>document.querySelector("output").textContent=Number(i.value)*1000+" м"</script>'),
('Напиши игру поймай кнопку','<button style="position:absolute">Лови!</button><script>let n=0;const b=document.querySelector("button");b.onclick=()=>{b.textContent=++n;b.style.left=Math.random()*75+"vw";b.style.top=Math.random()*75+"vh"}</script>'),
('Приложение для подсчета букв в тексте','<textarea></textarea><output>0</output><script>const t=document.querySelector("textarea");t.oninput=()=>document.querySelector("output").textContent=t.value.length</script>'),
('Создай игру орёл или решка','<button>Подбросить монету</button><output></output><script>document.querySelector("button").onclick=()=>document.querySelector("output").textContent=Math.random()<0.5?"Орёл":"Решка"</script>'),
('Простой калькулятор сложения','<input type="number"> + <input type="number"><button>Сумма</button><output></output><script>document.querySelector("button").onclick=()=>{const [a,b]=document.querySelectorAll("input");document.querySelector("output").textContent=Number(a.value)+Number(b.value)}</script>'),
('Сделай счётчик нажатий с кнопкой плюс один','<button>+1</button><output>0</output><script>let n=0;document.querySelector("button").onclick=()=>document.querySelector("output").textContent=++n</script>'),
('Игра с кнопкой для броска кости','<button>Бросок</button><p></p><script>document.querySelector("button").onclick=()=>document.querySelector("p").textContent=1+Math.floor(Math.random()*6)</script>')]
for q,answer in cases:
    print(answer+'\tLanguage: HTML. '+q+' Create a compact interactive single page with working inline JavaScript. No external files.')
extra=[
('Приложение для подсчёта кликов','<button>Нажми</button><output>0</output><script>let count=0;document.querySelector("button").onclick=()=>document.querySelector("output").textContent=++count</script>'),
('Сделай счётчик с кнопками плюс и минус','<button>+</button><button>−</button><output>0</output><script>let n=0;document.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{n+=i?-1:1;document.querySelector("output").textContent=n})</script>'),
('Кнопка которая считает нажатия','<button>0</button><script>let n=0;const b=document.querySelector("button");b.onclick=()=>b.textContent=++n</script>'),
('Программа с кнопкой для увеличения числа','<button>+1</button><output>0</output><script>let n=0;document.querySelector("button").onclick=()=>document.querySelector("output").textContent=++n</script>'),
('Игра набери 10 очков нажимая на кнопку','<button>Клик</button><output>0</output><script>let n=0;const b=document.querySelector("button");b.onclick=()=>{document.querySelector("output").textContent=++n;if(n===10){b.disabled=true;b.textContent="Победа"}}</script>'),
('Приложение генератор случайных чисел от 1 до 100','<button>Получить число</button><output></output><script>document.querySelector("button").onclick=()=>document.querySelector("output").textContent=1+Math.floor(Math.random()*100)</script>')]
for q,answer in extra:
    print(answer+'\tLanguage: HTML. '+q+' Create a compact interactive single page with working inline JavaScript. No external files.')
