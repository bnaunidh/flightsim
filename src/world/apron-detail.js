/**
 * The apron's equipment in its proper shapes (the owner: "clearly everything
 * you said had models dont have models", "use models in the airport").
 *
 * world/apron.js and world/airport-vehicles.js draw every piece of ground
 * equipment and every jet bridge as one InstancedMesh a part, in shapes made
 * of a few boxes, and they are in the first load. This file is not: it is
 * fetched after the menu, when a world with an apron is built
 * (features/apron-models.js), and gives each of those meshes a new geometry
 * in exactly the same frame — same origin, same axes, same unit-sized parts
 * for the ones an instance matrix stretches — so nothing that poses them
 * changes. The tug, the baggage tractor, the carts and the fuel bowser have
 * real models already (aircraft/real-models.js) and are left alone.
 *
 *   jet bridge   tunnel sections with a lower skin and its ribs, a glazed band
 *                with mullions, an upper skin, a chamfered roof with a gutter
 *                and end frames; the cab with rounded front corners, a wrapped
 *                window band, a canopy with side curtains and a five-fold
 *                bellows; the bogie with wheel arches, hubs, motors and its
 *                yellow-and-black bumpers
 *   belt loader  chassis with skirts, the driver's seat under a roll-over roof
 *                on four posts, a steering wheel, the lift rams, stripes; the
 *                belt with side skirts, cleats and a guide at the top
 *   stair truck  bed rails, stabilisers; the stair with solid flanks, treads
 *                with nosings, posts, a canopy over the top
 *   catering     ribbed box with roll-up doors, roof lights, the platform's
 *                folding rails; the chassis's lockers and a roof fairing
 *   GPU          louvres, a control panel, a cable on its reel
 *
 * Built once per quality (the shapes do not depend on the map) and cloned per
 * world, since each world disposes its own meshes' geometry.
 */
import * as THREE from '../vendor/three.module.js';
import { Batch, trs, trse } from './airport-kit.js';
import { tyres, cab, STAIR_BED_Y, STAIR_FRONT, CATER_BED_Y, CATER_FRONT, BELT_FRONT } from './airport-vehicles.js';

const YELLOW = 0xe9b925;
const WHITE = 0xe9ecee;
const GREY = 0x8d949c;
const DARK = 0x262b31;
const STEEL = 0xa7aeb6;
const GLASS = 0x2f3d4a;
const BLUE = 0x2f5f9e;
const GREEN = 0x2f8f5b;
const RUBBER = 0x1d2024;
const SKIN = 0xe6e9ec;
const PANEL = 0xd5d9de;

const _m = new THREE.Matrix4();

/** A box turned about its own centre: rx, ry, rz. */
function rbox(b, w, h, d, x, y, z, rx, ry, rz, color) {
  const g = new THREE.BoxGeometry(w, h, d);
  b.add(g, trse(x, y, z, rx, ry, rz, 1, 1, 1, _m), color);
  g.dispose();
}

/** A box w x h, along z from z0 to z1, sheared so its y rises by `rise` (0 at z0) — for anything on a slope. */
function sheared(b, w, h, x, y, z0, z1, rise, color) {
  const g = new THREE.BoxGeometry(w, h, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) + 0.5;
    p.setZ(i, z0 + (z1 - z0) * t);
    p.setY(i, p.getY(i) + rise * t);
  }
  g.computeVertexNormals();
  b.add(g, trs(x, y, 0, 0, 1, 1, 1, _m), color);
  g.dispose();
}

/** Diagonal hazard stripes on a bumper: across x from x0 to x1, at height y, on the face at z (facing ±z). */
function stripes(b, x0, x1, y0, y1, z, n = 6) {
  b.slab(x0, x1, y0, y1, z - 0.03, z + 0.03, YELLOW);
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i += 2) b.slab(x0 + i * w, x0 + (i + 1) * w, y0 + 0.01, y1 - 0.01, z - 0.035, z + 0.035, RUBBER);
}

/* ------------------------------------------------------------------ */
/* The jet bridge                                                      */
/* ------------------------------------------------------------------ */

/** One telescoping section, w x h, along -Z from 0 to -1 (the instance stretches it), centred on y = 0. */
export function bridgeSection(w, h) {
  const b = new Batch();
  const y0 = -h / 2;
  const floorTop = y0 + 0.32;
  const lowTop = floorTop + h * 0.26;
  const glassTop = lowTop + h * 0.34;
  const roof = h / 2;
  const hw = w / 2;
  // The floor box and its skirt.
  b.slab(-hw + 0.02, hw - 0.02, y0, floorTop, 0, -1, 0x6b7279);
  b.slab(-hw - 0.03, hw + 0.03, y0 + 0.02, y0 + 0.1, 0, -1, 0x4a5056);
  for (const s of [-1, 1]) {
    const xi = s * (hw - 0.04);
    const xo = s * hw;
    // The lower skin, its two ribs proud of it.
    b.slab(Math.min(xi, xo), Math.max(xi, xo), floorTop, lowTop, 0, -1, SKIN);
    for (const t of [0.33, 0.7]) b.slab(xo - 0.02, xo + 0.02, floorTop + (lowTop - floorTop) * t - 0.03, floorTop + (lowTop - floorTop) * t + 0.03, 0, -1, PANEL);
    // The glazing: a band of glass, a sill and a head, mullions down its length.
    b.slab(xo - 0.015, xo + 0.015, lowTop, glassTop, 0, -1, GLASS);
    b.slab(xo - 0.045, xo + 0.045, lowTop - 0.04, lowTop + 0.04, 0, -1, STEEL);
    b.slab(xo - 0.045, xo + 0.045, glassTop - 0.04, glassTop + 0.04, 0, -1, STEEL);
    for (let k = 1; k < 8; k++) b.slab(xo - 0.035, xo + 0.035, lowTop, glassTop, -k / 8 - 0.006, -k / 8 + 0.006, STEEL);
    // The upper skin, up to where the roof's chamfer starts.
    b.slab(Math.min(xi, xo), Math.max(xi, xo), glassTop, roof - 0.22, 0, -1, SKIN);
    // The chamfer, and a gutter along its foot.
    rbox(b, 0.36, 0.06, 1, s * (hw - 0.14), roof - 0.1, -0.5, 0, 0, s * 0.7, PANEL);
    b.slab(xo - 0.05 * s, xo + 0.03 * s, roof - 0.26, roof - 0.2, 0, -1, GREY);
  }
  // The roof between the chamfers, a walkway strip down its middle.
  b.slab(-hw + 0.26, hw - 0.26, roof - 0.06, roof, 0, -1, PANEL);
  b.slab(-0.3, 0.3, roof, roof + 0.02, 0, -1, GREY);
  // The end frames.
  for (const z of [-0.004, -0.996]) {
    b.slab(-hw - 0.05, hw + 0.05, roof - 0.08, roof + 0.03, z - 0.004, z + 0.004, GREY);
    for (const s of [-1, 1]) b.slab(s * hw - 0.05, s * hw + 0.05, y0, roof, z - 0.004, z + 0.004, GREY);
  }
  return b.geometry();
}

/** The cab: the tunnel comes in at +z, the door is at -z (the bellows to -2.6). */
export function bridgeCab() {
  const b = new Batch();
  const W = 3.6;
  const r = 0.42;
  // The body: a box with its front corners rounded.
  b.slab(-W / 2, W / 2, -1.7, 1.7, -1.6 + r, 1.6, SKIN);
  b.slab(-W / 2 + r, W / 2 - r, -1.7, 1.7, -1.6, -1.6 + r, SKIN);
  for (const s of [-1, 1]) b.cyl(r, r, 3.4, s * (W / 2 - r), -1.7, -1.6 + r, SKIN, 10);
  // The window band, wrapped round the front corners, mullions in it.
  const wy0 = -0.4;
  const wy1 = 1.05;
  for (const s of [-1, 1]) {
    b.slab(s * (W / 2) - 0.02, s * (W / 2) + 0.02, wy0, wy1, -1.6 + r, 1.2, GLASS);
    for (const z of [-0.6, 0.3]) b.slab(s * (W / 2) - 0.04, s * (W / 2) + 0.04, wy0, wy1, z - 0.04, z + 0.04, STEEL);
    b.cyl(r + 0.015, r + 0.015, wy1 - wy0, s * (W / 2 - r), wy0, -1.6 + r, GLASS, 10, { thetaStart: s > 0 ? Math.PI / 2 : Math.PI, thetaLength: Math.PI / 2, open: true });
  }
  b.slab(-W / 2 + r, W / 2 - r, wy0, wy1, -1.62, -1.58, GLASS);
  b.slab(-W / 2, W / 2, wy0 - 0.05, wy0 + 0.03, -1.65, 1.2, STEEL);
  // The operator's console inside the glass, at the door end.
  b.slab(-1.3, 0.2, -0.9, -0.35, -1.45, -1.1, DARK);
  // The bellows: five folds stepping out to the door, and its bumper frame.
  for (let k = 0; k < 5; k++) {
    const g = 0.06 + k * 0.05;
    b.slab(-W / 2 - g, W / 2 + g, -1.72 - g, 1.68 + g, -1.66 - k * 0.18, -1.76 - k * 0.18, k % 2 ? 0x2c3137 : 0x3e454d);
  }
  b.slab(-W / 2 - 0.32, W / 2 + 0.32, -2.05, 2.0, -2.52, -2.62, 0x23282d);
  b.slab(-W / 2 - 0.2, W / 2 + 0.2, -2.0, -1.88, -2.48, -2.66, RUBBER);
  // The canopy: a roof over the bellows on two arms, curtains down its sides.
  b.slab(-W / 2 - 0.35, W / 2 + 0.35, 1.78, 1.94, -2.7, 1.0, GREY);
  for (const s of [-1, 1]) {
    b.slab(s * (W / 2 + 0.33) - 0.03, s * (W / 2 + 0.33) + 0.03, 0.7, 1.78, -2.6, -1.7, 0x3b4148);
    b.tube(s * (W / 2 - 0.1), 1.7, 0.6, s * (W / 2 + 0.3), 1.85, -2.4, 0.05, STEEL, 5);
  }
  // A floodlight and the service door on the side, a kick plate along the foot.
  b.slab(-0.3, 0.3, 1.94, 2.1, -1.3, -1.0, DARK);
  b.slab(W / 2 - 0.01, W / 2 + 0.03, -1.6, 0.3, 0.5, 1.3, PANEL);
  b.slab(-W / 2 - 0.02, W / 2 + 0.02, -1.7, -1.45, -1.62, 1.62, 0x6b7279);
  return b.geometry();
}

/** The drive bogie under the leg: chassis, arches, four wheels with hubs, motors, bumpers. */
export function bridgeBogie() {
  const b = new Batch();
  b.slab(-1.45, 1.45, 0.6, 1.0, -0.75, 0.75, 0x5c6168);
  b.slab(-0.55, 0.55, 1.0, 1.55, -0.6, 0.6, 0x4a5056);
  for (const sx of [-1.15, 1.15]) {
    for (const sz of [-0.48, 0.48]) {
      b.cyl(0.46, 0.46, 0.34, sx, 0.46, sz, RUBBER, 14, { matrix: trse(sx, 0.46, sz, 0, 0, Math.PI / 2) });
      b.cyl(0.24, 0.24, 0.36, sx, 0.46, sz, STEEL, 10, { matrix: trse(sx, 0.46, sz, 0, 0, Math.PI / 2) });
      b.slab(sx - 0.28, sx + 0.28, 0.98, 1.06, sz - 0.24, sz + 0.24, 0x3b4148);
    }
    // A drive motor beside each pair.
    b.cyl(0.18, 0.18, 0.5, sx * 0.62, 0.78, 0, DARK, 8, { matrix: trse(sx * 0.62, 0.78, 0, Math.PI / 2, 0, 0) });
    // Bumpers at each end, striped.
    for (const sz of [-1, 1]) stripes(b, -1.45, 1.45, 0.62, 0.8, sz * 0.78, 8);
  }
  return b.geometry();
}

/* ------------------------------------------------------------------ */
/* Ground equipment                                                    */
/* ------------------------------------------------------------------ */

export function beltLoader() {
  const b = new Batch();
  b.slab(-0.95, 0.95, 0.38, 0.8, -2.6, 2.8, YELLOW);
  // Skirts, a bumper each end, a tow eye.
  for (const s of [-1, 1]) b.slab(s * 0.97 - 0.02, s * 0.97 + 0.02, 0.3, 0.55, -2.4, 2.6, DARK);
  stripes(b, -0.95, 0.95, 0.32, 0.5, 2.83, 6);
  b.slab(-0.9, 0.9, 0.3, 0.48, -2.68, -2.6, RUBBER);
  b.cyl(0.06, 0.06, 0.25, 0, 0.42, -2.75, STEEL, 6, { matrix: trse(0, 0.42, -2.75, Math.PI / 2, 0, 0) });
  // The driver: a pod, a seat, a steering column and wheel, a roll-over roof on four posts.
  b.slab(0.2, 0.95, 0.8, 1.15, 1.2, 2.7, YELLOW);
  b.slab(0.35, 0.85, 1.15, 1.3, 1.9, 2.4, DARK);
  b.slab(0.35, 0.85, 1.3, 1.85, 2.38, 2.48, DARK);
  b.tube(0.6, 1.1, 1.45, 0.6, 1.55, 1.65, 0.035, DARK, 5);
  b.cyl(0.17, 0.17, 0.04, 0.6, 1.55, 1.6, RUBBER, 12, { matrix: trse(0.6, 1.57, 1.62, -0.9, 0, 0) });
  for (const x of [0.25, 0.92]) for (const z of [1.25, 2.65]) b.tube(x, 1.15, z, x, 2.35, z, 0.035, DARK, 5);
  b.slab(0.18, 0.99, 2.35, 2.42, 1.18, 2.72, YELLOW);
  // The lift rams up to the belt's frame.
  for (const s of [-0.4, 0.4]) {
    b.tube(s, 0.8, 0.9, s, 1.55, -0.6, 0.07, STEEL, 6);
    b.tube(s, 0.8, 0.9, s, 1.1, 0.35, 0.1, GREY, 6);
  }
  tyres(b, 0.85, [-1.9, 1.9], 0.36, 0.26, true);
  b.cyl(0.08, 0.1, 0.14, 0.6, 2.42, 1.9, 0xf06a1d, 8);
  return b.geometry();
}

/** From the back of the chassis (y 0) to the hold sill (y 1), as the old one: the instance stretches y. */
export function belt() {
  const b = new Batch();
  const z0 = 2.8;
  const z1 = BELT_FRONT;
  sheared(b, 1.0, 0.1, 0, 0, z0, z1, 1, RUBBER);
  // Cleats across the belt.
  for (let i = 1; i < 14; i++) {
    const t = i / 14;
    const z = z0 + (z1 - z0) * t;
    sheared(b, 0.96, 0.03, 0, t + 0.06, z - 0.025, z + 0.025, 0, 0x34393f);
  }
  // Side skirts in the chassis colour and a rail on each.
  for (const s of [-0.53, 0.53]) {
    sheared(b, 0.05, 0.22, s, 0.04, z0, z1, 1, YELLOW);
    b.tube(s, 0.25, z0 - 0.2, s, 1.25, z1 + 0.2, 0.03, YELLOW, 5);
  }
  // Rubber guide bumpers at the top end, and the end roller.
  for (const s of [-0.5, 0.5]) b.slab(s - 0.05, s + 0.05, 1.0, 1.18, z1 - 0.06, z1 + 0.12, RUBBER);
  b.cyl(0.07, 0.07, 1.0, 0, 1.0, z1, GREY, 8, { matrix: trse(0, 1.0, z1, 0, 0, Math.PI / 2) });
  return b.geometry();
}

export function stairTruck() {
  const b = new Batch();
  b.slab(-1.15, 1.15, 0.55, STAIR_BED_Y, -3.1, 3.4, WHITE);
  cab(b, 2.2, 1.4, 1.8, -3.1, WHITE, 0.6);
  b.slab(-1.2, 1.2, 0.45, 0.62, -3.3, 3.5, BLUE);
  // Lockers along the bed sides, their doors' shut lines.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) b.slab(s * 1.15 - 0.012, s * 1.15 + 0.012, 0.7, STAIR_BED_Y - 0.08, -1.0 + k * 1.3, -0.96 + k * 1.3, DARK);
  }
  // Stabilisers at the back, rear lamps and a step.
  for (const s of [-1, 1]) {
    b.slab(s * 1.05 - 0.1, s * 1.05 + 0.1, 0.05, 0.6, 3.0, 3.2, STEEL);
    b.slab(s * 0.85 - 0.14, s * 0.85 + 0.14, 0.75, 0.9, 3.4, 3.44, 0xc8322a);
  }
  stripes(b, -1.15, 1.15, 0.5, 0.66, 3.46, 8);
  tyres(b, 1.0, [-2.3, 2.2], 0.45, 0.35, true);
  return b.geometry();
}

/** The stair, unit high (y 0 at the back of the bed, 1 at the platform), as the old one. */
export function stair() {
  const b = new Batch();
  const steps = 14;
  const z0 = 3.1;
  const z1 = -1.6;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const z = z0 + (z1 - z0) * t;
    b.box(1.5, 0.035, 0.32, 0, t, z, STEEL);
    b.box(1.5, 0.02, 0.04, 0, t + 0.01, z - 0.15, YELLOW);
  }
  // Solid flanks, white with a blue stripe, and the handrails on posts.
  for (const s of [-0.8, 0.8]) {
    sheared(b, 0.05, 0.22, s, -0.02, z0, z1, 1, WHITE);
    sheared(b, 0.06, 0.05, s, 0.03, z0, z1, 1, BLUE);
    b.tube(s, 0.9 / 4, z0, s, 1 + 0.9 / 4, z1, 0.03, WHITE, 5);
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const z = z0 + (z1 - z0) * t;
      b.tube(s, t, z, s, t + 0.9 / 4, z, 0.022, WHITE, 4);
    }
  }
  // The platform, its rails, its legs, and a canopy on four posts with side panels.
  b.slab(-0.9, 0.9, 0.96, 1.0, STAIR_FRONT, z1, STEEL);
  for (const s of [-0.9, 0.9]) {
    b.slab(s - 0.03, s + 0.03, 1.0, 1.0 + 0.9 / 4, STAIR_FRONT + 0.2, z1, WHITE);
    b.slab(s - 0.02, s + 0.02, 1.0 + 1.0 / 4, 1.0 + 2.05 / 4, STAIR_FRONT + 0.1, z1 + 0.05, 0xdfe3e6);
    for (const z of [STAIR_FRONT + 0.05, z1]) b.slab(s - 0.03, s + 0.03, 1.0, 1.0 + 2.1 / 4, z - 0.03, z + 0.03, WHITE);
  }
  for (const s of [-0.7, 0.7]) b.tube(s, 0, -1.4, s, 0.97, -1.4, 0.06, GREY, 5);
  b.slab(-1.0, 1.0, 1.0 + 2.1 / 4, 1.0 + 2.2 / 4, STAIR_FRONT - 0.1, z1 + 0.1, WHITE);
  b.slab(-1.02, 1.02, 1.0 + 2.05 / 4, 1.0 + 2.1 / 4, STAIR_FRONT - 0.12, z1 + 0.12, BLUE);
  return b.geometry();
}

export function cateringTruck() {
  const b = new Batch();
  b.slab(-1.2, 1.2, 0.6, CATER_BED_Y, -2.6, 4.2, GREY);
  cab(b, 2.3, 1.6, 1.8, -4.3, WHITE, 0.65);
  // A fairing over the cab's roof.
  rbox(b, 2.2, 0.08, 1.0, 0, 2.55, -3.3, -0.35, 0, 0, WHITE);
  tyres(b, 1.05, [-3.1, 2.9], 0.5, 0.35, true);
  for (const sd of [-0.55, 0.55]) b.slab(sd - 0.08, sd + 0.08, 0.45, 0.62, -2.6, 4.2, DARK);
  for (const z of [-1.2, 2.6]) b.cyl(0.09, 0.09, 0.7, 0, CATER_BED_Y - 0.35, z, STEEL, 8);
  // Lockers down both sides, a fuel tank, rear lamps, a bumper.
  for (const s of [-1, 1]) {
    b.slab(s * 1.21 - 0.02, s * 1.21 + 0.02, 0.68, 1.22, -1.9, 1.6, PANEL);
    for (const z of [-0.7, 0.45]) b.slab(s * 1.23 - 0.01, s * 1.23 + 0.01, 0.7, 1.2, z - 0.02, z + 0.02, DARK);
    b.slab(s * 0.8 - 0.15, s * 0.8 + 0.15, 0.85, 1.0, 4.2, 4.24, 0xc8322a);
  }
  b.cyl(0.25, 0.25, 0.9, -1.15, 0.55, -2.2, STEEL, 10, { matrix: trse(-1.0, 0.5, -2.2, 0, 0, 0) });
  stripes(b, -1.2, 1.2, 0.45, 0.62, 4.27, 8);
  for (const [x, z] of [[-1.3, -2.2], [1.3, -2.2], [-1.3, 3.8], [1.3, 3.8]]) {
    b.slab(x - 0.12, x + 0.12, 0.08, 0.9, z - 0.12, z + 0.12, STEEL);
    b.slab(x - 0.2, x + 0.2, 0.02, 0.08, z - 0.2, z + 0.2, DARK);
  }
  return b.geometry();
}

/** The box and its serving platform, its floor at y = 0, as the old one. */
export function cateringBox() {
  const b = new Batch();
  b.slab(-1.25, 1.25, 0, 2.6, -2.2, 3.4, WHITE);
  b.slab(-1.27, 1.27, 1.7, 2.2, -2.22, 3.42, GREEN);
  // Ribs down the sides, a rain rail and roof lamps.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const z = -1.9 + k * 0.72;
      b.slab(s * 1.26 - 0.02, s * 1.26 + 0.02, 0.05, 1.68, z - 0.03, z + 0.03, PANEL);
    }
    b.slab(s * 1.25 - 0.03, s * 1.25 + 0.03, 2.6, 2.66, -2.2, 3.4, GREY);
  }
  for (const z of [-2.0, 3.2]) for (const s of [-1, 1]) b.slab(s * 1.1 - 0.06, s * 1.1 + 0.06, 2.6, 2.66, z - 0.04, z + 0.04, 0xf06a1d);
  // The roll-up door at the front, its slats; the platform with rails that fold to the door.
  b.slab(-1.2, 1.2, 0.3, 2.3, -2.24, -2.2, DARK);
  for (let k = 0; k < 9; k++) b.slab(-1.15, 1.15, 0.36 + k * 0.22, 0.38 + k * 0.22, -2.25, -2.23, 0x3b4148);
  b.slab(-1.3, 1.3, -0.12, 0.02, CATER_FRONT, 3.5, STEEL);
  b.slab(-1.3, 1.3, 0.0, 0.03, CATER_FRONT, CATER_FRONT + 0.25, YELLOW);
  for (const s of [-1.28, 1.28]) {
    b.slab(s - 0.03, s + 0.03, 0.95, 1.0, CATER_FRONT + 0.1, -2.2, WHITE);
    for (const z of [CATER_FRONT + 0.12, (CATER_FRONT - 2.2) / 2, -2.25]) b.slab(s - 0.025, s + 0.025, 0.02, 1.0, z - 0.025, z + 0.025, WHITE);
    b.slab(s - 0.02, s + 0.02, 0.48, 0.52, CATER_FRONT + 0.1, -2.2, WHITE);
  }
  return b.geometry();
}

export function gpu() {
  const b = new Batch();
  b.slab(-0.7, 0.7, 0.4, 1.5, -1.1, 1.1, YELLOW);
  b.slab(-0.72, 0.72, 1.45, 1.55, -1.12, 1.12, DARK);
  // Louvres down both sides, a control panel at the back, the cable reel and its cable.
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) b.slab(s * 0.7 - 0.015, s * 0.7 + 0.015, 0.6 + k * 0.12, 0.65 + k * 0.12, -0.8, 0.2, DARK);
  b.slab(-0.45, 0.45, 0.8, 1.35, 1.1, 1.13, 0x2c3137);
  b.slab(-0.3, -0.1, 1.05, 1.25, 1.13, 1.15, 0x7cc7ff);
  b.cyl(0.32, 0.32, 0.3, 0.75, 0.9, 0.6, DARK, 12, { matrix: trse(0.82, 0.95, 0.6, 0, 0, Math.PI / 2) });
  b.cyl(0.12, 0.12, 0.34, 0.75, 0.9, 0.6, 0x111316, 8, { matrix: trse(0.82, 0.95, 0.6, 0, 0, Math.PI / 2) });
  stripes(b, -0.7, 0.7, 0.42, 0.56, -1.12, 6);
  tyres(b, 0.6, [-0.7, 0.7], 0.28, 0.2, true);
  b.tube(0, 0.4, -1.1, 0, 0.3, -1.8, 0.04, STEEL, 4);
  b.cyl(0.06, 0.06, 0.08, 0, 0.26, -1.82, STEEL, 6);
  return b.geometry();
}

/** Which apron mesh gets which shape. */
export const VEHICLES = { beltLoader, belt, stairTruck, stair, cateringTruck, cateringBox, gpu };
export const BRIDGE = {
  bridgeTunnel: () => bridgeSection(2.7, 2.62),
  bridgeTunnelB: () => bridgeSection(2.96, 2.84),
  bridgeTunnelC: () => bridgeSection(3.22, 3.06),
  bridgeCab,
  bridgeBogie,
};
