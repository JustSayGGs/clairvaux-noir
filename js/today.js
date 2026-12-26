// The Today screen: who arrives, who leaves, who is here, sessions and meds due.
import { html, act, route, refresh, pageHead, icon, todayStr, fmtDateLong, fmtTime, daysBetween, toast } from './ui.js';
import { S, byId, staysOn, dogsOnSite, medsDue, dogName, spotName, stayToday, dayNote, hasDemo, removeDemo, vaccineFlags, capacity } from './store.js';
import { capacityLine, sessionsOn, sessionRow } from './calendar.js';
import { avatar } from './board.js';
import { dbInfo } from './db.js';

function backupNudge() {
  if (!S.dogs.some((d) => !d.demo)) return '';
  const last = S.settings.lastBackupAt;
  const days = last ? daysBetween(last.slice(0, 10), todayStr()) : null;
  if (days !== null && days < 7) return '';
  return html`<a class="nudge" href="#/backup">${icon('save', 20)}<span><strong>${last ? `Last backup was ${days} days ago.` : 'No backup yet.'}</strong> Save one so nothing is lost if this phone is.</span></a>`;
}

function dogLine(dog, extra) {
  return html`<a class="row-main with-avatar" href="#/dog/${dog.id}">${avatar(dog, 'md')}<span><span class="row-title">${dog.name}${dog.demo ? html` <small class="demo-tag">demo</small>` : ''}</span><span class="row-sub">${extra}</span></span></a>`;
}

route('today', () => {
  const today = todayStr();
  const stays = staysOn(today).filter((s) => s.status !== 'requested');
  const arriving = stays.filter((s) => s.inDate === today && s.status === 'booked');
  const leaving = stays.filter((s) => s.outDate === today && s.status !== 'pickedup');
  const here = dogsOnSite(today);
  const sessions = sessionsOn(today);
  const meds = [];
  for (const d of here) for (const m of medsDue(d, today)) meds.push({ d, ...m });
  meds.sort((a, b) => ((a.time || '') < (b.time || '') ? -1 : 1));
  const medsLeft = meds.filter((m) => !m.given).length;
  const vac = [];
  for (const d of here) for (const v of vaccineFlags(d, today)) vac.push({ d, v });
  const who = S.settings.trainerName ? `, ${S.settings.trainerName}` : '';
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return html`
    ${pageHead('Today', { sub: `${hello}${who}. ${fmtDateLong(today)}.`, logo: true })}
    <div class="page today">
      ${dbInfo.mode === 'memory' ? html`<div class="warn-box" id="memory-banner">${icon('warn', 18)} <strong>Preview mode, nothing is saved.</strong> This window cannot store data. Open the app from its own link to keep your records.</div>` : ''}
      ${hasDemo() ? html`<div class="demo-box" id="demo-banner">
        <p><strong>Bruno is a demo dog</strong> with a made-up owner, so you can look around. Nothing here is a real client.</p>
        <button class="btn small" data-act="demo-remove">Remove the demo</button>
      </div>` : ''}
      ${navigator.standalone === false && !window.KADIE_PREVIEW ? html`<div class="nudge install" id="install-nudge">${icon('home', 20)}<span><strong>Put this on your Home Screen.</strong> Tap the Share button, then Add to Home Screen. Open it from the new icon and use it there. Anything typed in this Safari tab does not carry over to the app.</span></div>` : ''}
      ${backupNudge()}
      ${capacityLine(today)}

      <section class="block">
        <h2>Arriving <span class="count">${arriving.length}</span></h2>
        ${arriving.length ? html`<ul class="rows">${arriving.map((s) => html`<li class="row">${dogLine(byId('dogs', s.dogId) || { id: s.dogId, name: dogName(s.dogId) }, `${fmtTime(s.inTime) || 'Today'}${s.spotId ? `, ${spotName(s.spotId)}` : ''}`)}
          <button class="btn small" data-act="stay-status" data-id="${s.id}" data-status="onsite">Arrived</button></li>`)}</ul>` : html`<p class="empty">No one is due in today.</p>`}
      </section>

      <section class="block">
        <h2>Going home <span class="count">${leaving.length}</span></h2>
        ${leaving.length ? html`<ul class="rows">${leaving.map((s) => html`<li class="row">${dogLine(byId('dogs', s.dogId) || { id: s.dogId, name: dogName(s.dogId) }, `Pickup ${fmtTime(s.outTime) || 'today'}`)}
          <span class="row-btns"><button class="btn small ghost" data-act="msg-open" data-dog="${s.dogId}" data-template="tpl-pickup" aria-label="Write the ready for pickup message">${icon('message', 18)}</button>
          <button class="btn small" data-act="stay-status" data-id="${s.id}" data-status="pickedup">Went home</button></span></li>`)}</ul>` : html`<p class="empty">No pickups today.</p>`}
      </section>

      <section class="block">
        <h2>Here now <span class="count">${here.length}</span></h2>
        ${here.length ? html`<ul class="rows">${here.map((d) => {
    const st = stayToday(d.id, today);
    const note = dayNote(d.id, today);
    const where = S.settings.board[d.id];
    return html`<li class="row">${dogLine(d, `${where ? spotName(where) : 'Not placed on the board yet'}${st ? `, until ${fmtDateLong(st.outDate).split(',')[0]}` : ''}`)}
            <button class="btn small ghost" data-act="daynote-open" data-dog="${d.id}" aria-label="${note ? 'Change' : 'Add'} today's note for ${d.name}">${icon(note ? 'check' : 'edit', 18)} Note</button></li>`;
  })}</ul>` : html`<p class="empty">No dogs are staying today.</p>`}
        <div class="btn-row"><a class="btn ghost" href="#/board">${icon('board', 20)} Kennel board</a><button class="btn ghost" data-act="stay-open">${icon('plus', 20)} Book a stay</button></div>
      </section>

      <section class="block">
        <h2>Training <span class="count">${sessions.length}</span></h2>
        ${sessions.length ? html`<ul class="rows">${sessions.map(sessionRow)}</ul>` : html`<p class="empty">No sessions booked today.</p>`}
        <div class="btn-row"><button class="btn ghost" data-act="session-open">${icon('plus', 20)} Book a session</button></div>
      </section>

      <section class="block">
        <h2>Meds due <span class="count ${medsLeft ? 'hot' : ''}">${medsLeft}</span></h2>
        ${meds.length ? html`<ul class="checks">${meds.map((m) => html`<li><label class="check-row"><input type="checkbox" data-act="med-toggle" data-key="${m.key}" ${m.given ? html`checked` : ''}>
          <span><strong>${m.d.name}</strong>: ${m.med.name}${m.med.dose ? `, ${m.med.dose}` : ''}${m.time ? ` at ${fmtTime(m.time)}` : ''}${m.med.withFood === 'with' ? ', with food' : m.med.withFood === 'without' ? ', without food' : ''}</span></label></li>`)}</ul>`
    : html`<p class="empty">No meds to give today.</p>`}
      </section>

      ${vac.length ? html`<section class="block">
        <h2>Vaccines to chase</h2>
        <ul class="rows">${vac.map(({ d, v }) => html`<li class="row"><span class="row-main static"><span class="row-title">${d.name}: ${v.name}</span><span class="row-sub">${v.state === 'expired' ? 'Expired' : 'Expires'} ${fmtDateLong(v.expires)}</span></span>
          <button class="btn small ghost" data-act="msg-open" data-dog="${d.id}" data-template="tpl-vaccine">${icon('message', 18)} Remind</button></li>`)}</ul>
      </section>` : ''}
      <p class="fine">${capacity()} spots. ${S.dogs.length} dog${S.dogs.length === 1 ? '' : 's'} on file.</p>
    </div>`;
});

act('demo-remove', async () => {
  await removeDemo();
  toast('The demo dog and owner are gone', 'good');
  refresh();
});
