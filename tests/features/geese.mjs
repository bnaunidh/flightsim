/**
 * GEESE AT DAWN AND DUSK (src/features/skein/plan.js): when they fly, which way, the line along
 * the coast, the shape of a skein, the wingbeats, and giving way. Sums only; nothing is drawn.
 *   node tests/features/geese.mjs
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = await import(join(ROOT, 'src/features/skein/plan.js'));
const { GEESE } = P;
let pass = 0;
let fail = 0;
const ok = (c, m, d = '') => {
  if (c) pass++;
  else {
    fail++;
    console.log(`FAIL ${m}${d ? ` -- ${d}` : ''}`);
  }
};
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* ---- when, and which way ---- */
ok(P.strength(0) === 1 && P.strength(7.9) === 1 && P.strength(-7.9) === 1, 'they fly while the sun is within 8 degrees of the horizon, above it or below');
ok(P.strength(10.1) === 0 && P.strength(-10.1) === 0 && P.strength(62) === 0 && P.strength(-14) === 0, 'not by day, not at night');
{
  let mono = true;
  for (let e = 8; e < 10; e += 0.1) if (P.strength(e + 0.1) > P.strength(e) + 1e-9) mono = false;
  ok(mono && P.strength(9) > 0.1 && P.strength(9) < 0.9, 'and they thin out over two degrees, not at a stroke');
}
ok([8, 9, 10, 11, 0, 1].every((m) => P.season(m) === -1), 'south in autumn and winter (September to February)');
ok([2, 3, 4].every((m) => P.season(m) === 1), 'north in spring (March to May)');

/* ---- the line along the coast ---- */
const island = (x, z) => 60 - Math.hypot(x, z * 0.6) / 40; // an island longer north to south: the shore 2.4 km east, 4 km north
const env = { heightAt: island, runways: [{ cx: 0, cz: 0, length: 1800, headingDeg: 90 }, { cx: -300, cz: 1500, length: 1200, headingDeg: 20 }] };
for (const side of [1, -1]) {
  const r = P.coastRoute(env, { x: 0, z: 0 }, side);
  ok(r.clear, `${side > 0 ? 'east' : 'west'}: a line is found clear of both runways' flight paths`, `pushed ${r.push} m`);
  let inPath = 0;
  let overLand = 0;
  let offshoreMin = Infinity;
  let kink = 0;
  let last = null;
  const o = {};
  for (let s = 0; s <= r.length; s += 50) {
    P.routeAt(r, s, o);
    if (P.inFlightPath(o.x, o.z, env.runways)) inPath++;
    if (island(o.x, o.z) > 0) overLand++;
    // how far off the coast, where there is coast abeam
    if (Math.abs(o.z) < 3500) {
      const shore = 2400 * Math.sqrt(Math.max(0, 1 - (o.z * 0.6 / 2400) ** 2));
      offshoreMin = Math.min(offshoreMin, side * o.x - shore);
    }
    if (last) {
      const turn = Math.abs(Math.atan2(o.fx * last.fz - o.fz * last.fx, o.fx * last.fx + o.fz * last.fz));
      kink = Math.max(kink, turn);
    }
    last = { fx: o.fx, fz: o.fz };
  }
  ok(inPath === 0, 'no point of it is within 5 km of a runway end and 1 km of its centre line', `${inPath}`);
  ok(overLand === 0 && offshoreMin > 300, 'it keeps off the coast, over the sea', `${overLand} over land, nearest ${offshoreMin.toFixed(0)} m off`);
  ok(kink < 0.06, 'and bends gently (under 3.5 degrees in 50 m)', `${((kink * 180) / Math.PI).toFixed(2)} deg`);
  ok(Math.abs(r.z[0] - -GEESE.span) < 1 && Math.abs(r.z[r.n - 1] - GEESE.span) < 1 && r.length > 2 * GEESE.span, 'north to south, 14 km either way of where you are');
  const a = P.routeAt(r, 100, {});
  ok(a.fz > 0.5, 'its own way is south');
}
{
  const sea = P.coastRoute({ heightAt: () => -30, runways: [] }, { x: 500, z: 0 }, 1);
  ok(sea.clear && Math.abs(sea.x[0] - 3500) < 1, 'no land at all: a straight line, still');
}

/* ---- the game's own runways, on every map: the main strip carries no heading of its own (it is 09/27) ---- */
{
  const M = await import(join(ROOT, 'src/world/maps.js'));
  const T = await import(join(ROOT, 'src/world/terrain.js'));
  let notClear = 0;
  let inPath = 0;
  let lines = 0;
  const a = {};
  const o = {};
  const sk = P.newSkein();
  for (const m of M.MAPS) {
    T.applyMap(m.id);
    const A = T.AIRPORT;
    const given = [A.runway, A.runway2].filter(Boolean);
    // (the check's own idea of where they lie, from the airport's plan)
    const real = given.map((r) => ({ cx: r.cx, cz: r.cz, length: r.length, headingDeg: r === A.runway ? A.headingDeg ?? 90 : r.headingDeg }));
    for (const side of [1, -1]) {
      const r = P.coastRoute({ heightAt: T.groundHeightAt, runways: given }, { x: given[0].cx, z: given[0].cz }, side);
      lines++;
      if (!r.clear) notClear++;
      // where the skeins really are: to one side of the line by their own share, for thirty flights
      for (let seed = 1; seed <= 30; seed++) {
        for (let k = 0; k < P.skeinCount(r); k++) {
          P.skeinAlong(r, seed, k, seed * 41, a);
          P.makeSkein(sk, seed, k, a.lap);
          P.routeAt(r, a.s, o);
          for (const d of [1, -1]) if (P.inFlightPath(o.x - o.fz * d * sk.lateral, o.z + o.fx * d * sk.lateral, real)) inPath++;
        }
      }
    }
  }
  ok(lines >= 40 && notClear === 0, 'on every map, down either side: a line clear of the runways', `${notClear} of ${lines} not clear`);
  ok(inPath === 0, 'and no skein, wherever it flies beside its line, is in a runway\'s flight path', `${inPath}`);
  const run = read('src/features/skein/run.js');
  ok(/modelViewMatrix \* vec4\(aP\.xyz/.test(run) && !/= viewMatrix \* vec4\(aP/.test(run), 'they are drawn where they are when the draw\'s origin has moved (World Map)');
  ok(/S\.inSight === 0 && \(/.test(run) && /S\.fade \* _a\.edge/.test(run), 'a new line only while none is in sight, and its skeins come by degrees');
}

/* ---- skeins along it ---- */
const route = P.coastRoute(env, { x: 0, z: 0 }, 1);
const K = P.skeinCount(route);
ok(K >= 6 && K <= 12, 'a few skeins strung along it', `${K}`);
{
  // from any point on the line: how many are within sight, over ten minutes
  let none = 0;
  let one = 0;
  let two = 0;
  let more = 0;
  const o = {};
  const a = {};
  const eye = P.routeAt(route, route.length / 2, {});
  for (let t = 0; t < 1200; t += 2) {
    let n = 0;
    for (let k = 0; k < K; k++) {
      P.skeinAlong(route, 7, k, t, a);
      P.routeAt(route, a.s, o);
      if (Math.hypot(o.x - eye.x, o.z - eye.z) < GEESE.see) n++;
    }
    if (n === 0) none++;
    else if (n === 1) one++;
    else if (n === 2) two++;
    else more++;
  }
  const tot = none + one + two + more;
  ok((one + two + more) / tot > 0.9, 'on the line there is nearly always a skein in sight', `${((100 * (one + two + more)) / tot).toFixed(0)}%`);
  ok((two + more) / tot > 0.15 && more / tot < 0.5, 'sometimes a second far off', `two or more ${((100 * (two + more)) / tot).toFixed(0)}%, three ${((100 * more) / tot).toFixed(0)}%`);
  // each moves at a goose's pace, the same way
  P.skeinAlong(route, 7, 2, 100, a);
  const s0 = a.s;
  P.skeinAlong(route, 7, 2, 101, a);
  ok(Math.abs((a.s - s0) - GEESE.speed * route.length / (K * GEESE.gap)) < 0.01 && GEESE.speed > 13 && GEESE.speed < 20, 'at a goose\'s pace (about 60 km/h)', `${(a.s - s0).toFixed(2)} m/s`);
  P.skeinAlong(route, 7, 2, 0, a);
  ok(a.edge >= 0 && a.edge <= 1, 'coming and going only at the line\'s far ends');
}

/* ---- the shape of a skein ---- */
{
  const shapes = { V: 0, J: 0, line: 0 };
  const sizes = [];
  const alts = [];
  let unequal = 0;
  let bad = 0;
  let minGap = Infinity;
  const b = {};
  const sk = P.newSkein();
  for (let k = 0; k < 300; k++) {
    P.makeSkein(sk, 99, k, 0);
    shapes[sk.shape]++;
    sizes.push(sk.n);
    alts.push(sk.alt);
    const nShort = sk.n - 1 - sk.nLong;
    if (nShort !== sk.nLong) unequal++;
    // every follower is behind the leader, the long arm on its side, the short arm on the other
    for (let i = 1; i < sk.n; i++) {
      const back = sk.slot[i * 3];
      const side = sk.slot[i * 3 + 1];
      if (back <= 0.5) bad++;
      if (i <= sk.nLong ? side * sk.longSide < 0 : side * sk.longSide > 0) bad++;
    }
    // no two birds in one place
    for (let i = 0; i < sk.n; i++) {
      for (let j = i + 1; j < sk.n; j++) {
        const d = Math.hypot(sk.slot[i * 3] - sk.slot[j * 3], sk.slot[i * 3 + 1] - sk.slot[j * 3 + 1]);
        minGap = Math.min(minGap, d);
      }
    }
    // an arm is a line: its birds lie within a few metres of the straight line from the leader to its last bird
    for (const [from, count] of [[1, sk.nLong], [1 + sk.nLong, nShort]]) {
      if (count < 4) continue;
      const e = (from + count - 1) * 3;
      const ex = sk.slot[e];
      const ey = sk.slot[e + 1];
      const el = Math.hypot(ex, ey);
      for (let j = 0; j < count; j++) {
        const i = (from + j) * 3;
        const off = Math.abs(sk.slot[i] * ey - sk.slot[i + 1] * ex) / el;
        if (off > 0.06 * el + 1.5) bad++;
      }
      const ang = (Math.atan2(Math.abs(ey), ex) * 180) / Math.PI;
      if (ang < 14 || ang > 42) bad++;
    }
  }
  ok(Math.min(...sizes) >= 15 && Math.max(...sizes) <= 40 && new Set(sizes).size > 15, '15 to 40 birds', `${Math.min(...sizes)}..${Math.max(...sizes)}`);
  ok(Math.min(...alts) >= 150 && Math.max(...alts) <= 600 && Math.max(...alts) - Math.min(...alts) > 350, 'at 150 to 600 m', `${Math.min(...alts).toFixed(0)}..${Math.max(...alts).toFixed(0)} m`);
  ok(shapes.V > 120 && shapes.J > 25, 'true V and J shapes', JSON.stringify(shapes));
  ok(unequal > 270, 'the arms unequal (as they nearly always are)', `${unequal}/300`);
  ok(bad === 0, 'each arm a line trailing back from the leader at 14 to 42 degrees', `${bad}`);
  ok(minGap > 1.2, 'no two birds in one place (a wingspan apart at least)', `${minGap.toFixed(2)} m`);

  // wingbeats: close to each other, not in step
  P.makeSkein(sk, 99, 3, 0);
  const hz = [...sk.hz.subarray(0, sk.n)];
  ok(Math.min(...hz) > GEESE.beat * 0.95 && Math.max(...hz) < GEESE.beat * 1.05 && new Set(hz.map((h) => h.toFixed(3))).size > sk.n * 0.8, 'every bird beats near 3.3 a second, each at its own rate', `${Math.min(...hz).toFixed(2)}..${Math.max(...hz).toFixed(2)} Hz`);
  let inStep = 0;
  for (const t of [0, 13.7, 61.2, 200.4]) {
    for (let i = 1; i < sk.n; i++) {
      const a = P.birdAt(sk, i, t, {}).beat;
      const c = P.birdAt(sk, i - 1, t, {}).beat;
      let d = Math.abs(a - c);
      d = Math.min(d, 1 - d);
      if (d < 0.004) inStep++;
    }
  }
  ok(inStep <= 2, 'neighbours are not in step', `${inStep} pairs within 0.4% of a beat`);
  let jump = 0;
  for (let i = 0; i < sk.n; i++) {
    let last = P.birdAt(sk, i, 50, {}).beat;
    for (let t = 50.01; t < 52; t += 0.01) {
      const v = P.birdAt(sk, i, t, {}).beat;
      const d = (v - last + 1) % 1;
      if (d > 0.05) jump++;
      last = v;
    }
  }
  ok(jump === 0, 'a beat runs evenly (no bird skips part of one)', `${jump}`);

  // changing place
  P.makeSkein(sk, 99, 3, 0, 0);
  let swaps = 0;
  let leaders = new Set([0]);
  let far = 0;
  let prev = [];
  for (let i = 0; i < sk.n; i++) prev.push(P.birdAt(sk, i, 0, {}));
  let minPass = Infinity;
  for (let t = 0; t < 900; t += 0.1) {
    const before = sk.swaps;
    P.advance(sk, t);
    if (sk.swaps > before) swaps++;
    for (let i = 0; i < sk.n; i++) {
      const p = P.birdAt(sk, i, t, {});
      if (Math.hypot(p.back - prev[i].back, p.side - prev[i].side, p.up - prev[i].up) > 0.8) far++;
      prev[i] = { back: p.back, side: p.side, up: p.up };
      if (sk.perm[i] === 0) leaders.add(i);
    }
    if (sk.swapA >= 0) {
      const a = P.birdAt(sk, sk.swapA, t, {});
      const c = P.birdAt(sk, sk.swapB, t, {});
      minPass = Math.min(minPass, Math.hypot(a.back - c.back, a.side - c.side, a.up - c.up));
    }
  }
  ok(swaps >= 18 && swaps <= 60, 'birds change place now and then (every 20 to 40 s)', `${swaps} in 15 minutes`);
  ok(leaders.size >= 2, 'and the lead changes', `${leaders.size} leaders`);
  ok(far === 0, 'smoothly: no bird moves more than 0.8 m in a tenth of a second', `${far}`);
  ok(minPass > 1.0, 'passing beside each other, not through', `${minPass.toFixed(2)} m`);
  ok(new Set(sk.perm.subarray(0, sk.n)).size === sk.n, 'every place still has one bird');
}

/* ---- giving way ---- */
{
  const run = (speed, from, dy, dx = 0) => {
    const sk = P.makeSkein(P.newSkein(), 5, 2, 0);
    const c = { x: 0, y: 300, z: 0, vx: 0, vz: GEESE.speed };
    const ac = { x: dx, y: 300 + dy, z: from, vx: 0, vy: 0, vz: -speed };
    let min = Infinity;
    let lowest = Infinity;
    let fastest = 0;
    const b = {};
    let last = { ...sk.off };
    for (let t = 0; t < 60; t += 1 / 30) {
      c.z += GEESE.speed / 30;
      ac.z -= speed / 30;
      P.giveWay(sk, c, ac, 1 / 30);
      fastest = Math.max(fastest, Math.hypot(sk.off.x - last.x, sk.off.z - last.z) * 30);
      last = { ...sk.off };
      for (let i = 0; i < sk.n; i++) {
        P.birdAt(sk, i, t, b);
        const x = c.x + sk.off.x + b.side;
        const y = c.y + sk.off.y + b.up;
        const z = c.z + sk.off.z - b.back;
        min = Math.min(min, Math.hypot(ac.x - x, ac.y - y, ac.z - z));
        lowest = Math.min(lowest, y);
      }
    }
    return { min, lowest, fastest, off: Math.hypot(sk.off.x, sk.off.y, sk.off.z) };
  };
  const a = run(60, 2500, 0);
  ok(a.min > 150, 'an aeroplane flying straight at them at their height: they are out of its way', `nearest bird ${a.min.toFixed(0)} m`);
  ok(a.fastest <= GEESE.dodge + 0.5, 'at no more than a frightened bird\'s pace', `${a.fastest.toFixed(1)} m/s`);
  const j = run(240, 4000, 20, 30);
  ok(j.min > 120, 'a jet at 240 m/s likewise', `nearest bird ${j.min.toFixed(0)} m`);
  const hi = run(60, 2500, 500);
  ok(hi.off < 1, 'one passing 500 m above does not move them', `${hi.off.toFixed(1)} m`);
  const side = run(60, 2500, 0, 900);
  ok(side.off < 1, 'nor one 900 m to the side', `${side.off.toFixed(1)} m`);
  ok(a.lowest >= GEESE.floor - 3, 'they never go below 70 m', `${a.lowest.toFixed(0)} m`);
  // afterwards they go back to their line
  const sk = P.makeSkein(P.newSkein(), 5, 2, 0);
  sk.off.x = 200;
  sk.off.y = -60;
  const c = { x: 0, y: 300, z: 0, vx: 0, vz: GEESE.speed };
  for (let t = 0; t < 120; t += 0.1) P.giveWay(sk, c, null, 0.1);
  ok(Math.hypot(sk.off.x, sk.off.y, sk.off.z) < 0.5, 'and afterwards they come back to their line');
}

/* ---- the picture, the files, the rules ---- */
{
  const path = 'assets/models/real/geese/geese.webp';
  ok(existsSync(join(ROOT, path)), `${path} exists`);
  const size = statSync(join(ROOT, path)).size;
  ok(size < 60_000, `${path} is ${size} B (cap 60,000)`);
  const lic = read('assets/models/LICENSES.md');
  const url = 'https://commons.wikimedia.org/wiki/File:Canada_geese_(6701322403).jpg';
  ok(lic.includes('real/geese/geese.webp') && lic.includes(url) && /public domain/i.test(lic), 'LICENSES.md has its row: a real photograph, public domain, its source');
  ok(read('src/ui/credits.js').includes(url), 'the Credits screen credits the photograph');
  ok(read('tools/geese/build_atlas.py').includes(url), 'the tool that cut it names its source');
  const later = read('src/features/later.js');
  ok(/import '\.\/geese\.js';/.test(later) && !/geese|skein/.test(read('src/features/index.js')) && !/geese|skein/.test(read('src/main.js')), 'the door comes with features/later.js, not with the first load');
  const door = read('src/features/geese.js');
  ok(/import\('\.\/skein\/run\.js'\)/.test(door) && /sunElev\) < 11/.test(door) && !/from '\.\/skein\//.test(door), 'the door fetches the rest only when the sun is near the horizon');
  ok(gzipSync(door).length < 900, `the door is small (${gzipSync(door).length} B gzipped)`);
  const run = read('src/features/skein/run.js');
  ok(/warmShadersAsync\(/.test(run), 'the program is made by the warm-up, before a bird is in sight');
  ok(/new THREE\.Mesh\(g, m\)/.test(run) && (run.match(/new THREE\.Mesh\(/g) || []).length === 1, 'every bird of every skein is one draw call');
  const sw = read('sw.js');
  for (const f of ['geese.js', 'skein/plan.js', 'skein/run.js']) ok(sw.includes(`'src/features/${f}'`), `sw.js lists src/features/${f}`);
  const code = run + door + read('src/features/skein/plan.js');
  ok(!/from '[^']*bird-strike/.test(code) && !/\.damage|addObstacle|engineFail|crash\(|strike\(/.test(code), 'they touch no damage: bird-strike.js alone decides a strike');
  ok(!/notify\(|achievement|toast|minimap/i.test(code), 'no pop-up, no marker, no achievement');
  const bs = read('src/features/bird-strike.js');
  ok(!/geese|skein/.test(bs), 'bird-strike.js knows nothing of them');
}

console.log(`geese: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
