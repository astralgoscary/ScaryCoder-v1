from pathlib import Path
import sys
import numpy as np

with open(sys.argv[1],'rb') as f:
    dims=np.fromfile(f,np.int32,2)
    d,n=map(int,dims)
    data=np.fromfile(f,dtype=[('y','i'),('x','f',(d,)),('z','f',(n,))])
assert len(data)==60 and d==1536
assert len(np.unique(data['y']))==4
train=np.arange(len(data))%12<10
y=data['y']; x=data['x']; s=data['z']
rows=np.unique(np.r_[y[train],s[train].argmax(1)])
normal=s-s.max(1,keepdims=True)
mass=np.exp(normal).sum(1,keepdims=True)-np.exp(normal[:,rows]).sum(1,keepdims=True)
target=y[:,None]==rows
w=np.zeros((len(rows),d),dtype=np.float32)

def report(mask,weights):
    base=normal[mask]
    adjusted=base.copy()
    adjusted[:,rows]+=x[mask]@weights.T
    shifted=adjusted-adjusted.max(1,keepdims=True)
    expected=shifted[np.arange(mask.sum()),y[mask]]
    return {'first_token':int(np.count_nonzero(shifted.argmax(1)==y[mask])),
            'total':int(mask.sum()),'cross_entropy':float(np.mean(np.log(np.exp(shifted).sum(1))-expected))}
print('Base training',report(train,w),'development',report(~train,w),flush=True)
for _ in range(96):
    p=np.exp(normal[train][:,rows]+x[train]@w.T)
    p/=p.sum(1,keepdims=True)+mass[train]
    w-=.6*((p-target[train]).T@x[train]/train.sum()+.012*w)
scales=[0.25,0.4,0.55,0.7,0.85,1]
chosen=min(scales,key=lambda scale:(-report(~train,w*scale)['first_token'],scale))
w*=chosen
print('Trained training',report(train,w),'development',report(~train,w),'scale',chosen,flush=True)
out=Path(sys.argv[2])
out.parent.mkdir(parents=True,exist_ok=True)
with out.open('wb') as f:
    for token,row in zip(rows,w):
        np.int32(token).tofile(f)
        row.tofile(f)
