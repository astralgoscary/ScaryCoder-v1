from pathlib import Path
import argparse,json,os,re,subprocess,tempfile
parser=argparse.ArgumentParser()
parser.add_argument('outputs',nargs='+')
parser.add_argument('--normalized',action='store_true')
parser.add_argument('--quality',default='../scary-next/repo-1.5/mobile/assets/quality.js')
args=parser.parse_args()
config=[
('Python','assert adjacent_increases([])==0; assert adjacent_increases([1,1,4,3,5])==2; assert adjacent_increases([9,-1,-3])==0'),
('Python','assert count_overlaps("aaaa","aa")==3; assert count_overlaps("abc","")==0; assert count_overlaps("banana","ana")==2; assert count_overlaps("","a")==0'),
('Python','a=[-4,-6,-2]; assert running_max(a)==[-4,-4,-2]; assert a==[-4,-6,-2]; assert running_max([])==[]'),
('Python','assert is_rotation("","") is True; assert is_rotation("abc","bca") is True; assert is_rotation("ab","xab") is False; assert is_rotation("abc","acb") is False'),
('C++','assert(countRises({})==0); assert(countRises({1,1,4,3,5})==2); assert(countRises({9,-1,-3})==0);'),
('C++','assert(firstRepeat({2,1,1,2})==1); assert(firstRepeat({})==-1); assert(firstRepeat({-3,7,-3})==-3); assert(firstRepeat({1,2,3})==-1);'),
('C++','assert(edgeSum({})==0); assert(edgeSum({6})==6); assert(edgeSum({-5,13,7})==2);'),
('C++','assert(allUnique({})); assert(allUnique({-3,0,2})); assert(!allUnique({-3,2,-3}));'),
('Java','assert Solution.countNonEmpty(new String[]{null," "," A ","","B"})==2; assert Solution.countNonEmpty(new String[]{})==0;'),
('Java','assert Solution.sumOdd(new int[]{-3,4,-1,6,2,7})==3; assert Solution.sumOdd(new int[]{})==0;'),
('Java','assert Solution.firstBelow(new int[]{4,4,3,2},4)==2; assert Solution.firstBelow(new int[]{},4)==-1; assert Solution.firstBelow(new int[]{4,5},4)==-1;'),
('Java','int[] input={-2,0,5}; int[] out=Solution.clampAll(input,-1,2); assert java.util.Arrays.equals(out,new int[]{-1,0,2}); assert java.util.Arrays.equals(input,new int[]{-2,0,5}); assert out!=input;'),
]
reject=re.compile(r'#\s*include\s*[<"](?:unistd|sys/|fstream|cstdio)|\b(?:system|popen|fopen|remove|exec|eval|open)\s*\(|ProcessBuilder|Runtime\.getRuntime|java\.io|java\.net|subprocess|__import__')
def cmd(argv,cwd,timeout):
    env={'PATH':os.environ['PATH'],'HOME':str(cwd),'LANG':'C.UTF-8'}
    r=subprocess.run(argv,cwd=cwd,timeout=timeout,env=env,text=True,capture_output=True)
    return r.returncode==0,(r.stderr or r.stdout)[:450]
def execute(lang,code,checks):
    # Local execution is only for the known reviewed synthetic benchmark outputs.
    if reject.search(code):return False,'denied non-benchmark API'
    if lang=='Python' and re.search(r'^\s*(?:from|import)\s',code,re.M):return False,'import outside benchmark'
    with tempfile.TemporaryDirectory() as tmp:
        d=Path(tmp)
        if lang=='Python':
            (d/'check.py').write_text(code+'\n'+checks+'\n')
            return cmd(['python3','-I','check.py'],d,4)
        if lang=='C++':
            (d/'check.cpp').write_text(code+'\n#include <cassert>\nint main(){'+checks+'}\n')
            ok,reason=cmd(['g++','-std=c++17','-O0','check.cpp','-o','test'],d,12)
            return cmd(['./test'],d,4) if ok else (ok,reason)
        (d/'Solution.java').write_text(code)
        (d/'Checker.java').write_text('public class Checker{public static void main(String[] args){'+checks+'}}')
        ok,reason=cmd(['javac','--release','17','Solution.java','Checker.java'],d,12)
        return cmd(['java','-Xmx64m','-ea','Checker'],d,4) if ok else (ok,reason)
report={}
for f in args.outputs:
    chunks=Path(f).read_text().split('===END===')
    assert len(chunks)==len(config)+1 and not chunks[-1].strip(),f
    cases=[]
    for i,((language,test),code) in enumerate(zip(config,chunks),1):
        code=code.strip()
        fenced=re.fullmatch(r'```[^\n]*\n(.*?)\n```',code,flags=re.S)
        if fenced:code=fenced[1]
        changed=[]
        if args.normalized:
            q=str(Path(args.quality).resolve())
            x=json.loads(subprocess.check_output(['node','-e','const fs=require("fs"),q=require(process.argv[1]);let d=JSON.parse(fs.readFileSync(0,"utf8"));console.log(JSON.stringify(q.normalize(...d)))',q],input=json.dumps([language,code]),text=True,timeout=5))
            code=x['code'];changed=x['changes']
        try:ok,reason=execute(language,code,test)
        except subprocess.TimeoutExpired:ok,reason=False,'timeout'
        cases.append(dict(task=i,language=language,passed=ok,plain_source=fenced is None,fixed_imports=changed,detail=reason))
    report[Path(f).stem]={'passed':sum(c['passed'] for c in cases),'plain_source':sum(c['plain_source'] for c in cases),'total':len(cases),'cases':cases}
print(json.dumps(report,ensure_ascii=False,indent=2))
