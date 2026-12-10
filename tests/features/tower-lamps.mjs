/**
 * The red aviation lights on a city's towers (world/skyline.js), in node:
 *
 *   /opt/homebrew/bin/node tests/features/tower-lamps.mjs [--quiet]
 *
 * The owner, 2026-12-08: "the red lights in the towers in the city are out". They were there, but a
 * 1.4 m cube each (under a pixel from 600 m), dark one second in two, tone-mapped to a pale orange,
 * floating over the middle of towers whose mast is off to one side -- and on the World Map nobody
 * drove any town's but the hub's. Held here:
 *
 *   - every tall tower has a lamp, a town's tallest always, and each STANDS on the tower (something
 *     solid right under it), whichever of the six tower shapes it is and however the tower is turned
 *   - each has a halo that is never under a few pixels, red, not tone-mapped, dimmed by haze
 *   - lit at night, at dusk and sunset and under a low overcast; out by day
 *   - FLASH SAFETY: with Reduce flashing on (the default) they burn steady -- no change at all from
 *     frame to frame; off, the old slow blink (0.4 Hz, under 1 a second), between 45% and full, never dark
 *   - every map's own town and every World Map town is driven (scenery.js, worldmap/outstation.js)
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
  head: { appendChild() {} },
  documentElement: { classList: { toggle() {}, contains: () => false } },
};
global.window = global.window || { addEventListener() {}, devicePixelRatio: 1 };
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const quiet = process.argv.includes('--quiet');
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  if (!cond || !quiet) console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' -- ' + detail : ''}`);
};

const SRC = new URL('src/', root).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const S = await import(SRC + 'world/skyline.js');
const FS = await import(SRC + 'render/flash-safety.js');

/* A downtown of every shape: 14 towers (ranks 0, 1, 2 are the signature shapes), turned every way, on a slope. */
const towers = [];
for (let i = 0; i < 14; i++) {
  const q = (i * 0.137 + 0.05) % 1;
  towers.push({ x: 400 + (i % 5) * 90, z: -300 + Math.floor(i / 5) * 110, base: 12 + i * 1.5, top: 12 + i * 1.5 + 190 - i * 9, w: 30 + (i % 3) * 6, d: 26 + (i % 4) * 5, rot: i * 0.41, q });
}
const group = new THREE.Group();
const sky = S.addSkyline(group, towers, { name: 'test' });
group.updateMatrixWorld(true);
const lamps = group.getObjectByName('skyline-test-lamps');
const tall = sky.towers.filter((t) => t.top > 75).length;
ok('lamps: every tower an aeroplane must see has one', !!lamps && lamps.isInstancedMesh && lamps.count === tall && tall >= 10, `${lamps && lamps.count} lamps, ${tall} tall towers`);

// A small town's one tower, under the old 75 m line: its tallest is lit all the same.
{
  const g2 = new THREE.Group();
  S.addSkyline(g2, [{ x: 0, z: 0, base: 0, top: 62, w: 24, d: 20, rot: 0.3, q: 0.9 }, { x: 60, z: 0, base: 0, top: 50, w: 24, d: 20, rot: 0, q: 0.2 }], { name: 'small' });
  const l2 = g2.getObjectByName('skyline-small-lamps');
  ok("lamps: a small town's tallest tower is lit too", !!l2 && l2.count >= 1, `${l2 && l2.count}`);
}

// Each stands on the tower: straight down from the lamp's middle, something solid within a metre.
{
  const solids = [group.getObjectByName('skyline-test-glass'), group.getObjectByName('skyline-test-trim')];
  for (const m of solids) m.material.side = THREE.DoubleSide;
  const ray = new THREE.Raycaster();
  const m4 = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const off = [];
  let worst = 0;
  for (let i = 0; i < lamps.count; i++) {
    lamps.getMatrixAt(i, m4);
    p.setFromMatrixPosition(m4.premultiply(lamps.matrixWorld));
    ray.set(p, new THREE.Vector3(0, -1, 0));
    ray.far = 60;
    const hit = ray.intersectObjects(solids, false)[0];
    const gap = hit ? hit.distance - 0.7 : Infinity;
    if (Math.abs(gap) > worst) worst = Math.abs(gap);
    if (!(Math.abs(gap) < 0.35)) off.push(`#${i} ${gap.toFixed(1)} m`);
  }
  ok('lamps: each stands on its tower (not in the air beside the mast)', lamps.count > 0 && off.length === 0, off.length ? off.join(', ') : `worst ${worst.toFixed(2)} m`);
}

// The halo.
{
  const glow = sky.lampGlow;
  ok('halo: one point a lamp, drawn with the towers', !!glow && glow.isPoints && glow.geometry.attributes.position.count === lamps.count && glow.parent === lamps.parent);
  const gm = glow && glow.material;
  const sh = { vertexShader: '#include <fog_vertex>', fragmentShader: '#include <fog_fragment>' };
  if (gm) gm.onBeforeCompile(sh);
  const min = Number((/clamp\(gl_PointSize, ([\d.]+)/.exec(sh.vertexShader) || [])[1]);
  ok('halo: never under a few pixels, however far', min >= 3 && min <= 8, `${min} px`);
  ok('halo: red, added on, not tone-mapped, and haze dims it', !!gm && gm.color.r > 0.9 && gm.color.g < 0.15 && gm.color.b < 0.15 && gm.blending === THREE.AdditiveBlending && gm.toneMapped === false && gm.depthWrite === false && /1\.0 - fogFactor/.test(sh.fragmentShader));
  const lm = sky.lampMat;
  ok('lamp: red whatever the exposure (not tone-mapped to orange)', lm.toneMapped === false && lm.emissive.r > 0.9 && lm.emissive.g < 0.1 && lm.emissive.b < 0.1);
}

// Lit when it is dark.
const NIGHT = { isNight: true, time: 'night', cond: { cloud: 0 } };
const DAY = { isNight: false, time: 'day', cond: { cloud: 0.1 } };
{
  const run = (w, secs = 6) => {
    const seen = [];
    for (let f = 0; f < secs * 60; f++) {
      const k = sky.lampsLit ? sky.lampsLit(f / 60, w) : NaN;
      seen.push([k, sky.lampMat.emissiveIntensity, sky.lampGlow ? sky.lampGlow.visible : false, sky.lampGlow ? sky.lampGlow.material.opacity : 0]);
    }
    return seen;
  };
  FS.setReduceFlashing(true);
  const n = run(NIGHT);
  const lo = Math.min(...n.map((q) => q[1]));
  const hi = Math.max(...n.map((q) => q[1]));
  ok('night: lit, and never dark (the old ones were out one second in two)', lo > 1.2 && hi > 1.2 && n.every((q) => q[2] && q[3] > 0.35), `emissive ${lo.toFixed(2)}..${hi.toFixed(2)}, halo ${Math.min(...n.map((q) => q[3])).toFixed(2)}..${Math.max(...n.map((q) => q[3])).toFixed(2)}`);
  const d = run(DAY, 3);
  ok('day: out -- the lens unlit, no halo', d.every((q) => q[0] === 0 && q[1] < 0.3 && q[2] === false));
  for (const [label, w] of [['sunset', { isNight: false, time: 'sunset', cond: { cloud: 0 } }], ['dusk', { isNight: false, time: 'dusk', cond: { cloud: 0 } }], ['a low overcast', { isNight: false, time: 'day', cond: { cloud: 0.9 } }]]) {
    const q = run(w, 3);
    ok(`${label}: lit`, q.every((x) => x[2] && x[1] > 0.5), `emissive ${Math.min(...q.map((x) => x[1])).toFixed(2)}`);
  }

  /* FLASH SAFETY */
  // Reduce flashing on: steady. Ten seconds of frames, the biggest change between two.
  const level = (t) => S.lampLevel(t, NIGHT);
  let step = 0;
  for (let f = 1; f < 600; f++) step = Math.max(step, Math.abs(level(f / 60) - level((f - 1) / 60)));
  ok('flash safety: Reduce flashing on -- they burn steady (no change between any two frames)', step === 0 && level(0) === 1, `biggest frame-to-frame change ${(step * 100).toFixed(1)}%`);
  ok('flash safety: ...at night the lamp and its halo do not move either', n.every((q) => q[1] === n[0][1] && q[3] === n[0][3]));
  FS.setReduceFlashing(false);
  let edges = 0;
  for (let f = 1; f < 600; f++) if (Math.abs(level(f / 60) - level((f - 1) / 60)) > 0.2) edges++;
  ok('flash safety: Reduce flashing off -- the old blink, slow (under 1 flash a second) and never dark', edges / 2 / 10 < 1 && edges > 0 && Math.min(...Array.from({ length: 600 }, (_, f) => level(f / 60))) >= 0.4, `${(edges / 2 / 10).toFixed(2)} Hz`);
  FS.setReduceFlashing(true);
}

// Who lights them.
{
  const sc = read('src/world/scenery.js');
  const os = read('src/world/worldmap/outstation.js');
  ok("driven: a map's own town (scenery.js update)", /this\.town\.lampsLit\(this\.t, weather\)/.test(sc) && /lampsLit: lights \? lights\.lampsLit : null/.test(sc));
  ok('driven: every World Map town in reach (worldmap/outstation.js update)', /t\.built\.lampsLit\(clock, weather\)/.test(os));
  ok('no hard blink left in scenery.js', !/lampMat\.emissiveIntensity = \(this\.t % 2\)/.test(sc));
}

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
