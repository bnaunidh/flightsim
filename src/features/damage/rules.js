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
export function treeBlow({ part, speed, mass, trunk, height, forgiving = 1 }) {
  const v = Math.max(0, +speed || 0);
  const m = Math.max(200, +mass || 1000);
  const w = Math.max(1.2, +trunk || 1.2);
  const h = Math.max(4, +height || 8);
  const energy = TREE.JOULES * w * w * h;
  const ke = 0.5 * m * v * v;
  const centre = part === 'nose';
  const share = (centre ? 1 : TREE.TIP_SHARE) * (ke > 1 ? energy / ke : 1);
  const crash = (centre && v > TREE.NOSE_CRASH * forgiving) || share > TREE.STOP_SHARE * forgiving;
  const size = 0.6 + 0.4 * Math.min(1, w / 2);
  const severity = centre
    ? Math.min(0.8, 0.2 + 0.5 * (v / TREE.NOSE_CRASH))
    : Math.min(0.8, Math.max(0.08, 0.1 + 0.55 * (v / 80) * size));
  return { crash, severity, keep: Math.sqrt(Math.max(0, 1 - Math.min(1, share))) };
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
