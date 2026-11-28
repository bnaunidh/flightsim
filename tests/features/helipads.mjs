/**
 * Node checks for the helipads (src/world/pads.js + src/world/pads-dress.js):
 *
 *   node tests/features/helipads.mjs            every map that has pads
 *   node tests/features/helipads.mjs rigs       one map
 *
 * The owner: "proper helicopter spots aswell". No page. Every map's pads are
 * built the way scenery.js builds them and dressed, and for EVERY pad:
 *
 *   - it has its paint (an H), its sixteen edge lights standing on it, its
 *     windsock on a mast clear of the square a helicopter stands on, and —
 *     if it is raised — a deck slab and a safety net all the way round;
 *   - it is somewhere to land: a registered platform at the pad's height
 *     (roof, deck, stack) or the ground itself;
 *   - a helicopter is offered it in the Start-at picker, or the picker is
 *     full (six entries, by design), and `pad:<id>` resolves to it either way;
 *   - the draw calls do not grow with the pad count.
 *
 * And for the lights: STEADY. updatePads is stepped through ten seconds of
 * night and nothing it lights may change at all (WCAG 2.3.1; the pad lamps
 * used to swell at 0.35 Hz).
 *
 * Exits 1 if anything fails.
 */

import { readFileSync } from 'node:fs';

globalThis.document = globalThis.document || {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };

const src = new URL('../../src/', import.meta.url).href;
const THREE = await import(src + 'vendor/three.module.js');
const TR = await import(src + 'world/terrain.js');
const AP = await import(src + 'world/airport.js');
const APR = await import(src + 'world/apron.js');
const AL = await import(src + 'world/airport-layout.js');
const PD = await import(src + 'world/pads.js');
const DR = await import(src + 'world/pads-dress.js');
const { MAPS } = await import(src + 'world/maps.js');
const TYPES = await import(src + 'aircraft/types.js');
const SP = await import(src + 'world/spawns.js');

const only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
const quiet = process.argv.includes('--quiet');

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  if (!quiet || !pass) console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
}

const heli = TYPES.AIRCRAFT.find((a) => a.id === 'harrier');
const maps = MAPS.filter((m) => PD.padCount(m) > 0 && (!only || m.id === only));
ok('maps with pads to check', maps.length >= (only ? 1 : 31), `${maps.length}`);

const draws = {};
let padsSeen = 0;
let plinths = 0;
for (const m of maps) {
  TR.applyMap(m.id);
  AP.refreshRunways();
  APR.refreshApronElevation();
  TR.clearObstacles();
  TR.clearPlatforms();
  const scene = { add() {} };
  new AP.Airport(scene);
  new APR.Apron(scene, 'high');
  const parent = new THREE.Group();
  const built = PD.buildPads(parent);
  const before = built.group.children.length;
  const d = DR.dressPads(built);
  const pads = PD.PADS;
  padsSeen += pads.length;
  ok(`${m.id}: the pads are dressed`, !!d && !!built.dress, `${pads.length} pads`);
  if (!d) continue;
  const raised = pads.filter((p) => p.kind !== 'ground');
  const slabbed = pads.filter((p) => p.kind !== 'ground' || DR.isPlinth(p));

  /* ---- paint ---- */
  ok(`${m.id}: every marking is painted (an H on every pad)`, built.marks.length >= 1 && built.marks.every((i) => i.material.map && i.material.emissiveMap === i.material.map)
    && built.marks.reduce((n, i) => n + i.count, 0) === pads.length, `${built.marks.length} markings over ${pads.length} pads`);
  ok(`${m.id}: a hospital pad has its own marking`, pads.some((p) => p.role === 'hospital') === (built.marks.length === 2 || pads.every((p) => p.role === 'hospital')));

  /* ---- lights ---- */
  ok(`${m.id}: ${DR.PAD_LIGHTS} edge lights a pad, one draw`, d.lamps.isInstancedMesh && d.lamps.count === pads.length * DR.PAD_LIGHTS && d.lamps.material === built.lampMat, `${d.lamps.count}`);
  const mat = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let offDisc = 0;
  let k = 0;
  for (const p of pads) {
    for (let i = 0; i < DR.PAD_LIGHTS; i++) {
      d.lamps.getMatrixAt(k++, mat);
      v.setFromMatrixPosition(mat);
      const out = Math.hypot(v.x - p.pos.x, v.z - p.pos.z);
      const up = v.y - (p.pos.y + PD.padDiscLift(p));
      if (out > p.r || out < p.r * 0.9 || up < 0 || up > 0.3) offDisc++;
    }
  }
  ok(`${m.id}: every light stands on the edge of its pad`, offDisc === 0, `${offDisc} off it`);
  const g = built.lampMat.emissive;
  ok(`${m.id}: the edge lights are green`, g.g > 0.8 && g.r < 0.3 && g.b < 0.5, `rgb ${g.r.toFixed(2)} ${g.g.toFixed(2)} ${g.b.toFixed(2)}`);
  ok(`${m.id}: a halo for every light and every windsock`, d.glow.isPoints && d.glow.geometry.attributes.position.count === pads.length * (DR.PAD_LIGHTS + 1) + (m.id === 'rigs' ? pads.filter((p) => p.kind === 'deck').length : 0));

  /* ---- windsocks ---- */
  ok(`${m.id}: a windsock a pad, one draw`, d.socks.isInstancedMesh && d.socks.count === pads.length && d.masts.length === pads.length);
  let badMast = '';
  pads.forEach((p, i) => {
    const mast = d.masts[i];
    const dx = Math.abs(mast.x - p.pos.x);
    const dz = Math.abs(mast.z - p.pos.z);
    // Outside the square a helicopter can stand on, and not far off.
    if (!(dx > p.r && dz > p.r && dx < p.r * 1.5 + 2)) badMast = `${p.id}: ${dx.toFixed(1)}, ${dz.toFixed(1)} from the H (r ${p.r})`;
    if (!(mast.top >= p.pos.y + 5 && mast.top - mast.foot >= 5 && mast.top - mast.foot < 12)) badMast = `${p.id}: mast ${mast.foot.toFixed(1)} to ${mast.top.toFixed(1)}, pad at ${p.pos.y.toFixed(1)}`;
    if (p.kind === 'ground' && Math.abs(mast.foot + 0.4 - TR.heightAt(mast.x, mast.z)) > 0.01) badMast = `${p.id}: the mast is not on the ground`;
  });
  ok(`${m.id}: every mast is clear of its pad, 5 m over it, and stands on something`, !badMast, badMast);
  // The sock streams downwind: tail along weather.js windVector for the map's own wind.
  {
    const from = ((m.weather && m.weather.windDirDeg) ?? 90) * (Math.PI / 180);
    built.dress(0, false);
    d.socks.getMatrixAt(0, mat);
    const tail = new THREE.Vector3(0, 0, 1).transformDirection(mat);
    const to = new THREE.Vector3(-Math.sin(from), 0, Math.cos(from));
    tail.y = 0;
    ok(`${m.id}: the windsock points downwind`, tail.normalize().dot(to) > 0.99, `dot ${tail.dot(to).toFixed(3)}`);
  }

  /* ---- raised decks ---- */
  ok(`${m.id}: a safety net round every raised pad, and none round a pad on the ground`, raised.length ? !!d.nets && d.nets.geometry.attributes.position.count === raised.length * 24 : !d.nets,
    `${raised.length} raised`);
  if (raised.length) {
    // Each net reaches NET_WIDTH out, all the way round, starting at the deck's edge.
    const pos = d.nets.geometry.attributes.position;
    let bad = 0;
    raised.forEach((p, i) => {
      let lo = Infinity;
      let hi = 0;
      for (let j = i * 24; j < (i + 1) * 24; j++) {
        const c = Math.max(Math.abs(pos.getX(j) - p.pos.x), Math.abs(pos.getZ(j) - p.pos.z));
        lo = Math.min(lo, c);
        hi = Math.max(hi, c);
        if (pos.getY(j) > p.pos.y + 0.25) bad++; // never more than 25 cm over the deck
      }
      if (Math.abs(lo - p.r) > 0.01 || Math.abs(hi - p.r - DR.NET_WIDTH) > 0.01) bad++;
    });
    ok(`${m.id}: each net runs from the deck edge ${DR.NET_WIDTH} m out, no higher than the deck`, bad === 0, `${bad} wrong`);
  }
  // The slab: something drawn across the whole platform, just under the paint.
  {
    const pos = d.steel.geometry.attributes.position;
    let missing = '';
    for (const p of slabbed) {
      const corners = [0, 0, 0, 0];
      for (let j = 0; j < pos.count; j++) {
        const dy = pos.getY(j) - p.pos.y;
        if (dy > 0.001 || dy < -0.05) continue;
        const dx = pos.getX(j) - p.pos.x;
        const dz = pos.getZ(j) - p.pos.z;
        if (Math.abs(Math.abs(dx) - p.r) < 0.01 && Math.abs(Math.abs(dz) - p.r) < 0.01) corners[(dx > 0 ? 1 : 0) + (dz > 0 ? 2 : 0)] = 1;
      }
      if (corners.includes(0)) missing = p.id;
    }
    ok(`${m.id}: every raised pad and every plinth has a deck under its paint, corner to corner`, !missing, missing);
  }

  /* ---- somewhere to land ---- */
  let noDeck = '';
  for (const p of pads) {
    const plat = TR.platformAt(p.pos.x, p.pos.z);
    if (!plat || Math.abs(plat.y - p.pos.y) > 0.01) noDeck = `${p.id}: no platform at ${p.pos.y.toFixed(1)}`;
    // …and at its corners: the slab is as big as what holds a helicopter up.
    else if (!TR.platformAt(p.pos.x + p.r * 0.98, p.pos.z + p.r * 0.98)) noDeck = `${p.id}: the corner of the slab is air`;
    // Dead level all the way across (heightAt is the platform's over one).
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (Math.abs(TR.heightAt(p.pos.x + sx * p.r * 0.95, p.pos.z + sz * p.r * 0.95) - p.pos.y) > 0.01) noDeck = `${p.id}: not level`;
    // A pad on the ground is on it or on a plinth cast on it, never dug in and never on stilts.
    if (p.kind === 'ground' && (p.pos.y < p.ground - 0.01 || p.pos.y > p.ground + 3.5)) noDeck = `${p.id}: ${p.pos.y.toFixed(1)} over ground at ${p.ground.toFixed(1)}`;
  }
  ok(`${m.id}: every pad is a level platform at its own height`, !noDeck, noDeck);
  plinths += pads.filter(DR.isPlinth).length;
  ok(`${m.id}: nearestPad finds each pad from on top of it`, pads.every((p) => PD.nearestPad(p.pos.x + 1, p.pos.z - 1) === p && PD.padById(p.id) === pads.find((q) => q.id === p.id)));

  /* ---- somewhere to start ---- */
  const lay = AL.airportLayout();
  const ctx = { layout: lay, traffic: [] };
  const offered = SP.spawnChoices(m.id, 'heli', { type: heli, ctx });
  const ids = offered.filter((e) => e.kind === 'pad').map((e) => e.id.slice(4));
  // Six entries by design (features/spawns/ui.js): Auto, four pads, the runway.
  const want = Math.min(4, new Set(pads.map((p) => p.id)).size);
  ok(`${m.id}: the picker offers a helicopter ${want} of its ${pads.length} pads`, ids.length === want && ids.every((id) => pads.some((p) => p.id === id)), ids.join(', '));
  let badStart = '';
  for (const p of pads) {
    const r = SP.resolveSpawn(m.id, 'heli', { type: heli, ctx, choice: `pad:${p.id}` });
    const first = pads.find((q) => q.id === p.id); // two pads may share an id only by mistake
    if (r.kind !== 'pad' || Math.hypot(r.x - first.pos.x, r.z - first.pos.z) > 0.5 || Math.abs(r.y - first.pos.y) > 1) badStart += `${p.id} (${r.kind} ${r.label}${r.fallback ? ', fallback' : ''}) `;
  }
  ok(`${m.id}: a helicopter can start on every pad (pad:<id>)`, !badStart, badStart);

  /* ---- steady ---- */
  {
    const seen = new Set();
    for (let t = 0; t <= 10; t += 1 / 30) {
      PD.updatePads(built, t, true);
      seen.add([built.lampMat.emissiveIntensity, d.glow.visible, d.glow.material.opacity, d.socks.material.emissiveIntensity, ...d.maps.map((x) => x.emissiveIntensity), ...built.facadeMats.map((x) => x.emissiveIntensity)].join(','));
    }
    ok(`${m.id}: ten seconds of night, and no pad light changes at all`, seen.size === 1, `${seen.size} different states`);
    const night = built.lampMat.emissiveIntensity;
    PD.updatePads(built, 11, false);
    ok(`${m.id}: lit at night, dimmed by day`, night > 1 && built.lampMat.emissiveIntensity < 0.5 && d.glow.visible === false && d.maps.every((x) => x.emissiveIntensity === 0), `night ${night}, day ${built.lampMat.emissiveIntensity}`);
  }

  let n = 0;
  built.group.traverse((o) => { if (o.isMesh || o.isPoints) n++; });
  draws[m.id] = { all: n, added: built.group.children.length - before, pads: pads.length, tris: 0 };
  built.group.traverse((o) => {
    if (!o.geometry) return;
    const c = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
    draws[m.id].tris += (c / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  ok(`${m.id}: dressing costs five draw calls at most, whatever the pad count`, draws[m.id].added <= 5 && n <= 14, `${draws[m.id].added} added, ${n} in all for ${pads.length} pads`);
  // A second call is not a second set of lights.
  ok(`${m.id}: dressed once`, DR.dressPads(built) === null && built.group.children.length - before === draws[m.id].added);
}

/* ---- the source: nothing in the pads may blink ---- */
{
  const a = readFileSync(new URL('../../src/world/pads.js', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../../src/world/pads-dress.js', import.meta.url), 'utf8');
  const upd = a.slice(a.indexOf('export function updatePads'));
  ok('updatePads writes the lamps a constant (no sine, no blink)', /emissiveIntensity = isNight \? [\d.]+ : [\d.]+;/.test(upd) && !/Math\.sin|blink|strobe/i.test(upd));
  const dress = b.slice(b.indexOf('built.dress = '), b.indexOf('built.dressed = '));
  // The one sine in it is the windsock swaying — a position, not a brightness.
  ok('the dressing sets its night lights once, on the change', /if \(isNight === lit\) return;/.test(dress) && (dress.match(/Math\.sin/g) || []).length === 1 && /droop = .*Math\.sin/.test(dress));
  ok('pads.js fetches the dressing lazily (it is in the first load; the dressing is not)', /import\('\.\/pads-dress\.js'\)/.test(a) && !/^import .*pads-dress/m.test(a));
}

if (!only) {
  ok('the pads on sloping ground stand on plinths', plinths >= 3 && plinths <= 12, `${plinths}`);
  ok('every pad on every map was checked', padsSeen >= 99, `${padsSeen} pads on ${maps.length} maps`);
  const one = draws.kestrel;
  const many = draws.rigs;
  ok('eight rigs cost the same dressing draws as one map of four pads', one && many && many.added === one.added, one && many ? `${one.added} vs ${many.added}` : '');
}
console.log('\ndraws / triangles of the whole pads group (buildings included):');
for (const id of ['kestrel', 'meridian', 'rigs']) if (draws[id]) console.log(`  ${id}: ${draws[id].all} draws, ${Math.round(draws[id].tris)} triangles, ${draws[id].pads} pads`);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
