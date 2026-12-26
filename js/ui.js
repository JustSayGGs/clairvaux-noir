// Small helpers shared by every screen: safe HTML, dates, sheets, toasts, navigation.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
}
class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s ?? ''));
function hv(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(hv).join('');
  if (v === null || v === undefined || v === false || v === true) return '';
  return esc(v);
}
/** Tagged template: everything put in with ${} is escaped unless it is html`` or raw(). */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += hv(vals[i]);
  });
  return new Raw(out);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- dates ----------
export const pad2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const todayStr = () => ymd(new Date());
export const nowTime = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
export function parseYmd(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function daysBetween(a, b) {
  return Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
}
export function fmtDate(s) {
  if (!s) return '';
  return parseYmd(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtDateLong(s) {
  if (!s) return '';
  return parseYmd(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}
export function fmtDateYear(s) {
  if (!s) return '';
  return parseYmd(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 || 12;
  return m ? `${hh}:${pad2(m)} ${ap}` : `${hh} ${ap}`;
}
export function fmtSize(bytes) {
  if (!bytes) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
  return `${(bytes / 1073741824).toFixed(1)} GB`;
}
export function fmtDuration(sec) {
  if (!sec || !isFinite(sec)) return '';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}
export function listWords(arr) {
  const a = arr.filter(Boolean);
  if (a.length <= 1) return a.join('');
  if (a.length === 2) return `${a[0]} and ${a[1]}`;
  return `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
}

// ---------- icons (drawn here so nothing is fetched) ----------
const ICON_PATHS = {
  today: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  dogs: '<path d="M5 10.5 6.2 3.5l4.3 4.2h3L17.8 3.5 19 10.5l-1.6 6L12 21l-5.4-4.5z"/><path d="M9.6 12.4h.01M14.4 12.4h.01M10.6 16.2h2.8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M7.5 14h4M7.5 17h9"/>',
  board: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2" stroke-dasharray="2.4 2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  back: '<path d="M14.5 5 7.5 12l7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  pill: '<rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-35 12 12)"/><path d="m9.9 8.9 4.3 6.2"/>',
  bowl: '<path d="M3 11h18l-1.8 6.2a2 2 0 0 1-1.9 1.3H6.7a2 2 0 0 1-1.9-1.3z"/><path d="M8 7.5c.8-1.6 2.3-2.5 4-2.5s3.2.9 4 2.5"/>',
  warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  video: '<rect x="3" y="6" width="12.5" height="12" rx="2"/><path d="m15.5 10.5 5.5-3v9l-5.5-3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  message: '<path d="M4 5.5h16v11H10l-4.5 3.5v-3.5H4z"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-1h-11v11h1"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  edit: '<path d="M4.5 19.5h4L19 9l-4-4L4.5 15.5z"/><path d="m13 7 4 4"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v6M14 10.5v6"/>',
  camera: '<path d="M4 8h3.2l1.5-2.5h6.6L16.8 8H20v11H4z"/><circle cx="12" cy="13.3" r="3.3"/>',
  ladder: '<path d="M7.5 3v18M16.5 3v18M7.5 7.5h9M7.5 12h9M7.5 16.5h9"/>',
  save: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
  home: '<path d="M4 11.5 12 4.5l8 7M6.5 10v9.5h11V10"/>',
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c.8-3.8 3.7-5.8 7.2-5.8s6.4 2 7.2 5.8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  swap: '<path d="M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5M20 15.5H6M9.5 12 6 15.5 9.5 19"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4.5-2 1.5c1 2.2 2.8 4 5 5l1.5-2 4.5 1.5v3c0 1.1-.9 2-2 2C10.8 19 5 13.2 4.5 5.5c0-1.1.9-2 2-2z"/>',
  share: '<path d="M12 15V4M8 7.5 12 3.5l4 4M5.5 11.5v8h13v-8"/>',
};
export function icon(name, size = 22) {
  const p = ICON_PATHS[name] || '';
  const fill = name === 'play' || name === 'more' ? 'currentColor' : 'none';
  return raw(`<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`);
}

// ---------- actions (one click listener for the whole app) ----------
const ACTIONS = {};
export function act(name, fn) { ACTIONS[name] = fn; }
export function runAct(name, el, ev) {
  const fn = ACTIONS[name];
  if (!fn) { console.warn('No action named', name); return undefined; }
  return fn(el, ev);
}
export function installActions() {
  document.addEventListener('click', (ev) => {
    const link = ev.target.closest('a[href]');
    const href = link ? link.getAttribute('href') : '';
    // Save buttons run their form's action straight from the tap. Waiting for the browser's own
    // "submit" does not work inside locked-down viewers, which refuse to submit forms at all.
    const saveBtn = ev.target.closest('button');
    if (saveBtn && saveBtn.type === 'submit' && !saveBtn.dataset.act && saveBtn.form && saveBtn.form.dataset.submit) {
      ev.preventDefault();
      if (saveBtn.disabled) return;
      const form = saveBtn.form;
      if (!form.noValidate && !form.reportValidity()) return;
      Promise.resolve(runAct(form.dataset.submit, form, ev)).catch(showError);
      return;
    }
    const el = ev.target.closest('[data-act]');
    if (el && !el.disabled) {
      const realLink = el.tagName === 'A' && href && href !== '#';
      // real links (pages, sms:, mailto:) and form controls keep their normal behaviour
      if (!realLink && el.tagName !== 'LABEL' && el.tagName !== 'INPUT' && el.tagName !== 'SELECT') ev.preventDefault();
      Promise.resolve(runAct(el.dataset.act, el, ev)).catch(showError);
    }
    if (!link || !window.KADIE_PREVIEW) return;
    // The one-file preview may sit inside a locked-down viewer: it never leaves the page.
    if (/^(sms|mailto|tel):/i.test(href)) {
      ev.preventDefault();
      toast('Texts, emails and calls open from the installed app, not from this preview. The number or address is on screen.', '', 5000);
    } else if (href.startsWith('#/')) {
      ev.preventDefault();
      go(href);
    }
  });
  const handler = (attr) => (ev) => {
    const el = ev.target.closest(`[${attr}]`);
    if (!el) return;
    Promise.resolve(runAct(el.getAttribute(attr), ev.target, ev)).catch(showError);
  };
  document.addEventListener('change', handler('data-change'));
  document.addEventListener('input', handler('data-input'));
  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('form[data-submit]');
    if (!form) return;
    ev.preventDefault();
    Promise.resolve(runAct(form.dataset.submit, form, ev)).catch(showError);
  });
}
export function showError(err) {
  console.error(err);
  toast(`Something went wrong: ${err && err.message ? err.message : err}`, 'bad', 6000);
}

// ---------- toast ----------
let toastTimer = null;
export function toast(msg, kind = '', ms = 2600) {
  let el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
}

// ---------- sheets (panels that slide up from the bottom) ----------
const sheetStack = [];
export function openSheet({ title, body, cls = '', onClose = null, id = '' }) {
  const wrap = document.createElement('div');
  wrap.className = `sheet-wrap ${cls}`;
  if (id) wrap.dataset.sheet = id;
  wrap.innerHTML = String(html`
    <div class="sheet-backdrop" data-act="sheet-close"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="sheet-head">
        <h2>${title}</h2>
        <button type="button" class="icon-btn" data-act="sheet-close" aria-label="Close">${icon('close')}</button>
      </header>
      <div class="sheet-body">${body}</div>
    </section>`);
  wrap._onClose = onClose;
  $('#sheets').appendChild(wrap);
  sheetStack.push(wrap);
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => wrap.classList.add('in'));
  return wrap;
}
export function closeSheet(target) {
  const wrap = target && target.classList ? target : sheetStack[sheetStack.length - 1];
  if (!wrap) return;
  const i = sheetStack.indexOf(wrap);
  if (i >= 0) sheetStack.splice(i, 1);
  try { if (wrap._onClose) wrap._onClose(); } catch (e) { console.error(e); }
  wrap.remove();
  if (!sheetStack.length) document.body.classList.remove('sheet-open');
}
export function closeAllSheets() {
  while (sheetStack.length) closeSheet();
}
export function topSheet() { return sheetStack[sheetStack.length - 1] || null; }
export function setSheetBody(wrap, body) {
  const b = $('.sheet-body', wrap);
  if (b) b.innerHTML = String(body);
}

export function confirmBox({ title, text = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'confirm-wrap';
    wrap.innerHTML = String(html`
      <div class="confirm" role="alertdialog" aria-label="${title}">
        <h3>${title}</h3>
        ${text ? html`<p>${text}</p>` : ''}
        <div class="confirm-btns">
          ${cancel ? html`<button type="button" class="btn ghost" data-c="no">${cancel}</button>` : ''}
          <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-c="yes">${ok}</button>
        </div>
      </div>`);
    wrap.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-c]');
      if (!b) return;
      ev.stopPropagation();
      wrap.remove();
      resolve(b.dataset.c === 'yes');
    });
    document.body.appendChild(wrap);
  });
}

// ---------- forms ----------
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.multi !== undefined) {
        out[el.name] = out[el.name] || [];
        if (el.checked) out[el.name].push(el.value);
      } else out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
      else if (!(el.name in out)) out[el.name] = '';
    } else if (el.type === 'file') {
      continue;
    } else out[el.name] = el.value.trim();
  }
  return out;
}
export function field(label, control, hint = '') {
  return html`<label class="field"><span class="field-label">${label}</span>${control}${hint ? html`<span class="field-hint">${hint}</span>` : ''}</label>`;
}
export function textInput(name, value = '', attrs = '') {
  return html`<input name="${name}" value="${value ?? ''}" ${raw(attrs)}>`;
}
export function selectInput(name, options, value = '', attrs = '') {
  return html`<select name="${name}" ${raw(attrs)}>${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${l}</option>`)}</select>`;
}
export function textArea(name, value = '', rows = 3, attrs = '') {
  return html`<textarea name="${name}" rows="${rows}" ${raw(attrs)}>${value ?? ''}</textarea>`;
}

// ---------- navigation ----------
const ROUTES = {};
export function route(name, renderFn) { ROUTES[name] = renderFn; }
let routeOverride = null; // the preview keeps its place here instead of in the address bar
export function go(hash) {
  if (window.KADIE_PREVIEW) { routeOverride = hash; refresh(); return; }
  if (location.hash === hash) refresh();
  else location.hash = hash;
}
export function currentHash() {
  if (routeOverride !== null) return routeOverride;
  let h = '';
  try { h = location.hash; } catch (e) { /* a locked-down viewer */ }
  return h || '#/today';
}
export function addressChanged() {
  if (!window.KADIE_PREVIEW) routeOverride = null;
  refresh();
}
export function currentRoute() {
  const parts = currentHash().replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { name: parts[0] || 'today', args: parts.slice(1) };
}
let lastRouteKey = '';
export function refresh() {
  const { name, args } = currentRoute();
  const fn = ROUTES[name] || ROUTES.today;
  const view = $('#view');
  if (!view || !fn) return;
  const key = currentHash();
  const keepScroll = key === lastRouteKey ? window.scrollY : 0;
  let out;
  try {
    out = fn(...args);
  } catch (e) {
    console.error(e);
    out = html`<div class="page"><p class="empty">This screen hit a problem: ${e.message}</p></div>`;
  }
  view.innerHTML = String(out);
  view.dataset.route = key;
  lastRouteKey = key;
  window.scrollTo(0, keepScroll);
  const tab = ROUTE_TAB[name] || name;
  $$('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  document.dispatchEvent(new CustomEvent('view-shown', { detail: { name, args } }));
}
const ROUTE_TAB = {
  dog: 'dogs', 'dog-edit': 'dogs', owner: 'more', owners: 'more', commands: 'more', command: 'more',
  messages: 'more', backup: 'more', settings: 'more', spots: 'more',
};

export function pageHead(title, { back = '', action = null, sub = '', logo = false } = {}) {
  return html`<header class="top">
    <div class="top-row">
      ${back ? html`<a class="icon-btn top-back" href="${back}" aria-label="Back">${icon('back', 26)}</a>` : ''}
      <h1>${title}</h1>
      ${action || ''}
      ${logo ? html`<img class="brand-logo" src="icons/logo-128.png" alt="Clairvaux Noir">` : ''}
    </div>
    ${sub ? html`<p class="top-sub">${sub}</p>` : ''}
  </header>`;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through to the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

/** Hand a file to the phone's share sheet (Save to Files, Save Video, Drive). Falls back to a download. */
export async function shareOrDownload(blob, filename, mime) {
  const type = mime || blob.type || 'application/octet-stream';
  try {
    const file = new File([blob], filename, { type });
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
