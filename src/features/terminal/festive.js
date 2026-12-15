/**
 * Christmas in the terminal (the owner, 2026-12-14: "inside airport should be
 * christmas"). While the game's holiday decorations are up (features/festive.js:
 * Settings → Graphics → Holiday decorations; 'auto' is December 1st to January
 * 6th) the walk-in terminal is dressed the way a real airport is:
 *
 *   THE TREE     a big one in the main hall, in front of security: tiers of
 *                green on a trunk, red baubles, steady lights, a
 *                gold star, a red skirt and presents under it (the cabins' own tree builder,
 *                interiors/decor.js, asked for a big one). It is solid.
 *   GARLANDS     a rope of green with steady warm lights and red bows along
 *                the hall's long wall (the line a balcony would have), along
 *                the front of each check-in canopy and across every shopfront.
 *   WREATHS      high on the hall's columns, either side of every gate's door
 *                onto its bridge and on every gate desk.
 *   ORNAMENTS    gold stars and white snowflakes hung from the hall's beams.
 *   THE SHOPS    a small tree and presents in the front corner of every shop,
 *                a poinsettia on every café table.
 *   POINSETTIAS  by the gate seating (a pot at the end of a row), on the gate
 *                desks, the check-in desks and the lounge's desk.
 *   THE BOARDS   "Season's Greetings · Happy Holidays" along the foot of the
 *                departures boards (atlas.js drawBoard).
 *
 * planFestive(P) is where it all goes, in the plan's own frame and numbers
 * only (tests/features/festive-terminal.mjs walks it in node); buildFestive
 * draws it.
 *
 * FLASH-SAFE: every light is steady — nothing blinks, twinkles or chases, and
 * nothing here is stepped from frame to frame. And nothing strobes as you walk
 * or run past: a rope is one green and straight; its lights are BULB_GAP
 * apart and its bows further, so under three go by a second at a run; the
 * tree's ornaments are GAP apart round a tier for the same reason, most of
 * them red (red on this green is a change of colour, hardly one of
 * brightness); a bulb is never drawn under three pixels, so a far string does
 * not shimmer. Measured on the real pixels, decorations up against
 * decorations down: tests/features/festive-terminal.browser.js. (What that
 * found, 2026-12-14: a WREATH going by at arm's length was the one thing that
 * counted — a ring is light, dark, light, dark as it crosses a pixel, and with
 * a lighter ring laid in it, a tube shaded light above and dark below and five
 * bulbs on it, that was more changes in the second it takes to pass than the
 * gate allows. So a wreath here is ONE ring of one green, shaded softly, with
 * a red bow and no lights; the lights are on the garlands and the tree.)
 * CHEAP: two merged meshes (the greenery, baked like the rest of the building:
 * its shade is in its vertex colours, so it stands lit at night; and the
 * stars) and one Points draw for every bulb. Built only when the decorations
 * are up, and freed when they come down. Fetched only then (interior.js).
 */
import * as THREE from '../../vendor/three.module.js';
import { Mesher } from '../passenger/cabin.js';
import { seeded } from '../passengers/layout.js';
import { GREEN, RED, bulbMaterial } from '../festive.js';
import { tree, star, present } from '../interiors/decor.js';
import { JET, UP, FLOOR, CEIL } from './plan.js';

/** Metres between the lights along a garland, and between its bows: a run is 5.2 m/s (staff/walk.js), so under two lights and under one bow go by a second. */
export const BULB_GAP = 3;
export const BOW_GAP = 6;
/** Metres between the ornaments round a tier of the big tree. */
export const GAP = 2;
/** A bulb: metres across, and the fewest pixels it is ever drawn. */
export const BULB = Object.freeze({ size: 0.16, minPx: 3 });
/** The hall's tree: how tall, by how deep the hall is. */
export const HALL_TREE = Object.freeze({ regional: 7, hub: 8.2 });
/** A wreath on a column of the hall: how high its middle hangs, and its radius. */
export const COLUMN_WREATH = Object.freeze({ y: 5.6, r: 0.6 });
const GREEN_LIGHT = 0x2c6a3c;
const GOLD = 0xd9a93a;
const CREAM = 0xf1ece0;
const WARM = 0xfff1d6;
const ROPE = 0.16;
/**
 * The big tree is walked and run past at arm's length, so what is ON it is kept to one brightness: its tiers two greens
 * a shade apart, its baubles reds, and the presents round its foot deep reds, greens and a blue with ribbons of their
 * own tone — colour going by, not light and dark. (Measured, tests/features/festive-terminal.browser.js: cream and gold
 * presents with contrasting ribbons, twelve of them a pace apart, flickered as you walked by; these do not.) Its gold
 * is the star and a bauble in nine; its lights are the bulbs.
 */
const TREE_GREENS = [GREEN, 0x245535];
const TREE_BAUBLES = [0xa3121a, 0x9c1620, 0xa3121a, GOLD, 0x9c1620, 0xa3121a, 0x8c1420, 0xa3121a, 0x9c1620];
const TREE_WRAP = [[RED, 0x8c1420], [0x1e5a34, 0x245535], [0x9c1620, RED], [0x234a8a, 0x1c3c70], [0x7a1420, 0x9c1620], [0x245535, 0x1e4a2b]];
/** A pot by the seats stands on a plant stand this high, so it is seen over the seat backs' arms. */
const STAND = 0.62;

/**
 * Where everything goes, for the plan `P` (plan.js planInterior), in its own frame (`u` along the wall, `b` in from the
 * apron glass, `y` over the field):
 *   tree        { u, b, h, r }
 *   garlands    [{ u0, u1, b, y, face, on }]        along u; `face` ±1: which way along b its bows hang
 *   wreaths     [{ u, b, y, r, face, on }]
 *   ornaments   [{ u, b, y, kind: 'star' | 'flake', top }]
 *   displays    [{ u, b, y, h }]                    a shop's small tree
 *   poinsettias [{ u, b, y, k, on }]                `k` its size (1 = a floor pot)
 *   solids      [{ u0, u1, b0, b1, y0, y1, tag }]   what a walker does not pass through
 */
export function planFestive(P) {
  const { D, B, cu0, cu1 } = P;
  const up = UP + FLOOR;
  const c0 = (P.secGap.a + P.secGap.b) / 2;
  const out = { tree: null, garlands: [], wreaths: [], ornaments: [], displays: [], poinsettias: [], solids: [] };
  const solid = (u0, u1, b0, b1, y0, y1, tag) => out.solids.push({ u0, u1, b0, b1, y0, y1, tag });

  /*
   * ---- the tree: in front of security, as near the end of its queues as it can stand, so the hall's own walk along
   * the kerb side (the crowd's route, D - 3) goes by it at a few metres and not at arm's length. (Half-way between the
   * two, run past, it measured +0.54% of the screen by the flash gate's probe: the line is +0.50%.) ----
   */
  {
    const cols = P.columns.filter((c) => c.b > B);
    const left = cols.filter((c) => c.u < c0).sort((a, c) => c.u - a.u)[0];
    const right = cols.filter((c) => c.u >= c0).sort((a, c) => a.u - c.u)[0];
    const u = left && right && right.u - left.u <= 24 ? (left.u + right.u) / 2 : c0;
    const room = D - 3.4 - (B + 8.4);
    const h = Math.min(D - B >= 24 ? HALL_TREE.hub : HALL_TREE.regional, (room - 0.4) / 0.6);
    if (h >= 3) {
      const r = h * 0.3;
      const b = B + 8.4 + r + 0.1;
      out.tree = { u, b, h, r };
      solid(u - r * 0.72, u + r * 0.72, b - r * 0.72, b + r * 0.72, 0, h, 'the Christmas tree');
    }
  }

  /* ---- garlands ---- */
  const garland = (u0, u1, b, y, face, on) => {
    if (u1 - u0 >= 3) out.garlands.push({ u0, u1, b, y, face, on });
  };
  // The hall's long wall, under the oak: either side of the big board.
  for (const [a, c] of [[cu0 + 0.8, c0 - 6.4], [c0 + 6.4, cu1 - 0.8]]) garland(a, c, B + 0.34, 4.86, 1, 'hall');
  // The front of each check-in canopy.
  for (const isl of P.islands) garland(isl.u0 - 0.1, isl.u1 + 0.1, isl.b + 1.66, 2.7, 1, 'check-in');
  // Across every shopfront, under its name (a wing's, where its ceiling is high enough for the name).
  for (const s of P.shops) {
    const w = s.wing ? P.wings.find((q) => q.id === s.wing) : null;
    if (w && w.ceil < up + 4.4) continue;
    garland(s.u0 + 0.5, s.u1 - 0.5, s.b0 - 0.31, up + 3.66, -1, 'shop');
  }

  /* ---- wreaths ---- */
  // High on the hall's columns, well over head height: seen down the hall, and out of the picture by the time a walker
  // is beside one (a column already has its kiosks or planters going by at its foot; a wreath at eye height beside
  // them was one thing too many in the second it takes to pass — measured).
  for (const c of P.columns) {
    if (c.b < B) continue;
    // On the face that looks down the hall at check-in and security. (One on the kerb face too was a ring going by
    // overhead all the way along the kerb side's walk: with the tree, over the gate's line at a run.)
    out.wreaths.push({ u: c.u, b: c.b - 0.47, y: COLUMN_WREATH.y, r: COLUMN_WREATH.r, face: -1, on: 'column' });
  }
  const desks = [];
  for (const g of P.gates) {
    if (g.jet) for (const s of [-1, 1]) out.wreaths.push({ u: g.link + s * (JET.hw + JET.out) / 2, b: JET.b1 + 0.02, y: up + 1.8, r: 0.25, face: 1, on: 'gate' });
    if (g.desk) desks.push(g.desk);
  }
  for (const w of P.wings) for (const q of w.bus) desks.push(q.desk);
  for (const d of desks) {
    out.wreaths.push({ u: d.u, b: 1.5 + 0.02, y: up + 0.62, r: 0.27, face: 1, on: 'desk' });
    out.poinsettias.push({ u: d.u - 0.82, b: 0.9, y: up + 1.13, k: 0.7, on: 'desk' });
  }

  /* ---- ornaments from the hall's beams (dress.js: a beam every 6 m from cu0 + 3), every third one ---- */
  {
    // One at every third beam, a star and a snowflake in turn.
    let n = 0;
    for (let u = cu0 + 3 + 6; u < cu1 - 4; u += 18, n++) {
      if (out.tree && Math.abs(u - out.tree.u) < out.tree.r + 2.5) continue;
      // (Over the check-in side of the hall, away from the kerb side's walk: seen across the hall, not gone under.)
      const b = B + (D - B) * (n % 2 ? 0.42 : 0.3);
      out.ornaments.push({ u, b, y: 7.6 + (n % 3) * 0.3, kind: n % 4 < 2 ? 'star' : 'flake', top: CEIL - 0.6 });
    }
  }

  /* ---- the shops: a small tree and presents in the front corner; a poinsettia on each café table ---- */
  for (const s of P.shops) {
    if (s.wing) continue;
    out.displays.push({ u: s.u0 + 0.85, b: s.b0 + 0.85, y: up, h: 1.5 });
    solid(s.u0 + 0.1, s.u0 + 1.5, s.b0 + 0.2, s.b0 + 1.5, UP, UP + 1.7, 'a shop\'s tree');
    if (s.kind === 'coffee' || s.kind === 'burger' || s.kind === 'pizza') {
      const mu = (s.u0 + s.u1) / 2;
      const fitted = s.u1 - s.u0 - 3;
      for (const q of [-1, 1]) out.poinsettias.push({ u: mu + q * fitted * 0.28, b: s.b0 + 1.9, y: up + 0.75, k: 0.55, on: 'table' });
    }
  }

  /* ---- poinsettias: check-in, the lounge's desk, and by the gate seating ---- */
  for (const isl of P.islands) for (const e of [isl.u0 + 0.45, isl.u1 - 0.45]) out.poinsettias.push({ u: e, b: isl.b + 0.42, y: 1.08, k: 0.7, on: 'check-in' });
  if (P.lounge && P.lounge.desk) out.poinsettias.push({ u: P.lounge.desk.u + 1.25, b: P.lounge.desk.b, y: up + 1.11, k: 0.7, on: 'lounge' });
  for (const g of P.gates) {
    if (g.wing) continue;
    for (const q of g.seats) {
      if (q.row) continue;
      // At the end of the row away from the gate's door, where nothing else stands: not beside a stair's well.
      const left = (q.u0 + q.u1) / 2 < g.link;
      const u = left ? q.u0 - 0.3 : q.u1 + 0.3;
      if (P.holes.some((h) => u > h.u0 - 2.6 && u < h.u1 + 2.6)) continue;
      if (u < cu0 + 2.2 || u > P.lounge.u0 - 2.2) continue;
      out.poinsettias.push({ u, b: q.b, y: up + STAND, k: 1, on: 'seats' });
      solid(left ? u - 0.26 : q.u1, left ? q.u0 : u + 0.26, q.b - 0.26, q.b + 0.26, UP, UP + STAND + 0.6, 'a poinsettia');
    }
  }
  return out;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _c = new THREE.Color();

/** The building's baked light on a face by its normal (look.js Bake.box: top 1, the long sides 0.93, the ends 0.86, underneath 0.74). */
function shade(nx, ny, nz) {
  const side = 0.86 + 0.07 * Math.abs(nx) / (Math.abs(nx) + Math.abs(nz) + 1e-6);
  return ny >= 0 ? side + (1 - side) * ny : side + (0.74 - side) * -ny;
}

/**
 * Meshers' triangles as one geometry for an unlit material: position and colour, the light baked in. `list` is
 * [[mesher, k], ...]: `k` how much of the building's light and shade a part takes (1 all of it, 0 none: flat colour).
 */
function baked(list) {
  let n = 0;
  for (const [M] of list) n += M.p.length;
  const pos = new Float32Array(n);
  const col = new Float32Array(n);
  let o = 0;
  for (const [M, k] of list) {
    pos.set(M.p, o);
    for (let i = 0; i < M.p.length; i += 3) {
      const sh = k > 0 ? 0.9 + (shade(M.n[i], M.n[i + 1], M.n[i + 2]) - 0.9) * k : 1;
      col[o + i] = M.c[i] * sh;
      col[o + i + 1] = M.c[i + 1] * sh;
      col[o + i + 2] = M.c[i + 2] * sh;
    }
    o += M.p.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Build the decorations of the terminal `P` standing at `elev`, all at once: { group, plan, stats, dispose() }. */
export function buildFestive(P, elev, o = {}) {
  const gen = festiveSteps(P, elev, o);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

/**
 * The same, a part at a time: each `yield` is a place to wait for the next frame (interior.js builds the terminal that
 * way, so nothing on the way to the doors is a hitch). Its return value is what buildFestive gives.
 * `o.low`: Low graphics (a simpler tree); `o.pixelRatio`: the renderer's, for the bulbs' fewest pixels.
 */
export function* festiveSteps(P, elev, o = {}) {
  const low = !!o.low;
  const F = P.F;
  const X = (u) => F.x(u);
  const Z = (b) => F.z(P.T.front + b);
  const sz = Math.sign(F.z(1) - F.z(0)) || 1;
  const sx = Math.sign(F.x(1) - F.x(0)) || 1;
  const plan = planFestive(P);
  const M = new Mesher();
  /** The wreaths and the big tree's baubles: baked with a soft light (a third of the building's contrast), so each is one tone. */
  const S = new Mesher();
  const E = new Mesher();
  const B = { pos: [], col: [], bs: [] };
  const rnd = seeded(1225);
  const stats = { trees: 0, baubles: 0, bulbs: 0, garlands: 0, metres: 0, bows: 0, wreaths: 0, ornaments: 0, displays: 0, poinsettias: 0, presents: 0 };
  const bulb = (x, y, z, colour = WARM, bs = 1) => {
    B.pos.push(x, y, z);
    _c.set(colour);
    B.col.push(_c.r, _c.g, _c.b);
    B.bs.push(bs);
    stats.bulbs++;
  };
  /** A box in the plan's frame. */
  const box = (u0, u1, b0, b1, y0, y1, col) => M.box(Math.abs(X(u1) - X(u0)), y1 - y0, Math.abs(Z(b1) - Z(b0)), (X(u0) + X(u1)) / 2, elev + (y0 + y1) / 2, (Z(b0) + Z(b1)) / 2, col);
  /** A geometry at (u, b, y), turned `rz` in its own plane, facing along b (`face` ±1) — or, with `across`, along u. */
  const put = (geo, u, b, y, col, rz = 0, across = false, mesher = M) => {
    _m.makeRotationZ(rz);
    if (across) _m.premultiply(_m2.makeRotationY(Math.PI / 2));
    _m.setPosition(X(u), elev + y, Z(b));
    mesher.add(geo, _m, col);
  };

  /** Where each part's triangles are in the greenery (vertices from..to), for the tests. */
  const parts = {};
  /** ... and in the softly lit part, counted from its own start. */
  const soft = {};
  let mark = 0;
  const part = (name) => {
    parts[name] = [mark, M.p.length / 3];
    mark = M.p.length / 3;
  };

  /* ---- the tree ---- */
  if (plan.tree) {
    const t = plan.tree;
    const st = { baubles: 0, bulbs: 0, trees: 0 };
    tree(M, E, X(t.u), elev + FLOOR, Z(t.b), t.h, rnd, low, st, false, {
      gap: GAP,
      // One in three a light, so the lights round a tier are six metres apart: under one a second at a run.
      every: 3,
      // Most of them red, a red as dark as the green it hangs on and lit as softly as the wreaths: on this green that is
      // a change of colour going by, hardly one of brightness. (A sphere shaded light on top and dark underneath was a
      // highlight going by at every bauble: measured, half of what the tree added at a run.)
      baubles: TREE_BAUBLES,
      baubleMesh: S,
      greens: TREE_GREENS,
      wrap: TREE_WRAP,
      // (Small: a bulb on the big tree is passed closer than one on a wall.)
      bulb: (x, y, z, col) => bulb(x, y, z, col, 0.6),
    });
    stats.trees += st.trees;
    stats.baubles += st.baubles;
    soft.baubles = [0, S.p.length / 3];
    // (No tinsel. A ring round the hem of every tier was tried, gold and then a red as dark as the green: either way seven
    // thin lines crawling along their own edges as you run by, +0.2% of the screen by the probe and more with the
    // baubles — the difference between the tree being over the flash gate's line at a run and under it.)
    // More presents round the foot of it, under the lowest boughs.
    const n = low ? 4 : 9;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.3;
      const s = t.h * (0.05 + 0.02 * ((k * 5) % 3));
      present(M, X(t.u) + Math.cos(a) * t.r * 0.62, elev + FLOOR + t.h * 0.03, Z(t.b) + Math.sin(a) * t.r * 0.62, s, k + 1, low, TREE_WRAP);
      stats.presents++;
    }
    stats.presents += low ? 0 : 3;
  }

  part('tree');
  yield;

  /* ---- garlands: a straight rope of one green, a lighter strand under it, a light every BULB_GAP, a bow every BOW_GAP ---- */
  for (const g of plan.garlands) {
    const len = g.u1 - g.u0;
    const mu = (g.u0 + g.u1) / 2;
    M.box(len, ROPE, ROPE, X(mu), elev + g.y, Z(g.b), GREEN);
    if (!low) {
      _m.makeRotationX(Math.PI / 4).setPosition(X(mu), elev + g.y, Z(g.b));
      M.add(new THREE.BoxGeometry(len, ROPE * 0.96, ROPE * 0.96), _m, GREEN);
      M.box(len, ROPE * 0.6, ROPE * 0.6, X(mu), elev + g.y - ROPE * 0.62, Z(g.b + g.face * 0.02), GREEN_LIGHT);
    }
    const nb = Math.max(1, Math.floor(len / BULB_GAP));
    for (let i = 0; i < nb; i++) bulb(X(g.u0 + (i + 0.5) * (len / nb)), elev + g.y - ROPE * 0.2, Z(g.b + g.face * (ROPE * 0.5 + 0.03)), WARM, 0.9);
    const bows = Math.max(2, Math.round(len / BOW_GAP) + 1);
    for (let i = 0; i < bows; i++) {
      const u = g.u0 + 0.15 + (i / (bows - 1)) * (len - 0.3);
      const b = g.b + g.face * (ROPE * 0.5 + 0.02);
      for (const s of [-1, 1]) {
        put(new THREE.BoxGeometry(0.2, 0.15, 0.03), u + s * 0.11, b, g.y + 0.01, RED, s * 0.3 * sx);
        put(new THREE.BoxGeometry(0.07, 0.3, 0.02), u + s * 0.06, b, g.y - 0.2, RED, s * 0.16 * sx);
      }
      box(u - 0.05, u + 0.05, b - 0.025, b + 0.025, g.y - 0.045, g.y + 0.065, RED);
      stats.bows++;
    }
    stats.garlands++;
    stats.metres += len;
  }

  part('garlands');
  yield;

  /* ---- wreaths: one ring of one green and a red bow (see the note at the top: nothing else on it) ---- */
  let done = 0;
  for (const w of plan.wreaths) {
    if (++done % 16 === 0) yield;
    const tube = w.r * 0.2;
    put(new THREE.TorusGeometry(w.r, tube, low ? 4 : 6, low ? 10 : 14), w.u, w.b + w.face * tube * 0.9, w.y, GREEN, 0, false, S);
    const ob = w.b + w.face * tube * 2;
    for (const s of [-1, 1]) {
      put(new THREE.BoxGeometry(w.r * 0.36, w.r * 0.26, 0.02), w.u + s * w.r * 0.2, ob, w.y - w.r, RED, s * 0.35 * sx, false, S);
      put(new THREE.BoxGeometry(w.r * 0.14, w.r * 0.44, 0.016), w.u + s * w.r * 0.12, ob, w.y - w.r * 1.27, RED, s * 0.2 * sx, false, S);
    }
    put(new THREE.BoxGeometry(w.r * 0.17, w.r * 0.2, 0.03), w.u, ob, w.y - w.r, RED, 0, false, S);
    stats.wreaths++;
  }
  yield;

  /* ---- ornaments hung from the beams: a star (two, crossed) or a snowflake (six arms, twice), on a wire ---- */
  for (const q of plan.ornaments) {
    const x = X(q.u);
    const z = Z(q.b);
    const y = elev + q.y;
    if (q.kind === 'star') {
      star(E, x, y, z, 0.42, 0, 0xf2c14e);
      star(E, x, y, z, 0.42, Math.PI / 2, 0xf2c14e);
    } else {
      for (const across of [false, true]) {
        // (Six plain arms: every barb on an arm is another edge going by.)
        for (let k = 0; k < 3; k++) put(new THREE.BoxGeometry(0.96, 0.07, 0.03), q.u, q.b, q.y, 0xeef2f6, (k * Math.PI) / 3, across);
      }
    }
    // The wire: thin, the ceiling's own tone a shade down, so it is a line and not a stripe.
    M.box(0.025, q.top - q.y - 0.4, 0.025, x, elev + (q.top + q.y + 0.4) / 2, z, 0xb9b3a6);
    stats.ornaments++;
  }

  part('ornaments');
  yield;

  /* ---- the shops' small trees, two presents by each ---- */
  for (const d of plan.displays) {
    if (++done % 8 === 0) yield;
    const st = { baubles: 0, bulbs: 0, trees: 0 };
    tree(M, E, X(d.u), elev + d.y, Z(d.b), d.h, rnd, true, st, false, { bulb: (x, y, z, col) => bulb(x, y, z, col, 0.55) });
    stats.baubles += st.baubles;
    if (!low) {
      present(M, X(d.u + 0.42), elev + d.y, Z(d.b + 0.1), 0.2, stats.displays, false);
      present(M, X(d.u + 0.2), elev + d.y, Z(d.b + 0.42), 0.15, stats.displays + 2, false);
      stats.presents += 2;
    }
    stats.displays++;
  }

  part('displays');
  yield;

  /* ---- poinsettias: a foil-wrapped pot, dark leaves, a rosette of red bracts, a gold eye ---- */
  for (const q of plan.poinsettias) {
    if (++done % 16 === 0) yield;
    const k = q.k;
    const x = X(q.u);
    const z = Z(q.b);
    const y = elev + q.y;
    if (q.on === 'seats') {
      // Its stand: a dark steel column with a wooden top.
      M.box(0.3, STAND - 0.04, 0.3, x, y - STAND / 2 - 0.02, z, 0x3a3f46);
      M.box(0.4, 0.04, 0.4, x, y - 0.02, z, 0xa9835c);
    }
    _m.makeTranslation(x, y + 0.11 * k, z);
    M.add(new THREE.CylinderGeometry(0.15 * k, 0.11 * k, 0.22 * k, low ? 6 : 10), _m, q.on === 'seats' ? 0xc9a24a : 0x9c1620);
    _m.makeTranslation(x, y + 0.3 * k, z);
    M.add(new THREE.ConeGeometry(0.3 * k, 0.2 * k, low ? 6 : 9), _m, 0x245a33);
    _m.makeScale(1, 0.5, 1).setPosition(x, y + 0.36 * k, z);
    M.add(new THREE.IcosahedronGeometry(0.27 * k, 0), _m, GREEN);
    const petals = low ? 4 : 7;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      _m.makeRotationY(-a).multiply(_m2.makeRotationZ(0.32)).setPosition(x + Math.cos(a) * 0.13 * k, y + 0.47 * k, z + Math.sin(a) * 0.13 * k);
      M.add(new THREE.BoxGeometry(0.24 * k, 0.02 * k, 0.11 * k), _m, i % 2 ? 0xc3141f : RED);
    }
    _m.makeTranslation(x, y + 0.5 * k, z);
    M.add(new THREE.IcosahedronGeometry(0.035 * k, 0), _m, GOLD);
    stats.poinsettias++;
  }

  part('poinsettias');
  // (The softly lit part — the wreaths, and the big tree's baubles — is after everything else in the mesh.)
  parts.wreaths = [M.p.length / 3, (M.p.length + S.p.length) / 3];
  for (const k of Object.keys(soft)) parts[k] = [parts.wreaths[0] + soft[k][0], parts.wreaths[0] + soft[k][1]];
  yield;
  stats.metres = Math.round(stats.metres);
  const group = new THREE.Group();
  group.name = 'inside:festive';
  const geos = [baked([[M, 1], [S, 0.3]]), baked([[E, 0]])];
  yield;
  // In the building's own light (interior.js LIT.fit), unlit as the rest of it is: it stands lit at night.
  const mats = [
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, color: 0xfaf3e6 }),
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }),
  ];
  const green = new THREE.Mesh(geos[0], mats[0]);
  green.name = 'festive:greenery';
  const stars = new THREE.Mesh(geos[1], mats[1]);
  stars.name = 'festive:stars';
  for (const m of [green, stars]) {
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    group.add(m);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  pg.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  pg.setAttribute('bs', new THREE.Float32BufferAttribute(B.bs, 1));
  pg.computeBoundingSphere();
  const pm = bulbMaterial(BULB.size, { value: BULB.minPx * Math.min(2, o.pixelRatio || 1) });
  pm.fog = false;
  const bulbs = new THREE.Points(pg, pm);
  bulbs.name = 'festive:bulbs';
  bulbs.frustumCulled = false;
  bulbs.renderOrder = 3;
  group.add(bulbs);
  geos.push(pg);
  mats.push(pm);
  stats.tris = Math.round((geos[0].attributes.position.count + geos[1].attributes.position.count) / 3);
  stats.softTris = S.p.length / 9;
  stats.solids = plan.solids.length;
  return {
    group,
    plan,
    stats,
    parts,
    dispose() {
      if (group.parent) group.parent.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
