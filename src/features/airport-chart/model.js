/**
 * The airport chart's model: one plain object per field, the same shape
 * whatever the field was built from. PURE — no imports, no DOM, no THREE —
 * so tests/features/airport-chart.mjs can check every map's chart against
 * the layout the world itself is built from.
 *
 * Everything is in WORLD metres (x east, z south: north is -z, the top of the
 * sheet), so a "you are here" is the aircraft's own position and a stand on
 * the chart is at the stand's own coordinates.
 *
 *   {
 *     id, code, name, place, kindWord, source: 'layout' | 'field' | 'strip',
 *     elevM, elevFt, origin: { x, z }, bounds: { x0, x1, z0, z1 },
 *     runways:   [{ name: '09/27', x0, x1, z0, z1, cx, cz, length, width, hdg, surface,
 *                   ends: [{ ident: '09', hdg: 90, x, z, ox, oz }, { ident: '27', ... }] }],
 *     pavement:  [{ kind: 'taxiway' | 'connector' | 'apron' | 'lead' | 'drive' | 'turnpad' | 'carpark' | ..., x0, x1, z0, z1 }],
 *     polys:     [{ kind: 'exit', id, pts: [[x, z]...] }]   paving that is not a rectangle (a rapid exit)
 *     taxiLabels:[{ text: 'A' | 'A2', x, z, main, w?, h? }]   (w, h: the connector's own size)
 *     holds:     [{ id, x0, z0, x1, z1 }]               a line across the paving
 *     stands:    [{ n, label, group, x, z, gate, size, x0, x1, z0, z1, hdg }]   group: 'main' or an apron's id
 *     buildings: [{ kind, label, short, x0, x1, z0, z1, parts? }]
 *     tanks:     [{ x, z, r }],  helipads: [{ id, name, x, z, r }],  windsock: { x, z } | null,
 *     freqs:     [{ id, label, mhz }]
 *   }
 *
 * Three makers, one per kind of data the game has:
 *   chartFromLayout  the field the world is built round (world/airport-layout.js airportLayout())
 *   chartFromField   a World Map field you did not start from (worldmap/outstation.js fieldPlan, field-look.js standsOf)
 *   chartFromStrip   an outlying strip that is a runway and nothing else (a map's `outpost`)
 */

export const FT = 3.28084;

/** "09" for 90 degrees, "36" for 0 (world/airport.js designatorFor; the callers pass the game's own). */
export function designator(headingDeg) {
  const n = Math.round((((headingDeg % 360) + 360) % 360) / 10);
  return String(n === 0 ? 36 : n).padStart(2, '0');
}

function hash(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A field's ATIS frequency. The game has a tower, a ground, a delivery, an
 * approach and a departure for every field (game/atc-controller.js freqsFor),
 * which the chart shows as they are; it has no ATIS, so this is the one
 * frequency made here: 126.00 to 127.95 MHz in 50 kHz steps (the game's own
 * step and two decimals), from the field's id — never Island Centre's 127.85,
 * and never one of `taken` (the field's other frequencies: an approach can be
 * anywhere in the band), in which case it is the next step up that is free.
 * Every surface that shows an ATIS frequency must ask this function.
 */
export function atisFor(id, taken = []) {
  let k = hash(`atis:${id}`) % 40;
  const at = (n) => (126 + n * 0.05).toFixed(2);
  for (let i = 0; i < 40 && (at(k) === '127.85' || taken.includes(at(k))); i++) k = (k + 1) % 40;
  return at(k);
}

/** True when `mhz` is a number in [lo, hi] on a 50 kHz step. */
export function inBand(mhz, lo, hi) {
  const v = Number(mhz);
  return Number.isFinite(v) && v >= lo - 1e-6 && v <= hi + 1e-6 && Math.abs(v * 20 - Math.round(v * 20)) < 1e-6;
}

const rectOf = (r) => ({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), z0: Math.min(r.z0, r.z1), z1: Math.max(r.z0, r.z1) });
const mid = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
const shift = (r, dx, dz) => ({ ...r, x0: r.x0 + dx, x1: r.x1 + dx, z0: r.z0 + dz, z1: r.z1 + dz });

/**
 * Runways from their rectangles (airport-layout.js `runways`), however many
 * the layout holds. `known` are the runways the map names itself
 * ({ cx, cz, length, halfWidth, headingDeg }): a rectangle that is one of
 * them takes its heading; any other is read from its shape (a runway along X
 * is 09/27, along Z 18/36). Parallel runways get L / C / R, by which side
 * they are on from the cockpit.
 */
export function runwaysFromRects(rects, known = [], desig = designator, surface = 'asphalt') {
  const out = [];
  for (const raw of rects || []) {
    if (!raw || !Number.isFinite(raw.x0)) continue;
    const r = rectOf(raw);
    const c = mid(r);
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    const k = known.find((q) => q && Math.abs(q.cx - c.x) < 2 && Math.abs(q.cz - c.z) < 2);
    const said = k && Array.isArray(k.idents) && k.idents.length === 2 ? k.idents.join('/') : null;
    let hdg = k && Number.isFinite(k.headingDeg) ? k.headingDeg : Number.isFinite(raw.headingDeg) ? raw.headingDeg : alongX ? 90 : 180;
    hdg = ((hdg % 360) + 360) % 360;
    // The lower number first, the way a runway is named: 09/27, 18/36.
    if (hdg >= 180 && hdg !== 0) hdg -= 180;
    if (hdg === 0) hdg = 180;
    const length = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
    const width = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
    out.push({ ...r, cx: c.x, cz: c.z, length, width, hdg, surface: raw.surface || surface, given: raw.ident || raw.name || said || null });
  }
  // L / C / R for the ones that lie the same way.
  const groups = new Map();
  for (const r of out) {
    const key = Math.round(r.hdg / 10);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const list of groups.values()) {
    const h = (list[0].hdg * Math.PI) / 180;
    const dx = Math.sin(h);
    const dz = -Math.cos(h);
    // Left of the cockpit when flying `hdg`: (dz, -dx).
    list.sort((a, b) => (b.cx * dz - b.cz * dx) - (a.cx * dz - a.cz * dx));
    const tags = list.length === 2 ? ['L', 'R'] : list.length === 3 ? ['L', 'C', 'R'] : list.map(() => '');
    list.forEach((r, i) => {
      r.tagA = tags[i];
      r.tagB = tags[list.length - 1 - i];
    });
  }
  for (const r of out) {
    const h = (r.hdg * Math.PI) / 180;
    const dx = Math.sin(h);
    const dz = -Math.cos(h);
    const half = r.length / 2;
    let a = desig(r.hdg) + (r.tagA || '');
    let b = desig(r.hdg + 180) + (r.tagB || '');
    // A layout that names its runways itself ("09L/27R") is believed.
    const m = typeof r.given === 'string' ? r.given.match(/^(\d\d[LRC]?)\s*[-/]\s*(\d\d[LRC]?)$/) : null;
    if (m) {
      a = m[1];
      b = m[2];
    }
    // You land on 09 over the end you reach first flying 090: the western one.
    r.ends = [
      { ident: a, hdg: r.hdg, x: r.cx - dx * half, z: r.cz - dz * half, ox: -dx, oz: -dz },
      { ident: b, hdg: (r.hdg + 180) % 360, x: r.cx + dx * half, z: r.cz + dz * half, ox: dx, oz: dz },
    ];
    r.name = `${a}/${b}`;
    delete r.tagA;
    delete r.tagB;
    delete r.given;
  }
  return out;
}

const BUILDING_WORDS = {
  terminal: ['TERMINAL', 'TERM'], clubhouse: ['CLUBHOUSE', 'CLUB'], operations: ['OPERATIONS', 'OPS'],
  tower: ['TWR', 'TWR'], hangar: ['HANGAR', 'HGR'], fire: ['FIRE STN', 'FIRE'], fuel: ['FUEL', 'FUEL'], carpark: ['CAR PARK', 'P'],
};

/** A World Map field's extras (worldmap/personas.js): the ones that are not buildings are left off the sheet, some are given their chart word. */
const QUIET = new Set(['palms', 'blastwalls', 'boardwalk', 'cabanas', 'mast', 'beacon']);
const EXTRA_WORDS = { multistorey: 'CAR PARK', shelters: 'SHELTER', bladders: 'FUEL', watertower: 'WATER', rescue: 'RESCUE' };

const APRON_WORDS = { cargo: 'CARGO APRON', ga: 'GENERAL AVIATION' };

function building(kind, r, label = null, extra = {}) {
  const w = BUILDING_WORDS[kind] || [String(label || kind).toUpperCase(), String(label || kind).toUpperCase()];
  return { kind, label: label || w[0], short: extra.short || w[1], ...rectOf(r), ...(extra.parts ? { parts: extra.parts } : {}) };
}

function boundsOf(m) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const add = (r) => {
    x0 = Math.min(x0, r.x0);
    x1 = Math.max(x1, r.x1);
    z0 = Math.min(z0, r.z0);
    z1 = Math.max(z1, r.z1);
  };
  for (const r of m.runways) add(r);
  for (const r of m.pavement) add(r);
  for (const r of m.buildings) add(r);
  for (const q of m.polys) for (const p of q.pts) add({ x0: p[0], x1: p[0], z0: p[1], z1: p[1] });
  for (const s of m.stands) add(s);
  for (const t of m.tanks) add({ x0: t.x - t.r, x1: t.x + t.r, z0: t.z - t.r, z1: t.z + t.r });
  if (m.windsock) add({ x0: m.windsock.x - 6, x1: m.windsock.x + 6, z0: m.windsock.z - 6, z1: m.windsock.z + 6 });
  return { add, core: () => ({ x0, x1, z0, z1 }) };
}

/** The pads that belong on this sheet: within `reach` metres of what is drawn. */
function padsNear(pads, core, reach = 110) {
  const out = [];
  for (const p of pads || []) {
    const x = p.pos ? p.pos.x : p.x;
    const z = p.pos ? p.pos.z : p.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    // The field's own pad (maps.js `field`, the World Map's `field-<id>`) is on the sheet from further out.
    const far = /^field\b/.test(String(p.id || '')) ? 420 : reach;
    if (x < core.x0 - far || x > core.x1 + far || z < core.z0 - far || z > core.z1 + far) continue;
    out.push({ id: p.id, name: p.name || 'Helipad', x, z, r: p.r || 11 });
  }
  return out;
}

function finish(m, pads) {
  const b = boundsOf(m);
  m.helipads = padsNear(pads, b.core());
  for (const p of m.helipads) b.add({ x0: p.x - p.r - 6, x1: p.x + p.r + 6, z0: p.z - p.r - 6, z1: p.z + p.r + 6 });
  const core = b.core();
  const padM = Math.max(40, 0.05 * Math.max(core.x1 - core.x0, core.z1 - core.z0));
  m.bounds = { x0: core.x0 - padM, x1: core.x1 + padM, z0: core.z0 - padM, z1: core.z1 + padM };
  m.elevFt = Math.round(m.elevM * FT);
  return m;
}

function head(place, source) {
  const p = place || {};
  return {
    id: p.id || 'main', code: p.code || '', name: p.name || 'Airfield', place: p.place || '', kindWord: p.kindWord || 'Airfield', source,
    elevM: Number.isFinite(p.elev) ? p.elev : 0, elevFt: 0, origin: { x: 0, z: 0 }, bounds: null,
    runways: [], pavement: [], polys: [], taxiLabels: [], holds: [], stands: [], buildings: [], tanks: [], helipads: [], windsock: null,
    freqs: (p.freqs || []).map((f) => ({ ...f })),
  };
}

/** "A" along a taxiway: between each pair of the connectors that meet it, and at its middle when there are none. */
function taxiwayLabels(text, r, crossAt) {
  const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
  const c = mid(r);
  const lo = alongX ? r.x0 : r.z0;
  const hi = alongX ? r.x1 : r.z1;
  const stops = [...new Set(crossAt.filter((v) => v > lo + 1 && v < hi - 1).map((v) => Math.round(v)))].sort((a, b) => a - b);
  const at = [];
  for (let i = 0; i + 1 < stops.length; i++) at.push((stops[i] + stops[i + 1]) / 2);
  if (!at.length) at.push((lo + hi) / 2);
  return at.map((v) => ({ text, x: alongX ? v : c.x, z: alongX ? c.z : v, main: true }));
}

/**
 * The field the world is built round, from its layout.
 *   lay      airportLayout()
 *   airport  terrain.js AIRPORT ({ elev, headingDeg, runway, runway2, surface })
 *   place    { id, code, name, place, kindWord, elev, freqs }
 *   pads     pads.js PADS (or a map's own pad list)
 *   desig    airport.js designatorFor
 *   extras   a World Map field's own extra buildings (its record's `extras`, in the field's frame)
 */
export function chartFromLayout({ lay, airport, place, pads = [], desig = designator, extras = [] }) {
  const A = airport || {};
  const m = head({ ...place, elev: Number.isFinite(lay && lay.elev) ? lay.elev : A.elev }, 'layout');
  const R = (lay && lay.runway) || A.runway || { cx: 0, cz: 0, length: 1000, halfWidth: 15 };
  m.origin = { x: R.cx, z: R.cz };
  const known = [];
  if (A.runway) known.push({ ...A.runway, headingDeg: Number.isFinite(A.headingDeg) ? A.headingDeg : 90 });
  if (A.runway2) known.push({ ...A.runway2, headingDeg: Number.isFinite(A.runway2.headingDeg) ? A.runway2.headingDeg : 180 });
  // A layout that lists its runways by name (parallels: 09L/27R) is believed over the shapes.
  for (const q of (lay && lay.runwayList) || []) if (q && Array.isArray(q.idents)) known.unshift({ cx: q.cx, cz: q.cz, headingDeg: q.headingDeg, idents: q.idents });
  let rects = (lay && lay.runways) || [];
  // A layout with nothing on it (no level ground) still has its runway.
  if (!rects.length) rects = [{ x0: R.cx - R.length / 2, x1: R.cx + R.length / 2, z0: R.cz - R.halfWidth, z1: R.cz + R.halfWidth }];
  m.runways = runwaysFromRects(rects, known, desig, A.surface === 'grass' || A.surface === 'gravel' ? A.surface : 'asphalt');
  if (!lay) return finish(m, pads);

  m.pavement = (lay.pavement || []).map((p) => ({ kind: p.kind || 'paved', ...rectOf(p), ...(p.id ? { id: p.id } : {}) }));
  if (lay.carPark && lay.carPark.rect) m.pavement.push({ kind: 'carpark', ...rectOf(lay.carPark.rect) });

  const F = lay.frame;
  const fx = (u) => (F && typeof F.x === 'function' ? F.x(u) : R.cx + u);
  const fz = (w) => (F && typeof F.z === 'function' ? F.z(w) : R.cz + (lay.side || -1) * w);

  // Taxiways: the parallel one (and any more the layout holds), the connectors, anything else with a name.
  const named = new Set();
  const taxiways = [lay.taxiway, ...(Array.isArray(lay.taxiways) ? lay.taxiways : [])].filter((t) => t && t.rect);
  const connectors = (lay.connectors || []).filter((c) => c && c.rect);
  const seenTw = new Set();
  for (const t of taxiways) {
    const r = rectOf(t.rect);
    const key = `${t.id}|${Math.round(r.x0)}|${Math.round(r.z0)}`;
    if (seenTw.has(key)) continue;
    seenTw.add(key);
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    const cross = connectors.map((c) => (alongX ? (c.rect.x0 + c.rect.x1) / 2 : (c.rect.z0 + c.rect.z1) / 2));
    for (const l of taxiwayLabels(String(t.id || 'A'), r, cross)) m.taxiLabels.push(l);
    named.add(String(t.id || 'A'));
  }
  for (const c of connectors) {
    const r = rectOf(c.rect);
    const p = mid(r);
    if (c.id) {
      m.taxiLabels.push({ text: String(c.id), x: p.x, z: p.z, main: false, w: r.x1 - r.x0, h: r.z1 - r.z0 });
      named.add(String(c.id));
    }
    // The holding point: a line across the connector, `hold.w` metres from the runway centreline.
    if (c.hold && Number.isFinite(c.hold.w)) {
      const z = fz(c.hold.w);
      const alongZ = r.z1 - r.z0 >= r.x1 - r.x0;
      if (alongZ) m.holds.push({ id: c.id || '', x0: r.x0, z0: z, x1: r.x1, z1: z });
      else m.holds.push({ id: c.id || '', x0: fx(c.hold.u), z0: r.z0, x1: fx(c.hold.u), z1: r.z1 });
    }
  }
  for (const p of lay.pavement || []) {
    const text = p.id || p.name;
    if (!text || named.has(String(text)) || !/^[A-Z]{1,2}\d{0,2}$/.test(String(text))) continue;
    named.add(String(text));
    const c = mid(rectOf(p));
    m.taxiLabels.push({ text: String(text), x: c.x, z: c.z, main: p.kind === 'taxiway' });
  }
  // Where a taxiway crosses another runway: a hold on each side, across the taxiway.
  const tw = lay.taxiway;
  for (const x of lay.crossings || []) {
    for (const h of x.holds || []) {
      const half = ((tw && tw.width) || 20) / 2;
      const w = Number.isFinite(h.w) ? h.w : tw ? tw.w : 0;
      m.holds.push({ id: x.name || x.id || '', x0: fx(h.u), z0: fz(w - half), x1: fx(h.u), z1: fz(w + half) });
    }
  }

  // Links between taxiways (a hub with a parallel runway): named like the connectors, each with its hold.
  for (const c of lay.links || []) {
    if (!c || !c.rect) continue;
    const r = rectOf(c.rect);
    const p = mid(r);
    if (c.id && !named.has(String(c.id))) {
      m.taxiLabels.push({ text: String(c.id), x: p.x, z: p.z, main: false, w: r.x1 - r.x0, h: r.z1 - r.z0 });
      named.add(String(c.id));
    }
  }
  // Holds the layout gives as a point and a direction along the line ({ x, z, ax, az, half }).
  for (const h of lay.holds || []) {
    if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.half)) continue;
    const ax = Number.isFinite(h.ax) ? h.ax : 1;
    const az = Number.isFinite(h.az) ? h.az : 0;
    const seg = { id: h.on || '', x0: h.x - ax * h.half, z0: h.z - az * h.half, x1: h.x + ax * h.half, z1: h.z + az * h.half };
    const mx = (q) => [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2];
    if (m.holds.some((q) => Math.hypot(mx(q)[0] - h.x, mx(q)[1] - h.z) < 3)) continue;
    m.holds.push(seg);
  }
  // Rapid exits: slanted strips, so a polygon each.
  for (const e of lay.rapidExits || []) {
    if (!e || !Array.isArray(e.poly) || e.poly.length < 3) continue;
    const pts = e.poly.map((q) => [q[0], q[1]]);
    m.polys.push({ kind: 'exit', id: e.id || '', pts });
    if (e.id && !named.has(String(e.id))) {
      named.add(String(e.id));
      m.taxiLabels.push({ text: String(e.id), x: pts.reduce((a, q) => a + q[0], 0) / pts.length, z: pts.reduce((a, q) => a + q[1], 0) / pts.length, main: false });
    }
  }

  const stand = (s, group, label) => {
    const box = s.box ? rectOf(s.box) : { x0: s.x - 10, x1: s.x + 10, z0: s.z - 10, z1: s.z + 10 };
    m.stands.push({ n: s.number, label, group, x: s.x, z: s.z, gate: !!s.bridge, size: s.size || 'medium', hdg: s.headingDeg || 0, ...box });
  };
  for (const s of lay.stands || []) stand(s, 'main', String(s.number));
  // The other aprons (cargo, general aviation): their own stands, numbered from 1 with the apron's letter.
  for (const a of lay.aprons || []) {
    if (!a) continue;
    const id = String(a.id || 'apron');
    const letter = id.charAt(0).toUpperCase();
    for (const s of a.stands || []) stand(s, id, `${letter}${s.number}`);
    const pv = a.rect && m.pavement.find((p) => p.kind === 'apron' && Math.abs(p.x0 - Math.min(a.rect.x0, a.rect.x1)) < 1 && Math.abs(p.z0 - Math.min(a.rect.z0, a.rect.z1)) < 1);
    if (pv) pv.name = String(a.name || id).toUpperCase();
  }

  if (lay.terminal && lay.terminal.rect) {
    const nm = String(lay.terminal.name || 'terminal').toLowerCase();
    m.buildings.push(building(BUILDING_WORDS[nm] ? nm : 'terminal', lay.terminal.rect, BUILDING_WORDS[nm] ? null : nm.toUpperCase()));
  }
  if (lay.tower && lay.tower.rect) m.buildings.push(building('tower', lay.tower.rect));
  for (const h of lay.hangars || []) if (h && h.rect) m.buildings.push(building('hangar', h.rect, `HANGAR ${h.number || ''}`.trim(), { short: `H${h.number || ''}` }));
  if (lay.fire && lay.fire.rect) m.buildings.push(building('fire', lay.fire.rect));
  if (lay.fuel && lay.fuel.rect) m.buildings.push(building('fuel', lay.fuel.rect));
  if (lay.carPark && lay.carPark.rect) m.buildings.push(building('carpark', lay.carPark.rect));
  // Anything else the layout stands up (a cargo shed), by its kind.
  const KNOWN = new Set(['terminal', 'tower', 'hangar', 'fire', 'fuel', 'carpark']);
  for (const b of lay.buildings || []) {
    if (!b || !b.rect || KNOWN.has(b.kind)) continue;
    m.buildings.push(building('other', b.rect, String(b.kind || 'building').toUpperCase()));
  }
  for (const e of extras || []) {
    if (!e || !Number.isFinite(e.x0) || QUIET.has(e.kind)) continue;
    m.buildings.push(building('other', shift(e, R.cx, R.cz), EXTRA_WORDS[e.kind] != null ? EXTRA_WORDS[e.kind] : String(e.kind || '').toUpperCase()));
  }
  if (lay.windsock && Number.isFinite(lay.windsock.x)) m.windsock = { x: lay.windsock.x, z: lay.windsock.z };
  return finish(m, pads);
}

/**
 * A World Map field you did not start from. Its data is in the field's own
 * frame (x along the runway from its centre, z across it), so everything is
 * moved to the world by (a.x, a.z).
 *   a       the field (worldmap/preview-data.js): { x, z, length, halfWidth, elev, surface, layout, extras }
 *   plan    outstation.js fieldPlan(a): { paved, buildings, tanks, pump, fuel, carPark, sock }
 *   stands  field-look.js standsOf(a): [{ n, x, z, L, S, bridge, light }]
 */
export function chartFromField({ a, plan, stands = [], place, pads = [], desig = designator }) {
  const m = head({ ...place, elev: a.elev }, 'field');
  const dx = a.x;
  const dz = a.z;
  m.origin = { x: dx, z: dz };
  const hw = a.halfWidth || 15;
  const hdg = Number.isFinite(a.headingDeg) ? a.headingDeg : 90;
  const lay = a.layout || {};
  // An international field: its own runway takes its side's letter, and the parallel one is in the layout by name.
  const sfx = Array.isArray(lay.suffix) ? lay.suffix : ['', ''];
  const rects = [{ x0: dx - a.length / 2, x1: dx + a.length / 2, z0: dz - hw, z1: dz + hw, ...(sfx[0] ? { ident: `${desig(hdg)}${sfx[0]}/${desig(hdg + 180)}${sfx[1]}` } : {}) }];
  for (const q of lay.runways || []) {
    if (!q || !Number.isFinite(q.cx)) continue;
    rects.push({ x0: dx + q.cx - q.length / 2, x1: dx + q.cx + q.length / 2, z0: dz + q.cz - q.halfWidth, z1: dz + q.cz + q.halfWidth, ident: q.ident || q.name, headingDeg: hdg });
  }
  m.runways = runwaysFromRects(rects, [{ cx: dx, cz: dz, headingDeg: hdg }], desig, a.surface === 'grass' || a.surface === 'gravel' ? a.surface : 'asphalt');
  const P = plan || { paved: [], buildings: [], tanks: [] };
  m.pavement = (P.paved || []).map((p) => ({ kind: p.kind || 'paved', ...rectOf(shift(p, dx, dz)), ...(p.id ? { id: p.id } : {}) }));
  // The parallel taxiway is A; its connectors A1, A2 ... from the west, as at the field you start from. Any more (B, its links) carry their own names.
  const tws = m.pavement.filter((p) => p.kind === 'taxiway');
  const cons = m.pavement.filter((p) => p.kind === 'connector').sort((p, q) => p.x0 - q.x0);
  const links = m.pavement.filter((p) => p.kind === 'link' && p.id);
  let letter = 0;
  for (const t of tws) {
    const text = t.id ? String(t.id) : String.fromCharCode(65 + letter++);
    const cross = text === 'A' ? cons : links;
    for (const l of taxiwayLabels(text, t, cross.map((c) => (c.x0 + c.x1) / 2))) m.taxiLabels.push(l);
  }
  cons.forEach((c, i) => {
    const p = mid(c);
    m.taxiLabels.push({ text: `A${i + 1}`, x: p.x, z: p.z, main: false, w: c.x1 - c.x0, h: c.z1 - c.z0 });
  });
  for (const c of links) {
    const p = mid(c);
    m.taxiLabels.push({ text: String(c.id), x: p.x, z: p.z, main: false, w: c.x1 - c.x0, h: c.z1 - c.z0 });
  }
  for (const e of lay.rapidExits || []) {
    if (!e || !Array.isArray(e.poly) || e.poly.length < 3) continue;
    const pts = e.poly.map((q) => [q[0] + dx, q[1] + dz]);
    m.polys.push({ kind: 'exit', id: e.id || '', pts });
    if (e.id) m.taxiLabels.push({ text: String(e.id), x: pts.reduce((s2, q) => s2 + q[0], 0) / pts.length, z: pts.reduce((s2, q) => s2 + q[1], 0) / pts.length, main: false });
  }
  for (const p of m.pavement) if (p.kind === 'apron' && p.id) p.name = APRON_WORDS[p.id] || `${String(p.id).toUpperCase()} APRON`;
  for (const s of stands) {
    const hs = (s.S || 12) / 2;
    const hl = (s.L || 12) / 2;
    m.stands.push({ n: s.n, label: String(s.n), group: 'main', x: s.x + dx, z: s.z + dz, gate: !!s.bridge, size: s.light ? 'light' : s.heavy ? 'heavy' : 'medium', hdg: 0, x0: s.x + dx - hs, x1: s.x + dx + hs, z0: s.z + dz - hl, z1: s.z + dz + hl });
  }
  let nHangar = 0;
  for (const b of P.buildings || []) {
    const r = shift(b, dx, dz);
    if (b.kind === 'terminal') {
      const parts = Array.isArray(b.parts) ? b.parts.map((q) => rectOf(shift(q, dx, dz))) : null;
      const small = a.kind === 'ga';
      m.buildings.push(building(small ? 'clubhouse' : 'terminal', r, null, parts ? { parts } : {}));
    } else if (b.kind === 'tower') m.buildings.push(building('tower', r));
    else if (b.kind === 'hangar') {
      nHangar++;
      m.buildings.push(building('hangar', r, `HANGAR ${nHangar}`, { short: `H${nHangar}` }));
    } else if (b.kind === 'fire station') m.buildings.push(building('fire', r));
    else if (Number.isFinite(b.x0)) m.buildings.push(building('other', r, String(b.kind || '').replace(/ shed$/, '').toUpperCase()));
  }
  for (const t of P.tanks || []) m.tanks.push({ x: t.x + dx, z: t.z + dz, r: t.r || 5 });
  if (P.fuel) m.buildings.push(building('fuel', shift(P.fuel, dx, dz)));
  else if (P.pump) m.buildings.push(building('fuel', { x0: P.pump.x + dx - 4, x1: P.pump.x + dx + 4, z0: P.pump.z + dz - 3, z1: P.pump.z + dz + 3 }));
  if (P.carPark) m.buildings.push(building('carpark', shift(P.carPark, dx, dz)));
  for (const e of a.extras || []) {
    if (!e || !Number.isFinite(e.x0) || QUIET.has(e.kind)) continue;
    m.buildings.push(building('other', shift(e, dx, dz), EXTRA_WORDS[e.kind] != null ? EXTRA_WORDS[e.kind] : String(e.kind || '').toUpperCase()));
  }
  if (P.sock) m.windsock = { x: P.sock.x + dx, z: P.sock.z + dz };
  return finish(m, pads);
}

/** An outlying strip: a runway and nothing else. `place.runways[0]` is { cx, cz, length, width, hdg }. */
export function chartFromStrip({ place, pads = [], desig = designator }) {
  const m = head(place, 'strip');
  const r = (place.runways && place.runways[0]) || { cx: place.x || 0, cz: place.z || 0, length: 400, width: 30, hdg: 90 };
  m.origin = { x: r.cx, z: r.cz };
  const alongX = Math.abs(Math.sin(((r.hdg || 90) * Math.PI) / 180)) > 0.7;
  const hl = r.length / 2;
  const hw = r.width / 2;
  const rect = alongX ? { x0: r.cx - hl, x1: r.cx + hl, z0: r.cz - hw, z1: r.cz + hw } : { x0: r.cx - hw, x1: r.cx + hw, z0: r.cz - hl, z1: r.cz + hl };
  m.runways = runwaysFromRects([rect], [{ cx: r.cx, cz: r.cz, headingDeg: r.hdg || 90 }], desig, place.surface || 'grass');
  return finish(m, pads);
}

/* ------------------------------------------------------------------ */
/* The view                                                            */
/* ------------------------------------------------------------------ */

/** The view that shows the whole sheet in W x H CSS pixels, with `pad` clear all round (or per side). */
export function fitView(m, W, H, pad = 28) {
  const p = typeof pad === 'number' ? { l: pad, r: pad, t: pad, b: pad } : pad;
  const b = m.bounds;
  const w = Math.max(1, W - p.l - p.r);
  const h = Math.max(1, H - p.t - p.b);
  const s = Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0));
  // The middle of the sheet sits in the middle of the clear area.
  return { s, cx: (b.x0 + b.x1) / 2 - (p.l - p.r) / 2 / s, cz: (b.z0 + b.z1) / 2 - (p.t - p.b) / 2 / s };
}

/** Zoom limits for a sheet: a little further out than the whole of it, in to a stand filling the view. */
export function zoomLimits(fitS) {
  return { min: fitS * 0.7, max: Math.max(fitS * 3, 6) };
}

/** Keep the view's middle on the sheet. */
export function clampView(v, m, lim) {
  const b = m.bounds;
  return {
    s: Math.min(lim.max, Math.max(lim.min, v.s)),
    cx: Math.min(b.x1, Math.max(b.x0, v.cx)),
    cz: Math.min(b.z1, Math.max(b.z0, v.cz)),
  };
}

/** Zoom by `k` keeping the world point under screen (sx, sy) where it is. */
export function zoomAbout(v, k, sx, sy, W, H, lim) {
  const s = Math.min(lim.max, Math.max(lim.min, v.s * k));
  const wx = v.cx + (sx - W / 2) / v.s;
  const wz = v.cz + (sy - H / 2) / v.s;
  return { s, cx: wx - (sx - W / 2) / s, cz: wz - (sy - H / 2) / s };
}

/** A scale bar for `s` pixels a metre: the longest round length that fits in `maxPx`. */
export function scaleBar(s, maxPx = 150) {
  const steps = [5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  let m = steps[0];
  for (const v of steps) if (v * s <= maxPx) m = v;
  const ftSteps = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  let ft = ftSteps[0];
  for (const v of ftSteps) if ((v / FT) * s <= maxPx) ft = v;
  return { m, px: m * s, ft, ftPx: (ft / FT) * s };
}

const num = (n) => Math.round(n).toLocaleString('en-GB');

/** "1,100 × 34 m" */
export function sizeWords(r) {
  return `${num(r.length)} × ${num(r.width)} m`;
}
export function sizeWordsFt(r) {
  return `${num(r.length * FT)} × ${num(r.width * FT)} ft`;
}
/** "090°" */
export function hdgWords(h) {
  const v = Math.round(((h % 360) + 360) % 360);
  return `${String(v === 0 ? 360 : v).padStart(3, '0')}°`;
}
export function surfaceWords(s) {
  return s === 'grass' ? 'GRASS' : s === 'gravel' ? 'GRAVEL' : 'ASPHALT';
}
/** Is (x, z) on this sheet? (the "you are here") */
export function onSheet(m, x, z) {
  const b = m.bounds;
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
}
