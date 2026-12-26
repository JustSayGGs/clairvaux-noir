// Her command library, grading each dog on each command, the progress card and weekly homework.
import {
  html, act, route, refresh, go, pageHead, icon, openSheet, closeSheet, toast, confirmBox, field, textInput, selectInput,
  textArea, readForm, todayStr, fmtDate, fmtDateYear, copyText, shareOrDownload, listWords,
} from './ui.js';
import {
  S, save, removeRec, byId, commandsByProgram, commandsSorted, currentGrade, gradeHistory, gradeName, setSetting, deleteFile,
} from './store.js';
import { openComposer } from './messages.js';

// ---------- the four-step grade control ----------
export function rungs(level, { size = '' } = {}) {
  return html`<span class="rungs ${size}" aria-hidden="true">${[1, 2, 3].map((n) => html`<i class="${level >= n ? 'on' : ''}"></i>`)}</span>`;
}

export function ladder(dog) {
  const groups = commandsByProgram();
  if (!groups.length) return html`<p class="empty">No commands yet. Add yours under More, Commands.</p>`;
  return html`${groups.map((g) => html`
    <h3 class="group-title">${g.name}</h3>
    <ul class="ladder">
      ${g.commands.map((c) => {
    const cur = currentGrade(dog.id, c.id);
    const level = cur ? cur.level : 0;
    return html`<li class="ladder-row" data-command="${c.word}">
          <button class="ladder-word" data-act="grade-history" data-dog="${dog.id}" data-command="${c.id}">
            <span class="cmd-word">${c.word}</span>
            <span class="cmd-meaning">${c.meaning}</span>
          </button>
          <div class="grade-pick" role="group" aria-label="Grade for ${c.word}">
            ${[0, 1, 2, 3].map((n) => html`<button class="grade-btn ${level === n ? 'on' : ''} g${n}" data-act="grade-set" data-dog="${dog.id}" data-command="${c.id}" data-level="${n}" aria-pressed="${level === n}">${gradeName(n)}</button>`)}
          </div>
          <p class="ladder-since">${cur ? html`${rungs(level)} ${gradeName(level)} since ${fmtDate(cur.date)}` : 'Not graded yet'}</p>
        </li>`;
  })}
    </ul>`)}`;
}

act('grade-set', async (el) => {
  const { dog: dogId, command: commandId } = el.dataset;
  const level = Number(el.dataset.level);
  const cur = currentGrade(dogId, commandId);
  if (cur && cur.level === level) { toast(`Already ${gradeName(level).toLowerCase()}`); return; }
  if (!cur && level === 0) return;
  const today = todayStr();
  const dog = byId('dogs', dogId);
  // one grade a day per command: a second tap the same day corrects the first
  const sameDay = cur && cur.date === today ? cur : null;
  await save('grades', { ...(sameDay || {}), dogId, commandId, level, date: today, at: Date.now(), note: sameDay ? sameDay.note || '' : '', demo: !!(dog && dog.demo) });
  const cmd = byId('commands', commandId);
  toast(`${cmd ? cmd.word : 'Command'}: ${gradeName(level).toLowerCase()}`, 'good');
  refresh();
});

act('grade-history', (el) => {
  const { dog: dogId, command: commandId } = el.dataset;
  const cmd = byId('commands', commandId);
  const dog = byId('dogs', dogId);
  const hist = gradeHistory(dogId, commandId).slice().reverse();
  openSheet({
    title: `${dog.name}, ${cmd.word}`,
    body: html`<div class="stack">
      <p class="lede">${cmd.meaning}</p>
      ${hist.length ? html`<ul class="rows plain">${hist.map((g) => html`<li class="row"><span class="row-main static">
        <span class="row-title">${rungs(g.level)} ${gradeName(g.level)}</span><span class="row-sub">${fmtDateYear(g.date)}</span></span>
        <button class="icon-btn" data-act="grade-delete" data-id="${g.id}" aria-label="Remove this grade">${icon('trash', 20)}</button></li>`)}</ul>`
    : html`<p class="empty">No grades yet. Tap a grade on the ladder after a session.</p>`}
      <a class="btn ghost wide" href="#/command/${cmd.id}" data-act="sheet-close">Open ${cmd.word} in your library</a>
    </div>`,
  });
});
act('grade-delete', async (el) => {
  await removeRec('grades', el.dataset.id);
  closeSheet();
  toast('Grade removed');
  refresh();
});

// ---------- progress card ----------
export function progressLines(dog) {
  return commandsSorted().map((c) => ({ c, g: currentGrade(dog.id, c.id) })).filter((x) => x.g && x.g.level > 0);
}
export function progressText(dog) {
  const lines = progressLines(dog);
  const head = `${dog.name}'s progress, ${fmtDateYear(todayStr())}`;
  if (!lines.length) return `${head}\nNothing graded yet.`;
  return `${head}\n${lines.map((x) => `${x.c.word} (${x.c.meaning}): ${gradeName(x.g.level)}`).join('\n')}`;
}

act('progress-open', (el) => {
  const dog = byId('dogs', el.dataset.dog);
  const lines = progressLines(dog);
  openSheet({
    title: 'Progress card',
    body: html`<div class="stack">
      <div class="pcard" id="pcard">
        <div class="pcard-head"><span class="pcard-name">${dog.name}</span><span class="pcard-date">${fmtDateYear(todayStr())}</span></div>
        ${lines.length ? html`<ul>${lines.map((x) => html`<li><span class="cmd-word">${x.c.word}</span><span class="pcard-meaning">${x.c.meaning}</span>
          <span class="pcard-grade">${rungs(x.g.level, { size: 'lg' })}<em>${gradeName(x.g.level)}</em></span></li>`)}</ul>`
    : html`<p class="empty">Nothing graded yet. Grade a command first.</p>`}
        <div class="pcard-foot">${S.settings.businessName || S.settings.trainerName || ''}</div>
      </div>
      <div class="btn-row">
        <button class="btn primary" data-act="progress-copy" data-dog="${dog.id}">${icon('copy', 20)} Copy as text</button>
        <button class="btn" data-act="progress-picture" data-dog="${dog.id}">${icon('share', 20)} Send as a picture</button>
      </div>
      <button class="btn ghost wide" data-act="progress-message" data-dog="${dog.id}">${icon('message', 20)} Put it in a message to the owner</button>
    </div>`,
  });
});
act('progress-copy', async (el) => {
  const ok = await copyText(progressText(byId('dogs', el.dataset.dog)));
  toast(ok ? 'Progress card copied' : 'Could not copy', ok ? 'good' : 'bad');
});
act('progress-message', (el) => {
  closeSheet();
  openComposer({ dogId: el.dataset.dog, templateId: 'tpl-progress' });
});
act('progress-picture', async (el) => {
  const dog = byId('dogs', el.dataset.dog);
  const blob = await drawProgressCard(dog);
  const result = await shareOrDownload(blob, `${dog.name.replace(/[^\w-]+/g, '-')}-progress-${todayStr()}.png`, 'image/png');
  if (result === 'downloaded') toast('Picture saved to your downloads', 'good');
});

/** Draw the progress card as a picture she can text. */
export async function drawProgressCard(dog) {
  const lines = progressLines(dog);
  const W = 1080;
  const rowH = 132;
  const H = 300 + Math.max(1, lines.length) * rowH + 130;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* draw with what is there */ }
  x.fillStyle = '#EDF0EF'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#222425'; x.fillRect(0, 0, W, 250);
  x.fillStyle = '#A1ADA9'; x.fillRect(0, 250, W, 10);
  x.fillStyle = '#FFFFFF'; x.textBaseline = 'alphabetic';
  x.font = '120px Anton, "Arial Narrow", sans-serif';
  x.fillText(dog.name, 70, 165, W - 140);
  x.font = '40px "Fira Sans", system-ui, sans-serif';
  x.fillStyle = '#C9D2CE';
  x.fillText(`Progress card, ${fmtDateYear(todayStr())}`, 72, 222);
  let y = 300;
  if (!lines.length) {
    x.fillStyle = '#505856'; x.font = '44px "Fira Sans", system-ui, sans-serif';
    x.fillText('Nothing graded yet.', 70, y + 70);
  }
  for (const { c: cmd, g } of lines) {
    x.fillStyle = '#18191A'; x.font = '74px Anton, "Arial Narrow", sans-serif';
    x.fillText(cmd.word, 70, y + 74, 420);
    x.fillStyle = '#505856'; x.font = '34px "Fira Sans", system-ui, sans-serif';
    x.fillText(cmd.meaning, 72, y + 116, 440);
    for (let i = 0; i < 3; i++) {
      x.fillStyle = g.level > i ? '#222425' : '#D2D9D6';
      x.fillRect(560 + i * 74, y + 34, 62, 26);
    }
    x.fillStyle = '#18191A'; x.font = '500 38px "Fira Sans", system-ui, sans-serif';
    x.fillText(gradeName(g.level), 800, y + 60, 230);
    x.fillStyle = '#D2D9D6'; x.fillRect(70, y + rowH - 4, W - 140, 2);
    y += rowH;
  }
  x.fillStyle = '#505856'; x.font = '36px "Fira Sans", system-ui, sans-serif';
  x.fillText(S.settings.businessName || S.settings.trainerName || '', 70, H - 56, W - 140);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture'))), 'image/png'));
}

// ---------- homework ----------
export function latestHomework(dogId) {
  return S.homework.filter((h) => h.dogId === dogId).sort((a, b) => (a.date === b.date ? (b.at || 0) - (a.at || 0) : a.date < b.date ? 1 : -1));
}
act('homework-open', (el) => {
  const dog = byId('dogs', el.dataset.dog);
  const last = latestHomework(dog.id)[0];
  const picked = new Set(last && last.date === todayStr() ? last.commandIds : []);
  openSheet({
    title: `Homework for ${dog.name}`,
    body: html`<form class="form" data-submit="homework-save">
      <input type="hidden" name="dogId" value="${dog.id}">
      <input type="hidden" name="id" value="${last && last.date === todayStr() ? last.id : ''}">
      <p class="lede">Pick what the owner should practice this week.</p>
      <div class="chips pick">
        ${commandsSorted().map((c) => html`<label class="chip check"><input type="checkbox" name="commandIds" data-multi value="${c.id}" ${picked.has(c.id) ? html`checked` : ''}><span>${c.word}</span></label>`)}
      </div>
      ${field('Note for the owner', textArea('note', last && last.date === todayStr() ? last.note : '', 3, 'placeholder="Five minutes, twice a day."'))}
      <button class="btn primary wide">Save and write the message</button>
    </form>`,
  });
});
act('homework-save', async (form) => {
  const f = readForm(form);
  if (!f.commandIds || !f.commandIds.length) { toast('Pick at least one command.'); return; }
  const dog = byId('dogs', f.dogId);
  await save('homework', { id: f.id || undefined, dogId: f.dogId, commandIds: f.commandIds, note: f.note, date: todayStr(), at: Date.now(), demo: !!(dog && dog.demo) });
  closeSheet();
  refresh();
  openComposer({ dogId: f.dogId, templateId: 'tpl-homework' });
});
export function homeworkSummary(h) {
  return listWords(h.commandIds.map((id) => (byId('commands', id) || {}).word));
}

// ---------- command library ----------
route('commands', () => html`
  ${pageHead('Commands', { back: '#/more', action: html`<button class="icon-btn" data-act="command-edit" data-id="" aria-label="Add a command">${icon('plus', 26)}</button>` })}
  <div class="page">
    <p class="lede">Your words, your way. This starter list is a placeholder. Change the spelling, the meaning and the steps to match how you teach.</p>
    ${commandsByProgram().map((g) => html`
      <h3 class="group-title">${g.name}</h3>
      <ul class="cmd-grid">
        ${g.commands.map((c) => html`<li><a class="cmd-card" href="#/command/${c.id}">
          <span class="cmd-word">${c.word}</span><span class="cmd-meaning">${c.meaning}</span>
          ${c.refFileId ? html`<span class="cmd-has">${icon('video', 16)} demo clip</span>` : ''}
        </a></li>`)}
      </ul>`)}
    <button class="btn ghost wide" data-act="command-edit" data-id="">${icon('plus', 20)} Add a command</button>
    <button class="btn link" data-act="programs-edit">Change the program names</button>
  </div>`);

route('command', (id) => {
  const c = byId('commands', id);
  if (!c) return html`${pageHead('Commands', { back: '#/commands' })}<div class="page"><p class="empty">That command was removed.</p></div>`;
  const steps = String(c.steps || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const working = S.dogs.map((d) => ({ d, g: currentGrade(d.id, c.id) })).filter((x) => x.g && x.g.level > 0);
  return html`
    ${pageHead(c.program || 'Command', { back: '#/commands', action: html`<button class="icon-btn" data-act="command-edit" data-id="${c.id}" aria-label="Change this command">${icon('edit')}</button>` })}
    <div class="page">
      <div class="cmd-hero"><span class="cmd-word huge">${c.word}</span><span class="cmd-meaning big">${c.meaning}</span></div>
      <section class="block">
        <h3>Your demo clip</h3>
        ${c.refFileId ? html`<button class="clip" data-act="ref-play" data-id="${c.id}"><span class="clip-pic">${icon('play', 26)}</span><span class="clip-text"><span class="clip-date">Watch your ${c.word} demo</span></span></button>`
    : html`<p class="muted">No clip yet. Film yourself doing ${c.word} so owners can see what right looks like.</p>`}
        <button class="btn ${c.refFileId ? 'ghost' : ''}" data-act="rec-open" data-for-command="${c.id}">${icon('video', 20)} ${c.refFileId ? 'Replace the demo clip' : 'Record a demo clip'}</button>
      </section>
      <section class="block">
        <h3>Teaching notes</h3>
        ${c.notes ? html`<p class="pre">${c.notes}</p>` : html`<p class="muted">Nothing written yet.</p>`}
      </section>
      <section class="block">
        <h3>Steps</h3>
        ${steps.length ? html`<ol class="steps">${steps.map((s) => html`<li>${s}</li>`)}</ol>` : html`<p class="muted">Add the steps or levels you use to teach it.</p>`}
      </section>
      ${c.clipLink ? html`<section class="block"><h3>Link for owners</h3><p class="pre">${c.clipLink}</p></section>` : ''}
      <section class="block">
        <h3>Dogs working on ${c.word}</h3>
        ${working.length ? html`<ul class="rows plain">${working.map((x) => html`<li class="row"><a class="row-main" href="#/dog/${x.d.id}/training"><span class="row-title">${x.d.name}</span><span class="row-sub">${rungs(x.g.level)} ${gradeName(x.g.level)}</span></a></li>`)}</ul>`
    : html`<p class="muted">No dog has been graded on this yet.</p>`}
      </section>
    </div>`;
});

act('command-edit', (el) => {
  const c = byId('commands', el.dataset.id) || { id: '', word: '', meaning: '', program: (S.settings.programs || [])[0] || '', notes: '', steps: '', clipLink: '' };
  const programs = [...new Set([...(S.settings.programs || []), c.program].filter(Boolean))];
  openSheet({
    title: c.id ? `Change ${c.word}` : 'New command',
    body: html`<form class="form" data-submit="command-save">
      <input type="hidden" name="id" value="${c.id}">
      ${field('The word you say', textInput('word', c.word, 'required placeholder="Fuss" autocapitalize="words"'))}
      ${field('What it means', textInput('meaning', c.meaning, 'placeholder="Heel at my side"'))}
      ${field('Program', selectInput('program', programs.map((p) => [p, p]), c.program))}
      ${field('Teaching notes', textArea('notes', c.notes, 4))}
      ${field('Steps or levels', textArea('steps', c.steps, 5, 'placeholder="One step on each line"'), 'One step on each line.')}
      ${field('Link owners can watch (optional)', textInput('clipLink', c.clipLink, 'inputmode="url" placeholder="Paste a link to your demo video"'), 'Homework messages include this link.')}
      <div class="btn-row">
        ${c.id ? html`<button type="button" class="btn danger ghost" data-act="command-delete" data-id="${c.id}">Delete</button>` : ''}
        <button class="btn primary grow">Save command</button>
      </div>
    </form>`,
  });
});
act('command-save', async (form) => {
  const f = readForm(form);
  if (!f.word) { toast('Type the word you say.'); return; }
  const old = byId('commands', f.id) || { order: S.commands.length, refFileId: '' };
  const saved = await save('commands', { ...old, id: f.id || undefined, word: f.word, meaning: f.meaning, program: f.program, notes: f.notes, steps: f.steps, clipLink: f.clipLink });
  closeSheet();
  toast('Saved', 'good');
  if (!f.id) go(`#/command/${saved.id}`); else refresh();
});
act('command-delete', async (el) => {
  const c = byId('commands', el.dataset.id);
  const used = S.grades.filter((g) => g.commandId === c.id).length;
  if (!await confirmBox({ title: `Delete ${c.word}?`, text: used ? `${used} grades for this command go with it.` : '', ok: 'Delete', danger: true })) return;
  for (const g of S.grades.filter((x) => x.commandId === c.id)) await removeRec('grades', g.id);
  if (c.refFileId) await deleteFile(c.refFileId);
  await removeRec('commands', c.id);
  closeSheet();
  go('#/commands');
});
act('programs-edit', () => {
  openSheet({
    title: 'Program names',
    body: html`<form class="form" data-submit="programs-save">
      ${field('One program on each line', textArea('programs', (S.settings.programs || []).join('\n'), 6))}
      <button class="btn primary wide">Save programs</button>
    </form>`,
  });
});
act('programs-save', async (form) => {
  const list = readForm(form).programs.split('\n').map((s) => s.trim()).filter(Boolean);
  await setSetting('programs', list);
  closeSheet();
  refresh();
});
