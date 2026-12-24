/**
 * Node checks for THE WAY IN (features/copilot/captain.js wayIn, 2026-12-23). Run from the repo root:
 *
 *   node tests/features/way-in.mjs
 *
 * The AI captain flew into the hill on every arrival at Cape and at Firewatch (the Autopilot's APPROACH refuses a
 * final with a ridge on it, and she then flew the same final by hand), and at Cullen landed with a 28 kt tailwind
 * because the end into the wind was refused. Now she surveys the ground under each final herself:
 *
 *   1. THE RULE. Firewatch (a strip in a bowl): no way in for any airliner, whatever the wind, and the reason is the
 *      hills. Cape and Cullen: a steeper final than 3 degrees, never over 6. Every other map: the usual 3 degree final
 *      at both ends, and nobody refused on a runway of 800 m or more.
 *   2. FLOWN, the real captain and the real aeroplane: Cape, both ends, lands (it crashed every time); Cullen with
 *      28 kt on the nose of 27 lands on 27 (it landed on 09 with the wind behind); Firewatch diverts from the
 *      platform height, never near the ground.
 *   3. THE WIND. A way in when it is calm and none now: she holds once round, looks again, and then diverts. Never
 *      round and round.
 *   4. THE SESSIONS act on it: refused before the trip starts with airfields to pick (co-pilot), told and crossed to
 *      another field (passenger). (In a page: way-in.browser.js.)
 */
import { readFileSync } from 'node:fs';

const H = await import('./traffic.harness.mjs');
const { TR, THREE } = H;
const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const src = (p) => readFileSync(new URL(p, root), 'utf8');
const PH = await load('src/aircraft/physics.js');
const TY = await load('src/aircraft/types.js');
const NF = await load('src/world/navfield.js');
const CAP = await load('src/features/copilot/captain.js');
const HK = await load('src/features/copilot/hook.js');
const { MAPS } = await load('src/world/maps.js');
const { Weather } = await load('src/world/weather.js');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} way-in: ${name}${detail ? ` -- ${detail}` : ''}`);
};
const KT = 0.514444;
const FT = 3.28084;
const deg = (t) => +((Math.atan(t) * 180) / Math.PI).toFixed(1);
const fieldOf = () => {
  const r = TR.AIRPORT.runway;
  return { cx: r.cx, cz: r.cz, elev: TR.AIRPORT.elev, length: r.length, halfWidth: r.halfWidth };
};
const wayFor = (typeId, kts = 0, from = 90) => {
  PH.applyAircraft(typeId);
  return CAP.wayIn ? CAP.wayIn(fieldOf(), typeId, { windSpeedKts: kts, windDirDeg: from }, { tdMax: PH.SPEC.touchdownMax || 62, aim0: 200, clean: !PH.SPEC.spoilers }) : null;
};
const crew = TY.AIRCRAFT.filter((t) => HK.multiCrew(t)).map((t) => t.id);

/* ---- 1. the rule ---- */
if (!CAP.wayIn) ok('captain.js surveys the way in (wayIn)', false, 'no wayIn: she flies whatever final the plan gave her');
else {
  H.loadMap('firewatch');
  const fw = [];
  for (const id of crew) for (const [k, d] of [[0, 90], [5, 90], [15, 270], [28, 90], [28, 270]]) {
    const w = wayFor(id, k, d);
    if (w.ok || w.why !== 'hill') fw.push(`${id} ${k}@${d}: ${w.ok ? 'ok' : w.why}`);
  }
  ok(`Firewatch: no way in for any of the ${crew.length} airliners in any wind, and the reason is the hills`, crew.length >= 15 && fw.length === 0, fw.join('; ') || `${crew.length} types x 5 winds`);
  H.loadMap('cape');
  const c9 = wayFor('a320', 5, 90);
  const c27 = wayFor('a320', 28, 270);
  ok('Cape, A320: a way in over West Head to 09, steeper than usual and no more than 6 degrees', c9.ok && c9.dir === 1 && deg(c9.tan) > 3.5 && deg(c9.tan) <= 6, `${deg(c9.tan)} degrees, aiming ${c9.aim} m in`);
  ok('Cape, A320, 28 kt from the west: over The Spine to 27 into the wind, no more than 6 degrees', c27.ok && c27.dir === -1 && deg(c27.tan) > 3.5 && deg(c27.tan) <= 6, `${c27.ok ? `${deg(c27.tan)} degrees, aiming ${c27.aim} m in` : c27.why}`);
  const cc = wayFor('concorde', 28, 270);
  ok('Cape, Concorde (no speedbrakes): never a final over 4.5 degrees', !cc.ok || deg(cc.tan) <= 4.5, cc.ok ? `${deg(cc.tan)} degrees` : `no way in: ${cc.why}`);
  H.loadMap('cullen');
  const k27 = wayFor('a320', 28, 270);
  ok('Cullen, A320, 28 kt from the west: 27 into the wind (it was 09 with the wind behind)', k27.ok && k27.dir === -1 && k27.head > 20 && deg(k27.tan) <= 6, `dir ${k27.dir}, ${Math.round(k27.head)} kt on the nose, ${deg(k27.tan)} degrees`);
  // Everywhere else: the usual final at both ends, and nobody refused on 800 m or more.
  const steep = [];
  const refused = [];
  let fields = 0;
  for (const m of MAPS) {
    if (['cape', 'cullen', 'firewatch'].includes(m.id)) continue;
    try {
      H.loadMap(m.id);
    } catch (e) {
      continue;
    }
    if (!TR.AIRPORT || !TR.AIRPORT.runway) continue;
    fields++;
    const len = TR.AIRPORT.runway.length;
    for (const id of crew) for (const [k, d] of [[0, 90], [5, 90], [5, 270], [15, 90], [15, 270], [28, 90], [28, 270], [12, 175]]) {
      const w = wayFor(id, k, d);
      if (w.ends.some((e) => e.tan > Math.tan(Math.PI / 60) + 1e-9)) steep.push(`${m.id} ${id}`);
      if (!w.ok && len >= 800) refused.push(`${m.id} (${len} m) ${id} ${k}@${d}: ${w.why}`);
    }
  }
  ok(`the other ${fields} maps: the usual 3 degree final at both ends for every airliner`, fields >= 25 && steep.length === 0, [...new Set(steep)].slice(0, 6).join('; ') || `${fields} fields x ${crew.length} types x 8 winds`);
  ok('the other maps: nobody is refused on a runway of 800 m or more', refused.length === 0, refused.slice(0, 6).join('; ') || 'none');
}

/* ---- 2 and 3. flown ---- */
/** One arrival from 18 km out (as a passenger's crossing puts her), nobody else about. */
function arrive(map, typeId, dir, kts, from = dir > 0 ? 90 : 270, cap = 2600, each = null) {
  H.loadMap(map);
  const sim = H.makeSim({ typeId, wind: [from, kts] });
  PH.applyAircraft(typeId);
  const w = new Weather();
  Object.assign(w, { windSpeedKts: kts, windDirDeg: from, condition: 'clear', turbulenceScale: 0.5 });
  sim.weather = w;
  sim.traffic = [];
  const ac = new PH.Aircraft();
  ac.mode = 'simplified';
  sim.aircraft = ac;
  const F = { ...fieldOf(), dir };
  const thr = NF.thresholdOf(F);
  const vApp = Math.max(30, TY.performanceFor(typeId).stallLanding * KT * 1.3);
  const x = thr.x - dir * 18000;
  const ground = (px, pz) => Math.max(0, TR.heightAt(px, pz));
  ac.reset({ pos: new THREE.Vector3(x, 0, F.cz), headingDeg: dir > 0 ? 90 : 270, speed: vApp + 40 * KT, altAGL: Math.max(150, F.elev + 700 - ground(x, F.cz)), engineOn: true, gearDown: false, fuel: 0.6 });
  ac.setFlaps(1);
  ac.controls.throttle = 0.6;
  const said = [];
  const C = { say(k) { said.push(k); }, ask() {}, isClosed: () => true, isDone: () => true, radio() {}, slots: () => ({}) };
  const field = CAP.groundField(null);
  const trip = { dir, F, depF: F, field, destField: field, route: [{ x: thr.x - dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true }], viaName: '', standFrom: null, dest: null, cruiseFt: (F.elev + 460) * FT, minutes: 3, hop: null };
  const c = new CAP.Captain(sim, C, trip);
  c.departed = true;
  c.flags.platform = true;
  c.flags.descending = true;
  c.engage('level', (F.elev + 460) * FT, 1000);
  c.ap.targetSpeedKts = vApp / KT + 40;
  c.go('cruise');
  c.pt = 1;
  const R = { end: '', said, minAgl: 1e9, tHold: null, tDivert: null, t: 0 };
  const dt = 0.05;
  for (let t = 0; t < cap; t += dt) {
    R.t = t;
    if (each) each(c, w);
    c.update(dt);
    const o = c.out;
    Object.assign(ac.controls, { pitch: o.pitch, roll: o.roll, yaw: o.yaw, throttle: o.throttle, brakes: o.brakes || 0, trim: 0 });
    ac.autopilotOn = true;
    w.update(dt);
    const { n, h } = PH.frameSteps(dt);
    for (let k = 0; k < n; k++) ac.update(h, w);
    if (!c.landed) R.minAgl = Math.min(R.minAgl, ac.pos.y - ground(ac.pos.x, ac.pos.z));
    if (R.tHold == null && said.includes('holdWind')) R.tHold = t;
    if (ac.crashed) {
      R.end = `CRASHED ${ac.crashReason || ''}`;
      break;
    }
    if (c.divert) {
      R.end = `diverted ${c.divert}`;
      R.tDivert = t;
      break;
    }
    if (c.phase === 'rollout' && R.tdGs == null) R.tdGs = ac.groundSpeed;
    if (c.landed && ac.onGround && ac.groundSpeed < 8) {
      R.end = 'landed';
      R.stopAt = Math.round((ac.pos.x - NF.thresholdOf(c.trip.F).x) * c.trip.F.dir);
      break;
    }
  }
  R.landDir = c.trip.F.dir;
  R.tan = c.trip.F.tan || 0;
  R.len = F.length;
  R.vApp = vApp;
  R.minAgl = Math.round(R.minAgl);
  if (!R.end) R.end = `still ${c.phase} after ${cap} s`;
  return R;
}
const tell = (r) => `${r.end} at ${Math.round(r.t)} s; runway ${r.landDir > 0 ? '09' : '27'}${r.tan ? `, ${deg(r.tan)} degrees` : ''}${r.stopAt != null ? `, stopped ${r.stopAt} m along ${r.len} m` : ''}; said ${r.said.filter((k) => /steep|otherEnd|hold|divert/.test(k)).join(',') || '-'}`;

let r = arrive('cape', 'a320', 1, 5);
ok('Cape, A320, runway 09 over West Head: lands and stops on the runway (it flew into the hill)', r.end === 'landed' && r.stopAt <= r.len + 5, tell(r));
ok('Cape: she says it is a steep one', r.said.includes('steep'), r.said.join(','));
r = arrive('cape', 'q400', -1, 15);
ok('Cape, Q400, runway 27 over The Spine with 15 kt on the nose: lands and stops on the runway', r.end === 'landed' && r.landDir === -1 && r.stopAt <= r.len + 5, tell(r));
r = arrive('cullen', 'a320', -1, 28);
ok('Cullen, A320, 28 kt from the west: lands on 27 into it, slower over the ground than her approach speed', r.end === 'landed' && r.landDir === -1 && r.tdGs < r.vApp - 8 && r.stopAt <= r.len + 5, `${tell(r)}; ${r.tdGs ? Math.round(r.tdGs / KT) : '?'} kt over the ground at touchdown, approach ${Math.round(r.vApp / KT)} kt`);
r = arrive('firewatch', 'a320', 1, 5);
ok('Firewatch, A320: she diverts (hills), says so, and never comes near the ground', /^diverted hill/.test(r.end) && r.said.includes('divertHill') && r.minAgl > 150, `${tell(r)}; lowest ${r.minAgl} m over the ground`);
ok('Firewatch: decided at the start of the approach, not after a look (under 4 minutes from 18 km out)', r.tDivert != null && r.tDivert < 240, `${Math.round(r.tDivert || 0)} s`);

/* ---- 3. the wind ---- */
if (CAP.wayIn) {
  H.loadMap('cape');
  const calm = wayFor('b747', 0, 90);
  const now = wayFor('b747', 5, 270);
  ok('Cape, 747: a way in when it is calm, none with 5 kt from the west, and the reason given is the wind', calm.ok && !now.ok && now.why === 'wind', `calm ${calm.ok}; now ${now.ok ? 'ok' : now.why} (${now.ends.map((e) => `${e.dir > 0 ? '09' : '27'} ${e.why}`).join(', ')})`);
}
r = arrive('cape', 'b747', -1, 5, 270, 2600);
const order = r.said.filter((k) => /holdWind|divert/.test(k)).join('>');
ok('Cape, 747, the wind wrong: she holds once round, looks again, then diverts (never round and round)', order === 'holdWind>divertWind' && /^diverted wind/.test(r.end) && r.tDivert - r.tHold > 60 && r.tDivert - r.tHold < 900, `${tell(r)}; held ${r.tHold != null && r.tDivert != null ? Math.round(r.tDivert - r.tHold) : '?'} s`);
ok('the hold is flown clear of the ground (150 m or more over it)', r.minAgl >= 150, `lowest ${r.minAgl} m`);

// A wind that has gone round to behind her every time she gets there (the checker, 2026-12-23: seven changes of end, an
// hour in the air, in 30 kt that wandered as the game's "changing winds" do).
let turned = '';
r = arrive('cullen', 'a320', 1, 28, 90, 5000, (c, w) => {
  if (c.phase === turned) return;
  turned = c.phase;
  if (c.phase === 'approach' || c.phase === 'cruise') w.windDirDeg = c.trip.F.dir > 0 ? 270 : 90;
});
ok('a wind that keeps going round behind her: two changes of end, then she diverts (it was for ever)', /^diverted wind/.test(r.end) && r.said.filter((k) => k === 'otherEnd').length <= 2 && r.t < 2400, `${tell(r)}`);

/* ---- the way out: high ground off the end, and the wheels cannot wait for a slow first officer ---- */
// (The checker, 2026-12-23: an A321 out of Cape with the wheels still down for the card's twelve seconds flew into The Spine.)
const hill = (map, dir) => {
  H.loadMap(map);
  const q = H.TR.AIRPORT.runway;
  return CAP.Captain.prototype.hillOut.call({ departureF: () => ({ cx: q.cx, cz: q.cz, elev: H.TR.AIRPORT.elev, length: q.length, dir }) });
};
ok('high ground off the end is seen at Cape and not at Kestrel', hill('cape', 1) && hill('cape', -1) && !hill('kestrel', 1) && !hill('kestrel', -1));

/* ---- 4. the sessions act on it ---- */
const cop = src('src/features/copilot/index.js');
const pax = src('src/features/passenger/index.js');
ok('co-pilot: the way in is looked at before the trip starts, and a trip with none is refused with airfields to pick (buttons)', /const way = wayInNow\(sim, S\.trip\.F\);\s*if \(!way\.ok\) \{\s*refuse\(sim, way\.why\);\s*return false;/.test(cop) && /showDebrief\(\{[\s\S]{0,400}actions: \[[\s\S]{0,200}alts\.map/.test(cop) && /label: 'Not now'/.test(cop));
ok('co-pilot: found out in the air, it is the first officer\'s aeroplane (told why)', /if \(cap\.divert && !S\.you\) \{[\s\S]{0,200}youTake\(sim\);[\s\S]{0,200}No safe way in/.test(cop));
ok('co-pilot: with high ground off the end the gear card waits 4 s, not 12', /ask\('gearUp', 0, this\.hillOut\(\) \? 4 : 0\)/.test(src('src/features/copilot/captain.js')) && /window: window \|\| J\.window/.test(cop));
ok('co-pilot: a World Map trip goes only to a field with a way in', /wayInNow\(sim, \{ cx: a\.x, cz: a\.z/.test(cop));
ok('passenger: the cabin is told why and where to, the flight crosses there, once', /function divertTick\(sim\)/.test(pax) && /S\.cap\.divert\) divertTick\(sim\)/.test(pax) && /we cannot land at \$\{S\.pass\.to\.name\}/.test(pax) && /worldMapOn\(\) \|\| S\.diverted \? null/.test(pax) && /hop\(sim, 'divert'\)/.test(pax));
ok('passenger: a flight with no way in at a field on this map is not boarded', /if \(!S\.trip\.hop && !wayInNow\(sim, S\.trip\.F\)\.ok\)/.test(pax));
const PLAN = await load('src/features/passenger/plan.js');
ok('passenger: while the crew diverts the cabin is still on the approach (it was told "we are taxiing to the runway")', PLAN.paxPhase('divert', { boarded: true, descending: true }) === 'approach');
ok('passenger: handed the aeroplane in the air: her power and trim, not idle', /const flying = why === 'no way in'[\s\S]{0,200}handBack\(ac\)[\s\S]{0,260}const th = flying \? ac\.controls\.throttle/.test(pax));
const LN = await load('src/features/copilot/lines.js');
const bank = LN.LINES || LN.default || {};
const keys = ['otherEnd', 'steep', 'holdWind', 'divertHill', 'divertWind', 'divertShort'];
const long = keys.flatMap((k) => (bank[k] || ['(missing)']).filter((l) => l === '(missing)' || l.length > 70).map((l) => `${k}: ${l}`));
ok('her words for it are there and short (70 characters a line at most)', long.length === 0, long.join(' | ') || keys.map((k) => `${k} ${Math.max(...bank[k].map((l) => l.length))}`).join(', '));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
