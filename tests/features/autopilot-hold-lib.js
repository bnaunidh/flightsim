/**
 * The autopilot's hold, measured (the owner, 2026-12-22: "we really need to
 * fix autopilot" — "wobbles / can't hold": it porpoises, drifts off the
 * heading or the height, overshoots when it levels off).
 *
 * This file is the measuring: the flights and the numbers taken from them. It
 * knows nothing about node or the page — a `flight` is anything with
 *
 *   ac, ap            the aeroplane and its Autopilot
 *   frame(dt)         one frame of the game: the autopilot, then the physics
 *   engage(on)        the P key
 *
 * so the same flights run against the flight model alone
 * (autopilot-hold.mjs, every type) and in the real page through the game's
 * own loop (autopilot-hold.browser.js).
 */

const FT = 3.28084;
const KTS = 1.94384;
const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
export const hdgDiff = (a, b) => wrap180(a - b);

/** Frame times for a rate: {hz} steady, {hz, to} anywhere between the two each frame (an iPad under load), {hz, hitch} every fifth frame doubled. */
export function frameClock(rate, seed = 11) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let f = 0;
  return () => {
    f++;
    if (rate.to) return 1 / (rate.hz + rnd() * (rate.to - rate.hz));
    return (rate.hitch && f % 5 === 4 ? 2 : 1) / rate.hz;
  };
}
export const rateName = (r) => (r.to ? `${r.hz}-${r.to} fps` : `${r.hz} fps${r.hitch ? ' hitching' : ''}`);

/** A recorder: every frame's height, vertical speed, pitch, bank, heading, g and speed. */
export function recorder(flight) {
  const rec = { t: [], alt: [], vs: [], pitch: [], bank: [], hdg: [], g: [], ias: [], minAgl: Infinity, crashed: false, clock: 0 };
  rec.run = (secs, dtOf, each) => {
    const end = rec.clock + secs;
    while (rec.clock < end && !flight.ac.crashed) {
      const dt = dtOf();
      flight.frame(dt);
      rec.clock += dt;
      const r = flight.ac.readouts();
      rec.t.push(rec.clock);
      rec.alt.push(r.altFt);
      rec.vs.push(r.vsFpm);
      rec.pitch.push(r.pitch);
      rec.bank.push(r.bank);
      rec.hdg.push(r.heading);
      rec.g.push(r.gLoad);
      rec.ias.push(r.iasKts);
      if (r.aglFt < rec.minAgl) rec.minAgl = r.aglFt;
      if (each && each(rec.clock, r) === true) break;
    }
    if (flight.ac.crashed) rec.crashed = true;
    return rec.clock;
  };
  return rec;
}

const idx = (rec, t0, t1) => {
  let a = 0;
  while (a < rec.t.length && rec.t[a] < t0) a++;
  let b = a;
  while (b < rec.t.length && rec.t[b] <= t1) b++;
  return [a, b];
};
/** Peak-to-peak, mean, min and max of one signal between two times. */
export function span(rec, key, t0, t1) {
  const [a, b] = idx(rec, t0, t1);
  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  for (let i = a; i < b; i++) {
    const v = rec[key][i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    sum += v;
  }
  if (b <= a) return { p2p: NaN, mean: NaN, lo: NaN, hi: NaN, n: 0 };
  return { p2p: hi - lo, mean: sum / (b - a), lo, hi, n: b - a };
}
/** The heading's wander between two times, about a reference heading: peak-to-peak and the worst error (degrees). */
export function hdgSpan(rec, ref, t0, t1) {
  const [a, b] = idx(rec, t0, t1);
  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  for (let i = a; i < b; i++) {
    const v = hdgDiff(rec.hdg[i], ref);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    sum += v;
  }
  if (b <= a) return { p2p: NaN, err: NaN, mean: NaN };
  return { p2p: hi - lo, err: Math.max(Math.abs(lo), Math.abs(hi)), mean: sum / (b - a), lo, hi };
}
/**
 * The oscillation in a signal between two times: its period (s, from the
 * crossings of its own mean; 0 when it does not cross twice) and how it
 * decays — the peak-to-peak of the first and the last third.
 */
export function wave(rec, key, t0, t1) {
  const [a, b] = idx(rec, t0, t1);
  if (b - a < 8) return { period: 0, first: NaN, last: NaN };
  let mean = 0;
  for (let i = a; i < b; i++) mean += rec[key][i];
  mean /= b - a;
  const cross = [];
  for (let i = a + 1; i < b; i++) {
    const p = rec[key][i - 1] - mean;
    const q = rec[key][i] - mean;
    if (p <= 0 && q > 0) cross.push(rec.t[i]);
  }
  const period = cross.length >= 2 ? (cross[cross.length - 1] - cross[0]) / (cross.length - 1) : 0;
  const third = (t1 - t0) / 3;
  return { period, first: span(rec, key, t0, t0 + third).p2p, last: span(rec, key, t1 - third, t1).p2p, cycles: cross.length };
}
/** When a signal last left +/-band of `target` before `t1` (the settling time, as a clock time). */
export function settledAt(rec, key, target, band, t0, t1, diff = (v, tg) => v - tg) {
  const [a, b] = idx(rec, t0, t1);
  let last = rec.t[a] ?? t0;
  for (let i = a; i < b; i++) if (Math.abs(diff(rec[key][i], target)) > band) last = rec.t[i];
  return last;
}

/** The swings left in a level-off: how many times the height goes more than `band` ft past the target on a new side, from `t0` on. */
export function swingsPast(rec, target, band, t0) {
  const [a, b] = idx(rec, t0, Infinity);
  let side = 0;
  let n = 0;
  for (let i = a; i < b; i++) {
    const d = rec.alt[i] - target;
    if (Math.abs(d) > band && Math.sign(d) !== side) {
      side = Math.sign(d);
      n++;
    }
  }
  return n;
}

/* ------------------------------------------------------------------ flights -- */

const HOLD_S = 40;
const SETTLE_S = 25;

/**
 * CRUISE: engaged level, a hold; the heading bug round 90 degrees; up 1,000 ft
 * and level; down 1,000 ft and level. One flight, every number.
 *
 * opts: { rate, kts, altFt (set after engaging, for a height over the dial's 12,000), quick }
 */
export function flyCruise(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  const out = { crashed: false, dropped: false };
  ap.setMode('hold');
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  if (opts.altFt) ap.targetAltFt = opts.altFt;
  const alt0 = ap.targetAltFt;
  const hdg0 = ap.holdHeadingDeg;
  const still = () => ap.engaged && !ac.crashed;

  /* 1. the hold */
  let t0 = rec.clock;
  rec.run(SETTLE_S + HOLD_S, dtOf, () => !still());
  let a = t0 + SETTLE_S;
  let b = rec.clock;
  const h = span(rec, 'alt', a, b);
  const w = wave(rec, 'alt', a, b);
  out.hold = {
    altP2P: h.p2p,
    altErr: Math.max(Math.abs(h.lo - alt0), Math.abs(h.hi - alt0)),
    altMean: h.mean - alt0,
    vsP2P: span(rec, 'vs', a, b).p2p,
    pitchP2P: span(rec, 'pitch', a, b).p2p,
    bankP2P: span(rec, 'bank', a, b).p2p,
    hdgP2P: hdgSpan(rec, hdg0, a, b).p2p,
    hdgErr: hdgSpan(rec, hdg0, a, b).err,
    gLo: span(rec, 'g', a, b).lo,
    gHi: span(rec, 'g', a, b).hi,
    period: w.period,
    pitchPeriod: wave(rec, 'pitch', a, b).period,
    first: w.first,
    last: w.last,
    ias: span(rec, 'ias', a, b).mean,
    capture: span(rec, 'alt', t0, a).p2p,
  };
  if (!still()) return done(out, rec, flight);
  if (opts.holdOnly) return done(out, rec, flight);

  /* 2. the heading bug, 90 degrees right */
  const hdg1 = (Math.round(hdg0) + 90) % 360;
  ap.setSelectedHeading(hdg1);
  t0 = rec.clock;
  let reached = null;
  // A 25 degree bank turns 90 degrees in (true speed / 2.9) seconds: Mach 1.3 high up takes over two minutes.
  rec.run(Math.max(150, (ac.airspeed || 60) / 2.9 + 110), dtOf, (t, r) => {
    if (!still()) return true;
    if (reached == null && Math.abs(hdgDiff(r.heading, hdg1)) < 1) reached = t;
    return reached != null && t > reached + 30;
  });
  {
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    let bankMax = 0;
    for (let i = i0; i < i1; i++) {
      over = Math.max(over, hdgDiff(rec.hdg[i], hdg1));
      bankMax = Math.max(bankMax, Math.abs(rec.bank[i]));
    }
    const tail = hdgSpan(rec, hdg1, rec.clock - 12, rec.clock);
    const at = span(rec, 'alt', t0, rec.clock);
    out.turn = {
      reached: reached != null,
      secs: reached != null ? reached - t0 : NaN,
      over,
      bankMax,
      altDev: Math.max(Math.abs(at.lo - alt0), Math.abs(at.hi - alt0)),
      tailErr: tail.err,
      tailP2P: tail.p2p,
      gLo: span(rec, 'g', t0, rec.clock).lo,
      gHi: span(rec, 'g', t0, rec.clock).hi,
    };
  }
  if (!still()) return done(out, rec, flight);

  /* 3. up 1,000 ft, 4. down 1,000 ft */
  for (const [name, delta] of [['climb', 1000], ['descend', -1000]]) {
    const from = name === 'climb' ? alt0 : alt0 + 1000;
    const to = from + delta;
    ap.setMode('level');
    // The dial stops at 12,000 ft: above it the test moves the target itself, as the game's own high flights do.
    ap.setSelectedAlt(to);
    if (Math.abs(ap.selectedAltFt - to) > 1) {
      ap.selectedAltFt = to;
      ap.targetAltFt = to;
    }
    t0 = rec.clock;
    let near = null;
    rec.run(240, dtOf, (t, r) => {
      if (!still()) return true;
      if (near == null && Math.abs(r.altFt - to) < 100) near = t;
      return near != null && t > near + 45;
    });
    const sign = Math.sign(delta);
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    for (let i = i0; i < i1; i++) over = Math.max(over, (rec.alt[i] - to) * sign);
    const ta = near != null ? near + 25 : rec.clock - 10;
    const tail = span(rec, 'alt', ta, rec.clock);
    const wv = wave(rec, 'alt', near != null ? near : t0, rec.clock);
    out[name] = {
      reached: near != null,
      secs: near != null ? near - t0 : NaN,
      over,
      tailP2P: tail.p2p,
      tailErr: Math.max(Math.abs(tail.lo - to), Math.abs(tail.hi - to)),
      period: wv.period,
      // The approach to the height is the first side; every one after it is a swing.
      swings: near != null ? Math.max(0, swingsPast(rec, to, 10, near) - 1) : NaN,
      levelOff: !!ap.levelOff,
      gLo: span(rec, 'g', t0, rec.clock).lo,
      gHi: span(rec, 'g', t0, rec.clock).hi,
      hdgErr: hdgSpan(rec, hdg1, t0, rec.clock).err,
    };
    if (!still()) return done(out, rec, flight);
  }
  return done(out, rec, flight);
}

function done(out, rec, flight) {
  out.crashed = !!flight.ac.crashed;
  out.dropped = !flight.ap.engaged && !flight.ac.crashed;
  out.minAgl = rec.minAgl;
  out.secs = rec.clock;
  out.rec = rec;
  return out;
}

/**
 * ENGAGED IN A CLIMB, A DESCENT AND A BANK: flown there on the autopilot
 * itself, switched off, and P pressed again in the middle of it.
 */
export function flyEngage(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  const out = {};
  ap.setMode('hold');
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  if (opts.altFt) ap.targetAltFt = opts.altFt;
  const base = ap.targetAltFt;
  rec.run(20, dtOf);
  for (const [name, delta] of [['climb', 1500], ['descent', -1500]]) {
    if (!ap.engaged || ac.crashed) break;
    ap.setMode('level');
    ap.setSelectedVs(1500);
    ap.selectedAltFt = ap.targetAltFt = ac.readouts().altFt + delta * 2;
    rec.run(22, dtOf);
    const vsAt = ac.readouts().vsFpm;
    flight.engage(false);
    ap.setMode('hold');
    flight.engage(true);
    if (opts.kts) ap.setSelectedSpeed(opts.kts);
    const tgt = ap.targetAltFt;
    const at = ac.readouts().altFt;
    if (opts.altFt && Math.abs(tgt - at) > 500) ap.targetAltFt = Math.round(at / 50) * 50; // over the dial's top: hold it here
    const want = ap.targetAltFt;
    const t0 = rec.clock;
    rec.run(80, dtOf, () => !ap.engaged);
    const sign = Math.sign(delta);
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    for (let i = i0; i < i1; i++) over = Math.max(over, (rec.alt[i] - want) * sign);
    const tail = span(rec, 'alt', rec.clock - 25, rec.clock);
    out[name] = {
      vsAt,
      over,
      settle: settledAt(rec, 'alt', want, 30, t0, rec.clock) - t0,
      tailP2P: tail.p2p,
      tailErr: Math.max(Math.abs(tail.lo - want), Math.abs(tail.hi - want)),
      gLo: span(rec, 'g', t0, rec.clock).lo,
      gHi: span(rec, 'g', t0, rec.clock).hi,
    };
    void base;
  }
  /* the bank */
  if (ap.engaged && !ac.crashed) {
    ap.setMode('hold');
    const h0 = ac.readouts().heading;
    ap.setSelectedHeading(h0 + 150);
    let banked = false;
    rec.run(40, dtOf, (t, r) => {
      if (Math.abs(r.bank) > 22) banked = true;
      return banked;
    });
    rec.run(3, dtOf);
    const bankAt = ac.readouts().bank;
    flight.engage(false);
    flight.engage(true);
    if (opts.kts) ap.setSelectedSpeed(opts.kts);
    const at = ac.readouts().altFt;
    if (opts.altFt && Math.abs(ap.targetAltFt - at) > 500) ap.targetAltFt = Math.round(at / 50) * 50;
    const want = ap.holdHeadingDeg;
    const wantAlt = ap.targetAltFt;
    const t0 = rec.clock;
    rec.run(60, dtOf, () => !ap.engaged);
    const whole = hdgSpan(rec, want, t0, rec.clock);
    const tail = hdgSpan(rec, want, rec.clock - 20, rec.clock);
    const [i0, i1] = idx(rec, t0, rec.clock);
    // The far side: how far it swings back past the heading it captured, after first returning to it.
    let back = 0;
    let crossed = false;
    const s0 = Math.sign(hdgDiff(rec.hdg[Math.min(i1 - 1, i0 + 30)] ?? want, want)) || 1;
    for (let i = i0; i < i1; i++) {
      const d = hdgDiff(rec.hdg[i], want) * s0;
      if (d < 0) crossed = true;
      if (crossed) back = Math.max(back, -d);
    }
    const al = span(rec, 'alt', t0, rec.clock);
    out.bank = {
      bankAt,
      swing: whole.err,
      back,
      settle: settledAt(rec, 'hdg', want, 1, t0, rec.clock, hdgDiff) - t0,
      tailErr: tail.err,
      tailP2P: tail.p2p,
      altDev: Math.max(Math.abs(al.lo - wantAlt), Math.abs(al.hi - wantAlt)),
    };
  }
  return done(out, rec, flight);
}

/**
 * THE DIALS MOVED MID-FLIGHT: half-way up a 2,000 ft climb the height is
 * dialled back to 500 ft above where it is; half-way round a turn the
 * heading bug is brought back 40 degrees behind the nose.
 */
export function flyDials(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  const out = {};
  ap.setMode('hold');
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  if (opts.altFt) ap.targetAltFt = opts.altFt;
  const alt0 = ap.targetAltFt;
  rec.run(20, dtOf);
  ap.setMode('level');
  ap.selectedAltFt = ap.targetAltFt = alt0 + 2000;
  ap.levelOff = false;
  rec.run(120, dtOf, (t, r) => r.altFt > alt0 + 800 || !ap.engaged);
  const to = Math.round((ac.readouts().altFt + 300) / 50) * 50;
  ap.selectedAltFt = ap.targetAltFt = to;
  ap.levelOff = false;
  let t0 = rec.clock;
  rec.run(70, dtOf, () => !ap.engaged);
  {
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    for (let i = i0; i < i1; i++) over = Math.max(over, rec.alt[i] - to);
    const tail = span(rec, 'alt', rec.clock - 25, rec.clock);
    out.alt = { over, tailP2P: tail.p2p, tailErr: Math.max(Math.abs(tail.lo - to), Math.abs(tail.hi - to)), settle: settledAt(rec, 'alt', to, 30, t0, rec.clock) - t0 };
  }
  if (ap.engaged && !ac.crashed) {
    const h0 = ac.readouts().heading;
    ap.setSelectedHeading(h0 + 120);
    rec.run(60, dtOf, (t, r) => Math.abs(hdgDiff(r.heading, h0)) > 45 || !ap.engaged);
    const want = (Math.round(ac.readouts().heading) - 40 + 360) % 360;
    ap.setSelectedHeading(want);
    t0 = rec.clock;
    rec.run(80, dtOf, () => !ap.engaged);
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    let bankMax = 0;
    for (let i = i0; i < i1; i++) {
      over = Math.max(over, -hdgDiff(rec.hdg[i], want));
      bankMax = Math.max(bankMax, Math.abs(rec.bank[i]));
    }
    const tail = hdgSpan(rec, want, rec.clock - 20, rec.clock);
    out.hdg = { over, bankMax, tailErr: tail.err, tailP2P: tail.p2p, settle: settledAt(rec, 'hdg', want, 1, t0, rec.clock, hdgDiff) - t0 };
  }
  return done(out, rec, flight);
}

/**
 * NAV / DIRECT TO, RETURN TO THE FIELD, LINE UP WITH THE RUNWAY: the three
 * that steer for a place. `setup` puts the aeroplane where the leg starts.
 */
export function flyNav(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  ap.setMode('hold');
  const pt = opts.point;
  ap.nav = { steer: () => pt, label: () => 'TEST', onHeadingSelected() {} };
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  const alt0 = ap.targetAltFt;
  let closest = Infinity;
  let onLeg = null;
  rec.run(opts.secs || 150, dtOf, (t, r) => {
    const dx = pt.x - ac.pos.x;
    const dz = pt.z - ac.pos.z;
    const d = Math.hypot(dx, dz);
    closest = Math.min(closest, d);
    const brg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    if (onLeg == null && Math.abs(hdgDiff(r.heading, brg)) < 1.5) onLeg = t;
    return !ap.engaged || d < 600 || (t > 40 && d > closest + 800);
  });
  ap.nav = null;
  // On the leg: from five seconds after the nose first came on to the point, to the end.
  const a = onLeg != null ? onLeg + 5 : rec.clock * 0.6;
  const al = span(rec, 'alt', a, rec.clock);
  const bk = span(rec, 'bank', a, rec.clock);
  const out = {
    nav: {
      onLeg: onLeg != null,
      closest,
      altP2P: al.p2p,
      altErr: Math.max(Math.abs(al.lo - alt0), Math.abs(al.hi - alt0)),
      bankP2P: bk.p2p,
      terrain: !!ap.terrainClimb,
      gLo: span(rec, 'g', a, rec.clock).lo,
      gHi: span(rec, 'g', a, rec.clock).hi,
    },
  };
  return done(out, rec, flight);
}

export function flyField(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  ap.setMode('field');
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  const F = opts.field;
  let closest = Infinity;
  let tOver = null;
  rec.run(opts.secs || 400, dtOf, (t) => {
    const d = Math.hypot(F.x - ac.pos.x, F.z - ac.pos.z);
    closest = Math.min(closest, d);
    if (tOver == null && d < 1500) tOver = t;
    return !ap.engaged || (tOver != null && t > tOver + 90);
  });
  const want = ap.targetAltFt;
  // The hold overhead: the last 60 s.
  const a = Math.max(0, rec.clock - 60);
  const al = span(rec, 'alt', a, rec.clock);
  const all = span(rec, 'alt', 0, rec.clock);
  const out = {
    field: {
      got: tOver != null,
      closest,
      altP2P: al.p2p,
      altErr: Math.max(Math.abs(al.lo - want), Math.abs(al.hi - want)),
      under: want - all.lo,
      gLo: span(rec, 'g', 0, rec.clock).lo,
      gHi: span(rec, 'g', 0, rec.clock).hi,
      bankMax: Math.max(Math.abs(span(rec, 'bank', 0, rec.clock).lo), Math.abs(span(rec, 'bank', 0, rec.clock).hi)),
    },
  };
  return done(out, rec, flight);
}

export function flyApproach(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  ap.setMode('approach');
  flight.engage(true);
  if (opts.kts) ap.setSelectedSpeed(opts.kts);
  const R = opts.runway; // { thrX, z, elev }
  const slope = Math.tan((3 * Math.PI) / 180);
  let gpLo = Infinity;
  let gpHi = -Infinity;
  let offMax = 0;
  let onSlopeT = null;
  let why = null;
  const devs = [];
  rec.run(opts.secs || 500, dtOf, (t) => {
    if (ap.handedBack) {
      why = ap.handedBack;
      return true;
    }
    if (!ap.engaged) return true;
    const outM = R.thrX - ac.pos.x;
    const off = Math.abs(ac.pos.z - R.z);
    const onSlope = outM > 400 && outM * slope < 440 && off < 150;
    if (onSlope) {
      if (onSlopeT == null) onSlopeT = t;
      // Judged once it has had ten seconds on the slope.
      if (t > onSlopeT + 10) {
        const dev = (ac.pos.y - (R.elev + outM * slope)) * FT;
        gpLo = Math.min(gpLo, dev);
        gpHi = Math.max(gpHi, dev);
        offMax = Math.max(offMax, off);
        devs.push(dev);
      }
    }
    return false;
  });
  if (!why && ap.handedBack) why = ap.handedBack;
  const out = {
    approach: {
      why,
      established: !!why && /landing is yours/.test(why) && !/high/.test(why),
      gpP2P: gpHi - gpLo,
      gpLo,
      gpHi,
      offMax,
      secs: rec.clock,
      endOff: Math.abs(ac.pos.z - R.z),
      endAgl: ac.readouts().aglFt,
      gLo: span(rec, 'g', 0, rec.clock).lo,
      gHi: span(rec, 'g', 0, rec.clock).hi,
    },
  };
  return done(out, rec, flight);
}

/** A helicopter: the hover it was engaged in, then sent off at its 80 kt, a height change, a heading change. */
export function flyHeli(flight, opts) {
  const { ac, ap } = flight;
  const dtOf = frameClock(opts.rate);
  const rec = recorder(flight);
  const out = {};
  ap.setMode('hold');
  flight.engage(true);
  const alt0 = ap.targetAltFt;
  const hdg0 = ap.holdHeadingDeg;
  const p0 = { x: ac.pos.x, z: ac.pos.z };
  rec.run(45, dtOf, () => !ap.engaged);
  {
    const al = span(rec, 'alt', 20, rec.clock);
    out.hover = {
      altP2P: al.p2p,
      altErr: Math.max(Math.abs(al.lo - alt0), Math.abs(al.hi - alt0)),
      hdgErr: hdgSpan(rec, hdg0, 20, rec.clock).err,
      drift: Math.hypot(ac.pos.x - p0.x, ac.pos.z - p0.z),
      pitchP2P: span(rec, 'pitch', 20, rec.clock).p2p,
      bankP2P: span(rec, 'bank', 20, rec.clock).p2p,
    };
  }
  if (!ap.engaged || ac.crashed || opts.hoverOnly) return done(out, rec, flight);
  /* the cruise: a level change gets it moving (the hover hold is hold-mode's) */
  ap.setMode('level');
  ap._heliHover = false;
  const to = Math.round(alt0 + 500);
  ap.selectedAltFt = ap.targetAltFt = to;
  ap.levelOff = false;
  let t0 = rec.clock;
  let near = null;
  rec.run(150, dtOf, (t, r) => {
    if (!ap.engaged) return true;
    if (near == null && Math.abs(r.altFt - to) < 50) near = t;
    return near != null && t > near + 50;
  });
  {
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    for (let i = i0; i < i1; i++) over = Math.max(over, rec.alt[i] - to);
    const a = rec.clock - 25;
    const al = span(rec, 'alt', a, rec.clock);
    out.cruise = {
      reached: near != null,
      over,
      altP2P: al.p2p,
      altErr: Math.max(Math.abs(al.lo - to), Math.abs(al.hi - to)),
      hdgErr: hdgSpan(rec, hdg0, a, rec.clock).err,
      pitchP2P: span(rec, 'pitch', a, rec.clock).p2p,
      bankP2P: span(rec, 'bank', a, rec.clock).p2p,
      kts: ac.groundSpeed * KTS,
    };
  }
  if (!ap.engaged || ac.crashed) return done(out, rec, flight);
  const hdg1 = (Math.round(hdg0) + 90) % 360;
  ap.setSelectedHeading(hdg1);
  t0 = rec.clock;
  let reached = null;
  rec.run(120, dtOf, (t, r) => {
    if (!ap.engaged) return true;
    if (reached == null && Math.abs(hdgDiff(r.heading, hdg1)) < 1) reached = t;
    return reached != null && t > reached + 30;
  });
  {
    const [i0, i1] = idx(rec, t0, rec.clock);
    let over = 0;
    for (let i = i0; i < i1; i++) over = Math.max(over, hdgDiff(rec.hdg[i], hdg1));
    const tail = hdgSpan(rec, hdg1, rec.clock - 12, rec.clock);
    const al = span(rec, 'alt', t0, rec.clock);
    out.turn = { reached: reached != null, over, tailErr: tail.err, altDev: Math.max(Math.abs(al.lo - to), Math.abs(al.hi - to)) };
  }
  return done(out, rec, flight);
}

export const UNITS = { FT, KTS };
