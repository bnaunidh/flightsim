/**
 * THE HERO AIRLINERS: the A320 (round 1's clickables, now to the Skylark's
 * standard), the 737 and the 747 (round 2). flightdeck.js builds each deck
 * and cockpit-deep makes it the maker's; here a hand can work it:
 *
 *   the gear lever       on the centre panel (the game's own gear action)
 *   the autopilot        the AP lamp-button by the gear, and the FCU / MCP
 *                        on the glareshield, every knob and key (fcu.js)
 *   the flap lever       on the pedestal: forward half a step up, aft half a
 *                        step down
 *   the parking brake    a solid PARK BRK handle on the pedestal, turned
 *                        when set (the game's own action)
 *   the overhead         EXT LT (strobe, beacon, wing / taxi, nav, landing:
 *                        the aeroplane's own lamp switches), ELEC BAT 1 / 2,
 *                        FUEL pumps, found where cockpit-dress printed them.
 *                        They MOVE: a toggle throws up and down with its
 *                        lamp; an Airbus push-button sits in when on and
 *                        stands out with its white OFF lit when off.
 *                        cockpit-deep's switchgear leaves those spots to
 *                        this file (heroSkip), so each switch is drawn once.
 *
 * And the room worked over: the screens crisp, the panel, overhead and
 * pedestal worn and placarded (glass.js), solid rails and a stowage on the
 * pedestal, the ambient occlusion over all of it (ao.js, via index.js).
 */
import * as THREE from '../../vendor/three.module.js';
import { sheetOf, post, rim } from '../cockpit-deep/parts.js';
import { overheadSpots } from '../cockpit-dress/art.js';
import { ACTS as SKY, lampLit, heroSwitches } from './skylark.js';
import { buildFCU, frameOn } from './fcu.js';
import { sharpen, wearPanel, wearSheet } from './glass.js';

/** overheadSpots (cockpit-dress/art.js) replayed with each spot's section and item: the same sums, the same order. */
export function namedOverheadSpots(aspect, square, rows, seed = 0) {
  const W = 512;
  const H = W * aspect;
  const out = [];
  const rowH = H / rows;
  const cols = 4;
  const cw = W / cols;
  // The section table's length and the sizes of its sections (art.js OVERHEAD, in order).
  const SIZES = [5, 5, 4, 4, 4, 4, 5, 5, 5, 5, 5, 4, 5, 4, 4, 4];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const section = (r * cols + c + seed) % SIZES.length;
      const n = SIZES[section];
      const x = c * cw;
      const y = r * rowH;
      const bw = Math.min(26, (cw - 14) / n - 3);
      const bh = Math.max(12, Math.min(bw * 0.86, rowH - 42));
      const lines = Math.max(1, Math.floor((rowH - 24) / (bh + 19)));
      for (let l = 0; l < lines; l++) {
        const y0 = y + 20 + l * ((rowH - 24) / lines);
        for (let i = 0; i < n; i++) {
          const bx = x + 7 + i * ((cw - 14) / n) + ((cw - 14) / n - bw) / 2;
          const sp = square ? { u: (bx + bw / 2) / W, v: (y0 + bh / 2) / H, w: bw / W, h: bh / H } : { u: (bx + bw / 2) / W, v: (y0 + bh * 0.62) / H, w: 8 / W, h: 8 / H, up: (i + r + c + l) % 3 !== 0 };
          out.push({ ...sp, section, item: i, line: l });
        }
      }
    }
  }
  return out;
}

/** Which overhead switches work: [section index in art.js OVERHEAD, item, switch id, kind on an Airbus]. */
export const OVERHEAD_WORKS = [
  [12, 0, 'strobe', 'toggle'],
  [12, 1, 'beacon', 'toggle'],
  [12, 2, 'taxi', 'toggle'],
  [12, 3, 'nav', 'toggle'],
  [12, 4, 'landing', 'toggle'],
  [9, 0, 'master', 'button'],
  [9, 1, 'avionics', 'button'],
  [8, 0, 'pump', 'button'],
  [8, 2, 'pump2', 'button'],
];

/** The hero airliners, by builder. */
export const LINERS = { 'airliner:a320': 'airbus', 'airliner:b737': 'boeing', 'airliner:b747': 'boeing' };

/**
 * The overhead's working spots in this room, in the order cockpit-deep stands
 * the rest: [{ key ('a' | 'b'), index (into overheadSpots), id, kind, sp }].
 * The first of each id on line 0 of its section, as round 1 found them.
 */
export function workingSpots(cp, keys = ['a', 'b']) {
  const pr = (cp.userData && cp.userData.printed) || {};
  const dressed = pr.dressed || {};
  const out = [];
  const seen = new Set();
  for (const key of keys) {
    if (!pr[key] || !dressed[key]) continue;
    const named = namedOverheadSpots(...dressed[key]);
    named.forEach((sp, index) => {
      if (sp.line !== 0) return;
      const w = OVERHEAD_WORKS.find(([s, i]) => s === sp.section && i === sp.item);
      if (!w || seen.has(w[2])) return;
      seen.add(w[2]);
      out.push({ key, index, id: w[2], kind: dressed[key][1] ? w[3] : 'toggle', sp });
    });
  }
  return out;
}

/** What cockpit-deep must leave to the hero in this room: the overhead's working spots and the autopilot panel's knobs and keys. */
export function heroSkip(cp, { keys = ['a', 'b'], fcu = true } = {}) {
  const spots = workingSpots(cp, keys);
  const byKey = {};
  for (const k of keys) byKey[k] = new Set();
  for (const s of spots) byKey[s.key].add(s.index);
  return { overhead: byKey, fcu };
}

/** A switch with no system of its own in the game: its state on the aeroplane, and the words. */
function flip(sim, key, words) {
  const s = heroSwitches(sim.aircraft);
  s[key] = !s[key];
  const text = `${words} ${s[key] ? 'ON' : 'OFF'}`;
  try {
    if (sim.hud) sim.hud.notify(text, 'info', 1.6);
  } catch (e) {
    void e;
  }
  return text;
}

export const ACTS = {
  ...SKY,
  gear(sim) {
    if (sim.hudAction) sim.hudAction('gear');
    return 'gear';
  },
  master: (sim) => flip(sim, 'master', 'BAT 1'),
  avionics: (sim) => flip(sim, 'avionics', 'BAT 2'),
  pump: (sim) => flip(sim, 'pump', 'Fuel pumps'),
  pump2: (sim) => flip(sim, 'pump', 'Fuel pumps'),
  autopilot(sim) {
    if (sim.hudAction) sim.hudAction('autopilot');
    return 'autopilot';
  },
};

export function linerState(id, sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  if (id === 'brake') return ac.parkingBrake ? 1 : 0;
  if (id === 'gear') return ac.gearDown ? 1 : 0;
  if (['strobe', 'beacon', 'taxi', 'nav', 'landing'].includes(id)) return lampLit(ac, id) ? 1 : 0;
  const s = heroSwitches(ac);
  if (id === 'pump2') return s.pump ? 1 : 0;
  if (id in s) return s[id] ? 1 : 0;
  return 0;
}

const _b = new THREE.Box3();

/** The box of `obj` (and its children) in `frame`'s own coordinates, from the geometry as it stands now. */
function boxIn(frame, obj, grow = 0.006) {
  frame.updateWorldMatrix(true, true);
  obj.updateWorldMatrix(true, true);
  _b.makeEmpty();
  obj.traverse((o) => {
    if (o.isMesh && o.geometry) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      _b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    }
  });
  if (_b.isEmpty()) return null;
  return _b.clone().applyMatrix4(new THREE.Matrix4().copy(frame.matrixWorld).invert()).expandByScalar(grow);
}

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/** The overhead's working switches as moving parts, and their boxes. */
export function overheadSwitches(cp, hp, clicks, ids, { low, airbus, keys = ['a', 'b'], acts = ACTS }) {
  const pr = cp.userData.printed || {};
  const E = cp.userData.eye || cp.userData.layout.E;
  const frames = {};
  let n = 0;
  for (const w of workingSpots(cp, keys)) {
    let mesh = null;
    cp.traverse((o) => {
      if (!mesh && o.isMesh && o.material === pr[w.key]) mesh = o;
    });
    const sheet = mesh && sheetOf(cp, mesh, E);
    if (!sheet) continue;
    const f = (frames[w.key] = frames[w.key] || frameOn(cp, sheet, `overhead ${w.key} frame`));
    const fl = f.userData.flipped;
    const sp = w.sp;
    const x = ((fl ? 1 - sp.u : sp.u) - 0.5) * sheet.w;
    const y = (0.5 - sp.v) * sheet.h;
    const at = (z = 0) => f.matrix.clone().multiply(T(x, y, z));
    hp.group(w.id);
    if (w.kind === 'toggle') {
      // A bat-handle toggle on its nut: thrown up (towards the sheet's top) when on.
      const r = airbus ? 0.0048 : Math.min(0.006, Math.max(0.0032, (sp.w * sheet.w) / 2));
      if (!low) hp.add(post(r * 1.25, r * 1.25, r * 0.55, 6), 0x8d939b, at());
      if (airbus && !low) hp.add(rim(r * 3.4, r * 3.4, r * 0.35, r * 0.4), 0x3d4752, at());
      const lever = low ? new THREE.BoxGeometry(r * 0.7, r * 0.7, r * 3.2).translate(0, 0, r * 1.6) : post(r * 0.26, r * 0.44, r * 3.1, 6);
      hp.moving(w.id, lever, 0xd3d7dc, at(r * 0.4), (t, out) => out.makeRotationX(THREE.MathUtils.lerp(0.45, -0.45, t)), 1, 12);
    } else {
      // An Airbus push-button: in when on; out, with its white OFF lit, when off.
      const bw = sp.w * sheet.w;
      const bh = sp.h * sheet.h;
      const t = Math.min(bw, bh) * 0.09;
      if (!low) hp.add(rim(bw - t * 2, bh - t * 2, t, Math.min(0.004, Math.min(bw, bh) * 0.2)), 0x4a5058, at());
      const cap = new THREE.BoxGeometry(bw - t * 2.4, bh - t * 2.4, 0.004).translate(0, 0, 0.002);
      hp.moving(w.id, cap, 0x262c33, at(), (s, out) => out.makeTranslation(0, 0, THREE.MathUtils.lerp(0.0016, -0.0006, s)), 1, 18);
      // The legend's OFF: in front of the cap's lower half when off, gone behind the sheet when on.
      const off = new THREE.BoxGeometry((bw - t * 2.4) * 0.62, (bh - t * 2.4) * 0.26, 0.0006).translate(0, -(bh - t * 2.4) * 0.2, 0.0043);
      hp.moving(w.id, off, 0xf1f6ff, at(), (s, out) => out.makeTranslation(0, 0, s > 0.5 ? -0.012 : THREE.MathUtils.lerp(0.0016, 0.0002, s * 2)), 1, 18);
      // FAULT, never lit (no failures on these): a dim amber bar above.
      const fault = new THREE.BoxGeometry((bw - t * 2.4) * 0.62, (bh - t * 2.4) * 0.2, 0.0005).translate(0, (bh - t * 2.4) * 0.22, 0.0042);
      hp.moving(w.id, fault, 0x4a3a1c, at(), (s, out) => out.makeTranslation(0, 0, THREE.MathUtils.lerp(0.0016, -0.0006, s)), 1, 18);
    }
    hp.group(null);
    // As big as a fingertip wants, never into the next switch along (cockpit-dress's pitch: a section's width over its switches).
    const per = [5, 5, 4, 4, 4, 4, 5, 5, 5, 5, 5, 4, 5, 4, 4, 4][sp.section] || 5;
    const pitch = ((512 / 4 - 14) / per / 512) * sheet.w;
    const half = Math.min(Math.max(0.011, (sp.w * sheet.w) / 2 + 0.004), pitch / 2 - 0.0006);
    const halfY = Math.max(0.011, (w.kind === 'button' ? (sp.h * sheet.h) / 2 : 0.006) + 0.004);
    clicks.add({ id: w.id, label: `Overhead: ${w.id.replace(/2$/, '')}`, frame: f, box: new THREE.Box3(new THREE.Vector3(x - half, y - halfY, -0.004), new THREE.Vector3(x + half, y + halfY, w.kind === 'button' ? 0.01 : 0.014)), act: acts[w.id] });
    ids.push(w.id);
    n++;
  }
  hp.note('overhead switches', n);
  return n;
}

/** The pedestal: side rails, a stowage box with a checklist, worn and placarded top. */
function pedestal(cp, hp, L, { low }) {
  if (L.pedTop == null || L.pedZ0 == null || L.pedZ1 == null) return 0;
  const pw = L.pedW || 0.52;
  const z0 = L.pedZ0 + 0.17;
  const z1 = L.pedZ1;
  const len = z1 - z0;
  if (len < 0.1) return 0;
  hp.group(null);
  // Brushed rails along both top edges, and their end caps.
  for (const s of [-1, 1]) {
    hp.add(new THREE.BoxGeometry(0.012, 0.014, len), 0x8a9097, T(L.cx + s * (pw / 2 - 0.004), L.pedTop + 0.006, z0 + len / 2));
    if (!low) for (const z of [z0 + 0.01, z1 - 0.01]) hp.add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8), 0x55595e, T(L.cx + s * (pw / 2 - 0.004), L.pedTop + 0.0145, z));
  }
  // At the aft end: a stowage box with a checklist card standing in it.
  if (!low) {
    const zb = z1 - 0.045;
    hp.add(new THREE.BoxGeometry(pw * 0.42, 0.045, 0.05), 0x23272c, T(L.cx, L.pedTop + 0.0225, zb));
    hp.add(new THREE.BoxGeometry(pw * 0.38, 0.004, 0.04), 0x0d0f11, T(L.cx, L.pedTop + 0.0452, zb));
    const card = new THREE.BoxGeometry(pw * 0.34, 0.07, 0.003);
    card.rotateX(-0.18);
    hp.add(card, 0xe9e4d6, T(L.cx, L.pedTop + 0.075, zb + 0.004));
    hp.add(new THREE.BoxGeometry(pw * 0.3, 0.008, 0.0032).rotateX(-0.18), 0x9b2a20, T(L.cx, L.pedTop + 0.1, zb - 0.001));
  }
  hp.note('pedestal detail', 1);
  return 1;
}

export function buildAirliner(cp, hp, clicks, { low = false } = {}) {
  const ud = cp.userData;
  const L = ud.layout;
  const C = ud.controls || {};
  const panel = ud.panel;
  if (!L || !panel) return null;
  const airbus = LINERS[ud.builder] !== 'boeing';
  const ids = [];
  const reg = (id, label, frame, box, opts = {}) => {
    if (!frame || !box) return;
    clicks.add({ id, label, frame, box, act: ACTS[id], halo: true, ...opts });
    ids.push(id);
  };

  // The gear lever: its whole travel, up and down.
  if (C.gear) {
    const g = C.gear;
    const v0 = g.userData.v0 != null ? g.userData.v0 : g.position.y;
    reg('gear', 'Landing gear lever', g.parent, new THREE.Box3(new THREE.Vector3(g.position.x - 0.028, v0 - 0.06, -0.002), new THREE.Vector3(g.position.x + 0.028, v0 + 0.06, 0.09)));
  }
  // The autopilot lamp-button by it.
  const ap = panel.group.children.find((o) => o.name === 'lamp AP');
  if (ap) {
    const p = ap.geometry.parameters || {};
    reg('autopilot', 'Autopilot on / off', panel.group, new THREE.Box3(new THREE.Vector3(ap.position.x - (p.width || 0.05) / 2 - 0.004, ap.position.y - (p.height || 0.018) / 2 - 0.004, -0.002), new THREE.Vector3(ap.position.x + (p.width || 0.05) / 2 + 0.004, ap.position.y + (p.height || 0.018) / 2 + 0.004, 0.02)));
  }
  // The flap lever: forward half up a step, aft half down a step.
  if (C.flap && C.flap.parent) {
    const b = boxIn(C.flap.parent, C.flap, 0.01);
    if (b) {
      // Its travel fore and aft, not only where it stands now.
      b.min.z -= 0.05;
      b.max.z += 0.05;
      b.min.y = b.max.y - 0.07;
      reg('flaps', 'Flap lever: forward half raises them a step, aft half lowers them', C.flap.parent, b, { zones: true, zoneAxis: 'z', zoneFlip: true });
    }
  }
  // The parking brake: a solid handle on the pedestal, aft and outboard of the levers, turned when set.
  if (L.pedTop != null && L.pedZ1 != null) {
    const x = L.cx + 0.13;
    const y = L.pedTop + 0.003;
    const z = L.pedZ1 - 0.12;
    hp.group('brake');
    const base = new THREE.CylinderGeometry(0.022, 0.024, 0.008, low ? 10 : 20);
    hp.add(base, 0x1a1c1f, T(x, y + 0.004, z));
    const turn = (t, out) => out.makeRotationY((t * Math.PI) / 2);
    const stem = new THREE.CylinderGeometry(0.006, 0.006, 0.03, 8).translate(0, 0.023, 0);
    hp.moving('brake', stem, 0x9aa0a7, T(x, y, z), turn, 0, 8);
    const grip = new THREE.BoxGeometry(0.06, 0.016, 0.018).translate(0, 0.045, 0);
    hp.moving('brake', grip, 0x2b2e33, T(x, y, z), turn, 0, 8);
    const tag = new THREE.BoxGeometry(0.03, 0.0025, 0.012).translate(0, 0.0545, 0);
    hp.moving('brake', tag, 0xd92a1e, T(x, y, z), turn, 0, 8);
    hp.group(null);
    clicks.add({ id: 'brake', label: 'Parking brake', frame: cp, box: new THREE.Box3(new THREE.Vector3(x - 0.04, y, z - 0.035), new THREE.Vector3(x + 0.04, y + 0.07, z + 0.035)), act: ACTS.brake });
    ids.push('brake');
    hp.note('park brake', 1);
  }
  // The overhead's working switches, moving.
  overheadSwitches(cp, hp, clicks, ids, { low, airbus });
  // The autopilot panel, worked by hand.
  let fcu = null;
  try {
    const made = buildFCU(cp, hp, clicks, { kit: airbus ? 'airbus' : 'boeing', low, palette: { mcp: L.C && L.C.mcp, lcd: L.C && L.C.lcd } });
    if (made) {
      fcu = made.fcu;
      ids.push(...made.ids);
    }
  } catch (e) {
    console.warn('[cockpit-hero] fcu', e);
  }
  try {
    pedestal(cp, hp, L, { low });
  } catch (e) {
    console.warn('[cockpit-hero] pedestal', e);
  }
  // The room worked over: crisp screens, worn sheets.
  const looks = { sharpened: 0, worn: 0 };
  try {
    looks.sharpened = sharpen(ud.displays, { low });
    if (wearPanel(panel, L, { low, airbus })) looks.worn++;
    const pr = ud.printed || {};
    if (wearSheet(pr.a, { low, seed: 11 })) looks.worn++;
    if (wearSheet(pr.b, { low, seed: 23 })) looks.worn++;
    if (wearSheet(pr.top, { low, seed: 37, corners: false, placards: [{ x: 0.06, y: 0.255, w: 0.36, h: 0.035, lines: ['NO DRINKS ON PEDESTAL'], size: 7 }] })) looks.worn++;
  } catch (e) {
    console.warn('[cockpit-hero] looks', e);
  }
  if (!ids.length) return null;
  hp.note('switches', ids.length);
  // Something to draw even if only the clickables were found (a token part).
  if (!hp.count) hp.add(new THREE.BoxGeometry(0.001, 0.001, 0.001), 0x000000, T(L.cx, L.pedTop || 0, L.pedZ1 || 0));
  const state = (id, sim) => {
    if (fcu) {
      const v = fcu.state(id, sim);
      if (v !== null) return v;
    }
    return linerState(id, sim);
  };
  return { ids, frame: cp, fcu, looks, state, airbus };
}

/** Kept for round 1's name. */
export const buildA320 = buildAirliner;
export const a320State = linerState;
// (overheadSpots is cockpit-dress's: the checks hold namedOverheadSpots to it.)
export { overheadSpots };
