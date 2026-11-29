/**
 * THE DAMAGE MODEL — "PLEASE ADD THE DAMAGE SYSTEM BUT BETTER UI WISE AND
 * PHYSICS WISE" (the owner). With Settings "Damage instead of crashes" on,
 * a knock hurts the PART that took it, and each part fails the way it would:
 *
 *   a wing     less lift, more drag, rolls you towards it (damage-handling.js,
 *              as before) — and now the engines on it are hurt by how near
 *              the hit they were, its tank holes and leaks (LEVELS.LEAK), and
 *              hard enough it jams the flaps where they are (LEVELS.FLAPS)
 *   the tail   goes soft (as before); hard enough it jams the rudder
 *   an engine  gives less thrust, one by one (rules.js engineShare): a hurt
 *              outboard engine swings the nose towards it, a dead one more
 *   the gear   a damaged undercarriage folds a leg on a firm landing
 *              (rules.js gearFolds): the wing root or the nacelle scrapes the
 *              runway (physics.js `hurt.gearGone`) and she slews to that side
 *   a tree     slows you by what it takes to go through it, crunches, and
 *              hurts the part that went into it (rules.js treeBlow) — only
 *              the nose into a trunk at speed, or a tree that would stop
 *              you, still crashes
 *   the sea    a wing tip, a float or a light aeroplane's belly brushing it
 *              throws a spray trail behind it and hisses, and tugs her round
 *              towards it (rules.js skimOk) — a dig-in still crashes or
 *              ditches (ditching.js), exactly as before
 *   a leak     failures.fuelLeak, or a holed tank: a thin light-grey mist
 *              streams off that wing's trailing edge, longer the faster you
 *              go, drips and puddles when parked, stops when the tanks are dry
 *
 * The flight model's side is a handful of lines (physics.js `hurt`,
 * `strikeHook`; ditching.js `skimHook`); everything else is here, in the
 * features bundle, so the first load does not carry it. Nothing hurt,
 * nothing changes: `hurt` stays null and handlingFor() returns null, so an
 * undamaged flight is the very same arithmetic (tests/features/breakup.mjs).
 *
 * The diagram (hud.js setDamage, damage-planform.js) gets the engines and the
 * undercarriage drawn on it here: a dot on the plan per engine and a numbered
 * row under it, 1 the leftmost as a pilot counts them, each green, yellow,
 * amber or red, steady (no pulse: Reduce flashing, WCAG 2.3.1).
 */

import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { SPEC, EVENTS, PHYSICS_STEP } from '../aircraft/physics.js';
import { heightAt } from '../world/terrain.js';
import { frameFor } from '../game/breakup.js';
import { damagePlanform } from '../ui/damage-planform.js';
import { engineShare, engineHits, LEVELS, leakRate, gearFolds, treeBlow, skimOk, band, ENGINE_DEAD } from './damage/rules.js';
import { treeHit, skim, SKIM_EVERY } from './damage/sounds.js';
import { ditchClass } from './ditching/judge.js';

const G = 9.81;
const FPM = 196.85;
const WORDS = { 1: 'yellow', 2: 'amber', 3: 'red' };
const BAND_CLASS = ['', 'is-light', 'is-hurt', 'is-bad'];

const S = {
  sim: null,
  ac: null,
  type: null,
  lightAc: false,
  frame: null,
  engines: [], // [{ x, z, d }], left to right
  lostRef: null,
  trees: new WeakSet(),
  skim: { t: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, n: 0, said: false, side: 0 },
  sound: { skim: 0 },
  // Visuals, made the first time they are wanted.
  group: null,
  mist: null,
  mistLoading: null,
  sea: null,
  seaLoading: null,
  puddle: null,
  drops: null,
  time: 0,
  light: { sun: [1, 0.975, 0.93], amb: [0.7, 0.76, 0.86] },
  wind: new THREE.Vector3(),
  dropT: 0,
  hudKey: '',
  stats: { trees: 0, skims: 0, folds: 0, leaks: 0 },
};

const _v = new THREE.Vector3();
const _r = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Quaternion();
const forgiving = (ac) => (ac.difficulty === 'easy' ? 1.3 : ac.difficulty === 'realistic' ? 0.8 : 1);
// A light aeroplane or a floatplane (ditching's own classes); with no type yet known (the node tests), by its mass.
const lightType = () => !!SPEC.floats || (S.type ? S.lightAc : (SPEC.mass || 0) < 3000);

/* ---- the aeroplane's engines ------------------------------------------ */

function setType(sim) {
  const type = sim.aircraftType || null;
  if (type === S.type) return;
  S.type = type;
  S.lightAc = !!(type && type.aero && type.aero.floats) || ditchClass(type) === 'light';
  S.frame = null;
  S.engines = [];
  try {
    S.frame = type && type.shape ? frameFor(type) : null;
  } catch (e) {
    S.frame = null;
  }
  const f = S.frame;
  if (f && f.family !== 'rotor' && f.engines && f.engines.length >= 2) {
    S.engines = f.engines.map((e) => ({ x: e.x, z: e.z, d: 0 })).sort((a, b) => a.x - b.x);
  }
  S.hudKey = '';
}

/** One-by-one engine thrust into the flight model's `hurt`, with whatever the break-up took off. */
function pushEngines(ac) {
  if (!S.engines.length) return;
  // A story's own engine loss (ch06's fire drill) keeps the handling it was tuned against.
  if (ac.lost && ac.lost.scripted) return;
  const lost = ac.lost && Array.isArray(ac.lost.engines) ? ac.lost.engines : [];
  // The pilot's own switches (features/aircraft-power.js ac.engRun, left to right): a shut-down engine gives nothing.
  const run = Array.isArray(ac.engRun) && ac.engRun.length === S.engines.length ? ac.engRun : null;
  const list = S.engines.map((e, i) => (run ? { x: e.x, d: e.d, run: run[i] } : { x: e.x, d: e.d }));
  for (const l of lost) {
    // The break-up's engine ids are its own: matched by where it was along the span.
    let best = -1;
    let bd = Infinity;
    list.forEach((e, i) => {
      const dd = Math.abs(e.x - (+l.x || 0));
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    if (best >= 0) list[best].d = 1;
  }
  const any = list.some((e) => e.d > 0 || (e.run != null && e.run < 1));
  if (!any && !ac.hurt) return;
  const share = engineShare(list);
  const h = hurtOf(ac);
  h.thrust = share.thrust;
  h.yawArm = share.yawArm;
  h.engines = list;
}

function hurtOf(ac) {
  if (!ac.hurt) ac.hurt = { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, leak: 0, leakSide: 0, engines: null };
  return ac.hurt;
}

/* ---- a knock ------------------------------------------------------------ */

function onDamage(d) {
  const sim = S.sim;
  const ac = S.ac;
  if (!sim || !ac || !d || ac.crashed) return;
  setType(sim);
  const level = d.level || 0;
  const say = (t) => sim.hud && sim.hud.notify && sim.hud.notify(t, 'warn', 4.5);
  if (d.part === 'leftWing' || d.part === 'rightWing') {
    const side = d.part === 'leftWing' ? -1 : 1;
    if (S.engines.length) {
      let hitX = null;
      if (d.point && d.point.isVector3) {
        _q.copy(ac.quat).invert();
        hitX = _v.copy(d.point).sub(ac.pos).applyQuaternion(_q).x;
      }
      const semi = (S.frame && S.frame.semi) || 10;
      const adds = engineHits(S.engines, side, hitX, d.severity || 0, semi * 0.45);
      S.engines.forEach((e, i) => {
        const was = e.d;
        e.d = Math.min(1, e.d + adds[i]);
        if (e.d >= ENGINE_DEAD) e.d = 1;
        if (was < 1 && e.d >= 1) say(`Engine ${i + 1} has failed — hold the nose straight with the rudder`);
      });
      pushEngines(ac);
    }
    const h = level >= LEVELS.LEAK || level >= LEVELS.FLAPS ? hurtOf(ac) : ac.hurt;
    if (h && level >= LEVELS.LEAK && SPEC.fuelCapacity > 0) {
      const rate = leakRate(level);
      if (!h.leak) {
        S.stats.leaks++;
        say(`The ${side < 0 ? 'left' : 'right'} wing tank is leaking fuel — land soon`);
      }
      if (rate > h.leak) {
        h.leak = rate;
        h.leakSide = side;
      }
    }
    if (h && level >= LEVELS.FLAPS && !h.flapsJam) {
      h.flapsJam = true;
      say(`Flaps jammed at ${Math.round(ac.flaps * 100)}% — plan a faster landing`);
    }
  } else if (d.part === 'tail' && level >= LEVELS.RUDDER) {
    const h = hurtOf(ac);
    if (h.rudderJam == null) {
      // Stuck about where it was, never hard over: a pull you can fly against on the ailerons.
      h.rudderJam = Math.round(Math.max(-0.25, Math.min(0.25, (ac.controls.yaw || 0) * 0.5)) * 100) / 100;
      say('Rudder jammed — steer with the ailerons and the brakes');
    }
  }
  paintHud(sim, true);
}

/** A firm arrival on a damaged undercarriage folds a leg. */
function onTouchdown(grade) {
  const sim = S.sim;
  const ac = S.ac;
  if (!sim || !ac || ac.crashed || !grade || grade.crashed || !ac.survivableStrikes) return;
  const gear = ac.damage.gear || 0;
  const sink = Math.max(0, +grade.vsFpm || 0);
  if (!gearFolds(gear, sink, forgiving(ac))) return;
  const h = hurtOf(ac);
  h.gearGone = h.gearGone || {};
  const wc = ac.wheelCompression || {};
  const leg = h.gearGone.left ? 'right' : h.gearGone.right ? 'left' : (wc.right || 0) > (wc.left || 0) ? 'right' : 'left';
  if (h.gearGone[leg]) return;
  h.gearGone[leg] = true;
  S.stats.folds++;
  const gp = (SPEC.gearPoints || []).find((g) => g.name === leg);
  const at = gp ? gp.pos.clone().applyQuaternion(ac.quat).add(ac.pos) : ac.pos.clone();
  ac.takeHit('gear', 0.25, `The ${leg} main gear folded`, at);
  if (sim.hud && sim.hud.notify) sim.hud.notify(`The ${leg} main gear has folded — keep her straight and brake`, 'warn', 5);
  if (sim.rig && sim.rig.kick) sim.rig.kick(0.7);
}

/* ---- the strike hook: a tree, or the sea ------------------------------- */

/** physics.js, per hard point in the sea or an obstacle: true = dealt with here, fly on; 'crash' = the big hit; false = not ours. */
export function strike(ac, hp, world, surface, hit) {
  if (ac.crashed || ac.ditched) return false;
  if (hit) return hit.what && /tree/i.test(hit.what) ? treeStrike(ac, hp, world, hit) : false;
  return SPEC.rotor ? false : seaSkim(ac, hp, world, surface);
}

/** The velocity of a body point (world), into `out`. */
function pointVel(ac, local, out) {
  _r.copy(local).applyQuaternion(ac.quat);
  return out.copy(ac.omega).applyQuaternion(ac.quat).cross(_r).add(ac.vel);
}

/** A push `F` (world, newtons) at body point `local` for `dt`: the aeroplane's speed and its turning. */
function push(ac, local, F, dt, turnShare = 1) {
  const m = SPEC.mass || 1000;
  ac.vel.addScaledVector(F, dt / m);
  _r.copy(local).applyQuaternion(ac.quat);
  const tq = _v.copy(_r).cross(F);
  _q.copy(ac.quat).invert();
  tq.applyQuaternion(_q);
  ac.omega.x += ((tq.x / (SPEC.Ixx || m * 4)) * dt) * turnShare;
  ac.omega.y += ((tq.y / (SPEC.Iyy || m * 6)) * dt) * turnShare;
  ac.omega.z += ((tq.z / (SPEC.Izz || m * 3)) * dt) * turnShare;
}

function treeStrike(ac, hp, world, hit) {
  if (!ac.survivableStrikes) return false;
  // A tree already gone through is broken: the other hard points pass where it was.
  if (S.trees.has(hit)) return true;
  const pv = pointVel(ac, hp.pos, _f);
  const speed = pv.length();
  const res = treeBlow({
    part: hp.part,
    speed,
    mass: SPEC.mass,
    trunk: Math.min(hit.x1 - hit.x0, hit.z1 - hit.z0),
    height: hit.y1 - hit.y0,
    forgiving: forgiving(ac),
  });
  if (res.crash) return 'crash';
  S.trees.add(hit);
  S.stats.trees++;
  // What the tree took comes off the speed, at the point that hit it, so a
  // wing tip through it swings her round towards that side.
  const m = SPEC.mass || 1000;
  const dv = speed * (1 - res.keep);
  if (speed > 0.5 && dv > 0) {
    _f.multiplyScalar(-(m * dv) / speed / PHYSICS_STEP); // the force over one step that takes dv off
    // Most of it is the trunk giving way; a quarter of the turn reaches the airframe, never a spin.
    const om = ac.omega.clone();
    push(ac, hp.pos, _f, PHYSICS_STEP, 0.25);
    const kick = ac.omega.clone().sub(om);
    const cap = 0.6;
    if (kick.length() > cap) ac.omega.copy(om).addScaledVector(kick, cap / kick.length());
  }
  ac.takeHit(hp.part, res.severity, 'Clipped a tree', world.clone());
  const sim = S.sim;
  if (sim && sim.audio && sim.audio.available && sim.audio.mixer) treeHit(sim.audio.mixer, 0.4 + res.severity);
  if (sim && sim.rig && sim.rig.kick) sim.rig.kick(0.4 + res.severity * 0.6);
  return true;
}

function seaSkim(ac, hp, world, surface) {
  const pv = pointVel(ac, hp.pos, _f);
  const closing = Math.max(0, -pv.y);
  const speed = Math.hypot(pv.x, pv.z);
  const depth = surface - world.y;
  if (!skimOk({ part: hp.part, closing, speed, depth, light: lightType(), damageOn: !!ac.survivableStrikes })) return false;
  const m = SPEC.mass || 1000;
  const wet = Math.min(1, depth / 0.3);
  // The water pulls the tip back (up to 0.8 g at a foot under) and holds it up (buoyancy and planing, and the
  // closing speed taken out over a fifth of a second): a tug round towards that side, and the tip lifted out.
  _f.set(-pv.x, 0, -pv.z);
  const h = _f.length();
  if (h > 0.01) _f.multiplyScalar((m * G * 0.8 * wet) / h);
  // Up: the closing speed taken out over a third of a second, and a little buoyancy — enough to hold the tip, not fling it.
  _f.y = m * G * 0.3 * wet + (m * closing) / 0.3;
  push(ac, hp.pos, _f, PHYSICS_STEP, 0.15);
  if (depth > 0.05) ac.pos.y += Math.min(depth, 0.02);
  const s = S.skim;
  s.t = 0.12;
  s.x = world.x;
  s.y = 0;
  s.z = world.z;
  s.vx = ac.vel.x;
  s.vz = ac.vel.z;
  s.side = hp.part === 'leftWing' ? -1 : hp.part === 'rightWing' ? 1 : 0;
  s.n++;
  s.wet = wet;
  return true;
}

/** ditching.js, before it judges a ditching: true when every wet point is only skimming (a tip, not a landing). */
export function skimOnly(ac) {
  if (SPEC.rotor) return false;
  let wet = 0;
  for (const hp of SPEC.hardPoints) {
    _v.copy(hp.pos).applyQuaternion(ac.quat).add(ac.pos);
    if (_v.y >= 0 || heightAt(_v.x, _v.z) >= 0) continue;
    wet++;
    const pv = pointVel(ac, hp.pos, _f);
    if (!skimOk({ part: hp.part, closing: Math.max(0, -pv.y), speed: Math.hypot(pv.x, pv.z), depth: -_v.y, light: lightType(), damageOn: !!ac.survivableStrikes })) return false;
  }
  if (ac.gearPos > 0.5) {
    for (const gp of SPEC.gearPoints) {
      _v.copy(gp.pos).applyQuaternion(ac.quat).add(ac.pos);
      if (_v.y < 0 && heightAt(_v.x, _v.z) < 0) return false;
    }
  }
  return wet > 0;
}

/* ---- the pictures ------------------------------------------------------ */

/** The fuel mist: thin, light grey, short-lived and sinking a little — the smoke trail's own tech (fun/fx.js). */
export const MIST = Object.freeze({
  pool: 420,
  lifeMin: 2,
  lifeMax: 3.2,
  size0: 0.85,
  growMin: 2,
  growMax: 3.5,
  fadeIn: 0.15,
  thinFrom: 0.2,
  rate: 120,
  spacing: 0.45,
  minRate: 0.15,
  burst: 10,
  alpha: 0.08,
  spread0: 0.2,
  spread1: 0.5,
  rise: -0.9,
  scatter: 0.4,
  rgb: [0.83, 0.84, 0.86],
});

function loadMist() {
  if (S.mistLoading) return;
  S.mistLoading = Promise.all([import('./fun/fx.js'), import('./fun/smoke.js')])
    .then(([fx, sm]) => {
      S.smokeLight = sm.smokeLight;
      if (!S.group) return;
      S.mist = new fx.SmokeTrail(MIST.pool, MIST);
      S.mist.points.name = 'damage-mist';
      S.group.add(S.mist.points);
    })
    .catch((e) => console.warn('[damage] the fuel mist did not load', e));
}

function loadSea(sim) {
  if (S.seaLoading) return;
  const low = !!(sim.settings && sim.settings.quality === 'low');
  S.seaLoading = import('./ditching/water-fx.js')
    .then((fx) => {
      if (!S.group) return;
      const had = new Set(S.group.children);
      S.sea = new fx.SeaFx(S.group, { low });
      // Named, for the flash probe's diagnosis (tests/flicker-probe.js hide).
      for (const c of S.group.children) if (!had.has(c)) c.name = 'damage-spray';
      S.sea.setLight(!!(sim.weather && sim.weather.isNight));
    })
    .catch((e) => console.warn('[damage] the spray did not load', e));
}

function pixelScale(sim) {
  const cam = sim.camera;
  const r = sim.renderer;
  const pr = r && r.getPixelRatio ? r.getPixelRatio() : 1;
  const hgt = (typeof window !== 'undefined' ? window.innerHeight : 800) * pr;
  return hgt / (2 * Math.tan((((cam && cam.fov) || 68) * Math.PI) / 360));
}

/** Where the leak comes out: that wing's trailing edge, half way out. */
function leakPoint(ac, side, out) {
  const f = S.frame;
  const w = f && f.wing;
  const x = w ? (w.rootX + (w.tipX - w.rootX) * 0.45) * side : 3 * side;
  const z = w ? w.rootTE : 0.8;
  return out.set(x, w ? w.y : 0, z).applyQuaternion(ac.quat).add(ac.pos);
}

/** Is fuel leaking, and from which side (-1 left, 1 right), or 0. */
export function leakSide(ac) {
  if (!ac || ac.crashed || ac.ditched || !(ac.fuel > 0)) return 0;
  if (ac.hurt && ac.hurt.leak > 0) return ac.hurt.leakSide || -1;
  if (ac.failures && ac.failures.fuelLeak) return -1;
  return 0;
}

const _p = new THREE.Vector3();

function updateLeak(sim, ac, dt) {
  // A holed tank drains whatever the engine is doing (physics.js drains an armed fuelLeak itself).
  if (ac.hurt && ac.hurt.leak > 0 && ac.fuel > 0 && !ac.crashed) {
    ac.fuel = Math.max(0, ac.fuel - SPEC.fuelCapacity * ac.hurt.leak * dt);
    if (ac.fuel <= 0 && sim.hud && sim.hud.notify) sim.hud.notify('The tanks are dry', 'warn', 4);
  }
  const side = SPEC.rotor ? 0 : leakSide(ac);
  if (!side) {
    if (S.mist) S.mist.cut();
    return;
  }
  if (!S.mist) {
    loadMist();
    return;
  }
  leakPoint(ac, side, _p);
  const parked = ac.onGround && ac.groundSpeed < 1.5;
  if (!parked) {
    S.mist.emit(dt, S.time, _p, MIST.rgb);
  } else {
    // Parked: it drips off the trailing edge and spreads on the ground under it.
    S.mist.cut();
    drip(ac, _p, dt);
  }
}

/** A soft-edged round (the puddle's alpha): solid in the middle, gone at the rim. */
function softEdge() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.55, '#ccc');
  r.addColorStop(1, '#000');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function drip(ac, at, dt) {
  const ground = heightAt(at.x, at.z);
  if (!S.drops) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xb8bcc2, transparent: true, opacity: 0.55, depthWrite: false });
    const geo = new THREE.SphereGeometry(0.035, 6, 4);
    S.drops = [0, 1, 2, 3].map(() => {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.userData.v = 0;
      S.group.add(m);
      return m;
    });
    const pmat = new THREE.MeshBasicMaterial({ color: 0x1c1f26, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, alphaMap: softEdge() });
    S.puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 20), pmat);
    S.puddle.rotation.x = -Math.PI / 2;
    S.puddle.visible = false;
    S.puddle.userData.r = 0.05;
    S.puddle.renderOrder = 2;
    S.group.add(S.puddle);
  }
  S.dropT -= dt;
  if (S.dropT <= 0) {
    S.dropT = 0.45;
    const d = S.drops.find((m) => !m.visible);
    if (d) {
      d.position.copy(at);
      d.userData.v = 0;
      d.visible = true;
    }
  }
  for (const d of S.drops) {
    if (!d.visible) continue;
    d.userData.v += G * dt;
    d.position.y -= d.userData.v * dt;
    if (d.position.y <= ground + 0.02) d.visible = false;
  }
  if (ground >= 0) {
    const p = S.puddle;
    p.visible = true;
    p.position.set(at.x, ground + 0.1, at.z);
    p.userData.r = Math.min(1.2, p.userData.r + dt * 0.035);
    p.scale.set(p.userData.r, p.userData.r * 0.75, 1);
  }
}

function updateSpray(sim, dt) {
  const s = S.skim;
  if (s.t > 0) {
    s.t -= dt;
    if (!S.sea) loadSea(sim);
    else {
      // A trail behind the tip: a few drops thrown up and back each frame.
      const v = Math.hypot(s.vx, s.vz);
      const n = Math.min(6, 2 + Math.round(v / 12));
      for (let i = 0; i < n; i++) {
        const j = (i / n) - 0.5;
        S.sea.spray(s.x + j * 0.8, 0.15, s.z + j * 0.8, s.vx * 0.55, 1.6 + v * 0.06 + (i % 3) * 0.7, s.vz * 0.55, 0.35 + s.wet * 0.5, 0.7 + (i % 2) * 0.3, 1.6);
      }
    }
    S.sound.skim -= dt;
    if (S.sound.skim <= 0 && sim.audio && sim.audio.available && sim.audio.mixer) {
      S.sound.skim = SKIM_EVERY;
      skim(sim.audio.mixer, 0.3 + s.wet * 0.7);
    }
    if (!s.said && sim.hud && sim.hud.notify) {
      s.said = true;
      S.stats.skims++;
      sim.hud.notify('Skimming the water — pull up', 'info', 2.5);
    }
  } else {
    s.said = false;
    S.sound.skim = 0;
  }
  if (S.sea && !S.sea.idle) S.sea.update(dt);
}

/* ---- the diagram: engines and the undercarriage ------------------------- */

function paintHud(sim, force = false) {
  const hud = sim.hud;
  const p = hud && hud.damagePanel;
  if (!p) return;
  const svg = p.querySelector('[data-dmg-plan]');
  if (!svg) return;
  const ac = S.ac;
  const key = `${hud.damageShapeId}:${S.engines.length}`;
  let g = svg.querySelector('[data-dmg-extra]');
  let row = p.querySelector('[data-dmg-eng]');
  if (!g || S.hudKey !== key) {
    if (g) g.remove();
    if (row) row.remove();
    g = buildMarks(svg, sim.aircraftType);
    row = null;
    if (S.engines.length) {
      row = document.createElement('span');
      row.className = 'hud-damage-eng';
      row.dataset.dmgEng = '';
      row.innerHTML = S.engines.map((_, i) => `<b data-band="0">${i + 1}</b>`).join('');
      p.querySelector('.hud-damage-label').before(row);
    }
    S.hudKey = key;
    force = true;
  }
  if (!force || !ac) return;
  const set = (el, b) => {
    if (el.dataset.band === String(b)) return;
    el.dataset.band = String(b);
    el.setAttribute('class', BAND_CLASS[b]);
  };
  const lost = (ac.hurt && ac.hurt.engines) || null;
  g.querySelectorAll('[data-eng]').forEach((el) => {
    const i = +el.dataset.eng;
    set(el, band(lost && lost[i] ? lost[i].d : S.engines[i] ? S.engines[i].d : 0));
  });
  if (row) {
    row.querySelectorAll('b').forEach((el, i) => {
      const b = band(lost && lost[i] ? lost[i].d : S.engines[i] ? S.engines[i].d : 0);
      el.dataset.band = String(b);
      el.title = `Engine ${i + 1}: ${b ? WORDS[b] : 'fine'}`;
    });
  }
  const gear = ac.damage.gear || 0;
  const gone = (ac.hurt && ac.hurt.gearGone) || {};
  g.querySelectorAll('[data-leg]').forEach((el) => set(el, gone[el.dataset.leg] ? 3 : band(gear)));
}

/** Engine dots and the gear legs, in the planform's own box. */
function buildMarks(svg, type) {
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'g');
  g.setAttribute('data-dmg-extra', '');
  g.setAttribute('class', 'dmg-extra');
  let fit = null;
  try {
    fit = damagePlanform(type).fit;
  } catch (e) {
    fit = null;
  }
  const f = S.frame;
  if (fit && f) {
    const X = (x) => +(fit.ox + x * fit.k).toFixed(1);
    const Y = (z) => +(fit.oy + z * fit.k).toFixed(1);
    const dot = (cx, cy, r) => `M${(cx - r).toFixed(1)} ${cy} a${r} ${r} 0 1 0 ${(2 * r).toFixed(1)} 0 a${r} ${r} 0 1 0 ${(-2 * r).toFixed(1)} 0 Z`;
    let html = '';
    S.engines.forEach((e, i) => {
      html += `<path data-eng="${i}" data-band="0" d="${dot(X(e.x), Y(e.z), 2.6)}"/>`;
    });
    if (f.family !== 'rotor') {
      for (const leg of f.gear || []) {
        const name = leg.id === 'gearL' ? 'left' : leg.id === 'gearR' ? 'right' : 'nose';
        const cx = X(leg.x);
        const cy = Y(leg.z);
        html += `<path data-leg="${name}" data-band="0" d="M${(cx - 1).toFixed(1)} ${(cy - 2).toFixed(1)} h2 v4 h-2 Z"/>`;
      }
    }
    g.innerHTML = html;
  }
  svg.appendChild(g);
  return g;
}

/* ---- wiring ------------------------------------------------------------- */

function attach(sim) {
  const ac = sim.aircraft;
  if (!ac) return;
  if (ac.strikeHook !== strike) ac.strikeHook = strike;
  if (ac.skimHook !== skimOnly) ac.skimHook = skimOnly;
  if (S.ac === ac) return;
  S.ac = ac;
  if (typeof ac.on === 'function') {
    ac.on(EVENTS.DAMAGE, onDamage);
    ac.on(EVENTS.TOUCHDOWN, onTouchdown);
  }
}

function repairAll(ac) {
  if (!ac) return false;
  if (ac.damage) for (const k in ac.damage) ac.damage[k] = 0;
  ac.hurt = null;
  fresh();
  S.runKey = undefined;
  if (S.sim) paintHud(S.sim, true);
  return true;
}

function fresh() {
  S.trees = new WeakSet();
  S.skim.t = 0;
  S.hudKey = '';
  for (const e of S.engines) e.d = 0;
  if (S.mist) S.mist.clear();
  if (S.puddle) {
    S.puddle.visible = false;
    S.puddle.userData.r = 0.05;
  }
  if (S.drops) for (const d of S.drops) d.visible = false;
}

registerExtension({
  id: 'damage-model',

  install(sim) {
    S.sim = sim;
    attach(sim);
    sim.damageModel = {
      stats: () => ({ ...S.stats }),
      state: () => {
        const ac = S.ac;
        return {
          engines: S.engines.map((e) => +e.d.toFixed(3)),
          hurt: ac && ac.hurt ? JSON.parse(JSON.stringify(ac.hurt)) : null,
          leakSide: leakSide(ac),
          skimming: S.skim.t > 0,
          mist: S.mist ? S.mist.liveCount(S.time) : 0,
          puddle: S.puddle && S.puddle.visible ? +S.puddle.userData.r.toFixed(2) : 0,
        };
      },
      paint: () => paintHud(sim, true),
      /** The engines left to right, their x (for features/aircraft-power.js's switches). */
      engineXs: () => S.engines.map((e) => e.x),
      /** Ground Service's repair (features/ground-service.js): every part whole again. What came off stays off. */
      repair: () => repairAll(S.ac),
    };
  },

  buildWorld(sim, group) {
    S.group = group;
    S.mist = null;
    S.mistLoading = null;
    S.sea = null;
    S.seaLoading = null;
    S.puddle = null;
    S.drops = null;
  },

  startMode(sim) {
    attach(sim);
    setType(sim);
    fresh();
  },

  update(sim, dt) {
    attach(sim);
    const ac = S.ac;
    if (!ac || sim.mode === 'drive') return;
    S.time += dt;
    setType(sim);
    // A new flight (reset() clears `hurt`): the engines start whole too.
    if (!ac.hurt && S.engines.some((e) => e.d > 0)) fresh();
    if (ac.lost !== S.lostRef) {
      S.lostRef = ac.lost;
      S.runKey = ac.engRunKey;
      pushEngines(ac);
      paintHud(sim, true);
    } else if (ac.engRunKey !== S.runKey) {
      // An engine switched off or on (features/aircraft-power.js): the same per-engine handling as a hurt one.
      S.runKey = ac.engRunKey;
      pushEngines(ac);
    }
    if (!S.group) return;
    updateLeak(sim, ac, dt);
    updateSpray(sim, dt);
    if (S.mist) {
      const w = sim.weather;
      if (w && w.windVector) w.windVector(S.wind);
      if (w && S.smokeLight) S.smokeLight(w.time, w.cond ? w.cond.cloud : 0, S.light);
      S.mist.update(S.time, pixelScale(sim), S.light, w ? S.wind : null);
    }
    const p = sim.hud && sim.hud.damagePanel;
    if (p && !p.hidden && S.hudKey !== `${sim.hud.damageShapeId}:${S.engines.length}`) paintHud(sim, true);
  },

  stop() {
    if (S.mist) S.mist.cut();
    S.skim.t = 0;
  },
});
