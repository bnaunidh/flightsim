/**
 * The captain's hands (features/copilot): a whole short trip, flown through
 * the same controls the player has.
 *
 *   start-up    the engines (aircraft-power.js quickStart, or the starter)
 *   pushback    the airport's own tug (airport-services.js), off a stand
 *   taxi        along the airfield's real taxiways (traffic/field.js: the
 *               taxiway, its connectors, the holding point and the line-up the
 *               AI traffic uses), at a walking-pace taxi — moved along the
 *               route as the tug moves you (simple, and it never runs onto
 *               the grass)
 *   take-off    the flight model: brakes on, thrust up for the clearance, the
 *               roll, rotate, climb out (tests/features/circuit-pilot.js's
 *               control law)
 *   climb, cruise, descent   the game's own Autopilot ("level" with NAV over
 *               a route of waypoints), its own instance
 *   approach    the Autopilot's approach mode to the destination runway
 *               (its approachTo: positions, intercepts, the glide path)
 *   landing     where the approach hands back: the centreline, three degrees,
 *               the flare, spoilers, reverse, brakes
 *   taxi in     off at a connector and on to a stand (or the apron, at a
 *               World Map field the world was not built round)
 *
 * Every control goes out through sim.override (main.js applies it after the
 * player's input), so nothing here touches the flight model's state except
 * the taxi, which writes the pose as the tug does. `phase` says what it is
 * doing; `resume()` picks the plan up from wherever the aeroplane is now (the
 * player handing back, a recovery done).
 */
import * as THREE from '../../vendor/three.module.js';
import { Autopilot, apSpeedLimits } from '../../flight/autopilot.js';
import { SPEC } from '../../aircraft/physics.js';
import { performanceFor } from '../../aircraft/types.js';
import { AIRPORT, ISLANDS, MAP, OBSTACLES, heightAt, isOnAnyRunway } from '../../world/terrain.js';
import { thresholdOf, landingDir } from '../../world/navfield.js';
import { airportLayout, standTaken, standFits, typeSize, NOSE_STOP } from '../../world/airport-layout.js';
import { Draft } from '../traffic/path.js';
import { buildField, lineupDraft, holdPoint, runwayFor, uTurn, uTurnWidth } from '../traffic/field.js';
import { perfFor } from '../traffic/planner.js';
import { giveWayAtReset, claimExit, exitFree } from '../traffic.js';
import { __airportServices as SVC, holdBridgeBack } from '../airport-services.js';

const KT = 0.514444;
const D2R = Math.PI / 180;
const FT = 3.28084;
const TAN3 = Math.tan(3 * D2R);
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _f = new THREE.Vector3();
const S_flare = (cap) => !!(cap.fin && cap.fin.flare);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (d) => ((((d + 540) % 360) + 360) % 360) - 180;

/*
 * Round again (the missed approach). The old way re-planned the base leg from
 * wherever she was and flew it at 1,500 ft over the field: on Fjord (800 m
 * walls either side of the runway) and Ember (a 1,000 m cone off the far end)
 * that leg is through the hills, and one go-around in three ended in them.
 * Now, as a published missed approach is flown: straight ahead on the runway's
 * heading, full power and the nose held for the speed, up to the height that
 * clears the highest ground under the way round by MISS_MARGIN — the way round
 * being whichever side and width of circuit has the lowest ground under it —
 * and down to the approach's platform only once the ground left to cross
 * allows it.
 */
/**
 * Metres short of the touchdown point where she decides about a runway that is not clear: about 170 ft up.
 * Until then she continues, as a crew told "continue approach, expect late landing clearance" does. It was
 * 2,500 m: measured over passenger flights to the small islands (v83.14), 21 arrivals in 22 went round from
 * there for a departure the tower had already sent off the runway and that was 9 to 20 s from clear of it,
 * and each time round is ten minutes.
 */
export const RUNWAY_GATE_M = 1000;
/** Seconds she holds short for an aeroplane on the runway before lining up behind it anyway. */
export const HOLD_SHORT_MAX_S = 150;
/**
 * Neither the wait lined up nor going round goes on for ever: after this many seconds lined up with somebody still
 * on the runway, or on the approach after this many times round, the tower clears it (traffic.js giveWayAtReset: whoever is
 * on it is put back at its holding point or its stand).
 */
export const LINED_UP_MAX_S = 240;
export const ROUNDS_MAX = 2;

/** Metres over the highest ground under the way round (1,000 ft). */
export const MISS_MARGIN = 300;
/** Half the width (m) of the strip of ground looked at under a leg. */
export const MISS_HALF = 1200;
/** How far out (m) the downwind leg may be flown, the tightest first. */
export const MISS_OFFS = Object.freeze([4000, 6500, 9000]);
/** The approach's platform over the field (m): the Autopilot's own 1,500 ft. */
const PLATFORM = 460;
/** As high as the Autopilot will be asked to go (its dial stops at 12,000 ft). */
const MISS_TOP = 3600;

/*
 * The way in (2026-12-23). She flew every final at three degrees to whichever end the wind chose, and looked at no
 * ground on it. Measured on v83.14 + the approach fix (496 arrivals, every island map): Cape Vessel 16 in 16 flown
 * into West Head, 1.4 km short of runway 09 (the three degree line is 10 m under its top; 27 is refused by the
 * Autopilot, so every arrival came this way); Firewatch 16 in 16 (both ends refused, and "landing" from 12 km out);
 * Cullen 2 in 16 (27 refused, 09 taken with 28 kt behind: over the tyres' speed at the touchdown).
 *
 * Now each end is surveyed (finalTan): the least slope of a straight final that clears the ground under it. Three
 * degrees where that will do (every field that worked: unchanged); steeper where it must be (Cape 09 4.2-5.1, Cullen
 * 27 4.4-4.8, Cape 27 5.6-6.0), aimed further down the runway if that helps and the runway left is enough to stop on.
 * An end is not flown if it needs more than FINAL_MAX or SINK_MAX at the speed over the ground, if the wind behind is
 * over TAIL_MAX_KT or would put her over the tyres' speed, or if she could not stop on what is left. The end the wind
 * chooses if it can be flown, else the other; neither: there is no way in (Firewatch, for everything she flies).
 */
/** The steepest final she flies (tan; London City's is 5.5 degrees) and the most she comes down at on one (m/s). */
export const FINAL_MAX = Math.tan(6 * D2R);
export const FINAL_CLEAN = Math.tan(4.5 * D2R);
export const SINK_MAX = 5;
/** The most wind behind her she lands with (kt). */
export const TAIL_MAX_KT = 15;
/** Changes of runway end in the air before a wind that keeps moving counts as no way in. */
export const END_TURNS_MAX = 2;
/**
 * A final that needs no more than this (tan) with FINAL_THIN's margin is flown as it always was: three degrees.
 * (Measured: every other map needs 3.19 or less; Cullen 09 3.47 in the game and 3.57 in the node harness, whose
 * ground differs a little at Cape and Cullen. Its 3 degree final cleared the ground by 2 to 4 m.)
 */
const FINAL_USUAL = Math.tan(3.35 * D2R);
/** Metres over the ground at the threshold, and more per metre out: the thin margin the usual finals have, the one a steep one is planned with. */
const FINAL_THIN = [5, 0.008];
const FINAL_CLEAR = [6, 0.01];

/**
 * The least slope (tan) of a straight final to the `dir` end of `F`, aimed `aim` m in from the threshold, that
 * clears the ground under it: by c0 m at the threshold and c1 more per metre out (40 m at most), across a lane 30 m
 * either side there and 3 m wider per 100 m out. 0 over the sea.
 */
export function finalTan(F, dir, aim, [c0, c1] = FINAL_CLEAR) {
  const x0 = F.cx - dir * (F.length / 2);
  let t = 0;
  for (let d = 0; d < 9000; d += 50) {
    const w = Math.min(150, 30 + d * 0.03);
    for (let l = -1; l < 2; l++) {
      const g = heightAt(x0 - dir * d, F.cz + l * w) - F.elev;
      if (g > 0.5) t = Math.max(t, (g + Math.min(40, c0 + c1 * d)) / (d + aim));
    }
  }
  return t;
}

/**
 * The way in to `F` for this type in this wind: { ok, dir, tan, aim, why, ends }. `why` when not ok, by the end that
 * came nearest: 'hill' (too steep a final), 'wind' (too much of it behind), 'short' (not the runway to stop on).
 * `o.tdMax`: the fastest the tyres take the ground (m/s, physics.js); `o.aim0`: her usual aiming point, m in;
 * `o.clean`: no speedbrakes (Concorde crossed the fence 10 to 17 kt fast on 4.6 to 5.6 degrees), so FINAL_CLEAN at most.
 */
export function wayIn(F, typeId, weather, { tdMax = 62, aim0 = 200, clean = false } = {}) {
  const vApp = Math.max(30, performanceFor(typeId).stallLanding * KT * 1.3);
  const w = weather || {};
  const kts = w.windSpeedKts || 0;
  const first = kts < 3 ? 1 : landingDir(w.windDirDeg ?? 90);
  const ends = [first, -first].map((dir) => {
    // The wind along the runway (kt, + on the nose).
    const head = kts * Math.cos(((w.windDirDeg ?? 90) - (dir > 0 ? 90 : 270)) * D2R);
    const gs = Math.max(20, vApp - head * KT);
    const e = { dir, head, aim: aim0, tan: TAN3, why: '' };
    let stop = (gs * gs - 121) / 6 <= F.length - aim0 + 200;
    if (finalTan(F, dir, aim0, FINAL_THIN) > FINAL_USUAL) {
      // Steep. The usual aiming point, or further in if that is still over 4.5 degrees: the first she can fly and
      // stop from under that, else the least steep one. A steep final touches down at its aiming point (the usual one
      // 100 m short of its own) and is braked at 2 m/s2, the slowest of them (measured: 2.0 to 3.5), with 50 m in
      // hand; over 5 degrees it floats, 100 m more.
      const max = clean ? FINAL_CLEAN : FINAL_MAX;
      let best = null;
      for (let aim = aim0; aim < F.length * 0.6 && !(best && best.tan < 0.0787); aim += 100) {
        const tan = Math.max(TAN3, finalTan(F, dir, aim));
        if (tan > max || gs * tan > SINK_MAX) continue;
        e.why = 'short';
        if (aim + (gs * gs - 121) / 4 + (tan > 0.0875 ? 150 : 50) <= F.length && !(best && best.tan <= tan)) best = { aim, tan };
      }
      if (best) Object.assign(e, best, { why: '' });
      else e.why = e.why || 'hill';
      // (Looked at already.)
      stop = true;
    }
    if (!e.why && (-head > TAIL_MAX_KT || gs > tdMax - 5)) e.why = 'wind';
    if (!e.why && !stop) e.why = 'short';
    return e;
  });
  const e = ends.find((q) => !q.why);
  // Why not, when neither: the wind if the wind is all that stops her (there is a way in when it is calm: it may
  // change, and she waits once round for it), else the ground.
  let why = e ? '' : (ends.find((q) => q.why === 'wind') || ends.find((q) => q.why === 'hill') || ends[0]).why;
  if (why && why !== 'wind' && kts >= 3 && wayIn(F, typeId, null, { tdMax, aim0, clean }).ok) why = 'wind';
  return { ok: !!e, ...(e || ends[0]), why, ends };
}

/** The way in to `F` for the aeroplane the game has now (SPEC) in the weather there is. */
export function wayInNow(sim, F, aim0 = 200) {
  return wayIn(F, sim.aircraftType.id, sim.weather, { tdMax: SPEC.touchdownMax || 62, aim0, clean: !SPEC.spoilers });
}

/**
 * Is a ground path clear of every building, a wing's width (`half`) each side of it, from the runway (`cz`) as far as
 * the taxiway (`twZ`)? Not beyond that: the stand, by its terminal. A building is anything standing within 6 m of
 * the ground, taken 2 m bigger all round (a hangar's wall is 1 m thick; the path's points are 3 m apart).
 */
export function pathClear(P, half, cz, twZ) {
  if (!OBSTACLES.length) return true;
  const far = Math.abs(twZ - cz) + 3;
  // Only the buildings by this part of the way: hundreds of them against every point was half a second at Gateway on a school laptop.
  let x0 = 1e9;
  let x1 = -1e9;
  for (let j = 0; j < P.n - 1; j++) {
    if (Math.abs(P.z[j] - cz) > far) continue;
    x0 = Math.min(x0, P.x[j]);
    x1 = Math.max(x1, P.x[j]);
  }
  const m = half + 2;
  const near = OBSTACLES.filter((b) => b.x1 > x0 - m && b.x0 < x1 + m && b.z1 > cz - far - m && b.z0 < cz + far + m);
  if (!near.length) return true;
  for (let j = 0; j < P.n - 1; j++) {
    if (Math.abs(P.z[j] - cz) > far) continue;
    const tx = P.x[j + 1] - P.x[j];
    const tz = P.z[j + 1] - P.z[j];
    const l = Math.hypot(tx, tz) || 1;
    const top = Math.max(0, heightAt(P.x[j], P.z[j])) + 6;
    for (let o = -half; o <= half; o += 2) {
      const x = P.x[j] - (tz / l) * o;
      const z = P.z[j] + (tx / l) * o;
      for (const b of near) {
        if (b.y0 < top && x > b.x0 - 2 && x < b.x1 + 2 && z > b.z0 - 2 && z < b.z1 + 2) return false;
      }
    }
  }
  return true;
}

/** The aeroplane's true heading now, from its attitude (degrees). */
export function headingNow(ac) {
  _f.set(0, 0, -1).applyQuaternion(ac.quat);
  return ((Math.atan2(_f.x, -_f.z) / D2R) + 360) % 360;
}

/** Put the aeroplane at (x, z) facing `hdg`, rolling at `v` m/s — as the tug's push does (airport-services.js stepPush). */
export function placeOnGround(ac, x, z, hdg, v) {
  ac.pos.x = x;
  ac.pos.z = z;
  const h = hdg * D2R;
  ac.vel.x = Math.sin(h) * v;
  ac.vel.z = -Math.cos(h) * v;
  if (ac.omega) ac.omega.set(0, 0, 0);
  const dh = wrap(hdg - headingNow(ac));
  if (Math.abs(dh) > 1e-4) {
    _q.setFromAxisAngle(UP, -dh * D2R);
    ac.quat.premultiply(_q).normalize();
  }
  // The ground assist holds the heading the pilot last chose (physics.js): this one.
  if ('_rollHeading' in ac) ac._rollHeading = hdg;
}

/**
 * A ground route followed at taxi speed: slower in the turns, stopping at its
 * end. Pure numbers; `pose(out)` is where it is.
 */
export class GroundRoute {
  constructor(path, { v0 = 0, vmax = 7, accel = 0.7, decel = 0.9, lat = 1.1, yaw = Infinity } = {}) {
    this.p = path;
    this.s = 0;
    this.v = v0;
    this.vmax = vmax;
    this.accel = accel;
    this.decel = decel;
    this.lat = lat;
    // How fast she may swing her nose round on the wheels (rad/s; perfFor's taxiYaw):
    // the captain steers like a pilot, crawling round a tight corner.
    this.yaw = yaw;
    this.i = 0;
    this.done = path.length < 0.5;
  }

  get left() {
    return this.p.length - this.s;
  }

  /** One step; `cap` caps the speed (0: hold where you are, for the traffic). */
  step(dt, cap = Infinity) {
    if (this.done) return true;
    const P = this.p;
    // The tightest turn in the next stretch, and the stop at the end.
    let k = 0;
    const look = 8 + (this.v * this.v) / (2 * this.decel);
    for (let j = this.i; j < P.n && P.s[j] < this.s + look; j++) k = Math.max(k, Math.abs(P.kappa[j]));
    let want = this.vmax;
    if (k > 1e-4) want = Math.min(want, Math.sqrt(this.lat / k), this.yaw / k);
    want = Math.min(want, Math.sqrt(2 * this.decel * Math.max(0, this.left - 0.3)));
    want = Math.max(want, Math.min(0.8, this.left));
    want = Math.min(want, cap);
    this.v = this.v < want ? Math.min(want, this.v + this.accel * dt) : Math.max(want, this.v - this.decel * 1.6 * dt);
    this.s = Math.min(P.length, this.s + this.v * dt);
    this.i = P.seek(this.s, this.i);
    if (this.left < 0.25) {
      this.s = P.length;
      this.v = 0;
      this.done = true;
    }
    return this.done;
  }

  pose(out = {}) {
    const P = this.p;
    const i = Math.min(this.i, P.n - 2);
    if (P.n < 2) {
      out.x = P.x[0];
      out.z = P.z[0];
      out.h = 0;
      return out;
    }
    const ds = P.s[i + 1] - P.s[i] || 1;
    const t = clamp((this.s - P.s[i]) / ds, 0, 1);
    out.x = P.x[i] + (P.x[i + 1] - P.x[i]) * t;
    out.z = P.z[i] + (P.z[i + 1] - P.z[i]) * t;
    const h0 = P.hdg[i] / D2R;
    const h1 = P.hdg[i + 1] / D2R;
    out.h = (h0 + wrap(h1 - h0) * t + 360) % 360;
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* The airfield on the ground                                          */
/* ------------------------------------------------------------------ */

/**
 * The ground geometry of a field the route planner can use: the loaded
 * airport's (traffic/field.js buildField), or a World Map field's own
 * pavement (its layout, in its own frame), turned into the same shape.
 */
export function groundField(dest) {
  if (!dest || dest.loaded) {
    const f = buildField();
    if (f && f.ok) {
      f.loaded = true;
      return f;
    }
    return null;
  }
  const L = dest.layout;
  if (!L || !Array.isArray(L.pavement)) return null;
  const tw = L.pavement.find((p) => p.kind === 'taxiway');
  const cons = L.pavement.filter((p) => p.kind === 'connector');
  if (!tw || !cons.length) return null;
  const twZl = (tw.z0 + tw.z1) / 2;
  const side = Math.sign(twZl) || -1;
  const hw = dest.halfWidth;
  const holdW = hw + Math.max(8, (Math.abs(twZl) - hw) * 0.45);
  const apron = L.pavement.find((p) => p.kind === 'apron');
  const half = dest.length / 2;
  return {
    ok: true,
    loaded: false,
    cx: dest.x,
    cz: dest.z,
    length: dest.length,
    halfWidth: hw,
    west: dest.x - half,
    east: dest.x + half,
    side,
    twZ: dest.z + twZl,
    holdZ: dest.z + side * holdW,
    twX0: dest.x + tw.x0,
    twX1: dest.x + tw.x1,
    connectors: cons.map((c) => dest.x + (c.x0 + c.x1) / 2).filter((x) => Math.abs(x - dest.x) < half - 30).sort((a, b) => a - b),
    r2: null,
    apron: apron ? { x: dest.x + (apron.x0 + apron.x1) / 2, z: dest.z + (apron.z0 + apron.z1) / 2 } : null,
    awayDeg: side < 0 ? 0 : 180,
  };
}

/** A free stand this type fits on (the one it came from first), or null. */
export function pickStand(typeId, prefer = null) {
  let lay;
  try {
    lay = airportLayout();
  } catch (e) {
    return null;
  }
  if (!lay || !Array.isArray(lay.stands) || !lay.stands.length) return null;
  const sz = typeSize(typeId) || {};
  const fits = (st) => {
    try {
      return !standTaken(st) && (!sz.span || standFits(st, sz.span, sz.length));
    } catch (e) {
      return !standTaken(st);
    }
  };
  if (prefer && lay.stands.includes(prefer) && fits(prefer)) return prefer;
  return lay.stands.find(fits) || null;
}

/* ------------------------------------------------------------------ */
/* The captain                                                         */
/* ------------------------------------------------------------------ */

export class Captain {
  /**
   * `C` is the session (features/copilot/index.js): say(key, slots, opts),
   * ask(taskId), isDone(taskId), radio(text). `trip`: { dir, F (the
   * destination's approach field), dest (null on an island map: back here),
   * route [{ x, z, name }], cruiseFt, standFrom }.
   */
  constructor(sim, C, trip) {
    this.sim = sim;
    this.C = C;
    this.trip = trip;
    this.phase = 'ready';
    this.t = 0;
    this.pt = 0; // seconds in this phase
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 1 };
    this.ap = new Autopilot();
    const ap = this.ap;
    // A steep final (wayIn): the Autopilot is given its slope, down to her aiming point, and not its own ground floor.
    ap.planFor = (ac) => {
      if (ap.mode !== 'approach') return Autopilot.prototype.planFor.call(ap, ac);
      const F = this.trip.F;
      return ap.approachTo(ac, F.tan ? { ...F, cx: F.cx + F.dir * F.aim } : F);
    };
    this.wp = 0;
    this.departed = false;
    this.landed = false;
    this.ground = null;
    this.flags = {};
    this.fin = null;
    this.log = [];
    const type = sim.aircraftType;
    this.typeId = type.id;
    this.perf = performanceFor(type.id);
    this.tperf = perfFor(type);
    this.vRot = this.perf.stallLanding * KT * 1.25;
    this.vApp = Math.max(30, this.perf.stallLanding * KT * 1.3);
    const L = apSpeedLimits(SPEC);
    this.vClimbK = clamp(Math.round(this.perf.stallClean * 1.55 / 5) * 5, L.lo, Math.min(L.hi, 230));
    this.vCruiseK = clamp(250, L.lo, Math.min(L.hi, 260));
    // The end she will land on, from the start (the route's last legs are to it); looked at again, and said, on the approach.
    this.pickWay(true);
  }

  note(s) {
    this.log.push(`${this.t.toFixed(0)}s ${this.phase}: ${s}`);
    if (this.log.length > (this.logMax || 80)) this.log.shift();
  }

  go(phase) {
    if (this.phase === phase) return;
    this.note(`→ ${phase}`);
    this.phase = phase;
    this.pt = 0;
  }

  get ac() {
    return this.sim.aircraft;
  }

  /* ---------------- geometry ---------------- */

  /** The departure field's approach-field record (the loaded airport), landing `dir`. */
  departureF() {
    const r = AIRPORT.runway;
    return { cx: r.cx, cz: r.cz, elev: AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir: this.trip.dir };
  }

  /* ---------------- the controls ---------------- */

  /** Every frame (after the physics). */
  update(dt) {
    const ac = this.ac;
    if (!ac || ac.crashed) return;
    this.t += dt;
    this.pt += dt;
    if (!ac.onGround) this.departed = true;
    const fn = this[`_${this.phase.replace(/-(\w)/g, (m, c) => c.toUpperCase())}`];
    if (typeof fn === 'function') fn.call(this, dt, ac);
  }

  hold(brakes = 1) {
    const o = this.out;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    o.throttle = 0;
    o.brakes = brakes;
  }

  /* ---------------- on the ground before departure ---------------- */

  _ready(dt, ac) {
    this.hold(1);
    if (this.pt > 1.5) this.go('checklist');
  }

  _checklist(dt, ac) {
    this.hold(1);
    if (this.pt < 0.2) this.C.ask('checklist');
    if (this.C.isClosed('checklist') || this.pt > 40) this.go('start');
  }

  _start(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) {
      if (ac.engineOn && !(ac.starting > 0)) {
        this.go('started');
        return;
      }
      this.C.say('start');
      this.C.startEngines();
    }
    if (ac.engineOn && !(ac.starting > 0) && this.pt > 2) this.go('started');
    else if (this.pt > 30 && !ac.engineOn) {
      // Start again: a realistic start may want its switches (aircraft-power.js); quick start puts them all on.
      this.C.startEngines();
      this.pt = 0.1;
    }
  }

  _started(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) this.C.say('started');
    if (this.pt > 3) {
      const st = SVC.standUnder ? SVC.standUnder(this.sim) : null;
      this.go(st && this.trip.field && this.trip.field.loaded ? 'push' : 'taxi-out');
    }
  }

  _push(dt, ac) {
    this.hold(0);
    const S = SVC.S;
    const f = this.flags;
    if (this.pt < dt * 1.5) {
      const st = SVC.standUnder(this.sim);
      f.pushTry = 0;
      this.C.radio('pushReq', { stand: st ? st.number : '' });
      ac.parkingBrake = false;
    }
    if (this.pt < 2.5) return;
    if (S.state === 'onStand' || S.state === 'idle') {
      if (!(f.pushTry > 0)) {
        f.pushTry = 1;
        if (!SVC.callCrew(this.sim)) {
          this.note('no ground crew here: taxiing straight out');
          this.go('taxi-out');
          return;
        }
      }
    }
    if (S.state === 'calling') SVC.crewNow(this.sim);
    if (S.state === 'serviced') {
      f.pushT = (f.pushT || 0) - dt;
      if (f.pushT <= 0) {
        f.pushT = 1.5;
        try {
          holdBridgeBack(this.sim, true);
        } catch (e) {
          /* the bridge comes away with the push anyway */
        }
        SVC.startPush(this.sim);
      }
    }
    if (S.state === 'pushed' || (this.pt > 90 && S.state !== 'pushback')) {
      ac.parkingBrake = false;
      this.C.say('pushDone');
      this.go('taxi-out');
    }
  }

  /** The route from here to the holding point of the departure runway. */
  planTaxiOut() {
    const ac = this.ac;
    const field = this.trip.field;
    const h = headingNow(ac);
    const x = ac.pos.x;
    const z = ac.pos.z;
    const perf = this.tperf;
    if (!field) return this.planStraightToRunway();
    const rw = runwayFor(field, this.trip.dir);
    const cx = rw.depConnector;
    const hp = holdPoint(field, cx, perf);
    const r = perf.taxiR || (perf.length >= 44 ? 24 : 14);
    const pts = [{ x, z, r: 0 }];
    // A little straight ahead first, on the way she points, so the route starts as she faces.
    const fx = Math.sin(h * D2R);
    const fz = -Math.cos(h * D2R);
    const onTw = Math.abs(z - field.twZ) < 6;
    const ahead = onTw ? 12 : 22;
    pts.push({ x: x + fx * ahead, z: z + fz * ahead, r: onTw ? r : 10 });
    if (!onTw) pts.push({ x: x + fx * ahead, z: field.twZ, r });
    if (hp.onTaxiway) pts.push({ x: hp.x, z: field.twZ, r: 0 });
    else {
      pts.push({ x: cx, z: field.twZ, r });
      pts.push({ x: cx, z: field.holdZ, r: 0 });
    }
    this.depConnector = cx;
    return new Draft().fillet(pts, 3, 6).finish();
  }

  /** No taxiway the planner knows: straight across to the runway's centreline at the departure end. */
  planStraightToRunway() {
    const ac = this.ac;
    const F = this.departureF();
    const thr = thresholdOf(F);
    if (this.backtrack && this.trip.field) {
      // Back down the runway to its start, turned round there (traffic/field.js uTurn, as the AI traffic backtracks).
      this.backtrack = false;
      const field = this.trip.field;
      const w = uTurnWidth(field);
      const d = new Draft(ac.pos.x, ac.pos.z);
      uTurn(d, F.dir, field.cz, w, -(field.side || -1));
      const turnAt = thr.x + F.dir * (40 + w + 12);
      d.line(turnAt, field.cz, 3);
      uTurn(d, -F.dir, field.cz, w, -(field.side || -1));
      d.line(turnAt + F.dir * 15, field.cz, 3);
      return d.finish();
    }
    const x1 = thr.x + F.dir * 60;
    const pts = [{ x: ac.pos.x, z: ac.pos.z, r: 0 }, { x: x1, z: F.cz, r: 20 }, { x: x1 + F.dir * 40, z: F.cz, r: 0 }];
    this.straightLineup = true;
    return new Draft().fillet(pts, 3, 6).finish();
  }

  _taxiOut(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      ac.parkingBrake = false;
      this.ground = new GroundRoute(this.planTaxiOut(), { vmax: this.tperf.taxi || 7, yaw: this.tperf.taxiYaw });
      this.C.say('taxi');
      if (ac.flapStep() < 1) this.C.ask('flapsTakeoff');
    }
    o.throttle = 0.22;
    o.brakes = 0;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go(this.straightLineup ? 'stabilise' : 'hold-short');
    }
  }

  followGround(dt) {
    const g = this.ground;
    const cap = this.trafficCap(g, dt);
    const done = g.step(dt, cap);
    const p = g.pose(this._pose || (this._pose = {}));
    placeOnGround(this.ac, p.x, p.z, p.h, g.v);
    return done;
  }

  /**
   * The AI traffic on the ground (features/traffic.js publishes sim.traffic):
   * anything on the route ahead within stopping distance and a wing's width
   * holds her where she is — they keep the same rule for us. Held a minute
   * nose to nose (each waiting for the other), she creeps on under the
   * collision check's ground creep (features/sky.js GROUND_MIN_CLOSING), as a
   * marshaller would wave her past.
   */
  trafficCap(g, dt) {
    const list = this.sim.traffic;
    const f = this.flags;
    if (!Array.isArray(list) || !list.length) {
      f.trafficT = 0;
      return Infinity;
    }
    const P = g.p;
    const half = this.halfSpan || (this.halfSpan = Math.max(8, ((typeSize(this.typeId) || {}).span || 30) / 2));
    const look = 25 + (g.v * g.v) / (2 * g.decel) + (this.tperf.length || 30) * 0.5;
    const ax = this.ac.pos.x;
    const az = this.ac.pos.z;
    // The nearest point of the route ahead with somebody on it (metres along it from her).
    let near = Infinity;
    // Somebody beside it, clear of her wing by a few metres (one holding short of the runway she is rolling along,
    // 44 m off its line): no reason to stop — she stopped, each waited for the other, and a minute later she went
    // through it. Past it slowly.
    let beside = false;
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (!e || !e.pos || !e.onGround) continue;
      if (Math.abs(e.pos.x - ax) > look + 80 || Math.abs(e.pos.z - az) > look + 80) continue;
      const clear = half + 16;
      // Standing still: in her way only if its nose, tail or a wing tip comes within 2 m of her wing's sweep.
      const sz = e.speed > 0.5 ? null : typeSize(e.typeId);
      const eh = (e.heading || 0) * D2R;
      const nx = sz ? Math.sin(eh) * (sz.length || 30) * 0.5 : 0;
      const nz = sz ? -Math.cos(eh) * (sz.length || 30) * 0.5 : 0;
      const wx = sz ? Math.cos(eh) * (sz.span || 30) * 0.5 : 0;
      const wz = sz ? Math.sin(eh) * (sz.span || 30) * 0.5 : 0;
      for (let j = g.i; j < P.n && P.s[j] < g.s + look; j++) {
        if (P.s[j] < g.s + 2) continue;
        const dx = e.pos.x - P.x[j];
        const dz = e.pos.z - P.z[j];
        const dist = Math.hypot(dx, dz);
        if (dist >= clear) continue;
        if (!sz || Math.min(dist, Math.hypot(dx + nx, dz + nz), Math.hypot(dx - nx, dz - nz), Math.hypot(dx + wx, dz + wz), Math.hypot(dx - wx, dz - wz)) < half + 2) {
          near = Math.min(near, P.s[j] - g.s);
          break;
        }
        beside = true;
      }
    }
    if (near === Infinity) {
      f.trafficT = 0;
      return beside ? 4 : Infinity;
    }
    // Follow, slowing to a stop a length short of it — not stop-start behind one taxiing ahead.
    const gap = Math.max(0, near - (this.tperf.length || 30) * 0.5 - 12);
    const cap = Math.sqrt(2 * g.decel * gap) * 0.8;
    if (cap > 0.5) {
      f.trafficT = 0;
      return cap;
    }
    if (!(f.trafficT > 0)) this.trafficHolds = (this.trafficHolds || 0) + 1;
    f.trafficT = (f.trafficT || 0) + dt;
    if (f.trafficT > 0.5 && !f.trafficSaid) {
      f.trafficSaid = true;
      this.C.say('trafficHold');
    }
    return f.trafficT > 60 ? 1 : 0;
  }

  _holdShort(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) this.C.radio('holdShort');
    if (!(this.pt > 4 && (this.C.isClosed('flapsTakeoff') || this.pt > 20))) return;
    /*
     * Not on to a runway somebody is on. She used to line up whoever was on it: with one backtracking towards
     * her and the exits taken, each then waited for the other for good (lined up 1,500 s, the copilot check).
     * Held short she is in nobody's way and the runway empties; it is not for ever either way.
     */
    if (this.pt < HOLD_SHORT_MAX_S && this.runwayBusy(Infinity, true, true)) {
      if (!this.flags.rwySaid) {
        this.flags.rwySaid = true;
        this.C.say('runwayBusy');
      }
      return;
    }
    this.go('lineup');
  }

  _lineup(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      const field = this.trip.field;
      const rw = runwayFor(field, this.trip.dir);
      const lu = lineupDraft(field, rw, this.tperf, this.depConnector != null ? this.depConnector : rw.depConnector);
      // From where she is (the holding point), then the planner's line-up.
      const d = new Draft(ac.pos.x, ac.pos.z);
      for (let i = 0; i < lu.draft.n; i++) d.push(lu.draft.xs[i], lu.draft.zs[i]);
      this.ground = new GroundRoute(d.finish(), { vmax: Math.min(6, this.tperf.taxi || 6), yaw: this.tperf.taxiYaw });
      this.C.say('lineup');
    }
    o.throttle = 0.2;
    o.brakes = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go('stabilise');
    }
  }

  _stabilise(dt, ac) {
    // Brakes on, thrust up: the tower's clearance (atc-director.js: lined up, real power) comes now.
    const o = this.out;
    this.hold(1);
    ac.parkingBrake = true;
    o.throttle = 0.66;
    if (this.pt < dt * 1.5) {
      this.C.say('stabilise');
      if (ac.flapStep() < 1) ac.setFlaps(1);
      // The runway's line, whichever way the line-up left her.
      const F = this.departureF();
      this.rollHdg = F.dir > 0 ? 90 : 270;
      this.rollZ = F.cz;
    }
    // Nobody on the runway ahead or about to land on it: the clearance means nothing otherwise.
    if (this.runwayBusy()) {
      o.throttle = 0.25;
      this.waitOnRunway(dt);
      if (!this.flags.rwySaid) {
        this.flags.rwySaid = true;
        this.C.say('runwayBusy');
      }
      this.pt = Math.min(this.pt, 1);
      return;
    }
    const cleared = !!(this.sim.atc && this.sim.atc.said && this.sim.atc.said.clearance);
    if ((cleared && this.pt > 3) || this.pt > 9) {
      ac.parkingBrake = false;
      this.C.say('roll');
      this.go('takeoff');
    }
  }

  _takeoff(dt, ac) {
    const o = this.out;
    const F = this.departureF();
    const cross = (ac.pos.z - this.rollZ) * (F.dir > 0 ? -1 : 1); // + left of the centreline
    const hdg = ac.heading;
    o.throttle = 1;
    o.brakes = 0;
    // Somebody on the runway ahead before rotation: stop, and wait for it (then the rest of the runway, or back round).
    if (ac.onGround && ac.ias < this.vRot * 0.85 && this.runwayBusy(Math.max(400, (ac.groundSpeed * ac.groundSpeed) / 3 + 250))) {
      this.flags.rejected = true;
      this.rejects = (this.rejects || 0) + 1;
      this.C.say('reject', null, { urgent: true });
      this.go('reject');
      return;
    }
    if (ac.onGround) {
      const want = this.rollHdg + clamp(cross * 0.6, -15, 15);
      o.yaw = clamp(wrap(want - hdg) * 0.08, -1, 1);
      o.roll = clamp(-ac.bankAngleDeg() * 0.05, -0.5, 0.5);
      o.pitch = ac.ias > this.vRot ? 0.45 : 0;
      if (!this.flags.eighty && ac.ias > 80 * KT * Math.min(1, this.vRot / (100 * KT))) {
        this.flags.eighty = true;
        this.C.say('eighty');
      }
      if (!this.flags.rotate && ac.ias > this.vRot) {
        this.flags.rotate = true;
        this.C.say('rotate');
      }
      return;
    }
    // In the air: ten degrees up, wings level on the runway's heading.
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    const want = this.rollHdg + clamp(cross * 0.05, -20, 20);
    this.bankTo(clamp(wrap(want - hdg) * 0.8, -15, 15));
    o.pitch = clamp((10 - ac.pitchAngleDeg()) * 0.05 - ac.omega.x * 0.3, -0.5, 0.6);
    if (!this.flags.positive && ac.vs > 1.5 && ac.agl > 8) {
      this.flags.positive = true;
      this.C.say('positive');
      // High ground off the end: she cannot wait twelve seconds for the wheels.
      this.C.ask('gearUp', 0, this.hillOut() ? 4 : 0);
    }
    if (ac.agl > 120) this.go('climb');
  }

  /** Ground more than 40 m over the field in the first 2 km past the end she takes off towards. */
  hillOut() {
    const F = this.departureF();
    for (let s = 200; s <= 2000; s += 100) if (heightAt(F.cx + F.dir * (F.length / 2 + s), F.cz) - F.elev > 40) return true;
    return false;
  }

  /** Stopping on the runway for traffic in the way of the take-off, then on when it has gone. */
  _reject(dt, ac) {
    const o = this.out;
    o.throttle = 0;
    o.brakes = 1;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (ac.groundSpeed > 0.5) return;
    if (this.runwayBusy(1500)) {
      this.waitOnRunway(dt);
      this.pt = 0;
      return;
    }
    if (this.pt < 3) return;
    // Enough runway left for this aeroplane? Roll from here; otherwise back round to the start of it.
    const F = this.departureF();
    const left = (F.cx + F.dir * (F.length / 2) - ac.pos.x) * F.dir;
    if (left > (this.tperf.toraNeed || 1500)) this.go('stabilise');
    else {
      this.straightLineup = true;
      this.backtrack = true;
      this.go('taxi-out');
    }
  }

  /**
   * Is the departure runway in use by the AI traffic: on it, ahead of her
   * within `ahead` metres (all of it by default; `behindToo`: behind her as
   * well, for the look before she goes on to it), or low on final to it?
   * `F`: another runway than the departure's (the one she lands on).
   */
  runwayBusy(ahead = Infinity, groundOnly = false, behindToo = false, F = this.departureF()) {
    const list = this.sim.traffic;
    if (!Array.isArray(list) || !list.length) return false;
    const ac = this.ac;
    const me = (ac.pos.x - F.cx) * F.dir;
    const half = F.length / 2;
    /*
     * How far off the centreline still counts as "on final to it": 400 m — but
     * at an international field the arrivals come down the PARALLEL runway,
     * 240 m away, and one of those is not about to be on hers. Measured at
     * Haven with the traffic there: 2 take-offs in 16 rejected, and one never
     * begun in 15 minutes, each for an arrival 240 m off on the other final.
     */
    let lat = 400;
    const more = AIRPORT.runways;
    if (Array.isArray(more)) {
      for (const p of more) {
        if (!p || !Number.isFinite(p.cz) || Math.abs(((p.headingDeg ?? 90) % 180) - 90) > 1) continue;
        const sep = Math.abs(p.cz - F.cz);
        if (sep > 60) lat = Math.min(lat, sep / 2);
      }
    }
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (!e || !e.pos) continue;
      const a = (e.pos.x - F.cx) * F.dir;
      const off = Math.abs(e.pos.z - F.cz);
      if (e.onGround) {
        // Holding short, off the pavement: beside the runway, not on it (a holding point may be 6 m from the edge).
        if (e.phase === 'holding' && off > F.halfWidth + 4) continue;
        if (off < F.halfWidth + 22 && (behindToo || a > me - 40) && a < Math.min(half + 60, me + ahead)) return true;
      } else if (!groundOnly) {
        const agl = e.pos.y - F.elev;
        // On final to either end, low and close: about to be on it.
        if (off < lat && agl < 250 && Math.abs(a) < half + 3000) return true;
      }
    }
    return false;
  }

  /** Stopped on the runway for somebody on it: not for ever (LINED_UP_MAX_S). */
  waitOnRunway(dt) {
    this.flags.rwyHeld = (this.flags.rwyHeld || 0) + dt;
    if (this.flags.rwyHeld < LINED_UP_MAX_S) return;
    this.flags.rwyHeld = 0;
    this.note('runway cleared by the tower');
    giveWayAtReset(this.sim);
  }

  bankTo(wantBank) {
    const ac = this.ac;
    const bank = ac.bankAngleDeg();
    this.out.roll = clamp((wantBank - bank) * 0.055 - ac.omega.z * 0.55, -0.7, 0.7);
  }

  /* ---------------- in the air: the Autopilot ---------------- */

  engage(mode, altFt, vsFpm = 1500) {
    const ap = this.ap;
    const ac = this.ac;
    ap.nav = this.routeNav();
    ap.setMode(mode);
    if (altFt != null) ap.selectedAltFt = clamp(Math.round(altFt), 500, 12000);
    ap.selectedVsFpm = vsFpm;
    if (mode === 'level') ap.targetAltFt = ap.selectedAltFt;
    if (!ap.engaged) ap.setEngaged(true, ac);
    if (mode === 'level') {
      ap.targetAltFt = ap.selectedAltFt;
      ap.levelOff = false;
    }
  }

  /** NAV over the trip's route (autopilot.js `nav`): the next waypoint, or null at its end. */
  routeNav() {
    const self = this;
    return {
      steer(ac) {
        const R = self.trip.route;
        while (self.wp < R.length) {
          const p = R[self.wp];
          const d = Math.hypot(p.x - ac.pos.x, p.z - ac.pos.z);
          const radius = (ac.groundSpeed * ac.groundSpeed) / (9.81 * Math.tan(25 * D2R));
          if (d > Math.max(900, radius * 1.3)) break;
          if (p.name && !p.quiet) self.C.say('waypoint', { via: p.name });
          self.wp++;
        }
        return self.wp < R.length ? R[self.wp] : null;
      },
      label() {
        const p = self.trip.route[self.wp];
        return p ? (p.code || 'WPT') : 'END';
      },
      onHeadingSelected() {},
    };
  }

  flyAp(dt) {
    const ac = this.ac;
    const c = this.ap.update(dt, ac, null);
    const o = this.out;
    o.pitch = c.pitch;
    o.roll = c.roll;
    o.yaw = c.yaw;
    o.throttle = c.throttle;
    o.brakes = 0;
  }

  _climb(dt, ac) {
    if (this.pt < dt * 1.5) {
      this.engage('level', this.trip.cruiseFt, 1500);
      this.ap.targetSpeedKts = this.vClimbK;
      this.C.say('apOn', { alt: `${Math.round(this.trip.cruiseFt).toLocaleString('en-GB')} feet` });
    }
    if (ac.agl > 250 && ac.gearDown === false && !this.flags.flapsUpAsked) {
      this.flags.flapsUpAsked = true;
      this.C.ask('flapsUp');
    }
    if (this.ap.levelOff || ac.readouts().altFt > this.trip.cruiseFt - 150) {
      this.ap.targetSpeedKts = this.vCruiseK;
      this.go('cruise');
    }
    this.navEnd(dt);
  }

  _cruise(dt, ac) {
    if (this.pt < dt * 1.5) {
      this.C.say('cruise', { alt: `${Math.round(this.trip.cruiseFt).toLocaleString('en-GB')} feet`, via: this.trip.viaName });
      this.C.ask('radio', 25);
    }
    // A long leg: down to the approach's height in good time (25 km out).
    const D = this.trip.F;
    const toField = Math.hypot(ac.pos.x - D.cx, ac.pos.z - D.cz);
    if (this.trip.dest && toField < 26000 && !this.flags.descending) {
      this.flags.descending = true;
      this.C.say('descent');
      this.ap.setSelectedAlt((D.elev + 760) * FT);
    }
    this.navEnd(dt);
  }

  navEnd(dt) {
    const R = this.trip.route;
    // On the way to the base point: down to the approach's platform, 1,500 ft over the field.
    const B = R[this.wp];
    if (!this.flags.platform && B && B.base && Math.hypot(B.x - this.ac.pos.x, B.z - this.ac.pos.z) < 10000) {
      this.flags.platform = true;
      if (!this.flags.descending) this.C.say('descent');
      this.flags.descending = true;
      this.ap.setMode('level');
      this.ap.setSelectedAlt((this.trip.F.elev + 460) * FT);
      this.ap.targetAltFt = this.ap.selectedAltFt;
      this.ap.selectedVsFpm = 1200;
    }
    this.flyAp(dt);
    if (this.wp >= R.length) this.go('approach');
  }

  /* ---------------- round again: the missed approach ---------------- */

  /** The stall speed (m/s) with the flaps where they are now. */
  stallNow() {
    const k = clamp(this.ac.flapStep() / 3, 0, 1);
    return (this.perf.stallClean - (this.perf.stallClean - this.perf.stallLanding) * k) * KT;
  }

  /** The speed (kt) the way round is flown at. */
  roundKts() {
    return Math.max(this.vApp / KT + 45, apSpeedLimits(SPEC).lo);
  }

  /**
   * Climbing away by hand: full power, the nose for the speed `vT` (m/s) and
   * never for a rate of climb, the wings for `hdg` (and back on to the line
   * z = `lineZ` when there is one: the runway's centreline). The wheels come
   * up at a positive rate; the flaps on their schedule.
   */
  climbOut(ac, hdg, vT, lineZ = null) {
    const o = this.out;
    o.throttle = 1;
    o.brakes = 0;
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    let want = hdg;
    if (lineZ != null) want -= (wrap(hdg - 90) === 0 ? 1 : -1) * clamp((ac.pos.z - lineZ) * 0.03, -12, 12);
    const lim = ac.agl < 60 ? 5 : ac.agl < 150 ? 12 : 22;
    this.bankTo(clamp(wrap(want - ac.heading) * 0.8, -lim, lim));
    let wantPitch = clamp(10 + (ac.ias - vT) * 0.9, 4, 16);
    // Never height for speed while there is speed in hand (a go-around from the flare, a flap coming in, an engine not giving its all): the sink is stopped first.
    if (ac.vs < 0.5 && ac.ias > this.stallNow() * 1.13) wantPitch = Math.max(wantPitch, 7.5);
    o.pitch = clamp((wantPitch - ac.pitchAngleDeg()) * 0.05 - ac.omega.x * 0.3, -0.5, 0.6);
    if (ac.gearDown && ac.vs > 0.5 && ac.agl > 6) ac.toggleGear();
    // The flaps come in a step at a time: the go-around's own step at once (_goAround), the next once she is climbing, ...
    if (ac.flapStep() > 1 && ac.vs > 1 && ac.agl > 25) ac.setFlaps(1);
    // ... and up once she is clear of the ground and fast enough to fly clean.
    if (!this.flags.missClean && !ac.gearDown && ac.agl > 120 && ac.flapStep() === 1 && ac.ias > this.perf.stallClean * KT * 1.27) {
      this.flags.missClean = true;
      // A job of its own each time round (the first officer is asked once a trip for each job) - but not a second
      // while the last is still open (the go-around asks, then the missed approach would ask again: two cards).
      const was = this.flags.flapsUpJob;
      if (!was || this.C.isClosed(was)) {
        this.flapsUpN = (this.flapsUpN || 0) + 1;
        this.flags.flapsUpJob = `flapsUp:${this.flapsUpN}`;
        this.C.ask(this.flags.flapsUpJob);
      }
    }
  }

  /** The speed to climb away at (m/s): just over the approach's until the wheels are up, then (by 150 m) 1.3 x the clean stall. */
  missSpeed(ac) {
    const lo = this.vApp + 3;
    if (ac.gearDown) return lo;
    return lo + (Math.max(this.vApp + 8, this.perf.stallClean * KT * 1.3) - lo) * clamp((ac.agl - 40) / 110, 0, 1);
  }

  /** The radius (m) of her turn at the speed she has. */
  turnRadius() {
    const v = Math.max(this.ac.groundSpeed, this.vApp);
    return Math.max(600, (v * v) / (9.81 * Math.tan(25 * D2R)));
  }

  /**
   * The height (m) to fly `legs` at from where she is: the highest ground
   * under the way to them + MISS_MARGIN, the platform at least. The way to
   * the first of them is the turn she will make, not the straight line: on
   * for two radii the way she is pointing, then across.
   */
  missNeed(legs) {
    const ac = this.ac;
    const pts = [ac.pos];
    const to = legs[0];
    if (to && Math.abs(wrap(Math.atan2(to.x - ac.pos.x, -(to.z - ac.pos.z)) / D2R - ac.heading)) > 30) {
      const R = this.turnRadius();
      const h = ac.heading * D2R;
      pts.push({ x: ac.pos.x + Math.sin(h) * 2 * R, z: ac.pos.z - Math.cos(h) * 2 * R });
    }
    const top = corridorTop([...pts, ...legs]);
    return { top, need: Math.min(MISS_TOP, Math.max(this.trip.F.elev + PLATFORM, top + MISS_MARGIN)) };
  }

  /**
   * The way round with the lowest ground under it from where she is: either
   * side, each width of circuit, and the height it is flown at (missNeed).
   */
  planMissed() {
    const ac = this.ac;
    const F = this.trip.F;
    const R = this.turnRadius();
    const nat = Math.sign(ac.pos.z - F.cz) || 1;
    let best = null;
    for (const off of MISS_OFFS) {
      for (const side of [nat, -nat]) {
        const legs = missedLegs(F, side, off, ac.pos.x + F.dir * R);
        const { top, need } = this.missNeed(legs);
        if (!best || need < best.need - 30) best = { legs, need, top, side, off };
      }
    }
    return best;
  }

  /**
   * Straight ahead is not always clear (handed back in a valley, a field
   * with a hill off its end): if the ground within 8 km on the climb's
   * heading is not cleared by 100 m at the climb she is making, the climb
   * turns for the lowest way out — and holds that for a while.
   */
  missHeading(ac) {
    const M = this.miss;
    if (this.pt < M.hold) return;
    const g = clamp(ac.vs / Math.max(30, ac.groundSpeed), 0.05, 0.2);
    const short = (hdg) => {
      const fx = Math.sin(hdg * D2R);
      const fz = -Math.cos(hdg * D2R);
      let w = -Infinity;
      for (let d = 300; d <= 8000; d += 300) {
        for (const c of [-200, 0, 200]) w = Math.max(w, groundAt(ac.pos.x + fx * d - fz * c, ac.pos.z + fz * d + fx * c) + 100 - (ac.pos.y + d * g));
      }
      return w;
    };
    let bs = short(M.hdg);
    if (bs <= 0) return;
    let best = M.hdg;
    for (const d of [20, -20, 40, -40, 60, -60, 90, -90, 120, -120]) {
      const sh = short(ac.heading + d);
      if (sh < bs - 30) {
        bs = sh;
        best = ac.heading + d;
      }
      if (bs <= 0) break;
    }
    if (best !== M.hdg) {
      M.hdg = ((best % 360) + 360) % 360;
      M.line = null;
      M.hold = this.pt + 12;
      this.note(`ground ahead: the climb turns to ${Math.round(M.hdg)}`);
    }
  }

  /** Slow on the Autopilot (a climb it cannot hold): the power up and the nose held down until the speed is back. */
  guardSpeed(ac) {
    const vs = this.stallNow();
    if (ac.ias >= vs * 1.25) return;
    const o = this.out;
    o.throttle = 1;
    const k = clamp((ac.ias - vs * 1.1) / (vs * 0.15), 0, 1);
    o.pitch = Math.min(o.pitch, -0.25 + k * 1.1);
  }

  /**
   * Round again. First the climb: straight ahead (the runway's heading and
   * centreline after a go-around, the heading she has otherwise) until she is
   * at the height the way round needs. Then the way round on the Autopilot
   * (a downwind leg, the base point, the fix), at that height while there is
   * ground under it and down to the platform as the ground left allows.
   */
  _reposition(dt, ac) {
    const F = this.trip.F;
    if (this.pt < dt * 1.5 || !this.miss) {
      const rw = F.dir > 0 ? 90 : 270;
      const onRw = Math.abs(wrap(rw - ac.heading)) < 50 && Math.abs(ac.pos.z - F.cz) < 1500;
      this.miss = { stage: 'climb', hdg: onRw ? rw : ac.heading, line: onRw ? F.cz : null, t: 1, hold: 0, plan: null, alt: 0, minAgl: Infinity };
      this.fin = null;
      // The height is this phase's own (navEnd's platform is for the first way in).
      this.flags.platform = true;
      this.flags.missClean = false;
      // (Out on a steep final given up before its end: steepBrake.)
      if (!ac.onGround) ac.speedbrake = 0;
      this.ap.setEngaged(false, ac);
      this.repositions = (this.repositions || 0) + 1;
      this.note('round again: straight ahead to the safe height');
    }
    const M = this.miss;
    M.minAgl = Math.min(M.minAgl, ac.agl);
    M.t += dt;
    const tick = M.t >= 0.5;
    if (tick) M.t = 0;
    if (M.stage === 'climb') {
      if (tick) {
        this.missHeading(ac);
        M.plan = this.planMissed();
      }
      this.climbOut(ac, M.hdg, this.missSpeed(ac), M.line);
      const P = M.plan;
      if (P && ac.pos.y >= P.need - 15 && ac.agl > 150) {
        this.trip.route = P.legs;
        this.wp = 0;
        M.stage = 'route';
        M.alt = P.need;
        this.engage('level', P.need * FT, 1500);
        this.ap.targetSpeedKts = this.roundKts();
        this.note(`the way round: ${P.side > 0 ? 'south' : 'north'} side, ${P.off / 1000} km out, at ${Math.round(P.need)} m (ground ${Math.round(P.top)} m)`);
      }
      return;
    }
    if (tick) {
      const { need } = this.missNeed(this.trip.route.slice(this.wp));
      if (Math.abs(need - M.alt) > 5) {
        M.alt = need;
        this.ap.setSelectedAlt(need * FT);
      }
    }
    this.navEnd(dt);
    this.guardSpeed(ac);
  }

  _approach(dt, ac) {
    const ap = this.ap;
    if (this.pt < dt * 1.5) {
      if (!this.pickWay()) {
        this.noWayIn();
        return;
      }
      ap.nav = null;
      ap.setMode('approach');
      ap.handedBack = null;
      ap.targetSpeedKts = Math.max(this.vApp / KT + 45, apSpeedLimits(SPEC).lo);
      if (!this.flags.approachSaid) this.C.say('approach', { rw: this.C.slots().rw });
      this.flags.approachSaid = true;
      this.C.ask('approachChecklist');
      this.flags.flaps1 = this.flags.gear = this.flags.flaps2 = this.flags.flaps3 = false;
    }
    this.flyAp(dt);
    const out = ap.approachOut != null ? ap.approachOut : 99999;
    const f = this.flags;
    if (!f.flaps1 && out < 10000) {
      f.flaps1 = true;
      this.C.ask('flaps1');
    }
    // Round again with the flaps up: out again for the approach, asked for or not (the job is asked once a trip).
    if (f.flaps1 && out < 9000 && ac.flapStep() < 1 && this.C.isClosed('flaps1')) ac.setFlaps(1);
    const gearOk = ac.airspeed < (SPEC.maxGearSpeed || 99) * 0.95;
    // A steep final (wayIn) starts nearer in and is flown at the approach speed from its top: the wheels and the
    // landing flap are out before it, not on it (idle on 5.6 degrees with flaps 2, the Q400 went from 108 to 129 kt).
    const top = this.trip.F.tan ? PLATFORM / this.trip.F.tan : 0;
    if (!f.gear && out < Math.max(7500, top + 3000) && gearOk) {
      f.gear = true;
      this.C.ask('gearDown');
    }
    // Asked and missed, or refused while too fast: down as soon as the speed allows.
    if (f.gear && !ac.gearDown && gearOk && this.C.isClosed('gearDown')) ac.toggleGear();
    // The approach mode's own go-round is a straight line back at the runway: ours is the base point and the fix.
    this.flags.repoT = ap._repositioning ? (this.flags.repoT || 0) + dt : 0;
    if (this.flags.repoT > 1) {
      this.go('reposition');
      return;
    }
    if (!f.flaps2 && out < (top ? top + 2500 : 4500) && ac.gearDown) {
      f.flaps2 = true;
      if (ac.flapStep() < 2) {
        ac.setFlaps(2);
        this.C.say('flapsMore');
      }
    }
    if (top && !f.flaps3 && f.flaps2 && out < top + 1300 && ac.flapStep() < 3) {
      f.flaps3 = true;
      ac.setFlaps(3);
      this.C.say('flapsFull');
    }
    // The speed comes back with the configuration.
    const vA = this.vApp / KT;
    ap.targetSpeedKts = ac.flapStep() >= 3 ? vA + 2 : ac.flapStep() >= 2 ? vA + 8 : ac.flapStep() >= 1 ? vA + 22 : vA + 45;
    this.steepBrake(ac);
    if (ap.handedBack) {
      const why = ap.handedBack;
      ap.handedBack = null;
      this.note(why);
      // High ground in a final the survey passed (Autopilot.approachTo refuses it): it is not landed from here (she
      // "landed" from 12 km out, into the sea, at Firewatch). No way in.
      if (ap.blocked) {
        this.way = { why: 'hill' };
        this.noWayIn();
        return;
      }
      ap.setEngaged(false, ac);
      this.go('final');
    }
  }

  /** Her usual aiming point, metres in from the threshold. */
  aim0() {
    return (this.tperf.length || 0) > 60 ? 320 : 200;
  }

  /**
   * The end she lands on and the final to it, for the wind there is now (wayIn). The other end than the plan's: the
   * way in is planned again to it. False when there is no way in (`this.way.why`). `quiet`: at the gate, nothing is said
   * ("a steeper approach than usual" came before her welcome, and never on the way in).
   */
  pickWay(quiet = false) {
    const F = this.trip.F;
    const W = (this.way = wayInNow(this.sim, F, this.aim0()));
    if (!W.ok) return false;
    // In the air, the end she is set up for while it can be flown: the wind coming round a little is not ten minutes more.
    const cur = this.departed && W.ends.find((e) => e.dir === F.dir && !e.why);
    if (cur) Object.assign(W, cur);
    // A wind that wanders across the runway: the end she chose no longer flyable when she got there, ten minutes a time
    // (seven changes, an hour, measured at Cullen in 30 kt). Two changes in the air, then it is no way in.
    if (this.departed && W.dir !== F.dir && (this.endTurns = (this.endTurns || 0) + 1) > END_TURNS_MAX) {
      this.flags.held = true;
      this.way = { ...W, ok: false, why: 'wind' };
      return false;
    }
    const steep = W.tan > TAN3;
    this.trip.F = { ...F, dir: W.dir, tan: steep ? W.tan : undefined, aim: steep ? W.aim : undefined };
    if (W.dir !== F.dir) {
      this.note(`the other end: runway ${W.dir > 0 ? '09' : '27'} (${W.ends[0].why} the other way)`);
      if (!quiet) this.C.say('otherEnd', { rw: W.dir > 0 ? 'zero nine' : 'two seven' });
      // The way in still to be flown (a base point and a fix at the end of the route) is the new end's.
      const R = this.trip.route;
      const i = R.findIndex((p) => p.base || p.fix);
      if (i >= this.wp && !R[i].miss) this.trip.route = [...R.slice(0, i), ...approachLegs(this.trip.F, Math.sign(R[i].z - F.cz) || 1).slice(R[i].base ? 0 : 1)];
    }
    if (steep && !quiet && !this.flags.steepSaid) {
      this.flags.steepSaid = true;
      this.note(`a steep final: ${(Math.atan(W.tan) / D2R).toFixed(1)} degrees, aimed ${W.aim} m in`);
      this.C.say('steep');
    }
    return true;
  }

  /**
   * No way in. The wind is all that stops her (it changes): once round, and she looks again. The ground or the
   * runway, or the wind still: she diverts, which is the session's to do (`this.divert` says why; passenger/index.js
   * crosses to another field, copilot/index.js hands the first officer the aeroplane) while she flies the way round.
   */
  noWayIn() {
    const why = this.way.why;
    this.miss = null;
    if (why === 'wind' && !this.flags.held) {
      this.flags.held = true;
      this.note('no end to land on in this wind: once round');
      this.C.say('holdWind');
      this.go('reposition');
      return;
    }
    this.divert = why;
    this.note(`no way in (${why}): diverting`);
    this.C.say(why === 'hill' ? 'divertHill' : why === 'wind' ? 'divertWind' : 'divertShort', null, { urgent: true });
    this.go('divert');
  }

  /** Diverting: the way round at its safe height (the missed approach's own), until the session has somewhere to go. */
  _divert(dt, ac) {
    this._reposition(dt, ac);
    if (this.phase !== 'divert') {
      this.phase = 'divert';
      this.miss = null;
    }
  }

  /** On a steep final, fast with the power off: the speedbrakes, as much as she is fast by; in before the flare. */
  steepBrake(ac) {
    if (!this.trip.F.tan || !SPEC.spoilers || ac.onGround) return;
    // Half at 4 kt over, all of them at 9, and in again at 2 (or 25 m over the runway, or with the power on: the
    // Autopilot's idle is 0.12).
    const fast = (ac.ias - this.vApp) / KT;
    const can = ac.pos.y - this.trip.F.elev > 25 && this.out.throttle < 0.15;
    ac.speedbrake = !can || fast < 2 ? 0 : fast > 9 ? 1 : fast > 4 ? Math.max(0.5, ac.speedbrake) : ac.speedbrake;
  }

  /** The landing runway's frame. */
  landFrame() {
    const F = this.trip.F;
    const thr = thresholdOf(F);
    const h = (F.dir > 0 ? 90 : 270) * D2R;
    const f = [Math.sin(h), -Math.cos(h)];
    const l = [-Math.cos(h), -Math.sin(h)];
    const tdIn = F.aim || this.aim0();
    return { F, thr, hdg: F.dir > 0 ? 90 : 270, f, l, tan: F.tan || TAN3, td: { x: thr.x + f[0] * tdIn, z: F.cz + f[1] * tdIn } };
  }

  _final(dt, ac) {
    const o = this.out;
    const R = this.landFrame();
    const F = R.F;
    if (!this.fin) {
      this.fin = { I: 0, Is: 0, Ix: 0, flare: false, td: false };
      // Pick the integrators up where the Autopilot left the controls: no step in the pitch or the power.
      this.fin.I = o.pitch;
      this.fin.Is = o.throttle - 0.45;
      this.C.say('established');
      if (!ac.gearDown) ac.toggleGear();
    }
    const S = this.fin;
    const dx = ac.pos.x - R.thr.x;
    const dz = ac.pos.z - F.cz;
    const along = dx * R.f[0] + dz * R.f[1];
    const cross = dx * R.l[0] + dz * R.l[1];
    const toGo = (R.td.x - ac.pos.x) * R.f[0] + (R.td.z - ac.pos.z) * R.f[1];
    if (!ac.gearDown && !ac.onGround) ac.toggleGear();
    if (toGo < 3000 && ac.flapStep() < 3 && !ac.onGround) {
      ac.setFlaps(3);
      if (!this.flags.flaps3) {
        this.flags.flaps3 = true;
        this.C.say('flapsFull');
      }
    }
    // Not stable near the runway, or somebody still on it at the gate (the traffic moves to a World Map field you fly to): round again.
    const hgt = ac.pos.y - F.elev;
    // (After ROUNDS_MAX times round the tower has it cleared while she is still 3 km out.)
    if (this.goArounds >= ROUNDS_MAX && !S.clear && toGo < 3000) {
      S.clear = true;
      if (this.runwayBusy(Infinity, true, false, F)) giveWayAtReset(this.sim);
    }
    if (!S_flare(this) && toGo < RUNWAY_GATE_M && toGo > 150 && this.runwayBusy(Infinity, true, false, F)) {
      this.C.say('runwayBusy');
      this.go('go-around');
      return;
    }
    // Wheels not down and locked by 150 ft (a lever that would not move after a go-around, a gear still on its way): never a belly landing the crew chose, round again.
    if (!S.flare && !ac.onGround && ac.agl < 45 && toGo > 200 && (!ac.gearDown || ac.gearPos < 0.97) && !(ac.failures && ac.failures.gear) && (this.goArounds || 0) < 4) {
      this.go('go-around');
      return;
    }
    if (!S.flare && !ac.onGround && (Math.abs(cross) > 45 || hgt - Math.max(0, toGo) * R.tan > 70) && toGo < 1200 && toGo > -200) {
      this.go('go-around');
      return;
    }
    S.Ix = clamp(S.Ix + cross * dt * 0.004, -2, 2);
    const wantHdg = R.hdg + clamp(cross * (toGo < 3000 ? 0.12 : 0.05) + S.Ix, -30, 30);
    const wantY = F.elev + Math.max(0, toGo) * R.tan;
    const ffVs = -ac.groundSpeed * R.tan;
    const vApp = this.vApp;
    // (A steep final is rounded out from higher: flared from 10 m the heavy ones touched down at 3 to 3.9 m/s.)
    if (!S.flare && !ac.onGround && hgt < Math.max(10, -ac.vs * (F.tan ? 4 : 3))) {
      S.flare = true;
      this.C.say('flare');
    }
    if (!this.flags.minimums && hgt < 70) {
      this.flags.minimums = true;
      this.C.say('minimums');
    }
    if (ac.onGround && (S.flare || hgt < 3)) {
      S.td = true;
      this.landed = true;
      this.touchAlong = along;
      this.go('rollout');
      return;
    }
    // The track down the centreline, not the nose: in a crosswind she crabs. In the flare the
    // rudder takes most of the crab out. (She steered the nose: 40 m and more off by 1.2 km in 15 kt across, round again
    // for ever.)
    const drift = wrap(Math.atan2(ac.vel.x, -ac.vel.z) / D2R - ac.heading);
    const err = wrap(wantHdg - ac.heading - drift);
    const lim = ac.agl < 150 ? 15 : 25;
    const lim2 = S.flare ? 6 : lim;
    this.bankTo(ac.onGround ? 0 : clamp(err * 1.7, -lim2, lim2));
    let wantVs = clamp((wantY - ac.pos.y) * 0.08 + ffVs, -8, 7);
    if (hgt < 40) wantVs = Math.max(wantVs, F.tan && hgt < 25 ? -2.8 : -3.5);
    if (S.flare) wantVs = hgt > 2.5 ? -1.4 : -0.7;
    S.I = clamp(S.I + (wantVs - ac.vs) * dt * 0.03, -0.4, 0.5);
    const bank = ac.bankAngleDeg();
    o.pitch = clamp(S.I + (wantVs - ac.vs) * 0.12 - ac.omega.x * 0.6 + (Math.abs(bank) / 25) * 0.06, -0.6, 0.75);
    S.Is = clamp(S.Is + (vApp - ac.ias) * dt * 0.01, -0.4, 0.5);
    o.throttle = S.flare ? (ac.agl < 8 ? 0 : 0.2) : clamp(0.45 + (vApp - ac.ias) * 0.05 + S.Is + wantVs * 0.02, 0, 1);
    o.yaw = S.flare && hgt < 9 ? clamp(wrap(R.hdg - ac.heading) * 0.1, -1, 1) : clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    o.brakes = 0;
    this.steepBrake(ac);
  }

  /** The go-around: full power, the runway's heading, the nose for the speed; then the missed approach (_reposition). */
  _goAround(dt, ac) {
    const F = this.trip.F;
    if (this.pt < dt * 1.5) {
      this.C.say('goAround', null, { urgent: true });
      this.fin = null;
      // One step of flap in at once (to dump the landing flap low down is to sink on to the runway); the rest in the climb (climbOut).
      if (ac.flapStep() > 2) ac.setFlaps(2);
      this.flags.minimums = false;
      this.flags.missClean = false;
      this.goArounds = (this.goArounds || 0) + 1;
      ac.speedbrake = 0;
      this.ap.setEngaged(false, ac);
    }
    this.climbOut(ac, F.dir > 0 ? 90 : 270, this.missSpeed(ac), F.cz);
    // On to the missed approach 200 m over the ground under her and the 3 km ahead. An engine running rough climbs
    // at 700 ft a minute: she is given the time (the old 25 s handed her on at 50 m).
    const h = (F.dir > 0 ? 90 : 270) * D2R;
    const clear = ac.pos.y - corridorTop([ac.pos, { x: ac.pos.x + Math.sin(h) * 3000, z: ac.pos.z - Math.cos(h) * 3000 }], 200, 200);
    if ((ac.agl > 200 && clear > 200) || this.pt > 150) this.go('reposition');
  }

  /* ---------------- down ---------------- */

  _rollout(dt, ac) {
    const o = this.out;
    const R = this.landFrame();
    if (this.pt < dt * 1.5) {
      this.C.say('touchdown');
      if (SPEC.spoilers) ac.speedbrake = 1;
      if (SPEC.reversers) ac.reverse = 1;
    }
    const cross = (ac.pos.x - R.thr.x) * R.l[0] + (ac.pos.z - R.F.cz) * R.l[1];
    const want = R.hdg + clamp(cross * 0.6, -15, 15);
    o.yaw = clamp(wrap(want - ac.heading) * 0.08, -1, 1);
    o.pitch = 0;
    o.roll = 0;
    o.throttle = 0;
    o.brakes = this.pt > 1 ? 1 : 0.3;
    if (!this.flags.seventy && ac.groundSpeed < 70 * KT) {
      this.flags.seventy = true;
      this.C.say('seventy');
      ac.reverse = 0;
    }
    if (ac.groundSpeed < 11) {
      ac.reverse = 0;
      ac.speedbrake = 0;
      if (ac.flapStep() > 0) ac.setFlaps(0);
      this.go('taxi-in');
    }
  }

  /** From here on the runway (or anywhere on the ground) to a stand, or the apron. */
  planTaxiIn() {
    const ac = this.ac;
    const F = this.trip.F;
    const dir = F.dir;
    const field = this.trip.destField;
    const x = ac.pos.x;
    const z = ac.pos.z;
    const h = headingNow(ac);
    const r = this.tperf.taxiR || ((this.tperf.length || 30) >= 44 ? 24 : 14);
    if (!field) {
      // Nowhere known to taxi: off the runway to its side, and stop.
      const side = 1;
      const pts = [{ x, z, r: 0 }, { x: x + dir * 60, z: F.cz, r: 20 }, { x: x + dir * 90, z: F.cz + side * (F.halfWidth + 30), r: 0 }];
      return { path: new Draft().fillet(pts, 3, 6).finish(), stand: null };
    }
    const onRunway = Math.abs(z - field.cz) < field.halfWidth + 6;
    let stand = null;
    let end = null;
    if (field.loaded) {
      stand = pickStand(this.typeId, this.trip.standFrom);
      if (stand) end = this.standPose(stand);
    }
    if (!end && field.apron) end = { x: field.apron.x, z: field.apron.z, entryX: field.apron.x };
    /** The way in from here: off at connector `cx` (turning round on the runway first for one behind her), or from where she is. */
    const build = (cx, round) => {
      const d = new Draft(x, z);
      if (cx != null) {
        if (round) {
          d.line(x + dir * 15, field.cz, 3);
          uTurn(d, dir, field.cz, uTurnWidth(field), -(field.side || -1));
        }
        const rr = Math.min(field.halfWidth + 6, 22);
        d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: cx, z: field.cz, r: rr }, { x: cx, z: field.twZ, r }], 3, 6);
      } else {
        const fx = Math.sin(h * D2R);
        const fz = -Math.cos(h * D2R);
        d.fillet([{ x, z, r: 0 }, { x: x + fx * 15, z: z + fz * 15, r: 10 }, { x: x + fx * 15, z: field.twZ, r }], 3, 6);
      }
      if (!end) {
        // A taxiway and nothing to park on: along it a little way, and stop.
        const ex = d.lastX + (field.cx - d.lastX > 0 ? 60 : -60);
        d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: ex, z: field.twZ, r }], 3, 6);
      } else d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: end.entryX, z: field.twZ, r }, { x: end.x, z: end.z, r: 0 }], 3, 6);
      return d.finish();
    };
    this.exitX = null;
    if (!onRunway) return { path: build(null, false), stand: end ? stand : null };
    /*
     * The first connector ahead with room to slow for it; or, past the last, turn round for the one behind.
     * Not one with an aeroplane holding short on it or on its way to it (traffic.js exitFree) while there is
     * another — the next one along, or with every one ahead taken one behind her, as a tower would say — and never
     * a way in with a building in her wing's way (pathClear: Skerries' last connector runs past the fuel farm).
     * Hers from now (_taxiIn: claimExit): nobody is sent to it.
     */
    const half = this.halfSpan || (this.halfSpan = Math.max(8, ((typeSize(this.typeId) || {}).span || 30) / 2));
    const free = (c) => !field.loaded || exitFree(c, half);
    const ahead = field.connectors.filter((c) => (c - x) * dir > 45).sort((a, b) => (a - b) * dir);
    const back = field.connectors.filter((c) => (c - x) * dir < -60).sort((a, b) => (b - a) * dir);
    // As she always did: the first ahead, else round for the nearest behind.
    const usual = ahead.length ? { cx: ahead[0], round: false } : { cx: field.connectors.slice().sort((a, b) => (b - a) * dir)[0], round: true };
    const tries = [...ahead.filter(free).map((cx) => ({ cx, round: false })), ...(ahead.length ? back.filter(free).map((cx) => ({ cx, round: true })) : []), usual];
    // (Another way is worth 1,000 m more of taxiing, two minutes or so: not a tour of a 3 km runway.)
    let pick = { ...usual, path: build(usual.cx, usual.round) };
    const most = pick.path.length + 1000;
    for (const t of tries) {
      const path = t === usual ? pick.path : build(t.cx, t.round);
      if (path.length <= most && pathClear(path, half, field.cz, field.twZ)) {
        pick = { ...t, path };
        break;
      }
    }
    if (field.loaded) this.exitX = pick.cx;
    return { path: pick.path, stand: end ? stand : null };
  }

  /** Where her middle stops on a stand: nose 1.5 m short of its stop line (airport-layout.js NOSE_STOP). */
  standPose(st) {
    let noseLen = (this.tperf.length || 30) / 2;
    try {
      const info = SVC.playerInfo(this.sim);
      if (info && Number.isFinite(info.noseZ)) noseLen = Math.max(2, -info.noseZ);
    } catch (e) {
      /* half the length it is */
    }
    const h = st.headingDeg * D2R;
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    const nx = st.noseX - fx * NOSE_STOP;
    const nz = st.noseZ - fz * NOSE_STOP;
    return { x: nx - fx * noseLen, z: nz - fz * noseLen, entryX: nx - fx * noseLen };
  }

  _taxiIn(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      const plan = this.planTaxiIn();
      this.parkStand = plan.stand;
      this.ground = new GroundRoute(plan.path, { v0: Math.min(ac.groundSpeed, 11), vmax: this.tperf.taxi || 7, yaw: this.tperf.taxiYaw });
      this.C.say('vacate');
      this.flags.taxiInSaid = false;
    }
    if (!this.flags.taxiInSaid && this.pt > 12) {
      this.flags.taxiInSaid = true;
      this.C.say('taxiIn');
    }
    // Her exit is hers until she is off it and on the taxiway.
    if (this.exitX != null) {
      const fld = this.trip.destField;
      if (Math.abs(ac.pos.z - fld.twZ) < 8) {
        this.exitX = null;
        claimExit(null);
      } else claimExit(this.exitX);
    }
    o.throttle = 0.2;
    o.brakes = 0;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go('park');
    }
  }

  _park(dt, ac) {
    this.hold(1);
    ac.vel.x = 0;
    ac.vel.z = 0;
    if (this.pt < dt * 1.5) this.C.ask('parkBrake');
    if ((this.C.isClosed('parkBrake') && this.pt > 1.5) || this.pt > 30) this.go('shutdown');
  }

  _shutdown(dt, ac) {
    this.hold(1);
    ac.parkingBrake = true;
    if (this.pt < dt * 1.5) {
      this.C.say('shutdown');
      if (ac.engineOn) ac.stopEngine('shutdown');
    }
    if (this.pt > 3) this.go('done');
  }

  _done() {
    this.hold(1);
  }

  /* ---------------- taking it back ---------------- */

  /** A recovery from whatever the player left her in: wings level, nose up a little, full power. */
  _recover(dt, ac) {
    const o = this.out;
    o.brakes = 0;
    o.throttle = ac.ias < this.vApp * 1.25 ? 1 : ac.ias > (SPEC.vne || 200) * 0.85 ? 0.1 : 0.85;
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    this.bankTo(0);
    const bank = Math.abs(ac.bankAngleDeg());
    const wantPitch = bank > 45 ? 0 : 8;
    o.pitch = clamp((wantPitch - ac.pitchAngleDeg()) * 0.06 - ac.omega.x * 0.4, -0.6, 0.75);
    if (ac.onGround) {
      this.resume();
      return;
    }
    const steady = bank < 10 && ac.vs > -1 && ac.agl > 150;
    this.flags.steadyT = steady ? (this.flags.steadyT || 0) + dt : 0;
    if (this.flags.steadyT > 2) {
      this.C.say('recovered');
      this.resume();
    }
  }

  /** Back to the plan from wherever she is now. */
  resume() {
    const ac = this.ac;
    this.ground = null;
    this.fin = null;
    this.flags.steadyT = 0;
    if (ac.onGround) {
      if (!this.departed) {
        const onRw = isOnAnyRunway(ac.pos.x, ac.pos.z, 6);
        if (onRw && ac.groundSpeed > 15) {
          this.F0 = this.departureF();
          this.rollHdg = this.trip.dir > 0 ? 90 : 270;
          this.rollZ = this.departureF().cz;
          this.go('takeoff');
        } else if (onRw) {
          this.straightLineup = true;
          this.go('taxi-out');
        } else if (['ready', 'checklist', 'start', 'started', 'push'].includes(this.phase) || !ac.engineOn) this.go(ac.engineOn ? 'taxi-out' : 'start');
        else this.go('taxi-out');
        if (this.phase === 'taxi-out') this.straightLineup = !!onRw || this.straightLineup;
      } else if (ac.groundSpeed > 12) this.go('rollout');
      else this.go(['park', 'shutdown', 'done'].includes(this.phase) ? this.phase : 'taxi-in');
      return;
    }
    // In the air.
    this.ap.setEngaged(false, ac);
    if (ac.gearDown && this.wp < this.trip.route.length && ac.agl > 150) {
      ac.toggleGear();
    }
    const next = this.trip.route[this.wp];
    if (this.wp >= this.trip.route.length || this.landed || this.phase === 'reposition' || (next && (next.base || next.miss))) {
      // Round again from here, planned afresh (go() alone would leave a missed approach already under way where it was: its legs, its height, the Autopilot off).
      this.miss = null;
      this.go('reposition');
    } else {
      this.engage('level', this.trip.cruiseFt, 1500);
      this.ap.targetSpeedKts = this.vClimbK;
      this.go(ac.readouts().altFt > this.trip.cruiseFt - 200 ? 'cruise' : 'climb');
      this.pt = 1; // engaged already
    }
  }

  /** The words for the card: what she is doing now. */
  doing() {
    const ac = this.ac;
    const alt = ac ? `${Math.round(ac.readouts().altFt / 100) * 100} ft` : '';
    switch (this.phase) {
      case 'ready':
      case 'checklist': return 'Before start';
      case 'start':
      case 'started': return 'Starting the engines';
      case 'push': return 'Pushing back';
      case 'taxi-out': return 'Taxiing to the runway';
      case 'hold-short': return 'Holding short';
      case 'lineup': return 'Lining up';
      case 'stabilise': return 'Waiting for take-off clearance';
      case 'takeoff': return 'Take-off';
      case 'climb': return `Climbing · ${alt}`;
      case 'cruise': return `Cruise · ${alt}`;
      case 'approach': return `Approach · ${alt}`;
      case 'final': return 'Landing';
      case 'go-around': return 'Going around';
      case 'reject': return 'Stopped for traffic on the runway';
      case 'reposition': return `Positioning for the approach · ${alt}`;
      case 'rollout': return 'Slowing down';
      case 'taxi-in': return 'Taxiing to the stand';
      case 'park':
      case 'shutdown': return 'Parking';
      case 'done': return 'Flight complete';
      case 'divert': return `Diverting · ${alt}`;
      case 'recover': return 'Recovering';
      default: return '';
    }
  }
}

/* ------------------------------------------------------------------ */
/* The trip                                                            */
/* ------------------------------------------------------------------ */

/**
 * An island map's trip: off the runway, out over a neighbouring island (the
 * farthest named one within 15 km, or a box if there is none), round the
 * back and down the approach to the same runway. `F` is the field.
 */
export function islandRoute(F) {
  const dir = F.dir;
  const thr = thresholdOf(F);
  const at = (a, c) => ({ x: F.cx + a * dir, z: F.cz + c });
  const out = F.length / 2 + 4500;
  let via = null;
  let best = 0;
  for (const isl of ISLANDS || []) {
    if (!isl || !isl.name) continue;
    const d = Math.hypot(isl.cx - F.cx, isl.cz - F.cz);
    if (d < 2500 || d > 15000) continue;
    if (Math.hypot(isl.cx - F.cx, isl.cz - F.cz) <= (isl.radius || 0)) continue;
    if (d > best) {
      best = d;
      via = isl;
    }
  }
  const pts = [{ ...at(out, 0), code: 'OUT', quiet: true }];
  let c = 5000;
  if (via) {
    pts.push({ x: via.cx, z: via.cz, name: via.name, code: via.name.slice(0, 5).toUpperCase() });
    c = clamp(via.cz - F.cz, -8000, 8000);
    if (Math.abs(c) < 3000) c = (c < 0 ? -1 : 1) * 3000;
  } else {
    pts.push({ ...at(out, c), code: 'TURN', quiet: true });
  }
  pts.push(...approachLegs(F, c < 0 ? -1 : 1));
  void thr;
  return { route: pts, viaName: via ? via.name : 'the coast' };
}

/**
 * The way in to a runway: a base point off to one side (`side` +1 is +z) 13
 * km out, then a fix on the centreline 9 km out — so the approach starts
 * lined up, as an approach is flown, and the Autopilot's approach mode only
 * has the glide path to fly.
 */
export function approachLegs(F, side = 1) {
  const thr = thresholdOf(F);
  return [
    { x: thr.x - F.dir * 13000, z: F.cz + side * 4000, code: 'BASE', quiet: true, base: true },
    { x: thr.x - F.dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true },
  ];
}

/**
 * The way round again to a runway from a missed approach: the base point
 * `off` m out to one side and as far again behind the fix (the same 45 degree
 * cut on to the centreline as approachLegs, which is this at 4 km), then the
 * fix; and, from beyond the base point (x = `x`, up at the runway's far end),
 * a downwind leg `off` m out first.
 */
export function missedLegs(F, side, off, x) {
  const thr = thresholdOf(F);
  // `miss`: a leg of the way round (resume() picks a missed approach back up as one, not as the climb to cruise).
  const base = { x: thr.x - F.dir * (9000 + off), z: F.cz + side * off, code: 'BASE', quiet: true, base: true, miss: true };
  const legs = [base, { x: thr.x - F.dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true, miss: true }];
  if (F.dir * (x - base.x) > 3000) legs.unshift({ x, z: base.z, code: 'DWND', quiet: true, miss: true });
  return legs;
}

/**
 * The ground (m) as the way round counts it: the ground itself, and over an
 * active volcano the top of its ash column (main.js updateVolcano: inside
 * 0.55 x the cone's radius and under its peak + 1,400 m the engine eats ash
 * and runs rough for the rest of the flight) — so no way round goes over
 * the cone while there is any other.
 */
export function groundAt(x, z) {
  const h = heightAt(x, z);
  const V = MAP && MAP.features && MAP.features.volcano;
  if (!V) return h;
  for (const v of V) {
    if (!v.plume && v !== V[0]) continue;
    const isl = (MAP.islands || []).find((i) => i.name === v.island);
    if (isl && Math.hypot(x - isl.cx, z - isl.cz) < isl.radius * 0.7) return Math.max(h, isl.peak + 1400);
  }
  return h;
}

/** The highest ground (m, the sea at least) within `half` m either side of the legs through `pts`. */
export function corridorTop(pts, half = MISS_HALF, step = 300) {
  let m = 0;
  const n = Math.max(1, Math.round(half / step));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = (-dz / L) * (half / n);
    const nz = (dx / L) * (half / n);
    const K = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k <= K; k++) {
      const x = a.x + (dx * k) / K;
      const z = a.z + (dz * k) / K;
      for (let j = -n; j <= n; j++) m = Math.max(m, groundAt(x + nx * j, z + nz * j));
    }
  }
  return m;
}

/** A World Map trip: climb out, then to a gate 12 km out on the destination's approach. */
export function worldRoute(depF, F) {
  const thr = thresholdOf(F);
  const out = depF.length / 2 + 4000;
  const side = Math.sign(depF.cz - F.cz) || 1;
  void thr;
  return {
    route: [{ x: depF.cx + out * depF.dir, z: depF.cz, code: 'OUT', quiet: true }, ...approachLegs(F, side)],
    viaName: F.name || 'the sea',
  };
}

/** The highest ground (m) under a list of points and the legs between them. */
export function routeTop(pts) {
  let m = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1] || a;
    for (let k = 0; k <= 10; k++) m = Math.max(m, heightAt(a.x + ((b.x - a.x) * k) / 10, a.z + ((b.z - a.z) * k) / 10));
  }
  return m;
}
