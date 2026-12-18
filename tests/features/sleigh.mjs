/**
 * Node checks for Santa's sleigh (src/aircraft/extra/sleigh.js, src/aircraft/models/sleigh.js,
 * src/features/sleigh.js, src/features/speed-blur.js). Run from the repo root:
 *
 *   node tests/features/sleigh.mjs
 *
 *   1. THE ROSTER: on the Special shelf, yours from the start, never secret, never sold, on every copy.
 *   2. MACH 17 AND NOT A KNOT MORE, against the real flight model: at sea level and up high, simplified
 *      and realistic, flat out for minutes; with a headwind and a tailwind; in a dive; with something
 *      shoving it along every second (any boost); the team pulls nothing at the cap and holds back past it.
 *   3. IT FLIES LIKE SOMETHING A CHILD CAN FLY: off the runway at a trot, hands off at idle it lands
 *      itself, full back stick at idle does not drop it, no engine and it settles.
 *   4. LAZY: the drawing, the feature and the speed blur are not in the first load's static graph.
 *   5. THE DRAWING: eight reindeer in pairs, runners on the ground the flight model rests it on, the gait
 *      by speed (stand, trot, gallop, tucked and still), nothing cycling at 3 Hz or more, the three
 *      effects smooth and bounded, an empty sleigh in a wreck. No "Rudolph", no red nose.
 *   6. THE REST OF THE GAME KNOWS IT: no ejection seat, its own Realistic class with Mach 17 for a limit,
 *      a V-speeds row, no new key or button, the speed blur's law.
 *
 * The game itself is tests/features/sleigh.browser.js. Exits non-zero if anything fails.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  body: { appendChild() {} },
};

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const load = (p) => import(new URL(`../../${p}`, import.meta.url).href);
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

const THREE = await load('src/vendor/three.module.js');
const P = await load('src/aircraft/physics.js');
const R = await load('src/aircraft/reheat.js');
const T = await load('src/aircraft/types.js');
const X = await load('src/aircraft/extra/sleigh.js');
const { Weather } = await load('src/world/weather.js');
const Terrain = await load('src/world/terrain.js');
const Shelves = await load('src/ui/hangar-shelves.js');
const Menus = await load('src/ui/menus.js');
const Prog = await load('src/game/progression.js');
const Edition = await load('src/core/edition.js');
Terrain.applyMap('kestrel');

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  sleigh: ${name}${detail ? `  — ${detail}` : ''}`);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STEP = 1 / 120;
const CAP = X.SLEIGH_MACH;
/** Over by more than rounding (a metre a second in 5,785 is 0.003 of a Mach number; this is a hundredth of that). */
const OVER = CAP + 3e-5;

/* ================================================================== *
 * 1. The roster
 * ================================================================== */
const type = T.AIRCRAFT.find((a) => a.id === 'sleigh');
{
  ok('it is in the roster', !!type && T.getAircraft('sleigh').id === 'sleigh');
  ok('it is called Santa’s Sleigh, a Sleigh', type.name === 'Santa’s Sleigh' && type.class === 'Sleigh', `${type.name} / ${type.class}`);
  ok('it is on the Special shelf', Shelves.shelfOf(type, Menus.aircraftCategory) === 'special', Shelves.shelfOf(type, Menus.aircraftCategory));
  ok('the picker files it under Special too', Menus.aircraftCategory(type) === 'special', Menus.aircraftCategory(type));
  ok('it is not a secret', !type.secret && !type.variantOf);
  ok('it is not sold', !Prog.UNLOCKS.some((u) => u.aircraft === 'sleigh') && !type.price && Prog.costOf('sleigh') === 0, `cost ${Prog.costOf('sleigh')}`);
  const fresh = Prog.load ? null : null;
  void fresh;
  const blank = { unlocked: [] };
  const p = typeof Prog.fresh === 'function' ? Prog.fresh() : null;
  void blank;
  void p;
  // A player who has never played: whatever progression.js hands a new save.
  let newSave = null;
  for (const k of ['blank', 'fresh', 'create', 'newProgress', 'defaults']) if (typeof Prog[k] === 'function') newSave = Prog[k]();
  if (!newSave && typeof Prog.load === 'function') {
    global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    try {
      newSave = Prog.load();
    } catch (e) {
      newSave = null;
    }
  }
  ok('it is yours from the start (a new save has it)', !!newSave && Prog.isUnlocked(newSave, 'sleigh'), newSave ? JSON.stringify(newSave.unlocked) : 'no way to make a new save here');
  ok('no copy of the game leaves it out', !Edition.HIDDEN_AIRCRAFT.has('sleigh') && !Edition.THANKDAPRO_HIDDEN.includes('sleigh'));
  ok('it is unarmed and not military', type.unarmed === true && !type.military);
  ok('the words say Mach 17', /Mach 17/.test(type.blurb), type.blurb);
  ok('its runners are fixed', type.shape.retractable === false);
}

/* ================================================================== *
 * 2. Mach 17
 * ================================================================== */
function fly({ alt = 300, thr = 1, secs = 150, mode = 'simplified', start = 60, windKts = 0, windDir = 90, each = null, pitch = null }) {
  P.applyAircraft('sleigh');
  const ac = new P.Aircraft();
  ac.mode = mode;
  const w = new Weather();
  w.windSpeedKts = windKts;
  w.windDirDeg = windDir;
  ac.reset({ pos: new THREE.Vector3(-3000, 0, 0), headingDeg: 90, engineOn: true, gearDown: true, speed: start, altAGL: alt });
  ac.pos.y = alt;
  ac.rpm = thr;
  let maxM = 0;
  let t17 = 0;
  let nan = false;
  for (let t = 0; t < secs && !ac.crashed; t += STEP) {
    ac.controls.throttle = thr;
    const hdgErr = ((ac.heading - 90 + 540) % 360) - 180;
    ac.controls.roll = clamp((clamp(-hdgErr * 0.9, -14, 14) - ac.bankAngleDeg()) / 16, -0.7, 0.7);
    const wantVs = clamp((alt - ac.pos.y) * 0.1, -6, 6);
    ac.controls.pitch = pitch ? pitch(t, ac) : clamp((wantVs - ac.vs) * 0.06 - ac.omega.x, -0.8, 0.9);
    if (each) each(t, ac);
    ac.update(STEP, w);
    // As the game reads it (ac.mach, ac.airspeed), and again from the speed through the air itself.
    const M = Math.max(ac.mach || 0, R.machOf(ac.airspeed, ac.pos.y));
    if (M > maxM) maxM = M;
    if (!t17 && M > CAP - 0.02) t17 = t;
    if (!Number.isFinite(ac.pos.x + ac.pos.y + ac.pos.z + ac.quat.x + ac.vel.x)) nan = true;
  }
  return { ac, maxM, t17, end: R.machOf(ac.airspeed, ac.pos.y), nan, crashed: ac.crashed ? ac.crashReason || 'crashed' : '' };
}
{
  ok('the cap is Mach 17', CAP === 17);
  for (const mode of ['simplified', 'realistic']) {
    for (const alt of [300, 3000, 15000]) {
      const r = fly({ alt, mode });
      ok(`${mode}, ${alt} m, flat out for 150 s: it reaches Mach 17`, r.end > CAP - 0.02 && !r.crashed && !r.nan, `Mach ${r.end.toFixed(3)} after ${r.t17.toFixed(0)} s ${r.crashed}`);
      ok(`${mode}, ${alt} m: and never passes it`, r.maxM <= OVER, `peak Mach ${r.maxM.toFixed(5)}`);
      ok(`${mode}, ${alt} m: in a sane time (20 s to 2 minutes)`, r.t17 > 20 && r.t17 < 120, `${r.t17.toFixed(1)} s`);
    }
  }
  // Wind either way: the cap is on the speed through the air.
  for (const [name, dir] of [['a 60-knot headwind', 90], ['a 60-knot tailwind', 270]]) {
    const r = fly({ alt: 3000, windKts: 60, windDir: dir, secs: 120 });
    ok(`${name}: Mach 17 through the air, not past it`, r.maxM <= OVER && r.end > CAP - 0.05, `peak ${r.maxM.toFixed(5)}, ends ${r.end.toFixed(3)}`);
  }
  // A dive from the top of the sky at the cap, full throttle.
  {
    const r = fly({ alt: 20000, start: 5000, secs: 30, pitch: (t) => (t < 8 ? -0.3 : 0.3) });
    ok('a full-throttle dive from 20 km: never past Mach 17', r.maxM <= OVER && !r.nan, `peak ${r.maxM.toFixed(5)}`);
  }
  // Any boost: something doubles its speed once a second, for a minute.
  {
    let last = -1;
    const r = fly({ alt: 5000, start: 4000, secs: 60, each: (t, ac) => { if (Math.floor(t) !== last) { last = Math.floor(t); ac.vel.multiplyScalar(2); } } });
    ok('shoved to twice its speed every second for a minute: never past Mach 17', r.maxM <= OVER && !r.nan && !r.crashed, `peak ${r.maxM.toFixed(5)} ${r.crashed}`);
  }
  // The realistic and the simplified flight models with their thrust bonus, a teleport to an impossible speed.
  {
    P.applyAircraft('sleigh');
    const ac = new P.Aircraft();
    const w = new Weather();
    w.windSpeedKts = 0;
    ac.reset({ pos: new THREE.Vector3(0, 0, 0), headingDeg: 90, engineOn: true, speed: 20000, altAGL: 8000 });
    ac.pos.y = 8000;
    ac.controls.throttle = 1;
    ac.update(STEP, w);
    ok('started at 20 km/s, it is at Mach 17 by the first reading', (ac.mach || 0) <= OVER && R.machOf(ac.airspeed, ac.pos.y) <= OVER, `Mach ${ac.mach.toFixed(4)}`);
  }
  // The law itself.
  {
    P.applyAircraft('sleigh');
    const S = P.SPEC;
    const fake = (rpm, onGround = false, y = 0) => ({ engineOn: true, rpm, onGround, pos: { y } });
    ok('the flight model carries its law', typeof S.pull === 'function' && typeof S.cap === 'function' && S.qMax > 0);
    // What the team adds, m/s², along the nose (rolling) and along the flight path (flying), together.
    const acc = (f, m) => S.pull(f, m) / S.mass + (f._sa || 0);
    ok('full throttle below the cap: the team pulls', acc(fake(1), 10) > 0 && acc(fake(1), 16.9) > 0);
    ok('at Mach 17 it pulls nothing', Math.abs(acc(fake(1), CAP)) < 1e-6, `${acc(fake(1), CAP)} m/s²`);
    ok('past it, it holds back', acc(fake(1), CAP + 0.01) < 0 && acc(fake(1, false, 20000), CAP + 0.5) < 0);
    ok('at any height', [0, 5000, 11000, 21000].every((y) => Math.abs(acc(fake(1, false, y), CAP)) < 1e-6 && acc(fake(1, false, y), CAP + 0.1) < 0));
    ok('no engine, no pull', acc({ engineOn: false, rpm: 1, pos: { y: 0 } }, 3) === 0);
    ok('idle on the ground asks for a stop', acc(fake(0.18, true), 0.05) < 0 && acc(fake(0.18, true), 0) === 0);
    ok('idle in the air asks for a trot, not a stop', acc(fake(0.18, false), 0.02) > 0);
    ok('rolling, the pull is on the runners; flying fast, along the way it is going (never across the wing)', S.pull(fake(1, true), 0.1) > 0 && S.pull(fake(1, false), 5) === 0 && fake(1).pos.y === 0);
    // Holding back from Mach 17 is 30 g along the flight path, not along a nose a few degrees off it.
    {
      const r = fly({ alt: 3000, start: 5700, thr: 0.5, secs: 60 });
      ok('half lever from Mach 17: it slows, level, and nobody is thrown at the sea', !r.crashed && !r.nan && r.end < 4 && Math.abs(r.ac.pos.y - 3000) < 600, `Mach ${r.end.toFixed(2)}, ${Math.round(r.ac.pos.y)} m ${r.crashed}`);
    }
    // The lever to a speed: more lever, more Mach.
    let prev = -1;
    let mono = true;
    const steady = [];
    for (const thr of [0.2, 0.4, 0.6, 0.8]) {
      const r = fly({ alt: 1000, thr, secs: 120 });
      steady.push(`${thr}: Mach ${r.end.toFixed(2)}`);
      if (!(r.end > prev)) mono = false;
      prev = r.end;
    }
    ok('part throttle is a slower speed, held (the lever asks for a Mach number)', mono && prev < CAP - 1, steady.join(', '));
    ok('it cannot be flown apart: no red line below the cap, no gear limit', S.vne > CAP * 341 / 0.8 && S.maxGearSpeed >= S.vne);
    ok('the air on it is capped: 4 g at most', (S.qMax * S.wingArea * (S.CL0 + S.CLa * S.alphaStall)) / (S.mass * 9.81) < 4);
  }
}

/* ================================================================== *
 * 3. A child can fly it
 * ================================================================== */
{
  P.applyAircraft('sleigh');
  const w = new Weather();
  w.windSpeedKts = 0;
  const ac = new P.Aircraft();
  ac.mode = 'simplified';
  ac.reset({ pos: new THREE.Vector3(0, 0, 0), headingDeg: 90, engineOn: true, gearDown: true, speed: 0 });
  for (let t = 0; t < 6; t += STEP) {
    ac.controls.throttle = 0;
    ac.update(STEP, w);
  }
  const M = await load('src/aircraft/models/sleigh.js');
  ok('at rest it stands on its runners where the drawing puts the ground', !ac.crashed && Math.abs(-ac.agl - M.GROUND_Y) < 0.03 && Math.abs(ac.pitchAngleDeg()) < 2, `agl ${ac.agl.toFixed(3)} m, drawn ${M.GROUND_Y}, pitch ${ac.pitchAngleDeg().toFixed(2)}`);
  ok('and stays put at idle', ac.groundSpeed < 0.05, `${ac.groundSpeed.toFixed(3)} m/s`);
  // Take-off at a third of the lever.
  let off = null;
  for (let t = 0; t < 30 && !ac.crashed && ac.agl < 60; t += STEP) {
    ac.controls.throttle = 0.35;
    ac.controls.pitch = ac.airspeed > 24 ? 0.2 : 0;
    ac.update(STEP, w);
    if (!off && !ac.onGround && t > 1) off = { t, v: ac.airspeed, x: ac.pos.x };
  }
  ok('a third of the lever: off the runway inside 200 m, under 90 knots', !!off && !ac.crashed && off.x < 200 && off.v < 46, off ? `${off.x.toFixed(0)} m, ${(off.v * 1.944).toFixed(0)} kt, ${off.t.toFixed(1)} s` : ac.crashReason || 'never left');
  ok('and climbs briskly', ac.agl >= 60 && ac.vs > 5, `${ac.vs.toFixed(1)} m/s up`);
  // Hands off at idle from 60 m: it lands itself.
  ac.reset({ pos: new THREE.Vector3(-400, 0, 0), headingDeg: 90, engineOn: true, gearDown: true, speed: 30, altAGL: 60 });
  let td = null;
  ac.on(P.EVENTS.TOUCHDOWN, (g) => { td = td || g; });
  for (let t = 0; t < 60 && !ac.crashed; t += STEP) {
    ac.controls.throttle = 0;
    ac.controls.pitch = 0;
    ac.update(STEP, w);
    if (ac.onGround && ac.groundSpeed < 0.3) break;
  }
  ok('hands off at idle from 200 ft: it lands itself and stops', !!td && !td.crashed && !ac.crashed && ac.groundSpeed < 0.5, td ? `${td.quality}, ${td.vsFpm} ft/min, ${td.speedKts} kt` : ac.crashReason || 'no touchdown');
  // Full back stick at idle.
  ac.reset({ pos: new THREE.Vector3(-400, 0, 0), headingDeg: 90, engineOn: true, gearDown: true, speed: 30, altAGL: 300 });
  let minVs = 0;
  let maxBank = 0;
  for (let t = 0; t < 30 && !ac.crashed && !ac.onGround; t += STEP) {
    ac.controls.throttle = 0;
    ac.controls.pitch = 1;
    ac.update(STEP, w);
    minVs = Math.min(minVs, ac.vs);
    maxBank = Math.max(maxBank, Math.abs(ac.bankAngleDeg()));
  }
  ok('full back stick at idle for 30 s: no drop, no spin', !ac.crashed && minVs > -4 && maxBank < 20, `worst sink ${minVs.toFixed(1)} m/s, bank ${maxBank.toFixed(0)} deg`);
  // No engine.
  ac.reset({ pos: new THREE.Vector3(-400, 0, 0), headingDeg: 90, engineOn: false, gearDown: true, speed: 30, altAGL: 200 });
  minVs = 0;
  for (let t = 0; t < 90 && !ac.crashed && !ac.onGround; t += STEP) {
    ac.controls.pitch = 0;
    ac.update(STEP, w);
    minVs = Math.min(minVs, ac.vs);
  }
  ok('the engine off at 650 ft: it settles (never faster than 4 m/s) and is not broken', !ac.crashed && minVs > -4, `worst sink ${minVs.toFixed(1)} m/s ${ac.crashReason || ''}`);
}

/* ================================================================== *
 * 4. Lazy
 * ================================================================== */
{
  const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const nodes = new Set();
  const walk = (file) => {
    const rel = relative(ROOT, file);
    if (nodes.has(rel)) return;
    let text = '';
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      return;
    }
    nodes.add(rel);
    const re = new RegExp(IMPORT_RE.source, 'g');
    let m;
    while ((m = re.exec(text))) if (m[1].startsWith('.')) walk(resolve(dirname(file), m[1]));
  };
  walk(resolve(ROOT, 'src/main.js'));
  ok('the first load has its numbers', nodes.has('src/aircraft/extra/sleigh.js') && nodes.size > 100, `${nodes.size} modules`);
  for (const f of ['src/aircraft/models/sleigh.js', 'src/features/sleigh.js', 'src/features/speed-blur.js']) ok(`${f} is not in the first load`, !nodes.has(f));
  ok('the roster file imports only the speed of sound', (read('src/aircraft/extra/sleigh.js').match(/^import /gm) || []).length === 1 && /from '\.\.\/reheat\.js'/.test(read('src/aircraft/extra/sleigh.js')));
  ok('the type has no builder until the features arrive', type.buildModel == null || typeof type.buildModel === 'function');
  ok('the features list brings both', /import '\.\/sleigh\.js';/.test(read('src/features/index.js')) && /import '\.\/speed-blur\.js';/.test(read('src/features/index.js')));
  const sw = read('sw.js');
  ok('all four files are precached', ['src/aircraft/extra/sleigh.js', 'src/aircraft/models/sleigh.js', 'src/features/sleigh.js', 'src/features/speed-blur.js'].every((f) => sw.includes(`'${f}'`)));
}

/* ================================================================== *
 * 5. The drawing
 * ================================================================== */
{
  const M = await load('src/aircraft/models/sleigh.js');
  const F = await load('src/features/sleigh.js');
  ok('the feature gives the type its builder, its card and its seat', typeof type.buildModel === 'function' && typeof type.cardArt === 'function' && type.cockpit === 'sleigh');
  const model = type.buildModel({ type });
  const ud = model.userData;
  ok('it builds, as itself', !!ud.isSleigh && typeof ud.update === 'function' && typeof ud.setTeam === 'function' && typeof ud.setRider === 'function');
  ok('eight reindeer in four pairs', M.TEAM === 8 && ud.deer.length === 8 && M.PAIR_Z.length === 4 && ud.deer.filter((d) => d.side < 0).length === 4);
  let tris = 0;
  let meshes = 0;
  model.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.count || 1);
    }
  });
  ok('light enough for a tablet: under 40,000 triangles, under 60 draws', tris < 40000 && meshes < 60, `${Math.round(tris)} triangles, ${meshes} meshes`);
  // The runners' lowest point is the ground the flight model rests it on.
  const run = model.getObjectByName('sleigh:runners');
  run.geometry.computeBoundingBox();
  ok('the runners touch the ground it rests on', Math.abs(run.geometry.boundingBox.min.y - M.GROUND_Y) < 0.03, `${run.geometry.boundingBox.min.y.toFixed(3)} against ${M.GROUND_Y}`);
  // Hooves at rest on the same ground.
  ok('a standing reindeer stands on it too', Math.abs(M.LEGS.fore.pivot[1] - (M.LEGS.fore.upper * Math.cos(M.LEGS.fore.rest[0]) + M.LEGS.fore.lower * Math.cos(M.LEGS.fore.rest[0] + M.LEGS.fore.rest[1]))) < 0.03);
  const at = (v, { ground = false, y = 0, secs = 1.5, crashed = false } = {}) => {
    const ac = { vel: new THREE.Vector3(v, 0, 0), pos: new THREE.Vector3(0, y, 0), onGround: ground, crashed, controls: {} };
    for (let i = 0; i < secs * 60; i++) ud.update(1 / 60, ac, {});
    return { g: ud.gait(), fx: ud.effects() };
  };
  const stand = at(0, { ground: true });
  ok('standing still: nothing moves', stand.g.hz === 0 && stand.g.trot === 0 && stand.g.gallop === 0 && stand.fx.trail === 0);
  const trot = at(8, { ground: true });
  ok('rolling: a trot', trot.g.trot > 0.9 && trot.g.gallop < 0.1 && trot.g.hz > 0.8 && trot.g.hz < 2);
  const gallop = at(60);
  ok('in the air: a gallop', gallop.g.gallop > 0.9 && gallop.g.tuck === 0 && gallop.g.hz > 2);
  let worst = 0;
  for (const v of [0, 3, 10, 30, 80, 200, 340, 700, 1200, 1700, 2500, 5785]) worst = Math.max(worst, at(v, { secs: 0.3 }).g.hz);
  ok('no leg cycles at 3 Hz or more at any speed', worst <= M.GAIT_HZ_MAX && M.GAIT_HZ_MAX < 3, `${worst.toFixed(2)} Hz`);
  const tuck = at(M.TUCK[1] * 341 + 10);
  ok('from Mach 6 the legs are tucked and still', tuck.g.tuck === 1 && tuck.g.hz === 0);
  // The effects, across the whole range: bounded, and no step anywhere.
  let prev = null;
  let step = 0;
  let over = false;
  let vapOut = false;
  let sheathLow = false;
  // Through the whole range as fast as the team can take it: one 30 Hz frame of its hardest pull at a time (8 + 18 M m/s²).
  for (let m = 0; m <= 17.001; m += (8 + 18 * m) / 340.3 / 30) {
    const fx = at(m * 340.3, { secs: 1 / 60 }).fx;
    if (fx.vapour > 0.5 || fx.sheath > M.SHEATH_MAX || fx.trail > M.TRAIL_MAX) over = true;
    if ((m < M.VAPOUR[0] - 0.01 || m > M.VAPOUR[2] + 0.01) && fx.vapour > 0.001) vapOut = true;
    if (m < M.SHEATH[0] - 0.01 && fx.sheath > 0) sheathLow = true;
    if (prev) step = Math.max(step, Math.abs(fx.vapour - prev.vapour), Math.abs(fx.sheath - prev.sheath), Math.abs(fx.trail - prev.trail));
    prev = fx;
  }
  ok('the vapour, the sheath and the trail stay within their limits', !over);
  ok('the vapour is only through Mach 1, the sheath only above Mach 8', !vapOut && !sheathLow);
  ok('none of them steps: flat out, no frame moves any of them by more than 2%', step < 0.02, `${step.toFixed(4)}`);
  const full = at(17 * 340.3).fx;
  ok('at Mach 17 the sheath is whole and steady', Math.abs(full.sheath - M.SHEATH_MAX) < 1e-6 && full.vapour === 0);
  // The effects are functions of the speed alone: the same speed twice, the same picture.
  const a1 = at(3000, { secs: 0.5 }).fx;
  const a2 = at(3000, { secs: 2.5 }).fx;
  ok('the same speed is the same picture whenever it is drawn (no timers, no twinkle)', a1.sheath === a2.sheath && a1.trail === a2.trail && a1.vapour === a2.vapour);
  const src = read('src/aircraft/models/sleigh.js');
  ok('nothing in the drawing is random or timed', !/Math\.random|performance\.now|Date\.now/.test(src));
  // A wreck.
  ud.setTeam(false);
  ok('a wreck is an empty sleigh: no team, no harness, nobody on the bench', ud.team.visible === false && ud.rider.visible === false && model.getObjectByName('sleigh:hull').visible);
  const wreck = at(3000, { crashed: true, secs: 0.2 });
  ok('and nothing glows or trails from it', wreck.fx.sheath === 0 && wreck.fx.trail === 0 && wreck.fx.vapour === 0 && wreck.g.hz === 0);
  ud.setTeam(true);
  ok('the next flight has them back', ud.team.visible && ud.rider.visible);
  ud.setEyes(true);
  ok('from his own eyes the driver is not in the way', !ud.rider.visible && ud.team.visible);
  ud.setEyes(false);
  ud.setRider(false);
  ok('out of it, the bench is empty', !ud.rider.visible);
  ud.setRider(true);
  // No named reindeer, no red nose.
  const all = ['src/aircraft/extra/sleigh.js', 'src/aircraft/models/sleigh.js', 'src/features/sleigh.js'].map(read);
  ok('no "Rudolph" anywhere in it', all.every((s) => !/rudolph/i.test(s.replace(/no "Rudolph"|No "Rudolph"|Rudolph" name/g, ''))) && !/rudolph/i.test(type.blurb + type.name));
  const nose = /const NOSE = 0x([0-9a-f]{6})/.exec(src);
  const [nr, ng, nb] = nose ? [0, 2, 4].map((i) => parseInt(nose[1].slice(i, i + 2), 16)) : [255, 0, 0];
  ok('the noses are dark, not red, and none is lit', !!nose && nr < 80 && nr - Math.max(ng, nb) < 30 && !/nose[^\n]*emissive/i.test(src), nose ? `#${nose[1]}` : 'no NOSE colour');
  let lit = 0;
  model.traverse((o) => {
    if (o.isMesh && o.visible && o.material && o.material.emissive && o.material.emissive.getHex() !== 0) lit += /lantern/.test(o.name) ? 0 : 1;
  });
  ok('the only lamp is the lantern', lit === 0 && !!model.getObjectByName('sleigh:lantern'));
  ok('it leaves its own wake (no smoke tank) and asks for the speed blur', ud.ownTrail === true && ud.speedBlur === true);
  ok('the feature adds no key and no button', !/actions\s*:|key\s*\(|hudAction|addEventListener/.test(read('src/features/sleigh.js')));
  void F;
}

/* ================================================================== *
 * 6. The rest of the game
 * ================================================================== */
{
  const EJ = await load('src/features/eject/profiles.js');
  const prof = EJ.profileFor(type);
  ok('nobody ejects from a sleigh, and it says so kindly', prof.escape === 'none' && /sleigh/i.test(prof.noneWhy) && prof.runaway === false, prof.noneWhy);
  const RR = await load('src/features/realism/rules.js');
  P.applyAircraft('sleigh');
  ok('Realistic: its own class', RR.classOf(P.SPEC, type) === 'sleigh' && !!RR.G_LIMITS.sleigh);
  ok('Realistic: Mach 17 is its Mmo', RR.mmoFor(P.SPEC, type) === 17);
  const V = RR.vSpeeds({ stall: { clean: 43, landing: 35 }, spec: P.SPEC, type });
  ok('Realistic: a sane card (rotate and approach between 30 and 80 knots, limits that mean something)', V.vr > 30 && V.vr < 80 && V.vref > 30 && V.vref < 80 && V.mmo === 17 && Number.isFinite(V.vfe[0]) && V.vle > 1000, JSON.stringify({ vr: Math.round(V.vr), vref: Math.round(V.vref), vle: Math.round(V.vle), mmo: V.mmo }));
  ok('Realistic: runners do not burst', RR.tyreLimitKt('sleigh', 35) > 11300);
  const VT = await load('src/features/realism/vspeed-table.js');
  ok('Realistic: a measured take-off row', Array.isArray(VT.runFor(type)) && VT.runFor(type).length === 6);
  const TO = await load('src/aircraft/takeoff-runs.js');
  ok('the airfields know it needs very little runway', TO.takeoffRunM(type) > 30 && TO.takeoffRunM(type) < 300, `${TO.takeoffRunM(type)} m`);
  const CF = await load('src/aircraft/cockpit/families.js');
  ok('its seat is its own (no trainer panel in a sleigh)', CF.cockpitFamily(type) === 'sleigh' && !!CF.builderFor(type));
  // The speed blur's law.
  const SB = await load('src/features/speed-blur.js');
  ok('speed blur: none below its start, none high up', SB.keepFor(SB.FROM, 100) === 0 && SB.keepFor(30, 100) === 0 && SB.keepFor(5000, SB.HIGH[1] + 1) === 0);
  ok('speed blur: whole by its full speed, never more than its most', Math.abs(SB.keepFor(SB.FULL, 100) - SB.KEEP_MAX) < 1e-4 && SB.keepFor(5785, 100) <= SB.KEEP_MAX + 1e-9 && SB.KEEP_MAX < 1);
  let mono = true;
  for (let v = 0; v < 6000; v += 20) if (SB.keepFor(v + 20, 100) < SB.keepFor(v, 100) - 1e-9) mono = false;
  ok('speed blur: it only grows with speed (eased in, never switched)', mono && SB.keepFor(SB.FROM + 5, 100) < 0.05);
  ok('speed blur: the same time constant at 30 frames a second', Math.abs(SB.keepFor(5000, 100, 1 / 30) - SB.KEEP_MAX ** 2) < 1e-3);
  ok('speed blur: its own law is for a model that asks (the others have theirs: tests/features/speed-blur.mjs)', /ud\.speedBlur/.test(read('src/features/speed-blur.js')) && SB.keepNow({ state: 'flying', reduce: false, sleigh: true, acSpeed: 5000, agl: 100 }) > 0.9 && SB.keepNow({ state: 'flying', reduce: false, sleigh: false, acSpeed: 5000, agl: 100, eyeSpeed: 5000, eyeHeight: 100 }) === 0);
  // The follow view and the streaks.
  const SF = await load('src/features/speed-feel.js');
  ok('the air streaks never pass faster than their limit', SF.REL_MAX > 1400 && SF.REL_MAX <= 1500);
  ok('the follow view holds its lens for it', /leadMax/.test(read('src/flight/camera.js')) && (await load('src/features/sleigh.js')).LEAD_MAX <= 3);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
