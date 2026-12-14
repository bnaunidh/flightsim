/**
 * The real interiors of the 747 and the A380 (the owner, 2026-11-30: "GOOD,
 * actual INTERIORS" — real cabins, walkable): the PLAN, in numbers only, so
 * the node test reads it and the walker is checked without a browser.
 *
 * Everything is in the aeroplane's own frame (metres; -Z forward, +Y up, +X
 * right — the doors table's frame, aircraft/extra/airliners.js), and every
 * deck is laid out round the generic wide cabin's own numbers (the aisles and
 * seat blocks of passengers/cabin.js seatColumns, the rows of
 * passenger/cabin.js), because the decks ARE that cabin (./build.js builds on
 * PaxCabin): its shell, windows, bins, carpet, economy seats and people.
 *
 *   (A piece with `tree` is where a small tree stands while the holiday
 *   decorations are up: ./decor.js.)
 *
 *   A380    MAIN deck: the flight deck up six steps in the nose (it sits
 *           between the decks, as the real one does); door 1's lobby with the
 *           FRONT STAIR; FIRST (suites, a bar on the stair's back); BUSINESS
 *           (lie-flat pods); door 2's galley; ECONOMY 3-4-3 in three cabins
 *           with lavatories and a galley at doors 3 and 4; lavatories, the
 *           REAR STAIR and the rear galley.
 *           UPPER deck: the front stair's landing with a lounge, a lavatory,
 *           a galley and the crew rest door; BUSINESS pods; door U2's galley;
 *           PREMIUM economy 2-4-2; the rear stair's landing, lavatories and
 *           the rear galley.
 *   747     MAIN deck: FIRST in the nose (suites, a bar); door 1's galley;
 *           BUSINESS pods; lavatories and THE STAIR at door 2; ECONOMY 3-4-3
 *           in three cabins; lavatories and the rear galley.
 *           UPPER deck (the hump): the flight deck; the crew rest and a
 *           lavatory behind it; BUSINESS pods either side of one aisle; the
 *           galley, a lavatory and the stair's head at the back.
 *
 * WALKING is a point with a radius on a set of FLOORS (each deck, less the
 * stairwells; each stair a ramp; the flight deck) among SOLIDS (boxes with a
 * height range: seat blocks, suites, pods, galleys, lavatories, bulkheads,
 * the stairs' side walls and the rails round a stairwell). stepWalk() moves
 * it: never off a floor, never into a solid, up and down a stair by walking
 * along it. planFor(id).tour is a walk through all of it for the tests.
 */

/** The walker's radius (the aisles are 0.55 m), eye height and step. */
export const WALKER = Object.freeze({ r: 0.2, eye: 1.62, height: 1.75, maxStep: 0.08, climb: 0.75 });

/** The seats-across layout of passengers/cabin.js seatColumns, in numbers (tests/features/xmas-interiors.mjs holds the two to each other). */
export function columnsOf(cab) {
  const n = cab.abreast;
  const aisleW = cab.wide ? 0.55 : 0.5;
  const nAisles = cab.aisles === 1 ? 1 : 2;
  const seatW = Math.min(0.5, (cab.wallW * 2 - 0.3 - nAisles * aisleW) / n);
  let blocks;
  if (cab.aisles === 1) blocks = [Math.ceil(n / 2), Math.floor(n / 2)];
  else {
    const mid = Math.max(2, n - 2 * Math.ceil((n - 2) / 3));
    const side = (n - mid) / 2;
    blocks = [Math.floor(side), mid, Math.ceil(side)];
  }
  const width = n * seatW + (blocks.length - 1) * aisleW;
  let x = -width / 2 + seatW / 2;
  const seats = [];
  const aisles = [];
  const spans = [];
  blocks.forEach((b, bi) => {
    const x0 = x - seatW / 2;
    for (let k = 0; k < b; k++) {
      seats.push(x);
      x += seatW;
    }
    spans.push({ x0, x1: x - seatW / 2 });
    if (bi < blocks.length - 1) {
      aisles.push(x - seatW / 2 + aisleW / 2);
      x += aisleW;
    }
  });
  return { seats, aisles, blocks: spans, width, seatW, aisleW };
}

const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * One deck: the cabin's numbers (handed to PaxCabin as its `cab`), the rows
 * that are economy seats (the rest of the deck is furniture) and the solids
 * of those seat blocks.
 *   o: { id, y, zf, zr, halfW, wallW, ceil, windowY, wide, abreast, pitch, economy: [[z0, z1], ...], cls }
 */
function makeDeck(o) {
  const cab = {
    id: o.type, family: 'wide', deck: o.id,
    floorY: o.y, halfW: o.halfW, wallW: o.wallW, ceilingY: o.y + o.ceil,
    windowY: o.windowY, windowPitch: 0.53, z0: o.zf + 0.9,
    wide: !!o.wide, aisles: o.wide ? 2 : 1, abreast: o.abreast, pitch: o.pitch,
    front: { z: r3(o.zf - 0.7), y: o.windowY - 0.09, sill: o.y }, rear: { z: r3(o.zr - 0.2), y: o.windowY - 0.09, sill: o.y },
    exits: [], crew: o.crew || 4,
  };
  const cols = columnsOf(cab);
  const zf = o.zf;
  const zr = o.zr;
  const rows = Math.max(1, Math.floor((zr - 0.9 - (zf + 0.6)) / o.pitch));
  const rowZ = (r) => zf + 0.6 + o.pitch * (r + 0.5);
  const ok = [];
  for (let r = 0; r < rows; r++) {
    const z = rowZ(r);
    ok.push((o.economy || []).some(([a, b]) => z - 0.5 >= a && z + 0.45 <= b));
  }
  cab.rows = rows;
  cab.seats = Math.max(1, ok.filter(Boolean).length * o.abreast);
  const W = o.wallW;
  // The overhead bins (passenger/cabin.js: their underside and their face). Where they hang lower than your eyes — the
  // 747's hump — nobody walks in under them: the first build let you stand with your head inside one, looking out
  // through the roof (behind the hump's galley). The walkable width stops a walker's radius short of their faces.
  const binLow = o.ceil - (o.wide ? 0.78 : 0.7);
  const binIn = Math.max(0.4, W - (o.wide ? 0.72 : 0.62));
  const underBins = binLow < WALKER.eye + 0.12;
  return {
    id: o.id, y: o.y, ceil: o.y + o.ceil, W, zf, zr, cab, cols, rows, pitch: o.pitch, rowZ, ok,
    aisles: cols.aisles.length ? cols.aisles.slice() : [0],
    /** Where a walker's centre may be: a hand inside the wall's curve (and never under a bin that is lower than the eye). */
    walkW: r3(underBins ? Math.min(W - 0.3, binIn - WALKER.r) : W - 0.3),
    /** Furniture against the wall stops here. */
    sideX: r3(W - 0.08),
    cls: o.cls || 'economy',
    seatRows: ok.filter(Boolean).length,
  };
}

/** The runs of economy rows on a deck: [{ r0, r1, z0, z1 }]. */
export function seatRuns(deck) {
  const out = [];
  let cur = null;
  for (let r = 0; r < deck.rows; r++) {
    if (!deck.ok[r]) {
      cur = null;
      continue;
    }
    const z = deck.rowZ(r);
    if (cur) {
      cur.r1 = r;
      cur.z1 = z + 0.42;
    } else {
      cur = { r0: r, r1: r, z0: z - 0.3, z1: z + 0.42 };
      out.push(cur);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The builder                                                         */
/* ------------------------------------------------------------------ */

class Plan {
  constructor(id, name) {
    this.id = id;
    this.name = name;
    this.decks = {};
    this.pieces = [];
    this.solids = [];
    this.floors = [];
    this.stairs = [];
    this.doors = [];
    this.cockpit = null;
    this.classes = { first: 0, business: 0, premium: 0, economy: 0 };
    this.zones = [];
    this.counts = { galleys: 0, lavs: 0, bulkheads: 0, bars: 0 };
  }

  solid(x0, x1, z0, z1, y0, y1, tag) {
    this.solids.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1, tag });
  }

  deck(o) {
    const d = makeDeck({ ...o, type: this.id });
    this.decks[d.id] = d;
    d.holes = [];
    // The seat blocks of every run of rows.
    for (const run of seatRuns(d)) {
      for (const b of d.cols.blocks) this.solid(b.x0, b.x1, run.z0, run.z1, d.y, d.y + 1.3, 'seats');
    }
    this.classes[d.cls] += d.seatRows * d.cab.abreast;
    for (const [a, b] of o.economy || []) this.zones.push({ deck: d.id, kind: d.cls, z0: a, z1: b });
    return d;
  }

  /** A piece of furniture with a box footprint: drawn by build.js from `kind`, solid from the floor to `h`. */
  piece(kind, deck, x0, x1, z0, z1, extra = {}) {
    const d = this.decks[deck];
    const p = { kind, deck, x0: r3(Math.min(x0, x1)), x1: r3(Math.max(x0, x1)), z0: r3(Math.min(z0, z1)), z1: r3(Math.max(z0, z1)), ...extra };
    this.pieces.push(p);
    const h = { suite: 1.4, pod: 1.2, bar: 1.15, sofa: 0.9, table: 0.8 }[kind] || d.ceil - d.y;
    this.solid(p.x0, p.x1, p.z0, p.z1, d.y, d.y + h, kind);
    if (kind === 'suite') this.classes.first++;
    else if (kind === 'pod') this.classes.business++;
    else if (kind === 'galley') this.counts.galleys++;
    else if (kind === 'lav') this.counts.lavs++;
    else if (kind === 'bar') this.counts.bars++;
    return p;
  }

  /** The same piece either side of the centreline. */
  both(kind, deck, x0, x1, z0, z1, extra = {}) {
    const flip = { 'x+': 'x-', 'x-': 'x+' };
    this.piece(kind, deck, x0, x1, z0, z1, extra);
    const ex = { ...extra };
    for (const k of ['face', 'door']) if (ex[k] && flip[ex[k]]) ex[k] = flip[ex[k]];
    if (ex.open) ex.open = -ex.open;
    this.piece(kind, deck, -x1, -x0, z0, z1, ex);
  }

  /** A wall across the deck at `z` with a way through at each of `gaps` ([[x0, x1], ...]); a curtain tied back in each. */
  bulkhead(deck, z, gaps, extra = {}) {
    const d = this.decks[deck];
    const g = (gaps || []).map((q) => [Math.min(q[0], q[1]), Math.max(q[0], q[1])]).sort((a, b) => a[0] - b[0]);
    this.pieces.push({ kind: 'bulkhead', deck, z: r3(z), gaps: g, x0: -d.W, x1: d.W, z0: r3(z - 0.04), z1: r3(z + 0.04), ...extra });
    this.counts.bulkheads++;
    let x = -d.W;
    for (const [a, b] of g) {
      if (a > x) this.solid(x, a, z - 0.04, z + 0.04, d.y, d.ceil, 'bulkhead');
      x = b;
    }
    if (x < d.W) this.solid(x, d.W, z - 0.04, z + 0.04, d.y, d.ceil, 'bulkhead');
  }

  /** The gaps at a deck's aisles. */
  aisleGaps(deck, half = 0.3) {
    return this.decks[deck].aisles.map((a) => [a - half, a + half]);
  }

  /** A zone of a class, for the tests and the map of the cabin. */
  zone(deck, kind, z0, z1) {
    this.zones.push({ deck, kind, z0, z1 });
  }

  /**
   * A straight stair on the centreline between two decks, enclosed by side
   * walls from the lower floor to a rail's height above the upper one.
   * `zLow` its foot (on `lower`), `zHigh` its head (on `upper`).
   */
  stair(id, lower, upper, zLow, zHigh, E) {
    const L = this.decks[lower];
    const U = this.decks[upper];
    const z0 = Math.min(zLow, zHigh);
    const z1 = Math.max(zLow, zHigh);
    const tread = r3(E - 0.08);
    const rise = U.y - L.y;
    const st = { id, lower, upper, cx: 0, E: r3(E), tread, zLow, zHigh, z0, z1, yLow: L.y, yHigh: U.y, rise, steps: Math.round(rise / 0.19), rail: 1.05 };
    this.stairs.push(st);
    const hole = { x0: -E, x1: E, z0, z1 };
    L.holes.push(hole);
    U.holes.push(hole);
    this.floors.push({ id: `stair:${id}`, ramp: true, x0: -tread, x1: tread, z0, z1, zA: zLow, yA: L.y, zB: zHigh, yB: U.y });
    // The side walls, from the lower floor to the rail on the upper deck.
    for (const s of [-1, 1]) this.solid(s * tread, s * E, z0, z1, L.y, U.y + st.rail, 'stair-wall');
    // Under the head of the stair, on the lower deck: its back wall (a walker at the top is above it).
    this.solid(-E, E, zHigh - 0.04, zHigh + 0.04, L.y, U.y - 0.35, 'stair-back');
    // Over the foot of the stair, on the upper deck: the rail across the well.
    this.solid(-E, E, zLow - 0.04, zLow + 0.04, U.y, U.y + st.rail, 'stair-rail');
    return st;
  }

  /** The decks' own floors (less their stairwells) and end walls, once every stair is in. */
  finish() {
    for (const d of Object.values(this.decks)) {
      this.floors.push({ id: `deck:${d.id}`, deck: d.id, x0: -d.walkW, x1: d.walkW, z0: d.zf, z1: d.zr, y: d.y, holes: d.holes.slice() });
      // The rear wall; the front one is a bulkhead of its own (it may have a door to the flight deck).
      this.solid(-d.W, d.W, d.zr - 0.02, d.zr + 0.3, d.y, d.ceil, 'rear-wall');
    }
    this.clip = {
      x: Math.max(...Object.values(this.decks).map((d) => d.W)) - 0.01,
      y0: Math.min(...Object.values(this.decks).map((d) => d.y)) - 0.25,
      y1: Math.max(...Object.values(this.decks).map((d) => d.ceil), this.cockpit ? this.cockpit.ceil : -1e9) + 0.02,
      zf: Math.min(...Object.values(this.decks).map((d) => d.zf), this.cockpit ? this.cockpit.z0 : 1e9) + 0.02,
      zr: Math.max(...Object.values(this.decks).map((d) => d.zr)) - 0.02,
    };
    return this;
  }
}

/** The flight deck: a floor, two pilots' seats and the pedestal between them, the panel across the front. */
function cockpit(P, o) {
  const c = { y: o.y, ceil: o.y + 2.0, x0: -o.hw, x1: o.hw, z0: o.z0, z1: o.z1, hw: o.hw, doorHalf: o.doorHalf, seatZ: o.seatZ, seatX: o.seatX, deck: o.deck || null, stepsTo: o.stepsTo || null };
  P.cockpit = c;
  P.floors.push({ id: 'cockpit', x0: -o.hw + 0.25, x1: o.hw - 0.25, z0: o.z0, z1: o.z1, y: o.y });
  // The panel and the glareshield, the two seats, the pedestal.
  P.solid(-o.hw, o.hw, o.z0 - 0.3, o.z0 + 0.45, o.y, c.ceil, 'panel');
  for (const s of [-1, 1]) P.solid(s * (o.seatX - 0.3), s * (o.seatX + 0.3), o.seatZ - 0.45, o.seatZ + 0.4, o.y, o.y + 1.3, 'pilot-seat');
  P.solid(-0.2, 0.2, o.z0 + 0.45, o.seatZ + 0.35, o.y, o.y + 0.8, 'pedestal');
  // Its back wall either side of the door.
  P.solid(-o.hw - 0.3, -o.doorHalf, o.z1 - 0.05, o.z1 + 0.05, o.y - 2, c.ceil, 'cockpit-wall');
  P.solid(o.doorHalf, o.hw + 0.3, o.z1 - 0.05, o.z1 + 0.05, o.y - 2, c.ceil, 'cockpit-wall');
  return c;
}

/* ------------------------------------------------------------------ */
/* The A380                                                            */
/* ------------------------------------------------------------------ */

function planA380(doors) {
  const P = new Plan('a380', 'Airbus A380');
  const yM = -1.65;
  const yU = 1.55;
  const M = P.deck({
    id: 'main', y: yM, zf: -27.0, zr: 22.4, halfW: 3.55, wallW: 3.3015, ceil: 2.55, windowY: -0.59, wide: true, abreast: 10, pitch: 0.81,
    economy: [[-10.6, -0.3], [1.7, 9.3], [11.1, 16.0]], cls: 'economy', crew: 10,
  });
  const U = P.deck({
    id: 'upper', y: yU, zf: -26.8, zr: 22.4, halfW: 3.0, wallW: 2.79, ceil: 2.55, windowY: 2.61, wide: true, abreast: 8, pitch: 0.97,
    economy: [[-1.8, 14.9]], cls: 'premium', crew: 8,
  });
  const a = M.aisles[1];
  const E = r3(a - 0.34);
  const sx = [r3(a + 0.325), M.sideX];
  const ux = [r3(a + 0.325), U.sideX];
  const cx = r3(a - 0.3);

  // The flight deck, between the decks: six steps up from door 1's lobby.
  cockpit(P, { y: -0.2, z0: -31.3, z1: -28.9, hw: 1.5, doorHalf: 0.5, seatZ: -30.7, seatX: 0.6, stepsTo: 'main' });
  P.floors.push({ id: 'stair:cockpit', ramp: true, x0: -0.45, x1: 0.45, z0: -28.9, z1: -27.0, zA: -27.0, yA: yM, zB: -28.9, yB: -0.2 });
  P.stairs.push({ id: 'cockpit', lower: 'main', upper: 'cockpit', cx: 0, E: 0.53, tread: 0.45, zLow: -27.0, zHigh: -28.9, z0: -28.9, z1: -27.0, yLow: yM, yHigh: -0.2, rise: 1.45, steps: 7, rail: 0, corridor: true });
  for (const s of [-1, 1]) P.solid(s * 0.45, s * 0.53, -28.9, -27.0, yM, 2.0, 'cockpit-steps-wall');

  /* ---- main deck ---- */
  // The front wall, with the way up to the flight deck.
  P.bulkhead('main', -27.0, [[-0.45, 0.45]], { front: true, door: 'FLIGHT DECK' });
  // Door 1's lobby: a lavatory and a galley ahead of the doors, the front stair in the middle.
  P.piece('lav', 'main', -sx[1], -sx[0], -26.95, -25.6, { door: 'z+' });
  P.piece('galley', 'main', sx[0], sx[1], -26.95, -25.6, { face: 'z+' });
  // (Its foot sweeps: the lowest three treads widen between two curving wing walls. How it looks only — furniture.js
  // stair(): the ramp and the walls' solids below are the straight stair's.)
  P.stair('front', 'main', 'upper', -25.6, -21.2, E).sweep = { n: 3, out: 0.12 };
  // First: three suites down each wall, the bar on the stair's back, a pair of suites in the middle.
  P.zone('main', 'first', -24.3, -17.6);
  for (const z of [-23.2, -21.0, -18.8]) P.both('suite', 'main', sx[0], sx[1], z - 1.0, z + 1.0, { open: -1 });
  P.piece('bar', 'main', -0.9, 0.9, -21.15, -20.35, { face: 'z+', tree: 0.5 });
  P.piece('suite', 'main', -cx, -0.01, -19.8, -17.8, { open: -1 });
  P.piece('suite', 'main', 0.01, cx, -19.8, -17.8, { open: 1 });
  P.bulkhead('main', -17.4, P.aisleGaps('main'));
  // Business: lie-flat pods, 1-2-1.
  P.zone('main', 'business', -17.2, -13.1);
  for (const z of [-16.4, -15.1, -13.8]) {
    P.both('pod', 'main', sx[0], sx[1], z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'main', -cx, -0.01, z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'main', 0.01, cx, z - 0.6, z + 0.6, { open: 1 });
  }
  // Door 2: the galley between the aisles.
  P.piece('galley', 'main', -cx, cx, -12.7, -11.2, { face: 'both' });
  P.bulkhead('main', -10.8, P.aisleGaps('main'));
  // Door 3: lavatories between the aisles. Door 4: a galley.
  P.piece('lav', 'main', -cx, -0.01, -0.1, 1.5, { door: 'x-' });
  P.piece('lav', 'main', 0.01, cx, -0.1, 1.5, { door: 'x+' });
  P.piece('galley', 'main', -cx, cx, 9.5, 10.9, { face: 'both' });
  // The back: lavatories by the walls, the rear stair in the middle, the galley across the rear wall.
  P.both('lav', 'main', sx[0], sx[1], 16.2, 17.9, { door: 'x-' });
  P.stair('rear', 'main', 'upper', 21.0, 16.4, E);
  P.both('galley', 'main', 1.15, 3.1, 21.8, 22.4, { face: 'z-' });

  /* ---- upper deck ---- */
  P.bulkhead('upper', -26.8, [], { front: true, door: 'CREW REST', solidDoor: true });
  P.piece('lav', 'upper', -ux[1], -ux[0], -26.75, -25.3, { door: 'z+' });
  P.piece('galley', 'upper', ux[0], ux[1], -26.75, -25.3, { face: 'z+' });
  // The lounge at the head of the front stair: a sofa along each wall.
  P.zone('upper', 'lounge', -25.2, -21.4);
  P.both('sofa', 'upper', 1.95, ux[1], -24.9, -21.6, { face: 'x-' });
  P.piece('table', 'upper', 0.25, 0.85, -26.72, -26.12, { tree: 0.9 });
  P.bulkhead('upper', -20.0, P.aisleGaps('upper'));
  P.zone('upper', 'business', -19.9, -5.5);
  for (let k = 0; k < 11; k++) {
    const z = -19.2 + 1.3 * k;
    P.both('pod', 'upper', ux[0], ux[1], z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'upper', -cx, -0.01, z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'upper', 0.01, cx, z - 0.6, z + 0.6, { open: 1 });
  }
  P.bulkhead('upper', -5.3, P.aisleGaps('upper'));
  P.piece('galley', 'upper', -cx, cx, -4.7, -3.3, { face: 'both' });
  P.bulkhead('upper', -2.0, P.aisleGaps('upper'));
  // The back: lavatories beside the stairwell, the galley across the rear wall.
  P.both('lav', 'upper', ux[0] + 0.1, ux[1], 18.8, 20.4, { door: 'z-' });
  P.piece('galley', 'upper', -2.4, 2.4, 21.9, 22.4, { face: 'z-' });

  P.doors = doors.map((d) => ({ ...d }));
  P.finish();
  const A = a;
  P.spots = {
    cockpit: { x: 0, z: -29.5, y: -0.2 },
    seatDeck: 'main',
    main: { x: A, z: -15, y: yM },
    upper: { x: A, z: -10, y: yU },
  };
  // The flight deck, down its steps, the lobby, up the front stair, the upper deck to the back, down the rear stair, the main deck forward again.
  P.tour = [
    { x: 0, z: -29.5, at: 'cockpit' }, { x: 0, z: -28.8 }, { x: 0, z: -26.7, at: 'main' }, { x: 0, z: -25.9 }, { x: 0, z: -25.5 },
    { x: 0, z: -20.8, at: 'upper' }, { x: A, z: -20.6 }, { x: A, z: -3 }, { x: A, z: 15.7 }, { x: 0, z: 15.8 }, { x: 0, z: 16.5 },
    { x: 0, z: 21.3, at: 'main' }, { x: A, z: 21.4 }, { x: A, z: 16 }, { x: A, z: -12 }, { x: A, z: -26.3 }, { x: 0, z: -26.6, at: 'main' },
    { x: 0, z: -28.8 }, { x: 0, z: -29.5, at: 'cockpit' },
  ];
  return P;
}

/* ------------------------------------------------------------------ */
/* The 747                                                             */
/* ------------------------------------------------------------------ */

function plan747(doors) {
  const P = new Plan('b747', 'Boeing 747');
  const yM = -0.5;
  const yU = 2.6;
  const M = P.deck({
    id: 'main', y: yM, zf: -27.5, zr: 23.0, halfW: 3.218, wallW: 2.99274, ceil: 2.55, windowY: 0.555, wide: true, abreast: 10, pitch: 0.81,
    economy: [[-8.5, -1.8], [0.0, 9.5], [11.3, 20.2]], cls: 'economy', crew: 9,
  });
  const U = P.deck({
    id: 'upper', y: yU, zf: -25.9, zr: -9.6, halfW: 2.15, wallW: 2.0, ceil: 2.05, windowY: 3.49, wide: false, abreast: 4, pitch: 1.3,
    economy: [], cls: 'business', crew: 3,
  });
  const a = M.aisles[1];
  const E = r3(a - 0.34);
  const sx = [r3(a + 0.325), M.sideX];
  const cx = r3(a - 0.3);
  const ux = [0.42, U.sideX];

  // The flight deck: on the upper deck, ahead of it.
  cockpit(P, { y: yU, z0: -28.5, z1: -25.9, hw: 1.3, doorHalf: 0.4, seatZ: -27.3, seatX: 0.55, deck: 'upper' });

  /* ---- main deck ---- */
  P.bulkhead('main', -27.5, [], { front: true });
  // First, in the nose: two suites down each wall, the bar across the front, a table in the middle.
  P.zone('main', 'first', -27.5, -22.95);
  for (const z of [-26.3, -24.1]) P.both('suite', 'main', sx[0], sx[1], z - 1.0, z + 1.0, { open: -1 });
  P.piece('bar', 'main', -0.8, 0.8, -27.45, -26.7, { face: 'z+' });
  P.piece('table', 'main', -0.3, 0.3, -25.2, -24.6, { tree: 0.95 });
  // Door 1: the galley between the aisles.
  P.piece('galley', 'main', -cx, cx, -22.85, -21.75, { face: 'both' });
  P.bulkhead('main', -21.6, P.aisleGaps('main'));
  // Business: lie-flat pods, 1-2-1.
  P.zone('main', 'business', -21.5, -14.9);
  for (const z of [-20.8, -19.5, -18.2, -16.9, -15.6]) {
    P.both('pod', 'main', sx[0], sx[1], z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'main', -cx, -0.01, z - 0.6, z + 0.6, { open: -1 });
    P.piece('pod', 'main', 0.01, cx, z - 0.6, z + 0.6, { open: 1 });
  }
  // Door 2: lavatories by the walls, the stair up to the hump in the middle.
  P.both('lav', 'main', sx[0], sx[1], -14.6, -12.9, { door: 'x-' });
  P.stair('main', 'main', 'upper', -10.0, -14.4, E);
  P.bulkhead('main', -8.7, P.aisleGaps('main'));
  // Door 3: lavatories between the aisles. Door 4: a galley.
  P.piece('lav', 'main', -cx, -0.01, -1.6, -0.2, { door: 'x-' });
  P.piece('lav', 'main', 0.01, cx, -1.6, -0.2, { door: 'x+' });
  P.piece('galley', 'main', -cx, cx, 9.7, 11.1, { face: 'both' });
  // The back: lavatories between the aisles, the galley across the rear wall.
  P.piece('lav', 'main', -cx, -0.01, 20.4, 21.3, { door: 'x-' });
  P.piece('lav', 'main', 0.01, cx, 20.4, 21.3, { door: 'x+' });
  P.piece('galley', 'main', -2.0, 2.0, 22.45, 23.0, { face: 'z-' });

  /* ---- upper deck: the hump ---- */
  P.bulkhead('upper', -25.9, [[-0.4, 0.4]], { front: true, door: 'FLIGHT DECK' });
  P.piece('lav', 'upper', -ux[1], -0.5, -25.85, -24.9, { door: 'x+', label: 'CREW REST' });
  P.piece('lav', 'upper', 0.5, ux[1], -25.85, -24.9, { door: 'x-' });
  P.zone('upper', 'business', -24.8, -17.0);
  for (let k = 0; k < 6; k++) {
    const z = -24.1 + 1.3 * k;
    P.both('pod', 'upper', ux[0], ux[1], z - 0.6, z + 0.6, { open: -1 });
  }
  // Behind door U1: the galley and a lavatory beside the stair's head.
  P.piece('galley', 'upper', -ux[1], -(E + 0.08), -14.3, -11.2, { face: 'x+' });
  P.piece('lav', 'upper', E + 0.08, ux[1], -14.3, -12.6, { door: 'z-' });

  P.doors = doors.map((d) => ({ ...d }));
  P.finish();
  P.spots = {
    cockpit: { x: 0, z: -26.5, y: yU },
    seatDeck: 'main',
    main: { x: a, z: -18, y: yM },
    upper: { x: 0, z: -20, y: yU },
  };
  // The flight deck, the hump's aisle, down the stair, the main deck forward to the nose and back, up the stair again.
  P.tour = [
    { x: 0, z: -26.5, at: 'cockpit' }, { x: 0, z: -25.4, at: 'upper' }, { x: 0, z: -14.6 }, { x: 0, z: -14.2 },
    { x: 0, z: -9.6, at: 'main' }, { x: a, z: -9.4 }, { x: a, z: -15 }, { x: a, z: -23.2 }, { x: 0, z: -23.4 }, { x: 0, z: -24.0, at: 'main' },
    { x: 0, z: -23.4 }, { x: a, z: -23.2 }, { x: a, z: -9.4 }, { x: 0, z: -9.5 }, { x: 0, z: -10.2 },
    { x: 0, z: -14.8, at: 'upper' }, { x: 0, z: -25.4 }, { x: 0, z: -26.5, at: 'cockpit' },
  ];
  void U;
  return P;
}

const BUILDERS = { a380: planA380, b747: plan747 };
const CACHE = new Map();

/** The interior's plan for a type ('b747' | 'a380'), or null. `doors`: the type's door list (airliners.js doorsFor). */
export function planFor(typeId, doors = []) {
  if (!BUILDERS[typeId]) return null;
  if (!CACHE.has(typeId)) CACHE.set(typeId, BUILDERS[typeId](doors || []));
  return CACHE.get(typeId);
}

/* ------------------------------------------------------------------ */
/* Walking                                                             */
/* ------------------------------------------------------------------ */

/** The floor under (x, z) nearest the height `y` (within a step), or null where there is none. */
export function floorAt(plan, x, z, y) {
  let best = null;
  let bd = WALKER.climb;
  for (const f of plan.floors) {
    if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
    if (f.holes && f.holes.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1)) continue;
    const fy = f.ramp ? f.yA + (f.yB - f.yA) * Math.max(0, Math.min(1, (z - f.zA) / (f.zB - f.zA))) : f.y;
    const d = Math.abs(fy - y);
    if (d < bd) {
      bd = d;
      best = fy;
    }
  }
  return best;
}

/** Does a solid stand in the way of somebody whose feet are at `y`? (Under a step's height, or over the head, it does not.) */
const inWay = (s, y) => s.y1 > y + 0.45 && s.y0 < y + WALKER.height - 0.05;

/** The solid a point of radius `r` at (x, z), feet at `y`, is inside; or null. */
export function solidAt(plan, x, z, y, r = WALKER.r) {
  for (const s of plan.solids) {
    if (!inWay(s, y)) continue;
    if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return s;
  }
  return null;
}

/** Push (p.x, p.z) out of every solid in the way, the shortest way each time. */
function resolve(plan, p, y, r) {
  for (let pass = 0; pass < 2; pass++) {
    for (const s of plan.solids) {
      if (!inWay(s, y)) continue;
      const x0 = s.x0 - r;
      const x1 = s.x1 + r;
      const z0 = s.z0 - r;
      const z1 = s.z1 + r;
      if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) continue;
      const dL = p.x - x0;
      const dR = x1 - p.x;
      const dB = p.z - z0;
      const dF = z1 - p.z;
      const m = Math.min(dL, dR, dB, dF);
      if (m === dL) p.x = x0;
      else if (m === dR) p.x = x1;
      else if (m === dB) p.z = z0;
      else p.z = z1;
    }
  }
}

const _p = { x: 0, z: 0 };
function tryMove(plan, w, nx, nz) {
  _p.x = nx;
  _p.z = nz;
  resolve(plan, _p, w.y, WALKER.r);
  if (solidAt(plan, _p.x, _p.z, w.y, WALKER.r - 0.005)) return false;
  const fy = floorAt(plan, _p.x, _p.z, w.y);
  if (fy == null) return false;
  w.x = _p.x;
  w.z = _p.z;
  w.y = fy;
  return true;
}

/**
 * Walk `w` ({ x, y, z }: the feet) by (dx, dz): in short steps, sliding along
 * what is in the way, never off a floor, the height following the floor (up
 * and down a stair). Returns the distance really moved.
 */
export function stepWalk(plan, w, dx, dz) {
  const len = Math.hypot(dx, dz);
  if (!(len > 1e-6)) return 0;
  const n = Math.max(1, Math.ceil(len / WALKER.maxStep));
  const sx = dx / n;
  const sz = dz / n;
  const x0 = w.x;
  const z0 = w.z;
  for (let i = 0; i < n; i++) {
    if (tryMove(plan, w, w.x + sx, w.z + sz)) continue;
    if (Math.abs(sx) > 1e-6 && tryMove(plan, w, w.x + sx, w.z)) continue;
    if (Math.abs(sz) > 1e-6 && tryMove(plan, w, w.x, w.z + sz)) continue;
    break;
  }
  return Math.hypot(w.x - x0, w.z - z0);
}

/** Which place a walker is in: 'cockpit', a deck's id, or 'stair:<id>'. */
export function placeOf(plan, w) {
  const c = plan.cockpit;
  if (c && Math.abs(w.y - c.y) < 0.2 && w.z <= c.z1 + 0.01 && w.z >= c.z0 - 0.5 && Math.abs(w.x) <= c.hw) return 'cockpit';
  for (const d of Object.values(plan.decks)) if (Math.abs(w.y - d.y) < 0.03) return d.id;
  for (const s of plan.stairs) if (w.z >= s.z0 - 0.01 && w.z <= s.z1 + 0.01 && Math.abs(w.x) <= s.E) return `stair:${s.id}`;
  return '';
}

/** A walker standing at a spot ({ x, z, y }). */
export function walkerAt(plan, spot) {
  const w = { x: spot.x, z: spot.z, y: spot.y != null ? spot.y : 0 };
  const fy = floorAt(plan, w.x, w.z, w.y);
  if (fy != null) w.y = fy;
  return w;
}

/**
 * Walk the plan's tour (the tests): from the first waypoint to each next one
 * in a straight line. Returns { ok, reached, stuck, places, minY, maxY, path }.
 */
export function walkTour(plan, opts = {}) {
  const tour = opts.tour || plan.tour;
  const step = opts.step || 0.12;
  const first = tour[0];
  const w = walkerAt(plan, { x: first.x, z: first.z, y: plan.spots.cockpit.y });
  const out = { ok: true, reached: 0, stuck: null, places: [placeOf(plan, w)], minY: w.y, maxY: w.y, path: [], named: [] };
  for (let i = 0; i < tour.length; i++) {
    const t = tour[i];
    let guard = 0;
    for (;;) {
      const dx = t.x - w.x;
      const dz = t.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.12) break;
      const k = Math.min(step, d) / d;
      const moved = stepWalk(plan, w, dx * k, dz * k);
      out.minY = Math.min(out.minY, w.y);
      out.maxY = Math.max(out.maxY, w.y);
      const pl = placeOf(plan, w);
      if (pl && pl !== out.places[out.places.length - 1]) out.places.push(pl);
      if (opts.each) opts.each(w, pl);
      if (opts.path) out.path.push({ x: w.x, y: w.y, z: w.z });
      if (moved < 1e-4 || ++guard > 4000) {
        out.ok = false;
        out.stuck = { i, x: r3(w.x), y: r3(w.y), z: r3(w.z), to: t };
        return out;
      }
    }
    out.reached = i + 1;
    if (t.at) {
      const pl = placeOf(plan, w);
      out.named.push({ want: t.at, got: pl });
      if (pl !== t.at) out.ok = false;
    }
  }
  return out;
}
