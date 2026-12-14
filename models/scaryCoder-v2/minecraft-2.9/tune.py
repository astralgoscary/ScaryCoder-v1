from pathlib import Path
import sys,numpy as np
with open(sys.argv[1],'rb') as f:
 d=int(np.fromfile(f,np.int32,1)[0])
 a=np.fromfile(f,dtype=[('idx','i'),('y','i'),('x','f',(d,)),('lse','f'),('top',[('token','i'),('z','f')],(24,)),('logit','f')])
assert d==1536 and set(a['idx'])==set(range(16)), set(a['idx'])
# Hold out two scenarios per platform; most of the first tokens are package/import/class.
fit=(a['idx']%8)<6
x=a['x'];x=x/(np.linalg.norm(x,axis=1,keepdims=True)+1e-8)
labels=a['y'];rows=np.unique(np.r_[labels[fit],a['top']['token'][fit,0]])
target=labels[:,None]==rows
mapping={t:i for i,t in enumerate(rows)}
z=np.full((len(a),len(rows)+1),-100,np.float32)
for i,r in enumerate(a):
 for t,s in r['top']:
  if t in mapping:z[i,mapping[t]]=s-r['lse']
 if r['y'] in mapping:z[i,mapping[r['y']]]=r['logit']-r['lse']
 z[i,-1]=np.log(max(1e-8,1-np.exp(z[i]).sum()))
w=np.zeros((len(rows),d),np.float32);best=w.copy();best_loss=float('inf')
def loss(mask,weights):
 b=x[mask]@weights.T
 v=z[mask].copy();v[:,:-1]+=b
 m=v.max(axis=1)
 return float(np.mean(a['lse'][mask]-a['logit'][mask]-(b*target[mask]).sum(1)+m+np.log(np.exp(v-m[:,None]).sum(1))))
def score(weights):return [loss(fit,weights),loss(~fit,weights)]
print('Base approximate loss',score(w),flush=True)
rng=np.random.default_rng(87)
epoch_best=0
for epoch in range(1,37):
 orders=rng.permutation(np.flatnonzero(fit))
 for i in range(0,len(orders),48):
  idx=orders[i:i+48]
  p=z[idx].copy();p[:,:-1]+=x[idx]@w.T
  p-=p.max(axis=1,keepdims=True);p=np.exp(p);p/=p.sum(axis=1,keepdims=True)
  w=.998*w-.38*(p[:,:-1]-target[idx]).T@x[idx]
 cur=loss(~fit,w)
 if cur<best_loss:
  best=w.copy();best_loss=cur;epoch_best=epoch
print('Selected epoch',epoch_best,'approximate loss',score(best),flush=True)
with Path(sys.argv[2]).open('wb') as f:
 for ident,row in zip(rows,best):
  np.int32(ident).tofile(f);row.tofile(f)
