/**
 * Node checks for the airport charts (src/features/airport-chart/):
 *
 *   node tests/features/airport-chart.mjs
 *
 * THE CHART IS THE WORLD'S OWN DATA. For every map in MAPS the chart model of
 * its airfield is checked against the layout the world is built from
 * (world/airport-layout.js airportLayout(), terrain.js AIRPORT):
 *   - every runway the layout holds is on it, with an ident at each end, the
 *     right way round (09 at the western end, 18 at the northern), at the
 *     layout's own length and width
 *   - every stand, with its number, at its own coordinates, gate or remote
 *   - the taxiway's and every connector's name; a holding point on every
 *     connector and each side of a crossing
 *   - the terminal, tower, hangars, fire station, fuel, car park and windsock,
 *     where the layout has them, at their own rectangles; the field's helipad
 *   - the field's elevation in feet, its name and code as the live map's
 *   - the frequencies: the radio's own (game/atc-controller.js freqsFor),
 *     in band, the same every time; an ATIS in 126-128 MHz
 * The same for the World Map: the field you start from (the layout) and every
 * other field (worldmap/outstation.js fieldPlan, field-look.js standsOf), and
 * a field charted both ways has the same runway.
 * And the model on its own: parallel runways get L and R the right way round,
 * a layout that grows (a second taxiway, links, rapid exits, a cargo apron)
 * is charted without a change here; the view's arithmetic; the door is small,
 * first in the list and fetches the panel only when asked.
 */

import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement: () => ({
      getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
      width: 0, height: 0, style: {},
    }),
    body: { appendChild() {} },
    head: { appendChild() {} },
  };
}
if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {}, devicePixelRatio: 1 };

const root = new URL('../../', import.meta.url);
const src = new URL('src/', root).href;
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const T = await import(src + 'world/terrain.js');
const { MAPS } = await import(src + 'world/maps.js');
const AP = await import(src + 'world/airport.js');
const LAY = await import(src + 'world/airport-layout.js');
const { padsOf } = await import(src + 'world/pads.js');
const PL = await import(src + 'features/livemap/places.js');
const PV = await import(src + 'world/worldmap/preview.js');
const ATC = await import(src + 'game/atc-controller.js');
const M = await import(src + 'features/airport-chart/model.js');
const SRC = await import(src + 'features/airport-chart/sources.js');
const { fieldPlan } = await import(src + 'world/worldmap/outstation.js');
const { standsOf } = await import(src + 'world/worldmap/field-look.js');

const results = [];
function ok(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail: String(detail) });
}
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const sameRect = (a, b) => near(a.x0, Math.min(b.x0, b.x1)) && near(a.x1, Math.max(b.x0, b.x1)) && near(a.z0, Math.min(b.z0, b.z1)) && near(a.z1, Math.max(b.z0, b.z1));
const inside = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;

/** Everything wrong with one chart's frequencies ('' when nothing is). */
function freqFaults(m, radio, zoneFreq) {
  const f = Object.fromEntries(m.freqs.map((q) => [q.id, q.mhz]));
  const want = ATC.freqsFor(radio, zoneFreq);
  const bad = [];
  if (!M.inBand(f.tower, 118, 121.975)) bad.push(`tower ${f.tower}`);
  if (!M.inBand(f.ground, 121.6, 121.95)) bad.push(`ground ${f.ground}`);
  if (!M.inBand(f.atis, 126, 128)) bad.push(`atis ${f.atis}`);
  if (!M.inBand(f.approach, 118, 136.975)) bad.push(`approach ${f.approach}`);
  if (f.atis === '127.85') bad.push('the ATIS is Island Centre\'s frequency');
  if (f.tower !== want.tower || f.ground !== want.ground) bad.push(`not the radio's own: tower ${f.tower}/${want.tower} ground ${f.ground}/${want.ground}`);
  if (zoneFreq && f.approach !== zoneFreq) bad.push(`approach ${f.approach} is not the control zone's ${zoneFreq}`);
  if (f.atis !== M.atisFor(`${m.mapId}:${m.id}`, Object.values(want))) bad.push(`the ATIS ${f.atis} is not atisFor()'s`);
  if (m.freqs.some((q) => q.id !== 'atis' && q.mhz === f.atis)) bad.push(`the ATIS shares a frequency: ${m.freqs.map((q) => `${q.id} ${q.mhz}`).join(', ')}`);
  return bad.join('; ');
}

/* ------------------------------------------------------------------ */
/* 1. Every map's airfield                                             */
/* ------------------------------------------------------------------ */

const faults = { runways: [], ends: [], stands: [], taxi: [], holds: [], buildings: [], pad: [], elev: [], names: [], freqs: [], bounds: [], strips: [], stable: [] };
let nStands = 0;
let nRunways = 0;
let nStrips = 0;
const kestrel = {};

for (const def of MAPS) {
  T.applyMap(def.id);
  AP.refreshRunways();
  const A = T.AIRPORT;
  const lay = LAY.airportLayout();
  const P = PL.collectPlaces(null);
  const m = await SRC.chartFor(null, 'main', P);
  const tag = def.id;
  if (def.id === 'kestrel') Object.assign(kestrel, { m, lay });

  // Runways: every rectangle the layout holds, at its own size; the map's two by name.
  if (m.runways.length !== lay.runways.length || m.runways.length < 1) faults.runways.push(`${tag}: ${m.runways.length} on the chart, ${lay.runways.length} in the layout`);
  const main = m.runways.find((r) => near(r.cx, A.runway.cx, 1) && near(r.cz, A.runway.cz, 1));
  if (!main || !near(main.length, A.runway.length) || !near(main.width, A.runway.halfWidth * 2)) faults.runways.push(`${tag}: main runway ${main && main.length} x ${main && main.width}, the map's is ${A.runway.length} x ${A.runway.halfWidth * 2}`);
  if (A.runway2) {
    const r2 = m.runways.find((r) => near(r.cx, A.runway2.cx, 1) && near(r.cz, A.runway2.cz, 1));
    if (!r2 || !near(r2.length, A.runway2.length) || !near(r2.width, A.runway2.halfWidth * 2)) faults.runways.push(`${tag}: second runway ${r2 && r2.length}, the map's is ${A.runway2.length}`);
    else if (r2.ends[0].ident !== AP.designatorFor(A.runway2.headingDeg ?? 180) || !(r2.ends[0].z < r2.cz && r2.ends[1].z > r2.cz)) faults.ends.push(`${tag}: ${r2.name} — ${r2.ends[0].ident} is not at the northern end`);
  }
  for (const r of m.runways) {
    nRunways++;
    const [a, b] = r.ends;
    const okIdents = /^\d\d[LRC]?$/.test(a.ident) && /^\d\d[LRC]?$/.test(b.ident) && a.ident !== b.ident && Math.abs(parseInt(a.ident, 10) - parseInt(b.ident, 10)) === 18;
    const okEnds = near(Math.hypot(a.x - b.x, a.z - b.z), r.length) && near((a.hdg + 180) % 360, b.hdg);
    // The end you land over flying heading h is the one behind you: the western end for 09.
    const h = (a.hdg * Math.PI) / 180;
    const along = (b.x - a.x) * Math.sin(h) + (b.z - a.z) * -Math.cos(h);
    if (!okIdents || !okEnds || !(along > 0) || r.name !== `${a.ident}/${b.ident}`) faults.ends.push(`${tag}: ${r.name} ${a.ident}@${a.x | 0},${a.z | 0} ${b.ident}@${b.x | 0},${b.z | 0}`);
  }
  if (main && (main.ends[0].ident.slice(0, 2) !== AP.designatorFor(A.headingDeg ?? 90) || !(main.ends[0].x < main.cx))) faults.ends.push(`${tag}: ${main.name} — ${main.ends[0].ident} is not at the western end`);
  // ...and they are where the game paints the numbers (airport.js runwayDesignators): the same text at the same end.
  for (const d of AP.runwayDesignators()) {
    // (A parallel runway's L or R is painted as its own mark, behind the number.)
    const says = (e) => (/^\d\d$/.test(d.text) ? e.ident.slice(0, 2) === d.text : e.ident.endsWith(d.text));
    const hit = m.runways.some((r) => r.ends.some((e) => says(e) && Math.hypot(e.x - d.x, e.z - d.z) < 0.14 * r.length + 30));
    if (!hit) faults.ends.push(`${tag}: the painted ${d.text} at ${d.x | 0},${d.z | 0} has no ident beside it`);
  }

  // Stands: every one, numbered as in the world, at its own place.
  nStands += lay.stands.length;
  const mainStands = m.stands.filter((s) => s.group === 'main');
  if (mainStands.length !== lay.stands.length) faults.stands.push(`${tag}: ${mainStands.length} of ${lay.stands.length}`);
  for (const s of lay.stands) {
    const c = mainStands.find((q) => q.n === s.number);
    if (!c || !near(c.x, s.x) || !near(c.z, s.z) || c.gate !== !!s.bridge || !sameRect(c, s.box) || c.label !== String(s.number)) faults.stands.push(`${tag}: stand ${s.number}`);
  }
  if (new Set(mainStands.map((s) => s.n)).size !== mainStands.length) faults.stands.push(`${tag}: a stand number twice`);

  // Taxiways and holding points.
  const texts = m.taxiLabels.map((l) => l.text);
  if (lay.taxiway && !texts.includes(lay.taxiway.id)) faults.taxi.push(`${tag}: no ${lay.taxiway.id}`);
  for (const c of lay.connectors) {
    const l = m.taxiLabels.find((q) => q.text === c.id);
    if (!l || !inside(c.rect.x0 < c.rect.x1 ? c.rect : { x0: c.rect.x1, x1: c.rect.x0, z0: c.rect.z0, z1: c.rect.z1 }, l.x, (c.rect.z0 + c.rect.z1) / 2)) faults.taxi.push(`${tag}: ${c.id}`);
    if (c.hold) {
      const z = lay.frame.z(c.hold.w);
      const h = m.holds.find((q) => q.id === c.id && near(q.z0, z) && near(q.z1, z));
      if (!h || !near(Math.abs(h.x1 - h.x0), Math.abs(c.rect.x1 - c.rect.x0))) faults.holds.push(`${tag}: ${c.id}'s hold`);
    }
  }
  for (const x of lay.crossings) {
    for (const h of x.holds) if (!m.holds.some((q) => near(q.x0, lay.frame.x(h.u)) && near(q.x1, lay.frame.x(h.u)))) faults.holds.push(`${tag}: the hold at ${x.name}`);
  }
  for (const p of lay.pavement) if (!m.pavement.some((q) => q.kind === p.kind && sameRect(q, p))) faults.taxi.push(`${tag}: a ${p.kind} is missing`);

  // Buildings.
  const B = (k) => m.buildings.filter((b) => b.kind === k);
  const term = m.buildings.find((b) => ['terminal', 'clubhouse', 'operations'].includes(b.kind));
  if (!!lay.terminal !== !!term || (term && !sameRect(term, lay.terminal.rect))) faults.buildings.push(`${tag}: terminal`);
  if (!!lay.tower !== !!B('tower')[0] || (lay.tower && !sameRect(B('tower')[0], lay.tower.rect))) faults.buildings.push(`${tag}: tower`);
  if (B('hangar').length !== lay.hangars.length || lay.hangars.some((h) => !B('hangar').some((b) => sameRect(b, h.rect)))) faults.buildings.push(`${tag}: hangars`);
  for (const [k, v] of [['fire', lay.fire], ['fuel', lay.fuel], ['carpark', lay.carPark]]) {
    if (!!v !== !!B(k)[0] || (v && !sameRect(B(k)[0], v.rect))) faults.buildings.push(`${tag}: ${k}`);
  }
  if (!!lay.windsock !== !!m.windsock || (lay.windsock && !(near(m.windsock.x, lay.windsock.x) && near(m.windsock.z, lay.windsock.z)))) faults.buildings.push(`${tag}: windsock`);

  // The field's own helipad.
  const fp = padsOf(T.MAP).find((p) => p.id === 'field');
  if (fp && inside({ x0: m.bounds.x0, x1: m.bounds.x1, z0: m.bounds.z0, z1: m.bounds.z1 }, fp.x, fp.z) !== m.helipads.some((p) => p.id === 'field')) faults.pad.push(`${tag}: the field pad`);
  if (fp && Math.hypot(fp.x - A.runway.cx, fp.z - A.runway.cz) < A.runway.length / 2 + 300 && !m.helipads.some((p) => p.id === 'field' && near(p.x, fp.x) && near(p.z, fp.z))) faults.pad.push(`${tag}: the field pad at ${fp.x},${fp.z} is not on the sheet`);

  // Elevation, names.
  if (m.elevFt !== Math.round(A.elev * 3.28084) || !near(m.elevM, A.elev)) faults.elev.push(`${tag}: ${m.elevFt} ft, the field is at ${A.elev} m`);
  const place = P.airports[0];
  if (m.code !== place.code || !/^X[A-Z]{3}$/.test(m.code) || m.name !== place.name || !m.name || !m.kindWord) faults.names.push(`${tag}: ${m.code} ${m.name}`);
  if ((lay.cls === 'strip') !== (m.kindWord === 'Airstrip') || (lay.military && m.kindWord !== 'Air base')) faults.names.push(`${tag}: a ${lay.cls} called "${m.kindWord}"`);

  // Frequencies: the radio's own, in band, the same on a second asking.
  // The tower's own name (atc-director.js field): "The Stacks" is Stacks, Port Kestrel is Kestrel.
  const radio = String(T.MAP.name).replace(/^(The|Task Force|Port) /, '').split(' ')[0];
  const zone = P.zones.find((z) => z.field === 'main');
  const ff = freqFaults(m, radio, zone && zone.freq);
  if (ff) faults.freqs.push(`${tag}: ${ff}`);
  const again = await SRC.chartFor(null, 'main', PL.collectPlaces(null));
  if (JSON.stringify(again.freqs) !== JSON.stringify(m.freqs) || JSON.stringify(again.runways) !== JSON.stringify(m.runways)) faults.stable.push(tag);

  // Everything is on the sheet.
  const all = [...m.runways, ...m.pavement, ...m.buildings, ...m.stands];
  if (all.some((r) => r.x0 < m.bounds.x0 || r.x1 > m.bounds.x1 || r.z0 < m.bounds.z0 || r.z1 > m.bounds.z1) || !(m.bounds.x1 - m.bounds.x0 > A.runway.length)) faults.bounds.push(tag);

  // The outlying strip, where the map has one that is not the airfield's own ground.
  const o = P.airports.find((a) => a.id === 'outpost');
  if (o) {
    const s = await SRC.chartFor(null, 'outpost', P);
    const own = Math.abs(o.x - A.runway.cx) < A.runway.length / 2 + 120 && Math.abs(o.z - A.runway.cz) < 260;
    if (own) {
      if (s.source !== 'layout' || s.code !== m.code) faults.strips.push(`${tag}: its "outpost" is the airfield, but the chart is not the airfield's`);
    } else {
      nStrips++;
      const r = s.runways[0];
      if (s.source !== 'strip' || s.runways.length !== 1 || !near(r.length, o.runways[0].length) || r.name !== '09/27' || r.surface !== 'grass' || s.code !== o.code || s.stands.length || !(s.elevFt >= 0)) faults.strips.push(`${tag}: ${s.code} ${r && r.length}`);
      const sf = freqFaults(s, String(o.name).split(' ')[0], (P.zones.find((z) => z.field === 'outpost') || {}).freq);
      if (sf) faults.strips.push(`${tag}: the strip's frequencies — ${sf}`);
    }
  }
}

const say = (list) => (list.length ? list.slice(0, 6).join('; ') : '');
ok(`every map (${MAPS.length}) has a chart with every runway the layout holds, at the layout's length and width`, !faults.runways.length, say(faults.runways) || `${nRunways} runways`);
ok('every runway has an ident at each end, 18 apart, the right way round, beside the number the game paints there', !faults.ends.length, say(faults.ends));
ok('every stand of every layout is on its chart: its number, its place, gate or remote', !faults.stands.length && nStands > 200, say(faults.stands) || `${nStands} stands`);
ok('the taxiway and every connector are named, and every piece of paving is drawn', !faults.taxi.length, say(faults.taxi));
ok('a holding point on every connector and each side of every runway crossing, where the layout puts it', !faults.holds.length, say(faults.holds));
ok('terminal, tower, hangars, fire station, fuel, car park and windsock are the layout\'s own rectangles', !faults.buildings.length, say(faults.buildings));
ok('the field\'s helipad is on the sheet', !faults.pad.length, say(faults.pad));
ok('field elevation is the field\'s, in feet', !faults.elev.length, say(faults.elev));
ok('the name and the code are the live map\'s; a strip is called an airstrip and a base an air base', !faults.names.length, say(faults.names));
ok('frequencies: tower, ground and approach are the radio\'s own and in band; the ATIS is atisFor()\'s, in 126-128 MHz, nobody else\'s', !faults.freqs.length, say(faults.freqs));
ok('asked twice, a chart is the same chart (frequencies and runways)', !faults.stable.length, say(faults.stable));
ok('everything drawn is inside the sheet', !faults.bounds.length, say(faults.bounds));
ok('the outlying strips: one grass runway at the strip\'s length, its own code and frequencies', !faults.strips.length && nStrips > 10, say(faults.strips) || `${nStrips} strips`);

/* ---- Kestrel, by the numbers other code is written against ---- */
{
  const m = kestrel.m;
  const r = m.runways.find((q) => q.name === '09/27');
  const r2 = m.runways.find((q) => q.name === '18/36');
  ok('Kestrel: 09/27 is 1,100 x 34 m with 09 at x = -550, and 18/36 is 900 m with 18 at its northern end, z = -520', !!r && !!r2 && r.length === 1100 && r.width === 34 && near(r.ends[0].x, -550) && r.ends[0].ident === '09' && near(r.ends[1].x, 550) && r2.length === 900 && near(r2.ends[0].z, -520) && r2.ends[0].ident === '18' && near(r2.ends[1].z, 380),
    r && r2 ? `${r.name} ${M.sizeWords(r)}; ${r2.name} ${M.sizeWords(r2)}` : 'missing');
  const s1 = m.stands.find((s) => s.n === 1);
  ok('Kestrel: eight stands, five gates; stand 1 at (-211, -143), the tower at (40, -206), connector A2 at x = 0, a hold 44 m from the centreline',
    m.stands.length === 8 && m.stands.filter((s) => s.gate).length === 5 && near(s1.x, -211) && near(s1.z, -143)
    && m.buildings.some((b) => b.kind === 'tower' && near((b.x0 + b.x1) / 2, 40) && near((b.z0 + b.z1) / 2, -206))
    && m.taxiLabels.some((l) => l.text === 'A2' && near(l.x, 0)) && m.holds.some((h) => h.id === 'A2' && near(h.z0, -44)),
    `${m.stands.length} stands, ${m.holds.length} holds`);
  ok('Kestrel: the words — "1,100 × 34 m", "090°", elevation 46 ft, XKST', M.sizeWords(r) === '1,100 × 34 m' && M.hdgWords(90) === '090°' && M.hdgWords(0) === '360°' && m.elevFt === 46 && m.code === 'XKST', `${M.sizeWords(r)} ${m.elevFt} ${m.code}`);
}

/* ------------------------------------------------------------------ */
/* 2. The World Map                                                    */
/* ------------------------------------------------------------------ */
{
  T.applyMap(PV.previewDef());
  AP.refreshRunways();
  let P = PL.collectPlaces(null);
  const dep = PV.departure();
  const bad = [];
  const charts = {};
  for (const a of PV.AIRPORTS) {
    const m = await SRC.chartFor(null, a.id, P);
    charts[a.id] = m;
    const home = a.id === dep.id;
    // The field's own runway (an international field you start from has a parallel one too: 09L/27R and 09R/27L).
    const r = m.runways.find((q) => near(q.cx, a.x) && near(q.cz, a.z));
    if (m.source !== (home ? 'layout' : 'field')) bad.push(`${a.code}: drawn from ${m.source}`);
    if (!r || !near(r.length, a.length) || !near(r.width, a.halfWidth * 2) || !/^09[LR]?\/27[LR]?$/.test(r.name) || !(r.ends[0].x < a.x)) bad.push(`${a.code}: runway ${r && r.name} ${r && r.length}`);
    if (r && r.surface !== (a.surface === 'grass' || a.surface === 'gravel' ? a.surface : 'asphalt')) bad.push(`${a.code}: surface ${r.surface}`);
    if (m.code !== a.code || m.name !== a.name || m.elevFt !== Math.round(a.elev * 3.28084)) bad.push(`${a.code}: ${m.code} ${m.name} ${m.elevFt} ft`);
    const zone = P.zones.find((z) => z.field === a.id);
    const ff = freqFaults(m, a.name.split(' ')[0], zone && zone.freq);
    if (ff) bad.push(`${a.code}: ${ff}`);
    if (!m.helipads.length) bad.push(`${a.code}: no helipad`);
    if (!home) {
      const plan = fieldPlan(a);
      const st = standsOf(a);
      if (m.stands.length !== st.length || st.some((s) => !m.stands.some((q) => q.n === s.n && near(q.x, a.x + s.x) && near(q.z, a.z + s.z) && q.gate === !!s.bridge))) bad.push(`${a.code}: stands ${m.stands.length}/${st.length}`);
      const cons = plan.paved.filter((p) => p.kind === 'connector').length;
      if (m.taxiLabels.filter((l) => /^A\d$/.test(l.text)).length !== cons || !m.taxiLabels.some((l) => l.text === 'A')) bad.push(`${a.code}: taxiway names`);
      // An international field: the parallel runway by its name, taxiway B and its links, the rapid exits, the cargo apron.
      const extra = (a.layout.runways || []).length;
      if (m.runways.length !== 1 + extra) bad.push(`${a.code}: ${m.runways.length} runways, the field has ${1 + extra}`);
      for (const q of a.layout.runways || []) {
        const pr = m.runways.find((x) => near(x.cx, a.x + q.cx) && near(x.cz, a.z + q.cz));
        if (!pr || pr.name !== q.ident || !near(pr.length, q.length) || r.name !== `09${a.layout.suffix[0]}/27${a.layout.suffix[1]}` || r.name === pr.name) bad.push(`${a.code}: the parallel runway ${pr && pr.name} beside ${r && r.name}`);
      }
      for (const pv of plan.paved.filter((x) => x.id && x.kind !== 'apron')) if (!m.taxiLabels.some((l) => l.text === pv.id)) bad.push(`${a.code}: ${pv.kind} ${pv.id} has no name on the chart`);
      if (m.polys.length !== (a.layout.rapidExits || []).length || (a.layout.rapidExits || []).some((e) => !m.taxiLabels.some((l) => l.text === e.id))) bad.push(`${a.code}: rapid exits`);
      if (plan.paved.some((x) => x.kind === 'apron' && x.id === 'cargo') && !m.pavement.some((x) => x.name === 'CARGO APRON')) bad.push(`${a.code}: the cargo apron`);
      if (m.pavement.length !== plan.paved.length) bad.push(`${a.code}: paving ${m.pavement.length}/${plan.paved.length}`);
      for (const k of ['terminal', 'tower', 'hangar']) {
        const want = plan.buildings.filter((b) => b.kind === k);
        const got = m.buildings.filter((b) => (k === 'terminal' ? ['terminal', 'clubhouse'].includes(b.kind) : b.kind === k));
        if (want.length !== got.length || want.some((b) => !got.some((g) => sameRect(g, { x0: b.x0 + a.x, x1: b.x1 + a.x, z0: b.z0 + a.z, z1: b.z1 + a.z })))) bad.push(`${a.code}: ${k}`);
      }
      if (!m.windsock || !near(m.windsock.x, a.x + plan.sock.x)) bad.push(`${a.code}: windsock`);
    }
    const all = [...m.runways, ...m.pavement, ...m.buildings, ...m.stands];
    if (all.some((q) => q.x0 < m.bounds.x0 || q.x1 > m.bounds.x1 || q.z0 < m.bounds.z0 || q.z1 > m.bounds.z1)) bad.push(`${a.code}: off the sheet`);
  }
  ok(`the World Map: all ${PV.AIRPORTS.length} fields have a chart — the one you start from out of the layout, the others out of what outstation.js builds there (runway, taxiway names, stands, buildings, windsock, pad, elevation, frequencies)`, !bad.length && PV.AIRPORTS.length >= 16, say(bad));
  ok('the World Map: a hub is charted with its delivery and departure frequencies, a strip without', charts[dep.id].freqs.length === 6 && charts.gull.freqs.length === 4 && charts.gull.kindWord === 'Airstrip' && charts[dep.id].kindWord === 'International airport', `${charts[dep.id].freqs.map((f) => f.id)} / ${charts.gull.freqs.map((f) => f.id)}`);

  // The same field charted both ways: start from Gull Cay, and its runway, code, elevation and frequencies do not change.
  const asField = charts.gull;
  T.applyMap(PV.setDeparture('gull'));
  AP.refreshRunways();
  P = PL.collectPlaces(null);
  const asHome = await SRC.chartFor(null, 'gull', P);
  const havenNow = await SRC.chartFor(null, dep.id, P);
  const lay = LAY.airportLayout();
  // An international field charted both ways names its runways the same.
  {
    const intl = PV.AIRPORTS.find((q) => q.id !== dep.id && (q.layout.runways || []).length);
    if (intl) {
      const names = (mm) => mm.runways.map((q) => q.name).sort().join(' ');
      const was = names(charts[intl.id]);
      T.applyMap(PV.setDeparture(intl.id));
      AP.refreshRunways();
      const home = await SRC.chartFor(null, intl.id, PL.collectPlaces(null));
      ok(`the World Map: ${intl.code} has the same runway names whether you start there (the layout) or fly in (the field's record)`, home.source === 'layout' && names(home) === was && /09L\/27R/.test(was) && /09R\/27L/.test(was), `${was} / ${names(home)}`);
      T.applyMap(PV.setDeparture('gull'));
      AP.refreshRunways();
    }
  }
  ok('the World Map: start from another field and its chart is drawn from the layout — the same runway, code, elevation and frequencies, now with every stand the layout has',
    asHome.source === 'layout' && havenNow.source === 'field' && asHome.runways[0].length === asField.runways[0].length && asHome.code === asField.code && asHome.elevFt === asField.elevFt
    && JSON.stringify(asHome.freqs) === JSON.stringify(asField.freqs) && asHome.stands.filter((s) => s.group === 'main').length === lay.stands.length && near(asHome.runways[0].cx, asField.runways[0].cx),
    `${asHome.source}/${havenNow.source}, ${asHome.stands.length} stands (layout ${lay.stands.length})`);
  T.applyMap(PV.setDeparture(dep.id));
  AP.refreshRunways();
  T.applyMap('kestrel');
  AP.refreshRunways();
}

/* ------------------------------------------------------------------ */
/* 3. The model on its own                                             */
/* ------------------------------------------------------------------ */
{
  // Parallel runways: L and R by the side they are on from the cockpit.
  const two = M.runwaysFromRects([{ x0: -1000, x1: 1000, z0: -20, z1: 20 }, { x0: -800, x1: 800, z0: -260, z1: -220 }]);
  const south = two.find((r) => r.cz === 0);
  const north = two.find((r) => r.cz === -240);
  ok('parallel runways: flying 090 the northern one is on the left — 09L/27R — and the southern is 09R/27L', north.name === '09L/27R' && south.name === '09R/27L', `${north.name} · ${south.name}`);
  const ns = M.runwaysFromRects([{ x0: -20, x1: 20, z0: -900, z1: 900 }, { x0: 380, x1: 420, z0: -900, z1: 900 }]);
  ok('...and flying 180 the eastern one is on the left: 18L/36R', ns.find((r) => r.cx === 400).name === '18L/36R' && ns.find((r) => r.cx === 0).name === '18R/36L', ns.map((r) => r.name).join(' · '));
  const three = M.runwaysFromRects([{ x0: -1000, x1: 1000, z0: -20, z1: 20 }, { x0: -1000, x1: 1000, z0: 280, z1: 320 }, { x0: -1000, x1: 1000, z0: -320, z1: -280 }]);
  ok('three abreast: L, C, R', three.map((r) => r.name).sort().join(' ') === '09C/27C 09L/27R 09R/27L', three.map((r) => r.name).join(' '));
  const named = M.runwaysFromRects([{ x0: -1000, x1: 1000, z0: -20, z1: 20, ident: '09R/27L' }, { x0: -800, x1: 800, z0: -260, z1: -220, ident: '09L/27R' }]);
  ok('a layout that names its runways is believed', named[0].name === '09R/27L' && named[0].ends[0].ident === '09R' && named[0].ends[0].x === -1000, named.map((r) => r.name).join(' '));
  const one = M.runwaysFromRects([{ x0: 0, x1: 30, z0: 0, z1: 600 }], [{ cx: 15, cz: 300, headingDeg: 360 }]);
  ok('a runway given as 36 is still 18/36, 18 at the north', one[0].name === '18/36' && one[0].ends[0].z === 0 && one[0].length === 600 && one[0].width === 30, one[0].name);

  // A layout that has grown: a parallel runway, taxiway B, links, a rapid exit, a cargo apron — charted as it stands.
  const lay = {
    elev: 40, side: -1, runway: { cx: 0, cz: 0, length: 3000, halfWidth: 30 },
    frame: { x: (u) => u, z: (w) => -w },
    runways: [{ x0: -1500, x1: 1500, z0: -30, z1: 30, ident: '09L/27R' }, { x0: -1200, x1: 1200, z0: 210, z1: 270, ident: '09R/27L', headingDeg: 90 }],
    runwayList: [{ id: 'main', cx: 0, cz: 0, length: 3000, halfWidth: 30, headingDeg: 90, idents: ['09L', '27R'] }, { id: 'p1', cx: 0, cz: 240, length: 2400, halfWidth: 30, headingDeg: 90, idents: ['09R', '27L'] }],
    taxiway: { id: 'A', rect: { x0: -1400, x1: 1400, z0: -192, z1: -148 }, w: 170, width: 44 },
    taxiways: [{ id: 'A', rect: { x0: -1400, x1: 1400, z0: -192, z1: -148 } }, { id: 'B', rect: { x0: -1200, x1: 1200, z0: 98, z1: 142 } }],
    connectors: [{ id: 'A1', u: -1300, rect: { x0: -1322, x1: -1278, z0: -148, z1: -30 }, hold: { u: -1300, w: 90 } }],
    links: [{ id: 'B1', u: -1300, rect: { x0: -1322, x1: -1278, z0: 30, z1: 98 }, hold: { u: -1300, w: -90 } }],
    holds: [{ x: -1300, z: 90, ax: 1, az: 0, half: 21, on: 'B1' }],
    rapidExits: [{ id: 'E1', poly: [[100, -30], [160, -30], [360, -148], [300, -148]] }],
    crossings: [],
    pavement: [{ kind: 'taxiway', x0: -1400, x1: 1400, z0: -192, z1: -148 }, { kind: 'taxiway', id: 'B', x0: -1200, x1: 1200, z0: 98, z1: 142 }, { kind: 'link', id: 'B1', x0: -1322, x1: -1278, z0: 30, z1: 98 }, { kind: 'apron', id: 'cargo', x0: -900, x1: -480, z0: -313, z1: -192 }],
    aprons: [{ id: 'cargo', name: 'Cargo apron', rect: { x0: -900, x1: -480, z0: -313, z1: -192 }, stands: [{ id: 'cargo-1', number: 1, size: 'heavy', x: -800, z: -260, headingDeg: 0, box: { x0: -843, x1: -757, z0: -301, z1: -225 } }] }],
    stands: [{ number: 1, size: 'heavy', bridge: true, x: 0, z: -260, headingDeg: 0, box: { x0: -43, x1: 43, z0: -301, z1: -225 } }],
    hangars: [], buildings: [{ kind: 'cargo', rect: { x0: -860, x1: -520, z0: -370, z1: -320 } }],
  };
  const m = M.chartFromLayout({ lay, airport: { elev: 40, headingDeg: 90, runway: lay.runway }, place: { id: 'main', code: 'XTST', name: 'Test International' } });
  const txt = m.taxiLabels.map((l) => l.text);
  ok('a layout that grows is charted without a change here: both parallels by their names, taxiway B, link B1 and its hold, rapid exit E1, the cargo apron\'s stand C1 and its shed',
    m.runways.map((r) => r.name).join(' ') === '09L/27R 09R/27L' && txt.includes('B') && txt.includes('B1') && txt.includes('E1') && m.polys.length === 1 && m.holds.length === 2
    && m.stands.some((s) => s.label === 'C1' && s.group === 'cargo') && m.stands.some((s) => s.label === '1' && s.group === 'main' && s.gate)
    && m.buildings.some((b) => b.label === 'CARGO') && m.pavement.some((p) => p.name === 'CARGO APRON') && m.bounds.z1 > 270,
    `${m.runways.map((r) => r.name).join(' ')} | ${txt.join(' ')} | holds ${m.holds.length} | ${m.stands.map((s) => s.label).join(' ')}`);

  // The ATIS: in band, on the game's 50 kHz step, never Island Centre's, the same every time, spread over the band.
  const seen = new Set();
  let badAtis = '';
  for (let i = 0; i < 4000; i++) {
    const f = M.atisFor(`map${i % 61}:field${i}`);
    if (!M.inBand(f, 126, 127.95) || f === '127.85' || f !== M.atisFor(`map${i % 61}:field${i}`) || !/^\d{3}\.\d{2}$/.test(f)) badAtis = f;
    seen.add(f);
  }
  ok('the ATIS frequency: 126.00-127.95 MHz on a 50 kHz step, never 127.85 (Island Centre), the same for the same field, spread over the band', !badAtis && seen.size >= 35, badAtis || `${seen.size} different`);
  ok('inBand refuses what is off the band or off the step', M.inBand('118.10', 118, 121.975) && !M.inBand('117.95', 118, 121.975) && !M.inBand('118.12', 118, 121.975) && !M.inBand('x', 118, 122));

  // The view.
  const km = kestrel.m;
  const v = M.fitView(km, 1000, 600, 40);
  const fits = (km.bounds.x1 - km.bounds.x0) * v.s <= 920.01 && (km.bounds.z1 - km.bounds.z0) * v.s <= 520.01 && (near((km.bounds.x1 - km.bounds.x0) * v.s, 920, 0.5) || near((km.bounds.z1 - km.bounds.z0) * v.s, 520, 0.5));
  ok('fitView: the whole sheet, as big as fits inside the padding, centred', fits && near(v.cx, (km.bounds.x0 + km.bounds.x1) / 2) && near(v.cz, (km.bounds.z0 + km.bounds.z1) / 2), `s ${v.s.toFixed(3)}`);
  const lim = M.zoomLimits(v.s);
  const z = M.zoomAbout(v, 2, 700, 200, 1000, 600, lim);
  const wx0 = v.cx + (700 - 500) / v.s;
  const wx1 = z.cx + (700 - 500) / z.s;
  const wz0 = v.cz + (200 - 300) / v.s;
  const wz1 = z.cz + (200 - 300) / z.s;
  ok('zoomAbout: the point under the cursor stays under it, and the zoom stops at its limits', near(z.s, v.s * 2, 1e-9) && near(wx0, wx1, 1e-6) && near(wz0, wz1, 1e-6) && M.zoomAbout(v, 1e6, 0, 0, 1000, 600, lim).s === lim.max && M.zoomAbout(v, 1e-6, 0, 0, 1000, 600, lim).s === lim.min && lim.max >= 6);
  const cl = M.clampView({ s: 1, cx: 1e9, cz: -1e9 }, km, lim);
  ok('clampView keeps the middle of the view on the sheet', cl.cx === km.bounds.x1 && cl.cz === km.bounds.z0);
  const sb = M.scaleBar(0.44, 170);
  ok('the scale bar is a round number of metres and of feet that fits', sb.m === 250 && sb.ft === 1000 && sb.px <= 170 && sb.ftPx <= 170 && near(sb.px, 110, 0.01), JSON.stringify(sb));
  ok('onSheet: the aircraft at the threshold is on Kestrel\'s sheet, one 10 km away is not', M.onSheet(km, -500, 0) && !M.onSheet(km, 10000, 0));
}

/* ------------------------------------------------------------------ */
/* 4. The door                                                         */
/* ------------------------------------------------------------------ */
{
  const index = read('src/features/index.js');
  const door = read('src/features/airport-chart.js');
  const panel = read('src/features/airport-chart/panel.js');
  // v81.8: the modules that left the first load come first in index.js, but their extensions keep the places
  // they had at boot (game/extensions.js FIRST_LOAD_ORDER), which were before every feature here.
  const LEFT_FIRST_LOAD = /^import '\.\.?\/(wildfire|explosions|scp-escape|multiplayer|mpplay\/shared|bump|events\/afo-combat|ui\/hud-boat|ui\/hud-drive)\.js';$/;
  const first = index.split('\n').find((l) => /^import /.test(l) && !LEFT_FIRST_LOAD.test(l));
  ok('features/index.js registers the door, first (an open chart answers the keys before any other feature)', /^import '\.\/airport-chart\.js';$/.test(first || ''), first);
  const statics = [...door.matchAll(/^import .* from '([^']+)';$/gm)].map((q) => q[1]);
  ok('the door imports nothing of the panel: only the extension registry and the icons, and fetches ./airport-chart/panel.js when asked', statics.join() === '../game/extensions.js,../ui/icons.js' && /import\('\.\/airport-chart\/panel\.js'\)/.test(door), statics.join());
  const gz = gzipSync(Buffer.from(door)).length;
  ok('the door is small: under 2,200 bytes gzipped', gz < 2200, `${gz} B gz`);
  ok('the door declares no key of its own (nothing for the touch table to cover) and compares no raw key code', !/actions\s*:/.test(door) && !/registerActions/.test(door + panel) && !/code\s*===\s*'/.test(door + panel));
  ok('the panel: Esc is the Pause action asked of the registry; every button is 44 px; nothing animates', /isKey\(sim, 'pause', code\)/.test(panel) && /\.ac-btn \{[^}]*min-width: 44px; min-height: 44px/.test(panel) && !/@keyframes|(?:animation|transition)(?:-[a-z]+)?:(?!\s*none)/.test(panel.slice(panel.indexOf('const CSS'), panel.indexOf('const esc'))));
  ok('the panel never pauses or resumes the flight', !/\.resume\(|\.pause\(|togglePause/.test(panel + door));
  ok('the live map gets a CHART action for airports, and the ATC card a CHART button', /addSelectionAction\(\{ id: 'chart', label: 'CHART'/.test(door) && /w\.kind === 'airport'/.test(door) && /\.ps-radio/.test(door) && /data-chart/.test(door));
  const sources = read('src/features/airport-chart/sources.js');
  ok('the chart reads the world\'s own data: airportLayout, AIRPORT, designatorFor, PADS, fieldPlan, standsOf, the radio\'s freqsFor', ['airportLayout()', 'AIRPORT', 'designatorFor', 'PADS', 'fieldPlan(', 'standsOf(', 'freqsFor('].every((n) => sources.includes(n)));
}

/* ------------------------------------------------------------------ */

let fails = 0;
for (const r of results) {
  if (!r.pass) fails++;
  console.log(`${r.pass ? 'PASS ' : 'FAIL '} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
}
console.log(`\n${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
