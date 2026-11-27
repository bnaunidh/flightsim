/**
 * Where the dust comes from, every frame: the player's rotor, propeller or
 * jet and wheels, and the nearest low helicopter of anybody else's
 * (features/sky.js bodies) — fetched by ../ground-wash.js the first time a
 * flight starts, never in the first load.
 *
 * Per source, a few times a second, the ground under it is asked what it is
 * (model.js classifySurface) and the air how hard it is blowing there
 * (downwash, engineWash, wheelDust). Every frame each source then makes its
 * share of puffs from ./fx.js's one pool. The levels are eased in and out
 * (about a second up, a little more down), so lifting off, landing, opening
 * the throttle or crossing from the runway on to the grass never switches
 * anything on or off at once.
 */
import * as THREE from '../../vendor/three.module.js';
import { SPEC } from '../../aircraft/physics.js';
import { mainWheelContacts } from '../../aircraft/tyre-smoke.js';
import { fieldWetness } from '../../render/surfaces.js';
import { heightAt } from '../../world/terrain.js';
import { bodies } from '../sky.js';
import { GroundFx, FRAME } from './fx.js';
import { K, KIND_NAMES, SURF, tierOf, classifySurface, wetShare, downwash, engineWash, wheelDust, rateFor } from './model.js';

/** Seconds between looks at what the ground is. */
const SAMPLE_S = 0.2;
/** Past this far from the camera nothing new is made (a tower view across the field still sees the rotor's). */
const FAR_M = 1400;
/** Other people's helicopters: looked for twice a second, within this far of the camera. */
const AI_SCAN_S = 0.5;
const AI_NEAR_M = 450;
/** Opacity of a fresh puff by ground: thin over grass and runway, thick over sand and snow (the brownout). */
const ALPHA = [0.4, 0.8, 0.75, 0.45, 0.7, 0.22, 0.2];
/** The same for dust off tyres and out of a slipstream: a dry strip's bare earth between the grass shows more. */
const ALPHA_ROLL = [0.6, 0.85, 0.8, 0.5, 0.7, 0, 0];
/** The ground pattern's colour by ground: flattened grass shows its paler underside; water its white. */
const DISC_COL = [[0.88, 0.92, 0.72], null, null, null, [0.95, 0.96, 0.99], null, [0.86, 0.9, 0.93]];
const WATER_COL = SURF[K.WATER].col;

const surf = () => ({ kind: K.GRASS, col: [0.7, 0.7, 0.6], bits: [0.4, 0.4, 0.3], y: 0, wet: 0 });
const S = {
  fx: null,
  scene: null,
  quality: null,
  time: 0,
  sampleT: 0,
  heli: 0,
  eng: 0,
  wheel: 0,
  aiLevel: 0,
  ai: null,
  aiScanT: 0,
  acc: { ring: 0, bits: 0, blast: 0, wheel: 0, spray: 0, ai: 0 },
  sHub: surf(),
  sBlast: surf(),
  sWheel: surf(),
  sAi: surf(),
  dw: { level: 0, vi: 0, hubH: 0, ringR: 0 },
  aiDw: { level: 0, vi: 0, hubH: 0, ringR: 0 },
  ws: { dust: 1, spray: 0 },
  push: { x: 0, z: 0, r: 0, v: 0, on: false },
  centre: new THREE.Vector3(),
  wind: new THREE.Vector3(),
  hubSlope: 0,
  contacts: null,
  contactsFor: null,
  last: { kind: -1, target: 0 },
};

const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _hub = new THREE.Vector3();
const _q = new THREE.Vector3();

const rnd = Math.random;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Ease `cur` toward `want`: `up` and `down` per second. */
const ease = (cur, want, dt, up, down) => cur + (want - cur) * (1 - Math.exp(-dt * (want > cur ? up : down)));

/** Build (or rebuild for a new graphics tier) the pool and warm its programs. Called when the module arrives. */
export function prepare(sim) {
  ensure(sim);
}

function ensure(sim) {
  const q = (sim.settings && sim.settings.quality) || 'high';
  if (S.fx && S.quality === q && S.scene === sim.scene) {
    if (S.fx.group.parent !== sim.scene && sim.scene) sim.scene.add(S.fx.group);
    return S.fx;
  }
  if (S.fx) S.fx.dispose();
  S.fx = null;
  if (!sim.scene) return null;
  S.fx = new GroundFx(sim.scene, tierOf(q));
  S.quality = q;
  S.scene = sim.scene;
  // Compiled now, on the loading screen or the menu, not at the first sight of dust.
  if (typeof sim.warmShaders === 'function') {
    S.fx.mesh.visible = S.fx.disc.visible = true;
    try {
      sim.warmShaders(S.fx.group);
    } catch (e) {
      /* the first frame compiles it instead */
    }
    S.fx.mesh.visible = S.fx.disc.visible = false;
  }
  return S.fx;
}

/** A new flight, a stop, a placement: nothing carried over. */
export function reset() {
  if (S.fx) S.fx.clear();
  S.heli = S.eng = S.wheel = S.aiLevel = 0;
  S.ai = null;
  S.sampleT = 0;
  for (const k in S.acc) S.acc[k] = 0;
  S.contacts = null;
  S.contactsFor = null;
}

/** For the tests and the console. */
export function washState() {
  const fx = S.fx;
  return {
    built: !!fx,
    quality: S.quality,
    cap: fx ? fx.cap : 0,
    alive: fx ? fx.alive : 0,
    spawned: fx ? fx.spawned : 0,
    heli: S.heli,
    target: S.last.target,
    engine: S.eng,
    wheel: S.wheel,
    ai: S.aiLevel,
    surface: KIND_NAMES[S.last.kind] || null,
    disc: fx ? fx.discLevel : 0,
    discVisible: !!(fx && fx.disc.visible),
    drawn: !!(fx && fx.mesh.visible),
    hubH: S.dw.hubH,
    vi: S.dw.vi,
    fx,
  };
}

/** How many to make this frame from a rate (per second), carrying the fraction over. */
function take(key, rate, dt) {
  const a = S.acc[key] + rate * dt;
  const n = Math.floor(a);
  S.acc[key] = a - n;
  return n;
}

export function update(sim, dt) {
  if (!(dt > 0)) return;
  const fx = ensure(sim);
  if (!fx) return;
  dt = Math.min(dt, 0.1);
  S.time += dt;
  const ac = sim.aircraft;
  const live = sim.state === 'flying' && !sim.vehicle && ac && !ac.crashed && !ac.ditched;
  // Cruising: well above any wash this aircraft can make (over the ground or the sea, whichever is higher), nothing in the air, nothing easing out — nothing to do.
  const reach = SPEC.rotor ? 3.2 * (SPEC.rotorRadius || 4.2) + 4 : 0.4 * Math.max(8, SPEC.wingSpan || 11) + 8;
  if (live && !ac.onGround && Math.min(ac.agl, ac.pos.y) > reach && !fx.alive && !fx.disc.visible && S.heli + S.eng + S.wheel < 0.005 && (!S.ai || sim.settings.quality === 'low')) {
    S.heli = S.eng = S.wheel = 0;
    S.last.target = 0;
    if ((S.aiScanT -= dt) > 0 || sim.settings.quality === 'low') return;
  }
  const weather = sim.weather;
  if (weather && weather.windVector) weather.windVector(S.wind, 4);
  else S.wind.set(0, 0, 0);
  if (weather && weather.timeInfo) fx.setLight(weather.timeInfo.daylight);
  const cam = sim.camera;
  const near = live && cam && cam.position.distanceToSquared(ac.pos) < FAR_M * FAR_M;
  const wet = fieldWetness() || 0;
  const look = (S.sampleT -= dt) <= 0;
  if (look) S.sampleT = SAMPLE_S;
  S.push.on = false;

  if (live && SPEC.rotor) {
    rotorWash(sim, ac, dt, near, wet, look);
    S.eng = ease(S.eng, 0, dt, 2, 1.5);
    S.wheel = ease(S.wheel, 0, dt, 2, 1.5);
  } else {
    S.heli = ease(S.heli, 0, dt, 2.5, 1.3);
    if (fx.discLevel > 0) fx.setDisc(fx.disc.position.x, 0, fx.disc.position.z, S.discR || 10, Math.max(0, fx.discLevel - dt * 0.8), fx.discAt.water === 1, S.discCol || WATER_COL, S.time);
    if (live) planeWash(sim, ac, dt, near, wet, look);
    else {
      S.eng = ease(S.eng, 0, dt, 2, 1.5);
      S.wheel = ease(S.wheel, 0, dt, 2, 1.5);
    }
  }
  if (live && sim.settings && sim.settings.quality !== 'low') otherRotors(sim, ac, dt, look);
  else S.aiLevel = 0;
  fx.update(dt, S.wind, S.push);
}

/* ------------------------------------------------------------------ */
/* The player's rotor                                                   */
/* ------------------------------------------------------------------ */

function rotorWash(sim, ac, dt, near, wet, look) {
  const fx = S.fx;
  const R = SPEC.rotorRadius || 4.2;
  const hubY = Number.isFinite(SPEC.rotorHubY) ? SPEC.rotorHubY : 1.6;
  ac.up(_up);
  _hub.copy(ac.pos).addScaledVector(_up, hubY);
  if (look || S.last.kind < 0) {
    // The slope for the rock test: two more samples a few metres off.
    const h0 = heightAt(_hub.x, _hub.z);
    const hx = heightAt(_hub.x + 6, _hub.z);
    const hz = heightAt(_hub.x, _hub.z + 6);
    S.hubSlope = Math.hypot(hx - h0, hz - h0) / 6;
    classifySurface(_hub.x, _hub.z, wet, S.sHub, S.hubSlope);
    S.last.kind = S.sHub.kind;
  }
  const s = S.sHub;
  const hubH = Math.max(0, _hub.y - s.y);
  // A rotor turning: the engine running and the rotor speed up (ac.rotor.nr when the assist reports it).
  const nr = ac.rotor && Number.isFinite(ac.rotor.nr) ? ac.rotor.nr : ac.engineOn ? 1 : 0;
  const lift = Number.isFinite(ac._rotorLift) ? ac._rotorLift : ac.onGround ? 0.3 : 1;
  downwash(lift * Math.min(1, nr * nr), (SPEC.mass || 2200) + (ac.extraMass || 0), R, !!SPEC.rotorTandem, hubH, ac.groundSpeed || 0, nr > 0.2, S.dw);
  const target = S.dw.level;
  S.last.target = target;
  S.heli = ease(S.heli, target, dt, 2.2, 1.3);
  const level = S.heli;

  // Where the column meets the ground: straight down the rotor's axis, swept back by the speed.
  const tilt = Math.max(0.35, _up.y);
  const t = Math.min(hubH / tilt, hubH + 2 * R);
  const c = S.centre.copy(_hub).addScaledVector(_up, -t);
  const lag = hubH / Math.max(6, 2 * S.dw.vi);
  let ox = -ac.vel.x * lag;
  let oz = -ac.vel.z * lag;
  const om = Math.hypot(ox, oz);
  if (om > 1.5 * R) {
    ox *= (1.5 * R) / om;
    oz *= (1.5 * R) / om;
  }
  c.x += ox;
  c.z += oz;
  c.y = s.y;
  if (SPEC.rotorTandem) {
    // Two discs fore and aft: the cloud's middle is between them.
    ac.forward(_fwd);
    c.x -= _fwd.x * R * 0.3;
    c.z -= _fwd.z * R * 0.3;
  }
  const kind = s.kind;
  const p = SURF[kind];
  const ws = wetShare(kind, s.wet, S.ws);
  const ringR = S.dw.ringR * (SPEC.rotorTandem ? 1.3 : 1);

  // The ground pattern.
  const tier = fx.tier;
  const discOK = tier.disc === 'all' || (tier.disc === 'water' && kind === K.WATER);
  const dcol = DISC_COL[kind] || s.col;
  S.discR = ringR * 2.7;
  S.discCol = dcol;
  fx.setDisc(c.x, c.y, c.z, S.discR, discOK ? level * p.disc * (kind === K.PAVED ? 0 : 1) : 0, kind === K.WATER, dcol, S.time);

  // The outwash keeps pushing what is already in the air.
  const vWall = Math.min(24, 1.25 * S.dw.vi) * Math.min(1, level);
  S.push.x = c.x;
  S.push.z = c.z;
  S.push.r = ringR * 2.8;
  S.push.v = vWall * 1.1;
  S.push.on = level > 0.04;
  if (!near || level < 0.02) return;

  // The cloud: puffs on a ring a little inside the tips, blown out along the ground.
  const lifeK = p.life;
  const dustAmt = p.dust * ws.dust;
  const water = kind === K.WATER;
  /*
   * Spray over the sea is pale against dark water, so each puff drifting past a spot is a real change of
   * brightness there: fewer, bigger, slower, longer-lived and fainter puffs, each fading in over longer, so no
   * spot sees more than a couple of them come and go a second (the probe measured 2-4% of the screen
   * shimmering with the dust-sized ones).
   */
  const kSize = water ? 1.7 : 1;
  const kLife = water ? 1.5 : 1;
  const nRing = take('ring', rateFor(level * dustAmt, fx.cap, lifeK * kLife, water ? 0.32 : 0.85), dt);
  for (let i = 0; i < nRing; i++) {
    const th = rnd() * Math.PI * 2;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    const r0 = ringR * (0.55 + 0.55 * rnd());
    const u = vWall * (0.55 + 0.6 * rnd()) * (water ? 0.55 : 1);
    const size0 = Math.max(1.6, R * 0.45) * (0.75 + 0.5 * rnd()) * kSize;
    fx.spawn(
      c.x + cs * r0, c.y + 0.3 + rnd() * 0.6, c.z + sn * r0,
      cs * u + S.wind.x * 0.3, 0.4 + rnd() * (water ? 0.8 : 1.8), sn * u + S.wind.z * 0.3,
      size0, size0 * p.grow * (0.8 + 0.4 * rnd()), lifeK * kLife * (0.7 + 0.6 * rnd()),
      ALPHA[kind] * (0.6 + 0.4 * rnd()), water ? WATER_COL : s.col,
      // Spray and snow powder smooth (pale against dark sea or sky, a lumpy texture streaming past sparkles); dust lumpy.
      water || kind === K.SNOW ? FRAME.SMOOTH : rnd() < 0.22 ? FRAME.STREAK : FRAME.BILLOW,
      water ? -0.25 : 0.35, water ? 0.7 : 0.95, c.y,
    );
  }
  // Rain-wet ground: spray instead of dust.
  if (ws.spray > 0) {
    const nSp = take('spray', rateFor(level * ws.spray * 0.6, fx.cap, 1.8, 0.4), dt);
    for (let i = 0; i < nSp; i++) {
      const th = rnd() * Math.PI * 2;
      const r0 = ringR * (0.6 + 0.5 * rnd());
      const u = vWall * (0.5 + 0.5 * rnd());
      const size0 = Math.max(1, R * 0.25);
      fx.spawn(c.x + Math.cos(th) * r0, c.y + 0.3, c.z + Math.sin(th) * r0, Math.cos(th) * u, 0.6 + rnd(), Math.sin(th) * u,
        size0, size0 * 3, 1.6 * (0.7 + 0.6 * rnd()), 0.2, WATER_COL, FRAME.STREAK, -0.3, 1.0, c.y);
    }
  }
  // Bits: clippings, grit, droplets — thrown out low and fast, falling back.
  if (tier.debris && p.debris > 0) {
    const nBits = take('bits', level * p.debris * fx.cap * 0.22, dt);
    for (let i = 0; i < nBits; i++) {
      const th = rnd() * Math.PI * 2;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      const r0 = ringR * (0.5 + 0.6 * rnd());
      const u = vWall * (0.7 + 0.6 * rnd());
      const sz = 0.55 + 0.45 * rnd();
      fx.spawn(c.x + cs * r0, c.y + 0.2, c.z + sn * r0, cs * u, 1.2 + rnd() * 3, sn * u,
        sz, sz * 1.15, 0.8 + rnd() * 0.8, water ? 0.18 : 0.75, s.bits, FRAME.BITS, -9.8, 0.45, c.y);
    }
  }
}

/* ------------------------------------------------------------------ */
/* The player's aeroplane: prop wash or jet blast, and the wheels        */
/* ------------------------------------------------------------------ */

function planeWash(sim, ac, dt, near, wet, look) {
  const fx = S.fx;
  const span = SPEC.wingSpan || 11;
  const jet = !SPEC.propeller;
  ac.forward(_fwd);
  const fl = Math.hypot(_fwd.x, _fwd.z) || 1;
  const fx0 = _fwd.x / fl;
  const fz0 = _fwd.z / fl;
  // Where the slipstream meets the ground: a few metres behind a propeller's wing, a jet's blast a little behind its tail.
  const aft = jet ? 0.25 * span + 4 : 0.3 * span + 3;
  const bx = ac.pos.x - fx0 * aft;
  const bz = ac.pos.z - fz0 * aft;
  if (look || S.last.kind < 0) {
    classifySurface(bx, bz, wet, S.sBlast, 0);
    classifySurface(ac.pos.x, ac.pos.z, wet, S.sWheel, 0);
    S.last.kind = S.sWheel.kind;
  }
  const idle = SPEC.idleRpm || 0.18;
  const thrust = ac.engineOn ? Math.max(0, Math.min(1, ((ac.rpm || 0) - idle) / (1 - idle))) : 0;
  const ewWant = S.sBlast.kind === K.WATER ? 0 : engineWash(thrust, Math.max(0, ac.agl || 0), span, ac.engineOn);
  S.eng = ease(S.eng, ewWant, dt, 1.6, 1.0);
  const gs = ac.groundSpeed || 0;
  const wdWant = S.sWheel.kind === K.WATER || ac.onWater ? 0 : wheelDust(gs, ac.onGround);
  S.wheel = ease(S.wheel, wdWant, dt, 3, 1.2);
  S.last.target = Math.max(ewWant, wdWant);
  if (!near) return;

  // Prop wash / jet blast behind.
  const b = S.sBlast;
  const pb = SURF[b.kind];
  const wsb = wetShare(b.kind, b.wet, S.ws);
  const blastAmt = S.eng * pb.roll * wsb.dust * (jet ? 1 : 0.8);
  if (blastAmt > 0.01) {
    const n = take('blast', rateFor(blastAmt, fx.cap, pb.life, 0.45), dt);
    const blastV = (jet ? 18 : 10) * S.eng;
    const back = Math.max(1.5, blastV - gs * 0.5);
    const spread = jet && span > 20 ? 0.2 * span : 0.08 * span;
    for (let i = 0; i < n; i++) {
      const side = (rnd() - 0.5) * 2 * spread;
      const along = (rnd() - 0.3) * (jet ? 8 : 4);
      const x = bx - fx0 * along - fz0 * side;
      const z = bz - fz0 * along + fx0 * side;
      const sz = (jet ? 2.6 : 1.4) * (0.75 + 0.5 * rnd());
      const u = back * (0.6 + 0.6 * rnd());
      fx.spawn(x, b.y + 0.4, z, -fx0 * u + (rnd() - 0.5) * 2, 0.4 + rnd() * 1.4, -fz0 * u + (rnd() - 0.5) * 2,
        sz, sz * pb.grow, pb.life * (0.7 + 0.6 * rnd()), ALPHA_ROLL[b.kind] * (0.6 + 0.4 * rnd()), b.col,
        rnd() < 0.3 ? FRAME.STREAK : FRAME.BILLOW, 0.3, jet ? 0.55 : 0.9, b.y);
    }
  }

  // The wheels.
  if (S.wheel < 0.01 || !ac.onGround) return;
  const w = S.sWheel;
  const pw = SURF[w.kind];
  const wsw = wetShare(w.kind, w.wet, S.ws);
  const model = sim.model;
  if (S.contactsFor !== model) {
    S.contacts = mainWheelContacts(model, span);
    S.contactsFor = model;
  }
  const cts = S.contacts;
  const dustAmt = S.wheel * pw.roll * wsw.dust;
  if (dustAmt > 0.01) {
    const n = take('wheel', rateFor(dustAmt, fx.cap, pw.life, 0.5), dt);
    for (let i = 0; i < n; i++) {
      const ct = cts[i % cts.length];
      _q.set(ct[0], 0, ct[2]).applyQuaternion(ac.quat).add(ac.pos);
      const sz = (1.4 + 1.0 * rnd()) * Math.min(1.6, Math.max(1, span / 14));
      fx.spawn(_q.x + (rnd() - 0.5), w.y + 0.3, _q.z + (rnd() - 0.5),
        ac.vel.x * 0.18 + (rnd() - 0.5) * 1.6, 0.5 + rnd() * 1.2, ac.vel.z * 0.18 + (rnd() - 0.5) * 1.6,
        sz, sz * pw.grow * 1.1, pw.life * 0.9 * (0.7 + 0.6 * rnd()), ALPHA_ROLL[w.kind] * (0.6 + 0.4 * rnd()), w.col,
        FRAME.BILLOW, 0.25, 1.1, w.y);
    }
  }
  // A wet runway: spray off the tyres, at speed.
  if (wsw.spray > 0 && gs > 18) {
    const n = take('spray', rateFor(S.wheel * wsw.spray * 0.7, fx.cap, 1.6, 0.35), dt);
    for (let i = 0; i < n; i++) {
      const ct = cts[i % cts.length];
      _q.set(ct[0], 0, ct[2]).applyQuaternion(ac.quat).add(ac.pos);
      const sz = 0.8 + 0.4 * rnd();
      fx.spawn(_q.x, w.y + 0.3, _q.z, ac.vel.x * 0.35 + (rnd() - 0.5) * 2, 0.8 + rnd(), ac.vel.z * 0.35 + (rnd() - 0.5) * 2,
        sz, sz * 4, 1.4 * (0.7 + 0.6 * rnd()), 0.18, WATER_COL, FRAME.STREAK, -0.4, 1.2, w.y);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Other people's helicopters: the nearest low one, cheaply             */
/* ------------------------------------------------------------------ */

function otherRotors(sim, ac, dt, look) {
  const fx = S.fx;
  const cam = sim.camera;
  if ((S.aiScanT -= dt) <= 0) {
    S.aiScanT = AI_SCAN_S;
    S.ai = null;
    let best = AI_NEAR_M * AI_NEAR_M;
    const list = bodies();
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || !b.rotor || !b.pos) continue;
      const dx = b.pos.x - ac.pos.x;
      const dz = b.pos.z - ac.pos.z;
      if (dx * dx + dz * dz < 25) continue; // the player
      const d2 = cam.position.distanceToSquared(b.pos);
      if (d2 < best) {
        best = d2;
        S.ai = b;
      }
    }
    if (S.ai) classifySurface(S.ai.pos.x, S.ai.pos.z, fieldWetness() || 0, S.sAi, 0);
  }
  const b = S.ai;
  let want = 0;
  if (b) {
    const R = Math.max(3.5, (b.radius || 6) * 0.75);
    const hubH = b.pos.y + 1.5 - S.sAi.y;
    const v = b.vel ? Math.hypot(b.vel.x, b.vel.z) : 0;
    downwash(b.onGround ? 0.3 : 1, 2600 * (R / 5.3) ** 2, R, false, hubH, v, true, S.aiDw);
    want = S.aiDw.level * 0.6;
  }
  S.aiLevel = ease(S.aiLevel, want, dt, 2, 1.2);
  if (!b || S.aiLevel < 0.02) return;
  const s = S.sAi;
  const p = SURF[s.kind];
  const ws = wetShare(s.kind, s.wet, S.ws);
  const n = take('ai', rateFor(S.aiLevel * p.dust * ws.dust, fx.cap, p.life, 0.3), dt);
  const ringR = S.aiDw.ringR;
  const vWall = Math.min(22, 1.2 * S.aiDw.vi) * Math.min(1, S.aiLevel / 0.6);
  for (let i = 0; i < n; i++) {
    const th = rnd() * Math.PI * 2;
    const r0 = ringR * (0.55 + 0.55 * rnd());
    const u = vWall * (0.55 + 0.6 * rnd());
    const size0 = Math.max(1.2, ringR * 0.32) * (0.75 + 0.5 * rnd());
    fx.spawn(b.pos.x + Math.cos(th) * r0, s.y + 0.4, b.pos.z + Math.sin(th) * r0,
      Math.cos(th) * u, 0.4 + rnd() * 1.5, Math.sin(th) * u,
      size0, size0 * p.grow, p.life * (0.7 + 0.6 * rnd()), ALPHA[s.kind] * 0.8, s.kind === K.WATER ? WATER_COL : s.col,
      s.kind === K.WATER || s.kind === K.SNOW ? FRAME.SMOOTH : FRAME.BILLOW, s.kind === K.WATER ? -0.4 : 0.35, 0.95, s.y);
  }
}
