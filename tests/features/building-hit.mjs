/**
 * A building hit (features/breakup/building.js): fly into a wall and it breaks apart a bit.
 *   PATH=/opt/homebrew/bin:$PATH node tests/features/building-hit.mjs
 */
import { readFileSync } from 'node:fs';
const src = new URL('../../src/', import.meta.url).href;
const THREE = await import(src + 'vendor/three.module.js');
const B = await import(src + 'features/breakup/building.js');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

// A house 10 x 8 x 7 m standing on ground at 12 m; the aeroplane goes into its west wall at 60 m/s, heading east and a little down.
const ob = { x0: 100, x1: 110, z0: 50, z1: 58, y0: 12, y1: 19, what: 'You flew into a building' };
const ground = () => 12;
const point = { x: 100.2, y: 15, z: 53 };
const vel = { x: 60, y: -6, z: 4 };
ok('which: a house, a terminal, a hangar are buildings; a tree, a mast, the flyover, the sea are not',
  B.isBuilding(ob) && B.isBuilding({ ...ob, what: 'You flew into the terminal' }) && B.isBuilding({ ...ob, what: 'You flew into a hangar' })
  && !B.isBuilding({ ...ob, what: 'You flew into a tree' }) && !B.isBuilding({ ...ob, what: 'You flew into a floodlight mast' })
  && !B.isBuilding({ ...ob, what: 'You flew into the flyover' }) && !B.isBuilding({ ...ob, what: 'You flew into the sea' }));
const f = B.faceOf(ob, point.x, point.z);
ok('the face struck: the west wall, facing west', f.nx === -1 && f.nz === 0 && f.px === 100, JSON.stringify(f));
const plan = B.planHit(ob, point, vel, { n: B.CHUNKS.high, seed: 7, ground });
const g = plan.gap;
ok('the gap: on the wall struck, inside it, the size of a hole and not the whole wall', g.x === 100 && g.z >= 50 && g.z <= 58 && g.w >= 3 && g.w <= 8 * 0.7 + 1e-9 && g.h >= 2.6 && g.y - g.h / 2 >= 12 && g.y + g.h / 2 <= 19, JSON.stringify(g));
ok('chunks: the quality\'s number, a few of them big', plan.chunks.length === B.CHUNKS.high && plan.chunks.some((c) => c.sx > 1.1) && plan.chunks.every((c) => c.sx < 2.5), `${plan.chunks.length} chunks`);
// Thrown out of the wall struck (west), fall, land on the ground, slide to a stop, stay.
const o = { x: 0, y: 0, z: 0, ang: 0 };
let out = 0;
let under = 0;
let still = 0;
let far = 0;
for (const c of plan.chunks) {
  for (let t = 0; t <= 8; t += 0.05) {
    B.chunkAt(c, t, o);
    if (o.y < 12 + c.sy / 2 - 0.02) under++;
  }
  B.chunkAt(c, 6, o);
  const a = { ...o };
  B.chunkAt(c, 9, o);
  if (Math.hypot(o.x - a.x, o.z - a.z) < 0.02 && o.y === a.y) still++;
  if (o.x < 100) out++;
  far = Math.max(far, Math.hypot(o.x - 100, o.z - 53));
}
ok('chunks: out of the wall it struck, never through the ground, at rest within seconds, in a heap at its foot', out === plan.chunks.length && under === 0 && still === plan.chunks.length && far < 45, `${out} out, ${under} under, ${still} still, furthest ${far.toFixed(1)} m`);
const again = B.planHit(ob, point, vel, { n: B.CHUNKS.high, seed: 7, ground });
ok('the replay: the same seed is the same hit, to the digit', JSON.stringify(again) === JSON.stringify(plan));
// The pool: one InstancedMesh for every chunk, one gap mesh a hit, nothing before the hit time.
const parent = new THREE.Group();
const H = new B.BuildingHits(parent, 'high');
const dusts = [];
const fx = { dust: (...a) => dusts.push(a) };
H.hit(ob, point, vel, { t0: 10, seed: 7, ground, fx });
H.pose(9.5);
const inst = parent.children.filter((c) => c.isInstancedMesh);
const gaps = parent.children.filter((c) => c.name === 'building-hit:gap');
ok('before the hit (the replay scrubbed back): no chunks, no gap', inst.length === 1 && !inst[0].visible && gaps.every((m) => !m.visible));
H.pose(10.4);
ok('after it: the chunks drawn in one call, the gap in the wall, plaster dust (breakup\'s recorded fx)', inst[0].visible && gaps.filter((m) => m.visible).length === 1 && dusts.length >= 3 && dusts.every((d) => d[5] && d[5][0] > 0.4), `${dusts.length} dust bursts`);
// A third hit takes the oldest's place.
H.hit(ob, point, vel, { t0: 20, seed: 8, ground, fx });
H.hit(ob, point, vel, { t0: 30, seed: 9, ground, fx });
ok('the pool: two hits kept, a third takes the oldest\'s place (no growth)', H.hits.length === B.KEEP && parent.children.length === 1 + B.KEEP && inst[0].count === B.CHUNKS.high * B.KEEP);
H.clear();
H.pose(40);
ok('a new flight: all gone', !inst[0].visible && gaps.every((m) => !m.visible));
// Flash-safe: nothing emissive, nothing additive.
ok('flash-safe: no emissive and no additive material (a gap is dark, not a light)', parent.children.every((c) => !(c.material.emissive && c.material.emissive.getHex()) && c.material.blending === THREE.NormalBlending));
// Wired into the crash flow, lazily.
const bk = readFileSync(new URL('../../src/features/breakup.js', import.meta.url), 'utf8');
ok('breakup.js: a crash into a building\'s wall breaks it, the module fetched lazily, posed in the replay', /buildingHit\(sim, ob, world, vel/.test(bk) && /import\('\.\/breakup\/building\.js'\)/.test(bk) && /S\.bldg\.pose\(S\.rec\.t0 \+ t\)/.test(bk) && !/^import .*building\.js/m.test(bk));
const ph = readFileSync(new URL('../../src/aircraft/physics.js', import.meta.url), 'utf8');
ok('physics.js: flying level into a wall is a crash, not a knock (the speed INTO the face counts, not only the speed down)', /glancingBlow\(hp, world, world\.y, hit\.what, hit\)/.test(ph) && /closing = Math\.max\(closing, into, 0\)/.test(ph));
const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
ok('sw.js precaches it', sw.includes("'src/features/breakup/building.js'"));
H.dispose();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
