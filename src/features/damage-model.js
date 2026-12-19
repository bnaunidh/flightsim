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
 *              you, still crashes. ANY part of her (the owner, 2026-12-14:
 *              "if u hit a tree where the tree hit plane should be damaged
 *              and play a noise"): the flight model has five strike points
 *              (nose, two tips, tail, belly), so a trunk met half way along
 *              the wing used to pass clean through it. sweep() below walks
 *              the wing root to tip, the engines, the tailplane tips and the
 *              wheels through the trees each step, hurts the part that met
 *              one, and leaves the mark where it did (damage/marks.js: a
 *              gash, scraped skin, leaves and twigs caught for a while). The
 *              leaves round and above a trunk brush her: a scratch and a
 *              rustle, never a crash (rules.js canopyOf, brush)
 *   the gear   CAN BREAK, whole ("make it so landing gear can break"): a
 *              touchdown too hard for it or too far sideways, a wheel into
 *              something on the ground, a tree, rough ground at speed
 *              (rules.js GEAR, the numbers per kind of aeroplane). The leg
 *              folds or is torn off (the break-up shows it), she sits down
 *              on that side and slews, metal scrapes the runway in a steady
 *              trail of sparks (dust off grass), and the diagram shows the
 *              leg red. Ground Service's repair puts all of it back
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
import { SPEC, TYPE, EVENTS, PHYSICS_STEP } from '../aircraft/physics.js';
import { heightAt, OBSTACLES, isPaved, isOnAnyRunway, platformAt, iceAt } from '../world/terrain.js';
import { frameFor, layoutFor } from '../game/breakup.js';
import { damagePlanform } from '../ui/damage-planform.js';
import { engineShare, engineHits, LEVELS, leakRate, gearFolds, treeBlow, skimOk, band, ENGINE_DEAD, CANOPY, canopyOf, brush, GEAR, gearClass, gearForgiving, gearBreak, taxiStrike, roughWear } from './damage/rules.js';
import { treeHit, skim, SKIM_EVERY, leaves, gearCrack, scrape, SCRAPE_EVERY } from './damage/sounds.js';
import { MARKS, placeMark, shedLeaves, dropMark } from './damage/marks.js';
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
  // The break-up's own side of a knock (./breakup.js knock, repairPlayer, scrapeFx): here once the bundle is in.
  bu: null,
  // sweep(): the points walked through the trees, where each was last step, and the obstacles near enough to matter.
  samples: null,
  samplesOf: null,
  prev: null,
  kind: 'medium',
  size: 1,
  frameOf: null,
  frameAlt: null,
  layout: null,
  layoutOf: null,
  near: [],
  close: [],
  brushed: new WeakMap(),
  bumped: new WeakMap(),
  sw: { valid: false, clock: 0, nearAt: 0, nx: 1e9, nz: 1e9, last: new THREE.Vector3() },
  // The marks on the model, and the knocks waiting a frame to be marked.
  marks: [],
  pending: [],
  markSeed: 0,
  queued: 0,
  marksLost: null,
  // The gear: rough ground's wear so far, the scrape under a broken leg, what the last break looked like.
  wear: 0,
  roughSaid: false,
  ditchSeen: false,
  scrape: { acc: 0, snd: 0 },
  lastKnock: null,
  stats: { trees: 0, skims: 0, folds: 0, leaks: 0, brushes: 0, strikes: 0, bumps: 0, torn: 0, marks: 0, marksMissed: 0, sparks: 0, sounds: { tree: 0, leaves: 0, crack: 0, scrape: 0 } },
};

const _v = new THREE.Vector3();
const _r = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;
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

/* ---- the undercarriage ---------------------------------------------------- */

const LEG_ZONE = { left: 'gearL', right: 'gearR', nose: 'gearN' };
const LEG_WORDS = { left: 'left main gear', right: 'right main gear', nose: 'nose gear' };
const LEG_SAYS = {
  weak: (l) => `The ${l} has folded — keep her straight and brake`,
  hard: (l) => `Hard landing — the ${l} has collapsed. Keep her straight and brake`,
  side: (l) => `Too much sideways — the ${l} has collapsed. Keep her straight and brake`,
  strike: (l, tear) => `The ${l} hit something and ${tear ? 'was torn off' : 'collapsed'}`,
  tree: (l, tear) => `A tree ${tear ? 'tore the ' + l + ' off' : 'broke the ' + l}`,
  rough: (l) => `Rough ground — the ${l} has collapsed`,
  water: () => 'The wheels caught the water and were torn off',
};

/** What kind of undercarriage this aeroplane has (rules.js GEAR), or null for one this is not about: skids, floats, a man. */
function gearKind() {
  if (SPEC.rotor || SPEC.floats || (TYPE && TYPE.id === 'tpose')) return null;
  return gearClass({ mass: SPEC.mass, cls: TYPE && TYPE.class, hook: !!(TYPE && TYPE.shape && TYPE.shape.hook) });
}

const legGone = (ac, leg) => !!(ac.hurt && ac.hurt.gearGone && ac.hurt.gearGone[leg]);

/**
 * A knock to the gear that this module tells in its own words (a leg gone, a hard landing, a bump, rough
 * ground): main.js's generic "Undercarriage scraped" line stays quiet for it, so the player reads one notice.
 */
function toldHit(ac, part, sev, why, at = null) {
  ac.hitTold = true;
  try {
    ac.takeHit(part, sev, why, at);
  } finally {
    ac.hitTold = false;
  }
}

/**
 * A leg gives way: folded under her, or (`tear`) torn off. The flight model
 * stands her on the stump from here (physics.js `hurt.gearGone`); the
 * break-up folds or takes off that leg on the drawn model; the diagram shows
 * it red. Returns false when there is no such leg, or it had gone already.
 */
export function breakLeg(ac, leg, { tear = false, why = 'hard' } = {}) {
  const gp = (SPEC.gearPoints || []).find((g) => g.name === leg);
  if (!gp || legGone(ac, leg)) return false;
  const h = hurtOf(ac);
  h.gearGone = h.gearGone || {};
  // Giving way from here: 0..1 over GEAR.FOLD_SECS (stepLegs), then true.
  h.gearGone[leg] = 0.02;
  h.stump = h.stump || {};
  h.stump[leg] = stumpY(gp);
  if (h.gearGone.left && h.gearGone.right) {
    for (const g of SPEC.gearPoints) if (g.name === 'left' || g.name === 'right') h.stump[g.name] = stumpY(g, true);
  }
  if (tear) (h.gearTorn = h.gearTorn || {})[leg] = true;
  h.brokeAt = S.sw.clock;
  S.stats.folds++;
  if (tear) S.stats.torn++;
  S.stats.sounds.crack++;
  const at = gp.pos.clone().applyQuaternion(ac.quat).add(ac.pos);
  // No point with it: the break-up is told which leg below, not left to pick the nearest zone to a knock.
  const sim = S.sim;
  const says = !!(sim && S.ac === ac && LEG_SAYS[why] && sim.hud && sim.hud.notify);
  const why2 = `The ${LEG_WORDS[leg]} ${tear ? 'was torn off' : 'collapsed'}`;
  if (says) toldHit(ac, 'gear', tear ? 0.45 : 0.3, why2);
  else ac.takeHit('gear', tear ? 0.45 : 0.3, why2, null);
  if (!sim || S.ac !== ac) return true;
  if (S.bu) S.lastKnock = S.bu.knock(sim, { part: 'gear', point: at, zone: LEG_ZONE[leg], energy: tear ? 60 : 12, tear, severity: 0.3 });
  if (sim.audio && sim.audio.available && sim.audio.mixer) gearCrack(sim.audio.mixer, tear ? 1 : 0.7);
  if (says) sim.hud.notify(LEG_SAYS[why](LEG_WORDS[leg], tear), 'warn', 5);
  if (sim.rig && sim.rig.kick) sim.rig.kick(0.7);
  paintHud(sim, true);
  return true;
}

/**
 * What she sits on where a leg was (body metres, y, at the leg): the height
 * there at which the next thing down just meets the ground —
 *   a main leg   the belly or the engine nacelle under that wing, or the
 *                wing tip on that side (the line from the other main wheel
 *                to the tip), whichever comes down first
 *   the nose leg her nose (the propeller, on a single): the line from the
 *                main wheels to the nose's underside
 *                (and with BOTH main legs gone, her tail: the line from the
 *                nose wheel to the tail's underside)
 * — less a little and half the strut's travel, so what is left of the leg
 * carries her and the skin only rubs. Never lower than nine tenths of the
 * nose leg, or all but a little of a main one (a wing tip that rides just
 * off the ground as she stands: she hardly leans before it is down).
 */
function stumpY(gp, bothMains = false) {
  const hp = (part) => SPEC.hardPoints.find((h) => h.part === part);
  const belly = hp('fuselage');
  const nose = hp('nose');
  let y = belly ? belly.pos.y : -0.35;
  if (gp.name === 'nose') {
    const main = (SPEC.gearPoints || []).find((g) => g.name === 'left') || gp;
    if (nose && Math.abs(nose.pos.z - main.pos.z) > 0.5) y = main.pos.y + (nose.pos.y - main.pos.y) * Math.min(1, (gp.pos.z - main.pos.z) / (nose.pos.z - main.pos.z));
  } else {
    const f = curFrame();
    if (f) for (const e of f.engines || []) if (!e.nose && Math.sign(e.x) === Math.sign(gp.pos.x) && Math.abs(e.x) > 0.5) y = Math.min(y, e.y - (e.r || 0));
    const tip = hp(gp.pos.x < 0 ? 'leftWing' : 'rightWing');
    const other = (SPEC.gearPoints || []).find((g) => g.name === (gp.name === 'left' ? 'right' : 'left'));
    if (tip && other) {
      const t = Math.abs(gp.pos.x - other.pos.x);
      y = Math.min(y, other.pos.y + (tip.pos.y - other.pos.y) * (t / Math.max(t, Math.abs(tip.pos.x - other.pos.x))));
    }
    const tail = hp('tail');
    const nw = (SPEC.gearPoints || []).find((g) => g.name === 'nose');
    if (bothMains && tail && nw && tail.pos.z - nw.pos.z > 0.5) y = Math.min(y, nw.pos.y + (tail.pos.y - nw.pos.y) * Math.min(1, (gp.pos.z - nw.pos.z) / (tail.pos.z - nw.pos.z)));
  }
  return Math.max(y - 0.05 - 0.5 * (gp.travel || 0), gp.pos.y * (gp.name === 'nose' ? 0.9 : 0.97));
}

/** The legs that are giving way, a step further (physics.js reads 0..1 as how far). */
function stepLegs(ac, dt) {
  const g = ac.hurt.gearGone;
  const torn = ac.hurt.gearTorn;
  for (const leg in g) {
    if (g[leg] === true || !g[leg]) continue;
    const v = g[leg] + dt / (torn && torn[leg] ? GEAR.TEAR_SECS : GEAR.FOLD_SECS);
    g[leg] = v >= 1 ? true : v;
  }
}

/** Rough ground: not paved, not a runway, not a deck, not ice, not the sea bed. */
function roughAt(x, z) {
  return !isPaved(x, z) && !isOnAnyRunway(x, z, 6) && !platformAt(x, z) && !(iceAt(x, z) > 0) && heightAt(x, z) >= 0;
}

/** A touchdown: a damaged undercarriage folds on a firm one (as before); a whole one breaks on one too hard or too far sideways (rules.js gearBreak). */
function onTouchdown(grade) {
  const ac = S.ac;
  if (!ac || ac.crashed || !grade || grade.crashed || !ac.survivableStrikes) return;
  touchdown(ac, grade);
}

export function touchdown(ac, grade) {
  const gear = ac.damage.gear || 0;
  const sink = Math.max(0, +grade.vsFpm || 0);
  const wc = ac.wheelCompression || {};
  if (gearFolds(gear, sink, forgiving(ac))) {
    const leg = legGone(ac, 'left') ? 'right' : legGone(ac, 'right') ? 'left' : (wc.right || 0) > (wc.left || 0) ? 'right' : 'left';
    return breakLeg(ac, leg, { why: 'weak' });
  }
  const kind = gearKind();
  if (!kind || ac.gearPos < 0.85) return false;
  // The same arrival, still coming down on what it broke: nothing more breaks.
  if (ac.hurt && ac.hurt.brokeAt != null && S.sw.clock - ac.hurt.brokeAt < GEAR.AGAIN_SECS) return false;
  // Sideways over the ground, to her right; the right wing low; the nose wheel down first.
  _v.set(1, 0, 0).applyQuaternion(ac.quat);
  const bankDeg = (-Math.asin(Math.max(-1, Math.min(1, _v.y))) * 180) / Math.PI;
  _v.y = 0;
  const sideMs = _v.lengthSq() > 1e-6 ? ac.vel.dot(_v.normalize()) : 0;
  const noseFirst = wc.nose > 0 && !(wc.left > 0) && !(wc.right > 0);
  const rough = !grade.paved && !grade.onRunway && roughAt(ac.pos.x, ac.pos.z);
  const res = gearBreak({ kind, sinkFpm: sink, sideMs, bankDeg, noseFirst, rough, forgiving: gearForgiving(ac.difficulty) });
  if (!res) return false;
  if (res.knock) {
    const sim = S.sim;
    toldHit(ac, 'gear', res.knock, 'A hard landing');
    if (sim && S.ac === ac && sim.hud && sim.hud.notify) sim.hud.notify('Hard landing — the undercarriage took a knock', 'warn', 4);
    return false;
  }
  let any = false;
  for (const leg of res.legs) {
    // A leg already gone: the other main one takes it.
    const use = !legGone(ac, leg) ? leg : leg === 'nose' ? 'left' : leg === 'left' ? 'right' : 'left';
    any = breakLeg(ac, use, { why: res.why }) || any;
  }
  return any;
}

/** Rolling fast on rough ground hammers the gear; at GEAR.BREAK_AT a leg gives (the nose leg first: it digs in). */
export function roughRoll(ac, dt, rough = null) {
  if (!ac.onGround || ac.crashed || !ac.survivableStrikes) return;
  const kind = gearKind();
  if (!kind || ac.gearPos < 0.85) return;
  const v = ac.groundSpeed || 0;
  const gf = gearForgiving(ac.difficulty);
  const rate = roughWear(kind, v, gf);
  if (!(rate > 0) || !(rough == null ? roughAt(ac.pos.x, ac.pos.z) : rough)) return;
  S.wear += rate * dt;
  if (S.wear < 0.1) return;
  S.wear -= 0.1;
  toldHit(ac, 'gear', 0.1, 'Rough ground');
  const sim = S.sim;
  if (!S.roughSaid && sim && sim.hud && sim.hud.notify) {
    S.roughSaid = true;
    sim.hud.notify('Rough ground is hammering the undercarriage — slow down', 'warn', 4.5);
  }
  if (ac.damage.gear >= GEAR.BREAK_AT) {
    const leg = ['nose', 'left', 'right'].find((l) => !legGone(ac, l) && SPEC.gearPoints.some((g) => g.name === l));
    if (leg) breakLeg(ac, leg, { why: 'rough' });
  }
}

/** Metal on the ground under a broken leg: this many sparks (or puffs of dust) a second, per leg — a steady trail. */
export const SCRAPE = Object.freeze({ base: 10, perMs: 1.1, max: 48, from: 1.5 });

function updateScrape(sim, ac, dt) {
  const gone = ac.hurt && ac.hurt.gearGone;
  const v = ac.groundSpeed || 0;
  if (!gone || !ac.onGround || ac.crashed || v < SCRAPE.from) {
    S.scrape.snd = 0;
    return;
  }
  let any = false;
  for (const gp of SPEC.gearPoints) {
    if (!gone[gp.name]) continue;
    // The stump, where the flight model stands her on it.
    const st = ac.hurt.stump && ac.hurt.stump[gp.name];
    _p.set(gp.pos.x, Number.isFinite(st) ? st : lerp(-0.35, gp.pos.y, 0.2), gp.pos.z).applyQuaternion(ac.quat).add(ac.pos);
    const gh = heightAt(_p.x, _p.z);
    if (_p.y - gh > 0.35) continue;
    any = true;
    S.scrape.acc += dt * Math.min(SCRAPE.max, SCRAPE.base + v * SCRAPE.perMs);
    const n = Math.floor(S.scrape.acc);
    if (n > 0) {
      S.scrape.acc -= n;
      S.stats.sparks += n;
      if (S.bu) S.bu.scrapeFx(_p.x, gh, _p.z, v, ac.vel, isPaved(_p.x, _p.z) || !!platformAt(_p.x, _p.z), n);
    }
  }
  if (!any) return;
  S.scrape.snd -= dt;
  if (S.scrape.snd <= 0) {
    S.scrape.snd = SCRAPE_EVERY;
    S.stats.sounds.scrape++;
    if (sim.audio && sim.audio.available && sim.audio.mixer) scrape(sim.audio.mixer, Math.max(0.15, Math.min(1, v / 45)));
  }
}

/** Wheels down into the sea: the ditching (ditching.js) is as it was; the legs are torn off by it. */
function updateDitched(ac) {
  if (!ac.ditched) {
    S.ditchSeen = false;
    return;
  }
  if (S.ditchSeen) return;
  S.ditchSeen = true;
  if (!gearKind() || ac.gearPos < 0.85 || !ac.survivableStrikes) return;
  let said = false;
  for (const gp of SPEC.gearPoints) {
    if (!gp.name || legGone(ac, gp.name)) continue;
    breakLeg(ac, gp.name, { tear: true, why: said ? 'quiet' : 'water' });
    said = true;
  }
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
    along: hp.along == null ? null : hp.along,
  });
  if (res.crash) return 'crash';
  S.trees.add(hit);
  S.stats.trees++;
  const dirBody = speed > 0.5 ? _d.copy(pv).multiplyScalar(-1 / speed).applyQuaternion(_q.copy(ac.quat).invert()).clone() : null;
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
  // A wheel: the leg is dealt with by whoever called (sweep), told which leg — not the nearest zone to a point.
  ac.takeHit(hp.part, res.severity, 'Clipped a tree', hp.gear ? null : world.clone());
  if (!hp.gear) queueMark(ac, hp, dirBody, res.severity, true);
  const sim = S.sim;
  S.stats.sounds.tree++;
  if (sim && sim.audio && sim.audio.available && sim.audio.mixer) treeHit(sim.audio.mixer, 0.4 + res.severity);
  if (sim && sim.rig && sim.rig.kick) sim.rig.kick(0.4 + res.severity * 0.6);
  return true;
}

/* ---- the rest of her through the trees, and her wheels into things ------- */

function curFrame() {
  if (S.sim && S.type) return S.frame;
  if (S.frameOf !== TYPE) {
    S.frameOf = TYPE;
    try {
      S.frameAlt = TYPE && TYPE.shape ? frameFor(TYPE) : null;
    } catch (e) {
      S.frameAlt = null;
    }
  }
  return S.frameAlt;
}

/** Metres between the points walked along a wing: under the narrowest trunk (1.2 m). */
export const SWEEP = Object.freeze({ every: 1.05, max: 16, nearEvery: 0.25, brushGap: 1.5, bumpGap: 1.5, groundStop: 15 });

/**
 * The points of her that can meet a tree, besides the flight model's five
 * (body metres): the wing's leading edge root to tip, each engine off the
 * centreline, the tailplane tips, the wheels. Each names the part it hurts.
 * The five themselves are here too (`hp`): for the leaves only — a trunk is
 * theirs in physics.js.
 */
function buildSamples() {
  const out = [];
  if (SPEC.rotor || (TYPE && TYPE.id === 'tpose')) return out;
  const f = curFrame();
  const hpOf = (part) => SPEC.hardPoints.find((h) => h.part === part);
  for (const side of [-1, 1]) {
    const tip = hpOf(side < 0 ? 'leftWing' : 'rightWing');
    if (!tip) continue;
    const w = f && f.wing;
    const rx = (w ? w.rootX : Math.abs(tip.pos.x) * 0.1) * side;
    const ry = w ? w.y : tip.pos.y;
    const rz = w ? w.rootLE : tip.pos.z;
    const n = Math.max(3, Math.min(SWEEP.max, Math.ceil(Math.abs(tip.pos.x - rx) / SWEEP.every)));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      out.push({ pos: new THREE.Vector3(lerp(rx, tip.pos.x, k), lerp(ry, tip.pos.y, k), lerp(rz, tip.pos.z, k)), part: tip.part, along: k });
    }
  }
  if (f) {
    const semi = f.semi || 10;
    for (const e of f.engines || []) {
      if (e.nose || Math.abs(e.x) < 0.5) continue;
      const onWing = !f.tail || e.z < f.tail.startZ * 0.85;
      out.push({ pos: new THREE.Vector3(e.x, e.y, e.z - (e.len || 1) / 2), part: onWing ? (e.x < 0 ? 'leftWing' : 'rightWing') : 'tail', along: Math.min(1, Math.abs(e.x) / semi), engine: true });
    }
    const tail = hpOf('tail');
    if (f.tail && f.tail.spanX > 0.8 && tail) {
      for (const side of [-1, 1]) out.push({ pos: new THREE.Vector3(side * f.tail.spanX * 0.9, tail.pos.y + 0.15 * (f.scale || 1), lerp(f.tail.startZ, f.tailZ, 0.55)), part: 'tail', along: 1 });
    }
  }
  const wheel = 0.2 * ((f && f.scale) || 1);
  for (const gp of SPEC.gearPoints || []) {
    if (gp.name === 'nose' || gp.name === 'left' || gp.name === 'right') out.push({ pos: new THREE.Vector3(gp.pos.x, gp.pos.y + wheel, gp.pos.z), part: 'gear', leg: gp.name, gear: true, along: 0.3 });
  }
  for (const h of SPEC.hardPoints) out.push({ pos: h.pos, part: h.part, hp: true });
  return out;
}

function samples() {
  if (S.samplesOf !== SPEC) {
    S.samplesOf = SPEC;
    S.samples = buildSamples();
    S.prev = new Float64Array(S.samples.length * 3);
    S.sw.valid = false;
    S.kind = gearKind();
    const f = curFrame();
    S.size = Math.max(1, Math.min(2.2, Math.pow((f && f.scale) || 1, 0.6)));
  }
  return S.samples;
}

/** The obstacles near enough to matter for the next quarter of a second: every tree; anything else only when she is on or just over the ground (the wheels). */
function refreshNear(ac) {
  const sw = S.sw;
  sw.nearAt = sw.clock + SWEEP.nearEvery;
  sw.nx = ac.pos.x;
  sw.nz = ac.pos.z;
  S.near.length = 0;
  const f = curFrame();
  const R = (f ? Math.max(f.semi, f.L) : 14) + 34 + ac.vel.length() * SWEEP.nearEvery;
  const low = ac.onGround || !(ac.agl > 12);
  const { x, y, z } = ac.pos;
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    if (o.x0 > x + R || o.x1 < x - R || o.z0 > z + R || o.z1 < z - R) continue;
    const tree = typeof o.what === 'string' && /tree/i.test(o.what);
    if (!tree && !low) continue;
    const can = tree ? canopyOf(o) : null;
    if (y - R > (can ? can.y1 : o.y1) || y + R < o.y0) continue;
    S.near.push({ o, tree, can, cx: (o.x0 + o.x1) / 2, cz: (o.z0 + o.z1) / 2, rad: Math.max(can ? can.r : 0, Math.hypot(o.x1 - o.x0, o.z1 - o.z0) / 2) });
  }
}

/** Does the step from (ax, ay, az) to `b` go INTO the box? (Not when it started inside it: she was standing in it already.) */
function entered(ax, ay, az, b, o) {
  // Both ends off the same side of it: the usual case, and nothing to work out.
  if ((ax < o.x0 && b.x < o.x0) || (ax > o.x1 && b.x > o.x1) || (az < o.z0 && b.z < o.z0) || (az > o.z1 && b.z > o.z1) || (ay < o.y0 && b.y < o.y0) || (ay > o.y1 && b.y > o.y1)) return false;
  if (ax >= o.x0 && ax <= o.x1 && az >= o.z0 && az <= o.z1 && ay >= o.y0 && ay <= o.y1) return false;
  let t0 = 0;
  let t1 = 1;
  const A = [ax, ay, az];
  const B = [b.x, b.y, b.z];
  const lo = [o.x0, o.y0, o.z0];
  const hi = [o.x1, o.y1, o.z1];
  for (let i = 0; i < 3; i++) {
    const d = B[i] - A[i];
    if (Math.abs(d) < 1e-9) {
      if (A[i] < lo[i] || A[i] > hi[i]) return false;
      continue;
    }
    let u0 = (lo[i] - A[i]) / d;
    let u1 = (hi[i] - A[i]) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    if (u0 > t0) t0 = u0;
    if (u1 < t1) t1 = u1;
    if (t0 > t1) return false;
  }
  return true;
}

/** A part through a tree's leaves: a scratch, leaves caught on it, a rustle. Never a crash. */
function brushStrike(ac, s, world, o) {
  // Once per tree per part: the wing's other points are in the same leaves a moment later.
  let seen = S.brushed.get(o);
  if (seen && seen[s.part] != null && S.sw.clock - seen[s.part] < SWEEP.brushGap) return;
  const pv = pointVel(ac, s.pos, _f);
  const speed = pv.length();
  if (speed < 3) return;
  if (!seen) S.brushed.set(o, (seen = {}));
  seen[s.part] = S.sw.clock;
  S.stats.brushes++;
  const sev = brush(speed);
  // The leaves take a little of a light aeroplane's speed, next to nothing of a heavy one's.
  ac.vel.multiplyScalar(1 - (1 - CANOPY.KEEP) * Math.min(1, 1100 / (SPEC.mass || 1100)));
  const dirBody = _d.copy(pv).multiplyScalar(-1 / speed).applyQuaternion(_q.copy(ac.quat).invert()).clone();
  // (A wheel through the leaves: no point with it, or the break-up would fold the leg for a scratch.)
  ac.takeHit(s.part, sev, 'Brushed through a tree', s.gear ? null : world.clone());
  if (!s.gear) queueMark(ac, s, dirBody, sev, true);
  const sim = S.sim;
  S.stats.sounds.leaves++;
  if (sim && sim.audio && sim.audio.available && sim.audio.mixer) leaves(sim.audio.mixer, 0.3 + sev * 4);
  if (sim && sim.rig && sim.rig.kick) sim.rig.kick(0.15);
}

/** On the ground, slowly, a wing or an engine into a trunk: she is stopped against it and stood back the step she took into it; that part takes a knock. */
function stopAgainst(ac, s, world, o, dt) {
  const speed = ac.vel.length();
  ac.pos.addScaledVector(ac.vel, -dt);
  ac.vel.x = 0;
  ac.vel.z = 0;
  ac.omega.y *= 0.3;
  const last = S.bumped.get(o);
  if (last != null && S.sw.clock - last < SWEEP.bumpGap) return;
  S.bumped.set(o, S.sw.clock);
  S.stats.bumps++;
  const sev = Math.min(0.3, 0.08 + speed / 60);
  ac.takeHit(s.part, sev, 'Ran into a tree', world.clone());
  queueMark(ac, s, _d.set(0, 0, 1).clone(), sev, true);
  const sim = S.sim;
  S.stats.sounds.tree++;
  if (sim && sim.audio && sim.audio.available && sim.audio.mixer) treeHit(sim.audio.mixer, 0.3 + sev);
  if (sim && sim.rig && sim.rig.kick) sim.rig.kick(0.3);
}

/**
 * A wheel into something standing on the ground (a tree's trunk too, when she
 * is rolling): a bump that stops her against it, a broken leg, or a leg torn
 * off — by how fast (rules.js taxiStrike).
 */
function wheelStrike(ac, s, world, o) {
  const pv = pointVel(ac, s.pos, _f);
  // The face it came in through, and the speed into it (physics.js glancingBlow's own reading of a box).
  const d = [world.x - o.x0, o.x1 - world.x, world.z - o.z0, o.z1 - world.z, o.y1 - world.y];
  let k = 0;
  for (let i = 1; i < 5; i++) if (d[i] < d[k]) k = i;
  // Down onto the top of it is a landing on it (a roof, a deck's own box): the wheels' business in the flight model, not a strike.
  if (k === 4) return;
  const into = k === 0 ? pv.x : k === 1 ? -pv.x : k === 2 ? pv.z : -pv.z;
  if (!(into > 0)) return;
  const t = taxiStrike({ kind: S.kind || 'medium', closing: into, forgiving: gearForgiving(ac.difficulty) });
  const ax = k < 2 ? 'x' : 'z';
  const sign = k === 0 || k === 2 ? 1 : -1;
  const sim = S.sim;
  if (!t.breaks) {
    // A bump: she stops against it, and is stood back out of it.
    ac.vel[ax] -= sign * into;
    ac.pos[ax] -= sign * (Math.max(0, d[k]) + 0.02);
    const last = S.bumped.get(o);
    if (into > 0.5 && !(last != null && S.sw.clock - last < SWEEP.bumpGap)) {
      S.bumped.set(o, S.sw.clock);
      S.stats.bumps++;
      toldHit(ac, 'gear', t.knock, 'Bumped into something');
      if (sim && S.ac === ac && sim.hud && sim.hud.notify) sim.hud.notify('Bumped into something — the undercarriage took a knock', 'warn', 3.5);
      if (sim && sim.rig && sim.rig.kick) sim.rig.kick(0.25);
    }
    return;
  }
  S.stats.strikes++;
  breakLeg(ac, s.leg, { tear: t.tear, why: 'strike' });
  // A folded leg took half of it; a torn-off one let her through.
  if (!t.tear) ac.vel[ax] -= sign * into * 0.5;
}

/**
 * physics.js, once a step before its own five strike points: every other
 * part of her against the trees, and her wheels against whatever stands on
 * the ground. Returns true when it crashed her (the nose-sized hit: a tree
 * that would stop her).
 */
export function sweep(ac, dt) {
  const sw = S.sw;
  sw.clock += dt;
  if (ac.hurt && ac.hurt.gearGone) stepLegs(ac, dt);
  if (!ac.survivableStrikes || ac.crashed || ac.ditched) {
    sw.valid = false;
    return false;
  }
  // Another aeroplane (the tests fly several): where the last one's points were is nothing to do with this one.
  if (sw.ac !== ac) {
    sw.ac = ac;
    sw.valid = false;
    sw.nearAt = 0;
  }
  const list = samples();
  if (!list.length) return false;
  const p = ac.pos;
  const ddx = p.x - sw.nx;
  const ddz = p.z - sw.nz;
  if (sw.clock >= sw.nearAt || ddx * ddx + ddz * ddz > 400) refreshNear(ac);
  if (!S.near.length) {
    sw.valid = false;
    return false;
  }
  // A jump (a new flight, a teleport) is not a flight path: start again from where she is.
  const reach = ac.vel.length() * dt * 3 + 2;
  const cont = sw.valid && p.distanceToSquared(sw.last) < reach * reach;
  sw.last.copy(p);
  sw.valid = true;
  const prev = S.prev;
  // Of those, the few within her own length of her this step: the only ones any point of her can meet.
  const near = S.close;
  near.length = 0;
  const f = curFrame();
  const own = (f ? Math.max(f.semi, f.L) : 14) + 1 + ac.vel.length() * dt;
  for (let q = 0; q < S.near.length; q++) {
    const n = S.near[q];
    const dx = n.cx - p.x;
    const dz = n.cz - p.z;
    const rr = own + n.rad;
    if (dx * dx + dz * dz <= rr * rr) near.push(n);
  }
  if (!near.length) {
    sw.valid = false;
    return false;
  }
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    _c.copy(s.pos).applyQuaternion(ac.quat).add(p);
    const j = i * 3;
    if (cont && !(s.gear && (ac.gearPos < 0.85 || legGone(ac, s.leg)))) {
      for (let q = 0; q < near.length; q++) {
        const n = near[q];
        const o = n.o;
        if (n.tree) {
          if (S.trees.has(o)) continue;
          if (!s.hp && entered(prev[j], prev[j + 1], prev[j + 2], _c, o)) {
            if (s.gear && ac.onGround) {
              wheelStrike(ac, s, _c, o);
              continue;
            }
            const world = _c.clone();
            const took = treeStrike(ac, s, world, o);
            if (took === 'crash') {
              // Rolling, and slowly: the tree stops her and the part that met it is knocked — a taxiing wing against a trunk is not a wreck.
              if (ac.onGround && ac.vel.length() < SWEEP.groundStop) {
                stopAgainst(ac, s, world, o, dt);
                continue;
              }
              ac.crash(o.what, { worldPoint: world, surfaceKind: 'concrete' });
              return true;
            }
            if (took && s.gear) {
              // A wheel through a trunk in the air: at any flying speed the leg goes with it.
              const t = taxiStrike({ kind: S.kind || 'medium', closing: pointVel(ac, s.pos, _f).length(), forgiving: gearForgiving(ac.difficulty) });
              if (t.breaks) breakLeg(ac, s.leg, { tear: t.tear, why: 'tree' });
            }
            continue;
          }
          const c = n.can;
          if (c.r > 0.3 && _c.y >= c.y0 && _c.y <= c.y1) {
            const dx = _c.x - n.cx;
            const dz = _c.z - n.cz;
            if (dx * dx + dz * dz <= c.r * c.r) brushStrike(ac, s, _c, o);
          }
        } else if (s.gear && entered(prev[j], prev[j + 1], prev[j + 2], _c, o)) {
          wheelStrike(ac, s, _c, o);
        }
      }
      // (A strike may have moved her: where this point is now is where it was, next step.)
      _c.copy(s.pos).applyQuaternion(ac.quat).add(p);
    }
    prev[j] = _c.x;
    prev[j + 1] = _c.y;
    prev[j + 2] = _c.z;
  }
  return false;
}

/** For the node tests (no game round it): what has been asked for so far — the sounds, and the marks queued for the drawn model. */
export function debugStats() {
  return { ...S.stats, sounds: { ...S.stats.sounds }, queued: S.queued };
}

/* ---- the marks ---------------------------------------------------------- */

/** A knock to be marked on the drawn model next frame (when the break-up has bent what it bent). */
function queueMark(ac, s, dirBody, severity, leafy) {
  if (!dirBody) return;
  S.queued++;
  if (!S.sim || S.ac !== ac) return;
  if (S.pending.length >= 6) return;
  S.pending.push({ pos: s.pos.clone(), dir: dirBody, severity, leafy, part: s.part });
}

function layoutNow() {
  const f = curFrame();
  if (S.layoutOf !== f) {
    S.layoutOf = f;
    try {
      S.layout = f ? layoutFor(f) : null;
    } catch (e) {
      S.layout = null;
    }
  }
  return S.layout;
}

function clearMarks() {
  for (const m of S.marks) dropMark(m.group);
  S.marks.length = 0;
  S.pending.length = 0;
}

function updateMarks(sim, ac, dt) {
  const model = sim.model;
  if (ac.crashed || !model) {
    if (S.marks.length || S.pending.length) clearMarks();
    return;
  }
  if (S.pending.length) {
    const due = S.pending;
    S.pending = [];
    model.updateMatrixWorld(true);
    const sc = model.getWorldScale(_v).x || 1;
    model.getWorldQuaternion(_q);
    const L = layoutNow();
    for (const k of due) {
      try {
        const opts = { dir: k.dir.clone().applyQuaternion(_q).normalize(), up: _r.set(0, 1, 0).applyQuaternion(_q).clone(), severity: k.severity, leaves: k.leafy, size: S.size, seed: ++S.markSeed };
        let res = placeMark(model, { ...opts, world: model.localToWorld(k.pos.clone().multiplyScalar(1 / sc)) });
        // The very tip: the flight model's point can lie just past the drawn one. A little way in along the wing, then.
        if (!res.group && Math.abs(k.pos.x) > 1) res = placeMark(model, { ...opts, world: model.localToWorld(k.pos.clone().setX(k.pos.x * 0.92).multiplyScalar(1 / sc)) });
        if (!res.group) {
          // No skin there (a point off the drawn part): no mark hanging in the air.
          S.stats.marksMissed++;
          continue;
        }
        const parts = res.group.userData.parts;
        S.marks.push({ group: res.group, part: k.part, zone: L ? L.classify(k.pos.x, k.pos.y, k.pos.z) : null, leaves: parts.leaves.length + parts.twigs.length, top: res.top, placed: res.placed, x: +k.pos.x.toFixed(2), z: +k.pos.z.toFixed(2) });
        S.stats.marks++;
        while (S.marks.length > MARKS.cap) dropMark(S.marks.shift().group);
      } catch (e) {
        if (!S.markWarned) console.warn('[damage] a mark could not be placed', e);
        S.markWarned = true;
      }
    }
  }
  if (!S.marks.length) return;
  // A mark on a piece that has since come off goes with it.
  if (ac.lost !== S.marksLost) {
    S.marksLost = ac.lost;
    const lost = ac.lost || {};
    for (let i = S.marks.length - 1; i >= 0; i--) {
      const m = S.marks[i];
      if (m.zone && lost[m.zone]) {
        dropMark(m.group);
        S.marks.splice(i, 1);
      }
    }
  }
  const v = ac.ias != null ? ac.ias : ac.vel.length();
  for (const m of S.marks) if (m.leaves > 0) m.leaves = shedLeaves(m.group, dt, v);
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
  // The undercarriage is not one of the diagram's own zones (hud.js setDamage shows the panel for those): a hurt gear shows it too.
  const worst = Object.keys(gone).length ? 3 : band(gear);
  if (worst > 0) {
    if (p.hidden) p.hidden = false;
    if (Number(p.dataset.worst || 0) < worst) p.dataset.worst = String(worst);
    if (hud.stack && hud.stack.poke && S.hudWorst !== worst) hud.stack.poke(p);
  }
  S.hudWorst = worst;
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
  if (ac.sweepHook !== sweep) ac.sweepHook = sweep;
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
  // Back up on her wheels: stood up by as much as the shortest stump was short, or the mended leg starts in the ground.
  const g = ac.hurt && ac.hurt.gearGone;
  if (g && ac.onGround) {
    let up = 0;
    for (const gp of SPEC.gearPoints || []) {
      const st = g[gp.name] && ac.hurt.stump ? ac.hurt.stump[gp.name] : null;
      if (Number.isFinite(st)) up = Math.max(up, st - gp.pos.y);
    }
    ac.pos.y += up;
    if (ac.vel.y < 0) ac.vel.y = 0;
  }
  ac.hurt = null;
  // The drawn aeroplane as built: the folded leg down again, the bent tip straight, what came off back on.
  if (S.bu && S.sim && S.ac === ac) S.bu.repairPlayer(S.sim);
  fresh();
  S.runKey = undefined;
  // The diagram's own zones and its worst colour, from the mended numbers (a hurt gear had raised it: paintHud).
  if (S.sim && S.sim.hud && S.sim.hud.setDamage && S.ac === ac) S.sim.hud.setDamage(ac.damage);
  if (S.sim) paintHud(S.sim, true);
  return true;
}

/**
 * One item of the repair, the rest left as it is: Realistic's Ground Service
 * lists each part with its own time. The last one to go (nothing hurt left)
 * is the whole repairAll, so the drawn aeroplane is put back as built then.
 */
export function repairPart(ac, part) {
  if (!ac) return false;
  const h = ac.hurt;
  if (part === 'flaps') { if (h) h.flapsJam = false; }
  else if (part === 'rudder') { if (h) h.rudderJam = null; }
  else if (part === 'leak') { if (h) { h.leak = 0; h.leakSide = 0; } if (S.mist) S.mist.clear(); if (S.puddle) S.puddle.visible = false; }
  else if (part === 'engines') {
    for (const e of S.engines) e.d = 0;
    if (h) { h.engines = null; h.thrust = 1; h.yawArm = 0; }
    S.runKey = undefined;
  } else if (part === 'skin') {
    if (ac.damage) for (const k in ac.damage) if (k !== 'gear' || !(h && h.gearGone)) ac.damage[k] = 0;
    clearMarks();
  } else if (typeof part === 'string' && part.startsWith('leg:')) {
    const leg = part.slice(4);
    const g = h && h.gearGone;
    if (g && g[leg]) {
      const gp = (SPEC.gearPoints || []).find((p) => p.name === leg);
      const st = h.stump ? h.stump[leg] : null;
      if (gp && ac.onGround && Number.isFinite(st)) {
        ac.pos.y += Math.max(0, st - gp.pos.y);
        if (ac.vel.y < 0) ac.vel.y = 0;
      }
      delete g[leg];
      if (h.stump) delete h.stump[leg];
      if (h.gearTorn) delete h.gearTorn[leg];
      if (!Object.keys(g).length) { h.gearGone = null; h.stump = null; h.gearTorn = null; if (ac.damage) ac.damage.gear = 0; }
    }
  } else return false;
  if (!partsLeft(ac).length) return repairAll(ac);
  if (S.sim && S.sim.hud && S.sim.hud.setDamage && S.ac === ac) S.sim.hud.setDamage(ac.damage);
  if (S.sim) paintHud(S.sim, true);
  return true;
}

/** What is still hurt, as repairPart's names, in the order a crew would see to it (the legs last: the drawn model goes back then). */
export function partsLeft(ac) {
  const out = [];
  if (!ac) return out;
  const h = ac.hurt;
  if (h && h.leak > 0) out.push('leak');
  if (h && h.flapsJam) out.push('flaps');
  if (h && h.rudderJam != null) out.push('rudder');
  if (S.engines.some((e) => e.d > 0) || (h && h.engines && h.engines.some((e) => e.d > 0))) out.push('engines');
  const skin = (ac.damage && Object.keys(ac.damage).some((k) => k !== 'gear' && ac.damage[k] > 0.001)) || S.marks.length > 0 || !!ac.lost;
  if (skin) out.push('skin');
  const g = h && h.gearGone;
  for (const leg of ['nose', 'left', 'right']) if (g && g[leg]) out.push(`leg:${leg}`);
  if (!out.some((p) => p.startsWith('leg:')) && ac.damage && ac.damage.gear > 0.001) out.push('skin');
  return [...new Set(out)];
}

function fresh() {
  S.trees = new WeakSet();
  S.brushed = new WeakMap();
  S.bumped = new WeakMap();
  S.sw.valid = false;
  S.sw.nearAt = 0;
  S.wear = 0;
  S.roughSaid = false;
  S.scrape.acc = 0;
  S.scrape.snd = 0;
  S.lastKnock = null;
  S.hudWorst = 0;
  clearMarks();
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
    // Already in (features/index.js imports it first): its side of a knock — the leg folding on the drawn model, the repair, the sparks.
    import('./breakup.js').then((m) => (S.bu = m)).catch((e) => console.warn('[damage] the break-up did not answer', e));
    sim.damageModel = {
      stats: () => ({ ...S.stats, sounds: { ...S.stats.sounds } }),
      state: () => {
        const ac = S.ac;
        return {
          engines: S.engines.map((e) => +e.d.toFixed(3)),
          hurt: ac && ac.hurt ? JSON.parse(JSON.stringify(ac.hurt)) : null,
          leakSide: leakSide(ac),
          skimming: S.skim.t > 0,
          mist: S.mist ? S.mist.liveCount(S.time) : 0,
          puddle: S.puddle && S.puddle.visible ? +S.puddle.userData.r.toFixed(2) : 0,
          gearKind: gearKind(),
          marks: S.marks.map((m) => ({ part: m.part, zone: m.zone, leaves: m.leaves, top: m.top, placed: m.placed, x: m.x, z: m.z, on: !!m.group.parent })),
          pending: S.pending.length,
          lastKnock: S.lastKnock,
        };
      },
      /** A leg gives way now (the dev console, the tests): 'left' | 'right' | 'nose'. */
      breakLeg: (leg, opts) => breakLeg(S.ac, leg, opts),
      paint: () => paintHud(sim, true),
      /** The engines left to right, their x (for features/aircraft-power.js's switches). */
      engineXs: () => S.engines.map((e) => e.x),
      /** Ground Service's repair (features/ground-service.js): every part whole again, and the drawn aeroplane as built. */
      repair: () => repairAll(S.ac),
      /** One item of it (features/ground-service/repair-jobs.js, Realistic's list): 'flaps' | 'rudder' | 'leak' | 'engines' | 'skin' | 'leg:left' … */
      repairPart: (part) => repairPart(S.ac, part),
      partsLeft: () => partsLeft(S.ac),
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
    roughRoll(ac, dt);
    updateDitched(ac);
    updateScrape(sim, ac, dt);
    updateMarks(sim, ac, dt);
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
    // A hurt undercarriage keeps the diagram up (hud.js setDamage counts only its own zones, and would fold it away).
    else if (p && S.hudWorst > 0 && ac.hurt && (p.hidden || Number(p.dataset.worst || 0) < S.hudWorst)) paintHud(sim, true);
  },

  stop() {
    clearMarks();
    if (S.mist) S.mist.cut();
    S.skim.t = 0;
  },
});
