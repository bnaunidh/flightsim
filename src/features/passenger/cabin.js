/**
 * The cabin you sit in as a passenger (features/passenger): its own interior,
 * modelled for a seat's-eye view (the pilot's Cabin view, passengers/cabin.js,
 * is a look up the aisle from the back and is left as it is).
 *
 *   THE FAMILY   two cabins: a NARROWBODY (the A320 / 737 family: one aisle,
 *                3-3) and a WIDEBODY (the 747 / 777 / 787 / A350 / A380
 *                family: two aisles, 3-4-3 or 3-3-3). Every other airliner
 *                maps to the closer of the two by its fuselage's width. The
 *                tube's length, floor and windows are the model's own (its
 *                doors). This is the base the full 747 and A380 interiors
 *                build on.
 *   THE SHELL    a curved sidewall: the dado, the lower wall, the window
 *                band and the upper wall curving in under the bins; every
 *                window a rounded pane in a reveal, its shade up, half or
 *                down; overhead bins with their doors, seams and handles, the
 *                passenger-service strip under them (reading lights, vents)
 *                over every row; a curved ceiling with warm light coves;
 *                patterned carpet and an aisle runner; the front bulkhead
 *                with its curtain, panels and literature pockets; at the back
 *                the lavatory doors and the galley (carts, ovens, worktop,
 *                cupboards). EXIT signs over the aisle — steady, never a
 *                blink (Reduce flashing, WCAG 2.3.1). Warm light, dimmed at
 *                night.
 *   THE SEATS    an airliner's seat: a frame on slim legs, a cushion, a
 *                back leaning a little with a headrest and its linen cover,
 *                armrests, and on the back's rear shell a screen and the
 *                tray table's outline. Rounded edges (a bevel of a few
 *                segments), the airline's fabric with a little variation per
 *                seat. One instanced mesh.
 *   THE PEOPLE   seated in proportion — shoulders and head over the seat
 *                back, arms on the armrests, legs in front — in four
 *                instanced meshes (clothes, trousers and shoes, skin, hair in
 *                two styles), skin and hair of every kind. Nobody is inside a
 *                seat: every part is placed against the seat's own numbers.
 *                Two cabin crew in navy, and the boarding line in the aisle.
 *   YOUR SEAT    empty; the eye at a sitting passenger's height in it, a
 *                little in from the window, half a metre from the seat in
 *                front; the look round held inside the cabin (index.js).
 *
 * The shell is ONE mesh (vertex colours, one material), the glow (coves,
 * lights) one more, the panes, the carpet, the runner, the signs a few more;
 * the seats one instanced draw and the people four. Low quality builds plain
 * boxes and fewer segments: simpler, never broken.
 */
import * as THREE from '../../vendor/three.module.js';
import { cabinFor, bookedFor, seatOrder, seeded } from '../passengers/layout.js';
import { seatColumns } from '../passengers/cabin.js';
import { seatKinds } from './plan.js';

/** The two cabins every airliner maps to. */
export const FAMILIES = Object.freeze({
  narrow: { name: 'Narrowbody (A320 / 737 family)', abreast: 6, aisles: 1, seats: 180 },
  wide: { name: 'Widebody (747 / 777 / 787 family)', abreast: 10, aisles: 2, seats: 380 },
});

const WIDE_9 = new Set(['b787', 'a350']);

/** Which family a type's cabin is: by the tube's width (cabinFor's halfW), the wide-body types by name too. */
export function familyOf(type, cab) {
  const id = (type && type.id) || '';
  if (/^(b747|b777|b787|a350|a380|a330|a340|dc10|md11|l1011)/.test(id)) return 'wide';
  return cab && cab.halfW > 2.6 ? 'wide' : 'narrow';
}

/** The cabin plan for a type: the model's tube (layout.js cabinFor) with its family's seats. */
export function paxCabin(type, doors) {
  const c = cabinFor(type, doors || []);
  const fam = familyOf(type, c);
  const F = FAMILIES[fam];
  const out = { ...c, family: fam };
  if (fam === 'wide') {
    out.wide = true;
    out.aisles = 2;
    out.abreast = WIDE_9.has(type && type.id) ? 9 : F.abreast;
    out.halfW = Math.max(c.halfW, 2.75);
    out.wallW = out.halfW * 0.93;
    out.ceilingY = out.floorY + 2.55;
  } else {
    out.wide = false;
    out.aisles = 1;
    out.abreast = Math.min(F.abreast, Math.max(4, c.abreast));
  }
  out.seats = Math.max(out.abreast * 4, out.rows * out.abreast);
  return out;
}

/** How many rows the cabin lays out for `cab` (so a pass can name a row before the cabin is built). */
export function rowsOf(cab) {
  const zf = cab.front.z + 0.7;
  const zr = cab.rear.z + 0.2;
  return Math.max(1, Math.floor((zr - 0.9 - (zf + 0.6)) / cab.pitch));
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _n3 = new THREE.Matrix3();
const _UP = new THREE.Vector3(0, 1, 0);
const _X = new THREE.Vector3(1, 0, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** Rows either side of you drawn with the rounded seat and the full person; past them, the plain ones. */
export const NEAR_ROWS = 5;
const near = (cabin, r) => cabin.low || Math.abs(r - cabin.focusRow) <= NEAR_ROWS;

/**
 * A box with rounded edges: `k` segments round each edge (0: a plain box).
 * The box's grid is pushed into the edge zones, then every vertex projected
 * onto the rounding of the inner box — the usual rounded-box construction.
 */
export function roundedBox(w, h, d, r, k = 2) {
  if (!(k > 0) || !(r > 0)) return new THREE.BoxGeometry(w, h, d);
  const n = 2 * k + 1;
  const g = new THREE.BoxGeometry(w, h, d, n, n, n);
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  const rr = Math.min(r, half[0] - 1e-4, half[1] - 1e-4, half[2] - 1e-4);
  const p = [0, 0, 0];
  for (let i = 0; i < P.count; i++) {
    p[0] = P.getX(i);
    p[1] = P.getY(i);
    p[2] = P.getZ(i);
    for (let a = 0; a < 3; a++) {
      const idx = Math.round(((p[a] + half[a]) / (half[a] * 2)) * n);
      p[a] = idx <= k ? -half[a] + rr * (idx / k) : half[a] - rr + rr * ((idx - k - 1) / k);
    }
    const ix = Math.max(-half[0] + rr, Math.min(half[0] - rr, p[0]));
    const iy = Math.max(-half[1] + rr, Math.min(half[1] - rr, p[1]));
    const iz = Math.max(-half[2] + rr, Math.min(half[2] - rr, p[2]));
    const ox = p[0] - ix;
    const oy = p[1] - iy;
    const oz = p[2] - iz;
    const len = Math.hypot(ox, oy, oz);
    if (len > 1e-6) {
      P.setXYZ(i, ix + (ox / len) * rr, iy + (oy / len) * rr, iz + (oz / len) * rr);
      N.setXYZ(i, ox / len, oy / len, oz / len);
    } else P.setXYZ(i, p[0], p[1], p[2]);
  }
  return g;
}

/** Positions, normals and colours gathered from many pieces into one geometry. */
export class Mesher {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
  }

  /** A geometry (disposed after) placed by matrix `m`, in colour `col` (hex or Color). */
  add(geo, m, col) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position;
    const N = g.attributes.normal;
    _n3.getNormalMatrix(m);
    const cc = col instanceof THREE.Color ? col : _c.set(col);
    const r = cc.r;
    const gg = cc.g;
    const b = cc.b;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      _v2.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize();
      this.n.push(_v2.x, _v2.y, _v2.z);
      this.c.push(r, gg, b);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  /** A box (rounded with `r`, `k`) of size w×h×d centred at (x, y, z), turned `rx` about X round (px, py, pz) if given. */
  box(w, h, d, x, y, z, col, r = 0, k = 0, tilt = null) {
    _m.makeTranslation(x, y, z);
    if (tilt) {
      _m2.makeTranslation(tilt.px, tilt.py, tilt.pz).multiply(new THREE.Matrix4().makeRotationX(tilt.rx)).multiply(new THREE.Matrix4().makeTranslation(-tilt.px, -tilt.py, -tilt.pz));
      _m.premultiply(_m2);
    }
    this.add(r > 0 && k > 0 ? roundedBox(w, h, d, r, k) : new THREE.BoxGeometry(w, h, d), _m, col);
  }

  /** A quad a→b→c→d (corners [x, y, z]). */
  quad(a, b, c, d, col) {
    const cc = col instanceof THREE.Color ? col : _c.set(col);
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _v2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _v.cross(_v2).normalize();
    for (const q of [a, b, c, a, c, d]) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(_v.x, _v.y, _v.z);
      this.c.push(cc.r, cc.g, cc.b);
    }
  }

  /** A cross-section `pts` ([[x, y], ...]) run along z from z0 to z1, mirrored to the side `s` (x × s). */
  strip(pts, z0, z1, s, col) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (s > 0) this.quad([a[0], a[1], z0], [a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], col);
      else this.quad([-a[0], a[1], z1], [-a[0], a[1], z0], [-b[0], b[1], z0], [-b[0], b[1], z1], col);
    }
  }

  get count() {
    return this.p.length / 3;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * The cabin's own light: inside the fuselage the sun hardly reaches, so the
 * emissive is most of what is seen — and three.js adds it untinted. Patched
 * so it takes each vertex's (and instance's) colour: warm walls stay warm,
 * every seat and person its own colour.
 */
export function cabinLit(opts = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: !!opts.vertex, emissive: new THREE.Color(1, 0.95, 0.86).multiplyScalar(0.5), side: THREE.DoubleSide, ...(opts.extra || {}) });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n\ttotalEmissiveRadiance *= diffuseColor.rgb;'
    );
  };
  mat.customProgramCacheKey = () => 'passenger-cabin-lit';
  return mat;
}

export function canvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext && c.getContext('2d');
  if (!g || typeof g.fillRect !== 'function') return null;
  return { c, g };
}

/** NO SMOKING and FASTEN SEAT BELT on a dark panel, each lit or not. */
function drawSigns(g, w, h, belt, smoke) {
  g.fillStyle = '#20252c';
  g.fillRect(0, 0, w, h);
  const icon = (cx, on, kind) => {
    const r = h * 0.34;
    g.save();
    g.translate(cx, h / 2);
    g.fillStyle = on ? '#ffe7a8' : '#3b424c';
    g.strokeStyle = on ? '#ffe7a8' : '#3b424c';
    g.lineWidth = h * 0.07;
    if (kind === 'smoke') {
      g.fillRect(-r * 0.75, -r * 0.12, r * 1.3, r * 0.26);
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(-r * 0.7, -r * 0.7);
      g.lineTo(r * 0.7, r * 0.7);
      g.stroke();
    } else {
      g.fillRect(-r, -r * 0.14, r * 0.7, r * 0.28);
      g.fillRect(r * 0.3, -r * 0.14, r * 0.7, r * 0.28);
      g.lineWidth = h * 0.06;
      g.strokeRect(-r * 0.32, -r * 0.36, r * 0.64, r * 0.72);
    }
    g.restore();
  };
  icon(w * 0.25, smoke, 'smoke');
  icon(w * 0.75, belt, 'belt');
}

/* ------------------------------------------------------------------ */
/* The seat and the people, as geometry                                */
/* ------------------------------------------------------------------ */

/** The seat's numbers (seat-local: floor y 0, facing -z, the back towards +z). */
export const SEAT = Object.freeze({
  panTop: 0.485,
  backZ: 0.24,
  backT: 0.085,
  tilt: 0.16,
  pivot: { px: 0, py: 0.48, pz: 0.22 },
  headrestTop: 1.26,
  armY: 0.66,
  armX: 0.235,
});

/** One airliner seat, its parts in vertex colours: fabric (white, tinted per seat by its instance colour), linen, plastics, screen. */
export function seatGeometry(fabric, low = false) {
  const M = new Mesher();
  const k2 = low ? 0 : 2;
  const k1 = low ? 0 : 1;
  const tilt = { ...SEAT.pivot, rx: SEAT.tilt };
  const F = new THREE.Color(fabric);
  const plastic = 0x8d949b;
  const dark = 0x3f454c;
  // The frame: slim legs, a spreader and the base rails.
  for (const x of [-0.17, 0.17]) M.box(0.035, 0.38, 0.035, x, 0.19, 0.02, dark);
  M.box(0.4, 0.03, 0.03, 0, 0.36, -0.16, dark);
  M.box(0.4, 0.03, 0.03, 0, 0.36, 0.18, dark);
  // The cushion, a little proud at the front.
  M.box(0.44, 0.1, 0.47, 0, 0.435, -0.005, F, 0.035, k1);
  M.box(0.44, 0.05, 0.06, 0, 0.395, -0.225, F, 0.02, k1);
  // The back, leaning, and its headrest with the linen cover.
  M.box(0.44, 0.66, SEAT.backT, 0, 0.81, SEAT.backZ, F, 0.035, k2, tilt);
  M.box(0.3, 0.17, 0.1, 0, 1.175, SEAT.backZ + 0.035, F, 0.045, k2, tilt);
  M.box(0.31, 0.12, 0.02, 0, 1.17, SEAT.backZ - 0.02, 0xece6da, 0.008, k1, tilt);
  // The back's rear shell, its screen and the tray table's outline and latch.
  M.box(0.43, 0.72, 0.03, 0, 0.82, SEAT.backZ + 0.06, plastic, 0.012, k1, tilt);
  M.box(0.17, 0.105, 0.012, 0, 0.99, SEAT.backZ + 0.078, 0x16263c, 0, 0, tilt);
  M.box(0.34, 0.22, 0.006, 0, 0.71, SEAT.backZ + 0.077, 0xb3b9bf, 0, 0, tilt);
  M.box(0.05, 0.02, 0.01, 0, 0.835, SEAT.backZ + 0.08, dark, 0, 0, tilt);
  M.box(0.36, 0.1, 0.012, 0, 0.53, SEAT.backZ + 0.07, 0x7a8188, 0, 0, tilt);
  // The armrests on their posts.
  for (const x of [-SEAT.armX, SEAT.armX]) {
    M.box(0.05, 0.045, 0.4, x, SEAT.armY, 0.02, dark, 0.018, k1);
    M.box(0.035, 0.2, 0.035, x, 0.55, -0.15, dark);
  }
  return M.geometry();
}

/**
 * A seated passenger in seat-local numbers, against SEAT: torso against the
 * back (never through it), hips on the cushion, forearms on the armrests,
 * thighs along the cushion, shins and shoes in front, the head over the
 * shoulders a little above the headrest. Returns { clothes, legs, skin, hairA, hairB }.
 */
export function seatedPersonGeometry(low = false) {
  const k = low ? 0 : 1;
  const lean = { px: 0, py: 0.5, pz: 0.12, rx: 0.13 };
  const C = new Mesher();
  C.box(0.36, 0.5, 0.21, 0, 0.76, 0.07, 0xffffff, 0.06, k, lean);
  for (const s of [-1, 1]) {
    C.box(0.08, 0.26, 0.095, s * 0.205, 0.87, 0.07, 0xffffff, 0.03, k, lean);
    C.box(0.075, 0.07, 0.27, s * 0.21, SEAT.armY + 0.058, -0.07, 0xffffff, 0.025, k);
  }
  const L = new Mesher();
  for (const s of [-1, 1]) {
    L.box(0.15, 0.13, 0.42, s * 0.09, SEAT.panTop + 0.07, -0.11, 0xffffff, 0.04, k);
    L.box(0.11, 0.42, 0.11, s * 0.09, 0.27, -0.33, 0xffffff, 0.03, k);
    L.box(0.1, 0.07, 0.22, s * 0.09, 0.035, -0.38, 0x3a3a3a, 0.02, k);
  }
  const S = new Mesher();
  const head = new THREE.SphereGeometry(0.1, low ? 8 : 14, low ? 6 : 10);
  _m.compose(_v.set(0, 1.19, 0.095), _q.identity(), _s.set(0.82, 1.06, 0.94));
  S.add(head, _m, 0xffffff);
  _m.compose(_v.set(0, 1.07, 0.11), _q.identity(), _s.set(1, 1, 1));
  S.add(new THREE.CylinderGeometry(0.042, 0.048, 0.11, low ? 6 : 10), _m, 0xffffff);
  if (!low) {
    for (const s of [-1, 1]) {
      _m.compose(_v.set(s * 0.083, 1.185, 0.105), _q.identity(), _s.set(0.5, 1, 0.8));
      S.add(new THREE.SphereGeometry(0.025, 6, 5), _m, 0xffffff);
    }
    _m.compose(_v.set(0, 1.18, 0.0), _q.identity(), _s.set(0.7, 1.1, 1));
    S.add(new THREE.SphereGeometry(0.018, 6, 5), _m, 0xffffff);
    // Eyes and brows: dark, so a face reads as a face from across the aisle.
    for (const s of [-1, 1]) {
      _m.compose(_v.set(s * 0.032, 1.205, 0.012), _q.identity(), _s.set(1, 0.8, 0.6));
      S.add(new THREE.SphereGeometry(0.012, 6, 5), _m, 0x1c1a19);
      S.box(0.03, 0.007, 0.01, s * 0.033, 1.228, 0.012, 0x3a2a22);
    }
    S.box(0.035, 0.006, 0.008, 0, 1.135, 0.012, 0x7a3f3a);
  }
  for (const s of [-1, 1]) S.box(0.065, 0.035, 0.09, s * 0.205, SEAT.armY + 0.055, -0.24, 0xffffff, 0.015, k);
  // Hair: short (a cap over the top and the back), or longer (the cap and a fall to the collar).
  const HA = new Mesher();
  _m.compose(_v.set(0, 1.205, 0.11), _q.identity(), _s.set(0.86, 1.0, 0.98));
  HA.add(new THREE.SphereGeometry(0.104, low ? 8 : 14, low ? 4 : 7, 0, Math.PI * 2, 0, Math.PI * 0.52), _m, 0xffffff);
  const HB = new Mesher();
  _m.compose(_v.set(0, 1.2, 0.11), _q.identity(), _s.set(0.9, 1.04, 1.0));
  HB.add(new THREE.SphereGeometry(0.108, low ? 8 : 14, low ? 4 : 7, 0, Math.PI * 2, 0, Math.PI * 0.58), _m, 0xffffff);
  HB.box(0.18, 0.17, 0.07, 0, 1.11, 0.165, 0xffffff, 0.03, k);
  return { clothes: C.geometry(), legs: L.geometry(), skin: S.geometry(), hairA: HA.geometry(), hairB: HB.geometry() };
}

/** A standing person (the crew, the boarding line), facing -z: { clothes, skin, hair }. */
export function standingPersonGeometry(low = false) {
  const k = low ? 0 : 1;
  const C = new Mesher();
  C.box(0.36, 0.56, 0.21, 0, 1.2, 0, 0xffffff, 0.06, k);
  for (const s of [-1, 1]) {
    C.box(0.14, 0.82, 0.14, s * 0.09, 0.47, 0, 0xd8d8d8, 0.04, k);
    C.box(0.1, 0.06, 0.22, s * 0.09, 0.03, -0.04, 0x262626, 0.02, k);
    C.box(0.075, 0.56, 0.085, s * 0.215, 1.15, 0, 0xffffff, 0.03, k);
  }
  const S = new Mesher();
  _m.compose(_v.set(0, 1.66, -0.01), _q.identity(), _s.set(0.82, 1.06, 0.94));
  S.add(new THREE.SphereGeometry(0.1, low ? 8 : 14, low ? 6 : 10), _m, 0xffffff);
  _m.compose(_v.set(0, 1.53, 0), _q.identity(), _s.set(1, 1, 1));
  S.add(new THREE.CylinderGeometry(0.042, 0.048, 0.1, low ? 6 : 10), _m, 0xffffff);
  for (const s of [-1, 1]) S.box(0.06, 0.09, 0.05, s * 0.215, 0.83, 0, 0xffffff, 0.015, k);
  if (!low) {
    for (const s of [-1, 1]) {
      _m.compose(_v.set(s * 0.032, 1.675, -0.09), _q.identity(), _s.set(1, 0.8, 0.6));
      S.add(new THREE.SphereGeometry(0.012, 6, 5), _m, 0x1c1a19);
    }
  }
  const H = new Mesher();
  _m.compose(_v.set(0, 1.68, 0.005), _q.identity(), _s.set(0.86, 1.0, 0.98));
  H.add(new THREE.SphereGeometry(0.104, low ? 8 : 14, low ? 4 : 7, 0, Math.PI * 2, 0, Math.PI * 0.55), _m, 0xffffff);
  H.box(0.13, 0.1, 0.09, 0, 1.6, 0.085, 0xffffff, 0.035, k);
  return { clothes: C.geometry(), skin: S.geometry(), hair: H.geometry() };
}

const SKIN = [0xf2d3bd, 0xe8c09c, 0xd6a47b, 0xb57c52, 0x8d5a38, 0x6a4129, 0xf6dfcf, 0xc99470];
const HAIR = [0x1f1a17, 0x2d221b, 0x4a3324, 0x6b4a2e, 0x8f6a43, 0xb89160, 0xd8c39a, 0x9a9a98, 0xc9c6c0, 0x7a3a22];
const CLOTHES = [0x2f4f7a, 0x8e3b2f, 0x3d6b49, 0x5e4a86, 0xc29a4a, 0x4a5563, 0xd9d4ca, 0x7a3550, 0x2f7a7a, 0x575757, 0xe7e2d8, 0x1f2a3a, 0xa05c3b, 0x6e8aa8];
const TROUSERS = [0x2a3446, 0x1c1c1f, 0x46566e, 0x7d6e55, 0x3b3b3e, 0x5a4a3a, 0x30455f];
const FABRICS = [0x2a4876, 0x33363d, 0x6b2733, 0x2e5157, 0x3b3f6a, 0x45505c];

/* ------------------------------------------------------------------ */
/* The cabin                                                           */
/* ------------------------------------------------------------------ */

export class PaxCabin {
  /**
   * `type` the aeroplane, `doors` its model's doors, `pass` the boarding pass
   * (its row as a fraction of the cabin, its column), `seed` who sits where,
   * `opts.low` Low quality.
   *
   * For a deck of a real interior (features/interiors/build.js, which builds
   * on this class): `opts.cab` the deck's own numbers in place of the type's
   * tube, `opts.rowOk(r)` which rows are seats at all (the rest of the deck
   * is furniture), `opts.seatRow(r)` the row a pass's row becomes.
   */
  constructor(type, doors, pass, seed = 1, opts = {}) {
    const cab = opts.cab || paxCabin(type, doors);
    this.opts = opts;
    this.rowOk = typeof opts.rowOk === 'function' ? opts.rowOk : () => true;
    this.cab = cab;
    this.family = cab.family;
    this.low = !!opts.low;
    this.booked = bookedFor(cab, seed);
    this.root = new THREE.Group();
    this.root.name = 'passenger:cabin';
    this.disposables = [];
    this.textures = [];
    this.meshes = [];
    const C = cab;
    this.y0 = C.floorY;
    this.zf = C.front.z + 0.7;
    this.zr = C.rear.z + 0.2;
    this.cols = seatColumns(C);
    this.rows = rowsOf(C);
    this.abreast = this.cols.seats.length;
    this.zOf = (r) => this.zf + 0.6 + C.pitch * (r + 0.5);
    const rnd = seeded(seed * 17 + 3);
    this.rnd = rnd;
    const colsN = this.cols.seats.length;
    const col = Math.max(0, Math.min(colsN - 1, pass && Number.isFinite(pass.col) ? pass.col : 0));
    const frac = pass && Number.isFinite(pass.rowFrac) ? pass.rowFrac : 0.55;
    // The pass's own row when this cabin has it (the pass is what the passenger holds); else the same place along the cabin.
    let row = pass && Number.isInteger(pass.row) && pass.row >= 0 && pass.row < this.rows ? pass.row : Math.max(0, Math.min(this.rows - 1, Math.round(frac * (this.rows - 1))));
    if (typeof opts.seatRow === 'function') row = opts.seatRow(row);
    this.row = row;
    this.col = col;
    this.seatIndex = row * colsN + col;
    this.seatX = this.cols.seats[col].x;
    this.seatZ = this.zOf(row);
    let ax = 0;
    let best = Infinity;
    for (const a of this.cols.aisles.length ? this.cols.aisles : [0]) {
      if (Math.abs(a - this.seatX) < best) {
        best = Math.abs(a - this.seatX);
        ax = a;
      }
    }
    this.aisleX = ax;
    this.windowSide = col === 0 ? -1 : col === colsN - 1 ? 1 : 0;
    this.kind = this.windowSide ? 'window' : seatKinds(colsN, this.cols.aisles.length || 1).aisle.includes(col) ? 'aisle' : 'middle';
    this.fabric = FABRICS[Math.floor(rnd() * FABRICS.length)];
    // The shell's numbers.
    const W = C.wallW;
    this.W = W;
    this.binLow = C.ceilingY - (C.wide ? 0.78 : 0.7);
    this.binTop = C.ceilingY - (C.wide ? 0.24 : 0.2);
    this.binIn = Math.max(0.4, W - (C.wide ? 0.72 : 0.62));
    this.wy0 = Math.max(this.y0 + 0.5, C.windowY - 0.3);
    this.wy1 = Math.min(this.binLow - 0.08, C.windowY + 0.3);
    this.mat = cabinLit({ vertex: true });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
    this.disposables.push(this.mat, this.glowMat);
    this.windows = this.windowList();
    const shell = new Mesher();
    const glow = new Mesher();
    this.buildShell(shell, glow);
    this.buildBins(shell, glow);
    this.buildFront(shell, glow);
    this.buildRear(shell, glow);
    this.buildWindowReveals(shell);
    this.shell = this.addMesh(shell.geometry(), this.mat, 'passenger: cabin shell');
    this.glow = this.addMesh(glow.geometry(), this.glowMat, 'passenger: cabin lights');
    this.buildFloor();
    this.buildPanes();
    this.buildSigns();
    this.buildExitSigns();
    this.buildSeats();
    this.buildPeople();
    this.buildScreen();
    this.buildCrew();
    this.signs = { belt: null, smoke: null };
    this.setSigns(true, true);
    this.night = null;
    this.setNight(false);
  }

  addMesh(geo, mat, name) {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    this.root.add(m);
    this.disposables.push(geo);
    this.meshes.push(m);
    return m;
  }

  instanced(geo, mat, n, name) {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    im.name = name;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    this.root.add(im);
    this.disposables.push(geo);
    this.meshes.push(im);
    return im;
  }

  /** Where the windows are along the tube (the model's own pitch). */
  windowList() {
    const C = this.cab;
    const list = [];
    const first = Math.ceil((this.zf + 0.4 - C.z0) / C.windowPitch);
    for (let k = first; ; k++) {
      const wz = C.z0 + k * C.windowPitch;
      if (wz + 0.16 > this.zr - 0.9) break;
      list.push(wz);
    }
    return list;
  }

  /** The sidewalls (dado, lower wall, the window band with its holes, the upper wall), the ceiling and its coves. */
  buildShell(M, G) {
    const C = this.cab;
    const W = this.W;
    const y0 = this.y0;
    const zf = this.zf;
    const zr = this.zr;
    const wall = 0xf0ece4;
    const dado = 0xc9c3b8;
    const xf = this.cols.width / 2 + 0.22;
    this.floorW = Math.min(W - 0.06, xf);
    const lowWall = [[this.floorW, y0], [W - 0.06, y0 + 0.28], [W - 0.02, y0 + 0.42], [W - 0.005, (y0 + 0.42 + this.wy0) / 2], [W, this.wy0]];
    const binOuter = W - 0.1;
    const up = [[W, this.wy1], [W - 0.015, this.wy1 + (this.binLow - this.wy1) * 0.45], [W - 0.05, this.binLow - 0.02], [binOuter, this.binLow]];
    for (const s of [-1, 1]) {
      M.strip(lowWall.slice(0, 2), zf, zr, s, dado);
      M.strip(lowWall.slice(1), zf, zr, s, wall);
      M.strip(up, zf, zr, s, wall);
      // The window band: solid between the holes, open at each.
      const hw = 0.15;
      const hy0 = C.windowY - 0.21;
      const hy1 = C.windowY + 0.21;
      const band = (y0b, y1b, za, zb) => {
        const x = s * W;
        if (s > 0) M.quad([x, y0b, za], [x, y0b, zb], [x, y1b, zb], [x, y1b, za], wall);
        else M.quad([x, y0b, zb], [x, y0b, za], [x, y1b, za], [x, y1b, zb], wall);
      };
      band(this.wy0, hy0, zf, zr);
      band(hy1, this.wy1, zf, zr);
      let z = zf;
      for (const wz of this.windows) {
        if (wz - hw > z) band(hy0, hy1, z, wz - hw);
        z = wz + hw;
      }
      if (z < zr) band(hy0, hy1, z, zr);
    }
    // The ceiling: from the bins' tops up in a curve to the crown, with a warm light cove at each edge.
    const crown = C.ceilingY;
    const arc = (x0, x1, yEdge, n = 6) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = x0 + (x1 - x0) * t;
        pts.push([x, yEdge + (crown - yEdge) * Math.sin((t * Math.PI) / 2)]);
      }
      return pts;
    };
    const coveIn = this.binIn - 0.02;
    const edgeY = this.binTop + 0.04;
    if (C.wide && this.cols.aisles.length === 2) {
      const cb = this.centerBin();
      for (const s of [-1, 1]) {
        // Side bin to the aisle's crown, and the crown down to the centre bins.
        const mid = (coveIn + cb.x) / 2;
        M.strip(arc(coveIn, mid, edgeY, 4), zf, zr, s, 0xf6f3ee);
        M.strip(arc(cb.x + 0.02, mid, cb.top + 0.04, 4), zf, zr, s, 0xf6f3ee);
        G.strip([[coveIn + 0.005, edgeY - 0.012], [coveIn + 0.07, edgeY - 0.004]], zf, zr, s, 0xffe2b8);
        G.strip([[cb.x + 0.025, cb.top + 0.03], [cb.x + 0.09, cb.top + 0.04]], zf, zr, s, 0xffe2b8);
      }
      M.strip([[-cb.x, cb.top + 0.02], [cb.x, cb.top + 0.02]], zf, zr, 1, 0xf6f3ee);
    } else {
      for (const s of [-1, 1]) {
        M.strip(arc(coveIn, 0, edgeY, 7), zf, zr, s, 0xf6f3ee);
        G.strip([[coveIn + 0.005, edgeY - 0.012], [coveIn + 0.08, edgeY - 0.004]], zf, zr, s, 0xffe2b8);
      }
    }
  }

  /** The centre bins over a widebody's middle block. */
  centerBin() {
    const a = this.cols.aisles;
    const x = (a[1] - a[0]) / 2 - 0.36;
    return { x: Math.max(0.3, x), low: this.binLow + 0.06, top: this.binTop + 0.02 };
  }

  /** The overhead bins: underside, the bulging doors in lengths with their seams and handles, and the service strip over each row. */
  buildBins(M, G) {
    const C = this.cab;
    const W = this.W;
    const zf = this.zf;
    const zr = this.zr;
    const bin = 0xe9e5dd;
    const seam = 0x9b968d;
    const handle = 0x4a4f55;
    const lowY = this.binLow;
    const topY = this.binTop;
    const bi = this.binIn;
    const door = [[bi, lowY], [bi - 0.035, lowY + (topY - lowY) * 0.35], [bi - 0.03, lowY + (topY - lowY) * 0.7], [bi + 0.01, topY], [bi - 0.02, topY + 0.04]];
    const doorLen = C.pitch * 2;
    const sides = [];
    for (const s of [-1, 1]) {
      M.strip([[W - 0.1, lowY], [bi, lowY]], zf, zr, s, 0xdcd7ce);
      M.strip(door, zf, zr, s, bin);
      sides.push({ s, x: bi - 0.036, y: lowY + 0.07, x0: bi + 0.04, x1: W - 0.16 });
    }
    if (C.wide && this.cols.aisles.length === 2) {
      const cb = this.centerBin();
      M.strip([[-cb.x, cb.low], [cb.x, cb.low]], zf, zr, 1, 0xdcd7ce);
      const cdoor = [[cb.x, cb.low], [cb.x + 0.035, cb.low + (cb.top - cb.low) * 0.35], [cb.x + 0.03, cb.low + (cb.top - cb.low) * 0.7], [cb.x - 0.01, cb.top], [cb.x + 0.02, cb.top + 0.04]];
      for (const s of [-1, 1]) {
        M.strip(cdoor, zf, zr, s, bin);
        sides.push({ s, x: cb.x + 0.036, y: cb.low + 0.07, x0: -cb.x + 0.06, x1: cb.x - 0.06, center: true });
      }
    }
    // Door seams and handles along every bin face.
    for (const sd of sides) {
      const sx = sd.s * sd.x;
      for (let z = zf + doorLen; z < zr - 0.3; z += doorLen) {
        M.box(0.006, (topY - lowY) * 0.85, 0.008, sx, (lowY + topY) / 2 + 0.03, z, seam);
      }
      for (let z = zf + doorLen / 2; z < zr - 0.3; z += doorLen) {
        M.box(0.02, 0.026, 0.13, sx - sd.s * (sd.center ? -0.008 : 0.008), sd.y, z, handle, this.low ? 0 : 0.008, this.low ? 0 : 1);
      }
    }
    // The passenger-service strip over each row: the panel, two reading lights and two air vents a seat block.
    for (let r = 0; r < this.rows; r++) {
      if (!this.rowOk(r)) continue;
      const z = this.zOf(r) - 0.28;
      for (const sd of sides) {
        const yy = (sd.center ? this.centerBin().low : lowY) - 0.006;
        const xa = sd.center ? sd.x0 : sd.s > 0 ? sd.x0 : -sd.x1;
        const xb = sd.center ? sd.x1 : sd.s > 0 ? sd.x1 : -sd.x0;
        if (sd.center && sd.s < 0) continue;
        M.box(xb - xa, 0.012, 0.26, (xa + xb) / 2, yy, z, 0xbdb8ae);
        const n = Math.max(2, Math.round((xb - xa) / 0.25));
        for (let i = 0; i < n; i++) {
          const x = xa + ((i + 0.5) / n) * (xb - xa);
          const on = this.rnd() < 0.18;
          if (on) G.box(0.045, 0.006, 0.045, x, yy - 0.008, z - 0.06, 0xfff0c8);
          else M.box(0.045, 0.006, 0.045, x, yy - 0.008, z - 0.06, 0x6f6b64);
          M.box(0.03, 0.01, 0.03, x, yy - 0.009, z + 0.07, 0x55595e);
        }
      }
    }
  }

  /** The front bulkhead: panels, literature pockets, the curtain over each aisle. */
  buildFront(M, G) {
    const C = this.cab;
    const W = this.W;
    const y0 = this.y0;
    const zf = this.zf;
    const top = C.ceilingY;
    M.quad([-W, y0, zf], [W, y0, zf], [W, top, zf], [-W, top, zf], 0xe2ddd3);
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    // Panel seams and the pockets in front of each seat block.
    for (let x = -W + 0.6; x < W - 0.3; x += 0.6) M.box(0.006, top - y0 - 0.5, 0.006, x, (y0 + top) / 2, zf + 0.004, 0xbab4a8);
    for (const b of this.blocks()) {
      M.box(b.x1 - b.x0 - 0.12, 0.26, 0.04, (b.x0 + b.x1) / 2, y0 + 0.62, zf + 0.025, 0x50555c, this.low ? 0 : 0.01, this.low ? 0 : 1);
      M.box(b.x1 - b.x0 - 0.2, 0.2, 0.005, (b.x0 + b.x1) / 2, y0 + 0.66, zf + 0.047, 0x2b3a52);
    }
    // The curtain: folds, alternately lighter and darker, hung from a rail.
    for (const ax of aisles) {
      const n = 10;
      const w = 0.8;
      for (let i = 0; i < n; i++) {
        const x0 = ax - w / 2 + (i * w) / n;
        const x1 = x0 + w / n;
        const dz = i % 2 ? 0.05 : 0.08;
        const col = i % 2 ? 0x22385e : 0x2c4874;
        M.quad([x0, y0 + 0.02, zf + dz], [x1, y0 + 0.02, zf + (i % 2 ? 0.08 : 0.05)], [x1, top - 0.3, zf + (i % 2 ? 0.08 : 0.05)], [x0, top - 0.3, zf + dz], col);
      }
      M.box(w + 0.1, 0.03, 0.03, ax, top - 0.28, zf + 0.06, 0x8d949b);
    }
    void G;
  }

  /** Seat blocks across the cabin: [{ x0, x1 }]. */
  blocks() {
    const s = this.cols.seats;
    const out = [];
    let cur = null;
    for (let i = 0; i < s.length; i++) {
      const x0 = s[i].x - this.cols.seatW / 2;
      const x1 = s[i].x + this.cols.seatW / 2;
      if (cur && x0 - cur.x1 < 0.1) cur.x1 = x1;
      else {
        cur = { x0, x1 };
        out.push(cur);
      }
    }
    return out;
  }

  /** At the back: the lavatory doors either side, the galley between them. */
  buildRear(M, G) {
    const C = this.cab;
    const W = this.W;
    const y0 = this.y0;
    const zr = this.zr;
    const top = C.ceilingY;
    const lastBack = this.zOf(this.rows - 1) + 0.35;
    const front = Math.min(zr - 0.25, Math.max(lastBack + 0.15, zr - 1.0));
    this.rearFront = front;
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const gx = aisles.length === 2 ? [aisles[0] - 0.45, aisles[1] + 0.45] : [aisles[0] - 0.5, aisles[0] + 0.5];
    // The back wall behind it all.
    M.quad([-W, y0, zr], [-W, top, zr], [W, top, zr], [W, y0, zr], 0xd9d3c8);
    const lavs = [[-W + 0.04, gx[0]], [gx[1], W - 0.04]];
    for (const [x0, x1] of lavs) {
      if (x1 - x0 < 0.4) continue;
      const cx = (x0 + x1) / 2;
      const w = x1 - x0;
      const h = Math.min(this.binLow - y0 + 0.1, 2.05);
      // The module, its door (inset, a handle, the vacant light), a lavatory sign above.
      M.box(w, h, 0.06, cx, y0 + h / 2, front, 0xe6e1d7);
      M.box(Math.min(0.62, w - 0.12), h - 0.12, 0.012, cx, y0 + (h - 0.06) / 2, front - 0.036, 0xf3efe8, this.low ? 0 : 0.01, this.low ? 0 : 1);
      M.box(0.012, h - 0.2, 0.004, cx, y0 + (h - 0.06) / 2, front - 0.044, 0xc8c2b7);
      M.box(0.025, 0.11, 0.03, cx + Math.min(0.24, w / 2 - 0.12), y0 + 1.0, front - 0.055, 0x6d7278);
      G.box(0.05, 0.025, 0.005, cx + Math.min(0.24, w / 2 - 0.12), y0 + 1.14, front - 0.045, 0x58d68a);
      M.box(0.16, 0.12, 0.01, cx, y0 + h - 0.16, front - 0.04, 0x30353c);
      G.box(0.08, 0.07, 0.003, cx, y0 + h - 0.16, front - 0.046, 0xdfe8f2);
    }
    // The galley between them: carts in their bays, ovens, the worktop, cupboards, a light over it.
    const x0 = gx[0] + 0.02;
    const x1 = gx[1] - 0.02;
    const gw = x1 - x0;
    const z = zr - 0.02;
    M.box(gw, top - y0 - 0.2, 0.02, (x0 + x1) / 2, (y0 + top - 0.2) / 2, z, 0xcfd3d6);
    const n = Math.max(2, Math.round(gw / 0.32));
    for (let i = 0; i < n; i++) {
      const cx = x0 + ((i + 0.5) / n) * gw;
      const cw = gw / n - 0.03;
      M.box(cw, 0.92, 0.04, cx, y0 + 0.47, z - 0.03, 0xaab1b8, this.low ? 0 : 0.01, this.low ? 0 : 1);
      M.box(cw * 0.7, 0.025, 0.02, cx, y0 + 0.86, z - 0.06, 0x5d6369);
      M.box(cw - 0.03, 0.3, 0.02, cx, y0 + 1.32, z - 0.03, 0x8e959c);
      M.box(cw * 0.6, 0.16, 0.006, cx, y0 + 1.32, z - 0.043, 0x1a2027);
      M.box(cw - 0.03, 0.28, 0.02, cx, y0 + 1.72, z - 0.03, 0xb8bec4);
    }
    M.box(gw, 0.04, 0.28, (x0 + x1) / 2, y0 + 0.97, z - 0.14, 0x9ca3aa);
    G.box(gw * 0.8, 0.012, 0.04, (x0 + x1) / 2, y0 + 1.95, z - 0.05, 0xfff1d6);
  }

  /** The reveal round every window (its depth seen through the pane) and the shade in it, up, half or down. */
  buildWindowReveals(M) {
    const C = this.cab;
    const W = this.W;
    const a = 0.11;
    const b = 0.165;
    const rr = 0.07;
    const n = this.low ? 12 : 24;
    const outline = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      // A rounded rectangle traced by angle (a superellipse is close enough at this size).
      const c = Math.cos(t);
      const s = Math.sin(t);
      const e = 0.35;
      outline.push([Math.sign(c) * Math.pow(Math.abs(c), e) * a, Math.sign(s) * Math.pow(Math.abs(s), e) * b]);
    }
    void rr;
    this.shades = [];
    for (const side of [-1, 1]) {
      for (let wi = 0; wi < this.windows.length; wi++) {
        const wz = this.windows[wi];
        const xi = side * (W - 0.004);
        const xo = side * (W + 0.09);
        for (let i = 0; i < n; i++) {
          const p = outline[i];
          const q = outline[(i + 1) % n];
          M.quad([xi, C.windowY + p[1], wz + p[0]], [xo, C.windowY + p[1], wz + p[0]], [xo, C.windowY + q[1], wz + q[0]], [xi, C.windowY + q[1], wz + q[0]], 0xdcd5c9);
        }
        // Your own window's shade is up; the others as people leave them.
        const mine = side === this.windowSide && Math.abs(wz - this.seatZ) < C.windowPitch * 0.75;
        const r = this.rnd();
        const drop = mine ? 0 : r < 0.6 ? 0 : r < 0.85 ? 0.45 : 0.85;
        this.shades.push(drop);
        if (drop > 0) {
          const xs = side * (W + 0.03);
          const yTop = C.windowY + b;
          const yBot = yTop - drop * 2 * b;
          M.quad([xs, yBot, wz - a], [xs, yBot, wz + a], [xs, yTop, wz + a], [xs, yTop, wz - a], 0xeae5dc);
          M.box(0.012, 0.018, a * 2, xs - side * 0.006, yBot, wz, 0xb0aaa0);
        }
      }
    }
  }

  /** Each window's rounded pane: a panel over the hole with the pane cut out (alpha-tested, one instanced draw). */
  buildPanes() {
    const cv = canvas(128, 192);
    if (!cv || typeof cv.g.quadraticCurveTo !== 'function') return;
    const g = cv.g;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 192);
    g.globalCompositeOperation = 'destination-out';
    // 0.22 m by 0.33 m of the 0.4 by 0.6 panel, matching the reveal.
    const x0 = 42;
    const x1 = 86;
    const y0 = 43.2;
    const y1 = 148.8;
    const R = 24;
    g.beginPath();
    g.moveTo(x0 + R, y0);
    g.lineTo(x1 - R, y0);
    g.quadraticCurveTo(x1, y0, x1, y0 + R);
    g.lineTo(x1, y1 - R);
    g.quadraticCurveTo(x1, y1, x1 - R, y1);
    g.lineTo(x0 + R, y1);
    g.quadraticCurveTo(x0, y1, x0, y1 - R);
    g.lineTo(x0, y0 + R);
    g.quadraticCurveTo(x0, y0, x0 + R, y0);
    g.closePath();
    g.fill();
    const tex = new THREE.CanvasTexture(cv.c);
    this.textures.push(tex);
    const mat = cabinLit({ extra: { map: tex, alphaTest: 0.5, color: 0xf0ece4 } });
    mat.customProgramCacheKey = () => 'passenger-cabin-pane';
    this.disposables.push(mat);
    this.paneMat = mat;
    const geo = new THREE.PlaneGeometry(0.4, 0.6);
    const im = this.instanced(geo, mat, this.windows.length * 2, 'passenger: window panes');
    let i = 0;
    for (const s of [-1, 1]) {
      for (const wz of this.windows) {
        _q.setFromAxisAngle(_UP, s < 0 ? Math.PI / 2 : -Math.PI / 2);
        _m.compose(_v.set(s * (this.W - 0.006), this.cab.windowY, wz), _q, _s.set(1, 1, 1));
        im.setMatrixAt(i++, _m);
      }
    }
    im.count = i;
    this.panes = im;
  }

  /** The carpet (a woven pattern) and the aisle runner. */
  buildFloor() {
    const y0 = this.y0;
    const w = this.floorW * 2;
    const len = this.zr - this.zf;
    const mk = (draw, color) => {
      if (this.low) return cabinLit({ extra: { color } });
      const cv = canvas(128, 128);
      if (!cv) return cabinLit({ extra: { color } });
      draw(cv.g);
      const tex = new THREE.CanvasTexture(cv.c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(tex);
      const m = cabinLit({ extra: { map: tex } });
      m.customProgramCacheKey = () => 'passenger-cabin-floor';
      return m;
    };
    const carpet = mk((g) => {
      g.fillStyle = '#2c3446';
      g.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 16) {
        for (let x = 0; x < 128; x += 16) {
          g.fillStyle = (x + y) % 32 ? '#323b50' : '#28303f';
          g.fillRect(x, y, 16, 16);
          g.fillStyle = '#4a5674';
          g.fillRect(x + 7, y + 7, 2, 2);
        }
      }
    }, 0x2f374a);
    const runner = mk((g) => {
      g.fillStyle = '#5a2f38';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#6b3943';
      for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 128, 3);
      g.fillStyle = '#c8a46a';
      g.fillRect(4, 0, 3, 128);
      g.fillRect(121, 0, 3, 128);
    }, 0x5c3039);
    this.disposables.push(carpet, runner);
    const floor = new THREE.PlaneGeometry(w, len);
    floor.rotateX(-Math.PI / 2);
    floor.translate(0, y0, (this.zf + this.zr) / 2);
    const uv = floor.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.6), uv.getY(i) * (len / 0.6));
    this.addMesh(floor, carpet, 'passenger: carpet');
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const R = new Mesher();
    for (const ax of aisles) R.quad([ax - 0.2, y0 + 0.004, this.zr], [ax + 0.2, y0 + 0.004, this.zr], [ax + 0.2, y0 + 0.004, this.zf], [ax - 0.2, y0 + 0.004, this.zf], 0xffffff);
    const rg = R.geometry();
    const uvs = [];
    const P = rg.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i);
      const ax = aisles.reduce((b, a) => (Math.abs(a - x) < Math.abs(b - x) ? a : b), aisles[0]);
      uvs.push(x - ax + 0.2 > 0.2 ? 1 : 0, P.getZ(i) / 0.6);
    }
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    rg.deleteAttribute('color');
    this.addMesh(rg, runner, 'passenger: aisle runner');
  }

  /** The seat belt and no-smoking signs: over the curtain and on the service strip over your row. */
  buildSigns() {
    const cv = canvas(256, 64);
    if (!cv) return;
    this.signCanvas = cv.c;
    this.signG = cv.g;
    const tex = new THREE.CanvasTexture(cv.c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.signTex = tex;
    this.textures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
    this.disposables.push(mat);
    this.signMat = mat;
    const front = new THREE.PlaneGeometry(0.6, 0.15);
    const fm = new THREE.Mesh(front, mat);
    fm.position.set(this.cols.aisles[0] || 0, this.cab.ceilingY - 0.2, this.zf + 0.03);
    fm.name = 'passenger: bulkhead signs';
    fm.frustumCulled = false;
    this.root.add(fm);
    this.disposables.push(front);
    const psu = new THREE.PlaneGeometry(0.2, 0.05);
    const pm = new THREE.Mesh(psu, mat);
    const side = this.seatX < 0 ? -1 : 1;
    const cb = this.cab.wide && this.cols.aisles.length === 2 && !this.windowSide && Math.abs(this.seatX) < this.centerBin().x + 0.3;
    const y = (cb ? this.centerBin().low : this.binLow) - 0.016;
    const x = cb ? this.seatX : side * (this.binIn + 0.18);
    pm.position.set(x, y, this.seatZ - 0.42);
    pm.rotation.x = -Math.PI / 2;
    pm.name = 'passenger: row signs';
    pm.frustumCulled = false;
    this.root.add(pm);
    this.disposables.push(psu);
  }

  /** Lit or dark: drawn only when one changes (never every frame, never a blink). */
  setSigns(belt, smoke) {
    if (this.signs.belt === !!belt && this.signs.smoke === !!smoke) return false;
    this.signs = { belt: !!belt, smoke: !!smoke };
    if (this.signG) {
      drawSigns(this.signG, this.signCanvas.width, this.signCanvas.height, this.signs.belt, this.signs.smoke);
      this.signTex.needsUpdate = true;
    }
    return true;
  }

  /** EXIT over the aisles at both ends and at the over-wing exits. Steady. */
  buildExitSigns() {
    const cv = canvas(128, 48);
    if (!cv) return;
    const g = cv.g;
    g.fillStyle = '#1a1d22';
    g.fillRect(0, 0, 128, 48);
    g.fillStyle = '#ff4b3a';
    g.font = 'bold 34px "Titillium Web", Arial, sans-serif';
    if (typeof g.fillText === 'function') {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('EXIT', 64, 26);
    }
    const tex = new THREE.CanvasTexture(cv.c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
    this.disposables.push(mat);
    const geo = new THREE.PlaneGeometry(0.26, 0.1);
    const spots = [];
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const yHang = (this.cab.wide ? this.centerBin().top : this.binTop) - 0.05;
    for (const ax of aisles) {
      // On the bulkhead beside the curtain's sign panel, in front of the curtain rail.
      spots.push([ax + (ax <= 0 ? -0.5 : 0.5), this.cab.ceilingY - 0.2, this.zf + 0.04, 0]);
      spots.push([ax, yHang, (this.rearFront || this.zr - 0.6) - 0.05, Math.PI]);
    }
    const ow = (this.cab.exits || []).filter((d) => d.kind === 'overwing');
    if (ow.length) {
      const z = ow.reduce((s, d) => s + d.z, 0) / ow.length;
      for (const ax of aisles) {
        // Back to back: the one read from behind (facing +z, aft) on the aft side.
        spots.push([ax, yHang, z + 0.01, 0]);
        spots.push([ax, yHang, z - 0.01, Math.PI]);
      }
    }
    const im = this.instanced(geo, mat, spots.length, 'passenger: exit signs');
    spots.forEach((p, i) => {
      _q.setFromAxisAngle(_UP, p[3]);
      _m.compose(_v.set(p[0], p[1], p[2]), _q, _s.set(1, 1, 1));
      im.setMatrixAt(i, _m);
    });
    this.exitSigns = spots.length;
  }

  /**
   * Every seat: the rounded seat for the rows round you (NEAR_ROWS each way), plain boxes for the far rows
   * where a bevel is under a pixel — two instanced draws, re-dealt when you walk the aisle (setFocus).
   */
  buildSeats() {
    const cols = this.cols;
    const n = this.rows * cols.seats.length;
    const mat = cabinLit({ vertex: true });
    mat.customProgramCacheKey = () => 'passenger-cabin-seat';
    this.disposables.push(mat);
    const near = seatGeometry(this.fabric, this.low);
    const far = this.low ? null : seatGeometry(this.fabric, true);
    this.seatTris = (near.attributes.position.count) / 3;
    this.seatNear = this.instanced(near, mat, n, 'passenger: seats');
    this.seatFar = far ? this.instanced(far, mat, n, 'passenger: seats (far rows)') : null;
    const sx = cols.seatW / 0.5;
    this.seatData = [];
    for (let r = 0; r < this.rows; r++) {
      if (!this.rowOk(r)) continue;
      for (const st of cols.seats) {
        const m = new THREE.Matrix4().makeScale(sx, 1, 1).setPosition(st.x, this.y0, this.zOf(r));
        const v = 0.92 + this.rnd() * 0.12;
        this.seatData.push({ r, m, c: new THREE.Color(v, v, v) });
      }
    }
    this.seats = this.seatNear;
  }

  /** Everybody aboard in their seats, your seat left empty: near and far, five meshes each (clothes, legs, skin, two hair styles). */
  buildPeople() {
    const cols = this.cols;
    const ncol = cols.seats.length;
    const cabLike = { ...this.cab, rows: this.rows, abreast: ncol };
    this.taken = seatOrder(cabLike, this.booked, Math.floor(this.rnd() * 1e6)).filter((q) => q !== this.seatIndex && this.rowOk(Math.floor(q / ncol)));
    const n = this.taken.length;
    const mat = cabinLit({ vertex: true });
    mat.customProgramCacheKey = () => 'passenger-cabin-people';
    this.disposables.push(mat);
    const mk = (G, tag) => ({
      clothes: this.instanced(G.clothes, mat, n, `passenger: people${tag} (clothes)`),
      legs: this.instanced(G.legs, mat, n, `passenger: people${tag} (legs)`),
      skin: this.instanced(G.skin, mat, n, `passenger: people${tag} (skin)`),
      hairA: this.instanced(G.hairA, mat, n, `passenger: people${tag} (short hair)`),
      hairB: this.instanced(G.hairB, mat, n, `passenger: people${tag} (long hair)`),
    });
    this.peopleNear = mk(seatedPersonGeometry(this.low), '');
    this.peopleFar = this.low ? null : mk(seatedPersonGeometry(true), ' far');
    this.people = this.peopleNear;
    const sx = cols.seatW / 0.5;
    this.personData = this.taken.map((seat) => {
      const r = Math.floor(seat / ncol);
      const st = cols.seats[seat % ncol];
      const sc = 0.93 + this.rnd() * 0.12;
      _q.setFromAxisAngle(_UP, (this.rnd() - 0.5) * 0.12);
      const m = new THREE.Matrix4().compose(_v.set(st.x, this.y0, this.zOf(r)), _q, _s.set(sc * Math.min(1, sx), sc, sc));
      const hair = HAIR[Math.floor(this.rnd() * HAIR.length)];
      return {
        r,
        m,
        long: this.rnd() < 0.42,
        clothes: new THREE.Color(CLOTHES[Math.floor(this.rnd() * CLOTHES.length)]),
        legs: new THREE.Color(TROUSERS[Math.floor(this.rnd() * TROUSERS.length)]),
        skin: new THREE.Color(SKIN[Math.floor(this.rnd() * SKIN.length)]),
        hair: new THREE.Color(hair),
      };
    });
    this.aboard = n;
    this.shown = n;
    this.focusRow = -999;
    this.setFocus(this.seatZ, true);
  }

  /**
   * Deal the seats and the people between the near (rounded) and far (plain) meshes round the row at `z`;
   * only when that row moves, or the boarding count changes.
   */
  setFocus(z, force = false) {
    const fr = Math.round((z - this.zf - 0.6) / this.cab.pitch - 0.5);
    if (!force && Math.abs(fr - this.focusRow) < 3) return false;
    this.focusRow = fr;
    const near = (r) => this.low || Math.abs(r - fr) <= NEAR_ROWS;
    // Seats.
    let a = 0;
    let b = 0;
    for (const d of this.seatData) {
      const into = near(d.r) || !this.seatFar ? this.seatNear : this.seatFar;
      const i = into === this.seatNear ? a++ : b++;
      into.setMatrixAt(i, d.m);
      into.setColorAt(i, d.c);
    }
    this.seatNear.count = a;
    if (this.seatFar) this.seatFar.count = b;
    for (const im of [this.seatNear, this.seatFar]) {
      if (!im) continue;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.dealPeople();
    return true;
  }

  dealPeople() {
    const N = this.peopleNear;
    const F = this.peopleFar;
    let a = 0;
    let b = 0;
    for (let k = 0; k < this.personData.length && k < this.shown; k++) {
      const d = this.personData[k];
      const into = near(this, d.r) || !F ? N : F;
      const i = into === N ? a++ : b++;
      into.clothes.setMatrixAt(i, d.m);
      into.legs.setMatrixAt(i, d.m);
      into.skin.setMatrixAt(i, d.m);
      into.hairA.setMatrixAt(i, d.long ? ZERO : d.m);
      into.hairB.setMatrixAt(i, d.long ? d.m : ZERO);
      into.clothes.setColorAt(i, d.clothes);
      into.legs.setColorAt(i, d.legs);
      into.skin.setColorAt(i, d.skin);
      into.hairA.setColorAt(i, d.hair);
      into.hairB.setColorAt(i, d.hair);
    }
    for (const [set, c] of [[N, a], [F, b]]) {
      if (!set) continue;
      for (const im of Object.values(set)) {
        im.count = c;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
  }

  /** The seat-back screen in front of you: the flight's map. */
  buildScreen() {
    const cv = canvas(170, 105);
    if (!cv) return;
    this.mapCanvas = cv.c;
    this.mapG = cv.g;
    const tex = new THREE.CanvasTexture(cv.c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mapTex = tex;
    this.textures.push(tex);
    const mm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    // Exactly the seat ahead's screen (0.17 by 0.105), on its glass: nothing of it stands off the seat back.
    const mg = new THREE.PlaneGeometry(0.17, 0.105);
    const mesh = new THREE.Mesh(mg, mm);
    // On the seat ahead's screen, leaning with its back (seat.js numbers).
    const T = SEAT.tilt;
    const zs = SEAT.backZ + 0.0845;
    const py = SEAT.pivot.py;
    const pz = SEAT.pivot.pz;
    const y = 0.99;
    const ly = (y - py) * Math.cos(T) - (zs - pz) * Math.sin(T) + py;
    const lz = (y - py) * Math.sin(T) + (zs - pz) * Math.cos(T) + pz;
    if (this.row > 0) {
      mesh.position.set(this.seatX, this.y0 + ly, this.zOf(this.row - 1) + lz);
      mesh.rotation.x = T;
    } else mesh.position.set(this.seatX, this.y0 + 1.0, this.zf + 0.06);
    mesh.name = 'passenger: your screen';
    this.screenMesh = mesh;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this.disposables.push(mg, mm);
    this.drawMap(0, '', '');
  }

  /** The seat-back map: from, to, a line and the aeroplane `f` (0..1) along it. Drawn when it moves a pixel. */
  drawMap(f, from, to, words = '') {
    const g = this.mapG;
    if (!g) return;
    const px = Math.round(Math.max(0, Math.min(1, f)) * 100);
    const key = `${px}|${from}|${to}|${words}`;
    if (key === this.mapKey) return;
    this.mapKey = key;
    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;
    g.fillStyle = '#0d2a46';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d4d3a';
    g.beginPath();
    if (typeof g.ellipse === 'function') {
      g.ellipse(26, 62, 20, 14, 0, 0, Math.PI * 2);
      g.ellipse(134, 46, 18, 13, 0, 0, Math.PI * 2);
    }
    g.fill();
    g.strokeStyle = '#8fdcff';
    g.lineWidth = 2;
    if (g.setLineDash) g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(26, 62);
    g.quadraticCurveTo(80, 18, 134, 46);
    g.stroke();
    if (g.setLineDash) g.setLineDash([]);
    const t = px / 100;
    const x = (1 - t) * (1 - t) * 26 + 2 * (1 - t) * t * 80 + t * t * 134;
    const y = (1 - t) * (1 - t) * 62 + 2 * (1 - t) * t * 18 + t * t * 46;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x, y, 3.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#eaf1fb';
    g.font = 'bold 13px "Titillium Web", Arial, sans-serif';
    if (typeof g.fillText === 'function') {
      g.fillText(from || '', 8, 92);
      g.fillText(to || '', w - 40, 80);
      // The status in the screen's own top bar, edge to edge: part of the display, not a label.
      g.fillStyle = '#081a2c';
      g.fillRect(0, 0, w, 20);
      g.font = 'bold 11px "Titillium Web", Arial, sans-serif';
      g.fillStyle = '#bfe6ff';
      g.fillText(words ? `FLIGHT MAP · ${words}` : 'FLIGHT MAP', 6, 14);
    }
    // A thin bezel, so the picture sits in the screen's frame.
    g.strokeStyle = '#05080c';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
    this.mapTex.needsUpdate = true;
  }

  /** The cabin crew (two, navy) and the boarding line's walkers (six), standing figures. */
  buildCrew() {
    const G = standingPersonGeometry(this.low);
    const mat = cabinLit({ vertex: true });
    mat.customProgramCacheKey = () => 'passenger-cabin-people';
    this.disposables.push(mat);
    const n = 8;
    this.standing = {
      clothes: this.instanced(G.clothes, mat, n, 'passenger: crew and walkers (clothes)'),
      skin: this.instanced(G.skin, mat, n, 'passenger: crew and walkers (skin)'),
      hair: this.instanced(G.hair, mat, n, 'passenger: crew and walkers (hair)'),
    };
    const S = this.standing;
    for (let j = 0; j < n; j++) {
      S.clothes.setColorAt(j, _c.setHex(j < 2 ? 0x1f2f52 : CLOTHES[(j * 5 + 3) % CLOTHES.length]));
      S.skin.setColorAt(j, _c.setHex(SKIN[(j * 3 + 1) % SKIN.length]));
      S.hair.setColorAt(j, _c.setHex(HAIR[(j * 7 + 2) % HAIR.length]));
      for (const im of Object.values(S)) im.setMatrixAt(j, ZERO);
    }
    for (const im of Object.values(S)) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.crew = S.clothes;
    this.crewT = 0;
    this.boardF = null;
    this.poseCrew(0, false);
  }

  putStanding(j, x, z, yaw, step) {
    const S = this.standing;
    _v.set(x, this.y0 + 0.015 * Math.abs(Math.sin(step)), z);
    _q.setFromAxisAngle(_UP, yaw);
    _m.compose(_v, _q, _s.set(1, 1, 1));
    for (const im of Object.values(S)) im.setMatrixAt(j, _m);
  }

  hideStanding(j) {
    for (const im of Object.values(this.standing)) im.setMatrixAt(j, ZERO);
  }

  /** The crew this frame: `walking` (the cruise's service) sends the second up and down the aisle. And the boarding line. */
  poseCrew(dt, walking) {
    if (!this.standing) return;
    this.crewT += dt;
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const ax = aisles[0];
    const zGal = (this.rearFront || this.zr - 0.6) - 0.35;
    this.putStanding(0, ax + 0.12, zGal, Math.PI * 0.9, 0);
    if (walking) {
      const len = Math.max(2, zGal - (this.zf + 1.0));
      const per = (len * 2) / 0.6;
      const u = (this.crewT % per) / per;
      const along = u < 0.5 ? u * 2 : 2 - u * 2;
      const z = zGal - along * len;
      this.putStanding(1, (aisles[1] != null ? aisles[1] : ax) + 0.02, z, u < 0.5 ? 0 : Math.PI, z * 4.4);
    } else this.putStanding(1, ax - 0.16, this.zf + 0.55, Math.PI, 0);
    // Boarding: the next few to sit, walking back from the front door to their rows.
    const f = this.boardF;
    const ncol = this.cols.seats.length;
    for (let j = 0; j < 6; j++) {
      const idx = f == null ? -1 : Math.floor(f * this.taken.length) + j;
      if (f == null || f >= 1 || idx >= this.taken.length) {
        this.hideStanding(2 + j);
        continue;
      }
      const frac = f * this.taken.length - Math.floor(f * this.taken.length);
      const p = Math.max(0, Math.min(1, 1 - (j + 1 - frac) / 6));
      const seat = this.taken[idx];
      const r = Math.floor(seat / ncol);
      const sx = this.cols.seats[seat % ncol].x;
      const a = aisles.reduce((b, q) => (Math.abs(q - sx) < Math.abs(b - sx) ? q : b), aisles[0]);
      const zr = this.zOf(r);
      const z = this.zf + 0.4 + p * (zr - this.zf - 0.4);
      // Never through you: anyone reaching your row while you stand in the aisle waits a step ahead.
      this.putStanding(2 + j, a + (j % 2 ? 0.04 : -0.04), z, Math.PI, z * 4.4);
    }
    for (const im of Object.values(this.standing)) im.instanceMatrix.needsUpdate = true;
  }

  /** Boarding: `f` of the booked in their seats, the next few walking down the aisle. null: everybody seated. */
  setBoarding(f) {
    const n = this.taken.length;
    const k = f == null ? n : Math.max(0, Math.min(n, Math.floor(Math.max(0, Math.min(1, f)) * n)));
    if (k !== this.shown) {
      this.shown = k;
      this.dealPeople();
    }
    this.boardF = f == null ? null : Math.max(0, Math.min(1, f));
  }

  /** Night: the cabin lights down, the coves and reading lights warmer against it. */
  setNight(on) {
    on = !!on;
    if (this.night === on) return false;
    this.night = on;
    const k = on ? 0.2 : 0.52;
    const warm = new THREE.Color(1, 0.93, 0.82).multiplyScalar(k);
    for (const m of this.disposables) if (m && m.isMeshLambertMaterial) m.emissive.copy(warm);
    if (this.glowMat) this.glowMat.color.setScalar(on ? 0.85 : 1);
    return true;
  }

  /** Your seat's eye (cabin coordinates): sitting up, a hand in from the window, clear of the seat in front. */
  seatEye(out = new THREE.Vector3()) {
    return out.set(this.seatX - this.windowSide * 0.06, this.y0 + 1.18, this.seatZ + 0.03);
  }

  /** Standing in the aisle at `z`. */
  aisleEye(z, out = new THREE.Vector3()) {
    return out.set(this.aisleX, this.y0 + 1.62, this.clampAisle(z));
  }

  clampAisle(z) {
    return Math.max(this.zf + 0.55, Math.min((this.rearFront || this.zr - 0.6) - 0.35, z));
  }

  /** For the tests and the console. */
  stats() {
    let draws = 0;
    let tris = 0;
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      draws++;
      const g = o.geometry;
      const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
      tris += o.isInstancedMesh ? t * o.count : t;
    });
    return {
      family: this.family,
      low: this.low,
      rows: this.rows,
      abreast: this.abreast,
      seats: this.rows * this.abreast,
      aisles: this.cols.aisles.length,
      booked: this.booked,
      seated: this.shown,
      aboard: this.taken.length,
      mySeatEmpty: !this.taken.includes(this.seatIndex),
      nearSeats: this.seatNear.count,
      row: this.row,
      col: this.col,
      kind: this.kind,
      galley: true,
      windows: this.panes ? this.panes.count : 0,
      shadesDown: this.shades.filter((d) => d > 0).length,
      exitSigns: this.exitSigns || 0,
      signs: { ...this.signs },
      crew: 2,
      night: this.night,
      seatTris: this.seatTris,
      draws,
      tris: Math.round(tris),
    };
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    for (const d of this.disposables) if (d && d.dispose) d.dispose();
    for (const t of this.textures) t.dispose();
    for (const m of this.meshes) if (m.isInstancedMesh) m.dispose();
  }
}
