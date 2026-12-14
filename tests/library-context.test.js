'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const lib = require('../mobile/assets/library-context.js');

assert.equal(lib.entries.length, 56);
assert.equal(new Set(lib.entries.map(x => x.name)).size, lib.entries.length);
assert.deepEqual(new Set(lib.entries.map(x => x.group)), new Set(['stdlib', 'fabric', 'paper', 'telegram']));
assert.ok(lib.entries.every(x => x.aliases.length >= 3 && new URL(x.source).protocol === 'https:' && x.hint));
assert.ok(lib.entries.every(x => Object.isFrozen(x) && Object.isFrozen(x.aliases)));

const names = (language, query, limit) => lib.lookup(language, query, limit).map(x => x.name);
assert.deepEqual(names('C++20', 'Use STD::RANGES::SORT on std::vector.'), ['std::ranges::sort','std::vector']);
assert.deepEqual(names('C++', 'vector'), ['std::vector']);
assert.deepEqual(names('CPP', 'покажи <string_view>'), ['std::string_view']);
assert.deepEqual(names('C++17', 'std::vectorized and optionalized'), []);
assert.deepEqual(names('Python', 'PATHLIB.Path'), ['pathlib']);
assert.deepEqual(names('Питон', 'Сделай sqlite3.connect для SQLite'), ['sqlite3']);
assert.deepEqual(names('Python 3.12', 'my_json_utils reads myunittest'), []);
assert.deepEqual(names('Java', 'Optional; do not use pathlib and std::span'), ['Optional']);
assert.deepEqual(names('JavaScript', 'Optional JSON'), []);
assert.deepEqual(names('', 'java.nio.file.Files and pathlib.Path'), ['Files / Path','pathlib']);

assert.deepEqual(names('java', 'Paper'), ['Paper / plugin.yml']);
assert.deepEqual(names('java', 'Напечатай на paper'), []);
assert.deepEqual(names('java', 'Minecraft: Fabric, затем BukkitScheduler'), ['Paper scheduler','Fabric Loader / ModInitializer']);
assert.deepEqual(names('Java', 'CustomPacketPayload и ServerPlayNetworking'), ['Fabric networking']);
assert.ok(names('Python', 'Telegram getUpdates + answerCallbackQuery').includes('Telegram inline keyboard'));
assert.deepEqual(names('Telegram', 'getUpdates'), ['Telegram getUpdates']);
assert.deepEqual(names('Python', 'call sendMessage on the custom websocket'), []);
assert.deepEqual(names('JavaScript', 'Telegram sendMessage'), ['Telegram sendMessage']);

assert.deepEqual(names('Python', 'json csv pathlib heapq argparse', 1), ['argparse']);
assert.equal(names('Python', 'json csv pathlib heapq argparse').length, 3);
assert.deepEqual(names('Python', 'json', 0), []);
assert.equal(lib.context('C++', 'std::span plus some UNCITED_USER_TEXT').includes('UNCITED_USER_TEXT'), false);
assert.equal(lib.context('Java', 'some unknown library'), '');
const context = lib.context('C++', 'std::vector, std::string_view, std::chrono, std::span, std::from_chars');
assert.ok(context.length <= 1000 && context.includes('https://eel.is/') && context.endsWith(']'));
assert.equal(lib.context('Python', 'x'.repeat(20000)), '');

const browser = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../mobile/assets/library-context.js'),'utf8'), browser);
assert.equal(browser.ScaryLibrary.entries.length, 56);
assert.equal(browser.ScaryLibrary.lookup('Python','PATHLIB')[0].name, 'pathlib');
console.log('Library context: 56 entries; 32 Node/browser checks passed.');
