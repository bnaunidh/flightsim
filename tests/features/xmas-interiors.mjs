/**
 * Node checks for the real 747 and A380 interiors (features/interiors), the
 * Christmas drop. Run from the repo root:
 *
 *   node tests/features/xmas-interiors.mjs
 *
 *   1. THE DATE GATE. One exported function, both sides of it with a made-up
 *      date: shut on December 13th 2026 23:59 local, open from December 14th
 *      00:00 and for good; ?xmasinteriors=1 opens it on any day, =0 shuts it.
 *      Only the 747 and the A380 have an interior.
 *   2. THE PLAN. The A380 has two full decks and three stairs (the flight
 *      deck's steps, the front and the rear stair); the 747 a main deck, the
 *      hump and its stair. First, business and economy on both (premium on
 *      the A380's upper deck), galleys, lavatories, bulkheads, a bar; every
 *      real door of the type on a deck. The seat columns are the generic
 *      cabin's own. Nothing solid stands in a doorway or an aisle.
 *   3. THE WALK. The tour — flight deck, cabin, stair, the other deck, and
 *      back — is walked in the plan's own numbers without being stopped,
 *      reaching both decks' heights; a walker cannot go through a seat
 *      block, a wall, a suite or the rail round a stairwell, nor off a floor.
 *   4. LAZY AND HIDDEN. Nothing of it in the first load; the passenger seat
 *      asks the gate before it builds one; the files are precached.
 *   5. THE PILOT'S WALK. Offered only in the two types with the gate open,
 *      stopped on the ground; the on-foot keys and thumb controls, no key of
 *      its own; the stairs need neither a key nor a button.
 *   6. THE BUILD, without a browser: it is the generic cabin underneath, no
 *      heavier than it, Low is the same layout; the decorations follow the
 *      game's holiday setting and have no clock (steady lights).
 *   7. THE POLISH PASS (2026-12-11). The textures are eight small files
 *      under the 2.5 MB line, fetched only by materials.js (never in the
 *      first load, never on Low) and credited; the furniture is merged per
 *      material into channels with texture coordinates; the light is baked
 *      into vertex colours on High and Low alike; nothing in the materials or
 *      the furniture has a clock; the new parts are counted.
 *   8. THE HOUR AND THE SWEEPING STAIR (2026-12-11). The day round the
 *      windows is a second colour set on both shells (dayGlow), on High and
 *      Low, added by the shells' one material times the sky; setSky(day,
 *      dusk, night, day) moves the sky, the cabin's light, the glow and the
 *      lights of the hour and touches no geometry; asked twice with the same
 *      sky it sets nothing. The floor-path lights are a line each side of
 *      every aisle. The A380's front stair has a sweeping foot that is its
 *      look alone: the plan's ramp and walls are the straight stair's.
 *   9. THE QUIET PODS (2026-12-11: what flickered as you walked the business
 *      cabins, by the flash gate's probe). A pod's rim is a shade under its
 *      shell, its lining and piping one tone, its pillow a soft grey, its
 *      reading light a short arm (no thin stalk); the screens' greeting has
 *      no hairline and few, larger baubles.
 */
import { readFileSync, statSync, readdirSync } from 'node:fs';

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
  console.log(`${pass ? 'PASS' : 'FAIL'} xmas-interiors: ${name}${detail ? ` -- ${detail}` : ''}`);
};

/* ---- 1. the date gate ---- */
const G = await load('src/features/interiors/gate.js');
const day = (y, m, d, h = 12, mi = 0) => new Date(y, m, d, h, mi, 0, 0);
ok('shut on December 10th 2026', G.interiorsOpen(day(2026, 11, 10), '') === false);
ok('shut at 23:59 on December 13th 2026 (local time)', G.interiorsOpen(day(2026, 11, 13, 23, 59), '') === false);
ok('open at 00:00 on December 14th 2026 (local time: "push christmas")', G.interiorsOpen(day(2026, 11, 14, 0, 0), '') === true);
ok('open on Christmas Day', G.interiorsOpen(day(2026, 11, 25), '') === true);
ok('and for good: open in January, in July and next December', [day(2027, 0, 7), day(2027, 6, 4), day(2027, 11, 1), day(2031, 2, 3)].every((d) => G.interiorsOpen(d, '')));
ok('shut in every month of 2026 before it', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].every((m) => !G.interiorsOpen(day(2026, m, 28), '')));
ok('?xmasinteriors=1 opens it before the day (the tests)', G.interiorsOpen(day(2026, 11, 10), '?mute=1&xmasinteriors=1') === true && G.interiorsOpen(day(2026, 5, 1), '?xmasinteriors=1&mute=1') === true);
ok('?xmasinteriors=0 shuts it after the day', G.interiorsOpen(day(2026, 11, 25), '?xmasinteriors=0') === false);
ok('another flag does not open it (?xmasinteriors=10, ?festive=1, ?xxmasinteriors=1)', !G.interiorsOpen(day(2026, 11, 10), '?xmasinteriors=10') && !G.interiorsOpen(day(2026, 11, 10), '?festive=1') && !G.interiorsOpen(day(2026, 11, 10), '?xxmasinteriors=1'));
ok('a bad date is shut, never a throw', G.interiorsOpen(new Date('nope'), '') === false && G.interiorsOpen(null, '') === false);
ok('the 747 and the A380 have an interior, after the day', G.hasInterior('b747', day(2026, 11, 14), '') && G.hasInterior('a380', day(2026, 11, 14), ''));
ok('and not before it: they keep the generic wide cabin', !G.hasInterior('b747', day(2026, 11, 13), '') && !G.hasInterior('a380', day(2026, 11, 13), ''));
ok('no other type has one, on any day', ['a320', 'b777', 'b787', 'meridian', 'af1', ''].every((id) => !G.hasInterior(id, day(2026, 11, 25), '?xmasinteriors=1')));
ok('the gate is numbers only (no THREE, no imports)', !/^import /m.test(src('src/features/interiors/gate.js')));

/* ---- 2. the plan ---- */
const PL = await load('src/features/interiors/plan.js');
const AL = await load('src/aircraft/extra/airliners.js');
const PC = await load('src/features/passengers/cabin.js');
const plan = (id) => PL.planFor(id, AL.doorsFor(id));
const A = plan('a380');
const B = plan('b747');
ok('only the 747 and the A380 have a plan', A && B && PL.planFor('a320', []) === null);
ok('the plan is numbers only (no THREE)', !/three\.module/.test(src('src/features/interiors/plan.js')));
ok('A380: two full decks, each over 45 m long, the upper 3.2 m above the main', A.decks.main && A.decks.upper && A.decks.main.zr - A.decks.main.zf > 45 && A.decks.upper.zr - A.decks.upper.zf > 45 && Math.abs(A.decks.upper.y - A.decks.main.y - 3.2) < 0.01, `main ${(A.decks.main.zr - A.decks.main.zf).toFixed(1)} m, upper ${(A.decks.upper.zr - A.decks.upper.zf).toFixed(1)} m`);
ok('A380: a front and a rear stair between the decks, and the steps up to the flight deck', ['front', 'rear', 'cockpit'].every((id) => A.stairs.some((s) => s.id === id)) && A.stairs.find((s) => s.id === 'front').zHigh < -15 && A.stairs.find((s) => s.id === 'rear').zHigh > 10);
ok('747: a main deck, the hump (shorter, narrower, 3.1 m up) and its one stair', B.decks.main && B.decks.upper && B.decks.upper.zr - B.decks.upper.zf < 20 && B.decks.upper.W < B.decks.main.W - 0.5 && B.stairs.length === 1 && Math.abs(B.stairs[0].rise - 3.1) < 0.01);
ok('747: the flight deck is on the upper deck, ahead of the hump', B.cockpit.y === B.decks.upper.y && B.cockpit.z1 === B.decks.upper.zf);
ok('A380: the flight deck is between the decks, in the nose', A.cockpit.y > A.decks.main.y + 1 && A.cockpit.y < A.decks.upper.y - 1 && A.cockpit.z1 < A.decks.main.zf);
for (const [P, n] of [[A, 'A380'], [B, '747']]) {
  ok(`${n}: first (suites), business (pods) and economy are all there`, P.classes.first >= 4 && P.classes.business >= 12 && P.classes.economy >= 200, JSON.stringify(P.classes));
  ok(`${n}: galleys, lavatories, bulkheads and a bar`, P.counts.galleys >= 3 && P.counts.lavs >= 6 && P.counts.bulkheads >= 4 && P.counts.bars >= 1, JSON.stringify(P.counts));
  ok(`${n}: a crew rest door`, P.pieces.some((p) => /CREW REST/.test(p.door || '') || /CREW REST/.test(p.label || '')));
  ok(`${n}: first is ahead of business, business ahead of economy on the main deck`, (() => {
    const z = (k) => P.zones.filter((q) => q.deck === 'main' && q.kind === k).map((q) => q.z0);
    return Math.max(...z('first')) < Math.min(...z('business')) && Math.max(...z('business')) < Math.min(...z('economy'));
  })());
  for (const d of Object.values(P.decks)) {
    const cols = PC.seatColumns(d.cab);
    const same = cols.seats.length === d.cols.seats.length && cols.seats.every((s, i) => Math.abs(s.x - d.cols.seats[i]) < 1e-9) && cols.aisles.every((a, i) => Math.abs(a - d.cols.aisles[i]) < 1e-9);
    ok(`${n} ${d.id}: the seat columns are the generic cabin's own (seatColumns)`, same, `${cols.seats.length} across, aisles ${cols.aisles.map((a) => a.toFixed(2)).join(' ')}`);
  }
  // Every real door of the type is on a deck, and nothing solid stands in it.
  const doors = AL.doorsFor(P.id).filter((d) => d.kind === 'passenger');
  const blocked = [];
  for (const d of doors) {
    const dk = P.decks[d.deck === 'upper' ? 'upper' : 'main'];
    const x = Math.sign(d.x) * (dk.walkW - 0.05);
    if (d.z < dk.zf || d.z > dk.zr || Math.abs(d.sill - dk.y) > 0.01) blocked.push(`${d.id} off the deck`);
    else if (PL.solidAt(P, x, d.z, dk.y) || PL.floorAt(P, x, d.z, dk.y) == null) blocked.push(`${d.id} ${(PL.solidAt(P, x, d.z, dk.y) || { tag: 'no floor' }).tag}`);
  }
  ok(`${n}: every passenger door (${doors.length}) is on its deck with clear floor inside it`, blocked.length === 0, blocked.join(', '));
  // The aisles are clear from end to end of every cabin of seats.
  const inAisle = [];
  for (const d of Object.values(P.decks)) {
    for (const run of PL.seatRuns(d)) {
      for (const a of d.aisles) for (let z = run.z0; z <= run.z1; z += 0.2) if (PL.solidAt(P, a, z, d.y)) inAisle.push(`${d.id} ${z.toFixed(1)}`);
    }
  }
  ok(`${n}: nothing solid in an aisle beside the seats`, inAisle.length === 0, inAisle.slice(0, 4).join(', '));
  ok(`${n}: the model is clipped round the whole interior (one box over both decks and the flight deck)`, P.clip.y1 >= P.decks.upper.ceil && P.clip.y0 < P.decks.main.y && P.clip.zf <= P.cockpit.z0 + 0.05 && P.clip.zr >= P.decks.main.zr - 0.05);
}

ok('747: the hump\'s bins hang lower than the eye, so its walkable width stops short of them (nobody stands with their head in a bin); the wide decks\' bins are overhead and their width is the wall\'s', B.decks.upper.walkW < B.decks.upper.W - 0.62 - PL.WALKER.r + 1e-9 && B.decks.upper.walkW > 0.9 && Math.abs(B.decks.main.walkW - (B.decks.main.W - 0.3)) < 1e-3 && Math.abs(A.decks.upper.walkW - (A.decks.upper.W - 0.3)) < 1e-3 && Math.abs(A.decks.main.walkW - (A.decks.main.W - 0.3)) < 1e-3, `747 upper ${B.decks.upper.walkW} of ${B.decks.upper.W.toFixed(2)}`);

/* ---- 3. the walk ---- */
for (const [P, n] of [[A, 'A380'], [B, '747']]) {
  let off = 0;
  let inside = 0;
  let jump = 0;
  let last = null;
  const t = PL.walkTour(P, {
    each(w) {
      if (PL.floorAt(P, w.x, w.z, w.y) == null) off++;
      if (PL.solidAt(P, w.x, w.z, w.y, PL.WALKER.r - 0.02)) inside++;
      if (last != null && Math.abs(w.y - last) > 0.2) jump++;
      last = w.y;
    },
  });
  ok(`${n}: the tour is walked without being stopped`, t.ok && t.reached === P.tour.length, t.stuck ? `stuck at ${JSON.stringify(t.stuck)}` : `${t.reached} waypoints`);
  ok(`${n}: flight deck → cabin → stair → the other deck → back`, t.places[0] === 'cockpit' && t.places.includes('main') && t.places.includes('upper') && t.places.some((p) => /^stair:/.test(p)) && t.places[t.places.length - 1] === 'cockpit', t.places.join(' → '));
  ok(`${n}: it reaches both decks' floors`, Math.abs(t.minY - P.decks.main.y) < 1e-6 && Math.abs(t.maxY - P.decks.upper.y) < 1e-6, `${t.minY} … ${t.maxY}`);
  ok(`${n}: never off a floor, never inside a solid, never a jump in height`, off === 0 && inside === 0 && jump === 0, `off ${off}, inside ${inside}, jumps ${jump}`);
  const st = P.stairs.find((s) => s.id !== 'cockpit');
  ok(`${n}: a stair's steps are a real stair's (${st.steps} of ${(st.rise / st.steps * 100).toFixed(0)} cm, ${((st.z1 - st.z0) / st.steps * 100).toFixed(0)} cm going)`, st.rise / st.steps > 0.15 && st.rise / st.steps < 0.21 && (st.z1 - st.z0) / st.steps > 0.22);
  // Walls: a walker pushed hard at things from an aisle goes nowhere he should not.
  const M = P.decks.main;
  const a = M.aisles[1];
  const run = PL.seatRuns(M)[0];
  const zc = (run.z0 + run.z1) / 2;
  const push = (from, dx, dz) => {
    const w = PL.walkerAt(P, from);
    for (let i = 0; i < 80; i++) PL.stepWalk(P, w, dx * 0.1, dz * 0.1);
    return w;
  };
  let w = push({ x: a, z: zc, y: M.y }, 1, 0);
  ok(`${n}: cannot walk sideways into a seat block`, Math.abs(w.x - a) < 0.3, `x ${w.x.toFixed(2)}`);
  w = push({ x: a, z: M.zr - 1.2, y: M.y }, 0, 1);
  ok(`${n}: cannot walk through the rear wall`, w.z < M.zr, `z ${w.z.toFixed(2)}`);
  w = push({ x: a, z: M.zf + 0.6, y: M.y }, 0, -1);
  ok(`${n}: cannot walk through the front wall`, w.z > M.zf, `z ${w.z.toFixed(2)}`);
  const lobby = PL.walkerAt(P, { x: M.walkW - 0.3, z: AL.doorsFor(P.id)[1].z, y: M.y });
  for (let i = 0; i < 80; i++) PL.stepWalk(P, lobby, 0.1, 0);
  ok(`${n}: cannot walk out through the side wall`, lobby.x <= M.walkW + 1e-6, `x ${lobby.x.toFixed(2)} of ${M.W.toFixed(2)}`);
  // The stairwell on the upper deck: no way in over the rail, from the sides or the foot end.
  const U = P.decks.upper;
  const s2 = P.stairs.find((s) => s.upper === 'upper');
  const zm = (s2.z0 + s2.z1) / 2;
  const side = PL.walkerAt(P, { x: s2.E + 0.3, z: zm, y: U.y });
  for (let i = 0; i < 40; i++) PL.stepWalk(P, side, -0.1, 0);
  ok(`${n}: cannot step over the rail into the stairwell from the side`, side.x >= s2.E && Math.abs(side.y - U.y) < 1e-6, `x ${side.x.toFixed(2)}, y ${side.y.toFixed(2)}`);
  const dirFoot = Math.sign(s2.zLow - s2.zHigh);
  const foot = PL.walkerAt(P, { x: 0, z: s2.zLow + dirFoot * 0.5, y: U.y });
  if (PL.floorAt(P, foot.x, foot.z, U.y) != null) {
    for (let i = 0; i < 40; i++) PL.stepWalk(P, foot, 0, -dirFoot * 0.1);
    ok(`${n}: nor from the foot end (the rail across the well)`, Math.abs(foot.y - U.y) < 1e-6 && Math.sign(foot.z - s2.zLow) === dirFoot, `z ${foot.z.toFixed(2)}`);
  } else ok(`${n}: nor from the foot end (there is no floor behind it)`, true);
  // On the main deck: no way under the stair from its head end or its sides.
  const head = PL.walkerAt(P, { x: 0, z: s2.zHigh - dirFoot * 0.5, y: M.y });
  const headClear = !PL.solidAt(P, head.x, head.z, M.y);
  if (headClear) for (let i = 0; i < 40; i++) PL.stepWalk(P, head, 0, dirFoot * 0.1);
  ok(`${n}: cannot walk in under the stair on the main deck`, !headClear || Math.sign(s2.zHigh - head.z) === dirFoot, `z ${head.z.toFixed(2)}`);
}

/* ---- 4. lazy, hidden, precached ---- */
const fl = src('tests/features/first-load.mjs');
void fl;
const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const { resolve, dirname, relative } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const ROOT = fileURLToPath(root);
const seen = new Set();
const walk = (file) => {
  const rel = relative(ROOT, file);
  if (seen.has(rel)) return;
  seen.add(rel);
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const re = new RegExp(IMPORT_RE.source, 'g');
  let m;
  while ((m = re.exec(text))) if (m[1].startsWith('.')) walk(resolve(dirname(file), m[1]));
};
walk(resolve(ROOT, 'src/main.js'));
ok('nothing of the interiors is in the first load (main.js\'s static graph)', ![...seen].some((f) => /features\/interiors\//.test(f)), [...seen].filter((f) => /interiors/.test(f)).join(', '));
seen.clear();
walk(resolve(ROOT, 'src/features/index.js'));
walk(resolve(ROOT, 'src/features/later.js'));
ok('nor do the features that load after the menu reach its geometry (build.js is fetched by import() only)', ![...seen].some((f) => /features\/interiors\/(build|decor|walk)\.js/.test(f)), [...seen].filter((f) => /interiors/.test(f)).join(', '));

const idx = src('src/features/passenger/index.js');
ok('the passenger seat asks the gate before it builds an interior, and fetches it only by import()', /hasInterior\(sim\.aircraftType\.id\)/.test(idx) && /await import\('\.\.\/interiors\/build\.js'\)/.test(idx) && !/^import .*interiors\/(build|decor|walk)\.js/m.test(idx));
ok('and falls back to the generic cabin if the interior cannot be built', /the interior could not be built; the generic cabin instead/.test(idx) && /if \(!S\.cabin\) S\.cabin = new PaxCabin\(/.test(idx));
const hk = src('src/features/interiors/hook.js');
ok('the pilot\'s walk: hook.js fetches walk.js only by import()', /import\('\.\/walk\.js'\)/.test(hk) && !/^import .* from '\.\/(walk|build|decor)\.js'/m.test(hk));
const sp = src('src/features/systems-panel.js');
ok('the SYSTEMS panel has WALK THE CABIN, drawn only where an interior is offered', /act: 'sysCabinWalk'/.test(sp) && /show: \(\) => cabinWalkOffered\(UI\.sim\)/.test(sp));
const IH = await load('src/features/interiors/hook.js');
const fake = (id, o = {}) => ({ state: 'flying', mode: 'free', aircraftType: { id }, aircraft: { onGround: true, groundSpeed: 0, crashed: false, ...o } });
const realLoc = global.location;
global.location = { search: '?xmasinteriors=1' };
ok('walk the cabin: offered in a 747 and an A380 (the gate open), not in an A320', IH.cabinWalkOffered(fake('b747')) && IH.cabinWalkOffered(fake('a380')) && !IH.cabinWalkOffered(fake('a320')));
ok('walk the cabin: stopped on the ground only', IH.cabinWalkWhy(fake('b747')) === '' && /ground/.test(IH.cabinWalkWhy(fake('b747', { onGround: false }))) && /stop/.test(IH.cabinWalkWhy(fake('b747', { groundSpeed: 9 }))) && IH.cabinWalkWhy(fake('b747', { crashed: true })) !== '');
ok('walk the cabin: not while you are a passenger or the co-pilot', /passenger/.test(IH.cabinWalkWhy({ ...fake('a380'), paxTrip: { active: true } })) && /co-pilot/.test(IH.cabinWalkWhy({ ...fake('a380'), copilot: { active: true } })));
ok('walk the cabin: Free Flight only, and never from the President\'s 747 (somebody else\'s ride)', /Free Flight/.test(IH.cabinWalkWhy({ ...fake('b747'), mode: 'mission' })) && IH.cabinWalkWhy({ ...fake('b747'), riding: {} }) !== '');
global.location = { search: '?xmasinteriors=0' };
ok('walk the cabin: not offered at all while the interiors are hidden', !IH.cabinWalkOffered(fake('b747')) && !IH.cabinWalkOffered(fake('a380')));
global.location = realLoc;
const wk = src('src/features/interiors/walk.js');
ok('the walk uses the on-foot keys and thumb controls, and registers no key of its own', /'walkForward', 'walkBack', 'walkLeft', 'walkRight'/.test(wk) && /FUI\.setTouch\(true, BUTTONS, onButton\)/.test(wk) && /FUI\.takeLook/.test(wk) && !/registerActions|actions:/.test(wk + hk));
ok('the stairs have no key and no button: a stair is a ramp of floor in the plan', A.floors.filter((f) => f.ramp).length === 3 && B.floors.filter((f) => f.ramp).length === 1 && !/stair/i.test(wk.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/PLACE = \{[^}]*\}/, '')));
const dc = src('src/features/interiors/decor.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('the garland\'s bows and bulbs are a hook apart: under three a second walked past at any pace the game has (never a strobe)', (await load('src/features/interiors/decor.js')).GARLAND.hook >= 0.8 && (await load('src/features/interiors/walk.js')).PACE.brisk / 0.8 < 3 && /const WALK_MS = 1\.1;/.test(idx));
ok('the decorations have no clock: nothing in decor.js reads time or animates (steady lights)', !/performance\.now|Date\.now|requestAnimationFrame|setInterval|setTimeout|update\s*\(|Math\.sin\([^)]*\b(t|time|clock)\b\s*\*/.test(dc.replace(/Math\.sin\(Math\.PI \* t\)/g, '')));
const bd = src('src/features/interiors/build.js');
ok('the decorations follow the game\'s own holiday setting (festive.js), not a date of their own', /festiveOn\(\)/.test(bd) && !/new Date|getMonth/.test(bd + dc) && /export function festiveOn/.test(src('src/features/festive.js')));
const sw = src('sw.js');
ok('every interiors file is precached (sw.js)', ['gate', 'plan', 'build', 'decor', 'hook', 'walk', 'furniture', 'materials'].every((f) => sw.includes(`'src/features/interiors/${f}.js'`)));
// The interior builds without a browser (a stub canvas), High and Low, and is the generic cabin underneath.
const BLD = await load('src/features/interiors/build.js');
const CAB = await load('src/features/passenger/cabin.js');
for (const [idn, n] of [['a380', 'A380'], ['b747', '747']]) {
  const hi = new BLD.Interior({ id: idn }, AL.doorsFor(idn), { rowFrac: 0.5, col: 0 }, 5, { low: false });
  const lo = new BLD.Interior({ id: idn }, AL.doorsFor(idn), { rowFrac: 0.5, col: 0 }, 5, { low: true });
  const a = hi.stats();
  const b = lo.stats();
  const base = new CAB.PaxCabin({ id: idn }, AL.doorsFor(idn), { rowFrac: 0.5, col: 0 }, 5, {}).stats();
  ok(`${n}: built on the generic wide cabin: it IS a PaxCabin, and so is its upper deck`, hi instanceof CAB.PaxCabin && hi.upper instanceof CAB.PaxCabin && hi.interior === true && a.family === 'wide');
  ok(`${n}: your seat is an economy seat with a row ahead of it, and empty`, hi.plan.decks.main.ok[hi.row] && hi.plan.decks.main.ok[hi.row - 1] && a.mySeatEmpty);
  ok(`${n}: no heavier than the generic cabin it replaces (triangles), and under 60 draws`, a.tris <= base.tris * 1.05 && a.draws <= 60, `${Math.round(a.tris / 1000)}k tris / ${a.draws} draws (generic ${Math.round(base.tris / 1000)}k / ${base.draws})`);
  ok(`${n}: Low quality: the same layout, under half the triangles`, b.low && b.tris < a.tris * 0.6 && JSON.stringify(b.interior.classes) === JSON.stringify(a.interior.classes) && JSON.stringify(b.interior.decks) === JSON.stringify(a.interior.decks), `${Math.round(b.tris / 1000)}k tris`);
  hi.setDecor(true);
  const d = hi.stats().interior;
  ok(`${n}: decorations up: garland down both side bins at every cabin front, a tree, bulbs, bows`, d.decor && d.decorStats.garlands >= d.decorStats.fronts * 2 && d.decorStats.trees >= 1 && d.decorStats.bulbs >= d.decorStats.garlands * 3 && d.decorStats.bows > 20, JSON.stringify(d.decorStats));
  hi.setDecor(false);
  ok(`${n}: decorations down: hidden, the interior untouched`, !hi.stats().interior.decor && hi.stats().draws >= a.draws);
  // The polish pass: channels, baked light, the parts.
  const meshes = (I) => { const out = []; I.root.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
  const hm = meshes(hi);
  const chans = hm.filter((o) => /^interior: furniture \(/.test(o.name));
  ok(`${n}: merged per material: one mesh a channel (panel, wood, leather, metal, stone) beside the plain one, each with texture coordinates`, chans.length === 5 && chans.every((o) => o.geometry.attributes.uv && o.geometry.attributes.uv.count === o.geometry.attributes.position.count && o.geometry.attributes.color) && hm.filter((o) => o.name === 'interior: furniture').length === 1 && hm.filter((o) => o.name === 'interior: lights').length === 1, chans.map((o) => o.name.replace('interior: furniture ', '')).join(' '));
  ok(`${n}: three floors over the generic carpet: first, business and the galleys' vinyl`, hm.filter((o) => /^interior: floor \(/.test(o.name)).length === 3 && JSON.stringify(a.interior.floors) === JSON.stringify(['carpetFirst', 'carpetBusiness', 'vinyl']));
  const range = (I) => {
    const C = I.shell.geometry.attributes.color;
    let lo0 = Infinity;
    let hi0 = -Infinity;
    for (let i = 0; i < C.count; i++) {
      const l = C.getY(i);
      if (l < lo0) lo0 = l;
      if (l > hi0) hi0 = l;
    }
    return hi0 - lo0;
  };
  const flat = (() => {
    const C = new CAB.PaxCabin({ id: idn }, AL.doorsFor(idn), { rowFrac: 0.5, col: 0 }, 5, {});
    const cs = new Set();
    const A2 = C.shell.geometry.attributes.color;
    for (let i = 0; i < A2.count; i++) cs.add(`${A2.getX(i).toFixed(3)},${A2.getY(i).toFixed(3)},${A2.getZ(i).toFixed(3)}`);
    C.dispose();
    return cs.size;
  })();
  const shades = (I) => {
    const cs = new Set();
    const A2 = I.shell.geometry.attributes.color;
    for (let i = 0; i < A2.count; i++) cs.add(`${A2.getX(i).toFixed(3)},${A2.getY(i).toFixed(3)},${A2.getZ(i).toFixed(3)}`);
    return cs.size;
  };
  ok(`${n}: the light is baked into the shell's vertex colours, on High and on Low (the generic cabin's shell is ${flat} flat colours)`, range(hi) > 0.25 && range(lo) > 0.25 && shades(hi) > flat * 2 && shades(lo) > flat * 2 && range(hi.upper) > 0.25, `${shades(hi)} shades on High, ${shades(lo)} on Low`);
  ok(`${n}: without a browser (as on Low) no texture is asked for and every material is its own colours: the fallback is the same meshes`, a.interior.textures.wanted === 0 && a.interior.textures.maps.length === 0 && b.interior.textures.wanted === 0 && b.interior.textures.low === true && hm.every((o) => !/^interior: (furniture|floor)/.test(o.name) || !o.material.map));
  const md = a.interior.made;
  const P = hi.plan;
  const nS = P.pieces.filter((q) => q.kind === 'suite').length;
  const nP = P.pieces.filter((q) => q.kind === 'pod').length;
  ok(`${n}: the parts are there: a sliding door, a lamp and a closet a suite; a nook and a reading light a pod, angled or staggered; bottles; carts, ovens; VACANT plates; handrails, tread lights, a balustrade; wash lights and ceiling panels`,
    md.slidingDoors === nS && md.lamps === nS && md.closets === nS && md.nooks === nP && md.readingLights === nP && md.angledPods >= 6 && md.bottles >= 10 && md.carts >= 20 && md.ovens >= 10 && md.plates >= 6 && md.handrails === P.stairs.length * 2 && md.treadLights === P.stairs.reduce((s2, q) => s2 + q.steps, 0) && md.balusters >= 6 && md.washLights === 4 && md.ceilingPanels >= 60, JSON.stringify(md));
  const lmd = b.interior.made;
  ok(`${n}: Low quality has none of the trim (no balustrade posts, bottles, wash lights or ceiling panels) and the same screens and signs`, lmd.balusters === 0 && lmd.bottles === 0 && lmd.washLights === 0 && lmd.ceilingPanels === 0 && b.interior.labels === a.interior.labels);
  /* ---- 8. the hour, and the sweeping stair ---- */
  {
    const g = hi.shell.geometry;
    const D = g.attributes.dayGlow;
    const P3 = g.attributes.position;
    let litN = 0;
    let off = 0;
    for (let i = 0; D && i < D.count; i++) {
      if (D.getX(i) + D.getY(i) + D.getZ(i) <= 1e-4) continue;
      litN++;
      if (Math.abs(P3.getY(i) - hi.cab.windowY) > 0.31) off++;
    }
    ok(`${n}: the day round the windows is a second colour set (dayGlow) on both decks' shells, High and Low, and only round the windows; one material draws both shells`, !!D && D.count === P3.count && litN > 200 && off === 0 && !!hi.upper.shell.geometry.attributes.dayGlow && !!lo.shell.geometry.attributes.dayGlow && hi.shell.material === hi.upper.shell.material && lo.shell.material === lo.upper.shell.material && hi.shell.material === hi.mats.shell(), `${litN} lit vertices, ${off} away from a window`);
    const ver = (I) => [I.shell, I.upper.shell, I.hourLights, I.fittings, I.glow].map((o) => Object.values(o.geometry.attributes).map((q) => q.version).join('.')).join('/');
    const v0 = ver(hi);
    const lumOf = (c3) => 0.2126 * c3.r + 0.7152 * c3.g + 0.0722 * c3.b;
    const at = (d, e) => {
      const did = hi.setSky(d, e);
      return { did, dark: hi.dark, sky: hi.mats.sky.value.clone(), em: hi.mat.emissive.clone(), emUp: hi.upper.mat.emissive.clone(), glow: hi.glowMat.color.clone(), hour: hi.hour.value, screen: hi.labelMesh ? hi.labelMesh.material.color.r : 1 };
    };
    hi.setSky(0.3, 5);
    const d1 = at(1, 60);
    const again = hi.setSky(1, 60);
    const d2 = at(0.5, -2);
    const d3 = at(0, -14);
    const d4 = at(1, 60);
    ok(`${n}: setSky by day: the sky full and white, the cabin's light as the generic cabin has it by day, the lights of the hour at day`, d1.did && d1.dark === 0 && d1.hour === 0 && Math.abs(d1.sky.r - 1) < 1e-9 && Math.abs(d1.sky.b - 1) < 1e-9 && Math.abs(d1.em.r - 0.52) < 1e-6 && d1.glow.r === 1 && d1.glow.b === 1);
    ok(`${n}: asked again with the same sky it sets nothing (steady: no change unless the daylight changes)`, again === false);
    ok(`${n}: dusk is part-way: half the day left round the windows, and warm; the cabin's light between the day's and the night's`, d2.did && Math.abs(d2.dark - 0.5) < 1e-9 && d2.hour === d2.dark && d2.sky.r > 0.4 && d2.sky.r < 0.6 && d2.sky.r > d2.sky.b * 1.4 && lumOf(d2.em) < lumOf(d1.em) && lumOf(d2.em) > lumOf(d3.em), `sky ${d2.sky.r.toFixed(2)}, ${d2.sky.g.toFixed(2)}, ${d2.sky.b.toFixed(2)}`);
    ok(`${n}: night: no day at the windows, the cabin's light down and warm on both decks, the glow amber, the lights of the hour at night`, d3.did && d3.dark === 1 && d3.hour === 1 && d3.sky.r === 0 && d3.sky.g === 0 && d3.sky.b === 0 && lumOf(d3.em) < lumOf(d1.em) * 0.45 && d3.em.r / d3.em.b > (d1.em.r / d1.em.b) * 1.25 && d3.emUp.r === d3.em.r && d3.glow.r > d3.glow.g && d3.glow.g > d3.glow.b && d3.screen < 1);
    ok(`${n}: and back to the day exactly; no geometry was touched on the way (not one attribute's version)`, d4.dark === 0 && d4.em.equals(d1.em) && d4.glow.equals(d1.glow) && d4.sky.equals(d1.sky) && d4.screen === d1.screen && ver(hi) === v0);
    hi.setNight(true);
    const reapplied = hi.setSky(0, -14);
    hi.setNight(false);
    const reapplied2 = hi.setSky(1, 60);
    ok(`${n}: the generic cabin's own night switch does not undo it: setSky sets the interior's light again after it`, reapplied && hi.setSky(0, -14) && Math.abs(hi.mat.emissive.r - BLD.MOOD.night.lit[0]) < 1e-9 && reapplied2 && hi.setSky(1, 60) && Math.abs(hi.mat.emissive.r - BLD.MOOD.day.lit[0]) < 1e-9);
    const NO = hi.hourLights.geometry.attributes.nightOnly;
    let path = 0;
    for (let i = 0; i < NO.count; i++) if (NO.getX(i) > 0.5) path++;
    const aislesN = P.decks.main.aisles.length + P.decks.upper.aisles.length;
    const NOl = lo.hourLights.geometry.attributes.nightOnly;
    let pathLo = 0;
    for (let i = 0; i < NOl.count; i++) if (NOl.getX(i) > 0.5) pathLo++;
    ok(`${n}: the floor-path lights: a line along each edge of every aisle on both decks (Low has them too), in one mesh with the ceiling's light panels`, a.interior.pathLights === aislesN * 2 && path >= aislesN * 12 && path < NO.count && b.interior.pathLights === aislesN * 2 && pathLo === NOl.count && pathLo >= aislesN * 12 && hm.filter((o) => o.name === 'interior: lights of the hour').length === 1, `${a.interior.pathLights} lines, ${path} of ${NO.count} vertices`);
    for (const st of P.stairs.filter((q) => !q.corridor)) {
      const walls = P.solids.filter((q) => q.tag === 'stair-wall' && q.z0 === st.z0 && q.z1 === st.z1 && Math.abs(Math.abs(q.x0) - st.tread) < 1e-9 + (st.E - st.tread) && q.y0 === st.yLow);
      const ramp = P.floors.find((f) => f.id === `stair:${st.id}`);
      const want = idn === 'a380' && st.id === 'front';
      ok(`${n}: the ${st.id} stair ${want ? 'has a sweeping foot, and it is its look alone' : 'is straight'}: the plan's ramp is the treads' width from foot to head and its two side walls run its whole length`, !!st.sweep === want && walls.length === 2 && walls.every((q) => Math.abs(q.x1 - q.x0 - (st.E - st.tread)) < 1e-9) && ramp && ramp.x0 === -st.tread && ramp.x1 === st.tread && ramp.z0 === st.z0 && ramp.z1 === st.z1, JSON.stringify(st.sweep || null));
    }
    ok(`${n}: ${idn === 'a380' ? 'a newel at each side of the sweeping foot' : 'no newel (no sweeping stair)'}; none on Low (the straight stair)`, md.newels === (idn === 'a380' ? 2 : 0) && lmd.newels === 0);
  }
  hi.dispose();
  lo.dispose();
}

/* ---- 7. the polish pass: the textures ---- */
const MT = await load('src/features/interiors/materials.js');
const texDir = new URL('assets/textures/interiors/', root);
const files = readdirSync(texDir).filter((f) => !f.startsWith('.'));
const bytes = files.reduce((s2, f) => s2 + statSync(new URL(f, texDir)).size, 0);
const wanted = Object.values(MT.TEXTURES).map((t) => t.file).sort();
ok('the interiors\' textures: exactly the eight files materials.js names, all JPG', JSON.stringify(files.slice().sort()) === JSON.stringify(wanted) && files.every((f) => /\.jpg$/.test(f)), files.join(', '));
ok('they are under the 2.5 MB line', bytes > 50000 && bytes <= 2.5e6, `${bytes} B`);
const optional = sw.slice(sw.indexOf('const OPTIONAL = ['), sw.indexOf('];', sw.indexOf('const OPTIONAL = [')));
ok('and kept for offline play, as optional files (sw.js): an install that misses one still works', files.every((f) => optional.includes(`'assets/textures/interiors/${f}'`)));
const everything = (dir, out = []) => {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${f.name}`;
    if (f.isDirectory()) everything(p, out);
    else if (f.name.endsWith('.js')) out.push(p);
  }
  return out;
};
const users = everything(fileURLToPath(new URL('src', root))).filter((f) => /assets\/textures\/interiors/.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f));
ok('only materials.js fetches them (so never in the first load: it is reached by import() alone)', JSON.stringify(users) === JSON.stringify(['src/features/interiors/materials.js']), users.join(', '));
const mt = src('src/features/interiors/materials.js');
ok('and never on Low quality or without a browser: the loader is made only for a High cabin in a page', /this\.loader = !this\.low && canLoad\(\) \? new THREE\.TextureLoader\(\) : null/.test(mt) && /if \(T && this\.loader\) this\.fetch\(/.test(mt));
ok('a texture that does not arrive leaves the material its own colours (the failure is counted, nothing is thrown)', /this\.failed\+\+/.test(mt) && !/throw /.test(mt));
const lic = src('assets/textures/LICENSES.md');
const cred = src('src/ui/credits.js');
ok('they are credited: assets/textures/LICENSES.md names every file and its CC0 source, and the Credits screen names ambientCG', files.every((f) => lic.includes(f)) && /CC0 1\.0/.test(lic) && /ambientcg\.com/.test(lic) && /ambientCG/.test(cred) && /ambientcg\.com/.test(cred));
const noClock = (t) => !/performance\.now|Date\.now|requestAnimationFrame|setInterval|setTimeout|update\s*\(|new Date|clock/i.test(t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));
ok('nothing in the materials or the furniture has a clock: no light, emissive or texture is animated (steady)', noClock(mt) && noClock(src('src/features/interiors/furniture.js')));
ok('no real-time shadow is added: the interior\'s meshes neither cast nor take one', !/castShadow = true|receiveShadow = true/.test(mt + src('src/features/interiors/furniture.js') + bd));

/* ---- 9. the quiet pods ---- */
{
  const FU = await load('src/features/interiors/furniture.js');
  const DC = await load('src/features/interiors/decor.js');
  const lumHex = (h) => {
    const c3 = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => {
      const u = v / 255;
      return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c3[0] + 0.7152 * c3[1] + 0.0722 * c3[2];
  };
  const { POD, COL } = FU;
  const L = { shell: lumHex(COL.shell), cap: lumHex(POD.cap), lining: lumHex(POD.lining), piping: lumHex(POD.piping), pillow: lumHex(POD.pillow), navy: lumHex(COL.navy) };
  ok('a pod\'s rim is a shade under its shell and no more (it was a dark line round every pod)', L.cap < L.shell && L.shell - L.cap < 0.1, `shell ${L.shell.toFixed(2)}, rim ${L.cap.toFixed(2)}`);
  ok('its lining is a lighter slate with piping of its own tone (it was a dark lining under a pale wooden strip)', L.shell - L.lining < 0.25 && L.lining < L.shell && Math.abs(L.piping - L.lining) < 0.06, `lining ${L.lining.toFixed(2)}, piping ${L.piping.toFixed(2)}`);
  ok('its pillow is a soft grey linen, not white on navy', L.pillow < 0.6 && L.pillow > L.navy + 0.3, `pillow ${L.pillow.toFixed(2)}, navy ${L.navy.toFixed(2)}`);
  const fsrc = src('src/features/interiors/furniture.js');
  const podSrc = fsrc.slice(fsrc.indexOf('\n  pod(p, d) {'), fsrc.indexOf('\n  /** The bar:'));
  ok('its reading light is a short arm of the shell\'s tone with the lamp under it: no thin rod stands over a pod', podSrc.length > 2000 && !/\.rod\(/.test(podSrc) && !/COL\.steel/.test(podSrc) && /this\.made\.readingLights\+\+/.test(podSrc) && /this\.G\.box\(/.test(podSrc));
  // The greeting on the screens, drawn into a recorder: what it is made of.
  const rects = [];
  const arcs = [];
  const rec = new Proxy({}, {
    get: (t, k) => {
      if (k === 'fillRect') return (x, y, w, h) => rects.push([w, h]);
      if (k === 'arc') return (x, y, r) => arcs.push(r);
      return typeof k === 'string' && k in t ? t[k] : () => {};
    },
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
  DC.drawGreeting(rec, 0, 0, 512, 288);
  ok('the screens\' greeting has no hairline (nothing one pixel wide or tall) and few, larger baubles', rects.length >= 5 && rects.every(([w, h]) => w >= 2 && h >= 2) && arcs.filter((r) => r >= 5.5).length >= 5 && arcs.filter((r) => r >= 5.5).length <= 8 && arcs.every((r) => r >= 3.5), `${rects.length} rectangles, baubles and berries of radius ${[...new Set(arcs)].join(', ')}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
