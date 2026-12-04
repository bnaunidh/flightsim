/**
 * Autopilot.
 *
 * Holds the wings level, holds the height it was engaged at, and — if the game
 * has given you somewhere to go — turns towards it. It works by moving the
 * controls, exactly as the beginner assists do, so it can never do anything
 * you could not do yourself and it behaves sensibly at any airspeed.
 *
 * Two rules keep it out of the way:
 *   1. Touching the stick hands control straight back to you.
 *   2. It refuses to fly you into the ground: below a safe height it climbs.
 *
 * It deliberately does not land the aeroplane. Landing is the game.
 */

import * as THREE from '../vendor/three.module.js';
import { clamp } from '../core/noise.js';
import { AIRPORT, heightAt } from '../world/terrain.js';
import { SPEC } from '../aircraft/physics.js';
import { rotorAutopilot } from '../aircraft/rotor-assist.js';
import { navField, thresholdOf } from '../world/navfield.js';

/*
 * The owner, 2026-11-27: "different speed maxes for different aircraft, and
 * remove autopilot from aircraft that don't have them" — then: "all
 * custom/modern planes like jets and massimo should have autopilot".
 *
 * NO_AUTOPILOT: the types whose real counterparts are hand-flown — the Petrel
 * floatplane and the two light helicopters (an R44 or a Bell 407 has none).
 * Every jet, every custom plane (Massimo, the T-pose, the secret versions) has one. The player cannot
 * engage it in them; the game's own scripted saves (a mayday's emergency
 * system) are not the player's switch and are left alone.
 */
export const NO_AUTOPILOT = new Set(['petrel', 'r44', 'bell407']);
export function hasAutopilot(type) {
  const id = type && typeof type === 'object' ? type.id : type;
  return !!id && !NO_AUTOPILOT.has(id);
}

const r5 = (v) => Math.round(v / 5) * 5;
/**
 * The speeds the autopilot will accept for this aeroplane, in knots: from a
 * safe margin over its clean stall (1.3 Vs) to just under its never-exceed
 * speed (0.95 Vne) — not 55-260 for a Skylark and a 747 alike.
 */
export function apSpeedLimits(spec = SPEC) {
  let lo = 55;
  let hi = 260;
  try {
    const cl = spec.CL0 + spec.CLa * spec.alphaStall;
    const vs = Math.sqrt((2 * spec.mass * 9.80665) / (1.225 * spec.wingArea * cl)) * 1.94384;
    if (Number.isFinite(vs) && vs > 10) lo = Math.max(40, r5(vs * 1.3));
    if (Number.isFinite(spec.vne) && spec.vne > 0) hi = Math.floor((spec.vne * 1.94384 * 0.95) / 5) * 5;
  } catch (e) {
    /* the old range */
  }
  if (!(hi > lo + 10)) hi = lo + 10;
  return { lo, hi };
}

/**
 * What you can ask it to do. "Hold" is what it always did; the other two are
 * the jobs people actually want an autopilot for — get me back, and get me
 * lined up — and both hand control back before the interesting part.
 */
export const AP_MODES = [
  { id: 'hold', label: 'Hold heading and height', hint: 'Wings level on the heading and height you engaged at' },
  {
    id: 'level',
    label: 'Climb or descend to a height',
    hint: 'Sets off for the height on the slider and levels off there',
    usesAlt: true,
  },
  { id: 'field', label: 'Return to the airfield', hint: 'Flies overhead the field at 2,000 ft and holds' },
  { id: 'approach', label: 'Line up with the runway', hint: 'Intercepts the centreline and flies the glidepath down to 500 ft' },
];

const DEG = Math.PI / 180;
/** Where runway 09 begins, and the course you fly to reach it. */
const THRESHOLD = new THREE.Vector3(
  AIRPORT.runway.cx - AIRPORT.runway.length / 2,
  AIRPORT.elev,
  AIRPORT.runway.cz
);

const M_TO_FT = 3.28084;
/** Below this height above ground the autopilot climbs instead of holding. */
const SAFE_AGL_FT = 500;
/** How far the player has to move a control before it counts as taking over. */
const TAKEOVER = 0.14;
/** The fastest the commanded bank may change, degrees a second (a gentle roll into and out of a turn). */
export const ROLL_IN_DPS = 6;
/**
 * NAV over high ground. A DIRECT TO is a straight line over whatever is in
 * the way, and the 500 ft floor below only knew the ground under the wheels:
 * flown at 1,900 ft at Fjord's 2,750 ft ridge, the A320, the Skylark and an
 * F-22 on Ember all flew into the hill in NAV with PULL UP sounding (the
 * checker, w18). So while it follows a route it looks this many seconds
 * ahead, along where it is going and where it is turning to, and climbs to
 * clear the highest of it by the floor and a margin, at up to
 * NAV_TERRAIN_FPM (or a NAV_TERRAIN_GRADIENT climb, for a fast jet; only the
 * polite 800 under NAV_TERRAIN_SPEED_K x the stall speed, so it never trades
 * the hill for a stall) — then comes back down to the height it was holding.
 */
export const NAV_TERRAIN_LOOK_S = Object.freeze([4, 8, 12, 16, 20, 25, 30, 40, 50, 60]);
export const NAV_TERRAIN_MARGIN_FT = 300;
export const NAV_TERRAIN_FPM = 2500;
export const NAV_TERRAIN_GRADIENT = 0.12;
export const NAV_TERRAIN_SPEED_K = 1.4;

const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
const _nav = new THREE.Vector3();

/*
 * The helicopter's numbers. It flies low and slow on purpose — 150 ft over
 * the ground it can see ahead of it, not the aeroplane's 500, and 80 kt when
 * it is sent somewhere from a hover — and it comes to a hover over the thing
 * it was sent to rather than flying past it.
 */
const HELI_FLOOR_M = 46; // 150 ft
const HELI_CRUISE_KTS = 80;
const HELI_MAX_KTS = 110;
const HELI_LOOK_S = [0, 2, 4, 6];
const KTS = 1.94384;
const _heliOut = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
const _heliWant = { vs: 0, hdg: null, speed: 0, hover: false, x: null, z: null, reset: false };

/**
 * The pitch and roll loops' gain at speed: 1 up to AP_GAIN_REF x this aeroplane's
 * clean stall speed, then (ref / IAS)^2 — the elevator's bite grows with the
 * dynamic pressure, so the same loop gain at every speed.
 *
 * The owner, 2026-10-26, T-Pose Harrison at 549 kt ("really shaky at this
 * speed"). Hands off, the flight model is steady at 500+ kt (no hunting:
 * tests/features/shake.mjs). The autopilot was not: its gains were the
 * trainer's at any speed, so above ~150 kt in an airliner and at any speed in
 * a fighter the elevator went from stop to stop and the nose porpoised —
 * measured in the game, the A320 at 250 kt +/-12-19 degrees at 0.7 Hz, the
 * fighters and Harrison +/-8-18 degrees at up to 2.9 Hz, and the roll loop rocked
 * the fighters' wings +/-6-23 degrees at 180-549 kt.
 */
export const AP_GAIN_REF = 1.3;
/** The clean stall speed (m/s, sea level) from the type's wing, or 0 when it has no wing to say. */
export function stallMs(spec = SPEC) {
  if (!spec || !(spec.mass > 0) || !(spec.wingArea > 0)) return 0;
  const clMax = Math.max(0.6, (spec.CL0 || 0) + (spec.CLa || 5) * (spec.alphaStall || 0.26));
  return Math.sqrt((2 * spec.mass * 9.81) / (1.225 * spec.wingArea * clMax));
}

export function apGain(iasMs, spec = SPEC, tasMs = iasMs) {
  if (!spec || !(spec.mass > 0) || !(spec.wingArea > 0)) return 1;
  const vs = stallMs(spec);
  const ref = AP_GAIN_REF * vs;
  // IAS x TAS for the height loop: a vertical speed is the TRUE speed times the climb angle.
  const v2 = Math.max(0, iasMs || 0) * Math.max(0, tasMs || 0);
  return v2 > ref * ref ? clamp((ref * ref) / v2, 0.02, 1) : 1;
}

export class Autopilot {
  constructor() {
    this.engaged = false;
    this.targetAltFt = 1500;
    /**
     * The height on the slider. Kept apart from `targetAltFt` on purpose:
     * engaging in "hold" captures whatever height you are at, which would
     * throw away a number you had deliberately dialled in. Level change reads
     * this one instead, so setting 8,000 ft and then engaging does what it
     * says rather than levelling off where you already were.
     */
    this.selectedAltFt = 2000;
    /** Heading, speed and rate the pilot has dialled in, kept across modes. */
    this.selectedHeadingDeg = 90;
    this.selectedSpeedKts = 95;
    this.selectedVsFpm = 900;
    /** Set once a level change has arrived, so the label can stop nagging. */
    this.levelOff = false;
    this.targetSpeedKts = 95;
    this.holdHeadingDeg = null;
    this.mode = 'hold';
    this._iAlt = 0;
    this._iBank = 0;
    this._iSpd = 0;
    /** Set when a mode has finished its job and given the aeroplane back. */
    this.handedBack = null;
    /**
     * NAV: a route to follow (features/livemap — DIRECT TO and the flight
     * plan): `{ steer(ac) -> {x, z} | null, label(), onHeadingSelected() }`.
     * Followed in the two modes that hold a height (hold, level), so the
     * height it holds is unchanged; the lateral mode is then 'NAV', and
     * 'HDG' otherwise — the words a real autopilot's mode line uses.
     */
    this.nav = null;
    this.lateral = 'HDG';
    /** NAV is climbing over high ground ahead of the route (NAV_TERRAIN_LOOK_S). */
    this.terrainClimb = false;
    /** Autothrust: off (a hero cockpit's A/THR key), the autopilot leaves the thrust levers to the pilot. */
    this.athr = true;
  }

  setMode(id) {
    this.mode = AP_MODES.some((m) => m.id === id) ? id : 'hold';
    this.handedBack = null;
    if (this.mode === 'level') {
      this.targetAltFt = this.selectedAltFt;
      this.levelOff = false;
    }
    return this.mode;
  }

  /**
   * Dial in a heading while it is flying.
   *
   * Only meaningful in the two modes that hold what you give them. "Return to
   * the field" and "line up with the runway" both work out their own heading
   * every frame inside planFor(), so a heading set from outside would be
   * overwritten before it was ever used — and a control that silently does
   * nothing is worse than one that is not there. So this reports whether it
   * took, and the caller says so.
   */
  setSelectedHeading(deg) {
    const h = ((Math.round(deg) % 360) + 360) % 360;
    this.selectedHeadingDeg = h;
    // Dialling a heading in NAV is selecting HDG (a real autopilot's heading knob): the route waits.
    if (this.lateral === 'NAV' && this.nav && typeof this.nav.onHeadingSelected === 'function') {
      this.nav.onHeadingSelected();
      this.lateral = 'HDG';
    }
    if (this.mode === 'hold' || this.mode === 'level') {
      this.holdHeadingDeg = h;
      return { applied: true, heading: h };
    }
    return { applied: false, heading: h, why: this.mode };
  }

  /** Dial in a speed. Every mode honours this one. */
  setSelectedSpeed(kts) {
    const L = apSpeedLimits();
    this.targetSpeedKts = clamp(Math.round(kts), L.lo, L.hi);
    this.selectedSpeedKts = this.targetSpeedKts;
    return this.targetSpeedKts;
  }

  /** Dial in a climb or descent rate for the level change. */
  setSelectedVs(fpm) {
    this.selectedVsFpm = clamp(Math.round(fpm / 50) * 50, 200, 2000);
    return this.selectedVsFpm;
  }

  /** Dial in a height. Takes effect immediately if it is flying a level change. */
  setSelectedAlt(ft) {
    this.selectedAltFt = clamp(Math.round(ft), 500, 12000);
    if (this.mode === 'level') {
      this.targetAltFt = this.selectedAltFt;
      this.levelOff = false;
    } else if (this.mode === 'hold') {
      // In plain hold the slider is still the height it holds, as before.
      this.targetAltFt = this.selectedAltFt;
    }
    return this.selectedAltFt;
  }

  /**
   * Where this mode wants to go, and how high, worked out fresh each frame.
   * Returns null to mean "just hold what you were given".
   */
  planFor(ac) {
    if (this.mode === 'level') {
      // No target: hold the heading you handed over on and put all the effort
      // into the height. `target: null` means "keep flying the way you are
      // pointing", which is what a level change does — it is a vertical
      // instruction, not a navigational one.
      const r = ac.readouts();
      if (!this.levelOff && Math.abs(r.altFt - this.selectedAltFt) < 60 && Math.abs(r.vsFpm) < 260) {
        this.levelOff = true;
      }
      return { target: null, altFt: this.selectedAltFt, brisk: true };
    }
    // The World Map preview names the field you are at (world/navfield.js);
    // every other map has none, and flies the loaded airport as it always did.
    const NF = navField();
    if (this.mode === 'field') {
      // Overhead the field at 2,000 ft, which is where you would join.
      if (NF) return { target: new THREE.Vector3(NF.cx, NF.elev, NF.cz), altFt: (NF.elev + 610) * 3.28084 };
      return {
        target: new THREE.Vector3(AIRPORT.runway.cx, AIRPORT.elev, AIRPORT.runway.cz),
        altFt: (AIRPORT.elev + 610) * 3.28084,
      };
    }
    if (this.mode === 'approach' && NF) return this.approachTo(ac, NF);
    if (this.mode === 'approach') {
      // How far west of the threshold we are. Runway 09 is flown eastbound, so
      // the approach lies along -X from the threshold.
      const out = THRESHOLD.x - ac.pos.x;
      // A platform altitude, then the slope — which is how an approach is
      // actually flown, and it fixes the real problem: aiming straight at the
      // threshold from a long way out means flying level until the glidepath
      // comes up to meet you, and by then there is no room left to descend.
      // Levelling at 1,500 ft first gets the height off early.
      const PLATFORM_M = 460;
      // Only descend on the slope once actually pointing down the approach.
      // Coming at the field from the east it would start following the
      // glidepath while still turning through 180 degrees, and fly itself into
      // the ground a mile short with the runway behind it.
      const hdg = (Math.atan2(ac.vel.x, -ac.vel.z) * 180) / Math.PI;
      const offCourse = Math.abs(((hdg - AIRPORT.headingDeg + 540) % 360) - 180);
      const inbound = offCourse < 50 && Math.abs(ac.pos.z - AIRPORT.runway.cz) < 2200;
      const wantM = inbound
        ? AIRPORT.elev + Math.min(Math.max(0, out) * Math.tan(3 * DEG), PLATFORM_M)
        : AIRPORT.elev + PLATFORM_M;
      const highBy = ac.pos.y - wantM;
      // Remembered so the descent limit can be relaxed while it is catching up.
      this._highBy = highBy;
      if (out < 400) {
        // Either we have flown the approach and arrived, or we started behind
        // the field and have no approach to fly yet.
        if (ac.agl < 210 && Math.abs(ac.pos.z - AIRPORT.runway.cz) < 150) {
          this.handedBack =
            highBy > 120
              ? `Runway ahead, but you are ${Math.round(highBy)} m high — go around or lose it fast`
              : 'Established on the approach — landing is yours';
          return null;
        }
        // High, or past the runway, or coming at it from the wrong side. Go
        // round: position nine kilometres west at circuit height and start
        // again, which is what you would do rather than dive at it.
        return {
          target: new THREE.Vector3(THRESHOLD.x - 9000, AIRPORT.elev, AIRPORT.runway.cz),
          altFt: (AIRPORT.elev + 460) * 3.28084,
          repositioning: true,
        };
      }
      // Decision height: down the slope, lined up, runway in front of you.
      if (ac.agl < 62 && Math.abs(ac.pos.z - AIRPORT.runway.cz) < 120) {
        this.handedBack = 'Runway ahead — landing is yours';
        return null;
      }
      // Or established early: on the slope and on the centreline.
      if (out < 2600 && Math.abs(highBy) < 45 && Math.abs(ac.pos.z - AIRPORT.runway.cz) < 120) {
        this.handedBack = 'Established on the approach — landing is yours';
        return null;
      }
      // Aim at a point further down the centreline, which makes it intercept
      // and then track rather than chase the threshold from an angle.
      const ahead = Math.min(THRESHOLD.x, ac.pos.x + 1500);
      // Feed the glidepath's own rate of descent forward.
      //
      // Holding altitude with a proportional controller cannot track a target
      // that is itself descending — it settles at whatever error produces the
      // right rate, and that error was a steady 115 m above the slope the
      // whole way down. Telling it up front how fast the slope falls removes
      // the lag entirely; the proportional part then only has to correct what
      // is left.
      const onSlope = inbound && Math.max(0, out) * Math.tan(3 * DEG) < PLATFORM_M;
      const slopeFpm = onSlope ? -ac.groundSpeed * Math.tan(3 * DEG) * 196.85 : 0;
      return {
        target: new THREE.Vector3(ahead, AIRPORT.elev, AIRPORT.runway.cz),
        altFt: wantM * 3.28084,
        feedForwardFpm: slopeFpm,
      };
    }
    return null;
  }

  /**
   * The approach to a named field, either direction (world/navfield.js): the
   * same platform, slope, hand-backs and go-round as the loaded airport's,
   * with the threshold, the centreline and which way you fly it read from
   * the field. `dir` +1 is runway 09 (flown eastbound, the approach west of
   * the threshold), -1 runway 27.
   */
  approachTo(ac, F) {
    const dir = F.dir || 1;
    const thr = thresholdOf({ ...F, dir });
    const out = dir * (thr.x - ac.pos.x);
    const PLATFORM_M = 460;
    const course = dir > 0 ? 90 : 270;
    const hdg = (Math.atan2(ac.vel.x, -ac.vel.z) * 180) / Math.PI;
    const offCourse = Math.abs(((hdg - course + 540) % 360) - 180);
    const off = Math.abs(ac.pos.z - F.cz);
    const inbound = offCourse < 50 && off < 2200;
    // How far out, for the wheels and the flaps (main.js): along the
    // centreline once lined up, the straight distance to the threshold until
    // then, so an approach engaged abeam a field 30 km off does not put the
    // gear and full flap out at cruise speed (a 400 km sea makes that easy).
    this.approachOut = inbound ? out : Math.max(out, Math.hypot(thr.x - ac.pos.x, ac.pos.z - F.cz));
    const wantM = inbound ? F.elev + Math.min(Math.max(0, out) * Math.tan(3 * DEG), PLATFORM_M) : F.elev + PLATFORM_M;
    const highBy = ac.pos.y - wantM;
    this._highBy = highBy;
    if (out < 400) {
      if (ac.agl < 210 && off < 150) {
        this.handedBack = highBy > 120
          ? `Runway ahead, but you are ${Math.round(highBy)} m high — go around or lose it fast`
          : 'Established on the approach — landing is yours';
        return null;
      }
      return { target: new THREE.Vector3(thr.x - dir * 9000, F.elev, F.cz), altFt: (F.elev + 460) * 3.28084, repositioning: true };
    }
    if (ac.agl < 62 && off < 120) {
      this.handedBack = 'Runway ahead — landing is yours';
      return null;
    }
    if (out < 2600 && Math.abs(highBy) < 45 && off < 120) {
      this.handedBack = 'Established on the approach — landing is yours';
      return null;
    }
    const ahead = dir > 0 ? Math.min(thr.x, ac.pos.x + 1500) : Math.max(thr.x, ac.pos.x - 1500);
    const onSlope = inbound && Math.max(0, out) * Math.tan(3 * DEG) < PLATFORM_M;
    const slopeFpm = onSlope ? -ac.groundSpeed * Math.tan(3 * DEG) * 196.85 : 0;
    return { target: new THREE.Vector3(ahead, F.elev, F.cz), altFt: wantM * 3.28084, feedForwardFpm: slopeFpm };
  }

  /** @returns {boolean} whether it is now engaged */
  setEngaged(on, ac) {
    if (on && !this.engaged && SPEC.rotor) {
      /*
       * A helicopter holds what it has: the altitude it is at, no 1,000 ft
       * climb; and slow, the hover and the spot it is over. Sent somewhere
       * from a hover it goes at a sensible 80 kt.
       */
      const r = ac.readouts();
      const gsKts = ac.groundSpeed * KTS;
      this._lastAltFt = r.altFt;
      this.targetAltFt = this.mode === 'level' ? this.selectedAltFt : Math.round(r.altFt / 10) * 10;
      if (this.mode === 'level') this.levelOff = false;
      this.targetSpeedKts = gsKts < 25 ? HELI_CRUISE_KTS : clamp(Math.round(gsKts / 5) * 5, 40, HELI_MAX_KTS);
      this.selectedSpeedKts = this.targetSpeedKts;
      this.holdHeadingDeg = r.heading;
      this._heliHover = gsKts < 25;
      this._holdX = ac.pos.x;
      this._holdZ = ac.pos.z;
      this._heliReset = true;
      this.engaged = true;
      return true;
    }
    if (on && !this.engaged) {
      // Capture the current state so it does not lurch on engagement.
      const r = ac.readouts();
      // Hold the height you were at — but if you hand over low, climb to a
      // sensible 1,000 ft above the ground first. Nobody engages an autopilot
      // hoping to be left skimming the trees.
      const groundFt = r.altFt - r.aglFt;
      this._lastAltFt = r.altFt;
      this.targetAltFt =
        this.mode === 'level'
          ? // A level change was given a height on purpose. Capturing the
            // current one here would quietly cancel the instruction.
            this.selectedAltFt
          : clamp(Math.max(Math.round(r.altFt / 50) * 50, groundFt + 1000), 400, 12000);
      if (this.mode === 'level') this.levelOff = false;
      /*
       * Hold what you had, which is what a real autopilot does on engagement.
       *
       * The clamp used to be 70-120 kt — the trainer's range — so engaging it
       * in the airliner at 220 kt threw the target down to 120 and it pitched
       * up hard trying to wash off a hundred knots. It also silently discarded
       * whatever the speed slider was set to, which offers 55-260.
       */
      // On engaging, still at most 260 kt (the NAV and approach modes are tuned to it: a fighter engaged at
      // 350 tracked 7 degrees wide); the dial then goes up to this type's own top (apSpeedLimits).
      const L = apSpeedLimits();
      this.targetSpeedKts = clamp(Math.round(r.iasKts / 5) * 5, L.lo, Math.max(L.lo, Math.min(L.hi, 260)));
      this.selectedSpeedKts = this.targetSpeedKts;
      this.holdHeadingDeg = r.heading;
      this.selectedHeadingDeg = Math.round(r.heading) % 360;
      this._iAlt = 0;
      this._iBank = 0;
    this._iBank = 0;
      this._iSpd = 0;
    }
    this.engaged = on;
    // The bank command starts from the bank it was handed (update()).
    this._wantBank = NaN;
    return this.engaged;
  }

  /** True if the player has moved a control enough to want it back. */
  playerTookOver(input) {
    return (
      Math.abs(input.pitch) > TAKEOVER ||
      Math.abs(input.roll) > TAKEOVER ||
      Math.abs(input.yaw) > TAKEOVER ||
      // In a helicopter the lever is the autopilot's height: a hand on it
      // takes the machine back, exactly like the stick.
      (!!SPEC.rotor && !!input.leverHeld)
    );
  }

  /**
   * Produce control positions. Call only when engaged.
   *
   * @param {object} ac the aeroplane
   * @param {THREE.Vector3|null} target where to steer, or null to hold heading
   * @returns {{pitch:number, roll:number, yaw:number, throttle:number}}
   */
  update(dt, ac, target) {
    const r = ac.readouts();
    // Remembered so the status line can say whether it is on its way up or
    // down without the caller having to tell it.
    this._lastAltFt = r.altFt;

    // A mode's own plan takes precedence over whatever the game handed in.
    const plan = this.planFor(ac);
    if (plan) {
      // A plan with no target of its own leaves the steering alone rather than
      // cancelling it — that is how a level change keeps flying straight ahead
      // instead of snapping back to whatever the game last pointed it at.
      if (plan.target) target = plan.target;
      else if (plan.target === null) target = null;
      this.targetAltFt = plan.altFt;
      this._repositioning = !!plan.repositioning;
      this._ffFpm = plan.feedForwardFpm || 0;
      this._brisk = !!plan.brisk;
    }

    /* ---- NAV: the route from the live map, in the modes that hold a height ---- */
    const navPt = this.nav && (this.mode === 'hold' || this.mode === 'level') ? this.nav.steer(ac) : null;
    if (navPt) {
      _nav.set(navPt.x, ac.pos.y, navPt.z);
      target = _nav;
      // The heading bug follows the aeroplane in NAV (a real FCU's): a nudge selects HDG from where it points now.
      this.selectedHeadingDeg = Math.round(r.heading) % 360;
    } else if (this.lateral === 'NAV') {
      // The route ended or was cleared: hold the heading it is on now, not the one it was engaged on.
      this.holdHeadingDeg = r.heading;
      this.selectedHeadingDeg = Math.round(r.heading) % 360;
    }
    this.lateral = navPt ? 'NAV' : 'HDG';

    if (SPEC.rotor) return this._rotorUpdate(dt, ac, target, r);

    /* ---- Where do we want to be pointing? ---- */
    let wantHeading = this.holdHeadingDeg;
    if (target) {
      _to.subVectors(target, ac.pos);
      // Heading is measured clockwise from north, and -Z is north.
      wantHeading = (Math.atan2(_to.x, -_to.z) * 180) / Math.PI;
      if (wantHeading < 0) wantHeading += 360;
    }
    let hdgErr = ((wantHeading - r.heading + 540) % 360) - 180;

    /* ---- Roll: turn towards the target, never steeply ---- */
    // A 25 degree bank is a comfortable rate-one turn in this aeroplane.
    const bankNowDeg = (ac.bankAngleRad() * 180) / Math.PI;
    // ...and rolled into at no more than ROLL_IN_DPS: a big heading change (a DIRECT TO behind
    // you) stepped the command 0 → 25 at once, and a fighter overshot to 35 degrees in half a
    // second (tests/features/livemap-nav.mjs). A steady bank or hold is unchanged.
    const wantBankRaw = clamp(hdgErr * 0.8, -25, 25);
    if (!Number.isFinite(this._wantBank)) this._wantBank = clamp(bankNowDeg, -25, 25);
    const slew = ROLL_IN_DPS * dt;
    this._wantBank += clamp(wantBankRaw - this._wantBank, -slew, slew);
    const wantBankDeg = this._wantBank;
    // At speed, the same loop gain as slow (apGain): unscheduled, it rocked the fighters'
    // wings +/-6-23 degrees at 180-549 kt (tests/features/shake.mjs).
    const kr = apGain(r.iasKts / KTS);
    // ...and a slow trim on the bank error, or the scheduled loop is too weak to hold a bank
    // against the wing's own wish to level: an A320 at 250 kt stalled at 164 of a 180 turn.
    const bankErr = wantBankDeg - bankNowDeg;
    this._iBank = clamp((this._iBank || 0) + bankErr * 0.02 * kr * dt, -0.2, 0.2);
    const roll = clamp((bankErr * 0.055 - ac.omega.z * 0.55) * kr + this._iBank, -0.7, 0.7);

    /* ---- Pitch: hold height, but never fly into the ground ---- */
    let wantAlt = this.targetAltFt;
    // The floor that stops it flying you into the ground. It is 500 ft
    // normally — but on an approach that floor *is* the problem: every
    // approach stopped dead at 500 ft above the ground and handed over a
    // quarter of a mile from the runway and 460 ft high, which looked like a
    // descent-rate problem and was nothing of the sort. Lining up to land is
    // the one time you are supposed to go below it, so it becomes a decision
    // height instead.
    const floorFt = this.mode === 'approach' ? 185 : SAFE_AGL_FT;
    if (r.aglFt < floorFt) wantAlt = Math.max(wantAlt, r.altFt + (floorFt - r.aglFt));
    // NAV over high ground: clear the highest ground ahead (NAV_TERRAIN_LOOK_S above).
    let terrainClimb = false;
    if (navPt) {
      const clearFt = this._navGroundAheadFt(dt, ac, navPt) + SAFE_AGL_FT + NAV_TERRAIN_MARGIN_FT;
      if (clearFt > wantAlt) {
        wantAlt = clearFt;
        terrainClimb = true;
      }
    } else this._navGround = null;
    this.terrainClimb = terrainClimb;
    const altErrFt = wantAlt - r.altFt;
    // Aim for a vertical speed proportional to the error, capped so it is
    // always a gentle ride.
    // Normally a gentle ride. On an approach it is allowed to come down
    // properly: capped at 700 fpm it could not lose the height it needed
    // before reaching the runway, and handed you back a thousand feet high
    // and two miles out, which is not "lined up" in any useful sense.
    // A comfortable 700 fpm normally. On an approach it may come down at
    // 1,150 — and if it is well above the glidepath, properly, because at the
    // gentle rate it simply arrived at the runway a thousand feet high and
    // apologised. A real descent to intercept looks like this.
    // A level change is a deliberate instruction, so it may use a proper climb
    // and descent rate rather than the polite one — being told to go to 8,000
    // ft and getting there at 700 fpm is a five-minute wait.
    const downLimit =
      this.mode === 'approach'
        ? (this._highBy || 0) > 200
          ? -2000
          : -1150
        : this._brisk
          ? -(this.selectedVsFpm || 1200)
          : -700;
    // Over high ground in NAV: NAV_TERRAIN_FPM, or a 12% climb gradient if that is more (a jet at 400 kt).
    // ...but never at the cost of the speed: under NAV_TERRAIN_SPEED_K x the stall speed it climbs at the polite rate.
    const vStall = stallMs(SPEC);
    const terrainFast = terrainClimb && !(vStall > 0 && r.iasKts / KTS < vStall * NAV_TERRAIN_SPEED_K);
    const upLimit = terrainFast
      ? Math.max(NAV_TERRAIN_FPM, Math.hypot(ac.vel.x, ac.vel.z) * NAV_TERRAIN_GRADIENT * 196.85, this.selectedVsFpm || 0)
      : this._brisk
        ? this.selectedVsFpm || 1200
        : 800;
    const wantVsFpm = clamp(altErrFt * 1.6 + (this._ffFpm || 0), downLimit, upLimit);
    const vsErr = (wantVsFpm - r.vsFpm) / 1000;
    this._iAlt = clamp(this._iAlt + vsErr * dt * 0.35, -0.35, 0.35);
    // Steeper banks need back pressure or the nose drops through the turn.
    const bankLoad = Math.abs(bankNowDeg) / 25;
    // At speed: the height loop scheduled (apGain, on IAS x TAS: high up, by IAS alone, Concorde
    // still porpoised half a degree), the pitch-rate damper kept whole.
    const kq = apGain(r.iasKts / KTS, SPEC, ac.airspeed);
    let pitch = clamp((vsErr * 1.35 + this._iAlt + bankLoad * 0.06) * kq - ac.omega.x * 0.5, -0.75, 0.85);

    // Stall guard: whatever else is going on, do not pull into a stall.
    if (r.iasKts < 58) pitch = Math.min(pitch, 0.05);

    /* ---- Throttle: hold the speed ---- */
    const spdErr = (this.targetSpeedKts - r.iasKts) / 40;
    this._iSpd = clamp(this._iSpd + spdErr * dt * 0.25, -0.35, 0.45);
    // Climbing costs power, descending gives it back.
    const climbBias = clamp(wantVsFpm / 900, -0.25, 0.3);
    const throttle = clamp(0.6 + spdErr * 0.8 + this._iSpd + climbBias, 0.12, 1);

    /* ---- Yaw: keep the turn coordinated ---- */
    const yaw = clamp(ac.beta * 1.6, -0.5, 0.5);

    return { pitch, roll, yaw, throttle };
  }

  /**
   * The highest ground (feet, sea level at least) NAV will be over in the next
   * NAV_TERRAIN_LOOK_S: along the way it is going, and along the way to the
   * point it is steering for (where a turn takes it). Sampled four times a
   * second — twenty height samples — and held in between.
   */
  _navGroundAheadFt(dt, ac, navPt) {
    const g = this._navGround || (this._navGround = { t: 1, ft: 0 });
    g.t += dt;
    if (g.t < 0.25) return g.ft;
    g.t = 0;
    const vx = ac.vel.x;
    const vz = ac.vel.z;
    const gs = Math.hypot(vx, vz);
    const bx = navPt.x - ac.pos.x;
    const bz = navPt.z - ac.pos.z;
    const bl = Math.hypot(bx, bz) || 1;
    let m = Math.max(0, heightAt(ac.pos.x, ac.pos.z));
    if (gs > 1) {
      for (const t of NAV_TERRAIN_LOOK_S) {
        const d = gs * t;
        m = Math.max(m, heightAt(ac.pos.x + vx * t, ac.pos.z + vz * t), heightAt(ac.pos.x + (bx / bl) * d, ac.pos.z + (bz / bl) * d));
      }
    }
    g.ft = m * M_TO_FT;
    return g.ft;
  }

  /**
   * The helicopter's controls: the plan and the target are the aeroplane's,
   * the flying is rotorAutopilot()'s (rotor-assist.js) — the lever holds the
   * height and the nose the speed, which is the other way round from a wing.
   */
  _rotorUpdate(dt, ac, target, r) {
    const w = _heliWant;
    w.reset = !!this._heliReset;
    this._heliReset = false;
    w.hdg = this.holdHeadingDeg;
    w.speed = Math.min(this.targetSpeedKts, HELI_MAX_KTS) / KTS;
    w.hover = false;
    w.x = null;
    w.z = null;
    this._heliArriving = false;
    if (target) {
      const dx = target.x - ac.pos.x;
      const dz = target.z - ac.pos.z;
      const d = Math.hypot(dx, dz);
      // Slow down in time to stop over it: 1 m/s^2 from 25 m short.
      w.speed = Math.min(w.speed, Math.sqrt(2 * Math.max(0, d - 25)));
      if (d > 30) {
        w.hdg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      } else {
        w.hover = true;
        w.x = target.x;
        w.z = target.z;
        this._heliArriving = true;
        if (d < 8 && ac.groundSpeed < 2) this.handedBack = 'Over the target — you have control';
      }
    } else if (this._heliHover && this.mode === 'hold') {
      w.hover = true;
      w.x = this._holdX;
      w.z = this._holdZ;
    }
    // Height: what it was given, and never lower than 150 ft over the
    // highest ground it will be over in the next six seconds.
    let wantM = this.targetAltFt / 3.28084;
    if (!w.hover) {
      let g = -Infinity;
      for (const t of HELI_LOOK_S) g = Math.max(g, heightAt(ac.pos.x + ac.vel.x * t, ac.pos.z + ac.vel.z * t));
      wantM = Math.max(wantM, Math.max(0, g) + HELI_FLOOR_M);
    }
    const upMs = this._brisk ? (this.selectedVsFpm || 1200) / 196.85 : 4;
    const downMs = this._brisk ? (this.selectedVsFpm || 1200) / 196.85 : 4;
    w.vs = clamp((wantM - ac.pos.y) * 0.4 + (this._ffFpm || 0) / 196.85, -downMs, upMs);
    return rotorAutopilot(ac, SPEC, dt, w, _heliOut);
  }

  /** One-line description for the HUD. */
  status(target) {
    const alt = `${Math.round(this.targetAltFt).toLocaleString()} ft`;
    if (SPEC.rotor && this.mode === 'hold' && (this._heliArriving || (!target && this._heliHover))) {
      return `AUTO · HOVER · ${alt}`;
    }
    const nav = this.lateral === 'NAV' && this.nav ? `NAV ${this.nav.label()} · ${this.terrainClimb ? 'TERRAIN · ' : ''}` : '';
    if (this.mode === 'level') {
      if (this.levelOff) return `AUTO · ${nav}LEVEL ${alt}`;
      const up = this.targetAltFt > this._lastAltFt;
      return `AUTO · ${nav}${up ? 'CLIMBING' : 'DESCENDING'} TO ${alt}`;
    }
    if (this.mode === 'approach') return this._repositioning ? `AUTO · POSITIONING · ${alt}` : `AUTO · APPROACH · ${alt}`;
    if (this.mode === 'field') return `AUTO · TO FIELD · ${alt}`;
    if (nav) return `AUTO · ${nav}${alt}`;
    return target ? `AUTO · ${alt} · to target` : `AUTO · ${alt}`;
  }
}
