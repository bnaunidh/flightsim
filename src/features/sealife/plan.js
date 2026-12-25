/**
 * Life in the open sea: where it is, and what each animal is doing at a given second.
 *
 * Nothing here draws or reads the game: these are the sums, so they can be held to the animals'
 * real habits by a test (tests/features/sea-life.mjs) and asked by the drawing every frame
 * (./run.js) without making anything.
 *
 * WHERE. The sea is ruled into squares of CELL metres. A flight's seed and a square's place
 * decide, the same way every time they are asked, whether humpbacks or dolphins live in that
 * square, and where: a spot is tried a few times and taken only where the water is deep all
 * round the circuit the animals will swim, clear of every runway's ends and of the harbour. So
 * the animals of a flight are where they are for the whole flight, on any map and without end on
 * the World Map, and nothing is kept for the squares the eye has left.
 *
 * WHEN. A group swims a slow circuit round its spot, and each animal's breathing is a clock
 * started by the seed:
 *
 *   a humpback  travels at about 3.5 knots; comes up 3 to 5 times, 14 to 22 s apart, blowing
 *               as its head clears; rolls its back through the surface each time; then arches
 *               high, lifts its flukes clear and goes down for 4 to 7 minutes. About one dive
 *               in twelve it breaches instead of its second blow.
 *   a dolphin   travels at 6 knots in a pod, surfacing every 3 to 5 s: a roll that shows the
 *               back and fin, or a low flat leap (porpoising).
 *
 * All lengths in metres, times in seconds, angles in radians. A heading `psi` points along
 * (cos psi, sin psi) in the map's (x, z).
 */

export const LIFE = Object.freeze({
  /** The side of a square of sea. */
  cell: 5000,
  /** How likely a square is to hold humpbacks, and to hold a pod of dolphins. */
  whaleP: 0.6,
  dolphinP: 0.45,
  /** Tries at a spot inside a square before it is left empty. */
  tries: 5,
  /** Water at least this deep for humpbacks, or most of the map's sea floor where the sea is shallower than that; and for dolphins. */
  whaleDepth: 30,
  whaleDepthShare: 0.8,
  dolphinDepth: 9,
  /** Clear of a runway's ends (along its line, either way) and of its sides; of the harbour's berth and mouth. */
  runwayAhead: 2600,
  runwayAside: 500,
  harbourClear: 900,
  /** A ship, or the boat you drive, this near and the whales slip under; a ship this near and the dolphins do. */
  shipClearWhale: 260,
  shipClearDolphin: 90,
  /** The carrier: nothing lives within this of where she is berthed (her racetrack), and nothing stays up within `near` of her. */
  carrier: { water: 4600, near: 900 },
  /** An aircraft below this height and within this range puts them under. */
  lowWhale: { agl: 60, range: 320 },
  lowDolphin: { agl: 35, range: 150 },
  /** How long they stay under after it has gone. */
  underFor: { whale: 45, dolphin: 14 },
});

export const WHALE = Object.freeze({
  length: 13.5,
  /** Half the body's depth amidships (the model's own). */
  radius: 1.25,
  speed: 1.8,
  podMin: 1,
  podMax: 3,
  circuit: [380, 640],
  blowsMin: 3,
  blowsMax: 5,
  gap: [14, 22],
  down: [240, 420],
  /** One surfacing roll, start to finish. */
  roll: 6.5,
  /** Where the body's middle is between blows, and at the top of a roll. */
  cruise: -2.6,
  top: -0.25,
  /** The blow: how far into the roll, how high, how long it hangs. */
  blowAt: 0.3,
  blowHeight: 3.2,
  blowLife: 4.2,
  /** The last roll: the arch, the flukes, the dive. */
  fluke: 10,
  deep: -16,
  /** A breach: how often (per dive), how long, how high the middle of the body gets. */
  breachP: 0.085,
  breach: 5.2,
  breachTop: 4.6,
  /** Deeper than this nothing of it shows from above. */
  unseen: -9,
});

export const DOLPHIN = Object.freeze({
  length: 2.25,
  radius: 0.19,
  speed: 3.1,
  podMin: 5,
  podMax: 11,
  circuit: [420, 800],
  every: [3.0, 5.2],
  /** A roll and a leap: how long, and where the body's middle tops out. */
  roll: 1.3,
  leap: 0.95,
  rollTop: -0.02,
  leapTop: 0.5,
  leapShare: 0.42,
  cruise: -0.75,
  /** Riding a boat's bow: from how far they come, the speeds they will ride, how far ahead of the stem. */
  bowFrom: 450,
  bowSpeed: [1.5, 11.5],
  bowAhead: [2, 9],
  swim: 9.5,
});

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A number in [0, 1) from whole numbers: the same in, the same out, on every machine. */
export function hash(seed, a = 0, b = 0, c = 0) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (const v of [a, b, c]) {
    h ^= (v | 0) + 0x9e3779b9 + ((h << 6) >>> 0) + (h >>> 2);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
  }
  return h / 4294967296;
}

/**
 * Is (x, z) a place for a group whose circuit has radius `r`?
 * `env`: { depthAt(x, z) -> metres of water (negative on land), seaFloor (the map's, negative),
 *          runways: [{ cx, cz, length, headingDeg }], harbours: [{ x, z }], ships: [{ x, z, r }],
 *          past(x, z) -> off the map }
 */
export function siteOk(kind, x, z, r, env) {
  const need = kind === 'whale' ? Math.min(LIFE.whaleDepth, Math.abs(env.seaFloor ?? -40) * LIFE.whaleDepthShare) : LIFE.dolphinDepth;
  if (env.past && env.past(x, z)) return false;
  if (!(env.depthAt(x, z) >= need)) return false;
  for (const ring of [r * 0.5, r, r + 160]) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + ring * 0.01;
      const px = x + Math.cos(a) * ring;
      const pz = z + Math.sin(a) * ring;
      if (env.past && env.past(px, pz)) return false;
      if (!(env.depthAt(px, pz) >= need)) return false;
    }
  }
  for (const rw of env.runways || []) {
    const h = ((rw.headingDeg ?? 90) * Math.PI) / 180;
    const dx = Math.sin(h);
    const dz = -Math.cos(h);
    const along = (x - rw.cx) * dx + (z - rw.cz) * dz;
    const aside = Math.abs(-(x - rw.cx) * dz + (z - rw.cz) * dx);
    if (Math.abs(along) < (rw.length || 0) / 2 + LIFE.runwayAhead + r && aside < LIFE.runwayAside + r) return false;
  }
  for (const hb of env.harbours || []) {
    if (Math.hypot(x - hb.x, z - hb.z) < LIFE.harbourClear + r) return false;
  }
  // a big ship's own water (the carrier's racetrack): nobody lives in it
  for (const sh of env.ships || []) {
    if (Math.hypot(x - sh.x, z - sh.z) < sh.r + r) return false;
  }
  return true;
}

/**
 * The groups of one square: none, humpbacks, dolphins or both. Each:
 *   { kind, key, cx, cz, r, dir, a0, n, animals: [...] }
 */
export function cellGroups(seed, ix, iz, env) {
  const out = [];
  const kinds = [
    ['whale', LIFE.whaleP, WHALE, 11],
    ['dolphin', LIFE.dolphinP, DOLPHIN, 23],
  ];
  for (const [kind, p, K, salt] of kinds) {
    if (hash(seed, ix, iz, salt) >= p) continue;
    for (let t = 0; t < LIFE.tries; t++) {
      const r = lerp(K.circuit[0], K.circuit[1], hash(seed, ix, iz, salt + 1 + t * 7));
      const x = (ix + 0.12 + 0.76 * hash(seed, ix, iz, salt + 2 + t * 7)) * LIFE.cell;
      const z = (iz + 0.12 + 0.76 * hash(seed, ix, iz, salt + 3 + t * 7)) * LIFE.cell;
      if (!siteOk(kind, x, z, r, env)) continue;
      const g = {
        kind,
        key: `${kind}:${ix}:${iz}`,
        cx: x,
        cz: z,
        r,
        dir: hash(seed, ix, iz, salt + 4) < 0.5 ? 1 : -1,
        a0: hash(seed, ix, iz, salt + 5) * TAU,
        n: K.podMin + Math.floor(hash(seed, ix, iz, salt + 6) * (K.podMax - K.podMin + 1)),
        animals: [],
      };
      const gs = Math.floor(hash(seed, ix, iz, salt + 8) * 1e6);
      for (let i = 0; i < g.n; i++) g.animals.push(kind === 'whale' ? whaleOf(gs, i) : dolphinOf(gs, i));
      out.push(g);
      break;
    }
  }
  return out;
}

/** Where a group's middle is at `t`, and which way it swims: { x, z, psi }. */
export function groupAt(g, t, out = {}) {
  const K = g.kind === 'whale' ? WHALE : DOLPHIN;
  const a = g.a0 + (g.dir * K.speed * t) / g.r;
  out.x = g.cx + Math.cos(a) * g.r;
  out.z = g.cz + Math.sin(a) * g.r;
  out.psi = a + (g.dir * Math.PI) / 2;
  return out;
}

/* ------------------------------------------------------------------ the humpback */

function whaleOf(gs, i) {
  const blows = WHALE.blowsMin + Math.floor(hash(gs, i, 1) * (WHALE.blowsMax - WHALE.blowsMin + 1));
  const gap = lerp(WHALE.gap[0], WHALE.gap[1], hash(gs, 0, 2)) + (hash(gs, i, 3) - 0.5) * 2;
  // A pod breathes nearly together: one clock for the dive, a few seconds between its animals.
  const down = lerp(WHALE.down[0], WHALE.down[1], hash(gs, 0, 4));
  const up = (blows - 1) * gap + WHALE.fluke;
  return {
    i,
    blows,
    gap,
    up,
    period: up + down + (WHALE.blowsMax - blows) * gap,
    offset: hash(gs, 0, 5) * 600 + i * (3 + 4 * hash(gs, i, 6)),
    // Where it swims in the pod: beside and a little behind the first.
    side: i === 0 ? 0 : (i % 2 ? 1 : -1) * (14 + 10 * hash(gs, i, 7)),
    back: i === 0 ? 0 : 6 + 12 * hash(gs, i, 8),
    size: 0.9 + 0.16 * hash(gs, i, 9),
    gs,
  };
}

const HALF_PI = Math.PI / 2;

/**
 * A humpback at second `t`: what its body is doing.
 *   y      the height of the middle of its body over the still sea
 *   pitch  nose up, radians       kappa  how arched (1 / the radius it is bent to; nose and tail down)
 *   roll   over on its side        blow   seconds since its last blow began, or -1
 *   act    'under' | 'roll' | 'fluke' | 'breach' | 'down'      splash  0..1 through a breach's re-entry, or -1
 *   n      which blow of this surfacing (0 ...)                 cycle   which dive it is on
 */
export function whaleAt(w, t, out = {}) {
  const T = t + w.offset;
  const cycle = Math.floor(T / w.period);
  const tau = T - cycle * w.period;
  out.cycle = cycle;
  out.y = WHALE.cruise;
  out.pitch = 0;
  out.kappa = 0;
  out.roll = 0;
  out.blow = -1;
  out.splash = -1;
  out.act = 'under';
  out.n = -1;
  const breach = w.blows >= 3 && hash(w.gs, w.i, 40 + (cycle % 4096)) < WHALE.breachP;
  if (tau < w.up) {
    const last = w.blows - 1;
    const k = Math.min(last, Math.floor(tau / w.gap));
    const u = tau - k * w.gap;
    out.n = k;
    // The blow of an earlier roll still hangs in the air while the animal is under again.
    if (k > 0 && u < WHALE.roll * WHALE.blowAt && !(breach && k - 1 === 1)) out.blow = u + w.gap - WHALE.roll * WHALE.blowAt;
    if (k < last) {
      if (breach && k === 1) breachPose(u, out);
      else if (u < WHALE.roll) rollPose(u / WHALE.roll, out);
      if (!(breach && k === 1) && u >= WHALE.roll * WHALE.blowAt) out.blow = u - WHALE.roll * WHALE.blowAt;
    } else {
      flukePose(u / WHALE.fluke, out);
      const b = u - WHALE.fluke * 0.16;
      if (b >= 0) out.blow = b;
    }
  } else {
    // Down, and coming back up to where it travels between blows in the last seconds of the dive.
    const left = w.period - tau;
    out.act = 'down';
    out.y = lerp(WHALE.cruise, WHALE.deep, smooth(0, 14, left));
    out.pitch = 0.22 * smooth(14, 4, left) * smooth(0, 3, left);
  }
  if (out.blow > WHALE.blowLife) out.blow = -1;
  return out;
}

/** One roll: head up and blow, the back through the surface, the fin, under again. u 0..1. */
function rollPose(u, out) {
  const s = Math.sin(Math.PI * u);
  out.act = 'roll';
  out.y = lerp(WHALE.cruise, WHALE.top, s * s);
  out.pitch = 0.2 * Math.sin(TAU * u) * (u < 0.5 ? 1 : 1.15);
  out.kappa = (1 / 17) * s * s;
}

/** The last one: a blow, the high arch of the tail stock, the flukes lifted clear and slid under. u 0..1. */
function flukePose(u, out) {
  out.act = 'fluke';
  // up to the blow, a little higher than a roll
  const rise = smooth(0, 0.22, u);
  // then nose down and under: the middle goes down its own line, faster as it steepens
  const tip = smooth(0.26, 0.62, u);
  const sink = smooth(0.34, 1, u);
  out.y = lerp(WHALE.cruise, WHALE.top + 0.35, rise) - (0.9 * tip + 12.5 * sink * sink);
  out.pitch = 0.2 * Math.sin(Math.PI * clamp(u / 0.26, 0, 1)) * (1 - tip) - 1.08 * tip;
  // arched hard while the tail stock comes over the top, straight again as the flukes lift
  out.kappa = (1 / 17) * rise * (1 - tip) + (1 / 7.2) * Math.sin(Math.PI * smooth(0.24, 0.7, u)) * (1 - smooth(0.52, 0.74, u) * 0.85);
}

/** A breach: out at a steep angle, two thirds of the animal clear, over onto its side and back in. u in seconds. */
function breachPose(u, out) {
  const d = WHALE.breach;
  if (u >= d + 3) return;
  out.act = 'breach';
  const p = u / d;
  if (p < 1) {
    // up from 7 m down, over the top at 45% of the way through, and back in
    const a = p < 0.45 ? 1 - (1 - p / 0.45) ** 2 : 1 - ((p - 0.45) / 0.55) ** 2;
    out.y = lerp(-7, WHALE.breachTop, a) - (p > 0.45 ? 4.2 * smooth(0.45, 1, p) : 0);
    out.pitch = lerp(1.15, -0.12, smooth(0.3, 0.86, p));
    out.roll = 1.9 * smooth(0.34, 0.8, p);
    out.kappa = -0.02 * Math.sin(Math.PI * p);
    out.splash = p > 0.7 ? (p - 0.7) / 0.3 : -1;
  } else {
    // under again, righting itself
    const q = (u - d) / 3;
    out.y = lerp(-1.6, WHALE.cruise, smooth(0, 1, q)) - 1.4 * Math.sin(Math.PI * q);
    out.roll = 1.9 * (1 - smooth(0, 0.8, q));
    out.pitch = -0.12 * (1 - q);
  }
}

/* ------------------------------------------------------------------ the dolphin */

function dolphinOf(gs, i) {
  return {
    i,
    every: lerp(DOLPHIN.every[0], DOLPHIN.every[1], hash(gs, i, 1)),
    offset: hash(gs, i, 2) * 40,
    side: (hash(gs, i, 3) - 0.5) * 34,
    back: (hash(gs, i, 4) - 0.5) * 44,
    // each wanders a little inside the pod
    wob: 0.05 + 0.08 * hash(gs, i, 5),
    wobP: hash(gs, i, 6) * TAU,
    size: 0.88 + 0.2 * hash(gs, i, 7),
    gs,
  };
}

/**
 * A dolphin at second `t`. `keen` 0..1: riding a bow, they come up oftener and leap more.
 *   y, pitch, kappa as the whale's; act 'under' | 'roll' | 'leap'; splash 0..1 after a leap's re-entry or -1
 */
export function dolphinAt(d, t, out = {}, keen = 0) {
  const every = d.every * (1 - 0.3 * keen);
  const T = t + d.offset;
  const c = Math.floor(T / every);
  const u = T - c * every;
  const leap = hash(d.gs, d.i, 50 + (c % 8192)) < DOLPHIN.leapShare + 0.25 * keen;
  const dur = leap ? DOLPHIN.leap : DOLPHIN.roll;
  out.y = DOLPHIN.cruise;
  out.pitch = 0;
  out.kappa = 0;
  out.roll = 0;
  out.splash = -1;
  out.act = 'under';
  if (u < dur) {
    const p = u / dur;
    const s = Math.sin(Math.PI * p);
    out.act = leap ? 'leap' : 'roll';
    out.y = lerp(DOLPHIN.cruise, leap ? DOLPHIN.leapTop : DOLPHIN.rollTop, leap ? s : s * s);
    out.pitch = (leap ? 0.5 : 0.3) * Math.cos(Math.PI * p) * (leap ? 1 : s);
    out.kappa = (leap ? 1 / 2.6 : 1 / 3.4) * s;
  } else if (leap && u < dur + 0.5) {
    out.splash = (u - dur) / 0.5;
  }
  return out;
}

/** Where one animal of a group is, given the group's middle and heading: { x, z }. */
export function memberAt(a, mid, t, out = {}, tight = 0) {
  const wob = a.wob ? Math.sin(t * a.wob + a.wobP) * 4 : 0;
  // riding a bow, each has its own place: two at the stem, the rest out to either side and a little further aft, so
  // that none swims through another and, from astern, the boat does not hide them all
  const k = a.i >> 1;
  const side = lerp(a.side + wob, (a.i % 2 ? 1 : -1) * (1.7 + 1.9 * k) + wob * 0.1, tight);
  const back = lerp(a.back, 1.4 * k + (a.back / 44) * 1.2, tight);
  const c = Math.cos(mid.psi);
  const s = Math.sin(mid.psi);
  out.x = mid.x - c * back - s * side;
  out.z = mid.z - s * back + c * side;
  return out;
}

/**
 * Should the animals be under because of what is near? `things`: [{ x, z, agl, ship }] — the
 * player's aircraft (agl in metres), ships and the player's boat (ship: true; `clear` for one that
 * needs more room than a boat, the carrier).
 * Dolphins do not hide from the boat they ride (`riding`).
 */
export function mustHide(kind, x, z, things, riding = null) {
  const low = kind === 'whale' ? LIFE.lowWhale : LIFE.lowDolphin;
  const ship = kind === 'whale' ? LIFE.shipClearWhale : LIFE.shipClearDolphin;
  for (const th of things) {
    if (th === riding) continue;
    const d = Math.hypot(th.x - x, th.z - z);
    if (th.ship ? d < (th.clear || ship) : th.agl < low.agl && d < low.range) return true;
  }
  return false;
}

/**
 * The pod and a boat: do they go to its bow? `boat`: { x, z, psi, speed, depth } or null.
 * Returns the place they make for (2 to 9 m ahead of the stem, by the boat's speed), or null.
 */
export function bowPlace(mid, boat, out = {}) {
  if (!boat) return null;
  if (!(boat.speed >= DOLPHIN.bowSpeed[0] && boat.speed <= DOLPHIN.bowSpeed[1])) return null;
  if (!(boat.depth >= LIFE.dolphinDepth * 0.6)) return null;
  if (Math.hypot(boat.x - mid.x, boat.z - mid.z) > DOLPHIN.bowFrom) return null;
  const ahead = (boat.bow || 6) + lerp(DOLPHIN.bowAhead[0], DOLPHIN.bowAhead[1], clamp(boat.speed / DOLPHIN.bowSpeed[1], 0, 1));
  out.x = boat.x + Math.cos(boat.psi) * ahead;
  out.z = boat.z + Math.sin(boat.psi) * ahead;
  out.psi = boat.psi;
  return out;
}

/**
 * How likely a low flight over open sea is to pass a group it could see, per kilometre flown:
 * the sum the density was set by (tests/features/sea-life.mjs holds it to "probably one in ten minutes").
 *   seen  how far to one side an animal at the surface can be made out
 *   share how much of the time it is there to be seen as the aircraft passes
 */
export function sightingsPerKm({ openShare = 1 } = {}) {
  const per = 1 / (LIFE.cell * LIFE.cell); // groups per m^2 at p = 1
  const whaleUp = ((WHALE.blowsMin + WHALE.blowsMax) / 2 - 1) * ((WHALE.gap[0] + WHALE.gap[1]) / 2) + WHALE.fluke;
  const whaleCycle = whaleUp + (WHALE.down[0] + WHALE.down[1]) / 2;
  // a passing aircraft has a group in sight for about a minute: up during any of it counts
  const whaleShare = Math.min(1, (whaleUp + 60) / whaleCycle);
  const whales = LIFE.whaleP * per * 2 * 1300 * whaleShare;
  const dolphins = LIFE.dolphinP * per * 2 * 650 * 1;
  return (whales + dolphins) * 1000 * openShare;
}

export const _test = { rollPose, flukePose, breachPose, HALF_PI };
