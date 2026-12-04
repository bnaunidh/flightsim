/**
 * THE AUTOPILOT PANEL YOU CAN USE (cockpit team, round 2): an airliner's FCU
 * (Airbus) or MCP (Boeing) on the glareshield, worked by hand. Its face is
 * repainted the way the real ones are laid out (generic legends, no maker's
 * marks): the windows on top, the knobs under them, the push-buttons between;
 * the knobs and the keys' rims are solid parts in the hero mesh; every knob and
 * key is clickable and drives the game's own autopilot (flight/autopilot.js),
 * through the same calls as the HUD's chips and the pause menu.
 *
 *   knobs    SPD, HDG, ALT, V/S. Left / right third: turn (hold to keep
 *            turning; SPD 5 kt, HDG 5 deg, ALT 500 ft, V/S 100 ft/min a
 *            step, as the HUD chips). Middle: PUSH. The window above it,
 *            or a shift-click: PULL.
 *              SPD  pull: fly the speed in the window; push: hold the speed
 *                   you have now
 *              HDG  pull: fly the heading in the window (leaves the route);
 *                   push: back onto the route (NAV), if there is one
 *              ALT  pull: climb or descend to the height in the window (the
 *                   autopilot's level change); push: level off here
 *              V/S  pull: the level change at the rate in the window; push:
 *                   level off here
 *   keys     AP 1 / AP 2 / CMD A (the autopilot), A/THR / A/T ARM (whether it
 *            flies the thrust: off, the levers are yours), LOC and APPR /
 *            VOR LOC and APP (line up with the runway), and on the Boeing
 *            SPEED, LVL CHG, HDG SEL, LNAV, ALT HLD, V/S.
 *
 * What the windows and the keys' lights show is the autopilot as it is, set
 * from anywhere (a key, the HUD, the pause menu, the panel); the face is
 * repainted when that changes, never on a timer, so nothing blinks.
 */
import * as THREE from '../../vendor/three.module.js';
import { sheetOf, basis, post, rim } from '../cockpit-deep/parts.js';
import { FONT } from '../cockpit-dress/art.js';

/** Where everything is on each kind of panel, as fractions of the glass (u across from the left, v down from the top). */
export const LAYOUT = {
  airbus: {
    windows: [
      { id: 'spd', u: 0.11, w: 0.14, label: 'SPD', sub: 'MACH' },
      { id: 'hdg', u: 0.31, w: 0.14, label: 'HDG', sub: 'TRK' },
      { id: 'alt', u: 0.71, w: 0.14, label: 'ALT', sub: 'LVL/CH' },
      { id: 'vs', u: 0.905, w: 0.13, label: 'V/S', sub: 'FPA' },
    ],
    knobV: 0.76,
    keys: [
      { id: 'loc', u: 0.43, v: 0.76, label: 'LOC' },
      { id: 'ap1', u: 0.475, v: 0.34, label: 'AP 1' },
      { id: 'ap2', u: 0.545, v: 0.34, label: 'AP 2' },
      { id: 'athr', u: 0.51, v: 0.6, label: 'A/THR' },
      { id: 'appr', u: 0.59, v: 0.76, label: 'APPR' },
    ],
    toggles: [],
  },
  boeing: {
    windows: [
      { id: 'spd', u: 0.14, w: 0.12, label: 'IAS/MACH' },
      { id: 'hdg', u: 0.38, w: 0.12, label: 'HEADING' },
      { id: 'alt', u: 0.65, w: 0.12, label: 'ALTITUDE' },
      { id: 'vs', u: 0.855, w: 0.1, label: 'VERT SPEED' },
    ],
    knobV: 0.74,
    keys: [
      { id: 'lvlchg', u: 0.065, v: 0.8, label: 'LVL CHG' },
      { id: 'speed', u: 0.215, v: 0.8, label: 'SPEED' },
      { id: 'hdgsel', u: 0.47, v: 0.8, label: 'HDG SEL' },
      { id: 'lnav', u: 0.51, v: 0.34, label: 'LNAV' },
      { id: 'vorloc', u: 0.51, v: 0.62, label: 'VOR LOC' },
      { id: 'app', u: 0.565, v: 0.62, label: 'APP' },
      { id: 'althld', u: 0.735, v: 0.8, label: 'ALT HLD' },
      { id: 'vsbtn', u: 0.785, v: 0.8, label: 'V/S' },
      { id: 'cmda', u: 0.955, v: 0.36, label: 'CMD A' },
    ],
    toggles: [{ id: 'athr', u: 0.035, v: 0.42, label: 'A/T ARM' }],
  },
};

/** The windows' band (fractions of the glass's height, from the top): clear of the housing's rim over the glass. */
export const WIN = Object.freeze({ label: 0.11, top: 0.19, h: 0.34 });

export const FCU = Object.freeze({
  /** A key's cap (m). */
  keyW: 0.024,
  keyH: 0.012,
  /** The knobs (m). */
  knobR: 0.0105,
  /** A step of each knob. */
  step: { spd: 5, hdg: 5, alt: 500, vs: 100 },
  /** Its quarter of a turn per step, radians (the knob turns as the number does). */
  turn: 0.32,
});

/** The words for each knob, said the first time the pointer finds one. */
export const KNOB_HINT = 'Autopilot knobs: click the left or right side to turn one (hold to keep turning), the middle to push it, its window or shift-click to pull it';

const say = (sim, text, kind = 'info', s = 2.2) => {
  try {
    if (sim && sim.hud) sim.hud.notify(text, kind, s);
  } catch (e) {
    void e;
  }
  return text;
};

/** The HUD's autopilot chip, after a change from the panel. */
function refreshHud(sim) {
  const ap = sim.autopilot;
  try {
    if (!sim.hud) return;
    if (ap.engaged && sim.hud.setAutopilot) sim.hud.setAutopilot(true, ap.status ? ap.status(sim.activeTarget) : null, ap);
    else if (sim.hud.setAutopilotBugs) sim.hud.setAutopilotBugs(ap);
  } catch (e) {
    void e;
  }
}

const mode = (sim, id) => {
  const hooks = sim.menus && sim.menus.hooks;
  if (hooks && hooks.onAutopilotMode) hooks.onAutopilotMode(id);
  else if (sim.autopilot && sim.autopilot.setMode) {
    sim.autopilot.setMode(id);
    if (!sim.autopilot.engaged && sim.toggleAutopilot) sim.toggleAutopilot(true);
  }
};

const iasNow = (sim) => Math.round((((sim.aircraft && sim.aircraft.ias) || 0) * 1.94384) / 5) * 5;
const altNow = (sim) => Math.round((((sim.aircraft && sim.aircraft.alt) || 0) * 3.28084) / 100) * 100;
const hdgNow = (sim) => Math.round((((sim.aircraft && sim.aircraft.heading) || 0) % 360 + 360) % 360);

/** Level off where you are (ALT / V/S pushed, ALT HLD). */
function levelHere(sim) {
  const ap = sim.autopilot;
  const ft = Math.max(500, altNow(sim));
  if (ap.mode !== 'hold' && ap.setMode) ap.setMode('hold');
  ap.setSelectedAlt(ft);
  refreshHud(sim);
  return say(sim, ap.engaged ? `Levelling off at ${ft.toLocaleString()} ft` : `Altitude set to ${ft.toLocaleString()} ft`);
}

/** The actions, by control id. `fcu` keeps what the panel remembers (which windows were dialled, the knobs' turns). */
export function fcuActs(fcu) {
  const turn = (id, dir, sim) => {
    const ap = sim.autopilot;
    const d = FCU.step[id] * dir;
    fcu.dialled[id] = true;
    fcu.turns[id] = (fcu.turns[id] || 0) + dir;
    if (id === 'spd') {
      if (sim.nudgeAutopilotSpeed) sim.nudgeAutopilotSpeed(d);
      else ap.setSelectedSpeed(ap.selectedSpeedKts + d);
    } else if (id === 'hdg') {
      if (sim.nudgeAutopilotHeading) sim.nudgeAutopilotHeading(d);
      else ap.setSelectedHeading(ap.selectedHeadingDeg + d);
    } else if (id === 'alt') {
      ap.setSelectedAlt(ap.selectedAltFt + d);
      refreshHud(sim);
    } else if (id === 'vs') {
      if (sim.nudgeAutopilotVs) sim.nudgeAutopilotVs(d);
      else ap.setSelectedVs(ap.selectedVsFpm + d);
    }
    fcu.dirty = true;
    return null;
  };
  const pull = {
    spd(sim) {
      const ap = sim.autopilot;
      fcu.dialled.spd = true;
      const kt = ap.setSelectedSpeed(ap.selectedSpeedKts);
      refreshHud(sim);
      return say(sim, `Speed selected: ${kt} kt`);
    },
    hdg(sim) {
      const ap = sim.autopilot;
      fcu.dialled.hdg = true;
      const r = sim.nudgeAutopilotHeading ? sim.nudgeAutopilotHeading(0) : ap.setSelectedHeading(ap.selectedHeadingDeg);
      const h = String((r && r.heading) ?? ap.selectedHeadingDeg).padStart(3, '0');
      return say(sim, r && r.applied === false ? `Heading ${h} saved: the autopilot works out its own while it ${r.why === 'field' ? 'returns to the field' : 'lines up'}` : `Heading selected: ${h}°`);
    },
    alt(sim) {
      const ap = sim.autopilot;
      fcu.dialled.alt = true;
      mode(sim, 'level');
      return ap.engaged ? null : say(sim, `Climb or descend to ${Math.round(ap.selectedAltFt).toLocaleString()} ft once it is flying`);
    },
    vs(sim) {
      fcu.dialled.vs = true;
      mode(sim, 'level');
      return null;
    },
  };
  const push = {
    spd(sim) {
      const ap = sim.autopilot;
      const kt = ap.setSelectedSpeed(Math.max(40, iasNow(sim)));
      fcu.dialled.spd = false;
      refreshHud(sim);
      return say(sim, `Speed: holding ${kt} kt`);
    },
    hdg(sim) {
      const ap = sim.autopilot;
      fcu.dialled.hdg = false;
      const nav = ap.nav;
      if (nav && typeof nav.resume === 'function' && nav.resume()) {
        if (!ap.engaged && sim.toggleAutopilot) sim.toggleAutopilot(true);
        return say(sim, `NAV: back on the route${nav.label ? ` to ${nav.label()}` : ''}`);
      }
      // No route: hold the heading you have now.
      const h = hdgNow(sim);
      if (sim.nudgeAutopilotHeading) {
        ap.selectedHeadingDeg = h;
        sim.nudgeAutopilotHeading(0);
      } else ap.setSelectedHeading(h);
      return say(sim, `No route to fly (DIRECT TO on the map sets one): holding ${String(h).padStart(3, '0')}°`);
    },
    alt: (sim) => {
      fcu.dialled.alt = false;
      return levelHere(sim);
    },
    vs: (sim) => {
      fcu.dialled.vs = false;
      return levelHere(sim);
    },
  };
  const knob = (id) => (sim, zone, mods = {}) => {
    if (!sim || !sim.autopilot) return null;
    if (zone === 'dec' || zone === 'inc') return turn(id, zone === 'inc' ? 1 : -1, sim);
    fcu.dirty = true;
    return zone === 'pull' || mods.shift ? pull[id](sim) : push[id](sim);
  };
  const approach = (words) => (sim) => {
    const ap = sim.autopilot;
    fcu.dirty = true;
    if (ap.engaged && ap.mode === 'approach') {
      ap.setMode('hold');
      refreshHud(sim);
      return say(sim, `${words} off: holding heading and height`);
    }
    mode(sim, 'approach');
    return null;
  };
  const engage = (sim) => {
    fcu.dirty = true;
    if (sim.hudAction) sim.hudAction('autopilot');
    else if (sim.toggleAutopilot) sim.toggleAutopilot();
    return 'autopilot';
  };
  return {
    spd: knob('spd'),
    hdg: knob('hdg'),
    alt: knob('alt'),
    vs: knob('vs'),
    ap1: engage,
    ap2: engage,
    cmda: engage,
    athr(sim) {
      const ap = sim.autopilot;
      if (!ap) return null;
      ap.athr = ap.athr === false;
      fcu.dirty = true;
      return say(sim, ap.athr ? 'Autothrust ON: the autopilot flies the thrust' : 'Autothrust OFF: the thrust levers are yours', 'info', 2.6);
    },
    loc: approach('LOC'),
    appr: approach('APPR'),
    vorloc: approach('VOR LOC'),
    app: approach('APP'),
    speed: (sim) => pull.spd(sim),
    lvlchg: (sim) => {
      fcu.dirty = true;
      return pull.alt(sim);
    },
    hdgsel: (sim) => {
      fcu.dirty = true;
      return pull.hdg(sim);
    },
    lnav: (sim) => {
      fcu.dirty = true;
      return push.hdg(sim);
    },
    althld: (sim) => {
      fcu.dirty = true;
      return push.alt(sim);
    },
    vsbtn: (sim) => {
      fcu.dirty = true;
      return pull.vs(sim);
    },
  };
}

/** Is key `id` lit (the autopilot is doing what it says)? */
export function keyLit(id, ap) {
  if (!ap) return false;
  const on = !!ap.engaged;
  switch (id) {
    case 'ap1':
    case 'cmda':
      return on;
    case 'athr':
      return on && ap.athr !== false;
    case 'loc':
    case 'appr':
    case 'vorloc':
    case 'app':
      return on && ap.mode === 'approach';
    case 'lvlchg':
    case 'vsbtn':
      return on && ap.mode === 'level';
    case 'hdgsel':
      return on && ap.lateral !== 'NAV' && (ap.mode === 'hold' || ap.mode === 'level');
    case 'lnav':
      return on && ap.lateral === 'NAV';
    case 'althld':
      return on && ap.mode === 'hold';
    case 'speed':
      return on;
    default:
      return false;
  }
}

/** What each window shows now: the number dialled (or flown), or dashes where the autopilot manages it. */
export function windowsOf(d, ap, fcu) {
  const on = !!(ap && ap.engaged);
  const dl = fcu.dialled;
  const out = {};
  out.spd = String(Math.round(on || dl.spd ? ap.selectedSpeedKts : d.ias || 0)).padStart(3, '0');
  if (on && ap.lateral === 'NAV') {
    out.hdg = '---';
    out.hdgManaged = true;
  } else out.hdg = String(Math.round(on || dl.hdg ? ap.selectedHeadingDeg : d.hdg || 0) % 360).padStart(3, '0');
  const alt = on || dl.alt ? (ap.mode === 'hold' && on ? ap.targetAltFt : ap.selectedAltFt) : Math.round((d.alt || 0) / 100) * 100;
  out.alt = String(Math.max(0, Math.round(alt))).padStart(5, '0');
  out.altManaged = on && (ap.mode === 'approach' || ap.mode === 'field');
  if ((on && ap.mode === 'level') || dl.vs) {
    const climbing = !on || (ap.selectedAltFt || 0) >= (ap._lastAltFt ?? 0);
    out.vs = `${climbing ? '+' : '-'}${String(Math.round(Math.abs(ap.selectedVsFpm || 0))).padStart(4, '0')}`;
  } else out.vs = '-----';
  return out;
}

/** The state the face shows, as one string: when it changes, the face is repainted. */
export function faceKey(d, ap, fcu) {
  if (!ap) return '';
  const w = windowsOf(d, ap, fcu);
  return `${w.spd}|${w.hdg}|${w.alt}|${w.vs}|${w.altManaged ? 1 : 0}|${ap.engaged ? 1 : 0}|${ap.mode}|${ap.lateral}|${ap.athr === false ? 0 : 1}`;
}

function txt(g, s, x, y, size, col, align = 'center', weight = 700, font = FONT) {
  g.font = `${weight} ${Math.max(5, Math.round(size))}px ${font}`;
  g.fillStyle = col;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
}

const MONO = '"Titillium Web", Arial, sans-serif';

/** Paint the face: in the painter's 1024 x 120 logical canvas. */
export function paintFace(g, W, H, d, { kit, ap, fcu, face = '#4c5967', lcd = '#ffb44a' }) {
  const L = LAYOUT[kit];
  const airbus = kit === 'airbus';
  // The plate: a brushed gradient, darker at the foot, a lit top edge.
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, face);
  bg.addColorStop(1, shade(face, -0.22));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.fillRect(0, 0, W, 2);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, H - 3, W, 3);
  const ink = airbus ? '#eef2f5' : '#f3efe6';
  const dim = airbus ? '#b8c3cd' : '#c8c3b6';
  const w = ap ? windowsOf(d, ap, fcu) : { spd: '---', hdg: '---', alt: '-----', vs: '-----' };
  for (const win of L.windows) {
    const x = win.u * W;
    const ww = win.w * W;
    // The window: a black recess, its digits, the legend over it.
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x - ww / 2 - 2, H * WIN.top - 2, ww + 4, H * WIN.h + 4);
    g.fillStyle = '#040506';
    g.fillRect(x - ww / 2, H * WIN.top, ww, H * WIN.h);
    txt(g, win.label, x - (win.sub ? ww * 0.18 : 0), H * WIN.label, H * 0.1, ink);
    if (win.sub) txt(g, win.sub, x + ww * 0.28, H * WIN.label, H * 0.085, dim);
    const val = w[win.id];
    txt(g, val, x, H * (WIN.top + WIN.h / 2), H * 0.29, lcd, 'center', 700, MONO);
    // Airbus: the white dot that says the autopilot manages it.
    if (airbus && ((win.id === 'hdg' && w.hdgManaged) || (win.id === 'alt' && w.altManaged))) {
      g.fillStyle = '#f2f4f6';
      g.beginPath();
      g.arc(x + ww / 2 - ww * 0.07, H * (WIN.top + 0.09), H * 0.03, 0, Math.PI * 2);
      g.fill();
    }
    // The knob's seat under it: a ring and a scale of ticks.
    const kx = x;
    const ky = L.knobV * H;
    const kr = H * 0.17;
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(kx, ky, kr * 1.12, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = dim;
    g.lineWidth = 1.2;
    for (let i = -4; i <= 4; i++) {
      const a = -Math.PI / 2 + i * 0.28;
      g.beginPath();
      g.moveTo(kx + Math.cos(a) * kr * 1.25, ky + Math.sin(a) * kr * 1.25);
      g.lineTo(kx + Math.cos(a) * kr * 1.42, ky + Math.sin(a) * kr * 1.42);
      g.stroke();
    }
    // PUSH / PULL on the Airbus, either side of the knob.
    if (airbus) {
      txt(g, 'PUSH', kx - kr * 2.5, ky + H * 0.02, H * 0.065, dim);
      txt(g, 'PULL', kx + kr * 2.5, ky + H * 0.02, H * 0.065, dim);
    }
  }
  // The keys: each a dark cap with its legend and the light that says it is on.
  for (const k of L.keys) {
    const x = k.u * W;
    const y = k.v * H;
    const kw = (FCU.keyW / (fcu.wM || 0.6)) * W;
    const kh = (FCU.keyH / (fcu.hM || 0.07)) * H;
    const lit = keyLit(k.id, ap);
    g.fillStyle = '#0d1013';
    g.fillRect(x - kw / 2 - 1.5, y - kh / 2 - 1.5, kw + 3, kh + 3);
    g.fillStyle = airbus ? '#2b323a' : '#2f2d2a';
    g.fillRect(x - kw / 2, y - kh / 2, kw, kh);
    if (airbus) {
      txt(g, k.label, x, y - kh * 0.12, kh * 0.36, '#e6ebf0');
      // Three green bars when engaged.
      g.fillStyle = lit ? '#46e07a' : 'rgba(70,224,122,0.10)';
      for (let i = -1; i <= 1; i++) g.fillRect(x + i * kw * 0.22 - kw * 0.08, y + kh * 0.22, kw * 0.16, kh * 0.14);
    } else {
      // A Boeing key's legend lights itself (a bar across the top when engaged).
      txt(g, k.label, x, y + kh * 0.12, kh * 0.32, '#ecebe6');
      g.fillStyle = lit ? '#7cff9a' : 'rgba(124,255,154,0.08)';
      g.fillRect(x - kw * 0.36, y - kh * 0.36, kw * 0.72, kh * 0.16);
    }
  }
  for (const t of L.toggles) {
    const x = t.u * W;
    const y = t.v * H;
    txt(g, t.label, x, H * WIN.label, H * 0.085, ink);
    txt(g, 'ARM', x, y - H * 0.24, H * 0.07, dim);
    txt(g, 'OFF', x, y + H * 0.3, H * 0.07, dim);
    g.fillStyle = '#121416';
    g.beginPath();
    g.arc(x, y, H * 0.07, 0, Math.PI * 2);
    g.fill();
    // Its lamp: lit while it flies the thrust.
    g.fillStyle = ap && ap.engaged && ap.athr !== false ? '#7cff9a' : 'rgba(124,255,154,0.1)';
    g.beginPath();
    g.arc(x + W * 0.022, y - H * 0.18, H * 0.03, 0, Math.PI * 2);
    g.fill();
  }
  // The legend strip between the groups.
  if (airbus) {
    txt(g, 'LAT', 0.375 * W, WIN.label * H, H * 0.08, dim);
    txt(g, 'EXPED', 0.51 * W, 0.9 * H, H * 0.06, 'rgba(184,195,205,0.45)');
  } else txt(g, 'A/P ENGAGE', 0.955 * W, WIN.label * H, H * 0.08, dim);
  if (d && d.shown) d.shown.mcp = { hdg: Number(w.hdg) || 0, alt: Number(w.alt) || 0, spd: Number(w.spd) || 0, hero: true };
}

function shade(hex, k) {
  const c = new THREE.Color(hex);
  if (k < 0) c.multiplyScalar(1 + k);
  else c.lerp(new THREE.Color(1, 1, 1), k);
  return `#${c.getHexString()}`;
}

/** An Object3D standing on a sheet: x along it, y up it, z out of it towards the eye. */
export function frameOn(cp, sheet, name = 'hero frame') {
  const U = sheet.U.clone();
  if (new THREE.Vector3().crossVectors(U, sheet.V).dot(sheet.N) < 0) U.negate();
  const N = new THREE.Vector3().crossVectors(U, sheet.V).normalize();
  const m = basis(sheet.mid, U, sheet.V, N);
  const f = new THREE.Object3D();
  f.name = name;
  m.decompose(f.position, f.quaternion, f.scale);
  cp.add(f);
  f.updateMatrixWorld(true);
  f.userData.flipped = U.dot(sheet.U) < 0;
  return f;
}

/**
 * Build the panel's working face into `hp` (the hero mesh) and `clicks`.
 * Returns { fcu, ids, display } or null when the room has no autopilot panel.
 */
export function buildFCU(cp, hp, clicks, { kit = 'airbus', low = false, palette = {} } = {}) {
  const L = LAYOUT[kit];
  if (!L) return null;
  let mesh = null;
  cp.traverse((o) => {
    if (!mesh && o.isMesh && /^display (FCU|MCP)$/.test(o.name)) mesh = o;
  });
  const disp = mesh && mesh.userData.display;
  if (!disp) return null;
  const E = cp.userData.eye || (cp.userData.layout && cp.userData.layout.E);
  const sheet = sheetOf(cp, mesh, E);
  if (!sheet) return null;
  const frame = frameOn(cp, sheet, 'autopilot panel frame');
  const flip = frame.userData.flipped;
  const fcu = { kit, dialled: {}, turns: {}, dirty: true, key: '', wM: sheet.w, hM: sheet.h, display: disp, frame };
  // The face, repainted from the autopilot (the bus still decides when; see `refresh`).
  const sim0 = () => (typeof window !== 'undefined' && window.__sim) || null;
  fcu.sim = null;
  disp.paintFn = (g, W, H, d) => paintFace(g, W, H, d, { kit, ap: (fcu.sim || sim0() || {}).autopilot, fcu, face: palette.mcp, lcd: palette.lcd });
  const acts = fcuActs(fcu);
  const at = (u, v) => new THREE.Vector3(((flip ? 1 - u : u) - 0.5) * sheet.w, (0.5 - v) * sheet.h, 0);
  const T = (p, z = 0) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z + z);
  const toCp = (m) => frame.matrix.clone().multiply(m);
  const ids = [];
  const seg = low ? 10 : 20;
  // The knobs: a skirt, a knurled body, a white index; each turns as its number changes.
  for (const win of L.windows) {
    const id = win.id;
    const p = at(win.u, L.knobV);
    const r = FCU.knobR * (kit === 'boeing' && id === 'vs' ? 1 : 1);
    if (kit === 'boeing' && id === 'vs') {
      // The vertical-speed thumbwheel, its axis across the panel.
      const wheel = new THREE.CylinderGeometry(r * 1.05, r * 1.05, r * 1.5, low ? 10 : 18);
      wheel.rotateZ(Math.PI / 2);
      wheel.translate(0, 0, r * 0.35);
      const ribs = new THREE.BoxGeometry(r * 1.52, r * 0.18, r * 0.18);
      ribs.translate(0, r * 1.02, r * 0.35);
      hp.group(id);
      hp.moving(`${id}-knob`, wheel, 0x1d1e20, toCp(T(p)), (t, out) => out.makeRotationX(t * FCU.turn), 0, 16);
      hp.moving(`${id}-knob`, ribs, 0xd8d4c8, toCp(T(p)), (t, out) => out.makeRotationX(t * FCU.turn), 0, 16);
      hp.group(null);
    } else {
      hp.group(id);
      if (!low) hp.add(post(r * 1.25, r * 1.18, r * 0.25, seg), 0x15181b, toCp(T(p)));
      const body = post(r, r * 0.92, r * 1.1, seg);
      body.translate(0, 0, r * 0.25);
      hp.moving(`${id}-knob`, body, kit === 'boeing' ? 0x8f8d88 : 0x1b1f24, toCp(T(p)), (t, out) => out.makeRotationZ(-t * FCU.turn), 0, 16);
      const mark = new THREE.BoxGeometry(r * 0.16, r * 0.6, r * 0.06);
      mark.translate(0, r * 0.45, r * 1.38);
      hp.moving(`${id}-knob`, mark, 0xf0f2f4, toCp(T(p)), (t, out) => out.makeRotationZ(-t * FCU.turn), 0, 16);
      if (!low) {
        // Knurling: ribs round the body.
        const n = 12;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rib = new THREE.BoxGeometry(r * 0.12, r * 0.12, r * 0.9);
          rib.translate(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97, r * 0.75);
          hp.moving(`${id}-knob`, rib, 0x2a2f35, toCp(T(p)), (t, out) => out.makeRotationZ(-t * FCU.turn), 0, 16);
        }
      }
      hp.group(null);
    }
    // The window's frame, standing round its glass.
    if (!low) {
      hp.group(null);
      hp.add(rim(win.w * sheet.w, WIN.h * sheet.h, 0.0022, 0.003), kit === 'boeing' ? 0x2a2826 : 0x252d35, toCp(T(at(win.u, WIN.top + WIN.h / 2))));
    }
    // Its column: the window and the knob. Thirds across: turn down, push / pull, turn up.
    const top = at(win.u - win.w * 0.42, 0.1);
    const bot = at(win.u + win.w * 0.42, Math.min(0.97, L.knobV + 0.2));
    const box = new THREE.Box3(new THREE.Vector3(Math.min(top.x, bot.x), bot.y, -0.002), new THREE.Vector3(Math.max(top.x, bot.x), top.y, r * 1.7));
    const split = at(0, (WIN.top + WIN.h + L.knobV - 0.17) / 2).y;
    clicks.add({
      id,
      label: `${win.label} knob`,
      frame,
      box,
      act: acts[id],
      zoneOf: (q, b) => {
        const third = (b.max.x - b.min.x) / 3;
        if (q.x < b.min.x + third) return flip ? 'inc' : 'dec';
        if (q.x > b.max.x - third) return flip ? 'dec' : 'inc';
        return q.y > split ? 'pull' : 'push';
      },
      repeat: (zone) => zone === 'dec' || zone === 'inc',
      hint: KNOB_HINT,
      hintKey: 'fcu-knob',
      knob: true,
    });
    ids.push(id);
  }
  // The keys: a raised rim round each cap (the legend and its light are the face's paint, seen through it).
  for (const k of L.keys) {
    const p = at(k.u, k.v);
    hp.group(k.id);
    hp.add(rim(FCU.keyW, FCU.keyH, 0.0018, 0.0032), kit === 'boeing' ? 0x4a4743 : 0x56636f, toCp(T(p)));
    hp.group(null);
    clicks.add({ id: k.id, label: k.label, frame, box: new THREE.Box3(new THREE.Vector3(p.x - FCU.keyW / 2 - 0.002, p.y - FCU.keyH / 2 - 0.002, -0.002), new THREE.Vector3(p.x + FCU.keyW / 2 + 0.002, p.y + FCU.keyH / 2 + 0.002, 0.008)), act: acts[k.id] });
    ids.push(k.id);
  }
  // A toggle (the Boeing's A/T ARM): a bat handle, up at ARM.
  for (const t of L.toggles) {
    const p = at(t.u, t.v);
    const r = 0.0045;
    hp.group(t.id);
    hp.add(post(r * 1.3, r * 1.3, r * 0.6, low ? 6 : 10), 0x8d939b, toCp(T(p)));
    const lever = post(r * 0.3, r * 0.48, r * 3.2, low ? 6 : 8);
    hp.moving(t.id, lever, 0xd3d7dc, toCp(T(p, r * 0.4)), (s, out) => out.makeRotationX(THREE.MathUtils.lerp(0.5, -0.5, s)), 1, 12);
    hp.group(null);
    clicks.add({ id: t.id, label: t.label, frame, box: new THREE.Box3(new THREE.Vector3(p.x - 0.009, p.y - 0.014, -0.002), new THREE.Vector3(p.x + 0.009, p.y + 0.014, 0.02)), act: acts[t.id] });
    ids.push(t.id);
  }
  hp.note('autopilot panel controls', ids.length);
  /** Each frame: the face repainted when what it shows has changed (the display bus's own signature does not see the modes). */
  fcu.refresh = (sim) => {
    if (!sim || !sim.autopilot) return;
    fcu.sim = sim;
    const k = faceKey(readLite(sim), sim.autopilot, fcu);
    if (k !== fcu.key || fcu.dirty) {
      fcu.key = k;
      fcu.dirty = false;
      disp.sig = null;
      disp.age = Math.max(disp.age || 0, disp.period || 0);
    }
  };
  /** Where each moving part of the panel should be. */
  fcu.state = (id, sim) => {
    if (id.endsWith('-knob')) return fcu.turns[id.slice(0, -5)] || 0;
    if (id === 'athr') return sim && sim.autopilot && sim.autopilot.athr === false ? 0 : 1;
    return null;
  };
  return { fcu, ids, display: disp, frame };
}

/** Enough of the flight for the windows when the bus has not read it yet. */
function readLite(sim) {
  const ac = sim.aircraft || {};
  return { ias: (ac.ias || 0) * 1.94384, hdg: ((ac.heading || 0) % 360 + 360) % 360, alt: (ac.alt || 0) * 3.28084 };
}
