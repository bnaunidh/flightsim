/**
 * THE TORNADO HITS THINGS — "what happened to the tornado affecting
 * everything thing?" (the owner, 2026-11-27).
 *
 * world/tornado.js is the wind and the funnel. This is what it does to the
 * world inside its core and its reach, by its EF rating:
 *
 *   trees      bend with the wind round the funnel (EF0 and up), and inside
 *              the core some snap and lie down (EF1 a few, EF5 most): the
 *              instanced woods, the scenery's trees, the streamed real ones
 *   cars       the street cars in the core are thrown, spinning, and left
 *              where they land (features/ambient/cars.js toss): EF1 and up
 *   parked     the apron's parked aeroplanes in the core: lifted, turned and
 *     planes   dropped (light ones from EF1, airliners from EF4)
 *   buildings  roof panels torn off and carried round the funnel (EF1 and
 *              up), and the buildings in the core are left with a stripped,
 *              dark roof (EF2 and up), grown in over a second and a half:
 *              the merged town meshes through their obstacle boxes
 *              (terrain.js OBSTACLES), the instanced houses darkened
 *   AI         every AI aeroplane in the core, flying or parked, is knocked
 *     traffic  down out of it (features/traffic.js tornadoStrike): the same
 *              tumble a mid-air bump gives — crew out, then gone, nothing burns
 *
 * CHEAP: the work is done six times a second, against meshes whose bounds
 * reach the funnel; at most CAP things are being moved at once; nothing is
 * allocated per frame. No people are hurt, and nothing flashes: the damage is
 * a slow darkening and solid pieces moving (WCAG 2.3.1).
 *
 * Loaded the first time a tornado touches down (features/atc-disasters.js),
 * never on the first load.
 */
import * as THREE from '../vendor/three.module.js';
import { heightAt, OBSTACLES } from './terrain.js';
import { ambientCars } from '../features/ambient.js';
import { tornadoStrike } from '../features/traffic.js';

/** How many of each are being moved at once (bent / snapped stay for the flight, capped). */
export const CAP = Object.freeze({ bend: 60, snap: 140, cars: 12, planes: 6, darken: 40, panels: 28, roofs: 40 });
/** Hz of the search. */
const SEARCH_HZ = 6;

const TREE = /^(trees:|real-trees:)/;
const PLANE = /^parked:/;
// The built world: houses, towns, terminals, hangars, sheds — never glass, lamps, trim, lights or signs.
const BUILDING = /(house|building|block|shed|barn|hangar|terminal|shop|store|warehouse|cottage|church|school|office|tower-block|^real:(?!windmill))/i;
const NOT_BUILDING = /(glass|lamp|light|trim|sign|letter|halo|window|street|road|marking|fence|hedge|tree|shadow|lod)/i;

const _m = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _s = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _sphere = new THREE.Sphere();
const _e = new THREE.Euler();

/** P(snap) for a tree in the core, by EF. */
const SNAP_P = [0, 0.15, 0.35, 0.6, 0.8, 0.95];
/** Most a standing tree bends (radians), by EF. */
const BEND = [0.1, 0.17, 0.26, 0.36, 0.45, 0.52];

function instPos(mesh, i, out) {
  const a = mesh.instanceMatrix.array;
  const o = i * 16;
  out.set(a[o + 12], a[o + 13], a[o + 14]);
  return out.applyMatrix4(mesh.matrixWorld);
}

/** A tilt of `angle` towards (dx, dz) about the instance's own base, applied over its matrix. */
function tilted(orig, bx, by, bz, dx, dz, angle, squash, out) {
  _ax.set(dz, 0, -dx).normalize();
  _q.setFromAxisAngle(_ax, angle);
  _r.makeRotationFromQuaternion(_q);
  _t.makeTranslation(bx, by, bz);
  out.copy(_t).multiply(_r);
  if (squash !== 1) out.multiply(_s.makeScale(1, squash, 1));
  out.multiply(_t.makeTranslation(-bx, -by, -bz)).multiply(orig);
  return out;
}

export class TornadoDamage {
  constructor(sim) {
    this.sim = sim;
    this.list = null;
    this.bent = new Map();
    this.snapped = new Map();
    this.dark = new Map();
    this.planes = [];
    this.tossedPlanes = new Set();
    this.acc = 0;
    this.t = 0;
    this.stats = { scans: 0, bent: 0, snapped: 0, cars: 0, planes: 0, darkened: 0, panels: 0, traffic: 0, ms: 0, msMax: 0 };
    this.panelMesh = null;
    this.panels = [];
    this.roofMesh = null;
    this.roofs = [];
    this.scene = sim.scene || null;
  }

  /* ---------------- what there is to hit ---------------- */

  scan() {
    const out = [];
    const scene = this.sim.scene;
    this.scene = scene;
    if (!scene) return (this.list = out);
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.name || o === this.panelMesh) return;
      let kind = null;
      if (TREE.test(o.name)) kind = 'tree';
      else if (PLANE.test(o.name)) kind = 'plane';
      else if (BUILDING.test(o.name) && !NOT_BUILDING.test(o.name)) kind = 'building';
      if (kind) out.push({ mesh: o, kind, id: o.uuid });
    });
    this.list = out;
    this.stats.scans++;
    this.ensurePanels();
    return out;
  }

  ensurePanels() {
    if (this.panelMesh && this.panelMesh.parent) return;
    if (this.panelMesh) {
      this.panelMesh.geometry.dispose();
      this.panelMesh.material.dispose();
      this.panels.length = 0;
    }
    if (this.roofMesh) {
      if (this.roofMesh.parent) this.roofMesh.parent.remove(this.roofMesh);
      this.roofMesh.geometry.dispose();
      this.roofMesh.material.dispose();
      this.roofs.length = 0;
    }
    const geo = new THREE.BoxGeometry(3.2, 0.18, 2.2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.15 });
    const m = new THREE.InstancedMesh(geo, mat, CAP.panels);
    m.name = 'tornado-damage:panels';
    m.frustumCulled = false;
    m.count = CAP.panels;
    const tones = [0x8a4b3a, 0x6f6f72, 0x9a5c40, 0x58606a, 0xb08a68];
    for (let i = 0; i < CAP.panels; i++) {
      m.setMatrixAt(i, _m.makeScale(0, 0, 0));
      m.setColorAt(i, _c.setHex(tones[i % tones.length]));
      this.panels.push({ on: false, x: 0, y: 0, z: 0, a: 0, r: 0, h: 0, vy: 0, t: 0, rest: 0, spin: Math.random() * 6 });
    }
    m.instanceMatrix.needsUpdate = true;
    if (this.scene) this.scene.add(m);
    this.panelMesh = m;
    // The stripped roofs: charcoal and splintered-dark, one draw call.
    const rm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2e2a27, roughness: 0.95 }), CAP.roofs);
    rm.name = 'tornado-damage:roofs';
    rm.frustumCulled = false;
    rm.count = 0;
    if (this.scene) this.scene.add(rm);
    this.roofMesh = rm;
  }

  /* ---------------- per frame ---------------- */

  update(dt) {
    const T0 = performance.now();
    const T = this.sim.tornado;
    this.t += dt;
    const live = !!(T && T.active && T.strength > 0.1);
    if (live) {
      if (!this.list || this.scene !== this.sim.scene) this.scan();
      this.acc += dt;
      if (this.acc >= 1 / SEARCH_HZ) {
        this.acc = 0;
        this.search(T);
      }
    }
    this.bendStep(T, dt, live);
    this.darkStep(dt);
    this.roofStep(dt);
    this.planeStep(dt);
    this.panelStep(T, dt, live);
    const ms = performance.now() - T0;
    this.stats.ms = this.stats.ms * 0.95 + ms * 0.05;
    this.stats.msMax = Math.max(this.stats.msMax, ms);
  }

  search(T) {
    const ef = T.ef | 0;
    const core = T.coreR || 130;
    const px = T.pos.x;
    const pz = T.pos.z;
    const bendR = core * (2.2 + ef * 0.35);
    const snapR = core * 1.05;
    const roofR = core * 1.7;
    const darkR = core * 1.15;
    const tossR = core * 1.3;
    for (const rec of this.list) {
      const m = rec.mesh;
      if (!m.parent || !m.visible) continue;
      // Bounds first: most meshes are nowhere near it.
      if (!m.boundingSphere || rec.kind === 'tree') m.computeBoundingSphere();
      _sphere.copy(m.boundingSphere).applyMatrix4(m.matrixWorld);
      const reach = rec.kind === 'tree' ? bendR : rec.kind === 'building' ? roofR : tossR;
      if (Math.hypot(_sphere.center.x - px, _sphere.center.z - pz) > _sphere.radius + reach) continue;
      const n = m.count;
      for (let i = 0; i < n; i++) {
        instPos(m, i, _v);
        const d = Math.hypot(_v.x - px, _v.z - pz);
        if (d > reach) continue;
        const key = `${rec.id}:${i}`;
        if (rec.kind === 'tree') this.hitTree(rec, i, key, d, snapR, ef);
        else if (rec.kind === 'building') this.hitBuilding(rec, i, key, d, darkR, ef, T);
        else if (d < tossR) this.hitPlane(rec, i, d, ef, T);
      }
    }
    this.hitObstacles(T, roofR, darkR, ef);
    this.hitCars(T, tossR, ef);
    if (ef >= 0) this.stats.traffic += tornadoStrike(this.sim, px, pz, core * 1.2, ef, 2);
  }

  /* ---------------- trees ---------------- */

  hitTree(rec, i, key, d, snapR, ef) {
    if (this.snapped.has(key)) return;
    const m = rec.mesh;
    if (d < snapR && this.snapped.size < CAP.snap && Math.random() < SNAP_P[ef] * 0.35) {
      const b = this.bent.get(key);
      const orig = b ? b.orig : new THREE.Matrix4().fromArray(m.instanceMatrix.array, i * 16);
      if (b) this.bent.delete(key);
      const T = this.sim.tornado;
      const ox = orig.elements[12];
      const oy = orig.elements[13];
      const oz = orig.elements[14];
      // Down the way the wind is going round the funnel there.
      const rx = ox - T.pos.x;
      const rz = oz - T.pos.z;
      const rl = Math.hypot(rx, rz) || 1;
      tilted(orig, ox, oy, oz, -rz / rl, rx / rl, 1.25 + Math.random() * 0.25, 0.62, _m);
      m.setMatrixAt(i, _m);
      m.instanceMatrix.needsUpdate = true;
      this.snapped.set(key, { mesh: m, i, orig, last: _m.clone() });
      this.stats.snapped++;
      return;
    }
    if (this.bent.has(key) || this.bent.size >= CAP.bend) return;
    this.bent.set(key, { mesh: m, i, orig: new THREE.Matrix4().fromArray(m.instanceMatrix.array, i * 16), a: 0, last: new THREE.Matrix4(), phase: Math.random() * 6 });
    this.stats.bent++;
  }

  bendStep(T, dt, live) {
    if (!this.bent.size) return;
    const ef = live ? T.ef | 0 : 0;
    const core = (T && T.coreR) || 130;
    const bendR = core * (2.2 + ef * 0.35);
    for (const [key, b] of this.bent) {
      const m = b.mesh;
      if (!m.parent || b.i >= m.count) {
        this.bent.delete(key);
        continue;
      }
      // A streamed pool moved this tree since we last wrote it: it is another tree now; let it go.
      const arr = m.instanceMatrix.array;
      const o = b.i * 16;
      if (b.a > 0 && arr[o + 12] !== b.last.elements[12]) {
        this.bent.delete(key);
        continue;
      }
      const ox = b.orig.elements[12];
      const oy = b.orig.elements[13];
      const oz = b.orig.elements[14];
      instPos(m, b.i, _v);
      const rx = live ? _v.x - T.pos.x : 1;
      const rz = live ? _v.z - T.pos.z : 0;
      const d = Math.hypot(rx, rz) || 1;
      const fall = live && d < bendR ? Math.min(1, (bendR - d) / (bendR * 0.6)) * T.strength : 0;
      const want = BEND[ef] * fall * (0.85 + 0.15 * Math.sin(this.t * 2.6 + b.phase));
      b.a += (want - b.a) * Math.min(1, dt * 2.5);
      if (!live && b.a < 0.004) {
        m.setMatrixAt(b.i, b.orig);
        m.instanceMatrix.needsUpdate = true;
        this.bent.delete(key);
        continue;
      }
      if (live) {
        b.dx = -rz / d;
        b.dz = rx / d;
      }
      tilted(b.orig, ox, oy, oz, b.dx || 1, b.dz || 0, b.a, 1, b.last);
      m.setMatrixAt(b.i, b.last);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------------- buildings ---------------- */

  hitBuilding(rec, i, key, d, darkR, ef, T) {
    if (ef < 1) return;
    const m = rec.mesh;
    // Roof panels off it: one or two per building, while there are panels to throw.
    if (!rec.roofed) rec.roofed = new Set();
    if (!rec.roofed.has(i) && Math.random() < 0.25 + ef * 0.1) {
      rec.roofed.add(i);
      instPos(m, i, _v);
      m.geometry.boundingBox || m.geometry.computeBoundingBox();
      const top = _v.y + (m.geometry.boundingBox ? m.geometry.boundingBox.max.y : 6);
      this.throwPanel(T, _v.x, top, _v.z, ef);
      if (ef >= 3) this.throwPanel(T, _v.x, top, _v.z, ef);
    }
    if (ef < 2 || d > darkR || this.dark.has(key) || this.dark.size >= CAP.darken) return;
    if (!m.instanceColor) {
      for (let k = 0; k < m.count; k++) m.setColorAt(k, _c.setRGB(1, 1, 1));
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => (x.needsUpdate = true));
    }
    m.getColorAt(i, _c);
    this.dark.set(key, { mesh: m, i, from: _c.clone(), k: 0, to: 0.5 - Math.min(0.18, (ef - 2) * 0.06) });
    this.stats.darkened++;
  }

  /** The built world as the collision knows it: every building's box. Panels off it; a stripped roof on it. */
  hitObstacles(T, roofR, darkR, ef) {
    if (ef < 1) return;
    const px = T.pos.x;
    const pz = T.pos.z;
    for (let i = 0; i < OBSTACLES.length; i++) {
      const o = OBSTACLES[i];
      const w = o.x1 - o.x0;
      const dd = o.z1 - o.z0;
      if (!(o.y1 - o.y0 > 2.5) || w > 140 || dd > 140) continue;
      const cx = (o.x0 + o.x1) / 2;
      const cz = (o.z0 + o.z1) / 2;
      const d = Math.hypot(cx - px, cz - pz);
      if (d > roofR) continue;
      if (!o.__panels && Math.random() < 0.3 + ef * 0.1) {
        o.__panels = true;
        this.throwPanel(T, cx, o.y1, cz, ef);
        if (ef >= 3) this.throwPanel(T, cx, o.y1, cz, ef);
      }
      if (ef >= 2 && d < darkR && !o.__stripped && this.roofs.length < CAP.roofs) {
        o.__stripped = true;
        this.roofs.push({ o, x: cx, y: o.y1 - 0.6, z: cz, w: w * 0.72, d: dd * 0.72, k: 0 });
        this.stats.darkened++;
      }
    }
  }

  roofStep(dt) {
    const m = this.roofMesh;
    if (!m || !this.roofs.length) return;
    let dirty = false;
    for (let i = 0; i < this.roofs.length; i++) {
      const r = this.roofs[i];
      if (r.k >= 1 && r.drawn) continue;
      // Grown in over a second and a half: a change of shade, never a flash.
      r.k = Math.min(1, r.k + dt / 1.5);
      r.drawn = r.k >= 1;
      m.setMatrixAt(i, _m.compose(_v.set(r.x, r.y, r.z), _q.identity(), _ax.set(r.w * r.k, 1.2, r.d * r.k)));
      dirty = true;
    }
    m.count = this.roofs.length;
    if (dirty) m.instanceMatrix.needsUpdate = true;
  }

  darkStep(dt) {
    for (const d of this.dark.values()) {
      if (d.k >= 1 || !d.mesh.instanceColor) continue;
      // Over a second and a half: a slow change of shade, never a flash.
      d.k = Math.min(1, d.k + dt / 1.5);
      const f = 1 - (1 - d.to) * d.k;
      _c.copy(d.from).multiplyScalar(f);
      d.mesh.setColorAt(d.i, _c);
      d.mesh.instanceColor.needsUpdate = true;
    }
  }

  /* ---------------- roof panels ---------------- */

  throwPanel(T, x, y, z, ef) {
    const p = this.panels.find((q) => !q.on);
    if (!p) return false;
    p.on = true;
    p.rest = 0;
    p.t = 0;
    p.a = Math.atan2(z - T.pos.z, x - T.pos.x);
    p.r = Math.max(20, Math.hypot(x - T.pos.x, z - T.pos.z));
    p.h = y;
    p.vy = 6 + ef * 2 + Math.random() * 5;
    p.x = x;
    p.y = y;
    p.z = z;
    this.stats.panels++;
    return true;
  }

  panelStep(T, dt, live) {
    const m = this.panelMesh;
    if (!m) return;
    let any = false;
    for (let i = 0; i < this.panels.length; i++) {
      const p = this.panels[i];
      if (!p.on) continue;
      any = true;
      p.t += dt;
      if (p.rest > 0) {
        // Lying where it fell for a while, then gone (a shrink, not a blink).
        p.rest += dt;
        const k = p.rest > 25 ? Math.max(0, 1 - (p.rest - 25) / 2) : 1;
        if (k <= 0) {
          p.on = false;
          m.setMatrixAt(i, _m.makeScale(0, 0, 0));
          continue;
        }
        _q.setFromAxisAngle(_ax.set(0, 1, 0), p.spin);
        m.setMatrixAt(i, _m.compose(_v.set(p.x, p.y + 0.1, p.z), _q, _ax.set(k, k, k)));
        continue;
      }
      const carried = live && p.t < 7;
      if (carried) {
        // Round the funnel and up it, spiralling in.
        p.a += dt * (1.2 + 60 / (p.r + 40));
        p.r = Math.max(30, p.r - dt * 6);
        p.vy = Math.min(p.vy + dt * 2, 14);
        p.h += p.vy * dt;
        p.x = T.pos.x + Math.cos(p.a) * p.r;
        p.z = T.pos.z + Math.sin(p.a) * p.r;
        p.y = p.h;
      } else {
        // Flung out of it, and down.
        p.vy -= 9.8 * dt;
        p.x += Math.cos(p.a + 1.4) * 10 * dt;
        p.z += Math.sin(p.a + 1.4) * 10 * dt;
        p.y += p.vy * dt;
        const g = Math.max(0, heightAt(p.x, p.z));
        if (p.y <= g) {
          p.y = g;
          p.rest = 0.001;
        }
      }
      p.spin += dt * 5;
      _q.setFromEuler(_e.set(p.spin, p.spin * 0.7, p.spin * 0.3, 'XYZ'));
      m.setMatrixAt(i, _m.compose(_v.set(p.x, p.y, p.z), _q, _ax.set(1, 1, 1)));
    }
    if (any) m.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- cars ---------------- */

  hitCars(T, tossR, ef) {
    if (ef < 1) return;
    let layer = null;
    try {
      layer = ambientCars();
    } catch (e) {
      layer = null;
    }
    if (!layer || !layer.cars) return;
    let n = 0;
    for (const c of layer.cars) {
      if (n >= 2 || this.stats.cars >= CAP.cars * 8) break;
      if (c.hidden || c.kvy) continue;
      const dx = c.px - T.pos.x;
      const dz = c.pz - T.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > tossR) continue;
      const a = Math.atan2(dz, dx);
      const w = 9 + ef * 3.5;
      if (layer.toss(c, -Math.sin(a) * w, 4 + ef * 2.2, Math.cos(a) * w, (Math.random() < 0.5 ? -1 : 1) * (120 + ef * 40))) {
        n++;
        this.stats.cars++;
      }
    }
  }

  /* ---------------- parked aeroplanes ---------------- */

  hitPlane(rec, i, d, ef, T) {
    const m = rec.mesh;
    const key = `${m.name}:${i}`;
    if (this.tossedPlanes.has(key) || this.planes.length >= CAP.planes) return;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const size = m.geometry.boundingSphere ? m.geometry.boundingSphere.radius : 10;
    // Light ones from EF1, the middling from EF3, an airliner only in an EF4 or EF5.
    const need = size < 9 ? 1 : size < 20 ? 3 : 4;
    if (ef < need) return;
    // Every part of that aeroplane: the meshes with its name, at the same instance.
    const parts = this.list.filter((r) => r.kind === 'plane' && r.mesh.name === m.name && r.mesh.parent && i < r.mesh.count).map((r) => ({ mesh: r.mesh, orig: new THREE.Matrix4().fromArray(r.mesh.instanceMatrix.array, i * 16) }));
    instPos(m, i, _v);
    const a = Math.atan2(_v.z - T.pos.z, _v.x - T.pos.x);
    const lift = size < 9 ? 1 : size < 20 ? 0.5 : 0.25;
    const w = (6 + ef * 3) * lift;
    this.tossedPlanes.add(key);
    this.planes.push({
      parts, i, bx: _v.x, by: _v.y, bz: _v.z, x: 0, y: 0, z: 0,
      vx: -Math.sin(a) * w, vy: (5 + ef * 2) * lift, vz: Math.cos(a) * w,
      yaw: 0, roll: 0, wy: (Math.random() < 0.5 ? -1 : 1) * (0.8 + ef * 0.3) * lift, wr: (Math.random() - 0.5) * 1.6 * lift, landed: false,
    });
    this.stats.planes++;
  }

  planeStep(dt) {
    for (const p of this.planes) {
      if (p.landed) continue;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.yaw += p.wy * dt;
      p.roll += p.wr * dt;
      if (p.y <= 0 && p.vy < 0) {
        p.y = 0;
        // Down where it came down, at whatever angle it came down, tipped on a wingtip at most.
        p.roll = Math.max(-0.35, Math.min(0.35, p.roll));
        p.landed = true;
      }
      _q.setFromEuler(_e.set(0, p.yaw, p.roll, 'YXZ'));
      _r.makeRotationFromQuaternion(_q);
      _m.makeTranslation(p.bx + p.x, p.by + p.y, p.bz + p.z).multiply(_r).multiply(_t.makeTranslation(-p.bx, -p.by, -p.bz));
      for (const part of p.parts) {
        if (!part.mesh.parent) continue;
        _s.copy(_m).multiply(part.orig);
        part.mesh.setMatrixAt(p.i, _s);
        part.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /* ---------------- after ---------------- */

  /** Put everything back (a new flight, back to the menu); the world rebuild drops it all anyway. */
  reset() {
    for (const b of this.bent.values()) if (b.mesh.parent && b.i < b.mesh.count) b.mesh.setMatrixAt(b.i, b.orig), (b.mesh.instanceMatrix.needsUpdate = true);
    for (const b of this.snapped.values()) {
      const arr = b.mesh.instanceMatrix.array;
      // Only if nothing has re-placed it since (a streamed pool).
      if (b.mesh.parent && b.i < b.mesh.count && arr[b.i * 16 + 12] === b.last.elements[12]) {
        b.mesh.setMatrixAt(b.i, b.orig);
        b.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const d of this.dark.values()) {
      if (!d.mesh.instanceColor) continue;
      d.mesh.setColorAt(d.i, d.from);
      d.mesh.instanceColor.needsUpdate = true;
    }
    for (const p of this.planes) {
      for (const part of p.parts) {
        if (!part.mesh.parent) continue;
        part.mesh.setMatrixAt(p.i, part.orig);
        part.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const rec of this.list || []) rec.roofed = null;
    for (const r of this.roofs) {
      r.o.__stripped = false;
      r.o.__panels = false;
    }
    for (const o of OBSTACLES) o.__panels = false;
    this.roofs.length = 0;
    if (this.roofMesh) this.roofMesh.count = 0;
    this.bent.clear();
    this.snapped.clear();
    this.dark.clear();
    this.planes.length = 0;
    this.tossedPlanes.clear();
    for (let i = 0; i < this.panels.length; i++) {
      this.panels[i].on = false;
      if (this.panelMesh) this.panelMesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    if (this.panelMesh) this.panelMesh.instanceMatrix.needsUpdate = true;
    this.list = null;
  }

  state() {
    return {
      meshes: this.list ? this.list.length : 0,
      kinds: this.list ? this.list.reduce((o, r) => ((o[r.kind] = (o[r.kind] || 0) + 1), o), {}) : {},
      bentNow: this.bent.size, snapped: this.snapped.size, darkened: this.dark.size, roofs: this.roofs.length, planes: this.planes.length,
      panelsFlying: this.panels.filter((p) => p.on).length, stats: { ...this.stats },
    };
  }
}
