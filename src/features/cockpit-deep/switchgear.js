/**
 * SWITCHES THAT STAND OUT OF THE PANEL.
 *
 * The overhead, the pedestal, a fighter's side consoles and the glareshield's
 * control panels are printed sheets: every toggle, knob and push-button on
 * them was ink. Here each one gets its solid part, standing where the print
 * has it: a bat-handle toggle on its nut, thrown the way it is printed; a
 * knurled knob with its skirt and pointer; a raised rim round each
 * push-button's legend (the legend stays the print, read through the rim).
 *
 * Where each one is comes from the same sums the painters use: art.js
 * overheadSpots / pedestalSpots for the sheets cockpit-dress reprinted, and
 * `gridSpots` (kit.js switchPanelMaterial's own sequence, replayed) for the
 * ones it left. All of them go into the room's one fittings mesh (parts.js).
 */
import * as THREE from '../../vendor/three.module.js';
import { overheadSpots, pedestalSpots } from '../cockpit-dress/art.js';
import { basis, local, post, rim, sheetOf } from './parts.js';

export const GEAR = Object.freeze({
  nut: 0x8d939b,
  bat: 0xd3d7dc,
  knob: 0x191c20,
  skirt: 0x101214,
  mark: 0xe8ecef,
  rim: 0x4a5058,
  master: 0xe9ecef,
  red: 0xb3241c,
});

/**
 * kit.js switchPanelMaterial({ rows, cols, seed }) replayed: the same generator,
 * the same draws from it in the same order, so cell (i, j) is the kind it was
 * painted. Each: { u, v (down), w, h (fractions of the sheet), kind, up }.
 */
export function gridSpots(rows, cols, seed, aspect) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = [];
  const cw = 1 / cols;
  const rh = 1 / rows;
  // A length that was `k * rh` pixels of height, as a fraction of the width.
  const wOf = (k) => k * rh * aspect;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = i * cw + cw / 2;
      const v = j * rh + rh / 2;
      const kind = rnd();
      rnd(); // its label
      if (kind < 0.45) {
        rnd(); // lit or not
        out.push({ u, v: v + rh * 0.03, w: cw * 0.6, h: rh * 0.5, kind: 'button' });
      } else if (kind < 0.8) {
        out.push({ u, v: v + rh * 0.05, w: wOf(0.26), h: rh * 0.26, kind: 'toggle', up: true });
      } else {
        rnd(); // its pointer
        out.push({ u, v: v + rh * 0.05, w: wOf(0.34), h: rh * 0.34, kind: 'knob' });
      }
    }
  }
  return out;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();

/** One toggle: a hex nut and a bat handle thrown up (towards the sheet's top) or down. */
function addToggle(parts, F, r, up, low, colour = GEAR.bat) {
  if (low || r < 0.003) {
    // Low, or a sheet so crowded its toggles are a few millimetres across: the handle alone, a square
    // bar (12 triangles); its nut stays the print's.
    const bar = new THREE.BoxGeometry(r * 0.7, r * 0.7, r * 3.2);
    bar.translate(0, 0, r * 1.6);
    parts.add(bar, colour, local(F, 0, 0, 0, up ? -0.42 : 0.42));
    return;
  }
  parts.add(post(r * 1.25, r * 1.25, r * 0.55, 6), GEAR.nut, F);
  const lever = post(r * 0.26, r * 0.44, r * 3.1, 6);
  parts.add(lever, colour, local(F, 0, 0, r * 0.4, up ? -0.42 : 0.42));
}

/** One knob: skirt, knurled body, a white pointer line on its face. */
function addKnob(parts, F, r, low, colour = GEAR.knob) {
  if (!low) parts.add(post(r * 1.18, r * 1.08, r * 0.3, 14), GEAR.skirt, F);
  parts.add(post(r * 0.9, r * 0.8, r * (low ? 1.45 : 1.15), low ? 8 : 14), colour, local(F, 0, 0, low ? 0 : r * 0.3));
  const mark = new THREE.BoxGeometry(r * 0.16, r * 0.62, r * 0.05);
  mark.translate(0, r * 0.42, r * 1.47);
  parts.add(mark, GEAR.mark, F);
}

/**
 * Stand the parts for `spots` on `sheet`. `low`: toggles and knobs only, fewer
 * sides (a rim is 24 triangles a button, and an Airbus overhead has 150).
 */
export function standOn(parts, sheet, spots, { low = false, scale = 1, name = 'sheet' } = {}) {
  let n = 0;
  // A sheet seen from behind its own winding: turn the frame round its up axis, so it stays right-handed.
  const U = sheet.U.clone();
  if (new THREE.Vector3().crossVectors(U, sheet.V).dot(sheet.N) < 0) U.negate();
  for (const sp of spots) {
    sheet.at(sp.u, sp.v, _p);
    const F = basis(_p, U, sheet.V, sheet.N, 1, _m).clone();
    if (sp.kind === 'toggle') {
      const r = Math.min(0.006, Math.max(0.0028, (sp.w * sheet.w) / 2)) * scale;
      addToggle(parts, F, r, sp.up !== false, low);
    } else if (sp.kind === 'knob') {
      const r = Math.min(0.016, Math.max(0.005, (sp.r ? sp.r * sheet.w : (sp.w * sheet.w) / 2) * 0.92)) * scale;
      addKnob(parts, F, r, low);
    } else if (sp.kind === 'master') {
      // An engine master: a big white-capped lever on a guarded base.
      const r = Math.min(0.012, sp.r * sheet.w * 0.7);
      parts.add(post(r * 1.5, r * 1.3, r * 0.5, low ? 6 : 10), GEAR.skirt, F);
      parts.add(post(r * 0.34, r * 0.34, r * 2.6, 6), GEAR.nut, local(F, 0, 0, r * 0.4, -0.5));
      const cap = new THREE.SphereGeometry(r * 0.72, low ? 6 : 10, low ? 4 : 6);
      parts.add(cap, GEAR.master, local(F, 0, r * 1.45, r * 2.9));
    } else if (sp.kind === 'button') {
      if (low) continue;
      const w = sp.w * sheet.w;
      const h = sp.h * sheet.h;
      if (w < 0.006 || h < 0.005) continue;
      const t = Math.min(w, h) * 0.09;
      parts.add(rim(w - t * 2, h - t * 2, t, Math.min(0.004, Math.min(w, h) * 0.2)), GEAR.rim, F);
    } else continue;
    n++;
  }
  parts.note(name, n);
  return n;
}

function meshOf(cp, pick) {
  let found = null;
  cp.traverse((o) => {
    if (!found && o.isMesh && pick(o)) found = o;
  });
  return found;
}

function meshesOf(cp, pick) {
  const out = [];
  cp.traverse((o) => {
    if (o.isMesh && pick(o)) out.push(o);
  });
  return out;
}

const aspectOf = (mat) => {
  const img = mat && mat.map && mat.map.image;
  return img && img.width ? img.height / img.width : 1;
};

/** Every printed sheet in this room that has switches, with the parts standing on it. Returns how many. */
export function fitSwitchgear(cp, parts, E, { low = false } = {}) {
  const ud = cp.userData;
  const fam = ud.family;
  const pr = ud.printed || {};
  const dressed = pr.dressed || {};
  let n = 0;
  const on = (mesh, spots, name, scale = 1) => {
    const sheet = mesh && sheetOf(cp, mesh, E);
    if (sheet) n += standOn(parts, sheet, spots, { low, name, scale });
  };
  const using = (mat) => (mat ? meshOf(cp, (o) => o.material === mat) : null);
  // A hero room (features/cockpit-hero) builds its working switches itself, as parts that move: leave their spots.
  const skip = ud.heroSkip || null;
  const left = (key, spots) => (skip && skip.overhead && skip.overhead[key] && dressed[key] ? spots.filter((_, i) => !skip.overhead[key].has(i)) : spots);
  if (fam === 'airliner') {
    if (pr.a) on(using(pr.a), dressed.a ? left('a', overheadSpots(...dressed.a)) : gridSpots(6, 9, 71, aspectOf(pr.a)), 'overhead');
    if (pr.b) on(using(pr.b), dressed.b ? left('b', overheadSpots(...dressed.b)) : gridSpots(8, 9, 83, aspectOf(pr.b)), 'overhead aft');
    if (pr.top) on(using(pr.top), dressed.top ? pedestalSpots(...dressed.top) : gridSpots(7, 2, 21, aspectOf(pr.top)), 'pedestal');
    // The EFIS control panels either side of the autopilot panel (seed 9 on the right, 4 on the left).
    for (const m of meshesOf(cp, (o) => o.name === 'EFIS panel')) {
      const sheet = sheetOf(cp, m, E);
      if (!sheet) continue;
      const right = sheet.mid.x > (ud.layout ? ud.layout.cx : E.x);
      n += standOn(parts, sheet, gridSpots(1, 4, right ? 9 : 4, aspectOf(m.material)), { low, name: 'EFIS' });
    }
    // The autopilot panel's selector knobs, between its windows.
    const ap = !(skip && skip.fcu) && meshOf(cp, (o) => /^display (FCU|MCP)$/.test(o.name));
    if (ap) on(ap, [1, 2, 3].map((i) => ({ u: i / 4, v: 0.56, r: 0.017, kind: 'knob' })), 'autopilot knobs');
  } else if (fam === 'heli') {
    if (pr.top) on(using(pr.top), dressed.top ? left('top', overheadSpots(...dressed.top)) : gridSpots(6, 4, 61, aspectOf(pr.top)), 'overhead');
  } else if (fam === 'jet' || fam === 'racer') {
    // The side consoles: seed 11 on the right, 5 on the left (jet.js).
    for (const m of meshesOf(cp, (o) => o.name === 'console top')) {
      const sheet = sheetOf(cp, m, E);
      if (!sheet) continue;
      n += standOn(parts, sheet, gridSpots(8, 3, sheet.mid.x > E.x ? 11 : 5, aspectOf(m.material)), { low, name: 'console' });
    }
    // The up-front control's keys under the HUD (jet.js: one row of five, seed 3).
    const ufc = meshOf(cp, (o) => o.name === 'UFC keys');
    if (ufc) on(ufc, gridSpots(1, 5, 3, aspectOf(ufc.material)), 'UFC');
  }
  return n;
}
