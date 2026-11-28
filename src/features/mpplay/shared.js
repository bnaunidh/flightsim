/**
 * What the four "play together" features share — PvP (../pvp.js), bumping
 * (../bump.js), racing (../race.js) and the shared world (../mpworld.js):
 *
 *   - ride(sim): what this player is in right now, as one shape for an
 *     aeroplane, the helicopter, the boat and the car;
 *   - ghost(reason, on): the one "nobody can bump into or hit me" bit every
 *     snapshot carries (protocol.js). Each feature holds its own reasons —
 *     just arrived, tagged out, on the runway, racing — and the bit is on
 *     while any of them is;
 *   - the cartoon effects: puffs, stars, comic words ("POW!", "BONK!",
 *     "POOF!") and pellets, pooled and made once per world, one draw call a
 *     kind, nothing that looks like a real weapon or a real wound. The stars
 *     and the words are Comic effects (Settings → Graphics, off by default,
 *     render/comic.js): with it off they are never drawn, and a puff is a
 *     small grey smoke;
 *   - small sounds through the game's own mixer, quiet, and never unless the
 *     game's sound is on;
 *   - the chip row on the multiplayer badge, and a big card in the middle of
 *     the screen for a moment that matters (comic yellow with Comic effects
 *     on, a calm plain line with them off).
 */

import * as THREE from '../../vendor/three.module.js';
import { extLayer, registerExtension } from '../../game/extensions.js';
import { multiplayer } from '../multiplayer.js';
import { COMIC, wordFor } from '../../render/comic.js';
import { isHelicopter } from '../../aircraft/types.js';

export const mp = multiplayer;
export const ch = multiplayer.events;

/* ---- the ghost bit -------------------------------------------------------- */

const reasons = new Set();
export function ghost(reason, on) {
  if (on) reasons.add(reason);
  else reasons.delete(reason);
}
export function ghostReasons() {
  return [...reasons];
}
Object.defineProperty(multiplayer.extraFlags, 'ghost', { get: () => reasons.size > 0, enumerable: true, configurable: true });

/* ---- what this player is in -------------------------------------------------- */

const box = new THREE.Box3();
const sphere = new THREE.Sphere();
const radii = new Map();

/** Half the size of what is drawn, in metres, measured once per model. */
function radiusOfModel(model, key) {
  if (!model) return 6;
  if (radii.has(key)) return radii.get(key);
  let r = 6;
  try {
    box.setFromObject(model);
    if (!box.isEmpty()) {
      box.getBoundingSphere(sphere);
      r = Math.max(1.5, Math.min(60, sphere.radius));
    }
  } catch (e) {
    r = 6;
  }
  radii.set(key, r);
  return r;
}

/**
 * This player's ride, or null when there is nothing to fly: { kind: 'air' |
 * 'boat' | 'car', heli, obj (the aircraft or the vehicle), pos, vel, quat,
 * onGround, model, radius, type }.
 */
export function ride(sim) {
  if (!sim) return null;
  if (sim.mode === 'drive' && sim.vehicle) {
    const v = sim.vehicle;
    const kind = v.spec && v.spec.kind === 'car' ? 'car' : 'boat';
    return { kind, heli: false, obj: v, pos: v.pos, vel: v.vel, quat: v.quat, onGround: true, model: sim.vehicleModel || null, radius: radiusOfModel(sim.vehicleModel, kind), type: kind };
  }
  const ac = sim.aircraft;
  if (!ac || !ac.pos) return null;
  const type = sim.aircraftType ? sim.aircraftType.id : 'skylark';
  // Any rotorcraft, not only the Skyhook: a knocked-down Apache comes back in a
  // hover like the Skyhook does (pvp.js), not at a plane's 260 m and cruise speed.
  return { kind: 'air', heli: isHelicopter(sim.aircraftType), obj: ac, pos: ac.pos, vel: ac.vel, quat: ac.quat, onGround: !!ac.onGround, model: sim.model || null, radius: radiusOfModel(sim.model, `air:${type}`), type };
}

const FWD = new THREE.Vector3();
/** Which way a quaternion's nose points (the game's models face -Z). */
export function forwardOf(q, out = FWD) {
  return out.set(0, 0, -1).applyQuaternion(q);
}

/** In a game with others, and past the loading. */
export function inGame() {
  return !!(multiplayer.role && multiplayer.ready && ch.active);
}

/** A player's name and colour, as the roster has them (list-built usernames: safe to show). */
export function who(id) {
  const p = ch.players().find((x) => x.id === id);
  return p ? { id, name: p.name, colour: p.colour, me: !!p.me } : { id, name: 'Somebody', colour: '#c9d6e8', me: false };
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/* ---- sounds ------------------------------------------------------------------ */

/**
 * Quiet cartoon noises through the game's own alert voice — which honours
 * the mute key and the sound sliders — and nothing at all when the game has
 * no sound running. `what`: 'pew' 'ding' 'pop' 'bonk' 'beep' 'go' 'gate'.
 */
export function blip(sim, what) {
  const a = sim && sim.audio;
  const al = a && a.available && a.alerts;
  if (!al || typeof al._note !== 'function') return false;
  try {
    switch (what) {
      case 'pew': al._note(0, 1500, 0.07, 0.025, 'square', 700); break;
      case 'ding': al._note(0, 1320, 0.09, 0.05, 'sine'); al._note(0.08, 1760, 0.12, 0.05, 'sine'); break;
      case 'pop': al._note(0, 520, 0.08, 0.08, 'triangle', 1400); al._note(0.1, 1400, 0.45, 0.05, 'sine', 300); break;
      case 'bonk': if (al.thud) al.thud(); else al._note(0, 140, 0.15, 0.1, 'sine', 70); break;
      case 'beep': al._note(0, 880, 0.14, 0.07, 'sine'); break;
      case 'go': al._note(0, 1320, 0.4, 0.08, 'sine'); break;
      case 'gate': al._note(0, 988, 0.08, 0.05, 'sine'); al._note(0.07, 1319, 0.1, 0.05, 'sine'); break;
      default: return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

/* ---- cartoon effects: ./toon.js (re-exported here) ----------------------------- */

import { toon, Toon, SMOKE_PUFF } from './toon.js';
export { toon, Toon, SMOKE_PUFF };

/* ---- the screen ---------------------------------------------------------------- */

const STYLE_ID = 'ifs-mpplay-style';
const CSS = `
.mpp-chip { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
/* A compact row on a laptop — the badge stays small by the minimap; a finger-sized one on a touch screen (ui.js). */
.mp-hud button.mpp-chip { padding: 3px 9px; font-size: 12px; }
.is-touch-device .mp-hud button.mpp-chip { padding: 8px 12px; font-size: 13.5px; }
.mp-hud .mpp-chip.is-hot { background: rgba(255, 122, 89, 0.28); border-color: rgba(255, 122, 89, 0.8); }
.mp-hud .mpp-chip.is-armed { background: rgba(255, 210, 63, 0.22); border-color: rgba(255, 210, 63, 0.7); }
.mpp-hearts { color: #ff6b8b; letter-spacing: 1px; font-size: 12px; }
.mpp-hearts s { color: rgba(255, 255, 255, 0.28); text-decoration: none; }
.mpp-menu { position: absolute; right: 0; z-index: 3; display: flex; flex-direction: column; gap: 4px; min-width: 220px; max-width: 280px;
  padding: 8px; border-radius: 12px; background: rgba(10, 17, 30, 0.94); border: 1px solid var(--panel-line); box-shadow: var(--shadow); pointer-events: auto; }
.mpp-menu[hidden] { display: none !important; }
.mpp-menu.is-up { bottom: calc(100% + 8px); }
.mpp-menu.is-down { top: calc(100% + 8px); }
.mp-hud .mpp-menu button { text-align: left; display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 1px 8px; align-items: center; padding: 6px 8px; }
.mpp-menu button b { font-weight: 650; }
.mpp-menu button small { grid-column: 2; color: var(--text-dim); font-size: 11px; line-height: 1.25; white-space: normal; }
.mpp-menu h5 { margin: 0 2px 4px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); }
.mpp-menu p { margin: 2px 4px 0; font-size: 11px; color: var(--text-dim); }
.mpp-board { width: 100%; display: flex; flex-direction: column; gap: 2px; font-size: 12px; padding-top: 4px; border-top: 1px solid var(--panel-line); }
.mpp-board[hidden] { display: none; }
.mpp-board .mpp-row { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; gap: 6px; align-items: center; }
.mpp-board .mpp-row.is-me b { color: var(--accent); }
.mpp-board .mpp-row.is-down { opacity: 0.5; }
.mpp-board i { width: 9px; height: 9px; border-radius: 50%; display: block; }
.mpp-board b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mpp-board em { font-style: normal; font-weight: 700; font-variant-numeric: tabular-nums; }
.mpp-board h6 { margin: 0; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-dim); display: flex; justify-content: space-between; }
.mpp-card { position: fixed; left: 50%; top: 24%; transform: translate(-50%, -50%) scale(0.9); z-index: 31; pointer-events: none; text-align: center;
  font-family: "Arial Black", Impact, var(--font), sans-serif; opacity: 0; transition: opacity 0.18s, transform 0.18s; }
.mpp-card.is-on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.mpp-card strong { display: block; font-size: clamp(30px, 6.5vw, 64px); line-height: 1; color: #ffd23f; letter-spacing: 0.02em;
  -webkit-text-stroke: 2px #1b1030; text-shadow: 0 4px 0 #1b1030, 0 8px 22px rgba(0,0,0,0.45); }
.mpp-card.is-plain { font-family: var(--font), sans-serif; }
.mpp-card.is-plain strong { font-size: clamp(28px, 5vw, 52px); font-weight: 700; letter-spacing: 0; color: #fff; -webkit-text-stroke: 0;
  text-shadow: 0 2px 14px rgba(0,0,0,0.6); }
.mpp-card span { display: inline-block; margin-top: 8px; font-family: var(--font), sans-serif; font-weight: 700; font-size: clamp(14px, 2.2vw, 20px);
  color: #fff; background: rgba(10, 17, 30, 0.72); padding: 5px 12px; border-radius: 999px; }
.mpp-feed { position: fixed; left: 16px; top: 38%; z-index: 30; pointer-events: none; display: flex; flex-direction: column; gap: 4px; max-width: min(320px, 60vw); }
.mpp-feed div { font: 600 12.5px var(--font), sans-serif; color: #fff; background: rgba(10, 17, 30, 0.7); padding: 4px 9px; border-radius: 9px;
  transition: opacity 0.5s; display: flex; align-items: center; gap: 6px; }
.mpp-feed div i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.mpp-feed div.is-old { opacity: 0; }
`;

export function injectStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  document.head.appendChild(st);
}

/** The chip row on the multiplayer badge, or null outside a game. */
export function chipRow() {
  const hud = multiplayer.hud;
  return hud && hud.ext ? hud.ext : null;
}

/** A button on the badge's chip row, made once; `order` keeps PvP, Summon and Race in that order. */
export function chip(id, order, onClick) {
  const row = chipRow();
  if (!row) return null;
  let b = row.querySelector(`[data-mpp-chip="${id}"]`);
  if (!b) {
    injectStyle();
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'mpp-chip';
    b.dataset.mppChip = id;
    b.style.order = String(order);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick(e);
    });
    row.appendChild(b);
  }
  if (row.hidden) row.hidden = false;
  return b;
}

let card = null;
let cardTimer = null;
/**
 * The big card in the middle of the screen: a word and a line under it. With
 * Comic effects on it is the yellow outlined comic card; with them off, a
 * comic word ("BONK!", "TAGGED!") is put in plain words ("Mid-air collision",
 * "Tagged out") and the card is a calm plain panel in the game's own font.
 */
export function bigCard(word, line = '', secs = 1.8) {
  if (typeof document === 'undefined') return;
  injectStyle();
  if (!card) {
    card = document.createElement('div');
    card.className = 'mpp-card';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    card.innerHTML = '<strong></strong><span></span>';
    extLayer().appendChild(card);
  }
  card.querySelector('strong').textContent = wordFor(word);
  card.classList.toggle('is-plain', !COMIC.on);
  const sp = card.querySelector('span');
  sp.textContent = line;
  sp.hidden = !line;
  card.classList.add('is-on');
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => card && card.classList.remove('is-on'), secs * 1000);
}
export function bigCardText() {
  return card && card.classList.contains('is-on') ? card.textContent : '';
}

let feedEl = null;
/** A line in the corner feed — "Swift Falcon tagged Brave Otter" — for four seconds. */
export function feed(html, colour = null) {
  if (typeof document === 'undefined') return;
  injectStyle();
  if (!feedEl) {
    feedEl = document.createElement('div');
    feedEl.className = 'mpp-feed';
    feedEl.setAttribute('aria-live', 'polite');
    extLayer().appendChild(feedEl);
  }
  const d = document.createElement('div');
  d.innerHTML = `${colour ? `<i style="background:${esc(colour)}"></i>` : ''}<span>${html}</span>`;
  feedEl.appendChild(d);
  while (feedEl.children.length > 4) feedEl.firstChild.remove();
  setTimeout(() => d.classList.add('is-old'), 4000);
  setTimeout(() => d.remove(), 4600);
}
export function feedLines() {
  return feedEl ? [...feedEl.children].map((d) => d.textContent) : [];
}

/* ---- one extension carries the effects for all four ----------------------------- */

registerExtension({
  id: 'mpplay-fx',
  buildWorld(sim, group) {
    toon.build(group);
  },
  update(sim, dt) {
    toon.update(dt, sim.camera);
    // Hidden with the rest of the interface (U), for a clean screenshot.
    const hide = !!(sim.hud && sim.hud.hidden);
    if (feedEl && feedEl.hidden !== hide) feedEl.hidden = hide;
    if (card && card.hidden !== hide) card.hidden = hide;
  },
  stop(sim, why) {
    if (why !== 'airport') toon.clear();
  },
});
