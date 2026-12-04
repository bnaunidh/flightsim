/**
 * Weather emergencies — the rules, pure (no three.js, no DOM): when one may
 * start, how likely it is by the setting, and that they never stack.
 * tests/features/weather-live.mjs rolls thousands of made-up minutes through it.
 *
 * The owner accepted "random emergencies that are WEATHER-BASED (icing,
 * lightning strike, windshear, hail, severe turbulence, strong gusts):
 * occasional, with a setting, and NO leaderboards". So:
 *
 *   - Settings → Flying → Weather emergencies: off / rare (the default) / sometimes
 *   - each one can only happen where the weather makes it possible — icing in
 *     cloud below freezing, a strike near a storm cell, windshear on an
 *     approach in convective or gusty air, hail under a storm cell, severe
 *     turbulence in towering cloud or a storm, strong gusts near the ground on
 *     a windy day — and then only by chance, per minute (per approach for
 *     windshear)
 *   - one at a time, never in the first ninety seconds, and a long gap after
 *     each (ten minutes on rare, five on sometimes): never unfair
 *   - none in a lesson, Flight School or a Story chapter unless it asks
 *     (decided by the caller: features/weather/emergencies.js allowedIn)
 *   - nothing is scored or ranked
 */

export const EMERGENCY_SETTINGS = Object.freeze(['off', 'rare', 'sometimes']);
export const EMERGENCY_KINDS = Object.freeze(['icing', 'lightning', 'windshear', 'hail', 'turbulence', 'gusts']);

/** Chance per minute, while the weather allows it (windshear: per approach). */
export const RATES = Object.freeze({
  off: Object.freeze({ icing: 0, lightning: 0, windshear: 0, hail: 0, turbulence: 0, gusts: 0 }),
  rare: Object.freeze({ icing: 0.14, lightning: 0.06, windshear: 0.08, hail: 0.05, turbulence: 0.05, gusts: 0.05 }),
  sometimes: Object.freeze({ icing: 0.32, lightning: 0.15, windshear: 0.2, hail: 0.12, turbulence: 0.12, gusts: 0.12 }),
});

/** The gap after one ends before the next may start (s), and the quiet start of a flight. */
export const COOLDOWN_S = Object.freeze({ off: Infinity, rare: 600, sometimes: 300 });
export const GRACE_S = 90;

/**
 * May `kind` happen in this weather? `env`:
 *   airborne, agl (m), alt (m), inCloud (0..1), oatC, cb, storm, rain, tcu,
 *   gust (0..1), windKts, gustKts, nearCellM (distance to the nearest storm
 *   cell, m; Infinity with none), approach (bool: low, near a runway,
 *   descending), snow (bool: a snow map — hail falls quietly there)
 */
export function eligible(kind, env = {}) {
  const air = !!env.airborne;
  const near = Number.isFinite(env.nearCellM) ? env.nearCellM : Infinity;
  switch (kind) {
    case 'icing':
      // Visible moisture (cloud) and the air between about 0 and -20 °C: where airframes pick up ice.
      return air && (env.inCloud || 0) > 0.5 && env.oatC <= 0 && env.oatC >= -22;
    case 'lightning':
      return air && ((env.storm || 0) > 0.5 || ((env.cb || 0) > 0.55 && near < 9000));
    case 'windshear':
      return air && !!env.approach && ((env.cb || 0) > 0.3 || (env.storm || 0) > 0.3 || (env.gust || 0) > 0.38 || (env.gustKts || 0) - (env.windKts || 0) >= 10);
    case 'hail':
      return air && !env.snow && ((env.storm || 0) > 0.5 || near < 5000) && (env.cb || 0) > 0.5;
    case 'turbulence':
      return air && (((env.tcu || 0) > 0.45 && (env.inCloud || 0) > 0.4) || (env.storm || 0) > 0.5 || near < 7000);
    case 'gusts':
      return air && (env.agl || 0) < 900 && ((env.windKts || 0) >= 14 || (env.gustKts || 0) >= 22);
    default:
      return false;
  }
}

/** The chance per second that `kind` starts now (0 when the weather does not allow it). Windshear's is per approach: see EmergencyClock. */
export function chancePerSecond(kind, setting, env) {
  const r = (RATES[setting] || RATES.off)[kind] || 0;
  if (!r || !eligible(kind, env)) return 0;
  // 1 - (1 - r)^(1/60): the per-minute chance spread over its seconds.
  return 1 - Math.pow(1 - r, 1 / 60);
}

/**
 * The one clock for a flight: one emergency at a time, the grace at the
 * start, the cooldown after each, the approach latch (windshear is rolled
 * once per approach). update(dt, env) returns the kind to start, or null.
 * `busy` in env: something else is going on (a disaster, a failure, a
 * blackout) — nothing starts then.
 */
export class EmergencyClock {
  constructor(setting = 'rare', rng = Math.random) {
    this.setting = EMERGENCY_SETTINGS.includes(setting) ? setting : 'rare';
    this.rng = rng;
    this.t = 0;
    this.active = null;
    this.quietUntil = GRACE_S;
    this._approach = false;
    this.started = [];
  }

  setSetting(s) {
    if (EMERGENCY_SETTINGS.includes(s)) this.setting = s;
  }

  /** The emergency in progress has ended: the cooldown starts now. */
  end() {
    this.active = null;
    this.quietUntil = this.t + (COOLDOWN_S[this.setting] ?? 600);
  }

  /** Start one now, past every rule (the test hooks). */
  force(kind) {
    this.active = kind;
    this.started.push(kind);
    return kind;
  }

  update(dt, env = {}) {
    this.t += dt;
    if (this.setting === 'off' || this.active || env.busy) {
      if (!env.approach) this._approach = false;
      return null;
    }
    // Windshear: one roll as each approach begins.
    let pick = null;
    if (env.approach && !this._approach) {
      this._approach = true;
      if (this.t >= this.quietUntil && eligible('windshear', env) && this.rng() < (RATES[this.setting].windshear || 0)) pick = 'windshear';
    } else if (!env.approach) this._approach = false;
    if (!pick && this.t >= this.quietUntil) {
      for (const k of EMERGENCY_KINDS) {
        if (k === 'windshear') continue;
        const p = chancePerSecond(k, this.setting, env) * dt;
        if (p > 0 && this.rng() < p) { pick = k; break; }
      }
    }
    if (pick) {
      this.active = pick;
      this.started.push(pick);
    }
    return pick;
  }
}

/* ------------------------------------------------------------ the numbers */

/** Ice: how fast it builds in icing cloud (share per second), how fast anti-ice clears it, and where the ICE failure switches on/off. */
export const ICE = Object.freeze({ build: 1 / 75, melt: 1 / 14, shed: 1 / 120, failAt: 0.35, clearAt: 0.12 });

/** Ice after dt: building in icing cloud, melting with anti-ice (or carb heat) on, shedding slowly in clear air above freezing. */
export function iceStep(ice, dt, { icingCloud = false, antiIce = false, oatC = 0 } = {}) {
  let v = ice;
  if (antiIce) v -= ICE.melt * dt;
  else if (icingCloud) v += ICE.build * dt;
  else if (oatC > 2) v -= ICE.shed * dt;
  return Math.min(1, Math.max(0, v));
}

/**
 * The microburst on an approach, as a shape over its seconds (0..1 of the
 * way through): a gain of headwind on the way in, the swing to a tailwind
 * — the loss that catches people — and the sink in the middle. Smooth at
 * both ends (no step). { head (m/s, + is more headwind), down (m/s, + sinking) }.
 */
export function shearShape(k, { head = 9, down = 7 } = {}) {
  const x = Math.min(1, Math.max(0, k));
  const env = Math.sin(Math.PI * x); // 0 at both ends
  const swing = Math.cos(Math.PI * Math.min(1, x * 1.15)); // +1 → -1
  return { head: head * env * swing * 1.4, down: down * Math.pow(Math.sin(Math.PI * x), 2) };
}

/** The radio's words for each, given a callsign and a field. */
export function emergencyLine(kind, phase, { cs = 'Skylark one seven two', field = 'Kestrel' } = {}) {
  const T = `${field} Tower`;
  const A = `${field} Approach`;
  const lines = {
    icing: {
      start: `${cs}, ${A}. Icing reported in the cloud at your level. Anti-ice on, and climb or descend out of it if you can.`,
      end: `${cs}, ${A}, roger, ice clearing. Report any further icing.`,
    },
    lightning: {
      start: `${cs}, ${A}. We observed a lightning strike near your position. Say your condition.`,
      end: `${cs}, ${A}, roger. Advise if you need anything.`,
    },
    windshear: {
      start: `${cs}, ${T}. Windshear alert, loss of airspeed reported on final. Go around at your discretion.`,
      end: `${cs}, ${T}, roger. Windshear reported to the next arrival.`,
    },
    hail: {
      start: `${cs}, ${A}. Hail reported under the cell. Turn away from it and expect light damage.`,
      end: `${cs}, ${A}, clear of the hail. Check your aircraft and report.`,
    },
    turbulence: {
      start: `${cs}, ${A}. Severe turbulence reported at your level. Slow to turbulence speed, seat belts on.`,
      end: `${cs}, ${A}, roger, smoother air ahead.`,
    },
    gusts: {
      start: `${cs}, ${T}. Strong gusts, expect a sudden change in airspeed and drift.`,
      end: `${cs}, ${T}, gusts easing.`,
    },
  };
  return (lines[kind] && lines[kind][phase]) || null;
}

/** The short on-screen cue for each: { title, hint }. */
export const CUES = Object.freeze({
  icing: { title: 'ICING', hint: 'Ice on the wings: less lift, it stalls earlier. ANTI-ICE on, and get out of the cloud.' },
  lightning: { title: 'LIGHTNING STRIKE', hint: 'Some avionics dropped out. Fly the aircraft — they are coming back.' },
  windshear: { title: 'WINDSHEAR', hint: 'Full power, hold the nose up, do not chase the speed — fly out of it, then go around.' },
  hail: { title: 'HAIL', hint: 'Turn away from the storm cell. Light dents on the nose and wings.' },
  turbulence: { title: 'SEVERE TURBULENCE', hint: 'Slow down, wings level, ride it out — do not fight every bump.' },
  gusts: { title: 'STRONG GUSTS', hint: 'Keep the speed up and the wings level; expect sudden drift.' },
});
