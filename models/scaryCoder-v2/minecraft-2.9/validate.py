import json,os,re,subprocess,sys,tempfile
from pathlib import Path
root=Path(os.environ['SCARY_V27_ROOT']).resolve()
ark=root/'ark-fabric'
paper=root/'scary-build28/minecraft/paper/.paper-cache'
named=next((ark/'.gradle/loom-cache/minecraftMaven/net/minecraft').rglob('*.jar'))
fabric=[named,*[x for x in (ark/'.gradle/loom-cache/remapped_mods').rglob('*.jar') if 'sources' not in x.name],
        *(ark/'.reference/production-test/libraries').rglob('*.jar')]
papercp=[x for x in paper.glob('*.jar') if x.is_file()]
jdk=ark/'.reference/jdk/bin/javac'
test=[
 ('fabric','IdeaMod','app.scarycoder.fabric','CommandRegistrationCallback','serverguide',fabric,r'Commands\.literal\s*\(\s*"serverguide"'),
 ('paper','IdeaPlugin','app.scarycoder.paper','JavaPlugin','aboutidea',papercp,r'getCommand\s*\(\s*"aboutidea"'),
]
reports={}
for filename in sys.argv[1:]:
 path=Path(filename);parts=path.read_text().split('===END===')
 assert len(parts)==len(test)+1 and not parts[-1].strip(),filename
 answers=[]
 for (platform,cls,pkg,symbol,name,cp,registration),raw in zip(test,parts):
  raw=raw.strip()
  fence=re.match(r'```[^\n]*\n(.*?)(?:\n```|$)',raw,re.S)
  source=fence[1] if fence else raw
  semantic=bool(re.search(r'\bpackage\s+'+re.escape(pkg)+r'\s*;',source)
    and re.search(r'\bclass\s+'+cls+r'\b',source) and symbol in source and re.search(registration,source))
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);src=d/(cls+'.java');src.write_text(source)
   proc=subprocess.run([str(jdk),'-proc:none','--release','21','-encoding','UTF-8','-cp',os.pathsep.join(map(str,cp)),'-d',tmp,str(src)],
                       cwd=tmp,text=True,timeout=35,capture_output=True)
  compiled=proc.returncode==0
  answers.append(dict(platform=platform,compiled=compiled,matches_contract=semantic,
                    passed=compiled and semantic,diagnostics=proc.stderr[:900]))
 reports[path.stem]={'passed':sum(1 for x in answers if x['passed']),'total':len(answers),'cases':answers}
print(json.dumps(reports,indent=2,ensure_ascii=False))
