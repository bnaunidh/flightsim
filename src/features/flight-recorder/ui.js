/**
 * The flight recorder's card, saved list and playback (../flight-recorder.js
 * is the door and the sampler; this is fetched the first time it is wanted).
 *
 *   - THE CARD, when a recording stops (Stop, 20:00, a crash, Quit, a new
 *     flight): what it is, how long, how big — View / Save / Discard. View
 *     plays it in the instant replay's player and comes back to the card.
 *     Discard asks twice: it cannot be undone. The card never takes a click
 *     that was not on it: the crash card, the pause card and the menu under
 *     it go on working (the owner, 2026-12-09: "the replay button after
 *     crash does nothing" — it was under this card's veil).
 *   - THE LIST, Pause → More options → Flight → Recordings: each saved
 *     flight with its size, and Watch / Video / Delete (Delete asks twice).
 *     Video opens the player with its video panel (../breakup/replay-video.js).
 *   - THE STORE: IndexedDB on this device, the samples as typed arrays (24
 *     bytes each: time, position, attitude in int16), the list's lines in a
 *     store of their own so listing reads no samples.
 *   - PLAYBACK: ../breakup.js startFlightReplay — the aeroplane flown along
 *     its recorded path (a curve through the samples) through the world as it
 *     is now. The model is the flying one when it is the same aeroplane and
 *     whole; otherwise one built for the recording, for the while.
 *
 * The look is the pause card's own (.pause-card, .pause-actions, .pause-more,
 * .ghost, button.primary): the few lines of CSS below only place it.
 */

import * as THREE from '../../vendor/three.module.js';
import { extLayer } from '../../game/extensions.js';
import { createAircraftModel } from '../../aircraft/model-adapter.js';
import { getAircraft } from '../../aircraft/types.js';
import { keyName } from '../../flight/input.js';

let A = null;
export function attach(api) {
  A = api;
}

const DB_NAME = 'ifs-flight-recordings';
const U = { card: null, wrap: null, timer: 0, cur: null, db: null, dbP: null, playing: null, list: [], confirm: null, stats: { offers: 0, saves: 0, discards: 0, views: 0, deletes: 0, videos: 0, failed: 0 } };

const CSS = `
.rec-wrap{position:absolute;inset:0;pointer-events:none;z-index:44}
.rec-wrap.is-modal{display:grid;place-items:center}
.rec-wrap[hidden],html.is-replaying .rec-wrap{display:none}
.rec-card{position:absolute;left:50%;top:max(12px,calc(var(--top-b,0px) + 10px));transform:translateX(-50%);width:min(400px,94vw);text-align:left;pointer-events:auto}
.rec-wrap.is-modal .rec-card{position:static;transform:none}
.rec-wrap.is-above .rec-card{top:12px}
.rec-wrap.is-modal .rec-card,.rec-wrap.is-above .rec-card{background:#0d1626;border:1px solid var(--glass-line,rgba(255,255,255,.16));box-shadow:0 18px 44px rgba(0,0,0,.6)}
.rec-card p{margin:0 0 12px;color:var(--text-dim)}
.rec-card .pause-actions{display:grid;grid-template-columns:repeat(3,1fr)}
.rec-card button,.rec-row button{min-height:48px}
.rec-row{flex-wrap:wrap;cursor:default}
.rec-acts{display:flex;gap:6px;flex-wrap:wrap}
`;

function style() {
  if (typeof document === 'undefined' || document.getElementById('rec-style')) return;
  const st = document.createElement('style');
  st.id = 'rec-style';
  st.textContent = CSS;
  document.head.appendChild(st);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const touch = (sim) => !!((sim && sim.touch) || (typeof document !== 'undefined' && document.documentElement.classList.contains('is-touch-device')));
const tap = (sim) => (touch(sim) ? 'Tap' : 'Click');

/** The bytes a recording takes (the samples; its line in the list is a few dozen more). */
export function sizeOf(rec) {
  return (rec.t ? rec.t.byteLength : 0) + (rec.pos ? rec.pos.byteLength : 0) + (rec.rot ? rec.rot.byteLength : 0);
}

export function prettySize(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}

function line(rec) {
  const d = new Date(rec.at || Date.now());
  const when = `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  return { title: `${rec.typeName} · ${rec.where}`, sub: `${when} · ${A.clock(rec.dur)} · ${prettySize(rec.bytes || sizeOf(rec))}` };
}

/* ------------------------------------------------------------------ *
 * The store
 * ------------------------------------------------------------------ */

function req(r) {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function db() {
  if (U.db) return Promise.resolve(U.db);
  if (!U.dbP) {
    U.dbP = new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') {
        rej(new Error('no IndexedDB'));
        return;
      }
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        const d = open.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id', autoIncrement: true });
        if (!d.objectStoreNames.contains('data')) d.createObjectStore('data', { keyPath: 'id' });
      };
      open.onsuccess = () => {
        U.db = open.result;
        res(U.db);
      };
      open.onerror = () => rej(open.error);
      open.onblocked = () => rej(new Error('blocked'));
    });
    U.dbP.catch(() => {
      U.dbP = null;
    });
  }
  return U.dbP;
}

export async function saveRec(rec) {
  const d = await db();
  const bytes = sizeOf(rec);
  const meta = { typeId: rec.typeId, typeName: rec.typeName, where: rec.where, map: rec.map, at: rec.at, dur: rec.dur, n: rec.n, hz: rec.hz, origin: rec.origin, bytes };
  const tx = d.transaction(['meta', 'data'], 'readwrite');
  const id = await req(tx.objectStore('meta').add(meta));
  tx.objectStore('data').put({ id, t: rec.t, pos: rec.pos, rot: rec.rot, cuts: rec.cuts || [] });
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('aborted'));
  });
  return { ...meta, id };
}

export async function listRecs() {
  const d = await db();
  const all = await req(d.transaction('meta').objectStore('meta').getAll());
  return all.sort((a, b) => b.at - a.at);
}

export async function loadRec(id) {
  const d = await db();
  const tx = d.transaction(['meta', 'data']);
  const [meta, data] = await Promise.all([req(tx.objectStore('meta').get(id)), req(tx.objectStore('data').get(id))]);
  if (!meta || !data) return null;
  return { ...meta, t: data.t, pos: data.pos, rot: data.rot, cuts: data.cuts || [] };
}

export async function deleteRec(id) {
  const d = await db();
  const tx = d.transaction(['meta', 'data'], 'readwrite');
  tx.objectStore('meta').delete(id);
  tx.objectStore('data').delete(id);
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}

/* ------------------------------------------------------------------ *
 * Playback
 * ------------------------------------------------------------------ */

/** The samples as the replay's frames: { t, pos, quat, cut }, a curve through them (frames.smooth). */
export function framesOf(rec) {
  const o = rec.origin || [0, 0, 0];
  const cuts = new Set(rec.cuts || []);
  const out = new Array(rec.n);
  for (let i = 0; i < rec.n; i++) {
    const q = new THREE.Quaternion(rec.rot[i * 4] / 32767, rec.rot[i * 4 + 1] / 32767, rec.rot[i * 4 + 2] / 32767, rec.rot[i * 4 + 3] / 32767).normalize();
    out[i] = { t: rec.t[i], pos: new THREE.Vector3(rec.pos[i * 3] + o[0], rec.pos[i * 3 + 1] + o[1], rec.pos[i * 3 + 2] + o[2]), quat: q, cut: cuts.has(i) };
  }
  out.smooth = true;
  return out;
}

const GHOSTS = new Map();

/** Which model flies it: the flying one if it is this aeroplane and whole, else one built for it (kept for the session). */
function modelFor(sim, rec) {
  const own = sim.aircraftType && sim.aircraftType.id === rec.typeId && sim.model && sim.model.parent && sim.aircraft && !sim.aircraft.crashed;
  if (own) return { model: sim.model, ghost: false, span: null };
  let g = GHOSTS.get(rec.typeId);
  if (!g) {
    const type = getAircraft(rec.typeId);
    const model = createAircraftModel({ type });
    model.name = 'flight-recorder:ghost';
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    g = { model, span: Math.max(4, size.x, size.z) };
    GHOSTS.set(rec.typeId, g);
  }
  return { model: g.model, ghost: true, span: g.span };
}

/** The game can show it now: in flight, behind the pause card or behind a crash card (there is a world and a camera). */
export function canView(sim) {
  return !!(sim && sim.scene && sim.camera && (sim.state === 'flying' || sim.state === 'paused' || sim.state === 'debrief'));
}

/**
 * Play a recording. `back`: what comes back when it closes — 'card' (the
 * stop card) or 'list' (the pause sheet's Recordings). `video`: open the
 * player's video panel straight away.
 */
export async function play(sim, rec, back = 'card', video = false) {
  if (!canView(sim) || !rec || rec.n < 2) return false;
  const bu = await import('../breakup.js');
  const { model, ghost, span } = modelFor(sim, rec);
  if (back === 'card') U.held = true;
  syncCard();
  const ok = bu.startFlightReplay(sim, {
    frames: framesOf(rec),
    model,
    ghost,
    span,
    typeId: rec.typeId,
    title: line(rec).title,
    onEnd: () => {
      U.playing = null;
      U.held = false;
      if (back === 'card') syncCard();
      else if (back === 'list' && sim.state === 'paused' && sim.menus) {
        sim.menus.show('pause');
        sim.menus.openPauseSheet('flight');
      }
    },
  });
  if (!ok) {
    U.held = false;
    syncCard();
    return false;
  }
  U.playing = { back, video };
  U.stats.views++;
  if (video) {
    U.stats.videos++;
    try {
      const pl = await bu.loadReplayPlayer();
      pl.openVideo(true);
    } catch (e) {
      /* the player's own message says so */
    }
  }
  return true;
}

/* ------------------------------------------------------------------ *
 * The card
 * ------------------------------------------------------------------ */

const HEAD = {
  user: 'Recording stopped',
  cap: '20:00 reached',
  crash: 'Recording stopped',
  quit: 'Your recording',
  reset: 'Recording stopped',
  map: 'Recording stopped',
};
const WHY = {
  cap: 'That is the longest a recording can be.',
  crash: 'It stopped when you crashed.',
  quit: 'It stopped when you left the flight.',
  reset: 'It stopped when the flight was reset.',
  map: 'It stopped when a new flight began.',
};

function closeCard() {
  if (U.wrap) U.wrap.remove();
  if (U.timer) clearInterval(U.timer);
  if (U.outside) document.removeEventListener('pointerdown', U.outside, true);
  U.outside = null;
  U.timer = 0;
  U.wrap = null;
  U.card = null;
  U.cur = null;
  U.confirm = null;
  U.held = false;
}

/**
 * Where the card stands, and whether it shows. In flight: a small card at the
 * top, the game going on round it. Over a crash card: above it when there is
 * room (the crash card stands at the foot of the screen), so nothing of it is
 * covered. Over the pause card, the menu, or a crash card that fills the
 * screen: in the middle. It is never a veil: a click that is not on the card
 * goes to what is under it (the wrap takes no pointer events), so "Watch the
 * replay", "Reset on the runway", "Resume" and "More options" all work with
 * the card up. Not while a replay plays or the rescue is watched; and after a
 * crash, not until the crash card is up (the wreck's own shot comes first).
 *
 * A SAVED card has nothing left to ask. Saved in flight, it goes when a menu
 * comes up over it (it stood on the pause card, in the way of the very "More
 * options" it had just pointed at); saved over a menu, it goes with the next
 * tap that is not on it.
 */
function syncCard() {
  const C = U.cur;
  const w = U.wrap;
  if (!C || !w) return;
  const sim = C.sim;
  const st = sim && sim.state;
  if (C.saved && C.savedIn === 'flying' && st !== 'flying' && !U.held) {
    closeCard();
    return;
  }
  const watching = st === 'debrief' && sim.menus && !sim.menus.current;
  // Reset or restarted inside the wait for the crash card: there is no crash card coming, the card shows now.
  const early = C.why === 'crash' && st === 'flying' && !!(sim.aircraft && sim.aircraft.crashed);
  const hide = !!(U.held || watching || early);
  if (w.hidden !== hide) w.hidden = hide;
  const over = st !== 'flying';
  const above = over && !hide && roomAbove(sim);
  const modal = over && !above;
  if (w.classList.contains('is-above') !== above) w.classList.toggle('is-above', above);
  if (w.classList.contains('is-modal') !== modal) w.classList.toggle('is-modal', modal);
  if (C.viewable !== canView(sim)) paintCard();
}

/** Over a crash card: is there room for this card above it? (It stands at the foot of the screen; on a phone it fills it.) */
function roomAbove(sim) {
  try {
    if (!sim || sim.state !== 'debrief' || !sim.menus || sim.menus.current !== 'debrief' || !U.card) return false;
    const under = sim.menus.screens && sim.menus.screens.debrief && sim.menus.screens.debrief.querySelector('.pause-card');
    if (!under || !under.getBoundingClientRect) return false;
    const top = under.getBoundingClientRect().top;
    const h = U.card.getBoundingClientRect().height;
    return h > 0 && top >= 12 + h + 8;
  } catch (e) {
    return false;
  }
}

/**
 * The pause card's colours are the menu layer's own custom properties (styles/main.css, v81.4): the card
 * stands over the HUD, outside that layer, so it takes them from it — the same glass, line, text and blue.
 */
const THEME = ['--accent', '--game-accent', '--glass', '--glass-line', '--panel-line', '--text', '--text-dim', '--on-accent'];
function themeFrom(sim, el) {
  try {
    const layer = (sim && sim.menus && sim.menus.layer) || document.querySelector('.menu-layer');
    if (!layer) return;
    const cs = getComputedStyle(layer);
    for (const k of THEME) {
      const v = cs.getPropertyValue(k).trim();
      if (v) el.style.setProperty(k, v);
    }
  } catch (e) {
    /* the defaults */
  }
}

/** Offer the card for a recording that has just stopped. */
export function offer(sim, rec, why = 'user') {
  if (typeof document === 'undefined') return null;
  style();
  closeCard();
  U.stats.offers++;
  U.cur = { rec, why, saved: null, sim };
  const wrap = document.createElement('div');
  wrap.className = 'rec-wrap';
  const card = document.createElement('div');
  card.className = 'pause-card rec-card';
  card.dataset.recCard = '';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Flight recording');
  themeFrom(sim, card);
  wrap.appendChild(card);
  extLayer().appendChild(wrap);
  U.wrap = wrap;
  U.card = card;
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    const act = b.dataset.rec;
    if (act === 'view') play(sim, rec, 'card');
    else if (act === 'save') saveCurrent();
    else if (act === 'discard') discardCurrent();
    else if (act === 'close') closeCard();
  });
  // Mouse flying holds the pointer captured (no cursor, every click the canvas's): the card needs it back.
  freePointer();
  // A tap that is not on a saved card closes it (and lands where it was aimed: the wrap takes no clicks).
  U.outside = (e) => {
    const C = U.cur;
    if (!C || !C.saved || !U.card || U.card.contains(e.target) || U.wrap.hidden) return;
    if (C.sim && C.sim.state !== 'flying') closeCard();
  };
  document.addEventListener('pointerdown', U.outside, true);
  paintCard();
  syncCard();
  U.timer = setInterval(syncCard, 250);
  return card;
}

/** Let go of a captured pointer (flight/input.js lockPointer): a card with buttons is up. */
function freePointer() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  } catch (e) {
    /* nothing was captured */
  }
}

/** A new recording has started: a card that only says "Saved" has had its say. */
export function closeSaved() {
  if (U.cur && U.cur.saved && !U.held) closeCard();
}

function paintCard() {
  const C = U.cur;
  if (!C || !U.card) return;
  const { rec, why, saved, sim } = C;
  const l = line(rec);
  const viewable = canView(sim);
  C.viewable = viewable;
  const note = saved
    ? `Saved (${prettySize(saved.bytes)}). Watch it again any time: Pause → More options → Flight → Recordings.`
    : C.error || `${WHY[why] ? `${WHY[why]} ` : ''}${viewable ? '' : 'Save it to watch in your next flight (Pause → More options → Recordings).'}`;
  const discardWords = U.confirm === 'discard' ? `${tap(sim)} again to discard` : 'Discard';
  U.card.innerHTML = `
    <h2>${esc(saved ? 'Saved' : HEAD[why] || HEAD.user)}</h2>
    <p><strong>${esc(l.title)}</strong><br>${esc(l.sub)}</p>
    ${note.trim() ? `<p data-rec-note>${esc(note.trim())}</p>` : ''}
    <div class="pause-actions">
      <button class="primary" data-rec="view"${viewable ? '' : ' disabled'}>View</button>
      ${saved ? '<button data-rec="close">Close</button>' : `<button data-rec="save">Save</button><button data-rec="discard">${esc(discardWords)}</button>`}
    </div>`;
}

async function saveCurrent() {
  const C = U.cur;
  if (!C || C.saved || C.saving) return;
  C.saving = true;
  try {
    C.saved = await saveRec(C.rec);
    C.savedIn = C.sim && C.sim.state === 'flying' ? 'flying' : 'menu';
    C.error = '';
    U.stats.saves++;
  } catch (e) {
    U.stats.failed++;
    C.error = "This browser wouldn't save it (private browsing, or the device is full). View it now instead.";
  }
  C.saving = false;
  U.confirm = null;
  if (U.cur === C) {
    paintCard();
    syncCard();
  }
  paintList(C.sim);
}

function discardCurrent() {
  if (U.confirm !== 'discard') {
    U.confirm = 'discard';
    paintCard();
    return;
  }
  U.stats.discards++;
  closeCard();
}

/* ------------------------------------------------------------------ *
 * The list (Pause → More options → Flight → Recordings)
 * ------------------------------------------------------------------ */

export async function paintList(sim) {
  const host = typeof document !== 'undefined' && document.querySelector('[data-pause-item="recordings"]');
  if (!host) return;
  style();
  const list = host.querySelector('[data-rec-list]');
  const note = host.querySelector('[data-rec-note]');
  let recs = [];
  let broken = false;
  try {
    recs = await listRecs();
  } catch (e) {
    broken = true;
  }
  U.list = recs;
  const total = recs.reduce((t, r) => t + (r.bytes || 0), 0);
  const key = touch(sim) ? 'tap Record flight in the ⋯ tray' : `press ${keyName('flightRecord', sim)} or use Record flight in the ⋯ tray`;
  note.textContent = broken
    ? "Saved flights aren't available in this browser (private browsing?)."
    : recs.length
      ? `${recs.length} saved on this device · ${prettySize(total)}. Up to 20 minutes each.`
      : `Nothing saved yet. To record a flight, ${key}; up to 20 minutes.`;
  if (!host.dataset.recWired) {
    host.dataset.recWired = '1';
    list.addEventListener('click', (e) => onListClick(sim, e));
  }
  list.innerHTML = recs.map((r) => {
    const l = line(r);
    const del = U.confirm === `del:${r.id}` ? `${tap(sim)} again to delete` : 'Delete';
    return `<div class="pause-more rec-row" data-rec-id="${r.id}">
      <span><strong>${esc(l.title)}</strong><em>${esc(l.sub)}</em></span>
      <div class="rec-acts"><button class="ghost" data-rec="watch">Watch</button><button class="ghost" data-rec="video">Video</button><button class="ghost" data-rec="delete">${esc(del)}</button></div>
    </div>`;
  }).join('');
}

async function onListClick(sim, e) {
  const b = e.target.closest('button[data-rec]');
  const row = e.target.closest('[data-rec-id]');
  if (!b || !row) return;
  b.blur();
  const id = Number(row.dataset.recId);
  const act = b.dataset.rec;
  if (act === 'delete') {
    if (U.confirm !== `del:${id}`) {
      U.confirm = `del:${id}`;
      paintList(sim);
      return;
    }
    U.confirm = null;
    try {
      await deleteRec(id);
      U.stats.deletes++;
    } catch (err) {
      U.stats.failed++;
    }
    paintList(sim);
    return;
  }
  U.confirm = null;
  let rec = null;
  try {
    rec = await loadRec(id);
  } catch (err) {
    rec = null;
  }
  if (!rec) {
    U.stats.failed++;
    paintList(sim);
    return;
  }
  play(sim, rec, 'list', act === 'video');
}

/** For the tests and the console. */
export function debug() {
  return {
    card: U.card ? { shown: U.card.isConnected && !U.wrap.hidden && !document.documentElement.classList.contains('is-replaying'), modal: U.wrap.classList.contains('is-modal'), above: U.wrap.classList.contains('is-above'), head: (U.card.querySelector('h2') || {}).textContent, text: U.card.textContent.replace(/\s+/g, ' ').trim(), why: U.cur && U.cur.why, saved: U.cur && U.cur.saved ? U.cur.saved.id : null } : null,
    list: U.list.map((r) => ({ id: r.id, dur: r.dur, bytes: r.bytes, typeId: r.typeId, n: r.n })),
    playing: U.playing,
    stats: { ...U.stats },
    ghosts: [...GHOSTS.keys()],
    saveRec,
    listRecs,
    loadRec,
    deleteRec,
    framesOf,
    play,
    offer,
    paintList,
    closeCard,
    async clearAll() {
      for (const r of await listRecs()) await deleteRec(r.id);
    },
  };
}
