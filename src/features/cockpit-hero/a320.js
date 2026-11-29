/**
 * THE A320, a hero cockpit (after the Skylark). flightdeck.js builds the deck
 * and cockpit-deep makes it an Airbus (the padded coaming over a framed FCU,
 * disc lever heads, side-sticks, trim wheels); what it lacked was a hand on
 * it. Here the switches that matter WORK:
 *
 *   the gear lever       on the centre panel (the game's own gear action)
 *   the autopilot        the AP button by the gear (the game's autopilot)
 *   the flap lever       on the pedestal: forward half a step up, aft half a
 *                        step down
 *   the parking brake    a solid PARK BRK handle on the pedestal, turned
 *                        when set (the game's own action)
 *   the overhead         EXT LT (strobe, beacon, wing / taxi, nav, landing:
 *                        the aeroplane's own lamp switches), ELEC BAT 1 / 2,
 *                        FUEL pumps, found where cockpit-dress printed them
 *
 * The builder's own levers are batched with the deck's movers, so a lever
 * under the pointer is lit by a steady halo (clickable.js) instead of a tint;
 * the new handle is tinted like the Skylark's switches.
 */
import * as THREE from '../../vendor/three.module.js';
import { sheetOf } from '../cockpit-deep/parts.js';
import { ACTS as SKY, lampLit, heroSwitches } from './skylark.js';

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
          const sp = square ? { u: (bx + bw / 2) / W, v: (y0 + bh / 2) / H, w: bw / W, h: bh / H } : { u: (bx + bw / 2) / W, v: (y0 + bh * 0.62) / H, w: 8 / W, h: 8 / H };
          out.push({ ...sp, section, item: i, line: l });
        }
      }
    }
  }
  return out;
}

/** Which overhead switches work: [section index in art.js OVERHEAD, item, switch id]. */
const OVERHEAD_WORKS = [
  [12, 0, 'strobe'],
  [12, 1, 'beacon'],
  [12, 2, 'taxi'],
  [12, 3, 'nav'],
  [12, 4, 'landing'],
  [9, 0, 'master'],
  [9, 1, 'avionics'],
  [8, 0, 'pump'],
  [8, 2, 'pump'],
];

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
  autopilot(sim) {
    if (sim.hudAction) sim.hudAction('autopilot');
    return 'autopilot';
  },
};

export function a320State(id, sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  if (id === 'brake') return ac.parkingBrake ? 1 : 0;
  if (id === 'gear') return ac.gearDown ? 1 : 0;
  if (['strobe', 'beacon', 'taxi', 'nav', 'landing'].includes(id)) return lampLit(ac, id) ? 1 : 0;
  const s = heroSwitches(ac);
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

export function buildA320(cp, hp, clicks, { low = false } = {}) {
  const ud = cp.userData;
  const L = ud.layout;
  const C = ud.controls || {};
  const panel = ud.panel;
  if (!L || !panel) return null;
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
  // The autopilot button by it.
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
    hp.add(base, 0x1a1c1f, new THREE.Matrix4().makeTranslation(x, y + 0.004, z));
    const turn = (t, out) => out.makeRotationY((t * Math.PI) / 2);
    const stem = new THREE.CylinderGeometry(0.006, 0.006, 0.03, 8).translate(0, 0.023, 0);
    hp.moving('brake', stem, 0x9aa0a7, new THREE.Matrix4().makeTranslation(x, y, z), turn, 0, 8);
    const grip = new THREE.BoxGeometry(0.06, 0.016, 0.018).translate(0, 0.045, 0);
    hp.moving('brake', grip, 0x2b2e33, new THREE.Matrix4().makeTranslation(x, y, z), turn, 0, 8);
    const tag = new THREE.BoxGeometry(0.03, 0.0025, 0.012).translate(0, 0.0545, 0);
    hp.moving('brake', tag, 0xd92a1e, new THREE.Matrix4().makeTranslation(x, y, z), turn, 0, 8);
    hp.group(null);
    clicks.add({ id: 'brake', label: 'Parking brake', frame: cp, box: new THREE.Box3(new THREE.Vector3(x - 0.04, y, z - 0.035), new THREE.Vector3(x + 0.04, y + 0.07, z + 0.035)), act: ACTS.brake });
    ids.push('brake');
    hp.note('park brake', 1);
  }
  // The overhead's working switches, where cockpit-dress printed them.
  const pr = ud.printed || {};
  const dressed = pr.dressed || {};
  const E = ud.eye || L.E;
  for (const key of ['a', 'b']) {
    if (!pr[key] || !dressed[key]) continue;
    let mesh = null;
    cp.traverse((o) => {
      if (!mesh && o.isMesh && o.material === pr[key]) mesh = o;
    });
    const sheet = mesh && sheetOf(cp, mesh, E);
    if (!sheet) continue;
    for (const sp of namedOverheadSpots(...dressed[key])) {
      if (sp.line !== 0) continue;
      const w = OVERHEAD_WORKS.find(([s, i]) => s === sp.section && i === sp.item);
      if (!w || ids.includes(w[2])) continue;
      const p = sheet.at(sp.u, sp.v);
      const half = Math.max(0.011, (sp.w * sheet.w) / 2 + 0.004);
      const box = new THREE.Box3(p.clone().addScalar(-half), p.clone().addScalar(half));
      reg(w[2], `Overhead: ${w[2]}`, cp, box);
    }
  }
  if (!ids.length) return null;
  hp.note('switches', ids.length);
  // Something to draw even if only the clickables were found (the handle above, or a token part).
  if (!hp.count) hp.add(new THREE.BoxGeometry(0.001, 0.001, 0.001), 0x000000, new THREE.Matrix4().makeTranslation(L.cx, L.pedTop || 0, L.pedZ1 || 0));
  return { ids, frame: cp };
}
