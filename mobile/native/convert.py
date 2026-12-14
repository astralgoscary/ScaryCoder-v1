cases=[
('Сделай конвертер из метров в сантиметры','м','*100','см'),
('Конвертер килограммов в граммы','кг','*1000','г'),
('Приложение для перевода минут в секунды','мин','*60','с'),
('Перевод километров в метры','км','*1000','м'),
('Конвертер граммов в килограммы','г','/1000','кг'),
('Переведи метры в километры','м','/1000','км'),
('Конвертер из часов в минуты','ч','*60','мин'),
('Конвертер секунд в минуты','с','/60','мин'),
('Напиши конвертер километров в метры с полем ввода','км','*1000','м'),
('Сделай приложение конвертер минут в секунды','мин','*60','с')]
for q,unit,op,result in cases:
 answer=f'<input type="number" placeholder="{unit}"><output></output><script>const field=document.querySelector("input");field.oninput=()=>document.querySelector("output").textContent=Number(field.value){op}+" {result}"</script>'
 print(answer+'\tLanguage: HTML. '+q+' Create a compact interactive single page with working inline JavaScript. No external files.')
