// IndexedDB access for TIDEKIN.
//
// Data-preservation rules:
//  * The database schema is upgraded step by step in `onupgradeneeded`
//    (never drop or recreate a store that already holds user data).
//  * Every record carries a `v` (record schema version). Records are
//    normalized when read (see store.js), so old records keep working and
//    unknown fields are kept untouched.

export const DB_NAME = 'tidekin';
export const DB_VERSION = 1;
export const STORES = ['catches', 'trips', 'spots', 'photos', 'meta'];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in self) || !self.indexedDB) {
      reject(new Error('indexeddb-unavailable'));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = event.oldVersion || 0;
      // Version 1: initial schema.
      if (oldVersion < 1) {
        const catches = db.createObjectStore('catches', { keyPath: 'id' });
        catches.createIndex('date', 'date');
        catches.createIndex('tripId', 'tripId');
        const trips = db.createObjectStore('trips', { keyPath: 'id' });
        trips.createIndex('date', 'date');
        db.createObjectStore('spots', { keyPath: 'id' });
        db.createObjectStore('photos', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      // Future versions go here, e.g.:
      // if (oldVersion < 2) { req.transaction.objectStore('catches').createIndex('species', 'species'); }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab opened a newer version: close so it can upgrade.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('indexeddb-open-failed'));
    req.onblocked = () => reject(new Error('indexeddb-blocked'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction-aborted'));
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(store) {
  const db = await openDB();
  return reqP(db.transaction(store, 'readonly').objectStore(store).getAll());
}

export async function get(store, id) {
  const db = await openDB();
  return reqP(db.transaction(store, 'readonly').objectStore(store).get(id));
}

export async function put(store, value) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await done(tx);
  return value;
}

export async function del(store, id) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx);
}

/** Run several writes across stores atomically. ops: [{store, type:'put'|'delete', value|id}] */
export async function batch(ops) {
  const db = await openDB();
  const names = [...new Set(ops.map((o) => o.store))];
  if (!names.length) return;
  const tx = db.transaction(names, 'readwrite');
  for (const op of ops) {
    const os = tx.objectStore(op.store);
    if (op.type === 'put') os.put(op.value);
    else if (op.type === 'delete') os.delete(op.id);
  }
  await done(tx);
}

export async function clearAll() {
  const db = await openDB();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  await done(tx);
}

export async function getAllKeys(store) {
  const db = await openDB();
  return reqP(db.transaction(store, 'readonly').objectStore(store).getAllKeys());
}
