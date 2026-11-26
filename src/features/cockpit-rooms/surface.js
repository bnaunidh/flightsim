/**
 * What the room's mouldings are made with.
 *
 * A room is cut from its aeroplane's own hull, so anything moulded onto its
 * walls is written in the hull's own coordinates: `z` along the aeroplane,
 * `s` the angle round the section from the top, and `t` how far in from the
 * outside skin. A part defined that way follows the wall round its curve and
 * can never come through it.
 */
import * as THREE from '../../vendor/three.module.js';
import { Parts } from '../cockpit-deep/parts.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();

/** Parts (one vertex-coloured mesh), plus surfaces that carry a colour per vertex. */
export class Room extends Parts {
  /**
   * A sheet through `rows` (each a row of { p: Vector3, c: Color }, all the
   * same length), smooth-shaded, facing `face` (a direction, taken at the
   * sheet's middle). `hard`: flat-shaded instead.
   */
  sheet(rows, face, { hard = false } = {}) {
    const nr = rows.length;
    const nc = rows[0].length;
    if (nr < 2 || nc < 2) return this;
    const P = (i, j) => rows[i][j].p;
    // Smooth normals: the sum of the faces round each vertex.
    const N = [];
    for (let i = 0; i < nr * nc; i++) N.push(new THREE.Vector3());
    const tris = [];
    for (let i = 0; i < nr - 1; i++) {
      for (let j = 0; j < nc - 1; j++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        for (const t of [[0, 1, 2], [0, 2, 3]]) {
          const [A, B, C] = t.map((x) => q[x]);
          _a.subVectors(P(B[0], B[1]), P(A[0], A[1]));
          _b.subVectors(P(C[0], C[1]), P(A[0], A[1]));
          _n.crossVectors(_a, _b);
          if (_n.lengthSq() < 1e-16) continue;
          tris.push([A, B, C, _n.clone().normalize()]);
          for (const [r, c] of [A, B, C]) N[r * nc + c].add(_n);
        }
      }
    }
    if (!tris.length) return this;
    for (const n of N) n.normalize();
    // Which way round: the middle's normal against the way it should face.
    let dot = 0;
    for (const [, , , fn] of tris) dot += fn.dot(face);
    const flip = dot < 0;
    const start = this.count;
    for (const [A, B, C, fn] of tris) {
      const order = flip ? [A, C, B] : [A, B, C];
      for (const [r, c] of order) {
        const v = rows[r][c];
        const n = hard ? fn : N[r * nc + c];
        this.pos.push(v.p.x, v.p.y, v.p.z);
        this.nor.push(flip ? -n.x : n.x, flip ? -n.y : n.y, flip ? -n.z : n.z);
        this.col.push(v.c.r, v.c.g, v.c.b);
      }
    }
    const added = tris.length * 3;
    const last = this.ranges[this.ranges.length - 1];
    if (last && last.name === this._as) last.count += added;
    else this.ranges.push({ name: this._as, start, count: added });
    this.count += added;
    return this;
  }
}

export const colour = (hex) => new THREE.Color(hex);
export const shade = (c, k) => c.clone().multiplyScalar(k);

/** Metres of skin per unit of z and per radian of s, at (z, s). */
export function metric(h, z, s) {
  const zz = THREE.MathUtils.clamp(z, h.zMin + 0.02, h.zMax - 0.02);
  h.point(zz + 0.01, s, _a);
  h.point(zz - 0.01, s, _b);
  const ez = _a.distanceTo(_b) / 0.02;
  h.point(zz, s + 0.005, _a);
  h.point(zz, s - 0.005, _b);
  return [ez || 1, _a.distanceTo(_b) / 0.01 || 1];
}

/**
 * A convex polygon (points [x, y] in a flat metric plane) with each edge moved
 * out by its own distance: `dists[i]` for the edge from point i to point i+1.
 * The new corners are where the moved edges meet.
 */
export function offsetPoly(P, dists) {
  const n = P.length;
  let cx = 0;
  let cy = 0;
  for (const p of P) {
    cx += p[0] / n;
    cy += p[1] / n;
  }
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = P[i];
    const b = P[(i + 1) % n];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    if ((a[0] - cx) * nx + (a[1] - cy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    lines.push({ p: [a[0] + nx * dists[i], a[1] + ny * dists[i]], d: [b[0] - a[0], b[1] - a[1]] });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i + n - 1) % n];
    const L2 = lines[i];
    const det = L1.d[0] * -L2.d[1] - L1.d[1] * -L2.d[0];
    if (Math.abs(det) < 1e-9) {
      out.push([L2.p[0], L2.p[1]]);
      continue;
    }
    const rx = L2.p[0] - L1.p[0];
    const ry = L2.p[1] - L1.p[1];
    const t = (rx * -L2.d[1] - ry * -L2.d[0]) / det;
    out.push([L1.p[0] + L1.d[0] * t, L1.p[1] + L1.d[1] * t]);
  }
  return out;
}

function segDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-12;
  const t = THREE.MathUtils.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/** How far point `p` is from convex polygon `Q` (0 inside it). */
export function polyDist(p, Q) {
  let sign = 0;
  let inside = true;
  let d = Infinity;
  for (let i = 0; i < Q.length; i++) {
    const a = Q[i];
    const b = Q[(i + 1) % Q.length];
    const c = Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    if (c && sign && c !== sign) inside = false;
    sign = c || sign;
    d = Math.min(d, segDist(p, a, b));
  }
  return inside ? 0 : d;
}

/**
 * The hull as a surface to mould on, in the cockpit's own frame.
 * at(z, s, t): the point `t` metres in from the outside skin at (z, s).
 * inward(z, s): the direction into the room there.
 */
export function hullSurface(cp, room) {
  const { h, k, ext } = room;
  cp.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(cp.matrixWorld).invert().multiply(ext.matrixWorld);
  const u = 1 / k;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const zc = (z) => THREE.MathUtils.clamp(z, h.zMin + 1e-4, h.zMax - 1e-4);
  return {
    h,
    k,
    u,
    at(z, s, t, out = new THREE.Vector3()) {
      h.point(zc(z), s, P);
      h.normal(zc(z), s, N);
      return out.copy(P).addScaledVector(N, -t * u).applyMatrix4(m);
    },
    inward(z, s, out = new THREE.Vector3()) {
      h.normal(zc(z), s, N);
      return out.copy(N).negate().normalize();
    },
    /** A cockpit-frame point -> hull units. */
    toHull: (() => {
      const inv = new THREE.Matrix4().copy(m).invert();
      return (v, out = new THREE.Vector3()) => out.copy(v).applyMatrix4(inv);
    })(),
    /** The angle s at which the wall is at cockpit height `y`, at hull station z. */
    angleAtLocalY(z, y) {
      _c.set(0, y, 0).applyMatrix4(new THREE.Matrix4().copy(m).invert());
      try {
        return h.angleAt(zc(z), _c.y);
      } catch (e) {
        return Math.PI / 2;
      }
    },
  };
}
