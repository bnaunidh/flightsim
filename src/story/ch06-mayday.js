/**
 * SIGNAL ZERO — CHAPTER 6: MAYDAY
 * West of Ironhead Air Base · 16:30 · building cumulus, gusts · Meridian 220 · about 7 min
 *
 * The Colonel will look at the evidence, but only by air, and today.
 * Harbourlight's forty-seat charter carries the case, Priya, a sheepish Cole,
 * and Mara in the jump seat — her first time in a cockpit in forty years.
 * RANGE CONTROL comes on: PHASE TWO, ESCORT. Two shapes come back, closer than
 * before, and one rides the turbulence right onto engine number two. Fire bell.
 * Mara reads the checklist in a voice that does not shake: the handle, bottle
 * one, still burning, bottle two. One engine, trimmed. MAYDAY. Guardian flight
 * comes up from Ironhead and slides in off the smoking wing; the Colonel sees
 * the shape for himself as it climbs into the cloud, and leads the Meridian
 * down to runway 09, where the fire trucks are already rolling.
 *
 * The owner's long-lost ask, verbatim: "make a mission where your engine is on
 * fire, and you get escorted by fighters, just like a movie". Cinematic, and
 * real where it counts: the drill is the one a crew flies (handle, bottle,
 * the second bottle when the first does not do it), the dead engine yaws the
 * aeroplane towards it until it is trimmed out, the fighters fly the escort's
 * wing slot and the intercept leader's slot from the rule book, and the
 * runway has the emergency services standing by.
 *
 * BUILT ON:
 *   - the cockpit warnings (features/warnings.js): the ENGINE FIRE light, the
 *     bell, the flame and smoke trail at the nacelle, and the fire handle on R
 *     or a tap on the light — started here in its `hold` mode so the story's
 *     own checklist decides when it is out, on the right-hand engine;
 *   - the flight model's lost-engine handling (aircraft/damage-handling.js:
 *     `lost.engines`): half the thrust and a yaw towards the dead side, which
 *     the RUDDER TRIM item takes most of away;
 *   - the escort fighters (features/events/escort.js Escort: the wing slot,
 *     the lead slot with its heading and height, the break), and the
 *     emergency scene (features/emergency-scene.js, declared on the beat) with
 *     two of its fire engines driven down the runway's side on touchdown;
 *   - the SENTINEL unit (story/sentinel.js), flying, as in chapter 3;
 *   - the landing rule every mission uses (beats.js landedAndStopped).
 *
 * Two beats, one flight: the CRUISE (air start · the shapes · the fire · the
 * drill · trim) and the ESCORT (MAYDAY · the fighters · the vectors · final ·
 * land). Checkpoints (the bible's): air start · the fire · fire out · engine
 * secured · fighters joined · on final · short final · landed.
 */

import * as THREE from '../vendor/three.module.js';
import { RUNWAY } from '../world/airport.js';
import { heightAt } from '../world/terrain.js';
import { Escort, escortType } from '../features/events/escort.js';
import { createTender, flashBeacons } from '../features/emergency-scene/models.js';
import { createPerson, posePerson, disposePerson } from '../features/staff/person.js';
import { skip as skipCinema } from './cinema.js';
import { isKey, playerClaimed, keyName } from '../flight/input.js';
import { extLayer } from '../game/extensions.js';
import { landedAndStopped } from './beats.js';
import { LINES } from './script.js';
import { buildSentinel } from './sentinel.js';

const FT = 0.3048;
const DEG = Math.PI / 180;

/* ====================================================================== */
/* the place                                                               */
/* ====================================================================== */

/*
 * Ironhead's runway 09/27 lies along z 0 at the origin, 3,200 m long, 300 m
 * up. The air start is 29 km west of it over the sea at 8,000 ft, heading
 * 090: the fire comes about a minute in, the fighters about two and a half,
 * and the Colonel leads the Meridian down onto a long straight-in for 09.
 */
export const PLACE = {
  start: { x: -29000, z: 500, y: 8000 * FT, headingDeg: 90, speed: 108 },
  /** The Range Control hut on the plain north-west of the field (the map's own pad), File 06. */
  hut: { x: -3800, z: -1750 },
  get touchdown() {
    return RUNWAY.touchdown.clone();
  },
  get threshold() {
    return RUNWAY.thresholdWest.clone();
  },
  /** Where Guardian Lead hands you the final: 9 km out on the centreline, 2,800 ft over the field. */
  get join() {
    return new THREE.Vector3(RUNWAY.touchdown.x - 9000, RUNWAY.touchdown.y + 2800 * FT, RUNWAY.touchdown.z);
  },
};

/** Engine number two: the right-hand nacelle, metres out from the centreline (the shape table's 2.8 × the drawing's 2.05). */
export const ENGINE_X = 2.8 * 2.05;
/** The nacelle in the aeroplane's own frame, for the flame (x out, y under the wing, z a little aft of the inlet). */
export const NACELLE = [ENGINE_X, -0.76 * 2.05, 0.9];
/** How much of the dead engine's yaw the rudder trim takes out. */
export const TRIM_LEFT = 0.25;
const SHORT_FINAL_M = 2400;
/** 09's glide slope: steep, because the plain's western rise stands 67 m over the field 1.5 km out (at 4.5° the slope clears every rise by 30 m or more). */
export const SLOPE_DEG = 4.5;
/** Gold: the drill from the bell to the second bottle in under this. */
export const GOLD_DRILL_S = 20;
export const SILVER_DRILL_S = 40;
/** The One-Engine Greaser: a touchdown gentler than this (m/s down). */
export const GREASER_VS = 1.5;

/** What each difficulty changes (story-bible.md §7). */
export const DIFF = {
  story: { fireLimit: 120, secondBottleAfter: 4, yaw: 0.7 },
  pilot: { fireLimit: 60, secondBottleAfter: 5, yaw: 1 },
  ace: { fireLimit: 40, secondBottleAfter: 6, yaw: 1.15 },
};

/* ====================================================================== */
/* the chapter's live state                                                */
/* ====================================================================== */

const K = {
  api: null,
  diff: DIFF.pilot,
  t: 0,
  beat: null, // 'cruise' | 'escort'
  timeline: [],
  said: {},
  shapes: [],
  bloom: null,
  fire: false,
  fireAt: null,
  handle: false,
  handleAt: null,
  bottle1: false,
  bottle1At: null,
  bottle2: false,
  bottle2At: null,
  fireOut: false,
  trimmed: false,
  levelT: 0,
  engineDead: false,
  escorts: [],
  joinedAt: null,
  shapeSeenAt: null,
  mayAt: null,
  broke: false,
  fileFound: false,
  tenders: [],
  rolling: false,
  landing: null,
  tapBtn: null,
  trackT: 0,
  sceneOn: false,
  people: [],
  v: new THREE.Vector3(),
  v2: new THREE.Vector3(),
};

const dist2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function groundAt(x, z) {
  const h = heightAt(x, z);
  return Number.isFinite(h) ? Math.max(0, h) : 0;
}

function bearing(ax, az, bx, bz) {
  return ((Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI + 360) % 360;
}

function adiff(a, b) {
  return ((a - b + 540) % 360) - 180;
}

function later(at, what) {
  K.timeline.push({ at, what, done: false });
}

function runTimeline() {
  for (const e of K.timeline) {
    if (e.done || K.t < e.at) continue;
    e.done = true;
    if (typeof e.what === 'function') e.what();
    else sayOnce(e.what);
  }
}

function sayOnce(id) {
  if (K.said[id]) return;
  K.said[id] = true;
  K.api.say(id);
}

/** "press SPACE" at a keyboard, "tap …" on a touch screen. */
function act(sim, label) {
  return sim && sim.touch ? `tap ${label}` : `press ${keyName('storyPhoto') || 'SPACE'}`;
}

/* ====================================================================== */
/* the drill                                                               */
/* ====================================================================== */

/** The next item on the checklist, or null when there is nothing to do. */
export function nextItem(k = K, diff = K.diff, t = K.t) {
  if (!k.fire && !k.fireOut) return null;
  if (!k.handle) return { id: 'handle', label: 'PULL HANDLE' };
  if (!k.bottle1) return { id: 'bottle1', label: 'BOTTLE 1' };
  if (!k.bottle2) return t - (k.bottle1At ?? t) >= diff.secondBottleAfter ? { id: 'bottle2', label: 'BOTTLE 2' } : { id: 'wait', label: 'WAIT…' };
  if (k.fireOut && !k.trimmed) return { id: 'trim', label: 'RUDDER TRIM' };
  return null;
}

/** Do the next item. Returns what was done (or null). */
function doItem(sim) {
  const n = nextItem();
  if (!n || n.id === 'wait') return null;
  if (n.id === 'handle') pullHandle(sim);
  else if (n.id === 'bottle1') {
    K.bottle1 = true;
    K.bottle1At = K.t;
    K.api.lowerThird('BOTTLE 1 · DISCHARGED', 2.2);
    // The first bottle does not do it: still burning, the bible's beat.
    later(K.t + K.diff.secondBottleAfter - 0.5, 'c6-mara-5');
  } else if (n.id === 'bottle2') {
    K.bottle2 = true;
    K.bottle2At = K.t;
    K.api.lowerThird('BOTTLE 2 · DISCHARGED', 2.2);
    later(K.t + 1.6, () => fireOut(sim));
  } else if (n.id === 'trim') {
    K.trimmed = true;
    applyEngine(sim);
    K.api.lowerThird('RUDDER TRIM · SET', 2.2);
  }
  return n.id;
}

function pullHandle(sim) {
  if (K.handle) return;
  K.handle = true;
  K.handleAt = K.t;
  // The handle shuts the fuel off to number two: from here it is a one-engine aeroplane.
  K.engineDead = true;
  applyEngine(sim);
  try {
    if (sim.warnings && !sim.warnings.fireHandle) sim.warnings.acknowledge();
  } catch (e) {
    /* the panel may be off */
  }
  K.api.lowerThird('FIRE HANDLE · PULLED', 2.2);
  later(K.t + 1.2, 'c6-mara-4');
}

function startEngineFire(sim) {
  if (K.fire) return;
  K.fire = true;
  K.fireAt = K.t;
  try {
    if (sim.warnings) sim.warnings.startFire({ hold: true, side: 1, at: NACELLE });
  } catch (e) {
    /* no warnings panel: the checklist still runs */
  }
}

function fireOut(sim) {
  if (K.fireOut) return;
  K.fireOut = true;
  K.fire = false;
  try {
    if (sim.warnings) sim.warnings.putOutFire({ smoke: 75 });
  } catch (e) {
    /* fine */
  }
  later(K.t + 1.2, 'c6-mara-6');
}

/**
 * Engine two shut down: the flight model's lost-engine handling (half the
 * thrust, the yaw towards the dead side). Trimmed, most of the yaw is taken
 * out — a lever, a number, the same effect the pilot's rudder trim has.
 */
function applyEngine(sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return;
  if (!K.engineDead) {
    ac.lost = null;
    return;
  }
  const x = ENGINE_X * K.diff.yaw * (K.trimmed ? TRIM_LEFT : 1);
  // `scripted`: the story owns this engine loss; the damage model (features/damage-model.js) leaves it to damage-handling.js.
  ac.lost = { engines: [{ x }], engineCount: 2, scripted: true };
}

/* ====================================================================== */
/* the shapes                                                              */
/* ====================================================================== */

/** A SENTINEL shepherd, flying: a picture with a position, as in chapter 3 (no collider). */
class Shape {
  constructor(scene, ac, { unit = 5, side = 1, back = 260, out = 220, up = 60 } = {}) {
    this.s = buildSentinel({ scorched: false, unit, scale: 1.1 });
    this.group = this.s.group;
    this.group.name = 'story:shape';
    scene.add(this.group);
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3().copy(ac.vel);
    this.heading = ac.heading;
    this.side = side;
    this.state = 'join';
    this.t = 0;
    this.slotOut = 70;
    this.slotBack = 25;
    this.slotUp = 12;
    this.gone = false;
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    const h = ac.heading * DEG;
    const fwd = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h));
    const right = new THREE.Vector3(Math.cos(h), 0, Math.sin(h));
    this.pos.copy(ac.pos).addScaledVector(fwd, -back).addScaledVector(right, side * out);
    this.pos.y = ac.pos.y + up;
    this.sync(0);
  }

  slot(ac, out) {
    const h = ac.heading * DEG;
    const fwd = K.v.set(Math.sin(h), 0, -Math.cos(h));
    const right = K.v2.set(Math.cos(h), 0, Math.sin(h));
    return out.copy(ac.pos).addScaledVector(fwd, -this.slotBack).addScaledVector(right, this.side * this.slotOut).add(new THREE.Vector3(0, this.slotUp, 0));
  }

  update(dt, ac) {
    if (this.gone) return;
    this.t += dt;
    const want = this.state === 'leave' ? this.pos.clone().add(new THREE.Vector3(this.side * 80, 90, -140)) : this.slot(ac, new THREE.Vector3());
    const gain = this.state === 'leave' ? 0.9 : 0.6;
    const desired = want.sub(this.pos).multiplyScalar(gain);
    if (this.state !== 'leave') desired.add(ac.vel);
    const max = this.state === 'leave' ? 170 : 150;
    if (desired.length() > max) desired.setLength(max);
    this.vel.lerp(desired, Math.min(1, dt * 1.8));
    this.pos.addScaledVector(this.vel, dt);
    const floor = groundAt(this.pos.x, this.pos.z) + 80;
    if (this.pos.y < floor) this.pos.y = floor;
    if (this.vel.lengthSq() > 4) this.heading = ((Math.atan2(this.vel.x, -this.vel.z) * 180) / Math.PI + 360) % 360;
    if (this.state === 'leave' && this.t > 30) this.dispose();
    this.sync(dt);
  }

  leave() {
    if (this.state === 'leave' || this.gone) return;
    this.state = 'leave';
    this.t = 0;
  }

  sync(dt) {
    if (!this.group) return;
    this.group.position.copy(this.pos);
    const bank = this.state === 'leave' ? -this.side * 0.4 : 0;
    this._e.set(0, -this.heading * DEG, bank, 'YXZ');
    this._q.setFromEuler(this._e);
    this.group.quaternion.slerp(this._q, Math.min(1, dt * 4 + (dt === 0 ? 1 : 0)));
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    try {
      this.s.dispose();
    } catch (e) {
      /* gone */
    }
    this.group = null;
  }
}

function disposeShapes() {
  for (const s of K.shapes) s.dispose();
  K.shapes = [];
  disposeBloom();
}

/*
 * The touch: a soft warm glow at the nacelle that swells over a second
 * and fades over two and a half. One rise and one fall, at a twentieth of the screen —
 * not a flash by the standard's count (three in a second), and the flicker
 * probe measures it (story-ch06.browser.js).
 */
function spawnBloom(sim) {
  disposeBloom();
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  let tex = null;
  if (g && typeof g.createRadialGradient === 'function') {
    const grd = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    grd.addColorStop(0, 'rgba(255,214,150,1)');
    grd.addColorStop(0.5, 'rgba(255,150,60,0.35)');
    grd.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    tex = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.setScalar(7);
  sp.name = 'story:bloom';
  sim.scene.add(sp);
  K.bloom = { sp, mat, tex, t: 0 };
}

function disposeBloom() {
  const b = K.bloom;
  if (!b) return;
  if (b.sp.parent) b.sp.parent.remove(b.sp);
  b.mat.dispose();
  if (b.tex) b.tex.dispose();
  K.bloom = null;
}

function tickBloom(sim, dt) {
  const b = K.bloom;
  if (!b) return;
  b.t += dt;
  const ac = sim.aircraft;
  b.sp.position.set(NACELLE[0], NACELLE[1], NACELLE[2]).applyQuaternion(ac.quat).add(ac.pos);
  const k = b.t < 1.2 ? b.t / 1.2 : Math.max(0, 1 - (b.t - 1.2) / 2.6);
  b.mat.opacity = 0.5 * k * k * (3 - 2 * k);
  if (b.t > 3.9) disposeBloom();
}

/* ====================================================================== */
/* the escort                                                              */
/* ====================================================================== */

function spawnEscorts(sim) {
  disposeEscorts();
  const type = escortType();
  // Guardian Lead off the left wing, Guardian Two off the right — the smoking one.
  for (const side of [-1, 1]) {
    try {
      const e = new Escort(sim.scene, side, type);
      e.placeBehind(sim.aircraft, 1500 + (side > 0 ? 250 : 0));
      e.setMode('join');
      K.escorts.push(e);
    } catch (err) {
      console.warn('[story] an escort could not be built', err);
    }
  }
}

function disposeEscorts() {
  for (const e of K.escorts) {
    try {
      e.dispose();
    } catch (err) {
      /* gone */
    }
  }
  K.escorts = [];
}

function lead() {
  return K.escorts.find((e) => e.side < 0 && !e.gone) || null;
}

function tickEscorts(sim, dt) {
  if (!K.escorts.length) return;
  const ac = sim.aircraft;
  const span = 26.2;
  for (const e of K.escorts) {
    if (e.gone) continue;
    e.update(dt, ac, span, sim.weather);
  }
  K.escorts = K.escorts.filter((e) => !e.gone);
}

function formed() {
  return K.escorts.length >= 2 && K.escorts.every((e) => e.formed);
}

/* ====================================================================== */
/* the runway: the fire engines that roll                                  */
/* ====================================================================== */

function spawnTenders(sim) {
  disposeTenders();
  const td = PLACE.touchdown;
  // Two engines waiting on the south side of 09, a third of the way down, facing along the runway.
  for (const [dx, dz] of [[700, 78], [760, 92]]) {
    try {
      const g = createTender();
      g.name = 'story:tender';
      const x = td.x + dx;
      const z = td.z + dz;
      g.position.set(x, groundAt(x, z), z);
      g.rotation.y = -Math.PI / 2; // nose east, down the runway
      sim.scene.add(g);
      K.tenders.push({ g, x, z, v: 0 });
    } catch (e) {
      /* the scene's own crews are still there */
    }
  }
}

function disposeTenders() {
  for (const t of K.tenders) if (t.g.parent) t.g.parent.remove(t.g); // shared geometry and materials
  K.tenders = [];
  K.rolling = false;
}

function tickTenders(sim, dt) {
  if (!K.tenders.length) return;
  flashBeacons(K.t);
  const ac = sim.aircraft;
  if (!K.rolling && ac && dist2D(ac.pos, PLACE.touchdown) < 1600) K.rolling = true;
  if (!K.rolling) return;
  for (const t of K.tenders) {
    // Down the runway's side after the aeroplane, never past it.
    const ahead = ac ? ac.pos.x - t.x : 0;
    const want = ac && ac.onGround ? Math.max(0, Math.min(24, ahead * 0.25 + ac.groundSpeed)) : ahead > -200 ? 16 : 0;
    t.v += (want - t.v) * Math.min(1, dt * 0.8);
    t.x += t.v * dt;
    t.g.position.set(t.x, groundAt(t.x, t.z), t.z);
  }
}

/* ====================================================================== */
/* the touch button                                                        */
/* ====================================================================== */

function tapButton() {
  if (K.tapBtn) return K.tapBtn;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sz-tapphoto';
  b.textContent = 'PULL HANDLE';
  Object.assign(b.style, {
    position: 'fixed', right: '18px', bottom: '34%', zIndex: 31, pointerEvents: 'auto', display: 'none',
    padding: '14px 18px', borderRadius: '999px', border: '2px solid #ffbf47', background: 'rgba(6,10,18,0.8)', color: '#ffd98a',
    font: '800 14px/1 var(--font, sans-serif)', letterSpacing: '0.16em', cursor: 'pointer',
  });
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    doItem(K.api.sim);
  });
  extLayer().appendChild(b);
  K.tapBtn = b;
  return b;
}

function tickButton(sim) {
  const b = K.tapBtn;
  if (!b) return;
  const n = K.sceneOn ? null : nextItem();
  const want = !!(sim.touch && n);
  b.style.display = want ? 'block' : 'none';
  if (want) {
    if (b.textContent !== n.label) b.textContent = n.label;
    b.style.borderColor = n.id === 'wait' ? '#5a6878' : n.id === 'trim' ? '#7ee8b2' : '#ff6a5c';
  }
}

/* ====================================================================== */
/* BEAT A — the cruise and the fire                                        */
/* ====================================================================== */

const START_SPAWN = {
  get pos() {
    return new THREE.Vector3(PLACE.start.x, 0, PLACE.start.z);
  },
  headingDeg: PLACE.start.headingDeg,
  speed: PLACE.start.speed,
  get altAGL() {
    return PLACE.start.y - groundAt(PLACE.start.x, PLACE.start.z);
  },
};

/** A fresh start of the escort beat (a retry with no pose): 15 km out, one engine, at 6,000 ft. */
const ESCORT_SPAWN = {
  get pos() {
    return new THREE.Vector3(RUNWAY.touchdown.x - 15500, 0, 300);
  },
  headingDeg: 90,
  speed: 92,
  get altAGL() {
    return 6000 * FT - groundAt(RUNWAY.touchdown.x - 15500, 300);
  },
};

const WEATHER = { time: 'sunset', condition: 'cloudy', windSpeedKts: 14, windDirDeg: 100 };

const _tgt = new THREE.Vector3();
function aheadTarget(ac, y = PLACE.start.y) {
  // Six kilometres on along the way to Ironhead, never past the final's join.
  const j = PLACE.join;
  const x = ac ? Math.min(ac.pos.x + 6000, j.x) : j.x;
  return _tgt.set(x, y, j.z);
}

export const CRUISE = {
  id: 'story-ch06-cruise',
  name: 'Mayday',
  short: 'Chapter 6 — the cruise',
  game: 'story',
  hidden: true,
  difficulty: 'Hard',
  icon: '🔥',
  category: 'story',
  map: 'airbase',
  aircraft: 'meridian',
  blurb: 'Signal Zero, chapter 6.',
  weather: WEATHER,
  spawn: START_SPAWN,
  startLabel: 'Air start',
  onStart(ctx) {
    enterCruise(ctx);
  },
  tick(ctx, dt) {
    tickCruise(ctx, dt);
  },
  failIf() {
    if (K.fire && !K.handle && K.t - (K.fireAt ?? K.t) > K.diff.fireLimit) return LINES['c6-fail-fire'].text;
    return null;
  },
  steps: [
    {
      id: 'cruise',
      text: 'Cruise for Ironhead: 8,000 ft, heading 090. Mara is in the jump seat.',
      hint: 'Hold your height and heading. The autopilot is fine for this bit.',
      hintEvery: 30,
      rolling: true,
      checkpoint: false, // half a minute; the air start is the checkpoint
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      check: () => K.t > 26,
    },
    {
      id: 'shapes',
      text: 'Two unknown contacts, right side. Hold your heading.',
      hint: 'Look right. No lights. Do not turn into them.',
      hintEvery: 20,
      checkpoint: 'The fire',
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      enter(ctx) {
        K.shapesAt = K.t;
        spawnShapes(ctx.sim);
        if (!K.api.isResume) {
          later(K.t + 4, () => {
            K.api.lowerThird('TWO CONTACTS · RIGHT SIDE · NO LIGHTS', 3.5);
            sayOnce('c6-lark-1');
          });
          later(K.t + 8.5, 'c6-mara-2');
          later(K.t + 12, () => {
            const s = K.shapes[1];
            if (s) {
              // It slides in, right onto number two.
              s.slotOut = 14;
              s.slotBack = 4;
              s.slotUp = 3;
            }
            sayOnce('c6-lark-2');
          });
          later(K.t + 17, () => bump(ctx.sim));
        }
      },
      check: () => K.fire,
    },
    {
      id: 'handle',
      get text() {
        const sim = K.api && K.api.sim;
        return sim && sim.touch
          ? 'ENGINE FIRE, number two. Pull the fire handle — tap PULL HANDLE, or the red light.'
          : `ENGINE FIRE, number two. Pull the fire handle — press ${keyName('ackWarnings') || 'R'} or ${keyName('storyPhoto') || 'SPACE'}.`;
      },
      hint: 'The checklist is on the right. One item at a time.',
      hintEvery: 15,
      checkpoint: false,
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      enter() {
        if (!K.api.isResume) sayOnce('c6-mara-3');
      },
      check: () => K.handle || !!(K.api.sim.warnings && K.api.sim.warnings.fireHandle),
      onDone(ctx) {
        if (!K.handle) pullHandle(ctx.sim);
      },
    },
    {
      id: 'bottle1',
      get text() {
        return `Bottle one: DISCHARGE — ${act(K.api && K.api.sim, 'BOTTLE 1')}.`;
      },
      hint: 'The extinguisher in number two.',
      hintEvery: 15,
      checkpoint: false,
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      check: () => K.bottle1,
    },
    {
      id: 'bottle2',
      get text() {
        return K.bottle1 && K.t - (K.bottle1At ?? K.t) < K.diff.secondBottleAfter
          ? 'Give the first bottle a few seconds…'
          : `Still burning. Bottle two: DISCHARGE — ${act(K.api && K.api.sim, 'BOTTLE 2')}.`;
      },
      hint: 'The second bottle knocks it down.',
      hintEvery: 15,
      checkpoint: 'Fire out',
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      check: () => K.fireOut,
    },
    {
      id: 'trim',
      get text() {
        return `One engine now: it pulls to the right. Wings level, then RUDDER TRIM — ${act(K.api && K.api.sim, 'RUDDER TRIM')}.`;
      },
      hint: 'Hold the wings level against the yaw, then trim it out.',
      hintEvery: 20,
      checkpoint: false, // the next beat's start is the checkpoint
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac),
      check: (ctx, dt) => {
        if (!K.trimmed) return false;
        const bank = Math.abs(ctx.ac.bankAngleDeg ? ctx.ac.bankAngleDeg() : 0);
        K.levelT = bank < 15 ? K.levelT + (dt || 1 / 30) : 0;
        return K.levelT > 2.5;
      },
    },
  ],
  onComplete() {
    K.handoff = true;
  },
  score: () => (K.bottle2At != null && K.fireAt != null ? Math.round(Math.max(40, 100 - (K.bottle2At - K.fireAt) * 1.5)) : 60),
  save() {
    return saveState();
  },
  resume(state, ctx) {
    resumeState(state, ctx);
  },
};

function saveState() {
  return {
    t: K.t,
    fire: K.fire,
    fireAt: K.fireAt,
    handle: K.handle,
    handleAt: K.handleAt,
    bottle1: K.bottle1,
    bottle1At: K.bottle1At,
    bottle2: K.bottle2,
    bottle2At: K.bottle2At,
    fireOut: K.fireOut,
    trimmed: K.trimmed,
    engineDead: K.engineDead,
    joinedAt: K.joinedAt,
    shapeSeenAt: K.shapeSeenAt,
    mayAt: K.mayAt,
    escorts: K.escorts.length ? K.escorts.map((e) => e.mode) : null,
    broke: K.broke,
    fileFound: K.fileFound,
    said: Object.keys(K.said),
  };
}

function resumeState(state, ctx) {
  if (!state) return;
  K.t = state.t || 0;
  for (const k of ['fire', 'handle', 'bottle1', 'bottle2', 'fireOut', 'trimmed', 'engineDead', 'broke']) K[k] = !!state[k];
  for (const k of ['fireAt', 'handleAt', 'bottle1At', 'bottle2At', 'joinedAt', 'shapeSeenAt', 'mayAt']) K[k] = state[k] ?? null;
  K.fileFound = !!state.fileFound || K.fileFound;
  for (const id of state.said || []) K.said[id] = true;
  const sim = ctx.sim;
  applyEngine(sim);
  // A fire mid-drill is lit again where it was; one already out leaves only its smoke.
  if (K.fire && !K.fireOut) {
    try {
      if (sim.warnings) {
        sim.warnings.startFire({ hold: true, side: 1, at: NACELLE });
        if (K.handle) sim.warnings.acknowledge();
      }
    } catch (e) {
      /* fine */
    }
  }
  const step = ctx.runner.step ? ctx.runner.step.id : null;
  if (Array.isArray(state.escorts) && state.escorts.length && !K.broke) {
    spawnEscorts(sim);
    // Joined already: put them in their slots now rather than a mile behind.
    for (const e of K.escorts) {
      if (state.escorts.includes('lead') && e.side < 0 && (step === 'vectors' || step === 'final')) e.setMode('lead');
      else e.setMode('form');
      e.slotFor(sim.aircraft, 26.2, e.pos);
      e.vel.copy(sim.aircraft.vel);
    }
  }
}

function enterCruise(ctx) {
  const sim = ctx.sim;
  K.beat = 'cruise';
  K.t = 0;
  K.timeline = [];
  K.said = {};
  for (const k of ['fire', 'handle', 'bottle1', 'bottle2', 'fireOut', 'trimmed', 'engineDead', 'broke']) K[k] = false;
  for (const k of ['fireAt', 'handleAt', 'bottle1At', 'bottle2At', 'joinedAt', 'shapeSeenAt', 'mayAt', 'shapesAt']) K[k] = null;
  K.levelT = 0;
  K.handoff = false;
  disposeShapes();
  disposeEscorts();
  applyEngine(sim);
  tapButton();
  if (!K.api.isResume) {
    later(1.0, 'c6-ironhead-1');
    later(5.5, 'c6-mara-1');
    later(10.5, 'c6-cole-1');
    later(14.5, () => K.api.titleCard({ over: 'Chapter 6', main: 'MAYDAY', sub: 'WEST OF IRONHEAD · 16:30', dur: 4, bars: 'thin' }));
    later(21, 'c6-range-1');
    later(25.5, 'c6-range-2');
  }
}

function spawnShapes(sim) {
  disposeShapes();
  try {
    K.shapes.push(new Shape(sim.scene, sim.aircraft, { unit: 5, side: 1, back: 420, out: 380, up: 140 }));
    K.shapes.push(new Shape(sim.scene, sim.aircraft, { unit: 6, side: 1, back: 520, out: 260, up: 80 }));
    K.shapes[0].slotOut = 120;
    K.shapes[0].slotUp = 30;
  } catch (e) {
    console.warn('[story] the shapes could not be built', e);
  }
}

/** The touch: a soft glow at the nacelle, the bell, and the shapes climb away. */
function bump(sim) {
  spawnBloom(sim);
  startEngineFire(sim);
  for (const s of K.shapes) s.leave();
}

function tickCruise(ctx, dt) {
  const sim = ctx.sim;
  K.t += dt;
  runTimeline();
  for (const s of K.shapes) s.update(dt, ctx.ac);
  K.shapes = K.shapes.filter((s) => !s.gone);
  tickBloom(sim, dt);
  // The fire handle pulled on the warning light itself (R, or a tap on it) counts as the item.
  if (K.fire && !K.handle && sim.warnings && sim.warnings.fireHandle) pullHandle(sim);
  if (K.engineDead && !ctx.ac.lost) applyEngine(sim);
  tickButton(sim);
}

/* ====================================================================== */
/* BEAT B — MAYDAY, the escort, home                                       */
/* ====================================================================== */

export const ESCORT = {
  id: 'story-ch06-escort',
  name: 'Mayday',
  short: 'Chapter 6 — the escort',
  game: 'story',
  hidden: true,
  difficulty: 'Hard',
  icon: '🔥',
  category: 'story',
  map: 'airbase',
  aircraft: 'meridian',
  blurb: 'Signal Zero, chapter 6.',
  weather: WEATHER,
  spawn: ESCORT_SPAWN,
  continues: true,
  startLabel: 'Engine secured',
  scenes: [
    {
      step: 'vectors',
      kind: 'crash',
      get at() {
        return { x: RUNWAY.touchdown.x + 1300, z: RUNWAY.touchdown.z };
      },
      radius: 140,
      roads: false,
      crews: { fire: 3, ambulance: 2, police: 2 },
      helis: {},
      avoidRunway: true,
      label: 'Emergency services',
    },
  ],
  onStart(ctx) {
    enterEscort(ctx);
  },
  tick(ctx, dt) {
    tickEscort(ctx, dt);
  },
  failIf() {
    return null;
  },
  steps: [
    {
      id: 'mayday',
      text: 'MAYDAY is out. Hold heading 090 and start down to 5,000 ft — Guardian flight is on its way.',
      hint: 'A gentle descent. One engine is plenty going downhill.',
      hintEvery: 25,
      rolling: true,
      checkpoint: false,
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac, 5000 * FT),
      enter() {
        K.mayAt = K.t;
        if (!K.api.isResume) {
          later(K.t + 1, 'c6-lark-3');
          later(K.t + 6.5, 'c6-ironhead-2');
          later(K.t + 13, 'c6-priya-1');
        }
      },
      check: () => K.t - (K.mayAt ?? K.t) > 18,
    },
    {
      id: 'join',
      text: 'Guardian flight is joining. Hold heading and height while they formate on you.',
      hint: 'Steady. Let them do the flying.',
      hintEvery: 25,
      rolling: true,
      checkpoint: 'Fighters joined',
      targetLabel: 'Ironhead',
      target: (ctx) => aheadTarget(ctx && ctx.ac, 5000 * FT),
      enter(ctx) {
        if (!K.escorts.length) spawnEscorts(ctx.sim);
        K.joinStepAt = K.t;
        if (!K.api.isResume) later(K.t + 2, 'c6-alvarez-1');
      },
      check: () => K.joinedAt != null && K.t - K.joinedAt > 17,
    },
    {
      id: 'vectors',
      text: 'Follow Guardian Lead down to a long final for runway 09.',
      hint: 'He is ahead and to your left. Turn with him and go down with him.',
      hintEvery: 25,
      rolling: true,
      checkpoint: 'On final',
      targetLabel: 'Final, runway 09',
      target: () => PLACE.join,
      enter() {
        const L = lead();
        if (L) L.setMode('lead');
        if (!K.api.isResume) sayOnce('c6-alvarez-4');
      },
      check: (ctx) => {
        const ac = ctx.ac;
        const td = PLACE.touchdown;
        return td.x - ac.pos.x < 9500 && td.x - ac.pos.x > 2500 && Math.abs(adiff(ac.heading, 90)) < 40 && Math.abs(ac.pos.z - td.z) < 900 && ac.pos.y - td.y < 1100;
      },
    },
    {
      id: 'final',
      text: 'Gear down, flaps, and a steep slope for runway 09 — there is a rise short of it. The trucks are rolling.',
      get hint() {
        return `Gear ${keyName('gear') || 'G'}, flaps ${keyName('flapsDown') || 'F'}. A little power on the good engine; keep the nose straight.`;
      },
      hintEvery: 20,
      rolling: true,
      checkpoint: 'Short final',
      targetLabel: 'Runway 09',
      target: () => PLACE.touchdown,
      enter() {
        if (!K.api.isResume) later(K.t + 1.5, 'c6-ironhead-3');
      },
      check: (ctx) => ctx.ac.onGround || ctx.ac.pos.distanceTo(PLACE.touchdown) < SHORT_FINAL_M,
    },
    {
      id: 'land',
      text: 'Land on runway 09 and stop. Gently does it.',
      hint: 'Over the fence at about 125 knots, a small flare, then brakes.',
      hintEvery: 25,
      rolling: true,
      checkpoint: 'Landed',
      targetLabel: 'Runway 09',
      target: () => PLACE.touchdown,
      check: landedAndStopped,
    },
  ],
  onComplete(ctx) {
    K.landing = ctx.data.lastTouchdown || null;
  },
  score: (ctx) => {
    const l = ctx.data.lastTouchdown;
    return l ? l.score : 50;
  },
  save() {
    return saveState();
  },
  resume(state, ctx) {
    resumeState(state, ctx);
  },
};

function enterEscort(ctx) {
  const sim = ctx.sim;
  const seamless = K.handoff;
  K.handoff = false;
  K.beat = 'escort';
  if (!seamless) {
    // A restart of this beat (or a resume — resume() lays the save over this): the drill is done.
    K.t = 0;
    K.timeline = [];
    K.said = {};
    K.fire = false;
    K.fireAt = K.fireAt ?? 0;
    K.handle = K.bottle1 = K.bottle2 = K.fireOut = K.trimmed = K.engineDead = true;
    K.handleAt = K.handleAt ?? 2;
    K.bottle1At = K.bottle1At ?? 4;
    K.bottle2At = K.bottle2At ?? 30;
    K.joinedAt = null;
    K.broke = false;
    disposeShapes();
    disposeEscorts();
  }
  applyEngine(sim);
  spawnTenders(sim);
  tapButton();
}

function tickEscort(ctx, dt) {
  const sim = ctx.sim;
  const ac = ctx.ac;
  K.t += dt;
  runTimeline();
  if (K.engineDead && !ac.lost) applyEngine(sim);
  for (const s of K.shapes) s.update(dt, ac);
  K.shapes = K.shapes.filter((s) => !s.gone);
  tickEscorts(sim, dt);
  const r = sim.runner;
  const step = r && r.step ? r.step.id : null;
  // Joined: the camera cut, Guardian Two's look at the smoke, and the shape for the Colonel to see.
  if (K.joinedAt == null && formed()) {
    K.joinedAt = K.t;
    if (!K.api.isResume) {
      fighterCut(K.api);
      later(K.t + 3.5, 'c6-g2-1');
      later(K.t + 8, 'c6-alvarez-2');
      later(K.t + 10, () => showShape(sim));
      later(K.t + 11.5, 'c6-alvarez-3');
      later(K.t + 14, 'c6-g2-2');
      later(K.t + 17, 'c6-lark-4');
    }
  }
  // Guardian Lead leads: towards the final join, then along the centreline, letting down.
  const L = lead();
  if (L && L.mode === 'lead') {
    const j = PLACE.join;
    const onLine = ac.pos.x > j.x - 1500;
    const tx = onLine ? PLACE.touchdown.x : j.x;
    const tz = onLine ? PLACE.touchdown.z : j.z;
    L.leadHeading = bearing(ac.pos.x, ac.pos.z, tx, tz);
    L.leadAlt = onLine ? Math.max(PLACE.touchdown.y + 250, ac.pos.y - 40) : j.y;
  }
  // They break off once you are on the slope.
  if (!K.broke && (step === 'final' || step === 'land') && ac.pos.distanceTo(PLACE.touchdown) < 5500) {
    K.broke = true;
    for (const e of K.escorts) e.setMode('break');
    sayOnce('c6-alvarez-5');
  }
  tickTenders(sim, dt);
  checkFile(ac);
}

function showShape(sim) {
  try {
    const s = new Shape(sim.scene, sim.aircraft, { unit: 5, side: -1, back: -700, out: 260, up: 220 });
    s.slotBack = -650;
    s.slotOut = 300;
    s.slotUp = 240;
    K.shapes.push(s);
    K.shapeSeenAt = K.t;
    later(K.t + 3, () => s.leave());
  } catch (e) {
    /* the line still lands */
  }
}

/** File 06: low past the Range Control hut on the way in. */
function checkFile(ac) {
  if (K.fileFound) return;
  if (dist2D(ac.pos, PLACE.hut) < 400 && ac.pos.y - groundAt(PLACE.hut.x, PLACE.hut.z) < 1500 * FT) {
    K.fileFound = true;
    K.api.foundFile('f06');
    sayOnce('c6-file-1');
  }
}

/* ====================================================================== */
/* cutscenes                                                               */
/* ====================================================================== */

/*
 * The fighters arrive (3 s, thin bars): a locked-off camera off the right
 * wingtip looking back along the smoking nacelle, Guardian Two in the frame.
 * The aeroplane flies on under the player's hands' last setting (hold).
 */
function fighterCut(api) {
  const sim = api.sim;
  const ac = sim.aircraft;
  const off = new THREE.Vector3();
  const look = new THREE.Vector3();
  return api.playCutscene({
    id: 'ch06-fighters',
    dur: 3,
    bars: 'thin',
    hideHud: false,
    hold: false,
    caption: 'Guardian flight slides in off the smoking wing.',
    camera: (t01, cam) => {
      // Riding with the aeroplane (its own frame), so nothing slides across the picture but the sky.
      off.set(ENGINE_X + 22, 6, -34).applyQuaternion(ac.quat).add(ac.pos);
      look.set(ENGINE_X + 8, 0, 20).applyQuaternion(ac.quat).add(ac.pos);
      cam.position.copy(off);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
    },
    beats: [],
  });
}

function spawnPeople(sim) {
  disposePeople();
  const ac = sim.aircraft;
  const fwd = ac.forward ? ac.forward(new THREE.Vector3()).setY(0).normalize() : new THREE.Vector3(1, 0, 0);
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const put = (opts, a, s, faceDeg) => {
    const p = createPerson(opts);
    const x = ac.pos.x + fwd.x * a + right.x * s;
    const z = ac.pos.z + fwd.z * a + right.z * s;
    p.position.set(x, groundAt(x, z) + 0.05, z);
    p.rotation.y = faceDeg;
    sim.scene.add(p);
    K.people.push({ p });
    return p;
  };
  // The Colonel (fatigues), Mara (grey hair, the jacket) by the nose; a firefighter by the engine.
  const face = Math.atan2(-right.x, -right.z);
  put({ outfit: 'tactical', seed: 71, skin: 0xa9774f }, 9, -12, face + Math.PI);
  put({ outfit: 'passenger', seed: 72, shirt: 0x5a4632, trousers: 0x3a3a34, skin: 0xd7b08c, hair: 0xc9c9c4 }, 7, -9, face);
  put({ outfit: 'firecrew', seed: 73 }, -2, 14, face + Math.PI);
}

function disposePeople() {
  for (const m of K.people) {
    try {
      disposePerson(m.p);
    } catch (e) {
      /* gone */
    }
  }
  K.people = [];
}

/*
 * On the runway (18 s), two LOCKED-OFF shots: low and wide off the left side
 * with the fire engines drawn up by the right wing, then a cut to the nose,
 * where the Colonel has walked over from Guardian Lead's jet.
 */
function runwayScene(api) {
  const sim = api.sim;
  const ac = sim.aircraft;
  const p0 = ac.pos.clone();
  const fwd = ac.forward ? ac.forward(new THREE.Vector3()).setY(0).normalize() : new THREE.Vector3(1, 0, 0);
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  // Guardian flight broke off on final and the shapes are long gone: nothing still flying crosses the picture.
  disposeEscorts();
  disposeShapes();
  // The engines park by the right wing, the one that burned.
  K.tenders.forEach((t, i) => {
    t.x = p0.x + fwd.x * (4 - i * 12) + right.x * (24 + i * 4);
    t.z = p0.z + fwd.z * (4 - i * 12) + right.z * (24 + i * 4);
    t.g.position.set(t.x, groundAt(t.x, t.z), t.z);
    t.g.rotation.y = Math.atan2(right.x, right.z);
    t.v = 0;
  });
  K.rolling = false;
  const c1 = p0.clone().addScaledVector(fwd, 30).addScaledVector(right, -46).add(new THREE.Vector3(0, 4, 0));
  const look1 = p0.clone().addScaledVector(right, 8).add(new THREE.Vector3(0, 2.5, 0));
  const c2 = p0.clone().addScaledVector(fwd, 22).addScaledVector(right, -20).add(new THREE.Vector3(0, 1.8, 0));
  const look2 = p0.clone().addScaledVector(fwd, 8).addScaledVector(right, -10).add(new THREE.Vector3(0, 1.5, 0));
  return api.playCutscene({
    id: 'ch06-runway',
    dur: 18,
    bars: 'big',
    hideHud: true,
    hold: true,
    caption: 'Ironhead. Everyone walks away. The Colonel had it on radar, and gives Lark back a reserve commission.',
    camera: (t01, cam, s, tSec) => {
      const t = tSec || t01 * 18;
      if (t < 7) {
        cam.position.copy(c1);
        cam.lookAt(look1);
      } else {
        cam.position.copy(c2);
        cam.lookAt(look2);
      }
    },
    beats: [
      { at: 0, fn: (s) => spawnPeople(s) },
      { at: 0.1, fn: () => (K.sceneOn = true) },
      { at: 1.0, line: 'c6-s-alvarez-1' },
      { at: 4.2, line: 'c6-s-alvarez-2' },
      { at: 7.6, line: 'c6-s-mara-1' },
      { at: 11.0, line: 'c6-s-alvarez-3' },
      { at: 15.0, line: 'c6-s-lark-1' },
    ],
  }).then((how) => {
    K.sceneOn = false;
    return how;
  });
}

function tickScene(api, dt) {
  if (!K.sceneOn) return;
  for (const m of K.people) {
    try {
      posePerson(m.p, dt, { speed: 0 });
    } catch (e) {
      /* standing is fine */
    }
  }
  flashBeacons(K.t + (K.sceneT = (K.sceneT || 0) + dt));
}

/** For the tests and the skip key: end the scene now. */
export function skipScene() {
  if (K.sceneOn) skipCinema();
}

/* ====================================================================== */
/* medals                                                                  */
/* ====================================================================== */

/**
 * The bible's table: bronze, landed; silver, the drill done (bell to the
 * second bottle) inside 40 s and a landing of 70 or better; gold, the drill
 * inside 20 s, a landing of 85 or better, and the One-Engine Greaser.
 */
export function verdict(k) {
  const drill = k.fireAt != null && k.bottle2At != null ? Math.max(0, k.bottle2At - k.fireAt) : null;
  const land = k.landing ? k.landing.score || 0 : 0;
  const vs = k.landing && Number.isFinite(k.landing.vs) ? Math.abs(k.landing.vs) : null;
  const greaser = vs != null && vs < GREASER_VS;
  const score = Math.round(Math.max(0, Math.min(100, 0.45 * land + (drill != null ? Math.max(0, 40 - drill) : 0) + (greaser ? 15 : 0))));
  let medal = 'bronze';
  if (drill != null && drill <= SILVER_DRILL_S && land >= 70) medal = 'silver';
  if (medal === 'silver' && drill <= GOLD_DRILL_S && land >= 85 && greaser) medal = 'gold';
  return {
    medal,
    score,
    breakdown: [
      { label: 'Fire drill', value: drill != null ? `${drill.toFixed(1)} s from the bell to bottle two (silver ≤ ${SILVER_DRILL_S} s, gold ≤ ${GOLD_DRILL_S} s)` : '—' },
      { label: 'Landing', value: `${land}/100 (silver 70, gold 85)` },
      { label: 'One-Engine Greaser', value: vs != null ? `${vs.toFixed(2)} m/s down (gold under ${GREASER_VS})` : '—' },
    ],
    note: medal === 'gold'
      ? 'Two bottles, one engine, and you could not feel the wheels go on. Mara is pretending she is not impressed.'
      : medal === 'silver'
        ? 'By the book. For gold: the drill inside 20 s and a touchdown under 1.5 m/s.'
        : 'Everyone walked away. Replay to work the checklist faster and land softer.',
  };
}

/* ====================================================================== */
/* the chapter                                                             */
/* ====================================================================== */

export const CHAPTER_6 = {
  id: 'ch06-mayday',
  beats: [CRUISE, ESCORT],
  objectives: [
    'Cruise for Ironhead, heading 090',
    'ENGINE FIRE: fire handle, bottle one, bottle two',
    'Fly it straight on one engine: trim it',
    'Declare MAYDAY and follow Guardian Lead to Ironhead',
    'Land on runway 09 — the emergency services are waiting',
  ],
  briefing: {
    line: 'West of Ironhead · 16:30 · building cumulus, gusts · Meridian 220, forty seats · about 7 minutes',
    bullets: [
      'The Colonel will see the evidence at Ironhead, today. Mara is in the jump seat; Priya and Cole are in the cabin.',
      'If anything goes wrong, the checklist is on the right and one button does the next item.',
      'A Meridian flies fine on one engine. Trim it, follow the escort, and land on runway 09.',
    ],
    route: [
      [PLACE.start.x, PLACE.start.z, 'air start'],
      [-14000, 300, 'the range'],
      [PLACE.join.x, PLACE.join.z, 'final'],
      [RUNWAY.touchdown.x || -1400, 0, 'runway 09'],
    ],
  },
  enterChapter(api) {
    K.api = api;
    K.diff = DIFF[api.difficulty] || DIFF.pilot;
    K.beat = null;
    K.t = 0;
    K.timeline = [];
    K.said = {};
    K.landing = null;
    K.fileFound = !!(api.data && api.data.flags.files.includes('f06'));
    K.trackT = 0;
    K.sceneOn = false;
    api.tracker(trackerItems(api), 'Chapter 6 · Mayday');
  },
  leaveChapter(api) {
    const sim = api.sim;
    disposeShapes();
    disposeEscorts();
    disposeTenders();
    disposePeople();
    if (K.tapBtn) K.tapBtn.style.display = 'none';
    if (sim && sim.aircraft) sim.aircraft.lost = null;
    try {
      if (sim && sim.warnings && sim.warnings.fire) sim.warnings.putOutFire({ smoke: 0 });
    } catch (e) {
      /* fine */
    }
    K.beat = null;
    K.sceneOn = false;
  },
  onBeatDone(api, i, result) {
    if (i === 1) K.landing = result.landing || K.landing;
  },
  finale(api) {
    return runwayScene(api);
  },
  medal() {
    return verdict(K);
  },
  onFail(api, f) {
    if (/crash|struck|hit the|came down|flew into/i.test(f.reason || '')) api.say('c6-fail-crash');
  },
  update(api, dt) {
    K.trackT += dt;
    if (K.trackT >= 0.25) {
      K.trackT = 0;
      api.tracker(trackerItems(api));
    }
    tickScene(api, dt);
  },
  /** SPACE works the checklist: the next item, one at a time. */
  key(api, code, down, e) {
    const sim = api.sim;
    if (!down || K.sceneOn) return false;
    const n = nextItem();
    if (!n) return false;
    if (!isKey(sim, 'storyPhoto', code) || playerClaimed(sim, code, 'storyPhoto')) return false;
    if (e && e.repeat) return true;
    doItem(sim);
    return true;
  },
  /** For the tests. */
  _state: K,
  _doItem: (sim) => doItem(sim),
};

function trackerItems(api) {
  const sim = api.sim;
  const r = sim.runner;
  const step = r && r.step ? r.step.id : null;
  const ac = sim.aircraft;
  const item = (text, state, extra = {}) => ({ text, state, ...extra });
  const tick = (b) => (b ? '✓' : '·');
  const drillNote = K.fire || K.fireOut ? `${tick(K.handle)} handle  ${tick(K.bottle1)} bottle 1  ${tick(K.bottle2)} bottle 2${K.fire && !K.handle ? `  · ${Math.max(0, Math.ceil(K.diff.fireLimit - (K.t - (K.fireAt ?? K.t))))} s` : ''}` : '';
  const inB = K.beat === 'escort';
  const toTd = ac ? (ac.pos.distanceTo(PLACE.touchdown) / 1000).toFixed(1) : '';
  return [
    item(CHAPTER_6.objectives[0], K.fire || K.fireOut || inB ? 'done' : 'active', !K.fire && !inB && ac ? { note: `${Math.round(ac.pos.y / FT / 100) * 100} ft · heading ${Math.round(ac.heading)}°` } : {}),
    item(CHAPTER_6.objectives[1], K.fireOut ? 'done' : K.fire ? 'active' : 'todo', drillNote ? { note: drillNote } : {}),
    item(CHAPTER_6.objectives[2], K.trimmed && (inB || K.levelT > 2.5) ? 'done' : K.fireOut ? 'active' : 'todo', K.fireOut && !inB ? { note: K.trimmed ? 'trimmed — wings level' : 'it pulls right: hold the wings level' } : {}),
    item(CHAPTER_6.objectives[3], step === 'final' || step === 'land' ? 'done' : inB ? 'active' : 'todo', inB && ac ? { note: `${formed() ? 'Guardian flight on your wing' : K.escorts.length ? 'Guardian flight joining' : 'MAYDAY declared'} · ${toTd} km` } : {}),
    item(CHAPTER_6.objectives[4], K.landing ? 'done' : step === 'final' || step === 'land' ? 'active' : 'todo', (step === 'final' || step === 'land') && ac ? { note: `runway 09 · ${toTd} km · ${Math.round((ac.ias || 0) * 1.944)} kt` } : {}),
  ];
}
