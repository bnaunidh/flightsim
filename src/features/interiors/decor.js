/**
 * Christmas inside the 747 and the A380 (the owner: the drop shipped Dec 14, "push christmas";
 * the same day: "work on christmas cabins").
 * Tasteful, and only while the game's own holiday decorations are up
 * (features/festive.js: Settings → Graphics → Holiday decorations, 'auto' is
 * December 1st to January 6th; the interiors themselves are year-round):
 *
 *   GARLAND   along the bins, the WHOLE length of every cabin — down each side
 *             bin's face and each centre bin's — a full rope of green (a
 *             thick strand and a lighter one under it) with a gold ribbon
 *             laid along it, hung straight on hooks; at each hook a red bow
 *             with a red bauble hung from it, and at the front of each run
 *             (where the first build's garland was) one small warm bulb to a
 *             hook and the hooks closer. It stops at every bulkhead and
 *             wherever a galley or a lavatory stands up into the bins.
 *   A TREE    a small one where the plan has a place for it (a `tree` piece:
 *             the 747's first-class table, the A380's bar and its upper-deck
 *             lounge): seven tiers on a trunk, baubles and bulbs round every
 *             tier, a five-pointed star, a red felt skirt with a white edge,
 *             three wrapped presents on it — and, on the bar, a card.
 *   THE GALLEY a pull-out shelf at the worktop of each galley against the
 *             side (the door lobbies', the tail's) with a tray on it: a
 *             gingerbread house, mince pies, three red cups.
 *   GIFTS     a small wrapped present on the ottoman of every first-class
 *             suite, and a present or a card left on the empty seats.
 *   THE CREW  a red neck scarf (scarfGeometry: build.js hangs it on the two
 *             cabin crew; no hats).
 *   THE CARD  "Season's greetings" on the first and business screens
 *             (drawGreeting: build.js draws it on the screens' one canvas)
 *             and along the foot of your own seat-back map.
 * (And two things that are not this file's: the warm Christmas night light is
 * build.js's MOOD.xmas, the snow going by the windows ./window-snow.js.)
 *
 * NO WREATHS in the cabins. They were built and measured (2026-12-14, the
 * flash gate's probe inside tests/features/xmas-interiors.browser.js, the
 * decorations alone on the bare shell): a ring of green at eye height on a
 * bulkhead, beside the way through it, was +0.7% of the screen as you walked
 * by (a swag of garland with a bow there, +0.2%); a ring round a door's
 * window, +0.6% on the A380 and +2.1% on the 747, whose first door is beside
 * the walk from business into first. A ring is light, dark, light, dark going
 * by, and at arm's length that is more changes in a second than the gate
 * allows a decoration to add (+0.5%). The terminal's wreaths are high on its
 * columns and at its gates, across a hall; a cabin has nowhere that far away.
 *
 * FLASH-SAFE: every bulb and the star are STEADY — nothing here blinks,
 * twinkles, chases or changes at all (Reduce flashing, WCAG 2.3.1). Nothing
 * here is stepped from frame to frame: it is built once and shown or hidden.
 * And nothing strobes as
 * you WALK past it either: the rope is one green, and its bows and bulbs are
 * a hook (0.8 m) apart at a run's front and twice that past it, under two a
 * second at a walk, and everything at a hook
 * hangs at the hook's own place along the cabin and is one red (one thing
 * going by, not a row of them); the presents on the seats are few, not in a
 * row, and one tone each — measured on the real
 * pixels by tests/features/xmas-interiors.browser.js, decorations up against
 * decorations down.
 * CHEAP: two meshes (the greenery on the cabin's own lit material, the bulbs
 * on its glow material), built the first time the decorations are up.
 */
import * as THREE from '../../vendor/three.module.js';
import { Mesher } from '../passenger/cabin.js';
import { seeded } from '../passengers/layout.js';
import { GREEN, RED } from '../festive.js';

/**
 * The garland: `length` metres from the front of a run are its FRONT — dressed as the first build's was, a bow, a bauble
 * and a small bulb at every `hook`; past it the rope runs on with a bow and a bauble every `far` and no bulbs (the
 * whole length dressed like the front was a bright regular row going by: measured, +0.53% of the screen walking into
 * first class, the line 0.50%); the rope's thickness.
 */
export const GARLAND = Object.freeze({ length: 2.4, hook: 0.8, far: 1.6, thick: 0.042 });
const BULBS = [0xfff1d6, 0xfff1d6, 0xff5a4a, 0xffc94a, 0x58d68a];
const GREEN_LIGHT = 0x2c6a3c;
/** The garland's own greens: close enough to each other that the rope is one colour as you walk along it. */
const ROPE = [GREEN, 0x21502f, 0x1c4729];
const GOLD = 0xd9a93a;
const CREAM = 0xf1ece0;
const WRAP = [[RED, GOLD], [0x1e5a34, CREAM], [GOLD, RED], [CREAM, RED]];
/** The presents left on seats and ottomans (walked past at arm's length): paper and ribbon of one tone, so each is one thing going by. */
const SOFT_WRAP = [[RED, 0x8c1420], [0x1e5a34, 0x2c6a3c], [GOLD, 0xb8862a], [0x9c1620, RED]];

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();

/**
 * One run of garland along z from `z0` for `len` metres at (x, y), on the bin's face (`side`: which way the aisle is):
 * a full straight rope — a thick strand, a lighter one under it, a gold ribbon along it — and at each hook a bow
 * with a bauble, and a small warm bulb. Straight and even on purpose: a swag, or tufts along it, is an edge that goes
 * up and down past every pixel beside it as you walk the aisle — measured, that flickered. So everything at a hook
 * hangs at the hook's own z.
 */
function garland(M, G, x, y, z0, len, side, low, stats) {
  const th = GARLAND.thick;
  if (low) {
    // (Low: the first build's rope, its three close greens, a length to a hook.)
    const n = Math.max(1, Math.round(len / GARLAND.hook));
    for (let i = 0; i < n; i++) M.box(th, th, len / n + 0.004, x, y, z0 + (i + 0.5) * (len / n), ROPE[i % 3]);
  } else {
    // ONE green from end to end, and one length of it: round (the same strand again, turned an eighth), a lighter strand
    // under it, a gold ribbon along it. (Three greens along it measured as a dotted line going by.)
    const zc = z0 + len / 2;
    M.box(th, th, len + 0.004, x, y, zc, GREEN);
    _m.makeRotationZ(Math.PI / 4).setPosition(x, y, zc);
    M.add(new THREE.BoxGeometry(th * 0.96, th * 0.96, len + 0.004), _m, GREEN);
    M.box(th * 0.7, th * 0.7, len, x + side * 0.004, y - th * 0.62, zc, GREEN_LIGHT);
    M.box(0.012, 0.012, len, x - side * (th * 0.5 + 0.004), y + th * 0.2, zc, GOLD);
  }
  const ax = x - side * (th * 0.5 + 0.012);
  // The hooks: a hook apart along the front, `far` apart past it.
  const hooks = [];
  for (let z = z0; z <= z0 + Math.min(len, GARLAND.length) + 1e-6; z += GARLAND.hook) hooks.push([z, true]);
  for (let z = z0 + GARLAND.length + GARLAND.far; z <= z0 + len + 1e-6; z += GARLAND.far) hooks.push([z, false]);
  for (const [z, front] of hooks) {
    // At each hook, ONE thing of ONE red going by: the bow (two loops, the knot, the tails, no gap between them along the
    // cabin) and a bauble of the same red hung from its tails. Two hooks pass a second at a walk; a hook that is several
    // things of different brightness (a darker knot, a gold bauble beside the red one, a second bulb) is several changes
    // at each, and over the flash gate's line: measured, the first cut of this added 1.05% of the screen, the limit 0.50%.
    for (const s of [-1, 1]) M.box(0.02, 0.045, 0.055, ax, y + 0.008, z + s * 0.03, RED);
    M.box(0.028, 0.03, 0.026, ax - side * 0.004, y + 0.008, z, RED);
    if (!low) {
      M.box(0.014, 0.075, 0.044, ax, y - 0.042, z, RED);
      _m.makeTranslation(ax, y - 0.092, z);
      M.add(new THREE.IcosahedronGeometry(0.024, 0), _m, RED);
      stats.baubles++;
    }
    stats.bows++;
    if (!front) continue;
    // And one small warm bulb, tucked under the rope where the first build had it.
    G.box(0.02, 0.02, 0.02, x, y - 0.035 - (low ? 0 : th * 0.5), z, 0xfff1d6);
    stats.bulbs++;
  }
  stats.garlands++;
  stats.metres += len;
}

/** A wrapped present, `s` across, standing at (x, y, z): the box, a ribbon round it both ways (`wrap`: its papers and ribbons, [[paper, ribbon], ...]). */
export function present(M, x, y, z, s, k, low, wrap = WRAP) {
  const [paper, ribbon] = wrap[k % wrap.length];
  M.box(s * 1.2, s, s, x, y + s / 2, z, paper);
  if (low) return;
  M.box(s * 1.22, s * 1.02, s * 0.2, x, y + s / 2, z, ribbon);
  M.box(s * 0.24, s * 1.02, s * 1.02, x, y + s / 2, z, ribbon);
}

/** A card standing open at (x, y, z): two leaves (cream outside, red inside) and a gold seal. */
function card(M, x, y, z, h = 0.11) {
  for (const s of [-1, 1]) {
    _m.makeRotationX(s * 0.3).setPosition(x, y + h / 2, z + s * 0.014);
    M.add(new THREE.BoxGeometry(h * 0.72, h, 0.003), _m, s > 0 ? CREAM : 0x8c1420);
  }
  M.box(h * 0.27, h * 0.27, 0.002, x, y + h * 0.55, z - 0.034, GOLD);
}

/**
 * The galley's Christmas: a pull-out shelf at the worktop of one bay with a tray on it — a gingerbread house (iced
 * roof, a door), four mince pies, three red cups. `at(u, out)` is the galley face's own frame (furniture.js galley()):
 * `u` along the face, `out` proud of it; `axis` which way the face runs. The shelf comes out no further than a walker's
 * own radius, so nobody's eye is ever over it or in it.
 */
function galleySpread(M, at, axis, u, y, w, stats) {
  const b = (bw, bh, bt, du, dy, out, col) => {
    const q = at(u + du, out);
    if (axis === 'z') M.box(bw, bh, bt, q[0], y + dy, q[1], col);
    else M.box(bt, bh, bw, q[0], y + dy, q[1], col);
  };
  const c = (r, h, du, dy, out, col, seg = 8) => {
    const q = at(u + du, out);
    _m.makeTranslation(q[0], y + dy, q[1]);
    M.add(new THREE.CylinderGeometry(r, r, h, seg), _m, col);
  };
  // The shelf and the tray on it.
  b(w, 0.016, 0.19, 0, -0.008, 0.095, 0xb4bbc1);
  b(w - 0.04, 0.008, 0.16, 0, 0.004, 0.098, 0x8c1420);
  // The gingerbread house: walls, an iced roof of two leaves, a door.
  const hx = -w * 0.26;
  b(0.085, 0.055, 0.07, hx, 0.036, 0.1, 0xa8703a);
  for (const s of [-1, 1]) {
    const q = at(u + hx + s * 0.024, 0.1);
    _m.makeRotationZ(s * -0.72);
    if (axis !== 'z') _m.premultiply(_m2.makeRotationY(Math.PI / 2));
    _m.setPosition(q[0], y + 0.078, q[1]);
    M.add(new THREE.BoxGeometry(0.066, 0.01, 0.084), _m, CREAM);
  }
  b(0.02, 0.032, 0.004, hx, 0.024, 0.137, 0x6a3f1c);
  // Mince pies: a pastry case, a darker lid, a dusting.
  for (const [du, out] of [[0.0, 0.07], [0.055, 0.075], [0.027, 0.125], [0.082, 0.13]]) {
    c(0.021, 0.016, du, 0.016, out, 0xd9b072);
    c(0.015, 0.004, du, 0.026, out, 0xf3ead8, 6);
  }
  // Three red cups.
  for (let k = 0; k < 3; k++) c(0.019, 0.05, w * 0.3 + (k - 1) * 0.045, 0.033, 0.06 + (k % 2) * 0.05, RED);
  stats.spreads++;
}

/** The crew's scarf (a standing person's own frame: passenger/cabin.js standingPersonGeometry, facing -z): a band of red round the neck, the knot and a short tail. */
export function scarfGeometry(low = false) {
  const S = new Mesher();
  S.box(0.135, 0.05, 0.135, 0, 1.5, 0, RED, low ? 0 : 0.02, low ? 0 : 1);
  S.box(0.05, 0.045, 0.03, 0.035, 1.475, -0.075, RED);
  S.box(0.055, 0.15, 0.016, 0.045, 1.385, -0.112, 0x9c1620);
  return S.geometry();
}

/** A five-pointed star (two faces) of radius r, facing along z, turned `ry` about the vertical. (Also the terminal's: features/terminal/festive.js.) */
export function star(G, x, y, z, r, ry, col) {
  const c = new THREE.Color(col);
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const ang = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    pts.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
  }
  for (const face of [1, -1]) {
    for (let i = 0; i < 10; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 10];
      for (const q of face > 0 ? [[0, 0], a, b] : [[0, 0], b, a]) {
        G.p.push(x + q[0] * cs, y + q[1], z - q[0] * sn);
        G.n.push(sn * face, 0, cs * face);
        G.c.push(c.r, c.g, c.b);
      }
    }
  }
}

/**
 * A tree, `h` tall, standing at (x, y, z): a red felt skirt with a white edge, a trunk, tiers of green,
 * baubles and bulbs round every tier, a star; three wrapped presents on the skirt (and a card, with `withCard`).
 * The cabins' small ones, and the terminal hall's big one (features/terminal/festive.js), which asks with `o`:
 *   gap     metres between the ornaments round a tier (a big tree walked past: few enough to a row that they go by
 *           under three a second), not the cabin's count;
 *   bulb    (x, y, z, colour) takes each bulb instead of a glowing cube in G (the terminal's are points);
 *   every   one ornament in this many is a bulb, the rest baubles (the cabins': every other one);
 *   baubles the baubles' colours; baubleMesh a Mesher of their own for them (the terminal lights them more softly);
 *   greens  the tiers' greens, in turn (the cabins': a dark and a lighter one);
 *   wrap    the presents' papers and ribbons (present()).
 */
export function tree(M, G, x, y, z, h, rnd, low, stats, withCard, o = {}) {
  const tiers = low ? 3 : 7;
  const R = h * 0.3;
  // The skirt.
  _m.makeTranslation(x, y + h * 0.02, z);
  M.add(new THREE.CylinderGeometry(h * 0.05, R * 0.98, h * 0.04, low ? 8 : 18), _m, 0x9c1620);
  if (!low) {
    _m.makeTranslation(x, y + 0.004, z);
    M.add(new THREE.CylinderGeometry(R, R, 0.008, 18), _m, 0xf1ece0);
  }
  _m.makeTranslation(x, y + h * 0.09, z);
  M.add(new THREE.CylinderGeometry(h * 0.022, h * 0.03, h * 0.14, 6), _m, 0x4a3324);
  const base = y + h * 0.13;
  const body = h * 0.8;
  const BAUBLE = o.baubles || [RED, GOLD, 0xd9dde2, RED, GOLD];
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const r = R * 0.94 * (1 - f * 0.82);
    const th = (body / tiers) * 1.9;
    const ty = base + (body * i) / tiers + th / 2;
    _m.makeTranslation(x, ty, z);
    M.add(new THREE.ConeGeometry(r, th, low ? 8 : 14), _m, o.greens ? o.greens[i % o.greens.length] : i % 2 ? GREEN_LIGHT : GREEN);
    // Baubles and bulbs round the tier's skirt.
    const br = r * 0.8;
    const n = o.gap ? Math.max(3, Math.floor((Math.PI * 2 * br) / o.gap)) : low ? 3 : Math.max(4, Math.round(r * 30));
    for (let j = 0; j < n; j++) {
      const ang = (j / n) * Math.PI * 2 + i * 0.7;
      const by = ty - th * 0.38;
      if (j % (o.every || 2)) {
        _m.makeTranslation(x + Math.cos(ang) * br, by, z + Math.sin(ang) * br);
        (o.baubleMesh || M).add(new THREE.SphereGeometry(h * 0.024, low ? 5 : 8, low ? 4 : 6), _m, BAUBLE[(i + j) % BAUBLE.length]);
        stats.baubles++;
      } else {
        const col = BULBS[Math.floor(rnd() * BULBS.length)];
        if (o.bulb) o.bulb(x + Math.cos(ang) * br, by + 0.01, z + Math.sin(ang) * br, col);
        else G.box(h * 0.02, h * 0.02, h * 0.02, x + Math.cos(ang) * br, by + 0.01, z + Math.sin(ang) * br, col);
        stats.bulbs++;
      }
    }
  }
  // The star: steady. Two, crossed, so it is a star from the aisle and from the side.
  const sy = base + body + h * 0.085;
  star(G, x, sy, z, h * 0.07, 0, 0xffe27a);
  star(G, x, sy, z, h * 0.07, Math.PI / 2, 0xffe27a);
  stats.trees++;
  if (low) return;
  // Three presents on the skirt, each tied with a ribbon.
  for (let k = 0; k < 3; k++) {
    const ang = [0.5, 2.6, -1.5][k];
    present(M, x + Math.cos(ang) * R * 0.72, y + h * 0.03, z + Math.sin(ang) * R * 0.5, h * (0.075 + k * 0.012), k, false, o.wrap);
  }
  // A card standing open beside it.
  if (withCard) card(M, x + R * 1.25, y, z);
}

/** Where the cabins on a deck start: the deck's front and every bulkhead between two cabins. */
export function cabinFronts(plan, deckId) {
  const d = plan.decks[deckId];
  const zs = [d.zf, ...plan.pieces.filter((p) => p.kind === 'bulkhead' && p.deck === deckId && !p.front).map((p) => p.z)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < zs.length; i++) {
    const z0 = zs[i] + 0.25;
    const end = Math.min(i + 1 < zs.length ? zs[i + 1] - 0.3 : d.zr - 1.2, z0 + GARLAND.length);
    if (end - z0 >= GARLAND.hook) out.push({ z0, len: Math.floor((end - z0) / GARLAND.hook) * GARLAND.hook });
  }
  return out;
}

/** Where the plan stands a tree: [{ deck, x, y, z, h }]. */
export function treeSpots(plan) {
  const out = [];
  for (const p of plan.pieces) {
    if (!p.tree) continue;
    const d = plan.decks[p.deck];
    const h = typeof p.tree === 'number' ? p.tree : 0.9;
    if (p.kind === 'bar') {
      const dz = p.face === 'z+' ? 1 : -1;
      const zf = dz > 0 ? p.z1 : p.z0;
      out.push({ deck: p.deck, x: (p.x0 + p.x1) / 2 - (p.x1 - p.x0) * 0.25, y: d.y + 1.06, z: zf - dz * 0.21, h, kind: p.kind });
    } else out.push({ deck: p.deck, x: (p.x0 + p.x1) / 2, y: d.y + 0.81, z: (p.z0 + p.z1) / 2, h, kind: p.kind });
  }
  return out;
}

/** The pieces that stand from the floor to the ceiling (plan.js piece(): everything but these). */
const LOW_PIECE = new Set(['suite', 'pod', 'bar', 'sofa', 'table', 'bulkhead']);

/**
 * Where a garland runs along the bins of a deck at `x` (a side bin's lip, or a centre bin's face with `centre`): the
 * whole deck, less every bulkhead, every galley or lavatory that stands up into the bins there and — the centre bins —
 * every stairwell through them. [{ z0, len }], each a whole number of hooks long.
 */
export function garlandRuns(plan, deckId, x, centre = false) {
  const d = plan.decks[deckId];
  const gaps = [];
  for (const p of plan.pieces) {
    if (p.deck !== deckId) continue;
    if (p.kind === 'bulkhead') gaps.push([p.z - 0.25, p.z + 0.25]);
    else if (!LOW_PIECE.has(p.kind) && x > p.x0 - 0.1 && x < p.x1 + 0.1) gaps.push([p.z0 - 0.2, p.z1 + 0.2]);
  }
  if (centre) for (const st of plan.stairs) if (st.lower === deckId && !st.corridor) gaps.push([st.z0 - 0.2, st.z1 + 0.2]);
  gaps.sort((a, b) => a[0] - b[0]);
  const out = [];
  const run = (a, b) => {
    if (b - a >= GARLAND.hook) out.push({ z0: a, len: Math.floor((b - a) / GARLAND.hook + 1e-6) * GARLAND.hook });
  };
  let at = d.zf + 0.25;
  const end = d.zr - 1.2;
  for (const [a, b] of gaps) {
    if (b <= at) continue;
    if (a >= end) break;
    if (a > at) run(at, a);
    at = Math.max(at, b);
  }
  if (at < end) run(at, end);
  return out;
}

/** Does this piece stand against the fuselage's side (out past the outer aisle), not between the aisles? */
export function bySide(p, d) {
  return p.face !== 'both' && Math.max(Math.abs(p.x0), Math.abs(p.x1)) > Math.max(...d.aisles.map(Math.abs)) + 0.6;
}

/**
 * Where a galley's Christmas tray is: one on each galley that stands against the fuselage's side (the galleys of the
 * door lobbies and the tail), on the bay of its face that has drawers over the worktop. [{ deck, at, axis, u, w, y }].
 * Not on a galley between the aisles: its faces are an arm's length from somebody walking the cabin's length, and a
 * tray of small bright things going by that close was, by the probe, +0.4% of the screen on the 747 (whose first one
 * is beside the walk from business into first) — with the garland, over the gate's line.
 */
export function spreadSpots(plan) {
  const out = [];
  for (const p of plan.pieces) {
    if (p.kind !== 'galley') continue;
    const d = plan.decks[p.deck];
    if (!bySide(p, d)) continue;
    const f = p.face === 'both' ? 'z+' : p.face;
    const alongX = f === 'z+' || f === 'z-';
    const u0 = (alongX ? p.x0 : p.z0) + 0.03;
    const u1 = (alongX ? p.x1 : p.z1) - 0.03;
    const gw = u1 - u0;
    const n = Math.max(2, Math.round(gw / 0.32));
    // (furniture.js galleyFace: bay i is two ovens, a coffee maker, drawers, and round again. The drawers' bay, or the last.)
    let i = n - 1;
    for (let k = 0; k < n; k++) if (k % 4 === 3) i = k;
    if (i % 4 === 2 && i > 0) i--;
    const at = f === 'z+' ? (u, o) => [u, p.z1 + o] : f === 'z-' ? (u, o) => [u, p.z0 - o] : f === 'x+' ? (u, o) => [p.x1 + o, u] : (u, o) => [p.x0 - o, u];
    out.push({ deck: p.deck, at, axis: alongX ? 'z' : 'x', u: u0 + ((i + 0.5) / n) * gw, w: Math.min(0.34, gw / n - 0.02), y: d.y + 1.006 });
  }
  return out;
}

/** The ottoman of every first-class suite (furniture.js suite(): under its screen), where its present is left. [{ deck, x, y, z }]. */
export function suiteGifts(plan) {
  const out = [];
  const t = 0.05;
  for (const p of plan.pieces) {
    if (p.kind !== 'suite') continue;
    const d = plan.decks[p.deck];
    const w = p.x1 - p.x0;
    const ax = p.open < 0 ? p.x0 : p.x1;
    const centre = Math.abs((p.x0 + p.x1) / 2) < 1.1;
    const cw = centre ? 0.2 : Math.min(0.34, w * 0.21);
    const cu = centre ? w - t - cw / 2 : w - cw / 2;
    const us = (t + (cu - cw / 2)) / 2;
    out.push({ deck: p.deck, x: ax - p.open * us, y: d.y + 0.38, z: p.z0 + t + 0.21 });
  }
  return out;
}

/**
 * The empty seats of a deck's cabin, each left something — a present, or every third a card: never your own seat,
 * never two side by side. (A flight is nearly full, so this is a seat here and there; on a full one there are none.)
 * [{ x, y, z, card }].
 */
export function seatGifts(cabin) {
  const out = [];
  const ncol = cabin.cols.seats.length;
  const taken = new Set(cabin.taken || []);
  let last = -9;
  for (let r = 0; r < cabin.rows; r++) {
    if (!cabin.rowOk(r)) continue;
    for (let c = 0; c < ncol; c++) {
      const i = r * ncol + c;
      if (taken.has(i) || i === cabin.seatIndex || i - last < 2) continue;
      last = i;
      out.push({ x: cabin.cols.seats[c].x, y: cabin.y0 + 0.5, z: cabin.zOf(r) - 0.02, card: out.length % 3 === 2 });
    }
  }
  return out;
}

/** The decorations of an interior (build.js Interior): { root, stats, dispose() }. */
export function buildDecor(I) {
  const plan = I.plan;
  const low = !!I.low;
  const M = new Mesher();
  const G = new Mesher();
  const rnd = seeded(2412);
  const stats = { garlands: 0, bows: 0, bulbs: 0, trees: 0, baubles: 0, fronts: 0, metres: 0, spreads: 0, gifts: 0, cards: 0 };
  for (const [id, cabin] of [['main', I], ['upper', I.upper]]) {
    const centre = cabin.cab.wide && cabin.cols.aisles.length === 2 ? cabin.centerBin() : null;
    stats.fronts += cabinFronts(plan, id).length;
    // Down each side bin's lip, the whole cabin.
    for (const s of [-1, 1]) {
      const x = s * (cabin.binIn - 0.06);
      for (const f of garlandRuns(plan, id, x)) garland(M, G, x, cabin.binLow + 0.27, f.z0, f.len, s, low, stats);
    }
    // And each face of the centre bins, where a stairwell has not taken them.
    if (centre) {
      for (const s of [-1, 1]) {
        const x = s * (centre.x + 0.06);
        for (const f of garlandRuns(plan, id, x, true)) garland(M, G, x, centre.low + 0.27, f.z0, f.len, -s, low, stats);
      }
    }
    // Something left on a few of the empty seats (not on Low: its seats are plain boxes).
    if (!low && cabin.cols && cabin.taken) {
      for (const g of seatGifts(cabin)) {
        if (g.card) {
          card(M, g.x, g.y, g.z, 0.1);
          stats.cards++;
        } else {
          present(M, g.x, g.y, g.z, 0.11, stats.gifts, false, SOFT_WRAP);
          stats.gifts++;
        }
      }
    }
  }
  for (const t of treeSpots(plan)) tree(M, G, t.x, t.y, t.z, t.h, rnd, low, stats, t.kind === 'bar');
  if (!low) {
    for (const q of spreadSpots(plan)) galleySpread(M, q.at, q.axis, q.u, q.y, q.w, stats);
    for (const g of suiteGifts(plan)) {
      present(M, g.x, g.y, g.z, 0.12, stats.gifts + 1, false, SOFT_WRAP);
      stats.gifts++;
    }
  }
  stats.metres = Math.round(stats.metres);
  const root = new THREE.Group();
  root.name = 'interior: holiday decorations';
  const geos = [M.geometry(), G.geometry()];
  const a = new THREE.Mesh(geos[0], I.mat);
  a.name = 'interior: garland and trees';
  const b = new THREE.Mesh(geos[1], I.glowMat);
  b.name = 'interior: holiday bulbs';
  for (const m of [a, b]) {
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    root.add(m);
  }
  stats.tris = Math.round((geos[0].attributes.position.count + geos[1].attributes.position.count) / 3);
  return {
    root,
    stats,
    dispose() {
      if (root.parent) root.parent.remove(root);
      for (const g of geos) g.dispose();
    },
  };
}

/** The screens' card while the decorations are up: "Season's greetings", a tree with its baubles and a star, holly in the corner. Drawn once; nothing moves. */
export function drawGreeting(g, x, y, w, h) {
  g.fillStyle = '#123f27';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#8c1420';
  g.fillRect(x, y, w, 14);
  g.fillRect(x, y + h - 14, w, 14);
  // The rule under each band: an old gold, four pixels. (It was a bright gold line three pixels thin, and there was a
  // fine frame inside the bands and eight small bright baubles: this card is on forty screens you walk towards, and by
  // the flash gate's probe those hairlines and dots were a quarter of what the business cabins measured walking
  // forward. So: no frame, a duller and thicker rule, fewer and larger baubles, most of them red — red on this green
  // is a change of colour, hardly one of brightness.)
  g.fillStyle = '#8f6f2c';
  g.fillRect(x, y + 14, w, 4);
  g.fillRect(x, y + h - 18, w, 4);
  // The tree, left: four tiers, baubles, a trunk, a star.
  const tx = x + w * 0.16;
  const ty = y + h * 0.5;
  const path = typeof g.beginPath === 'function' && typeof g.moveTo === 'function';
  if (path) {
    for (let i = 0; i < 4; i++) {
      const top = ty - 82 + i * 30;
      const half = 24 + i * 13;
      g.fillStyle = i % 2 ? '#2c8a4a' : '#267a41';
      g.beginPath();
      g.moveTo(tx, top);
      g.lineTo(tx + half, top + 50);
      g.lineTo(tx - half, top + 50);
      g.closePath();
      g.fill();
    }
    if (typeof g.arc === 'function') {
      const B = [[-10, -28, '#c8202c'], [12, -4, '#c8202c'], [-22, 16, '#c8202c'], [20, 30, '#d9a93a'], [-34, 46, '#c8202c'], [32, 50, '#c8202c'], [0, 50, '#d9a93a']];
      for (const [bx, by, col] of B) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(tx + bx, ty + by, 6, 0, Math.PI * 2);
        g.fill();
      }
      // Holly in the far corner: two leaves and three berries.
      const hx = x + w - 44;
      const hy = y + 50;
      g.fillStyle = '#2c8a4a';
      for (const s of [-1, 1]) {
        g.beginPath();
        if (typeof g.ellipse === 'function') g.ellipse(hx + s * 13, hy + 4, 15, 6, s * 0.5, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#c8202c';
      for (const [bx, by] of [[-4, -2], [4, -2], [0, 5]]) {
        g.beginPath();
        g.arc(hx + bx, hy + by, 3.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    // The star.
    g.fillStyle = '#ffe27a';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? 5 : 12;
      const px = tx + Math.cos(ang) * rr;
      const py = ty - 88 + Math.sin(ang) * rr;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#5a3a22';
  g.fillRect(tx - 7, ty + 58, 14, 18);
  if (typeof g.fillText !== 'function') return;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff4dc';
  g.font = 'bold 54px Georgia, "Times New Roman", serif';
  g.fillText('Season’s', x + w * 0.62, y + h * 0.36);
  g.fillText('greetings', x + w * 0.62, y + h * 0.6);
  g.font = '600 22px "Titillium Web", Arial, sans-serif';
  g.fillStyle = '#ffd98a';
  g.fillText('from all of your crew', x + w * 0.62, y + h * 0.82);
}
