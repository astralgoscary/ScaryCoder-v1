from pathlib import Path
import json,os,re,subprocess,sys,tempfile
if os.environ.get('SCARY_REVIEWED')!='1':raise SystemExit('Manually inspect the generated benchmark files first.')
checks=[
('Python','assert first_even([]) is None\nassert first_even([1,3]) is None\nassert first_even([1,2,4])==2'),
('Python','''test_abs_fn(abs)
def mutant_survives(fn):
    try: test_abs_fn(fn)
    except AssertionError: return False
    return True
assert not mutant_survives(lambda n:n)
assert not mutant_survives(lambda n:1 if n==0 else abs(n))
assert not mutant_survives(lambda n:-n if n>0 else abs(n))
'''),
('C++','assert(firstGreater({5,5,6},5)==2); assert(firstGreater({-2,-1},-2)==1); assert(firstGreater({},4)==-1);'),
('C++','assert(countRuns({})==0); assert(countRuns({1})==1); assert(countRuns({1,1,0,0,1})==3); assert(countRuns({1,-2,1})==3);'),
('Java','assert Solution.countNonEmpty(new String[]{null," ","foo"," foo "})==2; assert Solution.countNonEmpty(new String[]{})==0;'),
('Java','int[] x={-3,0,3};int[] y=Solution.clampAll(x,-1,1);assert java.util.Arrays.equals(x,new int[]{-3,0,3});assert java.util.Arrays.equals(y,new int[]{-1,0,1});assert x!=y;int[] e={};assert Solution.clampAll(e,-1,1)!=e;'),
]
deny=re.compile(r'\b(?:system|popen|fopen|remove|exec|eval|open)\s*\(|ProcessBuilder|Runtime\.getRuntime|java\.io\.File|java\.net|subprocess|__import__|#\s*include\s*[<"](?:unistd|sys/|fstream|windows)')
def invoke(cmd,cwd,timeout=12):
 r=subprocess.run(cmd,cwd=cwd,text=True,capture_output=True,timeout=timeout,env={'PATH':os.environ['PATH'],'HOME':str(cwd),'LANG':'C.UTF-8'})
 return r.returncode==0,(r.stderr or r.stdout)[:360].replace(str(cwd),'<fixture>')
report={}
for f in map(Path,sys.argv[1:]):
 fragments=f.read_text().split('===END===')
 assert len(fragments)==7 and not fragments[-1].strip(),f
 records=[]
 for i,((lang,test),code) in enumerate(zip(checks,fragments),1):
  code=code.strip()
  m=re.fullmatch(r'```[^\n]*\n(.*?)\n```',code,flags=re.S)
  if m:code=m[1]
  if deny.search(code):
   records.append(dict(id=i,lang=lang,passed=False,diagnostic='blocked API outside benchmark'))
   continue
  try:
   with tempfile.TemporaryDirectory() as td:
    d=Path(td)
    if lang=='Python':
     (d/'test.py').write_text(code+'\n'+test+'\n')
     ok,msg=invoke(['python3','-I','test.py'],d,4)
    elif lang=='C++':
     (d/'test.cpp').write_text(code+'\n#include <cassert>\nint main(){'+test+'}\n')
     ok,msg=invoke(['g++','-std=c++17','test.cpp','-o','test'],d)
     if ok:ok,msg=invoke(['./test'],d,5)
    else:
     (d/'Solution.java').write_text(code)
     (d/'Checker.java').write_text('public class Checker{public static void main(String[] args){'+test+'}}')
     ok,msg=invoke(['javac','-proc:none','--release','17','Solution.java','Checker.java'],d,16)
     if ok:ok,msg=invoke(['java','-Xmx64m','-ea','Checker'],d,5)
  except subprocess.TimeoutExpired:ok,msg=False,'timeout'
  records.append(dict(id=i,lang=lang,passed=ok,diagnostic=msg))
 report[f.stem]={'passed':sum(x['passed'] for x in records),'total':len(records),'details':records}
print(json.dumps(report,indent=2,ensure_ascii=False))
