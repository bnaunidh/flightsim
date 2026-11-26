/**
 * Small solid parts, many of them, as ONE mesh: every switch, knob, handle and
 * fitting cockpit-deep adds to a room is written into the same vertex-coloured
 * geometry, so a flight deck's three hundred switches cost one draw.
 */
import * as THREE from '../../vendor/three.module.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class Parts {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.count = 0;
    /** What was added, by name: { name: number } (the checks read it). */
    this.made = {};
    /** Which vertices are whose: [{ name, start, count }], in the order added (as() names what follows). */
    this.ranges = [];
    this._as = 'part';
  }

  /** Everything added from here on is `name`'s (until the next as()). */
  as(name) {
    this._as = name;
    return this;
  }

  /** The name of the part vertex `i` belongs to. */
  whose(i) {
    for (const r of this.ranges) if (i >= r.start && i < r.start + r.count) return r.name;
    return '';
  }

  note(name, n = 1) {
    this.made[name] = (this.made[name] || 0) + n;
    return this;
  }

  /** Add `geo` (consumed) in colour `hex`, placed by `m`. */
  add(geo, hex, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position;
    const N = g.attributes.normal;
    _c.set(hex);
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      _n.fromBufferAttribute(N, i);
      if (m) {
        _v.applyMatrix4(m);
        _n.applyMatrix3(_nm).normalize();
      }
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(_c.r, _c.g, _c.b);
    }
    const last = this.ranges[this.ranges.length - 1];
    if (last && last.name === this._as) last.count += P.count;
    else this.ranges.push({ name: this._as, start: this.count, count: P.count });
    this.count += P.count;
    if (g !== geo) g.dispose();
    geo.dispose();
    return this;
  }

  get triangles() {
    return this.count / 3;
  }

  /** The mesh, or null if nothing was added. */
  mesh(material, name) {
    if (!this.count) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.userData.made = this.made;
    mesh.userData.ranges = this.ranges;
    mesh.userData.whose = (i) => this.whose(i);
    return mesh;
  }
}

/** A frame for a part: origin `o`, x along `u`, y along `v`, z along `n` (unit vectors), scaled `s`. */
export function basis(o, u, v, n, s = 1, out = new THREE.Matrix4()) {
  return out.set(u.x * s, v.x * s, n.x * s, o.x, u.y * s, v.y * s, n.y * s, o.y, u.z * s, v.z * s, n.z * s, o.z, 0, 0, 0, 1);
}

const _t = new THREE.Matrix4();
/** `m` then a local move / turn: m * T(x,y,z) * Rx * Ry * Rz. */
export function local(m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const out = m.clone().multiply(_t.makeTranslation(x, y, z));
  if (rx) out.multiply(_t.makeRotationX(rx));
  if (ry) out.multiply(_t.makeRotationY(ry));
  if (rz) out.multiply(_t.makeRotationZ(rz));
  return out;
}

/** A cylinder whose axis is +z (out of a panel), its foot on z = 0. */
export function post(r0, r1, h, seg = 10) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, h / 2);
  return g;
}

/** A raised rim round a `w` x `h` window in the z = 0 plane: `t` wide, `d` proud. 24 triangles. */
export function rim(w, h, t, d) {
  const xo = w / 2 + t;
  const yo = h / 2 + t;
  const xi = w / 2;
  const yi = h / 2;
  const O = [[-xo, -yo], [xo, -yo], [xo, yo], [-xo, yo]];
  const I = [[-xi, -yi], [xi, -yi], [xi, yi], [-xi, yi]];
  const pos = [];
  const quad = (a, b, c, e) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    // Top, outer wall, inner wall.
    quad([O[k][0], O[k][1], d], [O[j][0], O[j][1], d], [I[j][0], I[j][1], d], [I[k][0], I[k][1], d]);
    quad([O[k][0], O[k][1], 0], [O[j][0], O[j][1], 0], [O[j][0], O[j][1], d], [O[k][0], O[k][1], d]);
    quad([I[j][0], I[j][1], 0], [I[k][0], I[k][1], 0], [I[k][0], I[k][1], d], [I[j][0], I[j][1], d]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A tube through `points` (Vector3s), radius `r`. */
export function tube(points, r, segs = 12, radial = 6) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4), segs, r, radial, false);
}

/**
 * A printed sheet (a quad with a 0..1 uv) as a surface to stand parts on, in
 * `root`'s frame: at(u, vDown) is the point under canvas fraction (u, vDown),
 * U / V / N its right, up and outward (towards `eye`) directions, w / h metres.
 */
export function sheetOf(root, mesh, eye) {
  const g = mesh.geometry;
  const P = g && g.attributes.position;
  const T = g && g.attributes.uv;
  if (!P || !T || P.count < 3) return null;
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const corner = (cu, cv) => {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < T.count; i++) {
      const d = (T.getX(i) - cu) ** 2 + (T.getY(i) - cv) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return bd < 0.01 ? new THREE.Vector3().fromBufferAttribute(P, best).applyMatrix4(m) : null;
  };
  const p00 = corner(0, 0);
  const p10 = corner(1, 0);
  const p01 = corner(0, 1);
  const p11 = corner(1, 1);
  if (!p00 || !p10 || !p01 || !p11) return null;
  const U = p10.clone().sub(p00);
  const V = p01.clone().sub(p00);
  const w = U.length();
  const h = V.length();
  if (w < 1e-4 || h < 1e-4) return null;
  U.normalize();
  V.normalize();
  const N = new THREE.Vector3().crossVectors(U, V).normalize();
  const mid = p00.clone().add(p11).multiplyScalar(0.5);
  if (eye && N.dot(_v.copy(eye).sub(mid)) < 0) N.negate();
  return {
    U, V, N, w, h, mid,
    at(u, vDown, out = new THREE.Vector3()) {
      const v = 1 - vDown;
      const a = _v.copy(p00).lerp(p10, u);
      const b = _n.copy(p01).lerp(p11, u);
      return out.copy(a).lerp(b, v);
    },
  };
}
