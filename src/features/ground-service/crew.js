/**
 * GROUND SERVICE — the repair crew you can see (owner 2026-12-18): a small
 * white service van drives up, two engineers in the ramp crew's overalls
 * (features/staff/person.js 'staff') walk to the part being mended — the wing
 * for the flaps, the leg for the gear, the tail for the rudder — and work there
 * by a steady work lamp. When the list is done they walk back and the van
 * drives off. Fetched the first time a repair starts (never at first load).
 *
 * Flash-safe: the van's amber beacon is STEADY (a lit lamp, no rotation, no
 * blink) and the work lamp is a lit mesh, not a light, so no shader programme
 * changes when they arrive (breakup.js keys programmes on the lights in view).
 */
import * as THREE from '../../vendor/three.module.js';
import { Batch } from '../../world/airport-kit.js';
import { tyres } from '../../world/airport-vehicles.js';
import { createPerson, posePerson, disposePerson } from '../staff/person.js';
import { SPEC } from '../../aircraft/physics.js';
import { heightAt } from '../../world/terrain.js';

const VAN_SPEED = 7; // m/s on the apron
const WALK = 1.3; // m/s
const START_OFF = 70; // where the van appears from, metres
const AMBER = 0xffb23a;

const C = { group: null, van: null, men: [], state: 'none', t: 0, target: null, from: null, park: null, mats: [], seen: 0 };

function vanGeometry() {
  const b = new Batch();
  // A small panel van: white body, glazed cab, the beacon bar on the roof.
  b.slab(-0.95, 0.95, 0.35, 2.15, -2.5, 2.5, 0xeef0f2);
  b.slab(-0.9, 0.9, 1.35, 1.95, -2.52, -2.48, 0x2f3d4a);
  for (const s of [-1, 1]) b.slab(s * 0.955 - 0.01, s * 0.955 + 0.01, 1.35, 1.95, -2.3, -1.3, 0x2f3d4a);
  b.slab(-0.97, 0.97, 0.9, 1.05, -2.52, 2.52, 0xf06a1d); // the orange band along her
  b.slab(-0.5, 0.5, 2.15, 2.22, -1.6, -1.2, 0x262b31);
  tyres(b, 0.82, [-1.6, 1.6], 0.36, 0.26);
  return b.geometry();
}

function lampMat(color) {
  const m = new THREE.MeshBasicMaterial({ color });
  C.mats.push(m);
  return m;
}

function build(group) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  C.mats.push(mat);
  const van = new THREE.Mesh(vanGeometry(), mat);
  van.name = 'gs-repair-van';
  // The beacon: steady amber, never flashing.
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 10), lampMat(AMBER));
  beacon.position.set(0, 2.3, -1.4);
  beacon.name = 'gs-beacon';
  van.add(beacon);
  group.add(van);
  C.van = van;
  C.men = [0, 1].map((i) => {
    const p = createPerson({ outfit: 'staff', seed: 41 + i * 7, lite: true });
    p.name = `gs-engineer-${i}`;
    // The work lamp on its stand, carried and set down by the first engineer.
    if (i === 0) {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6), new THREE.MeshLambertMaterial({ color: 0x3a3f46 }));
      C.mats.push(pole.material);
      pole.position.y = 0.7;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.1), lampMat(0xfff1d6));
      head.position.y = 1.45;
      lamp.add(pole, head);
      lamp.name = 'gs-work-lamp';
      lamp.visible = false;
      group.add(lamp);
      p.userData.lamp = lamp;
    }
    group.add(p);
    return p;
  });
}

/** Where on the aeroplane a part is (body frame, metres): the spot the engineers walk to. */
export function partSpot(id) {
  const semi = (SPEC.wingSpan || 11) / 2;
  const len = semi * 1.6;
  if (id && id.startsWith('leg:')) {
    const gp = (SPEC.gearPoints || []).find((g) => g.name === id.slice(4));
    if (gp) return Math.abs(gp.pos.x) < 0.3 ? new THREE.Vector3(1.2, 0, gp.pos.z - 1) : new THREE.Vector3(gp.pos.x + Math.sign(gp.pos.x) * 1.4, 0, gp.pos.z);
  }
  if (id === 'flaps' || id === 'leak' || id === 'fail:fuelLeak') return new THREE.Vector3(-semi * 0.5, 0, len * 0.08 + 1.5);
  if (id === 'rudder' || id === 'fail:elevator') return new THREE.Vector3(1.2, 0, len * 0.45);
  if (id === 'engines' || id === 'fail:engine' || id === 'fail:roughEngine') return new THREE.Vector3(-semi * 0.3, 0, -1.5);
  if (id === 'fail:tyre' || id === 'fail:brakes' || id === 'fail:gear') return new THREE.Vector3(-2.5, 0, 0.5);
  return new THREE.Vector3(-2.6, 0, -len * 0.15);
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
function toWorld(ac, v, out) {
  const yaw = _e.setFromQuaternion(ac.quat, 'YXZ').y;
  _q.setFromAxisAngle(_up, yaw);
  out.copy(v).applyQuaternion(_q).add(ac.pos);
  return out;
}

function groundY(sim, x, z, fallback) {
  try {
    const h = heightAt(x, z);
    if (Number.isFinite(h)) return h;
  } catch (e) { void e; }
  return fallback;
}

/** The crew comes out to work on `part` (repair-jobs id). Builds them the first time. */
export function crewArrive(sim, group, part) {
  if (!group || !sim || !sim.aircraft) return false;
  if (C.group !== group) {
    crewGone();
    C.group = group;
    build(group);
  }
  const ac = sim.aircraft;
  const y = groundY(sim, ac.pos.x, ac.pos.z, ac.pos.y - 1.5);
  C.y = Number.isFinite(y) ? y : ac.pos.y - 1.5;
  const semi = (SPEC.wingSpan || 11) / 2;
  C.park = toWorld(ac, new THREE.Vector3(-(semi + 6), 0, -2), new THREE.Vector3());
  C.from = toWorld(ac, new THREE.Vector3(-(semi + 6), 0, -START_OFF), new THREE.Vector3());
  C.van.position.set(C.from.x, C.y, C.from.z);
  C.van.visible = true;
  for (const m of C.men) m.visible = false;
  C.state = 'driving';
  C.t = 0;
  C.seen++;
  crewWork(sim, part);
  return true;
}

/** Move the engineers to another part (the next line on the list). */
export function crewWork(sim, part) {
  if (!sim || !sim.aircraft) return;
  C.part = part;
  C.target = toWorld(sim.aircraft, partSpot(part), new THREE.Vector3());
}

/** Done: walk back to the van and drive off. */
export function crewLeave() {
  if (C.state === 'none' || C.state === 'leaving' || C.state === 'driveoff') return;
  C.state = 'leaving';
}

/** Gone at once (a new flight, the map changed). */
export function crewGone() {
  if (C.van && C.van.parent) C.van.parent.remove(C.van);
  for (const m of C.men) {
    if (m.userData.lamp && m.userData.lamp.parent) m.userData.lamp.parent.remove(m.userData.lamp);
    if (m.parent) m.parent.remove(m);
    disposePerson(m);
  }
  if (C.van) C.van.geometry.dispose();
  for (const m of C.mats) m.dispose();
  C.mats = [];
  C.van = null;
  C.men = [];
  C.group = null;
  C.state = 'none';
}

const _d = new THREE.Vector3();
function stepTo(obj, to, speed, dt) {
  _d.set(to.x - obj.position.x, 0, to.z - obj.position.z);
  const d = _d.length();
  if (d < 0.05) return true;
  const s = Math.min(d, speed * dt);
  obj.position.x += (_d.x / d) * s;
  obj.position.z += (_d.z / d) * s;
  obj.rotation.y = Math.atan2(-_d.x, -_d.z);
  return d - s < 0.05;
}

/** Each frame. */
export function crewStep(sim, dt) {
  if (C.state === 'none' || !C.van) return;
  C.t += dt;
  const men = C.men;
  if (C.state === 'driving') {
    if (stepTo(C.van, C.park, VAN_SPEED, dt)) {
      C.state = 'working';
      men.forEach((m, i) => {
        m.visible = true;
        m.position.set(C.park.x + (i ? 1.2 : -1.2), C.y, C.park.z + 1.5);
      });
    }
  } else if (C.state === 'working' && C.target) {
    men.forEach((m, i) => {
      const to = _t.set(C.target.x + (i ? 0.9 : -0.9), C.y, C.target.z + (i ? 0.6 : -0.6));
      const there = stepTo(m, to, WALK, dt);
      posePerson(m, dt, { speed: there ? 0 : WALK });
      if (there && sim.aircraft) {
        // Face the aeroplane while working.
        m.rotation.y = Math.atan2(-(sim.aircraft.pos.x - m.position.x), -(sim.aircraft.pos.z - m.position.z));
      }
      const lamp = m.userData.lamp;
      if (lamp) {
        lamp.visible = there;
        if (there) lamp.position.set(m.position.x + 0.6, C.y, m.position.z + 0.6);
      }
    });
  } else if (C.state === 'leaving') {
    let back = 0;
    men.forEach((m, i) => {
      const to = _t.set(C.park.x + (i ? 1.2 : -1.2), C.y, C.park.z + 1.5);
      const there = stepTo(m, to, WALK * 1.2, dt);
      posePerson(m, dt, { speed: there ? 0 : WALK });
      if (m.userData.lamp) m.userData.lamp.visible = false;
      if (there) back++;
    });
    if (back === men.length) {
      for (const m of men) m.visible = false;
      C.state = 'driveoff';
    }
  } else if (C.state === 'driveoff') {
    if (stepTo(C.van, C.from, VAN_SPEED, dt)) {
      C.van.visible = false;
      C.state = 'none';
    }
  }
}
const _t = new THREE.Vector3();

/** For the tests: { state, van, men, part, seen }. */
export function crewState() {
  return {
    state: C.state, van: !!(C.van && C.van.visible), men: C.men.filter((m) => m.visible).length, part: C.part || null, seen: C.seen,
    lamp: !!(C.men[0] && C.men[0].userData.lamp && C.men[0].userData.lamp.visible),
  };
}
