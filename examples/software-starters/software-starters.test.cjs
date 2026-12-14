'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const api = require('../../mobile/assets/software-starters.js');

const repository = path.resolve(__dirname, '../..');
const stockJdk = path.join(repository, 'ark-fabric/.reference/jdk/bin');
const androidTools = path.join(repository, 'scary-next/tool');
const selectedJdk = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : stockJdk;
const javac = fs.existsSync(path.join(selectedJdk, 'javac')) ? path.join(selectedJdk, 'javac') : 'javac';
const cmakeLocal = path.join(repository, 'scary-training/.venv/bin/cmake');
const cmake = process.env.CMAKE || (fs.existsSync(cmakeLocal) ? cmakeLocal : 'cmake');
const androidJar = process.env.ANDROID_PLATFORM_JAR || path.join(androidTools, 'android-34/android.jar');
const buildTools = process.env.ANDROID_BUILD_TOOLS || path.join(androidTools, 'android-15');
const tool = name => path.join(buildTools, name);

function run(cwd, executable, args, expected = 0, options = {}) {
    const result = spawnSync(executable, args, { cwd, encoding: 'utf8', timeout: 20000, ...options });
    if (result.error) throw result.error;
    assert.equal(result.status, expected, result.stderr || result.stdout);
    return result.stdout;
}

function available(executable, args = ['--version']) {
    return spawnSync(executable, args, { encoding: 'utf8', timeout: 4000 }).status === 0;
}

function withStarter(id, action) {
    const cwd = fs.mkdtempSync(path.join(__dirname, '.starter-test-'));
    try {
        for (const file of api.project(id).files) {
            const destination = path.join(cwd, file.path);
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.writeFileSync(destination, file.content);
        }
        return action(cwd);
    } finally {
        fs.rmSync(cwd, { recursive: true, force: true });
    }
}

test('seven isolated, complete projects with deterministic export paths', () => {
    assert.deepEqual(api.entries.map(entry => entry.id), [
        'python-cli', 'python-http', 'web-static', 'java-swing', 'cpp-cli', 'android-java', 'sqlite-python',
    ]);
    assert.equal(api.project('unknown'), null);
    for (const entry of api.entries) {
        const a = api.project(entry.id);
        const b = api.project(entry.id, '../../evil\n<script>');
        assert.notEqual(b.name, a.name);
        assert.equal(b.name.includes('\n'), false);
        assert.deepEqual(a.files, b.files);
        assert.ok(a.files.length >= 2);
        assert.ok(a.files.some(file => file.path === a.entryPath));
        assert.ok(a.files.some(file => file.path === 'README.md'));
        assert.equal(new Set(a.files.map(file => file.path)).size, a.files.length);
        for (const file of a.files) {
            assert.match(file.path, /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/);
            assert.ok(file.path.split('/').every(part => part !== '.' && part !== '..'));
            assert.ok(file.content.trim().length > 0);
        }
        b.files[0].content = 'mutation';
        assert.deepEqual(api.project(entry.id).files, a.files);
    }
});

test('Python CLI executes file, stdin and missing input paths', () => withStarter('python-cli', cwd => {
    assert.deepEqual(JSON.parse(run(cwd, 'python3', ['main.py', 'example.txt', '--json'])),
        { lines: 2, words: 4, characters: 26 });
    assert.deepEqual(JSON.parse(run(cwd, 'python3', ['main.py', '-', '--json'], 0, { input: 'a b\n' })),
        { lines: 1, words: 2, characters: 4 });
    run(cwd, 'python3', ['main.py', 'not-there.txt'], 2);
}));

test('local HTTP API exercises JSON routes and a real loopback listener', () => withStarter('python-http', cwd => {
    run(cwd, 'python3', ['-m', 'unittest', '-q']);
    const loop = String.raw`
import json
import threading
import urllib.request
from http.server import HTTPServer
from server import Handler

with HTTPServer(("127.0.0.1", 0), Handler) as server:
    worker = threading.Thread(target=server.handle_request, daemon=True)
    worker.start()
    with urllib.request.urlopen("http://127.0.0.1:%d/stats?n=4&n=-5" % server.server_port, timeout=5) as response:
        assert response.headers["Content-Type"].startswith("application/json")
        assert json.load(response) == {"count": 2, "sum": -1, "min": -5, "max": 4}
    worker.join(2)
    assert not worker.is_alive()
`;
    run(cwd, 'python3', ['-c', loop]);
}));

test('static web project: add, complete, reopen and delete with local storage', () => withStarter('web-static', cwd => {
    const saved = new Map();
    const html = fs.readFileSync(path.join(cwd, 'index.html'), 'utf8');
    assert.match(html, /src="app\.js"/);
    assert.match(html, /href="style\.css"/);
    const code = fs.readFileSync(path.join(cwd, 'app.js'), 'utf8');
    class Element {
        constructor() { this.value = ''; this.textContent = ''; this.checked = false; this.children = []; this.dataset = {}; this.handlers = {}; }
        addEventListener(event, fn) { this.handlers[event] = fn; }
        setAttribute() {}
        replaceChildren() { this.children = []; }
        append(...children) { this.children.push(...children); }
        appendChild(child) { this.children.push(child); }
        focus() {}
    }
    function initialize() {
        const controls = Object.fromEntries(['#form','#task','#status','#tasks'].map(key => [key, new Element()]));
        const localStorage = { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) };
        const document = { querySelector: selector => controls[selector], createElement: () => new Element() };
        vm.runInNewContext(code, { document, localStorage }, { timeout: 2000 });
        return controls;
    }
    let browser = initialize();
    browser['#task'].value = '<b>literal text</b>';
    browser['#form'].handlers.submit({ preventDefault() {} });
    let row = browser['#tasks'].children[0];
    assert.equal(row.children[1].textContent, '<b>literal text</b>');
    row.children[0].checked = true;
    row.children[0].handlers.change();
    assert.equal(browser['#status'].textContent, 'Осталось: 0');
    browser = initialize();
    row = browser['#tasks'].children[0];
    assert.equal(row.dataset.done, 'true');
    row.children[2].handlers.click();
    assert.equal(browser['#tasks'].children.length, 0);
    assert.equal(saved.get('scary-starter-tasks-v1'), '[]');
}));

test('Java Swing starter compiles with Java 17 target; headless self-test runs', { skip: !available(javac) }, () => withStarter('java-swing', cwd => {
    fs.mkdirSync(path.join(cwd, 'out'));
    run(cwd, javac, ['--release', '17', '-encoding', 'UTF-8', '-d', 'out', 'src/Main.java']);
    assert.equal(run(cwd, 'java', ['-Djava.awt.headless=true', '-cp', 'out', 'Main', '--self-test']).trim(), 'OK');
}));

test('C++ stats compiles with strict warnings; rejects malformed values', { skip: !available('g++') }, () => withStarter('cpp-cli', cwd => {
    run(cwd, 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-pedantic', 'src/main.cpp', '-o', 'number_stats']);
    assert.equal(run(cwd, './number_stats', ['3', '-2', '7']).trim(), 'count=3 min=-2 max=7 mean=2.666666667');
    run(cwd, './number_stats', ['nan'], 2);
    run(cwd, './number_stats', ['2x'], 2);
}));

test('portable CMake build and CTest case', { skip: !available(cmake) }, () => withStarter('cpp-cli', cwd => {
    run(cwd, cmake, ['-S', '.', '-B', 'build']);
    run(cwd, cmake, ['--build', 'build']);
    const ctest = path.isAbsolute(cmake) ? path.join(path.dirname(cmake), 'ctest') : 'ctest';
    assert.match(run(cwd, ctest, ['--test-dir', 'build', '--output-on-failure']), /100% tests passed/);
}));

test('Android Activity, resources and manifest compile/link with SDK 34', {
    skip: !fs.existsSync(androidJar) || !fs.existsSync(tool('aapt2')) || !available(javac),
}, () => withStarter('android-java', cwd => {
    const androidManifest = 'app/src/main/AndroidManifest.xml';
    const manifest = fs.readFileSync(path.join(cwd, androidManifest), 'utf8');
    assert.match(manifest, /android:exported="true"/);
    assert.doesNotMatch(manifest, /uses-permission/);
    assert.match(fs.readFileSync(path.join(cwd, 'app/build.gradle'), 'utf8'), /compileSdk 34/);
    assert.match(fs.readFileSync(path.join(cwd, 'build.gradle'), 'utf8'), /version '8\.7\.3'/);
    // AGP supplies the namespace; direct AAPT2 receives the same identity in a temporary manifest.
    fs.writeFileSync(path.join(cwd, 'AndroidManifest.xml'),
        manifest.replace('<manifest ', '<manifest package="com.example.scarystarter" '));
    for (const directory of ['gen', 'classes', 'dex']) fs.mkdirSync(path.join(cwd, directory));
    run(cwd, tool('aapt2'), ['compile', '--dir', 'app/src/main/res', '-o', 'res.zip']);
    run(cwd, tool('aapt2'), ['link', '-I', androidJar, '--manifest', 'AndroidManifest.xml',
        '--min-sdk-version', '23', '--target-sdk-version', '34', '--java', 'gen', '-o', 'resources.apk', 'res.zip']);
    run(cwd, javac, ['--release', '17', '-encoding', 'UTF-8', '-cp', androidJar, '-d', 'classes',
        'gen/com/example/scarystarter/R.java', api.project('android-java').entryPath]);
    const classes = fs.readdirSync(path.join(cwd, 'classes/com/example/scarystarter'))
        .filter(file => file.endsWith('.class')).map(file => 'classes/com/example/scarystarter/' + file);
    run(cwd, tool('d8'), ['--lib', androidJar, '--min-api', '23', '--output', 'dex', ...classes]);
    assert.ok(fs.statSync(path.join(cwd, 'dex', 'classes.dex')).size > 100);
    const metadata = run(cwd, tool('aapt'), ['dump', 'badging', 'resources.apk']);
    assert.match(metadata, /package: name='com.example.scarystarter'/);
    assert.match(metadata, /launchable-activity: name='com.example.scarystarter.MainActivity'/);
}));

test('SQLite starter preserves quoted labels across independent calls', () => withStarter('sqlite-python', cwd => {
    const label = "Rita's task";
    assert.match(run(cwd, 'python3', ['tasks.py', '--db', 'test.sqlite3', 'add', label]), /Added #1/);
    assert.equal(run(cwd, 'python3', ['tasks.py', '--db', 'test.sqlite3', 'list']).trim(), "1: [ ] Rita's task");
    assert.match(run(cwd, 'python3', ['tasks.py', '--db', 'test.sqlite3', 'done', '1']), /Completed #1/);
    assert.equal(run(cwd, 'python3', ['tasks.py', '--db', 'test.sqlite3', 'list']).trim(), "1: [x] Rita's task");
    run(cwd, 'python3', ['tasks.py', '--db', 'test.sqlite3', 'done', '999'], 2);
}));
