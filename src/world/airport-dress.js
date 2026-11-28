/**
 * What a real airport has that the first load does not pay for.
 *
 * Owner, 2026-11-27: "please upgrade airports ... make sure models arent
 * shit". world/apron.js draws the terminal's massing (a head house and two
 * lower wings on a long one), the stands and the crews; world/airport.js the
 * tower, hangars, fire station, fuel farm and car park. This module is fetched
 * after the world is up (features/airport-real.js) and adds, in small steps,
 * sized to the class of field:
 *
 *   TRIM, on every quality, the terminal's architecture that apron.js no
 *   longer carries:
 *     the vault's bent edge at each end, its rooflights, (not Low) its ribs
 *     and plant and the glazing bars of its end walls; on a long terminal the
 *     wings' clerestory along their flat roofs and their roof plant, and the
 *     head house's oversailing kerb canopy on tie rods with a portal over each
 *     entrance
 *
 *   DRESSING, not on Low:
 *     every airliner stand   a no-parking hatch under the jet bridge's sweep,
 *                            and an equipment bay along the wingtip line with
 *                            what waits there: baggage carts, container
 *                            dollies, a power unit, a tow bar, steps
 *     light stands           tie-down points
 *     the hub                a multi-storey car park and an office block
 *                            inside the forecourt loop, a general-aviation
 *                            terminal behind the GA apron
 *     a grass strip          a fuel pump, a picnic table by the clubhouse and
 *                            a landing T by the windsock: no more than that
 *     an air base            nothing: it has its own furniture (scenery.js)
 *
 * dressPlan() is pure numbers — where everything goes, each footprint checked
 * against the layout's runways, taxiways, aprons, stands, buildings, the pads,
 * the roads and whatever already stands there — so the node check can ask it
 * on every map. dressAirport() draws the plan: five meshes at most, in the
 * apron's own materials, nothing that moves and no lights, so nothing to do
 * per frame.
 */

import * as THREE from '../vendor/three.module.js';
import { MAP, OBSTACLES, addObstacleAt, heightAt } from './terrain.js';
import { Batch } from './airport-kit.js';
import { landsideRing, CARPARK_W } from './airport-layout.js';
import { OFFICE_TILE, officeFloors } from './airport.js';
import { PADS } from './pads.js';

/** The most meshes this ever adds. */
export const DRESS_MAX_MESHES = 5;

const WHITE = 0xe8ecef;
const STEEL = 0xa8b0b8;
const CONCRETE = 0xb9bcb8;
const DARK = 0x2b3640;
const TYRE = 0x1b1d20;
const YELLOW = 0xf2c53d;
const RED = 0xd23c2a;
const CART = [0x2f5f9e, 0xd23c3c, 0x2f8f5b, 0xe9b925, 0x7d4a9e, 0xe9ecee];

const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
const box4 = (xa, xb, za, zb) => ({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb) });

/** Every stand on the field: the terminal's and the other aprons'. */
export function allStands(lay) {
  const out = [...(lay.stands || [])];
  for (const a of lay.aprons || []) out.push(...(a.stands || []));
  return out;
}

/** Everything paved or built on the field, as rectangles (a rapid exit by its bounding box). */
export function fieldKeepOuts(lay) {
  const out = [];
  const add = (r, kind) => r && Number.isFinite(r.x0) && out.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, kind });
  for (const r of lay.runways || []) add(r, 'runway');
  for (const r of lay.pavement || []) add(r, r.kind || 'pavement');
  for (const t of lay.taxiways || []) add(t.rect, 'taxiway');
  for (const t of [...(lay.links || []), ...(lay.connectors || [])]) add(t.rect, 'taxiway');
  for (const e of lay.rapidExits || []) {
    // (ua at w0 to ub at w1, halfU either side: airport-layout.js onRapidExit.)
    const za = lay.frame.z(e.w0);
    const zb = lay.frame.z(e.w1);
    add({ x0: lay.frame.x(Math.min(e.ua, e.ub) - e.halfU), x1: lay.frame.x(Math.max(e.ua, e.ub) + e.halfU), z0: Math.min(za, zb), z1: Math.max(za, zb) }, 'taxiway');
  }
  if (lay.apron) add(lay.apron.rect, 'apron');
  for (const a of lay.aprons || []) {
    add(a.rect, 'apron');
    if (a.shed) add(a.shed.rect, 'building');
  }
  for (const s of allStands(lay)) add(s.box, 'stand');
  for (const b of lay.buildings || []) add(b.clear || b.rect, 'building');
  for (const k of ['fire', 'fuel', 'carPark', 'tower']) if (lay[k]) add(lay[k].rect, 'building');
  return out;
}

/**
 * May something be built on `r` (a world rectangle)? Clear by `m` metres of
 * all the field's own ground (fieldKeepOuts), of every pad, of every obstacle
 * standing below 12 m, and of the roads; and the ground under it dry and level.
 *   env: { height(x, z), obstacles, pads, road(x, z) }  each optional
 */
export function siteClear(lay, r, env = {}, m = 4, outs = fieldKeepOuts(lay)) {
  if (outs.some((o) => hit(r, o, m))) return false;
  for (const p of env.pads || []) {
    const q = p.pos || p;
    const rad = (p.r || 11) + 14 + m;
    if (q.x > r.x0 - rad && q.x < r.x1 + rad && q.z > r.z0 - rad && q.z < r.z1 + rad) return false;
  }
  for (const o of env.obstacles || []) if (o.y0 < lay.elev + 12 && hit(r, o, m)) return false;
  const h = env.height;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const x = r.x0 + ((r.x1 - r.x0) * i) / 4;
      const z = r.z0 + ((r.z1 - r.z0) * j) / 4;
      if (env.road && env.road(x, z)) return false;
      if (!h) continue;
      const y = h(x, z);
      if (!(y > 1.2) || Math.abs(y - lay.elev) > 1.2) return false;
    }
  }
  return true;
}

/**
 * Where everything goes. Pure: the same layout and the same `env` give the
 * same plan.
 *   { cls, long, bays, hatches, ties, buildings, small }
 *   bays      { x0, x1, z0, z1, big, n, stand }   an equipment bay, on its own stand
 *   hatches   { x0, x1, z0, z1 }                  under a jet bridge's sweep
 *   ties      { x, z }                            tie-down points
 *   buildings { kind, x0, x1, z0, z1, H, ... }    'multistorey' | 'offices' | 'ga'
 *   small     { kind, x, z, ... }                 'pump' | 'bench' | 'landingT'
 * `env.skip` is a set of building kinds something else already draws (a World
 * Map persona's extras).
 */
export function dressPlan(lay, env = {}) {
  const plan = { cls: lay.cls, long: false, bays: [], hatches: [], ties: [], buildings: [], small: [] };
  const T = lay.terminal;
  const F = lay.frame;
  if (!F) return plan;
  const strip = lay.shape === 'strip';
  const stands = allStands(lay);
  const outs = fieldKeepOuts(lay);
  const skip = env.skip || new Set();

  if (!lay.military) {
    for (const st of stands) {
      if (!st.box) continue;
      if (st.size === 'light') {
        // Three rings in the ground: one under each wing, one under the tail.
        const w = st.noseW - Math.min(6, st.depth * 0.35);
        plan.ties.push({ x: F.x(st.u - 3.6), z: F.z(w) }, { x: F.x(st.u + 3.6), z: F.z(w) }, { x: F.x(st.u), z: F.z(st.noseW - st.depth + 3.5) });
        continue;
      }
      if (strip) continue;
      const heavy = st.size === 'heavy';
      // The bay: on the starboard side (away from the bridge and the steps), outboard of the
      // bowser and the baggage train (world/apron.js servicePoses), inside the wingtip line.
      const d0 = heavy ? 24 : 16.5;
      const d1 = Math.min(st.pitch / 2 - 1.5, d0 + 12);
      if (d1 - d0 >= 3.4) {
        const bay = box4(F.x(st.u - lay.side * d0), F.x(st.u - lay.side * d1), F.z(st.noseW - 13.5), F.z(st.noseW + 1));
        if (!stands.some((o) => o !== st && o.box && hit(bay, o.box, -0.01))) plan.bays.push({ ...bay, big: d1 - d0 > 8, n: st.number || 1, stand: st.id });
      }
      // The bridge's sweep, from the rotunda to the door.
      if (st.bridge && lay.bridges && T) {
        plan.hatches.push(box4(F.x(st.u + lay.side * 3.2), F.x(st.u + lay.side * ((heavy ? 16 : 9) + 3.5)), F.z(st.noseW - 9.5), F.z(st.noseW + 2.2)));
      }
    }
  }

  const tryAt = (kind, r, extra = {}, m = 4) => {
    if (skip.has(kind) || !siteClear(lay, r, env, m, outs) || plan.buildings.some((b) => hit(b, r, 6))) return false;
    plan.buildings.push({ kind, ...r, ...extra });
    return true;
  };

  if (T && T.rect && !lay.military && !strip) {
    plan.long = T.u1 - T.u0 >= 520;
    const R = landsideRing(lay);
    if (lay.cls === 'hub' && R && R.inRing && lay.carPark) {
      // Inside the forecourt loop, either side of the surface car park: the land the loop goes round.
      const w0 = T.back + CARPARK_W + 6;
      const w1 = T.back + R.farW - 12;
      const half = lay.carPark.width / 2;
      const room = R.L - 14 - (half + 22);
      if (w1 - w0 >= 56 && room >= 70) {
        const d = Math.min(64, w1 - w0);
        for (const s of [1, -1]) {
          const ua = R.mid + s * (half + 22);
          if (tryAt('multistorey', box4(F.x(ua), F.x(ua + s * 92), F.z(w0), F.z(w0 + d)), { H: 16.5, levels: 5, s })) break;
        }
        for (const s of [-1, 1]) {
          const ua = R.mid + s * (half + 40);
          if (tryAt('offices', box4(F.x(ua), F.x(ua + s * 66), F.z(w0 + 8), F.z(w0 + 26)), { H: 30 })) break;
        }
      }
    }
    // A general-aviation terminal behind a GA apron that has no shed of its own.
    for (const a of lay.aprons || []) {
      if (a.id !== 'ga' || a.shed) continue;
      const um = (a.u0 + a.u1) / 2;
      tryAt('ga', box4(F.x(um - 21), F.x(um + 21), F.z(a.w1 + 7), F.z(a.w1 + 21)), { H: 6.5 }, 3);
    }
  }

  if (strip && !lay.military) {
    const near = (x, z, m) => outs.some((o) => x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m);
    const dry = (x, z) => !env.height || (env.height(x, z) > 1.2 && Math.abs(env.height(x, z) - lay.elev) < 1.5);
    const free = (x, z, m) => !(env.obstacles || []).some((o) => o.y0 < lay.elev + 12 && x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m) && !(env.road && env.road(x, z));
    if (T && T.rect) {
      // A picnic table off the end of the clubhouse, on the grass.
      for (const s of [1, -1]) {
        const x = F.x((s > 0 ? T.u1 : T.u0) + s * 6);
        const z = F.z((T.front + T.back) / 2);
        if (!near(x, z, 2.5) && dry(x, z) && free(x, z, 2.5)) {
          plan.small.push({ kind: 'bench', x, z });
          break;
        }
      }
    }
    // A fuel pump on its own island off an end of the apron, by the noses.
    const a = lay.apron;
    if (a) {
      for (const [u, w] of [[a.u0 - 3.4, a.w1 - 7], [a.u1 + 3.4, a.w1 - 7]]) {
        const x = F.x(u);
        const z = F.z(w);
        if (stands.some((s) => s.box && x > s.box.x0 - 2.2 && x < s.box.x1 + 2.2 && z > s.box.z0 - 1.2 && z < s.box.z1 + 1.2)) continue;
        if (outs.some((o) => o.kind !== 'apron' && o.kind !== 'stand' && x > o.x0 - 4 && x < o.x1 + 4 && z > o.z0 - 4 && z < o.z1 + 4)) continue;
        if (!free(x, z, 2.5) || !dry(x, z)) continue;
        plan.small.push({ kind: 'pump', x, z });
        break;
      }
    }
    // A landing T by the windsock.
    const ws = lay.windsock;
    if (ws) {
      for (const [dx, dw] of [[16, 0], [-16, 0], [0, 12]]) {
        const x = ws.x + dx;
        const z = ws.z + lay.frame.side * dw;
        if (near(x, z, 9) || !dry(x, z) || !free(x, z, 6)) continue;
        plan.small.push({ kind: 'landingT', x, z });
        break;
      }
    }
  }
  return plan;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

/** A bent slab along a vault's skin at x = ex: `d0`..`d1` metres outside (+) or inside (-) the skin, `hw` half as thick along x. */
function arcSlab(b, V, ex, hw, d0, d1, seg, col) {
  const pos = [];
  const ring = (a, d) => [V.zC + Math.sin(a) * (V.R + d), V.yC + Math.cos(a) * (V.R + d)];
  const quad = (p, q, r, t) => pos.push(...p, ...q, ...r, ...p, ...r, ...t);
  for (let i = 0; i < seg; i++) {
    const a0 = -V.halfArc + (2 * V.halfArc * i) / seg;
    const a1 = -V.halfArc + (2 * V.halfArc * (i + 1)) / seg;
    const [zo0, yo0] = ring(a0, d1);
    const [zo1, yo1] = ring(a1, d1);
    const [zi0, yi0] = ring(a0, d0);
    const [zi1, yi1] = ring(a1, d0);
    for (const xs of [ex - hw, ex + hw]) quad([xs, yo0, zo0], [xs, yo1, zo1], [xs, yi1, zi1], [xs, yi0, zi0]);
    quad([ex - hw, yo0, zo0], [ex + hw, yo0, zo0], [ex + hw, yo1, zo1], [ex - hw, yo1, zo1]);
    quad([ex - hw, yi0, zi0], [ex - hw, yi1, zi1], [ex + hw, yi1, zi1], [ex + hw, yi0, zi0]);
  }
  // Every face both ways round is cheaper than getting each winding right by
  // hand, and a slab this thin hides its inside faces.
  const idx = [];
  for (let i = 0; i < pos.length / 3; i += 3) idx.push(i, i + 1, i + 2, i, i + 2, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.add(g, new THREE.Matrix4(), col);
  g.dispose();
}

/** The terminal's architecture. `ap` is the Apron (its parts and roofs), `low` the Low quality. */
function trim(b, ap, low) {
  const lay = ap.lay;
  const T = lay.terminal;
  const F = lay.frame;
  const E = lay.elev;
  const zFront = F.z(T.front);
  const zBack = F.z(T.back);
  const dz = Math.sign(zBack - zFront);
  const D = T.depth;
  const long = ap.roofs.length > 1;
  for (const r of ap.roofs) {
    const len = r.x1 - r.x0;
    const xc = (r.x0 + r.x1) / 2;
    if (r.head) {
      const half = r.span / 2;
      const R = (half * half + r.rise * r.rise) / (2 * r.rise);
      const V = { R, halfArc: Math.asin(Math.min(1, half / R)), yC: r.eave + r.rise - R, zC: r.zC };
      const roofAt = (z) => V.yC + Math.sqrt(Math.max(0, R * R - (z - r.zC) * (z - r.zC)));
      // The fascia follows the curve at each end: 1.1 m deep, 0.4 m thick.
      for (const ex of [r.x0, r.x1]) arcSlab(b, V, ex, 0.2, -1.05, 0.05, 20, WHITE);
      // Rooflights along the crown.
      b.box(len * 0.82, 0.2, Math.min(4, r.span * 0.08), xc, roofAt(r.zC) + 0.02, r.zC, 0x9fb6c8);
      if (low) continue;
      // Ribs over the skin, a bay apart.
      const n = Math.max(3, Math.round(len / 24));
      for (let k = 0; k <= n; k++) arcSlab(b, V, r.x0 + 0.6 + ((len - 1.2) * k) / n, 0.17, -0.02, 0.32, 10, 0xb9c0c6);
      // Plant, set back behind the crown.
      const zp = r.zC + dz * r.span * 0.2;
      for (let x = r.x0 + 18; x < r.x1 - 12; x += 34) b.box(7, 2.4, 5, x, roofAt(zp) + 0.9, zp, 0x8d949c);
      // The end walls under the vault: glazing bars up to the curve, and a sill.
      const yb = E + T.H + 0.4;
      for (const [ex, s] of [[ap.parts[0].x0, -1], [ap.parts[0].x1, 1]]) {
        const x = ex + s * 0.16;
        for (let k = 1; k < 8; k++) {
          const z = zFront + ((zBack - zFront) * k) / 8;
          const top = roofAt(z) - 0.25;
          if (top - yb > 0.5) b.box(0.22, top - yb, 0.3, x, (top + yb) / 2, z, WHITE);
        }
        b.box(0.3, 0.3, D - 1, x, yb + 0.15, (zFront + zBack) / 2, WHITE);
      }
      continue;
    }
    /*
     * A wing's flat roof: a clerestory down the middle of it — a raised
     * monitor with a band of glass each side and a cap that oversails — and
     * the plant in a row on the kerb's side of it.
     */
    const y0 = r.eave + 0.15;
    const outer = r.x0 < ap.roofs[0].x0 ? -1 : 1;
    const xa = outer < 0 ? r.x0 + 10 : r.x0 + 4;
    const xb = outer < 0 ? r.x1 - 4 : r.x1 - 10;
    const mw = Math.min(12, r.span * 0.22);
    const xm = (xa + xb) / 2;
    b.box(xb - xa, 2.5, mw, xm, y0 + 1.25, r.zC, 0xd7dce0);
    b.box(xb - xa + 1.6, 0.3, mw + 2.4, xm, y0 + 2.65, r.zC, WHITE);
    for (const s of [-1, 1]) b.box(xb - xa - 1.2, 1.5, 0.12, xm, y0 + 1.45, r.zC + s * (mw / 2 + 0.03), 0x2d4254);
    if (low) continue;
    for (let x = xa + 0.6; x <= xb - 0.5; x += 6) for (const s of [-1, 1]) b.box(0.16, 1.5, 0.14, x, y0 + 1.45, r.zC + s * (mw / 2 + 0.12), WHITE);
    const zp = r.zC + dz * r.span * 0.33;
    for (let x = xa + 14, k = 0; x < xb - 8; x += 38, k++) {
      b.box(6.5, 1.9, 3.6, x, y0 + 0.95, zp, 0x8d949c);
      b.box(6.9, 0.14, 4, x, y0 + 1.97, zp, 0x767d85);
      if (k % 2) b.cyl(0.45, 0.45, 2.6, x + 6, y0, zp, STEEL, 8);
    }
    // A walkway of gratings along the airside edge, for whoever looks after the roof.
    b.box(xb - xa, 0.06, 1.1, xm, y0 + 0.05, r.zC - dz * (r.span / 2 - 2.6), 0x9aa0a6);
  }

  if (!long) return;
  /*
   * The head house's kerb: a canopy high over the pavement and the set-down
   * lane, hung from the wall on tie rods (nothing of it stands on the kerb,
   * where people walk), and a white portal framing each entrance above the
   * low canopy.
   */
  const head = ap.parts[0];
  const yc = E + 13.8;
  const cw = head.w - 30;
  const cd = 12;
  b.box(cw, 0.5, cd, head.cx, yc, zBack + dz * (cd / 2 + 0.2), 0xd9dee2);
  b.box(cw + 0.6, 1.0, 0.35, head.cx, yc + 0.1, zBack + dz * (cd + 0.3), WHITE);
  for (const s of [-1, 1]) b.box(0.35, 1.0, cd, head.cx + s * (cw / 2 + 0.12), yc + 0.1, zBack + dz * (cd / 2 + 0.2), WHITE);
  const nRod = Math.max(2, Math.round(cw / 18));
  for (let k = 0; k <= nRod; k++) {
    const x = head.cx - cw / 2 + 1 + ((cw - 2) * k) / nRod;
    b.tube(x, E + head.H - 2.6, zBack + dz * 0.5, x, yc + 0.25, zBack + dz * (cd - 1.6), 0.09, STEEL, 5);
    if (!low) b.box(0.3, 0.5, cd - 0.4, x, yc - 0.45, zBack + dz * (cd / 2 + 0.2), 0xc2c8cd);
  }
  addObstacleAt(head.cx, zBack + dz * (cd / 2 + 0.2), cw, cd, yc - 0.8, 1.6, 'You flew into the terminal');
  const W = T.rect.x1 - T.rect.x0;
  const cx = (T.rect.x0 + T.rect.x1) / 2;
  for (const s of [-1, 1]) {
    const x = cx + (s * W) / 6;
    for (const e of [-1, 1]) b.box(0.9, 5.7, 1.3, x + e * 16, E + 9.75, zBack + dz * 0.75, WHITE);
    b.box(32.9, 0.9, 1.3, x, E + 12.45, zBack + dz * 0.75, WHITE);
  }
}

/* What waits in an equipment bay. Each is drawn about (x, z) with its length along the terminal's depth. */

function wheels(b, x, y, z, hl, hw, r = 0.28) {
  for (const a of [-1, 1]) for (const c of [-1, 1]) b.box(0.22, r * 2, r * 2, x + c * hw, y + r, z + a * hl, TYRE);
}

function baggageCart(b, x, y, z, col) {
  wheels(b, x, y, z, 1.0, 0.72);
  b.box(1.55, 0.14, 2.9, x, y + 0.62, z, 0x4d545b);
  for (const a of [-1.38, 1.38]) for (const c of [-0.72, 0.72]) b.box(0.07, 1.2, 0.07, x + c, y + 1.28, z + a, 0x4d545b);
  b.box(1.65, 0.08, 3.0, x, y + 1.9, z, col);
  // Curtains down the far side and the ends; the near side open, bags in it.
  b.box(0.05, 1.1, 2.8, x + 0.76, y + 1.3, z, col);
  b.box(1.1, 0.5, 2.2, x - 0.1, y + 0.94, z, 0x3a3f46);
  b.box(0.7, 0.4, 1.2, x + 0.1, y + 1.38, z + 0.3, 0x6b4a34);
}

function containerDolly(b, x, y, z, k) {
  wheels(b, x, y, z, 1.25, 0.95, 0.2);
  b.box(2.2, 0.16, 3.4, x, y + 0.5, z, 0x5a6066);
  if (k % 4 === 3) return; // an empty one now and then
  // An LD3: aluminium, one lower corner cut away, a coloured door curtain.
  b.box(1.56, 1.63, 2.0, x + 0.1, y + 1.4, z, 0xc9ced2);
  b.box(0.5, 1.0, 2.0, x - 0.86, y + 1.72, z, 0xc9ced2);
  b.box(1.5, 1.3, 0.04, x + 0.1, y + 1.4, z + 1.02, CART[k % CART.length]);
  b.box(2.1, 0.06, 2.04, x - 0.18, y + 2.25, z, 0xaeb4b9);
}

function powerUnit(b, x, y, z) {
  wheels(b, x, y, z, 0.9, 0.7, 0.26);
  b.box(1.5, 1.15, 2.7, x, y + 1.0, z, 0xe9b925);
  b.box(1.54, 0.3, 0.9, x, y + 1.3, z - 0.6, DARK);
  b.box(1.3, 0.08, 2.5, x, y + 1.62, z, 0xc9a01c);
  b.box(0.1, 0.1, 1.5, x, y + 0.5, z + 2.05, 0x4d545b);
}

function towBar(b, x, y, z) {
  b.box(0.14, 0.14, 4.6, x, y + 0.42, z, YELLOW);
  for (const c of [-0.5, 0.5]) b.box(0.2, 0.5, 0.5, x + c, y + 0.25, z + 0.4, TYRE);
  b.box(1.0, 0.08, 0.08, x, y + 0.3, z + 0.4, 0x4d545b);
  b.box(0.3, 0.2, 0.4, x, y + 0.42, z - 2.4, 0x4d545b);
}

function steps(b, x, y, z) {
  wheels(b, x, y, z, 1.5, 0.75, 0.24);
  b.box(1.6, 0.2, 4.2, x, y + 0.55, z, 0xe9ecee);
  for (let i = 0; i < 9; i++) b.box(1.3, 0.12, 0.34, x, y + 0.9 + i * 0.3, z - 1.7 + i * 0.36, 0xb8bec4);
  b.box(1.4, 0.1, 1.1, x, y + 3.45, z + 1.75, 0xb8bec4);
  for (const c of [-0.72, 0.72]) {
    b.tube(x + c, y + 1.7, z - 1.8, x + c, y + 4.3, z + 1.3, 0.035, YELLOW, 4);
    b.box(0.05, 0.95, 1.1, x + c, y + 3.95, z + 1.75, YELLOW);
    b.box(0.08, 2.75, 0.08, x + c, y + 2.05, z + 1.9, 0x8d949c);
  }
}

/** One bay's paint and what is parked in it. */
function drawBay(vc, paint, bay, y) {
  const { x0, x1, z0, z1 } = bay;
  const xm = (x0 + x1) / 2;
  const zm = (z0 + z1) / 2;
  const py = y + 0.083;
  // A white box, broken at the end the tugs come and go by.
  for (const x of [x0, x1]) paint.flat(0.15, z1 - z0, x, py, zm, 0xeeeeee);
  for (const z of [z0, z1]) paint.flat(x1 - x0, 0.15, xm, py, z, 0xeeeeee);
  const n = bay.n;
  const lanes = Math.max(1, Math.floor((x1 - x0 - 0.6) / 2.9));
  const lw = (x1 - x0) / lanes;
  for (let i = 0; i < lanes; i++) {
    const x = x0 + lw * (i + 0.5);
    const kind = (n * 7 + i * 3) % 6;
    // Two to a lane, nose to tail, out of whatever this stand's crew keeps.
    const za = zm - 3.3;
    const zb = zm + 3.3;
    if (kind === 0 || kind === 3) {
      baggageCart(vc, x, y, za, CART[(n + i) % CART.length]);
      baggageCart(vc, x, y, zb, CART[(n + i) % CART.length]);
      vc.box(0.08, 0.08, 3.7, x, y + 0.45, zm, 0x4d545b);
    } else if (kind === 1 || kind === 4) {
      containerDolly(vc, x, y, za, n + i);
      containerDolly(vc, x, y, zb, n + i + 1);
      vc.box(0.08, 0.08, 3.2, x, y + 0.42, zm, 0x4d545b);
    } else if (kind === 2) {
      powerUnit(vc, x, y, za);
      towBar(vc, x, y, zb - 0.2);
    } else if (bay.big) {
      steps(vc, x, y, zm);
    } else {
      towBar(vc, x, y, za + 0.4);
      baggageCart(vc, x, y, zb, CART[(n + 2) % CART.length]);
    }
  }
}

/** Red no-parking hatching: an outline and stripes on the diagonal. */
function drawHatch(paint, r, y) {
  const py = y + 0.083;
  const pts = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1], [r.x0, r.z0]];
  paint.strip(pts, 0.18, py, RED);
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  for (let t = 2.2; t < w + d - 0.6; t += 2.2) {
    // The line x - x0 + z - z0 = t, cut to the box.
    const ax = r.x0 + Math.min(t, w);
    const az = r.z0 + Math.max(0, t - w);
    const bx = r.x0 + Math.max(0, t - d);
    const bz = r.z0 + Math.min(t, d);
    paint.strip([[ax, az], [bx, bz]], 0.14, py, RED);
  }
}

function multistorey(b, q, E) {
  const w = q.x1 - q.x0;
  const d = q.z1 - q.z0;
  const xm = (q.x0 + q.x1) / 2;
  const zm = (q.z0 + q.z1) / 2;
  const fh = (q.H - 0.5) / q.levels;
  b.slab(q.x0 - 0.3, q.x1 + 0.3, E - 1.6, E + 0.12, q.z0 - 0.3, q.z1 + 0.3, CONCRETE);
  // The shade inside: what you see between the decks is dark, not the field beyond.
  b.box(w - 14, q.H - 1.2, d - 14, xm, E + (q.H - 1.2) / 2 + 0.1, zm, 0x343a40);
  for (let l = 1; l <= q.levels; l++) {
    const y = E + l * fh;
    b.box(w, 0.45, d, xm, y, zm, 0xc4c7c5);
    // The edge beam and crash barrier of each deck, a little proud.
    for (const s of [-1, 1]) {
      b.box(w + 0.5, 1.15, 0.25, xm, y + 0.55, zm + s * (d / 2 + 0.05), 0xdfe3e5);
      b.box(0.25, 1.15, d + 0.5, xm + s * (w / 2 + 0.05), y + 0.55, zm, 0xdfe3e5);
    }
  }
  // Columns round the edge, two bays of cars apart.
  for (let x = q.x0 + 0.5; x <= q.x1 - 0.4; x += (w - 1) / Math.round(w / 7.6)) for (const s of [-1, 1]) b.box(0.55, q.H - 0.5, 0.55, x, E + (q.H - 0.5) / 2, zm + s * (d / 2 - 0.4), 0xaeb2b0);
  for (let z = q.z0 + 0.5 + (d - 1) / Math.round(d / 7.6); z < q.z1 - 1; z += (d - 1) / Math.round(d / 7.6)) for (const s of [-1, 1]) b.box(0.55, q.H - 0.5, 0.55, xm + s * (w / 2 - 0.4), E + (q.H - 0.5) / 2, z, 0xaeb2b0);
  // Stair and lift towers at two corners, glazed down the middle.
  for (const [sx, sz] of [[-1, -1], [1, 1]]) {
    const x = xm + sx * (w / 2 - 3.2);
    const z = zm + sz * (d / 2 + 2.6);
    b.box(6.4, q.H + 3.4, 6, x, E + (q.H + 3.4) / 2, z, 0xd3d7da);
    b.box(2.2, q.H + 1.2, 0.1, x, E + (q.H + 1.2) / 2 + 0.6, z + sz * 3.03, 0x2d4254);
    b.box(6.9, 0.3, 6.5, x, E + q.H + 3.5, z, WHITE);
    b.box(2.6, 2.6, 0.12, x + 1.6 * -sx, E + q.H + 1.2, z + sz * 3.05, 0x1f5fae);
  }
  // The ramp: a drum at the end away from the terminal's middle.
  const rx = xm + q.s * (w / 2 + 9.5);
  const drum = (r0, r1, h, y, col, open) => b.cyl(r0, r1, h, rx, y, zm, col, 28, { open });
  drum(4.2, 4.2, q.H + 1.2, E, 0xd3d7da, false);
  for (let l = 0; l <= q.levels; l++) {
    const y = E + l * fh;
    if (l) drum(9.4, 9.4, 0.45, y - 0.22, 0xc4c7c5, false);
    drum(9.6, 9.6, 1.15, y, 0xdfe3e5, true);
  }
  b.box(4, 0.45, 7.5, xm + q.s * (w / 2 + 1.5), E + q.H - 0.5, zm, 0xc4c7c5);
  // The open top deck: bays, some cars, and lamps.
  const yt = E + q.levels * fh + 0.23;
  const tones = [0xb9bec4, 0x2c3a52, 0x8a1f24, 0xe6e8ea, 0x30343a, 0x4a6a8a, 0x6e7378];
  let k = 0;
  for (const rz of [-1, 1]) {
    for (let x = q.x0 + 6; x < q.x1 - 6; x += 2.7, k++) {
      for (const side of [-1, 1]) {
        const z = zm + rz * (d / 4) + side * 2.9;
        if ((k * 5 + side * 2 + rz) % 7 < 3) continue;
        const c = tones[(k * 3 + side + rz + 7) % tones.length];
        b.box(1.8, 0.75, 4.3, x, yt + 0.55, z, c);
        b.box(1.6, 0.55, 2.2, x, yt + 1.2, z + side * 0.2, 0x20262c);
      }
    }
  }
  for (let x = q.x0 + 12; x < q.x1 - 8; x += 24) {
    b.cyl(0.08, 0.12, 6, x, yt, zm, STEEL, 6);
    b.box(0.3, 0.12, 2.4, x, yt + 6, zm, 0xd8dde0);
  }
}

function offices(b, wall, q, E, dz) {
  const w = q.x1 - q.x0;
  const d = q.z1 - q.z0;
  const xm = (q.x0 + q.x1) / 2;
  const zm = (q.z0 + q.z1) / 2;
  b.slab(q.x0 - 2, q.x1 + 2, E - 1.6, E + 0.15, q.z0 - 2, q.z1 + 2, CONCRETE);
  wall.box(w, q.H, d, xm, E + q.H / 2, zm, 0xffffff, 0, OFFICE_TILE);
  // A dark recessed ground floor, a white frame at the corners and the parapet.
  for (const s of [-1, 1]) b.box(w - 2, 3.4, 0.2, xm, E + 1.85, zm + s * (d / 2 + 0.06), DARK);
  b.box(w + 0.8, 1.0, d + 0.8, xm, E + q.H + 0.5, zm, WHITE);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.8, q.H, 0.8, xm + sx * (w / 2), E + q.H / 2, zm + sz * (d / 2), WHITE);
  // Plant and a lift overrun on the roof; a canopy at the door, on the terminal's side.
  b.box(w * 0.4, 2.6, d * 0.5, xm - w * 0.15, E + q.H + 2.3, zm, 0x8d949c);
  b.box(6, 3.6, 6, xm + w * 0.3, E + q.H + 2.8, zm, 0xc4c9cd);
  b.box(14, 0.35, 5, xm, E + 4, zm - dz * (d / 2 + 2.5), WHITE);
  for (const s of [-1, 1]) b.box(0.3, 3.9, 0.3, xm + s * 6.5, E + 2, zm - dz * (d / 2 + 4.6), STEEL);
}

function gaTerminal(b, q, E, dz) {
  const w = q.x1 - q.x0;
  const d = q.z1 - q.z0;
  const xm = (q.x0 + q.x1) / 2;
  const zm = (q.z0 + q.z1) / 2;
  b.slab(q.x0 - 1.5, q.x1 + 1.5, E - 1.5, E + 0.12, q.z0 - 1.5, q.z1 + 1.5, CONCRETE);
  b.box(w, q.H, d, xm, E + q.H / 2, zm, 0xd9dcd8);
  // Glass to the apron, a band of windows to the road, a roof that oversails both.
  b.box(w - 3, q.H - 2.2, 0.14, xm, E + q.H / 2 + 0.2, zm - dz * (d / 2 + 0.05), 0x2d4254);
  for (let x = q.x0 + 1.5; x <= q.x1 - 1.4; x += 3) b.box(0.14, q.H - 2.2, 0.2, x, E + q.H / 2 + 0.2, zm - dz * (d / 2 + 0.12), WHITE);
  b.box(w - 8, 1.5, 0.14, xm, E + 3.4, zm + dz * (d / 2 + 0.05), 0x2d4254);
  b.box(w + 3, 0.5, d + 6, xm, E + q.H + 0.25, zm - dz * 1, WHITE);
  b.box(w + 2.4, 0.1, d + 5.4, xm, E + q.H + 0.55, zm - dz * 1, 0x8d949c);
  for (let x = q.x0 + 1; x <= q.x1 - 0.9; x += (w - 2) / 6) b.box(0.22, q.H, 0.22, x, E + q.H / 2, zm - dz * (d / 2 + 3.4), STEEL);
  b.box(2.2, 2.4, 0.2, xm, E + 1.3, zm + dz * (d / 2 + 0.08), DARK);
  b.box(3.6, 0.3, 1.8, xm, E + 2.75, zm + dz * (d / 2 + 0.9), WHITE);
}

function small(b, it) {
  const y = heightAt(it.x, it.z);
  const { x, z } = it;
  if (it.kind === 'pump') {
    b.box(4.4, 0.7, 2.6, x, y - 0.17, z, CONCRETE);
    b.box(0.9, 1.7, 0.6, x - 0.6, y + 1.03, z, 0xe9ecee);
    b.box(0.92, 0.5, 0.62, x - 0.6, y + 1.45, z, 0xc23a2b);
    b.box(0.5, 0.35, 0.05, x - 0.6, y + 1.05, z + 0.31, DARK);
    b.cyl(0.32, 0.32, 0.22, x + 0.55, y + 0.75, z, 0x30363c, 12, { rx: Math.PI / 2 });
    b.box(0.08, 0.85, 0.08, x + 0.55, y + 0.6, z, STEEL);
    b.box(0.3, 0.55, 0.25, x + 1.35, y + 0.46, z, 0xc23a2b);
    for (const c of [-1.55, 1.55]) b.cyl(0.07, 0.07, 0.9, x + c, y + 0.18, z + 0.75, YELLOW, 6);
  } else if (it.kind === 'bench') {
    const wood = 0x8a6a48;
    b.box(1.9, 0.07, 0.8, x, y + 0.76, z, wood);
    for (const s of [-1, 1]) {
      b.box(1.9, 0.06, 0.28, x, y + 0.45, z + s * 0.72, wood);
      for (const e of [-0.75, 0.75]) b.box(0.08, 0.78, 1.5, x + e, y + 0.38, z, 0x6f5338);
    }
  } else {
    // A landing T: white, on a post it turns on, lying into the usual wind.
    b.cyl(0.08, 0.1, 0.9, x, y, z, STEEL, 6);
    b.box(4.2, 0.12, 0.7, x, y + 0.95, z, 0xf2f2f0);
    b.box(0.7, 0.12, 2.6, x - 1.75, y + 0.95, z, 0xf2f2f0);
  }
}

/**
 * Draw the dressing for `sim`'s airfield into `group`, a step at a time.
 * Returns { pump(ms), ready, plan, meshes }: call pump() each frame until it
 * says true. Nothing is added to the scene until a mesh is whole.
 */
export function dressAirport(sim, group, env = null) {
  const ap = sim.apron;
  const lay = ap && ap.lay;
  const job = { ready: false, plan: null, meshes: 0, longest: 0, pump: () => true };
  if (!lay || !ap.mats || !group) {
    job.ready = true;
    return job;
  }
  const low = ap.quality === 'low';
  const E = lay.elev;
  const dz = lay.frame.side;
  const add = (b, mat, name, cast = true) => {
    const m = b.mesh(mat, { cast, name });
    if (!m) return;
    if (!mat.vertexColors) m.geometry.deleteAttribute('color');
    group.add(m);
    job.meshes++;
  };
  function* run() {
    if (lay.terminal && ap.roofs && ap.parts) {
      const b = new Batch();
      trim(b, ap, low);
      yield;
      add(b, ap.mats.vc, 'dress-trim');
      yield;
    }
    if (low) return;
    const roads = sim.roads && (sim.roads.roads || sim.roads.list);
    const plan = dressPlan(lay, env || {
      height: heightAt,
      obstacles: OBSTACLES.slice(),
      pads: PADS,
      road: roads && roads.length ? (x, z) => roads.some((rd) => nearPath(rd, x, z)) : null,
      skip: worldExtras(),
    });
    job.plan = plan;
    yield;
    const vc = new Batch();
    const paint = new Batch();
    let n = 0;
    for (const bay of plan.bays) {
      drawBay(vc, paint, bay, E + 0.05);
      if (++n % 3 === 0) yield;
    }
    for (const h of plan.hatches) drawHatch(paint, h, E);
    for (const t of plan.ties) {
      paint.flat(0.55, 0.55, t.x, E + 0.083, t.z, YELLOW);
      vc.box(0.16, 0.05, 0.16, t.x, E + 0.09, t.z, 0x4d545b);
    }
    for (const it of plan.small) small(vc, it);
    yield;
    add(vc, ap.mats.vc, 'dress-apron');
    add(paint, ap.mats.paint, 'dress-paint', false);
    yield;
    if (!plan.buildings.length) return;
    const bb = new Batch();
    const wall = new Batch();
    for (const q of plan.buildings) {
      if (q.kind === 'multistorey') multistorey(bb, q, E);
      else if (q.kind === 'offices') offices(bb, wall, q, E, dz);
      else gaTerminal(bb, q, E, dz);
      addObstacleAt((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, E - 1, q.H + 4.5, 'You flew into a building');
      yield;
    }
    add(bb, ap.mats.vc, 'dress-buildings');
    yield;
    if (wall.vertexCount) {
      const m = wall.mesh(ap.mats.wall, { name: 'dress-walls' });
      m.geometry.deleteAttribute('color');
      officeFloors(m, E + 0.2);
      group.add(m);
      job.meshes++;
    }
  }
  const gen = run();
  job.pump = (ms = 2) => {
    if (job.ready) return true;
    const t0 = performance.now();
    do {
      const s0 = performance.now();
      let r;
      try {
        r = gen.next();
      } catch (e) {
        console.warn('[airport-real] the dressing stopped part-way; the airfield stays as it was', e);
        r = { done: true };
      }
      job.longest = Math.max(job.longest, performance.now() - s0);
      if (r.done) {
        job.ready = true;
        return true;
      }
    } while (performance.now() - t0 < ms);
    return false;
  };
  return job;
}

/** Is (x, z) on this road (roads.js: a path of [x, z] points and a half-width)? */
function nearPath(rd, x, z) {
  const p = rd.path;
  if (!p) return false;
  const w = (rd.halfWidth || 6) + 3;
  for (let k = 1; k < p.length; k++) {
    const ax = p[k - 1][0];
    const az = p[k - 1][1];
    const ex = p[k][0] - ax;
    const ez = p[k][1] - az;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (Math.hypot(ax + ex * t - x, az + ez * t - z) < w) return true;
  }
  return false;
}

/**
 * On the World Map the field you start from has its persona's extras too
 * (worldmap/personas.js, drawn by outstation.js buildDressing; preview.js
 * keeps the field on the map's definition): a kind it already has is not
 * doubled. Whatever they are, they are in OBSTACLES by now and kept clear of.
 */
function worldExtras() {
  const a = MAP && MAP._departure;
  return new Set(((a && a.extras) || []).map((e) => e.kind));
}
