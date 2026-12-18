/**
 * Node checks for the speed blur's law for every aircraft (src/features/speed-blur.js; the owner,
 * 2026-12-17: "turn the blur on for all fast planes"). Run from the repo root:
 *
 *   node tests/features/speed-blur.mjs
 *
 *   1. THE GATE is how fast the ground streams past the eye (its speed over its height), never a type:
 *      slow or high, none at all; the scenes that flashed (an F-22 at 300 m/s and 400 ft, an airliner at
 *      120 m/s, a Skylark at 70 m/s low over the airfield), at least what the probe measured they need.
 *   2. EASED, never switched; the same time constant at any frame rate; never the whole picture.
 *   3. REDUCE FLASHING: off, only the sleigh; on, everybody. Drive mode, the menu, a wreck: none.
 *   4. THE AEROPLANE STAYS SHARP: the more its image moves across the view, the less is kept.
 *   5. WIRING: lazy (not in the first load), precached, the Settings words say it, the flicker suite
 *      flies the old failures.
 *
 * The game itself is tests/features/speed-blur.browser.js. Exits non-zero if anything fails.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
/** Kept at 60 frames a second by an eye at `v` m/s, `ft` feet over the ground. */
const K = (v, ft) => SB.keepForFlow(v, ft * FT);
/** The same at the probe's 30 frames a second. */
const K30 = (v, ft) => SB.keepForFlow(v, ft * FT, 1 / 30);

/* ---- 1. the gate ---- */
ok('gate: standing still, taxiing, a take-off roll: none', K(0, 0) === 0 && K(15, 6) === 0 && K(29, 10) === 0);
ok('gate: a Skylark on its approach (33 m/s, 64 knots): next to none', K(33, 50) < 0.05 && K(33, 300) < 0.05, K(33, 50).toFixed(3));
ok('gate: a Skylark at 50 m/s and 3,000 ft or more: none', K(50, 3000) === 0 && K(55, 4000) === 0 && K(70, 5000) === 0);
ok('gate: an airliner in the cruise, a fighter high up: none', K(240, 36000) === 0 && K(600, 40000) === 0 && K(300, 15000) === 0);
// What the probe measured each scene needs at its 30 frames a second (speed-blur.js FLOW).
ok('gate: an F-22 at 300 m/s and 400 ft gets what it needed (0.88 a frame at 30)', K30(300, 400) >= 0.88, K30(300, 400).toFixed(3));
ok('gate: ...and at 1,000 and 2,000 ft', K30(300, 1000) >= 0.88 && K30(300, 2000) >= 0.88, `${K30(300, 1000).toFixed(3)}, ${K30(300, 2000).toFixed(3)}`);
ok('gate: an airliner at 120 m/s and 400 ft (0.7)', K30(120, 400) >= 0.7, K30(120, 400).toFixed(3));
ok('gate: ...and at 1,500 ft (0.72)', K30(120, 1500) >= 0.72, K30(120, 1500).toFixed(3));
ok('gate: a Skylark at 70 m/s and 400 ft (0.6)', K30(70, 400) >= 0.6, K30(70, 400).toFixed(3));
ok('gate: no height is too high to count under the ceiling (an F-22 at 300 m/s and 8,000 ft flashed too)', K30(300, 8000) >= 0.6 && SB.CEILING[0] >= 2440, K30(300, 8000).toFixed(3));
ok('gate: over the ceiling: none at any speed', K(300, SB.CEILING[1] / FT + 1) === 0 && K(2000, 20000) === 0 && SB.CEILING[1] <= 5000);
ok('gate: by the streaming, not the type or the speed alone: 300 m/s is nothing at 40,000 ft and everything at 400', K(300, 40000) === 0 && K(300, 400) === SB.KEEP);
ok('gate: the same speed, lower: never less', (() => {
  for (const v of [40, 70, 120, 300, 600]) for (let h = 20000; h > 0; h -= 250) if (K(v, h - 250) < K(v, h) - 1e-12) return false;
  return true;
})());

/* ---- 2. eased ---- */
let mono = true;
let step = 0;
for (let v = 0; v < 700; v += 1) {
  const a = K(v, 400);
  const b = K(v + 1, 400);
  if (b < a - 1e-12) mono = false;
  step = Math.max(step, b - a);
}
ok('eased: it only grows with speed, and never by a jump (under 0.05 for one more m/s)', mono && step < 0.05, `largest step ${step.toFixed(4)}`);
ok('eased: never the whole picture (the most kept is under 1, and no more than a little over the sleigh\'s)', SB.KEEP < 1 && SB.KEEP <= SB.KEEP_MAX + 0.011 && SB.KEEP_LOW < SB.KEEP);
ok('eased: the same time constant at 30 frames a second', Math.abs(K30(300, 400) - SB.KEEP ** 2) < 1e-9 && Math.abs(SB.keepForFlow(300, 100, 1 / 120) - Math.sqrt(SB.KEEP)) < 1e-9);
ok('eased: nonsense in, nothing out', SB.keepForFlow(NaN, 100) === 0 && SB.keepForFlow(-5, 100) === 0 && SB.keepForFlow(300, NaN) > 0 && SB.flowOf(300, -50) === SB.flowOf(300, 0));

/* ---- 3. Reduce flashing, modes ---- */
const low = { state: 'flying', mode: 'free', acSpeed: 300, agl: 120, eyeSpeed: 300, eyeHeight: 120, movedDeg: 0 };
ok('Reduce flashing on: an ordinary aeroplane low and fast is blurred', SB.keepNow({ ...low, reduce: true }) === SB.KEEP);
ok('Reduce flashing off: it is not', SB.keepNow({ ...low, reduce: false }) === 0);
ok('Reduce flashing off: the sleigh still is (its own law, as it always was)', SB.keepNow({ ...low, reduce: false, sleigh: true, acSpeed: 5000, eyeSpeed: 5000 }) === SB.keepFor(5000, 120));
ok('the sleigh, Reduce flashing on: no less than its own', SB.keepNow({ ...low, reduce: true, sleigh: true, acSpeed: 5000, eyeSpeed: 5000 }) >= SB.keepFor(5000, 120));
ok('drive mode (a car, a boat): none, sleigh or no sleigh', SB.keepNow({ ...low, reduce: true, mode: 'drive' }) === 0 && SB.keepNow({ ...low, reduce: true, mode: 'drive', sleigh: true, acSpeed: 5000 }) === 0);
ok('the menu, the debrief: none', SB.keepNow({ ...low, reduce: true, state: 'menu' }) === 0 && SB.keepNow({ ...low, reduce: true, state: 'debrief' }) === 0);
ok('a wreck: none', SB.keepNow({ ...low, reduce: true, crashed: true }) === 0);
ok('a lens that stands still (Tower, Fly-by, a paused game): none', SB.keepNow({ ...low, reduce: true, eyeSpeed: 0 }) === 0 && SB.keepNow({ ...low, reduce: true, state: 'paused', eyeSpeed: 0 }) === 0);
ok('a replay (the game held, the lens flying): blurred like the flight was', SB.keepNow({ ...low, reduce: true, state: 'paused', acSpeed: 0 }) === SB.KEEP);

/* ---- 4. the aeroplane stays sharp ---- */
ok('sharp: an aeroplane still in the view costs nothing', SB.stillLimit(0) === 1 && SB.keepNow({ ...low, reduce: true, movedDeg: 0 }) === SB.KEEP);
ok('sharp: the more its image moves, the less is kept, down to none', SB.stillLimit(SB.GHOST_DEG / 2) === 0.5 && SB.stillLimit(SB.GHOST_DEG) === 0 && SB.stillLimit(5) === 0
  && SB.keepNow({ ...low, reduce: true, movedDeg: SB.GHOST_DEG / 2 }) === 0.5 && SB.keepNow({ ...low, reduce: true, movedDeg: 2 }) === 0);
ok('sharp: the trail it may leave is under a degree of the view', SB.GHOST_DEG > 0 && SB.GHOST_DEG < 1);
// The trail: what moves `d` degrees a frame and is kept at k leaves about d / (1 - k) degrees behind it.
ok('sharp: whatever the motion, the trail is no longer than that', (() => {
  for (let d = 0.01; d < 3; d += 0.01) {
    const k = SB.keepNow({ ...low, reduce: true, movedDeg: d });
    if (k > 0 && d / (1 - k) > SB.GHOST_DEG + 1e-9) return false;
  }
  return true;
})());
ok('sharp: the sleigh keeps its own whatever it does (Mach 17 cannot be flown without)', SB.keepNow({ ...low, reduce: true, sleigh: true, acSpeed: 5000, eyeSpeed: 5000, movedDeg: 3 }) === SB.keepFor(5000, 120));

/* ---- 5. wiring ---- */
const src = read('src/features/speed-blur.js');
ok('wiring: it reads the Reduce flashing switch and the ground under the eye', /FLASH\.reduce/.test(src) && /heightAt\(cam\.x, cam\.z\)/.test(src));
ok('wiring: a start, a stop and a cut begin it again', /startMode\(\)\s*\{\s*S\.have = false/.test(src) && /stop\(\)\s*\{\s*S\.have = false/.test(src) && /if \(cut\) \{\s*S\.cuts\+\+;\s*S\.have = false/.test(src));
ok('wiring: an error switches it off, never the picture', /switched off/.test(src) && /this\.renderFrame = draw/.test(src));
ok('wiring: the features list brings it (after the menu: not in the first load)', /import '\.\/speed-blur\.js';/.test(read('src/features/index.js')) && !/speed-blur/.test(read('src/main.js')));
ok('wiring: precached', read('sw.js').includes("'src/features/speed-blur.js'"));
const menus = read('src/ui/menus.js');
ok('Settings: the Reduce flashing words say it in plain words', /blurs the\s+ground a little when you fly low and fast/.test(menus) && /a sharp picture at any speed/.test(menus) && /data-set="reduceFlashing"/.test(menus));
const fl = read('tests/features/flicker.browser.js');
ok('the flicker suite flies the old failures (island, airfield, town, sea)', (fl.match(/name: 'low and fast: /g) || []).length === 4 && /400 ft over the island/.test(fl) && /over the airfield/.test(fl) && /over Kestrel town/.test(fl) && /over the open sea/.test(fl));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
