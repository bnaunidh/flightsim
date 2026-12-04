/**
 * Story: no checkpoint while an aeroplane is stopped OFF the field, and no
 * "Skip to the runway" for a flight that did not start on one (team C,
 * v83.0). The owner: "i found a glitch with chapter 6, i landed on a
 * mountain than crashed than it said skip to runway and i pressed it".
 *
 *   node tests/features/story-offfield.mjs
 *
 * What happened: stopped on a mountain, the chapter's rolling autosave (and
 * any step that completed there) took a checkpoint ON the mountain; the
 * crash's Retry put the Meridian back there, stopped, and the passengers
 * panel — seeing an airliner on the ground that had not been airborne since
 * the respawn — offered its gate-start "Skip to the runway", which
 * teleported the chapter's aeroplane on to runway 09 mid-escort.
 *
 * Pins (the browser half, story-offfield.browser.js, plays it in chapter 6
 * and chapter 1):
 *   - director.js offFieldStop: an aeroplane on the ground off every runway,
 *     taxiway and apron is "off the field" (every aeroplane chapter lands on a runway);
 *     a helicopter, a boat, a floatplane or a stop on a runway is not;
 *   - saveCheckpoint and the rolling save refuse while off the field, and on
 *     a crashed aeroplane;
 *   - passengers.js: the skip needs a ground start AT an airfield, decided on
 *     the first frame (after a Retry has laid its pose), and never on a crash.
 */
import { readFileSync } from 'node:fs';

globalThis.document = { createElement: () => ({ getContext: () => null, style: {}, classList: { toggle() {} } }), body: { appendChild() {} }, documentElement: { classList: { toggle() {} } } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

const D = await import('../../src/story/director.js');
const T = await import('../../src/world/terrain.js');
T.applyMap('kestrel');
const R = T.AIRPORT.runway;

const sim = (o = {}) => ({
  mode: 'mission',
  aircraftType: { id: 'meridian', class: 'Airliner' },
  aircraft: { onGround: true, crashed: false, pos: { x: 0, y: 0, z: 0 }, ...o.ac },
  runner: { activeTarget: () => o.target || null },
  ...o.sim,
});
// A spot well away from the field (the hills inland), whatever its height.
const off = { x: R.cx + 4200, y: 0, z: R.cz - 3100 };

ok('offFieldStop is exported', typeof D.offFieldStop === 'function');
ok('stopped off the field (no runway, taxiway or apron under it): off the field', D.offFieldStop(sim({ ac: { pos: off } })) === true);
ok('stopped on the runway: not off the field', D.offFieldStop(sim({ ac: { pos: { x: R.cx, y: 0, z: R.cz } } })) === false);
ok('in the air: not a stop', D.offFieldStop(sim({ ac: { pos: off, onGround: false, agl: 300, groundSpeed: 70 } })) === false);
ok('bouncing slowly a metre over the slope: still a stop', D.offFieldStop(sim({ ac: { pos: off, onGround: false, agl: 1.2, groundSpeed: 6 } })) === true);
ok('fast and low (a low pass, the flare): not a stop', D.offFieldStop(sim({ ac: { pos: off, onGround: false, agl: 2, groundSpeed: 60 } })) === false);
ok('a helicopter may stop anywhere', D.offFieldStop(sim({ ac: { pos: off, rotor: {} } })) === false);
ok('a boat may stop anywhere', D.offFieldStop(sim({ ac: { pos: off, spec: {} } })) === false);
ok('a floatplane may stop on the water', D.offFieldStop(sim({ ac: { pos: off }, sim: { aircraftType: { id: 'petrel', class: 'Floatplane' } } })) === false);
ok("next to the step's target is no exception (chapter 1's target is the fireball flying alongside)", D.offFieldStop(sim({ ac: { pos: off }, target: { pos: { x: off.x + 100, z: off.z } } })) === true);

const dir = read('src/story/director.js');
ok('saveCheckpoint refuses on a crash and off the field', /export function saveCheckpoint[\s\S]{0,500}craft\.crashed\) return false;[\s\S]{0,80}offFieldStop\(sim\)\) return false;/.test(dir));
ok('the rolling save (safeToSave) refuses off the field', /function safeToSave\(sim\)[\s\S]{0,200}offFieldStop\(sim\)\) return false;/.test(dir));

const pax = read('src/features/passengers.js');
ok('passengers: the skip needs a ground start at an airfield (groundStart), and refuses on a crash', /function skipToRunway\(sim\)[\s\S]{0,200}!S\.groundStart \|\| ac\.crashed\) return false;/.test(pax));
ok('passengers: the panel offers the skip only for a ground start at an airfield', /S\.groundStart && !ac\.crashed && \(PAX\.stage === 'ready'/.test(pax));
ok('passengers: groundStart is decided on the first frame (after a Retry has laid its pose), from the field\'s pavement', /function firstFrame\(sim\)[\s\S]{0,600}S\.groundStart = !S\.airborneEver && ac\.onGround && onAirfield\(/.test(pax));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
