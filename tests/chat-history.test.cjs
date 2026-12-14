'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../mobile/assets/chat-history.js');

let IDBFactory;
try { ({ IDBFactory } = require('fake-indexeddb')); } catch (_) {}

class LocalStorage {
    constructor(entries = {}) {
        this.data = new Map(Object.entries(entries));
        this.failWrites = false;
    }
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
    setItem(key, value) {
        if (this.failWrites) throw new DOMException('Archive quota exceeded', 'QuotaExceededError');
        this.data.set(key, String(value));
    }
    removeItem(key) { this.data.delete(key); }
}

const local = (storage, more = {}) => ({ localStorage: storage, indexedDB: undefined, navigator: undefined, ...more });
const record = (id, text, updatedAt = 1) => ({ id, messages: [['mine', text]], updatedAt });

async function historiesStaySeparate(options) {
    const archive = await open(options);
    const long = Array.from({ length: 700 }, (_, i) => [i % 2 ? 'bot' : 'mine', 'Строка ' + i]);
    const first = { id: 'first', title: 'Первый чат', messages: long, updatedAt: 9 };
    const a = archive.save(first);
    first.messages[0][1] = 'mutation that must not affect queued save';
    const b = archive.save(record('second', 'Вторая задача', 20));
    const c = archive.list();
    const d = archive.load('first');
    await a;
    await b;
    const metadata = await c;
    assert.deepEqual(metadata, [
        { id: 'second', title: 'Вторая задача', updatedAt: 20, messageCount: 1 },
        { id: 'first', title: 'Первый чат', updatedAt: 9, messageCount: 700 },
    ]);
    assert.equal((await d).messages[0][1], 'Строка 0');
    assert.equal((await d).messages[699][1], 'Строка 699');
    await archive.close();

    const reopened = await open(options);
    const original = await reopened.load('first');
    assert.equal(original.messages.length, 700);
    original.messages[0][1] = 'mutating the loaded value must not alter storage';
    assert.equal((await reopened.load('first')).messages[0][1], 'Строка 0');
    assert.equal(await reopened.remove('first'), true);
    assert.equal(await reopened.remove('first'), false);
    assert.equal(await reopened.load('first'), null);
    assert.equal((await reopened.load('second')).messages[0][1], 'Вторая задача');
    assert.deepEqual((await reopened.list()).map(x => x.id), ['second']);
    await reopened.close();
}

test('local fallback: history is separate and complete over reopen', async () => {
    await historiesStaySeparate(local(new LocalStorage()));
});

test('IndexedDB: history is separate and complete over reopen', { skip: !IDBFactory }, async () => {
    await historiesStaySeparate(local(new LocalStorage(), { indexedDB: new IDBFactory() }));
});

test('legacy visible history imported once, associated with current code owner', async () => {
    const storage = new LocalStorage({
        scaryChatId: 'previous', scaryChat: JSON.stringify([['bot', 'Привет'], ['mine', 'Сделай GUI']]),
    });
    const options = local(storage, { legacyId: 'current-code-owner', indexedDB: IDBFactory ? new IDBFactory() : undefined });
    const first = await open(options);
    assert.equal(first.migration.status, 'imported');
    assert.equal(first.migration.count, 2);
    assert.equal(first.migration.id, 'current-code-owner');
    assert.equal((await first.load('current-code-owner')).title, 'Сделай GUI');
    assert.equal(await first.load('previous'), null);
    assert.equal(storage.getItem('scaryChat'), null);
    await first.close();

    // An old in-memory page could recreate the obsolete key; the archive does not re-import it.
    storage.setItem('scaryChat', JSON.stringify([['mine', 'stale']]));
    const second = await open(options);
    assert.equal(second.migration.alreadyApplied, true);
    assert.equal((await second.load('current-code-owner')).messages.length, 2);
    await second.remove('current-code-owner');
    await second.close();
    const third = await open(options);
    assert.equal(await third.load('current-code-owner'), null);
    assert.deepEqual(await third.list(), []);
    await third.close();
});

test('bad legacy entries reported without erasing the original', async () => {
    const storage = new LocalStorage({ scaryChat: '[["mine","valid"],null,["broken"]]' });
    const archive = await open(local(storage));
    assert.equal(archive.migration.skipped, 2);
    assert.equal(archive.migration.count, 1);
    assert.equal((await archive.load('legacy-visible')).messages[0][1], 'valid');
    assert.notEqual(storage.getItem('scaryChat'), null);
});

test('same timestamp is ordered deterministically, queue survives bad inputs', async () => {
    const archive = await open(local(new LocalStorage()));
    const a = archive.save(record('b', 'B'));
    const bad = archive.save({ id: 'z', messages: [undefined] });
    const sparse = archive.save({ id: 'y', messages: new Array(1) });
    const b = archive.save(record('a', 'A'));
    const compare = archive.list();
    await Promise.all([a, assert.rejects(bad, /Invalid chat messages/), assert.rejects(sparse, /Invalid chat messages/), b]);
    assert.deepEqual((await compare).map(x => x.id), ['a', 'b']);
    const update = archive.save(record('a', 'Changed', 2));
    const remove = archive.remove('a');
    const load = archive.load('a');
    assert.equal((await update).updatedAt, 2);
    assert.equal(await remove, true);
    assert.equal(await load, null);
});

test('quota failures are visible and do not overwrite the saved archive', async () => {
    const storage = new LocalStorage();
    const archive = await open(local(storage));
    await archive.save(record('keep', 'Keep this'));
    storage.failWrites = true;
    await assert.rejects(archive.save(record('keep', 'Losing update')), error => error.name === 'QuotaExceededError');
    assert.equal((await archive.load('keep')).messages[0][1], 'Keep this');
    storage.failWrites = false;
    await archive.save(record('keep', 'A later successful update'));
    assert.equal((await archive.load('keep')).messages[0][1], 'A later successful update');
});

test('memory fallback is explicit and not persistent', async () => {
    const options = local(null);
    const archive = await open(options);
    assert.equal(archive.backend, 'memory');
    assert.equal(archive.persistent, false);
    assert.match(archive.fallbackReason, /reload/);
    await archive.save(record('temporary', 'Soon gone'));
    assert.notEqual(await archive.load('temporary'), null);
    const reopened = await open(options);
    assert.equal(await reopened.load('temporary'), null);
});

test('existing local fallback is reopened without switching backend', async () => {
    const options = local(new LocalStorage());
    const first = await open(options);
    await first.save(record('sticky', 'Same archive'));
    const subsequent = await open({ ...options, indexedDB: IDBFactory ? new IDBFactory() : undefined });
    assert.equal(subsequent.backend, 'localstorage');
    assert.notEqual(await subsequent.load('sticky'), null);
});

test('a broken known archive is not silently replaced with memory', async () => {
    await assert.rejects(open(local(new LocalStorage({ scaryChatArchiveBackendV1: 'indexeddb' }))), /unavailable/);
    const storage = new LocalStorage({ scaryChatArchiveV1: '{ invalid JSON' });
    await assert.rejects(open(local(storage)), SyntaxError);
    assert.equal(storage.getItem('scaryChatArchiveV1'), '{ invalid JSON');
});

test('IndexedDB v1 to v2 upgrade restores metadata and does not overwrite existing history', { skip: !IDBFactory }, async () => {
    const factory = new IDBFactory();
    await new Promise((resolve, reject) => {
        const req = factory.open('scarycoder-chat-history', 1);
        req.onerror = () => reject(req.error);
        req.onupgradeneeded = () => {
            const db = req.result;
            db.createObjectStore('meta', { keyPath: 'key' });
            db.createObjectStore('chats', { keyPath: 'id' }).put({
                id: 'same', title: 'Archive', messages: [['mine', 'Do not overwrite']], updatedAt: 4,
            });
        };
        req.onsuccess = () => { req.result.close(); resolve(); };
    });
    const storage = new LocalStorage({ scaryChatId: 'same', scaryChat: '[["mine","old visible"]]' });
    const archive = await open(local(storage, { indexedDB: factory }));
    assert.equal(archive.migration.status, 'existing');
    assert.deepEqual(await archive.list(), [{ id: 'same', title: 'Archive', updatedAt: 4, messageCount: 1 }]);
    assert.equal((await archive.load('same')).messages[0][1], 'Do not overwrite');
    assert.equal(storage.getItem('scaryChat'), '[["mine","old visible"]]');
    await archive.close();
});

test('closing IndexedDB does not discard a write already queued', { skip: !IDBFactory }, async () => {
    const options = local(new LocalStorage(), { indexedDB: new IDBFactory() });
    const archive = await open(options);
    const pending = archive.save(record('before-close', 'Make it to disk'));
    const closing = archive.close();
    await pending;
    await closing;
    const reopened = await open(options);
    assert.equal((await reopened.load('before-close')).messages[0][1], 'Make it to disk');
    await reopened.close();
});
