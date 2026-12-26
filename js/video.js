// Session videos: record inside the app, or use the phone's own camera, then pin
// the clip to a dog and a skill. Clips are kept on this device and play from there.
import {
  html, act, refresh, icon, openSheet, closeSheet, topSheet, setSheetBody, toast, confirmBox, field, selectInput, textArea,
  readForm, $, todayStr, fmtDate, fmtSize, fmtDuration, shareOrDownload, showError,
} from './ui.js';
import { fileSave, fileBlob, fileUrl } from './db.js';
import { S, save, removeRec, byId, commandsSorted, gradeName, deleteFile, noteFile, currentGrade, dogsSorted } from './store.js';
import { extFor } from './backup.js';

const TYPE_CHOICES = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const VIDEO_BITS = 2500000; // moderate quality: about 19 MB a minute
const AUDIO_BITS = 96000;

export function recorderSupport() {
  const hasCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const hasRecorder = typeof window.MediaRecorder !== 'undefined';
  let type = '';
  if (hasRecorder) {
    for (const t of TYPE_CHOICES) {
      try { if (MediaRecorder.isTypeSupported(t)) { type = t; break; } } catch (e) { /* keep looking */ }
    }
  }
  return { ok: hasCamera && hasRecorder, type };
}

let rec = null; // the recording in progress
let pending = null; // a clip waiting for its details {blob, mime, duration, thumb, dogId, commandId, forCommand}

function stopStream() {
  if (rec && rec.timer) clearInterval(rec.timer);
  if (rec && rec.stream) rec.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* already stopped */ } });
  rec = null;
}

/**
 * Start the "record a clip" flow.
 * dogId + commandId pin the clip to a dog and skill; forCommand makes it a command's demo clip instead.
 */
export function openRecorder({ dogId = '', commandId = '', forCommand = '' } = {}) {
  pending = { dogId, commandId, forCommand, blob: null };
  const sup = recorderSupport();
  const dogs = dogsSorted();
  const cmds = commandsSorted();
  if (!forCommand && !dogs.length) { toast('Add a dog first, then record its sessions.'); return; }
  if (!forCommand && !cmds.length) { toast('Add a command first, then record it.'); return; }
  openSheet({
    title: forCommand ? `Demo clip for ${(byId('commands', forCommand) || {}).word || 'this command'}` : 'Record a session clip',
    id: 'recorder',
    cls: 'tall',
    onClose: stopStream,
    body: html`<form class="form" data-submit="noop" id="rec-pick">
      ${forCommand ? '' : html`
        ${field('Dog', selectInput('dogId', dogs.map((d) => [d.id, d.demo ? `${d.name} (demo)` : d.name]), dogId || dogs[0].id))}
        ${field('Skill', selectInput('commandId', cmds.map((c) => [c.id, `${c.word} (${c.meaning})`]), commandId || cmds[0].id))}`}
      <div class="rec-choices">
        ${sup.ok ? html`<button type="button" class="btn primary big" data-act="rec-start">${icon('video')} Record here</button>` : ''}
        <label class="btn ${sup.ok ? '' : 'primary'} big file-btn">${icon('camera')} Use the phone's camera
          <input type="file" accept="video/*" capture="environment" data-change="rec-file" id="rec-capture"></label>
        <label class="btn ghost big file-btn">Pick a video already on the phone
          <input type="file" accept="video/*" data-change="rec-file" id="rec-library"></label>
      </div>
      <p class="hint">${sup.ok
    ? 'Record here keeps clips small. If the picture does not show up, use the phone\'s camera instead. It always works.'
    : 'This browser cannot record inside the app, so the phone\'s own camera opens instead.'}</p>
    </form>`,
  });
}
act('rec-open', (el) => openRecorder({ dogId: el.dataset.dog || '', commandId: el.dataset.command || '', forCommand: el.dataset.forCommand || '' }));

function readPick() {
  const form = $('#rec-pick');
  if (form && !pending.forCommand) {
    const f = readForm(form);
    pending.dogId = f.dogId || pending.dogId;
    pending.commandId = f.commandId || pending.commandId;
  }
}

act('rec-start', async () => {
  readPick();
  const sheet = topSheet();
  const sup = recorderSupport();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: true,
    });
  } catch (e) {
    toast('The camera did not open here. Use the phone\'s camera button instead.', 'bad', 6000);
    return;
  }
  setSheetBody(sheet, html`<div class="rec-live">
    <video id="rec-preview" autoplay muted playsinline></video>
    <div class="rec-bar">
      <span class="rec-dot" aria-hidden="true"></span><span id="rec-time">0:00</span>
      <button type="button" class="btn danger big" data-act="rec-stop">Stop and save</button>
    </div>
    <p class="hint">Prop the phone up or hold it steady. Stop when the rep is done.</p>
  </div>`);
  const preview = $('#rec-preview', sheet);
  preview.srcObject = stream;
  preview.play().catch(() => {});
  let recorder;
  try {
    const opts = { videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS };
    if (sup.type) opts.mimeType = sup.type;
    recorder = new MediaRecorder(stream, opts);
  } catch (e) {
    try { recorder = new MediaRecorder(stream); } catch (e2) {
      stream.getTracks().forEach((t) => t.stop());
      toast('Recording did not start here. Use the phone\'s camera button instead.', 'bad', 6000);
      closeSheet(sheet);
      return;
    }
  }
  const chunks = [];
  rec = { stream, recorder, chunks, started: Date.now(), timer: null };
  recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  recorder.onerror = (ev) => showError(ev.error || new Error('Recording stopped unexpectedly'));
  recorder.start(1000);
  rec.timer = setInterval(() => {
    const el = $('#rec-time');
    if (el && rec) el.textContent = fmtDuration((Date.now() - rec.started) / 1000) || '0:00';
  }, 500);
});

act('rec-stop', async () => {
  if (!rec) return;
  const sheet = topSheet();
  const { recorder, chunks, started, stream } = rec;
  const duration = (Date.now() - started) / 1000;
  const thumb = grabFrame($('#rec-preview', sheet));
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  try { recorder.stop(); } catch (e) { /* already stopped */ }
  await Promise.race([stopped, new Promise((r) => setTimeout(r, 4000))]);
  const mime = (recorder.mimeType || (chunks[0] && chunks[0].type) || 'video/mp4').split(';')[0];
  clearInterval(rec.timer);
  stream.getTracks().forEach((t) => t.stop());
  rec = null;
  const blob = new Blob(chunks, { type: mime });
  if (!blob.size) { toast('Nothing was recorded. Try the phone\'s camera button.', 'bad', 6000); closeSheet(sheet); return; }
  pending = { ...pending, blob, mime, duration, thumb };
  showDetails(sheet);
});

act('rec-file', async (input) => {
  const file = input.files && input.files[0];
  if (!file) return;
  readPick();
  const sheet = topSheet();
  const mime = (file.type || 'video/mp4').split(';')[0];
  pending = { ...pending, blob: file, mime, duration: 0, thumb: '', name: file.name };
  showDetails(sheet);
  // work out the length and grab a picture, without holding anything up
  probeVideo(file).then((info) => {
    if (!pending || pending.blob !== file) return;
    pending.duration = info.duration;
    pending.thumb = info.thumb;
    const el = $('#rec-meta');
    if (el) el.textContent = metaLine();
  });
});

function grabFrame(video) {
  try {
    if (!video || !video.videoWidth) return '';
    const w = 320;
    const h = Math.round((video.videoHeight / video.videoWidth) * w) || 180;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(video, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.6);
  } catch (e) { return ''; }
}

/** Length and a still picture of a video file. Gives up quietly after 3 seconds. */
function probeVideo(blob) {
  return new Promise((resolve) => {
    const out = { duration: 0, thumb: '' };
    let url = '';
    const v = document.createElement('video');
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      try { v.removeAttribute('src'); v.load(); } catch (e) { /* ignore */ }
      if (url) URL.revokeObjectURL(url);
      resolve(out);
    };
    const timer = setTimeout(done, 3000);
    try {
      url = URL.createObjectURL(blob);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadedmetadata = () => {
        if (isFinite(v.duration)) out.duration = v.duration;
        try { v.currentTime = Math.min(0.5, (out.duration || 1) / 2); } catch (e) { clearTimeout(timer); done(); }
      };
      v.onseeked = () => { out.thumb = grabFrame(v); clearTimeout(timer); done(); };
      v.onerror = () => { clearTimeout(timer); done(); };
      v.src = url;
    } catch (e) { clearTimeout(timer); done(); }
  });
}

function metaLine() {
  if (!pending || !pending.blob) return '';
  return [pending.duration ? fmtDuration(pending.duration) : '', fmtSize(pending.blob.size)].filter(Boolean).join(', ');
}

function showDetails(sheet) {
  const p = pending;
  const levels = [0, 1, 2, 3].map((n) => [String(n), gradeName(n)]);
  const cur = p.forCommand ? null : currentGrade(p.dogId, p.commandId);
  const dog = byId('dogs', p.dogId);
  const cmd = byId('commands', p.forCommand || p.commandId);
  setSheetBody(sheet, html`<form class="form" data-submit="rec-save">
    <p class="rec-got">${icon('check')} <strong>Got it.</strong> <span id="rec-meta">${metaLine()}</span></p>
    <p class="lede">${p.forCommand ? html`This becomes your demo clip for <strong>${cmd ? cmd.word : ''}</strong>.`
    : html`Saving under <strong>${dog ? dog.name : ''}</strong>, <strong>${cmd ? cmd.word : ''}</strong>, ${fmtDate(todayStr())}.`}</p>
    ${p.forCommand ? '' : html`
      ${field('Grade today', selectInput('gradeLevel', [['', 'No grade for this clip'], ...levels], cur && cur.date === todayStr() ? String(cur.level) : ''))}
      ${field('Notes', textArea('notes', '', 3, 'placeholder="What happened in this rep"'))}`}
    <div class="btn-row">
      <button type="button" class="btn ghost" data-act="sheet-close">Throw it away</button>
      <button class="btn primary grow" id="rec-save-btn">Save clip</button>
    </div>
    <p class="hint" id="rec-saving" hidden>Saving the clip. Keep the app open.</p>
  </form>`);
}

act('rec-save', async (form) => {
  if (!pending || !pending.blob) return;
  const f = readForm(form);
  const btn = $('#rec-save-btn', form);
  btn.disabled = true;
  $('#rec-saving', form).hidden = false;
  const p = pending;
  try {
    const meta = await fileSave(p.blob, { kind: 'video', mime: p.mime, name: p.name || `clip.${extFor(p.mime)}` });
    noteFile(meta);
    if (p.forCommand) {
      const cmd = byId('commands', p.forCommand);
      if (cmd.refFileId) await deleteFile(cmd.refFileId);
      await save('commands', { ...cmd, refFileId: meta.id });
    } else {
      const level = f.gradeLevel === '' || f.gradeLevel === undefined ? null : Number(f.gradeLevel);
      const dog = byId('dogs', p.dogId);
      const clip = await save('clips', {
        dogId: p.dogId, commandId: p.commandId, fileId: meta.id, date: todayStr(), at: Date.now(), notes: f.notes || '',
        gradeLevel: level, duration: p.duration || 0, thumb: p.thumb || '', size: meta.size, mime: meta.mime, demo: !!(dog && dog.demo),
      });
      if (level !== null) {
        const cur = currentGrade(p.dogId, p.commandId);
        if (!cur || cur.level !== level) {
          const sameDay = cur && cur.date === todayStr() ? cur : {};
          await save('grades', { ...sameDay, dogId: p.dogId, commandId: p.commandId, level, date: todayStr(), at: Date.now(), note: '', clipId: clip.id, demo: !!(dog && dog.demo) });
        }
      }
    }
    pending = null;
    closeSheet();
    toast('Clip saved', 'good');
    refresh();
  } catch (e) {
    btn.disabled = false;
    $('#rec-saving', form).hidden = true;
    toast(e.message || 'The clip did not save.', 'bad', 7000);
  }
});

// ---------- watching clips ----------
export function clipsFor(dogId) {
  return S.clips.filter((c) => c.dogId === dogId).sort((a, b) => (a.date === b.date ? (a.at || 0) - (b.at || 0) : a.date < b.date ? -1 : 1));
}
export function clipTile(clip, { showSkill = false } = {}) {
  const cmd = byId('commands', clip.commandId);
  const missing = !byId('files', clip.fileId);
  return html`<button class="clip ${missing ? 'missing' : ''}" data-act="clip-play" data-id="${clip.id}" data-clip-skill="${cmd ? cmd.word : ''}">
    <span class="clip-pic" ${clip.thumb ? html`style="background-image:url('${clip.thumb}')"` : ''}>${missing ? icon('warn', 26) : icon('play', 26)}</span>
    <span class="clip-text">
      <span class="clip-date">${fmtDate(clip.date)}${showSkill && cmd ? html`, ${cmd.word}` : ''}</span>
      <span class="clip-sub">${[clip.gradeLevel !== null && clip.gradeLevel !== undefined ? gradeName(clip.gradeLevel) : '', clip.duration ? fmtDuration(clip.duration) : ''].filter(Boolean).join(', ')}</span>
      ${clip.notes ? html`<span class="clip-notes clamp2">${clip.notes}</span>` : ''}
    </span>
  </button>`;
}

async function openPlayer({ title, fileId, clip = null, commandId = '' }) {
  const meta = byId('files', fileId);
  const sheet = openSheet({
    title, id: 'player', cls: 'tall',
    body: html`<div class="player">
      ${meta ? html`<video id="player-video" controls playsinline preload="metadata"></video>`
    : html`<p class="empty">This video was not in the backup that was restored, so only its notes are here.</p>`}
      ${clip ? html`<form class="form" data-submit="clip-save">
        <input type="hidden" name="id" value="${clip.id}">
        <p class="hint">${fmtDate(clip.date)}${clip.gradeLevel !== null && clip.gradeLevel !== undefined ? `, graded ${gradeName(clip.gradeLevel).toLowerCase()} that day` : ''}${meta ? `, ${fmtSize(meta.size)}` : ''}</p>
        ${field('Notes', textArea('notes', clip.notes || '', 3))}
        <button class="btn primary wide">Save notes</button>
      </form>` : ''}
      <div class="btn-row">
        ${meta ? html`<button type="button" class="btn" data-act="clip-share" data-file="${fileId}">${icon('share', 20)} Save to Photos or share</button>` : ''}
        ${clip ? html`<button type="button" class="btn danger ghost" data-act="clip-delete" data-id="${clip.id}">Delete clip</button>`
    : html`<button type="button" class="btn danger ghost" data-act="ref-delete" data-id="${commandId}">Remove demo clip</button>`}
      </div>
    </div>`,
  });
  if (meta) {
    const url = await fileUrl(fileId);
    const v = $('#player-video', sheet);
    if (v && url) v.src = url;
    else if (v) v.replaceWith(Object.assign(document.createElement('p'), { className: 'empty', textContent: 'This clip could not be opened.' }));
  }
}
act('clip-play', (el) => {
  const clip = byId('clips', el.dataset.id);
  if (!clip) return;
  const cmd = byId('commands', clip.commandId);
  const dog = byId('dogs', clip.dogId);
  return openPlayer({ title: `${dog ? dog.name : ''} ${cmd ? cmd.word : ''}`.trim() || 'Clip', fileId: clip.fileId, clip });
});
act('ref-play', (el) => {
  const cmd = byId('commands', el.dataset.id);
  if (!cmd || !cmd.refFileId) return;
  return openPlayer({ title: `${cmd.word} demo clip`, fileId: cmd.refFileId, commandId: cmd.id });
});
act('clip-save', async (form) => {
  const f = readForm(form);
  const clip = byId('clips', f.id);
  if (!clip) return;
  await save('clips', { ...clip, notes: f.notes });
  closeSheet();
  toast('Notes saved', 'good');
  refresh();
});
act('clip-delete', async (el) => {
  if (!await confirmBox({ title: 'Delete this clip?', text: 'It is removed from this phone for good.', ok: 'Delete', danger: true })) return;
  const clip = byId('clips', el.dataset.id);
  if (clip) { await deleteFile(clip.fileId); await removeRec('clips', clip.id); }
  closeSheet();
  refresh();
});
act('ref-delete', async (el) => {
  const cmd = byId('commands', el.dataset.id);
  if (!cmd) return;
  if (!await confirmBox({ title: 'Remove this demo clip?', ok: 'Remove', danger: true })) return;
  await deleteFile(cmd.refFileId);
  await save('commands', { ...cmd, refFileId: '' });
  closeSheet();
  refresh();
});
act('clip-share', async (el) => {
  const meta = byId('files', el.dataset.file);
  const blob = await fileBlob(el.dataset.file);
  if (!meta || !blob) { toast('This clip could not be opened.', 'bad'); return; }
  const result = await shareOrDownload(blob, meta.name && /\.\w+$/.test(meta.name) ? meta.name : `clip.${extFor(meta.mime)}`, meta.mime);
  if (result === 'downloaded') toast('Saved to your downloads', 'good');
});
