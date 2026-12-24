/**
 * NAV over high ground: a DIRECT TO across the five highest peaks of four maps, ten types, two courses, both flight
 * models, started low and 9 km short, holding a height and on the way up to a dialled 9,000 ft at 900 fpm.
 *
 *   node tests/features/nav-terrain.mjs [--maps=fjord,ember] [--types=a320] [--report] [--verbose]
 *        [--src=/another/tree/src/]            the flight model and autopilot of another tree (the baseline)
 *        [--only=grid,rough,fast,hold,after,wild]   which parts        [--engine=ok|rough|wind]   which random routes
 *        [--trace=map,peak,course,type,s|r,hold|climb]   one flight, two lines a second
 *
 * The checker of the autopilot's rebuild, 2026-12-22, counted the ground hits climbing: 104 on the old autopilot, 40
 * after it — every one on two routes, Fjord's fifth peak (a 2,450 ft wall a kilometre ahead of a start at 1,775 ft)
 * and Ember's (the 3,226 ft cone five kilometres ahead of a start at 656 ft). The grid is the checker's own.
 * Exits non-zero if anything fails.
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
const has = (k) => process.argv.includes(`--${k}`);
const VERBOSE = has('verbose');
const REPORT = has('report');
const srcArg = arg('src');
const SRC = srcArg ? new URL(srcArg.endsWith('/') ? srcArg : srcArg + '/', 'file://').href : new URL('../../src/', import.meta.url).href;
let seed = 20261222;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
Math.random = rnd;

const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const { Weather } = await import(SRC + 'world/weather.js');
const AP = await import(SRC + 'flight/autopilot.js');
const T = await import(SRC + 'world/terrain.js');
const PV = await import(SRC + 'world/worldmap/preview.js');
const { terrainConflict } = await import(SRC + 'ui/minimap.js');

const FT = 3.28084;
const KTS = 1.94384;
const RAD = 180 / Math.PI;
const MAPS = arg('maps', 'kestrel,fjord,ember,world').split(',');
const TYPES = arg('types', 'skylark,a320,b747,q400,f22,c17,concorde,tpose,b52,a10').split(',');
const ONLY = arg('only') ? arg('only').split(',') : null;
const part = (k) => !ONLY || ONLY.includes(k);
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  if (!pass || VERBOSE || REPORT) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const setMap = (m) => T.applyMap(m === 'world' ? PV.previewDef() : m);
const ground = (x, z) => Math.max(0, T.heightAt(x, z));

/** One flight the way main.js flies it. Returns the closest it came to the ground (ft) and how it got on. */
function fly(id, o) {
  P.applyAircraft(id);
  const w = new Weather();
  w.windSpeedKts = o.wind || 0;
  w.windDirDeg = o.wdir ?? o.hdg; // on the nose, or where it is said to be from
  w.condition = 'clear';
  w.turbulenceScale = o.wind ? 1 : 0;
  const ac = new P.Aircraft();
  ac.mode = o.dm;
  let tas = o.kts / KTS;
  const start = () => {
    ac.reset({ pos: new THREE.Vector3(o.x, 0, o.z), headingDeg: o.hdg, engineOn: true, gearDown: false, speed: tas, altAGL: o.alt });
    ac.pos.y = o.alt;
    ac.rpm = 0.62;
    ac.controls.throttle = 0.62;
  };
  start();
  ac.update(1 / 120, w);
  if (ac.ias > 1) tas *= o.kts / KTS / ac.ias;
  start();
  if (o.rough) ac.failures.roughEngine = true;
  ac.update(1 / 120, w);
  const ap = new AP.Autopilot();
  if (o.wp) ap.nav = { steer: () => (typeof o.wp === 'function' ? o.wp(ac) : o.wp), label: () => 'PIN', onHeadingSelected() {} };
  if (o.climb) {
    ap.setMode('level');
    ap.setSelectedAlt(9000);
    ap.setSelectedVs(900);
  }
  ap.setEngaged(true, ac);
  if (o.dial) ap.setSelectedSpeed(o.dial);
  if (o.hdgSel) ap.setSelectedHeading(o.hdg);
  const held = ap.targetAltFt;
  const R = { min: Infinity, at: 0, hit: false, g: 1, slow: Infinity, asideS: 0, off: 0, terrain: false, warnS: null, t: 0, near: Infinity, pitch: 0, bank: 0 };
  const dt = 1 / (o.hz || 60);
  const wp0 = o.wp && typeof o.wp !== 'function' ? o.wp : null;
  for (let i = 0; R.t < o.secs; i++) {
    const c = ap.update(dt, ac, null);
    Object.assign(ac.controls, { pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, trim: 0 });
    ac.autopilotOn = true;
    const { n, h } = P.frameSteps(dt);
    for (let k = 0; k < n; k++) ac.update(h, w);
    R.t += dt;
    const clear = (ac.pos.y - ground(ac.pos.x, ac.pos.z)) * FT;
    const r = ac.readouts();
    if (R.t > 5) {
      if (clear < R.min) [R.min, R.at] = [clear, R.t];
      R.slow = Math.min(R.slow, r.iasKts / (AP.stallMs(P.SPEC) * KTS));
    }
    R.g = Math.max(R.g, r.gLoad);
    R.pitch = Math.max(R.pitch, r.pitch);
    R.bank = Math.max(R.bank, Math.abs(r.bank));
    if (ap.aside != null) R.asideS += dt;
    if (ap.terrainClimb) R.terrain = true;
    if (R.t > 20 && clear > 700) R.dev = Math.max(R.dev || 0, Math.abs(r.altFt - held));
    if (R.warnS === null && i % 15 === 0 && terrainConflict({ x: ac.pos.x, y: ac.pos.y, z: ac.pos.z, vx: ac.vel.x, vy: ac.vel.y, vz: ac.vel.z, headingDeg: ac.heading }, { heightAt: T.heightAt, horizon: 30 }) <= 30) R.warnS = R.t;
    if (o.trace && i % 30 === 0) {
      console.log(`${R.t.toFixed(1).padStart(6)} s  ${ac.pos.x.toFixed(0)},${ac.pos.z.toFixed(0)}  alt ${r.altFt.toFixed(0)} clear ${clear.toFixed(0)} vs ${r.vsFpm.toFixed(0)}/${((ap._vsCmd || 0) * 196.85).toFixed(0)} ias ${r.iasKts.toFixed(0)} (${(r.iasKts / (AP.stallMs(P.SPEC) * KTS)).toFixed(2)} Vs) hdg ${r.heading.toFixed(0)} bank ${r.bank.toFixed(0)} pitch ${r.pitch.toFixed(0)} g ${r.gLoad.toFixed(2)} thr ${ac.controls.throttle.toFixed(2)} ${ap.terrainClimb ? 'TERRAIN' : ''} ${ap.aside != null ? 'aside ' + ((ap.aside * RAD + 720) % 360).toFixed(0) : ''} ahead ${(ap._nav || ap._navGround || { ft: 0 }).ft.toFixed(0)} thI ${(ap._thI*57.3).toFixed(1)} thC ${(ap._thetaC*57.3).toFixed(1)} a ${(ac.alpha*57.3).toFixed(1)} el ${ac.controls.pitch.toFixed(2)} slack ${((ap._nav || {}).slack ?? NaN).toFixed(0)}`);
    }
    if (ac.crashed || ac.onGround) {
      R.hit = true;
      R.at = R.t;
      R.min = 0;
      break;
    }
    if (wp0) {
      const d = Math.hypot(ac.pos.x - wp0.x, ac.pos.z - wp0.z);
      R.near = Math.min(R.near, d);
      if (o.arrive && d < o.arrive) break;
    }
  }
  R.alt = ac.pos.y;
  R.ac = ac;
  R.ap = ap;
  return R;
}

/**
 * Could anyone have got away with it? The same start flown by hand as hard as the aeroplane allows: full power at once,
 * a 2.2 g pull to the best climb (the speed spent down to 1.15 x the stall), at 0, 30 and 60 degrees of bank either
 * way for 4, 8 or 14 s. The best of the clearances (ft), 0 when every one of them hits.
 */
function escape(id, o) {
  let best = 0;
  let how = '';
  for (const bank of [0, 30, -30, 60, -60]) for (const forS of bank ? [4, 8, 14] : [0]) {
    P.applyAircraft(id);
    const w = new Weather();
    w.windSpeedKts = 0;
    w.condition = 'clear';
    w.turbulenceScale = 0;
    const ac = new P.Aircraft();
    ac.mode = o.dm;
    let tas = o.kts / KTS;
    const start = () => {
      ac.reset({ pos: new THREE.Vector3(o.x, 0, o.z), headingDeg: o.hdg, engineOn: true, gearDown: false, speed: tas, altAGL: o.alt });
      ac.pos.y = o.alt;
      ac.rpm = 0.62;
    };
    start();
    ac.update(1 / 120, w);
    if (ac.ias > 1) tas *= o.kts / KTS / ac.ias;
    start();
    if (o.rough) ac.failures.roughEngine = true;
    ac.update(1 / 120, w);
    let min = Infinity;
    for (let t = 0; t < 30 && min > 0; t += 1 / 60) {
      const G = AP.gainsFor(ac, P.SPEC);
      ac.apFlying = 0.25;
      const B = t < forS ? bank : 0;
      const vMin = G.stallIas * 1.15 * Math.sqrt(1.225 / ac.density);
      const V = ac.airspeed;
      const spare = (V - vMin) / 30 + 0.05;
      const n = ac.vs / V < Math.min(0.5, spare) ? 2.2 : 0.9 / Math.cos(B / RAD);
      const aOf = (g) => Math.min(G.alphaTop + 0.02, (g * (P.SPEC.mass * 9.81) / (0.5 * ac.density * V * V * P.SPEC.wingArea) - (P.SPEC.CL0 || 0)) / (P.SPEC.CLa || 5));
      const aT = aOf(n);
      const pitch = Math.max(-1, Math.min(1, (aT - ac.alpha) * G.kTheta - (ac.omega.x - (9.81 * (n - 1)) / V) * G.kQ + G.elevTrim(ac, aT)));
      const roll = Math.max(-1, Math.min(1, ((B - ac.bankAngleRad() * RAD) / RAD) * G.kBank * 1.5 + ac.omega.z * G.kRoll));
      Object.assign(ac.controls, { pitch, roll, yaw: Math.max(-0.5, Math.min(0.5, ac.beta * 1.6)), throttle: 1, trim: 0 });
      const { n: k, h } = P.frameSteps(1 / 60);
      for (let i = 0; i < k; i++) ac.update(h, w);
      min = Math.min(min, (ac.pos.y - ground(ac.pos.x, ac.pos.z)) * FT);
      if (ac.crashed || ac.onGround) min = 0;
    }
    if (min > best) [best, how] = [min, bank ? `${Math.abs(bank)}° ${bank > 0 ? 'right' : 'left'} for ${forS} s` : 'straight up'];
  }
  return { ft: best, how };
}

/** The checker's five highest peaks of the loaded map, an eighth of it apart. */
function peaksOf(map) {
  const R = map === 'world' ? 200000 : 12000;
  const st = map === 'world' ? 2000 : 200;
  const pk = [];
  for (let x = -R; x <= R; x += st) for (let z = -R; z <= R; z += st) {
    const h = T.heightAt(x, z);
    if (h > 60) pk.push([h, x, z]);
  }
  pk.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const p of pk) {
    if (out.every((q) => Math.hypot(q[1] - p[1], q[2] - p[2]) > R / 8)) out.push(p);
    if (out.length >= 5) break;
  }
  return out;
}
const speedOf = (id) => {
  P.applyAircraft(id);
  return Math.min(AP.apSpeedLimits(P.SPEC).lo + 45, 260);
};
function gridCase(peak, hd, id, dm, climb, extra = {}) {
  const [h, x, z] = peak;
  const kts = speedOf(id);
  const u = [Math.sin(hd / RAD), -Math.cos(hd / RAD)];
  const sx = x - u[0] * 9000;
  const sz = z - u[1] * 9000;
  const alt = Math.max(ground(sx, sz) + 200, h * 0.75);
  return fly(id, { x: sx, z: sz, hdg: hd, alt, kts, dm, climb, wp: { x: x + u[0] * 9000, z: z + u[1] * 9000 }, secs: 17000 / (kts / KTS), ...extra });
}

const tr = arg('trace');
if (tr) {
  const [map, pk, hd, id, dm, how] = tr.split(',');
  setMap(map);
  const f = gridCase(peaksOf(map)[+pk], +hd, id, dm === 'r' ? 'realistic' : 'simplified', how === 'climb', { trace: true, rough: has('rough') });
  console.log(f.hit ? `HIT at ${f.at.toFixed(0)} s` : `closest ${f.min.toFixed(0)} ft`);
  process.exit(0);
}

/* ------------------------------------------------ the checker's grid -- */
if (part('grid')) for (const map of MAPS) {
  setMap(map);
  const peaks = peaksOf(map);
  for (const climb of [true, false]) {
    const hits = [];
    const low = [];
    let n = 0;
    let aside = 0;
    let g = 0;
    let pitch = 0;
    let slow = Infinity;
    for (const [pi, pk] of peaks.entries()) for (const id of TYPES) for (const hd of [90, 200]) for (const dm of ['simplified', 'realistic']) {
      const f = gridCase(pk, hd, id, dm, climb);
      const name = `${id}/${dm[0]} pk${pi} hd${hd}`;
      n++;
      if (f.hit) hits.push(`${name} at ${f.at.toFixed(0)} s`);
      else if (f.min < 150) low.push(`${name} ${f.min.toFixed(0)} ft`);
      if (f.asideS > 0) aside++;
      g = Math.max(g, f.g);
      pitch = Math.max(pitch, f.pitch);
      slow = Math.min(slow, f.slow);
    }
    const how = climb ? 'climbing to a dialled 9,000 ft' : 'holding a height';
    ok(`${map}, ${how}: a DIRECT TO over the five highest peaks hits nothing`, hits.length === 0, `${hits.length} of ${n} hit${hits.length ? ': ' + hits.join(', ') : ''}; turned aside in ${aside}, most ${g.toFixed(2)} g, ${pitch.toFixed(0)}° nose up, slowest ${slow.toFixed(2)} x the stall`);
    ok(`${map}, ${how}: and passes nothing closer than 150 ft`, low.length === 0, `${low.length}${low.length ? ': ' + low.join(', ') : ''}`);
  }
}

/* ------------------------- the two hard routes, in every sort of air -- */
if (part('rough')) for (const [map, pi] of [['fjord', 4], ['ember', 4]]) {
  setMap(map);
  const pk = peaksOf(map)[pi];
  for (const [what, extra] of [['20 fps', { hz: 20 }], ['a 25 kt headwind and gusts', { wind: 25 }], ['the engine rough', { rough: true, secs: 400 }]]) {
    const hits = [];
    let low = Infinity;
    for (const id of TYPES) for (const dm of ['simplified', 'realistic']) for (const climb of [true, false]) {
      const f = gridCase(pk, 200, id, dm, climb, extra);
      if (f.hit) hits.push(`${id}/${dm[0]}${climb ? ' climbing' : ''} at ${f.at.toFixed(0)} s`);
      low = Math.min(low, f.min);
    }
    ok(`${map}'s hard route with ${what}: hits nothing`, hits.length === 0, `${hits.length} of ${TYPES.length * 4}: ${hits.join(', ')}; closest ${low.toFixed(0)} ft`);
  }
}

/* ------------------------------------------------- fast, at the tallest -- */
if (part('fast')) for (const map of ['fjord', 'ember', 'world']) {
  setMap(map);
  const hits = [];
  const lost = [];
  let low = Infinity;
  for (const [, x, z] of peaksOf(map).slice(0, 3)) for (const id of ['f22', 'concorde', 'a320', 'a10']) for (const hd of [90, 200]) {
    P.applyAircraft(id);
    const kts = AP.apSpeedLimits(P.SPEC).hi;
    const u = [Math.sin(hd / RAD), -Math.cos(hd / RAD)];
    const d = 60 * (kts / KTS);
    const alt = Math.max(ground(x - u[0] * d, z - u[1] * d) + 250, 300);
    const o = { x: x - u[0] * d, z: z - u[1] * d, hdg: hd, alt, kts, dial: kts, dm: 'simplified', wp: { x: x + u[0] * d, z: z + u[1] * d }, secs: 110, trace: arg('fast') === `${map},${id},${hd}` };
    const f = fly(id, o);
    const line = `${id} at ${kts} kt hd${hd} at ${f.at.toFixed(0)} s`;
    if (f.hit && f.at < 10 && !escape(id, o).ft) lost.push(line);
    else {
      if (f.hit) hits.push(line);
      low = Math.min(low, f.min);
    }
  }
  ok(`${map}, flat out at the three highest peaks from a minute away: hits nothing`, hits.length === 0, `${hits.join(', ')}; past saving at the start: ${lost.join(', ') || 'none'}; closest ${low.toFixed(0)} ft`);
}

/* ------------- not in NAV: it holds what it was given, hill or no hill -- */
if (part('hold')) {
  setMap('fjord');
  const [h, x, z] = peaksOf('fjord')[0];
  for (const id of ['a320', 'skylark']) for (const hdgSel of [false, true]) {
    const kts = speedOf(id);
    const f = fly(id, { x: x - 9000, z, hdg: 90, alt: Math.max(ground(x - 9000, z) + 300, h - 250), kts, dm: 'simplified', hdgSel, secs: 7000 / (kts / KTS) });
    ok(`${id}, ${hdgSel ? 'a dialled heading' : 'plain hold'} at a hill: it does not climb or turn aside by itself (NAV only)`, !f.terrain && f.asideS === 0 && (f.dev || 0) < 60, `TERRAIN ${f.terrain}, off its height ${(f.dev || 0).toFixed(0)} ft`);
  }
}

/* ---- after LINE UP WITH THE RUNWAY: the glidepath's rate of descent must not stay in the next hold or route ---- */
if (part('after')) {
  setMap('kestrel');
  const A = T.AIRPORT;
  const thrX = A.runway.cx - A.runway.length / 2;
  for (const id of ['a320', 'skylark']) for (const nav of [false, true]) {
    P.applyAircraft(id);
    const w = new Weather();
    Object.assign(w, { windSpeedKts: 0, condition: 'clear', turbulenceScale: 0 });
    const ac = new P.Aircraft();
    ac.mode = 'simplified';
    const kts = speedOf(id);
    ac.reset({ pos: new THREE.Vector3(thrX - 12000, 0, A.runway.cz), headingDeg: 90, engineOn: true, gearDown: false, speed: kts / KTS, altAGL: 620 });
    ac.pos.y = 620;
    const ap = new AP.Autopilot();
    const run = (secs, until = () => false) => {
      for (let t = 0; t < secs && !until() && !ac.crashed; t += 1 / 60) {
        const c = ap.update(1 / 60, ac, null);
        Object.assign(ac.controls, { pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, trim: 0 });
        ac.autopilotOn = true;
        const { n, h } = P.frameSteps(1 / 60);
        for (let k = 0; k < n; k++) ac.update(h, w);
      }
    };
    ap.setMode('approach');
    ap.setEngaged(true, ac);
    ap.setSelectedSpeed(kts);
    run(400, () => ap.handedBack);
    const back = ap.handedBack;
    ap.setEngaged(false, ac);
    ap.setMode('hold');
    ap.setEngaged(true, ac);
    ap.setSelectedSpeed(kts);
    ap.targetAltFt = 3000;
    if (nav) ap.nav = { steer: () => ({ x: ac.pos.x + 9000, z: A.runway.cz }), label: () => 'PIN', onHeadingSelected() {} };
    run(240);
    const off = Math.abs(ac.readouts().altFt - 3000);
    ok(`${id}, ${nav ? 'a route' : 'plain hold'} after an approach: within 30 ft of its height`, !!back && !ac.crashed && off <= 30, `${off.toFixed(0)} ft off; "${back}"`);
  }
}

/* ---- off, it forgets the hill: a helicopter flown next said TERRAIN all the way (its NAV has none of this) ---- */
if (part('after')) {
  const ap = new AP.Autopilot();
  Object.assign(ap, { engaged: true, terrainClimb: true, aside: 1 });
  ap.setEngaged(false, null);
  ok('disengaged in a terrain climb: no TERRAIN left on the next mode line', !ap.terrainClimb && ap.aside === null);
}

/* ------------------------------ anywhere, the way the live map flies it -- */
/**
 * Random starts among the hills with a random route, followed by the live map's own FlightPlan (its carrot, its
 * fly-by turns, its orbit at the end): 500 to 3,000 ft over the ground, any course, slow to 260 kt.
 */
async function wild(map, n, extra = {}) {
  const G = await import(SRC + 'features/livemap/geo.js');
  setMap(map);
  seed = 777;
  const R = map === 'world' ? 60000 : 9000;
  const out = { n: 0, hits: [], lost: [], late: 0, unwarned: 0, low: [], aside: 0, slow: Infinity };
  const [cx, , cz] = map === 'world' ? [0, 0, 0].map((_, i) => peaksOf(map)[0][i === 0 ? 1 : 2]) : [0, 0, 0];
  // All drawn before any is flown: the gusts draw on the same numbers, and every tree must fly the same cases.
  const cases = [];
  while (cases.length < n) {
    const x = cx + (rnd() * 2 - 1) * R;
    const z = cz + (rnd() * 2 - 1) * R;
    const agl = 150 + rnd() * 760;
    const hdg = Math.floor(rnd() * 360);
    const id = TYPES[Math.floor(rnd() * TYPES.length)];
    const dm = rnd() < 0.5 ? 'simplified' : 'realistic';
    const k = rnd();
    const legs = [];
    let [px, pz] = [x, z];
    for (let i = 0; i < 3; i++) {
      const a = rnd() * 2 * Math.PI;
      const d = 4000 + rnd() * 9000;
      px += Math.sin(a) * d;
      pz -= Math.cos(a) * d;
      legs.push({ name: `W${i}`, x: px, z: pz });
    }
    const climb = rnd() < 0.5;
    // Only where there is a hill to hit: ground 200 m over the start's height within 6 km.
    const alt = ground(x, z) + agl;
    let top = 0;
    for (let a = 0; a < 12; a++) for (const d of [1500, 3000, 4500, 6000]) top = Math.max(top, ground(x + Math.sin(a * 0.5236) * d, z + Math.cos(a * 0.5236) * d));
    if (top < alt - 60) continue;
    P.applyAircraft(id);
    const L = AP.apSpeedLimits(P.SPEC);
    const kts = Math.min(L.hi, 260, L.lo + 10 + k * 110);
    cases.push({ id, legs, agl, o: { x, z, hdg, alt, kts, dm, climb, secs: 240, wdir: (cases.length * 137) % 360, ...extra } });
  }
  for (const [i, { id, legs, agl, o }] of cases.entries()) {
    const { x, z, kts, dm } = o;
    const plan = new G.FlightPlan();
    for (const w of legs) plan.add(w, x, z);
    o.wp = (ac) => {
      plan.update(ac.pos.x, ac.pos.z, ac.groundSpeed);
      return plan.steer(ac.pos.x, ac.pos.z, ac.groundSpeed);
    };
    out.n++;
    if (arg('case') && +arg('case') !== i) continue;
    const f = fly(id, { ...o, trace: !!arg('case') });
    if (f.asideS > 0) out.aside++;
    out.slow = Math.min(out.slow, f.slow);
    if (f.hit) {
      const e = f.at < 40 ? escape(id, o) : { ft: Infinity, how: 'time in hand' };
      const line = `#${i} ${id}/${dm[0]} ${Math.round(kts)} kt ${Math.round(agl * FT)} ft up at ${f.at.toFixed(0)} s`;
      if (e.ft > 0) out.hits.push(`${line} [${e.how}: ${e.ft === Infinity ? '' : e.ft.toFixed(0) + ' ft'}]`);
      else out.lost.push(`${line}, warned at ${f.warnS === null ? 'NEVER' : f.warnS.toFixed(1) + ' s'}`);
      if (e.ft > 0 && f.at > (extra.rough ? 25 : 10)) out.late++;
      if (f.warnS === null || f.warnS > f.at - 1) out.unwarned++;
    }
    else if (f.min < 150) out.low.push(`#${i} ${id}/${dm[0]} ${f.min.toFixed(0)} ft at ${f.at.toFixed(0)} s`);
  }
  return out;
}
const WILD_N = +arg('n', 50);
const ENGINES = arg('engine') ? [arg('engine')] : ['ok', 'rough', 'wind'];
if (part('wild')) for (const map of MAPS) {
  for (const how of ENGINES) {
    // The wind from any side (the checker, 2026-12-23: the look-ahead took the airspeed for the ground speed, and a hill
    // with 30 kt behind it came up sooner than it thought: 7 of its 2,000 flights hit).
    const w = await wild(map, WILD_N, how === 'wind' ? { wind: 32 } : { rough: how === 'rough' });
    // A few start so close to a wall that only a stunt gets out: none may come later than that, or without the warning.
    ok(`${map}, ${WILD_N} random routes among the hills${{ ok: '', rough: ' with the engine running rough', wind: ' in a 32 kt wind and gusts' }[how]}`, w.late === 0 && w.unwarned === 0 && w.hits.length <= WILD_N * 0.02, `${w.hits.length} hit, ${w.lost.length} past saving, ${w.low.length} under 150 ft, aside in ${w.aside}, slowest ${w.slow.toFixed(2)} Vs: ${w.hits.join(', ')} | past saving ${w.lost.join(', ')} | low ${w.low.join(', ')}`);
  }
}

if (!REPORT || failed) console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed && !REPORT ? 1 : 0);
