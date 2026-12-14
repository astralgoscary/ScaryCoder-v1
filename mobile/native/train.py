"""Train a sparse first-token logit correction on frozen Qwen hidden states."""
import numpy as np
import sys

with open(sys.argv[1],'rb') as f:
    d,n=np.fromfile(f,np.int32,2)
    data=np.fromfile(f,dtype=[('id','i'),('x','f',(d,)),('score','f',(n,))])
assert len(data)==22
train=data[:16]
y=train['id']
x=train['x']
s=train['score']
rows=np.unique(np.r_[y,s.argmax(1)])
weights=np.zeros((len(rows),d),dtype='f')
def report(block):
    z=block['score'].copy()
    z[:,rows]+=block['x']@weights.T
    z-=z.max(axis=1,keepdims=True)
    print('accuracy',sum(z.argmax(1)==block['id']),'/',len(block),'loss',
          np.mean(np.log(np.exp(z).sum(1))-z[np.arange(len(z)),block['id']]))
report(data[16:])
# The logits for all other vocabulary entries stay fixed.
a=s-s.max(1,keepdims=True)
other=np.exp(a).sum(1,keepdims=True)-np.exp(a[:,rows]).sum(1,keepdims=True)
for epoch in range(150):
    p=np.exp(a[:,rows]+x@weights.T)
    grad=p/(p.sum(1,keepdims=True)+other)-(y[:,None]==rows)
    weights-=0.6*(grad.T@x/len(x)+.002*weights)
report(train)
report(data[16:])
with open('adapter.bin','wb') as f:
    for idx,row in zip(rows,weights):
        np.int32(idx).tofile(f)
        row.tofile(f)
