/**
 * DECK KITS: what makes a flight deck its own maker's, modelled.
 *
 * The airliner builder (aircraft/cockpit/flightdeck.js) lays every deck out
 * from one plan: a flat shelf for a glareshield, a strip for the autopilot
 * panel, the same wheel on every column. From the seat an A320, a 737 and a
 * 747 were the same room in three colours. A kit re-models, over that plan
 * and from its own numbers (`userData.layout`, `userData.controls`):
 *
 *   coaming    the glareshield as a padded roll with a nose and an underside
 *              that shades the autopilot panel; Airbus's pale blue-grey with
 *              the raised middle over the FCU, Boeing's deep dark brow
 *   autopilot  the panel as a unit standing out of the coaming: Airbus's slim
 *              FCU, each window in its own frame, a lip under it; Boeing's
 *              tall MCP with its row of mode keys and selector knobs, the
 *              six-pack annunciators outboard of it
 *   yoke       a Boeing control wheel: the W of two horns on a hub, grips,
 *              trim switches, the checklist plate; raised to where the horns
 *              stand either side of the pilot's two screens (never in front of
 *              them: the hub stays under the line of sight to their foot)
 *   quadrant   the thrust levers in a housing with their slots and gates;
 *              Boeing's reverser levers riding on them, Airbus's disconnect
 *              buttons and the trim wheels either side; flap and speed-brake
 *              gates; a keypad over each CDU
 *   wide       the A380 / A350: a keyboard on each pull-out table
 *
 * Nothing is driven here. Every control is still the builder's own group,
 * turned by the builder from the sim's inputs; a kit only changes what hangs
 * on it (movers.js). Static pieces go into the room's one fittings mesh.
 */
import * as THREE from '../../vendor/three.module.js';
import { roundedBox } from '../../aircraft/cockpit/kit.js';
import { basis, local, post, rim, tube, sheetOf } from './parts.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const UP = V3(0, 1, 0);
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
/** A bevelled block; on Low a plain box (a twelfth of the triangles). */
let LOW = false;
const block = (w, h, d, r = 0.004, seg = 1) => (LOW ? new THREE.BoxGeometry(w, h, d) : roundedBox(w, h, d, r, seg));

/**
 * Where a control is held, said out loud (cockpit-plus's pilot closes a hand
 * round it: pilot.js gripOf reads `userData.grips[how]`): the centre of the
 * grip on its axis, the axis, its radius, in the control's own frame.
 */
function holds(bone, how, c, a, r) {
  bone.userData.grips = bone.userData.grips || {};
  bone.userData.grips[how] = { c: c.clone(), a: a.clone().normalize(), r };
}

/** The look of each maker's deck. */
export const MAKER = Object.freeze({
  airbus: { kit: 'airbus', coaming: 0x5a6a79, seam: 0x8794a1, unit: 0x3c4753, frame: 0x252d35, key: 0x566370, knob: 0x1b1f24, housing: 0x44505c },
  boeing: { kit: 'boeing', coaming: 0x2b2a28, seam: 0x4a4844, unit: 0x3d3a35, frame: 0x2a2826, key: 0x3a3936, knob: 0x8f8d88, housing: 0x4d4a44 },
  antonov: { kit: 'plain', coaming: 0x1f3d45, seam: 0x35606b, unit: 0x356470, frame: 0x1b3238, key: 0x2c4a52, knob: 0x1b1f24, housing: 0x32606b },
  lockheed: { kit: 'plain', coaming: 0x262c29, seam: 0x424a45, unit: 0x3a443f, frame: 0x1f2522, key: 0x333b37, knob: 0x1b1f24, housing: 0x39433e },
  rockwell: { kit: 'plain', coaming: 0x222527, seam: 0x3c4043, unit: 0x33383c, frame: 0x1c1f21, key: 0x2e3336, knob: 0x1b1f24, housing: 0x30353a },
  other: { kit: 'plain', coaming: 0x2a2b2d, seam: 0x484a4d, unit: 0x464b52, frame: 0x24272a, key: 0x393d42, knob: 0x1b1f24, housing: 0x41464d },
});

export function makerOf(C) {
  if (!C) return MAKER.other;
  // The C-17's deck is Boeing-built but flown on sticks, in military grey: not a 737's.
  if (C.maker === 'boeing' && C.stick !== 'yoke') return MAKER.lockheed;
  return MAKER[C.maker] || MAKER.other;
}

function rel(root, o, out = new THREE.Matrix4()) {
  out.identity();
  for (let p = o; p && p !== root; p = p.parent) {
    p.updateMatrix();
    out.premultiply(p.matrix);
  }
  return out;
}

function boxOf(cp, mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(rel(cp, mesh));
}

function find(cp, pick) {
  let f = null;
  cp.traverse((o) => {
    if (!f && o.isMesh && pick(o)) f = o;
  });
  return f;
}

/**
 * A section swept along x: `section(x)` gives the loop [[z, y], ...] at x
 * (top first, round the nose, back along the underside). Smooth-shaded,
 * closed at both ends, facing out.
 */
export function sweep(section, x0, x1, n) {
  const pos = [];
  const idx = [];
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const loop = section(x, i / n);
    m = loop.length;
    for (const [z, y] of loop) pos.push(x, y, z);
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      const b = a + m;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // The ends: a fan over each loop.
  for (const [i, flip] of [[0, true], [n, false]]) {
    const o = i * m;
    for (let j = 1; j < m - 1; j++) idx.push(o, flip ? o + j + 1 : o + j, flip ? o + j : o + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Facing out: the first point of the loop is on top.
  if (g.attributes.normal.getY(Math.floor(n / 2) * m) < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/* ------------------------------------------------------------------ *
 * The coaming and the autopilot panel
 * ------------------------------------------------------------------ */

function coaming(cp, parts, L, K, low) {
  const glare = find(cp, (o) => o.name === 'glareshield');
  if (!glare) return null;
  const gb = boxOf(cp, glare);
  const { yG, zLip, cx } = L;
  const x0 = gb.min.x + 0.004;
  const x1 = gb.max.x - 0.004;
  const ap = find(cp, (o) => /^display (FCU|MCP)$/.test(o.name));
  const apHalf = ap ? (boxOf(cp, ap).max.x - boxOf(cp, ap).min.x) / 2 : 0.35;
  const deep = K.kit === 'boeing';
  // The roll: [z from the lip, y over the shelf]. Its nose overhangs the autopilot panel by a hand's
  // breadth; its underside stays over the line from the eye to the panel's top edge.
  const base = deep
    ? [[-0.115, 0.001], [-0.09, 0.021], [-0.03, 0.034], [0.02, 0.031], [0.047, 0.015], [0.054, -0.006], [0.046, -0.022], [0.03, -0.028], [0.012, -0.03]]
    : [[-0.085, 0.001], [-0.065, 0.014], [-0.02, 0.022], [0.02, 0.019], [0.042, 0.007], [0.048, -0.01], [0.041, -0.023], [0.028, -0.028], [0.012, -0.03]];
  const section = (x) => {
    // Airbus: the raised middle over the FCU. Every deck: the roll thins a little to its ends.
    const hump = K.kit === 'airbus' ? 1 + 0.55 * (1 - smooth(apHalf + 0.02, apHalf + 0.2, Math.abs(x - cx))) : 1;
    const end = 1 - 0.25 * smooth(0.15, 0, Math.min(x - x0, x1 - x));
    return base.map(([z, y]) => [zLip + z, yG + (y > 0 ? y * hump * end : y)]);
  };
  parts.as('coaming');
  parts.add(sweep(section, x0, x1, low ? 10 : 26), K.coaming);
  // The seam along its crown: piping, a line of light.
  if (!low) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const x = x0 + 0.01 + ((x1 - x0 - 0.02) * i) / 12;
      const s = section(x);
      pts.push(V3(x, s[2][1] + 0.0015, s[2][0] - 0.022));
    }
    parts.add(tube(pts, 0.0028, 24, 5), K.seam);
  }
  parts.note('coaming');
  return { x0, x1, apHalf, ap };
}

function autopilotUnit(cp, parts, L, K, E, co, low) {
  if (!co || !co.ap) return;
  const sh = sheetOf(cp, co.ap, E);
  if (!sh) return;
  const U = V3(1, 0, 0);
  const N = V3(0, 0, 1);
  const F = basis(sh.mid, U, UP, N);
  const w = sh.w;
  const h = sh.h;
  parts.as('autopilot panel');
  // The unit's own frame, standing out of the housing round the glass.
  parts.add(rim(w, h, 0.011, 0.007), K.unit, local(F, 0, 0, -0.001));
  // A hero room (features/cockpit-hero fcu.js) lays the panel out itself, its knobs and keys solid and working.
  const hero = !!(cp.userData.heroSkip && cp.userData.heroSkip.fcu);
  // Each window in its recess (displays.js paintMCP: four fields, each window 68 % of its field, from 32 % to 74 % down).
  if (!low && !hero) for (let i = 0; i < 4; i++) parts.add(rim(w * 0.17, h * 0.42, 0.0026, 0.0032), K.frame, local(F, w * ((i + 0.5) / 4 - 0.5), h * (0.5 - 0.53), 0));
  if (hero) {
    // Only the unit's foot: the face above is the hero's.
    parts.add(block(w + 0.03, 0.007, 0.022, 0.003, 1), K.unit, local(F, 0, -h / 2 - 0.0085, -0.004));
  } else if (K.kit === 'boeing') {
    // The MCP's lower deck: a row of mode keys under the windows, selector knobs between the groups,
    // the vertical-speed thumbwheel at the right.
    const dy = -h / 2 - 0.021;
    const body = block(w + 0.034, 0.036, 0.03, 0.006, 2);
    parts.add(body, K.unit, local(F, 0, dy, -0.012));
    const keys = low ? 6 : 12;
    for (let i = 0; i < keys; i++) {
      const x = w * ((i + 0.5) / keys - 0.5) * 0.84 - w * 0.03;
      if (!low && i % 4 === 3) {
        // A selector between the groups: skirt, body, a white index.
        parts.add(post(0.0115, 0.0105, 0.004, 12), 0x1b1c1d, local(F, x, dy, 0.003));
        parts.add(post(0.0088, 0.0078, 0.014, 12), K.knob, local(F, x, dy, 0.006));
        parts.add(new THREE.BoxGeometry(0.0016, 0.007, 0.0012), 0xf2f2ea, local(F, x, dy + 0.004, 0.0205));
      } else parts.add(block(0.019, 0.015, 0.006, 0.0018, 1), K.key, local(F, x, dy, 0.004));
    }
    const wheel = new THREE.CylinderGeometry(0.012, 0.012, 0.012, 14);
    wheel.rotateZ(Math.PI / 2);
    parts.add(wheel, 0x1b1c1d, local(F, w * 0.47, dy, -0.002));
    parts.note('MCP keys', keys);
  } else {
    // A lip under the unit: the FCU's foot, with its shadow on the panel under it.
    parts.add(block(w + 0.03, 0.007, 0.022, 0.003, 1), K.unit, local(F, 0, -h / 2 - 0.0085, -0.004));
    if (K.kit === 'airbus' && !low) {
      // The FCU's push-buttons under the windows: LOC, AP1, AP2, A/THR, EXPED, APPR.
      for (const [i, u] of [-0.41, -0.07, 0.0, 0.07, 0.29, 0.41].entries()) parts.add(block(0.017, 0.006, 0.006, 0.0015, 1), i % 5 ? K.key : 0x2f3a45, local(F, w * u, -h / 2 - 0.0085, 0.008));
      parts.note('FCU keys', 6);
    }
  }
  parts.note('autopilot panel');
  // Outboard of the EFIS panels (where cockpit-deep's MASTER WARN / CAUT caps are): Boeing's six-pack
  // annunciators, Airbus's CHRONO and side-stick priority.
  cp.traverse((o) => {
    if (!o.isMesh || o.name !== 'EFIS panel' || K.kit === 'plain') return;
    const es = sheetOf(cp, o, E);
    if (!es) return;
    const s = Math.sign(es.mid.x - L.cx) || 1;
    const x = es.mid.x + s * (es.w / 2 + 0.034 + 0.058);
    if (x - 0.04 < co.x0 || x + 0.04 > co.x1) return;
    const G = basis(V3(x, es.mid.y, es.mid.z - 0.004), U, UP, N);
    if (K.kit === 'boeing') {
      parts.add(block(0.064, 0.05, 0.014, 0.003, 1), 0x1c1b1a, local(G, 0, 0, 0.001));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) parts.add(new THREE.BoxGeometry(0.027, 0.0125, 0.004), (r + c) % 2 ? 0x54431f : 0x4a3a1c, local(G, (c - 0.5) * 0.03, (1 - r) * 0.0148, 0.009));
      parts.note('six-pack');
    } else {
      parts.add(block(0.046, 0.074, 0.012, 0.003, 1), 0x1c1f23, local(G, -s * 0.006, 0, 0.002));
      parts.add(new THREE.BoxGeometry(0.034, 0.028, 0.012), 0x2c343c, local(G, -s * 0.006, 0.017, 0.009));
      parts.add(new THREE.BoxGeometry(0.034, 0.028, 0.012), 0x5a1a16, local(G, -s * 0.006, -0.017, 0.009));
      parts.note('priority caps');
    }
  });
}

/* ------------------------------------------------------------------ *
 * A Boeing control wheel
 * ------------------------------------------------------------------ */

/**
 * The wheel, in its own frame (the hub at the origin, +z at the pilot):
 * two horns up from a hub, a grip on each, the trim switches on the
 * captain's outboard horn, the checklist plate on the hub.
 */
export function wheelPieces(add, { half = 0.2, rise = 0.19, low = false, out = -1 } = {}) {
  const rubber = 0x18191b;
  add(block(0.13, 0.078, 0.062, 0.02, low ? 1 : 2), 0x1f2022, T(0, 0, 0));
  // The plate with the checklist under its clip.
  add(new THREE.BoxGeometry(0.098, 0.058, 0.006), 0x2c2d30, T(0, 0, 0.033));
  add(new THREE.BoxGeometry(0.082, 0.046, 0.002), 0xe6e0cc, T(0, -0.002, 0.0368));
  if (!low) for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(i % 2 ? 0.05 : 0.064, 0.0022, 0.0008), 0x3a3a38, T(i % 2 ? -0.007 : 0, 0.014 - i * 0.0078, 0.0381));
  add(new THREE.BoxGeometry(0.04, 0.009, 0.006), 0x9a9fa6, T(0, 0.024, 0.038));
  for (const s of [-1, 1]) {
    const pts = [V3(s * 0.05, -0.004, 0), V3(s * half * 0.62, -0.02, 0.002), V3(s * half * 0.92, 0.0, 0.006), V3(s * half, rise * 0.4, 0.01), V3(s * half * 0.985, rise * 0.82, 0.012), V3(s * half * 0.95, rise, 0.012)];
    add(tube(pts, 0.0165, low ? 7 : 20, low ? 5 : 9), rubber, null);
    // The grip: thicker, ribbed where the fingers go.
    const grip = new THREE.CylinderGeometry(0.0215, 0.0225, rise * 0.4, low ? 7 : 10);
    add(grip, 0x101112, local(T(s * half * 0.995, rise * 0.6, 0.011), 0, 0, 0, 0.04, 0, s * 0.06));
    // The horn's head.
    add(block(0.044, 0.03, 0.04, 0.01, 1), 0x1f2022, T(s * half * 0.945, rise + 0.008, 0.012));
    if (s === out) {
      // Stabiliser trim: the two thumb switches on the outboard horn.
      for (const dx of [-0.008, 0.008]) add(new THREE.BoxGeometry(0.008, 0.013, 0.012), 0x8d9299, T(s * half * 0.945 + dx, rise + 0.026, 0.02));
    } else add(post(0.006, 0.006, 0.008, 8), 0x8a1d18, local(T(s * half * 0.945, rise + 0.012, 0.03), 0, 0, 0));
  }
}

function yokes(cp, movers, L, E, low) {
  const C = cp.userData.controls || {};
  if (!C.yokes || !C.yokes.length) return 0;
  // The foot of the pilot's screens, as the eye sees it.
  const P = rel(cp, L.panel.group);
  let n = 0;
  for (const y of C.yokes) {
    const wheel = y.userData.wheel;
    if (!wheel) continue;
    y.updateMatrix();
    const fwd = 0;
    const zy = y.position.z - fwd;
    const u = y.position.x - L.cx;
    const foot = V3(u, L.dv - L.du / 2, 0.013).applyMatrix4(P);
    // (Taken at the hub's far face, where that line is lowest over it.)
    const yLOS = E.y + ((foot.y - E.y) * (zy - 0.035 - E.z)) / (foot.z - E.z);
    // The hub: as high as a real one sits, but its top and its clip under the line to the screens' foot.
    const hubY = Math.min(E.y - 0.5, yLOS - 0.058);
    const lift = Math.max(0, hubY - y.position.y);
    movers.retire(wheel);
    wheel.position.set(0, lift, -fwd);
    wheel.updateMatrix();
    const out = Math.sign(y.position.x - L.cx) || -1;
    // Wide enough that each horn stands outboard of the screens it frames, as the eye sees them:
    // the pair's outer edge, brought from the panel's distance to the wheel's.
    const pairHalf = L.du * 1.05 + 0.012 + 0.014;
    const half = THREE.MathUtils.clamp((pairHalf * (zy - E.z)) / (foot.z - E.z) + 0.024 + 0.012, 0.19, 0.235);
    wheelPieces((g, hex, m) => movers.add(wheel, g, hex, m), { low, out, half });
    // Each hand closes round its grip (wheelPieces: the sleeve on each horn, canted a little).
    for (const sd of [-1, 1]) {
      const G = local(T(sd * half * 0.995, 0.19 * 0.6, 0.011), 0, 0, 0, 0.04, 0, sd * 0.06);
      holds(wheel, sd < 0 ? 'left' : 'right', V3(0, 0, 0).applyMatrix4(G), V3(0, 1, 0).transformDirection(G), 0.0225);
    }
    // The column's head: from where the builder's column ends up to the hub.
    const len = Math.hypot(lift, fwd) + 0.03;
    const neck = new THREE.CylinderGeometry(0.026, 0.032, len, low ? 7 : 10);
    neck.translate(0, len / 2 - 0.015, 0);
    movers.add(y, neck, 0x232528, new THREE.Matrix4().makeRotationX(-Math.atan2(fwd, lift)));
    n++;
  }
  movers.note('control wheel', n);
  return n;
}

/* ------------------------------------------------------------------ *
 * The quadrant
 * ------------------------------------------------------------------ */

function quadrant(cp, parts, movers, L, K, E, low) {
  const C = cp.userData.controls || {};
  const levers = C.levers || [];
  if (!levers.length) return;
  const xs = levers.map((l) => l.position.x);
  const xa = Math.min(...xs);
  const xb = Math.max(...xs);
  const xc = (xa + xb) / 2;
  const z = levers[0].position.z;
  const y = L.pedTop;
  const span = xb - xa;
  parts.as('thrust quadrant');
  // The housing the levers come out of, a slot for each, and the gate plates either side.
  // (It stops short of the pedestal's head, where the systems screen and the CDUs are.)
  const zf = Math.max(z - 0.09, L.pedZ0 + 0.17 + 0.01);
  const zb = z + 0.1;
  const zm = (zf + zb) / 2;
  const len = zb - zf;
  parts.add(block(span + 0.085, 0.028, len, 0.012, 2), K.housing, T(xc, y + 0.011, zm));
  for (const x of xs) parts.add(new THREE.BoxGeometry(0.019, 0.004, len - 0.04), 0x0c0d0e, T(x, y + 0.0245, zm));
  for (const s of [-1, 1]) {
    const gx = xc + s * (span / 2 + 0.034);
    parts.add(block(0.006, 0.05, len - 0.02, 0.002, 1), 0x2a2d31, T(gx, y + 0.04, zm));
    if (!low) for (let i = 0; i < 5; i++) parts.add(new THREE.BoxGeometry(0.008, 0.0025, 0.004), 0xe9ecef, T(gx, y + 0.066, zf + 0.025 + (i * (len - 0.05)) / 4));
  }
  parts.note('thrust quadrant');
  // The hand lies over the levers' heads, its fingers round them (each kit's head: a bar, a disc, a round grip).
  for (const lv of levers) holds(lv, 'top', K.kit === 'boeing' ? V3(0, 0.172, 0.004) : V3(0, K.kit === 'airbus' ? 0.168 : 0.17, 0), V3(1, 0, 0), K.kit === 'airbus' ? 0.0215 : K.kit === 'boeing' ? 0.0185 : 0.016);
  if (K.kit === 'airbus') {
    // The pitch-trim wheels either side of the levers, half sunk in the pedestal.
    for (const s of [-1, 1]) {
      const wx = xc + s * (span / 2 + 0.058);
      const disc = new THREE.CylinderGeometry(0.07, 0.07, 0.014, low ? 16 : 28);
      disc.rotateZ(Math.PI / 2);
      parts.add(disc, 0x121314, T(wx, y + 0.012, z + 0.02));
      if (!low) {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI - Math.PI / 2 + 0.3;
          parts.add(new THREE.BoxGeometry(0.0145, 0.003, 0.005), 0xd9dcdf, local(T(wx, y + 0.012, z + 0.02), 0, 0, 0, -a, 0, 0).multiply(T(0, 0.0685, 0)));
        }
      }
    }
    parts.note('trim wheel', 2);
    // On the levers: the autothrust disconnect buttons, outboard of each head.
    levers.forEach((lv, i) => {
      const s = lv.position.x < xc ? -1 : lv.position.x > xc ? 1 : i ? 1 : -1;
      const b = new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 10);
      b.rotateZ(Math.PI / 2);
      movers.add(lv, b, 0xb3241c, T(s * 0.035, 0.17, 0));
      // The head's cheeks: an Airbus lever's head is a disc, not a bar.
      const cheek = new THREE.CylinderGeometry(0.02, 0.02, 0.05, low ? 10 : 16);
      cheek.rotateZ(Math.PI / 2);
      movers.add(lv, cheek, 0x23272c, T(0, 0.168, 0));
    });
    movers.note('lever head', levers.length);
  } else if (K.kit === 'boeing') {
    // Reverse-thrust levers, riding on the thrust levers, folded forward.
    for (const lv of levers) {
      const arm = new THREE.BoxGeometry(0.012, 0.085, 0.011);
      arm.translate(0, 0.04, 0);
      movers.add(lv, arm, 0x9aa1aa, local(T(0, 0.15, -0.016), 0, 0, 0, -1.0));
      movers.add(lv, block(0.034, 0.018, 0.02, 0.006, 1), 0xd9dcdf, local(T(0, 0.15, -0.016), 0, 0, 0, -1.0).multiply(T(0, 0.088, 0)));
      // The head: a Boeing lever's is a fat round grip across the top.
      const head = new THREE.CylinderGeometry(0.017, 0.017, 0.062, low ? 10 : 14);
      head.rotateZ(Math.PI / 2);
      movers.add(lv, head, 0xe4e1d8, T(0, 0.172, 0.004));
    }
    movers.note('reverser', levers.length);
  }
  // The gates of the flap lever and the speed brake: a slotted plate each, its detents marked.
  for (const [lv, name, marks] of [[C.flap, 'flap gate', K.kit === 'airbus' ? 5 : 9], [C.sb, 'speed-brake gate', 3]]) {
    if (!lv) continue;
    const s = Math.sign(lv.position.x - xc) || 1;
    parts.as(name);
    parts.add(block(0.05, 0.012, 0.17, 0.004, 1), K.housing, T(lv.position.x, y + 0.005, lv.position.z + 0.005));
    parts.add(new THREE.BoxGeometry(0.014, 0.003, 0.135), 0x0c0d0e, T(lv.position.x, y + 0.0118, lv.position.z + 0.005));
    if (!low) for (let i = 0; i < marks; i++) parts.add(new THREE.BoxGeometry(0.012, 0.002, 0.003), 0xe9ecef, T(lv.position.x + s * 0.016, y + 0.0118, lv.position.z - 0.058 + (i * 0.126) / (marks - 1)));
    parts.note(name);
  }
  // A keypad over each CDU's printed keys: a real key for every key.
  if (!low) {
    let pads = 0;
    cp.traverse((o) => {
      if (!o.isMesh || o.name !== 'CDU keys') return;
      const sh = sheetOf(cp, o, E);
      if (!sh) return;
      const Uv = sh.U.clone();
      if (new THREE.Vector3().crossVectors(Uv, sh.V).dot(sh.N) < 0) Uv.negate();
      const F = basis(sh.mid, Uv, sh.V, sh.N);
      parts.as('CDU keypad');
      parts.add(new THREE.BoxGeometry(sh.w, sh.h, 0.003), 0x16181b, local(F, 0, 0, 0.0015));
      const cols = 6;
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const kx = ((c + 0.5) / cols - 0.5) * sh.w * 0.92;
          const ky = (0.5 - (r + 0.5) / rows) * sh.h * 0.9;
          parts.add(new THREE.BoxGeometry((sh.w / cols) * 0.7, (sh.h / rows) * 0.62, 0.004), r === 0 ? 0x4b535c : 0xb9bec4, local(F, kx, ky, 0.005));
        }
      }
      pads++;
    });
    if (pads) parts.note('CDU keypad', pads);
  }
}

/** A keyboard on each pull-out table (the A380 and the A350: the crew type on the tray). */
function keyboards(cp, parts, L, E, hit, low) {
  if (low) return;
  let n = 0;
  for (const x of [E.x, 2 * L.cx - E.x]) {
    const c = hit(V3(x, L.yBot + 0.1, L.zPanel + 0.2), V3(0, -1, 0), 0.4);
    if (!c || c.n.y < 0.8) continue;
    parts.as('keyboard');
    const F = T(c.p.x, c.p.y, c.p.z);
    parts.add(block(0.3, 0.012, 0.13, 0.004, 1), 0x1d2126, local(F, 0, 0.006, 0));
    for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) parts.add(new THREE.BoxGeometry(0.02, 0.004, 0.02), 0x3f4852, local(F, (k - 5) * 0.0245 + (r % 2) * 0.006, 0.0135, (r - 1.5) * 0.026 - 0.008));
    parts.add(new THREE.SphereGeometry(0.014, 10, 6), 0x8d939b, local(F, 0.12, 0.014, 0.046));
    n++;
  }
  if (n) parts.note('keyboard', n);
}

/** The frame round each information terminal's screen (cockpit-dress paints the page; layout.oit says where). */
function terminals(cp, parts, L, K) {
  if (!L.oit || !L.oit.length) return;
  const P = rel(cp, L.panel.group);
  parts.as('information terminal');
  for (const [u, v, w, h] of L.oit) {
    const F = P.clone().multiply(T(u, v, 0.001));
    parts.add(rim(w, h, 0.012, 0.009), K.frame, F);
    // Its keys down the outboard edge.
    for (let i = 0; i < 5; i++) parts.add(new THREE.BoxGeometry(0.008, 0.012, 0.004), K.key, F.clone().multiply(T(Math.sign(u) * (w / 2 + 0.006), (i - 2) * (h / 6), 0.009)));
  }
  parts.note('information terminal', L.oit.length);
}

/* ------------------------------------------------------------------ *
 * Light aeroplanes: the control wheel
 * ------------------------------------------------------------------ */

/**
 * A light single's wheel on its shaft: the builder's two short horns stopped
 * under the bottom of the picture, so from the seat a control wheel was a
 * chrome rod. This one is a real one's size: its grips stand either side of
 * the six-pack, in view, and turn and slide as the builder moves the shaft.
 */
export function lightDeck(cp, parts, movers, E, { low = false } = {}) {
  LOW = low;
  const L = cp.userData.layout;
  if (!L) return null;
  let wheels = 0;
  cp.traverse((o) => {
    if (o.name !== 'control wheel' || !o.userData.dynamic) return;
    movers.retire(o, { pick: (m) => !(m.geometry && m.geometry.type === 'CylinderGeometry') });
    const out = Math.sign(o.position.x - L.cx) || -1;
    const add = (g, hex, m) => movers.add(o, g, hex, m);
    const half = 0.168;
    // How far the grips stand over the shaft: enough that their upper halves are in the picture
    // (the foot of the view is about 43 degrees under the eye), and no more than a tall wheel's.
    const hub = new THREE.Vector3().setFromMatrixPosition(rel(cp, o));
    const reach = Math.max(0.2, E.z - hub.z - 0.03);
    const rise = THREE.MathUtils.clamp(E.y - reach * Math.tan(THREE.MathUtils.degToRad(35.5)) - hub.y, 0.17, 0.26);
    // The boss on the shaft's end, and the pad with its clip.
    add(post(0.03, 0.026, 0.05, low ? 8 : 12), 0x202225, T(0, 0, -0.012));
    add(block(0.115, 0.07, 0.03, 0.014, low ? 1 : 2), 0x26282b, T(0, 0.012, 0.03));
    add(new THREE.BoxGeometry(0.07, 0.04, 0.003), 0xe6e0cc, T(0, 0.01, 0.0465));
    add(new THREE.BoxGeometry(0.05, 0.008, 0.006), 0x9a9fa6, T(0, 0.034, 0.048));
    for (const s of [-1, 1]) {
      const pts = [V3(s * 0.045, 0.004, 0.026), V3(s * half * 0.55, rise * 0.1, 0.03), V3(s * half * 0.9, rise * 0.3, 0.034), V3(s * half, rise * 0.55, 0.036), V3(s * half * 0.985, rise * 0.85, 0.034), V3(s * half * 0.94, rise, 0.03)];
      add(tube(pts, 0.0145, low ? 7 : 20, low ? 5 : 9), 0x1b1c1e, null);
      add(new THREE.CylinderGeometry(0.019, 0.02, rise * 0.36, low ? 7 : 10), 0x111213, local(T(s * half * 0.997, rise * 0.7, 0.035), 0, 0, 0, -0.03, 0, s * 0.05));
      add(new THREE.SphereGeometry(0.0165, low ? 6 : 10, low ? 4 : 6), 0x1b1c1e, T(s * half * 0.94, rise, 0.03));
      // Push-to-talk under the outboard thumb.
      if (s === out) add(post(0.006, 0.006, 0.007, 8), 0x8a1d18, T(s * half * 0.955, rise * 0.9, 0.046));
      const G = local(T(s * half * 0.997, rise * 0.7, 0.035), 0, 0, 0, -0.03, 0, s * 0.05);
      holds(o, s < 0 ? 'left' : 'right', V3(0, 0, 0).applyMatrix4(G), V3(0, 1, 0).transformDirection(G), 0.02);
    }
    wheels++;
  });
  if (wheels) movers.note('control wheel', wheels);
  // The coaming's edge: a padded roll along the glareshield's lip, over the panel, and its piping.
  const glare = find(cp, (o) => o.name === 'glareshield');
  if (glare) {
    const P = glare.geometry.attributes.position;
    const m = rel(cp, glare);
    const gb = boxOf(cp, glare);
    const bins = low ? 9 : 17;
    const edge = new Array(bins).fill(null);
    const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      const b = Math.min(bins - 1, Math.max(0, Math.round(((v.x - gb.min.x) / (gb.max.x - gb.min.x)) * (bins - 1))));
      // The lip is the edge nearest the pilot; of those, the upper one.
      if (!edge[b] || v.z > edge[b].z + 0.004 || (Math.abs(v.z - edge[b].z) <= 0.004 && v.y > edge[b].y)) edge[b] = v.clone();
    }
    const pts = edge.filter(Boolean);
    if (pts.length >= 5) {
      parts.as('coaming');
      parts.add(tube(pts.map((p) => V3(p.x, p.y + 0.004, p.z + 0.004)), 0.017, low ? 12 : 32, low ? 5 : 8), 0x4a4239);
      if (!low) parts.add(tube(pts.map((p) => V3(p.x, p.y + 0.017, p.z - 0.012)), 0.0026, 32, 4), 0x7a6f60);
      parts.note('coaming');
    }
  }
  parts.as('fittings');
  return wheels ? 'light' : null;
}

/* ------------------------------------------------------------------ *
 * Hands on throttle and stick
 * ------------------------------------------------------------------ */

/** The top of what hangs on `bone`, in its own frame: { top: Vector3 (middle of its top), size }. */
function topOf(bone) {
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  const visit = (o, mx) => {
    for (const c of o.children) {
      if (c.userData.deepProxy) continue;
      c.updateMatrix();
      const cm = mx.clone().multiply(c.matrix);
      if (c.isMesh && !c.isSkinnedMesh && c.geometry && c.geometry.attributes.position) {
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        box.union(c.geometry.boundingBox.clone().applyMatrix4(cm));
      }
      visit(c, cm);
    }
  };
  visit(bone, m);
  if (box.isEmpty()) return null;
  const c = box.getCenter(new THREE.Vector3());
  return { top: V3(c.x, box.max.y, c.z), size: box.getSize(new THREE.Vector3()) };
}

/**
 * The grip of a stick, from its own vertices (in the stick's frame): the part
 * a hand's height under its top. A grip leans (an Airbus side-stick's a
 * quarter of a radian forward), so its axis is the line through the middles
 * of its lower and upper halves, not straight up; its radius is half its
 * narrower width. { c (a hand's half-height under the top, on the axis), a, r }
 */
function gripAxis(bone, topY) {
  const lo = new THREE.Box3();
  const hi = new THREE.Box3();
  const v = new THREE.Vector3();
  const visit = (o, mx) => {
    for (const ch of o.children) {
      if (ch.userData.deepProxy) continue;
      ch.updateMatrix();
      const cm = mx.clone().multiply(ch.matrix);
      if (ch.isMesh && !ch.isSkinnedMesh && ch.geometry && ch.geometry.attributes.position) {
        const P = ch.geometry.attributes.position;
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(cm);
          const d = topY - v.y;
          if (d > 0.008 && d <= 0.062) hi.expandByPoint(v);
          else if (d > 0.062 && d <= 0.125) lo.expandByPoint(v);
        }
      }
      visit(ch, cm);
    }
  };
  visit(bone, new THREE.Matrix4());
  if (hi.isEmpty()) return null;
  const ch = hi.getCenter(new THREE.Vector3());
  const sh = hi.getSize(new THREE.Vector3());
  const a = V3(0, 1, 0);
  if (!lo.isEmpty()) {
    const cl = lo.getCenter(new THREE.Vector3());
    const sl = lo.getSize(new THREE.Vector3());
    // Only a lower half as slim as the upper is the same grip (not the boot a stick stands in).
    if (Math.max(sl.x, sl.z) < Math.max(sh.x, sh.z) * 1.5 && ch.y - cl.y > 0.02) a.subVectors(ch, cl).normalize();
  }
  const y = topY - 0.047;
  const c = ch.clone().addScaledVector(a, (y - ch.y) / (a.y || 1));
  return { c, a, r: THREE.MathUtils.clamp(Math.min(sh.x, sh.z) / 2 + 0.001, 0.018, 0.023) };
}

/**
 * A stick's head: the sculpted top of a fighter's grip (or an Airbus
 * side-stick's), with what the thumb and fingers find on it — the trim hat,
 * the red release, the trigger; on an Airbus the red take-over button.
 */
function stickHead(movers, bone, { airbus = false, low = false } = {}) {
  const t = topOf(bone);
  if (!t) return false;
  const add = (g, hex, m) => movers.add(bone, g, hex, m);
  // The hand holds the grip under the head (the head's switches are for its thumb and forefinger).
  // (On the grip's own axis, which leans: found from the grip, not taken as straight up from the stick's middle.)
  const G = gripAxis(bone, t.top.y) || { c: V3(t.top.x, t.top.y - 0.047, t.top.z), a: V3(0, 1, 0), r: 0.021 };
  holds(bone, 'top', G.c, G.a, G.r);
  // The head stands on the grip's axis, at its top.
  const up = G.c.clone().addScaledVector(G.a, 0.047 / (G.a.y || 1));
  const F = T(up.x, t.top.y, up.z);
  if (airbus) {
    // The Airbus grip's head: the grip carried on up its own lean, no wider than the grip, the red
    // take-over button on its top where the thumb lies beside it.
    const lean = Math.atan2(G.a.z, G.a.y);
    const H = local(T(G.c.x, G.c.y, G.c.z), 0, 0, 0, lean);
    const w = G.r * 2 + 0.004;
    add(block(w, 0.05, w + 0.004, 0.014, low ? 1 : 2), 0x17181a, local(H, 0, 0.047 + 0.02, 0));
    add(post(0.0085, 0.0085, 0.007, 10), 0xb3241c, local(H, 0.003, 0.047 + 0.045, -0.004, -Math.PI / 2));
    add(new THREE.BoxGeometry(0.009, 0.02, 0.012), 0x2c2f33, local(H, 0, 0.047 + 0.012, -(w / 2 + 0.008)));
    return true;
  }
  add(block(0.052, 0.05, 0.058, 0.017, low ? 1 : 2), 0x141517, local(F, 0, 0.014, -0.004, -0.2));
  // The trim hat on a short stalk, the weapon release beside it, the trigger under the forefinger.
  add(post(0.0045, 0.0045, 0.012, 6), 0x6f757d, local(F, 0.004, 0.04, 0.004, -Math.PI / 2));
  add(new THREE.ConeGeometry(0.0105, 0.009, low ? 6 : 10), 0x8d939b, local(F, 0.004, 0.056, 0.004));
  add(post(0.007, 0.007, 0.007, 8), 0xb3241c, local(F, -0.016, 0.04, -0.006, -Math.PI / 2));
  add(post(0.005, 0.005, 0.006, 6), 0x2c2f33, local(F, 0.019, 0.034, -0.012, -Math.PI / 2));
  add(new THREE.BoxGeometry(0.011, 0.034, 0.014), 0x1f2124, local(F, 0, -0.006, -0.038, 0.25));
  add(new THREE.BoxGeometry(0.012, 0.012, 0.012), 0x9aa1aa, local(F, 0, -0.045, 0.03));
  return true;
}

/** A throttle's head: the switches under the left hand (speed brake, the radio, the cursor). */
function throttleHead(movers, bone, { low = false } = {}) {
  const t = topOf(bone);
  if (!t) return false;
  const F = T(t.top.x, t.top.y, t.top.z);
  const add = (g, hex, m) => movers.add(bone, g, hex, m);
  const w = Math.max(0.05, t.size.x);
  // Held across, the hand over the top of the grip.
  holds(bone, 'top', V3(t.top.x, t.top.y - 0.036, t.top.z - 0.004), V3(1, 0, 0), 0.03);
  add(block(w + 0.006, 0.02, 0.06, 0.008, low ? 1 : 2), 0x141517, local(F, 0, -0.004, -0.004));
  add(new THREE.BoxGeometry(0.014, 0.007, 0.022), 0x8d939b, local(F, w * 0.25, 0.008, 0.012));
  add(post(0.0055, 0.0055, 0.008, 6), 0x6f757d, local(F, -w * 0.2, 0.006, 0.004, -Math.PI / 2));
  add(new THREE.ConeGeometry(0.008, 0.007, low ? 6 : 8), 0x9aa1aa, local(F, -w * 0.2, 0.017, 0.004));
  add(post(0.005, 0.005, 0.006, 6), 0x2e6fb0, local(F, w * 0.1, 0.006, -0.018, -Math.PI / 2));
  return true;
}

/** Fast jets and the racer: hands on throttle and stick. */
export function jetDeck(cp, parts, movers, E, { low = false } = {}) {
  LOW = low;
  const C = cp.userData.controls || {};
  let n = 0;
  const one = (o) => (Array.isArray(o) ? o[0] : o);
  const stick = one(C.stick || C.sticks);
  if (stick && stickHead(movers, stick, { low })) n++;
  let thr = one(C.throttle || C.levers);
  if (thr && thr.userData && thr.userData.lever) thr = thr.userData.lever;
  if (thr && throttleHead(movers, thr, { low })) n++;
  if (n) movers.note('HOTAS', n);
  parts.as('fittings');
  return n ? 'jet' : null;
}

/** The deck kit for this airliner. Returns its maker's kit name. */
export function airlinerDeck(cp, parts, movers, E, hit, { low = false } = {}) {
  LOW = low;
  const L = cp.userData.layout;
  if (!L || !L.C) return null;
  const K = makerOf(L.C);
  const co = coaming(cp, parts, L, K, low);
  autopilotUnit(cp, parts, L, K, E, co, low);
  yokes(cp, movers, L, E, low);
  // An Airbus is flown on side-sticks: each gets its grip's head.
  if (K.kit === 'airbus') {
    let n = 0;
    for (const st of (cp.userData.controls && cp.userData.controls.sticks) || []) if (stickHead(movers, st, { airbus: true, low })) n++;
    if (n) movers.note('side-stick head', n);
  }
  quadrant(cp, parts, movers, L, K, E, low);
  if (L.C.maker === 'airbus' && L.C.du >= 0.22) keyboards(cp, parts, L, E, hit, low);
  terminals(cp, parts, L, K);
  parts.as('fittings');
  return K.kit;
}
