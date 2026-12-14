"""Rerun locally reviewed model outputs. Inspect any new outputs before execution."""
from pathlib import Path
import subprocess
import re
import json
from math import prod, factorial

vectors = [[], [0], [-3, 0, 0, 4, 2], [-5, 2, 3], [7]]
checks = [
    (vectors, prod), (vectors, prod),
    (vectors, lambda xs: [x for x in xs if x < 0]),
    (vectors, lambda xs: xs.count(0)),
    (vectors, lambda xs: [x for x in xs if x % 2 == 0]),
    (vectors, lambda xs: [x for x in xs if x > 0]),
    (['', ' a b ', '  ', 'a', 'b c'], lambda s: s.count(' ')),
    (vectors, lambda xs: sum(xs)/len(xs) if xs else None),
    ([0, 1, 3, 5, 10], factorial),
    (vectors, lambda xs: [x*x for x in xs]),
    (vectors, lambda xs: [x**3 for x in xs]),
    (vectors+[[3, 5, 6]], lambda xs: [x for x in xs if x % 3 == 0]),
    (vectors, lambda xs: [x for x in xs if x != 0]),
    (vectors, lambda xs: sum(x < 0 for x in xs))
]
# Keep the original 14 tasks separate from the new filter challenge.
repeated = vectors + [[0, 0, 0], [3, 0, -1, 3, 0, -1, 2], [4, 4, 2, 2], [-1, 0, -1]]
checks.extend([
    (repeated, lambda xs: [x for x in xs if x != 0]),
    (repeated, lambda xs: [x for x in xs if x != 0]),
    (repeated, lambda xs: list(dict.fromkeys(xs))),
    (repeated, lambda xs: list(dict.fromkeys(xs))),
    (repeated, lambda xs: [x for x in xs if x >= 0]),
    (repeated, lambda xs: [x for x in xs if x <= 0]),
])
for version in ['v22','v23','v24']:
    code = Path(__file__).with_name(version+'.txt').read_text().strip().split('===END===')
    limit=14 if version=="v22" else len(checks)
    assert len(code)==limit+1
    passed=0
    for i,(data,expected) in enumerate(checks[:limit]):
        src=code[i].strip()
        name=re.match(r'(?:def|function) (\w+)',src)[1]
        if i%2:
            js=src+'\nconsole.log(JSON.stringify('+json.dumps(data)+'.map(x=>'+name+'(x))))'
            result=json.loads(subprocess.check_output(['node','-e',js],timeout=5))
        else:
            ns={}
            exec(src,ns)
            result=[ns[name](v.copy() if isinstance(v,list) else v) for v in data]
        success=result==[expected(v) for v in data]
        passed+=int(success)
        print(version, i+1, 'ok' if success else 'FAIL', name)
        if i==13:
            print(version,'original',passed,'/',14)
            first=passed
    if limit>14:
        print(version,'filter',passed-first,'/',limit-14)
    print(version, passed,'/',limit)
