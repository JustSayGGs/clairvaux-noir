// Dogs and their owners: the list, each dog's page, and the form that holds every detail.
import {
  html, raw, act, route, refresh, go, pageHead, icon, openSheet, closeSheet, toast, confirmBox, field, textInput, selectInput,
  textArea, readForm, $, $$, uid, todayStr, fmtDate, fmtDateYear, fmtTime, daysBetween, fmtSize,
} from './ui.js';
import { fileSave, fileUrl } from './db.js';
import {
  S, save, removeRec, byId, dogsSorted, ownerOf, dogName, stayToday, dogWarnings, medsDue, vaccineFlags, gradeName, spotName,
  deleteDog, deleteFile, noteFile, dayNote, stayStatusName, sessionTypeName, commandWord, commandsSorted,
} from './store.js';
import { avatar } from './board.js';
import { ladder, rungs, latestHomework, homeworkSummary } from './training.js';
import { clipsFor, clipTile } from './video.js';
import { smsHref, mailHref, openComposer } from './messages.js';

const YESNO = [['', 'Not sure'], ['yes', 'Yes'], ['no', 'No']];
const yn = (v) => (v === 'yes' ? 'Yes' : v === 'no' ? 'No' : '');
const STANDARD_VACCINES = ['Rabies', 'Distemper combo', 'Kennel cough'];

export function ageText(dog) {
  if (dog.birthDate) {
    const days = daysBetween(dog.birthDate, todayStr());
    if (days < 0) return '';
    const months = Math.floor(days / 30.44);
    if (months < 24) return `${months} months old`;
    return `${Math.floor(days / 365.25)} years old`;
  }
  return dog.ageNote || '';
}

export function badges(dog) {
  const w = dogWarnings(dog);
  if (!w.length) return '';
  return html`<ul class="badges">${w.map((b) => html`<li class="badge ${b.kind}">${b.kind === 'meds' ? icon('pill', 15) : b.kind === 'bad' || b.kind === 'warn' ? icon('warn', 15) : ''}${b.text}</li>`)}</ul>`;
}

// ---------- list ----------
let search = '';
route('dogs', () => {
  const q = search.trim().toLowerCase();
  const dogs = dogsSorted().filter((d) => !q || `${d.name} ${d.breed || ''} ${(ownerOf(d) || {}).name || ''}`.toLowerCase().includes(q));
  return html`
    ${pageHead('Dogs', { action: html`<a class="icon-btn" href="#/dog-edit/new" aria-label="Add a dog">${icon('plus', 26)}</a>` })}
    <div class="page">
      ${S.dogs.length > 5 ? html`<input class="search" type="search" placeholder="Find a dog or owner" value="${search}" data-input="dog-search" aria-label="Find a dog or owner">` : ''}
      <div id="dog-list">${dogListHtml(dogs)}</div>
      <a class="btn primary wide" href="#/dog-edit/new">${icon('plus', 20)} Add a dog</a>
    </div>`;
});
function dogListHtml(dogs) {
  if (!S.dogs.length) return html`<p class="empty">No dogs yet. Add the first one and the rest of the app fills in around it.</p>`;
  if (!dogs.length) return html`<p class="empty">No dog or owner matches that.</p>`;
  return html`<ul class="rows">${dogs.map((d) => {
    const o = ownerOf(d);
    const here = stayToday(d.id);
    const flags = dogWarnings(d).filter((w) => w.kind === 'bad' || w.kind === 'meds');
    return html`<li class="row"><a class="row-main with-avatar" href="#/dog/${d.id}">
      ${avatar(d, 'md')}
      <span><span class="row-title">${d.name}${d.demo ? html` <small class="demo-tag">demo</small>` : ''}</span>
      <span class="row-sub">${[d.breed, o ? o.name : 'No owner yet'].filter(Boolean).join(', ')}</span>
      ${here || flags.length ? html`<span class="row-flags">${here ? html`<em class="pill here">Here today</em>` : ''}${flags.map((f) => html`<em class="pill ${f.kind}">${f.text}</em>`)}</span>` : ''}</span>
    </a>${icon('chevron', 18)}</li>`;
  })}</ul>`;
}
act('dog-search', (el) => {
  search = el.value;
  const q = search.trim().toLowerCase();
  const dogs = dogsSorted().filter((d) => !q || `${d.name} ${d.breed || ''} ${(ownerOf(d) || {}).name || ''}`.toLowerCase().includes(q));
  $('#dog-list').innerHTML = String(dogListHtml(dogs));
});

// ---------- one dog ----------
const TABS = [['about', 'About'], ['training', 'Training'], ['videos', 'Videos'], ['story', 'Story']];

function fact(label, value) {
  if (value === undefined || value === null || value === '') return '';
  return html`<div class="fact"><dt>${label}</dt><dd>${value}</dd></div>`;
}

function aboutTab(dog) {
  const o = ownerOf(dog);
  const b = dog.behavior || {};
  const f = dog.food || {};
  const r = dog.rules || {};
  const t = dog.training || {};
  const here = stayToday(dog.id);
  const due = medsDue(dog);
  const note = dayNote(dog.id);
  const stays = S.stays.filter((s) => s.dogId === dog.id).sort((a, b2) => (a.inDate < b2.inDate ? 1 : -1));
  const apart = [...(b.keepApartFrom || []).map(dogName), b.keepApartNote].filter(Boolean).join(', ');
  return html`
    ${here ? html`<section class="block">
      <h3>Today</h3>
      <p>${stayStatusName(here.status)}${here.spotId ? html`, ${spotName(here.spotId)}` : ''}. Goes home ${fmtDate(here.outDate)} ${fmtTime(here.outTime)}.</p>
      ${due.length ? html`<ul class="checks">${due.map((m) => html`<li><label class="check-row"><input type="checkbox" data-act="med-toggle" data-key="${m.key}" ${m.given ? raw('checked') : ''}>
        <span>${m.med.name}${m.med.dose ? `, ${m.med.dose}` : ''}${m.time ? ` at ${fmtTime(m.time)}` : ''}${m.med.withFood === 'with' ? ', with food' : m.med.withFood === 'without' ? ', without food' : ''}</span></label></li>`)}</ul>` : ''}
      <p class="${note ? 'pre' : 'muted'}">${note ? note.text : 'No note for today yet.'}</p>
      <button class="btn ghost" data-act="daynote-open" data-dog="${dog.id}">${icon('edit', 18)} ${note ? "Change today's note" : "Add today's note"}</button>
    </section>` : ''}
    <section class="block">
      <h3>Owner</h3>
      ${o ? html`<p><strong>${o.name}</strong>${o.demo ? html` <small class="demo-tag">demo</small>` : ''}</p>
        <div class="btn-row wrap">
          ${o.phone ? html`<a class="btn small" href="tel:${o.phone.replace(/[^\d+]/g, '')}">${icon('phone', 18)} Call</a><a class="btn small" href="${smsHref(o.phone, '')}">${icon('message', 18)} Text</a>` : ''}
          ${o.email ? html`<a class="btn small" href="${mailHref(o.email, '', '')}">${icon('mail', 18)} Email</a>` : ''}
          <button class="btn small ghost" data-act="owner-edit" data-id="${o.id}">Details</button>
        </div>
        <dl class="facts">${fact('Phone', o.phone)}${fact('Email', o.email)}${fact('Likes', o.prefer === 'email' ? 'Email' : 'Text')}
          ${fact('Emergency contact', [o.emergencyName, o.emergencyPhone].filter(Boolean).join(', '))}${fact('Who may pick up', dog.pickupPeople)}</dl>`
    : html`<p class="muted">No owner on file.</p>`}
    </section>
    <section class="block">
      <h3>Basics</h3>
      <dl class="facts">${fact('Breed', dog.breed)}${fact('Color and markings', dog.color)}${fact('Sex', dog.sex === 'male' ? 'Male' : dog.sex === 'female' ? 'Female' : '')}
        ${fact('Spayed or neutered', yn(dog.fixed))}${fact('Age', ageText(dog))}${fact('Birthday', dog.birthDate ? fmtDateYear(dog.birthDate) : '')}
        ${fact('Weight', dog.weight)}${fact('Microchip', dog.microchip)}</dl>
    </section>
    <section class="block">
      <h3>Food</h3>
      <dl class="facts">${fact('Brand', f.brand)}${fact('Amount per meal', f.amount)}${fact('Meal times', f.mealTimes)}${fact('Treats', f.treats)}${fact('Owner brought', f.ownerBrought)}</dl>
      ${!f.brand && !f.amount && !f.mealTimes ? html`<p class="muted">Nothing written yet.</p>` : ''}
    </section>
    <section class="block">
      <h3>Meds</h3>
      ${(dog.meds || []).filter((m) => m.name).length ? html`<ul class="plain-list">${dog.meds.filter((m) => m.name).map((m) => html`<li><strong>${m.name}</strong>${m.dose ? `, ${m.dose}` : ''}${(m.times || []).length ? `, at ${m.times.map(fmtTime).join(' and ')}` : ''}${m.withFood === 'with' ? ', with food' : m.withFood === 'without' ? ', without food' : ''}${m.start || m.end ? `, ${m.start ? `from ${fmtDate(m.start)}` : ''} ${m.end ? `until ${fmtDate(m.end)}` : ''}` : ''}</li>`)}</ul>`
    : html`<p class="muted">No meds.</p>`}
    </section>
    <section class="block">
      <h3>Health</h3>
      <dl class="facts">${fact('Vet', dog.vetClinic)}${fact('Vet phone', dog.vetPhone)}
        ${fact('Allergies', dog.allergies)}${fact('Medical notes', dog.medicalNotes)}</dl>
      ${dog.vetPhone ? html`<div class="btn-row wrap"><a class="btn small" href="tel:${dog.vetPhone.replace(/[^\d+]/g, '')}">${icon('phone', 18)} Call the vet</a></div>` : ''}
      ${(dog.vaccines || []).filter((v) => v.name && v.expires).length ? html`<ul class="plain-list">${dog.vaccines.filter((v) => v.name && v.expires).map((v) => {
    const fl = vaccineFlags(dog).find((x) => x.name === v.name);
    return html`<li>${v.name}: ${fl && fl.state === 'expired' ? html`<strong class="bad-text">expired ${fmtDateYear(v.expires)}</strong>` : html`good until ${fmtDateYear(v.expires)}`}${fl && fl.state === 'soon' ? html` <em class="pill warn">soon</em>` : ''}</li>`;
  })}</ul>` : html`<p class="muted">No vaccine dates yet.</p>`}
    </section>
    <section class="block">
      <h3>Behavior</h3>
      <dl class="facts">${fact('Good with dogs', yn(b.goodWithDogs))}${fact('Good with people and kids', yn(b.goodWithPeople))}${fact('Crate trained', yn(b.crateTrained))}
        ${fact('Triggers', b.triggers)}${fact('Escape risk', yn(b.escapeRisk))}${fact('Guards food or toys', yn(b.resourceGuarding))}${fact('Keep apart from', apart)}${fact('Quirks', b.quirks)}</dl>
    </section>
    <section class="block">
      <h3>House rules</h3>
      <dl class="facts">${fact("Owner's rules", r.owner)}${fact('Your rules for this dog', r.mine)}</dl>
      ${!r.owner && !r.mine ? html`<p class="muted">Nothing written yet.</p>` : ''}
    </section>
    <section class="block">
      <h3>Training plan</h3>
      <dl class="facts">${fact('Program', t.program)}${fact('Started', t.startDate ? fmtDateYear(t.startDate) : '')}${fact('Goals', t.goals)}</dl>
      ${!t.program && !t.goals ? html`<p class="muted">Nothing written yet.</p>` : ''}
    </section>
    <section class="block">
      <h3>Boarding</h3>
      <dl class="facts">${fact('Usual spot', spotName(dog.preferredSpot))}</dl>
      ${stays.length ? html`<ul class="rows plain">${stays.slice(0, 8).map((s) => html`<li class="row"><button class="row-main" data-act="stay-open" data-id="${s.id}">
        <span class="row-title">${fmtDate(s.inDate)} to ${fmtDate(s.outDate)}</span><span class="row-sub">${stayStatusName(s.status)}${s.spotId ? `, ${spotName(s.spotId)}` : ''}</span></button></li>`)}</ul>`
    : html`<p class="muted">No stays yet.</p>`}
      <button class="btn ghost" data-act="stay-open" data-dog="${dog.id}">${icon('plus', 18)} Book a stay</button>
    </section>
    <section class="block">
      <h3>Paperwork</h3>
      <p>${dog.filmPermission ? 'Owner said yes to filming and sharing clips.' : 'No permission to film and share on file yet.'}</p>
      ${(dog.papers || []).length ? html`<div class="papers">${dog.papers.map((p) => html`<button class="paper" data-act="paper-open" data-file="${p.fileId}" data-dog="${dog.id}" style="background-image:url('${p.thumb || ''}')" aria-label="Open ${p.name || 'paperwork'}"></button>`)}</div>` : ''}
      <label class="btn ghost file-btn">${icon('camera', 18)} Add a photo of a record or form
        <input type="file" accept="image/*" data-change="paper-add" data-dog="${dog.id}"></label>
    </section>
    <div class="btn-row">
      <a class="btn grow" href="#/dog-edit/${dog.id}">${icon('edit', 20)} Change ${dog.name}'s details</a>
    </div>`;
}

function trainingTab(dog) {
  const hw = latestHomework(dog.id);
  return html`
    <div class="btn-row wrap">
      <button class="btn" data-act="progress-open" data-dog="${dog.id}">${icon('ladder', 20)} Progress card</button>
      <button class="btn" data-act="homework-open" data-dog="${dog.id}">${icon('edit', 20)} Homework</button>
      <button class="btn" data-act="session-open" data-dog="${dog.id}">${icon('plus', 20)} Session</button>
    </div>
    <p class="hint">Tap what ${dog.name} showed you today. Each change is saved with today's date. Tap a word to see its history.</p>
    ${ladder(dog)}
    <section class="block">
      <h3>Homework sent</h3>
      ${hw.length ? html`<ul class="plain-list">${hw.slice(0, 6).map((h) => html`<li><strong>${fmtDate(h.date)}</strong>: ${homeworkSummary(h)}${h.note ? html`<br><span class="muted">${h.note}</span>` : ''}</li>`)}</ul>`
    : html`<p class="muted">No homework yet.</p>`}
    </section>`;
}

function videosTab(dog) {
  const clips = clipsFor(dog.id);
  const bySkill = commandsSorted().map((c) => ({ c, list: clips.filter((x) => x.commandId === c.id) })).filter((g) => g.list.length);
  const orphan = clips.filter((x) => !byId('commands', x.commandId));
  const total = clips.reduce((n, c) => n + (c.size || 0), 0);
  return html`
    <button class="btn primary wide" data-act="rec-open" data-dog="${dog.id}">${icon('video')} Record a clip</button>
    ${clips.length ? html`<p class="hint">${clips.length} clip${clips.length > 1 ? 's' : ''}, ${fmtSize(total)} on this phone. Oldest first, so you can watch the change.</p>` : html`<p class="empty">No clips yet. Record a rep and it is saved under ${dog.name} and the skill, in date order.</p>`}
    ${bySkill.map((g) => html`<section class="block skill-clips" data-skill="${g.c.word}">
      <h3><span class="cmd-word">${g.c.word}</span> <span class="muted">${g.c.meaning}</span></h3>
      <div class="clips">${g.list.map((x) => clipTile(x))}</div>
      <button class="btn ghost small" data-act="rec-open" data-dog="${dog.id}" data-command="${g.c.id}">${icon('plus', 18)} Another ${g.c.word} clip</button>
    </section>`)}
    ${orphan.length ? html`<section class="block"><h3>Other clips</h3><div class="clips">${orphan.map((x) => clipTile(x))}</div></section>` : ''}`;
}

/** Everything that has happened with this dog, newest first. */
export function storyEvents(dog) {
  const ev = [];
  const id = dog.id;
  const sorted = S.grades.filter((g) => g.dogId === id).sort((a, b) => (a.date === b.date ? (a.at || 0) - (b.at || 0) : a.date < b.date ? -1 : 1));
  const last = {};
  for (const g of sorted) {
    const prev = last[g.commandId];
    last[g.commandId] = g.level;
    ev.push({ date: g.date, at: g.at || 0, kind: 'grade', title: html`<span class="cmd-word sm">${commandWord(g.commandId) || 'A removed command'}</span> ${rungs(g.level)} ${gradeName(g.level)}`, sub: prev !== undefined ? `Was ${gradeName(prev).toLowerCase()}` : 'First grade' });
  }
  for (const s of S.sessions.filter((x) => x.dogId === id)) {
    ev.push({ date: s.date, at: 1, kind: 'session', title: `${sessionTypeName(s.type)}${s.time ? ` at ${fmtTime(s.time)}` : ''}`, sub: [(s.commandIds || []).map(commandWord).filter(Boolean).join(', '), s.notes].filter(Boolean).join('. ') });
  }
  for (const c of S.clips.filter((x) => x.dogId === id)) ev.push({ date: c.date, at: c.at || 2, kind: 'clip', clip: c });
  for (const h of S.homework.filter((x) => x.dogId === id)) ev.push({ date: h.date, at: h.at || 3, kind: 'homework', title: `Homework: ${homeworkSummary(h)}`, sub: h.note });
  for (const s of S.stays.filter((x) => x.dogId === id)) {
    ev.push({ date: s.inDate, at: 0, kind: 'stay', title: s.inDate > todayStr() ? 'Booked to arrive' : 'Arrived for a stay', sub: `Until ${fmtDate(s.outDate)}${s.spotId ? `, ${spotName(s.spotId)}` : ''}` });
    if (s.status === 'pickedup') ev.push({ date: s.outDate, at: 9e15, kind: 'stay', title: 'Went home', sub: '' });
  }
  for (const n of S.daynotes.filter((x) => x.dogId === id)) ev.push({ date: n.date, at: 4, kind: 'note', title: 'Day note', sub: n.text });
  for (const m of S.messages.filter((x) => x.dogId === id)) ev.push({ date: m.date, at: m.at || 5, kind: 'message', title: `Message: ${m.templateName}`, sub: m.via === 'copy' ? 'Copied to send' : m.via === 'email' ? 'Opened as an email' : 'Opened as a text' });
  return ev.sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
}

function storyTab(dog) {
  const ev = storyEvents(dog);
  if (!ev.length) return html`<p class="empty">${dog.name}'s story starts with the first session, grade or clip.</p>`;
  let lastDate = '';
  return html`<ol class="story">${ev.map((e) => {
    const head = e.date !== lastDate ? html`<li class="story-date">${fmtDateYear(e.date)}</li>` : '';
    lastDate = e.date;
    return html`${head}<li class="story-item k-${e.kind}" data-kind="${e.kind}" data-date="${e.date}">
      ${e.kind === 'clip' ? clipTile(e.clip, { showSkill: true }) : html`<p class="story-title">${e.title}</p>${e.sub ? html`<p class="story-sub">${e.sub}</p>` : ''}`}
    </li>`;
  })}</ol>`;
}

route('dog', (id, tab = 'about') => {
  const dog = byId('dogs', id);
  if (!dog) return html`${pageHead('Dogs', { back: '#/dogs' })}<div class="page"><p class="empty">That dog was removed.</p></div>`;
  const o = ownerOf(dog);
  const sub = [dog.breed, ageText(dog), o ? `Owner ${o.name}` : ''].filter(Boolean).join(', ');
  return html`
    <header class="top dog-top">
      <div class="top-row">
        <a class="icon-btn top-back" href="#/dogs" aria-label="Back to dogs">${icon('back', 26)}</a>
        ${dog.photoThumb ? html`<button class="avatar-btn" data-act="photo-open" data-dog="${dog.id}" aria-label="See ${dog.name}'s photo">${avatar(dog, 'lg')}</button>` : avatar(dog, 'lg')}
        <div class="dog-top-text"><h1>${dog.name}${dog.demo ? html` <small class="demo-tag">demo</small>` : ''}</h1><p class="top-sub">${sub}</p></div>
      </div>
      <div class="quick">
        <button data-act="rec-open" data-dog="${dog.id}">${icon('video')}<span>Record</span></button>
        <a href="#/dog/${dog.id}/training">${icon('ladder')}<span>Grade</span></a>
        <button data-act="msg-open" data-dog="${dog.id}">${icon('message')}<span>Message</span></button>
        <button data-act="stay-open" data-dog="${dog.id}">${icon('calendar')}<span>Book</span></button>
      </div>
    </header>
    <div class="page">
      ${badges(dog)}
      <div class="seg" role="tablist">
        ${TABS.map(([k, l]) => html`<a class="${tab === k ? 'on' : ''}" href="#/dog/${dog.id}/${k}" role="tab" aria-selected="${tab === k}">${l}</a>`)}
      </div>
      <div class="tab-body" data-tab="${tab}">
        ${tab === 'training' ? trainingTab(dog) : tab === 'videos' ? videosTab(dog) : tab === 'story' ? storyTab(dog) : aboutTab(dog)}
      </div>
    </div>`;
});

act('med-toggle', async (el) => {
  const key = el.dataset.key;
  const [dogId, date, medId, time] = key.split('|');
  if (el.checked) await save('medlog', { id: key, dogId, date, medId, time, at: Date.now() });
  else await removeRec('medlog', key);
  refresh();
});
act('daynote-open', (el) => {
  const dog = byId('dogs', el.dataset.dog);
  const note = dayNote(dog.id);
  openSheet({
    title: `${dog.name}'s day`,
    body: html`<form class="form" data-submit="daynote-save">
      <input type="hidden" name="dogId" value="${dog.id}">
      ${field(`How did ${dog.name} do today?`, textArea('text', note ? note.text : '', 4, 'placeholder="Ate all of breakfast, played hard, napped after lunch."'), 'This fills in the daily stay update message.')}
      <div class="btn-row">
        <button class="btn primary grow">Save note</button>
        <button type="button" class="btn" data-act="daynote-send">${icon('message', 20)} Save and write the update</button>
      </div>
    </form>`,
  });
});
async function saveDayNote(form) {
  const f = readForm(form);
  const dog = byId('dogs', f.dogId);
  const id = `${f.dogId}|${todayStr()}`;
  if (f.text) await save('daynotes', { id, dogId: f.dogId, date: todayStr(), text: f.text, demo: !!(dog && dog.demo) });
  else if (byId('daynotes', id)) await removeRec('daynotes', id);
  return f.dogId;
}
act('daynote-save', async (form) => { await saveDayNote(form); closeSheet(); toast('Note saved', 'good'); refresh(); });
act('daynote-send', async (el) => {
  const dogId = await saveDayNote(el.closest('form'));
  closeSheet();
  refresh();
  openComposer({ dogId, templateId: 'tpl-daily' });
});
act('photo-open', async (el) => {
  const dog = byId('dogs', el.dataset.dog);
  const url = dog.photoId ? await fileUrl(dog.photoId) : '';
  openSheet({ title: dog.name, body: html`<img class="full-photo" src="${url || dog.photoThumb}" alt="${dog.name}">` });
});

// ---------- pictures ----------
/** Shrink a photo so it does not eat the phone's storage. Returns {blob, thumb}. */
export async function shrinkImage(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That picture could not be opened'));
      i.src = url;
    });
    const draw = (size, square) => {
      const c = document.createElement('canvas');
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (square) {
        const s = Math.min(w, h);
        c.width = size; c.height = size;
        c.getContext('2d').drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size);
      } else {
        const k = Math.min(1, size / Math.max(w, h));
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      }
      return c;
    };
    const big = draw(max, false);
    const blob = await new Promise((resolve) => big.toBlob(resolve, 'image/jpeg', 0.82));
    const thumb = draw(160, true).toDataURL('image/jpeg', 0.75);
    return { blob: blob || file, thumb };
  } finally {
    URL.revokeObjectURL(url);
  }
}

act('paper-add', async (input) => {
  const file = input.files && input.files[0];
  if (!file) return;
  const dog = byId('dogs', input.dataset.dog);
  const { blob, thumb } = await shrinkImage(file, 1800);
  const meta = await fileSave(blob, { kind: 'paper', name: file.name || 'record.jpg', mime: 'image/jpeg' });
  noteFile(meta);
  await save('dogs', { ...dog, papers: [...(dog.papers || []), { fileId: meta.id, name: file.name || 'Record', thumb, date: todayStr() }] });
  toast('Saved to paperwork', 'good');
  refresh();
});
act('paper-open', async (el) => {
  const url = await fileUrl(el.dataset.file);
  openSheet({
    title: 'Paperwork',
    body: html`<div class="stack">${url ? html`<img class="full-photo" src="${url}" alt="Paperwork">` : html`<p class="empty">This picture could not be opened.</p>`}
      <button class="btn danger ghost" data-act="paper-delete" data-file="${el.dataset.file}" data-dog="${el.dataset.dog}">Remove this picture</button></div>`,
  });
});
act('paper-delete', async (el) => {
  const dog = byId('dogs', el.dataset.dog);
  if (!await confirmBox({ title: 'Remove this picture?', ok: 'Remove', danger: true })) return;
  await deleteFile(el.dataset.file);
  await save('dogs', { ...dog, papers: (dog.papers || []).filter((p) => p.fileId !== el.dataset.file) });
  closeSheet();
  refresh();
});

// ---------- the dog form ----------
let photoDraft = null; // {blob, thumb} picked in the form, saved with the dog

function medRow(m = {}) {
  const t = m.times || [];
  return html`<fieldset class="med-row" data-med-id="${m.id || ''}">
    <div class="two">${field('Med', html`<input data-m="name" value="${m.name || ''}" placeholder="Name">`)}${field('Dose', html`<input data-m="dose" value="${m.dose || ''}" placeholder="1 tablet">`)}</div>
    <div class="three">${field('Time', html`<input type="time" data-m="t0" value="${t[0] || ''}">`)}${field('Time', html`<input type="time" data-m="t1" value="${t[1] || ''}">`)}${field('Time', html`<input type="time" data-m="t2" value="${t[2] || ''}">`)}</div>
    <div class="three">${field('Food', html`<select data-m="withFood">${[['', 'Either'], ['with', 'With food'], ['without', 'Without food']].map(([v, l]) => html`<option value="${v}" ${m.withFood === v ? raw('selected') : ''}>${l}</option>`)}</select>`)}
      ${field('Starts', html`<input type="date" data-m="start" value="${m.start || ''}">`)}${field('Ends', html`<input type="date" data-m="end" value="${m.end || ''}">`)}</div>
    <button type="button" class="btn link danger-text" data-act="med-remove">Remove this med</button>
  </fieldset>`;
}
function vacRow(v = {}, fixedName = '') {
  return html`<div class="two vac-row">
    ${fixedName ? html`<div class="field"><span class="field-label">Vaccine</span><input data-v="name" value="${fixedName}" readonly tabindex="-1" class="readonly"></div>`
    : field('Other vaccine', html`<input data-v="name" value="${v.name || ''}" placeholder="Name">`)}
    ${field('Good until', html`<input type="date" data-v="expires" value="${v.expires || ''}" aria-label="${fixedName || 'Other vaccine'} good until">`)}
  </div>`;
}

route('dog-edit', (id) => {
  const isNew = !id || id === 'new';
  const d = isNew ? { behavior: {}, food: {}, rules: {}, training: {}, vaccines: [], meds: [], ownerId: '' } : byId('dogs', id);
  if (!d) return html`${pageHead('Dogs', { back: '#/dogs' })}<div class="page"><p class="empty">That dog was removed.</p></div>`;
  photoDraft = null;
  const b = d.behavior || {};
  const f = d.food || {};
  const r = d.rules || {};
  const t = d.training || {};
  const others = dogsSorted().filter((x) => x.id !== d.id);
  const apart = new Set(b.keepApartFrom || []);
  const vacs = d.vaccines || [];
  const extraVacs = vacs.filter((v) => !STANDARD_VACCINES.includes(v.name));
  const owners = [...S.owners].sort((a, b2) => a.name.localeCompare(b2.name));
  return html`
    ${pageHead(isNew ? 'New dog' : `Change ${d.name}`, { back: isNew ? '#/dogs' : `#/dog/${d.id}` })}
    <form class="page form dog-form" data-submit="dog-save" novalidate>
      <input type="hidden" name="id" value="${isNew ? '' : d.id}">
      <details open><summary>Basics</summary><div class="det">
        <div class="photo-pick">
          <span id="photo-preview">${d.photoThumb ? html`<span class="avatar xl" style="background-image:url('${d.photoThumb}')"></span>` : html`<span class="avatar xl empty-photo">${icon('camera', 30)}</span>`}</span>
          <label class="btn file-btn">${icon('camera', 20)} ${d.photoThumb ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" data-change="dog-photo" id="dog-photo"></label>
        </div>
        ${field('Name', textInput('name', d.name, 'required autocapitalize="words" placeholder="Dog\'s name"'))}
        ${field('Breed', textInput('breed', d.breed, 'autocapitalize="words"'))}
        ${field('Color and markings', textInput('color', d.color))}
        <div class="two">${field('Sex', selectInput('sex', [['', 'Not set'], ['male', 'Male'], ['female', 'Female']], d.sex))}${field('Spayed or neutered', selectInput('fixed', YESNO, d.fixed))}</div>
        <div class="two">${field('Birthday', textInput('birthDate', d.birthDate, 'type="date"'))}${field('Or age, if no birthday', textInput('ageNote', d.ageNote, 'placeholder="About 3 years"'))}</div>
        <div class="two">${field('Weight', textInput('weight', d.weight, 'placeholder="65 lb"'))}${field('Microchip number', textInput('microchip', d.microchip, 'inputmode="numeric"'))}</div>
      </div></details>

      <details open><summary>Owner</summary><div class="det">
        ${field('Owner', selectInput('ownerId', [['', 'No owner yet'], ...owners.map((o) => [o.id, o.demo ? `${o.name} (demo)` : o.name]), ['__new', 'Add a new owner']], d.ownerId || (isNew ? '__new' : ''), 'data-change="owner-pick"'))}
        <div id="new-owner" ${(d.ownerId || !isNew) ? raw('hidden') : ''}>
          ${field("Owner's name", textInput('o_name', '', 'autocapitalize="words" autocomplete="off"'))}
          <div class="two">${field('Phone', textInput('o_phone', '', 'type="tel" autocomplete="off"'))}${field('Email', textInput('o_email', '', 'type="email" autocapitalize="off" autocomplete="off"'))}</div>
          ${field('Likes to be contacted by', selectInput('o_prefer', [['text', 'Text'], ['email', 'Email']], 'text'))}
          <div class="two">${field('Emergency contact', textInput('o_emergencyName', '', 'autocapitalize="words"'))}${field('Their phone', textInput('o_emergencyPhone', '', 'type="tel"'))}</div>
        </div>
        ${field('Who may pick up', textInput('pickupPeople', d.pickupPeople, 'placeholder="Sam or Pat"'))}
      </div></details>

      <details><summary>Health</summary><div class="det">
        <div class="two">${field('Vet clinic', textInput('vetClinic', d.vetClinic))}${field('Vet phone', textInput('vetPhone', d.vetPhone, 'type="tel"'))}</div>
        <div id="vac-rows">
          ${STANDARD_VACCINES.map((n) => vacRow(vacs.find((v) => v.name === n) || {}, n))}
          ${extraVacs.map((v) => vacRow(v))}
          ${vacRow({})}
        </div>
        ${field('Allergies', textInput('allergies', d.allergies))}
        ${field('Medical notes', textArea('medicalNotes', d.medicalNotes, 2))}
      </div></details>

      <details><summary>Meds</summary><div class="det">
        <div id="med-rows">${(d.meds || []).map((m) => medRow(m))}</div>
        <button type="button" class="btn ghost" data-act="med-add">${icon('plus', 18)} Add a med</button>
      </div></details>

      <details><summary>Food</summary><div class="det">
        ${field('Brand', textInput('food_brand', f.brand))}
        <div class="two">${field('Amount per meal', textInput('food_amount', f.amount, 'placeholder="2 cups"'))}${field('Meal times', textInput('food_mealTimes', f.mealTimes, 'placeholder="7 AM and 5 PM"'))}</div>
        ${field('Treats allowed', textInput('food_treats', f.treats))}
        ${field('What the owner brought', textInput('food_ownerBrought', f.ownerBrought, 'placeholder="Food bin, bed, leash"'))}
      </div></details>

      <details><summary>Behavior</summary><div class="det">
        <div class="two">${field('Good with dogs', selectInput('b_goodWithDogs', YESNO, b.goodWithDogs))}${field('Good with people and kids', selectInput('b_goodWithPeople', YESNO, b.goodWithPeople))}</div>
        <div class="three">${field('Crate trained', selectInput('b_crateTrained', YESNO, b.crateTrained))}${field('Escape risk', selectInput('b_escapeRisk', YESNO, b.escapeRisk))}${field('Guards food or toys', selectInput('b_resourceGuarding', YESNO, b.resourceGuarding))}</div>
        ${field('Triggers', textInput('b_triggers', b.triggers, 'placeholder="Skateboards, doorbell"'))}
        ${others.length ? html`<span class="field-label">Keep apart from</span><div class="chips pick">${others.map((x) => html`<label class="chip check"><input type="checkbox" name="b_keepApartFrom" data-multi value="${x.id}" ${apart.has(x.id) ? raw('checked') : ''}><span>${x.name}</span></label>`)}</div>` : ''}
        ${field(others.length ? 'Keep apart from (anyone else)' : 'Keep apart from', textInput('b_keepApartNote', b.keepApartNote, 'placeholder="Other males, small dogs"'))}
        ${field('Quirks', textInput('b_quirks', b.quirks, 'placeholder="Eats socks"'))}
      </div></details>

      <details><summary>House rules</summary><div class="det">
        ${field("Owner's rules", textArea('rules_owner', r.owner, 2, 'placeholder="Furniture, leash, toys"'))}
        ${field('Your rules for this dog', textArea('rules_mine', r.mine, 2))}
      </div></details>

      <details><summary>Training and boarding</summary><div class="det">
        ${field('Program', selectInput('t_program', [['', 'Not set'], ...[...new Set([...(S.settings.programs || []), t.program].filter(Boolean))].map((p) => [p, p])], t.program))}
        ${field('Training started', textInput('t_startDate', t.startDate, 'type="date"'))}
        ${field('Goals', textArea('t_goals', t.goals, 2))}
        ${field('Usual run or crate', selectInput('preferredSpot', [['', 'No usual spot'], ...(S.settings.spots || []).map((sp) => [sp.id, sp.name])], d.preferredSpot))}
        <label class="check-row"><input type="checkbox" name="filmPermission" ${d.filmPermission ? raw('checked') : ''}><span>Owner said yes to filming and sharing clips</span></label>
      </div></details>

      <div class="btn-row sticky-save">
        ${isNew ? '' : html`<button type="button" class="btn danger ghost" data-act="dog-delete" data-id="${d.id}">Delete</button>`}
        <button class="btn primary grow" id="dog-save-btn">Save ${isNew ? 'dog' : d.name}</button>
      </div>
      ${isNew ? '' : html`<p class="hint">Photos of vaccine records and forms are added from ${d.name}'s page, under Paperwork.</p>`}
    </form>`;
});

act('owner-pick', (el) => { $('#new-owner').hidden = el.value !== '__new'; });
act('med-add', () => { $('#med-rows').insertAdjacentHTML('beforeend', String(medRow({}))); });
act('med-remove', (el) => el.closest('.med-row').remove());
act('dog-photo', async (input) => {
  const file = input.files && input.files[0];
  if (!file) return;
  photoDraft = await shrinkImage(file);
  $('#photo-preview').innerHTML = `<span class="avatar xl" style="background-image:url('${photoDraft.thumb}')"></span>`;
});

act('dog-save', async (form) => {
  const f = readForm(form);
  if (!f.name) { toast("Type the dog's name first.", 'bad'); $('[name=name]', form).focus(); return; }
  const old = f.id ? byId('dogs', f.id) : null;
  let ownerId = f.ownerId;
  if (ownerId === '__new') {
    if (f.o_name) {
      const owner = await save('owners', { name: f.o_name, phone: f.o_phone, email: f.o_email, prefer: f.o_prefer || 'text', emergencyName: f.o_emergencyName, emergencyPhone: f.o_emergencyPhone, notes: '' });
      ownerId = owner.id;
    } else ownerId = '';
  }
  const meds = $$('.med-row', form).map((row) => {
    const g = (k) => ($(`[data-m="${k}"]`, row).value || '').trim();
    return { id: row.dataset.medId || `med-${uid()}`, name: g('name'), dose: g('dose'), times: [g('t0'), g('t1'), g('t2')].filter(Boolean).sort(), withFood: g('withFood'), start: g('start'), end: g('end') };
  }).filter((m) => m.name);
  const vaccines = $$('.vac-row', form).map((row) => ({ name: $('[data-v="name"]', row).value.trim(), expires: $('[data-v="expires"]', row).value })).filter((v) => v.name && v.expires);
  const dog = {
    ...(old || {}),
    id: f.id || undefined,
    name: f.name, breed: f.breed, color: f.color, sex: f.sex, fixed: f.fixed, birthDate: f.birthDate, ageNote: f.ageNote, weight: f.weight, microchip: f.microchip,
    ownerId, pickupPeople: f.pickupPeople,
    vetClinic: f.vetClinic, vetPhone: f.vetPhone, vaccines, allergies: f.allergies, medicalNotes: f.medicalNotes,
    meds,
    food: { brand: f.food_brand, amount: f.food_amount, mealTimes: f.food_mealTimes, treats: f.food_treats, ownerBrought: f.food_ownerBrought },
    behavior: {
      goodWithDogs: f.b_goodWithDogs, goodWithPeople: f.b_goodWithPeople, crateTrained: f.b_crateTrained, triggers: f.b_triggers, escapeRisk: f.b_escapeRisk,
      resourceGuarding: f.b_resourceGuarding, keepApartFrom: f.b_keepApartFrom || [], keepApartNote: f.b_keepApartNote, quirks: f.b_quirks,
    },
    rules: { owner: f.rules_owner, mine: f.rules_mine },
    training: { program: f.t_program, startDate: f.t_startDate, goals: f.t_goals },
    preferredSpot: f.preferredSpot, filmPermission: !!f.filmPermission,
    papers: (old && old.papers) || [], photoId: (old && old.photoId) || '', photoThumb: (old && old.photoThumb) || '',
  };
  if (photoDraft) {
    const meta = await fileSave(photoDraft.blob, { kind: 'photo', name: 'photo.jpg', mime: 'image/jpeg' });
    noteFile(meta);
    if (dog.photoId) await deleteFile(dog.photoId);
    dog.photoId = meta.id;
    dog.photoThumb = photoDraft.thumb;
    photoDraft = null;
  }
  const saved = await save('dogs', dog);
  toast(`${saved.name} saved`, 'good');
  go(`#/dog/${saved.id}`);
});

act('dog-delete', async (el) => {
  const dog = byId('dogs', el.dataset.id);
  if (!dog) return;
  if (!await confirmBox({ title: `Delete ${dog.name}?`, text: 'Their stays, sessions, grades, notes and clips go too. This cannot be undone.', ok: `Delete ${dog.name}`, danger: true })) return;
  await deleteDog(dog.id);
  toast(`${dog.name} was removed`);
  go('#/dogs');
});

// ---------- owners ----------
route('owners', () => {
  const owners = [...S.owners].sort((a, b) => a.name.localeCompare(b.name));
  return html`
    ${pageHead('Owners', { back: '#/more', action: html`<button class="icon-btn" data-act="owner-edit" data-id="" aria-label="Add an owner">${icon('plus', 26)}</button>` })}
    <div class="page">
      ${owners.length ? html`<ul class="rows">${owners.map((o) => {
    const dogs = S.dogs.filter((d) => d.ownerId === o.id).map((d) => d.name);
    return html`<li class="row"><button class="row-main" data-act="owner-edit" data-id="${o.id}">
          <span class="row-title">${o.name}${o.demo ? html` <small class="demo-tag">demo</small>` : ''}</span>
          <span class="row-sub">${dogs.length ? dogs.join(', ') : 'No dogs linked'}${o.phone ? `, ${o.phone}` : ''}</span></button>${icon('chevron', 18)}</li>`;
  })}</ul>` : html`<p class="empty">No owners yet. Add one here, or while you add a dog.</p>`}
      <button class="btn ghost wide" data-act="owner-edit" data-id="">${icon('plus', 20)} Add an owner</button>
    </div>`;
});

act('owner-edit', (el) => {
  const o = byId('owners', el.dataset.id) || { id: '', name: '', phone: '', email: '', prefer: 'text', emergencyName: '', emergencyPhone: '', notes: '' };
  const dogs = S.dogs.filter((d) => d.ownerId === o.id);
  const msgs = S.messages.filter((m) => m.ownerId === o.id).sort((a, b) => b.at - a.at).slice(0, 8);
  openSheet({
    title: o.id ? o.name : 'New owner',
    body: html`<form class="form" data-submit="owner-save">
      <input type="hidden" name="id" value="${o.id}">
      ${o.id && (o.phone || o.email) ? html`<div class="btn-row wrap">
        ${o.phone ? html`<a class="btn small" href="tel:${o.phone.replace(/[^\d+]/g, '')}">${icon('phone', 18)} Call</a><a class="btn small" href="${smsHref(o.phone, '')}">${icon('message', 18)} Text</a>` : ''}
        ${o.email ? html`<a class="btn small" href="${mailHref(o.email, '', '')}">${icon('mail', 18)} Email</a>` : ''}</div>` : ''}
      ${field('Name', textInput('name', o.name, 'required autocapitalize="words"'))}
      <div class="two">${field('Phone', textInput('phone', o.phone, 'type="tel"'))}${field('Email', textInput('email', o.email, 'type="email" autocapitalize="off"'))}</div>
      ${field('Likes to be contacted by', selectInput('prefer', [['text', 'Text'], ['email', 'Email']], o.prefer))}
      <div class="two">${field('Emergency contact', textInput('emergencyName', o.emergencyName, 'autocapitalize="words"'))}${field('Their phone', textInput('emergencyPhone', o.emergencyPhone, 'type="tel"'))}</div>
      ${field('Notes', textArea('notes', o.notes, 2))}
      ${o.id ? html`<p class="hint">Dogs: ${dogs.length ? dogs.map((d) => d.name).join(', ') : 'none linked yet. Pick this owner on a dog\'s page.'}</p>` : ''}
      ${msgs.length ? html`<details><summary>Messages sent (${msgs.length})</summary><ul class="plain-list">${msgs.map((m) => html`<li><strong>${fmtDate(m.date)}, ${m.templateName}</strong><br><span class="muted">${m.text}</span></li>`)}</ul></details>` : ''}
      <div class="btn-row">
        ${o.id ? html`<button type="button" class="btn danger ghost" data-act="owner-delete" data-id="${o.id}">Delete</button>` : ''}
        <button class="btn primary grow">Save owner</button>
      </div>
    </form>`,
  });
});
act('owner-save', async (form) => {
  const f = readForm(form);
  if (!f.name) { toast("Type the owner's name."); return; }
  const old = byId('owners', f.id) || {};
  await save('owners', { ...old, ...f, id: f.id || undefined });
  closeSheet();
  toast('Owner saved', 'good');
  refresh();
});
act('owner-delete', async (el) => {
  const o = byId('owners', el.dataset.id);
  const dogs = S.dogs.filter((d) => d.ownerId === o.id);
  if (!await confirmBox({ title: `Delete ${o.name}?`, text: dogs.length ? `${dogs.map((d) => d.name).join(', ')} will have no owner on file. The dogs stay.` : '', ok: 'Delete', danger: true })) return;
  for (const d of dogs) await save('dogs', { ...d, ownerId: '' });
  await removeRec('owners', o.id);
  closeSheet();
  refresh();
});
