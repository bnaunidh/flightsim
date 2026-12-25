/**
 * Geese at dawn and dusk: the sums. When they fly, which way, the line they follow along the
 * coast, the shape of a skein and each bird's place and wingbeat in it, and how a skein gives
 * way to an aeroplane. No three.js, nothing drawn: ./run.js draws what this says.
 * (tests/features/geese.mjs holds these to the birds' real habits.)
 */

export const GEESE = {
  /** They fly while the sun is within this of the horizon (degrees), fading over `sunFade` more. */
  sunWindow: 8,
  sunFade: 2,
  birds: [15, 40],
  /** Height over the sea, metres. */
  alt: [150, 600],
  /** Canada geese on passage: about 60 km/h. */
  speed: 16.5,
  /** Wingbeats a second, and how far each bird's own differs. */
  beat: 3.3,
  beatSpread: 0.04,
  /** Metres between one skein and the next along the line, and how uneven that is. */
  gap: 3400,
  gapJitter: 900,
  /** A skein to one side of the line by up to this (m). */
  lateral: 350,
  /** Half the width of the widest skein, near enough (m). */
  width: 110,
  /** The line: this far off the coast, sampled every `row` metres over `span` either way. */
  offshore: 900,
  row: 600,
  span: 14400,
  scan: 12000,
  scanStep: 200,
  /** Clear of a runway's flight paths: this far beyond each end, this far to each side. */
  runwayAhead: 5000,
  runwayAside: 1000,
  /** Along an arm: metres from bird to bird; half the V's angle, degrees. */
  step: [3.0, 4.4],
  arm: [18, 36],
  /** Birds change place about this often (s), taking `swapTime` to do it. */
  swapEvery: [16, 34],
  swapTime: 5,
  /** Giving way: look this far ahead (s), keep this clear (m), move no faster than this (m/s). */
  lookAhead: 14,
  clear: 300,
  dodge: 22,
  dodgeUp: 9,
  floor: 70,
  /** Seen from this far (m), fading in over the last part. */
  see: 3800,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function hash(a, b = 0, c = 0, d = 0) {
  let h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647 + (d | 0) * 1274126177;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Which way for the time of year (month 0..11, northern year): +1 north in spring, -1 south from July to February. */
export function season(month) {
  return month >= 2 && month <= 5 ? 1 : -1;
}

/** How much of them is about, by the sun's height in degrees: all within the window, none past its fade. */
export function strength(sunElevDeg) {
  return 1 - smooth(GEESE.sunWindow, GEESE.sunWindow + GEESE.sunFade, Math.abs(sunElevDeg));
}

/**
 * Is (x, z) in a runway's flight paths, or within `margin` metres of them? runways: [{ cx, cz, length, headingDeg }];
 * one that does not say which way it lies is an airport's main strip, 09/27 (terrain.js), so 90.
 */
export function inFlightPath(x, z, runways, margin = 0) {
  for (const r of runways || []) {
    const h = ((r.headingDeg ?? 90) * Math.PI) / 180;
    const ax = Math.sin(h);
    const az = -Math.cos(h);
    const dx = x - r.cx;
    const dz = z - r.cz;
    if (Math.abs(dx * ax + dz * az) < r.length / 2 + GEESE.runwayAhead + margin && Math.abs(dx * az - dz * ax) < GEESE.runwayAside + margin) return true;
  }
  return false;
}

/**
 * The line the geese follow: down one side of the land, a little way off the coast, bent out
 * round every runway's flight paths. North to south (z rising); flown either way.
 *   env: { heightAt(x, z), runways }   at: { x, z } the middle of the stretch   side: +1 east, -1 west
 * Returns { x: Float64Array, z: Float64Array, cum: Float64Array, length, side, clear, push }.
 */
export function coastRoute(env, at, side = 1) {
  const n = Math.round((2 * GEESE.span) / GEESE.row) + 1;
  const z = new Float64Array(n);
  const raw = new Float64Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    z[i] = at.z - GEESE.span + i * GEESE.row;
    raw[i] = NaN;
    for (let d = GEESE.scan; d >= -GEESE.scan; d -= GEESE.scanStep) {
      const x = at.x + side * d;
      if (env.heightAt(x, z[i]) > 0.5) {
        raw[i] = x + side * GEESE.offshore;
        any = true;
        break;
      }
    }
  }
  // no land in a row: carry the coast on from the nearest row that has some
  if (!any) raw.fill(at.x + side * 3000);
  else {
    let last = NaN;
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(raw[i])) raw[i] = last;
      else last = raw[i];
    }
    last = NaN;
    for (let i = n - 1; i >= 0; i--) {
      if (Number.isNaN(raw[i])) raw[i] = last;
      else last = raw[i];
    }
  }
  const push = new Float64Array(n);
  const x = new Float64Array(n);
  const tmp = new Float64Array(n);
  const settle = () => {
    for (let i = 0; i < n; i++) x[i] = raw[i] + side * push[i];
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        let s = 0;
        let w = 0;
        for (let k = -2; k <= 2; k++) {
          const j = clamp(i + k, 0, n - 1);
          s += x[j];
          w++;
        }
        tmp[i] = s / w;
      }
      x.set(tmp);
    }
  };
  let clear = false;
  let most = 0;
  const hit = new Uint8Array(n);
  for (let it = 0; it < 120 && !clear; it++) {
    settle();
    clear = true;
    hit.fill(0);
    for (let i = 0; i < n - 1; i++) {
      for (let f = 0; f < 1; f += 0.2) {
        // (clear for every bird: a skein flies up to `lateral` to one side of the line, and its arms are wide)
        if (inFlightPath(lerp(x[i], x[i + 1], f), lerp(z[i], z[i + 1], f), env.runways, GEESE.lateral + GEESE.width)) {
          clear = false;
          for (let k = -3; k <= 4; k++) hit[clamp(i + k, 0, n - 1)] = 1;
          break;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      if (!hit[i]) continue;
      push[i] += 250;
      most = Math.max(most, push[i]);
    }
  }
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  return { x, z, cum, n, length: cum[n - 1], side, clear, push: most };
}

/** Where the line is `s` metres from its north end: writes { x, z, fx, fz } (fx, fz: the way south along it). */
export function routeAt(route, s, out = {}) {
  const { x, z, cum, n } = route;
  s = clamp(s, 0, route.length);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const f = (s - cum[lo]) / seg;
  out.x = lerp(x[lo], x[hi], f);
  out.z = lerp(z[lo], z[hi], f);
  // the heading eased across the joins, so a skein does not kink at each row
  const a = Math.max(0, lo - 1);
  const b = Math.min(n - 1, hi + 1);
  const dx0 = x[hi] - x[a];
  const dz0 = z[hi] - z[a];
  const dx1 = x[b] - x[lo];
  const dz1 = z[b] - z[lo];
  let fx = lerp(dx0 / Math.hypot(dx0, dz0), dx1 / Math.hypot(dx1, dz1), f);
  let fz = lerp(dz0 / Math.hypot(dx0, dz0), dz1 / Math.hypot(dx1, dz1), f);
  const l = Math.hypot(fx, fz) || 1;
  out.fx = fx / l;
  out.fz = fz / l;
  return out;
}

/** How many skeins are strung along a line of this length. */
export function skeinCount(route) {
  return Math.max(1, Math.floor(route.length / GEESE.gap));
}

/**
 * Where skein `k` is along the line at time `t` (s): writes { s, lap, edge }. `s` is measured
 * from the end they come in at; `lap` counts its passes (each a new skein); `edge` is 0 at the
 * line's ends rising to 1 inside (they come and go out of sight, never in it).
 */
export function skeinAlong(route, seed, k, t, out = {}) {
  const K = skeinCount(route);
  const L = K * GEESE.gap;
  const u = k * GEESE.gap + (hash(seed, k, 77) - 0.5) * 2 * GEESE.gapJitter + GEESE.speed * t + L;
  out.lap = Math.floor(u / L);
  out.s = ((u % L) / L) * route.length;
  out.edge = smooth(0, 700, Math.min(out.s, route.length - out.s));
  return out;
}

const MAXN = GEESE.birds[1];

/** An empty skein, to be filled by makeSkein (so that nothing is made while they fly). */
export function newSkein() {
  return {
    key: '',
    n: 0,
    alt: 0,
    lateral: 0,
    longSide: 1,
    nLong: 0,
    slot: new Float32Array(MAXN * 3), // back, side, up
    perm: new Uint8Array(MAXN), // bird -> slot
    hz: new Float32Array(MAXN),
    ph: new Float32Array(MAXN),
    wob: new Float32Array(MAXN * 3),
    swapA: -1,
    swapB: -1,
    swapT0: 0,
    nextSwap: 0,
    swaps: 0,
    off: { x: 0, y: 0, z: 0 },
    calm: 0,
    shape: 'V',
  };
}

/** Fill `sk` with skein (seed, k, lap): its size, height, shape, and every bird's wingbeat. */
export function makeSkein(sk, seed, k, lap, t = 0) {
  const r = (i) => hash(seed, k * 131 + lap * 7919, i, 5);
  const n = GEESE.birds[0] + Math.floor(r(1) * (GEESE.birds[1] - GEESE.birds[0] + 1));
  sk.key = `${k}:${lap}`;
  sk.n = n;
  sk.alt = lerp(GEESE.alt[0], GEESE.alt[1], r(2));
  sk.lateral = (r(3) - 0.5) * 2 * GEESE.lateral;
  sk.longSide = r(4) < 0.5 ? -1 : 1;
  // unequal arms: from a fair V to a J (one short arm) to a single line
  const kind = r(5);
  const share = kind < 0.22 ? lerp(0.86, 1, r(6)) : lerp(0.52, 0.8, r(6));
  const nLong = Math.max(1, Math.min(n - 1, Math.round((n - 1) * share)));
  sk.nLong = nLong;
  sk.shape = n - 1 - nLong === 0 ? 'line' : n - 1 - nLong <= Math.max(3, 0.2 * nLong) ? 'J' : 'V';
  const armL = (lerp(GEESE.arm[0], GEESE.arm[1], r(7)) * Math.PI) / 180;
  const armS = (lerp(GEESE.arm[0], GEESE.arm[1], r(8)) * Math.PI) / 180;
  const bowL = (r(9) - 0.5) * 0.002;
  const bowS = (r(10) - 0.5) * 0.002;
  const step = lerp(GEESE.step[0], GEESE.step[1], r(11));
  sk.slot[0] = sk.slot[1] = sk.slot[2] = 0;
  for (let arm = 0; arm < 2; arm++) {
    const count = arm === 0 ? nLong : n - 1 - nLong;
    const base = arm === 0 ? 1 : 1 + nLong;
    const ang = arm === 0 ? armL : armS;
    const bow = arm === 0 ? bowL : bowS;
    const sgn = arm === 0 ? sk.longSide : -sk.longSide;
    let d = 0;
    for (let j = 0; j < count; j++) {
      const i = base + j;
      d += step * (0.82 + 0.36 * r(20 + i));
      const a = ang + bow * d;
      sk.slot[i * 3] = d * Math.cos(a);
      sk.slot[i * 3 + 1] = sgn * d * Math.sin(a) + (r(60 + i) - 0.5) * 0.7;
      sk.slot[i * 3 + 2] = (r(100 + i) - 0.5) * 0.9 + d * 0.012;
    }
  }
  let ph = r(12);
  for (let i = 0; i < n; i++) {
    sk.perm[i] = i;
    sk.hz[i] = GEESE.beat * (1 + (r(140 + i) - 0.5) * 2 * GEESE.beatSpread);
    // near its neighbour's beat, not on it
    ph += 0.1 + 0.22 * r(180 + i);
    sk.ph[i] = ph % 1;
    sk.wob[i * 3] = r(220 + i) * 6.283;
    sk.wob[i * 3 + 1] = r(260 + i) * 6.283;
    sk.wob[i * 3 + 2] = r(300 + i) * 6.283;
  }
  sk.swapA = sk.swapB = -1;
  sk.swaps = 0;
  sk.nextSwap = t + lerp(GEESE.swapEvery[0], GEESE.swapEvery[1], r(13)) * 0.5;
  sk.off.x = sk.off.y = sk.off.z = 0;
  sk.calm = 0;
  sk._seed = seed;
  sk._k = k;
  sk._lap = lap;
  return sk;
}

/** Move the skein's own clock on to `t`: finish a change of place, start the next. */
export function advance(sk, t) {
  if (sk.swapA >= 0 && t >= sk.swapT0 + GEESE.swapTime) {
    const a = sk.swapA;
    const b = sk.swapB;
    const pa = sk.perm[a];
    sk.perm[a] = sk.perm[b];
    sk.perm[b] = pa;
    sk.swapA = sk.swapB = -1;
    sk.swaps++;
  }
  if (sk.swapA < 0 && t >= sk.nextSwap) {
    const r = (i) => hash(sk._seed, sk._k * 131 + sk._lap * 7919, i, 900 + sk.swaps);
    // which two: the leader with the bird behind it (a tired leader drops back), or two neighbours in an arm
    let s0;
    let s1;
    const nShort = sk.n - 1 - sk.nLong;
    if (r(1) < 0.35) {
      s0 = 0;
      s1 = nShort > 0 && r(2) < 0.4 ? 1 + sk.nLong : 1;
    } else if (nShort > 1 && r(2) < nShort / (sk.n - 1)) {
      s0 = 1 + sk.nLong + Math.floor(r(3) * (nShort - 1));
      s1 = s0 + 1;
    } else if (sk.nLong > 1) {
      s0 = 1 + Math.floor(r(3) * (sk.nLong - 1));
      s1 = s0 + 1;
    } else {
      s0 = 0;
      s1 = 1;
    }
    let a = -1;
    let b = -1;
    for (let i = 0; i < sk.n; i++) {
      if (sk.perm[i] === s0) a = i;
      else if (sk.perm[i] === s1) b = i;
    }
    sk.swapA = a;
    sk.swapB = b;
    sk.swapT0 = t;
    sk.nextSwap = t + GEESE.swapTime + lerp(GEESE.swapEvery[0], GEESE.swapEvery[1], r(4));
  }
}

/** Bird `i` at time `t`: writes { back, side, up, beat } (metres behind, to the right of and above the leader's place; beat 0..1). */
export function birdAt(sk, i, t, out = {}) {
  let s = sk.perm[i] * 3;
  let back = sk.slot[s];
  let side = sk.slot[s + 1];
  let up = sk.slot[s + 2];
  if (i === sk.swapA || i === sk.swapB) {
    const o = sk.perm[i === sk.swapA ? sk.swapB : sk.swapA] * 3;
    const f = smooth(0, 1, (t - sk.swapT0) / GEESE.swapTime);
    back = lerp(back, sk.slot[o], f);
    side = lerp(side, sk.slot[o + 1], f);
    up = lerp(up, sk.slot[o + 2], f);
    // they pass beside each other, not through
    const bulge = Math.sin(Math.PI * f) * 1.3 * (i === sk.swapA ? 1 : -1);
    side += bulge;
    up += bulge * 0.4;
  }
  const w = i * 3;
  out.back = back + 0.45 * Math.sin(t * 0.31 + sk.wob[w]);
  out.side = side + 0.35 * Math.sin(t * 0.23 + sk.wob[w + 1]);
  out.up = up + 0.3 * Math.sin(t * 0.41 + sk.wob[w + 2]) + 0.5 * Math.sin(t * 0.5 - back * 0.07);
  const b = sk.ph[i] + sk.hz[i] * t;
  out.beat = b - Math.floor(b);
  return out;
}

/**
 * Giving way. `c`: the skein's place { x, y, z } and its velocity (vx, vz); `ac`: the aeroplane
 * { x, y, z, vx, vy, vz }; `floor`: the lowest they may go (m). Moves sk.off (m) by at most a
 * bird's pace for `dt`. Returns the distance they expect it to pass at (m), Infinity if not near.
 */
export function giveWay(sk, c, ac, dt, floor = GEESE.floor) {
  const o = sk.off;
  let miss = Infinity;
  let tx = 0;
  let ty = 0;
  let tz = 0;
  let alarm = false;
  if (ac) {
    const px = ac.x - (c.x + o.x);
    const py = ac.y - (c.y + o.y);
    const pz = ac.z - (c.z + o.z);
    const vx = ac.vx - c.vx;
    const vy = ac.vy;
    const vz = ac.vz - c.vz;
    const vv = vx * vx + vy * vy + vz * vz;
    const tca = vv > 1 ? clamp(-(px * vx + py * vy + pz * vz) / vv, 0, GEESE.lookAhead) : 0;
    const mx = px + vx * tca;
    const my = py + vy * tca;
    const mz = pz + vz * tca;
    miss = Math.hypot(mx, my, mz);
    const here = Math.hypot(px, py, pz);
    if (miss < GEESE.clear && here < GEESE.lookAhead * Math.sqrt(vv) + GEESE.clear) {
      alarm = true;
      // away from where it will pass; if it is coming dead on, down and to one side
      let ax = -mx;
      let ay = -my;
      let az = -mz;
      let l = Math.hypot(ax, ay, az);
      if (l < 20) {
        const sp = Math.hypot(vx, vz) || 1;
        ax = (-vz / sp) * 0.8;
        az = (vx / sp) * 0.8;
        ay = -0.6;
        l = 1;
      }
      const need = GEESE.clear - miss + 40;
      tx = (ax / l) * need;
      ty = (ay / l) * need;
      tz = (az / l) * need;
    }
  }
  if (alarm) sk.calm = 12;
  else sk.calm = Math.max(0, sk.calm - dt);
  if (alarm) {
    const hx = tx;
    const hz = tz;
    const hl = Math.hypot(hx, hz);
    const hs = Math.min(hl, GEESE.dodge * dt);
    if (hl > 1e-6) {
      o.x += (hx / hl) * hs;
      o.z += (hz / hl) * hs;
    }
    o.y += clamp(ty, -GEESE.dodgeUp * dt, GEESE.dodgeUp * dt);
  } else if (sk.calm <= 0) {
    // back to their line, unhurried
    const l = Math.hypot(o.x, o.y, o.z);
    if (l > 1e-3) {
      const s = Math.min(l, 4 * dt) / l;
      o.x -= o.x * s;
      o.y -= o.y * s;
      o.z -= o.z * s;
    }
  }
  if (c.y + o.y < floor) o.y = floor - c.y;
  return miss;
}

export const _test = { smooth, lerp, clamp, MAXN };
