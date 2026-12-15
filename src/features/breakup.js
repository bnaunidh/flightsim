/**
 * CRASH PHYSICS — "we need awesome crash physeics btw", and then "add break
 * points to all plane models, so if you crash those parts break, depending
 * on how close they are to which part are crashed" (the owner, 2026-10-04).
 *
 * Every aircraft model now has break zones (src/game/breakup.js): the nose,
 * the centre and rear fuselage, the inner and outer wing each side, the fin,
 * each tailplane, each gear leg, each engine — and on a helicopter the main
 * rotor, the tail boom and the tail rotor. They are found on the DRAWN model,
 * triangle by triangle (src/game/breakup-mesh.js), so they fit every model
 * the game draws without touching one model builder.
 *
 * WHEN SOMETHING HITS, the zone nearest the contact takes the blow and the
 * others less the further away they are, over a reach that grows with the
 * closing energy (planBreak). So:
 *   a wing tip clipping the ground   snaps off that wing's outer zone
 *   a tail strike                    bends or breaks the fin and tailplanes
 *   a nose-first dive                crushes the nose; harder, the fuselage
 *                                    breaks into sections
 *   a belly / heavy landing          scrapes, and the gear legs fold
 *   a huge hit                       takes nearly everything
 * What comes off becomes a rigid body (src/game/breakup-body.js) that
 * tumbles, bounces, slides and scrapes — sparks on concrete, dust on grass, a
 * splash and then floating or sinking at sea — and comes to rest as a
 * wreck. What is left of the airframe goes on as before (the crash
 * choreography of ./crashes.js, or flying on) with the zone gone. Fuel and
 * engines burn and smoke where they lie, with the odd secondary pop
 * (./breakup/fx.js). The existing fireball and smoke column are untouched.
 *
 * THE BEAMNG BAR (v71; the owner, 2026-10-23: "need to be a lot better"):
 * the impact depends on speed, angle and WHERE it hits, and the airframe
 * itself is no longer left standing where the flight model stopped. planBreak
 * now reads the impact's kind (classifyImpact: a wingtip catch, a belly
 * slide, nose-in, a tail strike, the sea, a wall) and what is left of the
 * player's aeroplane after the break-up becomes a rigid body on its OWN
 * contact points (./breakup/airframe.js, startHull/stepHull): the surface
 * takes hold of the point that touched the way that kind of impact does, so
 * a caught wing tip throws it into a yaw and a roll over the tip, a belly
 * slides on under friction, sparks flying, until it stops, nose-in it
 * pitches over, and flat and fast into the sea it SKIPS before it goes in and
 * the slow sink takes it where it stops. (The pack's aeroplanes keep their
 * own crash body, and are given the same catch.) The pieces let go in the
 * plan's ORDER — the touched zone at once, the rest as the blow runs through
 * the airframe — riding on it until their moment; a zone the blow nearly
 * tore off HANGS by what is left of its spar or pylon (hingeFor/hangPose)
 * and tears away at its time or at the next hard bounce. Fuel burns where a
 * tank split, on the airframe as well as on the pieces. Every kick, spin
 * and drift comes from the recording's SEED (sim.crashSeed pins it), so the
 * same crash is the same crash — tests/features/crash-physics.mjs holds two
 * of them equal to the last digit. The wreck's smoke and firelight follow
 * the sliding airframe (wreck.js follow), live and in the replay.
 *
 * SURVIVABLE DAMAGE. With the damage model on (Settings: "Damage instead of
 * crashes"), a knock that does not end the flight can still take a piece:
 * an outer wing, the fin, a tailplane, an engine. The flight model reads what
 * is gone through ../aircraft/damage-handling.js — the ONE place damage turns
 * into handling — so losing an outer wing rolls you towards it, losing the
 * fin makes the yaw wander, losing an engine costs thrust and swings the
 * nose. Nothing gone, nothing changes: an undamaged flight is bit-for-bit
 * the same flight.
 *
 * EVERYWHERE: your own aeroplane, the helicopter (the rotor breaks up into
 * its blades), and the other aircraft you hit in the sky (./sky.js tells us,
 * and they come apart where they were struck while their owners bring them
 * down).
 *
 * THE FEEL: a hard camera kick, a short slow-motion beat (Settings → Flying,
 * on by default; never during a mayday or on foot), and an INSTANT REPLAY —
 * one key (` by default, in the key registry under View) or the button on
 * the crash screen — that plays the last seconds again from just before the
 * hit, slower, with the camera orbiting the wreck. Everything in it is keyed
 * to replay time: the pieces, the fire, the smoke, the scorch and the debris
 * appear at the moment they did and not before, scrubbing forwards or back
 * (see "The instant replay" below), with a bar to pause, step and drag.
 *
 * SCHOOL-SAFE: nobody is ever hurt. The cockpit is in the centre zone, which
 * never comes away; crews of aircraft you hit come down under parachutes
 * (sky.js). T-Pose Harrison is a man, so his zones are soft: nothing of him
 * ever comes off or bends.
 *
 * PERFORMANCE: pieces are pooled with a cap (10 on Low, 16 Medium, 24 High,
 * 32 Ultra; the oldest at rest is cleared first), effects are pooled, an
 * asleep piece costs nothing, and with nothing broken the per-frame cost is
 * one early return.
 */

import * as THREE from '../vendor/three.module.js';
import { registerExtension, extLayer, extStatus, extKeyContext } from '../game/extensions.js';
import { isKey, keyName } from '../flight/input.js';
import { heightAt, platformAt, isPaved, obstacleAt, iceAt, flatSurfaceAt, PALETTE, swellAt } from '../world/terrain.js';
import { SPEC, EVENTS } from '../aircraft/physics.js';
import { AIRCRAFT, getAircraft } from '../aircraft/types.js';
import { ZONES, CORE, frameFor, refineFrame, layoutFor, planBreak, lostFrom, rng } from '../game/breakup.js';
import { surveyModel, classifyModel, classifyModelSteps, breakZones, deformZones, restoreModel, disposePiece, isBroken, bakeWhole } from '../game/breakup-mesh.js';
import { makeBody, stepBody, catchPoint } from '../game/breakup-body.js';
import { hullOf, hingeFor, hangPose, attachedPose, JOLT_TEARS, SINK_HANDOFF } from './breakup/airframe.js';
import { SLIDE, slideKind } from './breakup/slide.js';
import { CrashView, SlideLens, VIEW } from './breakup/crash-view.js';
import { COMIC } from '../render/comic.js';
import { BreakupFx } from './breakup/fx.js';
import { onBodyHit, BODY } from './sky.js';
import { renderedHeight } from './explosions.js';
import { createUniformPerson, uniformFor } from './uniforms.js';
import { CRASH_SECONDS, dimsFrom } from './crashes/motion.js';
import { syncAircraftModel } from '../aircraft/model-adapter.js';
import { FLASH, FlashGate } from '../render/flash-safety.js';
import { warmImpactShaders } from '../fleet/aircraft-impact.js';
import { warmHiddenParts } from '../fleet/aircraft-realism.js';
import { SNOW_COVER, SNOW_BEACH } from '../render/surfaces.js';

/** Pieces in the world at once, by quality. */
export const PIECE_CAP = { low: 10, medium: 16, high: 24, ultra: 32 };
/**
 * How fast a piece may turn over. A tumbling piece's ends really move at a
 * couple of tens of metres a second, so a big one turns slowly and a small
 * one fast: TIP_SPEED over its half-size, between MIN and 30 rad/s (a flat
 * 30 had an airliner's fuselage section rolling over five times a second).
 * And a piece turning over is a flasher of its own — its lit and its shaded
 * sides swap over twice a turn — so with Reduce flashing on (the default)
 * nothing turns faster than REDUCED: under one turn a second.
 */
export const SPIN = { TIP_SPEED: 18, REDUCED: 5, MIN: 1.5 };
export function spinCap(size, reduce = FLASH.reduce) {
  const r = 0.5 * (size && size.isVector3 ? size.length() : Number(size) || 1);
  const own = clamp(SPIN.TIP_SPEED / Math.max(0.3, r), SPIN.MIN, 30);
  return reduce ? Math.min(own, SPIN.REDUCED) : own;
}

/** The slow-motion beat: this fraction of real time, for this long (real seconds), then back over EASE. */
export const SLOWMO = { scale: 0.3, hold: 0.55, ease: 0.3 };
/**
 * The replay: how far before the hit it starts, how long it records after,
 * how fast it plays — and, with Reduce flashing on, how much further back its
 * camera orbits. Measured (tests/flicker-probe.js), the A320's replay after a
 * cartwheel put 19-30% of WCAG's 10-degree field flashing — the pieces
 * tumbling past a close camera again, over the standard's 25%; half as far
 * back again, 6-19% (nose-first, 6-13%) on its own — but 18-27% where the
 * self-test crashes it, over the line one run in five (the v63 repair). Twice
 * as far back: 11-12% there. The crash cam stands back too (crashes.js
 * CRASH_CAM_BACK_REDUCED), less far: it holds 14-16% there. `speed` is the
 * default pace, x real time (the player offers 0.25x-2x).
 */
export const REPLAY = { pre: 1.5, post: 6.5, speed: 0.5, hz: 30, backReduced: 2 };

const S = {
  sim: null,
  group: null,
  fx: null,
  quality: 'high',
  pieces: [],
  models: new Set(),
  listenedOn: null,
  slow: { left: 0, ease: 0 },
  pre: [],
  preAcc: 0,
  rec: null,
  replay: null,
  lastDebrief: null,
  warned: false,
  clock: 0,
  /** The player's aeroplane going down slowly in the sea (startSink). */
  sink: null,
  /**
   * THE AIRFRAME AS A BODY after the crash (stepHull): what is left of the
   * player's aeroplane sliding, cartwheeling or nosing over on its own
   * contact points (./breakup/airframe.js hullOf) — the pack's aeroplanes
   * have a body of their own and keep it. null when nothing is sliding.
   */
  hull: null,
  /** Seed of the crash being recorded (every kick and spin in it comes from it, so the same crash is the same crash). */
  seed: 0,
  /** Seconds since the hit (game time): what the pieces' moments are counted in, so two identical crashes release alike. */
  crashT: 0,
  /** The crash card waiting while there is a wreck to watch (./breakup/crash-view.js). */
  view: null,
  /** The marks the wreck leaves as it slides (./breakup/scars.js, loaded at the first crash on land). */
  scars: null,
  /** Life rafts, each with somebody in it, bobbing where an aeroplane went in. */
  rafts: [],
  /** Aircraft hit in the sky, watched until they are down: { body, model, sink } */
  npcs: [],
  swamped: false,
  /** The last few plans, newest last (stats.lastPlan is the newest). */
  plans: [],
  /**
   * THE ZONE CACHE: the player's aeroplane surveyed and classified AHEAD of
   * the crash, a few milliseconds a frame while you fly (stepZoneCache), so
   * the crash frame only plans and splits. `asg` is the finished survey for
   * `model` in the state `key` names (gear, flaps); `job` the one being built.
   */
  zc: { model: null, key: '', asg: null, job: null, ms: 0, frames: 0, worst: 0, hits: 0, misses: 0, builds: 0 },
  /** The renderer whose shaders have been warmed for the crash (warmShaders), and whether a warm is due. */
  warmed: null,
  warmPending: false,
  /** Dents waiting for the frame after the break (flushDents). */
  dents: [],
  /** When this flight fetches the crash's lazy parts (stepCrashPrep): Infinity once it has. */
  prepAt: 0,
  /** When the lights are next counted, and what they came to (stepCrashPrep). */
  lightsAt: 0,
  lit: 0,
  stats: { breaks: 0, pieces: 0, peak: 0, ms: 0, msMax: 0, idleFrames: 0, lastPlan: null, lastMs: 0, survivable: 0, npc: 0, slowmo: 0, replays: 0, sinks: 0, wrecksSunk: 0, wrecksLanded: 0, rafts: 0, culled: 0 },
};

/** Milliseconds a frame the background survey may take. */
export const ZONE_CACHE = { budgetMs: 3, settle: 0.02 };

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function live() {
  try {
    const me = extStatus().find((e) => e.id === 'breakup');
    return !me || me.live;
  } catch (e) {
    return true;
  }
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/* ------------------------------------------------------------------ *
 * The world the pieces land on
 * ------------------------------------------------------------------ */

function drawnHeight(x, z) {
  try {
    const h = renderedHeight(x, z, S.quality);
    if (Number.isFinite(h)) return h;
  } catch (e) {
    /* fall through */
  }
  return heightAt(x, z);
}

/** The surface under a point: { y, nx, ny, nz, kind } — 'water', 'deck', 'paved' or 'ground'. */
function surface(x, z, out) {
  out.mu = null;
  out.plough = 0;
  out.slide = null;
  const deck = platformAt(x, z);
  if (deck) {
    out.y = deck.y;
    out.nx = 0;
    out.ny = 1;
    out.nz = 0;
    out.kind = 'deck';
    return out;
  }
  const sea = heightAt(x, z);
  if (sea < 0) {
    out.y = 0;
    out.nx = 0;
    out.ny = 1;
    out.nz = 0;
    out.kind = 'water';
    out.floor = sea;
    return out;
  }
  const h = drawnHeight(x, z);
  const e = 1.5;
  const hx = drawnHeight(x + e, z) - h;
  const hz = drawnHeight(x, z + e) - h;
  const l = Math.hypot(hx, e, hz) || 1;
  out.y = h;
  out.nx = -hx / l;
  out.ny = e / l;
  out.nz = -hz / l;
  out.kind = isPaved(x, z) ? 'paved' : 'ground';
  return out;
}

const ENV = {
  surface,
  obstacle: (x, y, z) => obstacleAt(x, y, z),
  onScrape(b, x, y, z, speed, kind) {
    if (!S.fx || b.piece?.far) return;
    if (kind === 'paved' || kind === 'deck') S.fx.sparks(x, y, z, speed, 4, b.vel);
    else if (Math.random() < 0.6) S.fx.dust(x, y, z, Math.min(2, 0.5 + b.radius * 0.3), 2);
  },
  onImpact(b, x, y, z, speed, kind) {
    if (!S.fx || b.piece?.far) return;
    if (kind === 'paved' || kind === 'deck') S.fx.sparks(x, y, z, speed, Math.min(12, 3 + Math.round(speed * 0.5)));
    S.fx.dust(x, y, z, Math.min(3, 0.6 + b.radius * 0.4), kind === 'paved' ? 2 : 5, kind === 'paved' ? [0.45, 0.44, 0.42] : null);
  },
  onSplash(b, x, z, speed) {
    if (S.fx && !b.piece?.far) S.fx.splash(x, z, speed, Math.min(3, 0.6 + b.radius * 0.35));
  },
  onBubble(b, x, z) {
    if (!S.fx || b.piece?.far) return;
    // Under a lens down at the water these are not bubbles, they are blobs on the glass.
    const cam = S.sim && S.sim.camera;
    if (cam && S.view && Math.hypot(cam.position.x - x, cam.position.y, cam.position.z - z) < 30) return;
    S.fx.bubbles(x, z, 2, Math.min(3, b.radius * 0.6));
    if (Math.random() < 0.12) S.fx.foam(x, z, Math.min(2.5, 0.5 + b.radius * 0.3));
  },
};

/** What the ground is, for a sliding airframe (./breakup/slide.js): sand, snow and the rest come from what the map draws. */
const SLIDE_PROBE = {
  deck: (x, z) => !!platformAt(x, z),
  ice: iceAt,
  made: flatSurfaceAt,
  paved: isPaved,
  h: heightAt,
  rocky: (x, z) => {
    const h = heightAt(x, z);
    return Math.hypot(heightAt(x + 4, z) - h, heightAt(x, z + 4) - h) > 2.4;
  },
  snowLine: Infinity,
  snowCover: 0,
};

/** The surface under the airframe, with what grips it. Only its centre: the corners only ask how high the ground is. */
function hullSurface(x, z, out) {
  surface(x, z, out);
  SLIDE_PROBE.snowLine = PALETTE && PALETTE.snow ? PALETTE.snow[0] : Infinity;
  // (The holidays' snow is a dusting on a ploughed field: a wreck slides on what is under it, as on any other day.)
  SLIDE_PROBE.snowCover = SNOW_BEACH.value ? 0 : SNOW_COVER.value;
  const kind = slideKind(x, z, SLIDE_PROBE);
  const t = SLIDE[kind] || SLIDE.grass;
  out.slide = kind;
  out.mu = t.mu;
  out.plough = t.plough;
  return out;
}

/** The same world for the airframe itself: what it slides on says what flies up, and every bounce is felt. */
const ENV_HULL = {
  surface: hullSurface,
  corner: surface,
  obstacle: ENV.obstacle,
  onScrape(b, x, y, z, speed, kind, slide) {
    if (!S.fx) return;
    const t = SLIDE[slide] || (kind === 'paved' || kind === 'deck' ? SLIDE.concrete : SLIDE.grass);
    // A shallow bed, under the water: what comes up is a cloud of silt, and the spray it throws.
    if (slide === 'water') {
      S.fx.splash(x, z, Math.min(10, speed * 0.3), Math.min(3, 1 + b.radius * 0.08));
      return;
    }
    // On concrete sparks and nothing else, as many as there ever were: more flickered over the flash line (measured, 2026-11-05).
    if (t.sparks > 0 && (t.sparks >= 1 || Math.random() < t.sparks)) S.fx.sparks(x, y, z, speed, Math.min(10, 4 + Math.round(speed * 0.1)), b.vel);
    if (t.sparks < 1) S.fx.dust(x, y, z, Math.min(3.4, (0.8 + b.radius * 0.1) * t.dustSize), t.sparks ? 1 : 3, t.dust);
  },
  onImpact(b, x, y, z, speed, kind) {
    if (S.fx) {
      if (kind === 'paved' || kind === 'deck') S.fx.sparks(x, y, z, speed, Math.min(16, 4 + Math.round(speed * 0.6)));
      S.fx.dust(x, y, z, Math.min(4, 1 + b.radius * 0.12), kind === 'paved' ? 3 : 6, kind === 'paved' ? [0.45, 0.44, 0.42] : null);
    }
    const sim = S.sim;
    if (sim && sim.rig && typeof sim.rig.kick === 'function' && !S.replay) sim.rig.kick(clamp(speed / 14, 0.15, 1));
  },
  onSplash(b, x, z, speed) {
    if (S.fx) S.fx.splash(x, z, speed, Math.min(4, 1 + b.radius * 0.1));
  },
  onBubble: ENV.onBubble,
};

/* ------------------------------------------------------------------ *
 * Breaking a model
 * ------------------------------------------------------------------ */

/** Which type a model is, as best we can tell. */
function typeOf(model, typeId) {
  const id = typeId || (model && model.userData && (model.userData.aircraftId || model.userData.civil));
  return (id && AIRCRAFT.find((t) => t.id === id)) || null;
}

/** The survey's first half: the model walked, its frame and layout worked out. */
function zonesBegin(sim, model, type) {
  const skip = new Set();
  if (sim && sim.cockpit) skip.add(sim.cockpit);
  // The heat-seekers on their pylons (src/features/heatseek.js) are hung on the model but are not airframe.
  if (sim && sim.weaponsRig) skip.add(sim.weaponsRig);
  // A real skin is not the airframe (real-models.js).
  if (model && model.userData && model.userData.realSkin) skip.add(model.userData.realSkin);
  const survey = surveyModel(model, { skip });
  const config = model.userData && model.userData.fleetBridge ? model.userData.config : null;
  const t = type || typeOf(model) || getAircraft();
  const frame = refineFrame(frameFor(t, config), survey);
  const layout = layoutFor(frame);
  return { survey, layout };
}

/** The zones of this model, as drawn now. */
function zonesOf(sim, model, type) {
  const { survey, layout } = zonesBegin(sim, model, type);
  return classifyModel(survey, layout);
}

/* ------------------------------------------------------------------ *
 * The zone cache
 * ------------------------------------------------------------------ */

/**
 * What the cached survey depends on besides the model: the gear and the flaps,
 * whose meshes are baked where they were when surveyed. A leg surveyed up
 * and broken off down would come away folded into the wing.
 */
function zoneKey(sim) {
  const ac = sim && sim.aircraft;
  const gear = ac && ac.gearPos != null ? ac.gearPos : 1;
  const flaps = (ac && ac.flaps) || 0;
  return `${Math.round(gear)}|${Math.round(flaps * 2)}`;
}

/** Is the aeroplane between states (gear travelling), so a survey now would be wrong soon? */
function zoneKeyUnsettled(sim) {
  const ac = sim && sim.aircraft;
  if (!ac || ac.gearPos == null) return false;
  return Math.abs(ac.gearPos - Math.round(ac.gearPos)) > ZONE_CACHE.settle;
}

/** The cut geometries a survey made that no mesh took: let them go. */
function dropZones(asg) {
  if (!asg) return;
  for (const it of asg.items) {
    const g = it.geo;
    if (g && g !== it.e.geometry && g.userData && g.userData.breakupCut) {
      try {
        g.dispose();
      } catch (e) {
        /* never uploaded */
      }
    }
  }
}

function clearZoneCache() {
  const zc = S.zc;
  dropZones(zc.asg);
  zc.asg = null;
  zc.job = null;
  zc.key = '';
  zc.model = null;
}

/**
 * A few milliseconds of the survey, every frame the player's aeroplane is
 * whole: the cache is built within a second or two of a spawn, and again when
 * the gear or the flaps settle somewhere new. Nothing here on a frame when
 * the cache is current.
 */
function stepZoneCache(sim) {
  const zc = S.zc;
  const model = sim && sim.model;
  const ac = sim && sim.aircraft;
  if (!model || !ac || ac.crashed || sim.mode === 'drive' || S.replay || isBroken(model)) return;
  if (zc.model !== model) {
    clearZoneCache();
    zc.model = model;
  }
  const key = zoneKey(sim);
  if (!zc.job) {
    if (zc.asg && zc.key === key) return;
    if (zoneKeyUnsettled(sim)) return;
    const t0 = now();
    try {
      const { survey, layout } = zonesBegin(sim, model, sim.aircraftType);
      zc.job = { key, steps: classifyModelSteps(survey, layout), ms: 0, frames: 0, worst: 0 };
    } catch (e) {
      zc.job = null;
      return;
    }
    const took = now() - t0;
    zc.job.ms += took;
    zc.job.worst = Math.max(zc.job.worst, took);
    zc.job.frames++;
    return;
  }
  const job = zc.job;
  const t0 = now();
  let r;
  try {
    do {
      r = job.steps.next();
    } while (!r.done && now() - t0 < ZONE_CACHE.budgetMs);
  } catch (e) {
    zc.job = null;
    return;
  }
  const took = now() - t0;
  job.ms += took;
  // The dearest frame of the build (a single big mesh can run past the budget; the tests watch it).
  job.worst = Math.max(job.worst, took);
  job.frames++;
  if (!r.done) return;
  dropZones(zc.asg);
  zc.asg = r.value;
  zc.key = job.key;
  zc.job = null;
  zc.ms = job.ms;
  zc.frames = job.frames;
  zc.worst = job.worst;
  zc.builds++;
}

/** The cached survey for this model if it is current, taken (it is about to be consumed by a break). */
function takeCachedZones(sim, model) {
  const zc = S.zc;
  if (!zc.asg || zc.model !== model || isBroken(model)) return null;
  if (sim && sim.model === model && zc.key !== zoneKey(sim)) return null;
  const asg = zc.asg;
  zc.asg = null;
  zc.key = '';
  return asg;
}

/**
 * Compile the crash's own shaders now, not on the frame of the crash: the
 * break-up's two particle materials and the wreck's. Everything else the
 * crash draws is a material the world already uses (and the model pack's
 * impact dust and scuffs, warmImpactShaders), and the lights are the
 * same before and after (wreck.js keeps its firelight in the scene for that
 * reason), so no other program is new on that frame.
 */
function warmShaders(sim) {
  S.warmPending = false;
  const r = sim && sim.renderer;
  if (!r || !sim.camera || !sim.scene || typeof r.compile !== 'function') return false;
  try {
    if (S.fx && typeof S.fx.warm === 'function') S.fx.warm(r, sim.camera, sim.scene);
    warmLazy(sim);
    if (sim.wreck && typeof sim.wreck.warm === 'function') sim.wreck.warm(r, sim.camera, sim.scene);
    // The model pack's own impact dust and contact scuffs (fleet/aircraft-impact.js), drawn on the first touch.
    warmImpactShaders(r, sim.camera, sim.scene);
    // The aeroplane's parts that are hidden at rest (spoilers, doors, sleeves: fleet/aircraft-realism.js), which the flight itself never drew.
    if (sim.model) warmHiddenParts(r, sim.model, sim.camera, sim.scene);
    S.warmed = r;
    S.stats.warms = (S.stats.warms || 0) + 1;
    return true;
  } catch (e) {
    /* a renderer that cannot precompile compiles on first use instead */
    return false;
  }
}

/** The dents of the last break, due on the frame after it (breakModel). */
function flushDents() {
  if (!S.dents.length) return;
  const due = S.dents;
  S.dents = [];
  for (const dent of due) {
    try {
      dent();
    } catch (e) {
      /* a dent is only looks */
    }
  }
}

/** The crash's two lazy parts, if they are here: the wall of spray and the marks a slide leaves. */
function warmLazy(sim) {
  const r = sim && sim.renderer;
  if (!r || !sim.camera || !sim.scene || typeof r.compile !== 'function') return;
  for (const part of [S.fx && S.fx.sea, S.scars]) {
    if (!part) continue;
    try {
      part.warm(r, sim.camera, sim.scene);
    } catch (e) {
      /* it compiles on its first draw instead */
    }
  }
}

/**
 * THE CRASH'S LAZY PARTS, ahead of the crash. Fetched at the crash, they
 * reached the screen a second or two later and linked their programs there,
 * which is the hitch you see just after the hit: 284-322 ms on a Mac,
 * more on an iPad. Fetched a few seconds into a flight instead, once the
 * spawn's own work is over, and compiled where nothing is waiting on them. A
 * crash sooner than that fetches them as it always did.
 */
export const CRASH_PREP = { afterMs: 4000, lightsMs: 2000 };

function stepCrashPrep(sim) {
  const ac = sim.aircraft;
  if (!ac || ac.crashed || S.zc.job || !S.fx) return;
  const t = now();
  if (!S.prepAt) S.prepAt = t + CRASH_PREP.afterMs;
  if (t < S.prepAt) return;
  if (S.prepAt !== Infinity) {
    S.prepAt = Infinity;
    loadSea();
    loadScars();
    loadBuilding();
  }
  // A program is keyed on how many lights are lit, and that moves as you fly (the lamps of a town, your own landing
  // light). What is only drawn in a crash has no draw to catch that, so it is looked at here, every couple of seconds.
  if (t < S.lightsAt) return;
  S.lightsAt = t + CRASH_PREP.lightsMs;
  const lit = litLights(sim.scene);
  if (S.lit && lit !== S.lit) S.warmPending = true;
  S.lit = lit;
}

/** The numbers a program's key takes from the lights in view, as one number. */
function litLights(scene) {
  let n = 0;
  scene.traverseVisible((o) => {
    if (o.isLight) n += (o.isPointLight ? 1 : o.isDirectionalLight ? 100 : o.isSpotLight ? 1e4 : 1e6) * (o.castShadow ? 10 : 1);
  });
  return n;
}

/** Body-metre point of a world point on this model. */
function toBody(model, world, out) {
  model.updateMatrixWorld(true);
  const s = model.getWorldScale(_s).x || 1;
  return out.copy(world).applyMatrix4(_m.copy(model.matrixWorld).invert()).multiplyScalar(s);
}

function modelPose(model, pos, quat) {
  model.updateMatrixWorld(true);
  model.matrixWorld.decompose(pos, quat, _s);
}

/**
 * Put the player's model where the aeroplane IS, before reading a contact
 * point off it. The game moves the model to the aeroplane once a frame, after
 * the flight model has run — and a crash or a knock is emitted from inside
 * the flight model, so at that instant the model is still where the aeroplane
 * was a frame ago: 1.2 m behind at 70 m/s, 3 m at a fighter's 200, and
 * anywhere at all after a teleport (a staged crash, a reset). A wing tip's
 * strike point read against a model a frame behind lands in the nose. The
 * fleet pack's own crash, once begun, poses its model itself.
 */
function poseLikeAircraft(model, ac) {
  if (!model || !ac || !ac.pos || !ac.quat) return;
  try {
    syncAircraftModel(model, ac);
  } catch (e) {
    model.position.copy(ac.pos);
    model.quaternion.copy(ac.quat);
  }
  if (!model.matrixAutoUpdate) model.updateMatrix();
  model.updateMatrixWorld(true);
}

/**
 * Break `model` at `hit` and set the pieces loose.
 *
 *   hit.world     contact point, world
 *   hit.normal    the surface's normal there, world (out of the surface)
 *   hit.velocity  the touching point's velocity relative to the surface, world
 *   hit.energy    J/kg, instead of the velocity's
 *   hit.bodyVel   the aircraft's own velocity (what the pieces carry)
 *   hit.omega     its angular velocity, world
 *   hit.gearDown, hit.survivable
 *   hit.owner     'player' | 'npc'
 *
 * Returns { plan, pieces, asg } or null.
 */
export function breakModel(sim, model, type, hit) {
  if (!model || !model.isObject3D) return null;
  flushDents();
  const t0 = now();
  const cached = takeCachedZones(sim, model);
  if (cached) S.zc.hits++;
  else S.zc.misses++;
  const asg = cached || zonesOf(sim, model, type);
  const layout = asg.layout;
  model.updateMatrixWorld(true);
  _q.copy(model.getWorldQuaternion(new THREE.Quaternion()));
  _qi.copy(_q).invert();
  const toLocal = (v) => v.clone().applyQuaternion(_qi).toArray();
  const pLocal = toBody(model, hit.world, new THREE.Vector3()).toArray();
  const plan = planBreak(layout, {
    point: pLocal,
    normal: toLocal(hit.normal || _v.set(0, 1, 0)),
    velocity: hit.velocity ? toLocal(hit.velocity) : [0, 0, 0],
    energy: hit.energy,
    survivable: !!hit.survivable,
    gearDown: hit.gearDown == null ? 1 : hit.gearDown,
    surface: hit.surface,
    midair: !!hit.midair,
    zones: hit.zones,
    zone: hit.zone,
    tear: !!hit.tear,
  }, asg.boxes);
  // Every number a crash draws comes from its seed: the same crash twice is the same crash (the replay's).
  const rand = rng(hit.seed != null ? hit.seed : S.seed || ((S.clock * 1000) | 0));
  // Low quality: fewer, bigger pieces — a tip that broke off on its own stays on its wing.
  let pieces = plan.pieces;
  let delays = plan.delays;
  if (S.quality === 'low') {
    const merged = mergeForLow(layout, pieces);
    delays = merged.map((p) => plan.delays[plan.pieces.findIndex((q) => q[0] === p[0])] || 0);
    pieces = merged;
  }
  // What tears off and what hangs on by a thread are cut from the model alike; the hanging ones stay with it a while.
  const hangs = layout.soft || hit.survivable ? [] : plan.hangs;
  const made = layout.soft ? [] : breakZones(asg, [...pieces, ...hangs.map((h) => h.zones)], { rotorBlades: S.quality === 'low' ? 2 : 4 });
  // The dents the next frame: the crash frame already has the cuts to carry, and a dent a frame late is not seen in the hit.
  if (!layout.soft) {
    const contact = { point: pLocal, normal: toLocal(hit.normal || _v.set(0, 1, 0)) };
    S.dents.push(() => deformZones(asg, plan.actions, contact));
  }
  watchModel(model);
  // Out into the world.
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  modelPose(model, pos, quat);
  const centre = pos.clone();
  const mass = Math.max(200, (SPEC && SPEC.mass) || 1100);
  const totalTris = Object.values(asg.counts).reduce((a, b) => a + b, 0) || 1;
  const bodyVel = hit.bodyVel || new THREE.Vector3();
  const omega = hit.omega || new THREE.Vector3();
  const out = [];
  // The first burning piece always catches again a moment later; the rest may.
  let popped = false;
  let shareGone = 0;
  for (const p of made) {
    const world = p.com.clone().applyQuaternion(quat).add(pos);
    p.group.position.copy(world);
    p.group.quaternion.copy(quat);
    p.group.matrixAutoUpdate = true;
    const e = Math.max(...p.zones.map((z) => (plan.actions.find((a) => a.zone === z) || { e: 0 }).e), 0);
    // Which of the plan's pieces this is: a torn-off one (with its moment), or a hanging one.
    const key = p.zones[0];
    const hang = hangs.find((h) => h.zone === key) || null;
    const pi = pieces.findIndex((q) => q[0] === key);
    const delay = hang ? hang.delay : pi >= 0 ? delays[pi] || 0 : 0;
    // What it was doing, plus a shove out from the airframe and off the ground.
    const arm = world.clone().sub(centre);
    const v = bodyVel.clone().multiplyScalar(0.78).add(_v.copy(omega).cross(arm));
    const out2 = arm.clone().setY(0);
    if (out2.lengthSq() > 1e-6) out2.normalize();
    const kick = 1.5 + Math.sqrt(e) * 0.45;
    v.addScaledVector(out2, kick);
    if (hit.normal) v.addScaledVector(hit.normal, 1 + Math.sqrt(e) * 0.35);
    v.add(_v.set(rand() - 0.5, rand() * 0.6, rand() - 0.5).multiplyScalar(kick));
    const spin = omega.clone().add(_v.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(2 + Math.sqrt(e) * 0.5));
    if (p.rotorBlade) {
      // A blade leaves along its own line of flight, turning end over end.
      const tang = _w.set(-arm.z, 0, arm.x);
      if (tang.lengthSq() > 1e-6) v.addScaledVector(tang.normalize(), 12);
      spin.y += 14;
    }
    const share = clamp(p.tris / totalTris, 0.03, 0.45);
    shareGone += share;
    // At sea: a tip, a tailplane, a blade, a leg is light enough to float and
    // drift; anything with an engine or a section of fuselage in it floats on
    // its air for a while and then goes down slowly, heavy end first.
    const light = !p.engine && p.zones.every((z) => /Outer|tailplane|^fin$|rotor|tailRotor|^gear/.test(z)) && p.size.length() < layout.frame.L * 0.6;
    const body = makeBody({
      position: world,
      quaternion: quat,
      velocity: v,
      omega: spin,
      mass: mass * share * (p.engine ? 1.8 : 1),
      size: p.size,
      float: light ? 1.7 : 1.3,
      light,
      heavy: p.zones.includes('nose') || p.engine ? -1 : p.zones.includes('rear') ? 1 : 0,
      maxSpin: spinCap(p.size),
      rand,
    });
    const piece = { group: p.group, body, zones: p.zones, owner: hit.owner || 'player', born: S.clock, far: false, engine: p.engine, fuel: p.fuel, rotorBlade: p.rotorBlade, model, attach: null };
    body.piece = piece;
    /*
     * Not yet: a piece whose moment is after the hit rides on the airframe
     * until then (its pose from the airframe's, ./breakup/airframe.js
     * attachedPose), and a hanging one swings on its seam (hangPose) until
     * it tears — at its time, or at the next hard jolt the airframe takes.
     * The kick it was given is kept for the moment it lets go.
     */
    if ((delay > 0 || hang) && !p.rotorBlade) {
      piece.attach = {
        local: new THREE.Matrix4().makeTranslation(p.com.x, p.com.y, p.com.z),
        com: p.com.clone(),
        release: S.crashT + delay + (hang ? hang.t : 0),
        hangFrom: hang ? S.crashT + delay : null,
        hinge: hang ? hingeFor(layout.frame, hang.zone, p.com, rand) : null,
        kick: v.clone().sub(bodyVel),
        spin: spin.clone().sub(omega),
        hang: !!hang,
      };
    }
    addPiece(piece);
    out.push(piece);
    // Fire where the fuel and the engines are, and something catching later.
    if (S.fx && (p.engine || p.fuel) && !p.rotorBlade && (hit.surface !== 'water' || COMIC.on)) {
      const size = clamp(0.5 + p.size.length() * 0.12, 0.6, 3.2);
      S.fx.fire((o) => (piece.gone || piece.body.sunk || (piece.body.wet && !COMIC.on) ? false : (o.copy(piece.group.position), (o.y += 0.2), true)), 10 + rand() * 10, size);
      if (!popped || rand() < 0.8) {
        popped = true;
        S.fx.later(0.7 + rand() * 2.6, (o) => (piece.gone ? false : (o.copy(piece.group.position), true)), size * 0.9, () => {
          if (sim && sim.rig && typeof sim.rig.kick === 'function' && piece.owner === 'player') sim.rig.kick(0.3);
        });
      }
    }
  }
  // The airframe burns where a wing came off it, and where a tank split that stayed on it (plan.fuel).
  if (S.fx && !layout.soft) {
    const f = layout.frame;
    const s = model.getWorldScale(_s).x || 1;
    const burnAt = (local, life, size) => {
      local.multiplyScalar(1 / s);
      S.fx.fire((o) => (model.parent && !(S.sink && S.sink.model === model && !COMIC.on) ? (o.copy(local).applyMatrix4(model.matrixWorld), true) : false), life, size);
    };
    const gone = new Set(made.flatMap((p) => p.zones));
    for (const p of made) {
      const inner = p.zones.find((z) => z === 'wingInnerL' || z === 'wingInnerR');
      if (!inner || !f.wing) continue;
      const side = ZONES[inner].side;
      burnAt(new THREE.Vector3(side * f.wing.rootX, f.wing.y, (f.wing.rootLE + f.wing.rootTE) / 2), 14, clamp(f.L * 0.05, 0.8, 2.6));
    }
    for (const z of plan.fuel || []) {
      const b = asg.boxes[z];
      if (gone.has(z) || !b) continue;
      burnAt(new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2), 12, clamp(f.L * 0.04, 0.6, 2.2));
    }
  }
  // The fleet's own crash body is made of what is still on: tell it.
  if (model.userData && typeof model.userData.refreshStrikeGeometry === 'function' && made.length) {
    try {
      model.userData.refreshStrikeGeometry();
    } catch (e) {
      /* its body rebuilds on its own next contact */
    }
  }
  const ms = now() - t0;
  S.stats.breaks++;
  S.stats.lastMs = ms;
  S.stats.lastPlan = {
    owner: hit.owner || 'player',
    type: type ? type.id : typeOf(model)?.id || null,
    energy: Math.round(plan.energy * 10) / 10,
    hitZone: plan.hitZone,
    mode: plan.mode ? plan.mode.mode : null,
    pieces: pieces.map((p) => p.join('+')),
    delays: delays.map((d) => Math.round(d * 100) / 100),
    hangs: hangs.map((h) => `${h.zones.join('+')}~${Math.round(h.t * 100) / 100}`),
    actions: plan.actions.map((a) => `${a.zone}:${a.action}`),
    ms: Math.round(ms * 10) / 10,
    cached: !!cached,
  };
  // The last few, for the tests and the console (a mid-air breaks two at once).
  S.plans.push(S.stats.lastPlan);
  if (S.plans.length > 6) S.plans.shift();
  return { plan, pieces: out, asg, shareGone, mass };
}

function mergeForLow(layout, pieces) {
  // A piece whose parent is also coming off joins its parent's piece.
  const owner = new Map();
  for (const p of pieces) owner.set(p[0], p);
  const out = [];
  for (const p of pieces) {
    let par = layout.parent[p[0]];
    let host = null;
    while (par && par !== CORE) {
      if (owner.has(par)) host = owner.get(par);
      par = layout.parent[par];
    }
    if (host && !(p.length === 1 && p[0] === 'rotor')) host.push(...p);
    else out.push(p);
  }
  return out;
}

/** Put a broken model back the moment it leaves the scene, before anyone disposes it. */
function watchModel(model) {
  if (S.models.has(model)) return;
  S.models.add(model);
  const onRemoved = () => {
    model.removeEventListener('removed', onRemoved);
    S.models.delete(model);
    // An aircraft its owner tidies away where it went into the sea: what was
    // left of it stays there, sinking slowly. (Before the restore: the wreck
    // is what was left, not the aeroplane as built.)
    try {
      const w = model.matrixWorld;
      const x = w.elements[12];
      const y = w.elements[13];
      const z = w.elements[14];
      if (model.userData.breakupNpc && live()) {
        const ground = heightAt(x, z);
        if (ground < 0 && y < 6) sinkingWreck(model, w.clone(), { owner: 'npc' });
        // Down on the ground: it stays there. Traffic retires an aeroplane that was knocked out of the
        // sky at a metre above the ground and its model went with it, leaving only whatever had been
        // torn off in the air (a wing tip): no airframe, no fire (the crash sweep, finding 3).
        else if (ground >= 0 && y - ground < 14) restingWreck(model, w.clone());
      }
    } catch (e) {
      /* the wreck is decoration */
    }
    restoreModel(model);
    for (const p of S.pieces) if (p.model === model) p.model = null;
  };
  model.addEventListener('removed', onRemoved);
  model.userData.breakupWatch = onRemoved;
}

function unwatch(model) {
  const fn = model && model.userData && model.userData.breakupWatch;
  if (fn) model.removeEventListener('removed', fn);
  if (model && model.userData) model.userData.breakupWatch = null;
  S.models.delete(model);
}

/**
 * A model back as built. The fleet pack's aeroplanes crush their own skin —
 * and move their own window panes with it — in the game's crash entry
 * BEFORE we survey them, so what our record saved of their instanced meshes
 * is the pack's crushed state. main.js puts a new flight's model back in this
 * order: the pack's own reset (syncAircraftModel), then the features'
 * update, ours — so restoring our record alone wrote the crushed panes back
 * over the pack's reset. Its reset runs again after ours, which puts what it
 * owns back; it is idempotent and cheap.
 */
function putBack(model) {
  S.dents = [];
  restoreModel(model);
  // As built again: a survey of what it was before is no longer of it.
  if (S.zc.model === model) clearZoneCache();
  const u = model && model.userData;
  if (u && u.fleetBridge && typeof u.resetDamage === 'function') {
    // The pack's own body may pose it again: our airframe body has let go.
    u.hullDriven = false;
    try {
      u.resetDamage();
    } catch (e) {
      /* the pack's own business; the model is already ours-as-built */
    }
  }
}

/* ------------------------------------------------------------------ *
 * The pool
 * ------------------------------------------------------------------ */

function cap() {
  return PIECE_CAP[S.quality] || PIECE_CAP.high;
}

function addPiece(piece) {
  if (!S.group) return;
  // Over the cap: the oldest piece at rest goes first, then simply the oldest.
  while (S.pieces.length >= cap()) {
    let i = S.pieces.findIndex((p) => p.body.sleeping);
    if (i < 0) i = 0;
    dropPiece(S.pieces[i]);
    S.pieces.splice(i, 1);
  }
  S.group.add(piece.group);
  S.pieces.push(piece);
  S.stats.pieces++;
  if (S.pieces.length > S.stats.peak) S.stats.peak = S.pieces.length;
  trackLater(piece);
}

function dropPiece(p) {
  p.gone = true;
  disposePiece(p.group);
}

function clearPieces() {
  for (const p of S.pieces) dropPiece(p);
  S.pieces.length = 0;
  if (S.fx) S.fx.clear();
}

/** The player's aeroplane as built, and nothing broken left in the world. */
function resetAll(sim) {
  S.dents = [];
  S.lastRes = null;
  S.hull = null;
  S.hullPending = null;
  if (S.view) S.view.cancel();
  S.view = null;
  if (S.slideLens) S.slideLens.end();
  S.slideLens = null;
  endReplay(sim, false);
  closeUnderwater();
  if (S.scars) S.scars.clear();
  if (S.bldg) S.bldg.clear();
  BLDG.pending = null;
  endSink();
  clearRafts(sim);
  S.npcs.length = 0;
  S.swamped = false;
  clearPieces();
  S.slow.left = 0;
  S.slow.ease = 0;
  S.rec = null;
  for (const f of S.pre) f.t = -1e9;
  for (const m of [...S.models]) {
    unwatch(m);
    putBack(m);
  }
  if (sim && sim.model && isBroken(sim.model)) putBack(sim.model);
  if (sim && sim.aircraft) sim.aircraft.lost = null;
}

/* ------------------------------------------------------------------ *
 * The player's crash
 * ------------------------------------------------------------------ */

/**
 * Where two aircraft touched. sky.js tests two spheres (BODY of each one's
 * size) and hands on the midpoint of their CENTRES, which for a trainer
 * clipping an airliner's wing tip is halfway to the airliner's fuselage:
 * the wrong place to break either of them. They touched at the edge of
 * yours, on the line between the two: that is on your skin facing it, and
 * inside its sphere — the part of it you flew into.
 */
export function touchPoint(sim, mePos, otherPos, out = new THREE.Vector3()) {
  let r = 4;
  try {
    const d = dimsFrom(SPEC && SPEC.hardPoints, sim && sim.aircraftType && sim.aircraftType.plan);
    r = Math.max(2, Math.max(d.semi, d.L / 2)) * BODY;
  } catch (e) {
    /* a trainer's size will do */
  }
  out.copy(otherPos).sub(mePos);
  const d = out.length();
  if (!(d > 1e-6)) return out.copy(mePos);
  return out.multiplyScalar(Math.min(r, d * 0.5) / d).add(mePos);
}

function groundNormal(x, z, out) {
  const e = 1.5;
  const h = heightAt(x, z);
  out.set(-(heightAt(x + e, z) - h), e, -(heightAt(x, z + e) - h)).normalize();
  return out;
}

function onCrash(c) {
  if (!live()) return;
  try {
    crashed(S.sim, c || {});
  } catch (err) {
    if (!S.warned) console.warn('[breakup] the break-up could not run; the crash carries on without it:', err);
    S.warned = true;
  }
}

function crashed(sim, c) {
  if (!sim || !sim.aircraft || sim.mode === 'drive' || !sim.model) return;
  const ac = sim.aircraft;
  const model = sim.model;
  if (!model.visible || sim.riding) return;
  poseLikeAircraft(model, ac);
  const contact = c.contact || {};
  let world = contact.worldPoint ? contact.worldPoint.clone() : ac.pos.clone();
  // A crash that names the part but gives the aeroplane's middle as the point
  // (a staged one, Dev mode's "Show me a crash") hit where that part's strike
  // point is: the outermost of them, so a wing means its tip.
  if (contact.part && world.distanceTo(ac.pos) < 0.5 && SPEC && Array.isArray(SPEC.hardPoints)) {
    let best = null;
    for (const h of SPEC.hardPoints) {
      if ((h.part || h.partId) !== contact.part || !h.pos) continue;
      if (!best || h.pos.lengthSq() > best.pos.lengthSq()) best = h;
    }
    if (best) world = best.pos.clone().applyQuaternion(ac.quat).add(ac.pos);
  }
  const vel = (c.impactVel || ac.vel).clone();
  const omegaBody = (c.impactOmega || ac.omega || _v.set(0, 0, 0)).clone();
  const omega = omegaBody.applyQuaternion(ac.quat);
  const kind = contact.surfaceKind || (heightAt(world.x, world.z) < 0 && world.y < 4 ? 'water' : 'ground');
  const normal = new THREE.Vector3();
  const hit = { world, bodyVel: vel, omega, owner: 'player', gearDown: ac.gearPos == null ? 1 : ac.gearPos, midair: !contact.worldPoint };
  // What it hit, for the impact's kind (planBreak classifyImpact).
  hit.surface = kind === 'water' ? 'water' : kind === 'aircraft' ? 'aircraft' : kind === 'concrete' && !contact.part ? 'wall' : 'ground';
  if (kind === 'water') normal.set(0, 1, 0);
  else if (kind === 'aircraft') {
    // Another aircraft: the blow comes from it, at the speed the two closed,
    // on your skin where you met it (not the midpoint of the two centres).
    if (contact.otherPos) {
      normal.copy(ac.pos).sub(contact.otherPos).normalize();
      touchPoint(sim, ac.pos, contact.otherPos, world);
    } else normal.copy(vel).multiplyScalar(-1).normalize();
    if (Number.isFinite(contact.closing)) hit.energy = 0.5 * contact.closing * contact.closing * 0.8;
  } else if (kind === 'concrete' && !contact.part) {
    // A building: square into its wall.
    normal.copy(vel).setY(0).multiplyScalar(-1);
    if (normal.lengthSq() < 1e-6) normal.set(0, 1, 0);
    normal.normalize();
  } else groundNormal(world.x, world.z, normal);
  hit.normal = normal;
  // Into a building's wall: the wall breaks apart a bit where it went in (./breakup/building.js).
  if (kind === 'concrete' && !COMIC.on) {
    const ob = obstacleAt(world.x, world.y, world.z) || obstacleAt(world.x + vel.x * 0.03, world.y + vel.y * 0.03, world.z + vel.z * 0.03);
    if (ob && (!BLDG.mod || BLDG.mod.isBuilding(ob))) {
      try {
        buildingHit(sim, ob, world, vel, S.clock);
      } catch (err) {
        console.warn('[breakup] the building hit could not run', err);
      }
    }
  }
  // The tail struck the ground (a nose-high landing, a rotation too far): the rear fuselage, so the fin and
  // BOTH tailplanes next to it share the blow. The centre line is a tie between the tailplanes, and one of them
  // alone came off, on one side only (the crash sweep, finding 8). A helicopter's tail rotor is its own zone.
  if (contact.part === 'tail') hit.zones = ['rear'];
  // The belly (a gear-up landing: physics.js gives the retracted leg's position as the point): the fuselage took
  // it, not the leg folded away inside it. With damage always on a propeller strike is often a knock she flies
  // through, so she sits down on the belly a moment later and that point was nearest `gearL` (2026-11-28).
  else if (contact.part === 'fuselage') hit.zones = KNOCK_ZONES.fuselage;
  // The touching point's own velocity (the aeroplane's, plus its turning).
  const arm = world.clone().sub(ac.pos);
  hit.velocity = vel.clone().add(omega.clone().cross(arm));
  if (!contact.worldPoint) {
    // Came apart in the air (too fast, a tornado): everything takes it.
    hit.energy = Math.max(hit.energy || 0, 900);
  }
  const quiet = !!(sim.bracing || sim.braceRescueT);
  if (quiet) {
    // A mayday's controlled arrival: wrecked, but gently.
    hit.energy = Math.min(hit.energy == null ? 30 : hit.energy, 30);
  }
  // The recording opens NOW, before the first piece and the first spark, so
  // every one of them carries its time from the hit (the replay plays them
  // back at that time and not before).
  openRecording(sim, c.reason || '');
  hit.seed = S.seed;
  const res = breakModel(sim, model, sim.aircraftType, hit);
  if (!res) {
    S.rec = null;
    return;
  }
  S.hushed = false;
  // What is left of it goes on as a body of its own: sliding, cartwheeling, nosing over — or skipping off the sea.
  startHull(sim, res, hit, quiet);
  // On its belly it scrapes and slides: there was no bomb in it. Only a hard hit is a fireball (game/wreck.js hush).
  if (S.hull && !COMIC.on && kind !== 'water' && SLIDE_MODES.has(res.plan.mode && res.plan.mode.mode) && !(res.plan.steep > PACK_HULL_STEEP) && res.plan.energy < HUSH_BELOW && !hardGround(world)) {
    S.hushed = true;
    if (sim.wreck && sim.wreck.hush) sim.wreck.hush();
  }
  // main.js calls it the sea only with the aeroplane's middle under 4 m, and a big one's is seven metres up when it
  // hits: it had the fireball of a crash on land, sitting on the water. Spray only.
  if (kind === 'water' && !COMIC.on && sim.wreck && sim.wreck.hush && !sim.wreck.seaQuiet) {
    S.hushed = true;
    sim.wreck.hush();
  }
  if (kind !== 'water' && !COMIC.on && S.hull) loadScars();
  // Where it touched: what flies up from the surface.
  if (S.fx) {
    const e = res.plan.energy;
    if (kind === 'water') {
      S.fx.splash(world.x, world.z, Math.sqrt(e) * 2, clamp(Math.sqrt(e) * 0.12, 0.8, 4));
      if (!COMIC.on) spray(sim, world, vel, res);
      // Somebody flying it, going in where there is a sea to go down through: it may be wanted, soon.
      if (!COMIC.on && !quiet && seaHere(world.x, world.z)) fetchUnderwater();
    } else if (kind === 'concrete' || kind === 'aircraft' || isPaved(world.x, world.z) || platformAt(world.x, world.z)) {
      S.fx.sparks(world.x, Math.max(world.y, heightAt(world.x, world.z)), world.z, Math.sqrt(e) * 3, Math.min(30, 8 + Math.round(e / 20)), vel);
      S.fx.dust(world.x, world.y, world.z, clamp(Math.sqrt(e) * 0.12, 0.6, 3), 4, [0.45, 0.44, 0.42]);
    } else S.fx.dust(world.x, Math.max(world.y, heightAt(world.x, world.z)), world.z, clamp(Math.sqrt(e) * 0.15, 0.8, 4), Math.min(16, 5 + Math.round(e / 30)));
  }
  // The hit you feel.
  const e = res.plan.energy;
  if (sim.rig && typeof sim.rig.kick === 'function') sim.rig.kick(clamp(0.2 + Math.sqrt(e) * 0.04, 0.2, 1.2));
  // The beat: a moment of slow motion when something has really come apart.
  const onFoot = (() => {
    try {
      const k = extKeyContext(sim);
      return !!k && k !== 'plane' && k !== 'heli';
    } catch (err) {
      return false;
    }
  })();
  if (res.pieces.length && !quiet && !onFoot && slowMoWanted(sim)) {
    S.slow.left = SLOWMO.hold;
    S.slow.ease = SLOWMO.ease;
    S.stats.slowmo++;
  }
  trackPieces(sim, res.pieces);
  S.lastRes = res;
  // At sea it does not stop there: it floats a while, then slowly goes down —
  // from where it stops skipping and sliding across it (the sink waits while the body runs; stepHull hands over).
  if (kind === 'water' || (heightAt(world.x, world.z) < 0 && !platformAt(world.x, world.z) && world.y < 6)) startSink(sim, res);
}

/* ---- the lazy half of a crash: nothing here is fetched until an aeroplane is near enough to want it ---- */

const SEA = { mod: null, loading: null, pending: null };

function fxParent() {
  return S.fxGroup || S.group;
}

/** The wall of spray: fetched a few seconds into a flight (stepCrashPrep), or at the crash at the latest. */
function loadSea() {
  if (SEA.loading) return SEA.loading;
  SEA.loading = import('./breakup/water-impact.js')
    .then((m) => {
      SEA.mod = m;
      seaOnFx();
      warmLazy(S.sim);
      const p = SEA.pending;
      SEA.pending = null;
      if (p && S.fx) S.fx.wall(...p);
    })
    .catch((e) => {
      console.warn('[breakup] the spray did not load', e);
      SEA.loading = null;
    });
  return SEA.loading;
}

function seaOnFx() {
  if (SEA.mod && S.fx && !S.fx.sea) S.fx.sea = new SEA.mod.WaterImpact(fxParent(), S.quality);
}

/** How bad an arrival on the water was, 0..1: speed, and how steeply it went in. */
export function waterHardness(speed, steep) {
  return clamp((speed - 18) / 62 + steep * 0.9, 0.12, 1);
}

function spray(sim, world, vel, res) {
  const speed = vel.length();
  const along = Math.hypot(vel.x, vel.z);
  const steep = -vel.y / Math.max(1, speed);
  const f = res.asg.layout.frame;
  const hard = waterHardness(speed, steep);
  S.hard = hard;
  U.lastVel = vel.clone();
  if (S.fx.sea) lightSea(sim);
  const args = [world.x, world.z, along > 1 ? vel.x : 1, along > 1 ? vel.z : 0, speed, f.L, hard];
  if (SEA.mod) S.fx.wall(...args);
  else {
    SEA.pending = args;
    loadSea();
  }
}

function lightSea(sim) {
  const w = sim.weather;
  const d = w && w.timeInfo ? w.timeInfo.daylight : 1;
  if (S.fx && S.fx.sea) S.fx.sea.setLight(null, d);
}

const SCARS = { mod: null, loading: null };

/*
 * A building hit (the owner, 2026-11-30: "if you fly into a building maybe the building should also break
 * apart a bit"): ./breakup/building.js, fetched with the slide marks a few seconds into a flight. A crash
 * into a wall before it has arrived waits for it (a few milliseconds) and is posed by the time since the hit.
 */
const BLDG = { mod: null, loading: null, pending: null };
function loadBuilding() {
  if (BLDG.mod || BLDG.loading) return BLDG.loading;
  BLDG.loading = import('./breakup/building.js')
    .then((m) => {
      BLDG.mod = m;
      BLDG.loading = null;
      if (BLDG.pending) {
        const p = BLDG.pending;
        BLDG.pending = null;
        buildingHit(p.sim, p.ob, p.world, p.vel, p.t0);
      }
    })
    .catch((e) => {
      console.warn('[breakup] the building hit did not load', e);
      BLDG.loading = null;
      BLDG.pending = null;
    });
  return BLDG.loading;
}

/** For the tests and the dev console: the building hits of this flight ({ hits, chunks, posed }), or null. */
export function buildingHits() {
  return S.bldg ? { ...S.bldg.stats, kept: S.bldg.hits.length, gapShown: S.bldg.gaps.some((g) => g.visible), drawn: !!(S.bldg.mesh && S.bldg.mesh.visible) } : null;
}

/** The aeroplane went into `ob` (a building's obstacle box) at `world`, at crash time `t0`: break the wall a bit. */
function buildingHit(sim, ob, world, vel, t0 = S.clock) {
  if (!BLDG.mod) {
    BLDG.pending = { sim, ob, world: world.clone(), vel: vel.clone(), t0 };
    loadBuilding();
    return;
  }
  if (!BLDG.mod.isBuilding(ob)) return;
  const parent = fxParent();
  if (!parent) return;
  if (!S.bldg || S.bldg.parent !== parent) {
    if (S.bldg) S.bldg.dispose();
    S.bldg = new BLDG.mod.BuildingHits(parent, S.quality);
  }
  S.bldg.hit(ob, world, vel, { t0, seed: (S.seed || 1) ^ 0x5bd1e995, ground: (x, z) => renderedHeight(x, z), fx: S.fx });
  S.bldg.pose(S.clock);
}

function loadScars() {
  if (S.scars || SCARS.loading) return;
  SCARS.loading = import('./breakup/scars.js')
    .then((m) => {
      SCARS.mod = m;
      SCARS.loading = null;
      if (!S.scars && fxParent()) S.scars = new m.Scars(fxParent(), S.quality);
      warmLazy(S.sim);
    })
    .catch((e) => {
      console.warn('[breakup] the slide marks did not load', e);
      SCARS.loading = null;
    });
}

/** The crashes that slide. Past HUSH_BELOW J/kg even a belly slide starts with a bang. */
const SLIDE_MODES = new Set(['belly', 'gear']);
const HUSH_BELOW = 420;

function slowMoWanted(sim) {
  return !(sim.settings && sim.settings.crashSlowMo === false);
}

/* ------------------------------------------------------------------ *
 * The airframe as a body: what is left of it slides, cartwheels, noses over
 * or skips off the sea on its own contact points (./breakup/airframe.js).
 * ------------------------------------------------------------------ */

/**
 * Which crashes the body runs for: the player's model, the real crash, not a
 * mayday's gentle arrival. The pack's aeroplanes too: they have a body of
 * their own (fleet/common.js createGroundBody), which slides on friction and
 * nothing else, so a Vanguard that caught a wing tip slid on in one piece
 * where a Skylark cartwheeled. Now the same airframe body takes both, and
 * the pack's stands aside while it does (userData.hullDriven, read by
 * fleet/common.js update and aircraft-game-bridge.js) — its dents, scuffs
 * and crushed skin still happen on the hit, as before.
 */
/**
 * The pack's aeroplanes take this body only with Reduce flashing off, for
 * now. Measured by the crash sweep (tests/features/crash-sweep.browser.js,
 * Reduce flashing on, Comic effects off): with the body, a Massimo, an F-22
 * or an A380 that bonks the tower or noses in flickered over 25-65% of a
 * 10-degree field in three runs of four (WCAG's line is 25%), against 3-17%
 * on v70.2 — the wreck now falls and slides on near the stopped camera, fire
 * and all, where the pack's own body left it on the tower. Until that is
 * solved they keep v70.2's catch impulse on their own body with the switch
 * on (the default); with it off they slide and cartwheel like the rest.
 */
export const PACK_HULL_WITH_REDUCED_FLASHING = false;
/**
 * ...and the two kinds of crash the owner asked to see slide (2026-11-05) take
 * it with the switch on as well: a belly slide and the sea. What the sweep
 * measured over the line was the tower and the nose-in, where the wreck falls
 * near a camera that has stopped. These two lie flat, and go away from it.
 */
const PACK_HULL_MODES = new Set(['belly', 'gear', 'water']);
/** Flatter than this it slides: a steep hit on the middle of the fuselage reads as 'belly' too, and a dive into the sea was never measured on this body. */
export const PACK_HULL_STEEP = 0.35;
function packHullAllowed(mode) {
  if (PACK_HULL_WITH_REDUCED_FLASHING || !FLASH.reduce) return true;
  return !!mode && PACK_HULL_MODES.has(mode.mode) && !(mode.steep > PACK_HULL_STEEP);
}

/** Concrete and decks: see hullWanted, and slideCamera. */
function hardGround(p) {
  return !!p && (isPaved(p.x, p.z) || !!platformAt(p.x, p.z));
}

/**
 * On hard ground the crash stays as it shipped. A belly slide on a runway flickered over 25-53% of a 10-degree field
 * in the first two seconds, on v77.3 too: not this body but the view moving over the terminal's glazing, the clouds'
 * edges and the stripes. SlideLens (./breakup/crash-view.js, slideCamera) holds that under 2% on either body.
 */
function hullWanted(sim, model, quiet, mode, at) {
  if (quiet || COMIC.on) return false;
  if (!model) return false;
  if (model.userData && model.userData.fleetBridge && (!packHullAllowed(mode) || (FLASH.reduce && hardGround(at)))) return false;
  if (sim.mode === 'drive' || sim.riding) return false;
  return true;
}

function startHull(sim, res, hit, quiet) {
  S.hull = null;
  const model = sim.model;
  const ac = sim.aircraft;
  const plan = res.plan;
  const mode = plan.mode || { mode: 'belly', grip: 0.15, restitution: 0.1 };
  if (!hullWanted(sim, model, quiet, mode, hit.world)) {
    // The pack's own crash body, when ours is not taking it (see packHullAllowed): give it the catch the impact's kind calls for, once it exists (its crash begins on the same event as ours). v70.2's behaviour.
    if (model && model.userData && model.userData.fleetBridge && mode.mode !== 'midair' && mode.mode !== 'knock') {
      S.hullPending = { model, point: hit.world.clone(), normal: hit.normal.clone(), mode, tries: 3 };
    }
    return null;
  }
  const gone = new Set(res.pieces.flatMap((p) => p.zones));
  const hull = hullOf(res.asg, res.asg.layout, gone);
  if (!hull) return null;
  // A pack aeroplane: from here its own body stands aside and this one poses the model (see hullWanted).
  if (model.userData && model.userData.fleetBridge) {
    model.userData.hullDriven = true;
    // main.js hears the crash first, so on water the pack has already started
    // its own sinking (aircraft-game-bridge.js beginGameAircraftCrash): it
    // took the model's matrix over and parked an oil film and a bubble pool in
    // the scene. This body sinks the wreck itself (startSink): give it back.
    const gc = model.userData.gameCrash;
    if (gc && gc.sinking) {
      try {
        gc.sinking.userData.dispose();
        gc.sinking.removeFromParent();
      } catch (e) {
        /* the pack's effect is its own */
      }
      gc.sinking = null;
    }
  }
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  modelPose(model, pos, quat);
  const comWorld = hull.com.clone().applyQuaternion(quat).add(pos);
  const massLeft = res.mass * clamp(1 - res.shareGone, 0.3, 1);
  const body = makeBody({
    position: comWorld,
    quaternion: quat,
    velocity: hit.bodyVel.clone(),
    omega: hit.omega.clone(),
    mass: massLeft,
    size: hull.size,
    hull: hull.points,
    float: 1.3,
    heavy: -1,
    maxSpin: spinCap(hull.size),
    restitution: 0.12,
    // An airframe skips off the sea at most twice (a wing tip three times): it is heavy, and it breaks.
    skipMax: 2,
    // ...and only when it comes to the water near level and shallow, and low: a ditching aeroplane does not
    // bounce off the sea like a stone. Wing low it is the tip that goes in (the sea's drag takes it from there).
    skip: { maxSteep: 0.2, restitution: 0.35, level: 0.94 },
    // The sea takes hold of what is in it: the side or the end that went in first is held back and the rest swings round it.
    waterHull: true,
    rand: rng(S.seed ^ 0x5bd1e995),
  });
  // The surface takes hold of the point that touched, the way this kind of impact does. (Not the sea: the water's own
  // contact takes it — a skip off it fast and flat, straight in otherwise — see breakup-body.js stepWater.)
  if (mode.mode !== 'midair' && mode.mode !== 'water') catchPoint(body, hit.world, hit.normal, mode.grip, mode.restitution);
  S.hull = { body, model, ac, com: hull.com, zones: hull.zones, t: 0, mode: mode.mode, water: hit.surface === 'water', res, skips: 0, dist: 0, start: comWorld.clone(), width: clamp(hull.size.x * 0.22, 2, 9), trailT: 0 };
  S.stats.hulls = (S.stats.hulls || 0) + 1;
  return S.hull;
}

const _hp = new THREE.Vector3();
const _hq = new THREE.Quaternion();
const SCAR_SURF = { y: 0, nx: 0, ny: 1, nz: 0, kind: 'ground' };
/** The higher of the two: the drawn mesh's triangles and the height it was sampled from part by a hand's breadth on a slope. */
const scarGround = (x, z) => Math.max(drawnHeight(x, z), heightAt(x, z), platformAt(x, z) ? platformAt(x, z).y : -Infinity);

function stepHull(sim, dt) {
  // The pack's body: the catch, once (only when ours is not taking the wreck, see packHullAllowed).
  const pend = S.hullPending;
  if (pend) {
    const u = pend.model.userData;
    if (u.crashBody && typeof u.applyCrashImpulse === 'function') {
      try {
        const b = u.crashBody;
        _v.copy(pend.point).sub(b.position);
        _w.copy(b.angularVelocity).cross(_v).add(b.velocity);
        const vn = _w.dot(pend.normal);
        _w.addScaledVector(pend.normal, -vn);
        // Along the surface: the grip's share of the point's speed, against it; into it: nothing extra (its own solver stops it).
        const j = _w.multiplyScalar(-pend.mode.grip * b.massKg * 0.25);
        if (j.lengthSq() > 1e-6) u.applyCrashImpulse(j, pend.point);
      } catch (e) {
        /* its solver is its own */
      }
      S.hullPending = null;
    } else if (--pend.tries <= 0) S.hullPending = null;
  }
  const h = S.hull;
  if (!h) return;
  const { body, model, ac } = h;
  if (!model.parent || !ac || !ac.crashed) {
    S.hull = null;
    return;
  }
  h.t += dt;
  const wasSkips = body.skips;
  stepBody(body, dt, ENV_HULL);
  if (body.skips > wasSkips) {
    h.skips = body.skips;
    S.stats.skips = (S.stats.skips || 0) + 1;
    if (sim.rig && typeof sim.rig.kick === 'function' && !S.replay) sim.rig.kick(0.5);
  }
  h.dist = body.pos.distanceTo(h.start);
  // Across the water: a rooster tail behind it and a path of foam, while it has way on it.
  if (body.inWater && S.fx && !S.replay) {
    h.trailT -= dt;
    const v = body.vel.length();
    if (h.trailT <= 0 && v > 6) {
      h.trailT = 0.07;
      S.fx.trail(body.pos.x, body.pos.z, body.vel.x, body.vel.z, v, h.res.asg.layout.frame.L);
      h.foamN = (h.foamN || 0) + 1;
      if (h.foamN % 4 === 0) S.fx.foam(body.pos.x, body.pos.z, clamp(h.res.asg.layout.frame.L * 0.1, 1, 4));
    }
  }
  if (body.contacts > 0 && !body.wet && S.scars) {
    const k = hullSurface(body.pos.x, body.pos.z, SCAR_SURF);
    if (SLIDE[k.slide] && SLIDE[k.slide].scar) S.scars.add(body.pos.x, body.pos.z, S.crashT, k.slide, h.width, scarGround);
  }
  // The aeroplane is where its body is (the game draws the model from the aeroplane).
  _hp.copy(h.com).applyQuaternion(body.quat).negate().add(body.pos);
  ac.pos.copy(_hp);
  ac.quat.copy(body.quat);
  if (ac.vel) ac.vel.copy(body.vel);
  if (ac.omega) ac.omega.copy(body.omega).applyQuaternion(_hq.copy(body.quat).invert());
  ac.onGround = body.contacts > 0 || body.sleeping;
  ac.groundSpeed = Math.hypot(body.vel.x, body.vel.z);
  ac.vs = body.vel.y;
  model.position.copy(_hp);
  model.quaternion.copy(body.quat);
  if (!model.matrixAutoUpdate) model.updateMatrix();
  model.updateMatrixWorld(true);
  // The game's wreck (its smoke, its firelight) comes along; the scorch stays where it hit.
  if (sim.wreck && typeof sim.wreck.follow === 'function' && !S.replay) sim.wreck.follow(_hp);
  // Done: at rest on land it is a wreck where it lies; in the sea the slow sink takes it from here.
  if (body.sleeping && !body.wet) {
    S.hull = null;
    return;
  }
  if (body.wet || h.water) {
    // With the card waiting the sink takes it sooner: at a walking pace it is not going anywhere.
    const hurried = S.view && S.view.kind === 'sink';
    const slow = body.vel.length() < (hurried ? SINK_HANDOFF.speed * 1.6 : SINK_HANDOFF.speed) && body.inWater;
    if (slow || h.t > (hurried ? SINK_HANDOFF.maxT * 0.7 : SINK_HANDOFF.maxT) || body.sunk) {
      S.hull = null;
      if (!S.sink && S.lastRes) startSink(sim, S.lastRes);
      // From here, now: its own float-and-sink clock starts where the body left it.
      if (S.sink) {
        S.sink.delay = 0.05;
        S.sink.t = 0;
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * Survivable damage: a knock that takes a piece and flies on
 * ------------------------------------------------------------------ */

const DAMAGE_WORDS = {
  wingOuterL: 'Left wing tip torn off — she rolls left, hold it with the stick',
  wingOuterR: 'Right wing tip torn off — she rolls right, hold it with the stick',
  fin: 'The fin has gone — the nose wanders, use small rudder',
  tailplaneL: 'Left tailplane gone — the elevator is weak',
  tailplaneR: 'Right tailplane gone — the elevator is weak',
  engine: 'The engine has come off — no power, glide it down',
  engineL: 'Left engine gone — she swings left, hold right rudder',
  engineR: 'Right engine gone — she swings right, hold left rudder',
  engineL1: 'Left engine gone — she swings left, hold right rudder',
  engineL2: 'Left engine gone — she swings left, hold right rudder',
  engineR1: 'Right engine gone — she swings right, hold left rudder',
  engineR2: 'Right engine gone — she swings right, hold left rudder',
  engineL3: 'Left engine gone — she swings left, hold right rudder',
  engineR3: 'Right engine gone — she swings right, hold left rudder',
  engineL4: 'Left engine gone — she swings left, hold right rudder',
  engineR4: 'Right engine gone — she swings right, hold left rudder',
  tailRotor: 'Tail rotor gone — she will spin, land now',
};

function onDamage(d) {
  if (!live() || !d || !d.point) return;
  try {
    damaged(S.sim, d);
  } catch (err) {
    if (!S.warned) console.warn('[breakup] a knock could not be shown:', err);
    S.warned = true;
  }
}

/** The zones a knock on each of the flight model's parts can have touched, outermost first (see planBreak). */
const KNOCK_ZONES = {
  leftWing: ['wingOuterL', 'wingInnerL'],
  rightWing: ['wingOuterR', 'wingInnerR'],
  tail: ['fin', 'tailplaneL', 'tailplaneR', 'rear'],
  nose: ['nose'],
  gear: ['gearN', 'gearL', 'gearR'],
  fuselage: ['core', 'nose', 'rear'],
};

function damaged(sim, d) {
  if (!sim || !sim.aircraft || !sim.model || sim.mode === 'drive') return;
  const ac = sim.aircraft;
  if (ac.crashed) return;
  poseLikeAircraft(sim.model, ac);
  // The knock's severity (0.08..0.75) as closing energy: a hard knock snaps a tip. (`energy`: the caller's own, knock().)
  const energy = Number.isFinite(d.energy) ? d.energy : clamp(d.severity, 0, 1) * 40;
  const res = breakModel(sim, sim.model, sim.aircraftType, {
    world: d.point,
    normal: groundNormal(d.point.x, d.point.z, new THREE.Vector3()),
    energy,
    survivable: true,
    // Which part the flight model says it was: a wing's tip, not whatever zone the point happens to be nearest.
    zones: KNOCK_ZONES[d.part] || null,
    zone: d.zone || undefined,
    tear: !!d.tear,
    bodyVel: ac.vel.clone(),
    omega: ac.omega.clone().applyQuaternion(ac.quat),
    owner: 'player',
    gearDown: ac.gearPos,
  });
  if (!res) return;
  S.stats.survivable++;
  // Set even when only something bent: it is also what tells the frame hook
  // this airframe is meant to look damaged and must not be tidied back.
  ac.lost = lostFrom(res.asg.layout, res.plan, ac.lost);
  const gone = res.plan.pieces.flat();
  if (S.fx && !d.quiet) S.fx.sparks(d.point.x, d.point.y, d.point.z, 12, 10, ac.vel);
  const say = gone.map((z) => DAMAGE_WORDS[z]).find(Boolean);
  if (say && sim.hud && sim.hud.notify) sim.hud.notify(say, 'warn', 5);
  return res;
}

/**
 * The damage model's own knocks (./damage-model.js), on a zone it names:
 *   { point (world), part, zone ('gearL': that leg and no other), energy
 *     (J/kg; a leg folds at 4), tear (a leg torn off, not folded), quiet }
 * Returns what the break-up made of it (the plan's actions), or null.
 */
export function knock(sim, d) {
  if (!live() || !d || !d.point) return null;
  try {
    const res = damaged(sim, d);
    return res ? res.plan.actions.map((a) => ({ zone: a.zone, action: a.action })) : null;
  } catch (err) {
    if (!S.warned) console.warn('[breakup] a knock could not be shown:', err);
    S.warned = true;
    return null;
  }
}

/** Ground Service's repair (./damage-model.js): the player's aeroplane as built again, everything that came off back on. */
export function repairPlayer(sim) {
  if (!sim || !sim.model || !sim.aircraft || sim.aircraft.crashed) return false;
  const was = isBroken(sim.model) || !!sim.aircraft.lost;
  if (S.models.has(sim.model)) unwatch(sim.model);
  if (isBroken(sim.model)) putBack(sim.model);
  for (let i = S.pieces.length - 1; i >= 0; i--) {
    if (S.pieces[i].owner !== 'player') continue;
    dropPiece(S.pieces[i]);
    S.pieces.splice(i, 1);
  }
  sim.aircraft.lost = null;
  return was;
}

/**
 * Metal on the ground under a broken leg (./damage-model.js, every frame she
 * slides): `n` sparks off a made surface, or dust off anything else. A few a
 * frame, every frame — a steady trail, never a burst (flash safety).
 */
export function scrapeFx(x, y, z, speed, vel, paved, n = 1) {
  if (!S.fx) return false;
  if (paved) S.fx.sparks(x, y, z, speed, n, vel);
  else S.fx.dust(x, y, z, 0.5 + Math.min(1, speed / 40), n);
  return true;
}

/* ------------------------------------------------------------------ *
 * Other aircraft, hit in the sky
 * ------------------------------------------------------------------ */

function onSkyHit(sim, b, info) {
  if (!live() || !b) return;
  try {
    const model = b.model;
    if (!model || !model.isObject3D || !model.parent) return;
    const me = sim && sim.aircraft;
    const normal = new THREE.Vector3();
    if (me && b.pos) normal.copy(b.pos).sub(me.pos);
    if (normal.lengthSq() < 1e-6) normal.set(0, 1, 0);
    normal.normalize();
    const vel = b.vel && Number.isFinite(b.vel.x) ? b.vel.clone() : new THREE.Vector3();
    const closing = Number.isFinite(info && info.closing) ? info.closing : 30;
    trackNpc(b, model);
    // Where you touched it: at the edge of you, on the line between the two.
    const at = me && b.pos ? touchPoint(sim, me.pos, b.pos) : (info && info.at ? info.at : b.pos).clone();
    breakModel(sim, model, typeOf(model, b.typeId), {
      world: at,
      normal,
      energy: 0.5 * closing * closing * 0.8,
      bodyVel: vel,
      omega: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2),
      owner: 'npc',
    });
    S.stats.npc++;
  } catch (err) {
    if (!S.warned) console.warn('[breakup] the other aircraft could not come apart:', err);
    S.warned = true;
  }
}

/* ------------------------------------------------------------------ *
 * Every frame
 * ------------------------------------------------------------------ */

/** Seconds a piece that has gone under stays faintly visible before it is cleared away. */
export const SUNK_SHOWN_S = 15;

const _am = new THREE.Matrix4();
const _ap = new THREE.Vector3();
const _aq = new THREE.Quaternion();

/**
 * The pose of the airframe a piece is still on: the sliding body's when the
 * player's wreck has one, the model's otherwise. Fills `out` (position and
 * rotation, no scale); false when the airframe is gone.
 */
function airframeMatrix(p, out) {
  const h = S.hull;
  if (h && p.owner === 'player' && h.model === p.model) {
    _ap.copy(h.com).applyQuaternion(h.body.quat).negate().add(h.body.pos);
    return out.compose(_ap, h.body.quat, _s.set(1, 1, 1));
  }
  const m = p.model;
  if (!m || !m.parent) return false;
  m.updateMatrixWorld(true);
  m.matrixWorld.decompose(_ap, _aq, _s);
  return out.compose(_ap, _aq, _s.set(1, 1, 1));
}

/** A piece that was riding on the airframe lets go now, with what the airframe was doing plus the kick it was given. */
function release(p, jolt = false) {
  const a = p.attach;
  if (!a) return;
  p.attach = null;
  const b = p.body;
  b.pos.copy(p.group.position);
  b.quat.copy(p.group.quaternion);
  const h = S.hull;
  if (h && p.owner === 'player' && h.model === p.model) {
    _v.copy(b.pos).sub(h.body.pos);
    b.vel.copy(h.body.omega).cross(_v).add(h.body.vel);
    b.omega.copy(h.body.omega);
  } else {
    const ac = S.sim && S.sim.aircraft;
    if (p.owner === 'player' && ac && ac.vel) b.vel.copy(ac.vel);
    else b.vel.set(0, 0, 0);
    b.omega.set(0, 0, 0);
  }
  // A piece torn off by a jolt is thrown by it; one that simply gave way falls away with half its kick.
  const k = jolt ? 1 : a.hang ? 0.5 : 0.85;
  b.vel.addScaledVector(a.kick, k);
  b.omega.addScaledVector(a.spin, k);
  const w = b.omega.length();
  if (w > b.maxSpin) b.omega.multiplyScalar(b.maxSpin / w);
  b.sleeping = false;
  b.sleepT = 0;
  S.stats.released = (S.stats.released || 0) + 1;
  if (a.hang) S.stats.torn = (S.stats.torn || 0) + 1;
}

function stepPieces(sim, dt) {
  const cam = sim && sim.camera ? sim.camera.position : null;
  // A hard bounce of the airframe tears off what was hanging on by a thread.
  const jolt = !!(S.hull && S.hull.body.lastHit > JOLT_TEARS && S.hull.t > 0.15);
  for (let i = S.pieces.length - 1; i >= 0; i--) {
    const p = S.pieces[i];
    const b = p.body;
    p.far = !!(cam && cam.distanceToSquared(b.pos) > 1200 * 1200);
    if (p.attach) {
      const a = p.attach;
      if (!airframeMatrix(p, _am)) {
        // The airframe has gone (its owner tidied it away): it falls where it is.
        release(p);
      } else {
        const hangT = a.hangFrom == null ? 0 : S.crashT - a.hangFrom;
        attachedPose(_am, a, hangT, p.group.position, p.group.quaternion);
        b.pos.copy(p.group.position);
        b.quat.copy(p.group.quaternion);
        if (S.crashT >= a.release || (jolt && (a.hang ? hangT > 0 : true))) release(p, jolt && a.hang);
      }
      continue;
    }
    if (!b.sleeping) {
      stepBody(b, dt, ENV);
      p.group.position.copy(b.pos);
      p.group.quaternion.copy(b.quat);
    }
    // Gone under: there a little while, faintly, then cleared — which also
    // gives its place in the cap back. One lying on a shallow bed with some
    // of it out of the water is a wreck, like one on land, and stays.
    if (b.sunk && !b.deep && b.pos.y + b.radius < -0.3) {
      p.sunkT = (p.sunkT || 0) + dt;
      if (p.sunkT > SUNK_SHOWN_S) {
        dropPiece(p);
        S.pieces.splice(i, 1);
        S.stats.culled++;
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * At sea: "if yu crash in the ocena or if something does it slwoly sinks"
 *
 * Lakes and rivers too: every water in the game is at sea level (terrain.js
 * has no inland-water primitive — a river delta's channels and a harbour
 * basin are ground cut below 0), so "the ground is under 0 here" is water
 * wherever it is, and everything here treats a river exactly like the sea.
 * ------------------------------------------------------------------ */

/** How the airframe goes down: float time, settling, then the slow sink (seconds). */
export function sinkTimes(L) {
  // A big one floats longer, and takes longer going down too: it has further
  // to go (an A380 is twenty-four metres tall), so its last part is never a
  // drop. All of it inside the minute — so the biggest float a little less
  // than they did (19 s, not 22) and spend it going down instead: an A380
  // has nearly forty metres to go, and at 29 s it went at 1.8 m/s, as fast
  // as the sea check lets anything its size go. At 35 s it is under 1.5.
  const floatT = clamp(5 + L * 0.3, 6, 19);
  const settleT = 4;
  const sinkT = clamp(Math.max(52 - floatT - settleT, L * 0.48), 14, 35);
  return { floatT, settleT, sinkT, total: floatT + settleT + sinkT };
}

/** How fast it may come down settling in, m/s, before the swell's bob is added. */
const SETTLE_IN_SPEED = 0.6;
/**
 * From where the crash left it to floating: the first part of going in. It
 * came in over a flat second and a half whatever its size and however high
 * the crash left it, and with the swell's bob on top that could be a drop of
 * nearly 1.9 m/s for an A380 (measured, a quarter-second apart) — over what
 * the sea check allows its size, and a share of the check's intermittent
 * failure. A small way in (the last SETTLE_TAIL metres, or less) takes
 * longer the bigger it is and the further it has to come (`drop`, metres),
 * never faster than SETTLE_IN_SPEED.
 */
export function settleInT(L, drop = 0) {
  return Math.max(1.5 + (Number(L) || 0) * 0.05, Math.abs(Number(drop) || 0) / SETTLE_IN_SPEED);
}
/**
 * Coming in from further than that went at the slow speed ALL the way: a
 * dive into the sea leaves an airliner's middle ten metres up, its nose in
 * the water, and an A380 hung there level over the water for fifteen
 * seconds, creeping down at 0.6 m/s (v62 recheck). Now only the last
 * SETTLE_TAIL metres go slowly. Above them, up in the air it falls
 * (SETTLE_FALL m/s², a little under g as it pivots on the end that went in
 * first) and ploughs into the water losing that speed; already in the water
 * (its belly in, the rest of it to go under) its weight pushes it in
 * (SETTLE_PUSH m/s²), gathering way and easing off again.
 */
export const SETTLE_TAIL = 1.5;
export const SETTLE_FALL = 8;
export const SETTLE_PUSH = 2;
/**
 * The way in, from where the crash left it (`y0`, its origin) to floating
 * `draft` under: `at(tau)` is how far it has come down by then, of `D`.
 * `belly` is how far under the origin its belly is (from the draft if not
 * given), so `air` is how far its belly fell through the air to the water.
 * `inT` is when it is in — all but the last slow metres: the slow sink's own
 * speed limit holds from there. Pure, so the node test can run it.
 */
export function settleProfile(L, y0, draft = 0, belly) {
  const top = Number(y0) || 0;
  const dr = Math.max(0, Number(draft) || 0);
  const D = top + dr;
  const b = Number.isFinite(belly) && belly > 0 ? belly : Math.max(0.2, dr / 0.55);
  // The slow last metres are all in the water: never a slow bit of falling.
  const inAir = top > b;
  const tail = Math.min(SETTLE_TAIL, D, inAir ? b + dr : D);
  const fast = D - tail;
  if (!(fast > 0.05)) {
    const T = settleInT(L, D);
    return { D, air: 0, fallT: 0, inT: 0, T, ve: 0, vp: 0, at: (tau) => D * clamp(tau / T, 0, 1) };
  }
  const vs = SETTLE_IN_SPEED;
  const air = inAir ? Math.min(top - b, fast) : 0;
  const fallT = air > 0 ? Math.sqrt((2 * air) / SETTLE_FALL) : 0;
  const ve = SETTLE_FALL * fallT;
  const wet = fast - air;
  // In the water above the slow last metres: from ve, ploughing in and
  // losing speed down to vs; or from (nearly) still, gathering way at
  // SETTLE_PUSH to vp and easing off again to vs.
  let vp;
  let t1;
  let t2;
  let a1;
  let a2;
  if (ve >= vs) {
    vp = ve;
    t1 = 0;
    a1 = 0;
    t2 = wet > 0 ? (2 * wet) / (ve + vs) : 0;
    a2 = t2 > 0 ? (ve - vs) / t2 : 0;
  } else {
    vp = Math.sqrt((2 * SETTLE_PUSH * wet + ve * ve + vs * vs) / 2);
    a1 = SETTLE_PUSH;
    a2 = SETTLE_PUSH;
    t1 = (vp - ve) / a1;
    t2 = (vp - vs) / a2;
  }
  const d1 = ve * t1 + 0.5 * a1 * t1 * t1;
  const inT = fallT + t1 + t2;
  const T = inT + tail / vs;
  const at = (tau) => {
    if (!(tau > 0)) return 0;
    if (tau < fallT) return 0.5 * SETTLE_FALL * tau * tau;
    let u = tau - fallT;
    if (u < t1) return air + ve * u + 0.5 * a1 * u * u;
    u -= t1;
    if (u < t2) return air + d1 + vp * u - 0.5 * a2 * u * u;
    if (tau < T) return fast + vs * (tau - inT);
    return D;
  };
  return { D, air, fallT, inT, T, ve, vp, at };
}
/**
 * Its height `tau` seconds into the sink, coming in from `y0` (where the
 * crash left it) to the floating pose's `y`, along a settleProfile `P`.
 */
export function settleAlong(P, y0, y, tau) {
  if (!P || tau >= P.T || Math.abs(P.D) < 1e-6) return y;
  return y0 + (y - y0) * (P.at(tau) / P.D);
}
/**
 * How far round it has turned from the attitude the crash left it in to the
 * floating pose's, 0..1: as it comes in (its tail coming down onto the
 * water after a dive), over a second at least and two at most when it is
 * only a little way — never all at once, which snapped a nose-down airframe
 * level the frame its sink began.
 */
export function settleTurn(P, tau) {
  if (!P) return 1;
  const Tq = P.inT > 0 ? Math.max(0.8, P.inT) : clamp(P.T, 0.8, 2);
  const u = clamp(tau / Tq, 0, 1);
  return u * u * (3 - 2 * u);
}
/**
 * Its height `tau` seconds into the sink, coming in from `y0` (where the
 * crash left it) to the floating pose's `y`; `draft` is how deep it floats,
 * `belly` how far under its origin its belly is.
 */
export function settleIn(y0, y, tau, L, draft = 0, belly) {
  return settleAlong(settleProfile(L, y0, draft, belly), y0, y, tau);
}

/**
 * How far down the slow sink is at s (0..1 of it): it gathers way over the
 * first SINK_RAMP of the time, goes down steadily, and eases to a stop over
 * the last SINK_RAMP. Its fastest is 1 / (1 - SINK_RAMP) of its average —
 * a third over it. (It was a smoothstep, half again over its average, with
 * its end sliding further down as it tipped: an A380 peaked near 1.8 m/s,
 * a hair under what the sea check allows a 72 m airliner.)
 */
export const SINK_RAMP = 0.25;
export function sinkEase(s) {
  const r = SINK_RAMP;
  const v = 1 / (1 - r);
  if (s <= 0) return 0;
  if (s >= 1) return 1;
  if (s < r) return (v * s * s) / (2 * r);
  if (s > 1 - r) return 1 - (v * (1 - s) * (1 - s)) / (2 * r);
  return v * (s - r / 2);
}

const _yaw = new THREE.Quaternion();
const _qs = new THREE.Quaternion();
const _qx = new THREE.Quaternion();
const _qz = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);

/**
 * Where a floating, then sinking, hull is at time tau: { y, pitch, roll, under, phase }.
 * `k` holds its numbers (draft, top, bot, heavy, L, the times, phase, floor).
 * Pure, so the node test can run the whole thing.
 */
export function sinkPose(k, tau) {
  const bob = Math.sin(1.25 * tau + k.phase) * (0.1 + k.L * 0.004);
  const pBob = 0.025 * Math.sin(0.9 * tau + k.phase);
  const rBob = 0.04 * Math.sin(0.7 * tau + k.phase * 1.3);
  const yF = -k.draft;
  const ease = sinkEase;
  if (tau < k.floatT) return onBed(k, { y: yF + bob, pitch: pBob, roll: rBob, under: false, phase: 'afloat' });
  const t2 = tau - k.floatT;
  if (t2 < k.settleT) {
    const u = t2 / k.settleT;
    return onBed(k, { y: yF - u * k.draft * 1.2 + bob * (1 - u), pitch: 0.31 * u * u + pBob * (1 - u), roll: rBob * (1 - u) + 0.08 * u, under: false, phase: 'settling' });
  }
  const s = clamp((t2 - k.settleT) / k.sinkT, 0, 1);
  // The end: its highest point, tilted, a couple of metres under. Where it
  // ends is fixed from the start (the tilt it ends at), so the way down is
  // the one easing and nothing more: worked out from the tilt it has NOW, the
  // end kept sliding further down as it tipped and added that to the speed.
  const pitch = 0.31 + 0.25 * s;
  const highest = k.top * Math.cos(pitch) + (k.L / 2) * Math.sin(pitch);
  const yEnd = -(k.top * Math.cos(0.56) + (k.L / 2) * Math.sin(0.56) + 2.2);
  const y0 = yF - k.draft * 1.2;
  const P = onBed(k, { y: y0 + (Math.min(y0, yEnd) - y0) * ease(s), pitch, roll: 0.08 + 0.05 * s, highest });
  // Gone under only if all of it has: an airliner on a bed five metres down
  // still has its top half out of the water, and stays there, AGROUND, as a
  // wreck does on land — never tidied away in plain sight.
  const done = s >= 1;
  P.under = done && P.y + P.highest < -0.5;
  P.phase = done ? (P.under ? 'under' : 'aground') : 'sinking';
  return P;
}

/**
 * The sea bed under it, where it is shallower than the hull: it may not go
 * into the bed. Down to the bed it comes, and it tilts only as far as there
 * is water for its low end — so it ends lying on the bottom, level where it
 * is shallow, rather than standing on its nose twenty metres into the sand.
 */
function onBed(k, P) {
  if (!Number.isFinite(k.floor)) return P;
  const belly = Number.isFinite(k.bot) ? Math.max(0.2, -k.bot) : Math.max(0.2, k.draft * 1.8);
  const half = k.L / 2;
  const level = k.floor + 0.3 + belly;
  const bedAt = (p) => k.floor + 0.3 + belly * Math.cos(p) + half * Math.sin(Math.abs(p));
  if (P.y >= bedAt(P.pitch)) return P;
  if (P.y <= level) {
    P.y = level;
    P.pitch = 0;
  } else P.pitch = Math.sign(P.pitch) * Math.asin(clamp((P.y - level) / half, 0, 1));
  P.grounded = true;
  if (P.highest != null) P.highest = k.top * Math.cos(P.pitch) + half * Math.sin(Math.abs(P.pitch));
  return P;
}

function poseQuat(yaw, pitch, roll, heavy, out) {
  // Nose down is a turn about the body's -X; tail down about +X.
  _yaw.setFromAxisAngle(AY, yaw);
  _qx.setFromAxisAngle(AX, heavy > 0 ? pitch : -pitch);
  _qz.setFromAxisAngle(AZ, roll);
  return out.copy(_yaw).multiply(_qx).multiply(_qz);
}

function yawOf(q) {
  const f = _v.set(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
}

/** The player's aeroplane, gone into the sea: it floats a while, then slowly sinks. */
function startSink(sim, res) {
  const model = sim.model;
  const ac = sim.aircraft;
  const fleet = !!(model.userData && model.userData.fleetBridge);
  if (fleet) {
    // The pack sinks its own in eighteen seconds flat; this one takes over.
    const gc = model.userData.gameCrash;
    if (gc && gc.sinking) {
      try {
        gc.sinking.userData.dispose();
      } catch (e) {
        /* already gone */
      }
      gc.sinking.removeFromParent();
      gc.sinking = null;
    }
  }
  const f = res.asg.layout.frame;
  let top = 0;
  let bot = 0;
  for (const id in res.asg.boxes) {
    top = Math.max(top, res.asg.boxes[id].max[1]);
    bot = Math.min(bot, res.asg.boxes[id].min[1]);
  }
  const belly = f.profile.reduce((m, p) => Math.min(m, p.bot), 0);
  let heavy = -1;
  if (f.engines.length) {
    const mz = f.engines.reduce((a, e) => a + e.z, 0) / f.engines.length;
    heavy = mz > 0.08 * f.L ? 1 : -1;
  }
  S.sink = {
    model,
    ac,
    fleet,
    t: 0,
    delay: fleet ? 0.25 : CRASH_SECONDS + 0.05,
    ...sinkTimes(f.L),
    L: f.L,
    top,
    bot,
    draft: Math.max(0.2, -belly * 0.55),
    belly: Math.max(0.2, -belly),
    heavy,
    phase: Math.random() * 6,
    started: false,
    underT: 0,
    hidden: false,
    bubbleT: 0,
    foamT: 0,
    floor: NaN,
  };
  S.stats.sinks++;
}

function stepSink(sim, dt) {
  // Hit in the air over the sea and come down into it afterwards: it sinks too.
  if (!S.sink && !S.hull && S.lastRes && sim.aircraft && sim.aircraft.crashed && sim.model && sim.model.visible && sim.mode !== 'drive') {
    const p = sim.aircraft.pos;
    if (p.y < 3 && heightAt(p.x, p.z) < 0 && !platformAt(p.x, p.z)) startSink(sim, S.lastRes);
  }
  const k = S.sink;
  if (!k) return;
  const model = k.model;
  if (!model || !model.parent || !k.ac || !k.ac.crashed) {
    endSink();
    return;
  }
  // The airframe is still skipping or sliding across the water as a body of its own: the sink waits for it.
  if (S.hull && S.hull.model === model) return;
  k.t += dt;
  if (k.t < k.delay) return;
  if (!k.started) {
    k.started = true;
    const p = k.fleet ? model.position : k.ac.pos;
    k.x = p.x;
    k.z = p.z;
    k.y0 = p.y;
    k.q0 = (k.fleet ? model.quaternion : k.ac.quat).clone();
    k.yaw = yawOf(k.q0);
    k.floor = heightAt(k.x, k.z);
    // The way in: a fall onto the water if the crash left it up over it.
    k.settle = settleProfile(k.L, k.y0, k.draft, k.belly);
    k.slapped = !(k.settle.air > 0);
    // And whoever was flying it is out, in a raft, before it goes.
    spawnRaft(sim, k.x, k.z, k.yaw, k.L);
  }
  const tau = k.t - k.delay;
  let P = sinkPose(k, tau);
  let y = settleAlong(k.settle, k.y0, P.y, tau);
  // Somebody is waiting for the crash card: it goes down now, and all the way (diveStep).
  if (k.diving && !k.dive) k.dive = startDive(k, y, P);
  if (k.dive) {
    P = diveStep(k, k.dive, dt, y);
    y = P.y;
  }
  // The swell drifts it a little.
  k.x += Math.sin(k.phase) * 0.12 * dt;
  k.z += Math.cos(k.phase) * 0.12 * dt;
  const q = poseQuat(k.yaw, P.pitch, P.roll, k.heavy, new THREE.Quaternion());
  // From the attitude the crash left it in, not snapped to the floating one.
  const turn = settleTurn(k.settle, tau);
  if (turn < 1) {
    _qs.copy(q);
    q.copy(k.q0).slerp(_qs, turn);
  }
  // Its belly meets the water: spray along it, and foam.
  if (!k.slapped && tau >= k.settle.fallT) {
    k.slapped = true;
    if (S.fx) {
      S.fx.splash(k.x, k.z, k.settle.ve, clamp(k.L * 0.05, 1, 3));
      S.fx.foam(k.x, k.z, clamp(k.L * 0.12, 1, 5));
    }
  }
  const ac = k.ac;
  ac.pos.set(k.x, y, k.z);
  ac.quat.copy(q);
  if (ac.vel) ac.vel.set(0, 0, 0);
  model.position.set(k.x, y, k.z);
  model.quaternion.copy(q);
  if (!model.matrixAutoUpdate) {
    model.matrix.compose(model.position, model.quaternion, model.scale);
    model.matrixWorldNeedsUpdate = true;
  }
  k.last = P;
  // Bubbles and foam as it goes, along the length of it.
  if (S.fx && (P.phase === 'settling' || P.phase === 'sinking')) {
    k.bubbleT -= dt;
    if (k.bubbleT <= 0) {
      k.bubbleT = 0.07;
      const f = _v.set(0, 0, -1).applyQuaternion(q);
      const a = (Math.random() - 0.5) * k.L * 0.8;
      S.fx.bubbles(k.x + f.x * a, k.z + f.z * a, 3, 0.4 + k.L * 0.03);
    }
    k.foamT -= dt;
    if (k.foamT <= 0) {
      k.foamT = 0.45;
      S.fx.foam(k.x, k.z, clamp(k.L * 0.12, 1, 5));
    }
  } else if (S.fx && P.phase === 'diving' && y + (P.highest || 0) > -3) {
    // Going under fast: the sea boils along it, a little, and closes behind it.
    k.bubbleT -= dt;
    if (k.bubbleT <= 0) {
      k.bubbleT = 0.16;
      const f = _v.set(0, 0, -1).applyQuaternion(q);
      const a = (Math.random() - 0.5) * k.L * 0.7;
      S.fx.bubbles(k.x + f.x * a, k.z + f.z * a, 2, 0.3 + k.L * 0.02);
    }
    k.foamT -= dt;
    if (k.foamT <= 0) {
      k.foamT = 0.7;
      S.fx.foam(k.x, k.z, clamp(k.L * 0.1, 0.8, 4));
    }
  }
  // Under, it stays on the sea bed for as long as there is a flight: it can be seen from down there now.
  if (P.under && !k.dive) {
    k.underT += dt;
    if (k.underT > SUNK_SHOWN_S && !k.hidden) {
      k.hidden = true;
      model.visible = false;
      S.stats.culled++;
    }
  }
  // Keep the camera out of the sea while it follows the wreck down (unless it is going down with it: ./breakup/crash-view.js).
  const cam = sim.camera;
  if (cam && !S.replay && !k.dive && cam.position.y < 1.4 && heightAt(cam.position.x, cam.position.z) < 1.4) {
    cam.position.y = 1.4;
    cam.lookAt(k.x, Math.max(-1.5, y), k.z);
  }
}

/**
 * THE DIVE: "you actually start to sink a lil" (the owner, 2026-11-05). The
 * slow sink above takes the best part of a minute, which is right for an
 * aeroplane nobody is waiting on: one you have jumped out of, a mayday's. When
 * the crash card is waiting it goes down now: a moment afloat, then under,
 * heavy end first and quick enough that the biggest of them is under inside
 * a few seconds, and it does not stop a couple of metres down: it goes to the
 * bottom. `k` is the sink's own record (floor, L, top, bot).
 */
export function diveTimes(L, top) {
  // A long airframe tips less, or its tail is still twenty metres up when its nose is on the bottom.
  const pitchTo = clamp(0.46 - L * 0.004, 0.18, 0.46);
  const reach = Math.max(1, top) + (L / 2) * Math.sin(pitchTo);
  const vmax = clamp((reach + 1.5) / 3.6, 1.7, 9);
  return { wait: clamp(0.5 + L * 0.012, 0.5, 1.2), vmax, accel: vmax / 1.3, pitchTo, rollTo: 0.1 };
}

function startDive(k, y, P) {
  const d = diveTimes(k.L, k.top);
  if (k.fleet && k.model.userData.gameCrash) k.model.userData.gameCrash.deep = true;
  return { ...d, t: 0, v: 0, y, pitch: P.pitch, roll: P.roll, bed: false };
}

/** One step of the dive. `yNow` is where the float has it while it waits. Returns a pose like sinkPose's. Pure. */
export function diveStep(k, d, dt, yNow) {
  d.t += dt;
  if (d.t < d.wait) {
    d.y = yNow;
  } else if (!d.bed) {
    if (!d.touched) d.v = Math.min(d.vmax, d.v + d.accel * dt);
    d.y -= d.v * dt;
    if (!d.ground) d.pitch += clamp(d.pitchTo - d.pitch, -0.3 * dt, 0.3 * dt);
    d.roll += clamp(d.rollTo - d.roll, -0.15 * dt, 0.15 * dt);
  }
  const highest = k.top * Math.cos(d.pitch) + (k.L / 2) * Math.sin(Math.abs(d.pitch));
  const P = onBed(k, { y: d.y, pitch: d.pitch, roll: d.roll, highest });
  d.ground = !!P.grounded;
  if (P.grounded) {
    d.y = P.y;
    d.pitch = P.pitch;
    // Its low end is down and the rest comes after it, levelling; flat on the bottom it stops, over a moment, not on a line.
    if (Math.abs(P.pitch) < 0.03) {
      d.touched = true;
      d.v *= Math.exp(-dt * 3);
      if (d.v < 0.2) d.bed = true;
    } else d.v = Math.max(d.v, 1.2);
  }
  P.under = P.y + P.highest < -0.5;
  P.phase = d.t < d.wait ? 'afloat' : d.bed ? (P.under ? 'under' : 'aground') : 'diving';
  return P;
}

function endSink() {
  const k = S.sink;
  S.sink = null;
  if (k && k.hidden && k.model) k.model.visible = true;
}

/* ---- the life raft ---- */

let raftParts = null;
function raftKit() {
  if (raftParts) return raftParts;
  const orange = new THREE.MeshStandardMaterial({ color: 0xff6418, roughness: 0.55, metalness: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.9, metalness: 0 });
  raftParts = {
    orange,
    dark,
    tube: new THREE.TorusGeometry(0.95, 0.26, 10, 28),
    floor: new THREE.CircleGeometry(0.95, 24),
    arch: new THREE.TorusGeometry(0.85, 0.05, 6, 20, Math.PI),
  };
  return raftParts;
}

/** How deep the water must be under a raft (and all round it), metres: it floats, never on the sand. */
export const RAFT_DEPTH = 1;

/** Water at least RAFT_DEPTH deep under a raft at (x, z) and a raft's width all round. */
function raftWater(x, z) {
  for (const [dx, dz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
    const px = x + dx;
    const pz = z + dz;
    if (Math.max(heightAt(px, pz), drawnHeight(px, pz)) > -RAFT_DEPTH || platformAt(px, pz)) return false;
  }
  return true;
}

/**
 * Where the raft goes: abeam of the wreck, a little over half its length
 * out, either side — and wherever that is water deep enough. It was put
 * there blind, and a ditching a few metres off a beach put the pilot inside
 * the hill (v62 recheck): so round from abeam towards the nose and tail,
 * nearer in and further out, until it is in the water; failing all of that,
 * the deepest of them (the wreck itself went in at sea). Returns the spot
 * and the way out from the wreck it lies (the way it drifts).
 */
export function raftSpot(x, z, yaw, L, water = raftWater) {
  const d0 = clamp(L * 0.45 + 5, 6, 40);
  const first = Math.random() < 0.5 ? -1 : 1;
  let best = null;
  for (const dm of [1, 0.6, 1.5, 0.35, 2.2]) {
    const d = Math.max(4, d0 * dm);
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) {
      for (const side of [first, -first]) {
        const dx = Math.cos(yaw + turn) * side;
        const dz = -Math.sin(yaw + turn) * side;
        const px = x + dx * d;
        const pz = z + dz * d;
        if (water(px, pz)) return { x: px, z: pz, dx, dz, wet: true };
        const h = heightAt(px, pz);
        if (!best || h < best.h) best = { x: px, z: pz, dx, dz, h };
      }
    }
  }
  if (best && heightAt(x, z) < best.h) return { x, z, dx: best.dx, dz: best.dz, wet: false };
  return { x: best.x, z: best.z, dx: best.dx, dz: best.dz, wet: false };
}

/**
 * An orange life raft with the pilot sitting in it, waving, a few metres off
 * the wreck — "the pilot is always out first". It bobs and drifts and stays
 * until the flight is reset; sim.lifeRafts lists them, for a rescue mission.
 */
function spawnRaft(sim, x, z, yaw, L) {
  if (!S.group) return null;
  const K = raftKit();
  const g = new THREE.Group();
  g.name = 'breakup:raft';
  const tube = new THREE.Mesh(K.tube, K.orange);
  tube.rotation.x = Math.PI / 2;
  const floor = new THREE.Mesh(K.floor, K.dark);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.12;
  const arch = new THREE.Mesh(K.arch, K.orange);
  arch.rotation.y = Math.PI / 2;
  arch.position.z = -0.35;
  g.add(tube, floor, arch);
  let person = null;
  try {
    person = createUniformPerson(uniformFor(sim.aircraftType), { seed: 11 });
  } catch (e) {
    person = null;
  }
  if (person) {
    person.position.set(0, -0.78, 0.18);
    person.rotation.y = Math.PI;
    g.add(person);
  }
  // Off to one side of where it went in, clear of the wreck — in the water.
  const at = raftSpot(x, z, yaw, L);
  g.position.set(at.x, 0.15, at.z);
  g.rotation.y = yaw + Math.PI / 2;
  S.group.add(g);
  const raft = { group: g, person, t: Math.random() * 4, drift: new THREE.Vector3(at.dx, 0, at.dz).multiplyScalar(0.18) };
  S.rafts.push(raft);
  S.stats.rafts++;
  publishRafts(sim);
  return raft;
}

function publishRafts(sim) {
  if (sim) sim.lifeRafts = S.rafts.map((r) => ({ pos: r.group.position, who: 'pilot' }));
}

function stepRafts(dt) {
  for (const r of S.rafts) {
    r.t += dt;
    const g = r.group;
    g.position.y = 0.15 + Math.sin(r.t * 1.3) * 0.08 + swellAt(g.position.x, g.position.z);
    g.rotation.z = Math.sin(r.t * 0.9) * 0.06;
    g.rotation.x = Math.sin(r.t * 1.1 + 1) * 0.05;
    // It drifts — out to sea, and never up onto the shore: where the water
    // ahead of it is too shallow for it, it stays where it is.
    if (r.drift.x || r.drift.z) {
      r.look = (r.look || 0) - dt;
      if (r.look <= 0) {
        // Twice a second, three metres ahead of it.
        r.look = 0.5;
        const k = 3 / (Math.hypot(r.drift.x, r.drift.z) || 1);
        if (!raftWater(g.position.x + r.drift.x * k, g.position.z + r.drift.z * k)) r.drift.set(0, 0, 0);
      }
      g.position.addScaledVector(r.drift, dt);
    }
    const rig = r.person && r.person.userData.rig;
    if (rig) {
      // Sitting, legs out, one arm up and waving: "over here".
      for (const L of rig.legs) {
        L.leg.rotation.set(-1.45, 0, L.side * 0.12);
        L.knee.rotation.set(1.25, 0, 0);
      }
      const wave = rig.arms[0];
      const rest = rig.arms[1];
      if (wave) {
        wave.arm.rotation.set(2.7, 0, wave.side * (0.35 + Math.sin(r.t * 6) * 0.3));
        wave.elbow.rotation.set(0.25, 0, 0);
      }
      if (rest) {
        rest.arm.rotation.set(0.3, 0, rest.side * 0.25);
        rest.elbow.rotation.set(0.6, 0, 0);
      }
    }
  }
}

function clearRafts(sim) {
  for (const r of S.rafts) r.group.removeFromParent();
  S.rafts.length = 0;
  publishRafts(sim);
}

/* ---- aircraft hit in the sky that come down in the sea ---- */

function trackNpc(b, model) {
  if (!S.npcs.some((n) => n.body === b)) S.npcs.push({ body: b, model, sink: null, still: 0 });
  model.userData.breakupNpc = true;
}

function stepNpcs(dt) {
  for (let i = S.npcs.length - 1; i >= 0; i--) {
    const n = S.npcs[i];
    const m = n.model;
    // Gone from the scene: if that was at sea, onRemoved has left a wreck sinking there.
    if (!m || !m.parent || n.body.gone) {
      S.npcs.splice(i, 1);
      continue;
    }
    const p = n.body.pos;
    if (!n.sink) {
      const moving = n.body.vel && Number.isFinite(n.body.vel.x) ? n.body.vel.length() : 0;
      if (heightAt(p.x, p.z) < 0 && p.y < 3) {
        n.still += dt;
        if (n.still > 0.4 && moving < 1) {
          // Its owner has left it lying on the water: from here it sinks.
          let L = 12;
          try {
            const box = new THREE.Box3().setFromObject(m);
            L = Math.max(4, box.getSize(_v).length() * 0.7);
          } catch (e) {
            /* a rough length will do */
          }
          // The attitude it was left in: the sink tilts it from there (set, not
          // added to, every frame — whether or not its owner still poses it).
          n.sink = { t: 0, y0: p.y, q0: m.quaternion.clone(), L, ...sinkTimes(L), top: L * 0.18, draft: L * 0.04, heavy: -1, phase: Math.random() * 6, floor: heightAt(p.x, p.z), underT: 0 };
          n.sink.settle = settleProfile(L, p.y, n.sink.draft);
          S.stats.sinks++;
        }
      } else n.still = 0;
      continue;
    }
    const k = n.sink;
    k.t += dt;
    const P = sinkPose(k, k.t);
    k.last = P;
    const y = settleAlong(k.settle, k.y0, P.y, k.t);
    // Its owner draws it from this position (and stops moving it once wrecked).
    p.y = y;
    m.position.y = y;
    _qx.setFromAxisAngle(AX, -P.pitch);
    m.quaternion.copy(k.q0).multiply(_qx);
    if (S.fx && (P.phase === 'settling' || P.phase === 'sinking') && Math.random() < dt * 12) S.fx.bubbles(p.x, p.z, 3, 1 + k.L * 0.04);
    if (P.under) {
      k.underT += dt;
      if (k.underT > SUNK_SHOWN_S) {
        m.visible = false;
        S.stats.culled++;
        S.npcs.splice(i, 1);
      }
    } else if (P.phase === 'aground' && k.t > k.total + 1) {
      // On a shallow bed with its top out of the water: a wreck, left where it lies.
      S.npcs.splice(i, 1);
    }
  }
}

/**
 * What is left of an aeroplane that came down on the ground and was tidied
 * away by its owner (traffic.js retireCraft, ambient/flyers.js): baked into
 * one piece that settles where it lies and burns for a while — the same
 * piece the sea's wreck is, on land.
 */
function restingWreck(model, world) {
  const piece = sinkingWreck(model, world, { owner: 'npc', kind: 'wreck', stat: 'wrecksLanded' });
  if (!piece) return null;
  piece.fuel = true;
  if (S.fx) {
    const size = clamp(0.5 + piece.body.size.length() * 0.08, 0.8, 3.2);
    S.fx.fire((o) => (piece.gone ? false : (o.copy(piece.group.position), (o.y += 0.3), true)), 14 + Math.random() * 6, size);
  }
  return piece;
}

/** A wreck left where something went into the sea, sinking slowly as one piece. */
function sinkingWreck(model, world, opts = {}) {
  let baked = null;
  try {
    baked = bakeWhole(model, opts.skip ? { skip: opts.skip } : {});
  } catch (e) {
    baked = null;
  }
  if (!baked || !S.group) return null;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  world.decompose(pos, quat, _s);
  const at = baked.com.clone().applyQuaternion(quat).add(pos);
  baked.group.position.copy(at);
  baked.group.quaternion.copy(quat);
  const L = Math.max(baked.size.x, baked.size.y, baked.size.z);
  const body = makeBody({
    position: at,
    quaternion: quat,
    velocity: opts.velocity || new THREE.Vector3(0, -1, 0),
    omega: new THREE.Vector3(0, 0, 0),
    mass: opts.mass || 4000,
    size: baked.size,
    float: 1.35,
    floatT: opts.floatT != null ? opts.floatT : sinkTimes(L).floatT,
    heavy: opts.heavy == null ? -1 : opts.heavy,
  });
  const piece = { group: baked.group, body, zones: [opts.kind || 'wreck'], owner: opts.owner || 'npc', born: S.clock, far: false, engine: false, fuel: false, rotorBlade: false, model: null };
  body.piece = piece;
  addPiece(piece);
  S.stats[opts.stat || 'wrecksSunk']++;
  return piece;
}

/* ---- a van that drives into the sea ---- */

function stepVehicle(sim) {
  const v = sim.vehicle;
  if (sim.mode !== 'drive' || !v || v.isBoat || !sim.vehicleModel) {
    S.swamped = false;
    return;
  }
  if (v.swamped && !S.swamped) {
    S.swamped = true;
    // The truck pulls you out and puts you back on the road — and the van you
    // were in stays where it went in, and goes down slowly.
    const m = sim.vehicleModel;
    m.updateMatrixWorld(true);
    const fwd = _v.set(0, 0, -1).applyQuaternion(v.quat || m.quaternion);
    const piece = sinkingWreck(m, m.matrixWorld.clone(), {
      kind: 'vehicle',
      owner: 'player',
      mass: 1900,
      floatT: 5,
      heavy: -1,
      velocity: fwd.clone().multiplyScalar(Math.min(8, Math.abs(v.speed || 0) * 0.5)).add(new THREE.Vector3(0, -1.5, 0)),
    });
    if (piece && S.fx) S.fx.splash(piece.body.pos.x, piece.body.pos.z, 8 + Math.abs(v.speed || 0), 1.4);
  } else if (!v.swamped) S.swamped = false;
}

/** The wrapper every frame's time goes through: slow motion, the pieces, the replay. */
function frame(sim, dt, inner, args) {
  const busy = S.pieces.length || S.slow.left > 0 || S.slow.ease > 0 || S.replay || (S.fx && S.fx.busy) || S.rec || S.sink || S.hull || S.hullPending || S.rafts.length || S.npcs.length || S.view || U.env;
  if (!busy) {
    // Nothing broken anywhere: the cost of this whole feature is this line,
    // and keeping the last second and a half of the flight for a replay.
    const out = inner.call(sim, dt, ...args);
    recordPre(sim, dt);
    S.stats.idleFrames++;
    return out;
  }
  let scale = 1;
  if (S.slow.left > 0 && sim.state === 'flying') {
    S.slow.left -= dt;
    scale = SLOWMO.scale;
  } else if (S.slow.ease > 0 && sim.state === 'flying') {
    S.slow.ease -= dt;
    scale = SLOWMO.scale + (1 - SLOWMO.scale) * (1 - Math.max(0, S.slow.ease) / SLOWMO.ease);
  }
  if (S.replay) scale = 1;
  const gdt = dt * scale;
  flushDents();
  const out = inner.call(sim, gdt, ...args);
  const t0 = now();
  // The guidance rails run from the wing tips to the next waypoint: there is no next waypoint now.
  if (sim.navGuide && sim.aircraft && sim.aircraft.crashed && !COMIC.on && sim.navGuide.group) sim.navGuide.group.visible = false;
  // The replay owns the clock while it plays: the broken world stands still
  // and the recording does not run on with a gap in it.
  if (!S.replay) {
    S.clock += gdt;
    S.crashT += gdt;
  }
  const running = sim.state === 'flying' || sim.state === 'debrief';
  if (running && !S.replay) {
    stepHull(sim, gdt);
    stepPieces(sim, gdt);
    stepSink(sim, gdt);
    stepNpcs(gdt);
    stepRafts(gdt);
    record(sim, gdt);
    stepView(sim, gdt);
  }
  if (U.env) stepUnderwater(sim, gdt);
  // The effects: live they run on the game's clock; in a replay, playReplay steps them to its own.
  if (S.fx && running && !S.replay) S.fx.update(gdt, sim.camera);
  if (S.bldg && running && !S.replay) S.bldg.pose(S.clock);
  if (S.replay) playReplay(sim, dt);
  recordPre(sim, gdt);
  const ms = now() - t0;
  S.stats.ms = S.stats.ms * 0.95 + ms * 0.05;
  if (ms > S.stats.msMax) S.stats.msMax = ms;
  return out;
}

/* ------------------------------------------------------------------ *
 * The instant replay
 *
 * Everything the replay shows is keyed to REPLAY TIME, counted from the
 * moment of the hit (negative before it). The recording is opened on the
 * crash frame BEFORE anything is broken or lit, and from then on it keeps:
 *
 *   - the airframe's pose, and every piece's, at REPLAY.hz;
 *   - every effect the break-up makes — sparks, dust, spray, fire, pops —
 *     as a timed event (S.fx is wrapped: recordFx);
 *   - what the game's own wreck (src/game/wreck.js: the fireball, the smoke
 *     column, the debris, the scorch) was started with, so the replay can
 *     run it again from the hit on its own clock.
 *
 * While a replay plays the live fire, smoke and wreck are put aside
 * (snapshots) and given back at the end exactly as they were. Before the
 * hit nothing of the crash is shown — no scorch, no smoke, no pieces off
 * (they ride on the airframe where they were) — and scrubbing to any time,
 * forwards or back, rebuilds the world as it was at that time (seekReplay).
 * Owner, 2026-10-17: "the replay showed the crash damage (wreck, smoke,
 * scorch) BEFORE the crash happened" — this is the fix.
 *
 * Controls: the player (./breakup/replay-player.js, fetched on demand) — a
 * bar with play / pause, ±5 s, a timeline with the hit and the fires marked,
 * the pace (0.25x-2x), five cameras, hiding the controls, and a video of it
 * to save — by mouse, finger or key (replay-only keys: they exist only while
 * a replay is on; the registry's keys are for flying).
 * ------------------------------------------------------------------ */

/**
 * The second and a half before any crash, kept all the time while flying —
 * a ring of 64 poses reused for ever, read straight off the model (which the
 * game has just put where the aeroplane is), so it allocates nothing.
 */
const PRE_N = 64;
for (let i = 0; i < PRE_N; i++) S.pre.push({ t: -1e9, pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
S.preHead = 0;
function recordPre(sim, dt) {
  const ac = sim && sim.aircraft;
  const model = sim && sim.model;
  if (!model || !ac || ac.crashed || sim.state !== 'flying' || sim.mode === 'drive') return;
  S.clockPre = (S.clockPre || 0) + dt;
  S.preAcc += dt;
  if (S.preAcc < 1 / REPLAY.hz) return;
  S.preAcc = 0;
  /*
   * A jump, not a flight: the aeroplane was put somewhere else (Back to runway, the spawn picker, a taxi skip,
   * the owner's teleport — ac.reset all of them, none of which starts a new mode). The poses kept from before
   * it are somewhere else, and a crash within the next 1.5 s began its replay with the airframe at its OLD
   * place: the camera 9.4 km from the wreck for the first 2.5 s, then a jump (the crash sweep, finding 9).
   * No aeroplane moves 80 m in a thirtieth of a second.
   */
  const last = S.pre[(S.preHead + PRE_N - 1) % PRE_N];
  if (last.t > -1e8 && last.pos.distanceToSquared(model.position) > 80 * 80) for (const q of S.pre) q.t = -1e9;
  const f = S.pre[S.preHead];
  S.preHead = (S.preHead + 1) % PRE_N;
  f.t = S.clockPre;
  f.pos.copy(model.position);
  f.quat.copy(model.quaternion);
}

/** The kept poses, oldest first, timed from the moment of the crash (negative). */
function preFrames() {
  const out = [];
  const tNow = S.clockPre || 0;
  for (let i = 0; i < PRE_N; i++) {
    const f = S.pre[(S.preHead + i) % PRE_N];
    const t = f.t - tNow;
    if (t >= -REPLAY.pre - 0.2 && t <= 0) out.push({ t, pos: f.pos.clone(), quat: f.quat.clone() });
  }
  return out;
}

/**
 * The kept poses that really lead into the hit: newest first, back for as
 * long as each is one flying step from the next (no aeroplane covers 80 m in
 * a thirtieth of a second). recordPre forgets the ring on a jump between two
 * kept poses, but not on one between the last kept pose and the hit itself:
 * a crash on the very frame after a teleport — every staged crash (Dev mode's
 * "Show me a crash" puts the aeroplane over a field and crashes it at once),
 * a reset into the side of a hill — kept the poses from where it was before,
 * and the replay flew the airframe a second and a half there, kilometres
 * off, then jumped it to the wreck (the replay QA, 2026-10-25, R1).
 *
 * When nothing joins up, the pre-roll is the way it arrived: back along the
 * velocity it hit with, in the attitude it hit in — which is exactly what a
 * staged crash is, an aeroplane put in that pose at that speed.
 */
export function joinPre(frames, hitPos, hitQuat, vel) {
  const JUMP = 80;
  let from = frames.length;
  let next = hitPos;
  while (from > 0 && frames[from - 1].pos.distanceTo(next) <= JUMP) {
    from--;
    next = frames[from].pos;
  }
  const kept = frames.slice(from);
  if (kept.length >= 2) return kept;
  const out = [];
  const n = Math.round(REPLAY.pre * REPLAY.hz);
  for (let i = n; i >= 1; i--) {
    const t = -i / REPLAY.hz;
    out.push({ t, pos: hitPos.clone().addScaledVector(vel, t), quat: hitQuat.clone() });
  }
  return out;
}

/** The effects the replay records and plays again (the methods of BreakupFx). `later` is not one: its pop is recorded when it goes off. */
const FX_RECORDED = ['sparks', 'dust', 'splash', 'bubbles', 'foam', 'pop', 'fire', 'wall', 'trail'];

/**
 * Wrap a BreakupFx so that, while a recording is open, every effect it is
 * asked for is written down with its replay time. Nothing is recorded while
 * a replay is playing (those are the recorded effects coming back).
 */
function recordFx(fx) {
  if (!fx || fx.__recorded) return fx;
  for (const name of FX_RECORDED) {
    const orig = fx[name];
    if (typeof orig !== 'function') continue;
    fx[name] = function recorded(...args) {
      const r = S.rec;
      // A vector handed in (a body's velocity) is copied: it goes on changing after the call.
      if (r && !r.done && !S.replay && r.fx) r.fx.push({ t: S.clock - r.t0, name, args: args.map((a) => (a && a.isVector3 ? a.clone() : a)) });
      return orig.apply(this, args);
    };
  }
  fx.__recorded = true;
  return fx;
}

/** A small seeded random, so the replay's wreck is the same wreck every time it is scrubbed back to. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Open the recording at the moment of the hit — before the break-up, before
 * the first spark — so that every effect from here on carries its time from
 * it, and keep what the game's wreck is started with (main.js starts it on
 * the same CRASH event, with this same test for water).
 */
function openRecording(sim, reason) {
  const ac = sim.aircraft;
  const inWater = heightAt(ac.pos.x, ac.pos.z) < 0 && ac.pos.y < 4;
  // The crash's seed: a fixed one when a test or a shared replay asks for it (sim.crashSeed), otherwise fresh.
  S.seed = sim.crashSeed != null ? sim.crashSeed >>> 0 : (Math.random() * 0x7fffffff) | 0;
  S.crashT = 0;
  const hitPos = new THREE.Vector3();
  const hitQuat = new THREE.Quaternion();
  if (sim.model) modelPose(sim.model, hitPos, hitQuat);
  else {
    hitPos.copy(ac.pos);
    hitQuat.copy(ac.quat);
  }
  S.rec = {
    t0: S.clock,
    seed: S.seed,
    reason,
    model: sim.model,
    pre: joinPre(preFrames(), hitPos, hitQuat, ac.vel),
    frames: [],
    tracks: [],
    fx: [],
    wreck: { pos: ac.pos.clone(), vel: ac.vel.clone(), inWater, seed: (Math.random() * 0x7fffffff) | 0 },
    acc: 0,
    done: false,
    sealed: false,
    at: Date.now(),
  };
  for (const f of S.pre) f.t = -1e9;
}

/**
 * The break-up has happened: the airframe's pose at the hit, and a track for
 * every piece in the world. The pieces that have just come off carry where
 * they sat on the airframe, so before the hit the replay keeps them there;
 * a piece that was already lying about (a wing tip lost earlier) holds its
 * first pose instead.
 */
function trackPieces(sim, pieces) {
  const r = S.rec;
  if (!r) return;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  modelPose(sim.model, pos, quat);
  r.frames.push({ t: 0, pos, quat });
  const inv = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1)).invert();
  const fresh = new Set(pieces || []);
  for (const p of S.pieces) {
    if (p.gone || r.tracks.some((tr) => tr.piece === p)) continue;
    r.tracks.push({
      piece: p,
      attach: fresh.has(p) ? inv.clone().multiply(new THREE.Matrix4().compose(p.group.position, p.group.quaternion, new THREE.Vector3(1, 1, 1))) : null,
      born: 0,
      frames: [{ t: 0, pos: p.group.position.clone(), quat: p.group.quaternion.clone() }],
    });
  }
  r.sealed = true;
}

/** A piece made while the recording is open (something else hit, a wreck left at sea): tracked from when it was born. */
function trackLater(piece) {
  const r = S.rec;
  if (!r || r.done || !r.sealed || S.replay) return;
  const t = S.clock - r.t0;
  r.tracks.push({ piece, attach: null, born: t, frames: [{ t, pos: piece.group.position.clone(), quat: piece.group.quaternion.clone() }] });
}

function record(sim, dt) {
  const r = S.rec;
  if (!r || r.done || !r.sealed) return;
  r.acc += dt;
  const t = S.clock - r.t0;
  if (r.acc < 1 / REPLAY.hz && t < REPLAY.post) return;
  r.acc = 0;
  if (r.model && r.model.parent) {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    modelPose(r.model, pos, quat);
    r.frames.push({ t, pos, quat });
  }
  for (const tr of r.tracks) {
    if (tr.piece.gone) continue;
    tr.frames.push({ t, pos: tr.piece.group.position.clone(), quat: tr.piece.group.quaternion.clone() });
  }
  // Still: every piece at rest — and the airframe too, which may slide on long after its pieces have stopped
  // (a belly slide throws none at all): the replay ran out at three seconds with it halfway down the runway.
  const still = r.tracks.every((tr) => tr.piece.gone || tr.piece.body.sleeping) && !(S.hull && S.hull.model === r.model);
  if (t >= REPLAY.post || (still && t > 3)) r.done = true;
}

/** Interpolated pose from a list of { t, pos, quat } at time t. */
function sample(frames, t, pos, quat) {
  if (!frames.length) return false;
  if (t <= frames[0].t) {
    pos.copy(frames[0].pos);
    quat.copy(frames[0].quat);
    return true;
  }
  const last = frames[frames.length - 1];
  if (t >= last.t) {
    pos.copy(last.pos);
    quat.copy(last.quat);
    return true;
  }
  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  let k = (t - a.t) / (b.t - a.t || 1);
  // A flight recording (./flight-recorder): a jump (the spawn picker, a reset) is a cut, never a sweep across the map.
  if (b.cut) k = k < 1 ? 0 : 1;
  pos.copy(a.pos).lerp(b.pos, k);
  // ...and, sampled 15 times a second, it flies a Catmull-Rom curve through its points, not a polygon.
  if (frames.smooth && k > 0 && k < 1) {
    const p0 = lo > 0 && !a.cut ? frames[lo - 1].pos : a.pos;
    const p3 = hi < frames.length - 1 && !frames[hi + 1].cut ? frames[hi + 1].pos : b.pos;
    const k2 = k * k;
    const k3 = k2 * k;
    pos.set(
      catmull(p0.x, a.pos.x, b.pos.x, p3.x, k, k2, k3),
      catmull(p0.y, a.pos.y, b.pos.y, p3.y, k, k2, k3),
      catmull(p0.z, a.pos.z, b.pos.z, p3.z, k, k2, k3)
    );
  }
  quat.copy(a.quat).slerp(b.quat, k);
  return true;
}

function catmull(p0, p1, p2, p3, k, k2, k3) {
  return 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k2 + (3 * p1 - p0 - 3 * p2 + p3) * k3);
}

export function canReplay() {
  const r = S.rec;
  return !!(r && r.sealed && r.frames.length > 3 && r.model && r.model.parent);
}

/** Seconds a skip button or arrow key jumps (in a flight recording, which runs to 20 minutes, FLIGHT_STEP). */
export const REPLAY_STEP = 5;
export const FLIGHT_STEP = 10;
const replayStep = () => (S.replay && S.replay.flight ? FLIGHT_STEP : REPLAY_STEP);

/**
 * Scrubbing must not become a strobe. A seek that lands just after a flash
 * (the hit's fireball light, a ditching's fuel catching, a pop) shows that
 * flash again — so dragging the bar back and forth over the hit, or tapping
 * « » quickly, would flash it as fast as a finger moves. With Reduce
 * flashing on (the default), a seek that would show a flash sooner than the
 * flash gap after the last one, in REAL time, shows it without its flash:
 * the fire and smoke are there, the light and the pop's flare are not.
 */
const REPLAY_FLASH_WINDOW = 0.5;
const _replayFlash = new FlashGate();

function wallSeconds() {
  return now() / 1000;
}

/** Replay times at which something flashes: the hit, the fuel catching at sea, each pop. */
function flashMoments(r) {
  if (r._flashes && r._flashes.n === r.fx.length) return r._flashes.t;
  // A flight recording has no crash in it: nothing flashes.
  const t = r.flight ? [] : [0];
  if (r.wreck && r.wreck.inWater) t.push(0.85);
  for (const e of r.fx) if (e.name === 'pop') t.push(e.t);
  r._flashes = { n: r.fx.length, t };
  return t;
}

/** The flash moment whose window `t` lies in, or null. */
function flashAt(r, t) {
  for (const f of flashMoments(r)) if (t >= f && t < f + REPLAY_FLASH_WINDOW) return f;
  return null;
}

/**
 * With Reduce flashing on, the crash plays without its flashes (the light and
 * the pops' flare; the fire and smoke are there) when it plays faster than
 * it happened — two flashes half a second apart come a quarter of a second
 * apart at 2x — or when the player's camera stands nearer than the orbit's
 * stood-back distance (R.near, set by the camera each frame).
 */
function calmFlashes(R) {
  return !!(FLASH.reduce && (R.speed > 1 + 1e-6 || R.near));
}

/** Set the wreck's flash (and the pops') on or off for what the replay shows now. */
function replayFlashes(R, on) {
  R.quiet = !on;
  if (R.wreck) R.wreck.flashScale = on ? 1 : 0;
}

const _rp = new THREE.Vector3();
const _rq = new THREE.Quaternion();
const _rm = new THREE.Matrix4();
const _rm2 = new THREE.Matrix4();
const _rlook = new THREE.Vector3();

/** Start the replay. `fromDebrief`: the crash screen is put away and comes back after. */
export function startReplay(sim, fromDebrief = false) {
  sim = sim || S.sim;
  if (!sim || !canReplay() || S.replay) return false;
  const r = S.rec;
  const pre = r.pre.length ? Math.max(r.pre[0].t, -REPLAY.pre) : 0;
  const end = Math.max(r.frames[r.frames.length - 1].t, ...r.tracks.map((tr) => (tr.frames.length ? tr.frames[tr.frames.length - 1].t : 0)));
  // Orbit round where it all ended up.
  const centre = new THREE.Vector3();
  let n = 0;
  sample(r.frames, end, _v, _q);
  centre.add(_v);
  n++;
  for (const tr of r.tracks) {
    if (tr.piece.gone || !tr.frames.length) continue;
    centre.add(tr.frames[tr.frames.length - 1].pos);
    n++;
  }
  centre.multiplyScalar(1 / n);
  const L = (SPEC && SPEC.wingSpan) || 11;
  let spread = 0;
  for (const tr of r.tracks) if (tr.frames.length) spread = Math.max(spread, tr.frames[tr.frames.length - 1].pos.distanceTo(centre));
  const radius = clamp(L * 1.4 + Math.min(spread, 120) * 0.55 + 12, 20, 160) * (FLASH.reduce ? REPLAY.backReduced : 1);
  const cam = sim.camera;
  const ang = cam ? Math.atan2(cam.position.z - centre.z, cam.position.x - centre.x) : 0;
  // The airframe may have gone under and been put away since (the crash
  // screen offers the replay for two minutes, the sink hides it after one):
  // the replay shows it all the same, and puts it away again after.
  S.replay = {
    t: pre, start: pre, end, centre, radius, ang, fromDebrief, saved: new Map(), fov: cam ? cam.fov : 60, model: r.model, modelVisible: r.model.visible,
    paused: false,
    fxCursor: 0,
    fxSnap: null,
    wreck: null,
    wreckSnap: null,
    wreckT: null,
    seeks: 0,
    quiet: false,
    // The player's (./breakup/replay-player.js): the pace (x real time), its camera standing close, holding the end.
    speed: REPLAY.speed,
    near: false,
    hold: false,
    // Where the airframe lies in the live world: poseAt moves it, and closing early left it there (R2).
    livePose: { pos: r.model.position.clone(), quat: r.model.quaternion.clone(), matrix: r.model.matrix.clone(), auto: r.model.matrixAutoUpdate },
  };
  const R = S.replay;
  // The live fire and smoke, and the game's wreck, are put aside for the duration.
  if (S.fx && typeof S.fx.snapshot === 'function') {
    R.fxSnap = S.fx.snapshot();
    S.fx.clear();
  }
  const wreck = sim.wreck;
  if (wreck && typeof wreck.snapshot === 'function' && typeof wreck.step === 'function') {
    R.wreck = wreck;
    R.wreckSnap = wreck.snapshot();
    wreck.held = true;
  }
  r.model.visible = true;
  // Pieces the recording never saw (none, normally) stay where they lie.
  seekReplay(sim, pre);
  loadReplayPlayer().catch(() => {});
  if (fromDebrief && sim.menus && typeof sim.menus.hide === 'function') sim.menus.hide();
  showLabel(true);
  S.stats.replays++;
  return true;
}

/**
 * Play a FLIGHT RECORDING (./flight-recorder.js) in the same player: the
 * aeroplane along its recorded path through the world as it is now, with
 * every camera, the timeline, the paces and the video. `F` is
 *   { frames: [{ t, pos, quat, cut? }] (frames.smooth: a curve through them),
 *     model, ghost (true: a model built for it, added to the scene for the
 *     while and the flying one hidden), span, typeId, title, onEnd() }.
 * In flight the game is held (state 'paused', no pause card) and given back
 * as it was; behind a crash card or the pause card, that card comes back.
 * The crash's own recording is put aside and given back too.
 */
export function startFlightReplay(sim, F) {
  sim = sim || S.sim;
  const frames = F && F.frames;
  if (!sim || S.replay || !frames || frames.length < 2 || !F.model) return false;
  const st = sim.state;
  if (st !== 'flying' && st !== 'paused' && st !== 'debrief') return false;
  const model = F.model;
  const end = frames[frames.length - 1].t;
  const L = F.span || (SPEC && SPEC.wingSpan) || 11;
  const cam = sim.camera;
  const live = sim.model || null;
  S.replay = {
    flight: F, recAside: S.rec, state: st, live, liveVisible: live ? live.visible : true,
    hud: !!(sim.hud && sim.hud.enabled !== false),
    t: 0, start: 0, end, centre: frames[0].pos.clone(), radius: clamp(L * 1.6 + 14, 20, 90), ang: cam ? Math.atan2(cam.position.z - frames[0].pos.z, cam.position.x - frames[0].pos.x) : 0,
    fromDebrief: st === 'debrief', saved: new Map(), fov: cam ? cam.fov : 60, model, modelVisible: model.visible,
    paused: false, fxCursor: 0, fxSnap: null, wreck: null, wreckSnap: null, wreckT: null, seeks: 0, quiet: false,
    speed: 1, near: false, hold: false,
    livePose: { pos: model.position.clone(), quat: model.quaternion.clone(), matrix: model.matrix.clone(), auto: model.matrixAutoUpdate },
  };
  S.rec = { flight: F, t0: 0, seed: 0, reason: '', model, pre: [], frames, tracks: [], fx: [], wreck: null, acc: 0, done: true, sealed: true, at: Date.now() };
  if (F.ghost) {
    if (sim.scene && !model.parent) sim.scene.add(model);
    if (live) live.visible = false;
  }
  model.visible = true;
  // Whatever is burning in the live world stays put aside while it plays.
  if (S.fx && typeof S.fx.snapshot === 'function') {
    S.replay.fxSnap = S.fx.snapshot();
    S.fx.clear();
  }
  if (st === 'flying') sim.state = 'paused';
  if (sim.hud && typeof sim.hud.setVisible === 'function') sim.hud.setVisible(false);
  if (sim.menus && sim.menus.current && typeof sim.menus.hide === 'function') sim.menus.hide();
  seekReplay(sim, 0);
  loadReplayPlayer().catch(() => {});
  showLabel(true);
  S.stats.replays++;
  return true;
}

export function endReplay(sim, showDebriefAgain = true) {
  const R = S.replay;
  if (!R) return;
  S.replay = null;
  showLabel(false);
  if (R.flight) {
    // The crash's own recording back, the flying aeroplane back, the game where it was.
    S.rec = R.recAside;
    if (R.flight.ghost && R.model && R.model.parent) R.model.parent.remove(R.model);
    if (R.live) R.live.visible = R.liveVisible;
    const g = sim || S.sim;
    if (g && R.state === 'flying' && g.state === 'paused') {
      g.state = 'flying';
      if (g.clock && typeof g.clock.getDelta === 'function') g.clock.getDelta();
    }
    if (g && g.hud && typeof g.hud.setVisible === 'function' && R.hud && g.state === 'flying') g.hud.setVisible(true);
    // Keys pressed while it played are not the aeroplane's.
    if (g && g.input && g.input.pressedThisFrame && typeof g.input.pressedThisFrame.clear === 'function') g.input.pressedThisFrame.clear();
  }
  if (R.model) {
    R.model.visible = R.modelVisible;
    // The airframe back where it lies (the replay posed it at whatever time it was closed on).
    const L = R.livePose;
    if (L) {
      R.model.position.copy(L.pos);
      R.model.quaternion.copy(L.quat);
      if (!L.auto) R.model.matrix.copy(L.matrix);
      R.model.matrixWorldNeedsUpdate = true;
      R.model.updateMatrixWorld(true);
    }
  }
  if (S.scars) S.scars.showUpTo(Infinity);
  // Pieces back where their bodies are.
  for (const p of S.pieces) {
    p.group.position.copy(p.body.pos);
    p.group.quaternion.copy(p.body.quat);
    p.group.visible = true;
  }
  // The live fire and smoke back, and the wreck — unless a restart has cleared it meanwhile (then it owns it).
  if (S.fx && R.fxSnap && typeof S.fx.restore === 'function') S.fx.restore(R.fxSnap);
  if (R.wreck) {
    if (R.wreck.held) R.wreck.restore(R.wreckSnap);
    R.wreck.held = false;
    R.wreck.flashScale = 1;
  }
  if (S.fx) S.fx.noFlare = false;
  sim = sim || S.sim;
  if (sim && sim.camera) {
    sim.camera.fov = R.fov;
    sim.camera.updateProjectionMatrix();
  }
  if (sim && sim.rig) sim.rig.initialised = false;
  if (R.fromDebrief && showDebriefAgain && sim && sim.menus && S.lastDebrief && sim.state === 'debrief') {
    try {
      sim.menus.showDebrief(S.lastDebrief);
    } catch (e) {
      /* the debrief screen will come back on the next crash */
    }
  }
  if (R.flight && typeof R.flight.onEnd === 'function') {
    try {
      R.flight.onEnd(showDebriefAgain);
    } catch (e) {
      /* the recorder's card is its own business */
    }
  }
}

/** Pause or resume the replay. Returns the new paused state, or null when nothing is playing. */
export function pauseReplay(sim, on) {
  const R = S.replay;
  if (!R) return null;
  R.paused = on == null ? !R.paused : !!on;
  syncBar();
  return R.paused;
}

/**
 * Jump to replay time `t` (seconds from the hit; negative before it) and
 * rebuild the world as it was then: the airframe and the pieces from their
 * tracks, the effects from the recorded events played again up to `t`, the
 * wreck run again from the hit. Forwards or back, the same answer.
 */
export function seekReplay(sim, t) {
  const R = S.replay;
  if (!R) return false;
  sim = sim || S.sim;
  const from = R.t;
  R.t = clamp(Number(t) || 0, R.start, R.end);
  R.seeks++;
  const r = S.rec;
  const f = r ? flashAt(r, R.t) : null;
  const calm = calmFlashes(R);
  if (f === null) replayFlashes(R, !calm);
  else if (calm) replayFlashes(R, false);
  else if (flashAt(r, from) !== f) replayFlashes(R, !FLASH.reduce || _replayFlash.allow(wallSeconds()));
  // A flight recording has no effects and no wreck to rebuild (and twenty minutes of nothing to step through).
  if (!R.flight) {
    if (S.fx) S.fx.noFlare = !!R.quiet;
    fxSeek(R.t);
    if (S.fx) S.fx.noFlare = false;
    wreckSeek(R.t);
  }
  poseAt(R.t);
  if (S.bldg && r && !R.flight) S.bldg.pose(r.t0 + R.t);
  syncBar();
  return true;
}

/** Step the break-up effects by dt in slices their integrator is happy with (it clamps a step at 0.1 s). */
function stepFx(dt) {
  if (!S.fx) return;
  let left = dt;
  while (left > 1e-6) {
    const h = Math.min(1 / 30, left);
    S.fx.update(h, S.sim && S.sim.camera);
    left -= h;
  }
}

/** Emit every recorded effect up to time t, in order, from where the cursor stands. */
function fxEmitUpTo(t) {
  const R = S.replay;
  const r = S.rec;
  if (!R || !r || !S.fx) return;
  const ev = r.fx;
  while (R.fxCursor < ev.length && ev[R.fxCursor].t <= t) {
    const e = ev[R.fxCursor++];
    try {
      S.fx[e.name](...e.args);
    } catch (err) {
      /* an effect that cannot be played again is left out */
    }
  }
}

/** The effects as they were at time t: cleared, then every event up to t played again with the time between them run. */
function fxSeek(t) {
  const R = S.replay;
  const r = S.rec;
  if (!R || !r || !S.fx) return;
  S.fx.clear();
  R.fxCursor = 0;
  if (t < 0) return;
  let at = 0;
  const ev = r.fx;
  /*
   * The effects draw their sparks' and dust's lives and speeds from Math.random (breakup/fx.js): sought
   * twice to the same moment the dust was a different dust, and whether any of it was still in the air
   * near its end a toss of a coin (the replay QA's "the same world at the same time", now and then). A
   * seek deals them from the crash's own seed, as the wreck is (wreckSeek): the same time, the same world.
   */
  const dice = Math.random;
  Math.random = seeded(((r.wreck && r.wreck.seed) || 1) ^ 0x2f6e2b1);
  try {
    while (R.fxCursor < ev.length && ev[R.fxCursor].t <= t) {
      const e = ev[R.fxCursor];
      if (e.t - at > 1 / 60) {
        stepFx(e.t - at);
        at = e.t;
      }
      fxEmitUpTo(e.t);
    }
    if (t - at > 1e-6) stepFx(t - at);
  } finally {
    Math.random = dice;
  }
}

/**
 * The game's wreck as it was at time t: hidden before the hit; from the hit,
 * started again with what it was started with (the same random numbers each
 * time) and stepped to t — forwards from where it stands, or from the start
 * when t is behind it.
 */
function wreckSeek(t) {
  const R = S.replay;
  const r = S.rec;
  const w = R && R.wreck;
  if (!w || !r || !r.wreck) return;
  if (t < 0) {
    w.hide();
    R.wreckT = null;
    return;
  }
  if (R.wreckT == null || t < R.wreckT) {
    w.start(r.wreck.pos, r.wreck.vel, r.wreck.inWater, seeded(r.wreck.seed));
    if (S.hushed && w.hush) w.hush();
    R.wreckT = 0;
  }
  let guard = 0;
  const follows = typeof w.follow === 'function' && r.frames.length > 1;
  while (R.wreckT < t - 1e-6 && guard++ < 4000) {
    const h = Math.min(1 / 30, t - R.wreckT);
    // The wreck followed the sliding airframe live; it follows the recording of it here.
    if (follows && sample(r.frames, R.wreckT, _rp, _rq)) w.follow(_rp);
    w.step(h);
    R.wreckT += h;
  }
}

/** The airframe and every piece where the recording has them at time t. Allocates nothing. */
/** The airframe's pose in the recording at replay time t (before the hit from the moments kept before it). */
function airframeAt(t, pos, quat) {
  const r = S.rec;
  if (!r) return false;
  if (t < 0 && r.pre.length) {
    if (!sample(r.pre, t, pos, quat) || t > r.pre[r.pre.length - 1].t) {
      // Between the last kept moment and the hit itself.
      const a = r.pre[r.pre.length - 1];
      const b = r.frames[0];
      const k = clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
      pos.copy(a.pos).lerp(b.pos, k);
      quat.copy(a.quat).slerp(b.quat, k);
    }
    return true;
  }
  return sample(r.frames, t, pos, quat);
}

function poseAt(t) {
  const r = S.rec;
  if (!r || !r.model) return;
  airframeAt(t, _rp, _rq);
  const model = r.model;
  if (model.matrixAutoUpdate) {
    model.position.copy(_rp);
    model.quaternion.copy(_rq);
    model.updateMatrixWorld(true);
  } else {
    const sc = model.getWorldScale(_s);
    model.matrix.compose(_rp, _rq, sc);
    model.matrixWorldNeedsUpdate = true;
    model.updateMatrixWorld(true);
  }
  // Each piece: on the airframe until its moment, then along its track; one born later (not off this
  // airframe — something else hit, a wreck left at sea) is not there yet before its moment.
  _rm.compose(_rp, _rq, _s.set(1, 1, 1));
  for (const tr of r.tracks) {
    const p = tr.piece;
    if (p.gone) continue;
    if (!tr.attach && t < tr.born) {
      p.group.visible = false;
      continue;
    }
    if (t < 0 && tr.attach) _rm2.multiplyMatrices(_rm, tr.attach).decompose(p.group.position, p.group.quaternion, _s);
    else sample(tr.frames, t, p.group.position, p.group.quaternion);
    p.group.visible = true;
  }
}

function playReplay(sim, dt) {
  const R = S.replay;
  const r = S.rec;
  if (!R || !r) return;
  if ((sim.state !== 'flying' && sim.state !== 'debrief' && !(R.flight && sim.state === 'paused')) || !r.model || !r.model.parent) {
    endReplay(sim, true);
    return;
  }
  if (!R.paused) {
    const adv = dt * R.speed;
    const was = flashAt(r, R.t);
    R.t += adv;
    const f = flashAt(r, R.t);
    const calm = calmFlashes(R);
    if (f === null) replayFlashes(R, !calm);
    else if (f !== was) {
      // Played into a flash: it shows (the recording's own pace or slower), and counts as the last one.
      replayFlashes(R, !calm);
      if (FLASH.reduce && !calm) _replayFlash.last = wallSeconds();
    } else if (calm) replayFlashes(R, false);
    if (R.t > R.end + 0.4) {
      // The player holds the last frame while it records or the video panel is open (and at the end of a
      // flight recording, like any video: play goes round again); otherwise the replay is over.
      if (!R.hold && !R.flight) {
        endReplay(sim, true);
        return;
      }
      R.t = R.end;
      R.paused = true;
    }
    // Forwards: the effects whose moment has come, then the ones alive move on; the wreck steps to the same time.
    if (!R.flight) {
      if (S.fx) S.fx.noFlare = !!R.quiet;
      fxEmitUpTo(R.t);
      stepFx(adv);
      if (S.fx) S.fx.noFlare = false;
      wreckSeek(Math.min(R.t, R.end));
    }
  }
  const t = Math.min(R.t, R.end);
  poseAt(t);
  if (S.scars && !R.flight) S.scars.showUpTo(t);
  if (S.bldg && S.rec && !R.flight) S.bldg.pose(S.rec.t0 + t);
  // The camera, orbiting — from the airframe towards where it all ended up — unless the player has another one chosen.
  const cam = sim.camera;
  if (cam) {
    if (!R.paused) R.ang += dt * 0.32;
    // The orbit drifts towards where it all ended up; a flight recording's stays on the aeroplane.
    _rlook.copy(_rp);
    if (!R.flight) _rlook.lerp(R.centre, clamp((t - R.start) / Math.max(0.5, R.end - R.start), 0, 1) * 0.6);
    if (PL.mod && PL.mod.camera(sim, R, t, dt, _rp, _rq, _rlook)) {
      syncBar();
      return;
    }
    R.near = false;
    const x = _rlook.x + Math.cos(R.ang) * R.radius;
    const z = _rlook.z + Math.sin(R.ang) * R.radius;
    let y = Math.max(_rlook.y, surface(_rlook.x, _rlook.z, {}).y) + R.radius * 0.38 + 2;
    const g = surface(x, z, {}).y;
    if (y < g + 4) y = g + 4;
    cam.position.set(x, y, z);
    cam.lookAt(_rlook);
    cam.fov = 55;
    cam.updateProjectionMatrix();
  }
  syncBar();
}

/* ---- the replay's own screen: the player (./breakup/replay-player.js) ---- */

/**
 * The player — the bar, the cameras, the video — is its own module, fetched
 * when there is a replay to watch (the crash screen offering one, or a
 * replay starting): nothing of it is in the first load. Until it is here the
 * replay plays with the orbiting camera and no bar.
 */
const PL = { mod: null, p: null };
const PLAYER_API = {
  S, REPLAY, FLASH, seek: seekReplay, pause: pauseReplay, end: endReplay, airframeAt, flashMoments, surface, isKey, keyName, extLayer,
  step: replayStep,
  span: () => (SPEC && SPEC.wingSpan) || 11,
};
export function loadReplayPlayer() {
  if (!PL.p) {
    PL.p = import('./breakup/replay-player.js').then((m) => {
      m.attach(PLAYER_API);
      PL.mod = m;
      if (S.replay) showLabel(true);
      return m;
    });
    PL.p.catch(() => { PL.p = null; });
  }
  return PL.p;
}

function syncBar() {
  if (PL.mod && S.replay) PL.mod.sync();
}

function showLabel(on) {
  try {
    // The replay's bar sits where the radio subtitle and the coach do: the
    // tower's "we have lost sight of you" ran under the buttons (w16-tom).
    // They step out while it plays (styles/main.css, html.is-replaying).
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.toggle('is-replaying', !!on);
    if (PL.mod) PL.mod.show(on, S.sim);
    else if (on) loadReplayPlayer().catch(() => {});
  } catch (e) {
    /* no page: the replay still plays */
  }
}

/**
 * The replay's own keys, only while one plays (registry actions, so Settings
 * can move them; their defaults share Space, the arrows, Esc and a few
 * letters with flying, which is a designed share: they listen only while a
 * replay is on). Returns true when the key was one of them.
 */
const REPLAY_KEYS = ['replayPause', 'replayBack', 'replayForward', 'replayClose', 'replayCamera', 'replaySlower', 'replayFaster', 'replayHideUi', 'replayVideo'];
function replayKey(sim, code) {
  if (!S.replay) return false;
  if (PL.mod && PL.mod.key(sim, code)) return true;
  if (isKey(sim, 'replayPause', code)) {
    pauseReplay(sim);
    return true;
  }
  if (isKey(sim, 'replayBack', code)) {
    seekReplay(sim, S.replay.t - replayStep());
    return true;
  }
  if (isKey(sim, 'replayForward', code)) {
    seekReplay(sim, S.replay.t + replayStep());
    return true;
  }
  if (isKey(sim, 'replayClose', code)) {
    endReplay(sim, true);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */

function ensureListener(sim) {
  const ac = sim && sim.aircraft;
  if (!ac || S.listenedOn === ac || typeof ac.on !== 'function') return;
  S.listenedOn = ac;
  ac.on(EVENTS.CRASH, onCrash);
  ac.on(EVENTS.DAMAGE, onDamage);
}

/** The crash screen gets a "Watch the replay" button while there is one to watch. */
function wrapDebrief(sim) {
  const menus = sim && sim.menus;
  if (!menus || typeof menus.showDebrief !== 'function' || menus.showDebrief.__breakup) return;
  const orig = menus.showDebrief;
  const wrapped = function (opts) {
    let o = opts;
    // A replay is playing: the crash screen waits for it to finish.
    if (S.replay && live()) {
      S.lastDebrief = opts;
      S.replay.fromDebrief = true;
      return undefined;
    }
    try {
      S.lastDebrief = opts;
      if (live() && o && canReplay() && Date.now() - S.rec.at < 120000 && Array.isArray(o.actions) && !o.actions.some((a) => a && a.breakupReplay)) {
        loadReplayPlayer().catch(() => {});
        // The key is a tooltip, not part of the label (Clear Air: no key hints in button words).
        o = { ...o, actions: [...o.actions, { label: 'Watch the replay', title: sim.touch ? '' : `Watch the replay (key: ${keyName('crashReplay', sim)})`, breakupReplay: true, onClick: () => startReplay(sim, true) }] };
      }
    } catch (e) {
      o = opts;
    }
    return orig.call(this, o);
  };
  wrapped.__breakup = true;
  menus.showDebrief = wrapped;
}

/* ------------------------------------------------------------------ *
 * The crash card waits for the wreck (./breakup/crash-view.js)
 * ------------------------------------------------------------------ */

/** Somebody is flying it, and the crash is the real one: no cartoon, no mayday's ending, not an empty aeroplane. */
function viewWanted(sim) {
  if (COMIC.on || S.replay || !sim.aircraft || !sim.aircraft.crashed || sim.mode === 'drive' || sim.riding || sim.state !== 'flying') return false;
  if (sim.bracing || sim.braceRescueT || sim.braceOwnsEnding) return false;
  try {
    const k = extKeyContext(sim);
    if (k === 'foot' || k === 'chute') return false;
  } catch (e) {
    return false;
  }
  return true;
}

/** Sea, here: not the Farlands' void (a height far under any sea bed, with the sea plane switched off), and not ground. */
export function seaHere(x, z) {
  const h = heightAt(x, z);
  return h < 0 && h > SEA_DEEPEST && !platformAt(x, z);
}
const SEA_DEEPEST = -400;

function viewKind(sim) {
  if (!viewWanted(sim)) return null;
  const ac = sim.aircraft;
  // A man in a T-pose stays on the water, in sight (the wreck that goes down is an aeroplane).
  if (S.sink && seaHere(ac.pos.x, ac.pos.z) && !(sim.aircraftType && sim.aircraftType.id === 'tpose')) return 'sink';
  if (S.hull && !S.hull.water && !S.hull.body.wet && !S.hull.body.sleeping && S.hull.body.vel.length() > VIEW.stopped * 1.5) return 'slide';
  return null;
}

function wreckNow(w) {
  const sim = S.sim;
  const ac = sim && sim.aircraft;
  if (!ac) return;
  const h = S.hull;
  const k = S.sink;
  const L = k ? k.L : h ? Math.max(h.body.size.x, h.body.size.z) : 12;
  w.x = ac.pos.x;
  w.y = ac.pos.y;
  w.z = ac.pos.z;
  w.L = L;
  w.speed = h ? h.body.vel.length() : 0;
  w.sliding = !!h && !h.body.sleeping;
  w.floor = k && k.dive ? heightAt(w.x, w.z) : NaN;
  w.top = k && k.last && k.last.highest != null ? ac.pos.y + k.last.highest : ac.pos.y + (k ? k.top : 3);
  w.aground = !!(k && k.last && k.last.phase === 'aground');
  w.closing = !!(k && k.dive && k.dive.t >= k.dive.wait);
}

function startView(sim, kind, show) {
  S.view = new CrashView(sim, { kind, show, wreck: wreckNow, ready: underReady });
  S.stats.views = (S.stats.views || 0) + 1;
  if (kind === 'sink') {
    const k = S.sink;
    // Shallower than the wreck is tall: it goes down until it sits on the bottom, and that is the end of it.
    if (k) k.diving = true;
    for (const p of S.pieces) if (p.owner === 'player') p.body.deep = true;
    openUnderwater(sim);
  }
}

/** A wreck sliding on land, watched by SlideLens from its first frame (the card's CrashView only starts at 2.2 s). */
function slideCamera(sim, dt, camera) {
  if (!S.slideLens) {
    const h = S.hull;
    const ac = sim.aircraft;
    const res = S.lastRes;
    // No body of ours on hard ground with Reduce flashing (hullWanted): the pack's own, sliding just the same.
    const packs = !h && sim.model && sim.model.userData.fleetBridge && res && res.plan && res.plan.mode && SLIDE_MODES.has(res.plan.mode.mode) && hardGround(ac.pos);
    const going = h ? !h.water && !h.body.wet && !h.body.sleeping && h.body.vel.length() > VIEW.stopped * 1.5 : packs && ac.vel.length() > VIEW.stopped * 1.5;
    if (!going || !viewWanted(sim) || sim.rig.mode === 'flyby') return false;
    S.slideLens = new SlideLens(sim, wreckNow, (x, z) => Math.max(0, heightAt(x, z)));
  }
  return S.slideLens.update(dt, camera);
}

function stepView(sim, dt) {
  const v = S.view;
  if (!v) return;
  v.step(dt);
  if (v.ended && !v.parked) S.view = null;
}

/** The game's crash card, which waits while there is a wreck to watch. */
function wrapCrashCard(sim) {
  if (typeof sim.showCrashDebrief !== 'function' || sim.showCrashDebrief.__breakup) return;
  const orig = sim.showCrashDebrief;
  const wrapped = function (reason, ...rest) {
    let kind = null;
    try {
      kind = live() && !S.view ? viewKind(this) : null;
    } catch (e) {
      kind = null;
    }
    const show = () => orig.call(this, reason, ...rest);
    if (!kind) return show();
    startView(this, kind, show);
    return undefined;
  };
  wrapped.__breakup = true;
  sim.showCrashDebrief = wrapped;
}

/* ------------------------------------------------------------------ *
 * Under the sea: lazy. Nothing of it is fetched until a wreck is going down
 * or a camera has gone under, and it is thrown away with the flight.
 * ------------------------------------------------------------------ */

const U = { mod: null, loading: null, env: null, seen: 0, loads: 0, opens: 0, closes: 0, want: false };

/** Fetch it, no more. At the crash, so that a slow network has the whole of the way down to bring it in. */
function fetchUnderwater() {
  if (!U.loading) {
    U.loads++;
    U.loading = import('./underwater/index.js').catch((e) => {
      console.warn('[breakup] the sea bed did not load', e);
      U.loading = null;
      return null;
    });
  }
  return U.loading;
}

/** Is the sea bed there to go down to? The lens does not go under until it is: there is only a void without it. */
function underReady() {
  return !!U.env && !U.heldBack;
}

function openUnderwater(sim) {
  U.want = true;
  if (U.env) return U.env;
  fetchUnderwater().then((mod) => {
    U.mod = mod;
    if (!mod || !U.want || U.env || !S.sim || !S.sim.scene) return;
    const a = sim.aircraft;
    U.opens++;
    U.env = new mod.Underwater(S.sim, {
      quality: S.quality,
      keep: [sim.model, S.group],
      focus: a ? a.pos : null,
    });
    const v = U.lastVel;
    if (a && v) U.env.layDebris(a.pos.x, a.pos.z, v.x, v.z, S.seed % 97);
  });
  return null;
}

function closeUnderwater() {
  U.want = false;
  if (U.env) {
    U.env.dispose();
    U.closes++;
  }
  U.env = null;
  U.seen = 0;
}

function stepUnderwater(sim, dt) {
  const env = U.env;
  const cam = sim.camera;
  if (!env || !cam) return;
  const ac = sim.aircraft;
  env.update(dt, cam, ac ? ac.pos : null, S.sink && S.sink.dive ? S.sink.dive : null);
  // Nothing going down and the lens long since out of the water: it is not wanted any more.
  if (S.sink || S.view || cam.position.y < 1) U.seen = 0;
  else if ((U.seen += dt) > 3) closeUnderwater();
}

function wrapUpdate(sim) {
  if (typeof sim.update !== 'function' || sim._breakupClock) return;
  const inner = sim.update;
  sim._breakupClock = true;
  sim.update = function updateWithBreakup(dt, ...rest) {
    if (!live()) return inner.call(this, dt, ...rest);
    try {
      return frame(this, dt, inner, rest);
    } catch (err) {
      // Whatever went wrong here, the game's own frame must still run.
      if (!S.warned) console.warn('[breakup] frame failed; carrying on without it:', err);
      S.warned = true;
      S.slow.left = 0;
      S.slow.ease = 0;
      // A replay that broke is CLOSED, not dropped: dropped, the game stayed held with no HUD behind a
      // player that would not go away (html.is-replaying, which hides the recorder's card too).
      if (S.replay) {
        try {
          endReplay(this, true);
        } catch (e) {
          /* the least of it, below */
        }
        if (S.replay && S.replay.model) S.replay.model.visible = S.replay.modelVisible;
        S.replay = null;
        showLabel(false);
      }
      return inner.call(this, dt, ...rest);
    }
  };
}

registerExtension({
  id: 'breakup',

  actions: {
    crashReplay: {
      label: 'Instant replay of your crash (the camera orbits the wreck)',
      group: 'View',
      ctx: ['plane', 'heli'],
      default: ['Backquote'],
    },
    // While a replay plays only (the bar at the bottom has a button for each).
    replayPause: { label: 'Instant replay: pause / play', group: 'View', ctx: ['plane', 'heli'], default: ['Space'] },
    replayBack: { label: `Instant replay: back ${REPLAY_STEP} seconds`, group: 'View', ctx: ['plane', 'heli'], default: ['ArrowLeft'] },
    replayForward: { label: `Instant replay: forward ${REPLAY_STEP} seconds`, group: 'View', ctx: ['plane', 'heli'], default: ['ArrowRight'] },
    replayClose: { label: 'Instant replay: close', group: 'View', ctx: ['plane', 'heli'], default: ['Escape'] },
    replayCamera: { label: 'Instant replay: next camera (orbit, chase, cockpit, tower, free look)', group: 'View', ctx: ['plane', 'heli'], default: ['KeyC'] },
    replaySlower: { label: 'Instant replay: slower', group: 'View', ctx: ['plane', 'heli'], default: ['Comma'] },
    replayFaster: { label: 'Instant replay: faster', group: 'View', ctx: ['plane', 'heli'], default: ['Period'] },
    replayHideUi: { label: 'Instant replay: hide / show the controls', group: 'View', ctx: ['plane', 'heli'], default: ['KeyH'] },
    replayVideo: { label: 'Instant replay: save it as a video', group: 'View', ctx: ['plane', 'heli'], default: ['KeyV'] },
    crashSkip: { label: 'Skip to the crash card', group: 'View', ctx: ['plane', 'heli'], default: ['Space'] },
  },

  install(sim) {
    S.sim = sim;
    S.quality = (sim.settings && sim.settings.quality) || 'high';
    S.group = new THREE.Group();
    S.group.name = 'breakup:pieces';
    if (sim.scene) sim.scene.add(S.group);
    ensureListener(sim);
    wrapUpdate(sim);
    wrapDebrief(sim);
    wrapCrashCard(sim);
    onBodyHit(onSkyHit);
    // The replay key on the crash screen, where the game's keys are not listened to.
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', (ev) => {
        if (!live() || !S.sim) return;
        const t = ev.target;
        if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
        // While a replay plays, in any state: Space, the arrows and Escape are the replay's.
        if (S.replay && !ev.repeat && replayKey(S.sim, ev.code)) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          // A key sent to window itself reaches the game's input first (extensions.js says why): Esc paused the game.
          const inp = S.sim.input;
          if (inp && inp.pressedThisFrame) inp.pressedThisFrame.delete(ev.code);
          return;
        }
        // A flight recording held the game in 'paused': its pause key (moved off Esc, say) closes it, never resumes under it.
        if (S.replay && S.replay.flight && isKey(S.sim, 'pause', ev.code)) {
          endReplay(S.sim, true);
          ev.preventDefault();
          ev.stopImmediatePropagation();
          const inp = S.sim.input;
          if (inp && inp.pressedThisFrame) inp.pressedThisFrame.delete(ev.code);
          return;
        }
        if (S.sim.state !== 'debrief') return;
        if (isKey(S.sim, 'crashReplay', ev.code)) {
          if (S.replay) endReplay(S.sim, true);
          else if (!startReplay(S.sim, true)) return;
          ev.preventDefault();
          ev.stopImmediatePropagation();
        } else if (S.replay && S.replay.fromDebrief && isKey(S.sim, 'pause', ev.code)) {
          endReplay(S.sim, true);
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
      }, true);
    }
  },

  buildWorld(sim, group) {
    S.sim = sim;
    S.quality = (sim.settings && sim.settings.quality) || 'high';
    // A new world: nothing of the old one's wreck belongs in it.
    resetAll(sim);
    if (S.fx) S.fx.dispose();
    if (S.scars) S.scars.dispose();
    S.scars = null;
    if (S.bldg) S.bldg.dispose();
    S.bldg = null;
    S.fxGroup = group;
    S.fx = recordFx(new BreakupFx(group, S.quality));
    seaOnFx();
    if (SCARS.mod) S.scars = new SCARS.mod.Scars(fxParent(), S.quality);
    if (S.group && sim.scene && S.group.parent !== sim.scene) sim.scene.add(S.group);
    clearZoneCache();
    S.warmPending = true;
  },

  startMode(sim) {
    S.sim = sim;
    resetAll(sim);
    S.quality = (sim.settings && sim.settings.quality) || S.quality;
    ensureListener(sim);
    wrapDebrief(sim);
    clearZoneCache();
    S.prepAt = 0;
    S.lit = 0;
    /*
     * The shaders are warmed on the first frame of the flight, not here: the
     * aeroplane (with its landing light) and the world are all in place by
     * then, so the programs compiled are the ones the frames will use. A
     * compile of a dozen objects whose programs are already cached is a few
     * map lookups, so it is done for every flight.
     */
    S.warmPending = true;
  },

  stop(sim) {
    resetAll(sim);
  },

  update(sim) {
    S.sim = sim;
    ensureListener(sim);
    wrapDebrief(sim);
    stepVehicle(sim);
    // The fleet pack leaves what comes off to us while we are live.
    const m = sim.model;
    if (m && m.userData && m.userData.fleetBridge && !m.userData.partsOwner) m.userData.partsOwner = live;
    // A new flight in the same aeroplane, or a reset on the runway: put it back.
    const ac = sim.aircraft;
    if (ac && !ac.crashed && !ac.lost && m && isBroken(m) && !S.replay) {
      putBack(m);
      unwatch(m);
    }
    if (S.warmPending) warmShaders(sim);
    stepZoneCache(sim);
    stepCrashPrep(sim);
    // The real crash at sea has its own spray, and no fireball (a cartoon keeps the game's own).
    if (sim.wreck) sim.wreck.quietSea = !COMIC.on;
    // A lens under the sea for any reason at all (Dev mode's free look, say): it gets a sea bed, not a void.
    const cam = sim.camera;
    if (cam && cam.position.y < -0.05 && !U.env && !U.want && seaHere(cam.position.x, cam.position.z)) openUnderwater(sim);
  },

  camera(sim, dt, camera) {
    const v = S.view;
    if (S.replay) return false;
    if (v && v.camera(dt, camera)) return true;
    return !(v && v.kind === 'sink') && slideCamera(sim, dt, camera);
  },

  key(sim, code, down) {
    if (!down) return false;
    if (S.view && !S.view.ended && !S.replay && isKey(sim, 'crashSkip', code)) {
      S.view.skip();
      return true;
    }
    // The replay's own keys (handled on the window, where the crash screen's keys live too): the game must not act on them.
    if (S.replay && REPLAY_KEYS.some((a) => isKey(sim, a, code))) return true;
    if (!isKey(sim, 'crashReplay', code)) return false;
    if (S.replay) {
      endReplay(sim, true);
      return true;
    }
    if (sim.aircraft && sim.aircraft.crashed && startReplay(sim, false)) return true;
    return false;
  },

  devActions: [
    {
      label: 'Snap a wing tip off',
      hint: 'Damage on or off, takes the left outer wing as if it had clipped a tree — you keep flying and she rolls left.',
      run(sim) {
        const ac = sim && sim.aircraft;
        if (!ac || ac.crashed || sim.state !== 'flying') return;
        const hp = (SPEC.hardPoints || []).find((h) => h.part === 'leftWing');
        if (!hp) return;
        const world = hp.pos.clone().applyQuaternion(ac.quat).add(ac.pos);
        damaged(sim, { part: 'leftWing', severity: 0.6, point: world });
      },
    },
    {
      label: 'Instant replay',
      hint: 'Plays your last crash again — orbit, chase, cockpit, tower or free-look cameras, and a video to save (the ` key does the same).',
      run(sim) {
        startReplay(sim, sim && sim.state === 'debrief');
      },
    },
  ],
});

/** For the tests and the console. */
export function breakupDebug() {
  return {
    S,
    PIECE_CAP,
    SLOWMO,
    REPLAY,
    plans: S.plans.slice(),
    pieces: S.pieces.map((p) => ({ zones: p.zones.join('+'), owner: p.owner, asleep: p.body.sleeping, attached: !!p.attach, hanging: !!(p.attach && p.attach.hang), wet: p.body.wet, sunk: p.body.sunk, skips: p.body.skips, y: Math.round(p.body.pos.y * 10) / 10, x: Math.round(p.body.pos.x), z: Math.round(p.body.pos.z), engine: p.engine, fuel: p.fuel })),
    stats: { ...S.stats, alive: S.pieces.length, awake: S.pieces.filter((p) => !p.body.sleeping).length, fx: S.fx ? { ...S.fx.stats, busy: S.fx.busy } : null },
    replaying: !!S.replay,
    replay: S.replay ? { flight: !!S.replay.flight, t: S.replay.t, start: S.replay.start, end: S.replay.end, paused: S.replay.paused, speed: S.replay.speed, near: S.replay.near, quiet: S.replay.quiet, fxCursor: S.replay.fxCursor, wreckT: S.replay.wreckT, seeks: S.replay.seeks, wreckHeld: !!(S.replay.wreck && S.replay.wreck.held) } : null,
    recording: S.rec ? { t0: S.rec.t0, done: S.rec.done, sealed: S.rec.sealed, frames: S.rec.frames.length, tracks: S.rec.tracks.length, fx: S.rec.fx.length, pre: S.rec.pre.length, wreck: S.rec.wreck ? { inWater: S.rec.wreck.inWater } : null } : null,
    canReplay: canReplay(),
    hull: S.hull ? { t: Math.round(S.hull.t * 100) / 100, mode: S.hull.mode, zones: S.hull.zones.length, points: S.hull.body.hull.length / 3, speed: Math.round(S.hull.body.vel.length() * 10) / 10, dist: Math.round(S.hull.dist * 10) / 10, skips: S.hull.skips, contacts: S.hull.body.contacts, wet: S.hull.body.wet, asleep: S.hull.body.sleeping, pos: S.hull.body.pos.toArray().map((v) => Math.round(v * 10) / 10) } : null,
    attached: S.pieces.filter((p) => p.attach).map((p) => ({ zones: p.zones.join('+'), hang: p.attach.hang, release: Math.round((p.attach.release - S.crashT) * 100) / 100 })),
    seed: S.seed,
    view: S.view ? S.view.debug() : null,
    holdUnderBack: (on) => {
      U.heldBack = !!on;
    },
    under: { loads: U.loads, opens: U.opens, closes: U.closes, on: !!U.env, want: U.want, info: U.env ? U.env.debug() : null },
    scars: S.scars ? S.scars.debug() : null,
    sink: S.sink ? { dive: S.sink.dive ? { t: S.sink.dive.t, y: S.sink.dive.y, v: S.sink.dive.v, bed: S.sink.dive.bed } : null, phase: S.sink.last ? S.sink.last.phase : null, t: S.sink.t, started: S.sink.started, hidden: S.sink.hidden, floatT: S.sink.floatT, settleT: S.sink.settleT, sinkT: S.sink.sinkT, delay: S.sink.delay, heavy: S.sink.heavy, L: S.sink.L, belly: S.sink.belly, draft: S.sink.draft, inT: S.sink.settle ? S.sink.settle.inT : null, inAt: S.sink.settle ? S.sink.delay + S.sink.settle.inT : null } : null,
    rafts: S.rafts.map((r) => ({ x: Math.round(r.group.position.x), y: Math.round(r.group.position.y * 100) / 100, z: Math.round(r.group.position.z), person: !!r.person })),
    npcs: S.npcs.map((n) => ({ id: n.body.id, sinking: !!n.sink })),
    slow: { ...S.slow },
    zonesOf: (model, type) => zonesOf(S.sim, model || (S.sim && S.sim.model), type),
    zoneCache: { model: !!S.zc.model, ready: !!S.zc.asg, building: !!S.zc.job, key: S.zc.key, ms: S.zc.ms, frames: S.zc.frames, worst: S.zc.worst, hits: S.zc.hits, misses: S.zc.misses, builds: S.zc.builds },
    /** Finish the background survey now (the tests), returning whether one is ready. */
    precompute: () => {
      for (let i = 0; i < 10000 && S.sim && (S.zc.job || !S.zc.asg); i++) stepZoneCache(S.sim);
      return !!S.zc.asg;
    },
    warmShaders: () => warmShaders(S.sim),
    prep: () => ({ sea: !!SEA.mod && !!(S.fx && S.fx.sea), scars: !!S.scars, due: S.prepAt, dents: S.dents.length }),
    clearZoneCache,
    ZONE_CACHE,
    breakModel: (model, type, hit) => breakModel(S.sim, model, type, hit),
    flashMoments,
    joinPre,
    putBack: (model) => putBack(model),
    trackNpc: (body, model) => trackNpc(body, model),
    spawnRaft: (x, z, yaw, L) => spawnRaft(S.sim, x, z, yaw, L),
    npcSinks: () => S.npcs.map((n) => (n.sink ? { t: n.sink.t, phase: n.sink.last ? n.sink.last.phase : null, pitch: n.sink.last ? n.sink.last.pitch : null } : null)),
    startReplay,
    startFlightReplay,
    endReplay,
    seekReplay,
    pauseReplay,
    REPLAY_STEP,
    loadReplayPlayer,
    player: () => (PL.mod ? PL.mod.debug() : null),
  };
}
