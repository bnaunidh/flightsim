/**
 * MARKS ON THE WATER (src/features/stir/plan.js): where, when, how bright, how long.
 *   node tests/features/stir.mjs
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = await import(join(ROOT, 'src/features/stir/plan.js'));
const { STIR } = P;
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

/* ---- when: the light rule ---- */
ok(P.dark(-14, 0.1, 0.1) === 1, 'a night with a thin moon and a clear sky: all of it');
ok(P.dark(-14, 0.0, 0.1) === 1 && P.dark(-14, 0.29, 0.1) === 1, 'new moon to 29% lit: all of it');
ok(P.dark(-14, 0.35, 0.1) > 0.2 && P.dark(-14, 0.35, 0.1) < 0.8, 'about 35% lit: going');
ok(P.dark(-14, 0.41, 0.1) === 0 && P.dark(-14, 1, 0.14) === 0 && P.dark(-14, 0.62, 0.76) === 0, 'a brighter moon in a clear or broken sky: none');
ok(P.dark(-14, 1, 0.92) === 1 && P.dark(-14, 1, 0.96) === 1, 'a full moon behind an overcast: all of it');
ok(P.dark(62, 0, 1) === 0 && P.dark(4.5, 0, 1) === 0 && P.dark(-6, 0, 1) === 0 && P.dark(-9, 0, 1) === 0, 'by day, at sunset, in twilight: none, whatever the moon');
ok(P.dark(-11, 0, 0) > 0.2 && P.dark(-11, 0, 0) < 0.8 && P.dark(-13, 0, 0) === 1, 'it comes with the dark, between 9 and 13 degrees of sun below');
{
  let steps = 0;
  let last = P.dark(-8, 0.1, 0);
  for (let e = -8; e >= -14; e -= 0.05) {
    const v = P.dark(e, 0.1, 0);
    if (v < last - 1e-9 || v - last > 0.03) steps++;
    last = v;
  }
  last = P.dark(-14, 0.2, 0);
  for (let m = 0.2; m <= 0.5; m += 0.002) {
    const v = P.dark(-14, m, 0);
    if (v > last + 1e-9 || last - v > 0.05) steps++;
    last = v;
  }
  ok(steps === 0, 'and comes and goes by degrees, never at a stroke', `${steps}`);
}
{
  // through a month: the moon's lit share is (1 - cos)/2; how many nights have it
  let nights = 0;
  for (let d = 0; d < 295; d++) if (P.dark(-14, (1 - Math.cos((d / 295) * 2 * Math.PI)) / 2, 0.14) > 0.5) nights++;
  ok(nights / 295 > 0.36 && nights / 295 < 0.5, 'clear skies alone: about four nights in ten of the month', `${((100 * nights) / 295).toFixed(0)}%`);
}

/* ---- where ---- */
ok(P.inZone(STIR.x, STIR.z) === 1 && P.inZone(STIR.x + STIR.r0 - 1, STIR.z) === 1, 'all of it within r0 of the middle');
ok(P.inZone(STIR.x + STIR.r1, STIR.z) === 0 && P.inZone(STIR.x, STIR.z - STIR.r1 - 500) === 0 && P.inZone(0, 0) === 0, 'none past r1: one place only');
ok(P.inZone(STIR.x + (STIR.r0 + STIR.r1) / 2, STIR.z) > 0.3 && P.inZone(STIR.x + (STIR.r0 + STIR.r1) / 2, STIR.z) < 0.7 && STIR.r1 - STIR.r0 >= 100, 'with a soft edge, 100 m and more');
{
  // one map only, and it is a real one; its water there is water, shallow, with land most of the way round
  const M = await import(join(ROOT, 'src/world/maps.js'));
  const hits = M.MAPS.filter((m) => P.here(m.id));
  ok(hits.length === 1, 'the key is one map\'s, and only one', `${hits.length}`);
  ok(!P.here('kestrel') && !P.here('') && !P.here(undefined), 'and no other\'s');
  if (hits.length === 1) {
    const T = await import(join(ROOT, 'src/world/terrain.js'));
    T.applyMap(hits[0].id);
    const d = -T.groundHeightAt(STIR.x, STIR.z);
    ok(d > 1.5 && d < 15, 'the middle is water a boat floats in', `${d.toFixed(1)} m`);
    let land = 0;
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      for (let r = 40; r <= 640; r += 40) {
        if (T.groundHeightAt(STIR.x + Math.cos(a) * r, STIR.z + Math.sin(a) * r) > 0.5) {
          land++;
          break;
        }
      }
    }
    ok(land >= 16, 'sheltered: land within 640 m on two sides in three or more', `${land} of 24 bearings`);
    const rw = T.AIRPORT.runway;
    const hb = T.harbourBerth && T.harbourBerth();
    ok(Math.hypot(STIR.x - rw.cx, STIR.z - rw.cz) > 1500 && (!hb || Math.hypot(STIR.x - hb.x, STIR.z - hb.z) > 1500), 'quiet: well away from the runway and the harbour', `${Math.round(Math.hypot(STIR.x - rw.cx, STIR.z - rw.cz))} m, ${hb ? Math.round(Math.hypot(STIR.x - hb.x, STIR.z - hb.z)) : '-'} m`);
    ok((hits[0].games || []).includes('boat') || hits[0].game === 'boat' || !!hb, 'a map with boats on it');
  }
}

/* ---- a mark's life: up smoothly, gone in 2 to 4 s; nothing that could be called a flash ---- */
{
  ok(STIR.life[0] === 2 && STIR.life[1] === 4, 'a mark lasts 2 to 4 s');
  let bad = 0;
  let detail = '';
  for (const life of [2, 3, 4]) {
    let peakAt = 0;
    let peak = 0;
    let maxStep = 0;
    let last = 0;
    let rises = 0;
    let wasUp = false;
    for (let t = 0; t <= life + 0.5; t += 1 / 60) {
      const v = P.envelope(t, life);
      maxStep = Math.max(maxStep, Math.abs(v - last));
      if (v > last + 1e-6 && !wasUp) {
        rises++;
        wasUp = true;
      } else if (v < last - 1e-6) wasUp = false;
      if (v > peak) {
        peak = v;
        peakAt = t;
      }
      last = v;
    }
    // one rise, one fall; under a tenth of its range in any one frame; lit for most of its life at under half
    if (rises !== 1 || maxStep > 0.1 || peak < 0.6 || peak > 1 || peakAt < 0.15 || peakAt > 0.5) bad++;
    if (P.envelope(life * 0.5, life) > 0.45 || P.envelope(life * 0.5, life) < 0.05 || P.envelope(life, life) !== 0 || P.envelope(life * 0.97, life) > 0.02) bad++;
    detail += `life ${life}: peak ${peak.toFixed(2)} at ${peakAt.toFixed(2)} s, most ${maxStep.toFixed(3)} a frame; `;
  }
  ok(bad === 0, 'one smooth rise (a quarter of a second) and one slow fall, to nothing by its end', detail);
  ok(STIR.rise >= 0.2, 'no mark comes up in under a fifth of a second (WCAG 2.3.1: nothing here can flash three times in a second)', `${STIR.rise} s`);
}

/* ---- brighter with speed; a rotor's ring ---- */
{
  ok(P.bySpeed(0) === 0 && P.bySpeed(0.3) === 0, 'still water, and a hull barely moving: nothing');
  let mono = true;
  for (let v = 0; v < 14; v += 0.1) if (P.bySpeed(v + 0.1) < P.bySpeed(v) - 1e-9) mono = false;
  ok(mono && P.bySpeed(3) > 0.1 && P.bySpeed(3) < P.bySpeed(6) && P.bySpeed(9) === 1 && P.bySpeed(-6) === P.bySpeed(6), 'brighter the faster, ahead or astern');
  const lo = P.byRotor(3, 7, {});
  const lok = lo.k;
  const loring = lo.ring;
  const hi = P.byRotor(20, 7, {});
  ok(lok > 0.8 && hi.k < lok && hi.k > 0.05 && P.byRotor(28, 7, {}).k === 0 && P.byRotor(60, 7, {}).k === 0, 'a rotor stirs it from under 28 m, more the lower');
  ok(loring > 7 && hi.ring > loring && hi.ring < 7 * 3, 'in a ring outside the disc, wider from higher', `${loring.toFixed(1)} m, ${hi.ring.toFixed(1)} m`);
}

/* ---- the colour: about 475 nm ---- */
{
  const [r, g, b] = STIR.colour;
  ok(b === 1 && g > 0.35 && g < 0.65 && r < 0.08, 'blue with a little green and next to no red', STIR.colour.join(', '));
  const [fr, fg, fb] = STIR.fresh;
  ok(fb === 1 && fg > g && fg < 0.85 && fr < 0.15, 'its newest a little lighter and greener, still blue', STIR.fresh.join(', '));
}

/* ---- the files ---- */
{
  const later = read('src/features/later.js');
  ok(/import '\.\/stir\.js';/.test(later) && !/stir/.test(read('src/features/index.js')) && !/features\/stir/.test(read('src/main.js')), 'the door comes with features/later.js, not with the first load');
  const door = read('src/features/stir.js');
  ok(/import\('\.\/stir\/run\.js'\)/.test(door) && !/from '\.\/stir\//.test(door), 'the door fetches the rest only at the hour and the place');
  ok(new RegExp(`KEY = ${STIR.key};`).test(door), 'the door and the plan hold the same key');
  ok(gzipSync(door).length < 900, `the door is small (${gzipSync(door).length} B gzipped)`);
  const run = read('src/features/stir/run.js');
  ok(/warmShadersAsync\(/.test(run) && (run.match(/new THREE\.Mesh\(/g) || []).length === 1, 'one draw call, its program made by the warm-up');
  ok(!/new THREE\.|new Float32Array|\[\]/.test(run.slice(run.indexOf('export function update'), run.indexOf('export function stirState')).replace(/S\.mesh = build\(\);/, '')), 'nothing is made while it runs');
  const sw = read('sw.js');
  for (const f of ['stir.js', 'stir/plan.js', 'stir/run.js']) ok(sw.includes(`'src/features/${f}'`), `sw.js lists src/features/${f}`);
  // nothing in what is shipped says what it is or where: not here, not in the notes, the credits or the menus
  const words = /biolum|plankton|dinoflag|noctiluc|phosphor|glow|sparkl|secret|easter/i;
  const mine = run + door + read('src/features/stir/plan.js');
  ok(!words.test(mine), 'its own files do not say what it is');
  const M = await import(join(ROOT, 'src/world/maps.js'));
  const hit = M.MAPS.find((m) => P.here(m.id));
  const named = hit ? new RegExp(`\\b(${hit.id}|${String(hit.name).split(' ').join('|')})\\b`, 'i') : /$^/;
  ok(hit && !named.test(mine), 'nor name the map');
  let told = 0;
  const walk = (dir) => {
    for (const f of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const p = `${dir}/${f.name}`;
      if (f.isDirectory()) walk(p);
      else if (/\.(js|html|md|json|txt)$/.test(f.name) && !p.startsWith('src/features/stir')) {
        if (/features\/stir|['"]stir['"]|\bsim\.stir\b/.test(read(p)) && !/later\.js$|sw\.js$/.test(p)) told++;
      }
    }
  };
  walk('src');
  ok(told === 0, 'no other file of the game knows of it (no menu, tip, note, marker or achievement)', `${told}`);
  for (const f of ['index.html', 'README.md', 'CHANGELOG.md', 'src/ui/credits.js', 'src/ui/notes.js', 'src/features/whats-new.js']) {
    if (!existsSync(join(ROOT, f))) continue;
    ok(!/\bstir\b/i.test(read(f).replace(/stirr/gi, '')), `${f} does not mention it`);
  }
}

console.log(`stir: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
