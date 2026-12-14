(function (root, create) {
    const api = create(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ScaryHistory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
    'use strict';

    const DB_NAME = 'scarycoder-chat-history';
    const STORE = 'chats';
    const META = 'meta';
    const SUMMARY = 'summaries';
    const MIGRATION = 'visible-chat-v1';
    const FALLBACK_KEY = 'scaryChatArchiveV1';
    const BACKEND_KEY = 'scaryChatArchiveBackendV1';
    const LEGACY_MESSAGES = 'scaryChat';
    const LEGACY_ID = 'scaryChatId';
    const DEFAULT_TITLE = 'Новый чат';

    function option(options, key) {
        if (Object.prototype.hasOwnProperty.call(options, key)) return options[key];
        try { return root[key]; } catch (_) { return undefined; }
    }

    function validId(value) {
        return typeof value === 'string' && value.trim().length > 0 && value.length <= 160;
    }

    function id(value) {
        if (!validId(value)) throw new TypeError('Invalid chat id');
        return value;
    }

    function validMessage(value) {
        return Array.isArray(value) && value.length === 2 &&
            typeof value[0] === 'string' && typeof value[1] === 'string';
    }

    function copyMessages(messages) {
        if (!Array.isArray(messages)) throw new TypeError('Invalid chat messages');
        const result = [];
        for (const pair of messages) {
            if (!validMessage(pair)) throw new TypeError('Invalid chat messages');
            result.push([pair[0], pair[1]]);
        }
        return result;
    }

    function inferredTitle(messages) {
        const first = messages.find(pair => pair[0] === 'mine' && pair[1].trim());
        return first ? first[1].trim().replace(/\s+/g, ' ').slice(0, 100) : DEFAULT_TITLE;
    }

    function snapshot(value) {
        if (!value || typeof value !== 'object') throw new TypeError('Invalid chat record');
        const messages = copyMessages(value.messages);
        const title = typeof value.title === 'string' ? value.title.trim().slice(0, 160) : '';
        const updatedAt = Number.isFinite(value.updatedAt) && value.updatedAt >= 0 ? value.updatedAt : Date.now();
        return { id: id(value.id), title: title || inferredTitle(messages), messages, updatedAt };
    }

    function summary(record) {
        return {
            id: record.id,
            title: record.title,
            updatedAt: record.updatedAt,
            messageCount: record.messages.length,
        };
    }

    function sortSummaries(records) {
        return records.sort((a, b) => {
            if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });
    }

    function legacy(storage, preferredId) {
        let raw;
        let legacyId;
        try {
            raw = storage ? storage.getItem(LEGACY_MESSAGES) : null;
            legacyId = storage ? storage.getItem(LEGACY_ID) : null;
        } catch (_) {
            return { status: 'unavailable', count: 0 };
        }
        const chatId = validId(preferredId) ? preferredId : validId(legacyId) ? legacyId : 'legacy-visible';
        if (raw === null) return { status: 'absent', id: chatId, count: 0 };
        let original;
        try { original = JSON.parse(raw); } catch (_) {
            return { status: 'invalid', id: chatId, count: 0 };
        }
        if (!Array.isArray(original)) return { status: 'invalid', id: chatId, count: 0 };
        const messages = original.filter(validMessage).map(pair => [pair[0], pair[1]]);
        const skipped = original.length - messages.length;
        if (!messages.length) return { status: skipped ? 'invalid' : 'absent', id: chatId, count: 0, skipped };
        return {
            status: 'imported', id: chatId, count: messages.length, skipped, raw,
            record: { id: chatId, title: inferredTitle(messages), messages, updatedAt: Date.now() },
        };
    }

    function migrated(info, overrides) {
        const state = { key: MIGRATION, status: info.status, id: info.id, count: info.count };
        if (info.skipped) state.skipped = info.skipped;
        return Object.assign(state, overrides);
    }

    function openDatabase(factory, name) {
        return new Promise((resolve, reject) => {
            let settled = false;
            const request = factory.open(name, 2);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
                if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
                if (!db.objectStoreNames.contains(SUMMARY)) {
                    const summaries = db.createObjectStore(SUMMARY, { keyPath: 'id' });
                    const cursorRequest = request.transaction.objectStore(STORE).openCursor();
                    cursorRequest.onsuccess = () => {
                        const cursor = cursorRequest.result;
                        if (!cursor) return;
                        summaries.put(summary(cursor.value));
                        cursor.continue();
                    };
                }
            };
            request.onerror = () => {
                if (settled) return;
                settled = true;
                reject(request.error || new Error('Cannot open chat database'));
            };
            request.onblocked = () => {
                settled = true;
                const error = new Error('Chat database upgrade is blocked by another window');
                error.name = 'BlockedError';
                reject(error);
            };
            request.onsuccess = () => {
                const db = request.result;
                if (settled) { db.close(); return; }
                settled = true;
                db.onversionchange = () => db.close();
                resolve(db);
            };
        });
    }

    function indexedBackend(db) {
        function transaction(stores, mode, body) {
            return new Promise((resolve, reject) => {
                const tx = db.transaction(stores, mode);
                let result;
                let failure;
                const fail = error => {
                    failure = error;
                    try { tx.abort(); } catch (_) { reject(error); }
                };
                const done = value => { result = value; };
                const read = (request, handler) => {
                    request.onsuccess = () => {
                        try { handler(request.result); } catch (error) { fail(error); }
                    };
                };
                tx.onabort = () => reject(failure || tx.error || new Error('Chat transaction aborted'));
                tx.onerror = () => {
                    if (!failure) failure = tx.error || new Error('Chat transaction failed');
                };
                tx.oncomplete = () => failure ? reject(failure) : resolve(result);
                try { body(tx, read, done); } catch (error) { fail(error); }
            });
        }

        return {
            migrate(info) {
                return transaction([STORE, META, SUMMARY], 'readwrite', (tx, read, done) => {
                    const meta = tx.objectStore(META);
                    const chats = tx.objectStore(STORE);
                    read(meta.get(MIGRATION), previous => {
                        if (previous) { done(Object.assign({}, previous, { alreadyApplied: true })); return; }
                        if (info.status === 'unavailable') { done(migrated(info)); return; }
                        const finish = state => { meta.put(state); done(state); };
                        if (!info.record) { finish(migrated(info)); return; }
                        read(chats.get(info.id), current => {
                            if (current) {
                                finish(migrated(info, { status: 'existing', count: 0 }));
                            } else {
                                chats.add(info.record);
                                tx.objectStore(SUMMARY).add(summary(info.record));
                                finish(migrated(info));
                            }
                        });
                    });
                });
            },
            load(key) {
                return transaction([STORE], 'readonly', (tx, read, done) =>
                    read(tx.objectStore(STORE).get(key), value => done(value || null)));
            },
            save(record) {
                return transaction([STORE, SUMMARY], 'readwrite', (tx, _read, done) => {
                    tx.objectStore(STORE).put(record);
                    tx.objectStore(SUMMARY).put(summary(record));
                    done(snapshot(record));
                });
            },
            list() {
                return transaction([SUMMARY], 'readonly', (tx, read, done) =>
                    read(tx.objectStore(SUMMARY).getAll(), records => done(sortSummaries(records))));
            },
            remove(key) {
                return transaction([STORE, SUMMARY], 'readwrite', (tx, read, done) => {
                    const chats = tx.objectStore(STORE);
                    read(chats.getKey(key), value => {
                        if (value !== undefined) chats.delete(key);
                        tx.objectStore(SUMMARY).delete(key);
                        done(value !== undefined);
                    });
                });
            },
        };
    }

    function plainBackend(readState, writeState, serialize) {
        function withState(action) { return serialize(() => action(readState())); }
        return {
            migrate(info) {
                return withState(state => {
                    if (state.migration) return Object.assign({}, state.migration, { alreadyApplied: true });
                    if (info.status === 'unavailable') return migrated(info);
                    if (info.record && state.chats.some(record => record.id === info.id)) {
                        state.migration = migrated(info, { status: 'existing', count: 0 });
                    } else {
                        if (info.record) state.chats.push(info.record);
                        state.migration = migrated(info);
                    }
                    writeState(state);
                    return state.migration;
                });
            },
            load(key) {
                return withState(state => {
                    const record = state.chats.find(item => item.id === key);
                    return record ? snapshot(record) : null;
                });
            },
            save(record) {
                return withState(state => {
                    const index = state.chats.findIndex(item => item.id === record.id);
                    if (index < 0) state.chats.push(record);
                    else state.chats[index] = record;
                    writeState(state);
                    return snapshot(record);
                });
            },
            list() { return withState(state => sortSummaries(state.chats.map(summary))); },
            remove(key) {
                return withState(state => {
                    const index = state.chats.findIndex(item => item.id === key);
                    if (index < 0) return false;
                    state.chats.splice(index, 1);
                    writeState(state);
                    return true;
                });
            },
        };
    }

    function localBackend(storage, locks, key) {
        const withLock = action => locks && typeof locks.request === 'function' ? locks.request(key, action) : action();
        return plainBackend(() => {
            const raw = storage.getItem(key);
            if (raw === null) return { chats: [], migration: null };
            const state = JSON.parse(raw);
            if (!state || !Array.isArray(state.chats)) throw new Error('Stored chat archive is not readable');
            return state;
        }, state => storage.setItem(key, JSON.stringify(state)), withLock);
    }

    function memoryBackend() {
        let state = { chats: [], migration: null };
        const copy = value => JSON.parse(JSON.stringify(value));
        return plainBackend(() => copy(state), value => { state = copy(value); }, action => action());
    }

    function queue(backend, info, closeBackend) {
        let tail = Promise.resolve();
        function enqueue(action) {
            const result = tail.then(action);
            tail = result.catch(() => {});
            return result;
        }
        return Object.assign({}, info, {
            load(value) { return enqueue(() => backend.load(id(value))); },
            save(value) {
                let record;
                try { record = snapshot(value); } catch (error) { return Promise.reject(error); }
                return enqueue(() => backend.save(record));
            },
            list() { return enqueue(() => backend.list()); },
            remove(value) { return enqueue(() => backend.remove(id(value))); },
            close() { return enqueue(closeBackend); },
        });
    }

    async function open(options) {
        options = options || {};
        const factory = option(options, 'indexedDB');
        const storage = option(options, 'localStorage');
        const navigator = option(options, 'navigator');
        const dbName = options.dbName || DB_NAME;
        const fallbackKey = options.fallbackKey || FALLBACK_KEY;
        const markerKey = options.backendKey || BACKEND_KEY;
        const legacyInfo = legacy(storage, options.legacyId);
        let previous = null;
        try {
            previous = storage && storage.getItem(markerKey);
            if (!previous && storage && storage.getItem(fallbackKey) !== null) previous = 'localstorage';
        } catch (_) {}
        let backend;
        let backendName;
        let fallbackReason = null;
        let db;

        if (previous !== 'localstorage' && factory && typeof factory.open === 'function') {
            try {
                db = await openDatabase(factory, dbName);
                backend = indexedBackend(db);
                backendName = 'indexeddb';
            } catch (error) {
                if (previous === 'indexeddb' || error.name === 'BlockedError') throw error;
                fallbackReason = 'IndexedDB unavailable: ' + (error.name || 'Error');
            }
        } else if (previous === 'indexeddb') {
            throw new Error('The existing IndexedDB chat archive is unavailable');
        } else {
            fallbackReason = 'IndexedDB unavailable or a fallback archive is already in use';
        }

        if (!backend && storage) {
            // Distinguish an existing archive from a fresh, unusable localStorage instance.
            let existing;
            try {
                existing = storage.getItem(fallbackKey);
                if (existing === null && previous !== 'localstorage') {
                    storage.setItem(fallbackKey, '{"chats":[],"migration":null}');
                }
                backend = localBackend(storage, navigator && navigator.locks, fallbackKey);
                backendName = 'localstorage';
            } catch (error) {
                if (existing != null || previous === 'localstorage') throw error;
                fallbackReason += '; localStorage unavailable: ' + (error.name || 'Error');
            }
        }
        if (!backend) {
            backend = memoryBackend();
            backendName = 'memory';
            fallbackReason += '; history will not survive a reload';
        }

        let migration;
        try {
            migration = await backend.migrate(legacyInfo);
        } catch (error) {
            if (db) db.close();
            throw error;
        }
        if (storage && backendName !== 'memory') {
            try { storage.setItem(markerKey, backendName); } catch (_) {}
            if (migration.status === 'imported' && !migration.alreadyApplied && !migration.skipped && legacyInfo.raw) {
                try {
                    if (storage.getItem(LEGACY_MESSAGES) === legacyInfo.raw) storage.removeItem(LEGACY_MESSAGES);
                } catch (_) {}
            }
        }

        return queue(backend, {
            backend: backendName,
            persistent: backendName !== 'memory',
            fallbackReason,
            migration,
        }, () => { if (db) db.close(); });
    }

    return { open };
});
