import subprocess as sp,json,tempfile,pathlib,shutil
engine=pathlib.Path('mobile/assets/engine.js').read_text()
cases=json.loads(sp.check_output(['node','-e',engine+"""
console.log(JSON.stringify(Object.keys(targets).flatMap(l=>recipes.map(r=>generate(l,r[0])))))"""]))
assert len(cases)==300
with tempfile.TemporaryDirectory() as d:
 for i,c in enumerate(cases):
    expected=[9,3,18,36,216,18,18,360,12,-15,45,8,720,6,3][i%15]
    f=c['name']
    ext=f.split('.')[1]
    assert c['code'].count('(')==c['code'].count(')') and '<calcFact' not in c['code']
    cmd=dict(py='python3',js='node',pl='perl',go='go run',c='gcc',cpp='g++',php='php',rb='ruby',rs='rustc',java='java').get(ext)
    if ext=='go' and shutil.which('go') and sp.run(['go','version'],capture_output=True).returncode:continue
    if not cmd or not shutil.which(cmd.split()[0]):continue
    pathlib.Path(d,f).write_text(c['code'])
    run=cmd.split()+[f]
    if ext in ('c','cpp','rs'):
        sp.run(run+['-o','sample'],cwd=d,check=True)
        run=['./sample']
    result=sp.check_output(run,cwd=d).decode().strip()
    assert result==str(expected),(c,result,expected)
    if i%15==14:print(ext,'OK',flush=True)
print(len(cases),'generated')
