/**
 * Christmas inside the 747 and the A380 (the owner: the drop shipped Dec 14, "push christmas").
 * Tasteful, and only while the game's own holiday decorations are up
 * (features/festive.js: Settings → Graphics → Holiday decorations, 'auto' is
 * December 1st to January 6th; the interiors themselves are year-round):
 *
 *   GARLAND   along the bins at the front of each cabin — down each side
 *             bin's face and each centre bin's — a full rope of green (a
 *             thick strand and a lighter one under it) with a gold ribbon
 *             laid along it, hung straight on hooks; at each hook a red bow
 *             with a red bauble hung from it, and one small warm bulb.
 *   A TREE    a small one where the plan has a place for it (a `tree` piece:
 *             the 747's first-class table, the A380's bar and its upper-deck
 *             lounge): seven tiers on a trunk, baubles and bulbs round every
 *             tier, a five-pointed star, a red felt skirt with a white edge,
 *             three wrapped presents on it — and, on the bar, a card.
 *   THE CARD  "Season's greetings" on the first and business screens
 *             (drawGreeting: build.js draws it on the screens' one canvas)
 *             and along the foot of your own seat-back map.
 *
 * FLASH-SAFE: every bulb and the star are STEADY — nothing here blinks,
 * twinkles, chases or changes at all (Reduce flashing, WCAG 2.3.1). There is
 * no update(): it is built once and shown or hidden. And nothing strobes as
 * you WALK past it either: the rope is one green, and its bows and bulbs are
 * a hook (0.8 m) apart, under two a second at a walk, and everything at a hook
 * hangs at the hook's own place along the cabin and is one red (one thing
 * going by, not a row of them) — measured on the real
 * pixels by tests/features/xmas-interiors.browser.js, decorations up against
 * decorations down.
 * CHEAP: two meshes (the greenery on the cabin's own lit material, the bulbs
 * on its glow material), built the first time the decorations are up.
 */
import * as THREE from '../../vendor/three.module.js';
import { Mesher } from '../passenger/cabin.js';
import { seeded } from '../passengers/layout.js';
import { GREEN, RED } from '../festive.js';

/** Metres of garland from the front of a cabin, the hooks' spacing and the rope's thickness. */
export const GARLAND = Object.freeze({ length: 2.4, hook: 0.8, thick: 0.042 });
const BULBS = [0xfff1d6, 0xfff1d6, 0xff5a4a, 0xffc94a, 0x58d68a];
const GREEN_LIGHT = 0x2c6a3c;
/** The garland's own greens: close enough to each other that the rope is one colour as you walk along it. */
const ROPE = [GREEN, 0x21502f, 0x1c4729];
const GOLD = 0xd9a93a;

const _m = new THREE.Matrix4();

/**
 * One run of garland along z from `z0` for `len` metres at (x, y), on the bin's face (`side`: which way the aisle is):
 * a full straight rope — a thick strand, a lighter one under it, a gold ribbon along it — and at each hook a bow
 * with a bauble, and a small warm bulb. Straight and even on purpose: a swag, or tufts along it, is an edge that goes
 * up and down past every pixel beside it as you walk the aisle — measured, that flickered. So everything at a hook
 * hangs at the hook's own z.
 */
function garland(M, G, x, y, z0, len, side, low, stats) {
  const seg = low ? 0.4 : 0.2;
  const n = Math.max(1, Math.round(len / seg));
  const th = GARLAND.thick;
  for (let i = 0; i < n; i++) {
    const zc = z0 + (i + 0.5) * (len / n);
    // (Low: the first build's rope, its three close greens. Otherwise ONE green from end to end: round, its facets
    // catch the light differently, and three greens along it measured as a dotted line going by.)
    M.box(th, th, len / n + 0.004, x, y, zc, low ? ROPE[i % 3] : GREEN);
    if (low) continue;
    // The same strand turned an eighth: the rope is round, not square.
    _m.makeRotationZ(Math.PI / 4).setPosition(x, y, zc);
    M.add(new THREE.BoxGeometry(th * 0.96, th * 0.96, len / n + 0.004), _m, GREEN);
  }
  if (!low) {
    M.box(th * 0.7, th * 0.7, len, x + side * 0.004, y - th * 0.62, z0 + len / 2, GREEN_LIGHT);
    M.box(0.012, 0.012, len, x - side * (th * 0.5 + 0.004), y + th * 0.2, z0 + len / 2, GOLD);
  }
  const ax = x - side * (th * 0.5 + 0.012);
  for (let z = z0; z <= z0 + len + 1e-6; z += GARLAND.hook) {
    // At each hook, ONE thing of ONE red going by: the bow (two loops, the knot, the tails, no gap between them along the
    // cabin) and a bauble of the same red hung from its tails. Two hooks pass a second at a walk; a hook that is several
    // things of different brightness (a darker knot, a gold bauble beside the red one, a second bulb) is several changes
    // at each, and over the flash gate's line: measured, the first cut of this added 1.05% of the screen, the limit 0.50%.
    for (const s of [-1, 1]) M.box(0.02, 0.045, 0.055, ax, y + 0.008, z + s * 0.03, RED);
    M.box(0.028, 0.03, 0.026, ax - side * 0.004, y + 0.008, z, RED);
    if (!low) {
      M.box(0.014, 0.075, 0.044, ax, y - 0.042, z, RED);
      _m.makeTranslation(ax, y - 0.092, z);
      M.add(new THREE.SphereGeometry(0.022, 6, 4), _m, RED);
      stats.baubles++;
    }
    stats.bows++;
    // And one small warm bulb, tucked under the rope where the first build had it.
    G.box(0.02, 0.02, 0.02, x, y - 0.035 - (low ? 0 : th * 0.5), z, 0xfff1d6);
    stats.bulbs++;
  }
  stats.garlands++;
}

/** A five-pointed star (two faces) of radius r, facing along z, turned `ry` about the vertical. */
function star(G, x, y, z, r, ry, col) {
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
 * A small tree, `h` tall, standing at (x, y, z): a red felt skirt with a white edge, a trunk, tiers of green,
 * baubles and bulbs round every tier, a star; three wrapped presents on the skirt (and a card, with `card`).
 */
function tree(M, G, x, y, z, h, rnd, low, stats, card) {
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
  const BAUBLE = [RED, GOLD, 0xd9dde2, RED, GOLD];
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const r = R * 0.94 * (1 - f * 0.82);
    const th = (body / tiers) * 1.9;
    const ty = base + (body * i) / tiers + th / 2;
    _m.makeTranslation(x, ty, z);
    M.add(new THREE.ConeGeometry(r, th, low ? 8 : 14), _m, i % 2 ? GREEN_LIGHT : GREEN);
    // Baubles and bulbs round the tier's skirt.
    const n = low ? 3 : Math.max(4, Math.round(r * 30));
    for (let j = 0; j < n; j++) {
      const ang = (j / n) * Math.PI * 2 + i * 0.7;
      const br = r * 0.8;
      const by = ty - th * 0.38;
      if (j % 2) {
        _m.makeTranslation(x + Math.cos(ang) * br, by, z + Math.sin(ang) * br);
        M.add(new THREE.SphereGeometry(h * 0.024, low ? 5 : 8, low ? 4 : 6), _m, BAUBLE[(i + j) % BAUBLE.length]);
        stats.baubles++;
      } else {
        G.box(h * 0.02, h * 0.02, h * 0.02, x + Math.cos(ang) * br, by + 0.01, z + Math.sin(ang) * br, BULBS[Math.floor(rnd() * BULBS.length)]);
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
  const GIFT = [[RED, GOLD], [0x1e5a34, 0xf1ece0], [GOLD, RED]];
  for (let k = 0; k < 3; k++) {
    const ang = [0.5, 2.6, -1.5][k];
    const s = h * (0.075 + k * 0.012);
    const gx = x + Math.cos(ang) * R * 0.72;
    const gz = z + Math.sin(ang) * R * 0.5;
    const gy = y + h * 0.03 + s / 2;
    M.box(s * 1.2, s, s, gx, gy, gz, GIFT[k][0]);
    M.box(s * 1.22, s * 1.02, s * 0.2, gx, gy, gz, GIFT[k][1]);
    M.box(s * 0.24, s * 1.02, s * 1.02, gx, gy, gz, GIFT[k][1]);
  }
  if (card) {
    // A card standing open beside it.
    const cx = x + R * 1.25;
    for (const s of [-1, 1]) {
      _m.makeRotationX(s * 0.3).setPosition(cx, y + 0.055, z + s * 0.014);
      M.add(new THREE.BoxGeometry(0.08, 0.11, 0.003), _m, s > 0 ? 0xf1ece0 : 0x8c1420);
    }
    M.box(0.03, 0.03, 0.002, cx, y + 0.06, z - 0.034, GOLD);
  }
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

/** The decorations of an interior (build.js Interior): { root, stats, dispose() }. */
export function buildDecor(I) {
  const plan = I.plan;
  const low = !!I.low;
  const M = new Mesher();
  const G = new Mesher();
  const rnd = seeded(2412);
  const stats = { garlands: 0, bows: 0, bulbs: 0, trees: 0, baubles: 0, fronts: 0 };
  for (const [id, cabin] of [['main', I], ['upper', I.upper]]) {
    const cuts = plan.stairs.filter((s) => s.lower === id && !s.corridor);
    const centre = cabin.cab.wide && cabin.cols.aisles.length === 2 ? cabin.centerBin() : null;
    for (const f of cabinFronts(plan, id)) {
      stats.fronts++;
      // Down each side bin's lip.
      for (const s of [-1, 1]) garland(M, G, s * (cabin.binIn - 0.06), cabin.binLow + 0.27, f.z0, f.len, s, low, stats);
      // And each face of the centre bins, where a stairwell has not taken them.
      if (centre && !cuts.some((c) => c.z1 > f.z0 && c.z0 < f.z0 + f.len)) {
        for (const s of [-1, 1]) garland(M, G, s * (centre.x + 0.06), centre.low + 0.27, f.z0, f.len, -s, low, stats);
      }
    }
  }
  for (const t of treeSpots(plan)) tree(M, G, t.x, t.y, t.z, t.h, rnd, low, stats, t.kind === 'bar');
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
