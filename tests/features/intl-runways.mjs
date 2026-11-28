/**
 * Node checks for the international airports' runways (owner, 2026-11-27:
 * "intl airports should have lots of runways"):
 * `node tests/features/intl-runways.mjs`.
 *
 *   - WHICH FIELDS: Gateway International and the World Map's Haven, Cutter
 *     Bay and Gateway Internationals, and no other. Every other field — every
 *     regional, strip and air base, on every map and from every World Map
 *     start — has nothing added: no runway, no taxiway, no link, no exit, no
 *     apron, no letter on its numbers, its airport object untouched.
 *   - THE PARALLEL RUNWAY: 09L/27R and 09R/27L by which side each is on; the
 *     main runway exactly where the map put it; the new one level, dry, clear
 *     of every building, stand and pad; paved; a runway to the landing checks
 *     and the wheels; lit along both edges and at both ends; numbered and
 *     lettered at both ends, the right way up.
 *   - THE TAXIWAYS: B between the two, a link at every one of its junctions
 *     with a holding position short of each runway and that runway's red sign
 *     at it; the rapid exits at 30 degrees, on paving all the way, the
 *     taxiway's edge line open where they join.
 *   - NAMES: one function names the runway for the paint, the signs, the
 *     radio, the traffic, the map and the start picker; a mission that says
 *     "zero nine" is heard as "zero nine left" there and unchanged elsewhere.
 *   - THE WORLD MAP: the data's own record of each international field is
 *     what the layout makes when you start there; the other fields' parallel
 *     is tarmac and on the chart.
 *   - DRAWN: what airport-runways.js adds, in at most eight draw calls, its
 *     lights under the airport's own (so they are on when those are).
 * Exits non-zero on any failure.
 */

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement: () => ({
      getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4), width: 10 }) }),
      width: 0,
      height: 0,
      style: {},
    }),
    body: { appendChild() {} },
    head: { appendChild() {} },
  };
}
if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {}, devicePixelRatio: 1 };
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
}

const src = new URL('../../src/', import.meta.url).href;
const THREE = await import(src + 'vendor/three.module.js');
const T = await import(src + 'world/terrain.js');
const { MAPS } = await import(src + 'world/maps.js');
const LAY = await import(src + 'world/airport-layout.js');
const AP = await import(src + 'world/airport.js');
const MORE = await import(src + 'world/airport-runways.js');
const MARK = await import(src + 'world/airport-markings.js');
const PV = await import(src + 'world/worldmap/preview.js');
const OUT = await import(src + 'world/worldmap/outstation.js');
const NAV = await import(src + 'world/navfield.js');
const PRIO = await import(src + 'features/traffic/priority.js');
const LZ = await import(src + 'game/landing-zone.js');

const results = [];
function ok(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail: String(detail) });
}
const list = (a, n = 6) => (a.length ? `${a.length}: ${a.slice(0, n).join('; ')}` : 'none');

/** Every field the game can build a world round: each roster map, and each World Map start. */
const FIELDS = [
  ...MAPS.map((m) => ({ key: m.id, load: () => T.applyMap(m.id) })),
  ...PV.PREVIEW.airports.map((a) => ({ key: `wm:${a.id}`, data: a, load: () => { PV.setDeparture(a.id); T.applyMap(PV.previewDef()); } })),
];
const WANT = ['gateway', 'wm:haven', 'wm:farhold', 'wm:aldermere'];

/* ------------------------------------------------------------------ */
/* Which fields, and nothing anywhere else                             */
/* ------------------------------------------------------------------ */
const got = [];
const touched = [];
const INTL = [];
for (const f of FIELDS) {
  f.load();
  const lay = LAY.airportLayout();
  const A = T.AIRPORT;
  if (lay.extraRunways.length) {
    got.push(f.key);
    INTL.push(f);
    continue;
  }
  const bad = [];
  if (lay.suffix.join('') !== '') bad.push('a letter');
  if (lay.links.length || lay.rapidExits.length || lay.holds.length || lay.aprons.length || lay.omitted.length) bad.push('links/exits/holds/aprons');
  if (lay.taxiways.length > 1 || (lay.taxiway && lay.taxiways[0] !== lay.taxiway)) bad.push('a second taxiway');
  if (lay.pavement.some((p) => p.kind === 'link' || p.id)) bad.push('named paving');
  if (lay.runwayList.some((q) => q.extra || /[LRC]/.test(q.name))) bad.push(`runways ${lay.runwayList.map((q) => q.name)}`);
  if (lay.runwayList.length !== (A.runway2 ? 2 : 1)) bad.push(`${lay.runwayList.length} runways listed`);
  if (lay.runways.some((r) => 'ident' in r) || lay.runways.length !== (lay.shape === 'none' ? 0 : A.runway2 ? 2 : 1)) bad.push('runway rectangles');
  if ('runways' in A) bad.push('AIRPORT.runways set');
  if (lay.signs.some((s) => s.kind === 'mandatory' && /[LR]/.test(s.text))) bad.push('a lettered sign');
  if (AP.runwayDesignators().some((d) => d.letter) || AP.runwayDesignators().length !== (A.runway2 ? 4 : 2)) bad.push('designators');
  if (LAY.runwayName(1) !== '09' || LAY.runwayName(-1, true) !== 'two seven' || LAY.spokenRunway('zero nine') !== 'zero nine') bad.push('a name');
  if (lay.dropped.includes('parallel runway')) bad.push('a parallel runway asked for');
  if (bad.length) touched.push(`${f.key}: ${bad.join(', ')}`);
}
ok('the international fields are Gateway and the World Map\'s three Internationals, each with a parallel runway', got.join() === WANT.join(), got.join(' '));
ok(`every other field (${FIELDS.length - got.length} of them) has nothing added and its airport object untouched`, touched.length === 0, list(touched));
{
  T.applyMap('kestrel');
  const lay = LAY.airportLayout();
  const c = lay.connectors.map((q) => q.u).join();
  ok('Kestrel is not moved: its taxiway at z -95, connectors at -430, 0 and 430, the regional template, runways 09/27 and 18/36',
    lay.kestrelShape && lay.taxiway.w === 95 && c === '-430,0,430' && lay.runwayList.map((q) => q.name).join() === '09/27,18/36', `${c}; ${lay.runwayList.map((q) => q.name)}`);
}

/* ------------------------------------------------------------------ */
/* The international fields                                            */
/* ------------------------------------------------------------------ */
const faults = { idents: [], main: [], ground: [], clear: [], paved: [], landable: [], lit: [], named: [], twy: [], holds: [], signs: [], exits: [], zones: [], names: [], data: [], drawn: [] };
const facts = [];
for (const f of INTL) {
  f.load();
  AP.refreshRunways();
  T.clearObstacles();
  const lay = LAY.airportLayout();
  const A = T.AIRPORT;
  const F = lay.frame;
  const R = lay.runway;
  const q = lay.extraRunways[0];
  const k = f.key;
  const far = -lay.side; // +1: the far side of the main runway is +z
  facts.push(`${k} ${lay.runwayList.map((r) => `${r.name} ${r.length} m`).join(', ')}; ${lay.links.length} links, ${lay.rapidExits.length} exits, aprons ${lay.aprons.map((a) => a.id).join('+') || 'none'}`);

  /* idents */
  const mainName = lay.runwayList[0].name;
  // Flying 090, left is north (-z).
  const wantMain = q.cz > R.cz ? '09L/27R' : '09R/27L';
  const wantPar = q.cz > R.cz ? '09R/27L' : '09L/27R';
  if (mainName !== wantMain || q.name !== wantPar) faults.idents.push(`${k}: ${mainName} and ${q.name}`);
  if (lay.runwayList.filter((r) => r.headingDeg === 90).length < 2) faults.idents.push(`${k}: fewer than two parallel runways`);
  if (lay.runways[0].ident !== mainName || !lay.runways.some((r) => r.ident === q.name && Math.abs((r.z0 + r.z1) / 2 - q.cz) < 0.01)) faults.idents.push(`${k}: the runway rectangles are not named`);

  /* the main runway did not move */
  if (R.cx !== A.runway.cx || R.cz !== A.runway.cz || R.length !== A.runway.length || R.halfWidth !== A.runway.halfWidth) faults.main.push(`${k}: layout runway differs from the map's`);
  if (AP.RUNWAY.cx !== A.runway.cx || AP.RUNWAY.thresholdWest.x !== A.runway.cx - A.runway.length / 2 || AP.RUNWAY.touchdown.x !== A.runway.cx - A.runway.length / 2 + 200 || AP.RUNWAY.touchdown.z !== A.runway.cz) faults.main.push(`${k}: RUNWAY moved`);
  if (lay.dropped.length) faults.main.push(`${k}: dropped ${lay.dropped}`);

  /* ground: level and dry under the runway and its shoulders */
  let worst = 0;
  for (let x = q.cx - q.length / 2 - 20; x <= q.cx + q.length / 2 + 20; x += 20) {
    for (const dz of [-q.halfWidth - 14, -q.halfWidth, 0, q.halfWidth, q.halfWidth + 14]) {
      const h = T.heightAt(x, q.cz + dz);
      worst = Math.max(worst, Math.abs(h - lay.elev));
      if (!(h > 1.5)) faults.ground.push(`${k}: wet at ${x}, ${q.cz + dz}`);
    }
  }
  if (worst > 0.35) faults.ground.push(`${k}: ${worst.toFixed(2)} m off field elevation under the parallel runway`);
  if (Math.abs(q.cx - R.cx) + q.length / 2 > R.length / 2 + 0.01) faults.ground.push(`${k}: the parallel runs past the main runway's ends`);
  if (Math.abs(Math.abs(q.cz - R.cz) - LAY.PARALLEL.sep) > 0.01 || q.length < LAY.PARALLEL.minLen) faults.ground.push(`${k}: ${Math.abs(q.cz - R.cz)} m apart, ${q.length} m long`);

  /* clear of everything that stands on the field */
  const strip = { x0: q.cx - q.length / 2, x1: q.cx + q.length / 2, z0: q.cz - q.halfWidth, z1: q.cz + q.halfWidth };
  const hit = (r, m) => r.x0 < strip.x1 + m && r.x1 > strip.x0 - m && r.z0 < strip.z1 + m && r.z1 > strip.z0 - m;
  for (const b of lay.buildings) if (hit(b.rect, 40)) faults.clear.push(`${k}: ${b.kind} within 40 m of the parallel runway`);
  for (const s of lay.stands) if (hit(s.box, 40)) faults.clear.push(`${k}: ${s.id} within 40 m of it`);
  for (const a of lay.aprons) for (const s of a.stands) if (hit(s.box, 40)) faults.clear.push(`${k}: ${s.id} within 40 m of it`);
  for (const p of lay.pavement) if (p.kind !== 'link' && hit(p, 0)) faults.clear.push(`${k}: ${p.kind} paving on it`);
  const pads = (T.MAP.scenery && T.MAP.scenery.pads) || T.MAP.pads || [];
  for (const p of pads) if (Number.isFinite(p.x) && hit({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, 40)) faults.clear.push(`${k}: the ${p.id} pad on it`);
  // The terminal and the stands are where they were: on the other side.
  if ((lay.terminal.rect.z0 - R.cz) * far > 0 || lay.stands.some((s) => (s.z - R.cz) * far > 0)) faults.clear.push(`${k}: the terminal or a stand on the parallel's side`);

  /* paved, and a runway to the wheels and the landing checks (as a world build leaves it) */
  LAY.fieldBuilt(lay);
  for (const r of [q, ...lay.runwayList.slice(0, 1)]) {
    for (let t = -0.5; t <= 0.5; t += 0.05) {
      const x = r.cx + r.length * t * 0.999;
      for (const dz of [-r.halfWidth + 1, 0, r.halfWidth - 1]) {
        if (!T.isPaved(x, r.cz + dz)) faults.paved.push(`${k} ${r.name || mainName}: not paved at ${x.toFixed(0)}, ${r.cz + dz}`);
        if (!T.isOnAnyRunway(x, r.cz + dz)) faults.landable.push(`${k} ${r.name || mainName}: not a runway at ${x.toFixed(0)}, ${r.cz + dz}`);
      }
    }
  }
  if (T.isOnAnyRunway(q.cx, q.cz + far * (q.halfWidth + 30)) || T.isOnAnyRunway(q.cx, (q.cz + R.cz) / 2)) faults.landable.push(`${k}: the grass beside the parallel counts as runway`);
  if (!T.otherRunwayAt(q.cx, q.cz)) faults.landable.push(`${k}: the centreline error does not know the parallel`);
  const zones = LZ.runwayZones(A);
  if (zones.length !== lay.runwayList.length) faults.zones.push(`${k}: ${zones.length} landing zones for ${lay.runwayList.length} runways`);
  if (!Array.isArray(A.runways) || A.runways[0] !== q) faults.zones.push(`${k}: AIRPORT.runways is not the layout's`);
  const pr = PRIO.runwayList(A);
  if (pr[0].name !== mainName || !pr.some((r) => r.name === q.name && !r.crossesMain)) faults.zones.push(`${k}: the traffic's runways are ${pr.map((r) => r.name)}`);

  /* lit: both edges, both ends, steady */
  const plan = MORE.extrasPlan(lay);
  const edge = plan.lights.filter((l) => l.r >= 0.4 && Math.abs(Math.abs(l.z - q.cz) - (q.halfWidth + 1.5)) < 0.01);
  const span = edge.reduce((m, l) => [Math.min(m[0], l.x), Math.max(m[1], l.x)], [Infinity, -Infinity]);
  if (edge.length < 2 * Math.floor(q.length / 60) || span[0] > q.cx - q.length / 2 + 1 || span[1] < q.cx + q.length / 2 - 60) faults.lit.push(`${k}: ${edge.length} edge lights from ${span[0]} to ${span[1]}`);
  const green = plan.lights.filter((l) => l.hex === 0x2bff6a && Math.abs(l.x - (q.cx - q.length / 2 - 2)) < 0.01).length;
  const red = plan.lights.filter((l) => l.hex === 0xff3b30 && Math.abs(l.x - (q.cx + q.length / 2 + 2)) < 0.01).length;
  if (green < 5 || red < 5) faults.lit.push(`${k}: ${green} green and ${red} red threshold lights`);
  if (plan.lights.some((l) => !Number.isFinite(l.x) || !Number.isFinite(l.z) || 'blink' in l || 'flash' in l || 'period' in l)) faults.lit.push(`${k}: a light that is not a plain steady one`);

  /* named: a number and a letter at each of the four ends */
  const D = AP.runwayDesignators();
  for (const r of [{ ...R, idents: lay.runwayList[0].idents }, q]) {
    [[r.cx - r.length / 2, 90, r.idents[0]], [r.cx + r.length / 2, 270, r.idents[1]]].forEach(([ex, hdg, id]) => {
      const here = D.filter((d) => Math.abs(d.z - r.cz) < 1 && d.headingDeg === hdg && Math.abs(d.x - ex) < 0.12 * r.length);
      const num = here.find((d) => !d.letter);
      const let_ = here.find((d) => d.letter);
      if (!num || !let_ || num.text + let_.text !== id) faults.named.push(`${k}: ${id} is painted ${num ? num.text : '-'}${let_ ? let_.text : '-'}`);
      // The letter is nearer the threshold than the number, and neither is on the other.
      else if (!(Math.abs(let_.x - ex) < Math.abs(num.x - ex)) || Math.abs(let_.x - num.x) < (let_.len + num.len) / 2 + 2) faults.named.push(`${k}: ${id}: the letter is not below the number`);
    });
  }

  /* taxiway B and the links */
  const B = lay.taxiways[1];
  if (lay.taxiways[0] !== lay.taxiway || !B || B.id !== 'B') faults.twy.push(`${k}: taxiways ${lay.taxiways.map((t) => t.id)}`);
  else {
    const bz = (B.rect.z0 + B.rect.z1) / 2;
    if (!((bz - R.cz) * far > R.halfWidth && (q.cz - bz) * far > q.halfWidth)) faults.twy.push(`${k}: B is not between the runways`);
    if (!lay.pavement.some((p) => p.kind === 'taxiway' && p.id === 'B')) faults.twy.push(`${k}: B is not in the pavement`);
  }
  const toMain = lay.links.filter((l) => l.toward === 'main');
  const toPar = lay.links.filter((l) => l.toward === 'p1');
  if (toMain.length < 2 || toPar.length < 3) faults.twy.push(`${k}: ${toMain.length} links to the main runway, ${toPar.length} to the parallel`);
  // The parallel can be reached at both its ends.
  const ends = toPar.map((l) => l.u).sort((a, b) => a - b);
  const pu0 = q.cx - R.cx - q.length / 2;
  const pu1 = q.cx - R.cx + q.length / 2;
  if (ends.length && (ends[0] > pu0 + 60 || ends[ends.length - 1] < pu1 - 60)) faults.twy.push(`${k}: no link at an end of the parallel`);
  for (const l of lay.links) {
    // Paved from end to end, and joined at both.
    for (let t = 0; t <= 1; t += 0.1) {
      const z = l.rect.z0 + (l.rect.z1 - l.rect.z0) * t;
      if (!LAY.pavedIn(lay, F.x(l.u), z)) faults.twy.push(`${k} ${l.id}: a gap in the paving at z ${z.toFixed(0)}`);
    }
    if (!lay.connectors.some((c) => c.u === l.u) && l.toward === 'main') faults.twy.push(`${k} ${l.id}: not in line with a connector`);
  }

  /* holds and their signs */
  for (const l of lay.links) {
    const h = lay.holds.find((x) => x.on === l.id);
    if (!h) { faults.holds.push(`${k} ${l.id}: no holding position`); continue; }
    const guard = l.toward === 'main' ? R : q;
    const short = Math.abs(h.z - guard.cz) - guard.halfWidth;
    if (Math.abs(short - lay.holdDist) > 0.01) faults.holds.push(`${k} ${l.id}: the hold is ${short.toFixed(0)} m from the runway's edge`);
    // (nx, nz) points at the runway it guards, and the line lies across the link.
    if (Math.sign(guard.cz - h.z) !== Math.sign(h.nz) || h.ax !== 1 || !LAY.pavedIn(lay, h.x, h.z)) faults.holds.push(`${k} ${l.id}: the hold does not face its runway`);
    const sg = lay.signs.find((s) => s.kind === 'mandatory' && s.entry === l.id);
    const want = (l.toward === 'main' ? mainName : q.name).replace('/', '-');
    if (!sg) faults.signs.push(`${k} ${l.id}: no runway sign`);
    else {
      if (sg.text !== want) faults.signs.push(`${k} ${l.id}: the sign says ${sg.text}, the runway is ${want}`);
      if (LAY.pavedIn(lay, sg.x, sg.z) || T.isOnAnyRunway(sg.x, sg.z, 3)) faults.signs.push(`${k} ${l.id}: its sign stands on paving`);
      if (Math.abs(sg.x - h.x) < lay.taxiway.width / 2 + 5 || Math.abs(sg.z - h.z) > 4) faults.signs.push(`${k} ${l.id}: its sign is not beside the hold`);
    }
  }
  for (const c of lay.connectors) {
    const sg = lay.signs.find((s) => s.kind === 'mandatory' && s.entry === c.id);
    if (!c.onRunway && (!sg || sg.text !== mainName.replace('/', '-'))) faults.signs.push(`${k} ${c.id}: the sign says ${sg && sg.text}`);
  }
  if (B && B.crossing && lay.holds.filter((h) => h.on === 'B' && h.runway === 'r2').length !== 2) faults.holds.push(`${k}: B crosses the crosswind runway without a hold each side`);

  /* rapid exits */
  const M = MARK.taxiMarkings(lay);
  const t = lay.taxiway;
  if (!lay.rapidExits.length) faults.exits.push(`${k}: no rapid exits`);
  for (const e of lay.rapidExits) {
    const ang = (Math.atan2(e.w1 - e.w0, Math.abs(e.ub - e.ua)) * 180) / Math.PI;
    if (Math.abs(ang - LAY.PARALLEL.exitDeg) > 0.01 || Math.sign(e.ub - e.ua) !== e.dir) faults.exits.push(`${k} ${e.id}: at ${ang.toFixed(1)} degrees`);
    const roll = e.dir > 0 ? e.ua + R.length / 2 : R.length / 2 - e.ua;
    if (roll < LAY.PARALLEL.exitRoll) faults.exits.push(`${k} ${e.id}: ${roll.toFixed(0)} m from its threshold`);
    // Paved along its centreline from the runway to the taxiway, by the wheels' own test.
    const [[ax, az], [bx, bz]] = e.line;
    for (let s = 0; s <= 1; s += 0.05) {
      const x = ax + (bx - ax) * s;
      const z = az + (bz - az) * s;
      if (!T.isPaved(x, z)) faults.exits.push(`${k} ${e.id}: grass under its centreline at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    if (lay.connectors.some((c) => Math.abs(c.u - e.ua) < 60 || Math.abs(c.u - e.ub) < 60)) faults.exits.push(`${k} ${e.id}: on a connector`);
    if (lay.signs.some((s) => LAY.onRapidExit(e, F, s.x, s.z, 1))) faults.exits.push(`${k} ${e.id}: a sign stands on it`);
    // The taxiway's edge line is open across its mouth.
    const inner = t.w - t.width / 2 + 0.6;
    const crossing = M.lines.filter((l) => l.kind === 'edge' && !l.connector && Math.abs((l.pts[0][1] - F.cz) * F.side - inner) < 0.5 && Math.min(l.pts[0][0], l.pts[1][0]) - F.cx < e.ub + e.halfU - 1 && Math.max(l.pts[0][0], l.pts[1][0]) - F.cx > e.ub - e.halfU + 1);
    if (crossing.length) faults.exits.push(`${k} ${e.id}: the taxiway's edge line is painted across its mouth`);
    if (!lay.holds.some((h) => h.on === e.id && LAY.onRapidExit(e, F, h.x, h.z))) faults.exits.push(`${k} ${e.id}: no holding position on it`);
  }

  /* names */
  const L09 = mainName.slice(2, 3);
  const said = L09 === 'L' ? 'left' : 'right';
  const other = L09 === 'L' ? 'right' : 'left';
  if (LAY.runwayName(1) !== mainName.split('/')[0] || LAY.runwayName(-1) !== mainName.split('/')[1]) faults.names.push(`${k}: runwayName ${LAY.runwayName(1)} / ${LAY.runwayName(-1)}`);
  if (LAY.runwayName(1, true) !== `zero nine ${said}` || LAY.runwayName(-1, true) !== `two seven ${other}`) faults.names.push(`${k}: spoken ${LAY.runwayName(1, true)}`);
  if (LAY.runwayName(1, false, q.cz) !== q.idents[0] || LAY.runwayName(1, true, q.cz + 10) !== `zero nine ${other}`) faults.names.push(`${k}: over the parallel it is ${LAY.runwayName(1, false, q.cz)}`);
  if (LAY.spokenRunway('zero nine') !== `zero nine ${said}` || LAY.spokenRunway('one eight') !== 'one eight') faults.names.push(`${k}: a mission's "zero nine" is heard as ${LAY.spokenRunway('zero nine')}`);

  /* the World Map's own record */
  if (f.data) {
    const a = f.data;
    const dl = a.layout || {};
    const dq = (dl.runways || [])[0];
    if (!dq || a.x + dq.cx !== q.cx || a.z + dq.cz !== q.cz || dq.length !== q.length || dq.ident !== q.name || (dl.suffix || []).join() !== lay.suffix.join()) faults.data.push(`${k}: the data's parallel is not the layout's`);
    if ((dl.rapidExits || []).length !== lay.rapidExits.length) faults.data.push(`${k}: ${(dl.rapidExits || []).length} exits in the data`);
    const s = a.site;
    if (strip.x0 - 20 < s.x0 || strip.x1 + 20 > s.x1 || strip.z0 - 14 < s.z0 || strip.z1 + 14 > s.z1) faults.data.push(`${k}: the parallel is off the field's level site`);
    // As another field: its parallel is tarmac, and the chart and the radio know it.
    const paved = OUT.pavedTest([a]);
    if (!paved(q.cx, q.cz) || !paved(q.cx - q.length / 2 + 5, q.cz) || paved(q.cx, q.cz + far * (q.halfWidth + 20))) faults.data.push(`${k}: as another field its parallel is not tarmac`);
    for (const e of lay.rapidExits) {
      const mx = (e.line[0][0] + e.line[1][0]) / 2;
      const mz = (e.line[0][1] + e.line[1][1]) / 2;
      if (!paved(mx, mz) || paved(mx + 3 * e.halfU, mz)) faults.data.push(`${k}: as another field ${e.id} is not tarmac`);
    }
    const fp = OUT.fieldPlan(a);
    if (!fp.paved.some((p) => p.kind === 'link') || fp.paved.filter((p) => p.kind === 'taxiway').length !== 2) faults.data.push(`${k}: as another field it has no taxiway B or links`);
    const nf = { cx: a.x, cz: a.z, sfx: dl.suffix, pz: a.z + dq.cz };
    if (NAV.runwayWords(1, nf) !== `zero nine ${said}` || NAV.runwayWords(1, nf, q.cz) !== `zero nine ${other}` || NAV.runwayWords(-1, nf, a.z) !== `two seven ${other}`) faults.data.push(`${k}: the radio calls it ${NAV.runwayWords(1, nf)}`);
  }

  /* drawn */
  const scene = new THREE.Scene();
  const ap = new AP.Airport(scene);
  const before = [];
  ap.group.traverse((o) => { if (o.isMesh || o.isPoints) before.push(o); });
  const g = await ap.more;
  if (!g) faults.drawn.push(`${k}: nothing was drawn`);
  else {
    let draws = 0;
    ap.group.traverse((o) => { if ((o.isMesh || o.isPoints) && !before.includes(o)) draws++; });
    // Runway, shoulders, slanted paving, paint, structures, PAPI lenses and halo; the lights' fixtures and three sizes of halo.
    if (draws > 11) faults.drawn.push(`${k}: ${draws} draw calls added`);
    const rw = g.getObjectByName('runway-p1');
    if (!rw || rw.material !== ap.runwayMat || rw.position.x !== q.cx || rw.position.z !== q.cz || Math.abs(rw.position.y - (lay.elev + 0.06)) > 1e-6) faults.drawn.push(`${k}: the parallel runway's mesh`);
    const lights = ap.runwayLights.children.find((c) => c.name === 'lights-more');
    if (!lights || lights.count !== plan.lights.length) faults.drawn.push(`${k}: the lights are not under the airport's own`);
    if (!ap.glowGroup.children.some((c) => /^glow-more/.test(c.name))) faults.drawn.push(`${k}: the halos are not under the airport's own`);
    // Off with the airport's lights, on with them.
    ap.setLightsOn(false);
    if (ap.runwayLights.visible || ap.glowGroup.visible) faults.drawn.push(`${k}: lit by day`);
    ap.setLightsOn(true);
    if (!ap.runwayLights.visible || !ap.glowGroup.visible) faults.drawn.push(`${k}: dark at night`);
    for (const name of ['shoulders-more', 'rapid-exits', 'paint-more', 'papi-more']) if (!g.getObjectByName(name)) faults.drawn.push(`${k}: no ${name}`);
    const ex = g.getObjectByName('rapid-exits');
    if (ex) {
      const n = ex.geometry.attributes.normal;
      for (let i = 0; i < n.count; i++) if (n.getY(i) < 0.99) { faults.drawn.push(`${k}: a rapid exit faces down`); break; }
    }
    // The numbers: every end's, letters and all, in the airport's one mesh.
    const nums = ap.group.getObjectByName('runway-numbers');
    if (!nums || nums.userData.quads.join() !== D.map((d) => d.text).join() || nums.userData.quads.filter((x) => x === 'L' || x === 'R').length !== 4) faults.drawn.push(`${k}: the numbers mesh says ${nums && nums.userData.quads}`);
    // The PAPI: on the parallel's glide path it says so, and the main runway's hint is the main runway's.
    const on3 = (cz) => new THREE.Vector3(q.cx - q.length / 2 + 200 - 3000, lay.elev + 3000 * Math.tan((3 * Math.PI) / 180), cz);
    const mine = ap.updatePapi(on3(q.cz));
    if (!mine || mine.state !== 'good') faults.drawn.push(`${k}: on the parallel's glide path the PAPI says ${mine && mine.state}`);
    const mainHint = ap.updatePapi(new THREE.Vector3(AP.RUNWAY.touchdown.x - 3000, lay.elev + 3000 * Math.tan((3 * Math.PI) / 180), R.cz));
    if (!mainHint || mainHint.state !== 'good') faults.drawn.push(`${k}: on the main runway's glide path the PAPI says ${mainHint && mainHint.state}`);
    for (const a of lay.aprons) {
      if (a.shed && !T.obstacleAt((a.shed.rect.x0 + a.shed.rect.x1) / 2, lay.elev + 4, (a.shed.rect.z0 + a.shed.rect.z1) / 2)) faults.drawn.push(`${k}: the cargo shed is not solid`);
      for (const s of a.stands) if (!LAY.pavedIn(lay, s.x, s.z) || !LAY.pavedIn(lay, s.noseX, s.noseZ)) faults.drawn.push(`${k}: ${s.id} is off its apron`);
    }
  }
  ap.group.removeFromParent();
  T.setOtherRunways([]);
}

ok('each has two parallel runways, 09L/27R and 09R/27L by the side each is on, and its rectangles carry the names', faults.idents.length === 0, list(faults.idents));
ok('the main runway is exactly where the map put it, RUNWAY and its touchdown point with it, and nothing was dropped', faults.main.length === 0, list(faults.main));
ok('the parallel runway is on level, dry ground, within the main runway\'s length, 240 m off', faults.ground.length === 0, list(faults.ground));
ok('it is clear of every building, stand, pad and piece of paving but its own links; the terminal and stands are on the other side', faults.clear.length === 0, list(faults.clear));
ok('both runways are paved from end to end and edge to edge', faults.paved.length === 0, list(faults.paved));
ok('both are runways to the landing grade and the centreline error; the grass beside them is not', faults.landable.length === 0, list(faults.landable));
ok('the landing zones, AIRPORT.runways and the traffic\'s priority rules know the parallel by name (it does not cross the traffic\'s own)', faults.zones.length === 0, list(faults.zones));
ok('the parallel is lit: both edges its whole length, green at one end and red at the other, every light steady', faults.lit.length === 0, list(faults.lit));
ok('every runway end is painted with its number and, nearer the threshold, its letter', faults.named.length === 0, list(faults.named));
ok('taxiway B lies between the runways, with paved links to the main runway in line with A\'s connectors and to the parallel at both its ends', faults.twy.length === 0, list(faults.twy));
ok('every link has a holding position the runway\'s hold distance short of the runway it guards, facing it', faults.holds.length === 0, list(faults.holds));
ok('every link and connector has that runway\'s red sign beside its hold, by name, off the paving', faults.signs.length === 0, list(faults.signs));
ok('rapid exits: 30 degrees, a landing roll down the runway, paved all the way, clear of the connectors and signs, a hold on each, the taxiway\'s edge open at them', faults.exits.length === 0, list(faults.exits));
ok('one function names the runway: 09L / "zero nine left", the parallel\'s when over it, and a mission\'s "zero nine" with its letter', faults.names.length === 0, list(faults.names));
ok('the World Map\'s record of each field is the layout\'s; as another field its parallel is tarmac, on its site, and named on the radio', faults.data.length === 0, list(faults.data));
ok('drawn: the runway in the main runway\'s material, numbers and letters in the one mesh, lights under the airport\'s own, a PAPI of its own, a few draw calls', faults.drawn.length === 0, list(faults.drawn));
ok('what each has', facts.length === WANT.length, facts.join(' | '));

/* ------------------------------------------------------------------ */

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
