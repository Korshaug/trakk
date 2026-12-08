// Lagring i nettleseren (IndexedDB). Alt blir på Macen. Det eneste som sendes ut, er det du selv
// slår på: henting fra og opplasting til intervals.icu (js/garmin/icu.js).

const DB_NAME = 'trakk';
const DB_VERSION = 2;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('rides')) db.createObjectStore('rides', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
      if (!db.objectStoreNames.contains('workouts')) db.createObjectStore('workouts', { keyPath: 'id' });
      // v2: data fra Garmin via intervals.icu
      if (!db.objectStoreNames.contains('akt')) db.createObjectStore('akt', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('helse')) db.createObjectStore('helse', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const kv = {
  async get(key, fallback = null) {
    const v = await tx('kv', 'readonly', (s) => reqP(s.get(key)));
    return v === undefined ? fallback : v;
  },
  set(key, value) { return tx('kv', 'readwrite', (s) => { s.put(value, key); }); },
  del(key) { return tx('kv', 'readwrite', (s) => { s.delete(key); }); },
};

export const rides = {
  put(r) { return tx('rides', 'readwrite', (s) => { s.put(r); }); },
  get(id) { return tx('rides', 'readonly', (s) => reqP(s.get(id))); },
  del(id) { return tx('rides', 'readwrite', (s) => { s.delete(id); }); },
  /** Alle økter uten måledata (raskt for lister), nyeste først. */
  async list() {
    const all = await tx('rides', 'readonly', (s) => reqP(s.getAll()));
    return all
      .map(({ samples, ...rest }) => ({ ...rest, nSamples: samples?.length || 0 }))
      .sort((a, b) => b.startedAt - a.startedAt);
  },
  async all() { return tx('rides', 'readonly', (s) => reqP(s.getAll())); },
};

export const workouts = {
  put(w) { return tx('workouts', 'readwrite', (s) => { s.put(w); }); },
  get(id) { return tx('workouts', 'readonly', (s) => reqP(s.get(id))); },
  del(id) { return tx('workouts', 'readwrite', (s) => { s.delete(id); }); },
  async list() { return (await tx('workouts', 'readonly', (s) => reqP(s.getAll()))).sort((a, b) => (b.importert || 0) - (a.importert || 0)); },
};

/** Lager med nøkkel i posten: aktiviteter (id) og helsedata (dato, ÅÅÅÅ-MM-DD). */
function keyed(name) {
  return {
    putMany(list) { return tx(name, 'readwrite', (s) => { for (const x of list) s.put(x); }); },
    all() { return tx(name, 'readonly', (s) => reqP(s.getAll())); },
    clear() { return tx(name, 'readwrite', (s) => { s.clear(); }); },
  };
}
export const akt = keyed('akt');
export const helse = keyed('helse');

export async function clearAll() {
  const db = await open();
  db.close();
  dbp = null;
  await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = res; r.onerror = () => rej(r.error); r.onblocked = res; });
}
