/**
 * A long terminal's concourse wings, drawn from plan.js `P.wings` (the owner,
 * 2026-12-08: "the smaller part of the airport doesnt have an inside").
 *
 * A wing is the head's concourse carried on, airside, at the same level: gate
 * lounges along the apron glass (the glass is a real hole, as it is in the
 * head: what is out there is the apron and the aeroplane on the stand), the
 * walkway, shops and toilets along the back wall, the building's end wall at
 * the far end. The same baked, unlit paint as the head (look.js), and the same
 * materials, so a wing costs no new texture and no new shader.
 *
 * A wing is 330 m of a kilometre-long building, so it is not one mesh: it is
 * cut into lengths of about CHUNK metres, each with its own few meshes and its
 * own bounding sphere, and a length is only in the scene while the walker is
 * upstairs and within SEE metres of it along the building. Its people are
 * numbers until they are near: one small instanced crowd (life/people.js)
 * draws the nearest of them, never more than PEOPLE[tier].
 */
import * as THREE from '../../vendor/three.module.js';
import { JET, UP, FLOOR, spans } from './plan.js';
import { Room, seatRow, gate, gateDesk, shop } from './look.js';
import { rope, light } from './dress.js';
import { Crowd } from '../life/people.js';

/** Metres of wing to a set of meshes. */
const CHUNK = 112;
/** Metres along the building a length of wing is drawn from. Past the far end of the next length from any door. */
export const SEE = 215;
/** The most wing people drawn at once, by tier; and how far along the building they are looked for. */
export const PEOPLE = { low: 22, medium: 40, high: 60, ultra: 80 };
const PEOPLE_M = 150;
/** The walker goes this far along the building before the nearest people are chosen again. */
const RESELECT_M = 5;
const STRIDE = 3.9;

const WHITE_WALL = 0xeeeeea;
const STEEL = 0x8c939b;
const DARK = 0x2b2f35;
const CARPET = 0x4d5f7a;
const WOOD = 0xa9835c;
const STONE = 0xc9c5bc;
const BAY = 6;

/** The lengths a wing is cut into: [{ u0, u1 }], equal, about CHUNK long. */
export function wingChunks(w) {
  const n = Math.max(1, Math.round((w.u1 - w.u0) / CHUNK));
  const len = (w.u1 - w.u0) / n;
  return Array.from({ length: n }, (_, i) => ({ u0: w.u0 + i * len, u1: w.u0 + (i + 1) * len }));
}

/**
 * Draw every wing. A generator, a step at a time (interior.js pumps it between
 * frames). Leaves `out.wings`: [{ w, chunks: [{ u0, u1, R }] }], each R a
 * look.js Room holding that length's triangles.
 */
export function* buildWings(P, atlas, elev, out) {
  out.wings = [];
  const y = UP + FLOOR;
  const { B, shopB0, walkB0 } = P;
  for (const w of P.wings) {
    const top = w.ceil;
    const chunks = wingChunks(w).map((c) => ({ ...c, R: new Room(P, atlas, elev) }));
    const at = (u) => (chunks.find((c) => u >= c.u0 && u < c.u1) || (u < chunks[0].u0 ? chunks[0] : chunks[chunks.length - 1])).R;
    /** Something that runs along the wing, cut at each length's ends. */
    const along = (a, c, fn) => {
      for (const ch of chunks) {
        const lo = Math.max(a, ch.u0);
        const hi = Math.min(c, ch.u1);
        if (hi - lo > 0.01) fn(ch.R, lo, hi);
      }
    };

    /* ---- floor, carpet at the gates, ceiling, the line in the floor to walk by ---- */
    for (const ch of chunks) {
      const R = ch.R;
      R.flat(ch.u0, ch.u1, 0, B, y, 0xffffff);
      R.flat(ch.u0, ch.u1, 0.3, walkB0, y + 0.008, CARPET, 2.4, R.fit, false, 1);
      R.flat(ch.u0, ch.u1, 0, B, top, 0xffffff, 6, R.ceil, true);
      R.flat(ch.u0, ch.u1, walkB0 + 2.4, walkB0 + 2.6, y + 0.006, 0x4a5563, 2.4, R.fit);
      // The apron glass: a faint tint in a real hole, from the sill to the ceiling.
      _c.set(0xa8cfe2);
      const col = [_c.r, _c.g, _c.b];
      const xa = Math.min(R.x(ch.u0), R.x(ch.u1));
      const xb = Math.max(R.x(ch.u0), R.x(ch.u1));
      const z = R.z(0.12);
      const Y0 = elev + UP + 0.3;
      const Y1 = elev + top;
      if (R.sz > 0) R.glass.quad([xa, Y0, z], [xb, Y0, z], [xb, Y1, z], [xa, Y1, z], col, col);
      else R.glass.quad([xb, Y0, z], [xa, Y0, z], [xa, Y1, z], [xb, Y1, z], col, col);
    }
    yield;

    /* ---- the apron wall: a sill (not across a bridge's door), mullions, a transom and a head ---- */
    const jets = P.jets.filter((u) => u > w.u0 && u < w.u1);
    for (const [a, c] of spans(w.u0, w.u1, jets.map((u) => ({ a: u - JET.hw, b: u + JET.hw })))) along(a, c, (R, lo, hi) => R.box(lo, hi, 0, 0.32, UP - 0.4, UP + 0.4, WHITE_WALL));
    for (const u of jets) at(u).box(u - JET.hw, u + JET.hw, 0, 0.32, UP - 0.4, UP + 0.04, WHITE_WALL);
    for (let u = w.u0 + 0.75, i = 0; u < w.u1; u += 1.5, i++) {
      const heavy = i % 4 === 0;
      const y0 = jets.some((c) => Math.abs(c - u) < JET.out) ? UP + JET.top : UP + 0.4;
      at(u).box(u - (heavy ? 0.07 : 0.03), u + (heavy ? 0.07 : 0.03), 0.04, heavy ? 0.28 : 0.18, y0, top, heavy ? STEEL : 0xa3aab1);
    }
    along(w.u0, w.u1, (R, lo, hi) => {
      R.box(lo, hi, 0.04, 0.2, UP + 3.0, UP + 3.07, STEEL);
      R.box(lo, hi, 0.04, 0.34, top - 0.3, top, DARK);
    });
    yield;

    /* ---- the back wall between the shops: stone to the hand, timber at the top ---- */
    for (const [a, c] of w.back) {
      along(a, c, (R, lo, hi) => {
        R.box(lo, hi, shopB0 - 0.15, shopB0 + 0.15, UP, top, WHITE_WALL);
        R.box(lo, hi, shopB0 - 0.165, shopB0 - 0.15, y, y + 1.2, STONE, 0.9);
        R.box(lo, hi, shopB0 - 0.24, shopB0 - 0.15, top - 1.5, top, WOOD);
      });
    }
    // The building's end wall, with the way on to the bus gates or a picture on it.
    {
      const u = w.endWall;
      const R = at(u);
      R.box(u - 0.15, u + 0.15, 0.3, B, UP, top, WHITE_WALL);
      const face = w.s > 0 ? 'u-' : 'u+';
      const fu = u - w.s * 0.15;
      const mb = walkB0 + 2.5;
      R.box(Math.min(fu, fu - w.s * 0.07), Math.max(fu, fu - w.s * 0.07), mb - 3.2, mb + 3.2, y + 0.8, y + 4.0, DARK);
      R.panel(fu - w.s * 0.07, mb, face, 6, y + 0.9, y + 3.9, atlas.rect(`ad:${w.s > 0 ? 1 : 3}`), 0xffffff, R.fit, 0.01);
      if (w.bus.length) R.panel(fu, 6, face, 4.8, y + 2.6, y + 3.8, atlas.rect('sign:bus'), 0xffffff, R.fit, 0.02);
    }
    // Over the way in from the head: which gates are down here, and (from in here) the way back.
    {
      const u = w.inner + w.s * 1.2;
      const R = at(u);
      const mb = walkB0 + 2.5;
      const y0 = y + Math.min(3.3, w.open.h - 1.2);
      R.box(u - 0.1, u + 0.1, mb - 1.7, mb + 1.7, y0 - 0.05, y0 + 0.85, DARK);
      R.panel(u - w.s * 0.1, mb, w.s > 0 ? 'u-' : 'u+', 3.2, y0, y0 + 0.8, atlas.rect(`sign:${w.id}`));
      R.panel(u + w.s * 0.1, mb, w.s > 0 ? 'u+' : 'u-', 3.2, y0, y0 + 0.8, atlas.rect('sign:mainhall'));
      for (const q of [-1.4, 1.4]) R.box(u - 0.02, u + 0.02, mb + q - 0.02, mb + q + 0.02, y0 + 0.85, top, DARK);
    }
    yield;

    /* ---- the ceiling's beams and lights, the columns ---- */
    for (let u = w.u0 + 3; u < w.u1 - 1; u += BAY) {
      const R = at(u);
      R.box(u - 0.14, u + 0.14, 0.4, shopB0 - 0.25, top - 0.6, top, WOOD, 1);
      if (u + BAY / 2 < w.u1 - 1) light(at(u + BAY / 2), u + BAY / 2 - 0.16, u + BAY / 2 + 0.16, 1.6, shopB0 - 1.4, top);
    }
    for (const c of w.columns) {
      const R = at(c.u);
      R.box(c.u - 0.42, c.u + 0.42, c.b - 0.42, c.b + 0.42, y, top, 0xe6e8e8);
      R.box(c.u - 0.46, c.u + 0.46, c.b - 0.46, c.b + 0.46, y, y + 1.1, STONE, 0.9);
    }
    yield;

    /* ---- the gates: seats, desk, number, the door onto the bridge, a roped lane to it, a screen ---- */
    for (const g of w.gates) {
      const R = at(g.u);
      gate(R, g);
      for (const s of [-1, 1]) rope(R, g.link + s * 1.25, 0.9, 3.5, y);
      R.flat(g.link - 1.1, g.link + 1.1, 0.5, 3.6, y + 0.014, 0x2d4f7f, 2.4, R.fit, false, 0.8);
      // (Where activities.js boards() says a board is: a walker can choose a flight at it.)
      const u = g.u + 3;
      const b = walkB0 - 0.2;
      R.box(u - 1.22, u + 1.22, b - 0.05, b + 0.05, y + 3.04, y + 4.36, 0x17191c);
      R.panel(u, b - 0.05, 'b-', 2.3, y + 3.1, y + 4.3, [0, 0, 1, 1], 0xffffff, R.board, 0.01);
      for (const s of [-1, 1]) R.box(u + s - 0.02, u + s + 0.02, b - 0.02, b + 0.02, y + 4.36, top, DARK);
      yield;
    }
    // The bus gates at the far end: a desk and a number each.
    for (const q of w.bus) {
      const R = at(q.u);
      gateDesk(R, q.desk);
      R.hung(q.u, 2.6, 'b', 2.4, y + 3.2, y + 4.4, atlas.rect(`gate:${q.number}`));
      for (const s of [-1, 1]) R.box(q.u + s - 0.02, q.u + s + 0.02, 2.58, 2.62, y + 4.4, top, DARK);
    }
    // Seats where there is no gate.
    let n = 0;
    for (const q of w.seatBlocks) {
      if (q.gate !== null) continue;
      seatRow(at((q.u0 + q.u1) / 2), q);
      if (++n % 6 === 0) yield;
    }
    yield;

    /* ---- shops, toilets, posters ---- */
    for (const s of w.shops) {
      shop(at((s.u0 + s.u1) / 2), s);
      yield;
    }
    for (const t of w.toilets) {
      const R = at(t.u);
      const b = shopB0 - 0.15;
      // A tiled recess with two doors in it, and the sign over them.
      R.box(t.u - 3.4, t.u + 3.4, b - 0.03, b, y, y + 3.3, 0xd5dde2, 0.92);
      for (const s of [-1, 1]) {
        R.box(t.u + s * 1.7 - 0.6, t.u + s * 1.7 + 0.6, b - 0.05, b - 0.03, y, y + 2.25, 0x3a4652, 0.9);
        R.box(t.u + s * 1.7 - 0.68, t.u + s * 1.7 + 0.68, b - 0.06, b - 0.03, y + 2.25, y + 2.33, STEEL, 1);
        R.box(t.u + s * 1.7 + s * 0.42 - 0.03, t.u + s * 1.7 + s * 0.42 + 0.03, b - 0.09, b - 0.05, y + 0.95, y + 1.2, 0xc9ced3, 1);
      }
      R.panel(t.u, b - 0.03, 'b-', 3.2, y + 2.45, y + 3.25, atlas.rect('sign:toilets'), 0xffffff, R.fit, 0.012);
    }
    w.posters.forEach((p, i) => {
      const R = at(p.u);
      const b = shopB0 - 0.15;
      R.box(p.u - 3.2, p.u + 3.2, b - 0.07, b, y + 0.9, y + 4.1, DARK);
      R.panel(p.u, b - 0.07, 'b-', 6, y + 1.0, y + 4.0, atlas.rect(`ad:${(i + (w.s > 0 ? 2 : 0)) % 4}`), 0xffffff, R.fit, 0.01);
    });
    out.wings.push({ w, chunks });
    yield;
  }
}

const _c = new THREE.Color();

/**
 * The wings standing in the world: their meshes (shown a length at a time) and
 * their people. `I` is the Interior; `mats` its materials { fit, floor, ceil,
 * glass, board }.
 */
export class Wings {
  constructor(I, built, mats) {
    this.I = I;
    this.P = I.P;
    this.group = new THREE.Group();
    this.group.name = 'inside:wings';
    this.chunks = [];
    for (const { w, chunks } of built || []) {
      chunks.forEach((ch, i) => {
        const g = new THREE.Group();
        g.name = `inside:${w.id}:${i}`;
        g.visible = false;
        for (const [bake, mat, name, order] of [[ch.R.fit, mats.fit, 'fittings'], [ch.R.floor, mats.floor, 'floors'], [ch.R.ceil, mats.ceil, 'ceilings'], [ch.R.glass, mats.glass, 'glass', 2], [ch.R.board, mats.board, 'boards']]) {
          const m = bake.mesh(mat, `${g.name}:${name}`);
          if (!m) continue;
          if (order) m.renderOrder = order;
          // It does not rain in here either: the head's fittings say so each frame they are drawn, and down a wing they may not be.
          if (name === 'fittings' && I.fit) m.onBeforeRender = I.fit.onBeforeRender;
          g.add(m);
        }
        this.group.add(g);
        this.chunks.push({ w, u0: ch.u0, u1: ch.u1, group: g });
      });
    }
    this.still = [];
    this.movers = [];
    this.list = [];
    this.crowd = null;
    this.at = null;
    this.shown = 0;
    I.group.add(this.group);
  }

  /**
   * Who is in the wings: seated at the gates, behind the counters, at the
   * glass, a few walking. Numbers only; `taken` gets each taken seat's key
   * (activities.js offers the others to the walker).
   */
  people(rnd, busy, taken) {
    const P = this.P;
    const I = this.I;
    const cap = PEOPLE[I.tier] || PEOPLE.high;
    const y = I.e + UP + FLOOR;
    const still = [];
    const movers = [];
    const person = (u, b, fu, fb, o = {}) => {
      const x = P.F.x(u);
      const z = P.F.z(P.T.front + b);
      const dx = P.F.x(u + fu) - x;
      const dz = P.F.z(P.T.front + b + fb) - z;
      return { u, x, y, z, yaw: Math.atan2(-dx, -dz), walk: rnd() * 6, moving: false, shift: rnd() * 6, outfit: 5, bag: rnd() < 0.45, hidden: false, look: Math.floor(rnd() * 997), sit: false, route: null, ...o };
    };
    for (const w of P.wings) {
      const mine = [];
      // The shops: somebody behind every counter, somebody buying or looking.
      for (const s of w.shops) {
        const mu = (s.u0 + s.u1) / 2;
        const counter = s.kind === 'coffee' || s.kind === 'burger' || s.kind === 'pizza';
        mine.push(person(mu + (rnd() - 0.5) * 2, counter ? s.b1 - 1.6 : s.b1 - 1.5, 0, -1, { outfit: 7, bag: false, keep: true }));
        if (counter) for (let i = 0; i < 1 + Math.round(busy * 2); i++) mine.push(person(mu + (rnd() - 0.5) * 0.6, s.b1 - 3.8 - i * 0.85, 0, 1, { bag: rnd() < 0.5 }));
        else mine.push(person(mu + (rnd() - 0.5) * (s.u1 - s.u0 - 3) * 0.6, s.b0 + 1.2, rnd() - 0.5, 1, { bag: rnd() < 0.6 }));
      }
      // At the glass beside each gate: somebody watching their aeroplane.
      for (const g of w.gates) if (rnd() < 0.4 + busy * 0.4) mine.push(person(g.link - 4 - rnd() * 3, 0.95, 0, -1, { bag: rnd() < 0.5 }));
      // The seats: a gate's fill up; the rows between have the odd reader.
      w.seatBlocks.forEach((q, k) => {
        const n = Math.round((q.u1 - q.u0) / 0.62);
        const each = (q.u1 - q.u0) / n;
        const p = q.gate !== null ? 0.12 + busy * 0.22 : 0.03 + busy * 0.06;
        for (let i = 0; i < n; i++) {
          if (rnd() > p) continue;
          const s = rnd() < 0.5 ? -1 : 1;
          mine.push(person(q.u0 + (i + 0.5) * each, q.b + s * 0.42, 0, s, { sit: true, bag: false, seat: `${w.id}:${k}:${i}:${s}` }));
        }
      });
      // No more than fills the crowd about one and a half times over, down the whole wing; the staff stay.
      const want = Math.round(cap * 1.5);
      const drop = mine.length > want ? 1 - want / mine.length : 0;
      for (const p of mine) {
        if (!p.keep && drop && rnd() < drop) continue;
        if (p.seat) taken.add(p.seat);
        still.push(p);
      }
      // A few on the move, up and down the walkway.
      const walkers = Math.max(2, Math.round(cap * 0.12));
      for (let i = 0; i < walkers; i++) {
        const r = w.routes[i % w.routes.length];
        const t = rnd();
        const a = r.pts[0];
        const c = r.pts[1];
        const p = person(a[0] + (c[0] - a[0]) * t, a[1], 1, 0, { route: r, t, dir: rnd() < 0.5 ? 1 : -1, v: 1.05 + rnd() * 0.45, moving: true, outfit: i % 7 === 6 ? 6 : 5, bag: rnd() < 0.8 });
        p.len = Math.abs(c[0] - a[0]);
        movers.push(p);
      }
    }
    still.sort((p, q) => p.u - q.u);
    this.still = still;
    this.movers = movers;
    if (!still.length && !movers.length) return;
    this.crowd = new Crowd(cap, { simple: I.low, rnd, indoor: true });
    this.crowd.mesh.frustumCulled = false;
    this.crowd.group.name = 'inside:wing-people';
    this.crowd.group.visible = false;
    this.group.add(this.crowd.group);
  }

  /** How many people the wings hold (drawn or not). */
  get count() {
    return this.still.length + this.movers.length;
  }

  /** The nearest of the still people to `u`, in their order along the building, and the walkers near enough. */
  choose(u) {
    const S = this.still;
    const cap = this.crowd.max;
    const list = this.list;
    list.length = 0;
    for (const p of this.movers) if (Math.abs(p.u - u) < PEOPLE_M && list.length < cap) list.push(p);
    const room = cap - list.length;
    // The first one past u, then out both ways, nearest first.
    let lo = 0;
    let hi = S.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (S[m].u < u) lo = m + 1;
      else hi = m;
    }
    let a = lo - 1;
    let c = lo;
    let n = 0;
    while (n < room) {
      const da = a >= 0 ? u - S[a].u : Infinity;
      const dc = c < S.length ? S[c].u - u : Infinity;
      if (Math.min(da, dc) > PEOPLE_M) break;
      if (da <= dc) a--;
      else c++;
      n++;
    }
    for (let i = a + 1; i < c; i++) list.push(S[i]);
  }

  /** Every frame the building is open. `u` is the walker along the building; `up`: on the upper floor (or a bridge). */
  update(dt, u, up, cam) {
    let shown = 0;
    for (const ch of this.chunks) {
      const d = Math.max(ch.u0 - u, 0, u - ch.u1);
      const on = up && d < SEE;
      if (ch.group.visible !== on) ch.group.visible = on;
      if (on) shown++;
    }
    this.shown = shown;
    const C = this.crowd;
    if (!C) return;
    if (C.group.visible !== shown > 0) C.group.visible = shown > 0;
    if (!shown) {
      this.at = null;
      return;
    }
    const F = this.P.F;
    for (const p of this.movers) {
      p.t += (p.dir * p.v * dt) / p.len;
      if (p.t > 1 || p.t < 0) {
        p.dir = -p.dir;
        p.t = Math.max(0, Math.min(1, p.t));
      }
      const a = p.route.pts[0];
      const c = p.route.pts[1];
      p.u = a[0] + (c[0] - a[0]) * p.t;
      const x = F.x(p.u);
      if (x !== p.x) p.yaw = Math.atan2(-(x - p.x), 0);
      p.x = x;
      p.walk += p.v * dt * STRIDE;
    }
    if (this.at === null || Math.abs(u - this.at) > RESELECT_M) {
      this.at = u;
      this.choose(u);
    }
    C.draw(this.list, cam);
  }

  hide() {
    for (const ch of this.chunks) ch.group.visible = false;
    if (this.crowd) this.crowd.group.visible = false;
    this.shown = 0;
    this.at = null;
  }

  dispose() {
    if (this.crowd) this.crowd.dispose();
    this.crowd = null;
    this.still = [];
    this.movers = [];
    this.list = [];
  }
}
