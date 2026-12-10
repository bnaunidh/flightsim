/**
 * The World Map's away fields as the airport traffic sees them
 * (features/traffic/world-field.js on traffic/field.js setHome):
 *
 *   PATH=/opt/homebrew/bin:$PATH node tests/features/wm-airport-traffic.mjs
 *
 * No page. Every one of the sea's airports is turned into a traffic field from
 * its own layout: the ones with 600 m of runway and a taxiway come out usable,
 * with somewhere to park, a type that fits, a way out to the runway and a way
 * back; the traffic then really lives there (the extension's own hooks, half
 * an hour at the biggest and the smallest). And the rule for when it moves:
 * near, nearer than where it is by a margin, and never inside 3.5 km.
 * The in-game half is wm-airport-traffic.browser.js.
 */
const H = await import('./traffic.harness.mjs');
const SRC = new URL('../../src/', import.meta.url).href;
const WF = await import(SRC + 'features/traffic/world-field.js');
const PV = await import(SRC + 'world/worldmap/preview.js');
const FL = await import(SRC + 'world/worldmap/field-look.js');
const { F, P, TF } = H;

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

H.loadMap('kestrel', 'low');
const island = F.buildField();
ok('with no away field set, the field is the loaded map\'s (Kestrel), as ever', island.ok && island.homeId === null && F.home() === null && F.homeAirport() === H.TR.AIRPORT, `${island.ok} ${island.mapId}`);

/* ---- every field ---- */
// The World Map, from Haven: the sea's own ground under every climb-out and approach.
const MAPS = await import(SRC + 'world/maps.js');
MAPS.registerExtraMap(PV.previewDef());
PV.setDeparture('haven');
H.loadMap(PV.WORLD_PREVIEW_ID, 'low');
{
  const f = F.buildField();
  ok('the World Map from Haven: the loaded airport is a traffic field as on an island (the departure needs no move)', f.ok && f.homeId === null && f.slots.length >= 3 && f.cx === PV.airportById('haven').x, f.ok ? `${f.slots.length} stands` : f.why);
}
const rows = [];
let usable = 0;
for (const a of PV.AIRPORTS) {
  const h = WF.homeFor(a);
  if (!h) {
    rows.push(`${a.id}: no home`);
    continue;
  }
  F.setHome(h);
  const f = F.buildField();
  const types = f.ok ? P.typesFor(f) : [];
  let out = 0;
  let back = 0;
  if (f.ok) {
    for (const t of types) {
      const perf = P.perfFor(t);
      if (!P.runwayUsable(f, perf, 1).ok) continue;
      const s = f.slots.find((x) => P.slotUsable(f, perf, x, 1));
      if (!s) continue;
      out++;
      const routes = P.slotRoutes(f, perf, s);
      if ([...routes.in.values()].some((v) => v === null)) back++;
    }
  }
  rows.push(`${a.id}: ${f.ok ? `${f.slots.length} stands (${f.rejectedSlots.length} set aside), ${f.connectors.length} connectors, ${types.length} types, ${out} can leave, ${back} can come back` : f.why}`);
  const stands = FL.standsOf(a);
  const painted = stands.filter((s) => s.on);
  const clash = f.ok && f.slots.some((s) => painted.some((q) => Math.abs(a.x + q.x - s.x) < (q.S + s.maxSpan) / 2 - 0.5 && Math.abs(a.z + q.z - s.z) < 30));
  if (a.length >= 600) {
    usable += f.ok ? 1 : 0;
    ok(`${a.name}: the traffic can live here — its own runway, taxiway and connectors, a free stand, a type that can leave and come back`,
      f.ok && f.homeId === a.id && f.cx === a.x && f.cz === a.z && f.elev === a.elev && f.slots.length >= 1 && out >= 1 && back >= 1 && F.onRunway(a.x, a.z) && !F.onRunway(a.x, a.z + a.halfWidth + 40) && !F.onRunway2(a.x, a.z),
      rows[rows.length - 1]);
    ok(`${a.name}: no stand of the traffic's is one with an aeroplane painted on it, or overlaps one`, !clash, `${f.ok ? f.slots.map((s) => s.id).join(' ') : ''}`);
  } else {
    ok(`${a.name}: ${a.length} m of runway is too short for traffic, here as on an island`, !f.ok && /too short/.test(f.why), f.why);
  }
  // The trips' destinations (1,500 m and more) want an airport's worth: three or more where the apron has room.
  if (a.length >= 1500 && a.kind !== 'remote') ok(`${a.name}: a trip's destination has room for 3 or more`, f.ok && f.slots.length >= 3, `${f.ok ? f.slots.length : 0} stands`);
}
console.log(rows.join('\n'));
F.setHome(null);
ok('back home: the field is the loaded map\'s again', F.buildField().homeId === null && F.onRunway(0, 0) === H.TR.isOnRunway(0, 0));

/* ---- when it moves ---- */
{
  const haven = PV.airportById('haven');
  const marram = PV.airportById('marram');
  const d = Math.hypot(marram.x - haven.x, marram.z - haven.z);
  const at = (t) => [haven.x + (marram.x - haven.x) * t, haven.z + (marram.z - haven.z) * t];
  const far = WF.choose(...at(0.3), 'haven');
  const mid = WF.choose(...at((d - 12500) / d), 'haven');
  const near = WF.choose(...at((d - 8000) / d), 'haven');
  ok('from Haven to Marram (27 km): no move a third of the way, none 12.5 km out, a move 8 km out', far === null && mid === null && near === marram, `${far && far.id} ${mid && mid.id} ${near && near.id}`);
  {
    // Two fields 13 km apart: the margin, not the range, is what waits (10 km from one, 12.9 from the other: stay).
    const tern = PV.airportById('tern');
    const dd = Math.hypot(tern.x - haven.x, tern.z - haven.z);
    const on = (t) => [haven.x + (tern.x - haven.x) * t, haven.z + (tern.z - haven.z) * t];
    ok('half-way and a bit between two fields the traffic stays where it is (3 km of margin)', WF.choose(...on(0.55), 'haven') === null && WF.choose(...on((dd - 5000) / dd), 'haven') === tern, `${Math.round(dd)} m apart`);
  }
  ok('and not back again from there (no flip-flop)', WF.choose(...at((d - 8000) / d), 'marram') === null);
  ok('never inside 3.5 km of the new field\'s runway: over Marram with the traffic at Haven, it waits', WF.choose(marram.x + 900, marram.z + 1000, 'haven') === null && WF.runwayDist(marram, marram.x + 900, marram.z + 1000) < WF.CLEAR_M);
  ok('but put there by the game (a cut: a new flight, a reset, a skip) the traffic is where you are at once', WF.choose(marram.x + 900, marram.z + 1000, 'haven', null, true) === marram && WF.choose(haven.x, haven.z, 'marram', null, true) === haven && WF.choose(haven.x, haven.z, 'haven', null, true) === null);
  ok('a field that could not take it is passed over', WF.choose(...at((d - 8000) / d), 'haven', new Set(['marram'])) === null);
  ok('the limits: 12 km in, 3 km of margin, 3.5 km clear (the owner: nobody appears or vanishes within 3 km)', WF.MOVE_IN_M === 12000 && WF.HYSTERESIS_M === 3000 && WF.CLEAR_M >= 3200);
}

/* ---- living there: the extension's own hooks ---- */
for (const id of ['aldermere', 'marram', 'tern']) {
  const a = PV.airportById(id);
  const sim = {
    settings: { quality: 'high', traffic: true },
    mode: 'free',
    state: 'flying',
    weather: { windSpeedKts: 0, windDirDeg: 90 },
    worldPreview: { active: () => true },
    aircraft: { pos: new H.THREE.Vector3(a.x, a.elev + 2500, a.z + 6000), vel: new H.THREE.Vector3(), onGround: false, agl: 2500, heading: 0 },
    camera: null,
    hud: { notify() {} },
  };
  const group = new H.THREE.Group();
  H.ext.buildWorld(sim, group);
  F.setHome(null);
  H.ext.startMode(sim, 'free', { traffic: true, trafficSeed: 7 });
  const n = TF.rehomeTraffic(sim, WF.homeFor(a));
  let bad = '';
  let under = 0;
  let moved = 0;
  let nan = 0;
  const p0 = new Map(TF.trafficState().craft.map((c) => [c.id, c.pos.slice()]));
  let err = null;
  try {
    for (let i = 0; i < 30 * 60 * 20 && !bad; i++) {
      H.ext.update(sim, 1 / 20);
      if (i % 20) continue;
      for (const c of TF.trafficState().craft) {
        if (!c.pos.every(Number.isFinite)) nan++;
        if (c.pos[1] < a.elev - 0.5) under++;
        const farOff = Math.hypot(c.pos[0] - a.x, c.pos[2] - a.z);
        if (farOff > 40000) bad = `${c.callsign} is ${Math.round(farOff / 1000)} km from ${a.name}`;
      }
    }
  } catch (e) {
    err = e;
  }
  const st = TF.trafficState();
  for (const c of st.craft) {
    const p = p0.get(c.id);
    if (!p || Math.hypot(c.pos[0] - p[0], c.pos[2] - p[2]) > 30) moved++;
  }
  ok(`${a.name}: moved there, the traffic lives half an hour — ${n} aeroplanes, they fly, land and park, nobody under the ground, lost or a NaN, nothing thrown`,
    n >= 2 && st.home === a.id && st.on && !err && !bad && !under && !nan && moved >= 1 && st.stats.deadlocks === 0,
    `${n} aeroplanes, ${moved} moved, ${under} under, ${nan} NaN, ${st.stats.deadlocks} deadlocks, ${st.stats.goArounds} go-arounds, notes ${JSON.stringify(st.stats.notes || {})}${bad ? `, ${bad}` : ''}${err ? `, threw ${err.stack}` : ''}; ${st.craft.map((c) => `${c.type} ${c.phase}`).join('; ')}`);
  H.ext.stop(sim, 'quit');
}
F.setHome(null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
