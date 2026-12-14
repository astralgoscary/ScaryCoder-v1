import json,math,re,sys
from collections import Counter
from pathlib import Path
LABELS=('python-cli','python-http','web-static','java-swing','cpp-cli','android-java','sqlite-python','other')
def features(s):
 s=re.sub(r'```[\s\S]*?```',' ',s.lower().replace('ё','е'))
 words=re.findall(r'[a-zа-я0-9]+',s)[:110]
 out={'w:'+w for w in words}
 for w in words:
  x='^'+w+'$'
  out.update('t:'+x[i:i+3] for i in range(len(x)-2))
 out.update('b:'+x+' '+y for x,y in zip(words,words[1:]))
 return out
def load(path):
 return [line.split('\t',1) for line in Path(path).read_text(encoding='utf-8').splitlines() if line]
training=load(sys.argv[1]);raw={k:Counter() for k in LABELS};counts=Counter()
for k,t in training:
 raw[k].update(features(t));counts[k]+=1
vocab=sorted(set().union(*(d.keys() for d in raw.values())))
den={k:sum(raw[k].values())+.64*len(vocab) for k in LABELS}
weights={f:[round(math.log((raw[k][f]+.64)/den[k]),5) for k in LABELS] for f in vocab}
priors=[round(math.log(counts[k]/len(training)),6) for k in LABELS]
Path(sys.argv[2]).write_text('(function(r){r.ScaryStarterWeights='+json.dumps(dict(labels=LABELS,priors=priors,weights=weights),ensure_ascii=False,separators=(',',':'))+'})(globalThis);\n',encoding='utf-8')
