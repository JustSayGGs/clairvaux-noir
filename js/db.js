// Everything is kept on this device in the browser's own database (IndexedDB).
// If that database is not available (some preview windows block it), the app
// keeps working from memory and says so on screen.

const DB_NAME = 'kadies-dog-trainer';
const DB_VERSION = 1;

export const RECORD_STORES = [
  'owners', 'dogs', 'stays', 'sessions', 'grades', 'commands', 'homework',
  'templates', 'medlog', 'daynotes', 'clips', 'messages', 'settings',
];
const ALL_STORES = [...RECORD_STORES, 'files', 'chunks'];
const CHUNK_BYTES = 4 * 1024 * 1024;

export const dbInfo = { mode: 'starting', error: '' };

let idb = null;
const mem = {};

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Database request failed'));
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Database write failed'));
    tx.onabort = () => reject(tx.error || new Error('Database write was cancelled'));
  });
}

function openIdb() {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('The database did not open in time')); } }, 4000);
    let req;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('No database in this browser');
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      clearTimeout(timer); done = true; reject(e); return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ALL_STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const st = db.createObjectStore(name, { keyPath: 'id' });
          if (name === 'chunks') st.createIndex('fileId', 'fileId', { unique: false });
        }
      }
    };
    req.onsuccess = () => { if (done) return; done = true; clearTimeout(timer); resolve(req.result); };
    req.onerror = () => { if (done) return; done = true; clearTimeout(timer); reject(req.error || new Error('Could not open the database')); };
    req.onblocked = () => { if (done) return; done = true; clearTimeout(timer); reject(new Error('The database is busy in another tab')); };
  });
}

export async function openDb() {
  for (const s of ALL_STORES) mem[s] = new Map();
  try {
    idb = await openIdb();
    idb.onversionchange = () => { try { idb.close(); } catch (e) { /* ignore */ } };
    // prove a write works (private windows can open the database and then refuse writes)
    const tx = idb.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ id: '_check', value: Date.now() });
    await txDone(tx);
    dbInfo.mode = 'device';
  } catch (e) {
    idb = null;
    dbInfo.mode = 'memory';
    dbInfo.error = e && e.message ? e.message : String(e);
  }
  return dbInfo;
}

export async function dbGetAll(store) {
  if (!idb) return [...mem[store].values()].map((v) => v);
  return reqP(idb.transaction(store, 'readonly').objectStore(store).getAll());
}
export async function dbGet(store, id) {
  if (!idb) return mem[store].get(id);
  return reqP(idb.transaction(store, 'readonly').objectStore(store).get(id));
}
export async function dbPut(store, obj) {
  if (!idb) { mem[store].set(obj.id, obj); return; }
  const tx = idb.transaction(store, 'readwrite');
  tx.objectStore(store).put(obj);
  await txDone(tx);
}
export async function dbPutMany(store, arr) {
  if (!arr.length) return;
  if (!idb) { arr.forEach((o) => mem[store].set(o.id, o)); return; }
  const tx = idb.transaction(store, 'readwrite');
  const st = tx.objectStore(store);
  arr.forEach((o) => st.put(o));
  await txDone(tx);
}
export async function dbDel(store, id) {
  if (!idb) { mem[store].delete(id); return; }
  const tx = idb.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await txDone(tx);
}
export async function dbClear(store) {
  if (!idb) { mem[store].clear(); return; }
  const tx = idb.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await txDone(tx);
}
export async function dbClearEverything() {
  for (const s of ALL_STORES) await dbClear(s);
}

// ---------- files (photos, videos, paperwork) ----------
// A file is saved as a small record in "files" plus its bytes in "chunks",
// cut into 4 MB pieces. Pieces keep any one database write small, and let a
// backup be put together without loading a whole video into memory.

async function putChunk(fileId, n, part) {
  const rec = { id: `${fileId}:${String(n).padStart(5, '0')}`, fileId, n, data: part };
  if (!idb) { mem.chunks.set(rec.id, rec); return; }
  try {
    const tx = idb.transaction('chunks', 'readwrite');
    tx.objectStore('chunks').put(rec);
    await txDone(tx);
  } catch (e) {
    // Some iPhone versions refuse to store a Blob. Store the plain bytes instead.
    if (!(part instanceof Blob)) throw e;
    rec.data = await part.arrayBuffer();
    const tx2 = idb.transaction('chunks', 'readwrite');
    tx2.objectStore('chunks').put(rec);
    await txDone(tx2);
  }
}

/** Save a Blob or File. Returns the file record {id, kind, mime, size, name, chunks, createdAt}. */
export async function fileSave(blob, { kind = 'file', name = '', mime = '', id = '', createdAt = '', onProgress = null } = {}) {
  const fileId = id || `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const type = (mime || blob.type || 'application/octet-stream').split(';')[0];
  const size = blob.size;
  let n = 0;
  try {
    for (let off = 0; off < size || n === 0; off += CHUNK_BYTES) {
      const part = blob.slice(off, Math.min(size, off + CHUNK_BYTES), type);
      await putChunk(fileId, n, part);
      n += 1;
      if (onProgress) onProgress(Math.min(1, (off + CHUNK_BYTES) / Math.max(1, size)));
      if (size === 0) break;
    }
    const meta = { id: fileId, kind, mime: type, size, name, chunks: n, createdAt: createdAt || new Date().toISOString() };
    await dbPut('files', meta);
    // read it back so a clip that did not really save is caught now, not next week
    const check = await fileBlob(fileId);
    if (!check || check.size !== size) throw new Error('The file did not save completely');
    return meta;
  } catch (e) {
    await fileDelete(fileId).catch(() => {});
    if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''))) {
      throw new Error('This phone is out of room for the app. Save some clips to Photos, delete them here, and try again.');
    }
    throw e;
  }
}

async function chunkRecords(fileId) {
  if (!idb) return [...mem.chunks.values()].filter((c) => c.fileId === fileId).sort((a, b) => a.n - b.n);
  const recs = await reqP(idb.transaction('chunks', 'readonly').objectStore('chunks').index('fileId').getAll(fileId));
  return recs.sort((a, b) => a.n - b.n);
}

/** The pieces of a file, in order, each a Blob or ArrayBuffer. */
export async function fileParts(fileId) {
  return (await chunkRecords(fileId)).map((c) => c.data);
}

export async function fileBlob(fileId) {
  const meta = await dbGet('files', fileId);
  if (!meta) return null;
  const parts = await fileParts(fileId);
  if (parts.length !== meta.chunks) return null;
  return new Blob(parts, { type: meta.mime });
}

export async function fileDelete(fileId) {
  dropUrl(fileId);
  if (!idb) {
    [...mem.chunks.values()].filter((c) => c.fileId === fileId).forEach((c) => mem.chunks.delete(c.id));
    mem.files.delete(fileId);
    return;
  }
  const tx = idb.transaction(['chunks', 'files'], 'readwrite');
  const st = tx.objectStore('chunks');
  const keys = await reqP(st.index('fileId').getAllKeys(fileId));
  keys.forEach((k) => st.delete(k));
  tx.objectStore('files').delete(fileId);
  await txDone(tx);
}

const urlCache = new Map();
/** An address the page can show or play the file from. */
export async function fileUrl(fileId) {
  if (urlCache.has(fileId)) return urlCache.get(fileId);
  const blob = await fileBlob(fileId);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  urlCache.set(fileId, url);
  return url;
}
function dropUrl(fileId) {
  const u = urlCache.get(fileId);
  if (u) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } urlCache.delete(fileId); }
}
export function dropAllUrls() {
  [...urlCache.keys()].forEach(dropUrl);
}

// ---------- how much room is used ----------
export async function storageFacts() {
  const out = { persisted: null, usage: null, quota: null };
  try {
    if (navigator.storage && navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
  } catch (e) { /* not supported */ }
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      out.usage = est.usage ?? null;
      out.quota = est.quota ?? null;
    }
  } catch (e) { /* not supported */ }
  return out;
}
export async function askToKeepData() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* not supported */ }
  return null;
}
