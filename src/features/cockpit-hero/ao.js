/**
 * AMBIENT OCCLUSION, baked once into the room's vertex colours: corners,
 * creases and the gaps between parts go darker, the way light that bounces
 * round a cabin cannot reach into them. cockpit-deep's window light says how
 * much daylight each surface sees from the glass; this says how much of the
 * room around it is in the way, a hand's span out.
 *
 * Headless and cheap, no GPU, no ray-triangle tests: every opaque triangle of
 * the room is scattered into a voxel grid (3 cm cells round the seat); then for
 * each vertex a fan of short rays in the hemisphere over its normal steps
 * through the grid, and what they meet, nearer counting more, is its
 * occlusion. The normal is turned to face the eye first: the room is seen from
 * the seat, and a wall's winding is not to be trusted (canopy.js draws both
 * sides). A mesh of a few big triangles takes its average, all over, so no
 * dark wedge runs across it (as bake.js does).
 *
 * Worked out once, the first time the player sits in the hero cockpit; about
 * 40-90 ms on an M1 for a light aeroplane. Nothing a frame.
 */
import * as THREE from '../../vendor/three.module.js';

export const AO = Object.freeze({
  cell: 0.03,
  /** Metres: how far the rays look. */
  reach: 0.22,
  rays: 14,
  lowRays: 8,
  /** How dark a fully enclosed vertex goes (the share of its colour taken away). */
  strength: 0.72,
  coarse: 60,
  fine: 260,
});

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();

/** Directions over +z, cosine-weighted, the same every time (a fixed spiral). */
function fan(n) {
  const out = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n);
    const a = i * g;
    out.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(Math.max(0, 1 - r * r))));
  }
  return out;
}

/** The meshes that occlude: opaque, drawn (layer 0), not a screen. */
function occluders(cp) {
  const out = [];
  cp.traverse((o) => {
    if (!o.isMesh || !o.visible || !(o.layers.mask & 1) || o.isInstancedMesh) return;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || m.depthWrite === false) return;
    if (/glass|rain|visor|pilot/i.test(o.name || '') || m.name === 'pilot') return;
    if (o.isSkinnedMesh) return;
    if (!o.geometry || !o.geometry.attributes.position) return;
    out.push(o);
  });
  return out;
}

/** The grid: a box round the eye in the cockpit's frame. */
export function voxelise(cp, E, { half = [0.85, 0.75, 1.3], cell = AO.cell } = {}) {
  const min = new THREE.Vector3(E.x - half[0], E.y - half[1] - 0.45, E.z - half[2]);
  const nx = Math.ceil((half[0] * 2) / cell);
  const ny = Math.ceil((half[1] * 2 + 0.45) / cell);
  const nz = Math.ceil((half[2] * 2) / cell);
  const grid = new Uint8Array(nx * ny * nz);
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  let tris = 0;
  const mark = (p) => {
    const i = Math.floor((p.x - min.x) / cell);
    const j = Math.floor((p.y - min.y) / cell);
    const k = Math.floor((p.z - min.z) / cell);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return;
    grid[(k * ny + j) * nx + i] = 1;
  };
  for (const o of occluders(cp)) {
    const g = o.geometry;
    const P = g.attributes.position;
    const I = g.index;
    _m.multiplyMatrices(inv, o.matrixWorld);
    const n = I ? I.count : P.count;
    for (let t = 0; t + 2 < n; t += 3) {
      _a.fromBufferAttribute(P, I ? I.getX(t) : t).applyMatrix4(_m);
      _b.fromBufferAttribute(P, I ? I.getX(t + 1) : t + 1).applyMatrix4(_m);
      _c.fromBufferAttribute(P, I ? I.getX(t + 2) : t + 2).applyMatrix4(_m);
      // Scatter samples across the triangle closer than a cell apart.
      const l = Math.max(_a.distanceTo(_b), _b.distanceTo(_c), _c.distanceTo(_a));
      const s = Math.min(60, Math.max(1, Math.ceil(l / (cell * 0.7))));
      for (let i = 0; i <= s; i++) {
        for (let j = 0; j <= s - i; j++) {
          const u = i / s;
          const w = j / s;
          _v.copy(_a).multiplyScalar(1 - u - w).addScaledVector(_b, u).addScaledVector(_c, w);
          mark(_v);
        }
      }
      tris++;
    }
  }
  return {
    grid, nx, ny, nz, min, cell, tris,
    at(x, y, z) {
      const i = Math.floor((x - min.x) / cell);
      const j = Math.floor((y - min.y) / cell);
      const k = Math.floor((z - min.z) / cell);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
      return grid[(k * ny + j) * nx + i];
    },
  };
}

/** Occlusion 0..1 at point p (cockpit frame) with normal n facing the open side. */
export function occlusion(vox, p, n, dirs, reach = AO.reach) {
  // A frame round n.
  const t = Math.abs(n.y) < 0.9 ? _a.set(0, 1, 0) : _a.set(1, 0, 0);
  const bx = _b.crossVectors(t, n).normalize();
  const by = _c.crossVectors(n, bx);
  const step = vox.cell * 0.8;
  const steps = Math.ceil(reach / step);
  let occ = 0;
  let wsum = 0;
  for (const d of dirs) {
    const dx = bx.x * d.x + by.x * d.y + n.x * d.z;
    const dy = bx.y * d.x + by.y * d.y + n.y * d.z;
    const dz = bx.z * d.x + by.z * d.y + n.z * d.z;
    // Start a cell and a half off the surface, so it does not see itself.
    let x = p.x + n.x * vox.cell * 1.5;
    let y = p.y + n.y * vox.cell * 1.5;
    let z = p.z + n.z * vox.cell * 1.5;
    let hit = 0;
    for (let s = 1; s <= steps; s++) {
      x += dx * step;
      y += dy * step;
      z += dz * step;
      if (vox.at(x, y, z)) {
        hit = 1 - (s - 1) / steps;
        break;
      }
    }
    occ += hit;
    wsum += 1;
  }
  return wsum ? occ / wsum : 0;
}

/**
 * Bake AO into `meshes` (their colour attribute, made if missing: white).
 * Returns { meshes, verts, mean, ms }.
 */
export function bakeAO(cp, E, meshes, { low = false, vox = null } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const V = vox || voxelise(cp, E);
  const dirs = fan(low ? AO.lowRays : AO.rays);
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const eye = new THREE.Vector3(E.x, E.y, E.z);
  let verts = 0;
  let total = 0;
  const done = [];
  for (const o of meshes) {
    const g = o.geometry;
    const P = g && g.attributes.position;
    const N = g && g.attributes.normal;
    if (!P || !N) continue;
    _m.multiplyMatrices(inv, o.matrixWorld);
    _nm.getNormalMatrix(_m);
    const ao = new Float32Array(P.count);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    let mean = 0;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(_m);
      n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      // Face the eye: the side of a surface the pilot sees is its open side.
      if (n.dot(_v.copy(eye).sub(p)) < 0) n.negate();
      ao[i] = occlusion(V, p, n, dirs);
      mean += ao[i];
    }
    mean /= Math.max(1, P.count);
    const tris = (g.index ? g.index.count : P.count) / 3;
    const flat = THREE.MathUtils.clamp((AO.fine - tris) / (AO.fine - AO.coarse), 0, 1);
    let C = g.attributes.color;
    if (!C) {
      C = new THREE.Float32BufferAttribute(new Float32Array(P.count * 3).fill(1), 3);
      g.setAttribute('color', C);
      if (o.material && !o.material.vertexColors) {
        o.material.vertexColors = true;
        o.material.needsUpdate = true;
      }
    }
    const size = C.itemSize;
    const before = C.array.slice();
    for (let i = 0; i < P.count; i++) {
      const a = ao[i] + (mean - ao[i]) * flat;
      // Eased: a little occlusion barely shows, the deep corners carry it.
      const k = 1 - AO.strength * Math.pow(a, 1.15);
      for (let c = 0; c < Math.min(3, size); c++) C.array[i * size + c] *= k;
      total += k;
    }
    C.needsUpdate = true;
    verts += P.count;
    done.push({ g, before });
  }
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return {
    meshes: done.length,
    verts,
    mean: verts ? total / verts : 1,
    ms,
    tris: V.tris,
    restore() {
      for (const { g, before } of done) {
        g.attributes.color.array.set(before);
        g.attributes.color.needsUpdate = true;
      }
    },
  };
}
