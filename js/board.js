// The kennel board: a map of her runs and crates. Tap a dog, then tap where it goes
// (or drag it there). The board remembers.
import { html, act, route, refresh, pageHead, icon, toast, confirmBox, uid, listWords } from './ui.js';
import { S, save, byId, setSetting, dogsOnSite, medsDue, mustKeepApart, spotName, stayToday, capacity } from './store.js';

let picked = ''; // the dog she has tapped and is about to place
let suppressClick = false;

export function avatar(dog, cls = '') {
  if (!dog) return html`<span class="avatar ${cls}">?</span>`;
  if (dog.photoThumb) return html`<span class="avatar ${cls}" style="background-image:url('${dog.photoThumb}')"></span>`;
  return html`<span class="avatar ${cls} tone${(dog.name.charCodeAt(0) || 0) % 4}">${dog.name.slice(0, 1).toUpperCase()}</span>`;
}

function placeOf(dogId) { return S.settings.board[dogId] || 'tray'; }
function dogsAt(place) {
  return Object.entries(S.settings.board).filter(([, p]) => p === place).map(([id]) => byId('dogs', id)).filter(Boolean);
}
/** Spots that touch this one on the board (left, right, above, below). */
function neighbours(spotId) {
  const spots = S.settings.spots || [];
  const cols = S.settings.boardCols || 2;
  const i = spots.findIndex((s) => s.id === spotId);
  if (i < 0) return [];
  const out = [];
  if (i % cols > 0) out.push(spots[i - 1]);
  if (i % cols < cols - 1 && spots[i + 1]) out.push(spots[i + 1]);
  if (spots[i - cols]) out.push(spots[i - cols]);
  if (spots[i + cols]) out.push(spots[i + cols]);
  return out;
}
/** Dogs this dog must be kept away from that are right beside it now. */
export function conflictsFor(dogId) {
  const place = placeOf(dogId);
  const out = [];
  if (place === 'tray') return out;
  if (place === 'yard') {
    for (const other of dogsAt('yard')) if (other.id !== dogId && mustKeepApart(dogId, other.id)) out.push({ dog: other, where: 'in the yard too' });
    return out;
  }
  for (const n of neighbours(place)) {
    for (const other of dogsAt(n.id)) if (mustKeepApart(dogId, other.id)) out.push({ dog: other, where: `next door in ${n.name}` });
  }
  return out;
}

function chip(dog) {
  const due = medsDue(dog).filter((m) => !m.given).length;
  const conflicts = conflictsFor(dog.id);
  const here = stayToday(dog.id);
  const meal = dog.food && dog.food.mealTimes;
  return html`<button class="dogchip ${picked === dog.id ? 'picked' : ''} ${conflicts.length ? 'clash' : ''}" data-act="board-dog" data-dog="${dog.id}" data-name="${dog.name}" aria-pressed="${picked === dog.id}">
    ${avatar(dog)}
    <span class="chip-text">
      <span class="chip-name">${dog.name}${dog.demo ? html` <small>demo</small>` : ''}</span>
      <span class="chip-flags">
        ${due ? html`<span class="flag meds">${icon('pill', 15)} ${due} med${due > 1 ? 's' : ''} due</span>` : ''}
        ${meal ? html`<span class="flag">${icon('bowl', 15)} ${meal}</span>` : ''}
        ${conflicts.length ? html`<span class="flag bad">${icon('warn', 15)} too close to ${listWords(conflicts.map((c) => c.dog.name))}</span>` : ''}
        ${!here ? html`<span class="flag">not booked today</span>` : ''}
      </span>
    </span>
  </button>`;
}

route('board', () => {
  const spots = S.settings.spots || [];
  const cols = S.settings.boardCols || 2;
  const onSite = dogsOnSite();
  const placedIds = new Set(Object.keys(S.settings.board));
  const tray = onSite.filter((d) => !placedIds.has(d.id));
  const pickedDog = byId('dogs', picked);
  if (picked && !pickedDog) picked = '';
  return html`
    ${pageHead('Kennel board', { action: html`<a class="icon-btn" href="#/spots" aria-label="Change runs and crates">${icon('edit')}</a>` })}
    <div class="page board ${picked ? 'placing' : ''}">
      <p class="board-hint" id="board-hint">${pickedDog ? html`<strong>Tap where ${pickedDog.name} goes.</strong> <button class="btn link" data-act="board-cancel">Never mind</button>`
    : 'Tap a dog, then tap a spot. You can also drag.'}</p>
      <div class="spots" style="grid-template-columns:repeat(${cols},1fr)">
        ${spots.map((sp) => {
    const here = dogsAt(sp.id);
    return html`<div class="spot ${here.length ? 'full' : 'free'}" data-drop="${sp.id}" data-act="board-drop" data-spot-name="${sp.name}" role="button" tabindex="0" aria-label="${sp.name}${here.length ? `, ${here.map((d) => d.name).join(' and ')}` : ', empty'}">
            <span class="spot-name">${sp.name}</span>
            ${here.length ? here.map(chip) : html`<span class="spot-empty">Empty</span>`}
          </div>`;
  })}
      </div>
      <div class="zone yard" data-drop="yard" data-act="board-drop" role="button" tabindex="0" aria-label="Yard">
        <span class="spot-name">Yard</span>
        <div class="zone-dogs">${dogsAt('yard').length ? dogsAt('yard').map(chip) : html`<span class="spot-empty">No one is out</span>`}</div>
      </div>
      <div class="zone tray" data-drop="tray" data-act="board-drop" role="button" tabindex="0" aria-label="Waiting for a spot">
        <span class="spot-name">Here today, not placed yet</span>
        <div class="zone-dogs">${tray.length ? tray.map(chip) : html`<span class="spot-empty">${onSite.length ? 'Everyone has a spot' : 'No dogs are staying today. Book a stay and the dog shows up here.'}</span>`}</div>
      </div>
    </div>`;
});

export async function moveDog(dogId, target) {
  const dog = byId('dogs', dogId);
  if (!dog) return;
  const board = { ...S.settings.board };
  const from = board[dogId] || 'tray';
  if (from === target) return;
  if (target === 'tray') delete board[dogId];
  else if (target === 'yard') board[dogId] = 'yard';
  else {
    const occupant = Object.keys(board).find((id) => board[id] === target && id !== dogId);
    if (occupant) {
      if (from === 'tray') delete board[occupant]; else board[occupant] = from;
    }
    board[dogId] = target;
  }
  await setSetting('board', board);
  const stay = stayToday(dogId);
  if (stay && target !== 'tray' && target !== 'yard' && stay.spotId !== target) await save('stays', { ...stay, spotId: target });
  picked = '';
  refresh();
  const clashes = conflictsFor(dogId);
  if (clashes.length) {
    await confirmBox({
      title: 'Keep these dogs apart',
      text: `${dog.name} must be kept apart from ${listWords(clashes.map((c) => `${c.dog.name} (${c.where})`))}. The move was made. Move one of them if that is too close.`,
      ok: 'Got it', cancel: '',
    });
  } else toast(target === 'tray' ? `${dog.name} is off the board` : `${dog.name} is in ${target === 'yard' ? 'the yard' : spotName(target)}`, 'good');
}

act('board-dog', async (el, ev) => {
  if (suppressClick) return;
  ev.stopPropagation();
  const id = el.dataset.dog;
  if (!picked) { picked = id; refresh(); return; }
  if (picked === id) { picked = ''; refresh(); return; }
  // a different dog was tapped while placing: put the picked dog where that dog is
  const zone = el.closest('[data-drop]');
  if (zone) await moveDog(picked, zone.dataset.drop);
});
act('board-drop', async (el) => {
  if (suppressClick || !picked) return;
  await moveDog(picked, el.dataset.drop);
});
act('board-cancel', () => { picked = ''; refresh(); });

// ---------- dragging with a finger or mouse ----------
// HTML drag-and-drop does not work by touch on phones, so this follows the pointer directly.
let drag = null;
function endDrag() {
  if (drag && drag.ghost) drag.ghost.remove();
  document.querySelectorAll('.drop-hover').forEach((n) => n.classList.remove('drop-hover'));
  document.body.classList.remove('dragging-dog');
  drag = null;
}
document.addEventListener('pointerdown', (ev) => {
  const el = ev.target.closest && ev.target.closest('.board .dogchip');
  if (!el || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  drag = { el, id: el.dataset.dog, x: ev.clientX, y: ev.clientY, moving: false, ghost: null, pointerId: ev.pointerId };
});
document.addEventListener('pointermove', (ev) => {
  if (!drag || ev.pointerId !== drag.pointerId) return;
  if (!drag.moving) {
    if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 10) return;
    drag.moving = true;
    const g = drag.el.cloneNode(true);
    g.classList.add('drag-ghost');
    g.style.width = `${drag.el.getBoundingClientRect().width}px`;
    document.body.appendChild(g);
    drag.ghost = g;
    document.body.classList.add('dragging-dog');
  }
  ev.preventDefault();
  drag.ghost.style.transform = `translate(${ev.clientX - 30}px, ${ev.clientY - 30}px)`;
  document.querySelectorAll('.drop-hover').forEach((n) => n.classList.remove('drop-hover'));
  drag.ghost.style.display = 'none';
  const under = document.elementFromPoint(ev.clientX, ev.clientY);
  drag.ghost.style.display = '';
  const zone = under && under.closest('[data-drop]');
  if (zone) zone.classList.add('drop-hover');
}, { passive: false });
document.addEventListener('pointerup', (ev) => {
  if (!drag || ev.pointerId !== drag.pointerId) return;
  const d = drag;
  if (!d.moving) { endDrag(); return; }
  if (d.ghost) d.ghost.style.display = 'none';
  const under = document.elementFromPoint(ev.clientX, ev.clientY);
  const zone = under && under.closest('[data-drop]');
  endDrag();
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 350);
  if (zone) moveDog(d.id, zone.dataset.drop).catch((e) => toast(e.message, 'bad'));
});
document.addEventListener('pointercancel', endDrag);

// ---------- naming and arranging the spots ----------
route('spots', () => {
  const spots = S.settings.spots || [];
  return html`
    ${pageHead('Runs and crates', { back: '#/board' })}
    <div class="page">
      <p class="lede">Name each spot the way you say it. You have <strong>${capacity()}</strong>, and the calendar warns you when more dogs than that are booked.</p>
      <ul class="rows">
        ${spots.map((sp, i) => html`<li class="row spot-edit">
          <input value="${sp.name}" data-change="spot-rename" data-id="${sp.id}" aria-label="Name of spot ${i + 1}">
          <button class="icon-btn" data-act="spot-move" data-id="${sp.id}" data-dir="-1" aria-label="Move up" ${i === 0 ? html`disabled` : ''}>${icon('back', 20)}</button>
          <button class="icon-btn" data-act="spot-move" data-id="${sp.id}" data-dir="1" aria-label="Move down" ${i === spots.length - 1 ? html`disabled` : ''}>${icon('chevron', 20)}</button>
          <button class="icon-btn" data-act="spot-delete" data-id="${sp.id}" aria-label="Remove ${sp.name}">${icon('trash', 20)}</button>
        </li>`)}
      </ul>
      <button class="btn wide" data-act="spot-add">${icon('plus', 20)} Add a spot</button>
      <h3 class="group-title">How the board is laid out</h3>
      <div class="seg">
        ${[1, 2, 3].map((n) => html`<button class="${(S.settings.boardCols || 2) === n ? 'on' : ''}" data-act="spot-cols" data-n="${n}">${n} across</button>`)}
      </div>
      <p class="hint">Spots fill the board left to right, top to bottom, in the order above. Spots that touch count as next door for keep-apart warnings.</p>
    </div>`;
});
act('spot-rename', async (el) => {
  const spots = (S.settings.spots || []).map((s) => (s.id === el.dataset.id ? { ...s, name: el.value.trim() || s.name } : s));
  await setSetting('spots', spots);
  toast('Saved', 'good');
});
act('spot-add', async () => {
  const spots = [...(S.settings.spots || [])];
  spots.push({ id: `spot-${uid()}`, name: `Spot ${spots.length + 1}` });
  await setSetting('spots', spots);
  refresh();
});
act('spot-move', async (el) => {
  const spots = [...(S.settings.spots || [])];
  const i = spots.findIndex((s) => s.id === el.dataset.id);
  const j = i + Number(el.dataset.dir);
  if (i < 0 || j < 0 || j >= spots.length) return;
  [spots[i], spots[j]] = [spots[j], spots[i]];
  await setSetting('spots', spots);
  refresh();
});
act('spot-delete', async (el) => {
  const sp = (S.settings.spots || []).find((s) => s.id === el.dataset.id);
  if (!sp) return;
  if (!await confirmBox({ title: `Remove ${sp.name}?`, text: 'Any dog in it goes back to the waiting list.', ok: 'Remove', danger: true })) return;
  const board = { ...S.settings.board };
  Object.keys(board).forEach((k) => { if (board[k] === sp.id) delete board[k]; });
  await setSetting('board', board);
  await setSetting('spots', (S.settings.spots || []).filter((s) => s.id !== sp.id));
  refresh();
});
act('spot-cols', async (el) => { await setSetting('boardCols', Number(el.dataset.n)); refresh(); });
