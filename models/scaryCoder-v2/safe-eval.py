import ast, json, re, resource, subprocess, sys
from pathlib import Path

vectors = [[], [0], [-2, 0, 3, -2, 0, 3, 1], [3, 1, 1], [-4, -1, -1], [0, 0, 0], [7, -5, 2, 0, -1]]
tasks = [
    ('py', lambda a: sum(x < 0 for x in a)), ('js', lambda a: sum(x > 0 for x in a)),
    ('py', lambda a: sum(x <= 0 for x in a)), ('js', lambda a: sum(x >= 0 for x in a)),
    ('py', lambda a: sum(x != 0 for x in a)), ('js', lambda a: [x for x in a if x == 0]),
    ('py', lambda a: [x for x in a if x <= 0]), ('js', lambda a: [x for x in a if x >= 0]),
    ('py', lambda a: [x for x in a if x > 0]), ('js', lambda a: [-x for x in a]),
    ('py', lambda a: max(a)-min(a) if a else 0), ('js', lambda a: sum(x*x for x in a)),
]

def python_worker():
    resource.setrlimit(resource.RLIMIT_CPU, (1, 1))
    resource.setrlimit(resource.RLIMIT_AS, (96*1024*1024, 96*1024*1024))
    request = json.load(sys.stdin)
    tree = ast.parse(request['source'])
    tree.body = [n for n in tree.body if isinstance(n, ast.FunctionDef)]
    assert tree.body and all(not n.decorator_list for n in tree.body)
    for n in ast.walk(tree):
        assert not isinstance(n, (ast.Import, ast.ImportFrom, ast.ClassDef, ast.Global, ast.Nonlocal))
        if isinstance(n, ast.Name):
            assert not n.id.startswith('_')
        if isinstance(n, ast.Attribute):
            assert n.attr in {'append', 'count', 'copy', 'extend', 'index', 'strip', 'split', 'splitlines', 'add'}
        if isinstance(n, ast.FunctionDef):
            assert not n.name.startswith('_')
    allowed = {k: getattr(__import__('builtins'), k) for k in
               'sum min max abs len list set dict tuple range enumerate filter map sorted int bool any all zip next str'.split()}
    context = {'__builtins__': allowed}
    exec(compile(tree, '<candidate>', 'exec'), context)
    print(json.dumps([context[tree.body[0].name](a) for a in request['vectors']], allow_nan=False))

JS = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const req = JSON.parse(fs.readFileSync(0, 'utf8'));
const context = vm.createContext(Object.create(null), {codeGeneration:{strings:false, wasm:false}});
const source = req.source + '\nJSON.stringify(' + JSON.stringify(req.vectors) + '.map(x => '+req.name+'(x)))';
const result = vm.runInContext(source, context, {timeout:500});
process.stdout.write(result);
"""

def execute(lang, code):
    code = code.strip()
    fenced = re.fullmatch(r'```(?:python|javascript|js|py)?\s*\n(.*?)\n```', code, flags=re.S)
    if fenced:
        code = fenced[1].strip()
    request = {'source':code, 'vectors':vectors}
    if lang == 'py':
        cmd = [sys.executable, '-I', __file__, '--worker']
    else:
        found = re.search(r'(?:^|\n)\s*(?:function\s+|(?:const|let|var)\s+)([a-zA-Z$][\w$]*)', code)
        if not found:
            raise ValueError('function not found')
        request['name'] = found[1]
        cmd = ['node', '--max-old-space-size=64', '-e', JS]
    result = subprocess.run(cmd, input=json.dumps(request), text=True, capture_output=True, timeout=3, check=True)
    return json.loads(result.stdout)

def main():
    report = {}
    for path in map(Path, sys.argv[1:]):
        parts = path.read_text().split('===END===')
        assert len(parts) == len(tasks)+1 and not parts[-1].strip(), path
        results = []
        for i, ((lang, fn), code) in enumerate(zip(tasks, parts), 1):
            expected = [fn(v) for v in vectors]
            try:
                output = execute(lang, code)
                passed = json.dumps(output, sort_keys=True) == json.dumps(expected, sort_keys=True)
                row = dict(task=i, language=lang, passed=passed, expected=expected, actual=output)
            except (ValueError, subprocess.SubprocessError) as ex:
                row = dict(task=i, language=lang, passed=False, expected=expected, error=type(ex).__name__)
            results.append(row)
        report[path.stem] = dict(passed=sum(r['passed'] for r in results), total=len(tasks), results=results)
    print(json.dumps(report, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    python_worker() if sys.argv[1:2] == ['--worker'] else main()
