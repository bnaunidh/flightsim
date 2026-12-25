/**
 * LIFE IN THE OPEN SEA (src/features/sealife/plan.js): where the whales and dolphins are, what
 * they do and when, held to the animals' real habits. Sums only; nothing is drawn.
 *   node tests/features/sea-life.mjs
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = await import(join(ROOT, 'src/features/sealife/plan.js'));
const { LIFE, WHALE, DOLPHIN } = P;
let pass = 0;
let fail = 0;
const ok = (c, m, d = '') => {
  if (c) pass++;
  else {
    fail++;
    console.log(`FAIL ${m}${d ? ` -- ${d}` : ''}`);
  }
};
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* ---- a sea to place them in: an island at the middle, a shelf, deep water beyond; a runway; a harbour ---- */
const island = (x, z) => 60 - Math.hypot(x, z) / 40; // +60 m at the middle, the shore at 2.4 km, -40 m by 4 km
const env = {
  seaFloor: -40,
  depthAt: (x, z) => Math.min(40, -island(x, z)),
  runways: [{ cx: 0, cz: 0, length: 1800, headingDeg: 90 }],
  harbours: [{ x: 0, z: 2600 }],
  ships: [{ x: -9000, z: -9000, r: LIFE.carrier.water }],
};
const all = [];
for (let ix = -6; ix < 6; ix++) for (let iz = -6; iz < 6; iz++) all.push(...P.cellGroups(4242, ix, iz, env));
const whales = all.filter((g) => g.kind === 'whale');
const dolphins = all.filter((g) => g.kind === 'dolphin');
ok(whales.length >= 30 && dolphins.length >= 20, 'a 60 km sea has dozens of groups', `${whales.length} whale groups, ${dolphins.length} pods`);

// --- the same seed, the same sea; another seed, another
const again = [];
for (let ix = -6; ix < 6; ix++) for (let iz = -6; iz < 6; iz++) again.push(...P.cellGroups(4242, ix, iz, env));
ok(JSON.stringify(all) === JSON.stringify(again), 'the same seed puts every animal in the same place (the whole flight)');
const other = [];
for (let ix = -6; ix < 6; ix++) for (let iz = -6; iz < 6; iz++) other.push(...P.cellGroups(4243, ix, iz, env));
ok(JSON.stringify(all.map((g) => [g.cx, g.cz])) !== JSON.stringify(other.map((g) => [g.cx, g.cz])), 'another flight, other places');

// --- depth, land, the runway's ends, the harbour, the carrier
let shallow = 0;
let onApproach = 0;
let nearHarbour = 0;
let nearShip = 0;
let offMiddle = 0;
const m = {};
for (const g of all) {
  const need = g.kind === 'whale' ? 30 : LIFE.dolphinDepth;
  for (let t = 0; t < 3600; t += 20) {
    P.groupAt(g, t, m);
    if (env.depthAt(m.x, m.z) < need) shallow++;
    if (Math.abs(m.z) < LIFE.runwayAside && Math.abs(m.x) < 900 + LIFE.runwayAhead) onApproach++;
    if (Math.hypot(m.x, m.z - 2600) < LIFE.harbourClear) nearHarbour++;
    if (Math.hypot(m.x + 9000, m.z + 9000) < LIFE.carrier.water) nearShip++;
    if (Math.abs(Math.hypot(m.x - g.cx, m.z - g.cz) - g.r) > 0.01) offMiddle++;
  }
}
ok(shallow === 0, 'an hour on: no group is ever in shallow water (whales 30 m, dolphins 9 m)', `${shallow} samples`);
ok(onApproach === 0, "none swims off a runway's ends", `${onApproach}`);
ok(nearHarbour === 0, 'none comes near the harbour', `${nearHarbour}`);
ok(nearShip === 0, "none lives in the carrier's water", `${nearShip}`);
ok(offMiddle === 0, 'each keeps to its circuit');
ok(whales.every((g) => g.n >= 1 && g.n <= 3), 'humpbacks in ones to threes', [...new Set(whales.map((g) => g.n))].sort().join(','));
ok(new Set(whales.map((g) => g.n)).size === 3, '... all three sizes of pod occur');
ok(dolphins.every((g) => g.n >= 5 && g.n <= 11), 'a pod of 5 to 11 dolphins');
// a map whose sea is shallow everywhere still has whales, in its deepest water only
const shoal = { seaFloor: -16, depthAt: (x, z) => (Math.hypot(x, z) > 3000 ? 16 : 6), runways: [], harbours: [] };
let sh = 0;
let shBad = 0;
for (let ix = -4; ix < 4; ix++) for (let iz = -4; iz < 4; iz++) for (const g of P.cellGroups(9, ix, iz, shoal)) if (g.kind === 'whale') { sh++; if (Math.hypot(g.cx, g.cz) < 3000 + g.r) shBad++; }
ok(sh > 5 && shBad === 0, 'a shallow-sea map (16 m) has its whales in the deepest water it has', `${sh} groups, ${shBad} in the shoals`);
ok(P.cellGroups(1, 0, 0, { seaFloor: -40, depthAt: () => -5, runways: [], harbours: [] }).length === 0, 'none on land');
const past = { seaFloor: -40, depthAt: () => 40, past: () => true, runways: [], harbours: [] };
ok(P.cellGroups(1, 0, 0, past).length === 0, 'none past the edge of the World Map');

// --- rare enough to be a find, common enough to find
const perKm = P.sightingsPerKm();
const tenMin = 60 * 600 / 1000; // km at 60 m/s
const pOne = 1 - Math.exp(-perKm * tenMin);
ok(pOne > 0.55 && pOne < 0.93, 'ten minutes low over open sea: probably one sighting, not a certainty', `${(pOne * 100).toFixed(0)}% (${(perKm * tenMin).toFixed(2)} expected)`);
// counted, not only summed: fly straight lines over an open sea and count the groups passed within sight
{
  const open = { seaFloor: -40, depthAt: () => 40, runways: [], harbours: [] };
  let seen = 0;
  const flights = 60;
  for (let f = 0; f < flights; f++) {
    const z = f * 1733 + 400;
    let any = false;
    for (let ix = 0; ix < 8 && !any; ix++) {
      for (const dz of [-1, 0, 1]) {
        for (const g of P.cellGroups(77, ix, Math.floor(z / LIFE.cell) + dz, open)) {
          const x = g.cx;
          if (x < 0 || x > 36000) continue;
          const reach = g.kind === 'whale' ? 1300 : 650;
          if (Math.abs(g.cz - z) > reach + g.r) continue;
          if (g.kind === 'dolphin') any = true;
          else {
            // is one of them up while the aeroplane goes by (a minute either side of abeam)?
            const t0 = x / 60;
            for (const a of g.animals) for (let t = t0 - 30; t < t0 + 30 && !any; t += 1) if (P.whaleAt(a, t, {}).y > -1.5) any = true;
          }
        }
      }
    }
    if (any) seen++;
  }
  ok(seen / flights > 0.5 && seen / flights < 0.97, 'sixty ten-minute flights over open sea: most meet an animal, not all', `${seen}/${flights}`);
}

/* ---- the humpback's clock ---- */
const w = whales.flatMap((g) => g.animals);
ok(w.every((a) => a.blows >= 3 && a.blows <= 5), '3 to 5 blows a surfacing');
ok(w.every((a) => a.gap >= WHALE.gap[0] - 1 && a.gap <= WHALE.gap[1] + 1), 'blows 14 to 22 s apart (a second either way inside a pod)');
ok(w.every((a) => a.period - a.up >= 240 && a.period - a.up <= 420 + (WHALE.blowsMax - WHALE.blowsMin) * 23), 'down for minutes (4 to 7 and a bit)', `${Math.min(...w.map((a) => a.period - a.up)).toFixed(0)}..${Math.max(...w.map((a) => a.period - a.up)).toFixed(0)} s`);
{
  // one whole dive of one animal, second by second
  const a = w.find((x) => x.blows === 4) || w[0];
  const t0 = a.period * 3 - a.offset; // the start of a surfacing
  let blows = 0;
  let wasBlow = false;
  let top = -99;
  let flukeAt = -1;
  let maxPitchDown = 0;
  let tailTop = -99;
  let jumps = 0;
  let last = null;
  const blowTimes = [];
  for (let t = t0 - 20; t < t0 + a.period - 21; t += 0.05) {
    const p = P.whaleAt(a, t, {});
    const blowing = p.blow >= 0 && p.blow < 0.5;
    if (blowing && !wasBlow) {
      blows++;
      blowTimes.push(t - t0);
    }
    wasBlow = blowing;
    if (p.act === 'roll') top = Math.max(top, p.y);
    if (p.act === 'fluke') {
      if (flukeAt < 0) flukeAt = t - t0;
      maxPitchDown = Math.min(maxPitchDown, p.pitch);
      // where the tail's end is: half a body aft along the bent line, turned by the pitch
      const u = -WHALE.length / 2;
      const ax = Math.abs(p.kappa) > 1e-4 ? Math.sin(p.kappa * u) / p.kappa : u;
      const ay = Math.abs(p.kappa) > 1e-4 ? -(1 - Math.cos(p.kappa * u)) / p.kappa : 0;
      tailTop = Math.max(tailTop, p.y + ax * Math.sin(p.pitch) + ay * Math.cos(p.pitch));
    }
    if (last && Math.abs(p.y - last.y) > 0.6 && Math.max(p.y, last.y) > WHALE.unseen) jumps++;
    last = { y: p.y };
  }
  const B = P.cellGroups; // (kept: the breach is asked below)
  void B;
  ok(blows === a.blows, 'the animal blows as many times as it has blows', `${blows} of ${a.blows} at ${blowTimes.map((x) => x.toFixed(1)).join(', ')} s`);
  const gaps = blowTimes.slice(1).map((x, i) => x - blowTimes[i]);
  ok(gaps.every((g) => g >= 12 && g <= 24), 'with real timing between them', gaps.map((g) => g.toFixed(1)).join(', '));
  ok(top + WHALE.radius > 0.6 && top + WHALE.radius < 1.6, 'a roll shows about a metre of back', `${(top + WHALE.radius).toFixed(2)} m`);
  ok(flukeAt > 0 && maxPitchDown < -0.9, 'the last one is the deep dive: nose down past 50 degrees', `${((maxPitchDown * 180) / Math.PI).toFixed(0)} deg`);
  ok(tailTop > 2 && tailTop < 5, 'and the flukes come up clear of the water', `${tailTop.toFixed(2)} m`);
  ok(jumps === 0, 'nothing that shows moves in jumps (a twentieth of a second at a time)', `${jumps}`);
  const mid = P.whaleAt(a, t0 + a.up + 100, {});
  ok(mid.act === 'down' && mid.y <= WHALE.unseen, 'between surfacings it is gone, too deep to see');
}
{
  // breaches: rare, and proper
  let dives = 0;
  let breaches = 0;
  let apex = -99;
  let splashes = 0;
  for (const a of w.slice(0, 40)) {
    for (let c = 1; c <= 60; c++) {
      dives++;
      const t = c * a.period - a.offset + a.gap + WHALE.breach * 0.45;
      const p = P.whaleAt(a, t, {});
      if (p.act === 'breach') {
        breaches++;
        apex = Math.max(apex, p.y);
        const q = P.whaleAt(a, c * a.period - a.offset + a.gap + WHALE.breach * 0.8, {});
        if (q.splash >= 0) splashes++;
      }
    }
  }
  ok(breaches / dives > 0.02 && breaches / dives < 0.15, 'a breach is rare: a few dives in a hundred', `${breaches}/${dives}`);
  ok(apex > 3.5 && apex < 6, 'the middle of the body gets 4 to 5 m up (most of the animal out)', `${apex.toFixed(1)} m`);
  ok(splashes === breaches && breaches > 0, 'and every one comes down with its splash');
}
ok(WHALE.blowHeight >= 2.5 && WHALE.blowHeight <= 4, 'the blow is about 3 m');
ok(WHALE.speed >= 1 && WHALE.speed <= 2.6, 'slow travel (2 to 5 knots)');

/* ---- dolphins ---- */
{
  const d = dolphins[0].animals;
  let leaps = 0;
  let rolls = 0;
  let top = -9;
  for (const a of d) {
    let was = 'under';
    for (let t = 0; t < 600; t += 0.05) {
      const p = P.dolphinAt(a, t, {});
      if (p.act !== was && p.act === 'leap') leaps++;
      if (p.act !== was && p.act === 'roll') rolls++;
      was = p.act;
      top = Math.max(top, p.y);
    }
  }
  const per = (leaps + rolls) / d.length / 600;
  ok(per > 1 / 5.5 && per < 1 / 2.8, 'each surfaces every 3 to 5 s', `${(1 / per).toFixed(1)} s`);
  ok(leaps > 0 && rolls > 0 && leaps < rolls * 1.5, 'porpoising: some clear the water, more only roll', `${leaps} leaps, ${rolls} rolls`);
  ok(top > 0.3 && top < 0.9, 'a low flat leap, not a circus one', `${top.toFixed(2)} m`);
  ok(DOLPHIN.speed > 2 && DOLPHIN.speed < 5, 'travelling at about 6 knots');
}

/* ---- keeping clear ---- */
ok(P.mustHide('whale', 0, 0, [{ x: 100, z: 0, agl: 30, ship: false }]), 'an aircraft low overhead puts a whale under');
ok(!P.mustHide('whale', 0, 0, [{ x: 100, z: 0, agl: 150, ship: false }]), '... one at 150 m does not');
ok(!P.mustHide('whale', 0, 0, [{ x: 600, z: 0, agl: 30, ship: false }]), '... nor a low one 600 m off');
ok(P.mustHide('whale', 0, 0, [{ x: 200, z: 0, agl: 0, ship: true }]), 'a ship 200 m off puts a whale under');
ok(!P.mustHide('whale', 0, 0, [{ x: 400, z: 0, agl: 0, ship: true }]), '... 400 m off it does not');
ok(P.mustHide('whale', 0, 0, [{ x: 700, z: 0, agl: 0, ship: true, clear: LIFE.carrier.near }]), 'the carrier needs more room');
const boat = { x: 50, z: 0, psi: 0, speed: 6, depth: 30, bow: 6, ship: true, agl: 0 };
ok(P.mustHide('dolphin', 0, 0, [boat]) && !P.mustHide('dolphin', 0, 0, [boat], boat), 'dolphins keep off a boat, but not the one they ride');

/* ---- the bow ---- */
{
  const mid = { x: 0, z: 0, psi: 0 };
  const b = P.bowPlace(mid, { ...boat, x: 200 }, {});
  ok(b && b.x > 200 + 6 && b.x < 200 + 6 + 10 && Math.abs(b.z) < 1e-6, 'they make for a few metres ahead of the stem', b ? `${(b.x - 200).toFixed(1)} m ahead` : 'null');
  ok(P.bowPlace(mid, { ...boat, speed: 0.5 }, {}) === null, 'not for a boat that is stopped');
  ok(P.bowPlace(mid, { ...boat, speed: 16 }, {}) === null, 'not for one too fast to ride');
  ok(P.bowPlace(mid, { ...boat, x: 900 }, {}) === null, 'not from 900 m away');
  ok(P.bowPlace(mid, { ...boat, depth: 3 }, {}) === null, 'not into shallow water');
  ok(P.bowPlace(mid, null, {}) === null, 'and never to an aeroplane');
  // each in its own water, on both sides of her
  let least = Infinity;
  let port = 0;
  let star = 0;
  let pods = 0;
  for (let ix = -40; ix < 40; ix++) {
    for (const g of P.cellGroups(5, ix, 0, { depthAt: () => 60, seaFloor: -60, runways: [], harbours: [], ships: [] })) {
      if (g.kind !== 'dolphin') continue;
      pods++;
      for (const t of [0, 7, 31]) {
        const at = g.animals.map((a) => P.memberAt(a, { x: 0, z: 0, psi: 0 }, t, {}, 1));
        for (let i = 0; i < at.length; i++) {
          if (at[i].z < -5) port++;
          if (at[i].z > 5) star++;
          for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z));
        }
      }
    }
  }
  ok(pods > 5 && least > 1.2, 'riding it, none swims through another', `${least.toFixed(2)} m at the nearest, ${pods} pods`);
  ok(port > 0 && star > 0, 'and some are clear of the boat to either side, where her helmsman sees them');
}

/* ---- the files: real models, their licences, lazy code ---- */
for (const kind of ['whale', 'dolphin']) {
  const path = `assets/models/real/sealife/${kind}.glb`;
  ok(existsSync(join(ROOT, path)), `${path} exists`);
  const buf = readFileSync(join(ROOT, path));
  ok(buf.length < 320_000, `${path} is ${buf.length} B (cap 320,000)`);
  const J = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  for (const x of ['EXT_meshopt_compression', 'KHR_texture_basisu']) ok((J.extensionsUsed || []).includes(x), `${kind}: packed with ${x}`);
  ok((J.images || []).length === 1 && J.images[0].mimeType === 'image/ktx2', `${kind}: one KTX2 colour map`);
  const tris = (name) => {
    const n = J.nodes.find((x) => x.name === name);
    return n ? J.meshes[n.mesh].primitives.reduce((s, p) => s + J.accessors[p.indices].count / 3, 0) : 0;
  };
  const t = [tris(kind), tris(`${kind}_lod1`)];
  ok(t[0] > t[1] * 2 && t[1] > 500 && t[0] < 16000, `${kind}: two levels of detail (${t.join(' > ')} triangles)`);
  const root = J.nodes.find((n) => n.name === `sealife-${kind}`);
  ok(root && root.extras && /^CC0 1\.0$|^CC BY 3\.0$/.test(root.extras.license) && root.extras.credit && root.extras.source, `${kind}: the file carries its licence, credit and source`);
  const lic = read('assets/models/LICENSES.md');
  ok(lic.includes(`real/sealife/${kind}.glb`) && lic.includes(root.extras.source), `${kind}: LICENSES.md has its row`);
  ok(read('src/ui/credits.js').includes(root.extras.source), `${kind}: the Credits screen credits it`);
  ok(/painted/.test(root.extras.changes || ''), `${kind}: the file says its colour map was painted here`);
}
{
  // not in the first load; the door is in the second bundle; the rest is fetched by the door
  const later = read('src/features/later.js');
  const index = read('src/features/index.js');
  const main = read('src/main.js');
  ok(/import '\.\/sea-life\.js';/.test(later) && !/sea-life|sealife/.test(index) && !/sea-life|sealife/.test(main), 'the door comes with features/later.js, not with the first load or the first bundle');
  const door = read('src/features/sea-life.js');
  ok(/import\('\.\/sealife\/run\.js'\)/.test(door) && !/from '\.\/sealife\//.test(door), 'the door fetches the rest only when a flight is under way');
  ok(gzipSync(door).length < 900, `the door is small (${gzipSync(door).length} B gzipped)`);
  const run = read('src/features/sealife/run.js');
  ok(/loadSealife\(kind, sim\.renderer\)/.test(run) && /for \(const g of S\.near\)/.test(run), 'a model is fetched only when a group of its kind is near');
  ok(/warmShadersAsync\(/.test(run), 'its program is made by the warm-up, in the background, before it is seen');
  const sw = read('sw.js');
  for (const f of ['sea-life.js', 'sealife/plan.js', 'sealife/run.js', 'sealife/draw.js', 'sealife/models.js']) ok(sw.includes(`'src/features/${f}'`), `sw.js lists src/features/${f}`);
  ok(/\} else if \(S\.boatOn && [^\n]*boatNow\(sim\.vehicle\);/.test(run), 'the boat they ride is read every frame, not at every look round');
  // nothing gives them away, and nothing can hurt them
  for (const f of ['src/ui/hud.js', 'src/ui/menu.js', 'src/features/achievements/index.js', 'src/features/loading-screens.js']) {
    if (!existsSync(join(ROOT, f))) continue;
    ok(!/whale|dolphin|humpback/i.test(read(f)), `${f} says nothing of them`);
  }
  const code = run + read('src/features/sealife/draw.js') + door;
  // what the eye can see of an animal under the water
  {
    const draw = read('src/features/sealife/draw.js');
    const m = /lifeSeen = smoothstep\(([\d.]+), ([\d.]+), lifeDown\)/.exec(draw);
    const lo = m ? (Math.asin(+m[1]) * 180) / Math.PI : NaN;
    const hi = m ? (Math.asin(+m[2]) * 180) / Math.PI : NaN;
    ok(lo >= 25 && lo <= 30, 'under the water it is gone when the eye is under 25 to 30 degrees over the surface', `${lo.toFixed(1)} deg`);
    ok(hi >= 50 && hi <= 70, 'and all there looking steeply down', `${hi.toFixed(1)} deg`);
    ok(/exp\(-vDepth \* 0\.2\)/.test(draw) && /uLifeRough/.test(draw), 'less of it the deeper it is and the rougher the sea');
    const a = /gl_FragColor\.a \*= ([\d.]+) \* exp/.exec(draw);
    ok(a && +a[1] <= 0.7, 'never so much of it that the waves on top of it are lost', a ? a[1] : 'not found');
    ok(/if \(lifeOut < 0\.0\) discard;/.test(draw) && /uLifeFoam/.test(draw), 'the waterline is cut in the picture, point by point, with white water along it');
    const D = await import('../../src/features/sealife/draw.js');
    ok(D.SPRAY_MAX >= 500, 'room for a breach: a few hundred drops', `${D.SPRAY_MAX}`);
  }
  ok(!/notify\(|achievement|toast|marker|minimap/i.test(code), 'no pop-up, no marker, no achievement');
  ok(!/addObstacle|collid|damage|crash\(/i.test(code), 'nothing to hit, nothing that harms');
}

console.log(`sea-life: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
