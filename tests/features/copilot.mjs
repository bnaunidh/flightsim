/**
 * Node checks for FLY AS CO-PILOT (features/copilot). Run from the repo root:
 *
 *   node tests/features/copilot.mjs
 *
 *   1. THE WAY IN. hook.js registers the key (copilotControl) and nothing
 *      else; it fetches ./index.js only when the seat is chosen; the door
 *      menu, the walk-up and the SYSTEMS panel go through it; Passenger is
 *      the passenger lane's (features/passenger). main.js's static graph reaches none of it (first load).
 *   2. WHO HAS A RIGHT SEAT. The airliners and airlifters (C-17, B-52) do;
 *      the trainer, the fighters, the helicopters say "single pilot".
 *   3. THE CAPTAIN'S WORDS. Every line fills its slots and never comes twice
 *      in a row; none of them is spoken by text-to-speech (the session speaks
 *      through sim.speak's 'captain' voice, the instructor's formant voice).
 *   4. THE GROUND ROUTE. GroundRoute walks a path at taxi speed, slows in the
 *      turn and stops exactly at its end.
 *   5. A WORLD MAP FIELD. groundField() makes the taxiway, the connectors,
 *      the holding point and the apron out of a field's own pavement.
 *   6. THE CARD. Its controls are 44 px on a touch screen (the radio card's
 *      .ps-btn rule) and nothing on it animates or blinks.
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
};

const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const src = (p) => readFileSync(new URL(p, root), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} copilot: ${name}${detail ? ` -- ${detail}` : ''}`);
};

/* ---- 1. the way in ---- */
const hookSrc = src('src/features/copilot/hook.js');
const I = await load('src/flight/input.js');
const HOOK = await load('src/features/copilot/hook.js');
const a = I.ACTIONS.copilotControl;
ok('the key is in the one registry (Flying, plane, 3)', !!a && a.group === 'Flying' && a.ctx.includes('plane') && a.default.includes('Digit3'), a ? `${a.group} ${a.ctx} ${a.default}` : 'missing');
ok('hook.js fetches the co-pilot only by import() — no static import of it', /import\('\.\/index\.js'\)/.test(hookSrc) && !/^import .* from '\.\/(index|captain|ui|lines)\.js'/m.test(hookSrc));
ok('features/index.js brings in only the hook', /import '\.\/copilot\/hook\.js'/.test(src('src/features/index.js')) && !/copilot\/index\.js/.test(src('src/features/index.js')));
const board = src('src/features/jetway/board.js');
ok('the door menu offers Fly as co-pilot through the hook, greyed with the reason when it cannot', /data-seat="copilot"\$\{no \? ' disabled' : ''\}/.test(board) && /flyAsCopilot\(sim, \{ from: 'door' \}\)/.test(board));
ok('Passenger is no longer "coming soon": the passenger lane has it (features/passenger)', !/coming soon/.test(board) && /data-seat="passenger"/.test(board));
ok('a walk-up to a parked airliner offers it (rides.js, E: the seat menu)', /id: 'rides:copilot'/.test(src('src/features/rides.js')) && /flyAsCopilot\(sim, \{ from: 'ride'/.test(src('src/features/rides.js')));
ok('the SYSTEMS panel has FLY AS CO-PILOT', /act: 'sysCopilot'/.test(src('src/features/systems-panel.js')));
const sw = src('sw.js');
const files = ['hook', 'index', 'captain', 'lines', 'ui'];
ok('every co-pilot file is precached by hand (sw.js)', files.every((f) => sw.includes(`'src/features/copilot/${f}.js'`)), files.filter((f) => !sw.includes(`'src/features/copilot/${f}.js'`)).join(', ') || 'all five');
const cov = await load('src/ui/touch-coverage.js');
const row = cov.TOUCH_COVERAGE.copilotControl;
ok('the key has its touch control: the card\'s button', !!row && row.via === 'feature' && src(row.file).includes(row.needle), row ? `${row.file} / ${row.needle}` : 'no row');

/* ---- 2. who has a right seat ---- */
const T = await load('src/aircraft/types.js');
const get = (id) => T.getAircraft(id);
const two = ['a320', 'b747', 'b737', 'q400', 'c17', 'b52', 'af1', 'concorde'];
const one = ['skylark', 'courier', 'f22', 'vanguard', 'harrier', 'r44', 'petrel', 'massimo'];
ok('the airliners and airlifters have a right-hand seat', two.every((id) => HOOK.multiCrew(get(id))), two.filter((id) => !HOOK.multiCrew(get(id))).join(', ') || two.join(' '));
ok('single-pilot types say "single pilot"', one.every((id) => HOOK.seatWhy({ mode: 'free' }, get(id)) === HOOK.SINGLE_PILOT), one.map((id) => `${id}: ${HOOK.seatWhy({ mode: 'free' }, get(id)) || 'ok'}`).join(', '));
ok('not in a mission', HOOK.seatWhy({ mode: 'mission' }, get('a320')) === 'Free Flight only');

/* ---- 3. the captain's words ---- */
const L = await load('src/features/copilot/lines.js');
let seq = 0;
const rand = () => [0.1, 0.1, 0.1, 0.5, 0.9][seq++ % 5];
const sayL = L.makeLines(rand);
let repeats = 0;
let unfilled = 0;
const slots = { name: 'Reyes', cs: 'Airbus three two zero', field: 'Kestrel', rw: 'zero nine', dest: 'Kestrel', via: 'Gull Rock', min: 9, alt: '4,000 feet', stand: 3 };
for (const k of Object.keys(L.LINES)) {
  let last = '';
  for (let i = 0; i < 6; i++) {
    const t = sayL(k, slots);
    if (L.LINES[k].length > 1 && t === last) repeats++;
    if (/[{}]/.test(t) || !t) unfilled++;
    last = t;
  }
}
ok('every line fills its slots, and a key never says the same line twice running', repeats === 0 && unfilled === 0, `${Object.keys(L.LINES).length} keys; ${repeats} repeats, ${unfilled} unfilled`);
ok('a missing slot leaves clean words', L.fill('Over {via} now.', {}) === 'Over now.', L.fill('Over {via} now.', {}));
const idx = src('src/features/copilot/index.js');
ok('the captain speaks through the game\'s radio voices (the instructor\'s, relabelled) — no speech synthesis', /VOICES\.captain = \{ \.\.\.VOICES\.instructor/.test(idx) && !/speechSynthesis|SpeechSynthesisUtterance/.test(idx + src('src/features/copilot/captain.js')));

/* ---- 4. the ground route ---- */
const P = await load('src/features/traffic/path.js');
const CAP = await load('src/features/copilot/captain.js');
const path = new P.Draft().fillet([{ x: 0, z: 0, r: 0 }, { x: 200, z: 0, r: 24 }, { x: 200, z: -200, r: 0 }], 3, 6).finish();
const g = new CAP.GroundRoute(path, { vmax: 8 });
let vmaxSeen = 0;
let vTurn = 99;
let t = 0;
while (!g.step(1 / 30) && t < 400) {
  t += 1 / 30;
  vmaxSeen = Math.max(vmaxSeen, g.v);
  const p = g.pose();
  if (p.x > 185 && p.z > -15) vTurn = Math.min(vTurn, g.v);
}
const end = g.pose();
ok('the taxi: up to taxi speed, slower round the corner, stopped at the end of the route', g.done && vmaxSeen <= 8.01 && vmaxSeen > 7 && vTurn < 6.5 && Math.hypot(end.x - 200, end.z + 200) < 0.3 && g.v === 0,
  `${t.toFixed(0)} s; top ${vmaxSeen.toFixed(1)} m/s, corner ${vTurn.toFixed(1)} m/s; ends ${end.x.toFixed(1)},${end.z.toFixed(1)} heading ${end.h.toFixed(0)}`);

/* ---- 5. a World Map field ---- */
const PV = await load('src/world/worldmap/preview.js');
const marram = PV.airportById('marram');
const f = CAP.groundField({ ...marram, loaded: false });
ok('a World Map field\'s pavement makes a taxiway, connectors, a holding point between them and the runway, and an apron', !!f && f.connectors.length >= 3 && Math.abs(f.holdZ - f.cz) > f.halfWidth + 5 && Math.abs(f.holdZ - f.cz) < Math.abs(f.twZ - f.cz) && !!f.apron,
  f ? `taxiway z ${f.twZ - f.cz}, hold z ${(f.holdZ - f.cz).toFixed(0)}, ${f.connectors.length} connectors, apron ${f.apron && Math.round(f.apron.x - f.cx)},${f.apron && Math.round(f.apron.z - f.cz)}` : 'none');
const isl = CAP.islandRoute({ cx: 0, cz: 0, elev: 14, length: 1100, halfWidth: 17, dir: 1 });
ok('an island trip: out along the runway, round, and back to the approach side', isl.route.length >= 3 && isl.route[0].x > 500 && isl.route[isl.route.length - 1].x < -5000, isl.route.map((p) => `${p.code}@${Math.round(p.x)},${Math.round(p.z)}`).join(' '));

/* ---- 6. the card ---- */
const ui = src('src/features/copilot/ui.js');
ok('the card is the radio card\'s classes (ps-card, ps-head, ps-btn), 44 px under a finger by its rule', /ps-card cop-card/.test(ui) && /ps-btn is-wide/.test(ui) && /html\.is-touch-device \.ps-btn \{ min-height: 44px; \}/.test(src('src/features/pilot-systems.js')));
const css = (ui.match(/const CSS = `([\s\S]*?)`/) || [])[1] || '';
ok('nothing on the card animates or blinks (its CSS has no animation or transition)', css.length > 200 && !/animation|@keyframes|transition/.test(css), `${css.length} chars of CSS`);
ok('the right seat: pilot.js builds a first officer from the mirrored eye', /seat === 'right'/.test(src('src/features/cockpit-plus/pilot.js')) && /export function seatEye/.test(src('src/features/cockpit-plus/pilot.js')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
