/**
 * THE PILOT'S HANDS (the owner, 2026-11-18: "please fix hands").
 *
 * A hand used to be a mitt: a ball for its back, four rings for fingers, a
 * capsule for a thumb. This is a hand: a palm, a wrist, four fingers of three
 * phalanges each and a thumb of two on its own mound, with a knuckle at every
 * joint, built CLOSED ROUND THE GRIP it holds — each finger's joints lie on a
 * circle round the grip's axis, just clear of its surface, so the fingers
 * wrap it and never pass through it; the thumb wraps it the other way.
 *
 * The hand's frame is the one pilot.js poses (unchanged): the origin on the
 * grip's axis, y along the axis (the forefinger's end of it), +z from the
 * grip to the wrist, x = y cross z. The wrist's joint is at (0, 0, r + WRIST),
 * where the forearm ends. `side` is which hand: -1 left, +1 right (its
 * knuckles are on that side of the grip, its thumb on the other).
 *
 *   gripHand(r, opts)   closed round a grip of radius r
 *   restHand(r, opts)   open and relaxed, palm down (on the thigh, with the
 *                       autopilot flying); the same wrist joint
 *
 * Every piece is non-indexed position / normal / colour, for pilot.js to
 * merge into the pilot's one skinned mesh. `low`: fewer sides, a knuckle
 * only where a finger leaves the palm — still a palm, four fingers, a thumb.
 */
import * as THREE from '../../vendor/three.module.js';

/** From the grip's surface to the wrist's joint, along the hand's +z. */
export const WRIST = 0.085;
/** How far the fingers' centre lines stand off the grip's axis, over its radius: half a finger and a hair. */
export const CLEAR = 0.0112;

/** Forefinger to little finger: where along the grip, how thick, its three phalanges. */
export const FINGERS = Object.freeze([
  { y: 0.0295, rad: 0.0091, len: [0.04, 0.024, 0.02] },
  { y: 0.0098, rad: 0.0096, len: [0.044, 0.027, 0.021] },
  { y: -0.0098, rad: 0.0091, len: [0.041, 0.025, 0.02] },
  { y: -0.028, rad: 0.008, len: [0.032, 0.019, 0.017] },
]);

const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function finish(g, hex, k = 1) {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const key of Object.keys(out.attributes)) if (key !== 'position' && key !== 'normal') out.deleteAttribute(key);
  _c.set(hex).multiplyScalar(k);
  const n = out.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([_c.r, _c.g, _c.b], i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

/** A tapered segment from a to b. */
function bone(a, b, r0, r1, seg, hex, k = 1) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length() || 1e-6;
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.clone().divideScalar(len)));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return finish(g, hex, k);
}

function ball(p, r, seg, hex, k = 1, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, seg, Math.max(3, seg - 2));
  g.scale(sx, sy, sz);
  g.translate(p.x, p.y, p.z);
  return finish(g, hex, k);
}

/** A digit through `pts` (its joints, root first): a segment between each pair, a knuckle at each joint, a tip. */
function digit(out, pts, rad, { seg, low, hex, nail }) {
  for (let i = 0; i < pts.length - 1; i++) {
    const r0 = rad * (1 - i * 0.07);
    const r1 = rad * (1 - (i + 1) * 0.07);
    out.push(bone(pts[i], pts[i + 1], r0, r1, seg, hex, 0.96));
    // The knuckle: a shade darker in its crease. On Low only where the finger leaves the palm.
    if (!low || i === 0) out.push(ball(pts[i], r0 * 1.1, low ? 4 : 6, hex, 0.87));
  }
  const tip = pts[pts.length - 1];
  const rt = rad * (1 - (pts.length - 1) * 0.07);
  out.push(ball(tip, rt * 1.02, low ? 4 : 6, hex));
  if (nail && !low) {
    // The nail: a paler oval on the back of the last phalanx.
    const prev = pts[pts.length - 2];
    const along = new THREE.Vector3().subVectors(tip, prev).normalize();
    const mid = tip.clone().addScaledVector(along, -rt * 0.35);
    const off = nail.clone().addScaledVector(along, -nail.dot(along)).normalize();
    out.push(ball(mid.addScaledVector(off, rt * 0.62), rt * 0.62, 5, '#e8cfc0', 1, 1, 1, 1));
  }
}

function common(r, { side, low, skin, glove }) {
  const hex = glove || skin;
  const seg = low ? 4 : 8;
  const out = [];
  // The wrist: from the heel of the hand to its joint, an oval, and the joint's own ball.
  const w = new THREE.CylinderGeometry(0.0268, 0.031, WRIST - 0.03, low ? 6 : 10, 1, true);
  w.rotateX(Math.PI / 2);
  w.scale(1, 1.18, 1);
  w.translate(0, 0, r + 0.03 + (WRIST - 0.03) / 2);
  out.push(finish(w, hex));
  out.push(ball(new THREE.Vector3(0, 0, r + WRIST), 0.0272, low ? 5 : 10, hex, 0.97, 1, 1.15, 1));
  return { out, hex, seg, d: side < 0 ? -1 : 1 };
}

/**
 * A hand closed round a grip of radius `r`. Returns its pieces.
 * opts: { side, low, skin, glove (a colour: gloved, no nails), spread (how far up the grip the thumb lies) }
 */
export function gripHand(r, opts = {}) {
  const { side = 1, low = false, skin = '#b9876a', glove = null } = opts;
  const { out, hex, seg, d } = common(r, { side, low, skin, glove });
  const R = r + CLEAR;
  const P = (phi, y, rad = R) => new THREE.Vector3(d * rad * Math.cos(phi), y, -rad * Math.sin(phi));
  // The palm: lying on the grip's near side, from the knuckles round to the thumb's mound.
  const start = -0.5;
  out.push(ball(new THREE.Vector3(d * 0.004, 0.001, r + 0.0165), 1, low ? 5 : 10, hex, 1, r + 0.027, 0.046, 0.0155));
  // The back of the hand, up to the wrist.
  out.push(ball(new THREE.Vector3(d * 0.003, 0, r + 0.034), 1, low ? 5 : 10, hex, 0.98, 0.036, 0.042, 0.021));
  for (const f of FINGERS) {
    // Each joint on the circle: a phalanx subtends its length over the radius; never more than most of the way round.
    const total = f.len.reduce((a, b) => a + b, 0) / R;
    const k = Math.min(1, 3.75 / total);
    const pts = [P(start, f.y)];
    let phi = start;
    for (const L of f.len) {
      phi += (L / R) * k;
      pts.push(P(phi, f.y));
    }
    // The first knuckle stands a little proud, off the palm.
    pts[0].z += 0.002;
    digit(out, pts, f.rad, { seg, low, hex, nail: glove ? null : new THREE.Vector3(pts[3].x, 0, pts[3].z) });
  }
  // The thumb: its mound on the heel of the hand, then two phalanges round the other side of the grip,
  // lying above the forefinger.
  const yT = FINGERS[0].y + FINGERS[0].rad + 0.0115;
  const Rt = r + CLEAR + 0.0006;
  const T = (psi, y) => new THREE.Vector3(-d * Rt * Math.cos(psi), y, -Rt * Math.sin(psi));
  const t0 = T(-0.75, yT - 0.006);
  const t1 = T(-0.75 + 0.036 / Rt, yT - 0.002);
  const t2 = T(-0.75 + 0.066 / Rt, yT);
  const mound = new THREE.Vector3(-d * 0.019, 0.016, r + 0.03);
  out.push(ball(mound, 1, low ? 5 : 8, hex, 0.99, 0.02, 0.024, 0.016));
  out.push(bone(mound, t0, 0.0135, 0.0112, seg, hex));
  digit(out, [t0, t1, t2], 0.0108, { seg, low, hex, nail: glove ? null : new THREE.Vector3(t2.x, 0, t2.z) });
  return out;
}

/**
 * An open, relaxed hand, palm down along the hand's -x (so pilot.js lays it
 * on the thigh with x up): fingers forward (-z) and a little curled, the
 * thumb beside the forefinger. The wrist's joint where gripHand's is.
 */
export function restHand(r, opts = {}) {
  const { side = 1, low = false, skin = '#b9876a', glove = null } = opts;
  const { out, hex, seg, d } = common(r, { side, low, skin, glove });
  const z0 = r + 0.03;
  // Palm and back, one flattened body, from the wrist's heel to the knuckles.
  out.push(ball(new THREE.Vector3(0.002, 0, z0 - 0.04), 1, low ? 5 : 10, hex, 1, 0.0135, 0.043, 0.047));
  const zk = z0 - 0.083;
  for (const [i, f] of FINGERS.entries()) {
    // Fanned a little, each curling down towards the thigh along its length.
    const y = d * (f.y * 1.08);
    const fan = d * (0.0295 - i * 0.0197) * 0.35;
    const pts = [new THREE.Vector3(0.004, y, zk + Math.abs(i - 1.2) * 0.004)];
    let x = 0.004;
    let z = pts[0].z;
    let yy = y;
    const curl = [0.22, 0.55, 0.95];
    for (const [j, L] of f.len.entries()) {
      x -= Math.sin(curl[j]) * L;
      z -= Math.cos(curl[j]) * L;
      yy += fan * (L / 0.04);
      pts.push(new THREE.Vector3(x, yy, z));
    }
    digit(out, pts, f.rad, { seg, low, hex, nail: glove ? null : new THREE.Vector3(1, 0, 0) });
  }
  // The thumb, out to the side and forward.
  const m = new THREE.Vector3(-0.002, d * 0.036, z0 - 0.028);
  const t0 = new THREE.Vector3(-0.004, d * 0.052, z0 - 0.052);
  const t1 = new THREE.Vector3(-0.009, d * 0.058, z0 - 0.084);
  const t2 = new THREE.Vector3(-0.017, d * 0.056, z0 - 0.108);
  out.push(ball(m, 1, low ? 5 : 8, hex, 0.99, 0.014, 0.02, 0.024));
  out.push(bone(m, t0, 0.0135, 0.0112, seg, hex));
  digit(out, [t0, t1, t2], 0.0108, { seg, low, hex, nail: glove ? null : new THREE.Vector3(1, 0, 0) });
  return out;
}

/**
 * The forearm, along +y from the elbow (0) to the wrist's joint (`len`): the
 * sleeve to a cuff short of the wrist, then the bare (or gloved) wrist, so a
 * sleeve ends on an arm and the hand begins at a wrist.
 */
export function forearm(len, { sleeve, skin, glove = null, seg = 10, cuff = null } = {}) {
  const out = [];
  const bare = 0.05;
  const s = new THREE.CylinderGeometry(0.0375, 0.048, len - bare, seg, 2, true);
  s.translate(0, (len - bare) / 2, 0);
  out.push(finish(s, sleeve));
  out.push(ball(new THREE.Vector3(0, 0, 0), 0.049, seg, sleeve));
  // The cuff: a band a shade off the sleeve, closing its end.
  const c = new THREE.CylinderGeometry(0.039, 0.039, 0.022, seg, 1, false);
  c.translate(0, len - bare - 0.008, 0);
  out.push(finish(c, cuff || sleeve, cuff ? 1 : 0.9));
  const w = new THREE.CylinderGeometry(0.0268, 0.031, bare + 0.004, seg, 1, true);
  w.scale(1, 1, 1.15);
  w.translate(0, len - bare / 2 - 0.002, 0);
  out.push(finish(w, glove || skin));
  return out;
}
