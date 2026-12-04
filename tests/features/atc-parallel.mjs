/**
 * ATC and the PARALLEL runway (team C, v83.0). The owner: ATC must not send
 * the player around or hold them for traffic on the parallel runway, only
 * for conflicts on the same runway — Gateway's 09L (the traffic's) and 09R
 * (the parallel, 240 m south-ish of it).
 *
 *   node tests/features/atc-parallel.mjs
 *
 * The controller (src/game/atc-controller.js) measured traffic "on final"
 * as anything within 1,500 m either side of the field's centreline, and the
 * director's runwayBusy (src/game/atc-director.js) only ever looked at the
 * main runway: so a player lined up on 09R was held short for an arrival on
 * final to 09L, sequenced "number two" behind it (no landing clearance), and
 * sent round off a final to 09R by an aeroplane rolling out on 09L.
 *
 * Pins: with `lanes` / `lane` in the snapshot (atc-plus.js snapOf), traffic
 * in line with the other runway is not a conflict, not a sequence and not a
 * go-around; in line with yours it still is; with no parallel (no lanes) the
 * old rule is untouched. And the director's runwayBusy reads your lane.
 */
import { readFileSync } from 'node:fs';

const C = await import('../../src/game/atc-controller.js');
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

// Gateway-like: the field's centreline z 0 (09L), the parallel 240 m to the side (cross -240 in the 09 frame).
const field = { name: 'Gateway', x: -1800, z: 0, elev: 0, crs: 90, rw: 'zero nine right' };
const PAR = -240;
function snap(o = {}) {
  return {
    t: 0, cs: 'Island 123', field, wind: null, onGround: false, onRunway: false, nearRunway: false, lined: false,
    gs: 60, airborneTime: 100, x: -20000, z: 0, altFt: 3000, aglFt: 3000, hdg: 90, kts: 150, vsFpm: 0, cls: 'jet',
    zone: null, dest: null, runwayBusy: false, crashed: false, traffic: [], ...o,
  };
}
const crossOf = (s, z) => C.frameOf(s, s.field.x, z).cross;
const s0 = snap();
const zPar = (() => { for (const z of [240, -240]) if (Math.abs(crossOf(s0, z) - PAR) < 1) return z; return 240; })();
// An arrival on final to 09L, 3 km out, 600 ft.
const onFinalL = { id: 't1', cs: 'Kanal 47', type: 'A320', x: field.x - 3000, z: 0, altFt: 600, hdg: 90, vsFpm: -700, kts: 140, phase: 'approach', onGround: false };
const lanes = [0, PAR];

{
  const sR = snap({ onGround: true, onRunway: true, lined: true, gs: 0, x: field.x + 100, z: zPar, altFt: 0, aglFt: 0, traffic: [onFinalL], lanes, lane: 1 });
  ok('lined up on 09R: an arrival on final to 09L is NOT a conflict', C.runwayConflict(sR) === null, JSON.stringify(C.runwayConflict(sR)));
  const sL = snap({ onGround: true, onRunway: true, lined: true, gs: 0, x: field.x + 100, z: 0, altFt: 0, aglFt: 0, traffic: [onFinalL], lanes, lane: 0 });
  ok('lined up on 09L: an arrival on final to 09L IS a conflict', !!(C.runwayConflict(sL) && C.runwayConflict(sL).o), JSON.stringify(C.runwayConflict(sL)));
  const sNo = snap({ onGround: true, onRunway: true, lined: true, gs: 0, x: field.x + 100, z: zPar, altFt: 0, aglFt: 0, traffic: [onFinalL] });
  ok('no parallel known (no lanes): the old 1,500 m rule stands', !!C.runwayConflict(sNo));
  ok('sameLane: with no lanes everything is in line', C.sameLane(snap(), 1400) === true);
  ok('sameLane: 200 m off toward the parallel is the parallel', C.sameLane(snap({ lanes, lane: 0 }), -200) === false && C.sameLane(snap({ lanes, lane: 1 }), -200) === true);
}

/* The hold short, played: told to hold short on 09R, an arrival on final to 09L — line up, not "traffic on final". */
{
  const ctl = new C.AtcController();
  ctl.st.holdShort = true;
  const mk = () => snap({ onGround: true, onRunway: false, nearRunway: true, gs: 0, x: field.x - 60, z: zPar, altFt: 0, aglFt: 0, traffic: [onFinalL], lanes, lane: 1 });
  const ev = [];
  for (let t = 0; t < 20; t += 0.25) ev.push(...ctl.step(0.25, mk()));
  const txt = ev.filter((e) => e.text).map((e) => e.text).join(' | ');
  ok('holding short of 09R with traffic on final to 09L: lined up, not held for it', /line up and wait/i.test(txt) && !/traffic on final/i.test(txt), txt);
  const ctl2 = new C.AtcController();
  ctl2.st.holdShort = true;
  const ev2 = [];
  const mk2 = () => snap({ onGround: true, onRunway: false, nearRunway: true, gs: 0, x: field.x - 60, z: 0, altFt: 0, aglFt: 0, traffic: [onFinalL], lanes, lane: 0 });
  for (let t = 0; t < 20; t += 0.25) ev2.push(...ctl2.step(0.25, mk2()));
  const txt2 = ev2.filter((e) => e.text).map((e) => e.text).join(' | ');
  ok('holding short of 09L with traffic on final to 09L: still held ("traffic on final")', /hold short.*traffic on final/i.test(txt2) && !/line up and wait/i.test(txt2), txt2);
}

/* Sequencing: on a final to 09R behind an arrival to 09L: no "number two" (it blocks the landing clearance). */
{
  const ahead = { ...onFinalL, x: field.x - 2500 };
  const run = (lane, z) => {
    const ctl = new C.AtcController();
    ctl.st.unit = 'tower';
    const ev = [];
    for (let t = 0; t < 10; t += 0.25) ev.push(...ctl.step(0.25, snap({ x: field.x - 7000, z, altFt: 2000, aglFt: 2000, kts: 150, zone: { name: 'GATEWAY TOWER', freq: '118.30' }, traffic: [ahead], lanes, lane })));
    return ev.filter((e) => e.text).map((e) => e.text).join(' | ');
  };
  const r = run(1, zPar);
  ok('final to 09R behind an arrival to 09L: not sequenced behind it', !/number two/i.test(r), r);
  const l = run(0, 0);
  ok('final to 09L behind an arrival to 09L: number two, follow it', /number two/i.test(l), l);
}

/* The go-around is the snapshot's runwayBusy, which is now lane-aware (the director). */
{
  const ctl = new C.AtcController();
  const ev = [];
  for (let t = 0; t < 4; t += 0.25) ev.push(...ctl.step(0.25, snap({ x: field.x - 900, z: zPar, altFt: 250, aglFt: 250, kts: 140, vsFpm: -700, runwayBusy: false, zone: { name: 'GATEWAY TOWER', freq: '118.30' }, lanes, lane: 1 })));
  ok('short final to 09R with nothing on 09R (runwayBusy false): no go-around', !ev.some((e) => /go around/i.test(e.text || '')), ev.map((e) => e.text).join(' | '));
  const ctl2 = new C.AtcController();
  const ev2 = [];
  for (let t = 0; t < 4; t += 0.25) ev2.push(...ctl2.step(0.25, snap({ x: field.x - 900, z: 0, altFt: 250, aglFt: 250, kts: 140, vsFpm: -700, runwayBusy: true, zone: { name: 'GATEWAY TOWER', freq: '118.30' }, lanes, lane: 0 })));
  ok('short final to 09L with traffic on 09L (runwayBusy true): go around', ev2.some((e) => /go around/i.test(e.text || '')), ev2.map((e) => e.text).join(' | '));
}

/* The wiring. */
{
  const dir = read('src/game/atc-director.js');
  const plus = read('src/features/atc-plus.js');
  ok("the director's runwayBusy reads your lane (laneIndex over lanes()), not only the main runway", /runwayBusy\(sim\)[\s\S]{0,700}laneIndex\(lanes, ac\.pos\.z\)/.test(dir) && !/isOnRunway\(e\.pos\.x, e\.pos\.z, 6\)/.test(dir));
  ok('atc-plus puts lanes and your lane in the snapshot', /lanes, lane,/.test(plus) && /sim\.atc\.lanes\(\)/.test(plus));
  const D = await import('../../src/game/atc-director.js').catch(() => null);
  if (D && D.laneIndex) {
    const L = [{ cz: 0 }, { cz: 240 }];
    ok('laneIndex: nearest centreline', D.laneIndex(L, 200) === 1 && D.laneIndex(L, 100) === 0 && D.laneIndex([{ cz: 0 }], 999) === 0);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
