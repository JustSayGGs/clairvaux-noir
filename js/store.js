// The app's working copy of Kadie's records, plus the questions screens ask of it
// (who is here today, what is this dog's grade, is this day over capacity).
import { uid, todayStr, addDays, daysBetween, fmtDate } from './ui.js';
import { RECORD_STORES, dbGetAll, dbPut, dbPutMany, dbDel, dbClear, dbClearEverything, fileDelete, dropAllUrls } from './db.js';
import { DEFAULT_SETTINGS, starterCommands, starterTemplates, demoRecords } from './seed.js';

export const S = {
  owners: [], dogs: [], stays: [], sessions: [], grades: [], commands: [], homework: [],
  templates: [], medlog: [], daynotes: [], clips: [], messages: [], files: [],
  settings: { ...DEFAULT_SETTINGS },
};

export async function loadAll() {
  for (const st of RECORD_STORES) {
    if (st === 'settings') continue;
    S[st] = await dbGetAll(st);
  }
  S.files = await dbGetAll('files');
  const rows = await dbGetAll('settings');
  S.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  rows.forEach((r) => { if (!String(r.id).startsWith('_')) S.settings[r.id] = r.value; });
}

/** First run: put in the starter commands and messages. */
export async function ensureStarters() {
  if (!S.settings.startersLoaded) {
    if (!S.commands.length) { S.commands = starterCommands(); await dbPutMany('commands', S.commands); }
    if (!S.templates.length) { S.templates = starterTemplates(); await dbPutMany('templates', S.templates); }
    await setSetting('startersLoaded', true);
  }
}

export async function loadDemo() {
  const demo = demoRecords(S.commands);
  for (const [store, recs] of Object.entries(demo)) {
    await dbPutMany(store, recs);
    const ids = new Set(recs.map((r) => r.id));
    S[store] = S[store].filter((r) => !ids.has(r.id)).concat(recs);
  }
  const board = { ...S.settings.board };
  board['demo-dog'] = 'spot1';
  await setSetting('board', board);
}

export function hasDemo() {
  return S.dogs.some((d) => d.demo) || S.owners.some((o) => o.demo);
}

export async function removeDemo() {
  for (const st of ['owners', 'dogs', 'stays', 'sessions', 'grades', 'homework', 'daynotes', 'clips', 'messages', 'medlog']) {
    const gone = S[st].filter((r) => r.demo || (r.dogId && String(r.dogId).startsWith('demo-')));
    for (const r of gone) {
      if (st === 'clips' && r.fileId) await deleteFile(r.fileId);
      await dbDel(st, r.id);
    }
    const ids = new Set(gone.map((r) => r.id));
    S[st] = S[st].filter((r) => !ids.has(r.id));
  }
  const board = { ...S.settings.board };
  Object.keys(board).forEach((k) => { if (k.startsWith('demo-')) delete board[k]; });
  await setSetting('board', board);
}

/** Wipe everything on this device and put the starter lists back. */
export async function startFresh() {
  dropAllUrls();
  await dbClearEverything();
  await loadAll();
  await ensureStarters();
  await setSetting('welcomed', true);
}

export async function save(store, obj) {
  if (!obj.id) obj.id = uid();
  await dbPut(store, obj);
  const i = S[store].findIndex((r) => r.id === obj.id);
  if (i >= 0) S[store][i] = obj; else S[store].push(obj);
  return obj;
}
export async function removeRec(store, id) {
  await dbDel(store, id);
  S[store] = S[store].filter((r) => r.id !== id);
}
export function byId(store, id) {
  return S[store].find((r) => r.id === id) || null;
}
export async function setSetting(key, value) {
  S.settings[key] = value;
  await dbPut('settings', { id: key, value });
}
export async function deleteFile(fileId) {
  if (!fileId) return;
  await fileDelete(fileId);
  S.files = S.files.filter((f) => f.id !== fileId);
}
export function noteFile(meta) {
  S.files = S.files.filter((f) => f.id !== meta.id).concat([meta]);
}

/** Delete a dog and everything pinned to it. */
export async function deleteDog(dogId) {
  const dog = byId('dogs', dogId);
  if (!dog) return;
  for (const st of ['stays', 'sessions', 'grades', 'homework', 'daynotes', 'clips', 'messages', 'medlog']) {
    for (const r of S[st].filter((x) => x.dogId === dogId)) {
      if (st === 'clips' && r.fileId) await deleteFile(r.fileId);
      await removeRec(st, r.id);
    }
  }
  if (dog.photoId) await deleteFile(dog.photoId);
  for (const p of dog.papers || []) await deleteFile(p.fileId);
  for (const other of S.dogs) {
    const ka = (other.behavior && other.behavior.keepApartFrom) || [];
    if (ka.includes(dogId)) {
      other.behavior.keepApartFrom = ka.filter((x) => x !== dogId);
      await save('dogs', other);
    }
  }
  const board = { ...S.settings.board };
  delete board[dogId];
  await setSetting('board', board);
  await removeRec('dogs', dogId);
}

// ---------- questions ----------
export const dogsSorted = () => [...S.dogs].sort((a, b) => a.name.localeCompare(b.name));
export const ownerOf = (dog) => (dog && dog.ownerId ? byId('owners', dog.ownerId) : null);
export const dogName = (id) => (byId('dogs', id) || {}).name || 'A dog that was removed';
export const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || '';
export const capacity = () => (S.settings.spots || []).length;
export const gradeName = (level) => (S.settings.gradeNames || DEFAULT_SETTINGS.gradeNames)[level] || DEFAULT_SETTINGS.gradeNames[level];
export const spotName = (id) => {
  if (id === 'yard') return 'Yard';
  const s = (S.settings.spots || []).find((x) => x.id === id);
  return s ? s.name : '';
};

const COUNTED = new Set(['booked', 'onsite', 'pickedup']);
export const STAY_STATUS = [['booked', 'Booked'], ['onsite', 'Here now'], ['pickedup', 'Went home'], ['requested', 'Asked, not confirmed']];
export const stayStatusName = (s) => (STAY_STATUS.find((x) => x[0] === s) || ['', s])[1];
export const SESSION_TYPES = [['private', 'Private lesson'], ['board-train', 'Board and train'], ['checkin', 'Homework check-in']];
export const sessionTypeName = (t) => (SESSION_TYPES.find((x) => x[0] === t) || ['', 'Session'])[1];

/** Stays that cover a date (drop-off day through pickup day). */
export function staysOn(date, { counted = false } = {}) {
  return S.stays.filter((s) => s.inDate <= date && s.outDate >= date && (!counted || COUNTED.has(s.status)));
}
const stamp = (d, t, fallback) => `${d}T${t || fallback}`;
/** The most dogs here at the same moment on a date. A morning pickup frees the spot for an afternoon drop-off. */
export function peakOnDay(date, extraStay = null) {
  let list = staysOn(date, { counted: true });
  if (extraStay) list = list.filter((s) => s.id !== extraStay.id).concat(COUNTED.has(extraStay.status) && extraStay.inDate <= date && extraStay.outDate >= date ? [extraStay] : []);
  const events = [];
  for (const s of list) {
    events.push([stamp(s.inDate, s.inTime, '00:00'), 1]);
    events.push([stamp(s.outDate, s.outTime, '23:59'), -1]);
  }
  const dayStart = `${date}T00:00`;
  const dayEnd = `${date}T23:59`;
  events.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1));
  let now = 0;
  let peak = 0;
  for (const [t, d] of events) {
    if (t > dayEnd) break;
    now += d;
    if (t >= dayStart || d > 0) peak = Math.max(peak, now);
  }
  // dogs that arrived before today and are still here count from midnight
  const atMidnight = list.filter((s) => stamp(s.inDate, s.inTime, '00:00') < dayStart && stamp(s.outDate, s.outTime, '23:59') >= dayStart).length;
  return Math.max(peak, atMidnight);
}
/** Days in a stay's range that would be over capacity. */
export function overDays(stay) {
  const out = [];
  if (!stay.inDate || !stay.outDate || stay.outDate < stay.inDate) return out;
  const cap = capacity();
  for (let d = stay.inDate, i = 0; d <= stay.outDate && i < 120; d = addDays(d, 1), i++) {
    const n = peakOnDay(d, stay);
    if (n > cap) out.push({ date: d, count: n });
  }
  return out;
}
export const isOver = (date) => peakOnDay(date) > capacity();

/** Dogs that should be on the kennel board today: a stay covers today and they have not gone home. */
export function dogsOnSite(date = todayStr()) {
  const ids = new Set();
  for (const s of staysOn(date)) {
    if (s.status === 'onsite' || (s.status === 'booked' && s.inDate <= date)) ids.add(s.dogId);
  }
  return [...ids].map((id) => byId('dogs', id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}
export function stayToday(dogId, date = todayStr()) {
  return staysOn(date).find((s) => s.dogId === dogId && s.status !== 'pickedup' && s.status !== 'requested') || null;
}
/** The stay a message should talk about: the one happening now, else the next one, else the last one. */
export function relevantStay(dogId) {
  const today = todayStr();
  const mine = S.stays.filter((s) => s.dogId === dogId).sort((a, b) => (a.inDate < b.inDate ? -1 : 1));
  return mine.find((s) => s.inDate <= today && s.outDate >= today && s.status !== 'pickedup')
    || mine.find((s) => s.inDate > today)
    || mine[mine.length - 1] || null;
}

export function gradeHistory(dogId, commandId) {
  return S.grades.filter((g) => g.dogId === dogId && g.commandId === commandId)
    .sort((a, b) => (a.date === b.date ? (a.at || 0) - (b.at || 0) : a.date < b.date ? -1 : 1));
}
export function currentGrade(dogId, commandId) {
  const h = gradeHistory(dogId, commandId);
  return h.length ? h[h.length - 1] : null;
}
export function commandsSorted() {
  const programs = S.settings.programs || [];
  const rank = (p) => { const i = programs.indexOf(p); return i < 0 ? 999 : i; };
  return [...S.commands].sort((a, b) => rank(a.program) - rank(b.program) || (a.order ?? 0) - (b.order ?? 0) || a.word.localeCompare(b.word));
}
export function commandsByProgram() {
  const groups = [];
  for (const c of commandsSorted()) {
    const name = c.program || 'Other';
    let g = groups.find((x) => x.name === name);
    if (!g) { g = { name, commands: [] }; groups.push(g); }
    g.commands.push(c);
  }
  return groups;
}
export const templatesSorted = () => [...S.templates].sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
export const commandWord = (id) => (byId('commands', id) || {}).word || '';

/** Med doses due on a date: [{med, time, key, given}] */
export function medsDue(dog, date = todayStr()) {
  const out = [];
  for (const m of dog.meds || []) {
    if (!m.name) continue;
    if (m.start && date < m.start) continue;
    if (m.end && date > m.end) continue;
    const times = (m.times && m.times.length ? m.times : ['']).slice().sort();
    for (const time of times) {
      const key = `${dog.id}|${date}|${m.id}|${time}`;
      out.push({ med: m, time, key, given: !!byId('medlog', key) });
    }
  }
  return out;
}
export function vaccineFlags(dog, date = todayStr()) {
  const out = [];
  for (const v of dog.vaccines || []) {
    if (!v.name || !v.expires) continue;
    const days = daysBetween(date, v.expires);
    if (days < 0) out.push({ ...v, state: 'expired', days });
    else if (days <= 30) out.push({ ...v, state: 'soon', days });
  }
  return out.sort((a, b) => a.days - b.days);
}
/** The badges at the top of a dog's page. */
export function dogWarnings(dog, date = todayStr()) {
  const w = [];
  const here = !!stayToday(dog.id, date);
  const due = medsDue(dog, date);
  if (due.length && here) {
    const left = due.filter((d) => !d.given).length;
    w.push({ kind: left ? 'meds' : 'ok', text: left ? `Meds due today (${left} to give)` : 'Meds all given today' });
  } else if ((dog.meds || []).some((m) => m.name)) {
    w.push({ kind: 'info', text: 'Takes meds' });
  }
  for (const v of vaccineFlags(dog, date)) {
    w.push(v.state === 'expired'
      ? { kind: 'bad', text: `${v.name} expired ${fmtDate(v.expires)}` }
      : { kind: 'warn', text: `${v.name} expires ${fmtDate(v.expires)}` });
  }
  if (dog.allergies) w.push({ kind: 'bad', text: `Allergy: ${dog.allergies}` });
  const b = dog.behavior || {};
  const apart = (b.keepApartFrom || []).map(dogName);
  if (apart.length || b.keepApartNote) w.push({ kind: 'bad', text: `Keep apart from ${[...apart, b.keepApartNote].filter(Boolean).join(', ')}` });
  if (b.escapeRisk === 'yes') w.push({ kind: 'warn', text: 'Escape risk' });
  if (b.resourceGuarding === 'yes') w.push({ kind: 'warn', text: 'Guards food or toys' });
  if (b.goodWithDogs === 'no') w.push({ kind: 'warn', text: 'Not good with other dogs' });
  return w;
}
export function mustKeepApart(aId, bId) {
  const a = byId('dogs', aId);
  const b = byId('dogs', bId);
  const has = (d, other) => !!(d && d.behavior && (d.behavior.keepApartFrom || []).includes(other));
  return has(a, bId) || has(b, aId);
}

export function dayNote(dogId, date = todayStr()) {
  return byId('daynotes', `${dogId}|${date}`);
}

/** Total bytes of saved files, by kind. */
export function fileTotals() {
  const t = { video: 0, photo: 0, paper: 0, other: 0, all: 0, count: 0 };
  for (const f of S.files) {
    const k = t[f.kind] !== undefined ? f.kind : 'other';
    t[k] += f.size || 0;
    t.all += f.size || 0;
    t.count += 1;
  }
  return t;
}

export async function clearStoreForRestore(store) {
  await dbClear(store);
}
