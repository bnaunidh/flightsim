/**
 * The damage model's rules, pure (no DOM, no three.js): what a knock does to
 * each part, when a tree or the sea lets you off, when a damaged undercarriage
 * folds. Read by ../damage-model.js; held by tests/features/damage-model.mjs.
 *
 * Everything here is a decision on numbers the flight model already has, so a
 * test can put the same arrival in and get the same answer out.
 */

/** The engines one by one: a hurt engine gives (1 - ENGINE_LOSS x its damage) of its thrust; at ENGINE_DEAD it stops. */
export const ENGINE_LOSS = 0.85;
export const ENGINE_DEAD = 0.9;

/**
 * [{ x, d }] (x the engine's lateral place in metres, + right; d 0..1 how hurt,
 * 1 = gone or stopped) to the share of full thrust they still give and the
 * yaw arm of what they give: thrust x yawArm is the yaw torque, + nose LEFT
 * (damage-handling.js's sign), so a dead left engine swings the nose left.
 */
export function engineShare(engines) {
  const n = engines ? engines.length : 0;
  if (!n) return { thrust: 1, yawArm: 0 };
  let sum = 0;
  let moment = 0;
  for (const e of engines) {
    const d = Math.max(0, +e.d || 0);
    // `run` (0..1, features/aircraft-power.js): how much of itself an engine the pilot shut down or is restarting gives.
    const run = e.run == null ? 1 : Math.max(0, Math.min(1, +e.run || 0));
    const left = (d >= ENGINE_DEAD ? 0 : 1 - ENGINE_LOSS * d) * run;
    sum += left;
    moment += left * (+e.x || 0);
  }
  return { thrust: sum / n, yawArm: sum > 0 ? moment / sum : 0 };
}

/**
 * How much of a knock on a wing reaches each engine on it: all of it at the
 * point of the hit, nothing beyond `reach` metres along the span, and none at
 * all on the other side. `hitX` null (a hit with no point: a mission's shot)
 * shares it out evenly at 0.6 along that side.
 */
export function engineHits(engines, side, hitX, severity, reach) {
  return engines.map((e) => {
    if (side && Math.sign(e.x) !== side) return 0;
    if (hitX == null) return severity * 0.6;
    const far = Math.abs(e.x - hitX) / Math.max(0.5, reach);
    return severity * Math.max(0, 1 - far);
  });
}

/** A wing this hurt has holed its tank; a level at or past FLAPS jams the flaps; the tail past RUDDER jams the rudder. */
export const LEVELS = Object.freeze({ LEAK: 0.3, FLAPS: 0.5, RUDDER: 0.65, GEAR_WEAK: 0.45 });

/** Seconds a holed tank takes to empty, at a wing's level of 1 (a level of 0.3 takes 1 / 0.3 times as long). */
export const LEAK_SECONDS = 300;

/** The share of the tank a holed wing loses per second at `level`. */
export function leakRate(level) {
  return level >= LEVELS.LEAK ? Math.min(1, level) / LEAK_SECONDS : 0;
}

/**
 * A damaged undercarriage on touchdown: does a leg fold? At GEAR_WEAK and
 * past, a landing harder than 900 ft/min x (1 - its damage) folds one: a
 * half-wrecked gear takes a 450 ft/min arrival, a wrecked one nothing.
 * `forgiving` (Easy 1.3, Realistic 0.8) stretches the line.
 */
export function gearFolds(gearLevel, sinkFpm, forgiving = 1) {
  if (!(gearLevel >= LEVELS.GEAR_WEAK)) return false;
  return sinkFpm > 900 * (1 - Math.min(1, gearLevel)) * forgiving;
}

/**
 * A tree: { part, speed (m/s at the point), mass (kg), trunk (m across), height (m), forgiving }
 *   -> { crash, severity 0..1, keep (the share of speed left) }
 *
 * A tree takes energy to go through — a trunk 1.2 m across and 10 m tall about
 * 130 kJ — and what it takes comes off your speed: a light aeroplane's wing tip
 * through it at 50 m/s loses a few knots, an airliner's barely anything. The
 * wing tip, the tail and the belly go through it hurt; the NOSE into a trunk
 * at speed is the big hit, and a tree that would take more than half of what
 * you have is a stop, not a clip: those two still crash.
 */
export const TREE = Object.freeze({ JOULES: 9000, NOSE_CRASH: 30, STOP_SHARE: 0.5, TIP_SHARE: 0.6 });
export function treeBlow({ part, speed, mass, trunk, height, forgiving = 1, along = null }) {
  const v = Math.max(0, +speed || 0);
  const m = Math.max(200, +mass || 1000);
  const w = Math.max(1.2, +trunk || 1.2);
  const h = Math.max(4, +height || 8);
  const energy = TREE.JOULES * w * w * h;
  const ke = 0.5 * m * v * v;
  const centre = part === 'nose';
  // `along` (0 the root .. 1 the tip, when the caller knows): a trunk met nearer the fuselage takes more of her with it.
  const lever = centre ? 1 : along == null ? TREE.TIP_SHARE : 1 - (1 - TREE.TIP_SHARE) * Math.min(1, Math.max(0, along));
  const share = lever * (ke > 1 ? energy / ke : 1);
  const crash = (centre && v > TREE.NOSE_CRASH * forgiving) || share > TREE.STOP_SHARE * forgiving;
  const size = 0.6 + 0.4 * Math.min(1, w / 2);
  const severity = centre
    ? Math.min(0.8, 0.2 + 0.5 * (v / TREE.NOSE_CRASH))
    : Math.min(0.8, Math.max(0.08, 0.1 + 0.55 * (v / 80) * size));
  return { crash, severity, keep: Math.sqrt(Math.max(0, 1 - Math.min(1, share))) };
}

/**
 * A tree's LEAVES. The solid box is the trunk (a quarter of the canopy across,
 * 0.86 of the height: world/scenery.js, worldmap/flora.js); round it and above
 * it is the canopy, and a part going through that is brushed, not struck:
 * scratched paint, leaves and twigs caught on it, a rustle. Never a crash.
 *
 *   canopyOf(box) -> { r (m, the canopy's radius), y0, y1 (m, its bottom and top) }
 *   brush(speed)  -> the knock a part takes through the leaves, 0.03 (walking
 *                    pace) to 0.1 (at 80 m/s and past)
 */
export const CANOPY = Object.freeze({ SHARE: 0.8, PER_TRUNK: 1 / 0.44, MAX_OF_HEIGHT: 0.4, FROM: 0.45, MIN_KNOCK: 0.03, MAX_KNOCK: 0.1, FULL_AT: 80, KEEP: 0.995 });
export function canopyOf(box) {
  const trunk = Math.min(box.x1 - box.x0, box.z1 - box.z0);
  const h = (box.y1 - box.y0) / 0.86;
  return { r: CANOPY.SHARE * Math.min(trunk * CANOPY.PER_TRUNK, CANOPY.MAX_OF_HEIGHT * h), y0: box.y0 + CANOPY.FROM * h, y1: box.y0 + h };
}
export function brush(speed) {
  return CANOPY.MIN_KNOCK + (CANOPY.MAX_KNOCK - CANOPY.MIN_KNOCK) * Math.min(1, Math.max(0, +speed || 0) / CANOPY.FULL_AT);
}

/**
 * THE UNDERCARRIAGE CAN BREAK (the owner, 2026-12-14: "make it so landing gear
 * can break"). A whole gear, in the default settings — not only one already
 * damaged (gearFolds above, which stays).
 *
 * The numbers, per kind of aeroplane (`forgiving`: Easy 1.3, Realistic 0.9 —
 * and never under FLOOR_FPM, the top of the "firm" landing band, so a firm
 * landing never breaks anything):
 *
 *              sink      side     taxi     rough roll   rough sink
 *              ft/min    m/s      m/s      m/s          x sink
 *   light       640      6.5      4        40           0.9     under 3 t: trainers, tourers, racers (sprung legs, light)
 *   medium      700      8        5        32           0.75    3 to 15 t: fighters, regional and business types
 *   heavy       660      10       6        26           0.6     15 t and over: airliners, freighters, bombers (certified to 600 ft/min)
 *   naval       860      10       5        32           0.75    carrier aeroplanes (class Carrier, or a hook): built to be dropped on a deck
 *
 *   sink        a touchdown harder than this breaks a leg (the crash line is
 *               the flight model's own: 900 ft/min, Easy 1350, Realistic 820);
 *               past BOTH x sink, both main legs
 *   side        sideways speed over the ground at touchdown (a crab not
 *               kicked off, a drift; 6.5 m/s is 13 kt of it, 10 is 19): past
 *               this the leading main leg is pushed sideways out from under
 *               her
 *   taxi        a wheel into something solid on the ground faster than this
 *               breaks that leg; slower, it is a bump that stops her; past
 *               TEAR x taxi the leg is torn off, not folded
 *   rough roll  rolling on rough ground (not paved, not a runway) faster than
 *               this hammers the gear: WEAR x (a quarter, plus how far over
 *               the line she is as a share of it) a second, and at BREAK_AT
 *               damage a leg gives
 *   rough sink  the sink line on rough ground is this share of `sink`
 *
 * A touchdown past KNOCK_FROM of the line but under it is a knock on the gear
 * (KNOCK): two of those and it is at GEAR_WEAK, where gearFolds takes over.
 *
 * A leg gives way over FOLD_SECS (TEAR_SECS when it is torn off): she sits
 * down on that side, she is not dropped. What she sits on is the lowest thing
 * there — the engine nacelle under that wing, or the belly; the nose's own
 * underside for the nose leg (damage-model.js stumpY). And one arrival breaks
 * what it breaks once: no second break inside AGAIN_SECS of the last.
 */
export const GEAR = Object.freeze({
  light: Object.freeze({ sink: 640, side: 6.5, taxi: 4, roughRoll: 40, roughSink: 0.9 }),
  medium: Object.freeze({ sink: 700, side: 8, taxi: 5, roughRoll: 32, roughSink: 0.75 }),
  heavy: Object.freeze({ sink: 660, side: 10, taxi: 6, roughRoll: 26, roughSink: 0.6 }),
  naval: Object.freeze({ sink: 860, side: 10, taxi: 5, roughRoll: 32, roughSink: 0.75 }),
  LIGHT_KG: 3000,
  HEAVY_KG: 15000,
  FLOOR_FPM: 580,
  BOTH: 1.25,
  TEAR: 3,
  KNOCK_FROM: 0.85,
  KNOCK: 0.25,
  WEAR: 0.2,
  BREAK_AT: 0.9,
  FOLD_SECS: 0.45,
  TEAR_SECS: 0.2,
  AGAIN_SECS: 2.5,
});

/** Which row of GEAR an aeroplane is: { mass (kg), cls (the type's class), hook } -> 'light' | 'medium' | 'heavy' | 'naval'. */
export function gearClass({ mass = 1000, cls = '', hook = false } = {}) {
  if (hook || /carrier/i.test(cls)) return 'naval';
  return mass < GEAR.LIGHT_KG ? 'light' : mass < GEAR.HEAVY_KG ? 'medium' : 'heavy';
}

/** The gear's own forgiveness by difficulty (the tree's and the strike's is damage-model.js `forgiving`). */
export function gearForgiving(difficulty) {
  return difficulty === 'easy' ? 1.3 : difficulty === 'realistic' ? 0.9 : 1;
}

/** The sink (ft/min) that breaks a leg: on a made surface, or on rough ground. */
export function gearSinkLimit(kind, forgiving = 1, rough = false) {
  const g = GEAR[kind] || GEAR.medium;
  return Math.max(GEAR.FLOOR_FPM, g.sink * forgiving * (rough ? g.roughSink : 1));
}

/**
 * A touchdown on a whole gear:
 *   { kind, sinkFpm, sideMs (+ = moving to her right), bankDeg (+ = right wing
 *     low), noseFirst (the nose wheel met the ground before the main ones),
 *     rough, forgiving }
 *   -> null (it held), { knock } (held, but hurt), or
 *      { legs: ['left' | 'right' | 'nose', ...], why: 'hard' | 'side' }
 *
 * Which leg: a hard arrival nose-first takes the nose leg; otherwise the main leg on the low wing's side, or the
 * side she is drifting towards, or the left. A side-load takes the main leg
 * on the side she is sliding towards.
 */
export function gearBreak({ kind = 'medium', sinkFpm = 0, sideMs = 0, bankDeg = 0, noseFirst = false, rough = false, forgiving = 1 } = {}) {
  const g = GEAR[kind] || GEAR.medium;
  const limit = gearSinkLimit(kind, forgiving, rough);
  const sink = Math.max(0, +sinkFpm || 0);
  const side = +sideMs || 0;
  const low = Math.abs(bankDeg) > 0.5 ? (bankDeg > 0 ? 'right' : 'left') : Math.abs(side) > 0.5 ? (side > 0 ? 'right' : 'left') : 'left';
  if (sink > limit) {
    if (noseFirst) return { legs: ['nose'], why: 'hard' };
    const legs = [low];
    if (sink > limit * GEAR.BOTH) legs.push(low === 'left' ? 'right' : 'left');
    return { legs, why: 'hard' };
  }
  if (Math.abs(side) > g.side * forgiving) return { legs: [side > 0 ? 'right' : 'left'], why: 'side' };
  if (sink > limit * GEAR.KNOCK_FROM) return { knock: GEAR.KNOCK };
  return null;
}

/**
 * A wheel into something on the ground: { kind, closing (m/s into it), forgiving }
 *   -> { breaks, tear, knock (0..1 on the gear) }: under the taxi line a bump
 * (a small knock, she stops against it), over it the leg breaks, past TEAR
 * times it the leg is torn off.
 */
export function taxiStrike({ kind = 'medium', closing = 0, forgiving = 1 } = {}) {
  const g = GEAR[kind] || GEAR.medium;
  const line = g.taxi * forgiving;
  const v = Math.max(0, +closing || 0);
  const breaks = v > line;
  return { breaks, tear: v > line * GEAR.TEAR, knock: breaks ? 0.3 : Math.min(0.2, 0.05 + 0.15 * (v / line)) };
}

/** Rolling on rough ground at `speed` m/s: the knock the gear takes per second (0 under the line). */
export function roughWear(kind, speed, forgiving = 1) {
  const g = GEAR[kind] || GEAR.medium;
  const line = g.roughRoll * forgiving;
  return speed > line ? GEAR.WEAR * Math.min(2, (speed - line) / line + 0.25) : 0;
}

/**
 * The sea under a wing tip, a float or the belly:
 *   { part, closing (m/s down), speed (m/s), depth (m under), light (a light
 *     aeroplane or a floatplane), damageOn }
 *   -> true when it skims (spray and a hiss, a tug towards that side), false
 *      when it digs in (the flight model's crash, or the ditching, as before).
 *
 * Light aeroplanes and floatplanes are forgiving whatever the setting; the
 * rest only skim with the damage model on, and only gently. The nose and the
 * tail never skim: the propeller or the tail cone into the sea is a dig-in.
 */
export const SKIM = Object.freeze({
  light: { closing: 3, speed: 75, depth: 0.9 },
  other: { closing: 1.5, speed: 95, depth: 0.5 },
  /** The belly skims only when barely coming down at all. */
  bellyClosing: 1,
});
export function skimOk({ part, closing, speed, depth, light, damageOn }) {
  if (!light && !damageOn) return false;
  const L = light ? SKIM.light : SKIM.other;
  const wing = part === 'leftWing' || part === 'rightWing';
  if (!wing && !(part === 'fuselage' && light && closing < SKIM.bellyClosing)) return false;
  return closing <= L.closing && speed <= L.speed && depth <= L.depth;
}

/** Band for a part's level, the HUD's own four (hud.js setDamage): 0 green, 1 yellow, 2 amber, 3 red. */
export function band(v) {
  return v < 0.06 ? 0 : v < 0.35 ? 1 : v < 0.7 ? 2 : 3;
}
