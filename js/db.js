// Accès IndexedDB minimal. Toutes les données restent dans le téléphone.

const DB_NAME = 'casiers';
const VERSION = 1;
export const STORES = ['parts', 'casiers', 'machines', 'suppliers', 'movements', 'photos', 'meta'];

let dbPromise;

export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (db.objectStoreNames.contains(name)) continue;
          const store = db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
          if (name === 'movements') {
            store.createIndex('partId', 'partId');
            store.createIndex('at', 'at');
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet.'));
    });
  }
  return dbPromise;
}

function run(storeNames, mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeNames, mode);
        let result;
        Promise.resolve(fn(t)).then((r) => (result = r), reject);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('Transaction annulée'));
      })
  );
}

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export const idb = {
  getAll: (store) => run([store], 'readonly', (t) => wrap(t.objectStore(store).getAll())),
  get: (store, key) => run([store], 'readonly', (t) => wrap(t.objectStore(store).get(key))),
  getAllByIndex: (store, index, key) =>
    run([store], 'readonly', (t) => wrap(t.objectStore(store).index(index).getAll(key))),
  put: (store, value) => run([store], 'readwrite', (t) => wrap(t.objectStore(store).put(value))),
  delete: (store, key) => run([store], 'readwrite', (t) => wrap(t.objectStore(store).delete(key))),
  bulkPut: (store, values) =>
    run([store], 'readwrite', (t) => {
      const s = t.objectStore(store);
      for (const v of values) s.put(v);
    }),
  bulkDelete: (store, keys) =>
    run([store], 'readwrite', (t) => {
      const s = t.objectStore(store);
      for (const k of keys) s.delete(k);
    }),
  /** Plusieurs écritures en une seule transaction : tout passe ou rien. */
  batch: ({ put = {}, del = {} }) =>
    run([...new Set([...Object.keys(put), ...Object.keys(del)])], 'readwrite', (t) => {
      for (const [store, values] of Object.entries(put)) for (const v of values) t.objectStore(store).put(v);
      for (const [store, keys] of Object.entries(del)) for (const k of keys) t.objectStore(store).delete(k);
    }),
  clearAll: () =>
    run(STORES, 'readwrite', (t) => {
      for (const s of STORES) t.objectStore(s).clear();
    }),
};
