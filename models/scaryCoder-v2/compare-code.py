from importlib.util import spec_from_file_location,module_from_spec
from itertools import accumulate
from pathlib import Path
import json,re,statistics,sys
s=spec_from_file_location('runner',Path(__file__).with_name('safe-eval.py'))
run=module_from_spec(s);s.loader.exec_module(run)
ints=[[],[0],[-2,0,3,-2,0,3,1],[3,1,1],[-4,-1,-1],[0,0,0],[7,-5,2,0,-1],[1,1,3,3,3,2]]
words=[[],[''],['AAAA','bb','aaaa','a'],['h','o','h'],['Long','Same','Side'],['x','W','Y'],['a','A','A!','a!']]
lines=['','\n','x\ny',' \n x \n  \n y ','one line','\t \n\t\nend','begin\r\n\r\nend']
def second(xs):
    a=sorted(set(xs));return a[-2] if len(a)>1 else None
def longest_run(xs):
    best=count=0;previous=None
    for n in xs:
        count=count+1 if previous==n else 1
        best=max(best,count);previous=n
    return best
cases=[
    ('py',ints,lambda a:sum(x*x for x in a if x<0)),
    ('js',words,lambda a:max(a,key=len,default='')),
    ('py',ints,lambda a:next((x for x in a if x%2==0),None)),
    ('js',ints,lambda a:next((i for i,x in enumerate(a) if x<0),-1)),
    ('py',ints,lambda a:sum(x==y for x,y in zip(a,a[1:]))),
    ('js',ints,lambda a:statistics.median(a) if a else None),
    ('py',lines,lambda a:sum(bool(x.strip()) for x in a.splitlines())),
    ('js',words,lambda a:list(dict.fromkeys(x.lower() for x in a))),
    ('py',ints,second),
    ('js',ints,lambda a:[x for x in a if -2<=x<=2]),
    ('py',ints,lambda a:list(accumulate(a))),
    ('js',ints,longest_run),
]
summary={}
for path in map(Path,sys.argv[1:]):
    chunks=path.read_text().split('===END===')
    assert len(chunks)==len(cases)+1 and not chunks[-1].strip()
    rows=[]
    for i,((lang,items,expected),code) in enumerate(zip(cases,chunks),1):
        run.vectors=items
        aim=[expected(v) for v in items]
        clean='\x60\x60\x60' not in code and bool(re.match(r'\s*(?:def |function |const |let )',code))
        try:
            result=run.execute(lang,code)
            ok=result==aim
        except Exception as e:
            ok=False;result={'error':type(e).__name__}
        rows.append(dict(task=i,language=lang,passes=ok,plain_code=clean,expected=aim,actual=result))
    summary[path.stem]=dict(total=len(rows), passed=sum(r['passes'] for r in rows),
             plain_code=sum(r['plain_code'] for r in rows), passing_plain_code=sum(r['plain_code']and r['passes']for r in rows), details=rows)
print(json.dumps(summary,ensure_ascii=False,indent=2))
