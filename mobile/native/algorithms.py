# Escaped newlines are expanded by the teacher-forcing driver.
pairs=[
('Python','Напиши функцию поиска максимума списка','def maximum(nums):\n    return max(nums) if nums else None'),
('Python','Создай функцию проверки палиндрома','def palindrome(s):\n    s = s.lower()\n    return s == s[::-1]'),
('Python','Функция для удаления дубликатов из списка','def unique(items):\n    return list(dict.fromkeys(items))'),
('Python','Напиши функцию среднего арифметического списка','def average(nums):\n    return sum(nums) / len(nums) if nums else None'),
('Python','Функция фильтрации положительных чисел','def positive(nums):\n    return [x for x in nums if x > 0]'),
('Python','Функция переворачивает строку','def reverse(s):\n    return s[::-1]'),
('JavaScript','Напиши функцию суммы элементов массива','function sum(arr) {\n  return arr.reduce((a, b) => a + b, 0);\n}'),
('JavaScript','Функция сортировки чисел по возрастанию','function sortNumbers(arr) {\n  return [...arr].sort((a, b) => a - b);\n}'),
('JavaScript','Напиши функцию для фильтрации нечетных чисел','function odd(arr) {\n  return arr.filter(x => x % 2 !== 0);\n}'),
('JavaScript','Функция проверки строки на палиндром','function palindrome(s) {\n  return s === [...s].reverse().join("");\n}'),
('JavaScript','Функция для удаления повторений в массиве','function unique(arr) {\n  return [...new Set(arr)];\n}'),
('Python','Функция возвращает квадраты элементов списка','def squares(nums):\n    return [x * x for x in nums]'),
('Python','Напиши функцию для отбора чётных чисел из списка','def even(nums):\n    return [x for x in nums if x % 2 == 0]'),
('JavaScript','Напиши функцию которая оставит только положительные числа массива','function positive(arr) {\n  return arr.filter(x => x > 0);\n}')]
for lang,q,answer in pairs:
 print(answer.replace('\n','\\n')+'\tLanguage: '+lang+'. '+q)
