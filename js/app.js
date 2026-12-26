// Starts the app: opens the database, loads the records, draws the first screen.
import { installActions, act, refresh, addressChanged, closeSheet, toast, showError, $ } from './ui.js';
import { openDb, dbInfo, askToKeepData } from './db.js';
import { S, loadAll, ensureStarters, loadDemo } from './store.js';
import './messages.js';
import './video.js';
import './training.js';
import './calendar.js';
import './board.js';
import './dogs.js';
import './today.js';
import { showWelcome } from './more.js';

act('sheet-close', (el) => closeSheet(el.closest('.sheet-wrap')));

async function registerOffline() {
  if (window.KADIE_PREVIEW) return;
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  try {
    const hadController = !!navigator.serviceWorker.controller;
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) toast('The app was updated. Close and reopen it to get the new version.', '', 8000);
    });
  } catch (e) {
    console.warn('Offline mode could not be set up', e);
  }
}

async function start() {
  installActions();
  window.addEventListener('hashchange', addressChanged);
  window.addEventListener('unhandledrejection', (ev) => showError(ev.reason));
  await openDb();
  await loadAll();
  await ensureStarters();
  const firstOpen = !S.settings.welcomed;
  if (firstOpen) await loadDemo();
  document.body.classList.toggle('memory-mode', dbInfo.mode === 'memory');
  if (!window.KADIE_PREVIEW) {
    try { if (!location.hash) history.replaceState(null, '', '#/today'); } catch (e) { /* the address bar is off limits here */ }
  }
  refresh();
  $('#boot').remove();
  document.body.classList.add('ready');
  if (firstOpen) showWelcome();
  askToKeepData();
  registerOffline();
}

start().catch((e) => {
  console.error(e);
  const boot = $('#boot');
  if (boot) boot.textContent = `The app could not start: ${e.message}`;
});
