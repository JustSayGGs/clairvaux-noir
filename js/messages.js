// Messages for clients: templates that fill in the dog, owner, dates and skills,
// then copy, open a text, or open an email.
import {
  html, act, route, refresh, pageHead, icon, openSheet, closeSheet, topSheet, toast, confirmBox, copyText,
  field, textInput, selectInput, textArea, readForm, $, todayStr, fmtDate, fmtTime, listWords,
} from './ui.js';
import {
  S, save, removeRec, byId, ownerOf, firstName, relevantStay, dayNote, currentGrade, commandsSorted, gradeName,
  vaccineFlags, dogsSorted, templatesSorted,
} from './store.js';
import { starterTemplates } from './seed.js';

const FIELD_NAMES = {
  owner: "Owner's first name", owner_full: "Owner's full name", dog: "Dog's name", business: 'Your business name', trainer: 'Your name',
  dropoff: 'Drop-off day and time', pickup: 'Pickup day and time', dropoff_date: 'Drop-off day', pickup_date: 'Pickup day',
  dropoff_time: 'Drop-off time', pickup_time: 'Pickup time', update_note: "Today's note", commands: 'Commands worked on',
  highlight: 'Highlight from the session', homework_commands: 'Homework commands', homework_note: 'Homework note',
  clip_links: 'Links to your demo clips', grades: 'Grades', vaccine: 'Which vaccine', date: 'Expiry date',
};
export const fieldNames = () => FIELD_NAMES;

function dayAndTime(date, time) {
  if (!date) return '';
  return time ? `${fmtDate(date)} at ${fmtTime(time)}` : fmtDate(date);
}

/** Work out every fill-in value for a dog. */
export function fillValues(dog, extra = {}) {
  const owner = ownerOf(dog);
  const stay = relevantStay(dog.id);
  const today = todayStr();
  const sessions = S.sessions.filter((s) => s.dogId === dog.id).sort((a, b) => (`${a.date}${a.time}` < `${b.date}${b.time}` ? 1 : -1));
  const session = sessions.find((s) => s.date === today) || sessions.find((s) => s.date <= today) || sessions[0] || null;
  const hw = S.homework.filter((h) => h.dogId === dog.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
  const word = (id) => (byId('commands', id) || {}).word;
  const hwCmds = hw ? hw.commandIds.map((id) => byId('commands', id)).filter(Boolean) : [];
  const links = hwCmds.filter((c) => c.clipLink).map((c) => `${c.word}: ${c.clipLink}`);
  const graded = commandsSorted().map((c) => ({ c, g: currentGrade(dog.id, c.id) })).filter((x) => x.g && x.g.level > 0);
  const flags = vaccineFlags(dog);
  const nextVac = flags[0] || (dog.vaccines || []).filter((v) => v.name && v.expires).sort((a, b) => (a.expires < b.expires ? -1 : 1))[0] || null;
  const note = dayNote(dog.id);
  const v = {
    owner: owner ? firstName(owner.name) : '',
    owner_full: owner ? owner.name : '',
    dog: dog.name,
    business: S.settings.businessName || S.settings.trainerName || '',
    trainer: S.settings.trainerName || '',
    dropoff: stay ? dayAndTime(stay.inDate, stay.inTime) : '',
    pickup: stay ? dayAndTime(stay.outDate, stay.outTime) : '',
    dropoff_date: stay ? fmtDate(stay.inDate) : '',
    pickup_date: stay ? fmtDate(stay.outDate) : '',
    dropoff_time: stay ? fmtTime(stay.inTime) : '',
    pickup_time: stay ? fmtTime(stay.outTime) : '',
    update_note: note ? note.text : '',
    commands: session ? listWords(session.commandIds.map(word)) : '',
    highlight: session ? (session.notes || '') : '',
    homework_commands: listWords(hwCmds.map((c) => (c.meaning ? `${c.word} (${c.meaning.toLowerCase()})` : c.word))),
    homework_note: hw ? (hw.note || '') : '',
    clip_links: links.length ? links.join(', ') : "I'll send them over separately.",
    grades: graded.map((x) => `${x.c.word}: ${gradeName(x.g.level).toLowerCase()}`).join(', '),
    vaccine: nextVac ? nextVac.name.toLowerCase() : '',
    date: nextVac ? fmtDate(nextVac.expires) : '',
  };
  return { ...v, ...extra };
}

export function templateFields(body) {
  const out = [];
  String(body || '').replace(/\{([a-z_]+)\}/g, (m, k) => { if (!out.includes(k)) out.push(k); return m; });
  return out;
}
export function fillTemplate(body, values) {
  let text = String(body || '').replace(/\{([a-z_]+)\}/g, (m, k) => (k in values ? String(values[k] ?? '') : m));
  text = text.replace(/[ \t]{2,}/g, ' ').replace(/ ([.,!?])/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  return text;
}
/** Sentence-ending marks: a filled note that already ends in one should not be followed by another. */
function tidyNote(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

export function smsHref(phone, body) {
  const num = String(phone || '').replace(/[^\d+]/g, '');
  return `sms:${num}?&body=${encodeURIComponent(body)}`;
}
export function mailHref(email, subject, body) {
  return `mailto:${encodeURIComponent(email || '').replace(/%40/g, '@')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body)}`;
}

// ---------- write a message ----------
let draft = null;

export function openComposer({ dogId = '', templateId = '', extra = {} } = {}) {
  const dogs = dogsSorted();
  if (!dogs.length) { toast('Add a dog first, then messages can fill themselves in.'); return; }
  draft = { dogId: dogId || dogs[0].id, templateId: templateId || (templatesSorted()[0] || {}).id, extra, values: null, edited: false };
  openSheet({ title: 'Write a message', id: 'composer', body: composerBody() });
  syncComposer(true);
}

function composerBody() {
  return html`<form class="form" data-submit="noop" data-input="msg-input" data-change="msg-change">
    ${field('Dog', selectInput('dogId', dogsSorted().map((d) => [d.id, d.demo ? `${d.name} (demo)` : d.name]), draft.dogId))}
    ${field('Message', selectInput('templateId', templatesSorted().map((t) => [t.id, t.name]), draft.templateId))}
    <div id="msg-fields" class="msg-fields"></div>
    ${field('The message', html`<textarea name="text" id="msg-text" rows="7"></textarea>`, 'You can change the words here before sending.')}
    <p id="msg-to" class="hint"></p>
    <div class="btn-row send-row">
      <button type="button" class="btn primary" data-act="msg-copy">${icon('copy', 20)} Copy</button>
      <a class="btn" id="msg-sms" data-act="msg-sent" data-via="text" href="#">${icon('message', 20)} Text</a>
      <a class="btn" id="msg-mail" data-act="msg-sent" data-via="email" href="#">${icon('mail', 20)} Email</a>
    </div>
  </form>`;
}

function syncComposer(rebuildFields) {
  const sheet = topSheet();
  if (!sheet || !draft) return;
  const dog = byId('dogs', draft.dogId);
  const tpl = byId('templates', draft.templateId);
  if (!dog || !tpl) return;
  if (rebuildFields) {
    const auto = fillValues(dog, draft.extra);
    auto.update_note = tidyNote(auto.update_note);
    auto.highlight = tidyNote(auto.highlight);
    auto.homework_note = tidyNote(auto.homework_note);
    draft.values = auto;
    const fields = templateFields(tpl.body).filter((k) => k !== 'dog');
    $('#msg-fields', sheet).innerHTML = String(html`${fields.map((k) => html`
      <label class="mini-field ${auto[k] ? '' : 'needs'}">
        <span>${FIELD_NAMES[k] || k}</span>
        <input data-fill="${k}" value="${auto[k] ?? ''}" placeholder="${auto[k] ? '' : 'Type this in'}">
      </label>`)}`);
  }
  const text = fillTemplate(tpl.body, draft.values);
  $('#msg-text', sheet).value = text;
  updateSendLinks();
}

function updateSendLinks() {
  const sheet = topSheet();
  if (!sheet || !draft) return;
  const dog = byId('dogs', draft.dogId);
  const tpl = byId('templates', draft.templateId);
  const owner = ownerOf(dog);
  const text = $('#msg-text', sheet).value;
  const subject = fillTemplate(tpl.subject || tpl.name, draft.values);
  $('#msg-sms', sheet).href = smsHref(owner ? owner.phone : '', text);
  $('#msg-mail', sheet).href = mailHref(owner ? owner.email : '', subject, text);
  const prefers = owner && owner.prefer === 'email' ? 'email' : 'text';
  const to = $('#msg-to', sheet);
  if (!owner) to.textContent = 'This dog has no owner on file yet, so Text and Email will open with no one in the To line.';
  else to.textContent = `${owner.name} likes to get ${prefers === 'email' ? 'an email' : 'a text'}. ${owner.phone ? `Phone ${owner.phone}.` : 'No phone on file.'} ${owner.email ? `Email ${owner.email}.` : 'No email on file.'}`;
  $('#msg-sms', sheet).classList.toggle('preferred', prefers === 'text');
  $('#msg-mail', sheet).classList.toggle('preferred', prefers === 'email');
}

async function logMessage(via) {
  const sheet = topSheet();
  if (!sheet || !draft) return;
  const dog = byId('dogs', draft.dogId);
  const tpl = byId('templates', draft.templateId);
  await save('messages', {
    dogId: dog.id, ownerId: dog.ownerId || '', demo: !!dog.demo, templateName: tpl ? tpl.name : '', text: $('#msg-text', sheet).value,
    date: todayStr(), at: Date.now(), via,
  });
}

act('noop', () => {});
act('msg-open', (el) => openComposer({ dogId: el.dataset.dog || '', templateId: el.dataset.template || '' }));
act('msg-change', (el) => {
  if (el.name === 'dogId') { draft.dogId = el.value; syncComposer(true); }
  if (el.name === 'templateId') { draft.templateId = el.value; syncComposer(true); }
});
act('msg-input', (el) => {
  if (el.dataset.fill) {
    draft.values[el.dataset.fill] = el.value;
    el.closest('.mini-field').classList.toggle('needs', !el.value);
    const sheet = topSheet();
    const tpl = byId('templates', draft.templateId);
    $('#msg-text', sheet).value = fillTemplate(tpl.body, draft.values);
    updateSendLinks();
  } else if (el.id === 'msg-text') updateSendLinks();
});
act('msg-copy', async () => {
  const sheet = topSheet();
  const ok = await copyText($('#msg-text', sheet).value);
  if (ok) { await logMessage('copy'); toast('Copied. Paste it into your text or email.', 'good'); }
  else toast('Could not copy. Press and hold the message to copy it.', 'bad', 5000);
});
act('msg-sent', async (el) => {
  updateSendLinks();
  await logMessage(el.dataset.via);
});

// ---------- the list of messages she can edit ----------
route('messages', () => html`
  ${pageHead('Messages', { back: '#/more', action: html`<button class="icon-btn" data-act="tpl-edit" data-id="" aria-label="Add a message">${icon('plus', 26)}</button>` })}
  <div class="page">
    <p class="lede">Pick one to send, or change the words so it sounds like you. Words in {braces} fill themselves in.</p>
    <ul class="rows">
      ${templatesSorted().map((t) => html`<li class="row">
        <button class="row-main" data-act="msg-open" data-template="${t.id}">
          <span class="row-title">${t.name}</span>
          <span class="row-sub clamp2">${t.body}</span>
        </button>
        <button class="icon-btn" data-act="tpl-edit" data-id="${t.id}" aria-label="Change ${t.name}">${icon('edit')}</button>
      </li>`)}
    </ul>
    <button class="btn ghost wide" data-act="tpl-edit" data-id="">${icon('plus', 20)} Add your own message</button>
  </div>`);

act('tpl-edit', (el) => {
  const t = byId('templates', el.dataset.id) || { id: '', name: '', kind: 'text', subject: '', body: '' };
  openSheet({
    title: t.id ? 'Change this message' : 'New message',
    body: html`<form class="form" data-submit="tpl-save">
      <input type="hidden" name="id" value="${t.id}">
      ${field('Name', textInput('name', t.name, 'required placeholder="Pickup reminder"'))}
      ${field('Usually sent as', selectInput('kind', [['text', 'A text'], ['email', 'An email']], t.kind))}
      ${field('Email subject', textInput('subject', t.subject))}
      ${field('The words', textArea('body', t.body, 6, 'required'), 'Tap a fill-in below to add it where the cursor is.')}
      <div class="chips">${Object.keys(FIELD_NAMES).map((k) => html`<button type="button" class="chip" data-act="tpl-insert" data-k="${k}">{${k}}</button>`)}</div>
      <div class="btn-row">
        ${t.id ? html`<button type="button" class="btn danger ghost" data-act="tpl-delete" data-id="${t.id}">Delete</button>` : ''}
        <button class="btn primary grow">Save message</button>
      </div>
      ${t.id && t.starter ? html`<button type="button" class="btn link" data-act="tpl-reset" data-id="${t.id}">Put the starter words back</button>` : ''}
    </form>`,
  });
});
act('tpl-insert', (el) => {
  const ta = $('textarea[name=body]', el.closest('form'));
  const ins = `{${el.dataset.k}}`;
  const at = ta.selectionStart ?? ta.value.length;
  ta.value = ta.value.slice(0, at) + ins + ta.value.slice(ta.selectionEnd ?? at);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = at + ins.length;
});
act('tpl-save', async (form) => {
  const f = readForm(form);
  if (!f.name || !f.body) { toast('Give it a name and some words.'); return; }
  const old = byId('templates', f.id) || {};
  const order = old.order ?? S.templates.reduce((m, t) => Math.max(m, t.order ?? 0), 0) + 1;
  await save('templates', { ...old, id: f.id || undefined, name: f.name, kind: f.kind, subject: f.subject, body: f.body, order });
  closeSheet();
  toast('Saved', 'good');
  refresh();
});
act('tpl-delete', async (el) => {
  if (!await confirmBox({ title: 'Delete this message?', ok: 'Delete', danger: true })) return;
  await removeRec('templates', el.dataset.id);
  closeSheet();
  refresh();
});
act('tpl-reset', async (el) => {
  const orig = starterTemplates().find((t) => t.id === el.dataset.id);
  if (!orig) return;
  await save('templates', orig);
  closeSheet();
  toast('Starter words are back', 'good');
  refresh();
});

export function messageButtons(dogId) {
  return html`<button class="btn" data-act="msg-open" data-dog="${dogId}">${icon('message', 20)} Message</button>`;
}
