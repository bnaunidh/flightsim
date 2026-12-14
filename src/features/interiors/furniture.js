/**
 * The FURNITURE of the 747's and the A380's interiors, drawn from the plan's
 * pieces (./plan.js: every footprint, every solid and every aisle is the
 * plan's and is not changed here — this is how each piece LOOKS).
 *
 * The first build drew each piece as a few flat boxes. This draws them as a
 * cabin is made (the polish pass, 2026-12-11):
 *
 *   FIRST      a suite: walls with rounded corners in walnut below a brass
 *              line and cream above, a sliding door half open on its track,
 *              a wide leather armchair with rounded cushions, an ottoman, a
 *              big screen in its bezel, a side console with a marble top and
 *              a lamp, and a closet at its front end.
 *   THE BAR    a bowed walnut counter with a marble top and a light under
 *              its edge; behind it a back-lit panel with bottles and glasses
 *              on glass shelves; an ice bucket and a tray on the counter.
 *   BUSINESS   a pod: a cocoon shell with a rounded corner and a privacy
 *              wing, the seat set at an angle (herringbone) where the pod is
 *              wide enough and staggered where it is not, a console with a
 *              storage nook, a reading light on a short arm, the footwell
 *              and the screen over it. Its tones are quiet ones (POD): the
 *              walking-flicker pass of 2026-12-11.
 *   GALLEYS    brushed steel: carts with handles, latches and vents in their
 *              bays, a worktop with a lip under a light, ovens with windows,
 *              coffee makers, drawers and latched cupboards.
 *   LAVATORIES a bifold door with a kick plate, a vent and a VACANT /
 *              OCCUPIED plate (steady: a sign, not a lamp).
 *   STAIRS     carpeted treads with a metal nosing and a steady light under
 *              each; a round handrail on brackets each side; a lit stringer
 *              up each wall; round the well upstairs a balustrade (posts,
 *              frosted panels, a walnut top rail) in place of a blank wall.
 *   THE SHELL  what the generic cabin's shell has not: a wash light under the
 *              bins, seams between the wall panels and across the ceiling,
 *              and a light panel over each aisle.
 *
 * MERGED PER MATERIAL (./materials.js): every piece adds to the same six
 * channels (plain, panel, wood, leather, metal, stone) and to the lights, so
 * the whole interior's furniture is seven draws however much of it there is.
 * LOW quality draws the plain boxes of the first build into the same
 * channels: the same layout, untextured, far fewer triangles.
 *
 * STEADY: every light here is built once and never changes (Reduce flashing).
 * Nothing stands outside its piece's footprint in the plan by more than a
 * handle's depth: the walker's clearance (and the tests' rays) are the plan's.
 */
import * as THREE from '../../vendor/three.module.js';
import { seatGeometry, seatedPersonGeometry, SEAT } from '../passenger/cabin.js';
import { Parts, arc } from './materials.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n3 = new THREE.Matrix3();
const _c = new THREE.Color();
const _Y = new THREE.Vector3(0, 1, 0);

/** The colours of the furniture. */
export const COL = {
  wall: 0xe6e1d7, panel: 0xf0ece4, trim: 0xbab4a8, shell: 0xc9c5bc, shellDark: 0x6f7780, suite: 0xe4dccb, suiteDark: 0xb3a68c, metal: 0x8f969d, steel: 0xb9bfc5,
  dark: 0x3f454c, black: 0x1a2027, wood: 0x7c5637, woodDark: 0x553a26, woodLight: 0x9a7350, stone: 0x30343b, leather: 0xd3b78f, leatherDark: 0xb99a72, navy: 0x25395c, navyLight: 0x30497a,
  carpet: 0x30343c, tread: 0x3a3f49, screen: 0x16263c, brass: 0xb89a5a, glass: 0xcfdde8, frost: 0xdde3e6, cap: 0xa9a69d, warm: 0xffe2b0, warmWhite: 0xfff1d6, amber: 0xa87a48,
};
/**
 * A business pod's quiet tones (2026-12-11). There are dozens of pods and you walk past every one: each thin line of
 * contrast on a pod — a dark rim on its shell, a pale strip over a dark lining, a white pillow on a navy seat, a
 * steel stalk a finger thick — is a small hard edge going by at every pod, and the flash gate's probe counted
 * them (walking aft through the 747's business cabin: 14.5% of the screen against 5.1% for the plain first build).
 * Taken one at a time, each of these was two to five points of it. So: the rim is a shade under the shell and no
 * more, the lining is a lighter slate with piping of its own tone, the pillow is a soft grey linen, and the reading
 * light is a short arm of the shell's own colour. (The chair's own shell stays the darker grey it was: lighter, it
 * measured worse — it is seen against the navy leather.)
 */
export const POD = Object.freeze({ cap: 0xbdb9b0, lining: 0x98a0ad, piping: 0xa4abb6, pillow: 0xb7bcc7 });

const SKIN = [0xf2d3bd, 0xe8c09c, 0xd6a47b, 0xb57c52, 0x8d5a38, 0x6a4129, 0xc99470];
const HAIR = [0x1f1a17, 0x2d221b, 0x4a3324, 0x6b4a2e, 0x8f6a43, 0xb89160, 0x9a9a98, 0x7a3a22];
const CLOTHES = [0x2f4f7a, 0x8e3b2f, 0x3d6b49, 0x5e4a86, 0x4a5563, 0xd9d4ca, 0x7a3550, 0x2f7a7a, 0x575757, 0x1f2a3a, 0xa05c3b];
const TROUSERS = [0x2a3446, 0x1c1c1f, 0x46566e, 0x7d6e55, 0x3b3b3e];
const BOTTLES = [0x3f5c45, 0x6e4a2a, 0x7a5c28, 0x3f4a66, 0x6a2f35, 0x777262, 0x4d4456, 0x35503c];

/** A geometry with its own vertex colours (a seat, a person's part) added to `M` by matrix `m`, tinted. Disposes it. */
export function mergeGeo(M, geo, m, tint = 0xffffff) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const C = g.attributes.color;
  _n3.getNormalMatrix(m);
  _c.set(tint);
  for (let i = 0; i < P.count; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(m);
    M.p.push(_v.x, _v.y, _v.z);
    _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize();
    M.n.push(_v.x, _v.y, _v.z);
    if (C) M.c.push(C.getX(i) * _c.r, C.getY(i) * _c.g, C.getZ(i) * _c.b);
    else M.c.push(_c.r, _c.g, _c.b);
  }
  if (g !== geo) g.dispose();
  geo.dispose();
}

/** The screens' and signs' one canvas: where each picture is (pixels of a 512 square). */
export const ATLAS = {
  card: [0, 0, 512, 288], wc: [0, 300, 120, 120], crew: [130, 300, 256, 60], deck: [130, 372, 256, 60], exit: [392, 300, 120, 48],
  vacant: [392, 356, 120, 40], occupied: [392, 404, 120, 40],
};

/** Draws one deck's pieces into `P` (the channels and the lights) and `L` (the textured quads' list). */
export class Fitter {
  constructor(P, L, rnd, low) {
    this.P = P;
    this.M = P.plain;
    this.G = P.glow;
    this.L = L;
    this.rnd = rnd;
    this.low = low;
    this.people = 0;
    /** What was made, counted (the tests): every one of these is a real part, not a number. */
    this.made = { slidingDoors: 0, lamps: 0, closets: 0, armchairs: 0, angledPods: 0, staggeredPods: 0, nooks: 0, readingLights: 0, bottles: 0, glasses: 0, carts: 0, ovens: 0, coffeeMakers: 0, plates: 0, racks: 0, handrails: 0, treadLights: 0, balusters: 0, washLights: 0, ceilingPanels: 0, seams: 0, sofaCushions: 0, newels: 0 };
  }

  /** A textured quad (a cell of the atlas) centred at (x, y, z), `w` by `h`, facing `face` ('z+' | 'z-' | 'x+' | 'x-'). */
  label(cell, x, y, z, w, h, face) {
    this.L.push({ cell, x, y, z, w, h, face });
  }

  /** Somebody sitting (seat-local, SEAT's numbers) into the Chan `M` by matrix `m`. */
  person(M, m, full = false) {
    const r = this.rnd;
    const G = seatedPersonGeometry(!full);
    const long = r() < 0.42;
    const hair = HAIR[Math.floor(r() * HAIR.length)];
    mergeGeo(M, G.clothes, m, CLOTHES[Math.floor(r() * CLOTHES.length)]);
    mergeGeo(M, G.legs, m, TROUSERS[Math.floor(r() * TROUSERS.length)]);
    mergeGeo(M, G.skin, m, SKIN[Math.floor(r() * SKIN.length)]);
    mergeGeo(M, long ? G.hairB : G.hairA, m, hair);
    (long ? G.hairA : G.hairB).dispose();
    this.people++;
  }

  /** A seat (the cabin's own, plain) `sx` times as wide at (x, y0, z), facing forward; somebody in it some of the time. (Low quality.) */
  seat(x, y0, z, sx, fabric, occupied) {
    _m.makeScale(sx, 1, 1).setPosition(x, y0, z);
    mergeGeo(this.M, seatGeometry(fabric, true), _m);
    if (!occupied || this.low) return;
    const sc = 0.95 + this.rnd() * 0.1;
    _m.makeScale(sc, sc, sc).setPosition(x, y0, z);
    this.person(this.M, _m);
  }

  /**
   * A wide armchair with rounded cushions at (x, y0, z), `w` wide over its
   * arms, turned `ry` about the vertical (0: facing forward): a plinth, the
   * cushion, the leaning back in its shell, a headrest pillow, two padded
   * arms. Built to the airliner seat's own numbers (SEAT), so somebody sits
   * in it as they do in any seat. `o`: { leather, pillow, shell, k, occupied, full }.
   */
  armchair(x, y0, z, w, ry, o) {
    const T = new Parts();
    const k = o.k || 1;
    const tilt = { ...SEAT.pivot, rx: SEAT.tilt };
    const aw = Math.max(0.07, Math.min(0.19, (w - 0.46) / 2));
    const full = 0.46 + aw * 2;
    T.panel.box(full - 0.03, 0.27, 0.54, 0, 0.175, 0.0, o.shell);
    T.leather.box(0.46, 0.14, 0.52, 0, 0.415, -0.01, o.leather, 0.05, k);
    T.leather.box(0.46, 0.68, 0.11, 0, 0.83, SEAT.backZ, o.leather, 0.045, k, tilt);
    T.leather.box(0.34, 0.19, 0.085, 0, 1.17, SEAT.backZ - 0.03, o.pillow, 0.04, k, tilt);
    // (The arms and the shell are rounded in a suite; a pod's, of which there are dozens, are plain.)
    T.panel.box(full, 0.9, 0.045, 0, 0.7, SEAT.backZ + 0.085, o.shell, 0.02, k > 1 ? 1 : 0, tilt);
    for (const s of [-1, 1]) {
      T.panel.box(aw, 0.3, 0.5, s * (0.23 + aw / 2), 0.45, 0.0, o.shell);
      T.leather.box(aw + 0.01, 0.09, 0.5, s * (0.23 + aw / 2), 0.638, 0.0, o.leather, 0.035, k > 1 ? k : 0);
    }
    if (o.occupied) {
      const sc = 0.95 + this.rnd() * 0.1;
      _m.makeScale(sc, sc, sc);
      this.person(T.plain, _m, !!o.full);
    } else if (o.cushion) {
      // An empty seat: a small pillow left on it.
      T.leather.rboxY(0.3, 0.09, 0.26, 0.02, 0.53, 0.02, 0xf4f1ea, 0.04, 1, 0.2, 0.12);
    }
    _q.setFromAxisAngle(_Y, ry || 0);
    _m.compose(_v.set(x, y0, z), _q, _s.set(1, 1, 1));
    this.P.merge(T, _m);
    this.made.armchairs++;
  }

  /** A first-class suite: `p` its footprint, the aisle on its `open` side. */
  suite(p, d) {
    const P = this.P;
    const y0 = d.y;
    const w = p.x1 - p.x0;
    const L = p.z1 - p.z0;
    const dir = -p.open;
    const ax = p.open < 0 ? p.x0 : p.x1;
    const X = (u) => ax + dir * u;
    const H = 1.38;
    const t = 0.05;
    const z0 = p.z0;
    const z1 = p.z1;
    const centre = Math.abs((p.x0 + p.x1) / 2) < 1.1;
    const cw = centre ? 0.2 : Math.min(0.34, w * 0.21);
    const cu = centre ? w - t - cw / 2 : w - cw / 2;
    const us = (t + (cu - cw / 2)) / 2;
    const room = cu - cw / 2 - t;
    const occupied = this.rnd() < 0.6;
    const scw = Math.min(0.7, room - 0.1);
    if (this.low) {
      const box = (ch, bw, bh, bd, u, y, z, col) => P[ch].box(bw, bh, bd, X(u), y0 + y, z, col);
      box('panel', w, H, t, w / 2, H / 2, z0 + t / 2, COL.suite);
      box('panel', w, H, t, w / 2, H / 2, z1 - t / 2, COL.suite);
      box('panel', t, H, 0.4, t / 2, H / 2, z0 + 0.2, COL.suite);
      box('panel', t, H, L - 1.1, t / 2, H / 2, z0 + 1.1 + (L - 1.1) / 2, COL.suite);
      if (centre) box('panel', t, H, L, w - t / 2, H / 2, (z0 + z1) / 2, COL.suite);
      box('wood', cw, 0.6, L - 2 * t - 0.06, cu, 0.3, (z0 + z1) / 2, COL.wood);
      box('stone', cw + 0.02, 0.03, L - 2 * t - 0.04, cu, 0.615, (z0 + z1) / 2, COL.stone);
      this.seat(X(us), y0, z1 - 0.55, Math.min(1.45, (room - 0.1) / 0.5), COL.leather, occupied);
      box('leather', Math.min(0.55, room * 0.6), 0.38, 0.36, us, 0.19, z0 + t + 0.2, COL.leather);
      box('plain', scw + 0.05, scw * 0.5625 + 0.05, 0.02, us, 1.0, z0 + t + 0.01, COL.black);
      this.label('card', X(us), y0 + 1.0, z0 + t + 0.022, scw, scw * 0.5625, 'z+');
      return;
    }
    // The walls: walnut to a brass line, cream above it, a walnut cap; the two corners on the aisle rounded.
    const R = 0.16;
    const h = t / 2;
    const far = centre ? w - h : w;
    const pt = (u, z) => [X(u), z];
    const front = [pt(far, z0 + h), pt(R + h, z0 + h), ...arc(R + h, z0 + h + R, R, -Math.PI / 2, -Math.PI, 4).slice(1).map(([u, z]) => pt(u, z)), pt(h, z0 + 0.4)];
    const rear = [pt(h, z0 + 1.1), ...arc(R + h, z1 - h - R, R, Math.PI, Math.PI / 2, 4).map(([u, z]) => pt(u, z)), pt(far, z1 - h)];
    const walls = [front, rear];
    if (centre) walls.push([pt(w - h, z0 + h), pt(w - h, z1 - h)]);
    const yb = 0.84;
    for (const path of walls) {
      P.wood.ribbon(path, y0, y0 + yb, t, COL.wood);
      P.plain.ribbon(path, y0 + yb, y0 + yb + 0.014, t + 0.006, COL.brass);
      P.panel.ribbon(path, y0 + yb + 0.014, y0 + H, t, COL.suite);
      P.wood.ribbon(path, y0 + H, y0 + H + 0.024, t + 0.024, COL.woodDark);
    }
    // The sliding door, half open, on its track inside the wall.
    const du = t + 0.022;
    P.wood.box(0.026, yb - 0.04, 0.38, X(du), y0 + 0.02 + (yb - 0.04) / 2, z0 + 0.57, COL.wood);
    P.panel.box(0.026, H - yb - 0.06, 0.38, X(du), y0 + yb + (H - yb - 0.06) / 2, z0 + 0.57, COL.suite);
    P.plain.box(0.03, 0.014, 0.38, X(du), y0 + yb - 0.013, z0 + 0.57, COL.brass);
    P.plain.box(0.008, 0.16, 0.035, X(du - 0.015), y0 + 1.02, z0 + 0.72, COL.dark);
    P.metal.box(0.016, 0.02, 1.16, X(du), y0 + H - 0.02, z0 + 0.96, COL.metal);
    this.made.slidingDoors++;
    // A soft line of light under the cap, inside the aisle wall.
    this.G.box(0.008, 0.012, L - 1.5, X(t + 0.006), y0 + H - 0.05, z0 + 1.2 + (L - 1.5) / 2, COL.warm);
    // The console down the far side: walnut under a marble top; the closet at its front end; a lamp.
    const cl = L - 2 * t - 0.04;
    P.wood.box(cw, 0.6, cl, X(cu), y0 + 0.3, (z0 + z1) / 2, COL.wood);
    P.stone.box(cw + 0.02, 0.03, cl, X(cu), y0 + 0.615, (z0 + z1) / 2, COL.stone);
    P.plain.box(cw + 0.004, 0.012, cl, X(cu), y0 + 0.59, (z0 + z1) / 2, COL.brass);
    const cz = z0 + t + 0.23;
    P.wood.box(cw, H - 0.66, 0.42, X(cu), y0 + 0.63 + (H - 0.66) / 2, cz, COL.woodLight);
    P.plain.box(0.006, H - 0.76, 0.006, X(cu - cw / 2 - 0.002), y0 + 0.68 + (H - 0.76) / 2, cz, COL.woodDark);
    P.metal.box(0.012, 0.14, 0.012, X(cu - cw / 2 - 0.008), y0 + 1.0, cz + 0.05, COL.steel);
    const lz = z1 - t - 0.62;
    P.metal.cyl(0.03, 0.036, 0.012, X(cu), y0 + 0.636, lz, COL.brass, 10);
    P.metal.cyl(0.007, 0.007, 0.13, X(cu), y0 + 0.7, lz, COL.brass, 6);
    this.G.cyl(0.034, 0.056, 0.085, X(cu), y0 + 0.8, lz, COL.warm, 12, true);
    this.made.lamps++;
    this.made.closets++;
    // The armchair, and the ottoman under the screen.
    this.armchair(X(us), y0, z1 - t - 0.53, Math.min(0.84, room - 0.08), 0, { leather: COL.leather, pillow: 0xf1ece0, shell: COL.suiteDark, k: 2, occupied, cushion: true, full: true });
    const ow = Math.min(0.56, room * 0.62);
    P.wood.box(ow - 0.04, 0.12, 0.32, X(us), y0 + 0.08, z0 + t + 0.21, COL.woodDark);
    P.leather.box(ow, 0.24, 0.36, X(us), y0 + 0.26, z0 + t + 0.21, COL.leather, 0.05, 2);
    // The screen on the wall ahead, in its bezel.
    P.plain.box(scw + 0.05, scw * 0.5625 + 0.05, 0.024, X(us), y0 + 1.0, z0 + t + 0.012, COL.black, 0.01, 1);
    this.label('card', X(us), y0 + 1.0, z0 + t + 0.027, scw, scw * 0.5625, 'z+');
  }

  /** A business pod: a lie-flat seat in its cocoon, a console with a storage nook, a reading light, the footwell and its screen. */
  pod(p, d) {
    const P = this.P;
    const y0 = d.y;
    const w = p.x1 - p.x0;
    const L = p.z1 - p.z0;
    const dir = -p.open;
    const ax = p.open < 0 ? p.x0 : p.x1;
    const H = 1.18;
    const z0 = p.z0;
    const z1 = p.z1;
    const centre = Math.abs((p.x0 + p.x1) / 2) < 1.1 && w < 1.1;
    const cw = centre ? 0.2 : Math.min(0.42, w * 0.28);
    const occupied = this.rnd() < 0.7;
    if (this.low) {
      const X = (u) => ax + dir * u;
      const box = (ch, bw, bh, bd, u, y, z, col) => P[ch].box(bw, bh, bd, X(u), y0 + y, z, col);
      const cu = centre ? w - 0.04 - cw / 2 : w - cw / 2;
      box('panel', w, H, 0.04, w / 2, H / 2, z1 - 0.02, COL.shell);
      box('panel', 0.04, 1.02, 0.72, 0.02, 0.51, z1 - 0.38, COL.shell);
      if (centre) box('panel', 0.04, H, L, w - 0.02, H / 2, (z0 + z1) / 2, COL.shell);
      box('panel', cw, 0.58, L - 0.08, cu, 0.29, (z0 + z1) / 2 - 0.02, COL.shellDark);
      const us = (0.04 + (cu - cw / 2)) / 2;
      this.seat(X(us), y0, z1 - 0.5, Math.min(1.2, (cu - cw / 2 - 0.04 - 0.06) / 0.5), COL.navy, occupied);
      const fw = Math.min(0.62, cu - cw / 2 - 0.08);
      box('panel', fw, 0.46, 0.26, us, 0.23, z0 + 0.13, COL.shellDark);
      box('plain', fw, 0.4, 0.03, us, 0.9, z0 + 0.015, COL.black);
      this.label('card', X(us), y0 + 0.9, z0 + 0.034, Math.min(0.42, fw - 0.08), Math.min(0.42, fw - 0.08) * 0.5625, 'z+');
      return;
    }
    // Staggered: every other pod between the aisles has its console on the aisle and its seat by the partition.
    const row = Math.round((z0 - d.zf) / 1.3);
    const flip = centre && row % 2 === 1;
    const X = (u) => ax + dir * (flip ? w - u : u);
    const far = centre ? w - 0.04 : w;
    const cu = far - cw / 2;
    const zone = far - cw - 0.04;
    const us = 0.04 + zone / 2;
    // How far the seat is turned towards its console: a herringbone where there is the width, a little where there is less, not at all between the aisles.
    const turn = zone >= 1.0 ? 0.4 : zone >= 0.74 ? 0.22 : 0;
    const wide = turn > 0;
    const pt = (u, z) => [X(u), z];
    const R = 0.14;
    // The cocoon: the back with a rounded corner at the seat's open side, running into the privacy wing.
    const back = [pt(far, z1 - 0.022), pt(0.022 + R, z1 - 0.022), ...arc(0.022 + R, z1 - 0.022 - R, R, Math.PI / 2, Math.PI, 4).slice(1).map(([u, z]) => pt(u, z))];
    P.panel.ribbon(back, y0, y0 + H, 0.044, COL.shell, { top: POD.cap });
    P.panel.ribbon([pt(0.022, z1 - 0.022 - R), pt(0.022, z1 - 0.78)], y0, y0 + 1.04, 0.044, COL.shell, { top: POD.cap });
    // Its lining: a padded slate fabric inside the shell, to shoulder height, under piping of its own tone (POD).
    const lin = [pt(far, z1 - 0.048), pt(0.022 + R, z1 - 0.048), ...arc(0.022 + R, z1 - 0.022 - R, R - 0.026, Math.PI / 2, Math.PI, 4).slice(1).map(([u, z]) => pt(u, z)), pt(0.048, z1 - 0.78)];
    P.leather.ribbon(lin, y0 + 0.05, y0 + 0.98, 0.008, POD.lining);
    P.leather.ribbon(lin, y0 + 0.98, y0 + 1.0, 0.012, POD.piping);
    if (centre) {
      // The partition down the middle (drawn by the pod it is the far side of).
      const xc = ax + dir * (w - 0.02);
      P.panel.box(0.04, H, L, xc, y0 + H / 2, (z0 + z1) / 2, COL.shell);
      P.panel.box(0.046, 0.016, L, xc, y0 + H + 0.008, (z0 + z1) / 2, POD.cap);
    }
    // The console: a dark body under a walnut top, running beside the seat; the storage nook on it at the back.
    const cl = flip ? 0.78 : L - 0.1;
    const czc = z1 - 0.04 - cl / 2;
    P.panel.box(cw, 0.56, cl, X(cu), y0 + 0.28, czc, 0x8d949b);
    P.wood.box(cw + 0.014, 0.026, cl + 0.01, X(cu), y0 + 0.573, czc, COL.woodLight);
    const nz = z1 - 0.044 - 0.15;
    P.panel.box(cw - 0.02, 0.3, 0.3, X(cu), y0 + 0.74, nz, COL.shell);
    P.plain.box(cw - 0.07, 0.22, 0.012, X(cu), y0 + 0.74, nz - 0.146, 0x6f7780);
    P.plain.box(cw - 0.07, 0.008, 0.016, X(cu), y0 + 0.72, nz - 0.15, COL.shellDark);
    // The reading light over the seat's shoulder: a short arm out of the nook, of the shell's own tone, the lamp under
    // its end. (It was a thin steel stalk standing over the shell's rim: a bright hairline against whatever was behind
    // it, at every pod.)
    const su = cu - cw / 2 + 0.02;
    P.panel.box(0.05, 0.05, 0.12, X(su - 0.03), y0 + 0.915, nz - 0.12, COL.shell);
    this.G.box(0.03, 0.012, 0.03, X(su - 0.03), y0 + 0.886, nz - 0.16, COL.warm);
    this.made.nooks++;
    this.made.readingLights++;
    if (wide) this.made.angledPods++;
    else if (flip) this.made.staggeredPods++;
    // The seat: at an angle towards the console (herringbone) where the pod is wide, straight where it is not.
    const sw = Math.min(turn && turn < 0.3 ? 0.58 : 0.66, zone - 0.04);
    const side = (flip ? -1 : 1) * dir;
    this.armchair(X(us) - (turn > 0.3 ? side * 0.05 : 0), y0, z1 - (turn > 0.3 ? 0.6 : wide ? 0.55 : 0.52), sw, -side * turn, { leather: COL.navy, pillow: POD.pillow, shell: 0x8d949c, k: 1, occupied });
    // The footwell under the screen of the pod ahead; its cushion; the screen on its housing.
    const fw = Math.min(0.62, zone - 0.06);
    const fu = turn > 0.3 ? us + 0.22 : wide ? us + 0.06 : us;
    P.panel.box(fw, 0.46, 0.26, X(fu), y0 + 0.23, z0 + 0.13, COL.shellDark);
    P.plain.box(fw - 0.08, 0.3, 0.012, X(fu), y0 + 0.24, z0 + 0.262, 0x4a5058);
    P.leather.box(fw - 0.12, 0.1, 0.2, X(fu), y0 + 0.2, z0 + 0.36, COL.navyLight);
    P.panel.box(0.1, 0.24, 0.05, X(fu), y0 + 0.57, z0 + 0.04, COL.shellDark);
    const sw2 = Math.min(0.46, fw - 0.06);
    P.plain.box(sw2 + 0.05, sw2 * 0.5625 + 0.05, 0.034, X(fu), y0 + 0.9, z0 + 0.03, COL.black);
    this.label('card', X(fu), y0 + 0.9, z0 + 0.05, sw2, sw2 * 0.5625, 'z+');
  }

  /** The bar: a bowed counter under a marble top, a back-lit panel of bottles and glasses behind it. */
  bar(p, d) {
    const P = this.P;
    const y0 = d.y;
    const cx = (p.x0 + p.x1) / 2;
    const w = p.x1 - p.x0;
    const dz = p.face === 'z+' ? 1 : -1;
    const zb = dz > 0 ? p.z0 : p.z1;
    const zf = dz > 0 ? p.z1 : p.z0;
    if (this.low) {
      P.wood.box(w, 1.02, 0.34, cx, y0 + 0.51, zf - dz * 0.17, COL.wood);
      P.stone.box(w + 0.02, 0.04, 0.42, cx, y0 + 1.04, zf - dz * 0.21, COL.stone);
      this.G.box(w - 0.1, 0.012, 0.02, cx, y0 + 1.0, zf + dz * 0.004, COL.warm);
      P.wood.box(w, 1.9, 0.05, cx, y0 + 0.95, zb + dz * 0.025, COL.woodDark);
      this.G.box(w - 0.2, 0.6, 0.01, cx, y0 + 1.48, zb + dz * 0.056, COL.amber);
      for (const sy of [1.2, 1.52]) P.plain.box(w - 0.12, 0.012, 0.13, cx, y0 + sy, zb + dz * 0.115, COL.glass);
      return;
    }
    // The counter's front: bowed out to the footprint's edge in the middle, its ends drawn back.
    const n = 12;
    const bow = 0.16;
    const front = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      front.push([cx - w / 2 + 0.02 + (w - 0.04) * u, zf - dz * (0.03 + bow * Math.pow(2 * u - 1, 2))]);
    }
    const inset = (k) => front.map(([x, z]) => [x, z - dz * k]);
    P.wood.ribbon(inset(0.02), y0 + 0.1, y0 + 1.02, 0.04, COL.wood);
    P.metal.ribbon(inset(0.05), y0, y0 + 0.1, 0.02, COL.dark);
    P.plain.ribbon(inset(0.0), y0 + 0.8, y0 + 0.815, 0.008, COL.brass);
    P.plain.ribbon(inset(0.0), y0 + 0.2, y0 + 0.215, 0.008, COL.brass);
    this.G.ribbon(inset(0.004), y0 + 0.972, y0 + 0.986, 0.006, COL.warm);
    // The marble top: a slab from the bowed front edge back to the counter's inner edge.
    const zi = zf - dz * 0.46;
    const edge = front.map(([x, z]) => [x, z + dz * 0.0]);
    P.stone.ribbon(edge, y0 + 1.02, y0 + 1.06, 0.03, COL.stone);
    const S = P.stone;
    const cc = new THREE.Color(COL.stone);
    for (let i = 0; i < n; i++) {
      const a = edge[i];
      const b = edge[i + 1];
      for (const q of [[a[0], a[1]], [b[0], b[1]], [b[0], zi], [a[0], a[1]], [b[0], zi], [a[0], zi]]) {
        S.p.push(q[0], y0 + 1.06, q[1]);
        S.n.push(0, 1, 0);
        S.c.push(cc.r, cc.g, cc.b);
      }
    }
    P.wood.box(w - 0.04, 1.0, 0.03, cx, y0 + 0.52, zi + dz * 0.015, COL.woodDark);
    // Behind it: a walnut back with a back-lit panel, two glass shelves, bottles and glasses.
    P.wood.box(w, 1.95, 0.05, cx, y0 + 0.975, zb + dz * 0.025, COL.woodDark);
    P.wood.box(w, 0.06, 0.2, cx, y0 + 1.92, zb + dz * 0.1, COL.wood);
    this.G.box(w - 0.16, 0.74, 0.008, cx, y0 + 1.5, zb + dz * 0.055, COL.amber);
    P.wood.box(w - 0.1, 0.9, 0.16, cx, y0 + 0.5, zb + dz * 0.13, COL.wood);
    P.stone.box(w - 0.08, 0.03, 0.18, cx, y0 + 0.965, zb + dz * 0.13, COL.stone);
    const rnd = this.rnd;
    // (Few, and close in tone to the panel behind them: a row of small bright-and-dark things is a row of flashes going
    // by as you walk past the bar — measured, the first cut's thirty bottles with white labels were a third of all the
    // flicker in first class.)
    for (const sy of [0.98, 1.34, 1.64]) {
      if (sy > 1) P.plain.box(w - 0.14, 0.012, 0.14, cx, y0 + sy, zb + dz * 0.125, 0xb9a98c);
      const m = Math.max(3, Math.round((w - 0.36) / 0.22));
      for (let i = 0; i < m; i++) {
        const x = cx - (w - 0.36) / 2 + ((i + 0.5) / m) * (w - 0.36);
        const z = zb + dz * (0.12 + (rnd() - 0.5) * 0.03);
        const yy = y0 + sy + 0.006;
        if (sy < 1 && i % 3 === 1) continue;
        if (sy < 1 ? i % 3 === 0 : i % 4 === 3) {
          // Glasses: a few tumblers together on the back counter, a pair here and there on the shelves.
          for (const e of sy < 1 ? [-0.05, 0, 0.05] : [-0.024, 0.024]) {
            P.plain.cyl(0.02, 0.016, 0.07, x + e, yy + 0.035, z, 0xa9a595, 7);
            this.made.glasses++;
          }
          continue;
        }
        const bh = 0.16 + rnd() * 0.07;
        const col = BOTTLES[Math.floor(rnd() * BOTTLES.length)];
        const br = 0.027 + rnd() * 0.007;
        P.plain.cyl(br, br, bh, x, yy + bh / 2, z, col, 8);
        P.plain.cyl(0.009, br * 0.8, 0.05, x, yy + bh + 0.025, z, col, 8, true);
        P.plain.cyl(0.011, 0.011, 0.035, x, yy + bh + 0.066, z, COL.brass, 6);
        this.made.bottles++;
      }
    }
    // On the counter: a tray of glasses, an ice bucket with a bottle in it, a bowl.
    const tx = cx + w * 0.2;
    const tz = zf - dz * 0.24;
    P.metal.box(0.32, 0.012, 0.2, tx, y0 + 1.066, tz, COL.steel, 0.006, 1);
    for (let i = 0; i < 3; i++) P.plain.cyl(0.024, 0.018, 0.085, tx - 0.09 + i * 0.09, y0 + 1.115, tz + (i % 2 ? 0.03 : -0.03), 0x9aa3a8, 8);
    P.metal.cyl(0.07, 0.058, 0.14, cx + w * 0.02, y0 + 1.13, tz, COL.steel, 12);
    P.plain.cyl(0.012, 0.022, 0.12, cx + w * 0.02 + 0.015, y0 + 1.23, tz, 0x2f5d3a, 7);
    P.plain.cyl(0.013, 0.013, 0.03, cx + w * 0.02 + 0.015, y0 + 1.3, tz, COL.brass, 6);
    P.wood.cyl(0.07, 0.04, 0.045, cx + w * 0.4, y0 + 1.083, tz - dz * 0.02, COL.woodLight, 10);
  }

  /** One face of a galley: carts in their bays, the worktop with its lip, ovens, coffee makers, drawers, cupboards, a light. `at(u, out)` gives (x, z) on the face. */
  galleyFace(u0, u1, y0, at, axis, h) {
    const P = this.P;
    const gw = u1 - u0;
    const n = Math.max(2, Math.round(gw / 0.32));
    // (Plain boxes: there are seventy carts in an A380, and a bevel on each is a third of the interior's triangles.)
    const b = (ch, w, hh, t, u, y, out, col) => {
      const q = at(u, out);
      if (axis === 'z') P[ch].box(w, hh, t, q[0], y0 + y, q[1], col);
      else P[ch].box(t, hh, w, q[0], y0 + y, q[1], col);
    };
    const g = (w, hh, t, u, y, out, col) => {
      const q = at(u, out);
      if (axis === 'z') this.G.box(w, hh, t, q[0], y0 + y, q[1], col);
      else this.G.box(t, hh, w, q[0], y0 + y, q[1], col);
    };
    const mid = (u0 + u1) / 2;
    if (this.low) {
      for (let i = 0; i < n; i++) {
        const u = u0 + ((i + 0.5) / n) * gw;
        const cw = gw / n - 0.03;
        b('metal', cw, 0.92, 0.03, u, 0.47, 0.015, 0xaab1b8);
        b('metal', cw - 0.03, 0.3, 0.02, u, 1.32, 0.012, 0x8e959c);
        b('plain', cw * 0.6, 0.16, 0.006, u, 1.32, 0.025, COL.black);
        b('metal', cw - 0.03, 0.28, 0.02, u, 1.72, 0.012, 0xb8bec4);
      }
      b('metal', gw, 0.04, 0.1, mid, 0.97, 0.05, COL.metal);
      g(gw * 0.8, 0.012, 0.03, mid, Math.min(1.93, h - 0.1), 0.03, COL.warmWhite);
      return;
    }
    const top = Math.min(h - 0.06, 2.0);
    // The recess over the worktop: a darker back, lit from under the cupboards.
    b('plain', gw, 0.56, 0.004, mid, 1.27, 0.003, 0x7b8188);
    for (let i = 0; i < n; i++) {
      const u = u0 + ((i + 0.5) / n) * gw;
      const cw = gw / n - 0.026;
      // The cart in its bay: its door, the handle across it, two latches, the vents and the kick strip.
      b('metal', cw, 0.86, 0.022, u, 0.5, 0.012, 0xb4bbc1);
      b('plain', cw * 0.78, 0.022, 0.022, u, 0.84, 0.036, COL.dark);
      for (const e of [-1, 1]) {
        b('plain', 0.016, 0.03, 0.03, u + e * cw * 0.39, 0.84, 0.03, COL.dark);
        b('plain', 0.03, 0.045, 0.012, u + e * (cw / 2 - 0.035), 0.9, 0.026, 0xb5121b);
      }
      for (let k = 0; k < 3; k++) b('plain', cw * 0.6, 0.008, 0.004, u, 0.16 + k * 0.03, 0.024, 0x4e545a);
      b('plain', cw * 0.34, 0.07, 0.004, u, 0.62, 0.024, 0xe9e5dc);
      b('plain', cw + 0.02, 0.05, 0.01, u, 0.035, 0.006, 0x33383e);
      this.made.carts++;
      if (i % 4 < 2) this.made.ovens++;
      else if (i % 4 === 2) this.made.coffeeMakers++;
      // Over the worktop, bay by bay: two ovens, a coffee maker, drawers.
      const kind = i % 4;
      if (kind < 2) {
        b('metal', cw - 0.02, 0.44, 0.03, u, 1.27, 0.018, 0xa3aab0);
        b('plain', cw * 0.64, 0.2, 0.006, u, 1.31, 0.035, 0x121820);
        b('plain', cw * 0.7, 0.018, 0.02, u, 1.445, 0.045, COL.dark);
        b('plain', cw * 0.7, 0.06, 0.006, u, 1.12, 0.035, 0x23282e);
        g(0.012, 0.012, 0.004, u - cw * 0.22, 1.12, 0.04, 0x58d68a);
        for (const e of [0.05, 0.2]) b('metal', 0.022, 0.022, 0.012, u + cw * e, 1.12, 0.042, COL.steel);
      } else if (kind === 2) {
        b('plain', cw * 0.78, 0.36, 0.05, u, 1.3, 0.028, 0x22272d);
        b('metal', cw * 0.5, 0.04, 0.03, u, 1.4, 0.06, COL.steel);
        const q = at(u, 0.05);
        P.plain.cyl(0.042, 0.046, 0.1, q[0], y0 + 1.05, q[1], 0xd5dee6, 9);
        P.plain.cyl(0.044, 0.044, 0.012, q[0], y0 + 1.106, q[1], COL.black, 9);
        g(0.014, 0.014, 0.004, u + cw * 0.26, 1.42, 0.055, 0xffb24a);
      } else {
        for (let k = 0; k < 3; k++) {
          b('metal', cw - 0.02, 0.135, 0.022, u, 1.115 + k * 0.15, 0.014, 0xb4bbc1);
          b('plain', cw * 0.4, 0.014, 0.014, u, 1.15 + k * 0.15, 0.032, COL.dark);
        }
      }
      // The cupboards over it, each with its latch.
      const ch = top - 1.6;
      b('metal', cw, ch, 0.024, u, 1.58 + ch / 2, 0.014, 0xc3c9ce);
      b('plain', 0.03, 0.03, 0.012, u, 1.62, 0.03, 0xb5121b);
      b('plain', cw * 0.3, 0.05, 0.004, u, 1.58 + ch * 0.62, 0.028, 0xe9e5dc);
    }
    // The worktop and its raised lip; the light under the cupboards.
    b('metal', gw, 0.03, 0.07, mid, 0.975, 0.035, COL.steel);
    b('metal', gw, 0.022, 0.012, mid, 0.996, 0.064, COL.metal);
    g(gw * 0.94, 0.012, 0.02, mid, 1.556, 0.022, COL.warmWhite);
    b('metal', gw, top - 1.99 > 0.02 ? top - 1.99 : 0.03, 0.03, mid, top + 0.02, 0.016, 0xaab1b8);
  }

  /** A galley: a block of stowage in brushed steel with a working face (or two). */
  galley(p, d) {
    const P = this.P;
    const y0 = d.y;
    const h = Math.min(d.ceil - d.y - 0.3, 2.06);
    P.metal.box(p.x1 - p.x0, h, p.z1 - p.z0, (p.x0 + p.x1) / 2, y0 + h / 2, (p.z0 + p.z1) / 2, COL.steel);
    // A galley between the aisles: its sides are the crew's — a jump seat folded up against each, with its headrest and harness.
    if (p.face === 'both') {
      const zc = (p.z0 + p.z1) / 2;
      const r = this.low ? 0 : 0.025;
      const k = this.low ? 0 : 1;
      for (const s of [-1, 1]) {
        const x = s > 0 ? p.x1 : p.x0;
        P.plain.box(0.012, h - 0.1, 0.006, x + s * 0.004, y0 + h / 2, zc - 0.33, COL.trim);
        P.plain.box(0.012, h - 0.1, 0.006, x + s * 0.004, y0 + h / 2, zc + 0.33, COL.trim);
        P.leather.box(0.07, 0.44, 0.42, x + s * 0.035, y0 + 0.72, zc, COL.navy, r, k);
        P.leather.box(0.06, 0.2, 0.3, x + s * 0.03, y0 + 1.42, zc, COL.navy, r, k);
        if (!this.low) {
          for (const e of [-1, 1]) P.plain.box(0.012, 0.5, 0.035, x + s * 0.075, y0 + 1.08, zc + e * 0.1, COL.dark);
          P.metal.box(0.012, 0.05, 0.06, x + s * 0.078, y0 + 0.86, zc, COL.steel);
        }
      }
    }
    const faces = p.face === 'both' ? ['z-', 'z+'] : [p.face];
    for (const f of faces) {
      if (f === 'z+') this.galleyFace(p.x0 + 0.03, p.x1 - 0.03, y0, (u, out) => [u, p.z1 + out], 'z', h);
      else if (f === 'z-') this.galleyFace(p.x0 + 0.03, p.x1 - 0.03, y0, (u, out) => [u, p.z0 - out], 'z', h);
      else if (f === 'x+') this.galleyFace(p.z0 + 0.03, p.z1 - 0.03, y0, (u, out) => [p.x1 + out, u], 'x', h);
      else this.galleyFace(p.z0 + 0.03, p.z1 - 0.03, y0, (u, out) => [p.x0 - out, u], 'x', h);
    }
  }

  /** A lavatory (or the crew rest): the module, its bifold door with a kick plate and a vent, the VACANT / OCCUPIED plate, the sign over it. */
  lav(p, d) {
    const P = this.P;
    const y0 = d.y;
    const h = Math.min(d.ceil - d.y - 0.3, 2.08);
    P.panel.box(p.x1 - p.x0, h, p.z1 - p.z0, (p.x0 + p.x1) / 2, y0 + h / 2, (p.z0 + p.z1) / 2, COL.wall);
    const f = p.door;
    const axis = f[0] === 'z' ? 'z' : 'x';
    const dirn = f[1] === '+' ? 1 : -1;
    const plane = axis === 'z' ? (dirn > 0 ? p.z1 : p.z0) : dirn > 0 ? p.x1 : p.x0;
    if (!this.low) {
      // Round the module: a metal kick strip at its foot and a rail's line at a hand's height.
      const mx = (p.x0 + p.x1) / 2;
      const mz = (p.z0 + p.z1) / 2;
      P.metal.box(p.x1 - p.x0 + 0.012, 0.1, p.z1 - p.z0 + 0.012, mx, y0 + 0.05, mz, COL.metal);
      P.plain.box(p.x1 - p.x0 + 0.008, 0.016, p.z1 - p.z0 + 0.008, mx, y0 + 1.0, mz, COL.trim);
      // On its aft wall, where the row behind looks at it: a magazine rack, three pockets of magazines.
      if (axis === 'x' && p.x1 - p.x0 > 0.7) {
        const rw = Math.min(0.62, p.x1 - p.x0 - 0.2);
        const COVERS = [0x9c2f2a, 0x2f4f7a, 0xe7e2d8, 0x3d6b49, 0xc29a4a, 0x5e4a86, 0x1f2a3a, 0xd9d4ca];
        for (let k = 0; k < 3; k++) {
          const ry = 1.52 - k * 0.27;
          const n = Math.max(2, Math.round(rw / 0.2));
          for (let i = 0; i < n; i++) P.plain.box(rw / n - 0.02, 0.2, 0.008, mx - rw / 2 + ((i + 0.5) / n) * rw, y0 + ry + 0.04, p.z1 + 0.012, COVERS[(i + k * 3 + Math.floor(this.rnd() * 3)) % COVERS.length]);
          P.wood.box(rw + 0.04, 0.12, 0.03, mx, y0 + ry - 0.03, p.z1 + 0.02, COL.wood);
        }
        P.wood.box(rw + 0.06, 0.86, 0.008, mx, y0 + 1.3, p.z1 + 0.004, COL.woodDark);
        this.made.racks++;
      }
    }
    const u = axis === 'z' ? (p.x0 + p.x1) / 2 : (p.z0 + p.z1) / 2;
    const span = axis === 'z' ? p.x1 - p.x0 : p.z1 - p.z0;
    const dw = Math.min(0.62, span - 0.14);
    const b = (ch, w, hh, t, uu, y, out, col) => {
      const M = ch === 'glow' ? this.G : P[ch];
      if (axis === 'z') M.box(w, hh, t, uu, y0 + y, plane + dirn * out, col);
      else M.box(t, hh, w, plane + dirn * out, y0 + y, uu, col);
    };
    const at = (uu, out) => (axis === 'z' ? [uu, plane + dirn * out] : [plane + dirn * out, uu]);
    const crew = /CREW/.test(p.label || '');
    b('plain', dw + 0.06, 1.96, 0.006, u, 0.99, 0.004, COL.trim);
    b('panel', dw, 1.9, 0.012, u, 0.97, 0.008, COL.panel);
    b('plain', 0.012, 1.86, 0.004, u, 0.97, 0.016, 0xc2bcb0);
    const hu = u + dw / 2 - 0.09;
    if (!this.low) {
      // The kick plate, the vent, the two leaves' edges, the latch plate.
      b('metal', dw - 0.02, 0.2, 0.004, u, 0.14, 0.016, COL.steel);
      for (let k = 0; k < 4; k++) b('plain', dw * 0.5, 0.01, 0.004, u, 0.34 + k * 0.03, 0.016, 0xa9a398);
      for (const e of [-1, 1]) b('plain', 0.006, 1.86, 0.004, u + e * (dw / 2 - 0.004), 0.97, 0.016, 0xc2bcb0);
      b('metal', 0.1, 0.2, 0.006, hu, 1.07, 0.017, COL.steel);
      b('plain', 0.022, 0.1, 0.024, hu, 1.02, 0.03, 0x555b61);
    } else b('plain', 0.025, 0.11, 0.03, hu, 1.0, 0.03, 0x6d7278);
    if (crew) {
      b('plain', 0.07, 0.11, 0.012, u - dw / 2 + 0.1, 1.25, 0.018, COL.black);
      b('glow', 0.02, 0.012, 0.005, u - dw / 2 + 0.1, 1.285, 0.026, 0xff5a4a);
    } else {
      // VACANT or OCCUPIED: a plate that is read, not a lamp that blinks.
      const q = at(hu, 0.022);
      this.label(this.rnd() < 0.3 ? 'occupied' : 'vacant', q[0], y0 + 1.135, q[1], 0.084, 0.028, f);
      this.made.plates++;
    }
    const lw = crew ? 0.42 : 0.16;
    const lh = crew ? 0.1 : 0.16;
    b('plain', lw + 0.03, lh + 0.03, 0.01, u, h - 0.13, 0.008, 0x30353c);
    const q = at(u, 0.016);
    this.label(crew ? 'crew' : 'wc', q[0], y0 + h - 0.13, q[1], lw, lh, f);
  }

  /** A wall between two cabins, open at each aisle, a curtain tied back in each opening. */
  bulkhead(p, d) {
    if (p.front) return;
    const P = this.P;
    const y0 = d.y;
    const top = d.ceil;
    const z = p.z;
    let x = p.x0;
    const seg = (a, b) => {
      if (b - a < 0.02) return;
      P.panel.box(b - a, top - y0, 0.07, (a + b) / 2, (y0 + top) / 2, z, COL.wall);
      if (this.low) return;
      // Walnut to a rail's height on both faces, a metal line over it, a dark kick strip.
      for (const s of [-1, 1]) {
        P.wood.box(b - a, 0.9, 0.008, (a + b) / 2, y0 + 0.55, z + s * 0.038, COL.wood);
        P.metal.box(b - a, 0.014, 0.012, (a + b) / 2, y0 + 1.007, z + s * 0.039, COL.steel);
        P.plain.box(b - a, 0.1, 0.012, (a + b) / 2, y0 + 0.05, z + s * 0.038, COL.dark);
        for (let px = a + 0.6; px < b - 0.3; px += 0.6) P.plain.box(0.006, top - y0 - 1.3, 0.006, px, y0 + 1.02 + (top - y0 - 1.3) / 2, z + s * 0.038, COL.trim);
      }
    };
    for (const [a, b] of p.gaps) {
      seg(x, a);
      P.panel.box(b - a, top - y0 - 2.05, 0.07, (a + b) / 2, (y0 + 2.05 + top) / 2, z, COL.wall);
      // The curtain, tied back against the opening's outboard edge, under its rail.
      const out = (a + b) / 2 > 0 ? 1 : -1;
      const e = out > 0 ? b : a;
      if (this.low) P.plain.box(0.12, 1.96, 0.05, e - out * 0.08, y0 + 1.0, z + 0.07, COL.navy);
      else {
        const path = [];
        for (let i = 0; i <= 8; i++) path.push([e - out * (0.02 + i * 0.018), z + 0.07 + (i % 2 ? 0.018 : -0.018)]);
        P.plain.ribbon(path, y0 + 0.03, y0 + 2.0, 0.012, COL.navyLight);
        P.plain.box(0.17, 0.05, 0.062, e - out * 0.092, y0 + 1.05, z + 0.07, COL.brass);
        P.metal.rod([a, y0 + 2.02, z + 0.07], [b, y0 + 2.02, z + 0.07], 0.012, COL.steel, 6);
      }
      x = b;
    }
    seg(x, p.x1);
  }

  /** A sofa along the wall, facing in: a plinth, three seat cushions, three back cushions, an arm at each end, a few pillows. */
  sofa(p, d) {
    const P = this.P;
    const y0 = d.y;
    const dirn = p.face === 'x-' ? -1 : 1;
    const xb = dirn < 0 ? p.x1 : p.x0;
    const w = p.x1 - p.x0;
    const L = p.z1 - p.z0;
    const zc = (p.z0 + p.z1) / 2;
    const xm = (p.x0 + p.x1) / 2;
    if (this.low) {
      P.leather.box(w, 0.42, L, xm, y0 + 0.21, zc, COL.leather);
      P.leather.box(0.2, 0.5, L, xb + dirn * 0.1, y0 + 0.65, zc, COL.leather);
      for (const z of [p.z0 + 0.09, p.z1 - 0.09]) P.leather.box(w, 0.24, 0.18, xm, y0 + 0.52, z, COL.leather);
      return;
    }
    P.wood.box(w - 0.04, 0.2, L - 0.04, xm, y0 + 0.11, zc, COL.woodDark);
    P.panel.box(0.1, 0.92, L, xb + dirn * 0.05, y0 + 0.46, zc, COL.suiteDark);
    const n = Math.max(2, Math.round((L - 0.36) / 1.0));
    const cl = (L - 0.36) / n;
    for (let i = 0; i < n; i++) {
      const z = p.z0 + 0.18 + cl * (i + 0.5);
      P.leather.box(w - 0.14, 0.2, cl - 0.012, xm + dirn * 0.05, y0 + 0.33, z, COL.leather, 0.055, 2);
      this.made.sofaCushions++;
      P.leather.box(0.17, 0.46, cl - 0.012, xb + dirn * 0.185, y0 + 0.66, z, COL.leather, 0.06, 2, null);
    }
    for (const z of [p.z0 + 0.09, p.z1 - 0.09]) P.leather.box(w - 0.06, 0.34, 0.17, xm + dirn * 0.02, y0 + 0.5, z, COL.leatherDark, 0.06, 2);
    const pillows = [0x8e3b2f, 0x2c4874, 0xc29a4a, 0xece6da];
    for (let z = p.z0 + 0.55; z < p.z1 - 0.4; z += 0.8) P.leather.rboxY(0.1, 0.3, 0.32, xb + dirn * 0.33, y0 + 0.6, z, pillows[Math.floor(this.rnd() * pillows.length)], 0.045, 1, (this.rnd() - 0.5) * 0.5, 0);
    // A soft light along the wall behind it.
    this.G.box(0.012, 0.012, L - 0.3, xb + dirn * 0.104, y0 + 0.93, zc, COL.warm);
  }

  /** A small round table on a pedestal: a walnut top with a metal edge. */
  table(p, d) {
    const P = this.P;
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    const r = (p.x1 - p.x0) / 2;
    const seg = this.low ? 10 : 22;
    P.wood.cyl(r, r, 0.03, cx, d.y + 0.795, cz, COL.wood, seg);
    if (!this.low) P.metal.cyl(r + 0.006, r + 0.006, 0.012, cx, d.y + 0.776, cz, COL.brass, seg);
    P.metal.cyl(0.04, 0.055, 0.76, cx, d.y + 0.39, cz, COL.metal, this.low ? 6 : 10);
    P.metal.cyl(0.2, 0.22, 0.03, cx, d.y + 0.015, cz, COL.metal, this.low ? 10 : 16);
  }

  /**
   * A stair between two decks (or up to the flight deck): carpeted treads
   * with a nosing and a steady light under each, the side walls with a lit
   * stringer and a round handrail on brackets, the wall under its head, and
   * a balustrade round the well upstairs.
   *
   * A SWEEPING FOOT (`st.sweep`: { n, out } — the A380's front stair, whose
   * real one is a wide sweeping stair, not a ladder between two walls): the
   * lowest `n` treads widen towards the floor, each a little more than the
   * one above, between two low wing walls that curve `out` away from the
   * stair and end in a newel; the handrail and the line of light follow the
   * curve. It is how the foot LOOKS: the plan's stair (its ramp, its walls'
   * solids, the well) is the straight one it always was, so a walker goes up
   * and down it exactly as before — the wing walls stand a hand outside the
   * solid, below the eye. Not on Low.
   */
  stair(st) {
    const P = this.P;
    const n = st.steps;
    const run = (st.zHigh - st.zLow) / n;
    const rise = st.rise / n;
    const sg = Math.sign(run);
    const len = Math.abs(st.zHigh - st.zLow);
    const sw = !this.low && !st.corridor && st.sweep ? st.sweep : null;
    /** The length of the foot that sweeps, and where it joins the straight walls. */
    const cut = sw ? Math.abs(run) * sw.n : 0;
    const zj = st.zLow + sg * cut;
    /** How far out of the stair's own line the wing wall's inner face is at z (0 from the join up). */
    const flare = (z) => {
      if (!sw) return 0;
      const u = Math.max(0, 1 - ((z - st.zLow) * sg) / cut);
      return sw.out * u * u;
    };
    /** The pitch line's height at z. */
    const pitchY = (z) => st.yLow + st.rise * Math.max(0, Math.min(1, ((z - st.zLow) * sg) / len));
    /** A quad whose face looks the way (nx, ny, nz) does. */
    const face = (M, a, b, c, d, col, nx, ny, nz) => {
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz >= 0) M.quad(a, b, c, d, col);
      else M.quad(d, c, b, a, col);
    };
    for (let i = 0; i < n; i++) {
      const zc = st.zLow + run * (i + 0.5);
      const top = st.yLow + rise * (i + 1);
      // A tread of the sweeping foot: wider at its front edge than at its back, its ends in the wing walls.
      const wide = sw && i < sw.n;
      const zf = zc - run / 2 - sg * 0.006;
      const zb = zc + run / 2 + sg * 0.006;
      const af = st.tread + (wide ? flare(zf) + 0.02 : 0);
      const ab = st.tread + (wide ? flare(zb) + 0.02 : 0);
      if (wide) {
        face(P.plain, [-af, top, zf], [af, top, zf], [ab, top, zb], [-ab, top, zb], COL.tread, 0, 1, 0);
        face(P.plain, [-af, top - rise, zf], [af, top - rise, zf], [af, top, zf], [-af, top, zf], COL.tread, 0, 0, -sg);
      } else P.plain.box(st.tread * 2, rise, Math.abs(run) + 0.012, 0, top - rise / 2, zc, COL.tread);
      // The nosing: a metal strip along each tread's edge, and (steady) a light under it.
      P.metal.box(af * 2, 0.012, 0.035, 0, top + 0.006, zc - run / 2 + sg * 0.017, 0xc6ccd2);
      if (!this.low) {
        this.G.box(af * 2 - 0.16, 0.008, 0.006, 0, top - 0.03, zc - run / 2 - sg * 0.004, 0xffe6bb);
        this.made.treadLights++;
      }
    }
    const zc = (st.zLow + st.zHigh) / 2;
    const wt = st.E - st.tread;
    const ang = Math.atan2(st.rise, st.zHigh - st.zLow);
    const slope = Math.hypot(len, st.rise);
    const open = !st.corridor && !this.low;
    // The straight walls stand from the join up (the whole stair, where the foot does not sweep).
    const lenW = len - cut;
    const zcW = (zj + st.zHigh) / 2;
    // The walls: solid to a kerb above the upper floor; over that, the balustrade (Low: solid to the rail, as it was).
    const wallTop = st.corridor ? st.yHigh + 2.0 : open ? st.yHigh + 0.12 : st.yHigh + st.rail;
    const railY = st.yHigh + st.rail;
    for (const s of [-1, 1]) {
      const xw = s * (st.tread + wt / 2);
      P.panel.box(wt, wallTop - st.yLow, lenW, xw, (st.yLow + wallTop) / 2, zcW, COL.wall);
      if (sw) {
        // Over the sweeping foot the wall is only its head (the well's edge above); under it, the wing wall.
        P.panel.box(wt, wallTop - (st.yLow + 2.1), cut, xw, (st.yLow + 2.1 + wallTop) / 2, (st.zLow + zj) / 2, COL.wall);
        this.wing(st, s, { sg, cut, zj, flare, pitchY, face });
      }
      if (!st.corridor) {
        P.wood.box(wt + 0.04, 0.05, len + (open ? 0.04 : 0), xw, railY + 0.012, zc, COL.wood, this.low ? 0 : 0.015, this.low ? 0 : 1);
        if (open) {
          P.metal.box(wt + 0.01, 0.014, len, xw, wallTop + 0.007, zc, COL.steel);
          const posts = Math.max(2, Math.round(len / 0.9));
          for (let i = 0; i <= posts; i++) {
            P.metal.cyl(0.016, 0.016, railY - wallTop, xw, (wallTop + railY) / 2, st.z0 + 0.02 + ((len - 0.04) * i) / posts, COL.steel, 8, true);
            this.made.balusters++;
          }
          // Between the posts: frosted panels, not open rails. (Open, the galley behind the stair's head was a row of
          // small bright things seen through bars as you climbed: +5 points of the screen by the flash gate's probe.)
          P.plain.box(0.012, railY - wallTop - 0.07, len - 0.06, xw, (wallTop + railY) / 2 - 0.005, zc, COL.frost);
        }
      }
      if (this.low) {
        _q.setFromAxisAngle(_v.set(1, 0, 0), -ang);
        _m.compose(_v.set(s * (st.tread - 0.045), (st.yLow + st.yHigh) / 2 + 0.92, zc), _q, _s.set(1, 1, 1));
        P.plain.add(new THREE.BoxGeometry(0.04, 0.04, slope), _m, COL.dark);
        continue;
      }
      // The handrail: a round bar up the slope on brackets, turned in to the wall at each end.
      const xr = s * (st.tread - 0.05);
      const a = [xr, st.yLow + 0.92, st.zLow + sg * 0.1];
      const b = [xr, st.yHigh + 0.92, st.zHigh - sg * 0.02];
      const k0 = 0.1 / len;
      a[1] += st.rise * k0;
      if (sw) {
        // (From the join: below it the rail goes round the wing wall's curve.)
        a[1] = pitchY(zj) + 0.92;
        a[2] = zj;
      }
      P.metal.rod(a, b, 0.021, COL.steel, 8);
      this.made.handrails++;
      // (Three brackets, in the wall's own tone: a row of dark ones up the wall goes by like a ladder as you climb.)
      for (const f of sw ? [0.3, 0.62, 0.92] : [0.08, 0.5, 0.92]) {
        const px = [xr, a[1] + (b[1] - a[1]) * f - 0.012, a[2] + (b[2] - a[2]) * f];
        P.metal.rod(px, [s * st.tread, px[1] - 0.04, px[2]], 0.008, 0xc9c5bb, 6);
      }
      // The stringer up the wall beside the treads, and the steady line of light over it.
      const yj = pitchY(zj);
      const slopeW = (slope * lenW) / len;
      _q.setFromAxisAngle(_v.set(1, 0, 0), -ang);
      _m.compose(_v.set(s * (st.tread - 0.006), (yj + st.yHigh) / 2 + 0.16, zcW), _q, _s.set(1, 1, 1));
      P.plain.add(new THREE.BoxGeometry(0.012, 0.26, slopeW), _m, 0xb7b1a6);
      _m.compose(_v.set(s * (st.tread - 0.014), (yj + st.yHigh) / 2 + 0.31, zcW), _q, _s.set(1, 1, 1));
      this.G.add(new THREE.BoxGeometry(0.006, 0.014, slopeW - (sw ? 0.02 : 0.1)), _m, 0xffe6bb);
    }
    if (st.corridor) {
      // The way up to the flight deck: a ceiling over the steps.
      const yA = st.yLow + 2.08;
      const yB = st.yHigh + 2.0;
      P.panel.quad([-st.E, yA, st.zLow], [st.E, yA, st.zLow], [st.E, yB, st.zHigh], [-st.E, yB, st.zHigh], COL.panel);
      return;
    }
    // Under the stair's head, on the lower deck: its back wall, panelled in walnut to a rail's height.
    P.panel.box(st.E * 2, st.rise - 0.02, 0.07, 0, st.yLow + (st.rise - 0.02) / 2, st.zHigh, COL.wall);
    if (!this.low) P.wood.box(st.E * 2, 1.0, 0.008, 0, st.yLow + 0.5, st.zHigh + sg * 0.039, COL.wood);
    // Over its foot: the well's edge, and the rail across it.
    const dz = Math.sign(st.zLow - st.zHigh);
    const zl = st.zLow + dz * 0.035;
    P.panel.box(st.E * 2, wallTop - (st.yLow + 2.1), 0.07, 0, (st.yLow + 2.1 + wallTop) / 2, zl, COL.wall);
    P.wood.box(st.E * 2 + 0.04, 0.05, 0.1, 0, railY + 0.012, zl, COL.wood, this.low ? 0 : 0.015, this.low ? 0 : 1);
    if (open) {
      P.plain.box(st.E * 2 - 0.06, railY - wallTop - 0.07, 0.012, 0, (wallTop + railY) / 2 - 0.005, zl, COL.frost);
      for (const e of [-0.33, 0.33]) P.metal.cyl(0.016, 0.016, railY - wallTop, e * st.E * 2 * 0.5, (wallTop + railY) / 2, zl, COL.steel, 8, true);
    }
  }

  /**
   * One wing wall of a stair's sweeping foot (side `s`): a low wall from the
   * join down to the floor, curving out of the stair's line, its top a hand
   * over the pitch line under a walnut cap, a newel at its end, the stringer
   * and its steady line of light carried round the curve on its inner face.
   */
  wing(st, s, o) {
    const P = this.P;
    const { sg, cut, zj, flare, pitchY, face } = o;
    const T = 0.06;
    const N = 8;
    const end = 0.06;
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const z = zj - sg * ((cut + end) * k) / N;
      pts.push({ x: st.tread + flare(z) + T / 2, z, top: pitchY(z) + 0.9 });
    }
    // Across the wall at each point (in the plan), pointing away from the stair.
    for (let k = 0; k <= N; k++) {
      const a = pts[Math.max(0, k - 1)];
      const b = pts[Math.min(N, k + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      let nx = -dz / l;
      let nz = dx / l;
      if (nx < 0) {
        nx = -nx;
        nz = -nz;
      }
      pts[k].nx = nx;
      pts[k].nz = nz;
    }
    const at = (q, side, y) => [s * (q.x + q.nx * side * (T / 2)), y, q.z + q.nz * side * (T / 2)];
    const capH = 0.035;
    for (let k = 0; k < N; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      const mx = s * (a.nx + b.nx) * 0.5;
      const mz = (a.nz + b.nz) * 0.5;
      for (const side of [-1, 1]) {
        // The wall's face (inside the stair, and outside), and the cap's edge over it.
        face(P.panel, at(a, side, st.yLow), at(b, side, st.yLow), at(b, side, b.top - capH), at(a, side, a.top - capH), COL.wall, mx * side, 0, mz * side);
        face(P.wood, at(a, side * 1.25, a.top - capH), at(b, side * 1.25, b.top - capH), at(b, side * 1.25, b.top), at(a, side * 1.25, a.top), COL.wood, mx * side, 0, mz * side);
      }
      face(P.wood, at(a, -1.25, a.top), at(b, -1.25, b.top), at(b, 1.25, b.top), at(a, 1.25, a.top), COL.wood, 0, 1, 0);
      // The stringer beside the treads and the line of light over it, round the curve.
      const ya = pitchY(a.z);
      const yb = pitchY(b.z);
      const inA = (y) => at(a, -1.12, y);
      const inB = (y) => at(b, -1.12, y);
      face(P.plain, inA(ya + 0.03), inB(yb + 0.03), inB(yb + 0.29), inA(ya + 0.29), 0xb7b1a6, -mx, 0, -mz);
      const gA = (y) => at(a, -1.3, y);
      const gB = (y) => at(b, -1.3, y);
      face(this.G, gA(ya + 0.303), gB(yb + 0.303), gB(yb + 0.317), gA(ya + 0.317), 0xffe6bb, -mx, 0, -mz);
    }
    // The handrail carried down the curve from where the straight one is, to the newel.
    for (let k = 0; k < N; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      const last = k === N - 1;
      P.metal.rod([s * (a.x - T / 2 - 0.05), pitchY(a.z) + 0.92, a.z], [s * (b.x - (last ? 0 : T / 2 + 0.05)), pitchY(b.z) + 0.92, b.z], 0.021, COL.steel, 8);
    }
    // The newel: a walnut post under a brass cap.
    const e = pts[N];
    const h = e.top + 0.05 - st.yLow;
    P.wood.cyl(0.045, 0.045, h, s * e.x, st.yLow + h / 2, e.z, COL.wood, 12);
    P.metal.cyl(0.052, 0.052, 0.018, s * e.x, st.yLow + h + 0.009, e.z, COL.brass, 12);
    this.made.newels++;
  }

  /** The flight deck: floor, walls with the windscreen and side windows left open, the panel, the pedestal, the two seats and the pilots. */
  cockpit(c, type, noCaptain = false) {
    const P = this.P;
    const M = P.panel;
    const G = this.G;
    const y = c.y;
    const top = c.ceil;
    const hw = c.hw;
    const zf = c.z0;
    const zb = c.z1;
    const grey = 0x6f757c;
    const lining = 0x8a8f96;
    P.plain.quad([-hw, y, zb], [hw, y, zb], [hw, y, zf], [-hw, y, zf], COL.carpet);
    M.quad([-hw, top, zf], [hw, top, zf], [hw, top, zb], [-hw, top, zb], lining);
    const sill = y + 1.02;
    const head = y + 1.62;
    for (const s of [-1, 1]) {
      // The side wall: solid below the sill and above the window's head; a window from the panel back to the seats.
      const x = s * hw;
      const wz = c.seatZ + 0.55;
      const wall = (y0w, y1w, za, zc2) => M.box(0.04, y1w - y0w, zc2 - za, x, (y0w + y1w) / 2, (za + zc2) / 2, lining);
      wall(y, sill, zf, zb);
      wall(head, top, zf, zb);
      wall(sill, head, wz, zb);
      wall(sill, head, zf + 0.02, zf + 0.1);
    }
    // The front: the panel below the windscreen, its posts, the overhead above it.
    M.box(hw * 2, sill - y - 0.08, 0.3, 0, (y + sill - 0.08) / 2, zf + 0.15, grey);
    P.plain.box(hw * 2, 0.06, 0.52, 0, sill - 0.02, zf + 0.26, COL.black, this.low ? 0 : 0.02, this.low ? 0 : 1);
    M.box(hw * 2, top - head, 0.06, 0, (head + top) / 2, zf + 0.03, lining);
    for (const px of [-hw * 0.52, 0, hw * 0.52]) M.box(0.06, head - sill + 0.04, 0.06, px, (sill + head) / 2, zf + 0.03, grey);
    M.box(0.62, 0.05, 0.7, 0, top - 0.03, zf + 0.75, grey);
    // Six screens on the panel, the standby instruments, the overhead's switches: steady.
    for (const px of [-hw * 0.72, -hw * 0.42, -0.19, 0.19, hw * 0.42, hw * 0.72]) {
      P.plain.box(0.3, 0.26, 0.012, px, y + 0.72, zf + 0.304, COL.black);
      G.box(0.25, 0.2, 0.004, px, y + 0.72, zf + 0.312, px < -0.3 || px > 0.3 ? 0x2a6a9a : 0x2f7d58);
    }
    if (!this.low) {
      for (let i = 0; i < 18; i++) G.box(0.022, 0.004, 0.022, -0.24 + (i % 6) * 0.096, top - 0.058, zf + 0.5 + Math.floor(i / 6) * 0.2, i % 5 ? 0xbfe6ff : 0xffc94a);
      for (const px of [-0.52, 0.52]) G.box(0.07, 0.07, 0.004, px * (hw / 1.3), y + 0.94, zf + 0.312, 0xdfe8f2);
    }
    // The pedestal with its thrust levers.
    M.box(0.36, 0.62, c.seatZ + 0.3 - (zf + 0.3), 0, y + 0.31, (zf + 0.3 + c.seatZ + 0.3) / 2, grey);
    for (let i = 0; i < 4; i++) P.metal.box(0.035, 0.16, 0.05, -0.105 + i * 0.07, y + 0.7, c.seatZ - 0.25, COL.steel);
    // The seats and the two pilots; a yoke (the 747) or a sidestick (the A380) each.
    for (const s of [-1, 1]) {
      _m.makeScale(1.05, 1, 1).setPosition(s * c.seatX, y, c.seatZ);
      mergeGeo(P.plain, seatGeometry(0x4a5563, this.low), _m);
      P.plain.box(0.2, 0.14, 0.2, s * c.seatX, y + 0.07, c.seatZ, COL.dark);
      if (type === 'b747') {
        P.plain.box(0.04, 0.55, 0.04, s * c.seatX, y + 0.45, c.seatZ - 0.5, COL.dark);
        P.plain.box(0.34, 0.04, 0.04, s * c.seatX, y + 0.74, c.seatZ - 0.5, COL.black);
        for (const e of [-1, 1]) P.plain.box(0.04, 0.14, 0.04, s * c.seatX + e * 0.17, y + 0.79, c.seatZ - 0.5, COL.black);
      } else P.plain.box(0.035, 0.14, 0.035, s * (c.seatX + 0.42), y + 0.7, c.seatZ - 0.2, COL.black);
      // The captain's seat (the left) is empty when it is the captain who is up and walking (./walk.js).
      if (noCaptain && s < 0) continue;
      const G2 = seatedPersonGeometry(this.low);
      _m.makeTranslation(s * c.seatX, y, c.seatZ);
      mergeGeo(P.plain, G2.clothes, _m, 0xf2f2f2);
      mergeGeo(P.plain, G2.legs, _m, 0x1c2230);
      mergeGeo(P.plain, G2.skin, _m, SKIN[s > 0 ? 3 : 1]);
      mergeGeo(P.plain, G2.hairA, _m, HAIR[s > 0 ? 0 : 3]);
      G2.hairB.dispose();
      // Epaulettes: four bars for the captain, three for the first officer.
      for (const e of [-1, 1]) P.plain.box(0.05, 0.012, 0.1, s * c.seatX + e * 0.15, y + 1.045, c.seatZ + 0.1, 0x1c2230);
    }
    // The wall behind, either side of the door, and the door standing open against it.
    for (const s of [-1, 1]) M.box(hw - c.doorHalf, top - y, 0.05, s * (c.doorHalf + (hw - c.doorHalf) / 2), (y + top) / 2, zb - 0.025, lining);
    if (!this.low) {
      M.box(0.04, 1.95, c.doorHalf * 2 - 0.06, c.doorHalf + 0.03, y + 0.98, zb - 0.06 - c.doorHalf, COL.panel);
      P.plain.box(0.02, 0.1, 0.03, c.doorHalf + 0.005, y + 1.0, zb - 2 * c.doorHalf + 0.08, COL.dark);
    }
  }

  /** A real door of the aeroplane, from inside: the frame, the door with its window and handle, EXIT over it. */
  door(dr, d, cabin) {
    const P = this.P;
    const s = dr.x > 0 ? 1 : -1;
    const x = s * (d.W - 0.035);
    const y0 = d.y;
    const h = Math.min(dr.h || 1.93, d.ceil - d.y - 0.75);
    const w = dr.w || 1.07;
    P.panel.box(0.03, h, w, x, y0 + h / 2, dr.z, 0xdfdad0);
    for (const e of [-1, 1]) P.plain.box(0.05, h + 0.05, 0.05, x - s * 0.01, y0 + h / 2, dr.z + e * (w / 2 + 0.025), COL.trim);
    P.plain.box(0.05, 0.05, w + 0.1, x - s * 0.01, y0 + h + 0.025, dr.z, COL.trim);
    // The window, the handle in its recess, the slide's bustle along the foot.
    P.plain.box(0.012, 0.36, 0.26, x - s * 0.02, y0 + h * 0.74, dr.z, COL.trim);
    this.G.box(0.004, 0.3, 0.2, x - s * 0.028, y0 + h * 0.74, dr.z, 0x9fc4e8);
    P.plain.box(0.012, 0.2, 0.44, x - s * 0.022, y0 + h * 0.5, dr.z + 0.08, 0xc6c0b4);
    P.metal.box(0.03, 0.05, 0.34, x - s * 0.04, y0 + h * 0.5, dr.z + 0.1, COL.dark, this.low ? 0 : 0.012, this.low ? 0 : 1);
    P.panel.box(0.14, 0.34, w - 0.12, x - s * 0.07, y0 + 0.19, dr.z, 0xc9c3b8, this.low ? 0 : 0.03, this.low ? 0 : 1);
    // EXIT, on the lip of the bin over the door where the aisle can read it.
    const ex = cabin ? s * (cabin.binIn - 0.05) : x - s * 0.03;
    const ey = cabin ? cabin.binLow + 0.09 : y0 + h + 0.12;
    P.plain.box(0.012, 0.124, 0.28, ex + s * 0.008, ey, dr.z, COL.black);
    this.label('exit', ex, ey, dr.z, 0.26, 0.104, s > 0 ? 'x-' : 'x+');
  }

  /**
   * What the generic cabin's shell has not, for one deck (`cabin`: its
   * PaxCabin; `cuts`: the stairwells through its ceiling): the wash light
   * under the bins, the seams between the wall panels, the seams across the
   * ceiling and a light panel over each aisle (into `D`). Not on Low.
   */
  shellTrim(cabin, M, G, shape, D = G) {
    if (this.low) return;
    const W = cabin.W;
    const zf = cabin.zf;
    const zr = cabin.zr;
    const y0 = cabin.y0;
    const C = cabin.cab;
    const pitch = C.windowPitch * 2;
    // The seams are a shade under the panel they are in, and two fingers wide: a hairline of contrast is a shimmer as you
    // walk (it comes and goes with the pixel it is in). Their colours are given over the baked light's factor for a face
    // that looks down (0.68) or sideways (0.93), so they come out a shade under the surface and no darker.
    const seam = new THREE.Color(0xe6e1d8).multiplyScalar(1 / 0.93);
    const ceilBase = new THREE.Color(0xf6f3ee);
    const sm = (v) => {
      const u = Math.max(0, Math.min(1, v));
      return u * u * (3 - 2 * u);
    };
    /** A ceiling seam's colour at |x|: the ceiling's own baked shade there (materials.js bakeShell), a twentieth darker. */
    const ceilSeam = (x, cbx) => {
      const d = Math.min(Math.abs(x - (cabin.binIn - 0.02)), cbx != null ? Math.abs(x - (cbx + 0.02)) : 9);
      return ceilBase.clone().multiplyScalar(((0.93 + 0.17 * (1 - sm(d / 0.55))) * 0.95) / 0.68);
    };
    const lean = shape.lean || 0;
    // The wash light: a thin warm line where the wall meets the bins, both sides, the cabin's length.
    for (const s of [-1, 1]) {
      G.strip([[W - 0.1 - lean, cabin.binLow - 0.004], [W - 0.062 - lean, cabin.binLow - 0.03]], zf + 0.02, zr - 0.02, s, 0xffe9c8);
      this.made.washLights++;
    }
    // The wall panels' seams: between every second pair of windows, below and above the window band.
    const wins = cabin.windows;
    for (let i = 1; i < wins.length; i += 2) {
      const z = wins[i] + C.windowPitch / 2;
      if (z > zr - 0.5) break;
      for (const s of [-1, 1]) {
        M.box(0.03, cabin.wy0 - y0 - 0.5, 0.02, s * (W - 0.012), y0 + 0.5 + (cabin.wy0 - y0 - 0.5) / 2, z, seam);
        M.box(0.012, cabin.wy1 - cabin.wy0, 0.02, s * (W - 0.004), (cabin.wy0 + cabin.wy1) / 2, z, seam);
      }
    }
    // The ceiling: a seam across it at every panel, and a light panel down the crown over each aisle between them.
    const crown = C.ceilingY - (shape.crownDrop || 0);
    const edgeY = cabin.binTop + 0.04;
    const coveIn = cabin.binIn - 0.02;
    const curve = (x0, x1, yEdge, n) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push([x0 + (x1 - x0) * t, yEdge + (crown - yEdge) * Math.sin((t * Math.PI) / 2) - 0.004]);
      }
      return pts;
    };
    const two = C.wide && cabin.cols.aisles.length === 2;
    const cb = two ? cabin.centerBin() : null;
    const mid = two ? (coveIn + cb.x) / 2 : 0;
    const arcs = two ? [curve(coveIn, mid, edgeY, 4), curve(cb.x + 0.02, mid, cb.top + 0.04, 4)] : [curve(coveIn, 0, edgeY, 7)];
    const lightX = two ? [-mid, mid] : [0];
    for (let z = zf + pitch; z < zr - 0.4; z += pitch) {
      for (const a of arcs) {
        for (let i = 0; i < a.length - 1; i++) {
          const col = ceilSeam((a[i][0] + a[i + 1][0]) / 2, cb ? cb.x : null);
          for (const s of [-1, 1]) M.strip([a[i], a[i + 1]], z - 0.012, z + 0.012, s, col);
        }
      }
      this.made.seams++;
      this.made.ceilingPanels += lightX.length;
    }
    // The light down the crown over each aisle: ONE unbroken line the cabin's length (a row of separate lamps going by
    // overhead is a light going on and off over you at a walk).
    // (`D`: lit by day and out at night — build.js fitHourLights.)
    for (const lx of lightX) D.strip([[lx - 0.07, crown - 0.006], [lx + 0.07, crown - 0.006]], zf + 0.3, zr - 0.3, 1, 0xfff3df);
  }
}
