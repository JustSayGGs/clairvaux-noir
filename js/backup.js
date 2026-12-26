// Backup and restore. A backup is one ordinary .zip file:
//   data.json            every record (dogs, owners, stays, grades, notes, settings)
//   files/<id>.<ext>     photos, paperwork and (if chosen) videos, byte for byte
// The zip is put together from pieces that stay on disk, so a backup with
// videos does not need the whole thing in memory at once.
import { RECORD_STORES, dbGetAll, dbPutMany, dbClearEverything, fileParts, fileSave, dropAllUrls } from './db.js';

const APP_ID = 'kadies-dog-trainer';
const FORMAT = 1;
const MAX_ZIP = 0xFFFFFFFF - 65536; // plain zip limit, about 4 GB

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crcUpdate(crc, bytes) {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return c;
}
async function crcOfParts(parts, onBytes) {
  let c = 0xFFFFFFFF;
  for (const p of parts) {
    const buf = p instanceof Blob ? await p.arrayBuffer() : p;
    const bytes = new Uint8Array(buf);
    c = crcUpdate(c, bytes);
    if (onBytes) onBytes(bytes.length);
    await new Promise((r) => setTimeout(r, 0)); // let the screen breathe
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const EXT = {
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/3gpp': '3gp',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf',
};
export const extFor = (mime) => EXT[(mime || '').split(';')[0]] || 'bin';

function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}
function localHeader(nameBytes, crc, size, dt) {
  const b = new DataView(new ArrayBuffer(30));
  b.setUint32(0, 0x04034b50, true);
  b.setUint16(4, 20, true);
  b.setUint16(6, 0x0800, true); // names are UTF-8
  b.setUint16(8, 0, true); // stored, no squeezing (video does not squeeze anyway)
  b.setUint16(10, dt.time, true);
  b.setUint16(12, dt.date, true);
  b.setUint32(14, crc, true);
  b.setUint32(18, size, true);
  b.setUint32(22, size, true);
  b.setUint16(26, nameBytes.length, true);
  b.setUint16(28, 0, true);
  return b.buffer;
}
function centralHeader(nameBytes, crc, size, offset, dt) {
  const b = new DataView(new ArrayBuffer(46));
  b.setUint32(0, 0x02014b50, true);
  b.setUint16(4, 20, true);
  b.setUint16(6, 20, true);
  b.setUint16(8, 0x0800, true);
  b.setUint16(10, 0, true);
  b.setUint16(12, dt.time, true);
  b.setUint16(14, dt.date, true);
  b.setUint32(16, crc, true);
  b.setUint32(20, size, true);
  b.setUint32(24, size, true);
  b.setUint16(28, nameBytes.length, true);
  b.setUint32(42, offset, true);
  return b.buffer;
}

/**
 * Build the backup. Returns { blob, filename, size, fileCount, videoCount, skippedVideos }.
 */
export async function makeBackup({ includeVideos = false, onProgress = null } = {}) {
  const stores = {};
  for (const st of RECORD_STORES) {
    const rows = await dbGetAll(st);
    stores[st] = st === 'settings' ? rows.filter((r) => !String(r.id).startsWith('_')) : rows;
  }
  const allFiles = await dbGetAll('files');
  const picked = allFiles.filter((f) => includeVideos || f.kind !== 'video');
  const skippedVideos = allFiles.length - picked.length;
  const madeAt = new Date();
  const manifest = {
    app: APP_ID, format: FORMAT, madeAt: madeAt.toISOString(), includesVideos: includeVideos,
    stores, files: picked.map((f) => ({ ...f, path: `files/${f.id}.${extFor(f.mime)}` })),
  };
  const enc = new TextEncoder();
  const dt = dosTime(madeAt);
  const totalBytes = picked.reduce((n, f) => n + (f.size || 0), 0) || 1;
  let doneBytes = 0;
  const pieces = [];
  const central = [];
  let offset = 0;

  const addEntry = async (name, parts, size) => {
    const nameBytes = enc.encode(name);
    const crc = await crcOfParts(parts, (n) => { doneBytes += n; if (onProgress) onProgress(Math.min(1, doneBytes / totalBytes)); });
    const lh = localHeader(nameBytes, crc, size, dt);
    pieces.push(lh, nameBytes, ...parts);
    central.push(centralHeader(nameBytes, crc, size, offset, dt), nameBytes);
    offset += lh.byteLength + nameBytes.length + size;
  };

  const json = enc.encode(JSON.stringify(manifest));
  doneBytes -= json.length; // data.json is not part of the progress total
  await addEntry('data.json', [json.buffer], json.length);
  let entries = 1;
  let videoCount = 0;
  for (const f of manifest.files) {
    const parts = await fileParts(f.id);
    const size = parts.reduce((n, p) => n + (p instanceof Blob ? p.size : p.byteLength), 0);
    if (size !== f.size) throw new Error(`A saved file is damaged (${f.name || f.id}). Back up without videos, then tell GG.`);
    await addEntry(f.path, parts, size);
    entries += 1;
    if (f.kind === 'video') videoCount += 1;
    if (offset > MAX_ZIP) throw new Error('This backup would be bigger than 4 GB. Save some clips to Photos and delete them here, or back up without videos.');
  }
  const centralSize = central.reduce((n, p) => n + (p.byteLength ?? p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries, true);
  end.setUint16(10, entries, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const blob = new Blob([...pieces, ...central, end.buffer], { type: 'application/zip' });
  const stampName = `${madeAt.getFullYear()}-${String(madeAt.getMonth() + 1).padStart(2, '0')}-${String(madeAt.getDate()).padStart(2, '0')}`;
  return {
    blob, size: blob.size, fileCount: picked.length, videoCount, skippedVideos, madeAt: manifest.madeAt,
    filename: `kadies-dog-trainer-backup-${stampName}${includeVideos ? '-with-videos' : ''}.zip`,
  };
}

async function bytesOf(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

/** Read the list of things inside a backup zip without loading it all. */
export async function readZipIndex(file) {
  const tailLen = Math.min(file.size, 65557);
  const tail = await bytesOf(file, file.size - tailLen, file.size);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a backup from this app.');
  const dv = new DataView(tail.buffer, tail.byteOffset + eocd, 22);
  const count = dv.getUint16(10, true);
  const cdSize = dv.getUint32(12, true);
  const cdOffset = dv.getUint32(16, true);
  const cd = await bytesOf(file, cdOffset, cdOffset + cdSize);
  const cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const dec = new TextDecoder();
  const entries = {};
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cv.getUint32(p, true) !== 0x02014b50) throw new Error('That backup file is damaged.');
    const method = cv.getUint16(p + 10, true);
    const size = cv.getUint32(p + 24, true);
    const nameLen = cv.getUint16(p + 28, true);
    const extraLen = cv.getUint16(p + 30, true);
    const commentLen = cv.getUint16(p + 32, true);
    const headerOffset = cv.getUint32(p + 42, true);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen));
    entries[name] = { name, size, method, headerOffset };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
async function entryBlob(file, entry) {
  if (entry.method !== 0) throw new Error('That backup was re-zipped by another program. Use the original backup file.');
  const lh = await bytesOf(file, entry.headerOffset, entry.headerOffset + 30);
  const lv = new DataView(lh.buffer, lh.byteOffset, 30);
  if (lv.getUint32(0, true) !== 0x04034b50) throw new Error('That backup file is damaged.');
  const start = entry.headerOffset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
  return file.slice(start, start + entry.size);
}

/** Look inside a backup file before restoring: when it was made and what it holds. */
export async function peekBackup(file) {
  const entries = await readZipIndex(file);
  if (!entries['data.json']) throw new Error('That file is not a backup from this app.');
  const text = await (await entryBlob(file, entries['data.json'])).text();
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('That backup file is damaged.'); }
  if (data.app !== APP_ID) throw new Error('That file is not a backup from this app.');
  if (data.format > FORMAT) throw new Error('That backup was made by a newer version of the app. Update the app first.');
  const videoRecords = (data.stores.clips || []).length;
  const videosInside = (data.files || []).filter((f) => f.kind === 'video' && entries[f.path]).length;
  return {
    data, entries, madeAt: data.madeAt, dogs: (data.stores.dogs || []).length, owners: (data.stores.owners || []).length,
    videoRecords, videosInside, includesVideos: !!data.includesVideos,
  };
}

/** Replace everything on this device with what is in the backup. */
export async function restoreBackup(file, peek, { onProgress = null } = {}) {
  const info = peek || await peekBackup(file);
  const { data, entries } = info;
  // check the whole file before touching what is on this device
  for (const f of data.files || []) {
    if (entries[f.path] && entries[f.path].size !== f.size) throw new Error('That backup file is cut short. Nothing was changed.');
  }
  if (!data.stores || !Array.isArray(data.stores.dogs)) throw new Error('That backup file is damaged. Nothing was changed.');
  dropAllUrls();
  await dbClearEverything();
  for (const st of RECORD_STORES) {
    const rows = (data.stores && data.stores[st]) || [];
    await dbPutMany(st, rows);
  }
  const files = (data.files || []).filter((f) => entries[f.path]);
  const total = files.reduce((n, f) => n + (f.size || 0), 0) || 1;
  let done = 0;
  let restoredFiles = 0;
  for (const f of files) {
    const body = await entryBlob(file, entries[f.path]);
    if (body.size !== f.size) throw new Error('That backup file is cut short. Nothing more was restored.');
    await fileSave(body, { id: f.id, kind: f.kind, name: f.name, mime: f.mime, createdAt: f.createdAt });
    restoredFiles += 1;
    done += f.size || 0;
    if (onProgress) onProgress(Math.min(1, done / total));
  }
  return { restoredFiles, dogs: info.dogs, videosInside: info.videosInside, videoRecords: info.videoRecords };
}
