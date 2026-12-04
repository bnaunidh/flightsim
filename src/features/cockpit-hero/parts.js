/**
 * The hero cockpit's solid parts as ONE vertex-coloured mesh, like
 * cockpit-deep's Parts, plus parts that MOVE without a draw of their own: a
 * rocker that flips, a key that turns, a handle pulled out. Each such part
 * keeps its own geometry and a pose function; when its state changes, its
 * vertices (a few dozen) are rewritten in place on the CPU and that range is
 * uploaded. Nothing is touched a frame while nothing moves.
 *
 * A part can also be LIT (the switch under the pointer): its colours are
 * mixed towards a highlight, again only its own range.
 */
import * as THREE from '../../vendor/three.module.js';
import { Parts } from '../cockpit-deep/parts.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _c = new THREE.Color();

export class HeroParts extends Parts {
  constructor() {
    super();
    /** Moving parts: { id, start, count, lp, ln, base, pose(t, out), t, want } */
    this.movers = [];
    /** Lit groups: id -> [{ start, count }] */
    this.groups = new Map();
    this._group = null;
  }

  /** What follows (until group(null)) lights up together, under `id`. */
  group(id) {
    this._group = id;
    if (id && !this.groups.has(id)) this.groups.set(id, []);
    return this;
  }

  add(geo, hex, m) {
    const start = this.count;
    super.add(geo, hex, m);
    if (this._group) {
      const list = this.groups.get(this._group);
      const last = list[list.length - 1];
      if (last && last.start + last.count === start) last.count += this.count - start;
      else list.push({ start, count: this.count - start });
    }
    return this;
  }

  /**
   * A part that moves: `geo` in its own frame, placed by `base` and then by
   * `pose(t, out Matrix4)` for its state t (eased to `want`, `rate` per second).
   */
  moving(id, geo, hex, base, pose, t0 = 0, rate = 14) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const lp = g.attributes.position.array.slice();
    const ln = g.attributes.normal.array.slice();
    const start = this.count;
    const m = base.clone().multiply(pose(t0, new THREE.Matrix4()));
    this.add(g, hex, m);
    if (g !== geo) geo.dispose();
    const mv = { id, start, count: this.count - start, lp, ln, base: base.clone(), pose, t: t0, want: t0, rate };
    this.movers.push(mv);
    return mv;
  }

  /** The finished mesh. Keep `this` to move and light its parts. */
  build(material, name) {
    const mesh = this.mesh(material, name);
    if (!mesh) return null;
    this.geo = mesh.geometry;
    this.geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    this.geo.attributes.color.setUsage(THREE.DynamicDrawUsage);
    this.lit = null;
    this._litK = 0;
    return mesh;
  }

  /** The colours as they are now (after any bake), kept as what "unlit" means. */
  keepColours() {
    const c = this.geo && this.geo.attributes.color;
    if (c) this.base = c.array.slice();
  }

  /** Ease every moving part towards its `want`; rewrite the ones that moved. Returns how many moved. */
  step(dt) {
    if (!this.geo) return 0;
    const P = this.geo.attributes.position;
    const N = this.geo.attributes.normal;
    let moved = 0;
    for (const mv of this.movers) {
      if (Math.abs(mv.want - mv.t) < 1e-4) {
        if (mv.t !== mv.want) mv.t = mv.want;
        else continue;
      } else {
        const k = Math.min(1, dt * mv.rate);
        mv.t += (mv.want - mv.t) * k;
        if (Math.abs(mv.want - mv.t) < 0.002) mv.t = mv.want;
      }
      _m.copy(mv.base).multiply(mv.pose(mv.t, new THREE.Matrix4()));
      _nm.getNormalMatrix(_m);
      const a = P.array;
      const b = N.array;
      for (let i = 0; i < mv.count; i++) {
        _v.fromArray(mv.lp, i * 3).applyMatrix4(_m);
        _n.fromArray(mv.ln, i * 3).applyMatrix3(_nm).normalize();
        const j = (mv.start + i) * 3;
        a[j] = _v.x;
        a[j + 1] = _v.y;
        a[j + 2] = _v.z;
        b[j] = _n.x;
        b[j + 1] = _n.y;
        b[j + 2] = _n.z;
      }
      moved++;
      // Only this part's few vertices go up to the GPU.
      if (P.addUpdateRange) {
        P.addUpdateRange(mv.start * 3, mv.count * 3);
        N.addUpdateRange(mv.start * 3, mv.count * 3);
      }
    }
    if (moved) {
      P.needsUpdate = true;
      N.needsUpdate = true;
    }
    return moved;
  }

  /** Light group `id` (null: none), mixed `k` towards `hex`. */
  light(id, hex = 0xffd56a, k = 0.55) {
    if (!this.geo || !this.base) return;
    if (id === this.lit) return;
    const C = this.geo.attributes.color;
    const a = C.array;
    const restore = (gid) => {
      for (const r of this.groups.get(gid) || []) for (let i = r.start * 3; i < (r.start + r.count) * 3; i++) a[i] = this.base[i];
    };
    if (this.lit) restore(this.lit);
    this.lit = id;
    if (id) {
      _c.set(hex);
      for (const r of this.groups.get(id) || []) {
        for (let i = r.start; i < r.start + r.count; i++) {
          const j = i * 3;
          a[j] = this.base[j] + (_c.r * 1.25 - this.base[j]) * k;
          a[j + 1] = this.base[j + 1] + (_c.g * 1.25 - this.base[j + 1]) * k;
          a[j + 2] = this.base[j + 2] + (_c.b * 1.25 - this.base[j + 2]) * k;
        }
      }
    }
    C.needsUpdate = true;
  }
}
