/**
 * The meteor shower summoned from the pause card lasts 90 s of GAME time
 * (team C, v83.0). It was a 90 000 ms setTimeout: it ran out while the game
 * sat paused (a shower nobody saw), and under a 2x/4x sim rate — or a check
 * driving sim.step() — it outlived its own event, so sim.activeEvents had
 * let go of it while ATC's disaster (atc-disasters.js activeHazards: the
 * shower is live while sim.meteors.active) stayed up long after.
 *
 *   node tests/features/meteor-clock.mjs
 *
 * Drives the extension's own update hook with a fake meteor field: 89 s of
 * game time leaves it running, 91 s ends it; no wall-clock timer is armed;
 * a meteor MISSION's shower is never ended by it.
 */
import { readFileSync } from 'node:fs';

globalThis.document = { createElement: () => ({ getContext: () => null, style: {}, classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, querySelector: () => null, querySelectorAll: () => [] }), body: { appendChild() {} }, documentElement: { classList: { toggle() {} } }, querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis;

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

const src = readFileSync(new URL('../../src/features/atc-disasters.js', import.meta.url), 'utf8');
ok('no wall-clock timer ends the shower', !/meteorTimer|setTimeout\([^)]*m\.end\(\)/.test(src));

const realSetTimeout = globalThis.setTimeout;
let armed = 0;
globalThis.setTimeout = (fn, ms, ...a) => { if (ms >= 60000) armed++; return realSetTimeout(fn, 0, ...a); };
let A = null;
const E = await import('../../src/game/extensions.js');
try {
  A = await import('../../src/features/atc-disasters.js');
} catch (e) {
  ok('atc-disasters loads in node', false, String(e && e.message));
}
if (A) {
  const ext = (E.extStatus ? E.extStatus() : []).find((x) => x.id === 'atc-disasters');
  const reg = (E.extensions ? E.extensions() : []).find((x) => x.id === 'atc-disasters') || null;
  const hooks = reg || null;
  const makeSim = (category = null) => {
    const m = { active: false, mode: null, ended: 0, begin(o) { this.active = true; this.mode = o.mode; }, end() { this.active = false; this.ended++; } };
    return { mode: 'free', state: 'flying', meteors: m, runner: { def: category ? { category } : null, status: 'running' }, disasterDials: {}, hud: { notify() {} }, menus: {}, activeEvents: {} };
  };
  const sim = makeSim();
  const began = A.METEOR_EVENT.apply(sim);
  ok('the pause card starts a shower', began === true && sim.meteors.active, `${began}`);
  ok('…without arming a long setTimeout', armed === 0, `${armed} armed`);
  if (hooks && typeof hooks.update === 'function') {
    for (let t = 0; t < 89; t += 0.5) hooks.update(sim, 0.5);
    ok('89 s of game time: still raining', sim.meteors.active);
    for (let t = 0; t < 2; t += 0.5) hooks.update(sim, 0.5);
    ok('91 s of game time: over', !sim.meteors.active && sim.meteors.ended === 1);
    const ms = makeSim('meteor');
    A.METEOR_EVENT.apply(ms);
    for (let t = 0; t < 100; t += 0.5) hooks.update(ms, 0.5);
    ok("a meteor mission's shower is left to the mission", ms.meteors.active);
  } else {
    ok('the update hook ticks the shower (source)', /update\(sim, dt\) \{[\s\S]{0,120}X\.meteorLeft -= dt;[\s\S]{0,260}m\.end\(\)/.test(src), ext ? '' : 'extension registry not reachable');
  }
}
globalThis.setTimeout = realSetTimeout;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
