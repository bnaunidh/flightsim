/**
 * Winch holds count a landing too (owner, 2026-12-09: "for helicopter missions when u gotta
 * help/hover you can also land"). HoverTask, driven with a stand-in aircraft:
 *   - hovering in the band inside the circle fills the hold (as before);
 *   - skids on dry ground inside the circle, stopped, fills it the same;
 *   - on the ground OUTSIDE the circle, moving on the ground, afloat on the sea, ditched,
 *     in a hover lesson, or on a step that says land: false — it does not.
 */
import * as THREE from '../../src/vendor/three.module.js';
import { HoverTask } from '../../src/game/missions-heli.js';

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

const spot = new THREE.Vector3(100, 0, 100);
function run(acOver, spec = {}, seconds = 12) {
  const notes = [];
  const ac = { pos: new THREE.Vector3(102, 0, 101), groundSpeed: 0, onGround: true, onWater: false, ditched: false, crashed: false, rotor: { heightAbove: 0 }, ...acOver };
  const ctx = { ac, sim: { hud: { notify: (t) => notes.push(t) } }, data: {} };
  const h = new HoverTask({ at: () => spot, label: 'Casualty', ...spec }).attach(ctx);
  for (let t = 0; t < seconds; t += 0.1) h.update(0.1, ctx);
  return { held: +h.held.toFixed(1), done: h.done, notes };
}

const hover = run({ onGround: false, rotor: { heightAbove: 20 }, groundSpeed: 0.4 });
ok('a steady hover in the band over the circle fills the hold', hover.done, JSON.stringify(hover.held));
const land = run({});
ok('landed and stopped inside the circle fills the hold the same', land.done, `${land.held} s; ${land.notes.join(' / ')}`);
ok('the player is told they are coming aboard, not that a cable is running', land.notes.some((n) => /coming aboard/.test(n)) && !land.notes.some((n) => /Cable running/.test(n)), land.notes.join(' / '));
ok('the winch start says landing is allowed', land.notes.some((n) => /land in the circle/.test(n)), land.notes[0]);
const outside = run({ pos: new THREE.Vector3(140, 0, 100) });
ok('landed outside the circle does not count', outside.held === 0, `${outside.held} s`);
const rolling = run({ groundSpeed: 3 });
ok('rolling on the ground does not count', rolling.held === 0, `${rolling.held} s`);
const sea = run({ onWater: true });
ok('afloat on the sea does not count (a swimmer is winched)', sea.held === 0, `${sea.held} s`);
const dit = run({ ditched: true });
ok('ditched does not count', dit.held === 0, `${dit.held} s`);
const crash = run({ crashed: true });
ok('crashed does not count', crash.held === 0, `${crash.held} s`);
const lesson = run({}, { lesson: true, aglMin: 4, aglMax: 11 });
ok('a hover lesson still wants a hover (landing teaches nothing there)', lesson.held === 0 && !lesson.notes.some((n) => /land in the circle/.test(n)), `${lesson.held} s`);
const noLand = run({}, { land: false });
ok('a step that says land: false still wants the hover', noLand.held === 0, `${noLand.held} s`);

console.log(`\nheli-land-winch: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
