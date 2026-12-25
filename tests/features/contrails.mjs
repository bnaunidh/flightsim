/**
 * Node checks for the contrails (src/features/contrails.js and
 * src/features/contrails/rules.js). Plain node:
 *
 *   node tests/features/contrails.mjs
 *
 *   1. WHEN one forms: not low down, a ragged start about -40 C (8,000 m and
 *      up in the standard atmosphere), higher on a warm day.
 *   2. HOW LONG: short in dry air, minutes in moist; fixed by the weather
 *      and its seed; more cloud about, longer trails.
 *   3. HOW IT AGES: a gap behind the engine; each side wound into its wing's
 *      vortex in seconds; sinks, widens and fades, never suddenly.
 *   4. THE HIGH TRAFFIC of the day: the same for the same seed, across the
 *      sky near the field, at airliner heights and speeds.
 *   5. THE COST and the wiring: capped places, one draw call a trail, no
 *      per-frame buffer, raw shaders, lazy, precached.
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const path = (p) => new URL(p, root);
const text = (p) => readFileSync(path(p), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} contrails: ${name}${detail ? ' -- ' + detail : ''}`);
};
const R = await import(path('src/features/contrails/rules.js').href);

/* ---- 1. when ---- */
{
  ok('none low down: nothing at 3,000 m or 6,000 m however cold it is', R.forms(3000, -60) === 0 && R.forms(6000, -60) === 0 && R.forms(1000) === 0);
  let level = 0;
  for (let h = 6000; h < 13000 && !level; h += 10) if (R.forms(h) >= 0.5) level = h;
  ok('in the standard atmosphere they start at about 8,000 m and are full by 9,000', R.forms(7500) === 0 && level > 7900 && level < 8500 && R.forms(9000) > 0.99, `half-formed at ${level} m; 8,000 m ${R.forms(8000).toFixed(2)}, 8,500 m ${R.forms(8500).toFixed(2)}`);
  ok('it is the cold that makes them: -40 C about half, -36 C none, -43 C all', R.forms(10000, -36) === 0 && R.forms(10000, -43) === 1 && R.forms(10000, -39.5) > 0.3 && R.forms(10000, -39.5) < 0.7);
  ok('a warm day lifts the level (ISA+12: none at 9,000 m), a cold one lowers it', R.forms(9000, R.isaC(9000) + 12) === 0 && R.forms(7600, R.isaC(7600) - 10) > 0.9);
}

{
  ok('none far above the airliners: full at 13,000 m and at 16,000, gone by 19,500 however cold', R.forms(13000) > 0.99 && R.forms(16000) > 0.99 && R.forms(19500) === 0 && R.forms(25000, -80) === 0);
  const src = text('src/features/contrails.js');
  ok('a trail is placed through the mesh\'s own matrix (the World Map moves the scene for the draw)', /modelMatrix \* vec4\(c, 1\.0\)/.test(src));
  ok('the wing\'s vortex is worked out from the span the types really have (aero.wingSpan)', /type\.aero\.wingSpan/.test(src) && !/aero\.span\b/.test(src));
}

/* ---- 2. how long ---- */
{
  const dry = R.upperAir({ cloud: 0 }, 12345);
  const again = R.upperAir({ cloud: 0 }, 12345);
  ok('the day is fixed by the weather and its seed', dry.life === again.life && dry.humid === again.humid);
  let short = 0;
  let long = 0;
  let longClear = 0;
  let least = Infinity;
  let most = 0;
  const N = 2000;
  for (let s = 1; s <= N; s++) {
    const clear = R.upperAir({ cloud: 0.05 }, s * 7919);
    const wet = R.upperAir({ cloud: 0.85, deck: 0.8 }, s * 7919);
    if (!clear.persistent) short++;
    else longClear++;
    if (wet.persistent) long++;
    least = Math.min(least, clear.life, wet.life);
    most = Math.max(most, clear.life, wet.life);
  }
  ok('a clear day is nearly always a day of short trails; a cloudy one nearly always of long ones', short / N > 0.8 && longClear > 0 && long / N > 0.8, `clear: ${((100 * short) / N).toFixed(0)}% short; cloudy: ${((100 * long) / N).toFixed(0)}% long`);
  ok('short is 5 to 16 seconds, long is 40 seconds to 7 minutes', least >= 5 && most <= 421 && most > 200, `${least.toFixed(1)} s to ${most.toFixed(0)} s`);
  const a = R.upperAir({ cloud: 0.2 }, 99);
  const b = R.upperAir({ cloud: 0.9 }, 99);
  ok('on the same seed, more cloud about means a longer, wider trail', b.life > a.life && b.spread >= a.spread);
}

/* ---- 3. how it ages ---- */
{
  const day = { life: 300, spread: 0.3, speed: 230 };
  ok('it starts a little behind the engine: nothing for the first 30 m, all there by 70 m', R.opacity(25 / 230, day) === 0 && R.opacity(70 / 230, day) > 0.8, `gap ${R.GAP_M} m`);
  ok('four engines: each side\'s pair is wound into one line (its wing\'s vortex) within 9 s; the two sides stay apart', Math.abs(R.lateral(9, 13, 0) - 9) < 1e-9 && Math.abs(R.lateral(18, 13, 0) - 18) < 1e-9 && R.lateral(9, 13, 9) === 13 && R.lateral(18, 13, 9) === 13 && R.lateral(-9, 13, 9) === -13 && R.lateral(0, 13, 9) === 0);
  let mono = true;
  for (let t = 0; t < 400; t += 1) if (R.halfWidth(t + 1, 0.3) <= R.halfWidth(t, 0.3) || R.sink(t + 1) < R.sink(t)) mono = false;
  ok('it only widens and sinks: 1 m at the engine, about 6 m at 10 s, tens of metres after minutes; down 90 m at most', mono && R.halfWidth(0, 0.3) < 1 && R.halfWidth(10, 0.3) > 5 && R.halfWidth(10, 0.3) < 9 && R.halfWidth(240, 0.3) > 30 && R.halfWidth(240, 0.3) < 60 && R.sink(1000) <= 90 && R.sink(60) > 40, `${R.halfWidth(10, 0.3).toFixed(1)} m at 10 s, ${R.halfWidth(240, 0.3).toFixed(0)} m at 4 min`);
  ok('the two lines of a twin (12 m apart) have run into one by a minute', R.halfWidth(60, 0.3) > 12);
  let jump = 0;
  for (let t = 0.5; t < 320; t += 0.25) jump = Math.max(jump, Math.abs(R.opacity(t + 0.25, day) - R.opacity(t, day)));
  ok('it thins as it widens and is gone at the end of its life, never suddenly', R.opacity(20, day) > R.opacity(120, day) && R.opacity(120, day) > R.opacity(250, day) && R.opacity(300, day) === 0 && jump < 0.02, `biggest step in a quarter second ${jump.toFixed(4)}`);
  const dry = { life: 9, spread: 0.05, speed: 230 };
  ok('in dry air it is a stub: all there at 2 s, gone by 9 s (two kilometres)', R.opacity(2, dry) > 0.4 && R.opacity(9, dry) === 0);
  ok('the places along a trail cover its whole life: 45 m apart for a stub, never more than 1,500 m', R.spacing(230, 9, 192) === 45 && R.spacing(230, 300, 192) * 186 >= 230 * 300 - 1 && R.spacing(250, 5000, 192) === 1500);
}

/* ---- 4. the high traffic ---- */
{
  const a = R.crossings(4242, 3);
  const b = R.crossings(4242, 3);
  ok('the same day has the same traffic', JSON.stringify(a) === JSON.stringify(b) && a.length === 3);
  let good = true;
  let nearest = Infinity;
  let farthest = 0;
  for (let s = 1; s < 300; s++) {
    for (const c of R.crossings(s * 104729, 3)) {
      if (Math.abs(Math.hypot(c.dx, c.dz) - 1) > 1e-9 || c.alt < 9600 || c.alt > 11400 || c.speed < 225 || c.speed > 250) good = false;
      // Its closest pass to the middle: the foot of the perpendicular.
      const t = -(c.x * c.dx + c.z * c.dz);
      const d = Math.hypot(c.x + c.dx * t, c.z + c.dz * t);
      nearest = Math.min(nearest, d);
      farthest = Math.max(farthest, d);
      if (c.t0 < 0 || c.t0 > (2 * c.reach) / 225) good = false;
    }
  }
  ok('airliners: 9,600 to 11,400 m, 225 to 250 m/s, passing 2.5 to 13.5 km from the field', good && nearest >= 2499 && farthest <= 13501, `${nearest.toFixed(0)} to ${farthest.toFixed(0)} m`);
  const first = R.crossings(77, 2)[0];
  ok('the first is already well on its way in as the flight starts (a line in the sky from the first frame)', first.t0 * 235 > 0.25 * 2 * first.reach && first.t0 * 235 < 0.6 * 2 * first.reach);
}

/* ---- 5. the cost and the wiring ---- */
{
  const src = text('src/features/contrails.js');
  ok('the shader is built from the rules\' own numbers', src.includes('${MERGE_S[0].toFixed(1)}') && src.includes('${SINK_M.toFixed(1)}') && src.includes('${CORE_M.toFixed(2)}') && src.includes('${STIR_M.toFixed(2)}') && src.includes('GAP_M / own.speed') && src.includes('6.4 / halfW') && text('src/features/contrails/rules.js').includes('6.4 / halfWidth'));
  const points = Number((src.match(/const POINTS = (\d+);/) || [])[1]);
  const trails = (src.match(/export const TRAILS = Object\.freeze\(\{ low: (\d+), medium: (\d+), high: (\d+), ultra: (\d+) \}\)/) || []).slice(1).map(Number);
  ok('capped: 192 places a trail, 3 trails on Low and 6 at most', points === 192 && trails.length === 4 && trails[0] === 3 && Math.max(...trails) === 6, `${points} places; trails ${trails.join(', ')}`);
  ok('one draw call a trail: one mesh on the one shared ribbon, its places in a small float texture', (src.match(/new THREE\.Mesh\(S\.geo, mat\)/g) || []).length === 1 && (src.match(/S\.geo = ribbon\(\)/g) || []).length === 1 && src.includes('new THREE.DataTexture(data, POINTS, 3, THREE.RGBAFormat, THREE.FloatType)'));
  const tick = src.slice(src.indexOf('function tick('), src.indexOf('S.others = [];'));
  const feed = src.slice(src.indexOf('function feed('), src.indexOf('function freeTrail('));
  ok('nothing is allocated in a frame with no new aircraft (no new, no array or object literal in the frame\'s code)', !/new THREE\.|new Float32Array|\.clone\(\)|\.slice\(|\.map\(|\.filter\(/.test(feed) && (tick.match(/new\w*\(|\.clone\(\)|\.map\(|\.filter\(/g) || []).every((m) => m === 'newSource('), `in tick: ${(tick.match(/new\w*\(|\.clone\(\)|\.map\(|\.filter\(/g) || []).join(' ') || 'none'}`);
  ok('a frame with no new place uploads nothing: the newest end is uniforms, the texture is marked only in push()', (src.match(/tex\.needsUpdate = true/g) || []).length === 2 && feed.includes('u.uNow.value.set(') && !feed.includes('needsUpdate'));
  ok('raw GLSL 3 shaders (no relink when the lights change), writing no depth', (src.match(/new THREE\.RawShaderMaterial\(/g) || []).length === 2 && !/new THREE\.(ShaderMaterial|Mesh\w+Material)\(/.test(src) && (src.match(/glslVersion: THREE\.GLSL3/g) || []).length === 2 && src.includes('depthWrite: false'));
  ok('a line thinner than a pixel is drawn a pixel wide and that much fainter (steady, no crawl)', src.includes('float least = dist * uClock.z * 0.8;') && src.includes('* (halfW / w)'));
  ok('a new flight starts a new day (startMode and stop both clear it)', src.includes('startMode: newFlight') && src.includes('stop: newFlight'));
  const sw = text('sw.js');
  ok('sw.js precaches the code', sw.includes("'src/features/contrails.js'") && sw.includes("'src/features/contrails/rules.js'"));
  ok('one line of features/index.js', text('src/features/index.js').includes("import './contrails.js';"));
  const seen = new Set();
  const queue = ['src/main.js'];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    let s = '';
    try {
      s = text(f);
    } catch (e) {
      continue;
    }
    for (const m of s.matchAll(/^\s*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) queue.push(new URL(m[1], new URL(f, 'http://x/')).pathname.slice(1));
  }
  ok('nothing in the first load imports it', ![...seen].some((f) => /features\/contrails/.test(f)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
