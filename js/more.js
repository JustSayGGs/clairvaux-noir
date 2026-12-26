// The More screen, settings, and backup and restore.
import {
  html, act, route, refresh, go, pageHead, icon, openSheet, closeSheet, closeAllSheets, toast, confirmBox, field, textInput, readForm, $,
  fmtSize, fmtDateLong, shareOrDownload,
} from './ui.js';
import { dbInfo, storageFacts, askToKeepData } from './db.js';
import { S, setSetting, loadAll, loadDemo, removeDemo, hasDemo, startFresh, fileTotals, ensureStarters } from './store.js';
import { makeBackup, peekBackup, restoreBackup } from './backup.js';
import { DEFAULT_SETTINGS } from './seed.js';

export const APP_VERSION = '1.3';

route('more', () => html`
  ${pageHead('More')}
  <div class="page">
    <ul class="rows menu">
      <li class="row"><a class="row-main" href="#/commands">${icon('ladder')}<span><span class="row-title">Commands</span><span class="row-sub">Your words, meanings, steps and demo clips</span></span></a>${icon('chevron', 18)}</li>
      <li class="row"><a class="row-main" href="#/messages">${icon('message')}<span><span class="row-title">Messages</span><span class="row-sub">Texts and emails that fill themselves in</span></span></a>${icon('chevron', 18)}</li>
      <li class="row"><a class="row-main" href="#/owners">${icon('person')}<span><span class="row-title">Owners</span><span class="row-sub">Contact cards for your clients</span></span></a>${icon('chevron', 18)}</li>
      <li class="row"><a class="row-main" href="#/backup">${icon('save')}<span><span class="row-title">Backup</span><span class="row-sub">${S.settings.lastBackupAt ? `Last saved ${fmtDateLong(S.settings.lastBackupAt.slice(0, 10))}` : 'Save everything to one file'}</span></span></a>${icon('chevron', 18)}</li>
      <li class="row"><a class="row-main" href="#/settings">${icon('gear')}<span><span class="row-title">Settings</span><span class="row-sub">Your name, business name, grade words, spots</span></span></a>${icon('chevron', 18)}</li>
    </ul>
    <p class="fine">Clairvaux Noir, version ${APP_VERSION}. Everything stays on this ${/iPhone|iPad|Android/.test(navigator.userAgent) ? 'phone' : 'device'}.</p>
  </div>`);

// ---------- settings ----------
route('settings', () => {
  const g = S.settings.gradeNames || DEFAULT_SETTINGS.gradeNames;
  return html`
    ${pageHead('Settings', { back: '#/more' })}
    <form class="page form" data-submit="settings-save">
      ${field('Your name', textInput('trainerName', S.settings.trainerName, 'autocapitalize="words"'))}
      ${field('Your business name', textInput('businessName', S.settings.businessName || 'Clairvaux Noir', 'autocapitalize="words" placeholder="Shows at the end of messages"'), 'Leave it empty and messages sign off with your name.')}
      <h3 class="group-title">Grade words</h3>
      <p class="hint">The four steps every command is graded on. Rename them to the words you use.</p>
      ${g.map((name, i) => field(`Step ${i + 1}`, textInput(`grade${i}`, name, 'required')))}
      <button class="btn primary wide">Save settings</button>
      <h3 class="group-title">Runs and crates</h3>
      <p>You have <strong>${(S.settings.spots || []).length}</strong> spots: ${(S.settings.spots || []).map((s) => s.name).join(', ')}.</p>
      <a class="btn wide" href="#/spots">${icon('board', 20)} Change runs and crates</a>
    </form>`;
});
act('settings-save', async (form) => {
  const f = readForm(form);
  await setSetting('trainerName', f.trainerName);
  await setSetting('businessName', f.businessName);
  await setSetting('gradeNames', [0, 1, 2, 3].map((i) => f[`grade${i}`] || DEFAULT_SETTINGS.gradeNames[i]));
  toast('Settings saved', 'good');
  refresh();
});

// ---------- backup ----------
let lastBackup = null; // the file just made, waiting for her to save it
let pendingRestore = null;

route('backup', () => {
  const t = fileTotals();
  const videoCount = S.files.filter((f) => f.kind === 'video').length;
  return html`
    ${pageHead('Backup', { back: '#/more' })}
    <div class="page">
      ${dbInfo.mode === 'memory' ? html`<div class="warn-box">${icon('warn', 18)} Preview mode, nothing is saved. A backup made here still works.</div>` : ''}
      <section class="block">
        <h2>Where your records live</h2>
        <p>Everything is on this device only. A backup is one file you keep somewhere safe, like Files or Google Drive. If this phone is lost or cleared, the backup brings it all back.</p>
        <dl class="facts" id="storage-facts">
          <div class="fact"><dt>Dogs on file</dt><dd>${S.dogs.length}</dd></div>
          <div class="fact"><dt>Videos</dt><dd>${videoCount} clip${videoCount === 1 ? '' : 's'}, ${fmtSize(t.video)}</dd></div>
          <div class="fact"><dt>Photos and paperwork</dt><dd>${fmtSize(t.photo + t.paper)}</dd></div>
          <div class="fact"><dt>Room used on this device</dt><dd id="st-usage">Checking</dd></div>
          <div class="fact"><dt>Protected from being cleared</dt><dd id="st-persist">Checking</dd></div>
          <div class="fact"><dt>Last backup</dt><dd>${S.settings.lastBackupAt ? fmtDateLong(S.settings.lastBackupAt.slice(0, 10)) : 'Never'}</dd></div>
        </dl>
      </section>
      <section class="block">
        <h2>Make a backup</h2>
        <label class="check-row"><input type="checkbox" id="bk-videos" ${videoCount ? '' : html`disabled`}><span>Include videos (${fmtSize(t.video)})${videoCount ? '' : ', none yet'}</span></label>
        <p class="hint">Without videos the file is small and quick. With videos it can be large, so do that one on Wi-Fi with room to spare.</p>
        <button class="btn primary wide" data-act="backup-make">${icon('save', 20)} Make a backup</button>
        <div id="bk-result"></div>
      </section>
      <section class="block">
        <h2>Restore from a backup</h2>
        <p>This replaces everything on this device with what is in the file.</p>
        <label class="btn wide file-btn">Choose a backup file<input type="file" id="restore-file" data-change="restore-pick"></label>
      </section>
      <section class="block">
        <h2>Start over</h2>
        ${hasDemo() ? html`<button class="btn wide" data-act="demo-remove">Remove the demo dog and owner</button>`
    : html`<button class="btn ghost wide" data-act="demo-add">Put the demo dog back</button>`}
        <button class="btn danger ghost wide" data-act="fresh-start">Start fresh: erase everything on this device</button>
      </section>
    </div>`;
});

document.addEventListener('view-shown', async (ev) => {
  if (ev.detail.name !== 'backup') return;
  const facts = await storageFacts();
  const u = $('#st-usage');
  const p = $('#st-persist');
  if (u) u.textContent = facts.usage !== null ? `${fmtSize(facts.usage)}${facts.quota ? ` of about ${fmtSize(facts.quota)} allowed` : ''}` : `${fmtSize(fileTotals().all)} in photos and videos`;
  if (p) {
    p.innerHTML = facts.persisted === true ? 'Yes' : facts.persisted === false
      ? 'Not yet. <button class="btn link" data-act="persist-ask">Ask the phone to keep it</button>' : 'This browser does not say. Keep a backup.';
  }
});
act('persist-ask', async () => {
  const ok = await askToKeepData();
  toast(ok ? 'This device will keep your records' : 'The phone said not yet. Adding the app to the Home Screen usually fixes that. Keep a backup either way.', ok ? 'good' : '', 6000);
  refresh();
});

act('backup-make', async (el) => {
  const includeVideos = $('#bk-videos').checked;
  const out = $('#bk-result');
  el.disabled = true;
  out.innerHTML = '<p class="hint" id="bk-progress">Putting the backup together. Keep the app open.</p>';
  try {
    lastBackup = await makeBackup({
      includeVideos,
      onProgress: (p) => { const x = $('#bk-progress'); if (x) x.textContent = `Putting the backup together, ${Math.round(p * 100)}%. Keep the app open.`; },
    });
    out.innerHTML = String(html`<div class="ok-box" id="bk-ready">
      <p><strong>Backup ready.</strong> ${fmtSize(lastBackup.size)}, ${S.dogs.length} dog${S.dogs.length === 1 ? '' : 's'}${includeVideos ? `, ${lastBackup.videoCount} video${lastBackup.videoCount === 1 ? '' : 's'}` : lastBackup.skippedVideos ? ', videos left out' : ''}.</p>
      <button class="btn primary wide" data-act="backup-save">${icon('share', 20)} Save the backup file</button>
      <p class="hint">On the phone, choose Save to Files or Google Drive. Keep it somewhere that is not only this phone.</p>
      ${window.KADIE_PREVIEW ? html`<p class="hint" id="bk-preview-note"><strong>This is the preview.</strong> If nothing downloads, the preview window is blocking it. Backup works in the installed app.</p>` : ''}
    </div>`);
  } catch (e) {
    out.innerHTML = String(html`<div class="warn-box">${e.message}</div>`);
  }
  el.disabled = false;
});
act('backup-save', async () => {
  if (!lastBackup) return;
  const result = await shareOrDownload(lastBackup.blob, lastBackup.filename, 'application/zip');
  if (result === 'cancelled') return;
  await setSetting('lastBackupAt', lastBackup.madeAt);
  toast(result === 'downloaded' ? 'Backup saved to your downloads' : 'Backup handed off', 'good');
});

act('restore-pick', async (input) => {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let peek;
  try {
    peek = await peekBackup(file);
  } catch (e) {
    toast(e.message, 'bad', 6000);
    return;
  }
  pendingRestore = { file, peek };
  const missing = peek.videoRecords - peek.videosInside;
  openSheet({
    title: 'Restore this backup?',
    body: html`<div class="stack" id="restore-sheet">
      <p class="lede">Made ${fmtDateLong(peek.madeAt.slice(0, 10))}. It holds <strong>${peek.dogs} dog${peek.dogs === 1 ? '' : 's'}</strong>, ${peek.owners} owner${peek.owners === 1 ? '' : 's'} and ${peek.videosInside} video${peek.videosInside === 1 ? '' : 's'}.</p>
      ${missing > 0 ? html`<div class="warn-box">${missing} clip${missing === 1 ? ' was' : 's were'} not included in this backup. Their notes come back, the videos do not.</div>` : ''}
      <div class="warn-box">Everything on this device now (${S.dogs.length} dog${S.dogs.length === 1 ? '' : 's'}) is replaced.</div>
      <div class="btn-row">
        <button class="btn ghost" data-act="sheet-close">Cancel</button>
        <button class="btn danger grow" data-act="restore-go">Replace and restore</button>
      </div>
      <p class="hint" id="restore-progress" hidden>Restoring. Keep the app open.</p>
    </div>`,
  });
});
act('restore-go', async (el) => {
  if (!pendingRestore) return;
  el.disabled = true;
  const prog = $('#restore-progress');
  prog.hidden = false;
  try {
    const res = await restoreBackup(pendingRestore.file, pendingRestore.peek, { onProgress: (p) => { prog.textContent = `Restoring, ${Math.round(p * 100)}%. Keep the app open.`; } });
    pendingRestore = null;
    await loadAll();
    await ensureStarters();
    await setSetting('welcomed', true);
    closeAllSheets();
    toast(`Restored ${res.dogs} dog${res.dogs === 1 ? '' : 's'} and ${res.restoredFiles} file${res.restoredFiles === 1 ? '' : 's'}`, 'good', 5000);
    go('#/today');
    refresh();
  } catch (e) {
    await loadAll();
    el.disabled = false;
    prog.textContent = e.message;
    toast(e.message, 'bad', 7000);
  }
});

act('demo-add', async () => { await loadDemo(); toast('Bruno the demo dog is back', 'good'); refresh(); });
act('fresh-start', async () => {
  if (!await confirmBox({ title: 'Erase everything on this device?', text: 'Every dog, owner, stay, grade, note and video is deleted. Make a backup first if you want any of it.', ok: 'Erase everything', danger: true })) return;
  if (!await confirmBox({ title: 'Are you sure?', text: 'This cannot be undone.', ok: 'Yes, erase it all', danger: true })) return;
  await startFresh();
  toast('Fresh start. Your command list and messages are back to the starters.', 'good', 5000);
  go('#/today');
  refresh();
});

// ---------- first open ----------
export function showWelcome() {
  openSheet({
    title: 'Merry Christmas, Kadie',
    id: 'welcome',
    cls: 'welcome',
    body: html`<form class="form" data-submit="welcome-go">
      <img class="welcome-logo" src="icons/logo-128.png" alt="Clairvaux Noir logo">
      <p class="tagline">Driven by purpose. Proven by performance.</p>
      <p class="lede">This is your dog trainer app. It keeps your dogs, your stays, your German commands and your client messages in one place, and it works with no signal.</p>
      ${field('What is your business called?', textInput('businessName', S.settings.businessName || 'Clairvaux Noir', 'autocapitalize="words" placeholder="You can fill this in later"'))}
      <p>There is one demo dog, <strong>Bruno</strong>, so you can see how it all fits. Remove him with one tap whenever you like.</p>
      <button class="btn primary wide" name="demo" value="yes">Look around with Bruno</button>
      <button type="button" class="btn ghost wide" data-act="welcome-fresh">Start fresh, no demo dog</button>
    </form>`,
    onClose: () => { if (!S.settings.welcomed) setSetting('welcomed', true); },
  });
}
async function finishWelcome(form, withDemo) {
  const f = readForm(form);
  if (f.businessName) await setSetting('businessName', f.businessName);
  if (!withDemo && hasDemo()) await removeDemo();
  if (withDemo && !hasDemo()) await loadDemo();
  await setSetting('welcomed', true);
  closeSheet();
  refresh();
}
act('welcome-go', (form) => finishWelcome(form, true));
act('welcome-fresh', (el) => finishWelcome(el.closest('form'), false));
