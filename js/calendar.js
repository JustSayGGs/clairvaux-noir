// The calendar of boarding stays and training sessions, with the capacity warning.
import {
  html, act, route, refresh, go, pageHead, icon, openSheet, closeSheet, topSheet, toast, confirmBox, field, textInput, selectInput,
  textArea, readForm, $, todayStr, addDays, parseYmd, ymd, fmtDate, fmtDateLong, fmtTime, nowTime, daysBetween,
} from './ui.js';
import {
  S, save, removeRec, byId, dogsSorted, dogName, capacity, staysOn, peakOnDay, overDays, isOver, STAY_STATUS, stayStatusName,
  SESSION_TYPES, sessionTypeName, commandsSorted, commandWord, spotName, setSetting,
} from './store.js';
import { openComposer } from './messages.js';

const cal = { view: 'month', date: todayStr() };

export function capacityLine(date) {
  const n = peakOnDay(date);
  const cap = capacity();
  const over = n > cap;
  return html`<div class="cap ${over ? 'over' : ''}" data-capacity="${over ? 'over' : 'ok'}">
    <div class="cap-bar"><i style="width:${Math.min(100, cap ? (n / cap) * 100 : 0)}%"></i></div>
    <p>${over ? html`${icon('warn', 18)} <strong>Over capacity.</strong> ${n} dogs booked and you have ${cap} spots.`
    : html`<strong>${n} of ${cap}</strong> spots taken`}</p>
  </div>`;
}

export function overWarningText(days) {
  if (!days.length) return '';
  const cap = capacity();
  const first = days[0];
  if (days.length === 1) return `Over capacity on ${fmtDate(first.date)}: ${first.count} dogs and you have ${cap} spots.`;
  return `Over capacity on ${days.length} days, starting ${fmtDate(first.date)}: up to ${Math.max(...days.map((d) => d.count))} dogs and you have ${cap} spots.`;
}

// ---------- stay ----------
export function openStaySheet({ id = '', dogId = '', date = '' } = {}) {
  const dogs = dogsSorted();
  if (!dogs.length) { toast('Add a dog first, then book its stay.'); return; }
  const start = date || todayStr();
  const s = byId('stays', id) || { id: '', dogId: dogId || dogs[0].id, inDate: start, inTime: '09:00', outDate: addDays(start, 1), outTime: '16:00', spotId: '', status: 'booked', notes: '' };
  const pref = (byId('dogs', s.dogId) || {}).preferredSpot || '';
  openSheet({
    title: s.id ? 'Change this stay' : 'Book a stay',
    id: 'stay',
    body: html`<form class="form" data-submit="stay-save" data-change="stay-check" data-input="stay-check">
      <input type="hidden" name="id" value="${s.id}">
      ${field('Dog', selectInput('dogId', dogs.map((d) => [d.id, d.demo ? `${d.name} (demo)` : d.name]), s.dogId))}
      <div class="two">
        ${field('Drop-off day', textInput('inDate', s.inDate, 'type="date" required'))}
        ${field('Time', textInput('inTime', s.inTime, 'type="time"'))}
      </div>
      <div class="two">
        ${field('Pickup day', textInput('outDate', s.outDate, 'type="date" required'))}
        ${field('Time', textInput('outTime', s.outTime, 'type="time"'))}
      </div>
      <div id="stay-warn" class="warn-box" hidden></div>
      ${field('Run or crate', selectInput('spotId', [['', 'Decide later'], ...(S.settings.spots || []).map((sp) => [sp.id, sp.name])], s.spotId || (s.id ? '' : pref)))}
      ${field('Status', selectInput('status', STAY_STATUS, s.status))}
      ${field('Notes', textArea('notes', s.notes, 2))}
      <div class="btn-row">
        ${s.id ? html`<button type="button" class="btn danger ghost" data-act="stay-delete" data-id="${s.id}">Delete</button>` : ''}
        <button class="btn primary grow">${s.id ? 'Save stay' : 'Book stay'}</button>
      </div>
    </form>`,
  });
  checkStayForm();
}
function draftStay(form) {
  const f = readForm(form);
  return { id: f.id || '__new', dogId: f.dogId, inDate: f.inDate, inTime: f.inTime, outDate: f.outDate, outTime: f.outTime, spotId: f.spotId, status: f.status, notes: f.notes };
}
function checkStayForm() {
  const sheet = topSheet();
  const form = sheet && $('form[data-submit="stay-save"]', sheet);
  if (!form) return;
  const d = draftStay(form);
  const box = $('#stay-warn', form);
  let msg = '';
  if (d.inDate && d.outDate && d.outDate < d.inDate) msg = 'Pickup is before drop-off. Check the days.';
  else if (d.inDate && d.outDate) msg = overWarningText(overDays(d));
  box.hidden = !msg;
  box.textContent = msg;
}
act('stay-check', checkStayForm);
act('stay-open', (el) => openStaySheet({ id: el.dataset.id || '', dogId: el.dataset.dog || '', date: el.dataset.date || '' }));

/** Keep the kennel board in step with a stay's status. */
export async function syncBoardForStay(stay) {
  const board = { ...S.settings.board };
  const today = todayStr();
  if (stay.status === 'pickedup') {
    if (board[stay.dogId]) { delete board[stay.dogId]; await setSetting('board', board); }
  } else if (stay.status === 'onsite' && stay.inDate <= today && stay.outDate >= today && !board[stay.dogId] && stay.spotId) {
    const taken = Object.values(board).includes(stay.spotId);
    if (!taken) { board[stay.dogId] = stay.spotId; await setSetting('board', board); }
  }
}

act('stay-save', async (form) => {
  const d = draftStay(form);
  if (!d.inDate || !d.outDate) { toast('Pick the drop-off and pickup days.'); return; }
  if (d.outDate < d.inDate || (d.outDate === d.inDate && d.outTime && d.inTime && d.outTime < d.inTime)) { toast('Pickup is before drop-off. Check the days.', 'bad'); return; }
  const isNew = d.id === '__new';
  const dog = byId('dogs', d.dogId);
  const old = isNew ? {} : byId('stays', d.id) || {};
  const stay = await save('stays', { ...old, ...d, id: isNew ? undefined : d.id, demo: !!(dog && dog.demo) });
  await syncBoardForStay(stay);
  const over = overDays(stay);
  closeSheet();
  refresh();
  if (isNew || over.length) {
    openSheet({
      title: isNew ? 'Stay booked' : 'Stay saved',
      body: html`<div class="stack">
        <p class="lede"><strong>${dogName(stay.dogId)}</strong>, ${fmtDate(stay.inDate)} ${fmtTime(stay.inTime)} to ${fmtDate(stay.outDate)} ${fmtTime(stay.outTime)}.</p>
        ${over.length ? html`<div class="warn-box" id="booked-warn">${icon('warn', 18)} ${overWarningText(over)}</div>` : ''}
        <div class="btn-row">
          <button class="btn ghost" data-act="sheet-close">Done</button>
          <button class="btn primary grow" data-act="stay-confirm-msg" data-dog="${stay.dogId}">${icon('message', 20)} Write the booking message</button>
        </div>
      </div>`,
    });
  } else toast('Stay saved', 'good');
});
act('stay-confirm-msg', (el) => { closeSheet(); openComposer({ dogId: el.dataset.dog, templateId: 'tpl-booked' }); });
act('stay-delete', async (el) => {
  if (!await confirmBox({ title: 'Delete this stay?', ok: 'Delete', danger: true })) return;
  const stay = byId('stays', el.dataset.id);
  await removeRec('stays', el.dataset.id);
  if (stay && !staysOn(todayStr()).some((s) => s.dogId === stay.dogId)) {
    const board = { ...S.settings.board };
    delete board[stay.dogId];
    await setSetting('board', board);
  }
  closeSheet();
  refresh();
});
act('stay-status', async (el) => {
  const stay = byId('stays', el.dataset.id);
  if (!stay) return;
  const next = { ...stay, status: el.dataset.status };
  if (el.dataset.status === 'onsite' && !stay.arrivedAt) next.arrivedAt = `${todayStr()} ${nowTime()}`;
  if (el.dataset.status === 'pickedup') next.leftAt = `${todayStr()} ${nowTime()}`;
  await save('stays', next);
  await syncBoardForStay(next);
  toast(`${dogName(stay.dogId)}: ${stayStatusName(next.status).toLowerCase()}`, 'good');
  refresh();
});

// ---------- session ----------
export function openSessionSheet({ id = '', dogId = '', date = '' } = {}) {
  const dogs = dogsSorted();
  if (!dogs.length) { toast('Add a dog first, then book its session.'); return; }
  const s = byId('sessions', id) || { id: '', dogId: dogId || dogs[0].id, date: date || todayStr(), time: '10:00', mins: 30, type: 'private', commandIds: [], notes: '' };
  const picked = new Set(s.commandIds || []);
  openSheet({
    title: s.id ? 'Change this session' : 'Book a training session',
    id: 'session',
    body: html`<form class="form" data-submit="session-save">
      <input type="hidden" name="id" value="${s.id}">
      ${field('Dog', selectInput('dogId', dogs.map((d) => [d.id, d.demo ? `${d.name} (demo)` : d.name]), s.dogId))}
      <div class="two">
        ${field('Day', textInput('date', s.date, 'type="date" required'))}
        ${field('Time', textInput('time', s.time, 'type="time"'))}
      </div>
      <div class="two">
        ${field('Kind', selectInput('type', SESSION_TYPES, s.type))}
        ${field('Minutes', textInput('mins', s.mins, 'type="number" inputmode="numeric" min="5" step="5"'))}
      </div>
      <span class="field-label">Commands worked</span>
      <div class="chips pick">
        ${commandsSorted().map((c) => html`<label class="chip check"><input type="checkbox" name="commandIds" data-multi value="${c.id}" ${picked.has(c.id) ? html`checked` : ''}><span>${c.word}</span></label>`)}
      </div>
      ${field('Notes', textArea('notes', s.notes, 3, 'placeholder="What went well, what to fix"'))}
      <div class="btn-row">
        ${s.id ? html`<button type="button" class="btn danger ghost" data-act="session-delete" data-id="${s.id}">Delete</button>` : ''}
        <button class="btn primary grow">${s.id ? 'Save session' : 'Book session'}</button>
      </div>
    </form>`,
  });
}
act('session-open', (el) => openSessionSheet({ id: el.dataset.id || '', dogId: el.dataset.dog || '', date: el.dataset.date || '' }));
act('session-save', async (form) => {
  const f = readForm(form);
  if (!f.date) { toast('Pick the day.'); return; }
  const dog = byId('dogs', f.dogId);
  const old = byId('sessions', f.id) || {};
  const s = await save('sessions', { ...old, id: f.id || undefined, dogId: f.dogId, date: f.date, time: f.time, mins: Number(f.mins) || 30, type: f.type, commandIds: f.commandIds || [], notes: f.notes, demo: !!(dog && dog.demo) });
  closeSheet();
  refresh();
  if (!f.id) {
    openSheet({
      title: 'Session booked',
      body: html`<div class="stack">
        <p class="lede"><strong>${dogName(s.dogId)}</strong>, ${sessionTypeName(s.type).toLowerCase()}, ${fmtDate(s.date)} at ${fmtTime(s.time)}.</p>
        <div class="btn-row">
          <button class="btn ghost" data-act="sheet-close">Done</button>
          <a class="btn primary grow" href="#/dog/${s.dogId}/training" data-act="sheet-close">${icon('ladder', 20)} Grade ${dogName(s.dogId)} now</a>
        </div>
      </div>`,
    });
  } else toast('Session saved', 'good');
});
act('session-delete', async (el) => {
  if (!await confirmBox({ title: 'Delete this session?', ok: 'Delete', danger: true })) return;
  await removeRec('sessions', el.dataset.id);
  closeSheet();
  refresh();
});

export function sessionsOn(date) {
  return S.sessions.filter((s) => s.date === date).sort((a, b) => ((a.time || '') < (b.time || '') ? -1 : 1));
}
export function stayRow(s, date) {
  const what = s.inDate === date ? `Arrives ${fmtTime(s.inTime)}` : s.outDate === date ? `Goes home ${fmtTime(s.outTime)}` : `Here until ${fmtDate(s.outDate)}`;
  return html`<li class="row"><button class="row-main" data-act="stay-open" data-id="${s.id}">
    <span class="row-title">${dogName(s.dogId)}</span>
    <span class="row-sub">${what}${s.spotId ? `, ${spotName(s.spotId)}` : ''}, ${stayStatusName(s.status).toLowerCase()}</span>
  </button>${icon('chevron', 18)}</li>`;
}
export function sessionRow(s) {
  return html`<li class="row"><button class="row-main" data-act="session-open" data-id="${s.id}">
    <span class="row-title">${fmtTime(s.time)} ${dogName(s.dogId)}</span>
    <span class="row-sub">${sessionTypeName(s.type)}${(s.commandIds || []).length ? `, ${s.commandIds.map(commandWord).filter(Boolean).join(', ')}` : ''}</span>
  </button>${icon('chevron', 18)}</li>`;
}

// ---------- the calendar screen ----------
function weekStart(date) {
  const d = parseYmd(date);
  d.setDate(d.getDate() - d.getDay());
  return ymd(d);
}
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DOW_LONG = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function monthView() {
  const first = parseYmd(cal.date);
  first.setDate(1);
  const month = first.getMonth();
  let ws = weekStart(ymd(first));
  const today = todayStr();
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const days = [...Array(7)].map((_, i) => addDays(ws, i));
    if (w > 3 && parseYmd(days[0]).getMonth() !== month) break;
    weeks.push(days);
    ws = addDays(ws, 7);
  }
  return html`<div class="month">
    <div class="dow">${DOW.map((d) => html`<span>${d}</span>`)}</div>
    ${weeks.map((days) => {
    const wStart = days[0];
    const wEnd = days[6];
    const stays = S.stays.filter((s) => s.inDate <= wEnd && s.outDate >= wStart && s.status !== 'requested')
      .sort((a, b) => (a.inDate < b.inDate ? -1 : a.inDate > b.inDate ? 1 : 0));
    const lanes = [];
    const bars = [];
    for (const s of stays) {
      const c0 = Math.max(0, daysBetween(wStart, s.inDate));
      const c1 = Math.min(6, daysBetween(wStart, s.outDate));
      let lane = lanes.findIndex((end) => end < c0);
      if (lane < 0) { lane = lanes.length; lanes.push(-1); }
      lanes[lane] = c1;
      bars.push({ s, c0, c1, lane });
    }
    const shown = bars.filter((b) => b.lane < 3);
    const laneRows = Math.min(3, lanes.length);
    return html`<div class="week" style="grid-template-rows:30px ${laneRows ? `repeat(${laneRows}, var(--lane-h)) ` : ''}14px">
        ${days.map((d, i) => {
    const out = parseYmd(d).getMonth() !== month;
    const hidden = bars.filter((b) => b.lane >= 3 && b.c0 <= i && b.c1 >= i).length;
    const nSess = S.sessions.filter((x) => x.date === d).length;
    return html`<button class="day ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${isOver(d) ? 'over' : ''}" style="grid-column:${i + 1}" data-act="cal-day" data-date="${d}" aria-label="${fmtDateLong(d)}${isOver(d) ? ', over capacity' : ''}">
            <span class="day-n">${parseYmd(d).getDate()}</span>
            <span class="day-foot">${hidden ? html`<em>+${hidden}</em>` : ''}${nSess ? html`<i class="sess-dot" title="${nSess} sessions"></i>` : ''}</span>
          </button>`;
  })}
        ${shown.map((b) => html`<span class="bar st-${b.s.status} ${b.s.inDate < wStart ? 'from-before' : ''} ${b.s.outDate > wEnd ? 'runs-on' : ''}" style="grid-column:${b.c0 + 1} / ${b.c1 + 2};grid-row:${b.lane + 2}">${dogName(b.s.dogId)}</span>`)}
      </div>`;
  })}
    <p class="legend"><span class="bar demo-bar">Stay</span><i class="sess-dot"></i> training session <span class="over-key"></span> over capacity</p>
  </div>`;
}

function weekView() {
  const ws = weekStart(cal.date);
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const we = days[6];
  const today = todayStr();
  const stays = S.stays.filter((s) => s.inDate <= we && s.outDate >= ws).sort((a, b) => (a.inDate < b.inDate ? -1 : 1));
  const cap = capacity();
  return html`<div class="weekview">
    <div class="wk-grid wk-head">
      ${days.map((d, i) => {
    const n = peakOnDay(d);
    return html`<button class="wk-day ${d === today ? 'today' : ''} ${n > cap ? 'over' : ''}" data-act="cal-day" data-date="${d}">
          <span>${DOW_LONG[i]}</span><strong>${parseYmd(d).getDate()}</strong><em>${n}/${cap}</em></button>`;
  })}
    </div>
    ${stays.length ? stays.map((s) => {
    const c0 = Math.max(0, daysBetween(ws, s.inDate));
    const c1 = Math.min(6, daysBetween(ws, s.outDate));
    return html`<div class="wk-grid wk-row"><button class="bar st-${s.status}" style="grid-column:${c0 + 1} / ${c1 + 2}" data-act="stay-open" data-id="${s.id}">${dogName(s.dogId)}</button></div>`;
  }) : html`<p class="empty">No stays this week.</p>`}
    <h3 class="group-title">Training sessions this week</h3>
    ${days.some((d) => sessionsOn(d).length) ? days.filter((d) => sessionsOn(d).length).map((d) => html`
      <p class="day-label">${fmtDateLong(d)}</p>
      <ul class="rows">${sessionsOn(d).map(sessionRow)}</ul>`) : html`<p class="empty">No sessions this week.</p>`}
  </div>`;
}

function dayView() {
  const d = cal.date;
  const stays = staysOn(d).sort((a, b) => dogName(a.dogId).localeCompare(dogName(b.dogId)));
  const sess = sessionsOn(d);
  return html`<div class="dayview">
    ${capacityLine(d)}
    <h3 class="group-title">Dogs staying</h3>
    ${stays.length ? html`<ul class="rows">${stays.map((s) => stayRow(s, d))}</ul>` : html`<p class="empty">No one is booked to stay.</p>`}
    <h3 class="group-title">Training sessions</h3>
    ${sess.length ? html`<ul class="rows">${sess.map(sessionRow)}</ul>` : html`<p class="empty">No sessions booked.</p>`}
    <div class="btn-row">
      <button class="btn" data-act="stay-open" data-date="${d}">${icon('plus', 20)} Stay</button>
      <button class="btn" data-act="session-open" data-date="${d}">${icon('plus', 20)} Session</button>
    </div>
  </div>`;
}

function calTitle() {
  const d = parseYmd(cal.date);
  if (cal.view === 'month') return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  if (cal.view === 'week') {
    const ws = weekStart(cal.date);
    return `${parseYmd(ws).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to ${parseYmd(addDays(ws, 6)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  }
  return fmtDateLong(cal.date);
}

route('calendar', () => html`
  ${pageHead('Calendar', { action: html`<button class="icon-btn" data-act="cal-add" aria-label="Add a stay or session">${icon('plus', 26)}</button>` })}
  <div class="page">
    <div class="seg" role="tablist">
      ${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([v, l]) => html`<button class="${cal.view === v ? 'on' : ''}" data-act="cal-view" data-view="${v}" role="tab" aria-selected="${cal.view === v}">${l}</button>`)}
    </div>
    <div class="cal-nav">
      <button class="icon-btn" data-act="cal-step" data-step="-1" aria-label="Earlier">${icon('back')}</button>
      <button class="cal-title" data-act="cal-today">${calTitle()}</button>
      <button class="icon-btn" data-act="cal-step" data-step="1" aria-label="Later">${icon('chevron')}</button>
    </div>
    ${cal.view === 'month' ? monthView() : cal.view === 'week' ? weekView() : dayView()}
  </div>`);

act('cal-view', (el) => { cal.view = el.dataset.view; refresh(); });
act('cal-day', (el) => { cal.date = el.dataset.date; cal.view = 'day'; refresh(); window.scrollTo(0, 0); });
act('cal-today', () => { cal.date = todayStr(); refresh(); });
act('cal-step', (el) => {
  const n = Number(el.dataset.step);
  if (cal.view === 'day') cal.date = addDays(cal.date, n);
  else if (cal.view === 'week') cal.date = addDays(cal.date, 7 * n);
  else { const d = parseYmd(cal.date); d.setDate(1); d.setMonth(d.getMonth() + n); cal.date = ymd(d); }
  refresh();
});
act('cal-add', () => {
  openSheet({
    title: 'Add to the calendar',
    body: html`<div class="stack">
      <button class="btn big" data-act="cal-add-go" data-kind="stay">${icon('home')} A boarding stay</button>
      <button class="btn big" data-act="cal-add-go" data-kind="session">${icon('ladder')} A training session</button>
    </div>`,
  });
});
act('cal-add-go', (el) => {
  closeSheet();
  const date = cal.view === 'day' ? cal.date : todayStr();
  if (el.dataset.kind === 'stay') openStaySheet({ date }); else openSessionSheet({ date });
});
export function showCalendarDay(date) { cal.date = date; cal.view = 'day'; go('#/calendar'); }
