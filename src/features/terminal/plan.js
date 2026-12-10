/**
 * The inside of a terminal, in numbers: no meshes, so tests/features/walk-in.mjs
 * can walk every room of every terminal in node.
 *
 * Measured in the building's own frame: `u` along the wall (lay.frame.x), `b`
 * metres in from the apron glass (0) to the kerb wall (D), `y` up from the field.
 *
 *   KERB (b = D)   the doors the forecourt already has (life/doors.js)
 *   HALL           check-in islands, one storey to the ceiling
 *   b = B          SECURITY in the middle (its lanes through this wall); a
 *                  passage each end of it through to the arrivals corridor
 *   CONCOURSE      upstairs over b 0..B, at UP (the height of the jet bridges'
 *                  floor, world/apron.js ROT_FLOOR): gate seats along the glass
 *                  (which is real: the apron is out there), a walkway, shops
 *                  backing onto the hall, the airline lounge at one end
 *   CORRIDOR       downstairs along the glass, b < 3.6: the apron doors open
 *                  into it, and a stair from each passage goes up to the gates
 *
 * The downstairs glass cannot be seen out of: world/apron.js has a 2.6 m
 * spandrel along both long walls. That is why the gates are upstairs, as they
 * are at a real two-level terminal.
 *
 * A hub's terminal is a kilometre long: a core of it, CORE_U either side of the
 * middle, is the head house above. Past each end of the core is a CONCOURSE
 * WING (world/airport-layout.js terminalParts: lower, under a flat roof), and
 * it is fitted out too (the owner, 2026-12-08: "the smaller part of the
 * airport doesnt have an inside"): the head's concourse carried on at the same
 * level through an opening in the core's end wall, airside, as a real linear
 * terminal's piers are — gate lounges along the glass, the walkway, shops and
 * toilets along the back, the building's end wall at the far end. Nothing is
 * under a wing's floor. `P.wings` says where they are.
 */
import { terminalDoors, DOOR, ENTRANCES_U } from '../life/doors.js';
import { terminalParts } from '../../world/airport-layout.js';

/** Metres. */
export const UP = 4.6;
export const FLOOR = 0.06;
/** The ceiling, upstairs and over the hall; and of the rooms under the concourse. */
export const CEIL = 10.4;
export const CEIL_LOW = 4.3;
const SHOP_DEPTH = 7.5;
const WALKWAY = 5;
const CORE_U = 192;
const CORRIDOR = 3.6;
const PASSAGE = 3;
/** A stair rises 1 in 2. */
export const STAIR_LEN = UP * 2;
const WALL = 0.3;
/** Past this, a rail is not something to jump: as high as a jump gets you, and more. */
const RAIL_SOLID = 2.2;
/** The airline lounge's length along the wall, at the far end of the concourse. */
const LOUNGE_LEN = 34;
/**
 * The door from a gate lounge onto its jet bridge (features/jetway): a portal
 * standing JET.b1 into the room, round an opening JET.hw either side of the
 * bridge's fixed link and JET.h high. Shut, it is a wall (interior.js).
 */
export const JET = Object.freeze({ hw: 1.05, h: 2.35, out: 1.75, top: 3.1, b0: 0.3, b1: 0.6 });
/** A wing's ceiling is at least this far under its roof's eaves; the way into a wing is this far under the ceiling. */
export const WING_ROOF_CLEAR = 1.2;
const WING_LINTEL = 1.2;
/** A shop every so many metres down a wing, and how wide it is. */
const WING_SHOP_EVERY = 68;
const WING_SHOP_W = 15;

/** Can this terminal be walked into? Regional and hub passenger terminals. */
export function canWalkIn(lay) {
  const T = lay && lay.terminal;
  return !!(T && T.rect && !lay.military && (lay.shape === 'regional' || lay.shape === 'hub') && T.depth >= 36);
}

/** Take gaps [{ a, b }] out of the span lo..hi; what is left, as [a, b] pairs. */
export function spans(lo, hi, gaps) {
  const out = [];
  let at = lo;
  for (const g of gaps.slice().sort((p, q) => p.a - q.a)) {
    if (g.b <= at || g.a >= hi) continue;
    if (g.a > at) out.push([at, g.a]);
    at = Math.max(at, g.b);
  }
  if (at < hi) out.push([at, hi]);
  return out;
}

/** A rectangle less some holes, as rectangles. */
export function rectLess(r, holes) {
  let list = [r];
  for (const h of holes) {
    const next = [];
    for (const q of list) {
      if (h.u1 <= q.u0 || h.u0 >= q.u1 || h.b1 <= q.b0 || h.b0 >= q.b1) {
        next.push(q);
        continue;
      }
      if (h.b0 > q.b0) next.push({ ...q, b1: h.b0 });
      if (h.b1 < q.b1) next.push({ ...q, b0: h.b1 });
      const b0 = Math.max(q.b0, h.b0);
      const b1 = Math.min(q.b1, h.b1);
      if (h.u0 > q.u0) next.push({ ...q, u1: h.u0, b0, b1 });
      if (h.u1 < q.u1) next.push({ ...q, u0: h.u1, b0, b1 });
    }
    list = next;
  }
  return list;
}

/** The shops along the concourse, in order; the list repeats down a long terminal. All invented. */
export const SHOP_KINDS = Object.freeze(['coffee', 'duty', 'burger', 'tech', 'news', 'pizza', 'style']);

/**
 * Everything about one terminal's inside. `id` strings are stable, for the tests.
 */
export function planInterior(lay) {
  if (!canWalkIn(lay)) return null;
  const T = lay.terminal;
  const F = lay.frame;
  const D = T.depth;
  const H = T.H;
  const u0 = T.u0;
  const u1 = T.u1;
  const mid = (u0 + u1) / 2;
  const cu0 = Math.max(u0, mid - CORE_U);
  const cu1 = Math.min(u1, mid + CORE_U);
  const B = D >= 45 ? 30 : 20;
  const shopB0 = B - SHOP_DEPTH;
  const walkB0 = shopB0 - WALKWAY;
  const inCore = (u) => u > cu0 + 2 && u < cu1 - 2;
  const allDoors = terminalDoors(lay);
  const doors = allDoors.filter((d) => inCore(d.u));
  /*
   * The wings: from the core's end wall out to the building's. `s` is which
   * way it runs from the head (-1 towards u0); `open` the way in through the
   * core's wall, b `a`..`b` and `h` high; `ceil` its ceiling over the field.
   * The +u one starts beside the airline lounge, which gives up its back to a
   * corridor (below): the walkway carried on past it.
   */
  const wings = [];
  if (lay.shape === 'hub') {
    for (const p of terminalParts(u0, u1, H)) {
      if (p.head) continue;
      const s = p.u1 <= mid ? -1 : 1;
      const inner = s < 0 ? cu0 : cu1;
      const outer = s < 0 ? u0 : u1;
      const ceil = Math.min(CEIL, p.H - WING_ROOF_CLEAR);
      if (Math.abs(outer - inner) < 40 || ceil - UP < 3.4) continue;
      wings.push({
        id: s < 0 ? 'wing-a' : 'wing-b', s, inner, outer, u0: Math.min(inner, outer), u1: Math.max(inner, outer), H: p.H, ceil,
        open: { a: s < 0 ? 0.3 : walkB0, b: shopB0, h: ceil - UP - WING_LINTEL },
        gates: [], seatBlocks: [], shops: [], toilets: [], columns: [], posters: [], bus: [], routes: [],
      });
    }
  }
  const wingAt = (u) => wings.find((w) => u >= w.u0 && u <= w.u1) || null;
  const wingB = wings.find((w) => w.s > 0) || null;
  /** How deep the lounge is: to the hall wall, or to the corridor past it. */
  const LB = wingB ? walkB0 : B;
  const air = doors.filter((d) => d.side === 'air');
  const land = doors.filter((d) => d.side === 'land');

  const solids = [];
  const solid = (a0, a1, c0, c1, y0, y1, tag = 'a wall') => {
    solids.push({ u0: Math.min(a0, a1), u1: Math.max(a0, a1), b0: Math.min(c0, c1), b1: Math.max(c0, c1), y0, y1, tag });
  };
  const walls = [];
  /** A wall drawn and solid. `axis` 'u': along u at b = at; 'b': along b at u = at. */
  const wall = (axis, lo, hi, at, y0, y1, col = 'wall', solidTop = y1) => {
    walls.push({ axis, lo, hi, at, y0, y1, col });
    if (axis === 'u') solid(lo, hi, at - WALL / 2, at + WALL / 2, y0, solidTop);
    else solid(at - WALL / 2, at + WALL / 2, lo, hi, y0, solidTop);
  };

  /* ---- the building's own walls: whole length, door gaps downstairs ---- */
  const gap = (d) => ({ a: d.u - d.hw - 0.25, b: d.u + d.hw + 0.25 });
  // Upstairs, a way through at each gate that has a jet bridge: where the bridge's fixed link meets the wall.
  const standOf = (d) => (lay.stands || []).find((q) => (q.id ?? q.number) === d.stand) || null;
  const linkOf = (d, st) => (st && st.bridge ? d.u - lay.side * 5.5 : d.u);
  const jets = [];
  for (const d of air) {
    const st = standOf(d);
    if (d.u > cu1 - LOUNGE_LEN - 8 || !st || !st.bridge) continue;
    const u = linkOf(d, st);
    if (u - JET.out > cu0 + 1 && u + JET.out < cu1 - LOUNGE_LEN - 1) jets.push(u);
  }
  // And down each wing: every stand there with a bridge.
  const wingAir = allDoors.filter((d) => d.side === 'air' && !inCore(d.u) && wingAt(d.u));
  for (const d of wingAir) {
    const st = standOf(d);
    const w = wingAt(d.u);
    if (!st || !st.bridge) continue;
    const u = linkOf(d, st);
    if (u - JET.out > w.u0 + 1 && u + JET.out < w.u1 - 1) jets.push(u);
  }
  const jetGaps = jets.map((u) => ({ a: u - JET.hw, b: u + JET.hw }));
  for (const [a, c] of spans(u0, u1, [...air.map(gap), ...jetGaps])) solid(a, c, -0.5, 0.3, 0, H);
  for (const g of jetGaps) {
    solid(g.a, g.b, -0.5, 0.3, 0, UP);
    solid(g.a, g.b, -0.5, 0.3, UP + JET.h, H);
  }
  // The portal round each: its two sides and the panel over the door.
  for (const u of jets) {
    for (const s of [-1, 1]) solid(u + s * JET.hw, u + s * JET.out, JET.b0, JET.b1, UP, UP + JET.top, 'the gate door');
    solid(u - JET.hw, u + JET.hw, JET.b0, JET.b1, UP + JET.h, UP + JET.top, 'the gate door');
  }
  for (const [a, c] of spans(u0, u1, land.map(gap))) solid(a, c, D - 0.3, D + 0.55, 0, H);
  for (const d of [...air, ...land]) {
    const g = gap(d);
    const b = d.side === 'air' ? 0 : D;
    solid(g.a, g.b, b - 0.3, b + 0.3, DOOR[d.side].h + 0.1, H);
  }
  solid(u0 - 0.3, u0 + 0.3, 0, D, 0, H);
  solid(u1 - 0.3, u1 + 0.3, 0, D, 0, H);
  // Where the core stops, a wall right across (a hub). On a regional terminal it is the end wall.
  // Where a wing goes on from there, the wall has the way into it, upstairs.
  for (const c of [cu0, cu1]) {
    const w = wings.find((q) => q.inner === c);
    const inside = c > u0 && c < u1;
    if (!w) {
      walls.push({ axis: 'b', lo: 0, hi: D, at: c, y0: 0, y1: CEIL, col: 'wall' });
      if (inside) solid(c - 0.3, c + 0.3, 0, D, 0, H);
      continue;
    }
    const o = w.open;
    // Under the concourse; from the shops' side back to the kerb; beside the way in; over it.
    walls.push({ axis: 'b', lo: 0, hi: o.b, at: c, y0: 0, y1: UP, col: 'wall' });
    solid(c - 0.3, c + 0.3, 0, o.b, 0, UP);
    walls.push({ axis: 'b', lo: o.b, hi: D, at: c, y0: 0, y1: CEIL, col: 'wall' });
    solid(c - 0.3, c + 0.3, o.b, D, 0, H);
    if (o.a > 0.5) {
      walls.push({ axis: 'b', lo: 0, hi: o.a, at: c, y0: UP, y1: CEIL, col: 'wall' });
      solid(c - 0.3, c + 0.3, 0, o.a, UP, H);
    }
    walls.push({ axis: 'b', lo: o.a, hi: o.b, at: c, y0: UP + o.h, y1: CEIL, col: 'wall' });
    solid(c - 0.3, c + 0.3, o.a, o.b, UP + o.h, H);
  }

  /* ---- security: a room under the concourse, its lanes through the hall wall ---- */
  const sec = { u0: mid - 24, u1: mid + 1, b0: B - 8, b1: B, lanes: [] };
  const LANE = 4.5;
  for (let k = 0; k < 4; k++) {
    const c = sec.u0 + 2.6 + k * LANE;
    sec.lanes.push({ u: c, id: k + 1 });
    // The scanner and its belt, a long low box; the frame stands beside it.
    solid(c - 0.55, c + 0.55, B - 4.6, B + 2.4, 0, 1.3, 'a scanner');
    solid(c + 0.95, c + 1.1, B - 2.8, B - 2.2, 0, 2.3, 'a scanner');
    solid(c + 2.85, c + 3.0, B - 2.8, B - 2.2, 0, 2.3, 'a scanner');
  }
  const secGap = { a: sec.u0 + 0.4, b: sec.u0 + 0.4 + 4 * LANE };

  /* ---- passages through to the corridor, and the stairs up from them ---- */
  const passU = ENTRANCES_U(Math.min(u1 - u0, 660)).map((o) => mid + o);
  const passages = passU.map((u) => ({ u, u0: u - PASSAGE, u1: u + PASSAGE }));

  const stairs = [];
  /** A stair rising towards +u from uFoot; `holes` keeps its well out of the floor above. */
  const stair = (id, uFoot, b0, b1, kind) => {
    const s = { id, kind, uFoot, u0: uFoot - 1, u1: uFoot + STAIR_LEN, b0, b1 };
    stairs.push(s);
    return s;
  };
  const secStair = stair('security', sec.u1 + 1, shopB0 + 0.5, B - 0.2, 'escalator');
  for (let i = 0; i < passages.length; i++) stair(`gates-${i}`, passages[i].u1 + 1, CORRIDOR + 0.4, CORRIDOR + 4.2, 'stair');

  const holes = stairs.map((s) => ({ u0: s.u0, u1: s.u1, b0: s.b0, b1: s.b1 }));

  /* ---- downstairs walls ---- */
  const passGaps = passages.map((p) => ({ a: p.u0, b: p.u1 }));
  // Hall to everything under the concourse: to the ceiling, with lintels over the ways through.
  for (const [a, c] of spans(cu0, cu1, [secGap, ...passGaps])) wall('u', a, c, B, 0, CEIL);
  for (const g of [secGap, ...passGaps]) {
    walls.push({ axis: 'u', lo: g.a, hi: g.b, at: B, y0: CEIL_LOW, y1: CEIL, col: 'wall' });
    solid(g.a, g.b, B - WALL / 2, B + WALL / 2, CEIL_LOW, CEIL);
  }
  // The corridor's inner wall.
  for (const [a, c] of spans(cu0, cu1, passGaps)) wall('u', a, c, CORRIDOR, 0, CEIL_LOW);
  // Each passage's two sides: the +u one opens into the foot of its stair.
  for (let i = 0; i < passages.length; i++) {
    const p = passages[i];
    const s = stairs[i + 1];
    wall('b', CORRIDOR, B, p.u0, 0, CEIL_LOW);
    for (const [a, c] of spans(CORRIDOR, B, [{ a: s.b0, b: s.b1 }])) wall('b', a, c, p.u1, 0, CEIL_LOW);
  }
  // Security's room: its back wall, its far end, and the end it shares with the hall wall.
  wall('u', sec.u0, sec.u1 + 0.3, sec.b0, 0, CEIL_LOW);
  wall('b', sec.b0, B, sec.u0, 0, CEIL_LOW);
  // Past the lanes, along the wall to the escalator's foot: the room's near end closes at the stair.
  const secEnd = secStair.u0 - 0.4;
  wall('b', sec.b0, secStair.b0, secEnd, 0, CEIL_LOW);

  /* ---- stair sides: solid full height, so nobody walks under one or off one ---- */
  for (const s of stairs) {
    const top = UP + RAIL_SOLID;
    for (const b of [s.b0, s.b1]) solid(s.u0, s.uFoot + STAIR_LEN, b - 0.12, b + 0.12, 0, top, 'a rail');
    // The well's end behind the stair's foot, upstairs.
    solid(s.u0 - 0.12, s.u0 + 0.12, s.b0, s.b1, UP - 0.3, top, 'a rail');
  }

  /* ---- upstairs ---- */
  // The airline lounge has the far end to itself, glass and all.
  const lounge = { u0: cu1 - LOUNGE_LEN, u1: cu1 - 0.3, b0: 0.3, b1: LB };
  // Shops: modules along the hall side of the concourse.
  const shops = [];
  const shopW = 15;
  let n = 0;
  // (Past the lounge too, where a corridor runs behind it to a wing.)
  for (const [a, c] of spans(cu0 + 1, (wingB ? cu1 : lounge.u0) - 1, [{ a: holes[0].u0 - 1, b: holes[0].u1 + 4 }])) {
    const count = Math.floor((c - a) / shopW);
    if (count < 1) continue;
    const w = (c - a) / count;
    for (let k = 0; k < count; k++) {
      const kind = SHOP_KINDS[n % SHOP_KINDS.length];
      shops.push({ id: `shop-${n}`, kind, u0: a + k * w, u1: a + (k + 1) * w, b0: shopB0, b1: B });
      n++;
    }
  }
  // Down each wing: one every WING_SHOP_EVERY metres, the wall between them.
  for (const w of wings) {
    const len = w.u1 - w.u0;
    const count = Math.max(1, Math.round(len / WING_SHOP_EVERY));
    for (let k = 0; k < count; k++) {
      // Counted out from the head, so the first is the same walk from it in either wing.
      const c = w.inner + w.s * ((k + 0.5) * len) / count;
      const kind = SHOP_KINDS[n % SHOP_KINDS.length];
      const q = { id: `shop-${n}`, kind, u0: c - WING_SHOP_W / 2, u1: c + WING_SHOP_W / 2, b0: shopB0, b1: B, wing: w.id };
      shops.push(q);
      w.shops.push(q);
      n++;
    }
    w.shops.sort((p, q) => p.u0 - q.u0);
  }
  for (const s of shops) {
    // Party walls, and the counter or the fittings inside.
    solid(s.u0 - 0.1, s.u0 + 0.1, s.b0, s.b1, UP, CEIL, 'a wall');
    solid(s.u1 - 0.1, s.u1 + 0.1, s.b0, s.b1, UP, CEIL, 'a wall');
    const mu = (s.u0 + s.u1) / 2;
    const fitted = s.u1 - s.u0 - 3;
    if (s.kind === 'tech' || s.kind === 'style') {
      solid(mu - fitted / 2, mu - 0.9, s.b0 + 3, s.b0 + 4.2, UP, UP + 0.95, 'a table');
      solid(mu + 0.9, mu + fitted / 2, s.b0 + 3, s.b0 + 4.2, UP, UP + 0.95, 'a table');
    } else if (s.kind === 'duty' || s.kind === 'news') {
      for (const q of [-1, 1]) solid(mu + q * fitted * 0.32 - 2, mu + q * fitted * 0.32 + 2, s.b0 + 2.6, s.b0 + 3.4, UP, UP + 1.5, 'a shelf');
    } else {
      // A counter along the back: coffee, burgers, pizza.
      solid(mu - fitted / 2, mu + fitted / 2, s.b1 - 3.2, s.b1 - 2.2, UP, UP + 1.1, 'a counter');
      for (const q of [-1, 1]) solid(mu + q * fitted * 0.28 - 0.5, mu + q * fitted * 0.28 + 0.5, s.b0 + 1.4, s.b0 + 2.4, UP, UP + 0.75, 'a table');
    }
  }
  // Its wall across the concourse, with the way in off the walkway.
  const lGap = wingB ? { a: LB - 7.4, b: LB - 4.0 } : { a: walkB0 + 0.8, b: walkB0 + 4.2 };
  for (const [a, c] of spans(0.3, LB, [lGap])) solid(lounge.u0 - 0.15, lounge.u0 + 0.15, a, c, UP, CEIL, 'a wall');
  if (wingB) {
    // Its back wall, along the corridor to the wing.
    walls.push({ axis: 'u', lo: lounge.u0 - 0.15, hi: cu1, at: LB, y0: UP, y1: CEIL, col: 'wall' });
    solid(lounge.u0 - 0.15, cu1, LB - 0.15, LB + 0.15, UP, CEIL, 'a wall');
  }
  solid(lounge.u0 - 0.15, lounge.u0 + 0.15, lGap.a, lGap.b, UP + 3, CEIL, 'a wall');
  lounge.door = lGap;
  // Reception inside the door, armchair groups down the room to the glass.
  lounge.desk = { u: lounge.u0 + 5, b: lGap.b + 2.2 };
  solid(lounge.desk.u - 1.8, lounge.desk.u + 1.8, lounge.desk.b - 0.5, lounge.desk.b + 0.5, UP, UP + 1.1, 'a desk');
  // The buffet: a counter along the back wall, clear of the door's end of the room.
  lounge.bar = { u0: lounge.u0 + 11, u1: lounge.u1 - 3, b0: LB - 1.75, b1: LB - 0.95 };
  solid(lounge.bar.u0, lounge.bar.u1, lounge.bar.b0, lounge.bar.b1, UP, UP + 1.05, 'the buffet');
  lounge.sets = [];
  for (let a = lounge.u0 + 5; a < lounge.u1 - 2; a += 6.5) {
    // (Short of the back wall: the buffet stands along it, terminal/dress.js.)
    for (let c = 2.4; c < LB - 3.6; c += 4.2) {
      if (a < lounge.u0 + 9 && c > lGap.a - 1.5 && c < lGap.b + 4) continue;
      lounge.sets.push({ u: a, b: c });
      solid(a - 1.4, a + 1.4, c - 0.85, c + 0.85, UP, UP + 0.8, 'a seat');
    }
  }

  // Gates: one lounge at each apron door, seats along the glass, clear of the stair wells.
  const gates = [];
  const gateW = 14;
  const gateAt = (d, n) => {
    const st = standOf(d);
    const number = st && st.number ? st.number : n + 1;
    // Where the jet bridge's fixed link meets the wall (world/apron.js buildBridges).
    const link = linkOf(d, st);
    // `jet`: the door onto the bridge, where there is one (JET).
    return { id: `gate-${number}`, number, stand: st, door: d, u: d.u, link, jet: jets.includes(link) ? { u: link, hw: JET.hw, h: JET.h } : null, seats: [] };
  };
  for (const d of air) {
    if (d.u > lounge.u0 - 8) continue;
    gates.push(gateAt(d, gates.length));
  }
  gates.sort((p, q) => p.u - q.u);
  const seatBlocks = [];
  const wells = holes.map((h) => ({ a: h.u0 - 1.2, b: h.u1 + 1.2 }));
  /** Each gate of `list` (in order along u, between `from` and `to`): its desk, its rows of seats into `blocks`. */
  const fitGates = (list, from, to, blocks) => {
    list.forEach((g, i) => {
      const lo = Math.max(g.u - gateW, i ? (list[i - 1].u + g.u) / 2 + 1 : from);
      const hi = Math.min(g.u + gateW, i < list.length - 1 ? (list[i + 1].u + g.u) / 2 - 1 : to);
      g.desk = { u: g.link + 3.2, b: 1.0 };
      solid(g.desk.u - 1.2, g.desk.u + 1.2, 0.55, 1.45, UP, UP + 1.1, 'a desk');
      for (let row = 0; row < 2; row++) {
        const b = 2.9 + row * 2.6;
        if (b + 0.9 > walkB0) continue;
        // The way to the bridge's door is kept clear through both rows; the desk has the front row's place beside it.
        const clear = row ? [...wells, { a: g.link - 1.7, b: g.link + 1.7 }] : [...wells, { a: g.link - 1.7, b: g.link + 5.4 }];
        for (const [a, c] of spans(lo, hi, clear)) {
          const count = Math.floor((c - a + 2) / 9);
          for (let k = 0; k < count; k++) {
            const q = { gate: g.number, u0: a + k * 9, u1: a + k * 9 + 7, b, row };
            blocks.push(q);
            g.seats.push(q);
            solid(q.u0, q.u1, b - 0.75, b + 0.75, UP, UP + 0.9, 'a seat');
          }
        }
      }
    });
  };
  fitGates(gates, cu0 + 2, lounge.u0 - 2, seatBlocks);

  /* ---- the wings ---- */
  for (const w of wings) {
    const top = w.ceil;
    // Nothing is behind the shops' line but the shops: a wall along it between them, and the hall wall's line shut from end to end.
    solid(w.u0, w.u1, B - 0.15, B + 0.3, 0, H);
    w.back = spans(w.u0, w.u1, w.shops.map((q) => ({ a: q.u0, b: q.u1 })));
    for (const [a, c] of w.back) solid(a, c, shopB0 - 0.15, shopB0 + 0.15, UP, H);
    // The building's own end wall, drawn (it is solid already).
    w.endWall = w.outer - w.s * 0.3;
    // Gates, in order along u.
    for (const d of wingAir) {
      if (wingAt(d.u) !== w || d.u < w.u0 + 6 || d.u > w.u1 - 6) continue;
      const g = gateAt(d, gates.length + w.gates.length);
      g.wing = w.id;
      w.gates.push(g);
    }
    w.gates.sort((p, q) => p.u - q.u);
    fitGates(w.gates, w.u0 + 2, w.u1 - 2, w.seatBlocks);
    // The stands past the building's end have no bridge and no door: their gates are at the end wall, a bus from there.
    const far = (lay.stands || []).filter((st) => !st.bridge && st.number && (st.u - w.outer) * w.s > 0 && (st.u - w.outer) * w.s < 140)
      .sort((p, q) => (p.u - q.u) * w.s);
    far.slice(0, 3).forEach((st, i) => {
      const u = w.outer - w.s * (9 + i * 9);
      w.bus.push({ number: st.number, u, desk: { u, b: 1.0 } });
      solid(u - 1.2, u + 1.2, 0.55, 1.45, UP, UP + 1.1, 'a desk');
    });
    // Somewhere to sit wherever there is no gate: a pair of rows every so often, facing the apron.
    const used = [...w.seatBlocks.map((q) => ({ a: q.u0 - 6, b: q.u1 + 6 })), ...w.gates.map((g) => ({ a: g.link - 4, b: g.link + 7 })), ...w.bus.map((q) => ({ a: q.u - 4, b: q.u + 4 }))];
    for (const [a, c] of spans(w.u0 + 4, w.u1 - 4, used)) {
      const count = Math.floor((c - a + 9) / 16);
      const pad = (c - a - (count * 16 - 9)) / 2;
      for (let k = 0; k < count; k++) {
        for (let row = 0; row < 2; row++) {
          const b = 2.9 + row * 2.6;
          if (b + 0.9 > walkB0) continue;
          const q = { gate: null, u0: a + pad + k * 16, u1: a + pad + k * 16 + 7, b, row };
          w.seatBlocks.push(q);
          solid(q.u0, q.u1, b - 0.75, b + 0.75, UP, UP + 0.9, 'a seat');
        }
      }
    }
    // Toilets between the shops (a recess in the wall, its sign over the walkway), a poster either side.
    w.back.filter(([a, c]) => c - a >= 24).forEach(([a, c], i) => {
      const m = (a + c) / 2;
      if (i % 2) w.toilets.push({ u: m });
      else w.posters.push({ u: m });
      for (const q of [-1, 1]) if (c - a > 44) w.posters.push({ u: m + q * Math.min(16, (c - a) / 2 - 6) });
    });
    // Columns down the walkway's edge, as in the head.
    for (let u = w.u0 + 9; u < w.u1 - 4; u += 18) {
      const b = walkB0 + 0.4;
      w.columns.push({ u, b });
      solid(u - 0.45, u + 0.45, b - 0.45, b + 0.45, UP, top, 'a column');
    }
    // Where its people walk.
    w.routes.push({ y: UP + FLOOR, pts: [[w.u0 + 6, walkB0 + 2.0], [w.u1 - 6, walkB0 + 2.0]] });
    w.routes.push({ y: UP + FLOOR, pts: [[w.u0 + 10, walkB0 + 3.6], [w.u1 - 10, walkB0 + 3.6]] });
    gates.push(...w.gates);
  }

  /* ---- the rails round the stair wells, upstairs (the stair sides stand through them) ---- */
  const rails = [];
  for (const s of stairs) {
    rails.push({ axis: 'u', lo: s.u0, hi: s.uFoot + STAIR_LEN, at: s.b0 });
    rails.push({ axis: 'u', lo: s.u0, hi: s.uFoot + STAIR_LEN, at: s.b1 });
    rails.push({ axis: 'b', lo: s.b0, hi: s.b1, at: s.u0 });
  }

  /* ---- columns ---- */
  const columns = [];
  const col = (u, b) => {
    const clear = (r) => u < r.u0 - 1 || u > r.u1 + 1 || b < r.b0 - 1 || b > r.b1 + 1;
    if (!holes.every(clear)) return;
    if (!passages.every((p) => u < p.u0 - 0.6 || u > p.u1 + 0.6)) return;
    if (u > sec.u0 - 1 && u < sec.u1 + 1 && Math.abs(b - B) < 9) return;
    if (land.some((d) => Math.abs(d.u - u) < 2.6)) return;
    columns.push({ u, b });
    solid(u - 0.45, u + 0.45, b - 0.45, b + 0.45, b < B ? UP : 0, CEIL, 'a column');
  };
  for (let u = cu0 + 9; u < cu1 - 6; u += 18) {
    col(u, D - 5.5);
    col(u, walkB0 + 0.4);
  }

  /* ---- the hall: check-in islands, between the entrances and the security lanes ---- */
  const islands = [];
  const isB = B + 6.5;
  const islandLen = 22;
  const clearH = [...land.map((d) => ({ a: d.u - 7, b: d.u + 7 })), { a: sec.u0 - 3, b: sec.u1 + 3 }, ...passGaps.map((g) => ({ a: g.a - 4, b: g.b + 4 }))];
  for (const [a, c] of spans(cu0 + 3, cu1 - 3, clearH)) {
    const count = Math.floor((c - a + 4) / (islandLen + 4));
    for (let k = 0; k < count; k++) {
      const s0 = a + k * (islandLen + 4);
      islands.push({ id: `island-${islands.length}`, u0: s0, u1: s0 + islandLen, b: isB });
      solid(s0, s0 + islandLen, isB - 1.1, isB + 0.7, 0, 1.15, 'a check-in desk');
    }
  }

  /* ---- where the crowd goes ---- */
  const routes = [
    { y: FLOOR, pts: [[cu0 + 8, D - 3], [cu1 - 8, D - 3]] },
    { y: FLOOR, pts: [[cu0 + 8, B + 2.6], [secGap.a - 3, B + 2.6]] },
    { y: FLOOR, pts: [[sec.u1 + 4, B + 2.6], [cu1 - 8, B + 2.6]] },
    { y: FLOOR, pts: [[cu0 + 6, 1.9], [cu1 - 6, 1.9]] },
    { y: UP + FLOOR, pts: [[cu0 + 6, walkB0 + 2.5], [lounge.u0 - 4, walkB0 + 2.5]] },
    { y: UP + FLOOR, pts: [[cu0 + 10, walkB0 + 1.2], [lounge.u0 - 6, walkB0 + 1.2]] },
    { y: UP + FLOOR, pts: [[cu0 + 12, walkB0 + 3.8], [lounge.u0 - 8, walkB0 + 3.8]] },
  ];

  const P = {
    lay, T, F, D, B, H, mid, cu0, cu1, u0, u1, shopB0, walkB0,
    doors, air, land, jets, solids, walls, stairs, holes, sec, secGap, passages, shops, lounge, gates, seatBlocks, rails, columns, islands, routes,
    wings,
    /** All of it that is fitted out, along u: the core and its wings. */
    fu0: wings.reduce((m, w) => Math.min(m, w.u0), cu0),
    fu1: wings.reduce((m, w) => Math.max(m, w.u1), cu1),
    upper: { u0: cu0, u1: cu1, b0: 0, b1: B },
    /** Downstairs, the floors there are. */
    lower: [
      { u0: cu0, u1: cu1, b0: B, b1: D },
      { u0: cu0, u1: cu1, b0: 0, b1: CORRIDOR },
      { u0: sec.u0, u1: sec.u1 + 2, b0: sec.b0, b1: B },
      ...passages.map((p) => ({ u0: p.u0, u1: p.u1, b0: CORRIDOR, b1: B })),
    ],
  };
  return P;
}

/** From the building's frame to the world's. */
export function toWorld(P, u, b) {
  return { x: P.F.x(u), z: P.F.z(P.T.front + b) };
}

/** The building's frame from the world's: the frame is a shift and, at most, a flip. */
export function fromWorld(P, x, z) {
  const F = P.F;
  const sx = Math.sign(F.x(1) - F.x(0)) || 1;
  const sz = Math.sign(F.z(1) - F.z(0)) || 1;
  return { u: (x - F.x(0)) * sx, b: (z - F.z(0)) * sz - P.T.front };
}

/**
 * The floor at (u, b) with the feet at `y` (metres over the field), or null
 * outside the building's footprint and its door lobbies.
 */
export function floorIn(P, u, b, y) {
  if (u < P.u0 - 0.5 || u > P.u1 + 0.5) return null;
  const lobby = DOOR.air.depth + 0.2;
  if (b < -lobby || b > P.D + DOOR.land.depth + 0.2) return null;
  if (b < 0 || b > P.D) {
    // A door's lobby floor; the concrete anywhere else.
    const side = b < 0 ? 'air' : 'land';
    return P.doors.some((d) => d.side === side && Math.abs(d.u - u) < DOOR[side].wide) ? FLOOR : null;
  }
  for (const s of P.stairs) {
    if (u >= s.u0 && u <= s.uFoot + STAIR_LEN && b >= s.b0 && b <= s.b1) {
      return FLOOR + Math.max(0, Math.min(UP, ((u - s.uFoot) / STAIR_LEN) * UP));
    }
  }
  return y > 2.6 && b <= P.B ? UP + FLOOR : FLOOR;
}

/** The wing (u, b) is in, if it is in one's fitted-out floor (upstairs, glass to the shops' backs). */
export function wingOf(P, u, b = 1) {
  if (b < 0 || b > P.B) return null;
  for (const w of P.wings) if (u >= w.u0 && u <= w.u1) return w;
  return null;
}
