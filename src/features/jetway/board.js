/**
 * The aeroplane's door at the end of a jet bridge.
 *
 * Standing in the cab's mouth there is a small menu — Fly as pilot, Fly as
 * co-pilot (features/copilot: the right-hand seat, an AI captain flying a
 * short trip; greyed "single pilot" in a type flown by one), and Fly as
 * passenger (features/passenger: the boarding pass, then a seat in the cabin
 * while the crew flies; greyed in a type with no cabin) — and one thing to do as pilot,
 * on E (or a tap on the prompt, the Use button, or the menu's own button) and
 * on O like every other way of getting in:
 *
 *   YOUR OWN AEROPLANE, docked here: back into its seat by onFoot's own
 *   hand-back (onFoot.end), so every rule about that still holds.
 *
 *   ONE OF THE AIRPORT'S, parked on the stand (world/apron.js bakes those into
 *   an instanced prop): a new Free Flight in that type, put down exactly where
 *   the prop stands, engines off, as a start at a gate is — and the prop is
 *   put away while you have it (its instance scaled to nothing, the stand's
 *   `parked` cleared so the bridge follows YOUR aeroplane and swings home when
 *   you leave). The next flight that is not this one puts it back.
 */
import * as THREE from '../../vendor/three.module.js';
import { onFoot } from '../onfoot.js';
import { keyName } from '../../flight/input.js';
import { getAircraft } from '../../aircraft/types.js';
import { inGame } from '../mpplay/shared.js';
import { extLayer } from '../../game/extensions.js';
import { spawnFuel } from '../spawns.js';
import { CAB_MOUTH } from './shape.js';
import { seatWhy, flyAsCopilot } from '../copilot/hook.js';
import { paxWhy, offerPass } from '../passenger/hook.js';

/** Metres from the cab's mouth: the door can be used. */
const REACH = 2.2;

const B = {
  sim: null,
  el: null,
  shown: '',
  /** The parked airliner the player has taken: { st, tg, p, saved }. */
  taken: null,
  busy: false,
  /** Set while our own startMode runs, so our own hook does not undo the take. */
  taking: false,
  /** A taken prop to put away again once a rebuilt world has parked it afresh: { number, typeId, tries }. */
  again: null,
  stats: { own: 0, parked: 0 },
};

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

/* ------------------------------------------------------------------ */
/* What is at this door                                                */
/* ------------------------------------------------------------------ */

function typeAt(sim, A) {
  if (A.who === 'player') return sim.aircraftType || null;
  const tg = A.b.st.parked;
  return tg && tg.info ? getAircraft(tg.info.typeId) : null;
}

/** Why the airport's own aeroplane cannot be taken just now, or ''. */
function whyNot(sim, A) {
  if (A.who !== 'parked') return '';
  if (sim.mode !== 'free') return 'Boarding is closed during this flight';
  try {
    if (inGame()) return 'Boarding is closed in a shared game';
  } catch (e) {
    /* no multiplayer here */
  }
  const t = typeAt(sim, A);
  return t && t.id === A.b.st.parked.info.typeId ? '' : 'This aeroplane is not ready';
}

/**
 * Metres from the aeroplane's door, for a walker in the cab's front half: an
 * aeroplane's own box (as wide as its widest frame) can stop you a metre
 * short of a door in its tapering nose. Out of reach from anywhere else.
 */
function nearDoor(A, w) {
  const c = A.shape.cab;
  const a = c.along(w.x, w.z);
  if (a < 0.3 || Math.abs(c.across(w.x, w.z)) > c.hw) return 99;
  return Math.max(0, CAB_MOUTH - 0.2 - a);
}

/* ------------------------------------------------------------------ */
/* Into the seat                                                       */
/* ------------------------------------------------------------------ */

/** The prop on this stand away, and the stand the player's. */
function hideProp(sim, st) {
  const ap = sim.apron;
  const p = ap && Array.isArray(ap.parked) ? ap.parked.find((q) => q.stand === st) : null;
  const tg = st.parked;
  if (!p || !tg) return false;
  const saved = [];
  for (const m of p.meshes) {
    m.getMatrixAt(p.index, _m);
    saved.push(_m.clone());
    m.setMatrixAt(p.index, ZERO);
    m.instanceMatrix.needsUpdate = true;
  }
  st.parked = null;
  /*
   * The stand is the player's now, as a stand whose airliner was never drawn
   * is (airport-layout.js standTaken): the ground crew can be called to it and
   * the tug will push back from it. So the crew that was working the prop
   * stands down — its vehicles away, its lift and baggage train stopped —
   * rather than have the called crew park on top of it.
   */
  const lay = ap.lay;
  const undrawn = !!(lay && lay.undrawn && !lay.undrawn.has(st));
  if (undrawn) lay.undrawn.add(st);
  const crew = (ap.crews || []).find((c) => c.tg === tg && c.state === 'working') || null;
  const gear = [];
  if (crew && ap.meshes) {
    for (const [kind, v] of Object.entries(crew.v)) {
      for (const i of Array.isArray(v) ? v : [v]) {
        // (`cones` and `carts` are lists of the kinds 'cone' and 'cart'.)
        const mesh = ap.meshes[kind] || ap.meshes[kind.replace(/s$/, '')];
        if (!mesh || i == null) continue;
        mesh.getMatrixAt(i, _m);
        gear.push({ mesh, i, m: _m.clone() });
        mesh.setMatrixAt(i, ZERO);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    crew.state = 'stood-down';
    for (const k of Object.values(crew.beacons || {})) if (typeof ap.moveBeacon === 'function') ap.moveBeacon(k, 0, -1e4, 0);
  }
  B.taken = { st, tg, p, saved, apron: ap, undrawn, crew, gear };
  return true;
}

/** The prop back on its stand, the bridge back on its door. */
export function restoreProp() {
  const t = B.taken;
  if (!t) return;
  B.taken = null;
  const sim = B.sim;
  const ap = sim && sim.apron;
  // Another world since: that one was built whole.
  if (!ap || ap !== t.apron || !ap.parked.includes(t.p)) return;
  t.p.meshes.forEach((m, i) => {
    m.setMatrixAt(t.p.index, t.saved[i]);
    m.instanceMatrix.needsUpdate = true;
  });
  t.st.parked = t.tg;
  if (t.undrawn && ap.lay && ap.lay.undrawn) ap.lay.undrawn.delete(t.st);
  for (const g of t.gear) {
    g.mesh.setMatrixAt(g.i, g.m);
    g.mesh.instanceMatrix.needsUpdate = true;
  }
  if (t.crew) {
    t.crew.state = 'working';
    if (t.crew.lift) t.crew.lift.posed = false;
    try {
      if (typeof ap.poseCrewStatic === 'function') ap.poseCrewStatic(t.crew);
    } catch (e) {
      /* the beacons come back with the next world */
    }
  }
  const b = ap.bridges.find((q) => q.st === t.st);
  if (b && typeof ap.dockTo === 'function') {
    ap.dockTo(b, t.tg);
    b.visitor = null;
    b.target = 1;
    b.ext = 1;
    b.dirty = true;
  }
}

async function takeParked(sim, A) {
  const st = A.b.st;
  const tg = st.parked;
  const typeId = tg.info.typeId;
  const pose = { x: tg.ox, z: tg.oz, heading: tg.heading };
  const ap = sim.apron;
  B.busy = true;
  B.taking = true;
  try {
    // A new flight in that type, as Free Flight starts one; the runway start, then moved (below) to the stand.
    await sim.startMode('free', { ...(sim.modeOpts || {}), aircraft: typeId, startAt: 'runway', taxi: false, airborne: false, loadingScreen: false });
  } finally {
    B.taking = false;
    B.busy = false;
  }
  if (!sim.aircraft || !sim.aircraftType || sim.aircraftType.id !== typeId || sim.apron !== ap || st.parked !== tg) return false;
  /*
   * In the paint the prop wears: it is that airline's aeroplane you walked
   * onto. A flight's own paint (sim.flightPaint, as a mission's is) ends
   * with the flight and is never saved over the player's choice.
   */
  const prop = ap.parked.find((q) => q.stand === st);
  const paint = prop ? String(prop.key || '').split('|')[1] : '';
  if (paint) {
    try {
      sim.flightPaint = paint;
      sim.aircraftType = null;
      sim.setAircraft(typeId);
    } catch (e) {
      console.warn('[jetway] the airline\'s paint would not go on; yours it is', e);
      sim.flightPaint = null;
      if (!sim.aircraftType) sim.setAircraft(typeId);
    }
    if (sim.hud && sim.hud.setAircraftName && sim.aircraftType) sim.hud.setAircraftName(sim.aircraftType.name);
  }
  const ac = sim.aircraft;
  if (!ac || !hideProp(sim, st)) return false;
  _v.set(pose.x, 0, pose.z);
  ac.reset({ pos: _v, headingDeg: pose.heading, speed: 0, altAGL: null, engineOn: false, fuel: spawnFuel({ kind: 'stand', id: `stand-${st.number}` }, typeId, null) });
  if (sim.input) {
    sim.input.throttleTarget = 0;
    if (sim.input.out) sim.input.out.throttle = 0;
  }
  if (sim.taxi && sim.taxi.active && sim.taxi.stop) sim.taxi.stop();
  // The bridge is on this door already: it is the player's now, and goes home when they do.
  const b = ap.bridges.find((q) => q.st === st);
  if (b) {
    b.visitor = 'player';
    b.vKey = typeId + (pose.x >> 0) + (pose.z >> 0);
    b.target = 1;
  }
  if (sim.rig && typeof sim.rig === 'object') {
    sim.rig.initialised = false;
    if (sim.rig.chaseVel && sim.rig.chaseVel.set) sim.rig.chaseVel.set(0, 0, 0);
  }
  const name = sim.aircraftType.name;
  if (sim.hud && typeof sim.hud.setObjective === 'function') sim.hud.setObjective(`Free Flight — ${name}`, `You boarded at gate ${st.number}. Call the ground crew for a pushback when you are ready.`);
  if (sim.hud && sim.hud.notify) sim.hud.notify(`You are the pilot of the ${name} at gate ${st.number}`, 'info', 4);
  B.stats.parked++;
  return true;
}

/** The paint on the airport's aeroplane at this stand (an airline's livery id), or null. */
function paintAt(sim, st) {
  const ap = sim.apron;
  const prop = ap && Array.isArray(ap.parked) ? ap.parked.find((q) => q.stand === st) : null;
  return prop ? String(prop.key || '').split('|')[1] || null : null;
}

/**
 * Fly as passenger: the boarding pass first (features/passenger), and its
 * BOARD takes the seat — this aeroplane, through the same way in as the
 * pilot's. `info`: a departures board's { flight, to }, kept on the pass.
 */
function boardPassenger(sim, A, info) {
  const t = typeAt(sim, A);
  const no = paxWhy(sim, t);
  if (no) return no === 'no passenger cabin' ? 'This aeroplane has no passenger cabin' : no;
  const st = A.b && A.b.st;
  if (A.who === 'player') {
    hideMenu();
    offerPass(sim, { from: 'door', typeId: t.id, gate: st ? st.number : '', airline: sim.flightPaint || null, ...(info || {}), go: () => {
      if (onFoot.active) onFoot.end(sim);
      return true;
    } });
    return '';
  }
  const why = whyNot(sim, A);
  if (why) return why;
  hideMenu();
  offerPass(sim, { from: 'door', typeId: t.id, gate: st.number, airline: paintAt(sim, st), ...(info || {}), go: () => takeParked(sim, A) });
  return '';
}

/** Fly as pilot — or, with `seat` 'copilot', as the first officer; 'passenger', in the cabin. Returns a line to say, or ''. */
export function board(sim, A, seat = 'pilot', info = null) {
  if (B.busy || !A || !A.who) return '';
  if (seat === 'passenger') return boardPassenger(sim, A, info);
  const copilot = seat === 'copilot';
  if (copilot) {
    const no = seatWhy(sim, typeAt(sim, A));
    if (no) return no === 'single pilot' ? 'This aeroplane is flown by one pilot' : no;
  }
  hideMenu();
  if (A.who === 'player') {
    // onFoot's own hand-back (the one O beside the aeroplane ends in): brakes, override, engines, the touch layer.
    B.stats.own++;
    onFoot.end(sim);
    if (copilot) flyAsCopilot(sim, { from: 'door' });
    return '';
  }
  const why = whyNot(sim, A);
  if (why) return why;
  takeParked(sim, A).then((ok) => {
    if (ok && copilot) flyAsCopilot(sim, { from: 'door' });
  }).catch((e) => {
    console.warn('[jetway] could not put you in that seat', e);
    if (sim.hud && sim.hud.notify) sim.hud.notify('That aeroplane will not start just now', 'warn', 3);
  });
  return '';
}

/* ------------------------------------------------------------------ */
/* The prompt, O, and the menu                                         */
/* ------------------------------------------------------------------ */

/** E: features/interact.js's candidate at the door. */
export function candidates(sim, A, w, add) {
  if (nearDoor(A, w) > REACH || B.busy) return;
  const t = typeAt(sim, A);
  add({
    id: 'jetway:pilot', label: `Fly as pilot${t ? ` — ${t.name}` : ''}`, short: 'Pilot', x: w.x, z: w.z, reach: REACH, look: 180,
    why: whyNot(sim, A),
    run: () => board(sim, A),
  });
}

/** O: the aeroplane at this door is something to get into. */
export function enterables(sim, A, w, add) {
  if (B.busy || whyNot(sim, A)) return;
  const d = nearDoor(A, w);
  if (d > REACH) return;
  const t = typeAt(sim, A);
  // Your own: from anywhere at the door, not only within onFoot's reach of the fuselage.
  add(A.who === 'player' ? 'the aeroplane' : `the ${t ? t.name : 'aeroplane'} as pilot`, d, () => board(sim, A));
}

const CSS = `
.jw-menu { position: absolute; left: 50%; bottom: 262px; transform: translateX(-50%); z-index: 4; display: none;
  background: rgba(12, 20, 34, 0.9); color: #f4f7fa; border: 1px solid rgba(242, 197, 61, 0.6); border-radius: 14px;
  padding: 10px 12px 12px; font: 600 14px/1.3 var(--font); text-align: center; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  max-width: min(520px, 92vw); pointer-events: auto; user-select: none; -webkit-user-select: none; }
.jw-menu.on { display: block; }
.of-off .jw-menu { display: none; }
.jw-menu h4 { margin: 0 0 8px; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #f2c53d; }
.jw-menu .row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.jw-menu button { min-width: 132px; min-height: 48px; padding: 6px 14px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.25);
  background: #f2c53d; color: #1a1d20; font: 700 15px/1.2 var(--font); cursor: pointer; touch-action: manipulation; }
.jw-menu button:active { transform: scale(0.97); }
.jw-menu button[disabled] { background: rgba(255, 255, 255, 0.08); color: rgba(244, 247, 250, 0.55); cursor: default; }
.jw-menu button small { display: block; font-weight: 600; font-size: 11px; opacity: 0.85; }
.jw-menu kbd { display: inline-block; min-width: 1.3em; padding: 0 6px; margin-left: 4px; border-radius: 5px; background: #1a1d20; color: #f2c53d;
  font-family: inherit; font-weight: 800; font-size: 12px; }
@media (max-height: 520px) { .jw-menu { bottom: auto; top: 64px; } }
`;

/** The door menu's look, once: the terminal's departures menu (terminal/activities.js) is the same card. */
export function addMenuCss() {
  if (typeof document === 'undefined' || !document.head || document.getElementById('jw-menu-css')) return;
  const style = document.createElement('style');
  style.id = 'jw-menu-css';
  style.textContent = CSS;
  document.head.appendChild(style);
}

function build() {
  if (B.el || typeof document === 'undefined' || !document.createElement) return B.el;
  addMenuCss();
  const el = document.createElement('div');
  el.className = 'jw-menu';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Board the aircraft');
  // In the walker's own layer, so it leaves the screen with the rest of it (pause, menus).
  const root = document.querySelector('.of-root') || extLayer();
  root.appendChild(el);
  el.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
    if (!btn || btn.disabled || !['pilot', 'copilot', 'passenger'].includes(btn.dataset.seat)) return;
    ev.preventDefault();
    const fn = btn.dataset.seat === 'copilot' ? B.onCopilot : btn.dataset.seat === 'passenger' ? B.onPassenger : B.onPilot;
    if (fn) fn();
  });
  B.el = el;
  return el;
}

/** Each frame on a bridge: the menu is up while you stand at the door. */
export function atDoor(sim, A, w) {
  B.sim = sim;
  if (!A.inB || B.busy || nearDoor(A, w) > REACH) {
    hideMenu();
    return;
  }
  const t = typeAt(sim, A);
  const why = whyNot(sim, A);
  const key = sim.touch ? '' : keyName('interact', sim);
  const no = why || seatWhy(sim, t);
  const pno = why || paxWhy(sim, t);
  const sig = `${A.i}|${t ? t.id : ''}|${why}|${key}|${no}|${pno}`;
  const el = build();
  if (!el) return;
  B.onPilot = () => {
    const say = board(sim, A);
    if (say && sim.hud && sim.hud.notify) sim.hud.notify(say, 'info', 2.8);
  };
  B.onCopilot = () => {
    const say = board(sim, A, 'copilot');
    if (say && sim.hud && sim.hud.notify) sim.hud.notify(say, 'info', 2.8);
  };
  B.onPassenger = () => {
    const say = board(sim, A, 'passenger');
    if (say && sim.hud && sim.hud.notify) sim.hud.notify(say, 'info', 2.8);
  };
  if (B.shown === sig) return;
  B.shown = sig;
  const name = t ? t.name : 'aircraft';
  el.innerHTML = `<h4>Board the ${name}</h4><div class="row">`
    + `<button type="button" data-seat="pilot"${why ? ' disabled' : ''}>Fly as pilot${key && !why ? `<kbd>${key}</kbd>` : ''}${why ? `<small>${why}</small>` : ''}</button>`
    + `<button type="button" data-seat="copilot"${no ? ' disabled' : ''}>Fly as co-pilot<small>${no || 'the captain flies, you help'}</small></button>`
    + `<button type="button" data-seat="passenger"${pno ? ' disabled' : ''}>Fly as passenger<small>${pno || 'a seat and a boarding pass'}</small></button></div>`;
  el.classList.add('on');
}

export function hideMenu() {
  if (B.el && B.shown) B.el.classList.remove('on');
  B.shown = '';
  B.onPilot = null;
  B.onCopilot = null;
  B.onPassenger = null;
}

export function menuState() {
  return { shown: !!B.shown, el: B.el, busy: B.busy };
}

export function takenState() {
  return B.taken ? { stand: B.taken.st.number, type: B.taken.tg.info.typeId } : null;
}

/** A flight has started. Ours: nothing. Anybody else's: the airport gets its aeroplane back. */
export function onStart(sim) {
  B.sim = sim;
  if (B.taking) return;
  B.again = null;
  restoreProp();
}

/**
 * The world is gone, and the taken prop with it — and the new one (a change
 * of detail in the middle of the flight) has parked that airliner on its
 * stand again, under the player's. tick() puts it away again.
 */
export function forget() {
  B.again = B.taken ? { number: B.taken.st.number, typeId: B.taken.tg.info.typeId, tries: 0 } : null;
  B.taken = null;
}

/** Every frame the game runs (cheap: one test). */
export function tick(sim) {
  const a = B.again;
  if (!a) return;
  B.sim = sim;
  const ap = sim.apron;
  const ac = sim.aircraft;
  if (++a.tries > 600 || !ap || !ac || !sim.aircraftType || sim.aircraftType.id !== a.typeId) {
    if (a.tries > 600 || (sim.aircraftType && sim.aircraftType.id !== a.typeId)) B.again = null;
    return;
  }
  const st = ap.lay && ap.lay.stands.find((q) => q.number === a.number);
  const tg = st && st.parked;
  if (!tg) return;
  B.again = null;
  // Still sitting where the prop stands: it goes away again. Taxied off since: the airport has its aeroplane back.
  if (!ac.onGround || Math.hypot(ac.pos.x - tg.ox, ac.pos.z - tg.oz) > 6 || !hideProp(sim, st)) return;
  const b = ap.bridges.find((q) => q.st === st);
  if (b) {
    b.visitor = 'player';
    b.target = 1;
  }
}

export const stats = B.stats;
