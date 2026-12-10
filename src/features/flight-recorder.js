/**
 * The flight recorder: press Record at any time in the air, fly, press Stop,
 * and View / Save / Discard what you flew (the owner, 2026-11-27: "a replay
 * thing where u can start, and when u stop u can save it or view it (max
 * time: 20mins)").
 *
 * This file is only the door and the sampler — the key (a registry action,
 * so Settings can move it), the ⋯ tray's "Record flight" button for a
 * finger, the REC chip in the HUD's chip row, and the sampler itself. The
 * card, the saved list (IndexedDB) and the playback (the instant replay's own
 * player, features/breakup.js startFlightReplay) are ./flight-recorder/ui.js,
 * fetched the first time a recording stops or the pause sheet opens.
 *
 * THE SAMPLER. The aeroplane's pose (where its model is drawn: position and
 * attitude) REC.hz times a second of flying time, into typed arrays
 * allocated once, on the first Record: 24 bytes a sample, 20 minutes at 15 Hz
 * is 432 KB. A frame that takes no sample costs two additions and a compare;
 * one that does writes eight numbers. Pausing the game pauses it (the
 * features' update hook runs only while flying), so the clock is flying time.
 * A jump of more than JUMP_M between samples (the spawn picker, a reset) is
 * kept as a cut: playback cuts there instead of sweeping across the map.
 *
 * IT STOPS ITSELF, keeping what it has and offering the card: at 20:00, on a
 * crash, on Back to the airfield / Restart / Quit / a new map or flight.
 *
 * Flash safety: the chip's dot is steady (no blink, no fade) — WCAG 2.3.1.
 */

import { registerExtension } from '../game/extensions.js';
import { isKey, keyName } from '../flight/input.js';

/** Samples a second, and the longest recording (seconds). */
export const REC = { hz: 15, max: 20 * 60 };
/** Metres between two samples that make a cut, not a flight (Mach 5 is 113 m a sample). */
const JUMP_M = 400;
const CAP = REC.hz * REC.max + 32;

const R = {
  on: false,
  t: 0,
  acc: 0,
  n: 0,
  shown: -1,
  t32: null,
  pos: null,
  rot: null,
  cuts: [],
  origin: null,
  meta: null,
  chip: null,
  btn: null,
  sim: null,
  ui: null,
  uiP: null,
  stats: { started: 0, stopped: 0, samples: 0, reasons: {} },
};

/** The rest (card, list, storage, playback), fetched when it is first wanted. */
export function loadRecorderUi() {
  if (!R.uiP) {
    R.uiP = import('./flight-recorder/ui.js').then((m) => {
      R.ui = m;
      m.attach(API);
      return m;
    });
    R.uiP.catch(() => {
      R.uiP = null;
    });
  }
  return R.uiP;
}

const DOT = '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/></svg>';

function clock(s) {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
}

/* ---- the sampler ---- */

function take(sim) {
  const m = sim && sim.model;
  if (!m || R.n >= CAP) return;
  let p = m.position;
  let q = m.quaternion;
  if (m.parent && m.parent !== sim.scene && m.matrixWorld && typeof m.matrixWorld.decompose === 'function') {
    m.updateMatrixWorld();
    if (!R.wp) R.wp = { p: m.position.clone(), q: m.quaternion.clone(), s: m.scale.clone() };
    m.matrixWorld.decompose(R.wp.p, R.wp.q, R.wp.s);
    p = R.wp.p;
    q = R.wp.q;
  }
  if (!R.origin) R.origin = [p.x, p.y, p.z];
  const i = R.n;
  const x = p.x - R.origin[0];
  const y = p.y - R.origin[1];
  const z = p.z - R.origin[2];
  if (i > 0) {
    const dx = x - R.pos[i * 3 - 3];
    const dy = y - R.pos[i * 3 - 2];
    const dz = z - R.pos[i * 3 - 1];
    if (dx * dx + dy * dy + dz * dz > JUMP_M * JUMP_M) R.cuts.push(i);
  }
  R.t32[i] = R.t;
  R.pos[i * 3] = x;
  R.pos[i * 3 + 1] = y;
  R.pos[i * 3 + 2] = z;
  R.rot[i * 4] = Math.round(q.x * 32767);
  R.rot[i * 4 + 1] = Math.round(q.y * 32767);
  R.rot[i * 4 + 2] = Math.round(q.z * 32767);
  R.rot[i * 4 + 3] = Math.round(q.w * 32767);
  R.n++;
  R.stats.samples++;
}

/** Every flying frame (features' update hook): the clock, a sample when one is due, the cap, the crash. */
function step(sim, dt) {
  if (!R.on) return;
  if (sim.aircraft && sim.aircraft.crashed) {
    take(sim);
    stop(sim, 'crash');
    return;
  }
  if (!(dt > 0)) return;
  R.t += dt;
  R.acc += dt;
  if (R.acc >= 1 / REC.hz) {
    R.acc -= 1 / REC.hz;
    if (R.acc > 1 / REC.hz) R.acc = 0;
    take(sim);
  }
  if (R.t >= REC.max) {
    R.t = REC.max;
    take(sim);
    stop(sim, 'cap');
    return;
  }
  if (Math.floor(R.t) !== R.shown) paint(sim);
}

/* ---- start and stop ---- */

function where(sim) {
  try {
    if (sim.mode === 'tutorial') return 'Flight School';
    const d = sim.runner && sim.runner.def;
    if (sim.mode === 'mission' && d && d.name) return d.name;
  } catch (e) {
    /* free flight */
  }
  return 'Free Flight';
}

export function canRecord(sim) {
  return !!(sim && sim.state === 'flying' && sim.mode !== 'drive' && sim.model && sim.aircraft && !sim.aircraft.crashed);
}

export function start(sim) {
  sim = sim || R.sim;
  if (R.on || !canRecord(sim)) return false;
  if (!R.t32) {
    R.t32 = new Float32Array(CAP);
    R.pos = new Float32Array(CAP * 3);
    R.rot = new Int16Array(CAP * 4);
  }
  const type = sim.aircraftType || {};
  R.on = true;
  R.t = 0;
  R.acc = 0;
  R.n = 0;
  R.cuts = [];
  R.origin = null;
  R.shown = -1;
  R.meta = { typeId: type.id || '', typeName: type.name || type.id || 'Aircraft', where: where(sim), map: (sim.settings && sim.settings.map) || '', at: Date.now() };
  take(sim);
  R.stats.started++;
  if (R.ui && R.ui.closeSaved) R.ui.closeSaved();
  paint(sim);
  // The card and the list arrive ahead of the stop that needs them.
  loadRecorderUi().catch(() => {});
  return true;
}

/** The recording so far, copied out of the sampler's arrays (which the next recording reuses). */
export function snapshot() {
  const n = R.n;
  if (!n || !R.meta) return null;
  return {
    ...R.meta,
    hz: REC.hz,
    n,
    dur: n ? R.t32[n - 1] : 0,
    origin: R.origin ? R.origin.slice() : [0, 0, 0],
    t: R.t32.slice(0, n),
    pos: R.pos.slice(0, n * 3),
    rot: R.rot.slice(0, n * 4),
    cuts: R.cuts.slice(),
  };
}

/**
 * Stop. `why`: 'user' | 'cap' (20:00) | 'crash' | 'quit' | 'reset' (Back to
 * the airfield, Restart) | 'map' (a new world or flight). The card is offered
 * for anything a second or more long.
 */
export function stop(sim, why = 'user') {
  sim = sim || R.sim;
  if (!R.on) return null;
  R.on = false;
  R.stats.stopped++;
  R.stats.reasons[why] = (R.stats.reasons[why] || 0) + 1;
  const rec = snapshot();
  paint(sim);
  if (rec && rec.dur >= 1) {
    loadRecorderUi().then((m) => m.offer(sim, rec, why), () => {
      if (sim && sim.hud && sim.hud.notify) sim.hud.notify("The recording couldn't be opened. Check the connection.", 'warn', 4);
    });
  } else if (sim && sim.hud && sim.hud.notify && why === 'user') sim.hud.notify('Too short to keep — record for a second or more', 'info', 3);
  return rec;
}

export function toggle(sim) {
  sim = sim || R.sim;
  if (!R.on) return start(sim);
  stop(sim, 'user');
  return false;
}

/* ---- the chip and the tray button ---- */

/**
 * The REC indicator and the tray button's words. A steady dot: never blinks.
 * At a desk it is a chip in the HUD's chip row (red, like any chip that is
 * on); on a touch screen that row is not shown, so it is a button in the dock
 * beside pause — the same dock button, 44 px, and a tap on it stops.
 */
function paint(sim) {
  R.shown = Math.floor(R.t);
  const hud = sim && sim.hud;
  if (!hud || !hud.root || typeof document === 'undefined') return;
  const touch = !!(hud.wrap && hud.wrap.classList.contains('is-touch'));
  if (R.chip && R.chip.isConnected && R.chipTouch !== touch) R.chip.remove();
  if (R.on && (!R.chip || !R.chip.isConnected)) {
    const host = hud.root.querySelector(touch ? '.hud-buttons' : '.hud-chips');
    if (host) {
      const c = document.createElement(touch ? 'button' : 'div');
      c.className = touch ? 'hud-btn hud-btn-wide is-off' : 'hud-chip is-on';
      c.dataset.flightRec = '';
      if (!touch) {
        c.setAttribute('role', 'button');
        c.style.pointerEvents = 'auto';
        c.style.cursor = 'pointer';
      }
      c.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (c.blur) c.blur();
        stop(sim, 'user');
      });
      if (touch) host.insertBefore(c, host.firstChild);
      else host.appendChild(c);
      R.chip = c;
      R.chipTouch = touch;
      R.chipText = '';
    }
  }
  if (R.chip) {
    R.chip.style.display = R.on ? '' : 'none';
    if (R.on) {
      const text = R.chipTouch ? `REC ${clock(R.t)} · ${clock(REC.max - R.t)} left` : `● REC ${clock(R.t)} · ${clock(REC.max - R.t)} LEFT`;
      if (R.chipText !== text) {
        R.chipText = text;
        if (R.chipTouch) R.chip.innerHTML = `${DOT}<span>${text}</span>`;
        else R.chip.textContent = text;
        const words = `Recording, ${clock(R.t)} of 20:00. ${R.chipTouch ? 'Tap' : 'Click'} to stop`;
        R.chip.title = words;
        R.chip.setAttribute('aria-label', words);
      }
    }
  }
  trayButton(sim);
}

function trayButton(sim) {
  const hud = sim && sim.hud;
  const tray = hud && hud.tray;
  if (!tray || typeof document === 'undefined') return;
  if (!R.btn || !R.btn.isConnected) {
    const b = document.createElement('button');
    b.className = 'hud-btn hud-btn-wide';
    b.dataset.flightRecord = '';
    b.addEventListener('click', (e) => {
      e.preventDefault();
      b.blur();
      if (typeof hud.setTrayOpen === 'function') hud.setTrayOpen(false);
      toggle(sim);
    });
    tray.appendChild(b);
    R.btn = b;
    R.btnWords = '';
  }
  const label = R.on ? 'Stop recording' : 'Record flight';
  const touch = !!sim.touch || (document.documentElement && document.documentElement.classList.contains('is-touch-device'));
  const title = touch ? label : `${label} (${keyName('flightRecord', sim)})`;
  const words = `${label}|${title}`;
  if (R.btnWords === words) return;
  R.btnWords = words;
  R.btn.innerHTML = `${DOT}<span>${label}</span>`;
  R.btn.title = title;
  R.btn.setAttribute('aria-label', title);
  R.btn.classList.toggle('is-off', R.on);
}

/* ---- for ./flight-recorder/ui.js and the tests ---- */

const API = { R, REC, start, stop, toggle, canRecord, snapshot, clock, sim: () => R.sim };

export function recorderDebug() {
  return {
    on: R.on,
    t: R.t,
    n: R.n,
    cuts: R.cuts.slice(),
    hz: REC.hz,
    max: REC.max,
    bytes: R.t32 ? R.t32.byteLength + R.pos.byteLength + R.rot.byteLength : 0,
    chip: R.chip ? { shown: R.chip.style.display !== 'none' && R.chip.isConnected, text: R.chip.textContent } : null,
    btn: R.btn ? { label: R.btn.textContent, title: R.btn.title, connected: R.btn.isConnected } : null,
    uiLoaded: !!R.ui,
    stats: JSON.parse(JSON.stringify(R.stats)),
    start: (s) => start(s || R.sim),
    stop: (why, s) => stop(s || R.sim, why),
    snapshot,
    loadUi: loadRecorderUi,
    ui: () => (R.ui ? R.ui.debug() : null),
    /** The tests' clock: pretend `secs` of flying went by (the cap without 20 real minutes). */
    advance(secs, dt = 1 / REC.hz) {
      const s = R.sim;
      for (let t = 0; t < secs && R.on; t += dt) step(s, dt);
    },
  };
}

registerExtension({
  id: 'flight-recorder',

  actions: {
    flightRecord: { label: 'Flight recorder: start / stop recording (up to 20 minutes; then view, save or discard it)', group: 'View', ctx: ['plane', 'heli'], default: ['KeyL'] },
  },

  install(sim) {
    R.sim = sim;
    trayButton(sim);
    // The saved list is in the pause sheet's Flight tab; it is painted (and fetched) when the sheet opens.
    const menus = sim.menus;
    if (menus && typeof menus.addPauseItem === 'function') {
      const item = menus.addPauseItem('recordings', { group: 'flight', title: 'Recordings', html: '<p class="trigger-note" data-rec-note>Your saved flights.</p><div data-rec-list></div>' });
      // Up with the airfield and free look, ahead of the autopilot's long panel.
      const after = item && item.parentNode && item.parentNode.querySelector('[data-pause-item="free-look"]');
      if (after && after.nextSibling !== item) after.parentNode.insertBefore(item, after.nextSibling);
      if (typeof menus.openPauseSheet === 'function' && !menus.openPauseSheet.__rec) {
        const open = menus.openPauseSheet;
        const wrapped = function (...args) {
          const out = open.apply(this, args);
          loadRecorderUi().then((m) => m.paintList(sim), () => {});
          return out;
        };
        wrapped.__rec = true;
        menus.openPauseSheet = wrapped;
      }
    }
  },

  startMode(sim) {
    R.sim = sim;
    if (R.on) stop(sim, 'map');
    trayButton(sim);
  },

  buildWorld(sim) {
    R.sim = sim;
    if (R.on) stop(sim, 'map');
  },

  stop(sim, why) {
    if (R.on) stop(sim, why === 'menu' ? 'quit' : 'reset');
  },

  update(sim, dt) {
    R.sim = sim;
    if (R.on) step(sim, dt);
  },

  key(sim, code, down, ev) {
    if (!down || !isKey(sim, 'flightRecord', code)) return false;
    // Held down, the key repeats: one press is one start or one stop.
    if (ev && ev.repeat) return true;
    if (!R.on && !canRecord(sim)) return false;
    toggle(sim);
    return true;
  },
});
