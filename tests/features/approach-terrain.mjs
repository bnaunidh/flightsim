/**
 * LINE UP WITH THE RUNWAY over high ground, and round again: the approach autopilot (flight/autopilot.js approachTo).
 *
 *   node tests/features/approach-terrain.mjs [--verbose] [--src=/another/tree/src/]
 *
 * A checker, 2026-12-23: NAV to every airfield and then its approach, 840 flights. 9 flew into the ground (Fjord 8,
 * Ember 1: the way round to the approach went through the hills at the platform height); 22 never handed back (a
 * big aeroplane engaged near the field flew figures of eight over the threshold: the go-round was dropped as soon
 * as it was 400 m out again); and 512 of the 809 "hand-backs" were not on the glidepath (crossing the centreline at
 * the platform height counted as established; high at the threshold counted too).
 *   - the nine that hit, and the same from the initial fix past Fjord's spire: no hit, clear of the ground, handed back
 *     established on the slope and the centreline;
 *   - three that never ended: handed back established;
 *   - crossing the centreline is not "established";
 *   - a runway whose final has a hill in it is refused, in words, at once; the next approach is not;
 *   - round again three times at most, then handed back in words.
 *   - a crosswind is flown down the centreline, and a ridge close in is refused (a second checker, the same day).
 * Seven of the nine checks fail on v83.14's autopilot (--src= to see; the two that pass there are the set-up ones). Exits non-zero if anything fails.
 */
globalThis.document = globalThis.document || {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {}, classList: { add() {}, toggle() {} },
  }),
  body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, documentElement: { classList: { toggle() {}, add() {} } },
};
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
}
globalThis.window = globalThis.window || { addEventListener() {} };
const arg = (k, d = null) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const VERBOSE = process.argv.includes('--verbose');
const srcArg = arg('src');
const SRC = srcArg ? new URL(srcArg.endsWith('/') ? srcArg : srcArg + '/', 'file://').href : new URL('../../src/', import.meta.url).href;
let seed = 1;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const reseed = (s) => {
  seed = (s % 2147483646) + 1;
  for (let i = 0; i < 5; i++) rnd();
};
Math.random = rnd;
const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const { Weather } = await import(SRC + 'world/weather.js');
const AP = await import(SRC + 'flight/autopilot.js');
const T = await import(SRC + 'world/terrain.js');
const PV = await import(SRC + 'world/worldmap/preview.js');
const G = await import(SRC + 'features/livemap/geo.js');
const NF = await import(SRC + 'world/navfield.js');
const FT = 3.28084;
const RAD = 180 / Math.PI;
const TAN3 = Math.tan(3 / RAD);
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  if (!pass || VERBOSE) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const setMap = (m) => T.applyMap(m === 'world' ? PV.previewDef() : m);
const ground = (x, z) => Math.max(0, T.heightAt(x, z));
const home = () => ({ cx: T.AIRPORT.runway.cx, cz: T.AIRPORT.runway.cz, elev: T.AIRPORT.elev, length: T.AIRPORT.runway.length, dir: 1 });

function make(id, o) {
  P.applyAircraft(id);
  const w = new Weather();
  Object.assign(w, { windSpeedKts: o.wind || 0, windDirDeg: o.wdir || 0, condition: 'clear', turbulenceScale: o.wind ? 1 : 0 });
  const ac = new P.Aircraft();
  ac.mode = o.dm || 'simplified';
  let tas = o.kts / 1.94384;
  const start = () => {
    ac.reset({ pos: new THREE.Vector3(o.x, 0, o.z), headingDeg: o.hdg, engineOn: true, gearDown: false, speed: tas, altAGL: Math.max(5, o.alt - ground(o.x, o.z)) });
    ac.pos.y = o.alt;
    ac.rpm = 0.62;
    ac.controls.throttle = 0.62;
  };
  start();
  ac.update(1 / 120, w);
  if (ac.ias > 1) tas *= o.kts / 1.94384 / ac.ias;
  start();
  ac.update(1 / 120, w);
  return { ac, w };
}
function step(ac, ap, w, dt) {
  const c = ap.update(dt, ac, null);
  Object.assign(ac.controls, { pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, trim: 0 });
  ac.autopilotOn = true;
  w.update(dt);
  const { n, h } = P.frameSteps(dt);
  for (let k = 0; k < n; k++) ac.update(h, w);
}
/** The wheels and the flaps, as main.js puts them out on an approach. */
function configure(ac, out) {
  if (out < 7000 && !ac.gearDown) ac.toggleGear();
  const wf = out < 3500 ? 2 : out < 6000 ? 1 : 0;
  if (ac.flapStep() < wf) ac.setFlaps(wf);
}
/** What a flight ended as, measured against the field's 3 degree slope. */
function ended(ac, ap, F, t, least) {
  const out = F.dir * (F.cx - F.dir * (F.length / 2) - ac.pos.x);
  const hdg = (Math.atan2(ac.vel.x, -ac.vel.z) * RAD + 360) % 360;
  return {
    t, least, out,
    hit: ac.crashed || ac.onGround,
    back: ap.handedBack || '',
    off: Math.abs(ac.pos.z - F.cz),
    gpM: ac.pos.y - (F.elev + Math.max(0, out) * TAN3),
    hdgOff: Math.abs(((hdg - (F.dir > 0 ? 90 : 270) + 540) % 360) - 180),
  };
}
const established = (r) => !r.hit && /Established|Runway ahead — landing/.test(r.back) && r.off < 125 && Math.abs(r.gpM) < 50 && r.hdgOff < 20 && r.out > 300 && r.out < 2700;
const words = (r) => `${r.hit ? 'HIT THE GROUND' : r.back ? `"${r.back.slice(0, 34)}"` : 'never handed back'} at ${r.t.toFixed(0)} s, ${r.out.toFixed(0)} m out, ${r.off.toFixed(0)} m off, ${(r.gpM * FT).toFixed(0)} ft off the slope, ${r.hdgOff.toFixed(0)} deg off the runway's heading; least ${r.least.toFixed(0)} ft over the ground`;

/**
 * The checker's flight: NAV from 16 km out on `brg` to overhead the field (or its initial fix, 9 km out on the
 * approach), down to the platform height on the way, then the approach, to the hand-back. `n` is its place in the
 * checker's grid (the seed, the wind, the flight model and the frame rate follow from it).
 */
function navThenApproach(map, F, named, brg, id, over, n, cap = 900) {
  reseed(n * 77);
  P.applyAircraft(id);
  const L = AP.apSpeedLimits(P.SPEC);
  const kts = Math.min(L.lo + 40, 200);
  const x = F.cx + Math.sin(brg / RAD) * 16000;
  const z = F.cz - Math.cos(brg / RAD) * 16000;
  NF.setNavField(null);
  const { ac, w } = make(id, { x, z, hdg: (brg + 180) % 360, alt: Math.max(ground(x, z) + 250, F.elev + 760), kts, dm: n % 2 ? 'simplified' : 'realistic', wind: n % 3 ? 0 : 15, wdir: F.dir > 0 ? 90 : 270 });
  const ap = new AP.Autopilot();
  const plan = new G.FlightPlan();
  plan.directTo(over ? { name: 'APT', x: F.cx, z: F.cz } : { name: 'IF', x: F.cx - F.dir * (F.length / 2 + 9000), z: F.cz }, x, z);
  ap.nav = { steer: (q) => plan.steer(q.pos.x, q.pos.z, q.groundSpeed || 0), label: () => 'P', onHeadingSelected() {} };
  ap.setMode('level');
  ap.setSelectedAlt((F.elev + 460) * FT);
  ap.setSelectedVs(900);
  ap.setEngaged(true, ac);
  ap.setSelectedSpeed(kts);
  const dt = 1 / (n % 4 ? 60 : 20);
  const thrX = F.cx - F.dir * (F.length / 2);
  let t = 0;
  let held = 0;
  let app = false;
  let tApp = 0;
  let least = 1e9;
  for (; t < cap + tApp; t += dt) {
    step(ac, ap, w, dt);
    if (ac.crashed || ac.onGround) break;
    const out = F.dir * (thrX - ac.pos.x);
    if (!app) {
      plan.update(ac.pos.x, ac.pos.z, ac.groundSpeed);
      if (plan.state === 'holding' && (held += dt) > (over ? 40 : 1)) {
        plan.clear();
        ap.nav.steer = () => null;
        if (named) NF.setNavField(F);
        ap.setMode('approach');
        app = true;
        tApp = t;
      }
    } else {
      // (the runway's own strip, the last kilometre and a half of a lined-up approach, is not "the ground" here)
      if (!(out < 1500 && Math.abs(ac.pos.z - F.cz) < 200)) least = Math.min(least, (ac.pos.y - ground(ac.pos.x, ac.pos.z)) * FT);
      configure(ac, out);
      if (ap.handedBack) break;
    }
  }
  const r = ended(ac, ap, F, t - tApp, least);
  NF.setNavField(null);
  return r;
}

/* ---- A. the nine that flew into the ground, and the spire beside Fjord's final ---- */
// [map, from, type, overhead, the checker's n]
const HITS = [
  ['fjord', 30, 'a320', true, 25], ['fjord', 30, 'b747', true, 26], ['fjord', 30, 'c17', true, 29],
  ['fjord', 100, 'a320', true, 31], ['fjord', 100, 'c17', true, 35], ['fjord', 190, 'q400', true, 40],
  ['fjord', 280, 'b747', true, 44], ['fjord', 280, 'f22', true, 48], ['ember', 280, 'b747', true, 68],
  ['fjord', 190, 'c17', false, 41],
];
{
  const bad = [];
  let low = 1e9;
  for (const [map, brg, id, over, n] of HITS) {
    setMap(map);
    const r = navThenApproach(map, home(), false, brg, id, over, n);
    low = Math.min(low, r.least);
    if (!established(r) || r.least < 300) bad.push(`${map} from ${brg} ${id}: ${words(r)}`);
    else if (VERBOSE) console.log(`      ${map} from ${brg} ${id}: ${words(r)}`);
  }
  ok('the approach from overhead Fjord and Ember (the nine that flew into the hills) and past Fjord\'s spire: no hit, never under 300 ft, handed back established on the slope', bad.length === 0, bad.join('; ') || `${HITS.length} flights, least ${low.toFixed(0)} ft`);
}

/* ---- B. three that never handed back ---- */
{
  setMap('world');
  const bad = [];
  let longest = 0;
  // [code, dir, type, the checker's n]
  for (const [code, dir, id, n] of [['XMRM', -1, 'a320', 0], ['XTRN', -1, 'b747', 0], ['XSDM', 1, 'c17', 0]]) {
    const i = PV.AIRPORTS.findIndex((a) => a.code === code);
    const a = PV.AIRPORTS[i];
    const F = { id: a.id, code: a.code, name: a.name, radio: a.name, cx: a.x, cz: a.z, elev: a.elev, length: a.length, halfWidth: a.halfWidth, dir };
    const ti = ['a320', 'b747', 'skylark', 'q400', 'c17', 'f22'].indexOf(id);
    const r = navThenApproach('world', F, true, 30, id, true, n || 72 + (i * 2 + (dir > 0 ? 0 : 1)) * 24 + ti + 1, 700);
    longest = Math.max(longest, r.t);
    if (!established(r)) bad.push(`${code} ${dir > 0 ? '09' : '27'} ${id}: ${words(r)}`);
  }
  ok('engaged overhead a World Map field in an airliner (they flew figures of eight over the threshold for ever): round by the base point and handed back established within 700 s', bad.length === 0, bad.join('; ') || `longest ${longest.toFixed(0)} s`);
}

/* ---- crossing the centreline is not established ---- */
{
  setMap('kestrel');
  const F = home();
  const { ac, w } = make('a320', { x: F.cx - F.length / 2 - 1500, z: F.cz - 900, hdg: 180, alt: F.elev + 460, kts: 160 });
  const ap = new AP.Autopilot();
  ap.setMode('approach');
  ap.setEngaged(true, ac);
  let t = 0;
  let first = null;
  for (; t < 900; t += 1 / 30) {
    step(ac, ap, w, 1 / 30);
    configure(ac, F.cx - F.length / 2 - ac.pos.x);
    if (ap.handedBack || ac.crashed || ac.onGround) break;
    if (first === null && Math.abs(ac.pos.z - F.cz) < 100) first = t;
  }
  const r = ended(ac, ap, F, t, 0);
  ok('crossing the centreline at the platform height, heading south, is not "established": it goes round and hands back on the slope, pointing down the runway', established(r) && t > (first ?? 0) + 30, `${words(r)}; first over the centreline at ${first === null ? '-' : first.toFixed(0)} s`);
}

/* ---- a crosswind: the track is steered, not the nose ---- */
{
  setMap('kestrel');
  const F = home();
  const thr = F.cx - F.length / 2;
  const bad = [];
  let far = 0;
  for (const id of ['skylark', 'a320', 'b747', 'f22']) {
    for (const wind of [15, 30]) {
      reseed(wind);
      const { ac, w } = make(id, { x: thr - 12000, z: F.cz, hdg: 90, alt: F.elev + 460, kts: id === 'skylark' ? 90 : 170, wind, wdir: 180 });
      const ap = new AP.Autopilot();
      ap.setMode('approach');
      ap.setEngaged(true, ac);
      let t = 0;
      let off3 = null;
      for (; t < 600; t += 1 / 30) {
        step(ac, ap, w, 1 / 30);
        const out = thr - ac.pos.x;
        configure(ac, out);
        if (off3 === null && out < 3000) off3 = Math.abs(ac.pos.z - F.cz);
        if (ap.handedBack || ac.crashed || ac.onGround) break;
      }
      const r = ended(ac, ap, F, t, 1e9);
      far = Math.max(far, off3 ?? 1e9);
      if (!established(r) || off3 === null || off3 > 60 || r.off > 40) bad.push(`${id} ${wind} kt: ${off3 === null ? '-' : off3.toFixed(0)} m off at 3 km; ${words(r)}`);
    }
  }
  ok('straight in with 15 and 30 kt right across: on the centreline 3 km out and handed back established the first time (it steered the nose: 200 to 1,000 m downwind, then round three times and given up)', bad.length === 0, bad.join('; ') || `at most ${far.toFixed(0)} m off at 3 km`);
}

/* ---- a hill close in ---- */
{
  const refused = (map, dir) => {
    setMap(map);
    const F = { ...home(), dir };
    const { ac } = make('a320', { x: F.cx - dir * (F.length / 2 + 12000), z: F.cz, hdg: dir > 0 ? 90 : 270, alt: F.elev + 900, kts: 160 });
    const ap = new AP.Autopilot();
    ap.mode = 'approach';
    ap.approachTo(ac, F);
    return ap.blocked;
  };
  const got = [['firewatch', 1], ['firewatch', -1], ['ember', 1], ['ember', -1], ['fjord', 1], ['fjord', -1], ['stormcoast', 1], ['kestrel', 1]].map(([m, d]) => `${m} ${d > 0 ? '09' : '27'} ${refused(m, d) ? 'refused' : 'flown'}`).join(', ');
  ok('Firewatch, with a ridge 120 m through the slope 600 m out, is refused at once (not after a quarter of an hour of going round); Ember, Fjord, Storm Coast and Kestrel are flown', got === 'firewatch 09 refused, firewatch 27 refused, ember 09 flown, ember 27 flown, fjord 09 flown, fjord 27 flown, stormcoast 09 flown, kestrel 09 flown', got);
}

/* ---- a final with a hill in it is refused ---- */
{
  setMap('fjord');
  // A made-up runway on Fjord whose final lies through the island's hills: the first line east-west that has ground over its 3 degree slope.
  let F = null;
  for (let z = -3000; z <= 3000 && !F; z += 250) {
    for (let cx = 3000; cx <= 9000 && !F; cx += 500) {
      const thr = cx - 550;
      let over = 0;
      for (let d = 3000; d < 8500; d += 100) if (T.heightAt(thr - d, z) - 14 > d * TAN3 + 40) over++;
      if (over >= 3) F = { id: 'made-up', code: 'XXXX', name: 'Made Up', radio: 'Made Up', cx, cz: z, elev: 14, length: 1100, halfWidth: 15, dir: 1 };
    }
  }
  ok('a line across Fjord with a hill standing in its 3 degree final (for the next check)', !!F, F ? `runway at ${F.cx}, ${F.cz}` : 'none found');
  if (F) {
    NF.setNavField(F);
    const { ac, w } = make('a320', { x: F.cx - 550 - 13000, z: F.cz + 300, hdg: 90, alt: 1400, kts: 160 });
    const ap = new AP.Autopilot();
    ap.setMode('approach');
    ap.setEngaged(true, ac);
    let t = 0;
    for (; t < 400; t += 1 / 30) {
      step(ac, ap, w, 1 / 30);
      if (ap.handedBack || ac.crashed || ac.onGround) break;
    }
    const said = ap.handedBack || '';
    ok('that runway is refused at once, in words that name it (never flown into the hill, never a silent hand-back)', !ac.crashed && !ac.onGround && t < 2 && /high ground/i.test(said) && /runway 09/.test(said) && /you have control/i.test(said), `${ac.crashed || ac.onGround ? 'HIT THE GROUND' : `"${said}"`} at ${t.toFixed(1)} s`);
    // ... and it is that runway that is refused, not the autopilot: the island's own is flown next.
    NF.setNavField(null);
    ap.handedBack = null;
    ap.setMode('approach');
    const H = home();
    const b = make('a320', { x: H.cx - H.length / 2 - 12000, z: H.cz + 200, hdg: 90, alt: H.elev + 460, kts: 160 });
    const ap2 = new AP.Autopilot();
    ap2.setMode('approach');
    ap2.setEngaged(true, b.ac);
    let t2 = 0;
    for (; t2 < 400; t2 += 1 / 30) {
      step(b.ac, ap2, b.w, 1 / 30);
      configure(b.ac, H.cx - H.length / 2 - b.ac.pos.x);
      if (ap2.handedBack || b.ac.crashed) break;
    }
    ok('Fjord\'s own runway 09 is still flown and handed back established', established(ended(b.ac, ap2, H, t2, 0)), words(ended(b.ac, ap2, H, t2, 1e9)));
  }
  NF.setNavField(null);
}

/* ---- round again three times at most ---- */
{
  setMap('kestrel');
  const F = home();
  const thr = F.cx - F.length / 2;
  const { ac, w } = make('a320', { x: thr + 300, z: F.cz + 30, hdg: 90, alt: F.elev + 500, kts: 160 });
  const ap = new AP.Autopilot();
  ap.setMode('approach');
  ap.setEngaged(true, ac);
  // Put back high over the threshold each time it has gone out to its base point: an approach that can never be made.
  let rounds = 0;
  let t = 0;
  let wasOut = false;
  for (; t < 3000 && !ap.handedBack && !ac.crashed; t += 1 / 30) {
    step(ac, ap, w, 1 / 30);
    const out = thr - ac.pos.x;
    if (out > 9000) wasOut = true;
    if (wasOut && out < 8000) {
      wasOut = false;
      rounds++;
      ac.pos.set(thr + 300, F.elev + 500, F.cz + 30);
    }
  }
  ok('an approach that cannot be made is gone round three times, then handed back in words (never round for ever)', !ac.crashed && rounds === 3 && /three tries/i.test(ap.handedBack || '') && /you have control/i.test(ap.handedBack || ''), `${rounds} times round, "${ap.handedBack || ''}" at ${t.toFixed(0)} s`);
}

console.log(`\napproach-terrain: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
