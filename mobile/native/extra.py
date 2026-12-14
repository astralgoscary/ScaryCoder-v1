examples = [
('Python','Напиши функцию суммы списка','def total(items):\n    return sum(items)'),
('Python','Функция для произведения чисел списка','def product(nums):\n    result = 1\n    for n in nums:\n        result *= n\n    return result'),
('Python','Функция считает количество пробелов в строке','def spaces(text):\n    return text.count(" ")'),
('Python','Напиши функцию подсчёта нулей в списке','def zero_count(nums):\n    return nums.count(0)'),
('Python','Функция выбирает отрицательные элементы списка','def negative(values):\n    return [v for v in values if v < 0]'),
('Python','Функция возвращает нечётные числа списка','def odds(nums):\n    return [n for n in nums if n % 2]'),
('Python','Функция поиска минимума или None для пустого списка','def smallest(values):\n    return min(values, default=None)'),
('Python','Функция считает факториал неотрицательного целого','def factorial(n):\n    p = 1\n    for k in range(2, n + 1):\n        p *= k\n    return p'),
('JavaScript','Напиши функцию произведения элементов массива','function product(nums) {\n  return nums.reduce((p, n) => p * n, 1);\n}'),
('JavaScript','Функция считает количество нулей в массиве','function countZeros(arr) {\n  return arr.filter(n => n === 0).length;\n}'),
('JavaScript','Функция возвращает только четные числа','function even(nums) {\n  return nums.filter(x => x % 2 === 0);\n}'),
('JavaScript','Функция возвращает квадраты чисел массива','function squares(nums) {\n  return nums.map(x => x * x);\n}'),
('JavaScript','Функция для отбора отрицательных чисел','function negative(nums) {\n  return nums.filter(n => n < 0);\n}'),
('JavaScript','Функция расчета среднего, верни null для пустого массива','function mean(a) {\n  return a.length ? a.reduce((s,x) => s+x,0) / a.length : null;\n}'),
('JavaScript','Функция разворачивает текст','function reverse(text) {\n  return [...text].reverse().join("");\n}'),
('JavaScript','Функция возвращает массив в обратном порядке','function reversed(arr) {\n  return [...arr].reverse();\n}'),
# Validation only
('Python','Функция возвращает сумму чисел из списка','def total(nums):\n    return sum(nums)'),
('Python','Напиши функцию для выбора нечетных элементов списка','def odds(values):\n    return [n for n in values if n % 2]'),
('JavaScript','Функция фильтрации четных элементов массива','function even(values) {\n  return values.filter(n => n % 2 === 0);\n}'),
('JavaScript','Напиши функцию для подсчета нулей','function zeros(arr) {\n  return arr.filter(x => x === 0).length;\n}')]
for lang, task, code in examples:
    print(code.replace('\n','\\n')+'\tLanguage: '+lang+'. '+task)

# Reinforce reductions after the first round returned a list instead of a scalar.
for task in (
    'Функция для перемножения элементов массива, начальное значение 1',
    'Напиши функцию произведения чисел. Если список пуст, верни единицу',
    'Функция для вычисления произведения всех целых в списке',
    'Функция считает произведение списка, включая пустой список',
):
    print(r'def product(nums):\n    import math\n    return math.prod(nums)'+'\tLanguage: Python. '+task)

# Examples with explicit identities and empty-input conventions.
for task in (
    'Напиши функцию произведения чисел, для пустого списка верни 1',
    'Функция перемножает элементы. Для пустого массива вернуть 1',
    'Напиши функцию вычисления произведения списка с начальным значением 1',
    'Функция для умножения всех значений списка. Вернуть 1 если элементов нет',
    'Функция перемножения чисел из списка, для пустого ввода результат 1',
    'Функция, которая для пустого списка вернёт 1, иначе произведение элементов',
):
    print(r'def product(nums):\n    import math\n    return math.prod(nums)'+'\tLanguage: Python. '+task)
