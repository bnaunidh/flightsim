/**
 * The autopilot's speed range follows the aeroplane, and the hand-flown types
 * have none (the owner, 2026-11-27: "different speed maxes for different
 * aircraft, and remove autopilot from aircraft that don't have them").
 * Run: node tests/features/ap-limits.mjs
 */
globalThis.document = { createElement: () => ({ getContext: () => null, style: {}, classList: { add() {}, toggle() {} } }), body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, documentElement: { classList: { toggle() {}, add() {} } } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis.window || { addEventListener() {} };
const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}
const { AIRCRAFT, getAircraft, performanceFor } = await imp('src/aircraft/types.js');
const AP = await imp('src/flight/autopilot.js');
const L = (id) => AP.apSpeedLimits(getAircraft(id).aero);
ok('the Skylark tops out well under a jet (its Vne, not 260)', L('skylark').hi <= 160 && L('skylark').hi >= 120, JSON.stringify(L('skylark')));
ok('a 747 goes faster than the Skylark could', L('b747').hi > L('skylark').hi + 100, JSON.stringify(L('b747')));
let bad = [];
for (const t of AIRCRAFT) {
  if (!t.aero || (t.shape && t.shape.power && t.shape.power.rotor)) continue;
  const l = AP.apSpeedLimits(t.aero);
  const p = performanceFor(t.id);
  if (!(l.lo >= p.stallClean * 1.2 && l.hi <= p.vne && l.hi > l.lo)) bad.push(`${t.id} ${l.lo}-${l.hi} (stall ${p.stallClean}, vne ${p.vne})`);
}
ok('every aeroplane: above 1.2x its clean stall, never past its Vne', bad.length === 0, bad.join('; '));
ok('hand-flown types have no autopilot', ['petrel', 'r44', 'bell407'].every((id) => !AP.hasAutopilot(getAircraft(id))));
ok('the airliners, fighters, every custom plane, the Skylark and the big helicopters keep it', ['skylark', 'a320', 'b747', 'f22', 'massimo', 'tpose', 'speedster', 'x1', 'af1', 'harrier', 'h145', 'uh60'].every((id) => AP.hasAutopilot(getAircraft(id))));
console.log(`\nap-limits: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
