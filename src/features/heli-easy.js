/**
 * HELICOPTER ASSIST — the easy way to fly a helicopter (v83.1).
 *
 * The owner: "it is WAY TO HARD TO FLY A HELICOPTER", and how it should be on
 * a computer: "it looks the way the mouse is but u control the pitch/yaw with
 * s and w and a and d". Off the first load: rotor-assist.js, flight/input.js
 * and ui/hud-rotor.js each keep a small door this file fills in. Until it has
 * loaded (or with the setting off) the helicopter flies exactly as before.
 *
 * WHAT MADE IT HARD, measured with a scripted novice in node
 * (tests/features/heli-easy.mjs: hold Shift three seconds, hover, hold W
 * towards a spot a kilometre away, S to stop, taps to settle, Ctrl to land).
 * With the stability assist alone it never landed in five minutes: the
 * cyclic is a RATE, W held put the nose 30 degrees down and ran the machine
 * up to 69 m/s, and the assist fades out the moment a key moves the stick —
 * exactly when a beginner needs it most.
 *
 * So with the helicopter assist on (Settings and the pause menu; on by
 * default) the keys ask for what the pilot wants and the assist flies the
 * stick and the lever to get it:
 *
 *   W / S       a speed along the nose: full W is FWD m/s, full S BACK m/s
 *               backwards. Let go and it slows to a hover and holds the spot.
 *               The nose never goes past PITCH_DN / PITCH_UP.
 *   A / D       in the hover a slide sideways at up to SIDE m/s; moving forward
 *               (TURN_LO to TURN_HI m/s) that becomes a banked turn (BANK at
 *               full), the nose kept on the turn by the assist's coordination.
 *   Q / E       the turn on the spot it always was; the heading is held when
 *               they are let go. Moving, the speed is kept while they turn.
 *   Shift/Ctrl  a climb or a descent: the lever's place against the hover
 *               mark is the rate (up to CLIMB up, SINK down), and at once the
 *               way a key is moving it. Near the ground the descent follows
 *               the gentle-arrival profile, so Ctrl held is always a soft
 *               landing. Let go and the height is held and the lever comes
 *               back to the hover mark.
 *
 * Every one of these is a target for the same attitude and height loops, so
 * the wind, the weight on the winch and the ground are the real flight model;
 * only the pilot's way in changes.
 *
 * And the mouse: in a helicopter it only LOOKS. No pointer capture, never a
 * stick. Where the pointer sits on the screen turns the view towards it, past
 * a dead zone in the middle, eased; at an edge it keeps turning slowly; and it
 * comes home when the pointer leaves the window or rests for a while.
 */

import { ROTOR_TUNE, collectiveFor, leverFor, setRotorEasy } from '../aircraft/rotor-assist.js';
import { Input, rekey } from '../flight/input.js';
import { MissionRunner, STATUS } from '../game/runner.js';
import { registerExtension } from '../game/extensions.js';
import { saveSettings } from '../core/storage.js';
import { heightAt, platformAt } from '../world/terrain.js';
import { clamp } from '../core/noise.js';

const G = 9.80665;

export const EASY = {
  FWD: 30, // m/s at full W (58 kt): a kilometre in under a minute
  BACK: 6, // m/s backwards at full S
  SIDE: 7, // m/s sideways at full A or D in the hover
  ACCEL: 1.0, // 1/s, speed error to acceleration (0.55, the drift damping's gain, let a tap of A in 15 kt walk on a metre)
  AMAX: 3.2, // m/s^2 speeding up by itself
  BRAKE: 4.5, // m/s^2 slowing down on S (the nose up to PITCH_UP at most)
  COAST: 2.5, // m/s^2 slowing down by itself, hands off: a glide to a hover, not a flare
  // The most it leans: nose down 19 degrees to get going (2.4 m/s^2 at 14 was
  // a slow 15 s to cruise, and Shift+W off the pad never got past 12 m/s),
  // nose up 20 to stop; a 23 degree bank, inside the envelope's 25.
  PITCH_DN: 0.33,
  PITCH_UP: 0.35,
  BANK: 0.4,
  // Forward speed, m/s, over which A/D go from a slide to a banked turn.
  TURN_LO: 3,
  TURN_HI: 7,
  // The lean the air's drag needs, fed forward so a wind is leaned into from
  // the first second: the rotor's (windLean x g, per m/s) and the airframe's
  // (per (m/s)^2, fitted so the two together make 30 degrees at 69 m/s, which
  // is where the unassisted machine settles with the stick held forward).
  DRAG1: 0.044,
  DRAG2: 0.00056,
  LEAN_I: 0.0095, // rad per m/s per s: what the fit leaves over, learned (the wind trim's gain)
  LEAN_I_MAX: 0.08,
  CLIMB: 10, // m/s at the top of the lever (the old full lever was 12; a mountain route is not a crawl)
  SINK: 8, // m/s high up (the old profile's 9; vortex ring starts at 7, halved by the assist); the gentle-arrival profile slows it near the ground
  VS_PER_LEVER: 17, // m/s per unit of lever off the hover mark
  VS_KICK: 1.5, // m/s at once, the way a key moves the lever
  STILL: 0.15, // s a thumb rests on the slider before only its place counts
  WALL_PER_M: 0.6, // m/s less forward speed per metre the ground ahead is above her
  WALL_MIN: 3, // m/s: it still creeps towards it, climbing
};

/**
 * The climb rate asked for, or null with no hand on the lever. Called every
 * assist step while the helicopter assist is on, so it can see the lever move.
 */
function climbRate(ac, SPEC, S, held, cmd, dt) {
  // A new flight: the learned leans belong to the last one.
  if (ac.airborneTime === 0 && ac.groundTime === 0) S.eIF = S.eIR = S.eIC = 0;
  let vs = null;
  if (held) {
    const d = cmd - (S.prevCmdE ?? cmd);
    if (Math.abs(d) > 1e-4) {
      S.easyDir = Math.sign(d);
      S.easyStill = 0;
    } else if ((S.easyStill = (S.easyStill || 0) + dt) > EASY.STILL) S.easyDir = 0;
    vs = (cmd - leverFor(collectiveFor(ac, SPEC, 0))) * EASY.VS_PER_LEVER;
    if (S.easyDir > 0) vs = Math.max(vs, EASY.VS_KICK);
    else if (S.easyDir < 0) vs = Math.min(vs, -EASY.VS_KICK);
    vs = clamp(vs, -EASY.SINK, EASY.CLIMB);
  } else S.easyDir = 0;
  S.prevCmdE = cmd;
  return vs;
}

/**
 * The collective (added to the lever) that flies climb rate `vs`. `sinkMax` is
 * the gentle-arrival profile's fastest sink here (null on the skids, where only
 * a climb lifts her off), `room` the air it was worked out for.
 */
function climb(ac, SPEC, vs, sinkMax, room, lever) {
  const T = ROTOR_TUNE;
  let vsCmd = vs;
  let aFF = 0;
  let limited = false;
  if (sinkMax === null) {
    if (vs <= 0.2) return [0, false];
  } else if (vs < -sinkMax) {
    limited = true;
    vsCmd = -sinkMax;
    if (room >= 0) aFF = T.landDecel;
  }
  const lo = sinkMax === null ? 0 : -T.hhAMax;
  const aCmd = clamp(aFF + (vsCmd - ac.vs) * T.hhVk, lo, T.hhAMax);
  return [clamp(collectiveFor(ac, SPEC, aCmd) - lever, -1, 1), limited && vs < 0];
}

/**
 * The helicopter assist's descent is a command, so it also looks two seconds
 * down the track (Ctrl held at 10 m/s along Raven Crag's mountainside met the
 * slope coming up faster than the profile could see it). Returns the air left.
 */
function ahead(ac, S, clear) {
  if (ac.groundSpeed <= ROTOR_TUNE.landGs) return clear;
  let top = 0;
  for (let k = 1; k <= 4; k++) top = Math.max(top, heightAt(ac.pos.x + ac.vel.x * k * 0.5, ac.pos.z + ac.vel.z * k * 0.5));
  return Math.min(clear, ac.pos.y - (S.skidOff || 1.69) - top);
}

/** Open sea under the middle (no deck): the assist eases her down onto it to ditch (features/ditching.js). */
function sea(ac) {
  return heightAt(ac.pos.x, ac.pos.z) < 0 && !platformAt(ac.pos.x, ac.pos.z);
}
/** Low over the sea, flying: the card says she will ditch. */
export function overWater(ac) {
  const R = ac.rotor;
  return !!R && !ac.onGround && R.heightAbove < 3 && sea(ac);
}

/**
 * The attitude to fly: the stick is a SPEED. `k` is the assist's frame: the
 * heading's (fx, fz), the drift along and across it, the hover hold's wanted
 * velocity (wantVx, wantVz), the hover authority, whether the stick is
 * centred, nearG and the lift-off limits. Writes S.easyP / S.easyB.
 */
function lean(ac, S, dt, fx, fz, auth, stickCentred, wantVx, wantVz, driftFwd, driftRight, nearG, liftLimP, liftLimR) {
  const k = { stickCentred, wantVx, wantVz, driftFwd, driftRight, nearG, liftLimP, liftLimR };
  const sp = clamp(ac.controls.pitch, -1, 1);
  const sr = clamp(ac.controls.roll, -1, 1);
  // 0 slow (A/D slide her), 1 moving forward (A/D bank her round).
  const tw = Math.max(0, Math.min(1, (k.driftFwd - EASY.TURN_LO) / (EASY.TURN_HI - EASY.TURN_LO)));
  const turn = tw * tw * (3 - 2 * tw);
  S.easyTurn = turn;
  const pedal = Math.abs(ac.controls.yaw) > 0.05;
  let vF;
  let vR;
  if (!k.stickCentred) {
    vF = sp < 0 ? -sp * EASY.FWD : -sp * EASY.BACK;
    vR = sr * EASY.SIDE * (1 - turn);
    S.easyKeepF = null;
  } else if (pedal && k.driftFwd > EASY.TURN_LO) {
    // Q/E while moving: a turn at the speed it had, not a stop.
    if (S.easyKeepF == null) S.easyKeepF = k.driftFwd;
    vF = S.easyKeepF;
    vR = 0;
  } else {
    // Let go: no speed at all, or the walk back to the spot the hover hold took.
    S.easyKeepF = null;
    vF = k.wantVx * fx + k.wantVz * fz;
    vR = k.wantVx * -fz + k.wantVz * fx;
  }
  // Climbing for high ground ahead (the height hold's look-ahead): slow down
  // until the climb can make it. W held at a mountain wall in Last Light ran
  // her into it at 24 m/s with the hold climbing as hard as it could.
  const need = S.floorClimb && Number.isFinite(S.floorY) ? S.floorY - ac.pos.y : 0;
  const wall = need > 5;
  if (wall) vF = Math.min(vF, Math.max(EASY.WALL_MIN, EASY.FWD - need * EASY.WALL_PER_M));
  const eF = vF - k.driftFwd;
  const eR = vR - k.driftRight;
  const aF = clamp(eF * EASY.ACCEL, sp > 0.05 || wall ? -EASY.BRAKE : -EASY.COAST, EASY.AMAX);
  const aR = clamp(eR * EASY.ACCEL, -EASY.AMAX, EASY.AMAX);
  const air = ac._airRel;
  const uF = air ? air.x * fx + air.z * fz : k.driftFwd;
  const uR = air ? air.x * -fz + air.z * fx : k.driftRight;
  const dF = EASY.DRAG1 * uF + EASY.DRAG2 * uF * Math.abs(uF);
  const dR = EASY.DRAG1 * uR + EASY.DRAG2 * uR * Math.abs(uR);
  // Two learned leans: the cruise's (applied moving forward) and the hover's.
  const rawP = -Math.atan((aF + dF) / G) - (S.eIC || 0) * turn - (S.eIF || 0) * (1 - turn);
  // Slow, A/D slide her; moving, they bank her round (the assist coordinates the turn).
  const rawB = (Math.atan((aR + dR) / G) + (S.eIR || 0)) * (1 - turn) + sr * EASY.BANK * turn;
  let p = clamp(rawP, -EASY.PITCH_DN, EASY.PITCH_UP);
  let b = clamp(rawB, -EASY.BANK, EASY.BANK);
  if (ac.onGround) {
    S.eIF = (S.eIF || 0) * Math.max(0, 1 - dt);
    S.eIC = (S.eIC || 0) * Math.max(0, 1 - dt);
    S.eIR = (S.eIR || 0) * Math.max(0, 1 - dt);
  } else {
    // Learned only when steady: holding a cruise on W, or hands off for a few
    // seconds in the hover (the wind trim's own rule, trimAfter). Learned in the
    // stops between taps, it took every stop for drag, wound to its limit and
    // walked the hover away from the spot at 0.3 m/s (the missions' pilot,
    // shuffling onto a pad, never got there).
    // And the cruise's lean is the cruise's: carried into the hover (wound to
    // its stop by a tailwind at 30 m/s) it held the nose 4.5 degrees up there
    // and taps of W could not move her onto Ironhead Alpha's deck.
    const settled = k.stickCentred && (S.spotWait || 0) >= 4;
    if (p === rawP && !k.stickCentred && turn > 0.9 && Math.abs(eF) < 1.5) S.eIC = clamp((S.eIC || 0) + eF * EASY.LEAN_I * dt, -EASY.LEAN_I_MAX, EASY.LEAN_I_MAX);
    else if (turn < 0.5) S.eIC = (S.eIC || 0) * Math.max(0, 1 - dt);
    if (p === rawP && settled && Math.abs(eF) < 1) S.eIF = clamp((S.eIF || 0) + eF * EASY.LEAN_I * dt, -EASY.LEAN_I_MAX, EASY.LEAN_I_MAX);
    if (settled && Math.abs(eR) < 1 && b === rawB && turn < 0.5) S.eIR = clamp((S.eIR || 0) + eR * EASY.LEAN_I * dt, -EASY.LEAN_I_MAX, EASY.LEAN_I_MAX);
  }
  if (k.nearG > 0.001) {
    b = clamp(b, -k.liftLimR, k.liftLimR);
    p = clamp(p, -k.liftLimP, k.liftLimP);
  }
  return [p, b];
}

setRotorEasy({ climbRate, climb, lean, ahead, sea });

/* ------------------------------------------------------------------ */
/* The mouse looks                                                     */
/* ------------------------------------------------------------------ */

/*
 * Radians of head turn. The Follow camera turns 0.6 of the yaw and 0.4 of the
 * pitch (flight/camera.js), so the edge of the screen is ~57 degrees in the
 * cockpit and ~34 outside, before the edge push.
 */
export const LOOK = {
  DEAD: 0.16, // of the half-window: the middle that does not look
  YAW: 1.0,
  UP: 0.4,
  DOWN: 0.5,
  EDGE_AT: 0.9, // of the half-window: the edge that keeps turning
  EDGE_RATE: 0.7, // rad/s
  EDGE_MAX: 1.3, // rad on top of YAW
  REST: 4, // s of a still pointer before the view comes home
  EASE: 0.3, // s: following the pointer
  HOME: 0.9, // s: coming home
};

// Where a real mouse pointer is (a finger's taps send pointer events too, and must not turn the view).
const C = { x: 0, y: 0, inside: false, still: 99 };
const E = { yaw: 0, pitch: 0 };
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (C.x !== e.clientX || C.y !== e.clientY) C.still = 0;
    C.x = e.clientX;
    C.y = e.clientY;
    C.inside = true;
  }, { passive: true });
  window.addEventListener('mouseout', (e) => {
    if (!e.relatedTarget) C.inside = false;
  }, { passive: true });
  window.addEventListener('blur', () => (C.inside = false));
}
let SIM = null;

/** One frame of the mouse look, from the head where it was (`ly`, `lp`). True when it is the look. */
function cursorLook(inp, dt, ly, lp) {
  const hat = inp.hw && inp.hw.hat;
  const ok = SIM && SIM.state === 'flying' && SIM.settings.heliMouseLook !== false && !inp.mapOpen && !(hat && (hat.x || hat.y)) && !(inp._lookFinger && inp.touchLook);
  if (!ok || !(C.inside || ly || lp || E.yaw || E.pitch)) return false;
  inp.lookYaw = ly;
  inp.lookPitch = lp;
  C.still += dt;
  const live = C.inside && C.still < LOOK.REST;
  let tYaw = 0;
  let tPitch = 0;
  const decay = Math.exp(-dt * 1.5);
  if (live) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const nx = clamp((C.x / w) * 2 - 1, -1, 1);
    const ny = clamp((C.y / h) * 2 - 1, -1, 1);
    const shape = (v) => {
      const a = clamp((Math.abs(v) - LOOK.DEAD) / (1 - LOOK.DEAD), 0, 1);
      return Math.sign(v) * a * a * (3 - 2 * a);
    };
    // Right of the middle looks right (lookYaw negative); below looks down.
    tYaw = -shape(nx) * LOOK.YAW;
    tPitch = -shape(ny) * (ny > 0 ? LOOK.DOWN : LOOK.UP);
    if (Math.abs(nx) > LOOK.EDGE_AT) E.yaw = clamp(E.yaw - Math.sign(nx) * LOOK.EDGE_RATE * dt, -LOOK.EDGE_MAX, LOOK.EDGE_MAX);
    else E.yaw *= decay;
    if (Math.abs(ny) > LOOK.EDGE_AT) E.pitch = clamp(E.pitch - Math.sign(ny) * LOOK.EDGE_RATE * 0.5 * dt, -0.3, 0.3);
    else E.pitch *= decay;
  } else {
    E.yaw *= decay;
    E.pitch *= decay;
  }
  const k = 1 - Math.exp(-dt / (live ? LOOK.EASE : LOOK.HOME));
  inp.lookYaw += (clamp(tYaw + E.yaw, -2.4, 2.4) - inp.lookYaw) * k;
  inp.lookPitch += (clamp(tPitch + E.pitch, -1.0, 0.75) - inp.lookPitch) * k;
  if (!live) {
    if (Math.abs(inp.lookYaw) < 0.002 && Math.abs(E.yaw) < 0.002) inp.lookYaw = E.yaw = 0;
    if (Math.abs(inp.lookPitch) < 0.002 && Math.abs(E.pitch) < 0.002) inp.lookPitch = E.pitch = 0;
  }
  inp._lookIdle = live ? 0 : inp._lookIdle + dt;
  return true;
}

/*
 * In a helicopter the mouse never flies and never captures the pointer: the
 * input layer's own frame runs with mouse flying held off, a capture left over
 * from an aeroplane is let go, and the pointer's place is the look. An
 * aeroplane's frame is not touched.
 */
const inputUpdate = Input.prototype.update;
Input.prototype.update = function heliUpdate(dt, opts) {
  if (this.context !== 'heli') return inputUpdate.call(this, dt, opts);
  const flying = this.mouseEnabled;
  this.mouseEnabled = false;
  this.mouse.x = this.mouse.y = 0;
  const ly = this.lookYaw;
  const lp = this.lookPitch;
  const out = inputUpdate.call(this, dt, opts);
  this.mouseEnabled = flying;
  if (typeof document !== 'undefined' && document.pointerLockElement && document.pointerLockElement === this.dom) document.exitPointerLock();
  cursorLook(this, dt, ly, lp);
  return out;
};
const lockPointer = Input.prototype.lockPointer;
Input.prototype.lockPointer = function heliLock() {
  return this.context === 'heli' ? false : lockPointer.call(this);
};

/* ------------------------------------------------------------------ */
/* Timed missions                                                      */
/* ------------------------------------------------------------------ */

/*
 * A helicopter mission with a time limit was timed for the old 45-60 m/s
 * cruise; the assist cruises at 30. While it flies, the mission's clock — its
 * limit, deadlines, twists and score — runs ASSIST_TIME slower (or the
 * mission's own figure in ASSIST_TIMES); the clock on screen shows real
 * seconds. Assist off, and every other mission, it is the real clock.
 */
export const ASSIST_TIME = 1.4;
// Last Light: both sites took the missions' pilot 1,160 s with the assist (first 427, second 218, the finish over the
// mountain 278); 2.2x its 600 s (1,320 s) leaves a real margin and still not a free one.
export const ASSIST_TIMES = { lastlight: 2.2 };
export function clockRate(runner) {
  const d = runner.def;
  const ac = runner.sim && runner.sim.aircraft;
  const on = d && d.timeLimit && ac && ac._rotorAssist && ac._rotorAssist.rotor && ac.heliEasy === true && ac.hoverAssist !== false;
  return on ? 1 / (ASSIST_TIMES[d.id] || ASSIST_TIME) : 1;
}
const runnerUpdate = MissionRunner.prototype.update;
MissionRunner.prototype.update = function heliClock(dt) {
  const r = this.status === STATUS.RUNNING ? clockRate(this) : 1;
  this.clockRate = r;
  if (r !== 1) this.elapsed -= dt * (1 - r);
  return runnerUpdate.call(this, dt);
};

/* ------------------------------------------------------------------ */
/* What the card and the key line say                                  */
/* ------------------------------------------------------------------ */

const KEYS_EASY = 'Up/down: <kbd>Shift</kbd>/<kbd>Ctrl</kbd> · Fly: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · Turn: <kbd>Q</kbd>/<kbd>E</kbd> · Look: mouse · Let go to hover';
const KEYS_RAW = 'Collective: <kbd>Shift</kbd>/<kbd>↑</kbd> up · <kbd>Ctrl</kbd>/<kbd>↓</kbd> down '
  + '· Cyclic: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · Tail rotor: <kbd>Q</kbd>/<kbd>E</kbd> · Assist: <kbd>F</kbd>';
const SAY = {
  ground: 'Hold Shift to lift off. Let go and she hovers by herself.',
  climbing: 'Climbing. Let go of Shift and she stops and hovers at this height.',
  descending: 'Coming down. Hold Ctrl all the way to land softly, or let go to hover here.',
  landing: 'Keep holding Ctrl. She slows near the ground and settles gently on the skids.',
  lever: 'Let go of Shift and Ctrl and she holds this height.',
  hover: 'Hovering by herself. W flies forward, A and D slide, Q and E turn, Ctrl lands.',
  height: 'Holding this height. W and S speed up and slow down, A and D turn. Let go and she slows to a hover.',
};
const TOUCH_SAY = {
  ground: 'Slide the lever up to lift off. Let go and she hovers by herself.',
  climbing: 'Let go of the lever and she stops and hovers at this height.',
  descending: 'Keep the lever down all the way to land softly, or let go to hover here.',
  landing: 'Keep the lever down. She slows near the ground and settles gently on the skids.',
  lever: 'Let go of the lever and she holds this height.',
  hover: 'Hovering by herself. Push the stick to fly, the rudder to turn, the lever down to land.',
  height: 'Holding this height. Push the stick to fly and steer; let go and she slows to a hover.',
};
const WATER = ['OVER WATER', 'Over water — you\u2019ll ditch if she touches. Shift to climb away.'];
const WATER_TOUCH = ['OVER WATER', 'Over water — you\u2019ll ditch if she touches. Slide the lever up to climb away.'];
// The card's own states that outrank the sea warning.
const OUTRANK = new Set(['engine', 'auto', 'autoOff', 'vortex', 'autopilot']);

/** The heli card (ui/hud-rotor.js) paints its words; these go over them when they apply. */
function wrapCard(hud) {
  if (!hud || hud.__heliEasy || typeof hud._paintHeliCard !== 'function') return;
  hud.__heliEasy = true;
  const paint = hud._paintHeliCard;
  hud._paintHeliCard = function heliEasyCard(sim, r, dt) {
    const out = paint.call(this, sim, r, dt);
    if (!this.heliCard || !this.heliSay) return out;
    const ac = sim.aircraft;
    const touch = !!(this.wrap && this.wrap.classList.contains('is-touch'));
    const key = this._heliKey;
    let w = null;
    if (key && !OUTRANK.has(key) && !ac.crashed && overWater(ac)) w = touch ? WATER_TOUCH : WATER;
    else if (ac.rotor && ac.rotor.easy && SAY[key]) w = [null, touch ? TOUCH_SAY[key] : rekey(SAY[key], 'heli')];
    const sig = w ? `${key}|${w[0]}|${w[1]}` : null;
    if (sig === this._easySig) return out;
    this._easySig = sig;
    if (!w) {
      // Back to the card's own words, next frame.
      this._heliKey = null;
      return out;
    }
    if (w[0]) {
      this.heliState.textContent = w[0];
      this.heliState.classList.add('is-warn');
      this.heliState.classList.remove('is-good');
    }
    this.heliSay.textContent = w[1];
    this._heliSayT = 6;
    if (this.wrap) this.wrap.classList.remove('is-heli-hush');
    return out;
  };
  // The mission clock in real seconds (the mission's own clock may run slower: clockRate()).
  const clock = hud.setMissionClock;
  if (typeof clock === 'function') {
    hud.setMissionClock = function heliEasyClock(left) {
      const rate = SIM && SIM.runner && SIM.runner.clockRate;
      return clock.call(this, left != null && rate ? left / rate : left);
    };
  }
}

/* ------------------------------------------------------------------ */
/* Settings, the pause card's switch, the key line                     */
/* ------------------------------------------------------------------ */

function addSettings(sim) {
  const s = sim.menus && sim.menus.screens && sim.menus.screens.settings;
  const anchor = s && s.querySelector('[data-set="heliAssist"]');
  const row = anchor && anchor.closest('label');
  if (!row || s.querySelector('[data-set="heliEasy"]')) return;
  const mk = (key, text) => {
    const l = document.createElement('label');
    l.className = 'check';
    l.innerHTML = `<input type="checkbox" data-set="${key}"><span>${text}</span>`;
    l.querySelector('input').checked = sim.settings[key] !== false;
    return l;
  };
  row.before(mk('heliEasy', 'Helicopter assist — the easy way: W/S fly forward and back, A/D slide or turn, Shift/Ctrl climb and descend, soft landings, and let go it hovers. Off: a real stick and lever (also in the pause menu).'));
  row.after(mk('heliMouseLook', 'Helicopter mouse look — the view turns towards the pointer; the keys fly it'));
}

function addPauseSwitch(sim) {
  if (!sim.menus || typeof sim.menus.addPauseItem !== 'function') return null;
  const item = sim.menus.addPauseItem('heli-assist', { group: 'flight', html: '<button data-heli-easy>Helicopter assist: on</button>' });
  if (!item) return null;
  const b = item.querySelector('[data-heli-easy]');
  b.addEventListener('click', () => {
    sim.settings.heliEasy = sim.settings.heliEasy === false;
    saveSettings(sim.settings);
    paintSwitch(sim, item);
  });
  return item;
}
function paintSwitch(sim, item) {
  const on = sim.settings.heliEasy !== false;
  const b = item.querySelector('[data-heli-easy]');
  b.textContent = `Helicopter assist: ${on ? 'on' : 'off'}`;
  b.classList.toggle('is-live', on);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
}

let lastEasy = null;
let pauseItem = null;
registerExtension({
  id: 'heli-easy',
  install(sim) {
    SIM = sim;
    if (sim.settings.heliEasy === undefined) sim.settings.heliEasy = true;
    if (sim.settings.heliMouseLook === undefined) sim.settings.heliMouseLook = true;
    try {
      addSettings(sim);
      pauseItem = addPauseSwitch(sim);
    } catch (e) {
      console.warn('[heli-easy] settings rows', e);
    }
    wrapCard(sim.hud);
  },
  update(sim) {
    const ac = sim.aircraft;
    if (!ac) return;
    wrapCard(sim.hud);
    const easy = sim.settings.heliEasy !== false;
    ac.heliEasy = easy;
    const rotor = !!(ac._rotorAssist && ac._rotorAssist.rotor);
    if (pauseItem) {
      if (pauseItem.hidden === rotor) {
        pauseItem.hidden = !rotor;
        if (sim.menus.syncPauseSheet) sim.menus.syncPauseSheet();
      }
      paintSwitch(sim, pauseItem);
    }
    if (!rotor) {
      lastEasy = null;
      return;
    }
    // Switched in Settings or on the pause card: say so, once.
    if (lastEasy !== null && lastEasy !== easy && sim.hud && sim.hud.notify) {
      sim.hud.notify(easy ? 'Helicopter assist on — W/S fly, A/D slide or turn, Shift/Ctrl climb and descend. Let go and it hovers.' : 'Helicopter assist off — the stick tilts it and the lever is a real lever.', easy ? 'good' : 'info', 4);
    }
    lastEasy = easy;
    // The key line along the bottom follows the handling.
    const hint = sim.hud && sim.hud.wrap && sim.hud.wrap.querySelector('.hud-keyhint');
    if (hint) {
      const want = easy && ac.hoverAssist !== false;
      const has = /Let go to hover/.test(hint.textContent);
      if (want && !has) hint.innerHTML = KEYS_EASY;
      else if (!want && has) hint.innerHTML = KEYS_RAW;
    }
  },
});
