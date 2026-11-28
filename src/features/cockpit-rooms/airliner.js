/**
 * AN AIRLINER'S ROOM, moulded.
 *
 * The flight deck is cut from the aeroplane's own nose (aircraft/cockpit/
 * deck-skin.js): a skin with the panes cut out of it. From the seat that was
 * a sheet with holes in it: every window post a flat dark slab, the side wall
 * one tone from the sill to the floor, the top of the glareshield a bare
 * shelf. This gives the room its sections:
 *
 *   liners     every pane sits in a padded surround that stands in from the
 *              skin: a black gasket at the glass, a trim bead, the pad, and a
 *              joint where two surrounds meet on a post. The posts get depth.
 *   side wall  under the side windows: a padded sill rail to rest an arm on,
 *              then panels in bays between ribs, a rail, the lower panels;
 *              on it what a side wall carries (the mask box, the document
 *              pocket, a torch in its clip)
 *   shelf      the glareshield's top: its seams, and the demist outlets along
 *              the foot of each windscreen (slots on an Airbus, a row of
 *              round nozzles on a Boeing)
 *   brow       what hangs under the windscreens' head on the centre line: the
 *              front of the overhead, where the type has one low enough to
 *              be seen from the seat
 *
 * All of it is laid out in the hull's own (z, s) and stood in from the skin
 * (surface.js), so it follows the wall and cannot come through the hull.
 * `DECKS` holds what differs by type: colours, how proud the pads stand, the
 * outlets, the brow.
 */
import * as THREE from '../../vendor/three.module.js';
import { basis, local } from '../cockpit-deep/parts.js';
import { colour, shade, metric, offsetPoly, polyDist, hullSurface } from './surface.js';
import { wallStrip, sideWall } from './wall.js';
import { loopLiner, cut } from './liner.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

/**
 * What each maker's room looks like, and what a type has of its own.
 * pad / trim: the window surrounds; wall / low: the side wall's panels;
 * rail: the sill rail and the ribs; proud: how far a surround stands in (m);
 * width: how wide it is (m); post: the most of a post one surround covers; header: its width over the
 * windscreen's top edge; ahead: how far ahead of the panel the side wall runs (m); outlets: 'slots' | 'nozzles' | 'grille';
 * brow: degrees over the eye line the overhead's front lip comes down to (0: none).
 */
const MAKERS = {
  airbus: { pad: 0x6f7a86, trim: 0x4d5762, wall: 0x6a7480, low: 0x56606b, rail: 0x39424c, rib: 0x525c67, seam: 0x2c333b, gasket: 0x0b0d0f, proud: 0.03, width: 0.07, post: 0.34, header: 0.17, ahead: 0.8, outlets: 'slots', brow: 0 },
  boeing: { pad: 0x756d5f, trim: 0x524c42, wall: 0x70695c, low: 0x5a5449, rail: 0x35312b, rib: 0x57514a, seam: 0x1a1918, gasket: 0x0c0b0a, proud: 0.034, width: 0.075, post: 0.34, header: 0.17, ahead: 0.8, outlets: 'nozzles', brow: 0 },
  antonov: { pad: 0x4f7a85, trim: 0x355863, wall: 0x54808b, low: 0x3d6570, rail: 0x1f3a42, rib: 0x436b76, seam: 0x142a30, gasket: 0x0a0e0f, proud: 0.03, width: 0.07, post: 0.34, header: 0.17, ahead: 0.45, outlets: 'grille', brow: 0 },
  military: { pad: 0x5d665f, trim: 0x434b46, wall: 0x626b65, low: 0x4b534e, rail: 0x262c29, rib: 0x4c544f, seam: 0x181c1a, gasket: 0x0b0d0c, proud: 0.028, width: 0.065, post: 0.34, header: 0.17, ahead: 0.45, outlets: 'grille', brow: 0 },
  other: { pad: 0x6c7279, trim: 0x4e545b, wall: 0x6a7077, low: 0x555b62, rail: 0x33383e, rib: 0x52585f, seam: 0x1c1d1f, gasket: 0x0c0d0e, proud: 0.03, width: 0.07, post: 0.34, header: 0.17, ahead: 0.8, outlets: 'slots', brow: 0 },
};

export const DECKS = {
  // The A320 and the A321 are one flight deck in life, and here.
  a320: { maker: 'airbus' },
  a321: { maker: 'airbus' },
  // The A350: graphite surrounds and walls, deeper pads.
  // (Its trim is dark too: the trim is the whole wall of each opening, and a pale one made every post pale.)
  a350: { maker: 'airbus', pad: 0x41464d, trim: 0x2c3036, wall: 0x4a5058, low: 0x3a3f46, rail: 0x22262b, rib: 0x6a7078, proud: 0.036 },
  // The A380: warm grey liners over a blue rail, wide posts covered whole.
  a380: { maker: 'airbus', pad: 0x86817a, trim: 0x56524c, wall: 0x7f7b74, low: 0x636059, rail: 0x2c3b52, rib: 0x5d6b80, proud: 0.034 },
  belugaxl: { maker: 'airbus' },
  // The 737's overhead ends low enough that its brow is in the top of the default view; the 747's does not
  // (brought down into the view it was a blob over the standby compass: it keeps a shallow lip, seen head-up).
  b737: { maker: 'boeing', brow: 12.5 },
  b747: { maker: 'boeing', pad: 0x7a7468, wall: 0x777165 },
  dreamlifter: { maker: 'boeing', pad: 0x7a7468, wall: 0x777165 },
  b777: { maker: 'boeing', pad: 0x6d6a66, trim: 0x4a4845, wall: 0x6a6763, low: 0x54514e },
  // The 787: cool charcoal.
  b787: { maker: 'boeing', pad: 0x55585c, trim: 0x36393d, wall: 0x54575b, low: 0x414448, rail: 0x26282b, rib: 0x6b6e72 },
  meridian: { maker: 'boeing', pad: 0x6a7078, trim: 0x4a5058, wall: 0x676d75, low: 0x50565e },
  // The An-225 and the C-5 keep the rooms they shipped with (`off`): moulded, the side window's top surround
  // stopped in mid-air beside the open pane and drew the eye to the twisted post under it (looked at 2026-11-25).
  an225: { maker: 'antonov', off: true },
  c5: { maker: 'military', off: true },
  c17: { maker: 'military', pad: 0x5a6163, trim: 0x3f4648, wall: 0x5f6668, low: 0x484f51 },
  b52: { maker: 'military', pad: 0x535c58, trim: 0x3a423f, wall: 0x58615d, low: 0x434b48 },
  b1b: { maker: 'military', pad: 0x4c5155, trim: 0x34393c, wall: 0x50555a, low: 0x3c4145, proud: 0.024, width: 0.05 },
};

export function deckOf(id) {
  const d = DECKS[id] || { maker: 'other' };
  return { ...MAKERS[d.maker], ...d };
}

function rel(root, o, out = new THREE.Matrix4()) {
  root.updateMatrixWorld(true);
  return out.copy(root.matrixWorld).invert().multiply(o.matrixWorld);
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

/* ------------------------------------------------------------------ *
 * The panes' surrounds
 * ------------------------------------------------------------------ */

/**
 * How wide a surround each edge of each pane can carry: the full width, or
 * half the way to the next pane (the other side's too: the centre post).
 * Returns [{ q, G, ez, es, W: [w x4], joined: [bool x4] }] (metric plane, metres).
 */
export function paneFrames(S, quads, width, post = width, header = width) {
  const { h, k } = S;
  const out = [];
  // The windscreen (the pane furthest forward): over its top edge the surround is the header, wider.
  const ws = quads.reduce((a, q) => (Math.min(...q.quad.map((c) => c[0])) < Math.min(...a.quad.map((c) => c[0])) ? q : a));
  for (const q of quads) {
    const zc = q.quad.reduce((a, c) => a + c[0], 0) / 4;
    const sc = q.quad.reduce((a, c) => a + c[1], 0) / 4;
    const [ez0, es0] = metric(h, zc, sc);
    const ez = ez0 * k;
    const es = es0 * k;
    const G = q.quad.map(([z, s]) => [z * ez, s * es]);
    const others = [];
    for (const o of quads) {
      if (o !== q) others.push(o.quad.map(([z, s]) => [z * ez, s * es]));
      others.push(o.quad.map(([z, s]) => [z * ez, -s * es]));
    }
    const W = [];
    const joined = [];
    for (let i = 0; i < 4; i++) {
      const a = G[i];
      const b = G[(i + 1) % 4];
      let gap = Infinity;
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
        for (const o of others) gap = Math.min(gap, polyDist(p, o));
      }
      // Towards another pane the two surrounds share the post, up to `post` each; elsewhere `width`.
      // (Not the bottom edge: under a pane is its sill, not a post, however near the next pane comes.)
      const near = i !== 0 && gap / 2 <= post + 0.005;
      W.push(near ? gap / 2 : q === ws && i === 2 ? Math.min(header, gap / 2) : Math.min(width, gap / 2));
      joined.push(near);
    }
    // The gap to the nearest other pane at a point of this pane's outline (metric plane): a post is rarely
    // parallel-sided, and a surround of one width down its whole edge left a wedge of bare post where it widens.
    const gapAt = (pt) => {
      let gap = Infinity;
      for (const o of others) gap = Math.min(gap, polyDist(pt, o));
      return gap;
    };
    out.push({ q, G, ez, es, W, joined, header: q === ws, gapAt });
  }
  return out;
}

function liners(room, cp, S, R, D, E, low) {
  const frames = paneFrames(S, R.quads, D.width, D.post, D.header);
  const skin = find(cp, (o) => o.name === 'flight deck skin');
  const ray = new THREE.Raycaster();
  const inset = R.inset * S.k;
  cp.updateMatrixWorld(true);
  const look = { pad: D.pad, trim: D.trim, gasket: D.gasket, proud: D.proud, inset: R.inset * S.k };
  let n = 0;
  room.as('window surround');
  for (const f of frames) {
    // The quad's edges, cut fine enough to follow the hull round.
    const pts = [];
    const W = [];
    const joined = [];
    const K = [];
    const edgeOf = [];
    // The header over the windscreen is widest inboard; towards the outboard corner it comes in to an ordinary
    // surround's width (its full width there stood out past the corner, a sliver against the side window).
    const headerAt = (t) => D.width + (D.header - D.width) * THREE.MathUtils.smoothstep(t, 0.2, 0.6);
    // Each edge's way out of the pane (metric plane).
    const gc = f.G.reduce((acc, g) => [acc[0] + g[0] / 4, acc[1] + g[1] / 4], [0, 0]);
    const out = [0, 1, 2, 3].map((e) => {
      const a = f.G[e];
      const b = f.G[(e + 1) % 4];
      let nx = b[1] - a[1];
      let ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      return (a[0] - gc[0]) * nx + (a[1] - gc[1]) * ny < 0 ? [-nx, -ny] : [nx, ny];
    });
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const len = Math.hypot(f.G[j][0] - f.G[i][0], f.G[j][1] - f.G[i][1]);
      const steps = clamp(Math.ceil(len / (low ? 0.3 : 0.11)), low ? 2 : 3, low ? 4 : 10);
      const sub = cut(f.q.quad[i], f.q.quad[j], steps);
      sub.forEach((pt, n2) => {
        pts.push(pt);
        // On a post: half the way to the next pane, HERE (taken at the middle of this stretch of the edge).
        const t = (n2 + 0.5) / steps;
        // (And never past it anywhere: where another pane laps this edge, the 737's, there is no surround at all.)
        const here = [lerp(f.G[i][0], f.G[j][0], t), lerp(f.G[i][1], f.G[j][1], t)];
        const half = f.gapAt(here) / 2;
        // Where the post tapers to under 9 cm (two panes closing on each other: the 737's lap) the surround stops,
        // square: carried on to the lap it ended in a pointed shard with glass either side of it.
        let w = half < 0.045 ? 0 : f.header && i === 2 ? Math.min(half, headerAt(t)) : f.joined[i] ? Math.min(half, D.post) : Math.min(f.W[i], half);
        /*
         * And only where the room really has skin for it to sit on. The panes as published and the holes
         * as cut are not always the same shape (round the 737's lap the skin is open well past the glass):
         * a pad laid by the panes' arithmetic alone stood there in the open. Asked of the skin itself: rays
         * out through the wall across the pad, both sides of the aeroplane.
         */
        if (w >= 0.016 && skin) {
          for (const k2 of [0.5, 0.92]) {
            const q2 = [here[0] + out[i][0] * w * k2, here[1] + out[i][1] * w * k2];
            for (const side of [1, -1]) {
              const z = q2[0] / f.ez;
              const sg = (side * q2[1]) / f.es;
              const from = S.at(z, sg, inset + 0.06).applyMatrix4(cp.matrixWorld);
              const to = S.at(z, sg, inset - 0.05).applyMatrix4(cp.matrixWorld);
              ray.set(from, to.clone().sub(from).normalize());
              ray.far = from.distanceTo(to);
              if (!ray.intersectObject(skin, false).length) w = 0;
            }
          }
        }
        W.push(w);
        edgeOf.push(i);
        joined.push(f.joined[i]);
        // Over the windscreen's head the pad is thin: it must not take sky from the view ahead.
        // And thin down the centre post (the windscreen's inboard edge): the standby compass and the eye-reference
        // beads hang on its centre line, and a full pad there stood between them and the captain's eye.
        K.push(f.header && i === 2 ? 0.22 : f.header && i === 3 ? 0.3 : 1);
      });
    }
    // A header that cannot run the whole width of the windscreen's head (the 737's: the skin is open part-way
    // along it) is left off: two pieces of pad stopping dead either side of a bare stretch look unfinished.
    if (f.header) {
      const head = [];
      for (let e = 0; e < pts.length; e++) if (edgeOf[e] === 2) head.push(e);
      if (head.some((e) => W[e] < 0.016) && head.some((e) => W[e] >= 0.016)) for (const e of head) W[e] = 0;
    }
    // A stretch of surround shorter than 30 cm between two gaps is a stub: left out (it stood alone in the glass).
    {
      const m = pts.length;
      const lenOf = (e) => Math.hypot((pts[(e + 1) % m][0] - pts[e][0]) * f.ez, (pts[(e + 1) % m][1] - pts[e][1]) * f.es);
      const start = W.findIndex((w) => w < 0.016);
      if (start >= 0) {
        let run = [];
        for (let k2 = 1; k2 <= m; k2++) {
          const e = (start + k2) % m;
          if (W[e] >= 0.016) run.push(e);
          else {
            if (run.length && run.reduce((acc, x) => acc + lenOf(x), 0) < 0.3) for (const x of run) W[x] = 0;
            run = [];
          }
        }
      }
    }
    n += loopLiner(room, S, { pts, W, joined, K }, look, { low, eye: E });
  }
  room.note('window surround', n);
  return frames;
}

/* ------------------------------------------------------------------ *
 * The side wall
 * ------------------------------------------------------------------ */

/** The s range a pane covers at station z (hull units), or null. */
function paneSpan(quad, z) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    if ((a[0] - z) * (b[0] - z) > 0 || a[0] === b[0]) continue;
    const s = a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]);
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return hi > -Infinity ? [lo, hi] : null;
}

/** What the wall beside each pilot carries, ahead of the seat where it is seen. */
function wallFittings(room, S, L, D, wall, low) {
  const { st, at, depthAt } = wall;
  const last = st.length - 1;
  const fiOf = (zl) => {
    for (let i = 0; i < last; i++) if (st[i + 1].zl >= zl) return i + clamp((zl - st[i].zl) / (st[i + 1].zl - st[i].zl || 1), 0, 1);
    return last;
  };
  for (const side of [1, -1]) {
    // The frame of a spot on the wall: x aft along it, y up it, z into the room.
    const frame = (zl, d, t = 0.016) => {
      const fi = fiOf(zl);
      const o = at(side, fi, d, t);
      const ax = at(side, Math.min(last, fi + 0.5), d, t).sub(at(side, Math.max(0, fi - 0.5), d, t)).normalize();
      const up = at(side, fi, d - 0.03, t).sub(at(side, fi, d + 0.03, t)).normalize();
      const nz = new THREE.Vector3().crossVectors(ax, up).normalize();
      const inw = S.inward(st[Math.round(fi)].z, side * st[Math.round(fi)].top);
      if (nz.dot(inw) < 0) {
        ax.negate();
        nz.negate();
      }
      const upo = new THREE.Vector3().crossVectors(nz, ax).normalize();
      return { F: basis(o, ax, upo, nz), fi };
    };
    const zSeat = L.E.z;
    const zFwd = L.zPanel + 0.1;
    const span = zSeat - zFwd;
    // The oxygen mask's box: two doors, the red tab between them.
    {
      const zl = zFwd + span * 0.42;
      const fi = fiOf(zl);
      const d = 0.096 + (depthAt(fi) - 0.096) * 0.2;
      if (depthAt(fi) > 0.4) {
        const { F } = frame(zl, d + 0.06);
        room.as('mask box');
        room.add(new THREE.BoxGeometry(0.2, 0.13, 0.034), 0x2a2e33, local(F, 0, 0, 0.012));
        for (const sx of [-1, 1]) room.add(new THREE.BoxGeometry(0.09, 0.112, 0.008), 0x3b4047, local(F, sx * 0.048, 0, 0.032));
        room.add(new THREE.BoxGeometry(0.022, 0.03, 0.01), 0xb3241c, local(F, 0, -0.03, 0.036));
        if (!low) room.add(new THREE.BoxGeometry(0.06, 0.012, 0.004), 0xe6e2d2, local(F, -0.048, 0.036, 0.0365));
        room.note('mask box');
      }
    }
    // The document pocket, lower down, with what is kept in it.
    {
      const zl = zFwd + Math.min(0.16, span * 0.3);
      const fi = fiOf(zl);
      if (depthAt(fi) > 0.5) {
        const d = 0.096 + (depthAt(fi) - 0.096) * 0.62;
        const { F } = frame(zl, d);
        room.as('document pocket');
        room.add(new THREE.BoxGeometry(0.26, 0.14, 0.03), 0x23262a, local(F, 0, 0, 0.014, 0.1));
        room.add(new THREE.BoxGeometry(0.21, 0.15, 0.006), 0xe8e4d6, local(F, -0.01, 0.03, 0.016, 0.1));
        if (!low) room.add(new THREE.BoxGeometry(0.19, 0.15, 0.006), 0xc9d3dc, local(F, 0.012, 0.018, 0.024, 0.1, 0, 0.03));
        room.note('document pocket');
      }
    }
    // A torch in its clip, under the sill rail.
    if (!low) {
      const zl = zFwd + span * 0.86;
      const { F } = frame(zl, 0.14);
      room.as('torch');
      const body = new THREE.CylinderGeometry(0.014, 0.014, 0.13, 10);
      body.rotateZ(Math.PI / 2);
      room.add(body, 0xd6b01f, local(F, 0, 0, 0.02));
      const head = new THREE.CylinderGeometry(0.02, 0.016, 0.035, 10);
      head.rotateZ(Math.PI / 2);
      room.add(head, 0x1c1f23, local(F, -0.08, 0, 0.02));
      for (const sx of [-0.035, 0.04]) room.add(new THREE.BoxGeometry(0.012, 0.04, 0.03), 0x2a2e33, local(F, sx, 0, 0.012));
      room.note('torch');
    }
  }
}

/* ------------------------------------------------------------------ *
 * The glareshield's top
 * ------------------------------------------------------------------ */

function shelf(room, cp, L, D, K, low) {
  const glare = find(cp, (o) => o.name === 'glareshield');
  if (!glare) return;
  // Its front edge: the windscreens' sills, as the builder laid them (six points across).
  const P = glare.geometry.attributes.position;
  const m = rel(cp, glare);
  const pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m);
    if (v.z < L.zLip - 0.02) pts.push(v.clone());
  }
  if (pts.length < 4) return;
  pts.sort((a, b) => a.x - b.x);
  const front = [];
  for (const p of pts) if (!front.length || p.x - front[front.length - 1].x > 0.01) front.push(p);
  const zFront = (x) => {
    for (let i = 0; i < front.length - 1; i++) {
      if (x <= front[i + 1].x) return lerp(front[i].z, front[i + 1].z, clamp((x - front[i].x) / (front[i + 1].x - front[i].x), 0, 1));
    }
    return front[front.length - 1].z;
  };
  const y = L.yG + 0.0015;
  const x0 = front[0].x;
  const x1 = front[front.length - 1].x;
  const zSeam = L.zLip - (K === 'boeing' ? 0.135 : 0.105);
  const seam = D.seam;
  room.as('shelf seam');
  // One along the foot of the coaming's roll, and one across at each joint in the pad.
  room.add(new THREE.BoxGeometry(x1 - x0 - 0.04, 0.002, 0.004), seam, new THREE.Matrix4().makeTranslation((x0 + x1) / 2, y, zSeam));
  let seams = 1;
  if (!low) {
    for (const fx of [0.2, 0.4, 0.6, 0.8]) {
      const x = lerp(x0, x1, fx);
      const za = zFront(x) + 0.03;
      if (zSeam - za < 0.06) continue;
      room.add(new THREE.BoxGeometry(0.004, 0.002, zSeam - za), seam, new THREE.Matrix4().makeTranslation(x, y, (za + zSeam) / 2));
      seams++;
    }
  }
  room.note('shelf seam', seams);
  // The demist outlets along the foot of each windscreen: between the shelf's front points either side of the centre.
  {
    const mid = front.findIndex((q) => q.x > L.cx);
    const pairs = [];
    if (mid >= 2) pairs.push([front[mid - 1], front[mid - 2]]);
    if (mid >= 0 && mid + 1 < front.length) pairs.push([front[mid], front[mid + 1]]);
    room.as('demist outlet');
    let n = 0;
    for (const [a, b] of pairs) {
      if (a.distanceTo(b) < 0.25) continue;
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      // Aft of the sill, towards the seats.
      const aft = V3(-dir.z, 0, dir.x);
      if (aft.z < 0) aft.negate();
      const F = basis(a.clone().addScaledVector(dir, len * 0.5).addScaledVector(aft, 0.075).setY(y), dir, V3(0, 1, 0), new THREE.Vector3().crossVectors(dir, V3(0, 1, 0)));
      if (D.outlets === 'nozzles') {
        const k = low ? 3 : 5;
        for (let i = 0; i < k; i++) {
          const x = (i - (k - 1) / 2) * (len * 0.62) / (k - 1);
          const ring = new THREE.CylinderGeometry(0.019, 0.022, 0.012, low ? 8 : 14);
          room.add(ring, 0x3a3835, local(F, x, 0.006, 0));
          room.add(new THREE.CylinderGeometry(0.014, 0.014, 0.004, low ? 8 : 12), 0x0d0d0d, local(F, x, 0.0125, 0));
        }
      } else {
        const w = len * (D.outlets === 'grille' ? 0.5 : 0.66);
        room.add(new THREE.BoxGeometry(w, 0.006, 0.034), 0x2b3138, local(F, 0, 0.003, 0));
        room.add(new THREE.BoxGeometry(w - 0.012, 0.002, 0.022), 0x0c0e10, local(F, 0, 0.0065, 0));
        if (!low) {
          const bars = D.outlets === 'grille' ? 9 : 2;
          if (D.outlets === 'grille') for (let i = 0; i < bars; i++) room.add(new THREE.BoxGeometry(0.004, 0.003, 0.022), 0x4a525b, local(F, ((i + 0.5) / bars - 0.5) * (w - 0.02), 0.0075, 0));
          else for (const dz of [-0.005, 0.005]) room.add(new THREE.BoxGeometry(w - 0.014, 0.003, 0.003), 0x4a525b, local(F, 0, 0.0075, dz));
        }
      }
      n++;
    }
    room.note('demist outlet', n);
  }
}

/* ------------------------------------------------------------------ *
 * The overhead's front
 * ------------------------------------------------------------------ */

/**
 * The overhead panel ends, forward, in a fairing that comes down towards the
 * windscreens' head: its face looks aft and down at the crew and carries the
 * dome lights and their knobs. `D.brow` is how low its lip comes, in degrees
 * over the eye line (the top of the default view is about 19): on a 737 and a
 * 747 the lip is in the top of the picture, as the real ones are; elsewhere
 * it is a shallow lip seen only with the head up. It starts clear of the
 * captain's own line ahead.
 */
function brow(room, cp, L, D, E, low) {
  const oh = find(cp, (o) => o.name === 'overhead panel');
  if (!oh) return;
  const P = oh.geometry.attributes.position;
  const m = rel(cp, oh);
  const a = new THREE.Vector3().fromBufferAttribute(P, 0).applyMatrix4(m);
  const b = new THREE.Vector3().fromBufferAttribute(P, 1).applyMatrix4(m);
  const zF = Math.min(a.z, b.z);
  const yF = Math.min(a.y, b.y);
  const reach = 0.075;
  let drop = 0.03;
  if (D.brow) drop = clamp(yF - (E.y + Math.tan(THREE.MathUtils.degToRad(D.brow)) * (E.z - (zF - reach * 0.7))), 0.03, 0.2);
  // Not over the captain's own line ahead, nor the first officer's.
  const xa = Math.max(Math.min(a.x, b.x), E.x + 0.11);
  const xb = Math.min(Math.max(a.x, b.x), 2 * L.cx - E.x - 0.11);
  if (xb - xa < 0.3) return;
  // In the overhead panel's own dark greys: it is the panel's edge, not a piece of the liner.
  const body = colour(D.rail);
  const face = shade(colour(D.rail), 1.5);
  const n = low ? 4 : 10;
  // The section, [z, y, colour, shade]: up at the ceiling, forward over the nose, the lip, then the face back up to the panel's edge.
  const sec = (f) => {
    // The ends are rounded off: the fairing is deepest in the middle.
    const e = 1 - 0.3 * Math.pow(Math.abs(f * 2 - 1), 3);
    const d = drop * e;
    return [
      [zF + 0.02, yF + 0.07, body, 0.8],
      [zF - reach * 0.75, yF + 0.05, body, 0.9],
      [zF - reach, yF - d * 0.45, body, 1],
      [zF - reach * 0.92, yF - d * 0.88, body, 1.1],
      [zF - reach * 0.7, yF - d, face, 1.15],
      [zF - reach * 0.45, yF - d * 0.94, face, 1.05],
      [zF + 0.012, yF - 0.004, face, 0.95],
    ];
  };
  room.as('overhead brow');
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    rows.push(sec(f).map(([z, y, c, k]) => ({ p: V3(lerp(xa, xb, f), y, z), c: shade(c, k) })));
  }
  room.sheet(rows, V3(0, -0.6, 0.8).normalize());
  // Closed at each end.
  for (const [f, sx] of [[0, -1], [1, 1]]) {
    const pts = sec(f);
    const x = lerp(xa, xb, f);
    const mid = pts.reduce((acc, q) => acc.add(V3(x, q[1] / pts.length, q[0] / pts.length)), V3(0, 0, 0)).setX(x);
    room.sheet(pts.map(([z, y, c, k]) => [{ p: V3(x, y, z), c: shade(c, k * 0.8) }, { p: mid.clone(), c: shade(c, 0.7) }]), V3(sx, 0, 0));
  }
  // On its face: two dome lights and the knobs between them (only where the face is deep enough to hold them).
  if (drop > 0.035) {
    const top = V3(0, yF - 0.004, zF + 0.012);
    const bot = V3(0, yF - drop * 0.94, zF - reach * 0.45);
    const up = top.clone().sub(bot).normalize();
    const nrm = new THREE.Vector3().crossVectors(V3(1, 0, 0), up).normalize();
    if (nrm.z < 0) nrm.negate();
    const F = (x, v) => basis(bot.clone().lerp(top, v).setX(x), V3(1, 0, 0), up, nrm);
    const w = xb - xa;
    const cxb = (xa + xb) / 2;
    for (const sx of [-1, 1]) {
      const G = F(cxb + sx * w * 0.3, 0.5);
      room.add(new THREE.BoxGeometry(0.11, Math.min(0.05, drop * 0.4), 0.006), 0x1b1d20, local(G, 0, 0, 0.003));
      room.add(new THREE.BoxGeometry(0.094, Math.min(0.036, drop * 0.3), 0.006), 0xd9d4c2, local(G, 0, 0, 0.006));
    }
    const knobs = low ? 2 : 4;
    for (let i = 0; i < knobs; i++) {
      const G = F(cxb + ((i + 0.5) / knobs - 0.5) * w * 0.3, 0.5);
      const kn = new THREE.CylinderGeometry(0.011, 0.013, 0.016, low ? 8 : 12);
      kn.rotateX(Math.PI / 2);
      room.add(kn, 0x101113, local(G, 0, 0, 0.008));
      if (!low) room.add(new THREE.BoxGeometry(0.003, 0.012, 0.003), 0xe8e8e0, local(G, 0, 0.004, 0.017));
    }
    room.note('brow lights', 2);
  }
  room.note('overhead brow');
}

/* ------------------------------------------------------------------ *
 * The room
 * ------------------------------------------------------------------ */

export function airlinerRoom(cp, room, E, { low = false, force = false } = {}) {
  const L = cp.userData.layout;
  const R = L && L.room;
  if (!R || !R.h || !R.ext) return null;
  const D = deckOf(R.id);
  if (D.off && !force) return null;
  const S = hullSurface(cp, R);
  liners(room, cp, S, R, D, E, low);
  const zOf = (zl) => S.toHull(V3(L.cx, L.E.y, zl)).z;
  // The side windows only: the windscreen stands on the glareshield, which runs to the wall under it.
  const ws = R.quads.reduce((a, q) => (Math.min(...q.quad.map((c) => c[0])) < Math.min(...a.quad.map((c) => c[0])) ? q : a));
  const sides = R.quads.filter((q) => q !== ws);
  const st = wallStrip(
    S,
    {
      // From the nose's wall beside the panel (it is seen past the panel's end) to the aft bulkhead.
      zA: Math.max(R.z0 + 0.04 / S.k, zOf(L.zPanel - 0.8)),
      zB: zOf(L.zBack - 0.04),
      glassAt: (z) => {
        let top = -Infinity;
        for (const q of sides.length ? sides : R.quads) {
          const sp = paneSpan(q.quad, z);
          if (sp) top = Math.max(top, sp[1]);
        }
        return top;
      },
      width: D.width,
      yFloor: L.yFloor,
      zlOf: (z) => L.E.z + (z - zOf(L.E.z)) * S.k,
    },
    low ? 0.16 : 0.07
  );
  /*
   * Ahead of the instrument panel the wall is beside the panel and under the glareshield, unless a side window
   * reaches that far forward (an A320's does). Where none does, the wall's top is kept under the glareshield:
   * carried at the sill's height round a blunt nose with a low shelf (the C-17, the C-5) its sill rail was a
   * dark bar on the nose's skin under the windscreen, attached to nothing.
   */
  for (const x of st) {
    if (x.zl >= L.zPanel - 0.02 || x.carried == null) continue;
    x.top = Math.max(x.top, S.angleAtLocalY(x.z, L.yG - 0.09));
    x.depth = (x.floor - x.top) * x.es;
  }
  // And it runs no further ahead of the panel than `D.ahead`: 80 cm is seen past the panel's end, low down,
  // on an airliner; round a blunt transport's nose (the C-17's) anything past 45 cm is in the view under the
  // windscreen's arch.
  {
    let cut = 0;
    while (cut < st.length - 5 && st[cut].zl < L.zPanel - D.ahead && st[cut].carried != null) cut++;
    if (cut) st.splice(0, cut);
  }
  const wall = sideWall(room, S, st, { inset: R.inset * S.k, zPanel: L.zPanel, D, low });
  wallFittings(room, S, L, D, wall, low);
  shelf(room, cp, L, D, D.maker, low);
  brow(room, cp, L, D, E, low);
  // cockpit-dress's printed strip of padded wall (a flat sheet, its mask box and pocket painted on) is
  // what this wall replaces: not drawn where the wall is moulded.
  cp.traverse((o) => {
    if (o.isMesh && o.name === 'padded sidewall') o.visible = false;
  });
  return D.maker;
}
