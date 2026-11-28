/**
 * The World Map's other airports look like airports of their size
 * (owner, 2026-11-27: "please upgrade airports ... make sure models arent shit";
 * "a km-long plain glass box with a second orange-roofed box jammed into it").
 *
 *   node tests/features/outstation-real.mjs
 *
 * What it holds to:
 *   - the 'concourse' extra is never drawn again, at the home field or any other
 *     (it could only ever land on the forecourt), and is not an invisible wall
 *   - a long terminal is a head house and two lower wings set back from the
 *     forecourt, and it is solid to that shape: air over a wing, air behind it
 *   - nothing a field's persona stands on its site is in the terminal, on the
 *     forecourt's roads or in its car park
 *   - a strip is a strip: a clubhouse, small hangars, a pump; a regional field's
 *     hangars are regional; an air base's tower is not an airline's
 *   - jet bridges only where there is terminal behind the stand; the wide-bodies
 *     at the head house
 *   - the cost: no more draw calls than before, no more baked geometry than
 *     before, the small things one instanced mesh and none on Low
 */
global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
};
const store = new Map();
global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
global.window = global.window || { addEventListener() {} };

const SRC = new URL('../../src/', import.meta.url).href;
const T = await import(SRC + 'world/terrain.js');
const M = await import(SRC + 'world/maps.js');
const PV = await import(SRC + 'world/worldmap/preview.js');
const OS = await import(SRC + 'world/worldmap/outstation.js');
const LOOK = await import(SRC + 'world/worldmap/field-look.js');
const SITE = await import(SRC + 'world/worldmap/field-site.js');
const { Batch } = await import(SRC + 'world/airport-kit.js');
const { styleOf } = await import(SRC + 'world/worldmap/personas.js');
const { CITY_FIELD } = await import(SRC + 'world/worldmap/void-city.js');
const { terminalParts, TERMINAL_LONG } = await import(SRC + 'world/airport-layout.js');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  if (!pass || process.env.VERBOSE) console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
};

const D = PV.PREVIEW;
const def = PV.previewDef();
M.registerExtraMap(def);
PV.setDeparture('haven');
T.applyMap(def);
const FIELDS = [...D.airports, CITY_FIELD];
const overlap = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

/* ---- the concourse is gone ---- */
{
  const withOne = FIELDS.filter((a) => (a.extras || []).some((e) => e.kind === 'concourse'));
  ok('the data still names a concourse at Haven and Gateway (the look is what changed)', withOne.some((a) => a.id === 'haven') && withOne.some((a) => a.id === 'aldermere'), withOne.map((a) => a.id).join(' '));
  for (const a of withOne) {
    const e = a.extras.find((x) => x.kind === 'concourse');
    const b = new Batch();
    const solid = LOOK.extra(b, e, styleOf(a), [], []);
    ok(`${a.id}: the concourse draws nothing`, solid === false && b.vertexCount === 0, `${b.vertexCount} vertices`);
    // ...at the home field (buildDressing) and as someone else's (buildField): no wall of air where it was.
    for (const [how, make] of [['home', () => OS.buildDressing(a, 'high')], ['away', () => OS.buildField(a, 'high')]]) {
      T.clearObstacles();
      T.clearPlatforms();
      make();
      const hit = T.obstacleAt(a.x + (e.x0 + e.x1) / 2, a.elev + 6, a.z + (e.z0 + e.z1) / 2);
      ok(`${a.id}: nothing solid where the concourse was (${how})`, !hit, hit ? hit.what : '');
    }
  }
}

/* ---- terminals ---- */
for (const a of FIELDS) {
  const st = styleOf(a);
  const plan = OS.fieldPlan(a);
  const t = plan.buildings.find((s) => s.kind === 'terminal');
  if (!t) continue;
  const W = t.x1 - t.x0;
  const lay = a.layout.terminal;
  ok(`${a.id}: the terminal stands inside the layout's own rectangle, against the apron`, t.x0 >= lay.x0 && t.x1 <= lay.x1 && t.z0 >= lay.z0 && t.z1 === lay.z1, `${t.x0},${t.x1},${t.z0},${t.z1}`);
  if (W >= TERMINAL_LONG && !LOOK.LOW_TERMINALS.has(st.terminal)) {
    const parts = t.parts || [];
    const head = parts.find((p) => p.head);
    const wings = parts.filter((p) => !p.head);
    const rule = terminalParts(t.x0, t.x1, t.h);
    ok(`${a.id}: a long terminal is a head house and two wings, by the shared rule`, parts.length === 3 && !!head && wings.length === 2 && parts.every((p, i) => p.x0 === rule[i].u0 && p.x1 === rule[i].u1 && p.h === rule[i].H),
      parts.map((p) => `${p.x0}..${p.x1}@${p.h}`).join(' '));
    ok(`${a.id}: the wings are lower and stand back from the forecourt`, !!head && wings.every((p) => p.h < head.h * 0.7 && p.z0 > head.z0 + 10 && p.z1 === head.z1), wings.map((p) => `${p.h} m, ${p.z0 - (head ? head.z0 : 0)} m back`).join('; '));
    // Solid to that shape.
    T.clearObstacles();
    T.clearPlatforms();
    OS.buildField(a, 'low');
    const at = (x, y, z) => !!T.obstacleAt(a.x + x, a.elev + y, a.z + z);
    const w = wings[0];
    const wx = (w.x0 + w.x1) / 2;
    const hx = (head.x0 + head.x1) / 2;
    const zin = t.z1 - 8;
    const wingTop = w.h + LOOK.terminalRoofRise(w, st);
    ok(`${a.id}: solid in the head house and in a wing`, at(hx, head.h - 2, zin) && at(wx, w.h - 2, zin));
    ok(`${a.id}: air over a wing's roof, below the head house's eaves`, wingTop + 3 < head.h && !at(wx, wingTop + 3, zin), `wing roof ${wingTop.toFixed(1)} m, head ${head.h} m`);
    ok(`${a.id}: air behind a wing, where the head house stands forward`, !at(wx, 4, head.z0 + 4));
    ok(`${a.id}: the head house's roof is inside its box`, at(hx, head.h + LOOK.terminalRoofRise(head, st) * 0.5, (head.z0 + head.z1) / 2));
  } else {
    ok(`${a.id}: a terminal under ${TERMINAL_LONG} m (or a row of houses) is one piece`, !t.parts, `${W} m`);
  }
}

/* ---- nothing stands in the forecourt ---- */
{
  let forecourts = 0;
  for (const a of D.airports) {
    const plan = OS.fieldPlan(a);
    const F = SITE.forecourtPlan(a, plan);
    const t = plan.buildings.find((s) => s.kind === 'terminal');
    const drawn = (a.extras || []).filter((e) => !['concourse', 'palms', 'boardwalk'].includes(e.kind));
    if (t) {
      const inTerm = drawn.filter((e) => (t.parts || [t]).some((p) => overlap(e, p)));
      ok(`${a.id}: none of its extras is in the terminal`, inTerm.length === 0, inTerm.map((e) => e.kind).join(' '));
    }
    ok(`${a.id}: a forecourt exactly where there is a car park to drive to`, !!F === (!!plan.carPark && a.kind !== 'ga' && !!t), F ? 'has one' : 'none');
    if (!F) continue;
    forecourts++;
    const made = [F.road, F.park, F.back, F.out, ...F.legs].filter(Boolean);
    const bad = [];
    for (const e of drawn) for (const r of made) if (overlap(e, r)) bad.push(`${e.kind} on ${r === F.road ? 'the road' : r === F.park ? 'the car park' : 'a road'}`);
    ok(`${a.id}: none of its extras stands on the forecourt's roads or in its car park`, bad.length === 0, bad.join('; '));
    // On the landside, on the field's own level site, clear of every building and all the airside paving.
    const site = { x0: a.site.x0 - a.x, x1: a.site.x1 - a.x, z0: a.site.z0 - a.z, z1: a.site.z1 - a.z };
    const out = made.filter((r) => r.x0 < site.x0 || r.x1 > site.x1 || r.z0 < site.z0 || r.z1 > site.z1 || r.z1 > F.head.z0);
    const onPave = made.filter((r) => plan.paved.some((p) => overlap(r, p)) || plan.buildings.some((s) => s.kind !== 'terminal' && overlap(r, s)));
    ok(`${a.id}: the forecourt is landside, on the site, off the airside paving and the other buildings`, out.length === 0 && onPave.length === 0, `${out.length} out, ${onPave.length} on paving`);
    ok(`${a.id}: a car park of some size behind the kerb, and a way out`, !!F.park && F.park.x1 - F.park.x0 >= 40 && !!F.out, F.park ? `${F.park.x1 - F.park.x0} m` : 'none');
  }
  ok('the commercial fields have forecourts', forecourts >= 8, `${forecourts}`);
}

/* ---- to its size ---- */
for (const a of D.airports) {
  const plan = OS.fieldPlan(a);
  const hangars = plan.buildings.filter((s) => s.kind === 'hangar');
  const t = plan.buildings.find((s) => s.kind === 'terminal');
  const fire = plan.buildings.find((s) => s.kind === 'fire station');
  const tower = plan.buildings.find((s) => s.kind === 'tower');
  if (a.kind === 'ga') {
    ok(`${a.id} (a strip): a clubhouse, not a terminal`, !t || (t.x1 - t.x0 <= 64 && t.z1 - t.z0 <= 18 && t.h <= 8), t ? `${t.x1 - t.x0} x ${t.z1 - t.z0} x ${t.h}` : 'none');
    ok(`${a.id} (a strip): small hangars`, hangars.every((h) => h.h <= 11 && h.x1 - h.x0 <= 34 && h.z1 - h.z0 <= 28), hangars.map((h) => `${h.x1 - h.x0}x${h.z1 - h.z0}x${h.h}`).join(' '));
    ok(`${a.id} (a strip): a pump, not a tank farm; a one-tender fire shed; no car park, no forecourt`, plan.tanks.length === 0 && (!a.layout.fuel || !!plan.pump) && (!fire || fire.x1 - fire.x0 <= 12) && !SITE.forecourtPlan(a, plan));
  } else if (a.kind === 'regional') {
    ok(`${a.id} (regional): hangars a regional airliner fits, no more`, hangars.every((h) => h.h <= 16 && h.x1 - h.x0 <= 72), hangars.map((h) => `${h.x1 - h.x0}x${h.z1 - h.z0}x${h.h}`).join(' '));
  }
  // Paving cut with the building it leads to; everything still on the layout's own ground.
  const lay = a.layout;
  const was = [...(lay.hangars || []), lay.fire].filter(Boolean);
  const now = [...hangars, fire].filter(Boolean);
  ok(`${a.id}: every building inside the rectangle the layout gave it`, now.every((n, i) => n.x0 >= was[i].x0 && n.x1 <= was[i].x1 && n.z0 >= was[i].z0 && n.z1 === was[i].z1));
  const leads = plan.paved.filter((p) => p.kind === 'lead' || p.kind === 'drive');
  const wide = leads.filter((p) => !now.some((n) => Math.abs(p.z0 - n.z1) < 2 && p.x0 >= n.x0 - 3.01 && p.x1 <= n.x1 + 3.01));
  ok(`${a.id}: a hangar's apron is as wide as the hangar`, wide.length === 0, wide.map((p) => `${p.kind} ${p.x0}..${p.x1}`).join(' '));
  if (tower && styleOf(a).tower === 'square') ok(`${a.id}: an air base's tower is an ops tower`, tower.h <= 34, `${tower.h} m`);
  const lens = OS.towerLens(a);
  if (tower) ok(`${a.id}: the Tower view stands at the cab that is drawn`, !!lens && Math.abs(lens.y - (a.elev + tower.h + 1.5)) < 0.01);
}

/* ---- stands ---- */
for (const a of D.airports) {
  const stands = LOOK.standsOf(a);
  const lay = a.layout;
  const ap = (lay.pavement || []).find((p) => p.kind === 'apron');
  if (!ap) continue;
  const t = lay.terminal;
  ok(`${a.id}: its stands are on its apron, numbered from 1`, stands.length > 0 && stands.every((s, i) => s.n === i + 1 && s.x - s.S / 2 >= ap.x0 && s.x + s.S / 2 <= ap.x1 && s.z + s.L / 2 <= ap.z1 + 0.01), `${stands.length}`);
  const loose = stands.filter((s) => s.bridge && !(s.x - 6 > t.x0 && s.x - 6 < t.x1));
  ok(`${a.id}: a jet bridge only where there is terminal behind the stand`, loose.length === 0, loose.map((s) => s.n).join(' '));
  if (a.kind === 'hub') {
    const mid = (t.x0 + t.x1) / 2;
    const heavy = stands.filter((s) => s.heavy);
    ok(`${a.id}: the wide-body stands are at the head house`, heavy.length >= 3 && heavy.every((s) => Math.abs(s.x - mid) < 200), heavy.map((s) => Math.round(s.x - mid)).join(' '));
  }
  if (a.kind === 'ga') ok(`${a.id}: light aircraft only`, stands.every((s) => s.light));
}

/* ---- what it costs ---- */
{
  // Before this work (6e29187d), measured the same way: the most draw calls a field made and the baked vertices of all sixteen.
  const BEFORE = { calls: 7, bakedVerts: 372788 };
  let verts = 0;
  let worstCalls = 0;
  let worstDetail = 0;
  const lows = [];
  const t0 = performance.now();
  for (const a of D.airports) {
    T.clearObstacles();
    T.clearPlatforms();
    const g = OS.buildField(a, 'high');
    let calls = 0;
    g.traverse((o) => {
      if (!(o.isMesh || o.isPoints)) return;
      calls++;
      if (!o.isInstancedMesh && !o.isPoints) verts += o.geometry.attributes.position.count;
      if (o.name === 'field-detail') worstDetail = Math.max(worstDetail, o.count);
    });
    worstCalls = Math.max(worstCalls, calls);
    const lo = OS.buildField(a, 'low');
    if (lo.children.some((o) => o.name === 'field-detail' || o.name === 'field-glass')) lows.push(a.id);
  }
  const ms = performance.now() - t0;
  ok('no field makes more draw calls than before', worstCalls <= BEFORE.calls, `${worstCalls} (was ${BEFORE.calls})`);
  ok('all sixteen fields bake no more geometry than before', verts <= BEFORE.bakedVerts * 1.02, `${verts} vertices (was ${BEFORE.bakedVerts})`);
  ok('a field\'s small things stay a few thousand instances', worstDetail > 500 && worstDetail <= 4500, `${worstDetail}`);
  ok('nothing small is built on Low', lows.length === 0, lows.join(' '));
  ok('all of them, twice over, build in well under a second', ms < 1500, `${ms.toFixed(0)} ms`);
  T.clearObstacles();
  T.clearPlatforms();
}

console.log(`outstation-real: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
