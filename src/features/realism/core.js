/**
 * REALISTIC MODE — the state on the aeroplane, stepped once a frame.
 *
 * The rules are ./rules.js (pure). This file reads the game as it is now
 * (the air, the runway, the switches), runs those rules, and writes ONE
 * object, `ac.rx`, which aircraft/physics.js reads at a handful of marked
 * places — and only when it is there. On Easy and Normal it is never there
 * (stepRealism() takes it off the moment the dial leaves Realistic), which is
 * how those two fly to the last digit as they did (tests/features/realism-pin.mjs).
 *
 * No DOM here: ../realism.js draws the card and the pills from `ac.rx`, and
 * says what `rx.notes` asks to have said. Node runs this file as it is
 * (tests/features/realism-flight.mjs flies whole circuits through it).
 *
 *   WHAT physics.js READS (all neutral until something bites)
 *     rhoK          the air's density, times this (a hot day is thin air)
 *     liftK, aStallCut, cdAdd   the wing: ice, torn gear doors, Mach drag
 *     thrustK       the engine: carburettor ice
 *     spoolK        how briskly it answers the lever (a turbine takes its time)
 *     fuelRate      tank units a second (the power set, the height flown)
 *     massAdd       kg on top of the type's own: fuel, load, ice
 *     Cl, Cn, Cm    moment coefficients: the wing that drops in a stall, a
 *                   heavy's wake, Mach tuck, the centre of gravity
 *     adverseYaw    yaw the wrong way per unit of aileron and lift
 *     ty            a yaw torque (N·m): the propeller's P-factor and slipstream
 *     brakeK        what the hot brakes still give
 *     gripBrakeK, gripSideK   the runway: wet, snow
 *     buffet        Mach buffet for the camera's shake
 */
import { SPEC } from '../../aircraft/physics.js';
import { stallKnots } from '../stall-speed.js';
import * as R from './rules.js';

const KT = R.KT;
const FT = R.FT;
const G = 9.80665;
const RHO0 = 1.225;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** What the page tells the rules that the flight model cannot know (../realism.js fills these in). */
export const ENV = {
  /** 0..1 of lying snow on the runway under the aeroplane. */
  snow: () => 0,
  /** 0..1 of cloud round the aeroplane. */
  inCloud: (sim) => (sim && sim.cloudImmersion) || (sim && sim.weather && sim.weather.immersion) || 0,
  /** Outside air temperature (deg C) at a height. */
  oatAt: (sim, altM) => {
    const L = sim && sim.__wxLive;
    if (L && typeof L.oatAt === 'function') return L.oatAt(altM);
    return R.isaTempC(altM);
  },
  /** Is the anti-ice (or the carb heat) on? */
  antiIce: () => false,
  /** Share of the cabin or the hold that is full, 0..1 (null: half, the aeroplane Normal flies). */
  payload: () => null,
  /** Other aircraft in the sky: [{ pos, vel, span, onGround }]. */
  bodies: () => null,
};

/** Is Realistic's own set of mechanics on for this flight? */
export function realismOn(sim) {
  return !!(sim && sim.settings && sim.settings.difficulty === 'realistic' && sim.state === 'flying' && sim.mode !== 'drive' && sim.aircraft);
}

function engineCount(type) {
  const p = type && type.shape && type.shape.power;
  return Math.max(1, (p && p.count) || 1);
}

function makeRx(sim) {
  const ac = sim.aircraft;
  const type = sim.aircraftType || {};
  const cls = R.classOf(SPEC, type);
  const env = sim.rxEnv || {};
  const qnh = env.qnh != null ? env.qnh : R.qnhFor(sim.weather && sim.weather.cond);
  const rx = {
    ac,
    typeId: type.id || null,
    spec: SPEC,
    cls,
    plane: cls !== 'rotor',
    big: cls === 'airliner' || cls === 'heavy' || cls === 'prop',
    engines: engineCount(type),
    carb: cls === 'light' && !!SPEC.propeller,
    // ---- read by physics.js ----
    rhoK: 1, liftK: 1, aStallCut: 0, cdAdd: 0, thrustK: 1, spoolK: R.spoolK(cls, !!SPEC.propeller), fuelRate: null, massAdd: 0,
    Cl: 0, Cn: 0, Cm: 0, adverseYaw: cls === 'rotor' ? 0 : R.adverseYawK(cls, SPEC.wingSpan, !!SPEC.yawDamper), ty: 0,
    brakeK: 1, gripBrakeK: 1, gripSideK: 1, buffet: 0,
    // ---- the state ----
    t: 0, slowT: 0, iceLiftK: 1, iceStallCut: 0, iceCd: 0,
    oatC: 15, daFt: 0, sigma: 1,
    ice: 0, carbIce: 0, antiIce: false,
    brakeC: R.BRAKE.ambientC,
    strain: { flaps: 0, gear: 0, g: 0, gUlt: 0, tyre: 0 },
    gStage: 0,
    flapsJam: null, gearHurt: false, tyreBurst: false, ours: { gear: false, tyre: false },
    qnh, qnhSet: Math.round(qnh), std: false, altErrFt: 0, vsShown: 0,
    grip: 'dry', wake: 0, wakeT: 0, stallDir: 0,
    fast250: false, fast250T: 0,
    load: null, speeds: null, speedsT: 0,
    mach: 0, mmo: R.mmoFor(SPEC, type),
    said: {},
    notes: [],
    inst: null,
  };
  // The HUD's numbers, as the instruments would show them (ui/hud.js asks, per frame, with its own readouts object).
  rx.inst = (r) => {
    r.altFt += rx.altErrFt;
    r.vsFpm = rx.vsShown;
    return r;
  };
  return rx;
}

/** Say something once a flight (the page shows it: ../realism.js). */
function note(rx, id, text, kind = 'warn', secs = 6) {
  if (rx.said[id]) return;
  rx.said[id] = true;
  rx.notes.push({ id, text, kind, secs });
}
/** Say something whenever it happens (not more than once every `gap` seconds). */
function tell(rx, id, text, kind = 'warn', secs = 5, gap = 20) {
  const k = `t:${id}`;
  if (rx.said[k] != null && rx.t - rx.said[k] < gap) return;
  rx.said[k] = rx.t;
  rx.notes.push({ id, text, kind, secs });
}

/** Take Realistic's mechanics off this aeroplane: it is the aeroplane Normal flies again. */
export function detach(ac) {
  if (!ac || !ac.rx) return;
  const rx = ac.rx;
  if (rx.ours.gear && ac.failures) ac.failures.gear = false;
  if (rx.ours.tyre && ac.failures) ac.failures.tyre = false;
  ac.rx = null;
}

/** A new flight in the same aeroplane (a restart, a respawn): everything as it leaves the hangar. */
export function resetFlight(sim) {
  if (sim && sim.aircraft) detach(sim.aircraft);
}

/** Set the altimeter: the field's pressure below the transition altitude, STANDARD (1013) above it. */
export function setAltimeter(sim) {
  const ac = sim && sim.aircraft;
  const rx = ac && ac.rx;
  if (!rx) return null;
  const altFt = ac.pos.y * FT;
  if (altFt >= R.TRANSITION_FT) {
    rx.std = true;
    return { std: true, hpa: R.STD_HPA };
  }
  rx.std = false;
  rx.qnhSet = Math.round(rx.qnh);
  return { std: false, hpa: rx.qnhSet };
}

/** The reference card's numbers for the aeroplane as it is loaded now. */
export function speedsNow(sim) {
  const ac = sim.aircraft;
  const rx = ac.rx;
  const extra = (ac.extraMass || 0) + (rx ? rx.massAdd : 0);
  const stall = {
    clean: stallKnots(SPEC, { flaps: 0, extraMass: extra }),
    landing: stallKnots(SPEC, { flaps: 1, extraMass: extra }),
  };
  return R.vSpeeds({ stall, spec: SPEC, type: sim.aircraftType || {} });
}

const _wake = { gen: { span: 0, speed: 0 }, own: { span: 0 } };

function wakeFrom(sim, ac) {
  const list = ENV.bodies(sim);
  if (!list || !list.length || ac.onGround && ac.groundSpeed < 5) return 0;
  let worst = 0;
  for (const b of list) {
    if (!b || !b.pos || b === ac || b.onGround || !(b.span >= 40)) continue;
    const vx = b.vel ? b.vel.x : 0;
    const vz = b.vel ? b.vel.z : 0;
    const sp = Math.hypot(vx, vz);
    if (sp < 40) continue;
    const dx = ac.pos.x - b.pos.x;
    const dz = ac.pos.z - b.pos.z;
    const ux = vx / sp;
    const uz = vz / sp;
    const behind = -(dx * ux + dz * uz);
    if (behind < b.span || behind > sp * 150) continue;
    // To the LEFT of its track is positive: left of (ux, uz) in the game's x east / z south plane is (uz, -ux).
    const lateral = dx * uz - dz * ux;
    _wake.gen.span = b.span;
    _wake.gen.speed = sp;
    _wake.own.span = SPEC.wingSpan || 11;
    // Its path is taken as straight and level behind it; the vortices sink under it (rules.js: the band below).
    const w = R.wakeRoll({ gen: _wake.gen, own: _wake.own, behindM: behind, lateralM: lateral, belowM: b.pos.y - ac.pos.y });
    if (Math.abs(w) > Math.abs(worst)) worst = w;
  }
  return worst;
}

/**
 * One frame. Returns ac.rx (attached) or null (Easy, Normal, the menu, a car).
 * `sim.rxEnv` may pin the surroundings for a test: { surfaceC, oatC, inCloud,
 * snow, humidity, qnh, antiIce, payload }.
 */
export function stepRealism(sim, dt) {
  const ac = sim && sim.aircraft;
  if (!realismOn(sim) || ac.crashed || ac.ditched) {
    if (ac && ac.rx && !ac.crashed && !ac.ditched) detach(ac);
    return ac && ac.rx ? ac.rx : null;
  }
  const typeId = sim.aircraftType ? sim.aircraftType.id : null;
  if (!ac.rx || ac.rx.ac !== ac || ac.rx.typeId !== typeId || ac.rx.spec !== SPEC) {
    detach(ac);
    ac.rx = makeRx(sim);
  }
  sim.hadRx = true;
  const rx = ac.rx;
  const env = sim.rxEnv || {};
  const w = sim.weather || {};
  const cond = w.cond || {};
  rx.t += dt;

  /* ---- the air ---- */
  const altM = ac.pos.y;
  rx.oatC = env.oatC != null ? env.oatC : env.surfaceC != null ? env.surfaceC - 0.0065 * Math.max(0, altM) : ENV.oatAt(sim, altM);
  rx.rhoK = R.densityFactor(rx.oatC, altM);
  rx.daFt = R.densityAltitudeFt(altM, rx.oatC);
  rx.sigma = Math.exp(-Math.max(0, altM) / 8500) * rx.rhoK;
  const iasKt = (ac.ias || 0) * KT;

  /* ---- the altimeter and the vertical speed needle ---- */
  const qnhNow = env.qnh != null ? env.qnh : R.qnhFor(cond);
  rx.qnh = R.lag(rx.qnh, qnhNow, dt, 90);
  const altFt = altM * FT;
  rx.altErrFt = R.altimeterErrorFt(rx.std ? R.STD_HPA : rx.qnhSet, rx.qnh);
  rx.vsShown = R.lag(rx.vsShown, (ac.vs || 0) * 196.85, dt, R.vsiTau(rx.cls));
  rx.altState = altFt >= R.TRANSITION_FT + 300 && !rx.std ? 'std' : altFt < R.TRANSITION_FT - 300 && rx.std ? 'qnh' : !rx.std && Math.abs(rx.qnhSet - rx.qnh) >= 2.5 ? 'reset' : '';
  if (rx.altState === 'reset' && !ac.onGround) tell(rx, 'qnh', `The pressure has changed: QNH ${Math.round(rx.qnh)}. Your altimeter is ${Math.abs(Math.round(rx.altErrFt / 10) * 10)} ft out — set it (ALTIMETER).`, 'info', 6, 90);

  if (!rx.plane) {
    // A helicopter: the thin air, the altimeter and the needle. The rotor's own realism is rotor-assist.js's.
    return rx;
  }

  /* ---- five times a second: ice, the load, the runway (slow things; the fast ones follow every frame) ---- */
  rx.slowT += dt;
  if (rx.slowT >= 0.2 || !rx.load) {
    const sdt = rx.slowT;
    rx.slowT = 0;
    rx.antiIce = env.antiIce != null ? !!env.antiIce : !!ENV.antiIce(sim);
    const inCloud = env.inCloud != null ? env.inCloud : ENV.inCloud(sim);
    const precip = clamp(cond.rain || 0, 0, 1);
    const rate = R.icingRate({ oatC: rx.oatC, inCloud, precip: ac.onGround ? 0 : precip });
    const iceWas = rx.ice;
    rx.ice = R.iceStep(rx.ice, sdt, { rate, antiIce: rx.antiIce, oatC: rx.oatC });
    rx.icing = rate > 0 && !rx.antiIce;
    const ie = R.iceEffect(rx.ice);
    rx.iceLiftK = ie.liftK;
    rx.iceStallCut = ie.aStallCut;
    rx.iceCd = ie.cdAdd;
    if (rx.icing && rx.ice > 0.02) note(rx, 'ice', 'Ice is building on the wings: this cloud is below freezing. ANTI-ICE on, or climb or descend out of it.', 'warn', 7);
    if (iceWas < R.ICE.badAt && rx.ice >= R.ICE.badAt) tell(rx, 'iceBad', 'Heavy ice — the stall speed is up and the drag with it. ANTI-ICE on, more speed, out of the cloud.', 'warn', 6, 60);
    if (rx.carb) {
      const humidity = env.humidity != null ? env.humidity : clamp(0.35 + 0.5 * (cond.cloud || 0) + 0.4 * precip + 0.5 * inCloud, 0, 1);
      const cr = ac.engineOn ? R.carbIceRate({ oatC: rx.oatC, humidity, throttle: ac.controls.throttle || 0 }) : 0;
      const was = rx.carbIce;
      rx.carbIce = R.carbIceStep(rx.carbIce, sdt, { rate: cr, heat: rx.antiIce });
      rx.thrustK = R.carbPower(rx.carbIce, rx.antiIce);
      if (was < 0.3 && rx.carbIce >= 0.3) tell(rx, 'carb', 'The engine is losing power: carburettor ice (cool, damp air, low power). CARB HEAT on until it clears.', 'warn', 7, 60);
    }
    // Weight and balance.
    const fuelFrac = SPEC.fuelCapacity > 0 ? ac.fuel / SPEC.fuelCapacity : 0.5;
    const pay = env.payload != null ? env.payload : ENV.payload(sim);
    rx.load = R.loadOut({ mass: SPEC.mass, cls: rx.cls, fuelFrac, payloadFrac: pay == null ? 0.5 : pay });
    rx.massAdd = rx.load.massAdd + SPEC.mass * ie.massShare;
    // The runway under the wheels.
    const snow = env.snow != null ? env.snow : ENV.snow(sim);
    const grip = R.runwayGrip({ rain: precip, snow });
    rx.grip = grip.word;
    rx.gripBrakeK = grip.brakeK;
    rx.gripSideK = grip.sideK;
  }
  const thrustK = rx.thrustK;
  const weight = (SPEC.mass + (ac.extraMass || 0) + rx.massAdd) * G;

  /* ---- fuel ---- */
  rx.fuelRate = ac.engineOn
    ? SPEC.fuelBurnMax * R.REALISTIC_BURN * R.fuelFlowK({ rpm: ac.rpm, sigma: rx.sigma, kind: SPEC.propeller ? 'prop' : 'jet', burner: ac.burner || 0 })
    : 0;

  /* ---- the wing: ice, Mach, torn doors ---- */
  const mach = ac.mach || 0;
  rx.mach = mach;
  const me = R.machEffects(mach, rx.mmo);
  rx.buffet = me.buffet;
  if (me.buffet > 0.3) tell(rx, 'mmo', `Mach buffet — past M ${rx.mmo.toFixed(2)} the nose tucks down and it gets worse. Power back, ease the nose up, speedbrake.`, 'warn', 6, 45);
  rx.liftK = rx.iceLiftK;
  rx.aStallCut = rx.iceStallCut;
  rx.cdAdd = rx.iceCd + me.cdAdd + (rx.gearHurt ? 0.012 : 0);

  /* ---- moments: the stall, the wake, Mach tuck, the centre of gravity ---- */
  const aStall = SPEC.alphaStall - (ac.flaps || 0) * 0.03 - (ac.failures && ac.failures.icing ? 0.06 : 0) - rx.aStallCut;
  const over = Math.abs(ac.alpha || 0) - aStall;
  const airborne = !ac.onGround;
  const sa = airborne && (ac.airspeed || 0) > 8
    ? R.stallAsymmetry({ over, yawRate: ac.omega.y, beta: ac.beta || 0, rudder: ac.controls.yaw || 0, cls: rx.cls })
    : { Cl: 0, Cn: 0, dir: 0 };
  rx.stallDir = sa.dir;
  if (sa.dir && over > 0.03) note(rx, 'wingdrop', 'A wing dropped in the stall. Stick FORWARD first to unstall, opposite rudder to stop the yaw, then level the wings.', 'warn', 7);
  rx.wakeT -= dt;
  if (rx.wakeT <= 0) {
    rx.wakeT = 0.1;
    rx.wake = airborne ? wakeFrom(sim, ac) : 0;
  }
  if (Math.abs(rx.wake) > 0.012) tell(rx, 'wake', 'Wake turbulence from the heavy ahead: its vortices roll you. Stay above its path, or wait two minutes behind it.', 'warn', 6, 40);
  const q = 0.5 * RHO0 * (ac.ias || 0) * (ac.ias || 0);
  const cl1g = q > 50 ? clamp(weight / (q * SPEC.wingArea), 0, 1.6) : 0;
  rx.Cl = sa.Cl + rx.wake;
  rx.Cn = sa.Cn;
  rx.Cm = me.Cm + rx.load.cgShift * cl1g;
  rx.ty = SPEC.propeller ? R.propYaw({ rpm: ac.rpm, alpha: ac.alpha || 0, ias: ac.ias || 0, thrustMax: SPEC.thrustMax * thrustK, span: SPEC.wingSpan || 11, engines: rx.engines }) : 0;

  /* ---- the wheels ---- */
  const braking = ac.onGround && Math.max(ac._brakeL || 0, ac._brakeR || 0) > 0.02;
  const decel = braking ? clamp(-(ac._groundLong || 0) / SPEC.mass - 0.25, 0, 9) : 0;
  const hotWas = rx.brakeC;
  rx.brakeC = R.brakeStep(rx.brakeC, dt, { decel, speed: ac.groundSpeed || 0, big: rx.big || rx.cls === 'fighter', airborne, gearDown: (ac.gearPos || 0) > 0.5, oatC: rx.oatC });
  rx.brakeK = R.brakeFade(rx.brakeC);
  if (hotWas < R.BRAKE.hotC && rx.brakeC >= R.BRAKE.hotC) tell(rx, 'brakesHot', `Brakes hot (${Math.round(rx.brakeC)} °C). Past ${R.BRAKE.fadeFrom} °C they fade: use reverse and the spoilers, brake less, and let them cool.`, 'warn', 6, 60);
  if (!rx.tyreBurst && rx.brakeC >= R.BRAKE.fuseC && ac.failures && !ac.failures.tyre) {
    rx.tyreBurst = true;
    rx.ours.tyre = true;
    ac.failures.tyre = true;
    tell(rx, 'fuse', 'The brakes overheated and a fuse plug let a tyre down. It pulls to one side: keep it straight with rudder.', 'bad', 7, 5);
  }

  /* ---- limits that break things ---- */
  if (!rx.speeds || (rx.speedsT -= dt) <= 0) {
    rx.speeds = speedsNow(sim);
    rx.speedsT = 2;
  }
  const V = rx.speeds;
  const S = rx.strain;
  // Flaps out too fast.
  const vfe = R.vfeAt(rx.flapsJam != null ? 0 : ac.flaps || 0, V.vfe);
  S.flaps = R.strainStep(S.flaps, dt, airborne && Number.isFinite(vfe) ? iasKt / vfe - 1 : 0);
  rx.overFlaps = airborne && iasKt > vfe;
  if (rx.overFlaps) tell(rx, 'vfe', `Too fast for the flaps (limit ${vfe} kt at this setting). Slow down or bring them in, or they will jam.`, 'warn', 5, 30);
  if (S.flaps >= 1 && rx.flapsJam == null) {
    rx.flapsJam = ac.flaps;
    S.flaps = 0;
    tell(rx, 'flapsJam', 'Flap overspeed — the flaps have jammed where they are. Plan a faster, longer landing.', 'bad', 7, 5);
  }
  if (rx.flapsJam != null) ac.flapsTarget = rx.flapsJam;
  // Gear down too fast.
  const gearOut = (ac.gearPos || 0) > 0.15;
  S.gear = R.strainStep(S.gear, dt, airborne && gearOut && !rx.gearHurt ? iasKt / V.vle - 1 : 0);
  rx.overGear = airborne && gearOut && iasKt > V.vle;
  if (rx.overGear) tell(rx, 'vle', `Too fast with the gear down (limit ${V.vle} kt). Slow down, or the doors and the legs take the damage.`, 'warn', 5, 30);
  if (S.gear >= 1 && !rx.gearHurt) {
    rx.gearHurt = true;
    if (ac.failures && !ac.failures.gear) {
      ac.failures.gear = true;
      rx.ours.gear = true;
    }
    tell(rx, 'gearHurt', 'Gear overspeed — the doors are torn and the gear is stuck where it is. More drag: mind the fuel.', 'bad', 7, 5);
  }
  // Pulled too hard.
  const g = ac.gLoad == null ? 1 : ac.gLoad;
  const gOver = g > 0 ? g / V.gPos - 1 : g / V.gNeg - 1;
  S.g = R.strainStep(S.g, dt, airborne ? gOver : 0, { rate: 4, heal: 0.4 });
  rx.overG = airborne && gOver > 0;
  // Past the limit load the wing bends for good; past the ULTIMATE load (one and a half times it, as certified) it fails.
  S.gUlt = R.strainStep(S.gUlt, dt, airborne ? (g > 0 ? g / (V.gPos * R.ULTIMATE) : g / (V.gNeg * R.ULTIMATE)) - 1 : 0, { rate: 4, heal: 0.4 });
  if (S.g >= 1 && rx.gStage === 0) {
    rx.gStage = 1;
    ac.takeHit('leftWing', 0.22, 'Overstressed');
    ac.takeHit('rightWing', 0.22, 'Overstressed');
    tell(rx, 'overG', `Overstressed: past ${V.gPos} g the wing bends for good. It flies, but worse. Half as much again and it fails.`, 'bad', 7, 5);
  }
  if (S.gUlt >= 1 && typeof ac.crash === 'function') {
    rx.gStage = 2;
    ac.crash('Pulled too hard — the wing failed');
    return rx;
  }
  // Tyres.
  const gsKt = (ac.groundSpeed || 0) * KT;
  S.tyre = R.strainStep(S.tyre, dt, ac.onGround && !rx.tyreBurst ? gsKt / V.tyreKt - 1 : 0, { rate: 2 });
  if (S.tyre >= 1 && !rx.tyreBurst && ac.failures && !ac.failures.tyre) {
    rx.tyreBurst = true;
    rx.ours.tyre = true;
    ac.failures.tyre = true;
    tell(rx, 'tyre', `A tyre burst: faster over the ground than the tyres are built for (${V.tyreKt} kt). It pulls to one side.`, 'bad', 7, 5);
  }

  /* ---- procedures ---- */
  const fast = R.speedRestriction({ iasKt, altFt, was: rx.fast250 });
  rx.fast250 = airborne && fast && rx.cls !== 'fighter';
  if (rx.fast250) {
    rx.fast250T += dt;
    if (rx.fast250T > 4) tell(rx, '250', 'Speed: 250 kt is the limit below 10,000 ft. Slow down, or climb.', 'info', 5, 120);
  } else rx.fast250T = 0;

  return rx;
}
