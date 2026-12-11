/**
 * The real interiors of the 747 and the A380, built (the owner, 2026-11-30:
 * "GOOD, actual INTERIORS" — real cabins, walkable; the Christmas drop).
 * Fetched only for a 747 or an A380 whose interior is out (./gate.js), by the
 * passenger seat (passenger/index.js) and the pilot's walk (./walk.js): never
 * in the first load, never for another type.
 *
 * BUILT ON THE GENERIC WIDE CABIN, not beside it. Each deck IS a PaxCabin
 * (passenger/cabin.js — "the base the full 747 and A380 interiors build on"):
 * its curved sidewalls with a real hole at every window, its bins, ceiling
 * and coves, its carpet and aisle runner, its economy seats, everybody in
 * them, its crew, its signs. A deck hands it its own numbers (./plan.js) and
 * says which rows are seats at all. What is not a row of economy seats is
 * drawn here, from the plan's pieces:
 *
 *   FIRST      suites: privacy walls with a sliding door, a wide seat, an
 *              ottoman, a console with a lamp, a big screen; a small bar.
 *   BUSINESS   lie-flat pods: a shell behind and beside the seat, a console,
 *              the footwell and the screen over it.
 *   GALLEYS    carts in their bays, ovens, the worktop, cupboards, a light.
 *   LAVATORIES a module with its door, handle, vacant light and sign.
 *   BULKHEADS  between the classes, a curtain tied back at each aisle.
 *   STAIRS     real treads between side walls with a handrail, the well cut
 *              through the ceiling below and the carpet above, a rail round it.
 *   FLIGHT DECK two seats, two pilots, the panel and its screens, the
 *              pedestal, the windscreen you can see the runway through, and
 *              the door back into the cabin.
 *   DOORS      a frame, the door with its window and handle, EXIT over it,
 *              at every real door of the type (the doors table).
 *
 * MERGED PER MATERIAL: all of that is one vertex-coloured mesh on the shell's
 * own material, its lights one more on the glow's, the screens and signs one
 * textured mesh (one canvas). The decorations (./decor.js) are two more, and
 * only while they are up. Low quality: plain boxes, no people in the pods,
 * no trim — the same layout, never broken.
 *
 * WALKING is the plan's (stepWalk): this.walker is the feet, walk(dx, dz)
 * moves them, walkEye() is where the camera goes. Nothing here reads a key.
 */
import * as THREE from '../../vendor/three.module.js';
import { PaxCabin, Mesher, cabinLit, canvas, seatGeometry, seatedPersonGeometry } from '../passenger/cabin.js';
import { doorsFor } from '../../aircraft/extra/airliners.js';
import { seeded } from '../passengers/layout.js';
import { festiveOn } from '../festive.js';
import { planFor, stepWalk, floorAt, placeOf, solidAt, WALKER } from './plan.js';
import { buildDecor, drawGreeting } from './decor.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n3 = new THREE.Matrix3();
const _c = new THREE.Color();
const _X = new THREE.Vector3(1, 0, 0);

/** The colours of the furniture. */
const COL = {
  wall: 0xe6e1d7, panel: 0xf0ece4, trim: 0xbab4a8, shell: 0xc3c8ce, shellDark: 0x8d949b, suite: 0xcbbfa8, suiteDark: 0x9c8e76, metal: 0x9ca3aa, steel: 0xcfd3d6,
  dark: 0x3f454c, black: 0x1a2027, wood: 0x7a5a3c, woodDark: 0x54402c, stone: 0x2b2f36, leather: 0xd9cdb8, navy: 0x22385e, navyLight: 0x2c4874,
  carpet: 0x30343c, tread: 0x4a4f58, screen: 0x16263c,
};
const SKIN = [0xf2d3bd, 0xe8c09c, 0xd6a47b, 0xb57c52, 0x8d5a38, 0x6a4129, 0xc99470];
const HAIR = [0x1f1a17, 0x2d221b, 0x4a3324, 0x6b4a2e, 0x8f6a43, 0xb89160, 0x9a9a98, 0x7a3a22];
const CLOTHES = [0x2f4f7a, 0x8e3b2f, 0x3d6b49, 0x5e4a86, 0x4a5563, 0xd9d4ca, 0x7a3550, 0x2f7a7a, 0x575757, 0x1f2a3a, 0xa05c3b];
const TROUSERS = [0x2a3446, 0x1c1c1f, 0x46566e, 0x7d6e55, 0x3b3b3e];

/** A geometry with its own vertex colours (a seat, a person's part) added to `M` by matrix `m`, tinted. Disposes it. */
function mergeGeo(M, geo, m, tint = 0xffffff) {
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

/**
 * `M` with holes in it: a strip segment, a quad or a box inside one of
 * `cuts` ({ x0, x1, y0, z0, z1 }: everything above y0 in that footprint) is
 * left out — a stairwell through the generic cabin's ceiling and centre bins.
 */
function cutter(M, cuts) {
  if (!cuts || !cuts.length) return M;
  const hit = (x, y, z) => cuts.some((c) => x > c.x0 && x < c.x1 && y > c.y0 && z > c.z0 && z < c.z1);
  return {
    strip(pts, z0, z1, s, col) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (s * (a[0] + b[0])) / 2;
        const my = (a[1] + b[1]) / 2;
        let segs = [[z0, z1]];
        for (const c of cuts) {
          if (!(mx > c.x0 && mx < c.x1 && my > c.y0)) continue;
          segs = segs.flatMap(([p, q]) => {
            const out = [];
            if (c.z0 > p) out.push([p, Math.min(q, c.z0)]);
            if (c.z1 < q) out.push([Math.max(p, c.z1), q]);
            return out.filter(([u, w]) => w > u + 1e-6);
          });
        }
        for (const [p, q] of segs) M.strip([a, b], p, q, s, col);
      }
    },
    quad(a, b, c, d, col) {
      if (!hit((a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4)) M.quad(a, b, c, d, col);
    },
    box(w, h, d, x, y, z, col, r, k, tilt) {
      if (!hit(x, y, z)) M.box(w, h, d, x, y, z, col, r, k, tilt);
    },
    add(geo, m, col) {
      M.add(geo, m, col);
    },
  };
}

/** Flat rectangles ([{ x0, x1, z0, z1 }]) at height `y` as one geometry, `uv(x, z)` for each corner. */
function rectsGeometry(rects, y, uv) {
  const p = [];
  const n = [];
  const t = [];
  for (const r of rects) {
    const q = [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z0], [r.x0, r.z0]];
    for (const [x, z] of q) {
      p.push(x, y, z);
      n.push(0, 1, 0);
      const u = uv(x, z, r);
      t.push(u[0], u[1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.computeBoundingSphere();
  return g;
}

/** [x0, x1] × [z0, z1] less the holes (each across part of the width): rectangles. */
function lessHoles(x0, x1, z0, z1, holes) {
  const hs = holes.filter((h) => h.x1 > x0 && h.x0 < x1 && h.z1 > z0 && h.z0 < z1).sort((a, b) => a.z0 - b.z0);
  const out = [];
  let z = z0;
  for (const h of hs) {
    const a = Math.max(z0, h.z0);
    const b = Math.min(z1, h.z1);
    if (a > z) out.push({ x0, x1, z0: z, z1: a });
    if (h.x0 > x0) out.push({ x0, x1: h.x0, z0: a, z1: b });
    if (h.x1 < x1) out.push({ x0: h.x1, x1, z0: a, z1: b });
    z = Math.max(z, b);
  }
  if (z < z1) out.push({ x0, x1, z0: z, z1 });
  return out;
}

/* ------------------------------------------------------------------ */
/* A deck: the generic cabin with a deck's numbers                     */
/* ------------------------------------------------------------------ */

/** PaxCabin's options for one deck of a plan. */
function deckOpts(plan, id, opts = {}) {
  const d = plan.decks[id];
  const okSeat = (r) => r >= 0 && r < d.rows && d.ok[r];
  const cuts = plan.stairs.filter((s) => s.lower === id && !s.corridor).map((s) => ({ x0: -s.E - 0.06, x1: s.E + 0.06, y0: d.y + 1.7, z0: s.z0, z1: s.z1 }));
  return {
    ...opts,
    cab: { ...d.cab, front: { ...d.cab.front }, rear: { ...d.cab.rear }, exits: [] },
    deck: d,
    plan,
    cuts,
    holes: d.holes,
    frontWall: plan.pieces.find((p) => p.kind === 'bulkhead' && p.deck === id && p.front) || { gaps: [] },
    rowOk: (r) => okSeat(r),
    // Your seat: the nearest row of seats that has a row ahead of it (its screen is on that seat's back).
    seatRow: (r) => {
      let best = r;
      let bd = Infinity;
      for (let q = 0; q < d.rows; q++) {
        if (!okSeat(q) || !okSeat(q - 1)) continue;
        if (Math.abs(q - r) < bd) {
          bd = Math.abs(q - r);
          best = q;
        }
      }
      return best;
    },
  };
}

class DeckCabin extends PaxCabin {
  buildShell(M, G) {
    super.buildShell(cutter(M, this.opts.cuts), cutter(G, this.opts.cuts));
  }

  buildBins(M, G) {
    super.buildBins(cutter(M, this.opts.cuts), cutter(G, this.opts.cuts));
  }

  /** The deck's front wall: solid but for the way through to the flight deck (a real door where there is none to walk through). */
  buildFront(M, G) {
    const W = this.W;
    const y0 = this.y0;
    const zf = this.zf;
    const top = this.cab.ceilingY;
    const fw = this.opts.frontWall || { gaps: [] };
    let x = -W;
    for (const [a, b] of fw.gaps || []) {
      if (a > x) M.box(a - x, top - y0, 0.05, (a + x) / 2, (y0 + top) / 2, zf, COL.wall);
      M.box(b - a, top - y0 - 2.02, 0.05, (a + b) / 2, (y0 + 2.02 + top) / 2, zf, COL.wall);
      // The door frame.
      for (const e of [a, b]) M.box(0.04, 2.02, 0.09, e, y0 + 1.01, zf, COL.trim);
      x = b;
    }
    if (x < W) M.box(W - x, top - y0, 0.05, (W + x) / 2, (y0 + top) / 2, zf, COL.wall);
    for (let px = -W + 0.6; px < W - 0.3; px += 0.6) {
      if ((fw.gaps || []).some(([a, b]) => px > a - 0.05 && px < b + 0.05)) continue;
      M.box(0.006, top - y0 - 0.5, 0.006, px, (y0 + top) / 2, zf + 0.03, COL.trim);
    }
    if (fw.solidDoor) {
      // A door that stays shut (the crew rest): its panel, handle and keypad.
      M.box(0.78, 1.96, 0.02, -0.95, y0 + 0.98, zf + 0.036, COL.panel);
      M.box(0.84, 2.02, 0.012, -0.95, y0 + 1.01, zf + 0.03, COL.trim);
      M.box(0.03, 0.14, 0.035, -0.66, y0 + 1.02, zf + 0.06, COL.dark);
      M.box(0.07, 0.11, 0.012, -0.47, y0 + 1.25, zf + 0.034, COL.black);
      G.box(0.02, 0.012, 0.004, -0.47, y0 + 1.285, zf + 0.042, 0xff5a4a);
    }
    this.frontDoor = fw;
  }

  /** The deck's rear wall. */
  buildRear(M) {
    const W = this.W;
    const y0 = this.y0;
    const zr = this.zr;
    const top = this.cab.ceilingY;
    M.quad([-W, y0, zr], [-W, top, zr], [W, top, zr], [W, y0, zr], 0xd9d3c8);
    this.rearFront = zr - 0.9;
  }

  /** The carpet and the runner, with the stairwells cut out of them. */
  buildFloor() {
    super.buildFloor();
    const holes = this.opts.holes || [];
    if (!holes.length) return;
    const fw = this.floorW;
    const swap = (name, g) => {
      const mesh = this.meshes.find((o) => o.name === name);
      if (!mesh) {
        g.dispose();
        return;
      }
      mesh.geometry.dispose();
      mesh.geometry = g;
      this.disposables.push(g);
    };
    swap('passenger: carpet', rectsGeometry(lessHoles(-fw, fw, this.zf, this.zr, holes), this.y0, (x, z) => [x / 0.6, z / 0.6]));
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const rects = [];
    for (const ax of aisles) for (const r of lessHoles(ax - 0.2, ax + 0.2, this.zf, this.zr, holes.filter((h) => h.x0 < ax && h.x1 > ax))) if (r.x1 - r.x0 > 0.39) rects.push({ ...r, ax });
    swap('passenger: aisle runner', rectsGeometry(rects, this.y0 + 0.004, (x, z, r) => [x > r.ax ? 1 : 0, z / 0.6]));
  }

  buildScreen() {
    if (!this.opts.noSeat) super.buildScreen();
  }

  buildSigns() {
    if (!this.opts.noSeat) super.buildSigns();
  }

  poseCrew(dt, walking) {
    if (!this.opts.noCrew) return super.poseCrew(dt, walking);
    if (!this.standing || this.crewHidden) return undefined;
    this.crewHidden = true;
    for (let j = 0; j < 8; j++) this.hideStanding(j);
    for (const im of Object.values(this.standing)) im.instanceMatrix.needsUpdate = true;
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* The furniture                                                       */
/* ------------------------------------------------------------------ */

/** The screens' and signs' one canvas: where each picture is (pixels of a 512 square). */
const ATLAS = { card: [0, 0, 512, 288], wc: [0, 300, 120, 120], crew: [130, 300, 256, 60], deck: [130, 372, 256, 60], exit: [392, 300, 120, 48] };

/** Draws one deck's pieces into `M` (lit), `G` (glow) and `L` (the textured quads' list). */
class Fitter {
  constructor(M, G, L, rnd, low) {
    this.M = M;
    this.G = G;
    this.L = L;
    this.rnd = rnd;
    this.low = low;
    this.people = 0;
  }

  /** A textured quad (a cell of the atlas) centred at (x, y, z), `w` by `h`, facing `face` ('z+' | 'z-' | 'x+' | 'x-'). */
  label(cell, x, y, z, w, h, face) {
    this.L.push({ cell, x, y, z, w, h, face });
  }

  /** A seat (the cabin's own, plain) `sx` times as wide at (x, y0, z), facing forward; somebody in it some of the time. */
  seat(x, y0, z, sx, fabric, occupied) {
    _m.makeScale(sx, 1, 1).setPosition(x, y0, z);
    mergeGeo(this.M, seatGeometry(fabric, true), _m);
    if (!occupied || this.low) return;
    const r = this.rnd;
    const G = seatedPersonGeometry(true);
    const sc = 0.95 + r() * 0.1;
    _m.makeScale(sc, sc, sc).setPosition(x, y0, z);
    const long = r() < 0.42;
    const hair = HAIR[Math.floor(r() * HAIR.length)];
    mergeGeo(this.M, G.clothes, _m, CLOTHES[Math.floor(r() * CLOTHES.length)]);
    mergeGeo(this.M, G.legs, _m, TROUSERS[Math.floor(r() * TROUSERS.length)]);
    mergeGeo(this.M, G.skin, _m, SKIN[Math.floor(r() * SKIN.length)]);
    mergeGeo(this.M, long ? G.hairB : G.hairA, _m, hair);
    (long ? G.hairA : G.hairB).dispose();
    this.people++;
  }

  /** A first-class suite: `p` its footprint, the aisle on its `open` side. */
  suite(p, d) {
    const M = this.M;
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
    const box = (bw, bh, bd, u, y, z, col) => M.box(bw, bh, bd, X(u), y0 + y, z, col);
    box(w, H, t, w / 2, H / 2, z0 + t / 2, COL.suite);
    box(w, H, t, w / 2, H / 2, z1 - t / 2, COL.suite);
    box(t, H, 0.4, t / 2, H / 2, z0 + 0.2, COL.suite);
    box(t, H, L - 1.1, t / 2, H / 2, z0 + 1.1 + (L - 1.1) / 2, COL.suite);
    if (centre) box(t, H, L, w - t / 2, H / 2, (z0 + z1) / 2, COL.suite);
    const cw = centre ? 0.2 : Math.min(0.32, w * 0.2);
    const cu = centre ? w - t - cw / 2 : w - cw / 2;
    box(cw, 0.6, L - 2 * t - 0.06, cu, 0.3, (z0 + z1) / 2, COL.wood);
    box(cw + 0.02, 0.03, L - 2 * t - 0.04, cu, 0.615, (z0 + z1) / 2, COL.woodDark);
    const us = (t + (cu - cw / 2)) / 2;
    const sw = Math.min(1.45, (cu - cw / 2 - t - 0.1) / 0.5);
    this.seat(X(us), y0, z1 - 0.55, sw, COL.leather, this.rnd() < 0.6);
    box(Math.min(0.55, 0.5 * sw), 0.38, 0.36, us, 0.19, z0 + t + 0.2, COL.leather);
    // The screen on the wall ahead, in its frame.
    const scw = Math.min(0.66, cu - cw / 2 - t - 0.1);
    box(scw + 0.05, scw * 0.5625 + 0.05, 0.02, us, 1.0, z0 + t + 0.01, COL.black);
    this.label('card', X(us), y0 + 1.0, z0 + t + 0.022, scw, scw * 0.5625, 'z+');
    if (this.low) return;
    // The sliding door, half open; the walls' wooden caps; the lamp on the console.
    box(0.025, H - 0.06, 0.36, t + 0.02, (H - 0.06) / 2, z0 + 1.1 + 0.2, COL.suiteDark);
    box(w, 0.025, t + 0.02, w / 2, H + 0.012, z0 + t / 2, COL.wood);
    box(w, 0.025, t + 0.02, w / 2, H + 0.012, z1 - t / 2, COL.wood);
    box(0.05, 0.02, 0.05, cu, 0.64, z1 - 0.5, COL.metal);
    this.G.box(0.07, 0.09, 0.07, X(cu), y0 + 0.7, z1 - 0.5, 0xffe2b0);
  }

  /** A business pod: lie-flat seat, the shell behind and beside it, a console, the footwell and its screen. */
  pod(p, d) {
    const M = this.M;
    const y0 = d.y;
    const w = p.x1 - p.x0;
    const L = p.z1 - p.z0;
    const dir = -p.open;
    const ax = p.open < 0 ? p.x0 : p.x1;
    const X = (u) => ax + dir * u;
    const H = 1.18;
    const z0 = p.z0;
    const z1 = p.z1;
    const centre = Math.abs((p.x0 + p.x1) / 2) < 1.1 && w < 1.1;
    const box = (bw, bh, bd, u, y, z, col) => M.box(bw, bh, bd, X(u), y0 + y, z, col);
    box(w, H, 0.04, w / 2, H / 2, z1 - 0.02, COL.shell);
    box(0.04, 1.02, 0.72, 0.02, 0.51, z1 - 0.38, COL.shell);
    if (centre) box(0.04, H, L, w - 0.02, H / 2, (z0 + z1) / 2, COL.shell);
    const cw = centre ? 0.2 : Math.min(0.42, w * 0.28);
    const cu = centre ? w - 0.04 - cw / 2 : w - cw / 2;
    box(cw, 0.58, L - 0.08, cu, 0.29, (z0 + z1) / 2 - 0.02, COL.shellDark);
    box(cw + 0.015, 0.025, L - 0.1, cu, 0.5925, (z0 + z1) / 2 - 0.02, COL.steel);
    const us = (0.04 + (cu - cw / 2)) / 2;
    const sw = Math.min(1.2, (cu - cw / 2 - 0.04 - 0.06) / 0.5);
    this.seat(X(us), y0, z1 - 0.5, sw, COL.navy, this.rnd() < 0.7);
    // The footwell under the screen of the pod ahead.
    const fw = Math.min(0.62, cu - cw / 2 - 0.08);
    box(fw, 0.46, 0.26, us, 0.23, z0 + 0.13, COL.shellDark);
    box(fw, 0.4, 0.03, us, 0.9, z0 + 0.015, COL.black);
    this.label('card', X(us), y0 + 0.9, z0 + 0.034, Math.min(0.42, fw - 0.08), Math.min(0.42, fw - 0.08) * 0.5625, 'z+');
    if (this.low) return;
    box(0.2, 0.012, 0.26, cu, 0.612, z1 - 0.62, COL.woodDark);
    this.G.box(0.035, 0.035, 0.035, X(cu), y0 + 0.9, z1 - 0.07, 0xffe2b0);
  }

  /** A small bar: the counter, the shelf of bottles behind it, a light under the counter's edge. */
  bar(p, d) {
    const M = this.M;
    const y0 = d.y;
    const cx = (p.x0 + p.x1) / 2;
    const w = p.x1 - p.x0;
    const dz = p.face === 'z+' ? 1 : -1;
    const zb = dz > 0 ? p.z0 : p.z1;
    const zf = dz > 0 ? p.z1 : p.z0;
    M.box(w, 1.02, 0.34, cx, y0 + 0.51, zf - dz * 0.17, COL.wood);
    M.box(w + 0.06, 0.04, 0.42, cx, y0 + 1.04, zf - dz * 0.19, COL.stone);
    M.box(w, 0.08, 0.02, cx, y0 + 0.06, zf + dz * 0.002, COL.metal);
    this.G.box(w - 0.1, 0.012, 0.02, cx, y0 + 1.0, zf + dz * 0.012, 0xffe2b0);
    // The back: a mirror-dark panel with two shelves.
    M.box(w, 1.9, 0.05, cx, y0 + 0.95, zb + dz * 0.025, COL.woodDark);
    for (const sy of [1.12, 1.46]) {
      M.box(w - 0.1, 0.02, 0.14, cx, y0 + sy, zb + dz * 0.11, COL.steel);
      if (this.low) continue;
      const n = Math.max(4, Math.round((w - 0.2) / 0.11));
      for (let i = 0; i < n; i++) {
        const bh = 0.16 + this.rnd() * 0.1;
        const col = [0x2f5d3a, 0x7a3a22, 0xc9a24a, 0x9fb7c9, 0x3a2a4a, 0xb5121b][Math.floor(this.rnd() * 6)];
        M.box(0.055, bh, 0.055, cx - (w - 0.25) / 2 + ((i + 0.5) / n) * (w - 0.25), y0 + sy + 0.01 + bh / 2, zb + dz * 0.11, col);
      }
    }
    this.G.box(w - 0.2, 0.012, 0.03, cx, y0 + 1.82, zb + dz * 0.07, 0xfff1d6);
    // On the counter: a tray of glasses.
    if (!this.low) {
      M.box(0.3, 0.012, 0.2, cx + w * 0.22, y0 + 1.066, zf - dz * 0.2, COL.steel);
      for (let i = 0; i < 3; i++) M.box(0.045, 0.09, 0.045, cx + w * 0.22 - 0.09 + i * 0.09, y0 + 1.117, zf - dz * 0.2, 0xdfe8f2);
    }
  }

  /** One face of a galley: carts in their bays, the worktop, ovens, cupboards, a light. `at(u, out)` gives (x, z) on the face. */
  galleyFace(u0, u1, y0, at, axis) {
    const M = this.M;
    const gw = u1 - u0;
    const n = Math.max(2, Math.round(gw / 0.32));
    const b = (w, h, t, u, y, out, col) => {
      const q = at(u, out);
      if (axis === 'z') M.box(w, h, t, q[0], y0 + y, q[1], col);
      else M.box(t, h, w, q[0], y0 + y, q[1], col);
    };
    for (let i = 0; i < n; i++) {
      const u = u0 + ((i + 0.5) / n) * gw;
      const cw = gw / n - 0.03;
      b(cw, 0.92, 0.03, u, 0.47, 0.015, 0xaab1b8);
      b(cw * 0.7, 0.025, 0.02, u, 0.86, 0.04, 0x5d6369);
      b(cw - 0.03, 0.3, 0.02, u, 1.32, 0.012, 0x8e959c);
      b(cw * 0.6, 0.16, 0.006, u, 1.32, 0.025, COL.black);
      b(cw - 0.03, 0.28, 0.02, u, 1.72, 0.012, 0xb8bec4);
      if (!this.low) b(0.02, 0.05, 0.012, u, 1.6, 0.03, 0x5d6369);
    }
    b(gw, 0.04, 0.1, (u0 + u1) / 2, 0.97, 0.05, COL.metal);
    const q = at((u0 + u1) / 2, 0.03);
    if (axis === 'z') this.G.box(gw * 0.8, 0.012, 0.03, q[0], y0 + 1.93, q[1], 0xfff1d6);
    else this.G.box(0.03, 0.012, gw * 0.8, q[0], y0 + 1.93, q[1], 0xfff1d6);
  }

  /** A galley: a block of stowage with a working face (or two). */
  galley(p, d) {
    const y0 = d.y;
    const h = Math.min(d.ceil - d.y - 0.3, 2.06);
    this.M.box(p.x1 - p.x0, h, p.z1 - p.z0, (p.x0 + p.x1) / 2, y0 + h / 2, (p.z0 + p.z1) / 2, COL.steel);
    // A galley between the aisles: its sides are the crew's — a jump seat folded up against each, with its headrest and harness.
    if (p.face === 'both') {
      const zc = (p.z0 + p.z1) / 2;
      for (const s of [-1, 1]) {
        const x = s > 0 ? p.x1 : p.x0;
        this.M.box(0.012, h - 0.1, 0.006, x + s * 0.004, y0 + h / 2, zc - 0.33, COL.trim);
        this.M.box(0.012, h - 0.1, 0.006, x + s * 0.004, y0 + h / 2, zc + 0.33, COL.trim);
        this.M.box(0.07, 0.44, 0.42, x + s * 0.035, y0 + 0.72, zc, COL.navy, this.low ? 0 : 0.02, this.low ? 0 : 1);
        this.M.box(0.06, 0.2, 0.3, x + s * 0.03, y0 + 1.42, zc, COL.navy, this.low ? 0 : 0.02, this.low ? 0 : 1);
        if (!this.low) for (const e of [-1, 1]) this.M.box(0.012, 0.5, 0.035, x + s * 0.075, y0 + 1.08, zc + e * 0.1, COL.dark);
      }
    }
    const faces = p.face === 'both' ? ['z-', 'z+'] : [p.face];
    for (const f of faces) {
      if (f === 'z+') this.galleyFace(p.x0 + 0.03, p.x1 - 0.03, y0, (u, out) => [u, p.z1 + out], 'z');
      else if (f === 'z-') this.galleyFace(p.x0 + 0.03, p.x1 - 0.03, y0, (u, out) => [u, p.z0 - out], 'z');
      else if (f === 'x+') this.galleyFace(p.z0 + 0.03, p.z1 - 0.03, y0, (u, out) => [p.x1 + out, u], 'x');
      else this.galleyFace(p.z0 + 0.03, p.z1 - 0.03, y0, (u, out) => [p.x0 - out, u], 'x');
    }
  }

  /** A lavatory (or the crew rest): the module, its door with a handle and the vacant light, the sign over it. */
  lav(p, d) {
    const M = this.M;
    const y0 = d.y;
    const h = Math.min(d.ceil - d.y - 0.3, 2.08);
    M.box(p.x1 - p.x0, h, p.z1 - p.z0, (p.x0 + p.x1) / 2, y0 + h / 2, (p.z0 + p.z1) / 2, COL.wall);
    const f = p.door;
    const axis = f[0] === 'z' ? 'z' : 'x';
    const dirn = f[1] === '+' ? 1 : -1;
    const plane = axis === 'z' ? (dirn > 0 ? p.z1 : p.z0) : dirn > 0 ? p.x1 : p.x0;
    const u = axis === 'z' ? (p.x0 + p.x1) / 2 : (p.z0 + p.z1) / 2;
    const span = axis === 'z' ? p.x1 - p.x0 : p.z1 - p.z0;
    const dw = Math.min(0.62, span - 0.14);
    const b = (w, hh, t, uu, y, out, col, mesher = M) => {
      if (axis === 'z') mesher.box(w, hh, t, uu, y0 + y, plane + dirn * out, col);
      else mesher.box(t, hh, w, plane + dirn * out, y0 + y, uu, col);
    };
    b(dw, 1.9, 0.012, u, 0.97, 0.008, COL.panel);
    b(dw + 0.06, 1.96, 0.006, u, 0.99, 0.004, COL.trim);
    b(0.012, 1.8, 0.004, u, 0.97, 0.016, 0xc8c2b7);
    b(0.025, 0.11, 0.03, u + dw / 2 - 0.08, 1.0, 0.03, 0x6d7278);
    const crew = /CREW/.test(p.label || '');
    if (!crew) b(0.05, 0.025, 0.005, u + dw / 2 - 0.08, 1.14, 0.018, 0x58d68a, this.G);
    else b(0.02, 0.012, 0.005, u + dw / 2 - 0.08, 1.14, 0.018, 0xff5a4a, this.G);
    const lw = crew ? 0.42 : 0.16;
    const lh = crew ? 0.1 : 0.16;
    b(lw + 0.03, lh + 0.03, 0.01, u, h - 0.13, 0.008, 0x30353c);
    const lx = axis === 'z' ? u : plane + dirn * 0.016;
    const lz = axis === 'z' ? plane + dirn * 0.016 : u;
    this.label(crew ? 'crew' : 'wc', lx, y0 + h - 0.13, lz, lw, lh, f);
  }

  /** A wall between two cabins, open at each aisle, a curtain tied back in each opening. */
  bulkhead(p, d) {
    if (p.front) return;
    const M = this.M;
    const y0 = d.y;
    const top = d.ceil;
    const z = p.z;
    let x = p.x0;
    const seg = (a, b) => {
      if (b - a < 0.02) return;
      M.box(b - a, top - y0, 0.07, (a + b) / 2, (y0 + top) / 2, z, COL.wall);
      if (this.low) return;
      for (let px = a + 0.5; px < b - 0.3; px += 0.6) for (const s of [-1, 1]) M.box(0.006, top - y0 - 0.6, 0.006, px, (y0 + top) / 2, z + s * 0.038, COL.trim);
      for (const s of [-1, 1]) M.box(b - a, 0.1, 0.012, (a + b) / 2, y0 + 0.05, z + s * 0.038, COL.shellDark);
    };
    for (const [a, b] of p.gaps) {
      seg(x, a);
      M.box(b - a, top - y0 - 2.05, 0.07, (a + b) / 2, (y0 + 2.05 + top) / 2, z, COL.wall);
      // The curtain, tied back against the opening's outboard edge, under its rail.
      const out = (a + b) / 2 > 0 ? 1 : -1;
      const e = out > 0 ? b : a;
      for (let i = 0; i < (this.low ? 1 : 4); i++) {
        const cw = this.low ? 0.12 : 0.035;
        M.box(cw, 1.96, 0.05 + (i % 2) * 0.03, e - out * (0.02 + cw / 2 + i * 0.035), y0 + 1.0, z + 0.07, i % 2 ? COL.navy : COL.navyLight);
      }
      M.box(b - a, 0.025, 0.025, (a + b) / 2, y0 + 2.02, z + 0.07, COL.shellDark);
      x = b;
    }
    seg(x, p.x1);
  }

  /** A sofa along the wall, facing in. */
  sofa(p, d) {
    const M = this.M;
    const y0 = d.y;
    const dirn = p.face === 'x-' ? -1 : 1;
    const xb = dirn < 0 ? p.x1 : p.x0;
    const w = p.x1 - p.x0;
    const L = p.z1 - p.z0;
    const zc = (p.z0 + p.z1) / 2;
    const r = this.low ? 0 : 0.04;
    const k = this.low ? 0 : 1;
    M.box(w, 0.42, L, (p.x0 + p.x1) / 2, y0 + 0.21, zc, COL.leather, r, k);
    M.box(0.2, 0.5, L, xb + dirn * 0.1, y0 + 0.65, zc, COL.leather, r, k);
    for (const z of [p.z0 + 0.09, p.z1 - 0.09]) M.box(w, 0.24, 0.18, (p.x0 + p.x1) / 2, y0 + 0.52, z, COL.leather, r, k);
    if (this.low) return;
    for (let z = p.z0 + 0.5; z < p.z1 - 0.3; z += 0.75) M.box(0.3, 0.3, 0.1, xb + dirn * 0.3, y0 + 0.58, z, [0x8e3b2f, 0x2c4874, 0xc29a4a][Math.floor(this.rnd() * 3)], 0.04, 1);
  }

  /** A small table on a pedestal. */
  table(p, d) {
    const M = this.M;
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    _m.makeTranslation(cx, d.y + 0.79, cz);
    M.add(new THREE.CylinderGeometry((p.x1 - p.x0) / 2, (p.x1 - p.x0) / 2, 0.035, this.low ? 10 : 20), _m, COL.woodDark);
    _m.makeTranslation(cx, d.y + 0.39, cz);
    M.add(new THREE.CylinderGeometry(0.045, 0.06, 0.78, 8), _m, COL.metal);
    _m.makeTranslation(cx, d.y + 0.015, cz);
    M.add(new THREE.CylinderGeometry(0.2, 0.22, 0.03, this.low ? 10 : 16), _m, COL.metal);
  }

  /** A stair between two decks (or up to the flight deck): the treads, the side walls and the handrails, the wall under its head, the rail across its foot. */
  stair(st) {
    const M = this.M;
    const n = st.steps;
    const run = (st.zHigh - st.zLow) / n;
    const rise = st.rise / n;
    for (let i = 0; i < n; i++) {
      const zc = st.zLow + run * (i + 0.5);
      const top = st.yLow + rise * (i + 1);
      M.box(st.tread * 2, rise, Math.abs(run) + 0.012, 0, top - rise / 2, zc, COL.tread);
      // The nosing: a pale strip along each tread's edge, and (steady) a light under it.
      M.box(st.tread * 2, 0.012, 0.03, 0, top + 0.006, zc - run / 2 + Math.sign(run) * 0.015, 0xbfc5cc);
      if (!this.low) this.G.box(st.tread * 2 - 0.2, 0.008, 0.006, 0, top - 0.03, zc - run / 2 - Math.sign(run) * 0.004, 0xffe6bb);
    }
    const len = Math.abs(st.zHigh - st.zLow);
    const zc = (st.zLow + st.zHigh) / 2;
    const wallTop = st.corridor ? st.yHigh + 2.0 : st.yHigh + st.rail;
    const wt = st.E - st.tread;
    for (const s of [-1, 1]) {
      M.box(wt, wallTop - st.yLow, len, s * (st.tread + wt / 2), (st.yLow + wallTop) / 2, zc, COL.wall);
      if (!st.corridor) M.box(wt + 0.03, 0.035, len, s * (st.tread + wt / 2), wallTop + 0.017, zc, COL.wood);
      // The handrail, along the slope.
      const ang = Math.atan2(st.rise, st.zHigh - st.zLow);
      _q.setFromAxisAngle(_X, -ang);
      _m.compose(_v.set(s * (st.tread - 0.045), (st.yLow + st.yHigh) / 2 + 0.92, zc), _q, _s.set(1, 1, 1));
      M.add(new THREE.BoxGeometry(0.04, 0.04, Math.hypot(len, st.rise)), _m, COL.dark);
    }
    if (st.corridor) {
      // The way up to the flight deck: a ceiling over the steps.
      const yA = st.yLow + 2.08;
      const yB = st.yHigh + 2.0;
      M.quad([-st.E, yA, st.zLow], [st.E, yA, st.zLow], [st.E, yB, st.zHigh], [-st.E, yB, st.zHigh], COL.panel);
      return;
    }
    // Under the stair's head, on the lower deck: its back wall, panelled.
    M.box(st.E * 2, st.rise - 0.02, 0.07, 0, st.yLow + (st.rise - 0.02) / 2, st.zHigh, COL.wall);
    // Over its foot: the well's edge and the rail across it.
    const dz = Math.sign(st.zLow - st.zHigh);
    M.box(st.E * 2, st.yHigh + st.rail - (st.yLow + 2.1), 0.07, 0, (st.yLow + 2.1 + st.yHigh + st.rail) / 2, st.zLow + dz * 0.035, COL.wall);
    M.box(st.E * 2 + 0.03, 0.035, 0.1, 0, st.yHigh + st.rail + 0.017, st.zLow + dz * 0.035, COL.wood);
  }

  /** The flight deck: floor, walls with the windscreen and side windows left open, the panel, the pedestal, the two seats and the pilots. */
  cockpit(c, type, noCaptain = false) {
    const M = this.M;
    const G = this.G;
    const y = c.y;
    const top = c.ceil;
    const hw = c.hw;
    const zf = c.z0;
    const zb = c.z1;
    const grey = 0x6f757c;
    const lining = 0x8a8f96;
    M.quad([-hw, y, zb], [hw, y, zb], [hw, y, zf], [-hw, y, zf], COL.carpet);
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
    M.box(hw * 2, 0.06, 0.52, 0, sill - 0.02, zf + 0.26, COL.black);
    M.box(hw * 2, top - head, 0.06, 0, (head + top) / 2, zf + 0.03, lining);
    for (const px of [-hw * 0.52, 0, hw * 0.52]) M.box(0.06, head - sill + 0.04, 0.06, px, (sill + head) / 2, zf + 0.03, grey);
    M.box(0.62, 0.05, 0.7, 0, top - 0.03, zf + 0.75, grey);
    // Six screens on the panel, the standby instruments, the overhead's switches: steady.
    for (const px of [-hw * 0.72, -hw * 0.42, -0.19, 0.19, hw * 0.42, hw * 0.72]) {
      M.box(0.3, 0.26, 0.012, px, y + 0.72, zf + 0.304, COL.black);
      G.box(0.25, 0.2, 0.004, px, y + 0.72, zf + 0.312, px < -0.3 || px > 0.3 ? 0x2a6a9a : 0x2f7d58);
    }
    if (!this.low) {
      for (let i = 0; i < 18; i++) G.box(0.022, 0.004, 0.022, -0.24 + (i % 6) * 0.096, top - 0.058, zf + 0.5 + Math.floor(i / 6) * 0.2, i % 5 ? 0xbfe6ff : 0xffc94a);
      for (const px of [-0.52, 0.52]) G.box(0.07, 0.07, 0.004, px * (hw / 1.3), y + 0.94, zf + 0.312, 0xdfe8f2);
    }
    // The pedestal with its thrust levers.
    M.box(0.36, 0.62, c.seatZ + 0.3 - (zf + 0.3), 0, y + 0.31, (zf + 0.3 + c.seatZ + 0.3) / 2, grey);
    for (let i = 0; i < 4; i++) M.box(0.035, 0.16, 0.05, -0.105 + i * 0.07, y + 0.7, c.seatZ - 0.25, COL.steel);
    // The seats and the two pilots; a yoke (the 747) or a sidestick (the A380) each.
    for (const s of [-1, 1]) {
      _m.makeScale(1.05, 1, 1).setPosition(s * c.seatX, y, c.seatZ);
      mergeGeo(M, seatGeometry(0x4a5563, true), _m);
      M.box(0.2, 0.14, 0.2, s * c.seatX, y + 0.07, c.seatZ, COL.dark);
      if (type === 'b747') {
        M.box(0.04, 0.55, 0.04, s * c.seatX, y + 0.45, c.seatZ - 0.5, COL.dark);
        M.box(0.34, 0.04, 0.04, s * c.seatX, y + 0.74, c.seatZ - 0.5, COL.black);
        for (const e of [-1, 1]) M.box(0.04, 0.14, 0.04, s * c.seatX + e * 0.17, y + 0.79, c.seatZ - 0.5, COL.black);
      } else M.box(0.035, 0.14, 0.035, s * (c.seatX + 0.42), y + 0.7, c.seatZ - 0.2, COL.black);
      // The captain's seat (the left) is empty when it is the captain who is up and walking (./walk.js).
      if (noCaptain && s < 0) continue;
      const P = seatedPersonGeometry(this.low);
      _m.makeTranslation(s * c.seatX, y, c.seatZ);
      mergeGeo(M, P.clothes, _m, 0xf2f2f2);
      mergeGeo(M, P.legs, _m, 0x1c2230);
      mergeGeo(M, P.skin, _m, SKIN[s > 0 ? 3 : 1]);
      mergeGeo(M, P.hairA, _m, HAIR[s > 0 ? 0 : 3]);
      P.hairB.dispose();
      // Epaulettes: four bars for the captain, three for the first officer.
      for (const e of [-1, 1]) M.box(0.05, 0.012, 0.1, s * c.seatX + e * 0.15, y + 1.045, c.seatZ + 0.1, 0x1c2230);
    }
    // The wall behind, either side of the door, and the door standing open against it.
    for (const s of [-1, 1]) M.box(hw - c.doorHalf, top - y, 0.05, s * (c.doorHalf + (hw - c.doorHalf) / 2), (y + top) / 2, zb - 0.025, lining);
    if (!this.low) {
      M.box(0.04, 1.95, c.doorHalf * 2 - 0.06, c.doorHalf + 0.03, y + 0.98, zb - 0.06 - c.doorHalf, COL.panel);
      M.box(0.02, 0.1, 0.03, c.doorHalf + 0.005, y + 1.0, zb - 2 * c.doorHalf + 0.08, COL.dark);
    }
  }

  /** A real door of the aeroplane, from inside: the frame, the door with its window and handle, EXIT over it. */
  door(dr, d, cabin) {
    const M = this.M;
    const s = dr.x > 0 ? 1 : -1;
    const x = s * (d.W - 0.035);
    const y0 = d.y;
    const h = Math.min(dr.h || 1.93, d.ceil - d.y - 0.75);
    const w = dr.w || 1.07;
    M.box(0.03, h, w, x, y0 + h / 2, dr.z, 0xdfdad0);
    for (const e of [-1, 1]) M.box(0.05, h + 0.05, 0.05, x - s * 0.01, y0 + h / 2, dr.z + e * (w / 2 + 0.025), COL.trim);
    M.box(0.05, 0.05, w + 0.1, x - s * 0.01, y0 + h + 0.025, dr.z, COL.trim);
    // The window, the handle in its recess, the slide's bustle along the foot.
    M.box(0.012, 0.36, 0.26, x - s * 0.02, y0 + h * 0.74, dr.z, COL.trim);
    this.G.box(0.004, 0.3, 0.2, x - s * 0.028, y0 + h * 0.74, dr.z, 0x9fc4e8);
    M.box(0.03, 0.06, 0.34, x - s * 0.035, y0 + h * 0.5, dr.z + 0.1, COL.dark);
    M.box(0.14, 0.34, w - 0.12, x - s * 0.07, y0 + 0.19, dr.z, 0xc9c3b8, this.low ? 0 : 0.03, this.low ? 0 : 1);
    // EXIT, on the lip of the bin over the door where the aisle can read it.
    const ex = cabin ? s * (cabin.binIn - 0.05) : x - s * 0.03;
    const ey = cabin ? cabin.binLow + 0.09 : y0 + h + 0.12;
    M.box(0.012, 0.124, 0.28, ex + s * 0.008, ey, dr.z, COL.black);
    this.label('exit', ex, ey, dr.z, 0.26, 0.104, s > 0 ? 'x-' : 'x+');
  }
}

/* ------------------------------------------------------------------ */
/* The interior                                                        */
/* ------------------------------------------------------------------ */

/**
 * The whole interior of a 747 or an A380. It IS its main deck's cabin
 * (everything passenger/index.js asks a PaxCabin, it answers), with the
 * upper deck, the furniture, the stairs and the flight deck added to it.
 */
export class Interior extends DeckCabin {
  constructor(type, doors, pass, seed = 1, opts = {}) {
    const list = Array.isArray(doors) && doors.length ? doors : doorsFor(type.id) || [];
    const plan = planFor(type.id, doorsFor(type.id) || list);
    if (!plan) throw new Error(`no interior for ${type && type.id}`);
    super(type, list, pass, seed, deckOpts(plan, 'main', { low: !!opts.low }));
    this.interior = true;
    this.noCaptain = !!opts.noCaptain;
    this.plan = plan;
    this.typeId = type.id;
    this.clip = plan.clip;
    this.upper = new DeckCabin(type, list, null, seed + 31, deckOpts(plan, 'upper', { low: !!opts.low, noSeat: true, noCrew: true }));
    this.upper.root.name = 'interior: upper deck';
    this.root.add(this.upper.root);
    this.root.name = 'interior';
    this.fit(seed);
    this.walker = { x: this.aisleX, y: this.y0, z: this.seatZ };
    this.walking = false;
    this.decor = null;
    this.decorOn = false;
    this.decorT = 1;
    this.night = null;
    this.setNight(false);
    this.setFocus(this.seatZ, true);
    this.setDecor(festiveOn());
  }

  /** The furniture, the stairs, the flight deck and the doors: one lit mesh, one of lights, one of screens and signs. */
  fit(seed) {
    const M = new Mesher();
    const G = new Mesher();
    const L = [];
    const F = new Fitter(M, G, L, seeded(seed * 13 + 5), this.low);
    const plan = this.plan;
    for (const p of plan.pieces) {
      const d = plan.decks[p.deck];
      if (typeof F[p.kind] === 'function') F[p.kind](p, d);
    }
    for (const st of plan.stairs) F.stair(st);
    F.cockpit(plan.cockpit, this.typeId, this.noCaptain);
    for (const dr of plan.doors) {
      if (dr.kind !== 'passenger') continue;
      F.door(dr, plan.decks[dr.deck === 'upper' ? 'upper' : 'main'], dr.deck === 'upper' ? this.upper : this);
    }
    // Over a door through a front wall: what is behind it.
    for (const p of plan.pieces) {
      if (p.kind !== 'bulkhead' || !p.front || !p.door) continue;
      const d = plan.decks[p.deck];
      const x = p.solidDoor ? -0.95 : 0;
      M.box(0.5, 0.11, 0.012, x, d.y + 2.16, p.z + 0.032, 0x30353c);
      L.push({ cell: /CREW/.test(p.door) ? 'crew' : 'deck', x, y: d.y + 2.16, z: p.z + 0.04, w: 0.46, h: 0.108, face: 'z+' });
    }
    this.furniture = this.addMesh(M.geometry(), this.mat, 'interior: furniture');
    this.fittings = this.addMesh(G.geometry(), this.glowMat, 'interior: lights');
    this.podPeople = F.people;
    this.labels = L.length;
    this.buildLabels(L);
  }

  /** The screens (first and business) and the signs (lavatory, crew rest, flight deck, EXIT): quads on one canvas. */
  buildLabels(L) {
    const cv = canvas(512, 512);
    if (!cv || !L.length) return;
    this.atlasG = cv.g;
    const tex = new THREE.CanvasTexture(cv.c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.atlasTex = tex;
    this.textures.push(tex);
    const p = [];
    const uv = [];
    for (const q of L) {
      const c = ATLAS[q.cell];
      const u0 = c[0] / 512;
      const u1 = (c[0] + c[2]) / 512;
      const v1 = 1 - c[1] / 512;
      const v0 = 1 - (c[1] + c[3]) / 512;
      const hw = q.w / 2;
      const hh = q.h / 2;
      // The four corners, left to right as seen from the side the quad faces.
      let a;
      let b;
      if (q.face === 'z+') {
        a = [q.x - hw, q.z];
        b = [q.x + hw, q.z];
      } else if (q.face === 'z-') {
        a = [q.x + hw, q.z];
        b = [q.x - hw, q.z];
      } else if (q.face === 'x+') {
        a = [q.x, q.z + hw];
        b = [q.x, q.z - hw];
      } else {
        a = [q.x, q.z - hw];
        b = [q.x, q.z + hw];
      }
      const P0 = [a[0], q.y - hh, a[1]];
      const P1 = [b[0], q.y - hh, b[1]];
      const P2 = [b[0], q.y + hh, b[1]];
      const P3 = [a[0], q.y + hh, a[1]];
      for (const [pt, u, v] of [[P0, u0, v0], [P1, u1, v0], [P2, u1, v1], [P0, u0, v0], [P2, u1, v1], [P3, u0, v1]]) {
        p.push(pt[0], pt[1], pt[2]);
        uv.push(u, v);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
    this.disposables.push(mat);
    this.labelMesh = this.addMesh(g, mat, 'interior: screens and signs');
    this.drawAtlas();
  }

  /** The canvas: the screens' card (the airline's welcome, or the season's greeting while the decorations are up) and the signs. */
  drawAtlas() {
    const g = this.atlasG;
    if (!g) return;
    const text = typeof g.fillText === 'function';
    g.fillStyle = '#0b0e12';
    g.fillRect(0, 0, 512, 512);
    const [cx, cy, cw, ch] = ATLAS.card;
    if (this.decorOn) drawGreeting(g, cx, cy, cw, ch);
    else {
      g.fillStyle = '#0d2a46';
      g.fillRect(cx, cy, cw, ch);
      g.fillStyle = '#123a5e';
      g.fillRect(cx, cy + ch * 0.62, cw, ch * 0.38);
      g.fillStyle = '#8fdcff';
      g.fillRect(cx + 40, cy + ch * 0.6, cw - 80, 3);
      if (text) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#eaf1fb';
        g.font = 'bold 58px "Titillium Web", Arial, sans-serif';
        g.fillText('Welcome aboard', cx + cw / 2, cy + ch * 0.34);
        g.font = '600 26px "Titillium Web", Arial, sans-serif';
        g.fillStyle = '#bfe6ff';
        g.fillText('Films · Music · Flight map', cx + cw / 2, cy + ch * 0.8);
      }
    }
    // The signs.
    const plate = (c, bg) => {
      g.fillStyle = bg;
      g.fillRect(c[0], c[1], c[2], c[3]);
    };
    plate(ATLAS.wc, '#20252c');
    const [wx, wy] = ATLAS.wc;
    g.fillStyle = '#dfe8f2';
    for (const ox of [34, 86]) {
      g.beginPath();
      g.arc(wx + ox, wy + 30, 11, 0, Math.PI * 2);
      g.fill();
      g.fillRect(wx + ox - 13, wy + 46, 26, 34);
      g.fillRect(wx + ox - 10, wy + 80, 8, 28);
      g.fillRect(wx + ox + 2, wy + 80, 8, 28);
    }
    g.fillRect(wx + 58, wy + 14, 3, 94);
    const words = (c, bg, fg, s, size) => {
      plate(c, bg);
      if (!text) return;
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${size}px "Titillium Web", Arial, sans-serif`;
      g.fillText(s, c[0] + c[2] / 2, c[1] + c[3] / 2 + 2);
    };
    words(ATLAS.crew, '#20252c', '#ffd98a', 'CREW REST', 38);
    words(ATLAS.deck, '#20252c', '#dfe8f2', 'FLIGHT DECK', 38);
    words(ATLAS.exit, '#1a1d22', '#ff4b3a', 'EXIT', 38);
    this.atlasTex.needsUpdate = true;
  }

  /* ---- the decorations: up with the game's own holiday setting, and down with it ---- */

  setDecor(on) {
    on = !!on;
    if (on === this.decorOn && (!on || this.decor || this.decorFailed)) return false;
    this.decorOn = on;
    if (on && !this.decor && !this.decorFailed) {
      try {
        this.decor = buildDecor(this);
        this.root.add(this.decor.root);
      } catch (e) {
        // Once: the cabin is whole without them, and this is asked every half second.
        console.warn('[interiors] the decorations did not go up', e);
        this.decor = null;
        this.decorFailed = true;
      }
    }
    if (this.decor) this.decor.root.visible = on;
    this.drawAtlas();
    this.mapKey = null;
    if (this.mapArgs) this.drawMap(...this.mapArgs);
    return true;
  }

  /** Your seat-back map, with the season's greeting along its foot while the decorations are up. */
  drawMap(f, from, to, words = '') {
    this.mapArgs = [f, from, to, words];
    const before = this.mapKey;
    super.drawMap(f, from, to, words);
    if (!this.decorOn || !this.mapG || this.mapKey === before) return;
    const g = this.mapG;
    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;
    g.fillStyle = '#8c1420';
    g.fillRect(2, h - 19, w - 4, 17);
    g.fillStyle = '#1e6a3a';
    g.fillRect(2, h - 21, w - 4, 2);
    if (typeof g.fillText === 'function') {
      g.fillStyle = '#fff4dc';
      g.font = 'bold 11px "Titillium Web", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('Season’s greetings', w / 2, h - 7);
      g.textAlign = 'left';
    }
    this.mapTex.needsUpdate = true;
  }

  /* ---- what the passenger seat and the pilot's walk ask ---- */

  poseCrew(dt, walking) {
    super.poseCrew(dt, walking);
    if (!this.plan) return;
    this.upper.poseCrew(dt, false);
    this.decorT += dt || 0;
    if (this.decorT > 0.5) {
      this.decorT = 0;
      this.setDecor(festiveOn());
    }
  }

  setNight(on) {
    const did = super.setNight(on);
    if (this.upper) this.upper.setNight(on);
    return did;
  }

  setBoarding(f) {
    super.setBoarding(f);
    if (this.upper) this.upper.setBoarding(f);
  }

  /** The rounded seats and the full people are round whoever is looking: on the deck they are on. */
  setFocus(z, force = false) {
    if (!this.upper) return super.setFocus(z, force);
    const up = this.walking && this.walker.y > this.y0 + 1.6;
    const far = 1e5;
    const a = super.setFocus(up ? far : this.walking ? this.walker.z : z, force);
    const b = this.upper.setFocus(up ? this.walker.z : far, force);
    return a || b;
  }

  /** Stand up: in the aisle beside your seat. */
  standAtSeat() {
    this.standAt({ x: this.aisleX, z: this.seatZ, y: this.y0 });
  }

  /** Stand at a spot ({ x, z, y }): on the floor there, pushed clear of anything solid. */
  standAt(spot) {
    const w = this.walker;
    w.x = spot.x;
    w.z = spot.z;
    w.y = spot.y != null ? spot.y : this.y0;
    const fy = floorAt(this.plan, w.x, w.z, w.y);
    if (fy != null) w.y = fy;
    this.walking = true;
    stepWalk(this.plan, w, 1e-4, 0);
    return w;
  }

  sit() {
    this.walking = false;
  }

  /** Walk by (dx, dz) in the aeroplane's frame; the distance really moved. */
  walk(dx, dz) {
    return stepWalk(this.plan, this.walker, dx, dz);
  }

  /** 'cockpit', 'main', 'upper' or 'stair:<id>'. */
  place() {
    return placeOf(this.plan, this.walker);
  }

  /** The walker's eye (cabin coordinates). */
  walkEye(out = new THREE.Vector3()) {
    return out.set(this.walker.x, this.walker.y + WALKER.eye, this.walker.z);
  }

  aisleEye(z, out = new THREE.Vector3()) {
    return this.walking ? this.walkEye(out) : super.aisleEye(z, out);
  }

  clampAisle(z) {
    return this.walking ? this.walker.z : super.clampAisle(z);
  }

  /** Is the point (cabin coordinates) inside something solid, or outside every floor? (The tests' clipping check.) */
  blocked(x, y, z) {
    return !!solidAt(this.plan, x, z, y - WALKER.eye, 0.05) || floorAt(this.plan, x, z, y - WALKER.eye) == null;
  }

  stats() {
    const s = super.stats();
    const P = this.plan;
    const up = this.upper.stats();
    return {
      ...s,
      // The seats that are there (the generic cabin counts every row of the tube).
      seats: P.decks.main.seatRows * this.abreast,
      interior: {
        type: this.typeId,
        decks: Object.values(P.decks).map((d) => ({ id: d.id, y: d.y, length: d.zr - d.zf, width: d.W * 2, seatRows: d.seatRows })),
        stairs: P.stairs.map((st) => ({ id: st.id, rise: st.rise, steps: st.steps })),
        classes: { ...P.classes },
        counts: { ...P.counts },
        doors: P.doors.filter((d) => d.kind === 'passenger').length,
        cockpit: !!P.cockpit,
        upperSeats: P.decks.upper.seatRows * this.upper.abreast,
        upperAboard: up.aboard,
        podPeople: this.podPeople,
        labels: this.labels,
        decor: this.decorOn && !!this.decor && this.decor.root.visible,
        decorStats: this.decor ? { ...this.decor.stats } : null,
        walking: this.walking,
        walker: { ...this.walker },
        place: this.place(),
      },
    };
  }

  dispose() {
    if (this.decor) this.decor.dispose();
    this.decor = null;
    if (this.upper) this.upper.dispose();
    super.dispose();
  }
}

/** Build the interior for a type (the 747 or the A380). */
export function buildInterior(type, doors, pass, seed, opts) {
  return new Interior(type, doors, pass, seed, opts);
}
