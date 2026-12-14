from pathlib import Path
import argparse,json,os,re,subprocess,tempfile
args=argparse.ArgumentParser()
args.add_argument('outputs',nargs='+')
opts=args.parse_args()
if os.environ.get("SCARY_BENCH_REVIEWED")!="1":
 raise SystemExit("Review generated programs first, then set SCARY_BENCH_REVIEWED=1.")
cases=[
('Java',[('3 8\n','11'),('-4 2\n','-2'),('0 0\n','0')]),
('Java',[('  one   two three \n','3'),('   \n','0'),('hello\n','1')]),
('Java',[('-3 0 1 -7\n','2'),('','0'),('2 3 4','0')]),
('Java',[('4\n1 2 8 0\n','0 8 2 1'),('0\n',''),('1\n-6\n','-6')]),
('C++',[('10 3\n','7'),('0 2\n','-2'),('-4 -4\n','0')]),
('C++',[('4\n3 -2 7 0\n','8'),('0\n','0'),('1\n-2\n','-2')]),
('C++',[('0 1 0 -2 0\n','3'),('','0'),('2 -3','0')]),
('C++',[('box 21 and -7\n','3'),('\n','0'),('text\n','0')]),
]
reject=re.compile(r'\b(?:system|popen|fopen|remove|exec|eval|open)\s*\(|ProcessBuilder|Runtime\.getRuntime|java\.io\.(?:File|FileReader|FileOutputStream|RandomAccessFile)|java\.net|subprocess|__import__|#\s*include\s*[<"](?:unistd|sys/|fstream|windows)')
def new_cmd(argv, d, sample=None, t=14):
 return subprocess.run(argv,cwd=d,input=sample,env={'PATH':os.environ['PATH'],'HOME':d,'LANG':'C.UTF-8'},timeout=t,text=True,capture_output=True)
scores={}
for name in opts.outputs:
 chunks=Path(name).read_text().split('===END===')
 assert len(chunks)==9 and not chunks[-1].strip()
 found=[]
 for i,((lang,examples),raw) in enumerate(zip(cases,chunks),1):
  code=raw.strip()
  fenced=re.fullmatch(r'```[^\n]*\n(.*?)\n```',code,re.S)
  if fenced:code=fenced[1]
  row={'id':i,'language':lang,'compiled':False,'passed':False,'plain_source':fenced is None}
  if reject.search(code):
   row['detail']='non-fixture API not executed';found.append(row);continue
  try:
   with tempfile.TemporaryDirectory() as d:
    f=Path(d);is_java=lang=='Java'
    (f/('Main.java' if is_java else 'main.cpp')).write_text(code)
    compile_args=['javac','-proc:none','--release','17','Main.java'] if is_java else ['g++','-std=c++17','-O0','main.cpp','-o','scary-fixture']
    proc=new_cmd(compile_args,d)
    if proc.returncode==0 and is_java:
     proc=new_cmd(['jar','--create','--file','test.jar','--main-class','Main','Main.class'],d)
    row['compiled']=proc.returncode==0
    if proc.returncode:row['detail']=proc.stderr[:450]
    else:
     results=[]
     for inp,expected in examples:
      out=new_cmd(['java','-Xmx64m','-jar','test.jar'] if is_java else ['./scary-fixture'],d,inp,5)
      results.append(dict(pass_=not out.returncode and out.stdout.strip()==expected,expected=expected,actual=out.stdout.strip(),code=out.returncode))
     row.update(passed=all(x['pass_'] for x in results),tests=results)
  except subprocess.TimeoutExpired:row['detail']='timeout'
  found.append(row)
 scores[Path(name).stem]={'compiled':sum(r['compiled'] for r in found),'passed':sum(r['passed'] for r in found),'plain_source':sum(r['plain_source'] for r in found),'results':found}
print(json.dumps(scores,ensure_ascii=False,indent=2))
