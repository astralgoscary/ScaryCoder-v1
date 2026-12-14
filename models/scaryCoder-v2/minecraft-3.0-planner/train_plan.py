import json,math,re
from collections import Counter
from pathlib import Path
from sys import argv
LABELS=('command','join','other')
QUOTED=r'«[^»\n]*»|“[^”\n]*”|"[^"\n]*"'
def features(raw):
    anonymized=re.sub(QUOTED,' ',raw.lower().replace('ё','е'))
    anonymized=re.sub(r'/[a-z][a-z0-9_]{0,31}', ' cmdtoken ',anonymized)
    words=re.findall(r'[a-zа-я0-9]+',anonymized)[:75]
    if not words:return {}
    d=set('w:'+w for w in words)
    for w in words:
        k='^'+w+'$'
        for i in range(len(k)-2):d.add('t:'+k[i:i+3])
    return d
def data(path):
    return [line.split('\t',1) for line in Path(path).read_text(encoding='utf-8').splitlines() if line]
training=data(argv[1])
attrs={label:Counter() for label in LABELS}
examples=Counter()
for label,text in training:
    attrs[label].update(features(text));examples[label]+=1
vocab=sorted(set().union(*(c.keys() for c in attrs.values())))
den={l:sum(attrs[l].values())+.7*len(vocab) for l in LABELS}
weights={w:[round(math.log((attrs[l][w]+.7)/den[l]),5) for l in LABELS] for w in vocab}
priors=[round(math.log(examples[l]/len(training)),5) for l in LABELS]
Path(argv[2]).write_text('(function(r){r.ScaryPlanWeights='+json.dumps(dict(labels=LABELS,priors=priors,weights=weights),ensure_ascii=False,separators=(',',':'))+'})(globalThis);\n',encoding='utf-8')
