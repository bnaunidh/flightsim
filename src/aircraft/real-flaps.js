/**
 * REAL MODELS' OWN FLAPS (the owner, 2026-12: "flaps dont change on model, but they work").
 *
 * A downloaded wing is whole: no flap is cut out of it, so under a real skin nothing moved (the
 * game's own flaps lie under it, and drawn below it they hung off its trailing edge as a second
 * one -- real-fit.js deviceFit keeps them hidden). Here the flap panels are cut OUT OF THE REAL
 * WING, once per type when its file is first worn, and moved as that type's do:
 *
 *   cut     each panel is a slice of the wing seen from above: between two span stations, aft of
 *           a hinge line a share of the chord ahead of the trailing edge (REAL_FLAPS, in the real
 *           type's proportions; the wing's own leading and trailing edges are read off its
 *           triangles). Triangles that cross a cut are split, every attribute carried over (the
 *           paint's uv, the detail maps' uv2, the normals), so the paint and the shading do not
 *           move. What is left of the wing is a mesh of its own.
 *   closed  the wing gets a COVE where the panel was (a ceiling under its upper skin, a back wall,
 *           a floor on its lower skin, end walls), the panel a rounded NOSE that lives in the cove
 *           while it is up, and flat end ribs: nothing looks into the wing.
 *   moved   airliners' run aft out of the cove first and then droop (Fowler); a fighter's turn on
 *           their hinge, the round nose turning in the cove. Driven from the game's own flap (its
 *           node's angle), so the rate, a jam and a replay are the game's.
 *   up      with the flaps up the ORIGINAL, uncut wing is drawn (the cut one and its panels are
 *           not): flaps up, the aeroplane is the same triangles as before, to the pixel.
 *
 * Loaded with a real model's file (real-models.js loadRealModel), never at start.
 */
import * as THREE from '../vendor/three.module.js';

/**
 * Per type. `panels`: [from, to, chord share at `from`, at `to`] -- span stations as a share of the
 * half span, and how much of the wing's chord there the flap is (a fifth, [at `from`, at `to`]: its
 * chord in metres instead, where the wing's leading edge belongs to another part of the download, or
 * where the download draws the flap's own edges and the cut follows them). `kind`: 'fowler' (aft and down on
 * tracks, then drooping) or 'hinged' (turning on a hinge at the cut). `angle`: degrees, fully down.
 * `nose`: the part of a Fowler flap that lies under the wing's skin while it is up, as a share of
 * the flap's chord. `ends`: how far the panel's inner and outer ends lean outboard, metres per metre aft.
 */
export const REAL_FLAPS = {
  a320: { kind: 'fowler', angle: 35, panels: [[0.125, 0.365, null, 0.26, [1.05, 1.05]], [0.365, 0.745, 0.26, 0.26]] },
  a321: { kind: 'fowler', angle: 35, panels: [[0.125, 0.365, null, 0.26, [1.05, 1.05]], [0.365, 0.745, 0.26, 0.26]] },
  b737: { kind: 'fowler', angle: 40, panels: [[0.175, 0.33, null, 0.27, [1, 1]], [0.365, 0.72, 0.27, 0.27]] },
  b747: { kind: 'fowler', angle: 30, nose: 0.4, panels: [[0.115, 0.39, null, 0.25], [0.46, 0.69, 0.25, 0.25]] },
  b777: { kind: 'fowler', angle: 30, panels: [[0.11, 0.31, null, 0.25], [0.39, 0.72, 0.25, 0.25]] },
  b787: { kind: 'fowler', angle: 30, panels: [[0.11, 0.3, null, 0.25], [0.37, 0.72, 0.25, 0.25]] },
  a350: { kind: 'fowler', angle: 32, panels: [[0.11, 0.31, null, 0.155], [0.31, 0.72, 0.17, 0.25]] },
  a380: { kind: 'fowler', angle: 32, panels: [[0.105, 0.33, null, 0.24], [0.33, 0.5, 0.24, 0.24], [0.5, 0.66, 0.24, 0.24]] },
  q400: { kind: 'fowler', angle: 35, panels: [[0.1, 0.25, 0.3, 0.3], [0.36, 0.68, 0.3, 0.3]] },
  belugaxl: { kind: 'fowler', angle: 32, panels: [[0.11, 0.31, null, 0.25], [0.31, 0.68, 0.25, 0.25]] },
  c5: { kind: 'fowler', angle: 40, panels: [[0.13, 0.42, 0.24, 0.24], [0.42, 0.7, 0.24, 0.24]] },
  f35b: { kind: 'hinged', angle: 30, panels: [[0.36, 0.84, 0.2, 0.24]] },
  // (the download draws this flap: a groove at its hinge, a gap at either end. The cut runs in them)
  fa18: { kind: 'hinged', angle: 40, ends: [-0.11, -0.055], panels: [[0.2365, 0.6185, 0, 0, [1.665, 1.27]]] },
};

/** How far below the wing's skins the cove's ceiling and floor end (m), and how much deeper than the nose it is. */
const COVE_IN = 0.02;
const COVE_DEEPER = 0.04;
/** A cut edge thinner than this (m) is the trailing edge: nothing to close. */
const THIN = 0.004;
/** Points on a nose's quarter. */
const NOSE_N = 3;

/* ----------------------------------------------------------- the wing -- */

const roleOf = (o, root) => (o.userData && o.userData.role) || (o.parent && o.parent !== root ? o.parent.name : o.name);

/** The wing-role meshes of a template (the ones the flaps are cut from). */
export function wingMeshes(root) {
  const out = [];
  root.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.index && o.geometry.attributes.position && roleOf(o, root) === 'wing' && !o.userData.flapPart) out.push(o);
  });
  return out;
}

/**
 * A mesh's triangles that are more level than upright (a fin, a pylon's side and an end plate are not
 * the wing), read out once: { at: nine numbers each, bins: which of them reach each half metre of x }.
 * Some two hundred slices are taken of a wing; reading every corner for each was most of the cut's time.
 */
let levels = new WeakMap();
const BIN = 0.5;
function levelOf(m) {
  let L = levels.get(m);
  if (L) return L;
  const p = m.geometry.attributes.position;
  const ix = m.geometry.index;
  const n = p.count;
  const v = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    v[i * 3] = p.getX(i);
    v[i * 3 + 1] = p.getY(i);
    v[i * 3 + 2] = p.getZ(i);
  }
  const at = [];
  const bins = new Map();
  for (let t = 0; t + 2 < ix.count; t += 3) {
    const [a, b, c] = [ix.getX(t) * 3, ix.getX(t + 1) * 3, ix.getX(t + 2) * 3];
    const [ux, uy, uz, wx, wy, wz] = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2], v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const ny = uz * wx - ux * wz;
    if (Math.abs(ny) < 0.5 * Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx)) continue;
    const id = at.length;
    for (const q of [a, b, c]) at.push(v[q], v[q + 1], v[q + 2]);
    for (let k = Math.floor(Math.min(v[a], v[b], v[c]) / BIN); k <= Math.floor(Math.max(v[a], v[b], v[c]) / BIN); k++) {
      const bin = bins.get(k);
      if (bin) bin.push(id);
      else bins.set(k, [id]);
    }
  }
  levels.set(m, (L = { at, bins }));
  return L;
}

/** The lifting surfaces cut by the plane x = X: [z0, z1, y at z0, y at z1] pieces of every level triangle. */
function sliceAt(meshes, X) {
  const segs = [];
  for (const m of meshes) {
    const { at, bins } = levelOf(m);
    for (const id of bins.get(Math.floor(X / BIN)) || []) {
      const pts = [];
      for (let e = 0; e < 3; e++) {
        const i = id + e * 3;
        const j = id + ((e + 1) % 3) * 3;
        const d0 = at[i] - X;
        const d1 = at[j] - X;
        if (d0 === 0) pts.push([at[i + 2], at[i + 1]]);
        else if (d0 * d1 < 0) {
          const s = d0 / (d0 - d1);
          pts.push([at[i + 2] + (at[j + 2] - at[i + 2]) * s, at[i + 1] + (at[j + 1] - at[i + 1]) * s]);
        }
      }
      if (pts.length >= 2) segs.push(pts[0][0] < pts[1][0] ? [pts[0][0], pts[1][0], pts[0][1], pts[1][1]] : [pts[1][0], pts[0][0], pts[1][1], pts[0][1]]);
    }
  }
  return segs;
}

/** The runs along z that a slice covers: [z0, z1], joined across gaps of less than `gap`. */
function runsOf(segs, gap = 0.08) {
  const iv = segs.map((s) => [s[0], s[1]]).sort((a, b) => a[0] - b[0]);
  const runs = [];
  for (const [a, b] of iv) {
    const r = runs[runs.length - 1];
    if (r && a - r[1] < gap) r[1] = Math.max(r[1], b);
    else runs.push([a, b]);
  }
  return runs;
}

/**
 * The wing's leading and trailing edge by span station, one side: followed inboard and outboard
 * from 70% of the half span (where there is only the wing: no tailplane, no body) by the run that
 * overlaps the last station's most. -> (|x|) => { le, te } or null.
 */
export function wingOutline(meshes, half, side) {
  const N = 100;
  const at = new Array(N + 1).fill(null);
  const pick = (i, prev) => {
    // (a download's own flap, drawn as a piece of its own a hand's width behind the wing, is the wing)
    const runs = runsOf(sliceAt(meshes, (side * half * i) / N), Math.max(0.08, 0.02 * half));
    let best = null;
    let score = 0;
    for (const r of runs) {
      const s = prev ? Math.min(r[1], prev.te) - Math.max(r[0], prev.le) : r[1] - r[0];
      if (s > score) {
        score = s;
        best = r;
      }
    }
    return best ? { le: best[0], te: best[1] } : null;
  };
  const i0 = Math.round(N * 0.7);
  at[i0] = pick(i0, null);
  if (!at[i0]) return null;
  for (let i = i0 + 1; i <= N; i++) if (!(at[i] = pick(i, at[i - 1]))) break;
  for (let i = i0 - 1; i >= 0; i--) if (!(at[i] = pick(i, at[i + 1]))) break;
  return (x) => {
    // The trailing edge free of a flap-track fairing's spike: the second lowest of five stations about it.
    const i = Math.round((Math.abs(x) / half) * N);
    const near = [];
    for (let k = -2; k <= 2; k++) {
      const s = at[Math.min(N, Math.max(0, i + k))];
      if (s) near.push(s);
    }
    const here = at[Math.min(N, Math.max(0, i))];
    if (!here || near.length < 3) return null;
    // (the edges are swept: each neighbour's is brought to this station along the line through them)
    const f = (Math.abs(x) / half) * N;
    const line = (key) => {
      const a = near[0];
      const b = near[near.length - 1];
      const slope = (b[key] - a[key]) / (near.length - 1);
      const vals = near.map((s, k) => s[key] - slope * (k - (near.length - 1) / 2)).sort((p, q) => p - q);
      const mid = key === 'te' ? vals[1] : vals[vals.length - 2];
      return mid + slope * (f - i);
    };
    return { le: line('le'), te: line('te') };
  };
}

const middle = (list) => list.sort((p, q) => p - q)[list.length >> 1];

/** The wing's edges between two stations as straight lines, by the middle slope of every pair of stations: (key, x) => z. */
function lineOf(edge, xa, xb, step) {
  const at = [];
  for (let x = xa; x <= xb + 1e-6; x += Math.min(step, (xb - xa) / 4)) {
    const e = edge(x);
    if (e) at.push([x, e]);
  }
  if (at.length < 3) return null;
  const line = {};
  for (const key of ['le', 'te']) {
    const slopes = [];
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) slopes.push((at[j][1][key] - at[i][1][key]) / (at[j][0] - at[i][0]));
    const m = middle(slopes);
    line[key] = [m, middle(at.map(([x, e]) => e[key] - m * x))];
  }
  return (key, x) => line[key][0] * x + line[key][1];
}

/**
 * The whole wing's lowest and highest skin at a place seen from above, near the panels' hinges:
 * (x, z) => [lo, hi] or null. What is built inside the wing is kept between the two.
 */
function skinOver(meshes, panels) {
  const CELL = 0.1;
  const bins = new Map();
  const tris = [];
  const reach = panels.map((P) => [P.side < 0 ? -P.x1 - 0.1 : P.x0 - 0.1, P.side < 0 ? -P.x0 + 0.1 : P.x1 + 0.1, Math.min(P.zh0, P.zh1) - Math.max(P.f0, P.f1) * 0.5 - 0.2, Math.max(P.zh0, P.zh1) + 0.1]);
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    for (let t = 0; t + 2 < ix.count; t += 3) {
      const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
      const [ax, az, bx, bz, cx, cz] = [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b), p.getX(c), p.getZ(c)];
      const [x0, x1, z0, z1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(az, bz, cz), Math.max(az, bz, cz)];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      for (const [rx0, rx1, rz0, rz1] of reach) {
        if (x1 < rx0 || x0 > rx1 || z1 < rz0 || z0 > rz1) continue;
        const id = tris.length;
        tris.push(cx, cz, (bz - cz) / d, (cx - bx) / d, (cz - az) / d, (ax - cx) / d, p.getY(a), p.getY(b), p.getY(c));
        for (let i = Math.floor(Math.max(x0, rx0) / CELL); i <= Math.floor(Math.min(x1, rx1) / CELL); i++) {
          for (let k = Math.floor(Math.max(z0, rz0) / CELL); k <= Math.floor(Math.min(z1, rz1) / CELL); k++) {
            const key = i * 65536 + k;
            const bin = bins.get(key);
            if (bin) bin.push(id);
            else bins.set(key, [id]);
          }
        }
      }
    }
  }
  return (x, z) => {
    const bin = bins.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    if (!bin) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const id of bin) {
      const [dx, dz] = [x - tris[id], z - tris[id + 1]];
      const u = tris[id + 2] * dx + tris[id + 3] * dz;
      const v = tris[id + 4] * dx + tris[id + 5] * dz;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * tris[id + 6] + v * tris[id + 7] + (1 - u - v) * tris[id + 8];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    return hi >= lo ? [lo, hi] : null;
  };
}

/* ------------------------------------------------------------ the cut -- */

/** A mesh's triangles as a growing soup: every attribute as plain numbers, new corners appended. */
class Soup {
  constructor(geometry) {
    this.keys = Object.keys(geometry.attributes);
    this.size = this.keys.map((k) => geometry.attributes[k].itemSize);
    this.off = [];
    let w = 0;
    for (const s of this.size) {
      this.off.push(w);
      w += s;
    }
    this.width = w;
    const n = geometry.attributes.position.count;
    this.v = new Array(n * w);
    this.keys.forEach((k, j) => {
      const a = geometry.attributes[k];
      for (let i = 0; i < n; i++) for (let c = 0; c < this.size[j]; c++) this.v[i * w + this.off[j] + c] = a.getComponent(i, c);
    });
    this.count = n;
    this.pos = this.off[this.keys.indexOf('position')];
    this.nor = this.keys.includes('normal') ? this.off[this.keys.indexOf('normal')] : -1;
    this.cuts = []; // per plane: Map edge -> the corner made on it
    this.on = []; // per plane: Set of corners that lie on it
  }
  x(i) {
    return this.v[i * this.width + this.pos];
  }
  y(i) {
    return this.v[i * this.width + this.pos + 1];
  }
  z(i) {
    return this.v[i * this.width + this.pos + 2];
  }
  /** A new corner, between a and b at share s (or from a row of numbers). */
  mix(a, b, s) {
    const w = this.width;
    const i = this.count++;
    for (let c = 0; c < w; c++) this.v[i * w + c] = this.v[a * w + c] + (this.v[b * w + c] - this.v[a * w + c]) * s;
    this.unit(i);
    return i;
  }
  row(values) {
    const i = this.count++;
    for (let c = 0; c < this.width; c++) this.v[i * this.width + c] = values[c];
    return i;
  }
  get(i) {
    return this.v.slice(i * this.width, (i + 1) * this.width);
  }
  unit(i) {
    if (this.nor < 0) return;
    const o = i * this.width + this.nor;
    const l = Math.hypot(this.v[o], this.v[o + 1], this.v[o + 2]) || 1;
    this.v[o] /= l;
    this.v[o + 1] /= l;
    this.v[o + 2] /= l;
  }
  /** A geometry of some of the triangles, on corners of its own. */
  geometry(tris) {
    const map = new Map();
    const index = new Array(tris.length);
    for (let t = 0; t < tris.length; t++) {
      let j = map.get(tris[t]);
      if (j === undefined) map.set(tris[t], (j = map.size));
      index[t] = j;
    }
    const g = new THREE.BufferGeometry();
    this.keys.forEach((k, a) => {
      const s = this.size[a];
      const arr = new Float32Array(map.size * s);
      for (const [i, j] of map) for (let c = 0; c < s; c++) arr[j * s + c] = this.v[i * this.width + this.off[a] + c];
      g.setAttribute(k, new THREE.BufferAttribute(arr, s));
    });
    g.setIndex(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const EPS = 1e-6;
const edgeKey = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);

/**
 * Triangles cut by plane `p` ([nx, ny, nz, d], inside where n.v + d >= 0) -> [inside, outside],
 * new corners shared between the two and between neighbours (soup.cuts[p]).
 */
function split(soup, tris, p, plane) {
  const cache = soup.cuts[p] || (soup.cuts[p] = new Map());
  const on = soup.on[p] || (soup.on[p] = new Set());
  const dist = (i) => {
    const d = plane[0] * soup.x(i) + plane[1] * soup.y(i) + plane[2] * soup.z(i) + plane[3];
    if (Math.abs(d) < EPS) {
      on.add(i);
      return 0;
    }
    return d;
  };
  const inside = [];
  const outside = [];
  const A = [];
  const B = [];
  for (let t = 0; t < tris.length; t += 3) {
    const v = [tris[t], tris[t + 1], tris[t + 2]];
    const d = [dist(v[0]), dist(v[1]), dist(v[2])];
    if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) {
      inside.push(v[0], v[1], v[2]);
      continue;
    }
    if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) {
      outside.push(v[0], v[1], v[2]);
      continue;
    }
    A.length = 0;
    B.length = 0;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (d[i] >= 0) A.push(v[i]);
      if (d[i] <= 0) B.push(v[i]);
      if (d[i] * d[j] < 0) {
        const k = edgeKey(v[i], v[j]);
        let n = cache.get(k);
        if (n === undefined) {
          // (always from the lower corner to the higher: both neighbours make the same one)
          const [lo, hi, dl, dh] = v[i] < v[j] ? [v[i], v[j], d[i], d[j]] : [v[j], v[i], d[j], d[i]];
          n = soup.mix(lo, hi, dl / (dl - dh));
          cache.set(k, n);
          on.add(n);
          // (a corner made on an edge that lies in an earlier cut's plane lies in it too)
          for (const q of soup.on) if (q && q !== on && q.has(lo) && q.has(hi)) q.add(n);
        }
        A.push(n);
        B.push(n);
      }
    }
    for (let i = 1; i + 1 < A.length; i++) inside.push(A[0], A[i], A[i + 1]);
    for (let i = 1; i + 1 < B.length; i++) outside.push(B[0], B[i], B[i + 1]);
  }
  return [inside, outside];
}

/** The corners the cuts put on the edge a-b, in order from a (an edge cut by one plane may be cut again by the next). */
function along(soup, a, b, out = []) {
  const k = edgeKey(a, b);
  for (const cache of soup.cuts) {
    const n = cache && cache.get(k);
    if (n !== undefined) {
      along(soup, a, n, out);
      out.push(n);
      along(soup, n, b, out);
      break;
    }
  }
  return out;
}

/**
 * What is left of the wing, with every corner a cut put on an edge taken up by the triangle on the
 * other side of it too: no triangle's edge passes a neighbour's corner (a hairline of sky).
 */
function mend(soup, tris) {
  const out = [];
  const poly = [];
  for (let t = 0; t < tris.length; t += 3) {
    poly.length = 0;
    let extra = 0;
    for (let i = 0; i < 3; i++) {
      const a = tris[t + i];
      const b = tris[t + ((i + 1) % 3)];
      poly.push(a);
      const n = poly.length;
      along(soup, a, b, poly);
      extra += poly.length - n;
    }
    if (!extra) {
      out.push(tris[t], tris[t + 1], tris[t + 2]);
      continue;
    }
    // Ears with some area first: the corners on an edge are in line with its ends.
    const area = (a, b, c) => {
      const [ux, uy, uz] = [soup.x(b) - soup.x(a), soup.y(b) - soup.y(a), soup.z(b) - soup.z(a)];
      const [vx, vy, vz] = [soup.x(c) - soup.x(a), soup.y(c) - soup.y(a), soup.z(c) - soup.z(a)];
      return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    };
    const ring = poly.slice();
    while (ring.length > 3) {
      let best = -1;
      let bestA = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = area(ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]);
        if (a > bestA) {
          bestA = a;
          best = i;
        }
      }
      if (best < 0) break;
      out.push(ring[(best + ring.length - 1) % ring.length], ring[best], ring[(best + 1) % ring.length]);
      ring.splice(best, 1);
    }
    if (ring.length === 3) out.push(ring[0], ring[1], ring[2]);
  }
  return out;
}

/* ----------------------------------------------------------- closing -- */

/**
 * A cut edge as you look along the plane: the pieces of `tris`' edges that lie on plane `p`,
 * between consecutive corners along `s` (a coordinate in the plane), the highest and the lowest
 * piece over each: [{ s0, s1, top: [row at s0, row at s1], bot: [...] }], rows being whole corners.
 */
function profile(soup, tris, p, sOf, lo = -Infinity, hi = Infinity) {
  const on = soup.on[p];
  if (!on) return [];
  const segs = [];
  const seen = new Set();
  for (let t = 0; t < tris.length; t += 3) {
    for (let i = 0; i < 3; i++) {
      const a = tris[t + i];
      const b = tris[t + ((i + 1) % 3)];
      if (!on.has(a) || !on.has(b)) continue;
      const k = edgeKey(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      const sa = sOf(a);
      const sb = sOf(b);
      if (Math.abs(sa - sb) < 1e-5) continue;
      segs.push(sa < sb ? [a, b, sa, sb] : [b, a, sb, sa]);
    }
  }
  const stops = [...new Set([...segs.flatMap((g) => [g[2], g[3]]), lo, hi].filter((v) => Number.isFinite(v) && v >= lo && v <= hi).map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b);
  const out = [];
  const w = soup.width;
  const rowAt = (g, s) => {
    const f = (s - g[2]) / (g[3] - g[2]);
    const r = new Array(w);
    for (let c = 0; c < w; c++) r[c] = soup.v[g[0] * w + c] + (soup.v[g[1] * w + c] - soup.v[g[0] * w + c]) * f;
    return r;
  };
  const yAt = (g, s) => soup.y(g[0]) + ((soup.y(g[1]) - soup.y(g[0])) * (s - g[2])) / (g[3] - g[2]);
  for (let i = 0; i + 1 < stops.length; i++) {
    const [s0, s1] = [stops[i], stops[i + 1]];
    if (s1 - s0 < 2e-4) continue;
    const mid = (s0 + s1) / 2;
    let top = null;
    let bot = null;
    let yt = -Infinity;
    let yb = Infinity;
    for (const g of segs) {
      if (g[2] > mid || g[3] < mid) continue;
      const y = yAt(g, mid);
      if (y > yt) {
        yt = y;
        top = g;
      }
      if (y < yb) {
        yb = y;
        bot = g;
      }
    }
    if (!top || top === bot || yt - yb < THIN) continue;
    out.push({ s0, s1, top: [rowAt(top, s0), rowAt(top, s1)], bot: [rowAt(bot, s0), rowAt(bot, s1)] });
  }
  return out;
}

/** Faces added to a soup: corners are rows with the place and the normal set. */
class Faces {
  constructor(soup, tris) {
    this.soup = soup;
    this.tris = tris;
  }
  /**
   * A corner like `like` (its paint and detail coordinates), at `at`, facing `n`. `tex`, for a face
   * that leaves the skin ([row at one end of the cut's piece, row at the other, its length, how far
   * across, how far along]): the coordinates run on across the face at the skin's own scale, square
   * to the way they run along the cut. (All alike, a normal map has no direction to work in and
   * the face came out in dark and light stripes.)
   */
  corner(like, at, n, tex) {
    const s = this.soup;
    const r = like.slice();
    r[s.pos] = at.x;
    r[s.pos + 1] = at.y;
    r[s.pos + 2] = at.z;
    if (s.nor >= 0) {
      r[s.nor] = n.x;
      r[s.nor + 1] = n.y;
      r[s.nor + 2] = n.z;
    }
    if (tex) {
      const [r0, r1, L, across, alongIt] = tex;
      for (let j = 0; j < s.keys.length; j++) {
        if (s.size[j] !== 2) continue;
        const o = s.off[j];
        let gx = (r1[o] - r0[o]) / L;
        let gy = (r1[o + 1] - r0[o + 1]) / L;
        if (Math.hypot(gx, gy) < 1e-5) [gx, gy] = [0.05, 0];
        r[o] += -gy * across + gx * alongIt;
        r[o + 1] += gx * across + gy * alongIt;
      }
    }
    return s.row(r);
  }
  /** A triangle of three corners, wound to face `n`. */
  tri(a, b, c, n) {
    const s = this.soup;
    const [ux, uy, uz] = [s.x(b) - s.x(a), s.y(b) - s.y(a), s.z(b) - s.z(a)];
    const [vx, vy, vz] = [s.x(c) - s.x(a), s.y(c) - s.y(a), s.z(c) - s.z(a)];
    const f = (uy * vz - uz * vy) * n.x + (uz * vx - ux * vz) * n.y + (ux * vy - uy * vx) * n.z;
    if (f >= 0) this.tris.push(a, b, c);
    else this.tris.push(a, c, b);
  }
  quad(a, b, c, d, n) {
    this.tri(a, b, c, n);
    this.tri(a, c, d, n);
  }
}

const V = (r, soup) => new THREE.Vector3(r[soup.pos], r[soup.pos + 1], r[soup.pos + 2]);
const NRM = (r, soup, fallback) => (soup.nor >= 0 ? new THREE.Vector3(r[soup.nor], r[soup.nor + 1], r[soup.nor + 2]) : fallback.clone());

/* ---------------------------------------------------------- one panel -- */

/**
 * The planes of one panel, one side: [hinge, inboard, outboard, aft, above, below], each
 * [nx, ny, nz, d] with the panel inside. From above the hinge runs from (x0, zh0) to (x1, zh1).
 */
function planesOf(P) {
  const { side, x0, x1, zh0, zh1, za0, za1, y0, y1, band, ends } = P;
  // The hinge line and the aft limit, as lines in (x, z): z >= zh0 + (zh1 - zh0) (|x| - x0) / (x1 - x0).
  const line = (z0, z1, sign) => {
    const m = (z1 - z0) / (x1 - x0);
    // sign * (z - z0 - m (|x| - x0)) >= 0, |x| = side * x
    const l = Math.hypot(1, m);
    return [(-sign * m * side) / l, 0, sign / l, (sign * (m * x0 - z0)) / l];
  };
  // An end: sign * (|x| - x - lean (z - zh)) >= 0.
  const end = (sign, x, zh, lean) => {
    const n = Math.hypot(1, lean);
    return [(sign * side) / n, 0, (-sign * lean) / n, (sign * (lean * zh - x)) / n];
  };
  // Above and below: either side of the sloping line of the wing (its dihedral) between the two ends.
  const d = (y1 - y0) / (x1 - x0);
  const l = Math.hypot(1, d);
  return [
    line(zh0, zh1, 1),
    end(1, x0, zh0, ends[0]),
    end(-1, x1, zh1, ends[1]),
    line(za0, za1, -1),
    [(d * side) / l, -1 / l, 0, (y0 - d * x0) / l + band],
    [(-d * side) / l, 1 / l, 0, -(y0 - d * x0) / l + band],
  ];
}

/* ------------------------------------------------------- the whole job -- */

/**
 * Cut a template's flaps (once: tpl.flaps). Adds a group (userData.flapSet) to the template -- the cut
 * wing and a pivot group per panel, not drawn until a flap is out -- and marks the whole wing
 * meshes it stands in for (userData.flapWhole); a failure leaves the wing whole. Returns { panels, triangles } or null (no flaps
 * for this type, or the wing could not be read: it stays whole and nothing moves).
 */
export function cutFlaps(id, tpl, spec = REAL_FLAPS[id]) {
  if (tpl.flaps !== undefined) return tpl.flaps;
  tpl.flaps = null;
  try {
    return (tpl.flaps = cut(id, tpl, spec));
  } catch (e) {
    console.warn(`The real ${id}'s flaps could not be cut; its wing stays whole.`, e);
    return null;
  } finally {
    levels = new WeakMap();
  }
}

function cut(id, tpl, spec) {
  if (!spec || !tpl.root) return null;
  const root = tpl.root;
  const sources = wingMeshes(root);
  if (!sources.length) return null;
  root.updateMatrixWorld(true);
  const half = (tpl.extras && tpl.extras.span ? tpl.extras.span : new THREE.Box3().setFromObject(root).max.x * 2) / 2;
  const fowler = spec.kind !== 'hinged';
  const noseShare = spec.nose ?? 0.3;

  // Where each panel is, both sides.
  const panels = [];
  for (const side of [-1, 1]) {
    const edge = wingOutline(sources, half, side);
    if (!edge) return null;
    spec.panels.forEach(([e0, e1, c0, c1, metres], n) => {
      const [x0, x1] = [e0 * half, e1 * half];
      // The edges between a little in from each end, as one line carried out to the ends: at the root
      // the wing runs into the body's fairing, at a kink the two lines meet. The line is the middle one
      // of all the stations' (the Beluga's root reads half its chord at one of them, and a line through
      // the two ends alone turned that flap's hinge 33 degrees across the wing).
      const reach = lineOf(edge, x0 + 0.15 * (x1 - x0), x1 - 0.15 * (x1 - x0), half / 100);
      if (!reach) return;
      const a = { le: reach('le', x0), te: reach('te', x0) };
      const b = { le: reach('le', x1), te: reach('te', x1) };
      const [ch0, ch1] = [a.te - a.le, b.te - b.le];
      // (no share given at the root end: the flap is as deep there as at its outer end, its hinge parallel
      // to the trailing edge, as the inboard flap of a swept wing is -- the root's chord is long, and half fairing)
      const f1 = metres ? metres[1] : c1 * ch1;
      const f0 = metres ? metres[0] : c0 == null ? f1 : c0 * ch0;
      // Aft of the trailing edge: a flap-track fairing's tail goes with the flap; a fighter's tailplane, close behind, does not.
      const m = fowler ? Math.max(1.6, 0.9 * Math.max(f0, f1)) : 0.06;
      panels.push({ side, n, x0, x1, zh0: a.te - f0, zh1: b.te - f1, za0: a.te + m, za1: b.te + m, chord: (f0 + f1) / 2, f0, f1, ends: spec.ends || [0, 0] });
    });
  }
  if (!panels.length) return null;

  // The height of the wing at each panel's ends (for the band the cut is kept to): off the slice there.
  // (the big mesh alone: the scraps real-paint.js moved to the wing from the body are meshes of their
  // own, and a cut that has one skin in each could not be closed)
  const main = [sources.reduce((a, b) => (b.geometry.index.count > a.geometry.index.count ? b : a))];
  for (const P of panels) {
    const yAt = (x, zh) => {
      const segs = sliceAt(main, P.side * x).filter((s) => s[0] <= zh + 0.02 && s[1] >= zh - 0.02);
      if (!segs.length) return null;
      let lo = Infinity;
      let hi = -Infinity;
      for (const s of segs) {
        const f = s[1] - s[0] > 1e-6 ? Math.min(1, Math.max(0, (zh - s[0]) / (s[1] - s[0]))) : 0;
        const y = s[2] + (s[3] - s[2]) * f;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      // (one skin only: the other is the body's there, and a cut through it could not be closed)
      return hi - lo > 0.04 ? [(lo + hi) / 2, hi - lo] : null;
    };
    // An end that lies in the body's own paint (fleet/extra/real-paint.js sorts the wing's root into
    // the fuselage, out to the body's line) or off the wing moves in to where the wing is: up to a
    // quarter of the panel, a step at a time.
    const lineAt = (x) => {
      const f = (x - P.x0) / (P.x1 - P.x0);
      return [P.zh0 + (P.zh1 - P.zh0) * f, P.za0 + (P.za1 - P.za0) * f];
    };
    const step = (P.x1 - P.x0) / 80;
    let [xa, xb] = [P.x0, P.x1];
    let a = null;
    let b = null;
    for (let i = 0; i <= 20 && !(a = yAt(xa + 0.01, lineAt(xa)[0])); i++) xa += step;
    for (let i = 0; i <= 20 && !(b = yAt(xb - 0.01, lineAt(xb)[0])); i++) xb -= step;
    if (!a || !b) {
      P.skip = true;
      continue;
    }
    P.found = { xa, xb, yAt, lineAt };
  }
  const live = panels.filter((P) => !P.skip);
  for (const P of live) {
    // Both sides alike: each end where the further in of the two sides' lies.
    const both = live.filter((q) => q.n === P.n);
    const xa = Math.max(...both.map((q) => q.found.xa));
    const xb = Math.min(...both.map((q) => q.found.xb));
    const [la, lb] = [P.found.lineAt(xa), P.found.lineAt(xb)];
    const a = P.found.yAt(xa + 0.01, la[0]) || [0, 1];
    const b = P.found.yAt(xb - 0.01, lb[0]) || a;
    P.set = { x0: xa, x1: xb, zh0: la[0], zh1: lb[0], za0: la[1], za1: lb[1], y0: a[0], y1: b[0], band: Math.max(0.5, 2.5 * Math.max(a[1], b[1])) };
  }
  for (const P of live) {
    Object.assign(P, P.set);
    P.planes = planesOf(P);
  }
  if (!live.length) return null;
  const skin = skinOver(sources, live);
  // A corner of a cove or a nose kept inside the wing, `inn` from its skins. (Straight ahead of a cut
  // through a flap-track fairing the fairing narrows and rises: the box came out through its sides.)
  const keep = (v, inn) => {
    let lo = -Infinity;
    let hi = Infinity;
    // (the tightest of three places a hand apart: a corner often lies right on a fairing's side)
    for (const dx of [-0.03, 0, 0.03]) {
      const s = skin(v.x + dx, v.z);
      if (!s || s[1] - s[0] < 0.02) continue; // (one sheet: a hole in the other skin)
      lo = Math.max(lo, s[0]);
      hi = Math.min(hi, s[1]);
    }
    if (lo === -Infinity) return v;
    const e = Math.min(fowler ? inn : inn / 4, (hi - lo) * 0.4);
    v.y = hi > lo ? Math.min(hi - e, Math.max(lo + e, v.y)) : (hi + lo) / 2;
    return v;
  };

  const set = new THREE.Group();
  set.name = 'wing'; // (the role its meshes are painted by: real-models.js dress)
  set.userData = { flapSet: true };
  set.visible = false;
  const pivots = live.map((P) => {
    const g = new THREE.Group();
    g.name = 'wing';
    return g;
  });
  let triangles = 0;
  let made = 0;

  for (const mesh of sources) {
    const g0 = mesh.geometry;
    const soup = new Soup(g0);
    let rest = Array.from(g0.index.array);
    const parts = []; // per panel: its triangles
    let any = false;
    live.forEach((P, pi) => {
      // Only what could reach the panel is cut at all.
      const near = [];
      const far = [];
      for (let t = 0; t < rest.length; t += 3) {
        let out = false;
        for (const pl of P.planes) {
          let all = true;
          for (let i = 0; i < 3 && all; i++) {
            const v = rest[t + i];
            if (pl[0] * soup.x(v) + pl[1] * soup.y(v) + pl[2] * soup.z(v) + pl[3] >= -EPS) all = false;
          }
          if (all) {
            out = true;
            break;
          }
        }
        (out ? far : near).push(rest[t], rest[t + 1], rest[t + 2]);
      }
      let inside = near;
      P.planes.forEach((pl, k) => {
        const [i, o] = split(soup, inside, pi * 6 + k, pl);
        inside = i;
        for (const v of o) far.push(v);
      });
      parts[pi] = inside;
      rest = far;
      if (inside.length) any = true;
    });
    if (!any) continue;
    rest = mend(soup, rest);

    // Close the cuts.
    live.forEach((P, pi) => {
      const part = parts[pi];
      if (!part.length) return;
      const up = new THREE.Vector3(0, 1, 0);
      // Along the hinge, inboard to outboard, in (x, z); and forward of it (set right below).
      const hx = P.x1 - P.x0;
      const hz = P.zh1 - P.zh0;
      const hl = Math.hypot(hx, hz);
      const sHinge = (i) => ((Math.abs(soup.x(i)) - P.x0) * hx + (soup.z(i) - P.zh0 - 0) * hz) / hl;
      const fwd = new THREE.Vector3((P.side * hz) / hl, 0, -hx / hl);
      const aftN = fwd.clone().negate();
      const hinge = pi * 6;
      const wingF = new Faces(soup, rest);
      const flapF = new Faces(soup, part);

      // The nose's length at each station: a share of the flap's chord there (Fowler), or half the
      // wing's depth there (hinged: a round nose that turns in place).
      const noseAt = (s, depth) => (fowler ? noseShare * (P.f0 + ((P.f1 - P.f0) * s) / hl) : depth / 2);

      const cutW = profile(soup, rest, hinge, sHinge, 0, hl);
      const cutF = profile(soup, part, hinge, sHinge, 0, hl);
      // Which way the cove and the nose run in from the cut, and the panel runs out. A Fowler flap's:
      // straight ahead, the way its tracks and their fairings lie (square to a swept hinge, a
      // fairing's cove came out through the fairing's side, and two panels on hinges of different
      // sweep ran into each other). A hinged one's: square to its hinge, IN THE WING -- on a swept
      // wing with dihedral, level and forward is also outboard, where the skin is higher (the upper
      // skin's rise along the hinge, fitted over the cut).
      if (fowler) fwd.set(0, 0, -1);
      else {
        let [n, ss, sy, sss, ssy] = [0, 0, 0, 0, 0];
        for (const c of cutF) {
          for (const e of [0, 1]) {
            const [x, y] = [e ? c.s1 : c.s0, V(c.top[e], soup).y];
            n++;
            ss += x;
            sy += y;
            sss += x * x;
            ssy += x * y;
          }
        }
        const den = n * sss - ss * ss;
        fwd.y = ((den > 1e-9 ? (n * ssy - ss * sy) / den : 0) * hz) / hx;
        fwd.normalize();
      }
      aftN.copy(fwd).negate();
      // Along the hinge, as a direction; and how unlike two sections must be for a wall between them.
      const hdir = new THREE.Vector3((P.side * hx) / hl, 0, hz / hl);
      const STEP = 0.002;
      const apart = (a, b) => !a || !b || a.t.distanceTo(b.t) > STEP || a.b.distanceTo(b.b) > STEP;

      // THE WING'S COVE: a ceiling under the upper skin, a back wall, a floor on the lower skin -- and a
      // wall across it at each end and wherever its section steps (a flap-track fairing's side),
      // facing into it.
      const coveAt = (c, e) => {
        const t = V(c.top[e], soup);
        const b = V(c.bot[e], soup);
        const depth = t.distanceTo(b);
        const u = t.clone().sub(b).normalize();
        const len = noseAt(e ? c.s1 : c.s0, depth) + COVE_DEEPER;
        const inn = Math.min(COVE_IN, depth * 0.2);
        const tb = keep(t.clone().addScaledVector(fwd, len).addScaledVector(u, -inn), COVE_IN);
        const bb = keep(b.clone().addScaledVector(fwd, len).addScaledVector(u, inn), COVE_IN);
        // The ceiling and the floor forward from the cut: straight, or in four steps where the skin comes in between.
        const T = [t, tb];
        const B = [b, bb];
        const steps = [[t], [b]];
        let bent = false;
        for (let j = 1; j < 4; j++) {
          [[t, tb], [b, bb]].forEach(([p, q], i) => {
            const v = p.clone().lerp(q, j / 4);
            const y = v.y;
            keep(v, COVE_IN);
            if (Math.abs(v.y - y) > 0.004) bent = true;
            steps[i].push(v);
          });
        }
        steps[0].push(tb);
        steps[1].push(bb);
        return { t, b, u, len, T, B, steps, bent };
      };
      const bend = (q) => {
        if (q.some((s) => s.bent)) for (const s of q) [s.T, s.B] = s.steps;
      };
      const coveWall = (c, e, q, dir) => {
        const n = hdir.clone().multiplyScalar(dir);
        // (every corner painted as the upper skin beside it: the upper and lower skins' paint lie far
        // apart in the map, and a wall drawn from one to the other crossed everything between)
        const at = (v, j) => wingF.corner(c.top[e], v, n, [c.top[0], c.top[1], c.s1 - c.s0, (q.len * j) / (q.T.length - 1), 0]);
        for (let j = 0; j + 1 < q.T.length; j++) wingF.quad(at(q.T[j], j), at(q.T[j + 1], j + 1), at(q.B[j + 1], j + 1), at(q.B[j], j), n);
      };
      let last = null;
      for (const c of cutW) {
        const q = [coveAt(c, 0), coveAt(c, 1)];
        bend(q);
        const L = c.s1 - c.s0;
        const dn = q[0].u.clone().negate();
        const N = q[0].T.length - 1;
        const k = [0, 1].map((e) => {
          const tex = (row, j) => [row[0], row[1], L, (q[e].len * j) / N, 0];
          return {
            T: q[e].T.map((v, j) => wingF.corner(c.top[e], v, dn, j ? tex(c.top, j) : undefined)),
            B: q[e].B.map((v, j) => wingF.corner(c.bot[e], v, q[e].u, j ? tex(c.bot, j) : undefined)),
            wt: wingF.corner(c.top[e], q[e].T[N], aftN, tex(c.top, N)),
            wb: wingF.corner(c.top[e], q[e].B[N], aftN, tex(c.top, N)),
          };
        });
        for (let j = 0; j < N; j++) {
          wingF.quad(k[0].T[j], k[1].T[j], k[1].T[j + 1], k[0].T[j + 1], dn);
          wingF.quad(k[0].B[j + 1], k[1].B[j + 1], k[1].B[j], k[0].B[j], q[0].u);
        }
        wingF.quad(k[0].wt, k[1].wt, k[1].wb, k[0].wb, aftN);
        if (apart(last && last.q, q[0])) {
          if (last) coveWall(last.c, 1, last.q, -1);
          coveWall(c, 0, q[0], 1);
        }
        last = { c, q: q[1] };
      }
      if (last) coveWall(last.c, 1, last.q, -1);

      // THE PANEL'S NOSE, and a rib across it at each end and wherever its section steps.
      const ringAt = (c, e) => {
        const t = V(c.top[e], soup);
        const b = V(c.bot[e], soup);
        const depth = t.distanceTo(b);
        const u = t.clone().sub(b).normalize();
        const len = noseAt(e ? c.s1 : c.s0, depth);
        const hu = depth * (fowler ? 0.55 : 0.5);
        const hd = depth - hu;
        const nt = NRM(c.top[e], soup, u);
        const nb = NRM(c.bot[e], soup, u.clone().negate());
        const pts = []; // [where, facing, like, how far forward, how far in from its skin]
        for (let j = 0; j <= NOSE_N; j++) {
          const a = (j / NOSE_N) * (Math.PI / 2);
          pts.push([t.clone().addScaledVector(fwd, len * Math.sin(a)).addScaledVector(u, -hu * (1 - Math.cos(a))), nt.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a) * Math.max(0.3, hu / len)).normalize(), 0, len * Math.sin(a), hu * (1 - Math.cos(a))]);
        }
        for (let j = NOSE_N; j >= 0; j--) {
          const a = (j / NOSE_N) * (Math.PI / 2);
          pts.push([b.clone().addScaledVector(fwd, len * Math.sin(a)).addScaledVector(u, hd * (1 - Math.cos(a))), nb.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a) * Math.max(0.3, hd / len)).normalize(), 1, len * Math.sin(a), hd * (1 - Math.cos(a))]);
        }
        // (inside the wing at rest, a little further in than the cove)
        pts.forEach((p, j) => j && j < pts.length - 1 && keep(p[0], COVE_IN * 1.5));
        return { t, b, u, len, depth, pts };
      };
      const likeOf = (c, e, which) => (which ? c.bot[e] : c.top[e]);
      const texOf = (c, which, a, b) => (which ? [c.bot[0], c.bot[1], c.s1 - c.s0, a, b] : [c.top[0], c.top[1], c.s1 - c.s0, a, b]);
      const noseRib = (c, e, r, dir) => {
        const n = hdir.clone().multiplyScalar(dir);
        const ring = r.pts.map(([p, , , a, b]) => flapF.corner(c.top[e], p, n, texOf(c, 0, a, b)));
        for (let j = 1; j + 1 < ring.length; j++) flapF.tri(ring[0], ring[j], ring[j + 1], n);
      };
      let sumDepth = 0;
      let sumNose = 0;
      let sMid = 0;
      let weight = 0;
      const sumMid = new THREE.Vector3();
      const mids = [];
      let lastN = null;
      for (const c of cutF) {
        const r = [ringAt(c, 0), ringAt(c, 1)];
        // (along the arc from the skin, so the detail maps' coordinates run on round the nose)
        const ring = r.map((rr, e) => rr.pts.map(([p, n, which, a, b]) => flapF.corner(likeOf(c, e, which), p, n, texOf(c, which, a + b, 0))));
        const mid = r[0].t.clone().add(r[0].b).multiplyScalar(0.5);
        for (let j = 0; j + 1 < ring[0].length; j++) {
          if (j === NOSE_N) continue; // the tip: both halves end on the same point
          const out = r[0].pts[j][0].clone().add(r[0].pts[j + 1][0]).multiplyScalar(0.5).sub(mid);
          flapF.quad(ring[0][j], ring[1][j], ring[1][j + 1], ring[0][j + 1], out);
        }
        if (apart(lastN && lastN.r, r[0])) {
          if (lastN) noseRib(lastN.c, 1, lastN.r, 1);
          noseRib(c, 0, r[0], -1);
        }
        lastN = { c, r: r[1] };
        for (const e of [0, 1]) {
          const w = (c.s1 - c.s0) * 0.5;
          const m = r[e].t.clone().add(r[e].b).multiplyScalar(0.5);
          sumDepth += r[e].depth * w;
          sumNose += r[e].len * w;
          sumMid.addScaledVector(m, w);
          sMid += (e ? c.s1 : c.s0) * w;
          mids.push([e ? c.s1 : c.s0, m]);
          weight += w;
        }
      }
      if (lastN) noseRib(lastN.c, 1, lastN.r, 1);

      // THE ENDS, aft of the hinge: the panel's ribs, and the wall of the wing beside it.
      for (const [k, dir] of [[1, -1], [2, 1]]) {
        const zOf = (i) => soup.z(i);
        const n = new THREE.Vector3(P.side * dir, 0, 0);
        for (const [faces, tris, nn] of [[flapF, part, n], [wingF, rest, n.clone().negate()]]) {
          for (const c of profile(soup, tris, hinge + k, zOf)) {
            faces.quad(faces.corner(c.top[0], V(c.top[0], soup), nn), faces.corner(c.top[1], V(c.top[1], soup), nn), faces.corner(c.top[1], V(c.bot[1], soup), nn), faces.corner(c.top[0], V(c.bot[0], soup), nn), nn);
          }
        }
      }

      const closed = Math.min(cutW.reduce((n, c) => n + c.s1 - c.s0, 0), cutF.reduce((n, c) => n + c.s1 - c.s0, 0)) / hl;
      P.closed = Math.max(P.closed ?? 0, closed);
      // Where it turns: the middle of the cut (hinged), or under the nose's tip (Fowler).
      if (weight > 0 && (!P.frame || weight > P.frame.weight)) {
        const depth = sumDepth / weight;
        const nose = sumNose / weight;
        const mid = sumMid.multiplyScalar(1 / weight);
        // The hinge's own line: through the middles of the cut, fitted over its whole length (an end
        // can sit on a root fairing or a fairing's bump).
        const axis = new THREE.Vector3();
        for (const [s0, m] of mids) axis.addScaledVector(m.clone().sub(mid), s0 - sMid / weight);
        axis.normalize();
        if (axis.x < 0) axis.negate();
        const pivot = mid.clone();
        if (fowler) pivot.addScaledVector(fwd, nose).addScaledVector(up, -depth / 2);
        P.frame = { pivot: pivot.toArray(), axis: axis.toArray(), aft: aftN.toArray(), nose, depth, weight };
      }
    });

    // The cut wing and the panels, as meshes of their own on the wing's material.
    const add = (tris, parent, name) => {
      const g = soup.geometry(tris);
      Object.defineProperty(g, 'detailFrom', { value: g0.detailFrom || g0 });
      const m = new THREE.Mesh(g, mesh.material);
      m.name = name;
      m.userData = { role: 'wing', flapPart: true };
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      triangles += tris.length / 3;
      return m;
    };
    add(rest, set, 'wing');
    live.forEach((P, pi) => {
      if (parts[pi].length) {
        add(parts[pi], pivots[pi], 'real flap');
        made++;
      }
    });
    mesh.userData.flapWhole = true;
  }
  if (!made) return null;

  const rad = ((spec.angle || 35) * Math.PI) / 180;
  live.forEach((P, pi) => {
    const g = pivots[pi];
    if (!g.children.length || !P.frame) return;
    // travel: how far aft the tracks carry it (the nose all but clear of the cove), and how far down.
    const travel = fowler ? P.frame.nose * (spec.travel ?? 0.75) : 0;
    g.userData = { flap: { side: P.side, n: P.n, kind: fowler ? 'fowler' : 'hinged', angle: rad, travel, drop: fowler ? P.frame.depth * 0.25 : 0, pivot: P.frame.pivot, axis: P.frame.axis, aft: P.frame.aft, x0: P.x0, x1: P.x1, chord: P.chord, closed: P.closed } };
    set.add(g);
  });
  root.add(set);
  return { panels: set.children.filter((c) => c.userData.flap).length, triangles, spec };
}

/* -------------------------------------------------------------- moving -- */

const _q = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();

/** A panel's pose with the flaps at k (0 up, 1 fully down): where its pivot group goes. */
export function poseFlap(node, k) {
  const f = node.userData.flap;
  if (!f) return;
  const kk = Math.min(1, Math.max(0, k));
  // Fowler: out on the tracks first (most of the travel by the first notch), drooping as it goes.
  const run = 1 - (1 - kk) * (1 - kk);
  const angle = f.angle * (f.kind === 'fowler' ? Math.pow(kk, 1.35) : kk);
  _a.fromArray(f.axis);
  _q.setFromAxisAngle(_a, angle);
  _p.fromArray(f.pivot);
  _t.fromArray(f.aft).multiplyScalar(f.travel * run);
  _t.y -= f.drop * run;
  // v -> pivot + t + R (v - pivot)
  node.quaternion.copy(_q);
  node.position.copy(_p).applyQuaternion(_q).negate().add(_p).add(_t);
}

const FLAP_NODE = /^(inboard |outboard |fowler |trailing edge )?flaps?$/i;

/**
 * The flaps of one aeroplane's skin (a copy of the template): which nodes move, which of the
 * game's own flaps each side follows. Null if the type has none cut.
 */
export function rigFlaps(model, airframe, skin) {
  const set = skin.children.find((c) => c.userData && c.userData.flapSet);
  if (!set) return null;
  const wholes = [];
  skin.traverse((o) => {
    if (o.isMesh && o.userData.flapWhole) wholes.push(o);
  });
  const panels = set.children.filter((c) => c.userData && c.userData.flap);
  if (!panels.length || !wholes.length) return null;
  // The game's own flap nodes, by side: theirs is the angle (0.6 rad fully down; fleet/aircraft-core.js).
  const own = { '-1': null, 1: null };
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  (airframe || model).traverse((n) => {
    if (n === skin || !FLAP_NODE.test(n.name || '') || n.isMesh) return;
    for (let p = n.parent; p && p !== model; p = p.parent) if (p === skin) return;
    const x = _p.setFromMatrixPosition(n.matrixWorld).applyMatrix4(inv).x;
    const s = x < 0 ? -1 : 1;
    if (!own[s]) own[s] = n;
  });
  return { set, wholes, panels, own, k: [0, 0], out: false };
}

/** real-models.js's hidden layer: what the skin covers is moved there. */
const HIDDEN_LAYER = 31;

/**
 * Each frame, after the skin is put on or away (real-models.js hookUpdate): the real wing's own
 * panels where the game's flaps are, and which wing is drawn; or, on a type whose built-in flaps
 * lie on its real wing (real-fit.js deviceFit: rm.flaps), those drawn below it once they are out.
 */
export function driveFlaps(model, rm, ac) {
  const flapsOut = rm.on && ((ac && ac.flaps) || 0) > 0.02;
  if (flapsOut !== rm.flapsOut) {
    rm.flapsOut = flapsOut;
    for (const o of rm.flaps) {
      if (flapsOut) o.layers.set(0);
      else if (rm.on) o.layers.set(HIDDEN_LAYER);
    }
  }
  if (rm.wing === undefined) rm.wing = rigFlaps(model, model, rm.skin);
  const rig = rm.wing;
  if (!rig) return;
  let any = false;
  for (const s of [-1, 1]) {
    const n = rig.own[s];
    let k = n ? Math.min(1, Math.max(0, n.rotation.x / 0.6)) : Math.min(1, Math.max(0, (ac && ac.flaps) || 0));
    if (k < 0.004) k = 0;
    const i = s < 0 ? 0 : 1;
    if (k > 0) any = true;
    if (Math.abs(k - rig.k[i]) < 1e-5) continue;
    rig.k[i] = k;
    for (const p of rig.panels) if (p.userData.flap.side === s) poseFlap(p, k);
  }
  if (any !== rig.out) {
    rig.out = any;
    rig.set.visible = any;
    for (const w of rig.wholes) w.visible = !any;
  }
}
