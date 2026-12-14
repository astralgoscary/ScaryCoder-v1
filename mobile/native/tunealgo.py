"""Fit a sparse token adapter to the Python and JavaScript examples using cached features."""
import sys
import numpy as np
with open(sys.argv[1],'rb') as f:
    d=int(np.fromfile(f,np.int32,1)[0])
    data=np.fromfile(f,dtype=[('idx','i'),('y','i'),('x','f',(d,)),('lse','f'),('top',[('token','i'),('z','f')],(24,)),('logit','f')])
filter_mode = len(sys.argv) == 3 and sys.argv[2] == '--filter'
assert data['idx'].max()==77
if not filter_mode:
    data=data[data['idx']<44]
train=(data['idx']<12) | ((data['idx']>=14) & (data['idx']<30)) | ((data['idx']>=34) & (data['idx']<64)) | (data['idx']>=68)
x=data['x'].copy()
x/=np.linalg.norm(x,axis=1,keepdims=True)
labels=data['y']
rows=np.unique(np.r_[labels[train],data['top']['token'][train,0]])
w=np.zeros((len(rows),d),dtype='f')
ids=np.r_[rows,-1]
z=np.full((len(x),len(ids)),-100,dtype='f')
mapping={v:i for i,v in enumerate(rows)}
# Approximate the unchanged vocabulary tail by a single fixed probability mass.
for i,a in enumerate(data):
    for t,s in a['top']:
        if t in mapping:z[i,mapping[t]]=s-a['lse']
    if a['y'] in mapping:z[i,mapping[a['y']]]=a['logit']-a['lse']
    z[i,-1]=np.log(max(1e-8,1-np.exp(z[i]).sum()))
target=labels[:,None]==rows
def evaluate():
    losses=[]
    for mask in [train,~train]:
        bias=x[mask]@w.T
        y=z[mask].copy()
        y[:,:-1]+=bias
        loss=data['lse'][mask]-data['logit'][mask]-(bias*target[mask]).sum(1)+np.log(np.exp(y).sum(1))
        losses.append(float(loss.mean()))
    return losses
print("Zero correction", evaluate())
best=float("inf")
best_epoch=0
best_weights=w.copy()
rng=np.random.default_rng(42)
for epoch in range(1,81):
    batches=rng.permutation(np.flatnonzero(train))
    for k in range(0,len(batches),32):
        b=batches[k:k+32]
        y=z[b].copy()
        y[:,:-1]+=x[b]@w.T
        p=np.exp(y)
        p/=p.sum(1,keepdims=True)
        w=.999*w-.72*(p[:,:-1]-target[b]).T@x[b]
    fit,validation=evaluate()
    if validation<best-0.0001:
        best=validation
        best_weights=w.copy()
        best_epoch=epoch
    if epoch-best_epoch>=8:
        break
w=best_weights
print("Trained epochs",epoch,"selected",best_epoch,"approximate losses",evaluate())
with open('filter.bin' if filter_mode else 'algo.bin','wb') as f:
    for idx,row in zip(rows,w):
        np.int32(idx).tofile(f)
        row.tofile(f)
