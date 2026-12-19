/**
 * Node checks for the speed blur's law, low and fast only (src/features/speed-blur.js; the owner, 2026-12-18:
 * "lighter blur, low and fast only", then "blur for super fast"). Run from the repo root:
 *
 *   node tests/features/speed-blur.mjs
 *
 *   1. NONE BELOW THE FLOOR: a Skylark at any speed it flies, an airliner flat out low (220 m/s), an approach: zero,
 *      at every height.
 *   2. NONE UP HIGH: from 2,500 ft above the ground, at any speed (the SR-71 at 27,000 ft, the sleigh at Mach 17 up
 *      high); eased out from 1,500 ft.
 *   3. ON LOW AND FAST: an F-22 at 300 m/s and 400 ft, at 250 m/s and 500 ft over the town, the sleigh at Mach 5-17.
 *      At the measured least shares (the keep values), never more than the most.
 *   4. EASED, NEVER SWITCHED; the same time constant at 30 frames a second; Reduce flashing off is none; a crash, a
 *      drive, the menu: none; the aeroplane kept sharp (stillLimit).
 *   5. WIRING: lazy (features/index.js, not the first load), precached; Reduce flashing's words.
 *
 * The game itself is tests/features/flicker.browser.js and sleigh.browser.js. Exits non-zero if anything fails.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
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

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

const SB = await load('src/features/speed-blur.js');
const FT = 0.3048;
const k = (v, ft, dt) => SB.keepFor(v, ft * FT, dt);

/* ---- 1. none below the floor ---- */
let below = 0;
for (let v = 0; v <= SB.FLOOR[0]; v += 5) for (const ft of [0, 100, 400, 1000, 2000, 5000]) below = Math.max(below, k(v, ft));
ok('floor: nothing at all at or under the floor, at any height (a Skylark, an airliner, an approach)', below === 0, `most ${below}`);
ok('floor: a Skylark at 45, 55, 70 m/s low: none', k(45, 400) === 0 && k(55, 1000) === 0 && k(70, 400) === 0 && k(70, 2000) === 0);
ok('floor: an A320 at 120 m/s and 400 ft, an airliner flat out low at 220 m/s: none', k(120, 400) === 0 && k(220, 400) === 0);
ok('floor: well above every airliner (225-250 m/s) and whole by the town place\'s 250 m/s', SB.FLOOR[0] >= 225 && SB.FLOOR[1] <= 250, JSON.stringify(SB.FLOOR));

/* ---- 2. none up high ---- */
let high = 0;
for (let v = 0; v <= 6000; v += 50) high = Math.max(high, k(v, 2500), k(v, 27000));
ok('ceiling: nothing from 2,500 ft above the ground, at any speed (the SR-71 at 27,000 ft, the sleigh up high)', high === 0, `most ${high}`);
ok('ceiling: eased out between 1,500 and 2,500 ft', Math.abs(SB.CEILING[0] - 1500 * FT) < 2 && Math.abs(SB.CEILING[1] - 2500 * FT) < 2 && k(300, 2000) > 0 && k(300, 2000) < k(300, 1400));

/* ---- 3. on, low and fast ---- */
ok('on: an F-22 at 300 m/s and 400 ft (at 30 frames a second, over what the probe needed there: 0.85)', k(300, 400, 1 / 30) >= 0.86 && k(300, 400) >= 0.92, k(300, 400, 1 / 30).toFixed(3));
ok('on: an F-22 at 250 m/s and 500 ft over the town (over the 0.71 that failed in the whole suite)', k(250, 500, 1 / 30) >= 0.8 && k(250, 500, 1 / 30) < 0.88, k(250, 500, 1 / 30).toFixed(3));
ok('on: the sleigh at Mach 5, 10, 17 at 400 and 1,300 ft (over the 0.88 Mach 10 needed)', [1700, 3400, 5780].every((v) => k(v, 400, 1 / 30) >= 0.89 && k(v, 1300, 1 / 30) >= 0.89));
ok('on: never more than the most (KEEP_HIGH < 1)', k(6000, 0) <= SB.KEEP_HIGH + 1e-9 && SB.KEEP_HIGH < 1 && SB.KEEP_LOW < SB.KEEP_MID && SB.KEEP_MID <= SB.KEEP_HIGH);

/* ---- 4. eased, the switch, the rest ---- */
let mono = true;
let jump = 0;
for (let v = 0; v < 2000; v += 1) {
  if (k(v + 1, 300) < k(v, 300) - 1e-12) mono = false;
  jump = Math.max(jump, k(v + 1, 300) - k(v, 300));
}
ok('eased: it only grows with speed, no step over 0.07 a metre a second (eased in over 20 m/s)', mono && jump < 0.07, jump.toFixed(4));
let hm = true;
for (let ft = 0; ft < 3000; ft += 10) if (k(300, ft + 10) > k(300, ft) + 1e-12) hm = false;
ok('eased: it only falls with height', hm);
ok('time: the same time constant at 30 frames a second (the square)', Math.abs(k(300, 400, 1 / 30) - k(300, 400) ** 2) < 1e-9);
const o = { state: 'flying', reduce: true, eyeSpeed: 300, eyeHeight: 120, movedDeg: 0, dt: 1 / 60 };
ok('switch: Reduce flashing on, flying low and fast: the law', Math.abs(SB.keepNow(o) - SB.keepFor(300, 120)) < 1e-12);
ok('switch: Reduce flashing off: none, the sleigh too', SB.keepNow({ ...o, reduce: false }) === 0 && SB.keepNow({ ...o, reduce: false, eyeSpeed: 5780 }) === 0);
ok('switch: a crash, a drive, the menu: none', SB.keepNow({ ...o, crashed: true }) === 0 && SB.keepNow({ ...o, mode: 'drive' }) === 0 && SB.keepNow({ ...o, state: 'menu' }) === 0);
ok('sharp: a hard roll lets go of it (the aeroplane is never smeared)', SB.keepNow({ ...o, movedDeg: SB.GHOST_DEG }) === 0 && SB.stillLimit(0) === 1);

/* ---- 5. wiring ---- */
const idx = read('src/features/index.js');
ok('wiring: fetched after the menu (features/index.js), not from main.js', /import '\.\/speed-blur\.js';/.test(idx) && !/speed-blur/.test(read('src/main.js')));
ok('wiring: precached', read('sw.js').includes("'src/features/speed-blur.js'"));
// Not in the first load's static graph.
const IMPORT_RE = /(?:^|\n)\s*import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/;
const nodes = new Set();
const walk = (file) => {
  const rel = file.slice(ROOT.length).replace(/\\/g, '/');
  if (nodes.has(rel)) return;
  nodes.add(rel);
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    return;
  }
  const re = new RegExp(IMPORT_RE.source, 'g');
  let m;
  while ((m = re.exec(text))) if (m[1].startsWith('.')) walk(resolve(dirname(file), m[1]));
};
walk(resolve(ROOT, 'src/main.js'));
ok('wiring: not in the first load', nodes.size > 100 && !nodes.has('src/features/speed-blur.js'), `${nodes.size} modules`);
const menus = read('src/ui/menus.js');
const hint = (menus.match(/data-set="reduceFlashing"[\s\S]*?<\/p>/) || [''])[0].replace(/\s+/g, ' ');
ok('words: Reduce flashing says a light blur, only very fast and low', /light blur/.test(hint) && /very fast and low/.test(hint), hint.slice(0, 200));
void readdirSync;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
