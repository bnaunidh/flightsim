/**
 * The ground reacting to the aircraft (src/features/ground-wash.js and
 * ./ground-wash/*), checked in node:
 *
 *   /opt/homebrew/bin/node tests/features/ground-wash.mjs
 *
 *   1. The ground: a runway is paved, the field grass, the sea water, a beach
 *      sand, Ironhead's scrub dirt, the fjord's tops snow, snow from the
 *      weather covers the grass, the World Map's Sands are sand and its cold
 *      north snow; a dry map's dust is warmer than Kestrel's.
 *   2. Rain: wet earth gives no dust, a wet runway gives spray.
 *   3. Rotor downwash: strong just off the ground, still there at one rotor
 *      diameter, nothing at 1.5 and above; more with more collective; a
 *      Chinook's wash faster than a Robinson's; nothing with the engine off;
 *      swept thin in fast flight.
 *   4. Prop wash / jet blast: full power on the ground, none at idle, none in
 *      the climb; wheel dust from a fast taxi, none airborne.
 *   5. The tiers: Low is the smallest pool, no debris, the ground pattern on
 *      water only; every pool capped.
 *   6. The pool (fx.js, stubbed canvas): never more puffs than the cap, a full
 *      pool makes no new one, every puff fades in from nothing and out to
 *      nothing (no frame changes one by more than a few per cent), the live
 *      ones are the ones drawn, and all of them are gone after their life.
 *   7. The first load: nothing of it in main.js's static graph; the door in
 *      the feature bundle, the rest fetched by import(); every file precached.
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
const store = new Map();
global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
global.window = global.window || { addEventListener() {}, devicePixelRatio: 1 };

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('src/', ROOT).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const T = await import(SRC + 'world/terrain.js');
const SF = await import(SRC + 'render/surfaces.js');
const TY = await import(SRC + 'aircraft/types.js');
const G = await import(SRC + 'features/ground-wash/model.js');
const FX = await import(SRC + 'features/ground-wash/fx.js');

const quiet = process.argv.includes('--quiet');
let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fails.push(`${name}${detail ? ` -- ${detail}` : ''}`);
  if (!quiet || !cond) console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
}
const out = { kind: -1, col: [0, 0, 0], bits: [0, 0, 0], y: 0, wet: 0 };
const kindAt = (x, z, wet = 0, slope = 0) => G.KIND_NAMES[G.classifySurface(x, z, wet, out, slope).kind];
/** The first point on a grid whose kind is `k`, or null. */
function find(k, step = 60, R = 7000) {
  for (let r = 0; r <= R; r += step) {
    for (let a = 0; a < 64; a++) {
      const x = Math.round(Math.cos((a / 64) * Math.PI * 2) * r);
      const z = Math.round(Math.sin((a / 64) * Math.PI * 2) * r);
      if (kindAt(x, z) === k) return [x, z];
    }
  }
  return null;
}

/* ---- 1. the ground ---- */
T.applyMap('kestrel');
T.resolveFlats();
ok('Kestrel: the runway is paved', kindAt(0, 0) === 'paved', kindAt(0, 0));
ok('...the field beside it is grass', kindAt(200, 200) === 'grass', kindAt(200, 200));
ok('...the open sea is water, at sea level', kindAt(-6000, -6000) === 'water' && out.y === 0, `${kindAt(-6000, -6000)} y=${out.y}`);
const beach = find('sand');
ok('...there is a sand beach, low by the sea', !!beach && (kindAt(beach[0], beach[1]), out.y < 12 && out.y >= 0), beach ? `${beach} y=${out.y.toFixed(1)}` : 'none');
ok('...steep ground is rock', kindAt(-3300, -3750, 0, 1.2) === 'rock', kindAt(-3300, -3750, 0, 1.2));
G.classifySurface(200, 200, 0, out);
const kestrelDust = out.col.slice();
SF.SNOW_COVER.value = 1;
ok('snow lying from the weather covers the grass', kindAt(200, 200) === 'snow');
ok('...but not the runway', kindAt(0, 0) === 'paved');
SF.SNOW_COVER.value = 0;
T.applyMap('airbase');
T.resolveFlats();
ok('Ironhead: off the concrete is dry dirt', kindAt(200, 200) === 'dirt', kindAt(200, 200));
G.classifySurface(200, 200, 0, out);
ok('...its dust warmer (redder over blue) than Kestrel\'s', out.col[0] / out.col[2] > kestrelDust[0] / kestrelDust[2] + 0.05, `${out.col.map((v) => v.toFixed(2))} vs ${kestrelDust.map((v) => v.toFixed(2))}`);
T.applyMap('fjord');
T.resolveFlats();
const top = find('snow', 150);
ok('the fjord: its high ground is snow', !!top && (kindAt(top[0], top[1]), out.y > 300), top ? `${top} y=${out.y.toFixed(0)}` : 'none');
G.classifySurface(top[0], top[1], 0, out);
ok('...and snow powder is white', out.col.every((v) => v > 0.9), out.col.join(','));
{
  const PV = await import(SRC + 'world/worldmap/preview.js');
  await import(SRC + 'world/worldmap/biomes.js');
  const def = PV.previewDef();
  T.applyMap(def);
  let desert = 0;
  let desertN = 0;
  for (let x = -40000; x <= -12000; x += 4000) {
    for (let z = 66000; z <= 84000; z += 3000) {
      if (T.heightAt(x, z) < 1) continue;
      desertN++;
      if (kindAt(x, z) === 'sand') desert++;
    }
  }
  ok('World Map: the Southern Sands are sand', desertN > 3 && desert / desertN > 0.6, `${desert}/${desertN}`);
  let cold = 0;
  let coldN = 0;
  for (let x = -60000; x <= 60000; x += 6000) {
    for (let z = -95000; z <= -60000; z += 5000) {
      if (T.heightAt(x, z) < 8 || T.isPaved(x, z)) continue;
      coldN++;
      if (kindAt(x, z) === 'snow') cold++;
    }
  }
  ok('...and the cold north is snow', coldN > 3 && cold / coldN > 0.6, `${cold}/${coldN}`);
}
T.applyMap('kestrel');
T.resolveFlats();

/* ---- 2. rain ---- */
const ws = { dust: 0, spray: 0 };
G.wetShare(G.K.GRASS, 0, ws);
ok('dry grass gives its dust', ws.dust === 1 && ws.spray === 0);
G.wetShare(G.K.DIRT, 0.9, ws);
ok('wet earth gives no dust', ws.dust === 0, `${ws.dust}`);
G.wetShare(G.K.PAVED, 0.9, ws);
ok('a wet runway gives spray', ws.spray > 0.9, `${ws.spray}`);

/* ---- 3. downwash ---- */
const spec = (id) => TY.specFor(id);
const dw = { level: 0, vi: 0, hubH: 0, ringR: 0 };
const B = spec('bell407');
const D = 2 * B.rotorRadius;
const lv = (h, lift = 1, gs = 0, s = B, on = true) => G.downwash(lift, s.mass, s.rotorRadius, s.rotorTandem, h, gs, on, dw).level;
ok('a Bell 407 hovering just off the grass blows hard', lv(2.5) > 0.7, lv(2.5).toFixed(2));
ok('...still blows at one rotor diameter', lv(D) > 0.15, lv(D).toFixed(2));
ok('...nothing at 1.5 diameters', lv(1.5 * D) === 0, lv(1.5 * D).toFixed(3));
ok('...nothing at 100 m', lv(100) === 0);
let mono = true;
for (let h = 0.5; h < 2 * D; h += 0.5) if (lv(h + 0.5) > lv(h) + 1e-9) mono = false;
ok('...weaker the higher, all the way up', mono);
ok('...stronger with more collective', lv(4, 1.3) > lv(4, 1.0) && lv(4, 1.0) > lv(4, 0.7), `${lv(4, 1.3).toFixed(2)} ${lv(4, 1).toFixed(2)} ${lv(4, 0.7).toFixed(2)}`);
ok('...nothing with the rotor stopped', lv(2, 1, 0, B, false) === 0);
ok('...next to nothing idling on the pad, lever down', lv(2, 0.36) < 0.05, lv(2, 0.36).toFixed(3));
ok('...swept thin in fast flight', lv(4, 1, 45) < lv(4, 1, 0) * 0.4, `${lv(4, 1, 45).toFixed(2)} vs ${lv(4).toFixed(2)}`);
G.downwash(1, spec('r44').mass, spec('r44').rotorRadius, false, 3, 0, true, dw);
const viR44 = dw.vi;
const C = spec('ch47');
G.downwash(1, C.mass, C.rotorRadius, C.rotorTandem, 3, 0, true, dw);
ok('a Chinook\'s wash is faster than a Robinson\'s (momentum theory)', dw.vi > viR44 * 1.3, `${dw.vi.toFixed(1)} vs ${viR44.toFixed(1)} m/s`);
ok('...and reaches higher (1 D of its own disc)', lv(2 * C.rotorRadius, 1, 0, C) > 0.15);
ok('induced speeds are a real helicopter\'s (6-25 m/s)', viR44 > 6 && dw.vi < 25, `${viR44.toFixed(1)}..${dw.vi.toFixed(1)}`);

/* ---- 4. aeroplanes ---- */
ok('full power on the ground: full wash behind', G.engineWash(1, 0, 11, true) > 0.95);
ok('...idle: none', G.engineWash(0.05, 0, 11, true) === 0);
ok('...engine off: none', G.engineWash(1, 0, 11, false) === 0);
ok('...climbing away: none by 0.4 span + 3 m', G.engineWash(1, 0.4 * 11 + 3, 11, true) === 0);
ok('...a 747\'s blast reaches higher than a Skylark\'s', G.engineWash(1, 12, 64, true) > 0 && G.engineWash(1, 12, 11, true) === 0);
ok('wheels: nothing at a walk', G.wheelDust(3, true) === 0);
ok('...full by take-off speed', G.wheelDust(35, true) === 1);
ok('...nothing in the air', G.wheelDust(35, false) === 0);

/* ---- 5. tiers ---- */
const TI = G.TIER;
ok('Low is the smallest pool (the iPad), at most 24 puffs', TI.low.cap <= 24 && TI.low.cap < TI.medium.cap && TI.medium.cap < TI.high.cap && TI.high.cap <= TI.ultra.cap, `${TI.low.cap}/${TI.medium.cap}/${TI.high.cap}/${TI.ultra.cap}`);
ok('...no debris on Low', TI.low.debris === false && TI.high.debris === true);
ok('...the ground pattern on water only on Low', TI.low.disc === 'water' && TI.high.disc === 'all');
ok('every pool capped at 150 puffs', Object.values(TI).every((t) => t.cap <= 150));
ok('an unknown tier is High', G.tierOf('nonsense') === TI.high);

/* ---- 6. the pool ---- */
{
  const scene = new THREE.Scene();
  const fx = new FX.GroundFx(scene, TI.low);
  const col = [0.8, 0.7, 0.5];
  let made = 0;
  // Each puff its own red (fixed for its life), so it can be followed as the pool repacks.
  for (let i = 0; i < 60; i++) if (fx.spawn(i, 1, 0, 1, 0.5, 0, 1, 4, 1 + (i % 5) * 0.4, 0.45, [0.3 + i * 0.01, 0.7, 0.5], FX.FRAME.BILLOW, 0.3, 1, 0)) made++;
  ok('the pool never holds more than its cap', made === TI.low.cap && fx.alive === TI.low.cap, `${made}`);
  ok('...a full pool makes no new puff', fx.spawn(0, 0, 0, 0, 0, 0, 1, 2, 1, 0.4, col, 0, 0, 1, 0) === false);
  fx.update(0, null, null);
  const A = fx.iC.array;
  let maxStart = 0;
  for (let i = 0; i < fx.alive; i++) maxStart = Math.max(maxStart, A[i * 4 + 3]);
  ok('...every puff starts from nothing (no pop)', maxStart === 0, `${maxStart}`);
  ok('...the live ones are the ones drawn', fx.mesh.geometry.instanceCount === fx.alive && fx.mesh.visible);
  // Follow each puff by its red: the largest change of opacity in one 60 Hz frame.
  const prev = new Map();
  let jump = 0;
  let frames = 0;
  while (fx.alive && frames < 600) {
    fx.update(1 / 60, { x: 0, z: 0 }, null);
    const now = new Map();
    for (let i = 0; i < fx.alive; i++) now.set(fx.iC.array[i * 4].toFixed(6), fx.iC.array[i * 4 + 3]);
    for (const [k, a] of prev) jump = Math.max(jump, Math.abs((now.has(k) ? now.get(k) : 0) - a));
    prev.clear();
    for (const [k, a] of now) prev.set(k, a);
    frames++;
  }
  ok('...no puff\'s opacity changes by more than 0.05 in a frame (fades, never switches)', jump <= 0.05, jump.toFixed(3));
  ok('...all gone after their life', fx.alive === 0 && fx.mesh.visible === false, `${fx.alive} after ${frames} frames`);
  // The ground pattern: rings pass a spot at most ~1.2 times a second, far under WCAG's three.
  ok('the ground\'s rings pass any spot under 1.5 times a second', FX.RIPPLE.speed / FX.RIPPLE.spacing < 1.5, (FX.RIPPLE.speed / FX.RIPPLE.spacing).toFixed(2));
  // What can change at one spot over time is the rings' swing of the opacity: a few hundredths, both.
  const swingL = FX.DISC_MAX.land * FX.DISC_SWING.land;
  const swingW = FX.DISC_MAX.water * FX.DISC_SWING.water;
  ok('...and swing the opacity by under 0.15 (land) / 0.15 (water)', swingL < 0.15 && swingW < 0.15 && FX.DISC_MAX.land <= 0.45 && FX.DISC_MAX.water <= 0.22, `${swingL.toFixed(3)} / ${swingW.toFixed(3)}`);
  fx.setDisc(200, 14, 200, 18, 0.8, false, [0.8, 0.84, 0.64], 1);
  ok('...laid on the ground under the rotor', fx.disc.visible && Math.abs(fx.disc.position.y - T.heightAt(200, 200)) < 0.01);
  fx.setDisc(200, 14, 200, 18, 0, false, [0.8, 0.84, 0.64], 1);
  ok('...and gone at level 0', !fx.disc.visible);
  fx.dispose();
  ok('...disposed, out of the scene', !scene.children.length);
}

/* ---- 7. the first load ---- */
{
  const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
  const main = read('src/main.js');
  ok('main.js does not import any of it', !/ground-wash/.test(main));
  const idx = read('src/features/index.js');
  ok('the door is in the feature bundle', /import '\.\/ground-wash\.js';/.test(idx));
  const door = read('src/features/ground-wash.js');
  ok('...and the door fetches the rest with import(), statically importing only the extension hook', /import\('\.\/ground-wash\/run\.js'\)/.test(door) && (door.match(/^import /gm) || []).length === 1);
  const sw = read('sw.js');
  ok('every file is precached', ['ground-wash.js', 'ground-wash/fx.js', 'ground-wash/model.js', 'ground-wash/run.js'].every((f) => sw.includes(`'src/features/${f}'`)));
  ok('no setting of its own (tied to the graphics tier)', !/settings\.\w*(dust|wash)/i.test(read('src/features/ground-wash/run.js')));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => '  - ' + f).join('\n'));
  process.exit(1);
}
