import json,os,re,resource,subprocess,sys,tempfile
from pathlib import Path
assert os.getenv('SCARY_REVIEWED')=='1','Review the generated test source before running.'
def call(argv,d,expect=True,timeout=12):
 def limited():resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 result=subprocess.run(argv,cwd=d,capture_output=True,text=True,timeout=timeout,preexec_fn=limited,
     env={'PATH':os.environ['PATH'],'HOME':str(d),'LANG':'C.UTF-8'})
 return (result.returncode==0)==expect
summary={}
for fn in map(Path,sys.argv[1:]):
 parts=fn.read_text().split('===END===');assert len(parts)==5
 cases=[]
 for i,code in enumerate(parts[:-1]):
  code=code.strip();m=re.fullmatch(r'```[^\n]*\n(.*?)\n```',code,flags=re.S)
  if m:code=m[1]
  if re.search(r'\b(?:system|popen|exec|open|eval)\s*\(|java\.io\.|java\.net\.|ProcessBuilder|subprocess|__import__',code):
   cases.append(False);continue
  with tempfile.TemporaryDirectory() as td:
   d=Path(td)
   if i<2:
    good=['test_is_even(lambda n:n%2==0)','test_first_char(lambda s:s[0] if s else "")'][i]
    bad=['test_is_even(lambda n:True)','test_first_char(lambda s:"a")'][i]
    (d/'good.py').write_text(code+'\n'+good+'\n')
    (d/'bad.py').write_text(code+'\n'+bad+'\n')
    cases.append(call(['python3','-I','good.py'],d) and call(['python3','-I','bad.py'],d,False))
   elif i==2:
    (d/'Solution.java').write_text(code)
    (d/'Test.java').write_text('public class Test{public static void main(String[] args){Solution.testIsEmpty(args.length==0 ? String::isEmpty : x -> x.trim().isEmpty());}}')
    cases.append(call(['javac','-proc:none','--release','17','Solution.java','Test.java'],d) and call(['java','-ea','Test'],d) and call(['java','-ea','Test','wrong'],d,False))
   else:
    (d/'test.cpp').write_text(code+'\nint good(int x){return x<0?-x:x;}int bad(int x){return x;}int main(int argc,char**){testAbs(argc==1?good:bad);}')
    cases.append(call(['g++','-std=c++17','test.cpp','-o','test'],d) and call(['./test'],d) and call(['./test','wrong'],d,False))
 summary[fn.stem]={'passed':sum(cases),'total':len(cases),'cases':cases}
print(json.dumps(summary,indent=2))
