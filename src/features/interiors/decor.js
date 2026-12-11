/**
 * Christmas inside the 747 and the A380 (the owner: the drop ships Dec 24/25).
 * Tasteful, and only while the game's own holiday decorations are up
 * (features/festive.js: Settings → Graphics → Holiday decorations, 'auto' is
 * December 1st to January 6th; the interiors themselves are year-round):
 *
 *   GARLAND   along the bins at the front of each cabin — down each side
 *             bin's face and each centre bin's — a rope of green hung
 *             straight on hooks, a red bow and one small warm bulb at each.
 *   A TREE    a small one where the plan has a place for it (a `tree` piece:
 *             the 747's first-class table, the A380's bar and its upper-deck
 *             lounge): tiers, baubles, a star.
 *   THE CARD  "Season's greetings" on the first and business screens
 *             (drawGreeting: build.js draws it on the screens' one canvas)
 *             and along the foot of your own seat-back map.
 *
 * FLASH-SAFE: every bulb and the star are STEADY — nothing here blinks,
 * twinkles, chases or changes at all (Reduce flashing, WCAG 2.3.1). There is
 * no update(): it is built once and shown or hidden. And nothing strobes as
 * you WALK past it either: the rope is one green, and its bows and bulbs are
 * a hook (0.8 m) apart, under two a second at a walk — measured on the real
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
 * One run of garland along z from `z0` for `len` metres at (x, y): a straight rope of one green on the bin's face,
 * a bow and one small warm bulb at each hook. Straight and even on purpose: a swag, or tufts along it, is an edge
 * that goes up and down past every pixel beside it as you walk the aisle — measured, that flickered.
 */
function garland(M, G, x, y, z0, len, rnd, low, stats) {
  const seg = low ? 0.4 : 0.2;
  const n = Math.max(1, Math.round(len / seg));
  for (let i = 0; i < n; i++) M.box(GARLAND.thick, GARLAND.thick, len / n + 0.004, x, y, z0 + (i + 0.5) * (len / n), ROPE[i % 3]);
  for (let z = z0; z <= z0 + len + 1e-6; z += GARLAND.hook) {
    // The bow at each hook: two loops, the knot, two tails; and the bulb under it.
    for (const s of [-1, 1]) M.box(0.02, 0.04, 0.05, x, y + 0.008, z + s * 0.032, RED);
    M.box(0.028, 0.028, 0.025, x, y + 0.008, z, 0x8c1420);
    if (!low) for (const s of [-1, 1]) M.box(0.014, 0.07, 0.018, x, y - 0.04, z + s * 0.014, RED);
    G.box(0.02, 0.02, 0.02, x, y - 0.035, z, 0xfff1d6);
    stats.bows++;
    stats.bulbs++;
  }
  void rnd;
  stats.garlands++;
}

/** A small tree, `h` tall, standing at (x, y, z): a pot, a trunk, tiers, baubles, bulbs and a star. */
function tree(M, G, x, y, z, h, rnd, low, stats) {
  const tiers = low ? 3 : 5;
  const pot = Math.min(0.12, h * 0.14);
  _m.makeTranslation(x, y + pot / 2, z);
  M.add(new THREE.CylinderGeometry(pot * 0.9, pot * 0.7, pot, low ? 8 : 12), _m, 0x8c1420);
  _m.makeTranslation(x, y + pot + h * 0.06, z);
  M.add(new THREE.CylinderGeometry(h * 0.025, h * 0.03, h * 0.12, 6), _m, 0x4a3324);
  const base = y + pot + h * 0.1;
  const body = h - pot - h * 0.1;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = h * 0.3 * (1 - t * 0.78);
    const th = (body / tiers) * 1.5;
    const ty = base + (body * i) / tiers + th / 2;
    _m.makeTranslation(x, ty, z);
    M.add(new THREE.ConeGeometry(r, th, low ? 8 : 14), _m, i % 2 ? GREEN_LIGHT : GREEN);
    // Baubles and bulbs round the tier's skirt.
    const n = low ? 3 : Math.max(4, Math.round(r * 26));
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + i * 0.7;
      const br = r * 0.82;
      const by = ty - th * 0.36;
      if (j % 2) {
        _m.makeTranslation(x + Math.cos(a) * br, by, z + Math.sin(a) * br);
        M.add(new THREE.SphereGeometry(h * 0.026, low ? 5 : 8, low ? 4 : 6), _m, j % 4 === 1 ? RED : GOLD);
        stats.baubles++;
      } else {
        G.box(h * 0.022, h * 0.022, h * 0.022, x + Math.cos(a) * br, by + 0.01, z + Math.sin(a) * br, BULBS[Math.floor(rnd() * BULBS.length)]);
        stats.bulbs++;
      }
    }
  }
  // The star: steady.
  const sy = base + body + h * 0.07;
  G.box(h * 0.075, h * 0.075, h * 0.02, x, sy, z, 0xffe27a);
  _m.makeRotationZ(Math.PI / 4).setPosition(x, sy, z);
  G.add(new THREE.BoxGeometry(h * 0.075, h * 0.075, h * 0.02), _m, 0xffe27a);
  stats.trees++;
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
      out.push({ deck: p.deck, x: (p.x0 + p.x1) / 2 - (p.x1 - p.x0) * 0.25, y: d.y + 1.06, z: zf - dz * 0.19, h });
    } else out.push({ deck: p.deck, x: (p.x0 + p.x1) / 2, y: d.y + 0.81, z: (p.z0 + p.z1) / 2, h });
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
      for (const s of [-1, 1]) garland(M, G, s * (cabin.binIn - 0.06), cabin.binLow + 0.27, f.z0, f.len, rnd, low, stats);
      // And each face of the centre bins, where a stairwell has not taken them.
      if (centre && !cuts.some((c) => c.z1 > f.z0 && c.z0 < f.z0 + f.len)) {
        for (const s of [-1, 1]) garland(M, G, s * (centre.x + 0.06), centre.low + 0.27, f.z0, f.len, rnd, low, stats);
      }
    }
  }
  for (const t of treeSpots(plan)) tree(M, G, t.x, t.y, t.z, t.h, rnd, low, stats);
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

/** The screens' card while the decorations are up: "Season's greetings", a tree and a star. Drawn once; nothing moves. */
export function drawGreeting(g, x, y, w, h) {
  g.fillStyle = '#123f27';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#8c1420';
  g.fillRect(x, y, w, 14);
  g.fillRect(x, y + h - 14, w, 14);
  g.fillStyle = '#d9a93a';
  g.fillRect(x, y + 14, w, 3);
  g.fillRect(x, y + h - 17, w, 3);
  // The tree, left.
  const tx = x + w * 0.16;
  const ty = y + h * 0.5;
  g.fillStyle = '#2c8a4a';
  if (typeof g.beginPath === 'function' && typeof g.moveTo === 'function') {
    for (let i = 0; i < 3; i++) {
      const top = ty - 78 + i * 38;
      const half = 30 + i * 16;
      g.beginPath();
      g.moveTo(tx, top);
      g.lineTo(tx + half, top + 56);
      g.lineTo(tx - half, top + 56);
      g.closePath();
      g.fill();
    }
  }
  g.fillStyle = '#5a3a22';
  g.fillRect(tx - 8, ty + 54, 16, 22);
  g.fillStyle = '#ffe27a';
  g.fillRect(tx - 9, ty - 92, 18, 18);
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
