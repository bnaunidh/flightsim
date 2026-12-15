/**
 * The real interiors of the 747 and the A380, built (the owner, 2026-11-30:
 * "GOOD, actual INTERIORS" — real cabins, walkable; the Christmas drop).
 * Fetched only for a 747 or an A380 whose interior is out (./gate.js), by the
 * passenger seat (passenger/index.js) and the pilot's walk (./walk.js): never
 * in the first load, never for another type.
 *
 * BUILT ON THE GENERIC WIDE CABIN, not beside it. Each deck IS a PaxCabin
 * (passenger/cabin.js — "the base the full 747 and A380 interiors build on"):
 * its curved sidewalls with a real hole at every window, its bins, ceiling
 * and coves, its carpet and aisle runner, its economy seats, everybody in
 * them, its crew, its signs. A deck hands it its own numbers (./plan.js) and
 * says which rows are seats at all. What is not a row of economy seats is
 * drawn here, from the plan's pieces:
 *
 *   FIRST      suites: privacy walls with a sliding door, a wide seat, an
 *              ottoman, a console with a lamp, a big screen; a small bar.
 *   BUSINESS   lie-flat pods: a shell behind and beside the seat, a console,
 *              the footwell and the screen over it.
 *   GALLEYS    carts in their bays, ovens, the worktop, cupboards, a light.
 *   LAVATORIES a module with its door, handle, vacant light and sign.
 *   BULKHEADS  between the classes, a curtain tied back at each aisle.
 *   STAIRS     real treads between side walls with a handrail, the well cut
 *              through the ceiling below and the carpet above, a rail round it.
 *   FLIGHT DECK two seats, two pilots, the panel and its screens, the
 *              pedestal, the windscreen you can see the runway through, and
 *              the door back into the cabin.
 *   DOORS      a frame, the door with its window and handle, EXIT over it,
 *              at every real door of the type (the doors table).
 *
 * HOW IT LOOKS (the polish pass, 2026-12-11) is two files beside this one:
 * ./furniture.js draws every piece (suites, the bar, pods, galleys,
 * lavatories, stairs, the flight deck, doors, the shell's trim) and
 * ./materials.js is what they are made of: eight small textures over the
 * furniture's own vertex colours, and the light BAKED into those colours
 * (no real-time shadow) — the generic shell's too (bakeShell).
 *
 * MERGED PER MATERIAL: the furniture is one mesh a channel (plain, panel,
 * wood, leather, metal, stone), its lights one more on the glow's material,
 * the screens and signs one textured mesh (one canvas), the premium carpets
 * and the galleys' vinyl three. The decorations (./decor.js) are two more,
 * and only while they are up; one more mesh is the lights that go with the
 * hour (below). 59 draws for the whole interior. Low quality:
 * plain boxes, no people in the pods, no trim, no texture (the same meshes
 * in their vertex colours) — the same layout, never broken.
 *
 * THE HOUR (2026-12-11). setSky(daylight, sunElev) is asked every frame by
 * whoever is in the cabin, with the sim's own daylight level. It moves three
 * things, and rebuilds nothing:
 *   the windows   the shells' material adds the day round each open window
 *                 (materials.js: one uniform); at night the windows are dark
 *                 recesses and the cabin's own light is all there is;
 *   the mood      at night the cabin's light comes down and warmer, the coves,
 *                 wash lights and reading lights glow amber, and the long
 *                 light panels down the ceiling go out;
 *   the floor     a line of light along each edge of every aisle, on both
 *                 decks, lit only at night (the floor-path lights).
 * All of it STEADY: each is a level that follows the daylight (dusk is
 * part-way), set when the daylight changes and not otherwise — no clock, no
 * blink, no pulse (Reduce flashing, WCAG 2.3.1).
 *
 * WALKING is the plan's (stepWalk): this.walker is the feet, walk(dx, dz)
 * moves them, walkEye() is where the camera goes. Nothing here reads a key.
 */
import * as THREE from '../../vendor/three.module.js';
import { PaxCabin, canvas } from '../passenger/cabin.js';
import { doorsFor } from '../../aircraft/extra/airliners.js';
import { seeded } from '../passengers/layout.js';
import { festiveOn } from '../festive.js';
import { planFor, stepWalk, floorAt, placeOf, solidAt, WALKER } from './plan.js';
import { buildDecor, drawGreeting, scarfGeometry } from './decor.js';
import { WindowSnow, snowOutside } from './window-snow.js';
import { Materials, Parts, CHANNELS, TEXTURES, bakeShell, boxUV } from './materials.js';
import { Fitter, ATLAS, COL } from './furniture.js';

/**
 * How a deck's shell is shaped beyond the generic cabin's: the A380's upper
 * deck is high in the fuselage's curve, so its walls lean in over the windows
 * and its ceiling is lower.
 */
const _mix = (a, b, t) => a + (b - a) * t;
const _mx = new THREE.Matrix4();
const _smooth = (t) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

/**
 * The cabin by day and at night (setSky blends them by how dark it is):
 *   lit    the cabin's own light on every surface (the lit materials' emissive);
 *   glow   the coves, wash lights, lamps and reading lights (the glow material);
 *   screen the seat-back screens and the signs.
 */
export const MOOD = Object.freeze({
  day: Object.freeze({ lit: [0.52, 0.4836, 0.4264], glow: [1, 1, 1], screen: 1 }),
  night: Object.freeze({ lit: [0.17, 0.138, 0.098], glow: [0.86, 0.6, 0.36], screen: 0.8 }),
  /**
   * The night cabin while the holiday decorations are up: the "Christmas mood" a real crew sets — the cabin's own light
   * a candle's warmth and a touch lower, the coves and lamps a deep red-gold. As steady as the other: it is set when
   * the sky changes or the decorations go up or down, never from frame to frame.
   */
  xmas: Object.freeze({ lit: [0.18, 0.118, 0.074], glow: [0.95, 0.43, 0.25], screen: 0.8 }),
  /** The ceiling's light panels at night: out (a dull panel, not a hole). */
  panelsOff: 0.13,
});

/** The floor-path lights: a line this wide, this far either side of an aisle's middle, this high off the floor. */
export const PATH_LIGHT = Object.freeze({ w: 0.026, off: 0.222, lift: 0.016, color: 0xe6c79a });

const SHAPE = { a380: { upper: { lean: 0.14, crownDrop: 0.08 } } };
const shapeOf = (typeId, deck) => (SHAPE[typeId] && SHAPE[typeId][deck]) || {};

/**
 * `M` with holes in it: a strip segment, a quad or a box inside one of
 * `cuts` ({ x0, x1, y0, z0, z1 }: everything above y0 in that footprint) is
 * left out — a stairwell through the generic cabin's ceiling and centre bins.
 */
function cutter(M, cuts) {
  if (!cuts || !cuts.length) return M;
  const hit = (x, y, z) => cuts.some((c) => x > c.x0 && x < c.x1 && y > c.y0 && z > c.z0 && z < c.z1);
  return {
    strip(pts, z0, z1, s, col) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (s * (a[0] + b[0])) / 2;
        const my = (a[1] + b[1]) / 2;
        let segs = [[z0, z1]];
        for (const c of cuts) {
          if (!(mx > c.x0 && mx < c.x1 && my > c.y0)) continue;
          segs = segs.flatMap(([p, q]) => {
            const out = [];
            if (c.z0 > p) out.push([p, Math.min(q, c.z0)]);
            if (c.z1 < q) out.push([Math.max(p, c.z1), q]);
            return out.filter(([u, w]) => w > u + 1e-6);
          });
        }
        for (const [p, q] of segs) M.strip([a, b], p, q, s, col);
      }
    },
    quad(a, b, c, d, col) {
      if (!hit((a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4)) M.quad(a, b, c, d, col);
    },
    box(w, h, d, x, y, z, col, r, k, tilt) {
      if (!hit(x, y, z)) M.box(w, h, d, x, y, z, col, r, k, tilt);
    },
    add(geo, m, col) {
      M.add(geo, m, col);
    },
  };
}

/** Flat rectangles ([{ x0, x1, z0, z1 }]) at height `y` as one geometry, `uv(x, z)` for each corner. */
function rectsGeometry(rects, y, uv) {
  const p = [];
  const n = [];
  const t = [];
  for (const r of rects) {
    const q = [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z0], [r.x0, r.z0]];
    for (const [x, z] of q) {
      p.push(x, r.y != null ? r.y : y, z);
      n.push(0, 1, 0);
      const u = uv(x, z, r);
      t.push(u[0], u[1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.computeBoundingSphere();
  return g;
}

/** [x0, x1] × [z0, z1] less the holes (each across part of the width): rectangles. */
function lessHoles(x0, x1, z0, z1, holes) {
  const hs = holes.filter((h) => h.x1 > x0 && h.x0 < x1 && h.z1 > z0 && h.z0 < z1).sort((a, b) => a.z0 - b.z0);
  const out = [];
  let z = z0;
  for (const h of hs) {
    const a = Math.max(z0, h.z0);
    const b = Math.min(z1, h.z1);
    if (a > z) out.push({ x0, x1, z0: z, z1: a });
    if (h.x0 > x0) out.push({ x0, x1: h.x0, z0: a, z1: b });
    if (h.x1 < x1) out.push({ x0: h.x1, x1, z0: a, z1: b });
    z = Math.max(z, b);
  }
  if (z < z1) out.push({ x0, x1, z0: z, z1 });
  return out;
}

/* ------------------------------------------------------------------ */
/* A deck: the generic cabin with a deck's numbers                     */
/* ------------------------------------------------------------------ */

/** PaxCabin's options for one deck of a plan. */
function deckOpts(plan, id, opts = {}) {
  const d = plan.decks[id];
  const okSeat = (r) => r >= 0 && r < d.rows && d.ok[r];
  const cuts = plan.stairs.filter((s) => s.lower === id && !s.corridor).map((s) => ({ x0: -s.E - 0.06, x1: s.E + 0.06, y0: d.y + 1.7, z0: s.z0, z1: s.z1 }));
  return {
    ...opts,
    cab: { ...d.cab, front: { ...d.cab.front }, rear: { ...d.cab.rear }, exits: [] },
    deck: d,
    plan,
    cuts,
    holes: d.holes,
    frontWall: plan.pieces.find((p) => p.kind === 'bulkhead' && p.deck === id && p.front) || { gaps: [] },
    rowOk: (r) => okSeat(r),
    // Your seat: the nearest row of seats that has a row ahead of it (its screen is on that seat's back).
    seatRow: (r) => {
      let best = r;
      let bd = Infinity;
      for (let q = 0; q < d.rows; q++) {
        if (!okSeat(q) || !okSeat(q - 1)) continue;
        if (Math.abs(q - r) < bd) {
          bd = Math.abs(q - r);
          best = q;
        }
      }
      return best;
    },
  };
}

class DeckCabin extends PaxCabin {
  buildShell(M, G) {
    super.buildShell(cutter(M, this.opts.cuts), cutter(G, this.opts.cuts));
  }

  buildBins(M, G) {
    super.buildBins(cutter(M, this.opts.cuts), cutter(G, this.opts.cuts));
  }

  /** The deck's front wall: solid but for the way through to the flight deck (a real door where there is none to walk through). */
  buildFront(M, G) {
    const W = this.W;
    const y0 = this.y0;
    const zf = this.zf;
    const top = this.cab.ceilingY;
    const fw = this.opts.frontWall || { gaps: [] };
    let x = -W;
    for (const [a, b] of fw.gaps || []) {
      if (a > x) M.box(a - x, top - y0, 0.05, (a + x) / 2, (y0 + top) / 2, zf, COL.wall);
      M.box(b - a, top - y0 - 2.02, 0.05, (a + b) / 2, (y0 + 2.02 + top) / 2, zf, COL.wall);
      // The door frame.
      for (const e of [a, b]) M.box(0.04, 2.02, 0.09, e, y0 + 1.01, zf, COL.trim);
      x = b;
    }
    if (x < W) M.box(W - x, top - y0, 0.05, (W + x) / 2, (y0 + top) / 2, zf, COL.wall);
    for (let px = -W + 0.6; px < W - 0.3; px += 0.6) {
      if ((fw.gaps || []).some(([a, b]) => px > a - 0.05 && px < b + 0.05)) continue;
      M.box(0.006, top - y0 - 0.5, 0.006, px, (y0 + top) / 2, zf + 0.03, COL.trim);
    }
    if (fw.solidDoor) {
      // A door that stays shut (the crew rest): its panel, handle and keypad.
      M.box(0.78, 1.96, 0.02, -0.95, y0 + 0.98, zf + 0.036, COL.panel);
      M.box(0.84, 2.02, 0.012, -0.95, y0 + 1.01, zf + 0.03, COL.trim);
      M.box(0.03, 0.14, 0.035, -0.66, y0 + 1.02, zf + 0.06, COL.dark);
      M.box(0.07, 0.11, 0.012, -0.47, y0 + 1.25, zf + 0.034, COL.black);
      G.box(0.02, 0.012, 0.004, -0.47, y0 + 1.285, zf + 0.042, 0xff5a4a);
    }
    this.frontDoor = fw;
  }

  /** The deck's rear wall. */
  buildRear(M) {
    const W = this.W;
    const y0 = this.y0;
    const zr = this.zr;
    const top = this.cab.ceilingY;
    M.quad([-W, y0, zr], [-W, top, zr], [W, top, zr], [W, y0, zr], 0xd9d3c8);
    this.rearFront = zr - 0.9;
  }

  /** The carpet and the runner, with the stairwells cut out of them. */
  buildFloor() {
    super.buildFloor();
    const holes = this.opts.holes || [];
    if (!holes.length) return;
    const fw = this.floorW;
    const swap = (name, g) => {
      const mesh = this.meshes.find((o) => o.name === name);
      if (!mesh) {
        g.dispose();
        return;
      }
      mesh.geometry.dispose();
      mesh.geometry = g;
      this.disposables.push(g);
    };
    swap('passenger: carpet', rectsGeometry(lessHoles(-fw, fw, this.zf, this.zr, holes), this.y0, (x, z) => [x / 0.6, z / 0.6]));
    const aisles = this.cols.aisles.length ? this.cols.aisles : [0];
    const rects = [];
    for (const ax of aisles) for (const r of lessHoles(ax - 0.2, ax + 0.2, this.zf, this.zr, holes.filter((h) => h.x0 < ax && h.x1 > ax))) if (r.x1 - r.x0 > 0.39) rects.push({ ...r, ax });
    swap('passenger: aisle runner', rectsGeometry(rects, this.y0 + 0.004, (x, z, r) => [x > r.ax ? 1 : 0, z / 0.6]));
  }

  buildScreen() {
    if (!this.opts.noSeat) super.buildScreen();
  }

  buildSigns() {
    if (!this.opts.noSeat) super.buildSigns();
  }

  poseCrew(dt, walking) {
    if (!this.opts.noCrew) return super.poseCrew(dt, walking);
    if (!this.standing || this.crewHidden) return undefined;
    this.crewHidden = true;
    for (let j = 0; j < 8; j++) this.hideStanding(j);
    for (const im of Object.values(this.standing)) im.instanceMatrix.needsUpdate = true;
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* The interior                                                        */
/* ------------------------------------------------------------------ */

/**
 * The whole interior of a 747 or an A380. It IS its main deck's cabin
 * (everything passenger/index.js asks a PaxCabin, it answers), with the
 * upper deck, the furniture, the stairs and the flight deck added to it.
 */
export class Interior extends DeckCabin {
  constructor(type, doors, pass, seed = 1, opts = {}) {
    const list = Array.isArray(doors) && doors.length ? doors : doorsFor(type.id) || [];
    const plan = planFor(type.id, doorsFor(type.id) || list);
    if (!plan) throw new Error(`no interior for ${type && type.id}`);
    super(type, list, pass, seed, deckOpts(plan, 'main', { low: !!opts.low }));
    this.interior = true;
    this.noCaptain = !!opts.noCaptain;
    this.plan = plan;
    this.typeId = type.id;
    this.clip = plan.clip;
    this.upper = new DeckCabin(type, list, null, seed + 31, deckOpts(plan, 'upper', { low: !!opts.low, noSeat: true, noCrew: true }));
    this.upper.root.name = 'interior: upper deck';
    this.root.add(this.upper.root);
    this.root.name = 'interior';
    this.mats = new Materials(this.low);
    this.lightShells();
    this.fit(seed);
    this.fitFloors();
    this.fitHourLights();
    this.walker = { x: this.aisleX, y: this.y0, z: this.seatZ };
    this.walking = false;
    this.decor = null;
    this.decorOn = false;
    this.decorT = 1;
    this.night = null;
    this.setNight(false);
    this.setSky(1, 60);
    this.setFocus(this.seatZ, true);
    this.setDecor(festiveOn());
  }

  /** A material of the interior's (./materials.js), dimmed with the cabin's own at night. */
  matOf(name) {
    const m = this.mats.get(name);
    if (!this.disposables.includes(m)) this.disposables.push(m);
    return m;
  }

  /**
   * Both decks' shells (the generic cabin's walls, bins and ceiling): the
   * light baked into them, the wall fabric's grain over them, and the upper
   * deck's own shape. Low quality keeps the baked light (it is vertex
   * colours) and has no texture.
   */
  lightShells() {
    for (const [id, cabin] of [['main', this], ['upper', this.upper]]) {
      bakeShell(cabin, shapeOf(this.typeId, id));
      // One material for both shells: the lit one, plus the day round the windows (it follows the sky: setSky).
      const shell = this.mats.shell();
      if (!this.disposables.includes(shell)) this.disposables.push(shell);
      cabin.shell.material = shell;
      if (!this.low) boxUV(cabin.shell.geometry, TEXTURES.panel.tile);
    }
  }

  /**
   * The furniture, the stairs, the flight deck and the doors, merged per
   * material: one mesh a channel (plain, panel, wood, leather, metal, stone),
   * one of lights, one of screens and signs.
   */
  fit(seed) {
    const P = new Parts();
    const L = [];
    const F = new Fitter(P, L, seeded(seed * 13 + 5), this.low);
    const plan = this.plan;
    for (const p of plan.pieces) {
      const d = plan.decks[p.deck];
      if (typeof F[p.kind] === 'function') F[p.kind](p, d);
    }
    for (const st of plan.stairs) F.stair(st);
    F.cockpit(plan.cockpit, this.typeId, this.noCaptain);
    for (const dr of plan.doors) {
      if (dr.kind !== 'passenger') continue;
      F.door(dr, plan.decks[dr.deck === 'upper' ? 'upper' : 'main'], dr.deck === 'upper' ? this.upper : this);
    }
    // What the generic shell has not: the wash lights, the panels' seams, the ceiling's light panels (less the stairwells).
    for (const [id, cabin] of [['main', this], ['upper', this.upper]]) {
      F.shellTrim(cabin, cutter(P.plain, cabin.opts.cuts), cutter(P.glow, cabin.opts.cuts), shapeOf(this.typeId, id), cutter(P.panels, cabin.opts.cuts));
    }
    // Over a door through a front wall: what is behind it.
    for (const p of plan.pieces) {
      if (p.kind !== 'bulkhead' || !p.front || !p.door) continue;
      const d = plan.decks[p.deck];
      const x = p.solidDoor ? -0.95 : 0;
      P.plain.box(0.5, 0.11, 0.012, x, d.y + 2.16, p.z + 0.032, 0x30353c);
      L.push({ cell: /CREW/.test(p.door) ? 'crew' : 'deck', x, y: d.y + 2.16, z: p.z + 0.04, w: 0.46, h: 0.108, face: 'z+' });
    }
    // The floors things stand on (the baked light darkens towards them).
    const floors = [...Object.values(plan.decks).map((d) => d.y), plan.cockpit.y];
    this.channels = {};
    for (const ch of CHANNELS) {
      if (!P[ch].count) continue;
      const plain = ch === 'plain';
      this.channels[ch] = this.addMesh(P[ch].built(floors, plain ? 0 : TEXTURES[ch].tile), plain ? this.mat : this.matOf(ch), plain ? 'interior: furniture' : `interior: furniture (${ch})`);
    }
    this.furniture = this.channels.plain;
    this.fittings = this.addMesh(P.glow.geometry(), this.glowMat, 'interior: lights');
    this.ceilingPanels = P.panels;
    this.podPeople = F.people;
    this.made = { ...F.made };
    this.labels = L.length;
    this.buildLabels(L);
  }

  /**
   * The floors of the premium cabins and the galleys, laid over the generic
   * cabin's carpet: a banded burgundy with a gold pinstripe in first (and the
   * lounge), a banded slate in business — both striped ALONG the cabin, so
   * nothing of them goes by as you walk it — and a studded vinyl in front of
   * every galley. Three meshes, one
   * a material; on Low each is its plain colour.
   */
  fitFloors() {
    const plan = this.plan;
    const rects = { carpetFirst: [], carpetBusiness: [], vinyl: [] };
    for (const [id, cabin] of [['main', this], ['upper', this.upper]]) {
      const d = plan.decks[id];
      const fw = cabin.floorW;
      const walls = plan.pieces.filter((p) => p.kind === 'bulkhead' && p.deck === id).map((p) => p.z);
      const lay = (into, x0, x1, z0, z1, lift) => {
        const a = Math.max(-fw, x0);
        const b = Math.min(fw, x1);
        const c = Math.max(d.zf, z0);
        const e = Math.min(d.zr, z1);
        if (b - a < 0.05 || e - c < 0.05) return;
        for (const r of lessHoles(a, b, c, e, d.holes)) into.push({ ...r, y: d.y + lift });
      };
      for (const zn of plan.zones) {
        if (zn.deck !== id || !['first', 'lounge', 'business'].includes(zn.kind)) continue;
        // To the wall that ends the cabin, where there is one close by.
        let z0 = zn.z0;
        let z1 = zn.z1;
        for (const wz of walls) {
          if (wz <= z0 && z0 - wz < 0.45) z0 = wz;
          if (wz >= z1 && wz - z1 < 1.5) z1 = wz;
        }
        lay(zn.kind === 'business' ? rects.carpetBusiness : rects.carpetFirst, -fw, fw, z0, z1, 0.008);
      }
      for (const p of plan.pieces) {
        if (p.kind !== 'galley' || p.deck !== id) continue;
        if (p.face === 'both') lay(rects.vinyl, -fw, fw, p.z0 - 0.14, p.z1 + 0.14, 0.012);
        else if (p.face === 'z+') lay(rects.vinyl, p.x0, p.x1, p.z1, p.z1 + 0.7, 0.012);
        else if (p.face === 'z-') lay(rects.vinyl, p.x0, p.x1, p.z0 - 0.7, p.z0, 0.012);
        else if (p.face === 'x+') lay(rects.vinyl, p.x1, p.x1 + 0.7, p.z0, p.z1, 0.012);
        else lay(rects.vinyl, p.x0 - 0.7, p.x0, p.z0, p.z1, 0.012);
      }
    }
    this.floors = {};
    for (const [name, list] of Object.entries(rects)) {
      if (!list.length) continue;
      const k = 1 / TEXTURES[name].tile;
      this.floors[name] = this.addMesh(rectsGeometry(list, 0, (x, z) => [x * k, z * k]), this.matOf(name), `interior: floor (${name})`);
    }
  }

  /**
   * The lights that go with the hour, one mesh: the long light panels down
   * the ceiling over each aisle (lit by day, out at night) and the
   * floor-path lights (a line along each edge of every aisle on both decks,
   * lit only at night). Which a vertex is, is its `nightOnly`; how lit each
   * is, is the material's one uniform (setSky). Unbroken lines the cabin's
   * length, so nothing of them goes by as you walk.
   */
  fitHourLights() {
    const p = [];
    const c = [];
    const k = [];
    const day = this.ceilingPanels;
    this.ceilingPanels = null;
    if (day && day.count) {
      for (let i = 0; i < day.p.length; i++) {
        p.push(day.p[i]);
        c.push(day.c[i]);
      }
      for (let i = 0; i < day.p.length / 3; i++) k.push(0);
    }
    const col = new THREE.Color(PATH_LIGHT.color);
    let lines = 0;
    for (const [id, cabin] of [['main', this], ['upper', this.upper]]) {
      const d = this.plan.decks[id];
      const y = d.y + PATH_LIGHT.lift;
      for (const ax of d.aisles) {
        for (const s of [-1, 1]) {
          const xm = ax + s * PATH_LIGHT.off;
          for (const r of lessHoles(xm - PATH_LIGHT.w / 2, xm + PATH_LIGHT.w / 2, cabin.zf + 0.3, cabin.zr - 0.3, d.holes)) {
            if (r.x1 - r.x0 < PATH_LIGHT.w - 1e-6) continue;
            for (const [x, z] of [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z0], [r.x0, r.z0]]) {
              p.push(x, y, z);
              c.push(col.r, col.g, col.b);
              k.push(1);
            }
          }
          lines++;
        }
      }
    }
    this.pathLights = lines;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setAttribute('nightOnly', new THREE.Float32BufferAttribute(k, 1));
    g.computeBoundingSphere();
    /** How dark it is: 0 by day, 1 at night (setSky). */
    this.hour = { value: 0 };
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = this.hour;
      shader.vertexShader = `attribute float nightOnly;\nuniform float uNight;\n${shader.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>\n\tvColor.rgb *= mix(1.0 - ${(1 - MOOD.panelsOff).toFixed(3)} * uNight, uNight, nightOnly);`)
        // A floor-path light by day is not there at all (not a black line on the carpet).
        .replace('#include <project_vertex>', '#include <project_vertex>\n\tif (nightOnly > 0.5 && uNight < 0.02) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);')}`;
    };
    mat.customProgramCacheKey = () => 'interior-hour-lights';
    this.disposables.push(mat);
    this.hourLights = this.addMesh(g, mat, 'interior: lights of the hour');
  }

  /**
   * The sky outside, asked every frame by whoever is in the cabin:
   * `daylight` 0 (night) .. 1 (the sun up) and the sun's height in degrees
   * (world/weather.js timeInfo). The day round the windows follows it, and so
   * does the cabin's mood: at night its own light is down and warm, the coves
   * amber, the ceiling's light panels out, the floor-path lights on. Dusk is
   * part-way. Steady: nothing is set unless the daylight has changed.
   */
  setSky(daylight = 1, sunElev = 60) {
    this.skyArgs = [daylight, sunElev];
    const d = this.mats.setSky(daylight, sunElev);
    const n = 1 - _smooth(d);
    if (this.dark != null && Math.abs(n - this.dark) < 0.004 && (n === this.dark || (n > 0 && n < 1))) return false;
    this.dark = n;
    this.hour.value = n;
    const A = MOOD.day;
    const B = this.decorOn ? MOOD.xmas : MOOD.night;
    const lit = [_mix(A.lit[0], B.lit[0], n), _mix(A.lit[1], B.lit[1], n), _mix(A.lit[2], B.lit[2], n)];
    const glow = [_mix(A.glow[0], B.glow[0], n), _mix(A.glow[1], B.glow[1], n), _mix(A.glow[2], B.glow[2], n)];
    for (const cabin of [this, this.upper]) {
      for (const m of cabin.disposables) if (m && m.isMeshLambertMaterial) m.emissive.setRGB(lit[0], lit[1], lit[2]);
      if (cabin.glowMat) cabin.glowMat.color.setRGB(glow[0], glow[1], glow[2]);
    }
    if (this.labelMesh) this.labelMesh.material.color.setScalar(_mix(A.screen, B.screen, n));
    return true;
  }

  /** The screens (first and business) and the signs (lavatory, crew rest, flight deck, EXIT): quads on one canvas. */
  buildLabels(L) {
    const cv = canvas(512, 512);
    if (!cv || !L.length) return;
    this.atlasG = cv.g;
    const tex = new THREE.CanvasTexture(cv.c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.atlasTex = tex;
    this.textures.push(tex);
    const p = [];
    const uv = [];
    for (const q of L) {
      const c = ATLAS[q.cell];
      const u0 = c[0] / 512;
      const u1 = (c[0] + c[2]) / 512;
      const v1 = 1 - c[1] / 512;
      const v0 = 1 - (c[1] + c[3]) / 512;
      const hw = q.w / 2;
      const hh = q.h / 2;
      // The four corners, left to right as seen from the side the quad faces.
      let a;
      let b;
      if (q.face === 'z+') {
        a = [q.x - hw, q.z];
        b = [q.x + hw, q.z];
      } else if (q.face === 'z-') {
        a = [q.x + hw, q.z];
        b = [q.x - hw, q.z];
      } else if (q.face === 'x+') {
        a = [q.x, q.z + hw];
        b = [q.x, q.z - hw];
      } else {
        a = [q.x, q.z - hw];
        b = [q.x, q.z + hw];
      }
      const P0 = [a[0], q.y - hh, a[1]];
      const P1 = [b[0], q.y - hh, b[1]];
      const P2 = [b[0], q.y + hh, b[1]];
      const P3 = [a[0], q.y + hh, a[1]];
      for (const [pt, u, v] of [[P0, u0, v0], [P1, u1, v0], [P2, u1, v1], [P0, u0, v0], [P2, u1, v1], [P3, u0, v1]]) {
        p.push(pt[0], pt[1], pt[2]);
        uv.push(u, v);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
    this.disposables.push(mat);
    this.labelMesh = this.addMesh(g, mat, 'interior: screens and signs');
    this.drawAtlas();
  }

  /** The canvas: the screens' card (the airline's welcome, or the season's greeting while the decorations are up) and the signs. */
  drawAtlas() {
    const g = this.atlasG;
    if (!g) return;
    const text = typeof g.fillText === 'function';
    g.fillStyle = '#0b0e12';
    g.fillRect(0, 0, 512, 512);
    const [cx, cy, cw, ch] = ATLAS.card;
    if (this.decorOn) drawGreeting(g, cx, cy, cw, ch);
    else {
      g.fillStyle = '#0d2a46';
      g.fillRect(cx, cy, cw, ch);
      g.fillStyle = '#123a5e';
      g.fillRect(cx, cy + ch * 0.62, cw, ch * 0.38);
      // (A rule of a middling blue, six pixels: a pale hairline on forty screens is a shimmer as you walk towards them.)
      g.fillStyle = '#4f93bd';
      g.fillRect(cx + 40, cy + ch * 0.6 - 1, cw - 80, 6);
      if (text) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#eaf1fb';
        g.font = 'bold 58px "Titillium Web", Arial, sans-serif';
        g.fillText('Welcome aboard', cx + cw / 2, cy + ch * 0.34);
        g.font = '600 26px "Titillium Web", Arial, sans-serif';
        g.fillStyle = '#bfe6ff';
        g.fillText('Films · Music · Flight map', cx + cw / 2, cy + ch * 0.8);
      }
    }
    // The signs.
    const plate = (c, bg) => {
      g.fillStyle = bg;
      g.fillRect(c[0], c[1], c[2], c[3]);
    };
    plate(ATLAS.wc, '#20252c');
    const [wx, wy] = ATLAS.wc;
    g.fillStyle = '#dfe8f2';
    for (const ox of [34, 86]) {
      g.beginPath();
      g.arc(wx + ox, wy + 30, 11, 0, Math.PI * 2);
      g.fill();
      g.fillRect(wx + ox - 13, wy + 46, 26, 34);
      g.fillRect(wx + ox - 10, wy + 80, 8, 28);
      g.fillRect(wx + ox + 2, wy + 80, 8, 28);
    }
    g.fillRect(wx + 58, wy + 14, 3, 94);
    const words = (c, bg, fg, s, size) => {
      plate(c, bg);
      if (!text) return;
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${size}px "Titillium Web", Arial, sans-serif`;
      g.fillText(s, c[0] + c[2] / 2, c[1] + c[3] / 2 + 2);
    };
    words(ATLAS.crew, '#20252c', '#ffd98a', 'CREW REST', 38);
    words(ATLAS.deck, '#20252c', '#dfe8f2', 'FLIGHT DECK', 38);
    words(ATLAS.exit, '#1a1d22', '#ff4b3a', 'EXIT', 38);
    words(ATLAS.vacant, '#1f7a43', '#f2fff6', 'VACANT', 26);
    words(ATLAS.occupied, '#a3222a', '#fff3f1', 'OCCUPIED', 24);
    this.atlasTex.needsUpdate = true;
  }

  /* ---- the decorations: up with the game's own holiday setting, and down with it ---- */

  setDecor(on) {
    on = !!on;
    if (on === this.decorOn && (!on || this.decor || this.decorFailed)) return false;
    this.decorOn = on;
    if (on && !this.decor && !this.decorFailed) {
      try {
        this.decor = buildDecor(this);
        this.root.add(this.decor.root);
      } catch (e) {
        // Once: the cabin is whole without them, and this is asked every half second.
        console.warn('[interiors] the decorations did not go up', e);
        this.decor = null;
        this.decorFailed = true;
      }
    }
    if (this.decor) this.decor.root.visible = on;
    this.setScarves(on);
    // The night light is the season's while they are up (MOOD.xmas): asked again at the next setSky.
    this.dark = null;
    if (this.skyArgs) this.setSky(...this.skyArgs);
    this.drawAtlas();
    this.mapKey = null;
    if (this.mapArgs) this.drawMap(...this.mapArgs);
    return true;
  }

  /** The two cabin crew's red scarves (decor.js scarfGeometry): one instanced mesh that stands where they stand. */
  setScarves(on) {
    if (on && !this.scarves && this.standing && this.standing.clothes && !this.opts.noCrew) {
      const im = new THREE.InstancedMesh(scarfGeometry(this.low), this.standing.clothes.material, 2);
      im.name = 'interior: crew scarves';
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scarves = im;
      this.root.add(im);
      this.poseScarves();
    }
    if (this.scarves) this.scarves.visible = !!on;
  }

  poseScarves() {
    const im = this.scarves;
    if (!im || !im.visible || !this.standing) return;
    for (let j = 0; j < 2; j++) {
      this.standing.clothes.getMatrixAt(j, _mx);
      im.setMatrixAt(j, _mx);
    }
    im.instanceMatrix.needsUpdate = true;
  }

  /**
   * What is outside the windows this frame (the passenger seat and the pilot's walk ask it after setSky): while the
   * decorations are up and it is snowing where the aeroplane is, snow going by both decks' windows (./window-snow.js).
   * Built the first time it snows; never on Low.
   */
  setOutside(sim, dt) {
    const amount = this.decorOn && !this.low ? snowOutside(sim) : 0;
    if (amount <= 0 && !this.snow) return false;
    if (!this.snow) {
      try {
        this.snow = new WindowSnow(this);
        this.root.add(this.snow.points);
      } catch (e) {
        console.warn('[interiors] no snow at the windows', e);
        this.snow = { set: () => false, stats: () => null, dispose() {} };
      }
    }
    const ac = sim && sim.aircraft;
    return this.snow.set(amount, ac ? ac.groundSpeed || 0 : 0, dt, this.dark || 0);
  }

  /** Your seat-back map, with the season's greeting along its foot while the decorations are up. */
  drawMap(f, from, to, words = '') {
    this.mapArgs = [f, from, to, words];
    const before = this.mapKey;
    super.drawMap(f, from, to, words);
    if (!this.decorOn || !this.mapG || this.mapKey === before) return;
    const g = this.mapG;
    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;
    g.fillStyle = '#8c1420';
    g.fillRect(2, h - 19, w - 4, 17);
    g.fillStyle = '#1e6a3a';
    g.fillRect(2, h - 21, w - 4, 2);
    if (typeof g.fillText === 'function') {
      g.fillStyle = '#fff4dc';
      g.font = 'bold 11px "Titillium Web", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('Season’s greetings', w / 2, h - 7);
      g.textAlign = 'left';
    }
    this.mapTex.needsUpdate = true;
  }

  /* ---- what the passenger seat and the pilot's walk ask ---- */

  poseCrew(dt, walking) {
    super.poseCrew(dt, walking);
    if (!this.plan) return;
    this.upper.poseCrew(dt, false);
    this.poseScarves();
    this.decorT += dt || 0;
    if (this.decorT > 0.5) {
      this.decorT = 0;
      this.setDecor(festiveOn());
    }
  }

  /** Night or not, as the generic cabin has it; the interior's own light is setSky's (it is asked again after this). */
  setNight(on) {
    const did = super.setNight(on);
    const up = this.upper ? this.upper.setNight(on) : false;
    if (did || up) this.dark = null;
    return did;
  }

  setBoarding(f) {
    super.setBoarding(f);
    if (this.upper) this.upper.setBoarding(f);
  }

  /** The rounded seats and the full people are round whoever is looking: on the deck they are on. */
  setFocus(z, force = false) {
    if (!this.upper) return super.setFocus(z, force);
    const up = this.walking && this.walker.y > this.y0 + 1.6;
    const far = 1e5;
    const a = super.setFocus(up ? far : this.walking ? this.walker.z : z, force);
    const b = this.upper.setFocus(up ? this.walker.z : far, force);
    return a || b;
  }

  /** Stand up: in the aisle beside your seat. */
  standAtSeat() {
    this.standAt({ x: this.aisleX, z: this.seatZ, y: this.y0 });
  }

  /** Stand at a spot ({ x, z, y }): on the floor there, pushed clear of anything solid. */
  standAt(spot) {
    const w = this.walker;
    w.x = spot.x;
    w.z = spot.z;
    w.y = spot.y != null ? spot.y : this.y0;
    const fy = floorAt(this.plan, w.x, w.z, w.y);
    if (fy != null) w.y = fy;
    this.walking = true;
    stepWalk(this.plan, w, 1e-4, 0);
    return w;
  }

  sit() {
    this.walking = false;
  }

  /** Walk by (dx, dz) in the aeroplane's frame; the distance really moved. */
  walk(dx, dz) {
    return stepWalk(this.plan, this.walker, dx, dz);
  }

  /** 'cockpit', 'main', 'upper' or 'stair:<id>'. */
  place() {
    return placeOf(this.plan, this.walker);
  }

  /** The walker's eye (cabin coordinates). */
  walkEye(out = new THREE.Vector3()) {
    return out.set(this.walker.x, this.walker.y + WALKER.eye, this.walker.z);
  }

  aisleEye(z, out = new THREE.Vector3()) {
    return this.walking ? this.walkEye(out) : super.aisleEye(z, out);
  }

  clampAisle(z) {
    return this.walking ? this.walker.z : super.clampAisle(z);
  }

  /** Is the point (cabin coordinates) inside something solid, or outside every floor? (The tests' clipping check.) */
  blocked(x, y, z) {
    return !!solidAt(this.plan, x, z, y - WALKER.eye, 0.05) || floorAt(this.plan, x, z, y - WALKER.eye) == null;
  }

  stats() {
    const s = super.stats();
    const P = this.plan;
    const up = this.upper.stats();
    return {
      ...s,
      // The seats that are there (the generic cabin counts every row of the tube).
      seats: P.decks.main.seatRows * this.abreast,
      interior: {
        type: this.typeId,
        decks: Object.values(P.decks).map((d) => ({ id: d.id, y: d.y, length: d.zr - d.zf, width: d.W * 2, seatRows: d.seatRows })),
        stairs: P.stairs.map((st) => ({ id: st.id, rise: st.rise, steps: st.steps })),
        classes: { ...P.classes },
        counts: { ...P.counts },
        doors: P.doors.filter((d) => d.kind === 'passenger').length,
        cockpit: !!P.cockpit,
        upperSeats: P.decks.upper.seatRows * this.upper.abreast,
        upperAboard: up.aboard,
        podPeople: this.podPeople,
        labels: this.labels,
        textures: this.mats.stats(),
        made: { ...this.made },
        channels: Object.keys(this.channels),
        floors: Object.keys(this.floors),
        decor: this.decorOn && !!this.decor && this.decor.root.visible,
        decorStats: this.decor ? { ...this.decor.stats } : null,
        scarves: this.scarves && this.scarves.visible ? this.scarves.count : 0,
        snow: this.snow ? this.snow.stats() : null,
        dark: this.dark,
        pathLights: this.pathLights,
        walking: this.walking,
        walker: { ...this.walker },
        place: this.place(),
      },
    };
  }

  /** Resolves when every texture has arrived or failed (at once on Low): { wanted, loaded, failed, maps, plain }. */
  texturesReady() {
    return this.mats.ready();
  }

  dispose() {
    if (this.decor) this.decor.dispose();
    this.decor = null;
    if (this.scarves) {
      if (this.scarves.parent) this.scarves.parent.remove(this.scarves);
      this.scarves.geometry.dispose();
      this.scarves.dispose();
      this.scarves = null;
    }
    if (this.snow) this.snow.dispose();
    this.snow = null;
    if (this.upper) this.upper.dispose();
    this.mats.dispose();
    super.dispose();
  }
}

/** Build the interior for a type (the 747 or the A380). */
export function buildInterior(type, doors, pass, seed, opts) {
  return new Interior(type, doors, pass, seed, opts);
}
