/**
 * A building hit: the wall breaks apart a bit where the aeroplane went into it.
 *
 * The owner, 2026-11-30: "if you fly into a building maybe the building should also break apart
 * a bit". features/breakup.js already breaks the AEROPLANE; this is the other half. When the crash
 * was into a building's wall (the obstacle box physics.js struck, terrain.js OBSTACLES), at the
 * point it struck:
 *
 *   CHUNKS  a few blocks of masonry and concrete, in the wall's own tones, thrown out of the wall
 *           the way the aeroplane was going (much slower than it), falling, landing and sliding to
 *           a stop at its foot, where they stay. One InstancedMesh, a pool shared by every hit.
 *   DUST    grey plaster dust rolling out of the hole and up the wall (breakup's own BreakupFx
 *           dust, so it is in the instant replay with everything else). Soft, slow, never a flash.
 *   A GAP   a scorched, broken-in hole in the wall where it struck, and soot streaked up the wall
 *           above it: dark, matt, unlit — a gap, not a light.
 *
 * Realistic: no cartoon, nobody in it is shown or hurt. Cheap: nothing at all until a building is
 * hit; then one draw call for every chunk of every hit and one per gap (two hits are kept; a third
 * takes the oldest's place).
 *
 * THE REPLAY. A chunk's flight is worked out once, in closed form, when it is thrown (its fall, its
 * landing, its slide to a stop), so where it is is a function of the time since the hit: `pose(t)`
 * puts everything where it was at crash time `t`, live and when the replay scrubs back and forth
 * (before the hit, nothing is there: no hole in the wall before the aeroplane made it).
 *
 * Pure module (no imports from the game but three): breakup.js hands it the obstacle, the point,
 * the velocity, the ground and its fx.
 */
import * as THREE from '../../vendor/three.module.js';

/** Chunks thrown by one hit, per quality. */
export const CHUNKS = Object.freeze({ low: 8, medium: 14, high: 22, ultra: 28 });
/** Hits kept at once (a third takes the oldest's place). */
export const KEEP = 2;
const G = 9.8;
/** 1/s: how quickly a landed chunk's slide dies away (it stops in about a second). */
const SLIDE_K = 3.2;
/** The wall's tones: pale render, brick, concrete, stone, and the charred. */
const TONES = [0xcfc7b8, 0xb9b0a1, 0x9c5d47, 0xa9a7a0, 0x8f8a80, 0x3b3532];

/** What counts as a building to break: the built world, never a tree, a mast, the sea, a bridge or an aircraft. */
const BUILT = /(building|house|hotel|terminal|hangar|warehouse|shed|tower|fire station|shelter|cabin|lookout|block|flats|shop|office|school|church|garage|the core|Site)/i;
const NOT_BUILT = /(tree|mast|floodlight|crane|bridge|flyover|wave|sea|frigate|carrier|windmill|radar|breakwater|jetty|wall$|revetment|blast wall)/i;
export function isBuilding(ob) {
  if (!ob || typeof ob.what !== 'string') return false;
  if (!(ob.y1 - ob.y0 > 2.5) || !(ob.x1 - ob.x0 > 2) || !(ob.z1 - ob.z0 > 2)) return false;
  return BUILT.test(ob.what) && !NOT_BUILT.test(ob.what);
}

/** A small seeded random. */
function seeded(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The face of box `ob` the point (x, z) is on (or nearest): { nx, nz } outward, and the face's
 * along-axis half span and centre. Boxes are axis-aligned (terrain.js OBSTACLES).
 */
export function faceOf(ob, x, z) {
  const d = [x - ob.x0, ob.x1 - x, z - ob.z0, ob.z1 - z];
  let k = 0;
  for (let i = 1; i < 4; i++) if (d[i] < d[k]) k = i;
  const nx = k === 0 ? -1 : k === 1 ? 1 : 0;
  const nz = k === 2 ? -1 : k === 3 ? 1 : 0;
  const px = k === 0 ? ob.x0 : k === 1 ? ob.x1 : Math.max(ob.x0, Math.min(ob.x1, x));
  const pz = k === 2 ? ob.z0 : k === 3 ? ob.z1 : Math.max(ob.z0, Math.min(ob.z1, z));
  const span = nx ? ob.z1 - ob.z0 : ob.x1 - ob.x0;
  return { nx, nz, px, pz, span };
}

/**
 * Plan one hit: where each chunk goes and when, all in closed form. `ground(x, z)` is the drawn
 * ground's height. Returns { chunks: [...], gap: { x, y, z, nx, nz, w, h } }. Pure (node tests it).
 */
export function planHit(ob, point, vel, { n = CHUNKS.high, seed = 1, ground = () => 0 } = {}) {
  const rnd = seeded(seed);
  const f = faceOf(ob, point.x, point.z);
  const top = ob.y1;
  const foot = Math.max(ob.y0, ground(f.px, f.pz));
  // The hole: about a wingspan's worth of wall at most, never more of it than the wall has.
  const sp = Math.hypot(vel.x, vel.y, vel.z);
  const w = Math.min(f.span * 0.7, Math.max(3, Math.min(11, 3 + sp * 0.07)));
  const h = Math.min((top - foot) * 0.7, Math.max(2.6, Math.min(7, 2.4 + sp * 0.04)));
  const y = Math.max(foot + h / 2 + 0.2, Math.min(top - h / 2 - 0.2, point.y));
  const gx = f.nx ? f.px : Math.max(Math.min(ob.x0, ob.x1) + w / 2, Math.min(Math.max(ob.x0, ob.x1) - w / 2, point.x));
  const gz = f.nz ? f.pz : Math.max(Math.min(ob.z0, ob.z1) + w / 2, Math.min(Math.max(ob.z0, ob.z1) - w / 2, point.z));
  const gap = { x: gx, y, z: gz, nx: f.nx, nz: f.nz, w, h };
  // The way the aeroplane was going, across the ground; out of the wall it is thrown back and sideways.
  const vh = Math.hypot(vel.x, vel.z) || 1;
  const ux = vel.x / vh;
  const uz = vel.z / vh;
  const tx = -f.nz;
  const tz = f.nx;
  const chunks = [];
  for (let i = 0; i < n; i++) {
    const big = rnd() < 0.25;
    const sx = big ? 1.1 + rnd() * 1.3 : 0.35 + rnd() * 0.8;
    const sy = sx * (0.45 + rnd() * 0.5);
    const sz = sx * (0.6 + rnd() * 0.6);
    // From somewhere in the hole...
    const a = (rnd() - 0.5) * w;
    const b = (rnd() - 0.5) * h;
    const x0 = gx + tx * a + f.nx * 0.5;
    const z0 = gz + tz * a + f.nz * 0.5;
    const y0 = y + b;
    // ...out of the wall (most of it back the way the aeroplane came from, some carried in its direction along the face).
    const out = 2.5 + rnd() * 6 + Math.min(10, sp * 0.06);
    const side = (rnd() - 0.5) * 7 + (ux * tx + uz * tz) * Math.min(8, sp * 0.05);
    const vx = f.nx * out + tx * side;
    const vz = f.nz * out + tz * side;
    const vy = 1 + rnd() * 4.5 - (big ? 1 : 0);
    // Where it lands: solve y0 + vy t - g t^2 / 2 = the ground there (looked up at the first guess, then once more).
    let gy = ground(x0 + vx * 0.8, z0 + vz * 0.8);
    let tl = 0;
    for (let k = 0; k < 2; k++) {
      const rest = gy + sy / 2;
      const dy = y0 - rest;
      tl = dy <= 0 ? 0.05 : (vy + Math.sqrt(vy * vy + 2 * G * dy)) / G;
      gy = ground(x0 + vx * tl, z0 + vz * tl);
    }
    // Spin while it flies; a little more as it slides; then still.
    const ax = rnd() - 0.5;
    const ay = rnd() - 0.5;
    const az = rnd() - 0.5;
    const al = Math.hypot(ax, ay, az) || 1;
    const tone = TONES[(big ? 0 : 1) + Math.floor(rnd() * (TONES.length - 1))];
    chunks.push({
      x0, y0, z0, vx, vy, vz, tl, rest: gy + sy / 2,
      // The slide keeps a third of what it landed with across the ground.
      sx, sy, sz, ax: ax / al, ay: ay / al, az: az / al, spin: 3 + rnd() * 9,
      slide: 0.32, tone,
    });
  }
  return { chunks, gap };
}

/** Where chunk `c` is at `t` seconds after the hit: into `out` { x, y, z, ang }. */
export function chunkAt(c, t, out) {
  if (t <= c.tl) {
    out.x = c.x0 + c.vx * t;
    out.z = c.z0 + c.vz * t;
    out.y = c.y0 + c.vy * t - 0.5 * G * t * t;
    out.ang = c.spin * t;
  } else {
    const tau = t - c.tl;
    const e = (1 - Math.exp(-SLIDE_K * tau)) / SLIDE_K;
    out.x = c.x0 + c.vx * c.tl + c.vx * c.slide * e;
    out.z = c.z0 + c.vz * c.tl + c.vz * c.slide * e;
    out.y = c.rest;
    out.ang = c.spin * c.tl + c.spin * 0.25 * e;
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _c = new THREE.Color();
const _o = { x: 0, y: 0, z: 0, ang: 0 };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class BuildingHits {
  constructor(parent, quality = 'high') {
    this.parent = parent;
    this.n = CHUNKS[quality] || CHUNKS.high;
    this.hits = []; // { t0, plan, slot, gapMesh }
    this.next = 0;
    this.mesh = null;
    this.gaps = [];
    this.stats = { hits: 0, chunks: 0, posed: 0 };
  }

  ensure() {
    if (this.mesh) return;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n * KEEP);
    this.mesh.name = 'building-hit:chunks';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.n * KEEP; i++) {
      this.mesh.setMatrixAt(i, ZERO);
      this.mesh.setColorAt(i, _c.set(0xffffff));
    }
    this.mesh.visible = false;
    this.parent.add(this.mesh);
    // The gap: a charred hole in the wall and the soot above it, one small mesh a hit.
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    for (let k = 0; k < KEEP; k++) {
      const g = new THREE.Mesh(gapGeometry(), gm);
      g.name = 'building-hit:gap';
      g.visible = false;
      g.receiveShadow = true;
      this.parent.add(g);
      this.gaps.push(g);
    }
  }

  /**
   * A building hit at crash time `t0`: `ob` the obstacle box, `point` where it struck, `vel` the
   * aeroplane's velocity there, `ground(x, z)`, `seed` the crash's (so the replay's is the same hit),
   * `fx` breakup's BreakupFx (its dust is recorded for the replay). Returns the plan.
   */
  hit(ob, point, vel, { t0 = 0, seed = 1, ground = () => 0, fx = null } = {}) {
    this.ensure();
    const plan = planHit(ob, point, vel, { n: this.n, seed, ground });
    const slot = this.next;
    this.next = (this.next + 1) % KEEP;
    this.hits = this.hits.filter((h) => h.slot !== slot);
    const g = plan.gap;
    const gm = this.gaps[slot];
    gm.position.set(g.x, g.y, g.z);
    gm.rotation.set(0, Math.atan2(g.nx, g.nz), 0);
    gm.scale.set(g.w, g.h, 1);
    gm.updateMatrix();
    this.hits.push({ t0, plan, slot, gap: gm });
    for (let i = 0; i < plan.chunks.length; i++) this.mesh.setColorAt(slot * this.n + i, _c.set(plan.chunks[i].tone));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    // Plaster dust rolling out of the hole and down to the foot of the wall, and more as the big pieces land.
    if (fx && typeof fx.dust === 'function') {
      const tint = [0.66, 0.64, 0.6];
      const size = Math.min(3.2, 1.2 + g.w * 0.18);
      fx.dust(g.x + g.nx * 1.5, g.y - g.h * 0.3, g.z + g.nz * 1.5, size, 9, tint);
      fx.dust(g.x + g.nx * 3, Math.max(ground(g.x + g.nx * 3, g.z + g.nz * 3), g.y - g.h), g.z + g.nz * 3, size * 1.3, 8, tint);
      fx.dust(g.x + g.nx * 0.8, g.y + g.h * 0.4, g.z + g.nz * 0.8, size * 0.8, 5, [0.5, 0.48, 0.46]);
    }
    this.stats.hits++;
    this.stats.chunks += plan.chunks.length;
    return plan;
  }

  /** Put everything where it was at crash time `t` (live: now; the replay: its time). */
  pose(t) {
    if (!this.mesh || !this.hits.length) return;
    let any = false;
    let posed = 0;
    for (const h of this.hits) {
      const dt = t - h.t0;
      const shown = dt >= 0;
      h.gap.visible = shown;
      for (let i = 0; i < h.plan.chunks.length; i++) {
        const idx = h.slot * this.n + i;
        if (!shown) {
          this.mesh.setMatrixAt(idx, ZERO);
          continue;
        }
        const c = h.plan.chunks[i];
        // At rest (a second after the slide began): placed once more and left.
        if (h.still && dt > c.tl + 3) continue;
        chunkAt(c, dt, _o);
        _q.setFromAxisAngle(_a.set(c.ax, c.ay, c.az), _o.ang);
        _m.compose(_p.set(_o.x, _o.y, _o.z), _q, _s.set(c.sx, c.sy, c.sz));
        this.mesh.setMatrixAt(idx, _m);
        posed++;
      }
      // Everything at rest: no more writes until the replay moves the clock back.
      const settled = shown && h.plan.chunks.every((c) => dt > c.tl + 3);
      h.still = settled && h.lastT != null && h.lastT > 0 && t >= h.lastT;
      h.lastT = t;
      any = any || shown;
    }
    this.mesh.visible = any;
    if (posed) this.mesh.instanceMatrix.needsUpdate = true;
    this.stats.posed = posed;
  }

  clear() {
    this.hits = [];
    if (this.mesh) {
      for (let i = 0; i < this.n * KEEP; i++) this.mesh.setMatrixAt(i, ZERO);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.visible = false;
    }
    for (const g of this.gaps) g.visible = false;
  }

  dispose() {
    this.clear();
    if (this.mesh) {
      this.mesh.parent && this.mesh.parent.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
    for (const g of this.gaps) {
      g.parent && g.parent.remove(g);
      g.geometry.dispose();
    }
    if (this.gaps[0]) this.gaps[0].material.dispose();
    this.gaps = [];
  }
}

/**
 * The gap, in a unit frame (x across the wall, y up, z out of it; 1 x 1): a charred, broken-edged
 * hole set into the wall, its dark rim, and a soot streak up the wall above, wider at the top.
 */
function gapGeometry() {
  const pos = [];
  const col = [];
  const C = (hex) => {
    _c.set(hex);
    return [_c.r, _c.g, _c.b];
  };
  const quad = (a, b, c, d, k) => {
    for (const p of [a, b, c, a, c, d]) {
      pos.push(p[0], p[1], p[2]);
      col.push(k[0], k[1], k[2]);
    }
  };
  const hole = C(0x141211);
  const rim = C(0x2a2522);
  const soot = C(0x3d3833);
  // The hole: an irregular polygon a little proud of the wall (8 cm), as a fan of quads.
  const R = [[-0.5, -0.38], [-0.32, -0.5], [0.05, -0.44], [0.38, -0.5], [0.5, -0.2], [0.44, 0.22], [0.3, 0.5], [-0.08, 0.42], [-0.4, 0.5], [-0.5, 0.12]];
  const z = 0.08;
  for (let i = 0; i < R.length; i++) {
    const a = R[i];
    const b = R[(i + 1) % R.length];
    pos.push(0, 0, z + 0.01, a[0] * 0.86, a[1] * 0.86, z + 0.01, b[0] * 0.86, b[1] * 0.86, z + 0.01);
    for (let k = 0; k < 3; k++) col.push(hole[0], hole[1], hole[2]);
    // The rim: from the hole's edge out to the broken edge.
    quad([a[0] * 0.86, a[1] * 0.86, z], [a[0], a[1], z], [b[0], b[1], z], [b[0] * 0.86, b[1] * 0.86, z], rim);
  }
  // The soot: up the wall from the top of the hole, a little wider than it.
  quad([-0.42, 0.42, z - 0.02], [0.42, 0.42, z - 0.02], [0.62, 1.25, z - 0.02], [-0.6, 1.2, z - 0.02], soot);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
