/**
 * REALISTIC MODE — the rules, as plain maths (no DOM, no three.js, no game).
 *
 * The owner, 2026-12-15: "in realistic mode use every real life mechanic and
 * thing to make it super realistic". Realistic was "the assists off"; this is
 * what a real aeroplane does that the game did not: thin hot air, ice, brakes
 * that heat and fade, limits that break things, a wing that drops in the
 * stall, an altimeter that has to be set. ./core.js keeps the state on the
 * aeroplane (ac.rx, which aircraft/physics.js reads ONLY when it is there),
 * ../realism.js is the card, the pills, the keys and the touch buttons, and
 * tests/features/realism-rules.mjs holds every number here in node.
 *
 * Units are SI unless a name says otherwise (Kt, Ft, C, Hpa).
 */

export const KT = 1.94384; // m/s → knots
export const FT = 3.28084;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ *
 * The air: temperature, density altitude, pressure
 * ------------------------------------------------------------------ */

/** The standard atmosphere's temperature at a height (deg C): 15 at the sea, 6.5 less a kilometre, -56.5 from 11 km. */
export function isaTempC(altM) {
  return Math.max(-56.5, 15 - 0.0065 * Math.max(0, altM));
}

/**
 * How much thinner (or thicker) than standard the air is at this temperature:
 * at the same pressure, density goes as 1 / absolute temperature. 1 on a
 * standard day, 0.935 at 35 C on the sea, 1.07 at -5 C. physics.js multiplies
 * its own density by this, so lift, drag, thrust and the airspeed needle all
 * feel a hot day the way they really do.
 */
export function densityFactor(oatC, altM) {
  const k = (isaTempC(altM) + 273.15) / (clamp(oatC, -80, 60) + 273.15);
  return clamp(k, 0.8, 1.2);
}

/** Density altitude (ft): the pressure altitude, plus about 120 ft for every degree warmer than standard. */
export function densityAltitudeFt(altM, oatC) {
  return altM * FT + 118.8 * (oatC - isaTempC(altM));
}

/**
 * The sea-level pressure (hPa) under this sky: high and fine, low under cloud,
 * rain and storm. 1022 in a clear sky, about 996 in a storm.
 */
export function qnhFor(cond = {}) {
  const c = clamp(cond.cloud || 0, 0, 1);
  const r = clamp(cond.rain || 0, 0, 1);
  const s = clamp(cond.storm || 0, 0, 1);
  return Math.round(1022 - 8 * c - 8 * r - 10 * s);
}

/** Feet the altimeter over-reads for each hPa its setting is above the real pressure. */
export const FT_PER_HPA = 27;
/** Above this you fly on standard pressure, 1013 (the US transition altitude, the one figure a pilot here need learn). */
export const TRANSITION_FT = 18000;
export const STD_HPA = 1013;

/** What the altimeter is out by (ft, + reads high) with `set` in the window and `actual` outside. */
export function altimeterErrorFt(setHpa, actualHpa) {
  return (setHpa - actualHpa) * FT_PER_HPA;
}

/* ------------------------------------------------------------------ *
 * The aeroplane's class, and its limits
 * ------------------------------------------------------------------ */

/**
 * 'light' (piston singles and the floatplane), 'prop' (the big propeller
 * types), 'airliner', 'heavy' (the wide bodies and freighters: they leave a
 * wake), 'fighter', or 'rotor'. From the flight spec and the roster entry.
 */
export function classOf(spec = {}, type = {}) {
  if (spec.rotor) return 'rotor';
  const cls = type.class || '';
  if (cls === 'Fighter' || cls === 'Carrier' || cls === 'Racer' || cls === 'Prototype') return spec.propeller ? 'light' : 'fighter';
  if (cls === 'Airliner') return (spec.wingSpan || 0) >= 50 ? 'heavy' : spec.propeller ? 'prop' : 'airliner';
  if (spec.propeller) return (spec.mass || 0) > 5000 ? 'prop' : 'light';
  return (spec.mass || 0) > 12000 ? 'airliner' : 'fighter';
}

/** Structural load factors by class: the certification figures (normal / transport category, a fighter's 9). */
export const G_LIMITS = Object.freeze({
  light: { pos: 3.8, neg: -1.5 },
  prop: { pos: 2.9, neg: -1.2 },
  airliner: { pos: 2.5, neg: -1 },
  heavy: { pos: 2.5, neg: -1 },
  fighter: { pos: 9, neg: -3 },
  rotor: { pos: 3.5, neg: -1 },
});

/** The ultimate load is this many times the limit load (the certification factor of safety). */
export const ULTIMATE = 1.5;

/** The Mach number a subsonic type must stay under (Mmo); null for a type built to go through it. */
export function mmoFor(spec = {}, type = {}) {
  if (spec.rotor || spec.propeller || spec.reheat) return null;
  const c = classOf(spec, type);
  if (c === 'heavy') return 0.89;
  if (c === 'airliner') return 0.82;
  return 0.9; // the subsonic jets (the A-10's kind, the flying wing)
}

/**
 * Every speed a pilot flies this aeroplane by, in knots indicated, at the
 * weight it is now. `stall` is { clean, landing } from the flight model
 * (features/stall-speed.js at 1 g, this weight); `spec` gives the gear and
 * never-exceed speeds (m/s).
 *
 *   vs1 / vs0   stall, clean / landing flap
 *   vr          rotate: 1.1 Vs in take-off flap (between the two)
 *   v2          the climb-away speed: 1.2 Vs take-off (Vx for a light single)
 *   vref        over the threshold: 1.3 Vs0
 *   vfe         flaps: step 1, step 2 and FULL may not be out above these
 *   vle         gear down above this damages it (it will not MOVE above it either)
 *   va          manoeuvring: full control travel above this can overstress
 *   vne / mmo   never exceed
 *   xwind       the demonstrated crosswind
 */
export function vSpeeds({ stall, spec = {}, type = {} }) {
  const c = classOf(spec, type);
  const vs1 = stall.clean;
  const vs0 = stall.landing;
  const vsTo = (vs1 + vs0) / 2;
  const vne = (spec.vne || 80) * KT;
  const g = G_LIMITS[c] || G_LIMITS.light;
  const big = c === 'airliner' || c === 'heavy' || c === 'prop';
  // Flap limits: a first notch well above the approach, FULL at about 1.8 Vs0 — the real spread.
  const vfeFull = Math.min(vne * 0.62, Math.max(vs0 * (big ? 2.05 : 1.85), vs1 * 1.35));
  const vfe1 = Math.min(vne * 0.78, vfeFull * (big ? 1.32 : 1.22));
  const vfe2 = (vfe1 + vfeFull) / 2;
  const vle = Math.min(vne * 0.9, (spec.maxGearSpeed || 74) * KT);
  return {
    cls: c,
    vs0: Math.round(vs0),
    vs1: Math.round(vs1),
    vr: Math.round(vsTo * 1.1),
    v2: Math.round(vsTo * 1.2 + (big ? 5 : 0)),
    vref: Math.round(vs0 * 1.3),
    vfe: [Math.round(vfe1), Math.round(vfe2), Math.round(vfeFull)],
    vle: Math.round(vle),
    va: Math.round(Math.min(vne * 0.85, vs1 * Math.sqrt(g.pos))),
    vne: Math.round(vne),
    mmo: mmoFor(spec, type),
    gPos: g.pos,
    gNeg: g.neg,
    xwind: c === 'light' ? 15 : c === 'fighter' ? 25 : big ? (c === 'prop' ? 28 : 33) : 20,
    tyreKt: tyreLimitKt(c, vs0),
  };
}

/** The flap limit (kt) for a flap setting 0..1: none with them in, then the three steps'. */
export function vfeAt(flaps, vfe) {
  if (!(flaps > 0.02)) return Infinity;
  if (flaps <= 0.4) return vfe[0];
  if (flaps <= 0.75) return vfe[1];
  return vfe[2];
}

/** The speed (kt over the ground) the tyres are good for: far above any proper take-off or landing. */
export function tyreLimitKt(cls, vs0Kt) {
  const floor = cls === 'light' ? 110 : cls === 'fighter' ? 215 : 195;
  return Math.round(Math.max(floor, vs0Kt * 2.3));
}

/**
 * A limit held past: `over` is how far past it is (a fraction: 0.1 is ten per
 * cent over), and the strain builds with it (and with its square, so a few
 * knots over for a moment costs nothing: five per cent over takes about 25 s,
 * ten per cent 7 s, a dive 25 per cent through it a second and a half). It eases off when back inside. 1 is "it breaks".
 */
export function strainStep(strain, dt, over, { rate = 0.6, heal = 0.25 } = {}) {
  if (over > 0) return Math.min(1.5, strain + (over * 0.5 + over * over * 18) * rate * dt);
  return Math.max(0, strain - heal * dt);
}

/* ------------------------------------------------------------------ *
 * Ice
 * ------------------------------------------------------------------ */

/** Airframe ice: how fast it builds (share a second) in cloud or freezing rain, and goes. */
export const ICE = Object.freeze({ build: 1 / 150, melt: 1 / 18, shed: 1 / 160, sublime: 1 / 900, warnAt: 0.12, badAt: 0.45 });

/**
 * Is this icing air? Visible moisture (in cloud, or in rain or snow) between
 * 0 and about -20 C: colder than that the water is already ice and bounces
 * off. Returns 0..1, worst a few degrees below freezing.
 */
export function icingRate({ oatC = 15, inCloud = 0, precip = 0 } = {}) {
  if (oatC > 0.5 || oatC < -22) return 0;
  const wet = clamp(Math.max(inCloud, precip * 0.7), 0, 1);
  if (wet < 0.15) return 0;
  const band = oatC > -10 ? 1 : clamp((oatC + 22) / 12, 0, 1);
  return wet * band;
}

/** Ice after dt. `rate` is icingRate(); anti-ice melts it faster than the worst cloud builds it; warm clear air sheds it. */
export function iceStep(ice, dt, { rate = 0, antiIce = false, oatC = 15 } = {}) {
  let v = ice;
  if (antiIce) v -= ICE.melt * dt;
  else if (rate > 0) v += ICE.build * rate * dt;
  else if (oatC > 1) v -= ICE.shed * dt * clamp(oatC / 6, 0.3, 2);
  else v -= ICE.sublime * dt;
  return clamp(v, 0, 1);
}

/**
 * What the ice does: the wing lifts less, stalls at a smaller angle, drags
 * more, and the aeroplane is heavier. Smooth from the first trace, so there
 * is no step when it "switches on". A fully iced light aeroplane stalls some
 * 20 per cent faster — which is what kills people.
 */
export function iceEffect(ice) {
  const i = clamp(ice, 0, 1);
  return { liftK: 1 - 0.2 * i, aStallCut: 0.075 * i, cdAdd: 0.03 * i, massShare: 0.035 * i };
}

/** Carburettor ice (a piston engine's): how fast it builds and clears. */
export const CARB = Object.freeze({ build: 1 / 110, melt: 1 / 9, clear: 1 / 60, heatCost: 0.1 });

/**
 * Is this carb-icing air? The venturi cools the air some 20 C, so it ices on
 * a mild damp day — worst from about -5 to +20 C, in moist air, at LOW power
 * (the throttle plate nearly shut). 0..1.
 */
export function carbIceRate({ oatC = 15, humidity = 0.3, throttle = 1 } = {}) {
  if (oatC < -12 || oatC > 28) return 0;
  const temp = oatC <= 12 ? smooth(-12, -2, oatC) : 1 - smooth(12, 28, oatC);
  const damp = smooth(0.3, 0.85, humidity);
  const power = 1 - smooth(0.35, 0.8, throttle) * 0.85;
  return temp * damp * power;
}

export function carbIceStep(ice, dt, { rate = 0, heat = false } = {}) {
  let v = ice;
  if (heat) v -= CARB.melt * dt;
  else if (rate > 0.02) v += CARB.build * rate * dt;
  else v -= CARB.clear * dt;
  return clamp(v, 0, 1);
}

/** The power left with this much carb ice and the heat on or off (hot air is thinner: heat costs a tenth). */
export function carbPower(ice, heat) {
  return (1 - 0.75 * smooth(0.1, 1, ice)) * (heat ? 1 - CARB.heatCost : 1);
}

/* ------------------------------------------------------------------ *
 * The wheels: brake temperature, fade, grip
 * ------------------------------------------------------------------ */

export const BRAKE = Object.freeze({
  ambientC: 20,
  /** Joules a kilogram of AEROPLANE that warm its brakes one degree: light types' little discs heat faster. */
  capLight: 2.6,
  capBig: 7.5,
  /** Cooling time constants (s): parked, rolling, in the airflow gear down, tucked in the bay. */
  tauParked: 420,
  tauAir: 80,
  tauBay: 700,
  fadeFrom: 480,
  fadeTo: 850,
  fadeFloor: 0.35,
  hotC: 400,
  fuseC: 880,
});

/**
 * Brake temperature after dt. `decel` is what the brakes are taking off the
 * aeroplane now (m/s²), `speed` the ground speed: the heat is the energy they
 * turn, the aeroplane's mass times that deceleration times the distance
 * (per kg of aeroplane the mass cancels). Cooling is Newton's, quicker in the
 * wind.
 */
export function brakeStep(tempC, dt, { decel = 0, speed = 0, big = false, airborne = false, gearDown = true, oatC = BRAKE.ambientC } = {}) {
  const cap = big ? BRAKE.capBig : BRAKE.capLight;
  let t = tempC + (Math.max(0, decel) * Math.max(0, speed) * dt) / cap;
  const tau = airborne ? (gearDown ? BRAKE.tauAir : BRAKE.tauBay) : lerp(BRAKE.tauParked, BRAKE.tauAir * 1.6, clamp(speed / 40, 0, 1));
  t += (oatC - t) * (1 - Math.exp(-dt / tau));
  return clamp(t, -60, 1400);
}

/** The share of their grip hot brakes still give: all of it to 480 C, a third by 850. */
export function brakeFade(tempC) {
  return lerp(1, BRAKE.fadeFloor, smooth(BRAKE.fadeFrom, BRAKE.fadeTo, tempC));
}

/**
 * What the runway gives the tyres, on top of physics.js surfaceGrip (which
 * already takes some cornering grip off in rain, and has ice): braking on a
 * wet runway is poorer too, and lying snow is poor at both.
 * `rain` 0..1, `snow` 0..1 of lying snow on the pavement.
 */
export function runwayGrip({ rain = 0, snow = 0 } = {}) {
  const r = clamp(rain, 0, 1);
  const s = clamp(snow, 0, 1);
  return {
    brakeK: (1 - 0.32 * r) * (1 - 0.5 * s),
    sideK: 1 - 0.35 * s,
    word: s > 0.5 ? 'snow' : r > 0.25 ? 'wet' : 'dry',
  };
}

/* ------------------------------------------------------------------ *
 * Weight, balance and fuel
 * ------------------------------------------------------------------ */

/** kg a unit of the tanks weighs in the game's scaled aeroplanes: full tanks are this share of the type's mass. */
export const FUEL_MASS_SHARE = Object.freeze({ light: 0.1, prop: 0.16, airliner: 0.2, heavy: 0.3, fighter: 0.26, rotor: 0.14 });
/** A full cabin or hold, as a share of the type's mass. */
export const PAYLOAD_SHARE = Object.freeze({ light: 0.14, prop: 0.14, airliner: 0.16, heavy: 0.2, fighter: 0.06, rotor: 0.12 });

/**
 * The weight the aeroplane carries on top of (or under) the type's own mass,
 * which is taken as it flies in the game: HALF tanks and HALF a load. So full
 * and loaded is heavier than Normal's aeroplane, nearly empty is lighter, and
 * the middle is exactly it. Returns kg to add (may be negative) and the share
 * of the wing chord the centre of gravity has moved (+ aft): fuel sits near
 * it, the cabin's load mostly behind.
 */
export function loadOut({ mass = 1000, cls = 'light', fuelFrac = 1, payloadFrac = 0.5 } = {}) {
  const f = clamp(fuelFrac, 0, 1);
  const p = clamp(payloadFrac, 0, 1);
  const fuelKg = mass * (FUEL_MASS_SHARE[cls] ?? 0.15) * (f - 0.5);
  const payKg = mass * (PAYLOAD_SHARE[cls] ?? 0.12) * (p - 0.5);
  const cg = clamp(0.06 * (p - 0.5) * 2 - 0.02 * (f - 0.5) * 2, -0.08, 0.08);
  return { massAdd: fuelKg + payKg, cgShift: cg, fuelKg: mass * (FUEL_MASS_SHARE[cls] ?? 0.15) * f, payKg: mass * (PAYLOAD_SHARE[cls] ?? 0.12) * p };
}

/**
 * Fuel flow as a multiple of the type's full-power, sea-level burn. It goes
 * with the power set and with the air: a jet up high burns a fraction of what
 * it does on the deck (which is why they cruise there), a piston leans out a
 * little. `sigma` is the density ratio, `kind` 'jet' | 'prop'.
 */
export function fuelFlowK({ rpm = 0, sigma = 1, kind = 'jet', burner = 0 } = {}) {
  const p = clamp(rpm, 0, 1);
  const s = clamp(sigma, 0.05, 1.2);
  const power = kind === 'jet' ? 0.1 + 0.9 * Math.pow(p, 1.6) : 0.12 + 0.88 * Math.pow(p, 1.25);
  const air = kind === 'jet' ? Math.pow(s, 0.75) : 0.55 + 0.45 * s;
  return power * air * (1 + 2.2 * clamp(burner, 0, 1));
}

/**
 * Realistic's tanks are sized for a game: REALISTIC_BURN times the type's own
 * burn, so a light aeroplane at cruise power has about an hour and a half and
 * a jet that stays low at full power under an hour. Fuel is a thing to plan.
 */
export const REALISTIC_BURN = 2.4;

/* ------------------------------------------------------------------ *
 * Handling: the stall, the propeller, Mach
 * ------------------------------------------------------------------ */

/**
 * The wing that drops. Past the stalling angle the wings do not let go
 * together: whichever is going slower (the inside of a yaw, the one the slip
 * blanks) stalls first, drops, and its drag pulls the nose round after it —
 * the start of a spin. Returns roll and yaw moment coefficients in the
 * flight model's own senses (Cl + rolls LEFT, Cn + yaws LEFT), 0 below the
 * stall. `over` is radians past the stalling angle; `yawRate` is omega.y
 * (+ nose left), `beta` the sideslip (+ wind from the right), `rudder` the
 * pedal (+ right). Opposite rudder and the stick forward stops it, as it must.
 */
/** Yaw and slip under this (of the 1 that is a full drop) drop no wing. */
export const STALL_DEAD = 0.14;
export function stallAsymmetry({ over = 0, yawRate = 0, beta = 0, rudder = 0, cls = 'light' } = {}) {
  if (!(over > 0)) return { Cl: 0, Cn: 0, dir: 0 };
  const depth = clamp(over * 9, 0, 1);
  // + is "to the left": a nose swinging left, a slip from the right, left rudder held.
  const raw = clamp(yawRate * 1.6 + beta * 2.2 - rudder * 0.8, -1, 1);
  // Held straight (the ball in the middle, the feet still) it only mushes: it takes real yaw or slip to drop a wing.
  const push = Math.sign(raw) * Math.max(0, Math.abs(raw) - STALL_DEAD) / (1 - STALL_DEAD);
  const k = cls === 'light' ? 1 : cls === 'fighter' ? 0.75 : 0.55; // a swept transport wing drops more gently than a straight one
  const dir = push === 0 ? 0 : Math.sign(push);
  return { Cl: 0.085 * k * depth * push, Cn: 0.03 * k * depth * push, dir };
}

/**
 * The propeller's own tricks at high power and a high nose (a climb-out):
 * P-factor (the down-going blade bites harder) and the slipstream round the
 * fin both yaw the nose LEFT with the usual clockwise-turning engine. Returns
 * a yaw moment (N·m, + is nose left) on top of the engine torque physics.js
 * already has. Nothing in cruise; a real foot of right rudder in the climb.
 */
export function propYaw({ rpm = 0, alpha = 0, ias = 0, thrustMax = 3000, span = 11, engines = 1 } = {}) {
  if (engines > 1 && engines % 2 === 0) return 0.35 * propYaw({ rpm, alpha, ias, thrustMax, span, engines: 1 });
  const power = clamp(rpm, 0, 1);
  const nose = clamp(alpha / 0.2, 0, 1.2);
  const slip = 1 - clamp(ias / 55, 0, 1) * 0.75; // the spiralling slipstream matters slow
  return thrustMax * power * span * (0.006 * nose + 0.004 * slip * power);
}

/** How much yaw (Cn per unit aileron per unit CL) the ailerons drag the nose the WRONG way: more on a long straight wing. */
export function adverseYawK(cls, span = 11, yawDamper = false) {
  const base = cls === 'light' ? 0.008 : cls === 'prop' ? 0.008 : cls === 'fighter' ? 0.003 : 0.006;
  return base * clamp(span / 11, 0.8, 1.6) * (yawDamper ? 0.45 : 1);
}

/**
 * Past its Mach limit a subsonic aeroplane buffets, the drag climbs steeply
 * and the nose tucks DOWN (the centre of lift slides aft) — which makes it
 * faster still. { cdAdd, Cm (− is nose down), buffet 0..1 }.
 */
export function machEffects(mach, mmo) {
  if (!mmo || !(mach > mmo - 0.02)) return { cdAdd: 0, Cm: 0, buffet: 0 };
  const over = mach - mmo;
  const near = smooth(-0.02, 0.02, over);
  const past = clamp(over / 0.08, 0, 1.5);
  return { cdAdd: 0.004 * near + 0.03 * past * past, Cm: -0.035 * past, buffet: clamp(near * 0.35 + past * 0.8, 0, 1) };
}

/* ------------------------------------------------------------------ *
 * Wake turbulence
 * ------------------------------------------------------------------ */

/**
 * The roll a heavy aeroplane's wake gives one that flies into it. `gen` is
 * the one ahead ({ mass, span, speed }), `own` you ({ span }); `behindM` how
 * far behind its path you are, `lateralM` to the side of it, `belowM` under
 * it (the vortices sink about 150 m and stop). Returns a roll moment
 * coefficient magnitude, 0..~0.06, signed by which vortex you are in
 * (+ = left of its track, rolling you left). It fades over about two minutes'
 * flying distance, and a wing as long as the vortex is wide rides over it.
 */
export function wakeRoll({ gen = {}, own = {}, behindM = 0, lateralM = 0, belowM = 0 } = {}) {
  const span = gen.span || 30;
  const speed = Math.max(40, gen.speed || 70);
  if (!(behindM > span) || behindM > speed * 150) return 0;
  if (belowM < -25 || belowM > 190) return 0;
  // Circulation goes as weight / (speed x span); the game's masses are scaled, so the span stands in for weight.
  const strength = clamp((span - 30) / 35, 0, 1.2);
  if (strength <= 0) return 0;
  const age = 1 - behindM / (speed * 150);
  const core = span * 0.39; // each vortex sits about 0.39 spans out from the centreline
  const d = Math.abs(Math.abs(lateralM) - core);
  const width = 9 + span * 0.12;
  const hit = Math.exp(-(d * d) / (width * width));
  const sink = belowM < 0 ? 1 + belowM / 25 : 1; // just above the path: fading out
  const size = clamp(span / Math.max(8, own.span || 11), 0.5, 2.2) / 2.2; // a small wing is rolled hardest
  const side = lateralM >= 0 ? 1 : -1;
  return 0.062 * strength * age * hit * clamp(sink, 0, 1) * size * side;
}

/* ------------------------------------------------------------------ *
 * Instruments
 * ------------------------------------------------------------------ */

/** A needle that takes time: first-order lag, `tau` seconds. */
export function lag(shown, real, dt, tau) {
  if (!(tau > 0)) return real;
  return shown + (real - shown) * (1 - Math.exp(-dt / tau));
}

/** The vertical speed needle's lag: a light aeroplane's is a leaky capsule, an airliner's is inertial. */
export function vsiTau(cls) {
  return cls === 'light' ? 1.6 : cls === 'prop' ? 0.9 : 0.35;
}

/* ------------------------------------------------------------------ *
 * Procedures
 * ------------------------------------------------------------------ */

/** 250 kt below 10,000 ft: true while it is broken (with a little room either side so it never flickers). */
export function speedRestriction({ iasKt = 0, altFt = 0, was = false } = {}) {
  if (altFt >= (was ? 10200 : 10000)) return false;
  return iasKt > (was ? 252 : 258);
}

/** Turbine engines take their time: the share of the game's spool rate a class has (1 for pistons). */
export function spoolK(cls, propeller) {
  if (propeller || cls === 'light') return 1;
  return cls === 'fighter' ? 0.75 : 0.5;
}
