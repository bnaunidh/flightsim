/**
 * Autopilot.
 *
 * Holds the wings level and the height it was engaged at, and turns towards where the game sends it, by moving the
 * controls: it can do nothing you could not. Touching the stick hands control back; below a safe height it climbs.
 * It deliberately does not land the aeroplane. Landing is the game.
 *
 * The long notes behind the short comments here: .claude/devtools/autopilot-law.md
 */

import * as THREE from '../vendor/three.module.js';
import { clamp } from '../core/noise.js';
import { AIRPORT, heightAt } from '../world/terrain.js';
import { SPEC } from '../aircraft/physics.js';
import { rotorAutopilot } from '../aircraft/rotor-assist.js';
import { navField, thresholdOf } from '../world/navfield.js';

/* Hand-flown in real life, so no autopilot here (the owner, 2026-11-27); every jet and custom type has one. */
export const NO_AUTOPILOT = new Set(['petrel', 'r44', 'bell407']);
export function hasAutopilot(type) {
  const id = type && typeof type === 'object' ? type.id : type;
  return !!id && !NO_AUTOPILOT.has(id);
}

const r5 = (v) => Math.round(v / 5) * 5;
/** The speeds it accepts for this aeroplane, knots: 1.3 x the clean stall to 0.95 x the never-exceed speed. */
export function apSpeedLimits(spec = SPEC) {
  let lo = 55;
  let hi = 260;
  try {
    const cl = spec.CL0 + spec.CLa * spec.alphaStall;
    const vs = Math.sqrt((2 * spec.mass * 9.80665) / (1.225 * spec.wingArea * cl)) * 1.94384;
    if (Number.isFinite(vs) && vs > 10) lo = Math.max(40, r5(vs * 1.3));
    const top = spec.top || spec.vne;
    if (top > 0) hi = Math.floor((top * 1.94384 * 0.95) / 5) * 5;
  } catch (e) {
    /* the old range */
  }
  if (!(hi > lo + 10)) hi = lo + 10;
  return { lo, hi };
}

/** What you can ask it to do; field and approach hand control back before the landing. */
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
const TAN3 = Math.tan(3 * DEG);

const M_TO_FT = 3.28084;
/** Below this height above ground the autopilot climbs instead of holding. */
const SAFE_AGL_FT = 500;
/** How far the player has to move a control before it counts as taking over. */
const TAKEOVER = 0.14;
/** The fastest the commanded bank may change, degrees a second (a gentle roll into and out of a turn). */
export const ROLL_IN_DPS = 6;
/** NAV over high ground: it looks this far ahead (seconds) and climbs to clear the highest of it by the floor and a margin. */
export const NAV_TERRAIN_LOOK_S = Object.freeze([4, 8, 12, 16, 20, 25, 30, 40, 50, 60]);
export const NAV_TERRAIN_MARGIN_FT = 300;
export const NAV_TERRAIN_FPM = 2500;
export const NAV_TERRAIN_GRADIENT = 0.12;
export const NAV_TERRAIN_SPEED_K = 1.4;
/** The clearance (m) its paper flight over the ground ahead must keep, and the headings off the route it tries (degrees). */
export const NAV_CLEAR_M = 90;
const NAV_ASIDE = [20, 40, 60, 90, 135, 180];
/** Turned aside, it keeps climbing for the ridge this long after (s), so it comes back higher. */
const NAV_ASIDE_HOLD_S = 120;

const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
const _nav = new THREE.Vector3();

/* The helicopter's numbers: low (150 ft) and slow (80 kt) on purpose, and it hovers over what it was sent to. */
const HELI_FLOOR_M = 46; // 150 ft
const HELI_CRUISE_KTS = 80;
const HELI_MAX_KTS = 110;
const HELI_LOOK_S = [0, 2, 4, 6];
const KTS = 1.94384;
const _heliOut = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
const _heliWant = { vs: 0, hdg: null, speed: 0, hover: false, x: null, z: null, reset: false };

/** The clean stall speed (m/s, sea level) from the type's wing, or 0 when it has no wing to say. */
export function stallMs(spec = SPEC) {
  if (!spec || !(spec.mass > 0) || !(spec.wingArea > 0)) return 0;
  const clMax = Math.max(0.6, (spec.CL0 || 0) + (spec.CLa || 5) * (spec.alphaStall || 0.26));
  return Math.sqrt((2 * spec.mass * 9.81) / (1.225 * spec.wingArea * clMax));
}

/** The steepest bank it turns with (degrees). */
const BANK_MAX = 25;
const FPM = 196.85;
/** How hard it will change its vertical speed (m/s^2): a tenth of a g for a passenger, a quarter for the ground. */
const COMFORT_MS2 = 1.0;
const URGENT_MS2 = 2.5;
/** The deceleration it plans to level off with (m/s^2) — under COMFORT_MS2, so the level-off is one it can fly. */
const CAPTURE_MS2 = 0.5;
/** How far before the top of the glidepath (m) to start the push-over. */
function slopeLeadM(groundSpeed) {
  const gs = Math.max(0, groundSpeed || 0);
  return (gs * ((gs * TAN3) / COMFORT_MS2)) / 2;
}
/** Under SLOW_K x the stall speed it stops climbing; at SLOW_K0 x it descends for speed. */
const SLOW_K = 1.2;
const SLOW_K0 = 1.06;
/** The pitch-attitude loop's speed (rad/s) and damping. */
const W_THETA = 2.0;
const Z_THETA = 0.9;
/** The share of an attitude error it asks for at once as angle of attack (see gainsFor). */
const STIFF_K = 0.45;

const _g = {
  kHdg: 0.8, kBank: 1, kRoll: 0, kTheta: 1, kQ: 0, kPath: 0.6, kiPath: 0.5, tauH: 6, stallIas: 0, alphaTop: 0.2,
  alphaTrim: 0,
  /** The stick that holds this angle of attack (the tail's moment balanced), less what the trim wheel already holds. */
  elevTrim: (ac, alpha) => {
    const de = SPEC.Cmde || -1;
    return clamp(((SPEC.Cmalpha || 0) * alpha) / de - (ac.trim || 0), -0.5, 0.6);
  },
};
/**
 * The loops' gains for this aeroplane as it is flying now, each solved from what the controls buy at this speed
 * and height (tests/features/autopilot-hold.mjs).
 */
export function gainsFor(ac, spec = SPEC) {
  const g = _g;
  const V = Math.max(15, ac.airspeed || 0);
  let q = 0.5 * ac.density * V * V;
  let vSafe = Math.max(12, V);
  if (spec.qMax && q > spec.qMax) {
    vSafe = Math.max(12, V * Math.sqrt(spec.qMax / q));
    q = spec.qMax;
  }
  const simple = ac.mode === 'simplified';
  const S = spec.wingArea || 16;
  const b = spec.wingSpan || 11;
  const c = spec.chord || 1.5;
  // Roll.
  const baseR = (q * S * b) / (spec.Izz || 1300);
  const A = Math.max(0.3, baseR * Math.abs(spec.Clda || 0.07));
  const D = baseR * Math.abs(spec.Clp || 0.5) * (b / (2 * vSafe)) + (simple ? 900 / 1300 : 0);
  const wnDutch = Math.sqrt(Math.max(0.05, ((q * S * b) / (spec.Iyy || 2600)) * Math.abs(spec.Cnb || 0.08)));
  const wB = clamp(0.8 * wnDutch, 1.0, 2.0);
  // A wing damps its own roll hard (D): an aileron buys a roll rate, so wB x D as well as wB^2.
  g.kBank = Math.min((wB * wB + wB * D) / A, 2.2);
  g.kRoll = clamp((2 * Math.sqrt(g.kBank * A) - D) / A, 0, 1.5);
  // Pitch.
  const baseP = (q * S * c) / (spec.Ixx || 1800);
  const Md = Math.max(0.2, baseP * Math.abs(spec.Cmde || 0.75));
  const Ma = baseP * Math.abs(spec.Cmalpha || 1);
  const Dq = baseP * Math.abs(spec.Cmq || 16) * (c / (2 * vSafe)) + (simple ? 0.5 : 0);
  // A stable aeroplane (Ma) does not swing its nose round: the elevator sets a new angle of attack at once and the
  // flight path, and the nose with it, follows over tauPath.
  const tauPath = ((spec.mass + (ac.extraMass || 0)) * V) / Math.max(1, q * S * (spec.CLa || 5));
  g.kTheta = Math.min((W_THETA * W_THETA + STIFF_K * Ma) / Md, 4);
  const wT = Math.sqrt(g.kTheta * Md + Ma);
  g.kQ = clamp((2 * Z_THETA * wT - Dq) / Md, 0, 2.5);
  // The outer loops, as fast as the pitch loop under them allows (weak elevator, slow and heavy: slower).
  const wNose = (g.kTheta * Md) / (Ma * tauPath + W_THETA);
  const slow = clamp(wNose / W_THETA, 0.35, 1);
  // The path follows the nose over tauPath (under a second; several, high up on a small wing): more
  // of the path error straight to the nose as it gets slower.
  g.kPath = clamp(0.75 * tauPath, 0.6, 2.4);
  g.kiPath = Math.min(0.5 * slow, ((1 + g.kPath) * (1 + g.kPath)) / (4 * tauPath));
  // The height loop: four times slower than the slower of the two under it, six seconds at best.
  g.tauH = clamp(4 / Math.min(wNose, (1 + g.kPath) / tauPath), 6, 15);
  // Heading: degrees of bank per degree off, so that rolling out of BANK_MAX asks for ROLL_IN_DPS at most.
  g.kHdg = clamp(((ROLL_IN_DPS * 0.8) / (BANK_MAX * 9.81)) * V, 0.8, 3);
  // The stall, with the flaps it has out now.
  const flaps = ac.flaps || 0;
  const aStall = (spec.alphaStall || 0.26) - flaps * 0.03;
  const clMax = Math.max(0.6, (spec.CL0 || 0) + flaps * (spec.flapCL ?? 0.62) + (spec.CLa || 5) * aStall);
  g.stallIas = spec.mass > 0 ? Math.sqrt((2 * (spec.mass + (ac.extraMass || 0)) * 9.81) / (1.225 * S * clMax)) : 0;
  g.alphaTop = aStall - 0.045;
  // The angle of attack that carries the weight at this speed.
  const clNeed = ((spec.mass + (ac.extraMass || 0)) * 9.81) / Math.max(1, q * S);
  g.alphaTrim = clamp((clNeed - (spec.CL0 || 0) - flaps * (spec.flapCL ?? 0.62)) / (spec.CLa || 5), -0.15, g.alphaTop);
  return g;
}

/** The propeller law of the flight model's thrust (physics.js). */
const propLaw = (V) => clamp(1 - V / 200, 0.12, 1);
/** Full power's spare thrust at this true airspeed and bank, as a climb gradient. */
function navSpare(N, V, bank) {
  const qS = 0.5 * N.rho * V * V * SPEC.wingArea;
  const cl = N.W / qS / Math.cos(bank);
  return (N.T * (SPEC.reheat ? 1 : propLaw(V) / N.e) - qS * (N.cd + SPEC.k * cl * cl)) / N.W;
}
/** The best climb (m/s) there: the spare thrust, and the speed over N.vMin spent over six seconds. */
const navClimbMs = (N, V, bank) => V * Math.min(0.35, navSpare(N, V, bank) + (V - N.vMin) / 59);
/** Flies a heading on paper for `secs`, at the best climb and in this wind: how much it clears the ground by, less what it should (m). */
function navFlight(ac, N, hdg, secs, turn) {
  let { x, y, z } = ac.pos;
  let V = Math.max(15, ac.airspeed);
  let vs = ac.vs;
  const air = ac._airRel;
  const wx = ac.vel.x - air.x;
  const wz = ac.vel.z - air.z;
  let trk = Math.atan2(air.x, -air.z);
  let left = Math.atan2(Math.sin(hdg - trk), Math.cos(hdg - trk));
  let bank = ac.bankAngleRad();
  let least = Infinity;
  const h = 1.2;
  for (let t = h; t < secs; t += h) {
    // Rolled as update() rolls it: BANK_MAX at ROLL_IN_DPS, or a third more, twice as fast, turning aside (`turn`).
    bank += clamp(clamp(left * 2, -0.43 * turn, 0.43 * turn) - bank, -0.1 * turn * turn * h, 0.1 * turn * turn * h);
    const s = ((8.2 * Math.tan(bank)) / V) * h; // (a turn as flown is a sixth slower than the sum)
    trk += s;
    left -= s;
    vs += clamp(navClimbMs(N, V, bank) - vs, -4 * h, 4 * h);
    V = Math.max(15, V + h * 9.81 * (navSpare(N, V, bank) - vs / V));
    x += (Math.sin(trk) * V + wx) * h;
    z += (wz - Math.cos(trk) * V) * h;
    y += vs * h;
    least = Math.min(least, y - Math.max(0, heightAt(x, z)) - Math.min(NAV_CLEAR_M, N.agl * 0.3 + 6 * t));
  }
  return least;
}

export class Autopilot {
  constructor() {
    this.engaged = false;
    this.targetAltFt = 1500;
    /** The height on the slider. */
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
    this._iBank = 0;
    this._iSpd = 0;
    /** Set when a mode has finished its job and given the aeroplane back. */
    this.handedBack = null;
    /** NAV: a route to follow (features/livemap — DIRECT TO and the flight plan): `{ steer(ac) -> {x, z} | null, label(), onHeadingSelected() }`. */
    this.nav = null;
    this.lateral = 'HDG';
    /** NAV is climbing over high ground ahead of the route (NAV_TERRAIN_LOOK_S). */
    this.terrainClimb = false;
    /** The heading it has turned aside to (radians), when no climb clears the ground on the route; or null. */
    this.aside = null;
    /** Autothrust: off (a hero cockpit's A/THR key), the autopilot leaves the thrust levers to the pilot. */
    this.athr = true;
  }

  setMode(id) {
    this.mode = AP_MODES.some((m) => m.id === id) ? id : 'hold';
    this.handedBack = null;
    this._appK = null;
    if (this.mode === 'level') {
      this.targetAltFt = this.selectedAltFt;
      this.levelOff = false;
    }
    return this.mode;
  }

  /** Dial in a heading while it is flying. */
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

  /** Where this mode wants to go, and how high, worked out fresh each frame. */
  planFor(ac) {
    if (this.mode === 'level') {
      // No target: hold the heading handed over; a level change is a vertical instruction, not a navigational one.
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
    // The loaded airport's 09 when no field is named.
    if (this.mode === 'approach') return this.approachTo(ac, NF || { cx: AIRPORT.runway.cx, cz: AIRPORT.runway.cz, elev: AIRPORT.elev, length: AIRPORT.runway.length });
    return null;
  }

  /**
   * The approach to a field: `dir` +1 is runway 09, flown eastbound, -1 runway 27. A platform, then the 3 degree slope,
   * handed back established. Never under the ground ahead; round again by a base point; high ground on the final is refused.
   */
  approachTo(ac, F) {
    const dir = F.dir || 1;
    const thr = thresholdOf({ ...F, dir });
    const out = dir * (thr.x - ac.pos.x);
    const top = F.elev + 460;
    // The captain's surveyed final (F.tan): its slope, and neither refused nor floored here.
    const T3 = F.tan || TAN3;
    const hdg = (Math.atan2(ac.vel.x, -ac.vel.z) * 180) / Math.PI;
    const off = Math.abs(ac.pos.z - F.cz);
    const inbound = Math.abs(((hdg - 90 * dir + 540) % 360) - 180) < 50 && off < 2200;
    // How far out, for the wheels and the flaps (main.js): along the centreline once lined up, straight-line until then.
    this.approachOut = inbound ? out : Math.max(out, Math.hypot(thr.x - ac.pos.x, ac.pos.z - F.cz));
    const rw = dir > 0 ? '09' : '27';
    if (this._appK !== thr.x + F.cz / 7) {
      this._appK = thr.x + F.cz / 7;
      this._base = null;
      this._tries = 0;
      // Ground within 30 m of the glidepath, from where it is handed back out to the platform: this way in is not flown.
      this.blocked = false;
      // (Nearer in, only a hill on the centreline that stands 40 m through it.)
      for (let d = F.tan ? 9e3 : 900; d < 8800; d += 100) {
        for (let l = -150; l <= 150; l += 150) if (heightAt(thr.x - dir * d, F.cz + (d < 2600 ? 0 : l)) - F.elev > d * TAN3 + (d < 2600 ? 40 : -30)) this.blocked = true;
      }
    }
    if (this.blocked) {
      this.handedBack = `High ground on the approach to runway ${rw}: it is not flown. You have control`;
      return null;
    }
    // Down the slope only when pointing down the approach.
    const slope = inbound ? Math.min(F.elev + Math.max(0, out) * T3, top) : top;
    let wantM = slope;
    if (inbound && !F.tan) {
      // Never under the ground the next 24 s bring (to the threshold at most; a lane as wide as it is off the
      // centreline, 200 m each side at most): over it by half the slope's own height, 150 m at most.
      const gs = Math.max(1, ac.groundSpeed);
      const T = Math.min(24, Math.max(0, out) / gs) / 8;
      let g = 0;
      for (let i = 0; i < 9; i++) {
        for (let k = -1; k < 2; k++) {
          const w = (k * Math.min(200, off)) / gs;
          g = Math.max(g, heightAt(ac.pos.x + ac.vel.x * T * i - ac.vel.z * w, ac.pos.z + ac.vel.z * T * i + ac.vel.x * w));
        }
      }
      wantM = Math.max(slope, g + Math.min(150, (slope - F.elev) / 2));
    }
    const highBy = ac.pos.y - slope;
    this._highBy = highBy;
    const lined = inbound && off < 120;
    if (!this._base) {
      if (out < 400 && inbound && off < 150 && ac.agl < 210) {
        this.handedBack = highBy > 120
          ? `Runway ahead, but you are ${Math.round(highBy)} m high — go around or lose it fast`
          : 'Established on the approach — landing is yours';
        return null;
      }
      if (lined && ac.agl < 62) {
        this.handedBack = 'Runway ahead — landing is yours';
        return null;
      }
      if (lined && out < 2600 && Math.abs(highBy) < 45) {
        this.handedBack = 'Established on the approach — landing is yours';
        return null;
      }
      // Past it, not lined up by 200 ft, or 2.6 km out and not nearly lined up or far too high: round again, by a base
      // point 9 km out and two turns' radius to its own side; three times at most.
      if (out < (lined ? 400 : 1200) || (out < 2600 && !(inbound && off < 400 && highBy < 90))) {
        if (++this._tries > 3) {
          this.handedBack = `No stable approach to runway ${rw} in three tries. You have control`;
          return null;
        }
        this._base = new THREE.Vector3(thr.x - dir * 9000, F.elev, F.cz + (Math.sign(ac.pos.z - F.cz) || 1) * clamp(ac.groundSpeed ** 2 / 2.3, 1500, 5000));
      }
    }
    if (this._base) {
      if (out < 9000) return { target: this._base, altFt: top * M_TO_FT, repositioning: true, look: this._base };
      this._base = null;
    }
    const target = new THREE.Vector3(dir > 0 ? Math.min(thr.x, ac.pos.x + 1500) : Math.max(thr.x, ac.pos.x - 1500), F.elev, F.cz);
    const onSlope = wantM === slope && inbound && Math.max(0, out - slopeLeadM(ac.groundSpeed)) * T3 < 460;
    return { target, altFt: wantM * M_TO_FT, feedForwardFpm: onSlope ? -ac.groundSpeed * T3 * FPM : 0, look: inbound ? null : target, crab: inbound };
  }

  /** @returns {boolean} whether it is now engaged */
  setEngaged(on, ac) {
    if (on && !this.engaged && SPEC.rotor) {
      /* A helicopter holds what it has: the altitude it is at, no 1,000 ft climb; and slow, the hover and the spot it is over. */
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
      // Hold the height you were at — but if you hand over low, climb to a sensible 1,000 ft above the ground first.
      const groundFt = r.altFt - r.aglFt;
      this._lastAltFt = r.altFt;
      this.targetAltFt =
        this.mode === 'level'
          ? this.selectedAltFt // given on purpose: capturing this one would cancel it
          : // The height it can level off at from here (not the one it is passing), whatever it is:
            // above the dial's 12,000 ft it used to descend to 12,000.
            clamp(Math.max(Math.round((r.altFt + this._levelLeadFt(r.vsFpm)) / 50) * 50, groundFt + 1000), 400, 99000);
      if (this.mode === 'level') this.levelOff = false;
      /* Hold what you had, which is what a real autopilot does on engagement. */
      // On engaging, still at most 260 kt (the NAV and approach modes are tuned to it: a fighter engaged at
      // 350 tracked 7 degrees wide); the dial then goes up to this type's own top (apSpeedLimits).
      const L = apSpeedLimits();
      this.targetSpeedKts = clamp(Math.round(r.iasKts / 5) * 5, L.lo, Math.max(L.lo, Math.min(L.hi, 260)));
      this.selectedSpeedKts = this.targetSpeedKts;
      // Handed over in a turn: the heading it will have rolled level on, not the one it is passing.
      this.holdHeadingDeg = (r.heading + this._rollOutLeadDeg(ac) + 360) % 360;
      this.selectedHeadingDeg = Math.round(this.holdHeadingDeg) % 360;
      this._iBank = 0;
      this._iSpd = 0;
      // The loops start from what the aeroplane is doing (update()): no step in the elevator.
      this._vsCmd = NaN;
      this._thI = NaN;
      this._elI = NaN;
    }
    this._nav = this.aside = null;
    this.terrainClimb = false;
    this.engaged = on;
    // The bank command starts from the bank it was handed (update()).
    this._wantBank = NaN;
    return this.engaged;
  }

  /** How far past here (ft) it takes to level off from this vertical speed at COMFORT_MS2. */
  _levelLeadFt(vsFpm) {
    const v = clamp(vsFpm / FPM, -15, 15);
    return ((v * Math.abs(v)) / (2 * COMFORT_MS2)) * M_TO_FT;
  }

  /** How far the heading still turns (degrees) while it rolls level from this bank at ROLL_IN_DPS. */
  _rollOutLeadDeg(ac) {
    const bank = clamp(typeof ac.bankAngleRad === 'function' ? ac.bankAngleRad() : 0, -0.6, 0.6);
    const v = Math.max(20, ac.airspeed || 0);
    const rate = ((9.81 * Math.tan(bank)) / v) * (180 / Math.PI);
    return (rate * (Math.abs(bank) * (180 / Math.PI))) / ROLL_IN_DPS / 2;
  }

  /** Handing back to a pilot: the elevator it holds goes on the trim wheel, so the nose does not drop away. */
  handBack(ac) {
    if (!this.engaged || SPEC.rotor || ac.onGround || ac.crashed || !Number.isFinite(this._elI)) return;
    ac.trim = clamp((ac.trim || 0) + this._elI, -0.45, 0.45);
  }

  /** True if the player has moved a control enough to want it back. */
  playerTookOver(input) {
    return (
      Math.abs(input.pitch) > TAKEOVER ||
      Math.abs(input.roll) > TAKEOVER ||
      Math.abs(input.yaw) > TAKEOVER ||
      // A helicopter's lever is the autopilot's height: a hand on it takes it back too.
      (!!SPEC.rotor && !!input.leverHeld)
    );
  }

  /** Produce control positions. */
  update(dt, ac, target) {
    const r = ac.readouts();
    // (for the status line: on its way up or down)
    this._lastAltFt = r.altFt;

    // A mode's own plan takes precedence over whatever the game handed in.
    const plan = this.planFor(ac);
    if (plan) {
      // A plan with no target of its own leaves the steering alone rather than cancelling it.
      if (plan.target) target = plan.target;
      else if (plan.target === null) target = null;
      this.targetAltFt = plan.altFt;
      this._repositioning = !!plan.repositioning;
      this._ffFpm = plan.feedForwardFpm || 0;
      this._brisk = !!plan.brisk;
    } else this._ffFpm = 0; // the glidepath's rate ends with the approach: a hold after one sat 90 ft low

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
      // Down the final the track is what is steered, not the nose: a crosswind held it 300 m downwind of the centreline.
      if (plan && plan.crab) wantHeading += r.heading - Math.atan2(ac.vel.x, -ac.vel.z) / DEG;
      if (wantHeading < 0) wantHeading += 360;
    }
    const G = gainsFor(ac, SPEC);
    const dtc = Math.min(Math.max(dt, 0), 0.1);
    // NAV over high ground: the ground ahead, and the way past it (_navLook).
    // ...and the ground on the way round to an approach, and on to its centreline.
    const look = navPt || (plan && plan.look);
    const N = look ? this._navLook(dtc, ac, look, G) : (this._nav = this.aside = null);
    if (this.aside !== null) wantHeading = this.aside / DEG;
    let hdgErr = ((((wantHeading - r.heading) % 360) + 540) % 360) - 180;

    /* ---- Roll: turn towards the target, never steeply ---- */
    // The aeroplane's own assists stand down while this flies it (physics.js, `apFlying`).
    ac.apFlying = 0.25;
    // A 25 degree bank is a comfortable rate-one turn in this aeroplane.
    const bankNowDeg = (ac.bankAngleRad() * 180) / Math.PI;
    // ...and rolled into at no more than ROLL_IN_DPS (a stepped command overshot a fighter to 35 degrees).
    const bankMax = this.aside !== null ? 33 : BANK_MAX;
    const wantBankRaw = clamp(hdgErr * G.kHdg, -bankMax, bankMax);
    if (!Number.isFinite(this._wantBank)) this._wantBank = clamp(bankNowDeg, -BANK_MAX, BANK_MAX);
    const slew = ROLL_IN_DPS * (this.aside !== null ? 2 : 1) * dtc;
    this._wantBank += clamp(wantBankRaw - this._wantBank, -slew, slew);
    const wantBankDeg = this._wantBank;
    // Bank to aileron (G.kBank, G.kRoll), and a slow trim for whatever the wing wants on its own.
    const bankErr = (wantBankDeg - bankNowDeg) * DEG;
    const rollRaw = bankErr * G.kBank + ac.omega.z * G.kRoll + (this._iBank || 0);
    const roll = clamp(rollRaw, -0.7, 0.7);
    if (roll === rollRaw || rollRaw * bankErr < 0) this._iBank = clamp((this._iBank || 0) + bankErr * G.kBank * 0.3 * dtc, -0.6, 0.6);

    /* ---- Pitch: hold height, but never fly into the ground ---- */
    let wantAlt = this.targetAltFt;
    // The floor that stops it flying you into the ground: 500 ft, and on an approach — the one
    // time you are meant to go below it — a decision height instead.
    const floorFt = this.mode === 'approach' ? 185 : SAFE_AGL_FT;
    const low = r.aglFt < floorFt;
    if (low) wantAlt = Math.max(wantAlt, r.altFt + (floorFt - r.aglFt));
    // NAV over high ground: clear the highest ground ahead (NAV_TERRAIN_LOOK_S above).
    let terrainClimb = false;
    if (N) {
      const clearFt = Math.max(N.ft + SAFE_AGL_FT + NAV_TERRAIN_MARGIN_FT, N.holdS > 0 ? N.holdFt : 0);
      if (clearFt > wantAlt) {
        wantAlt = clearFt;
        terrainClimb = true;
      } else if (this.aside !== null || (clearFt > r.altFt && N.ft > r.altFt - r.aglFt + SAFE_AGL_FT)) terrainClimb = true; // a hill ahead, on the way up to a height over it
    }
    this.terrainClimb = terrainClimb;
    // A comfortable 700 fpm normally; 1,150 on an approach, up to 2,000 by 200 m above the glidepath; and a level change, a
    // deliberate instruction, at the rate on the dial. ...and a third more than the glidepath asks at this ground speed
    // (Massimo idles at 270 kt).
    const downLimit =
      this.mode === 'approach'
        ? Math.min(-1150 - clamp(this._highBy || 0, 0, 200) * 4.25, (this._ffFpm || 0) * 1.33)
        : this._brisk
          ? -(this.selectedVsFpm || 1200)
          : -700;
    // Over high ground in NAV: NAV_TERRAIN_FPM or a 12% gradient; more as the best climb clears it by less (N.slack),
    // up to all of it; and never more than the power and the speed in hand give (navClimbMs).
    let upLimit = this._brisk ? this.selectedVsFpm || 1200 : 800;
    let push = 0;
    if (terrainClimb) {
      const top = Math.max(0, navClimbMs(N, Math.max(15, ac.airspeed), bankNowDeg * DEG)) * FPM;
      const usual = Math.min(top, Math.max(NAV_TERRAIN_FPM, ac.groundSpeed * NAV_TERRAIN_GRADIENT * FPM, upLimit));
      push = clamp((120 - N.slack) / 90, 0, 1);
      upLimit = usual + (top - usual) * push;
    }
    const altErrM = (wantAlt - r.altFt) / M_TO_FT + push * 150; // no levelling off under a hill it only just clears
    // 1. HEIGHT TO A VERTICAL SPEED: close in, the error over G.tauH seconds; further off, no faster
    // than it can stop from at CAPTURE_MS2 (a 2,000 fpm climb rounds off from 300 ft below).
    const closing = Math.min((Math.abs(altErrM) / G.tauH) * (1 + push), Math.sqrt(2 * CAPTURE_MS2 * (1 + 4 * push) * Math.abs(altErrM)));
    let wantVs = Math.sign(altErrM) * closing + (this._ffFpm || 0) / FPM;
    wantVs = clamp(wantVs, downLimit / FPM, upLimit / FPM);
    // Slow: under SLOW_K x this wing's stall speed as it is now it gives up the climb, and at
    // SLOW_K0 x it puts the nose down for speed. (It was "under 58 kt", the trainer's.)
    const vsNow = G.stallIas;
    if (vsNow > 0) {
      const k = clamp((r.iasKts / KTS / vsNow - SLOW_K0) / (SLOW_K - SLOW_K0), 0, 1);
      if (k < 1) wantVs = Math.min(wantVs, Math.max(0, wantVs) * k - (1 - k) * 2.5);
    }
    // ...and it changes no faster than COMFORT_MS2 (a tenth of a g), more only for the ground.
    if (!Number.isFinite(this._vsCmd)) this._vsCmd = clamp(ac.vs, -12, 12);
    const aV = (low || terrainClimb ? URGENT_MS2 * (1 + 2 * push) : COMFORT_MS2) * dtc;
    const dV = clamp(wantVs - this._vsCmd, -aV, aV);
    this._vsCmd += dV;
    const wantVsFpm = this._vsCmd * FPM;

    // 2. VERTICAL SPEED TO A PITCH ATTITUDE: the one it has trimmed (_thI learns the angle of attack
    // the speed needs) plus the flight-path error, and more in a bank.
    const theta = Math.asin(clamp(ac.forward(_fwd).y, -1, 1));
    const vPath = Math.max(20, ac.vel.length());
    const gTop = 0.12 + 0.2 * push;
    const gErr = clamp((this._vsCmd - ac.vs) / vPath, -gTop, gTop);
    // It starts from the attitude that holds this path at this speed (G.alphaTrim).
    if (!Number.isFinite(this._thI)) this._thI = Math.asin(clamp(ac.vs / vPath, -0.5, 0.5)) + G.alphaTrim;
    const cosB = Math.max(0.8, Math.cos(bankNowDeg * DEG));
    const bankUp = Math.max(0, ac.alpha + (SPEC.CL0 || 0) / (SPEC.CLa || 5)) * (1 / cosB - 1);
    // Pulling up for a hill: the angle of attack that pull takes, at once.
    const pull = dtc > 0 ? (push * dV * (G.alphaTrim + (SPEC.CL0 || 0) / (SPEC.CLa || 5))) / dtc / 9.81 : 0;
    let thetaC = this._thI + gErr * Math.max(G.kPath, 1.2 * push) + bankUp + pull;
    // Never past the angle of attack the wing has left (theta - alpha is where it is going).
    const thetaTop = theta + (G.alphaTop - ac.alpha);
    const held = thetaC > thetaTop;
    if (held) thetaC = thetaTop;
    thetaC = clamp(thetaC, theta - 0.14, theta + 0.14);
    if (!(held && gErr > 0)) this._thI = clamp(this._thI + gErr * G.kiPath * dtc, -0.45, 0.6);

    // 3. PITCH ATTITUDE TO THE ELEVATOR, the pitch rate damped (G.kTheta, G.kQ).
    const thErr = thetaC - theta;
    this._thetaC = thetaC;
    if (!Number.isFinite(this._elI)) this._elI = G.elevTrim(ac, G.alphaTrim);
    const pitchRaw = thErr * G.kTheta - ac.omega.x * G.kQ + this._elI;
    const pitch = clamp(pitchRaw, -0.75, 0.85);
    if (pitch === pitchRaw || pitchRaw * thErr < 0) this._elI = clamp(this._elI + thErr * G.kTheta * 0.6 * dtc, -0.7, 0.8);
    this._elev = pitch;

    /* ---- Throttle: hold the speed ---- */
    const spdErr = (this.targetSpeedKts - r.iasKts) / 40;
    this._iSpd = clamp(this._iSpd + spdErr * dtc * 0.25, -0.35, 0.45);
    // Climbing costs power, descending gives it back.
    const climbBias = clamp(wantVsFpm / 900, -0.25, 0.3);
    // ...and climbing hard for a hill is full power, until it is 10 kt fast.
    const throttle = clamp(Math.max(0.6 + spdErr * 0.8 + this._iSpd + climbBias, push * (1.5 + spdErr * 4)), 0.12, 1);

    /* ---- Yaw: keep the turn coordinated ---- */
    const yaw = clamp(ac.beta * 1.6, -0.5, 0.5);

    return { pitch, roll, yaw, throttle };
  }

  /**
   * The ground ahead in NAV, four times a second: the highest of it (ft) over the next NAV_TERRAIN_LOOK_S, along the
   * way it is going and the way to the point it steers for; how much the best climb clears it by (`slack`, m); and,
   * when it does not, the nearest heading to the route that does (`aside`).
   */
  _navLook(dt, ac, navPt, G) {
    const N = this._nav || (this._nav = { t: 1, ft: 0, slack: 0, holdS: 0, holdFt: 0 });
    N.t += dt;
    N.holdS -= dt;
    if (N.t < 0.25) return N;
    N.t = 0;
    const { x, y, z } = ac.pos;
    const vx = ac.vel.x;
    const vz = ac.vel.z;
    const gs = Math.max(1, Math.hypot(vx, vz));
    const bx = navPt.x - x;
    const bz = navPt.z - z;
    const bl = Math.hypot(bx, bz) || 1;
    let m = Math.max(0, heightAt(x, z));
    N.agl = y - m;
    for (const t of NAV_TERRAIN_LOOK_S) {
      const d = (gs * t) / bl;
      m = Math.max(m, heightAt(x + vx * t, z + vz * t), heightAt(x + bx * d, z + bz * d));
    }
    N.ft = m * M_TO_FT;
    // What it can climb at: full power (its own, if the levers are its own), this wing, the slowest it may get.
    const V = Math.max(15, ac.airspeed);
    N.rho = ac.density;
    N.W = (SPEC.mass + (ac.extraMass || 0)) * 9.81;
    N.cd = ac.cdParasite || SPEC.CD0;
    N.T = (ac.thrustNow || 0) / (this.athr === false ? 1 : Math.max(0.15, ac.rpm));
    N.e = propLaw(V);
    N.vMin = G.stallIas * NAV_TERRAIN_SPEED_K * Math.sqrt(1.225 / N.rho);
    const brg = Math.atan2(bx, -bz);
    const secs = Math.min(60, (bl + (V * V) / 4.57) / gs); // the point and a turn beyond it
    let best = navFlight(ac, N, brg, secs, 1);
    let to = null;
    const was = this.aside;
    if (best < (was === null ? 0 : 90)) {
      if (was !== null) [best, to] = [navFlight(ac, N, was, 90, 1.33), was];
      if (best < (was === null ? 0 : 40)) {
        for (const a of NAV_ASIDE) {
          for (const hdg of [brg + a * DEG, brg - a * DEG]) {
            const c = navFlight(ac, N, hdg, 90, 1.33);
            if (c > best + 15) [best, to] = [c, hdg];
          }
          if (best >= 40) break;
        }
      }
    }
    this.aside = to;
    N.slack = best;
    if (to !== null) {
      N.holdFt = Math.max(N.holdS > 0 ? N.holdFt : 0, N.ft + SAFE_AGL_FT + NAV_TERRAIN_MARGIN_FT);
      N.holdS = NAV_ASIDE_HOLD_S;
    }
    return N;
  }

  /** The helicopter's controls (rotor-assist.js rotorAutopilot): the lever holds the height and the nose the speed. */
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
    const nav = this.lateral === 'NAV' && this.nav ? `NAV ${this.nav.label()} · ${this.aside !== null ? 'TERRAIN TURN · ' : this.terrainClimb ? 'TERRAIN · ' : ''}` : '';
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
