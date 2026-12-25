/**
 * The high airliners of the contrails (../contrails.js), near: who each one
 * is (a real type in one of the game's own airlines' paint), its model, and
 * its place in the sky's list of aircraft.
 *
 *   FAR      a few boxes three pixels across (../contrails.js): that is all
 *            there is to see, and nothing here is built or fetched.
 *   NEARER   than BUILD_M (it is a handful of pixels long) the game's own
 *            model of its type is made, as the rest of the traffic's is
 *            (aircraft/model-adapter.js; its real airframe too, above Low),
 *            its programs compiled in the background, and only then, and
 *            nearer than SHOW_M, drawn instead of the boxes. One is kept for
 *            the next that is the same type and paint; at most KEEP.
 *   SOLID    within SKY_M it is a body in the sky's list (../sky.js): on the
 *            minimap, and flying into it is a mid-air bump like any other,
 *            after which it falls. From the ground they are never that near.
 *            Not in sim.traffic, so the tower and the traffic warnings never
 *            hear of them: they are passing, far above anybody's circuit.
 */
import * as THREE from '../../vendor/three.module.js';
import { createAircraftModel, groundOffsetFor } from '../../aircraft/model-adapter.js';
import { loadRealModel, realModelsOn } from '../../aircraft/real-models.js';
import { getAircraft, specFor } from '../../aircraft/types.js';
import { airlinesFor, schemeFor, radioBrand, oneOf } from '../../aircraft/liveries.js';
import { warmShadersChunked } from '../../render/shader-warm.js';
import { registerBody, unregisterBody, radiusOfType } from '../sky.js';
import * as LOD from '../traffic/lod.js';
import { draw } from './rules.js';

/** Metres: start on the model; draw it; be a body in the sky's list. (Low builds late: it is the dearest thing here.) */
export const BUILD_M = Object.freeze({ low: 2600, medium: 5200, high: 6300, ultra: 7000 });
export const SHOW_M = Object.freeze({ low: 2200, medium: 4000, high: 5000, ultra: 5600 });
export const SKY_M = 7500;
const KEEP = 2;
/** The twins that cruise up there. */
const TYPES = Object.freeze(['a320', 'b737', 'a321', 'b787', 'a350', 'b777']);

const POOL = [];
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

/** Who crossing `i` of the day is: { type, scheme, n, name, key }, the same for the same seed. */
export function castLiner(seed, i) {
  let type = getAircraft(TYPES[Math.floor(draw(seed, 90 + i * 3) * TYPES.length)]);
  if (!type || !TYPES.includes(type.id)) type = getAircraft('a320');
  const al = airlinesFor(type);
  const scheme = (al.length && al[Math.floor(draw(seed, 91 + i * 3) * al.length)]) || schemeFor(type, 'house');
  const n = 100 + Math.floor(draw(seed, 92 + i * 3) * 880);
  return { type, scheme, n, name: `${radioBrand(scheme) || 'Airliner'} ${n}`, key: `${type.id}|${(scheme && scheme.id) || 'house'}` };
}

function dispose(slot) {
  const i = POOL.indexOf(slot);
  if (i >= 0) POOL.splice(i, 1);
  slot.dead = true;
  const m = slot.model;
  if (!m) return;
  if (m.parent) m.parent.remove(m);
  const seen = new Set();
  m.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) {
      seen.add(o.geometry);
      o.geometry.dispose();
    }
    for (const mt of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      if (seen.has(mt)) continue;
      seen.add(mt);
      mt.dispose();
    }
  });
}

/**
 * The dressers that go over the scene every two seconds (the HD skin, features/textures-hd.js; its relief, aircraft/
 * plane-depth.js) have been over it: nothing new for longer than that. Before the compile: after it, each was a program
 * more, made in the frame that first drew it, with the airliner on screen.
 */
const DRESS_MS = 2300;
const DRESS_MOST_MS = 9000;
async function dressed(m, slot) {
  const t0 = performance.now();
  let since = t0;
  let was = -1;
  while (!slot.dead && performance.now() - since < DRESS_MS && performance.now() - t0 < DRESS_MOST_MS) {
    let n = 0;
    m.traverse((o) => {
      for (const x of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) n += 1 + x.version;
    });
    if (n !== was) since = performance.now();
    was = n;
    await new Promise((f) => setTimeout(f, 200));
  }
}

/**
 * The model of this one, its programs compiled in the background; `slot.ready` once it can be drawn without a hitch.
 * (Making it is one frame of 30-60 ms on a laptop, as every aircraft of the traffic costs; the rest of this is 6 ms.)
 */
async function build(sim, group, L, quality) {
  const { type, scheme, n, key } = L.who;
  const slot = { key, model: null, ready: false, dead: false, owner: L, group, state: null, small: null, tier: -1, ride: 0 };
  L.slot = slot;
  POOL.push(slot);
  for (let i = 0; POOL.length > KEEP && i < POOL.length; i++) if (!POOL[i].owner) dispose(POOL[i--]);
  if (quality !== 'low' && realModelsOn()) await loadRealModel(type.id).catch(() => null);
  if (slot.dead || !group.parent) return void dispose(slot);
  let m = null;
  try {
    m = createAircraftModel({ type, livery: oneOf(scheme, n) });
    // No real lights: each is another loop in every lit shader on screen (../traffic.js).
    const lights = [];
    m.traverse((o) => {
      if (o.isLight) lights.push(o);
      if (o.isMesh) o.castShadow = false;
    });
    for (const l of lights) if (l.parent) l.parent.remove(l);
    slot.ride = m.userData.fleetBridge ? groundOffsetFor(m, specFor(type.id)) : 0;
    const probe = LOD.probeMotion(m, THREE);
    if (!m.userData.fleetBridge) LOD.mergeStatic(m, THREE, probe);
    slot.small = LOD.smallParts(m, THREE, probe.shownBySelf);
  } catch (e) {
    console.warn(`[contrails] could not build a ${type.id}; it stays a far shape`, e);
    if (!m) return;
  }
  m.name = `contrail-liner:${type.id}`;
  m.visible = false;
  slot.model = m;
  group.add(m);
  await dressed(m, slot);
  if (slot.dead) return;
  await warmShadersChunked(sim.renderer, m, sim.camera, sim.scene, { budgetMs: 6, show: [m] });
  if (!slot.dead) slot.ready = true;
}

/** Let its model go back to the pool (or, in pieces, away). */
function release(L, broken = false) {
  const s = L.slot;
  L.slot = null;
  if (!s) return;
  s.owner = null;
  if (s.model) s.model.visible = false;
  if (broken || !s.ready) dispose(s);
}

/**
 * One liner's frame. L: { who, src: { pos, vel }, down }. `dist` from the eye.
 * True when its model is drawn (the boxes are then not).
 */
export function linerNear(sim, group, L, dist, dt, quality, i) {
  if (dist < SKY_M) {
    if (!L.body) {
      const src = L.src;
      L.body = registerBody({
        id: `high-liner-${i}`,
        kind: 'npc',
        name: L.who.name,
        bodyName: L.who.name,
        pos: src.pos,
        vel: L.vel,
        radius: radiusOfType(L.who.type),
        crew: 2,
        uniform: 'captain',
        typeId: L.who.type.id,
        onGround: false,
        // Its trail is ../contrails.js's own already.
        __trail: src,
        hit: () => {
          L.down = true;
        },
        take: () => {
          L.gone = true;
        },
        get heading() {
          return (Math.atan2(L.vel.x, -L.vel.z) * 180) / Math.PI;
        },
        get model() {
          return L.slot && L.slot.model && L.slot.model.visible ? L.slot.model : null;
        },
      });
    }
  } else if (L.body && dist > SKY_M * 1.1) {
    unregisterBody(L.body);
    L.body = null;
  }
  const q = BUILD_M[quality] ? quality : 'low';
  if (!L.slot && !L.down && dist < BUILD_M[q]) {
    const free = POOL.find((s) => !s.owner && s.ready && s.key === L.who.key && s.group === group);
    if (free) {
      free.owner = L;
      L.slot = free;
    } else build(sim, group, L, quality);
  } else if (L.slot && L.slot.ready && !L.down && dist > BUILD_M[q] * 1.5) release(L);
  const s = L.slot;
  const on = !!(s && s.ready && s.model && (L.down || dist < SHOW_M[q]));
  if (!s || !s.model) return false;
  s.model.visible = on;
  if (!on) return false;
  const m = s.model;
  const v = L.vel;
  _e.set(L.down ? Math.atan2(v.y, Math.hypot(v.x, v.z)) : 0, Math.atan2(-v.x, -v.z), L.roll || 0, 'YXZ');
  _q.setFromEuler(_e);
  m.position.copy(L.src.pos);
  m.position.y += s.ride;
  m.quaternion.copy(_q);
  const tier = dist < 400 ? 0 : dist < 1200 ? 1 : dist < 2000 ? 2 : 3;
  if (s.small && s.tier !== tier) {
    s.tier = tier;
    LOD.showParts(s.small, tier === 0 ? 0 : tier === 1 ? 0.9 : tier === 2 ? 4 : 8);
  }
  if (m.userData.update && dt > 0 && !L.down && !s.still) {
    const st = s.state || (s.state = {
      controls: { pitch: 0, roll: 0, yaw: 0, throttle: 0.8, brakes: 0 }, rpm: 0.85, flaps: 0, gearPos: 0, gearDown: false,
      onGround: false, groundSpeed: 0, engineOn: true, agl: 9000, alt: 0, airspeed: 0, ias: 0, propBlur: 1,
      vel: L.vel, pos: L.src.pos, quat: new THREE.Quaternion(), winchLength: 0,
    });
    st.vel = L.vel;
    st.pos = L.src.pos;
    st.quat.copy(_q);
    st.alt = L.src.pos.y;
    st.groundSpeed = st.airspeed = st.ias = L.src.speed;
    try {
      m.userData.update(dt, st, sim.weather);
    } catch (e) {
      s.still = true;
    }
  }
  return true;
}

/** This one has gone (its crossing over, taken over, fallen into the sea). */
export function linerGone(L) {
  if (L.body) unregisterBody(L.body);
  L.body = null;
  release(L, !!L.down);
}

/** A new flight or a new world: nothing kept. */
export function clearLinerModels() {
  while (POOL.length) dispose(POOL[0]);
}

/** For the tests. */
export function linerModels() {
  return POOL;
}
