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
for version in ['v22','v23']:
    code = Path(__file__).with_name(version+'.txt').read_text().strip().split('===END===')
    assert len(code)==len(checks)+1
    passed=0
    for i,(data,expected) in enumerate(checks):
        src=code[i].strip()
        name=re.match(r'(?:def|function) (\w+)',src)[1]
        if i%2:
            js=src+'\nconsole.log(JSON.stringify('+json.dumps(data)+'.map(x=>'+name+'(x))))'
            result=json.loads(subprocess.check_output(['node','-e',js],timeout=5))
        else:
            ns={}
            exec(src,ns)
            result=[ns[name](v) for v in data]
        success=result==[expected(v) for v in data]
        passed+=int(success)
        print(version, i+1, 'ok' if success else 'FAIL', name)
    print(version, passed,'/',len(checks))
