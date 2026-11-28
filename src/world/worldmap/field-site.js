/**
 * World Map: the rest of a working airfield, to the size of the field.
 *
 * Owner, 2026-11-27: "please upgrade airports ... make sure models arent
 * shit". The fields you did not start from had a terminal, a tower, hangars
 * and tanks standing in grass. A real one of any size has the things between
 * them, and which ones depends on the size:
 *
 *   a hub or a regional field   a forecourt: the drop-off road along the
 *       terminal's kerb, a short-stay car park behind it with marked bays and
 *       cars in them, the road round it and away; the long-stay car park's
 *       bays, lamps and pay booth, and a blast fence on its taxiway side; the
 *       fuel farm's bund wall, pipework and loading rack; a fire station with
 *       bay doors, a watch room and a drill tower
 *   a strip                     a pump and one small tank, a few cars on the
 *       gravel behind the clubhouse, a picnic table. Nothing more.
 *
 * Big, plain things (road surfaces, the bund, the fire station) go into the
 * field's one Batch; everything small (cars, bay lines, lamps, pumps) into its
 * one instanced Detail, which is not drawn past DETAIL_RANGE and not built at
 * all on Low. So none of this is a draw call more.
 *
 * Coordinates: the field's own frame (x along the runway, -z north, the
 * airside of everything towards +z), as worldmap/field-look.js.
 *
 * Not in the first load: the World Map's fields only.
 */
import * as THREE from '../../vendor/three.module.js';
import { addObstacleAt } from '../terrain.js';

const ASPHALT = 0x45484b;
const PARK = 0x3f4245;
const GRAVEL = 0x8c8576;
const LINE = 0xe6e6e0;
const CONCRETE = 0xa7a59c;
const STEEL = 0x8d949c;
const CARS = [0xb8bec4, 0x2f3a46, 0x8a1f24, 0xe6e6e0, 0x3a5a3a, 0x20262c, 0x6f7f95, 0xc9c2ae];

function shade(hex, k) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return c.getHex();
}

const hash = (x, z) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
const inside = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

/** Extras that stand on the ground as buildings (the car rows and roads keep off them). */
function solidExtras(a) {
  return (a.extras || []).filter((e) => !['concourse', 'palms', 'boardwalk'].includes(e.kind));
}

/* ------------------------------------------------------------------ */
/* The fire station                                                    */
/* ------------------------------------------------------------------ */

/**
 * The fire station `s` (doors to z1, where its drive is): appliance bays with
 * red doors, a flat roof, and at a field with a station (not a strip's
 * one-tender shed) the watch room on the roof and the drill tower behind.
 */
export function fireStation(b, D, s, st, night) {
  const w = s.x1 - s.x0;
  const d = s.z1 - s.z0;
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  const h = s.h;
  const shed = w < 20;
  b.box(w, h, d, cx, h / 2, cz, st.wall);
  b.box(w + 0.6, 0.5, d + 0.6, cx, h + 0.25, cz, st.roofCol);
  const bays = Math.max(1, Math.round((w - (shed ? 3 : 12)) / 7));
  const bw = shed ? Math.min(5, w - 3) : 5.4;
  const dh = h * (shed ? 0.74 : 0.7);
  const x0 = shed ? cx : s.x0 + 5;
  for (let i = 0; i < bays; i++) {
    const x = x0 + i * 7;
    b.box(bw, dh, 0.3, x, dh / 2, s.z1 + 0.15, 0xb8322a);
    if (D) {
      D.box(bw + 0.5, 0.25, 0.4, x, dh + 0.12, s.z1 + 0.2, 0xe8ecef);
      D.box(bw * 0.84, 0.7, 0.1, x, dh * 0.62, s.z1 + 0.34, 0x2a3640);
    }
  }
  if (!shed) {
    // The crew's end: a door, windows, and the watch room over it looking down the runway.
    const ex = s.x1 - 4.5;
    b.box(7, 2.8, 6, ex, h + 0.5 + 1.4, s.z1 - 3.4, st.glass);
    b.box(7.8, 0.4, 6.8, ex, h + 0.5 + 3, s.z1 - 3.4, st.roofCol);
    // The drill tower, behind.
    b.box(4, h * 1.45, 4, s.x0 + 2.6, h * 0.725, s.z0 + 2.6, shade(st.wall, 0.88));
    b.box(4.6, 0.4, 4.6, s.x0 + 2.6, h * 1.45 + 0.2, s.z0 + 2.6, st.roofCol);
    if (D) {
      D.box(1.1, 2.1, 0.12, ex + 1, 1.05, s.z1 + 0.12, 0x20262c);
      D.box(3, 1.2, 0.1, ex - 1.6, 1.9, s.z1 + 0.1, 0x2a3640);
      for (let k = 1; k <= 3; k++) D.box(1.2, 1.4, 0.1, s.x0 + 2.6, (h * 1.45 * k) / 4, s.z0 + 4.65, 0x20262c);
      // An engine out on the drive.
      const x = x0;
      const z = s.z1 + 7;
      D.box(2.5, 1.6, 8, x, 1.3, z, 0xb8322a);
      D.box(2.5, 1.1, 2.4, x, 2.3, z + 2.6, 0xb8322a);
      D.box(2.2, 0.8, 0.1, x, 2.4, z + 3.85, 0x2a3640);
      D.box(1.6, 0.25, 4.6, x, 2.25, z - 1.2, 0xc9ccd0);
      for (const dz of [-2.6, 2.4]) for (const dx of [-1.2, 1.2]) D.box(0.36, 1, 1, x + dx, 0.5, z + dz, 0x16181a);
    }
  }
  if (night) night.push([cx, dh + 0.8, s.z1 + 1.5, 2.2, 0xfff1d6]);
}

/* ------------------------------------------------------------------ */
/* Fuel                                                                */
/* ------------------------------------------------------------------ */

/** The tank farm: a bund wall round the tanks, their roofs and colour bands, the pipes, the pump house and a loading rack. */
function fuelFarm(b, D, plan) {
  const f = plan.fuel;
  if (!f || !plan.tanks.length) return;
  const w = f.x1 - f.x0;
  const d = f.z1 - f.z0;
  const cx = (f.x0 + f.x1) / 2;
  const cz = (f.z0 + f.z1) / 2;
  const bh = 1.3;
  b.flat(w, d, cx, 0.05, cz, 0x8f8d86);
  for (const z of [f.z0, f.z1]) b.box(w + 0.4, bh, 0.4, cx, bh / 2, z, CONCRETE);
  for (const x of [f.x0, f.x1]) b.box(0.4, bh, d, x, bh / 2, cz, CONCRETE);
  for (const t of plan.tanks) {
    b.cyl(0.4, t.r, Math.max(0.8, t.r * 0.16), t.x, t.h, t.z, 0xd6d6d0, 16);
    b.cyl(t.r + 0.06, t.r + 0.06, 0.9, t.x, t.h * 0.78, t.z, 0x2a6f97, 16);
    if (D) {
      // The ladder up the side, the gauge, the valve at its foot.
      D.box(0.7, t.h, 0.14, t.x, t.h / 2, t.z + t.r + 0.1, STEEL);
      D.box(1.6, 1, 0.14, t.x, t.h + 0.5, t.z + t.r + 0.1, STEEL);
      D.box(0.5, 0.5, 2.6, t.x + 1.4, 0.55, t.z + t.r + 1.2, 0xc9ccd0);
    }
  }
  if (!D) return;
  // The header pipe along the front of the bund, over the wall and out to the pump house.
  D.box(w * 0.86, 0.36, 0.36, cx, 0.55, f.z1 - 1.6, 0xc9ccd0);
  D.box(0.36, 0.36, 5, f.x0 + w * 0.12, bh + 0.3, f.z1 + 0.9, 0xc9ccd0);
  const px = f.x0 + w * 0.12;
  D.box(6, 3, 4.4, px, 1.5, f.z1 + 5.6, 0xd4d2ca);
  D.box(6.6, 0.3, 5, px, 3.15, f.z1 + 5.6, 0x5a6068);
  D.box(1, 2, 0.1, px + 1.5, 1, f.z1 + 7.85, 0x20262c);
  // The loading rack: a canopy on four legs, a bowser under it.
  const rx = px + 14;
  const rz = f.z1 + 6;
  D.box(9, 0.3, 6, rx, 5, rz, 0xe8ecef);
  for (const [dx, dz] of [[-4, -2.6], [4, -2.6], [-4, 2.6], [4, 2.6]]) D.box(0.3, 5, 0.3, rx + dx, 2.5, rz + dz, STEEL);
  bowser(D, rx, rz, Math.PI / 2, 9);
  // No smoking, no entry: a red-and-white sign at the gate.
  D.box(0.1, 1.6, 0.1, f.x1 + 1, 0.8, f.z1 + 1, STEEL);
  D.box(0.9, 0.9, 0.06, f.x1 + 1, 1.8, f.z1 + 1, 0xd0402a);
}

/** A fuel bowser, `len` metres, along `ry` (0: nose to -z). */
function bowser(D, x, z, ry, len) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (f) => [x - s * f, z - c * f];
  const [tx, tz] = at(-len * 0.14);
  D.box(2.3, 1.9, len * 0.68, tx, 1.75, tz, 0xe8e8e2, ry);
  D.box(2.35, 0.3, len * 0.69, tx, 1.4, tz, 0x2a6f97, ry);
  const [kx, kz] = at(len * 0.36);
  D.box(2.3, 2.1, len * 0.22, kx, 1.45, kz, 0xd9a02e, ry);
  const [wx, wz] = at(0);
  D.box(2.2, 0.8, len * 0.94, wx, 0.5, wz, 0x1c1e20, ry);
}

/** A strip's fuel: one small tank in its own little bund, a pump on an island, the bowser beside it. */
function fuelPump(b, D, a, p) {
  b.flat(20, 15, p.x, 0.05, p.z - 2, GRAVEL);
  // The tank, lying on two cradles.
  b.cyl(1.15, 1.15, 5, p.x - 5, 1.75 - 2.5, p.z - 5, 0xe8e8e2, 10, { rz: Math.PI / 2 });
  for (const dx of [-1.5, 1.5]) b.box(0.4, 0.7, 2.2, p.x - 5 + dx, 0.35, p.z - 5, CONCRETE);
  for (const dz of [-1.9, 1.9]) b.box(7, 0.5, 0.25, p.x - 5, 0.25, p.z - 5 + dz, CONCRETE);
  for (const dx of [-3.5, 3.5]) b.box(0.25, 0.5, 3.8, p.x - 5 + dx, 0.25, p.z - 5, CONCRETE);
  // The pump island.
  b.box(3.4, 0.2, 1.3, p.x + 2, 0.1, p.z, CONCRETE);
  b.box(0.7, 1.5, 0.5, p.x + 1.2, 0.95, p.z, 0xe8e8e2);
  b.box(0.7, 1.5, 0.5, p.x + 2.8, 0.95, p.z, 0x2a6f97);
  addObstacleAt(a.x + p.x - 5, a.z + p.z - 5, 7.4, 4.2, a.elev - 1, 4, `You flew into the fuel tank at ${a.name}`);
  if (!D) return;
  D.box(0.1, 3, 0.1, p.x + 4.4, 1.5, p.z, STEEL);
  D.box(1.2, 0.8, 0.08, p.x + 4.4, 2.8, p.z, 0xd0402a);
  D.box(0.5, 0.6, 0.5, p.x + 0.2, 0.3, p.z + 0.4, 0xb8322a);
  bowser(D, p.x + 2, p.z - 6, Math.PI / 2, 6.4);
}

/* ------------------------------------------------------------------ */
/* Car parks                                                           */
/* ------------------------------------------------------------------ */

/**
 * Rows of bays over `r`, the rows along x: pairs of rows nose to nose with an
 * aisle between pairs, a line a bay, cars in most. `full` 0..1 how full it is.
 * Where there is no Detail (Low) a few cars are baked in instead.
 */
function bays(b, D, r, full) {
  const PITCH = 2.6;
  const DEEP = 5;
  let row = 0;
  for (let z = r.z0 + 1.5; z + DEEP * 2 <= r.z1 - 1; z += DEEP * 2 + 6.5, row++) {
    const zm = z + DEEP;
    const x0 = r.x0 + 2;
    const n = Math.floor((r.x1 - r.x0 - 4) / PITCH);
    if (D) D.box(n * PITCH, 0.012, 0.12, x0 + (n * PITCH) / 2, 0.075, zm, LINE);
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * PITCH;
      if (D) D.box(0.1, 0.012, DEEP * 2, x, 0.075, zm, LINE);
      if (i === n) break;
      for (const side of [-1, 1]) {
        const cxz = [x + PITCH / 2, zm + side * (DEEP / 2 + 0.1)];
        const q = hash(cxz[0], cxz[1] + row);
        if (q > full) continue;
        const col = CARS[Math.floor(q * 977) % CARS.length];
        const tall = q * 131 % 1 > 0.8;
        if (D) {
          D.box(1.8, tall ? 1.75 : 0.85, 4.3, cxz[0], tall ? 0.95 : 0.55, cxz[1], col);
          if (!tall) D.box(1.6, 0.6, 2.1, cxz[0], 1.25, cxz[1] + 0.2, shade(col, 0.55));
        } else if ((i + row * 3) % 8 === 0) b.box(1.8, 1.4, 4.3, cxz[0], 0.75, cxz[1], col);
      }
    }
    // A lamp in the island between the rows every thirty metres or so.
    if (D) {
      for (let x = x0 + 12; x < r.x1 - 8; x += 31) {
        D.box(0.16, 8, 0.16, x, 4, zm, 0x6a7078);
        D.box(0.4, 0.14, 3, x, 8, zm, 0x6a7078);
      }
    }
  }
}

/** A fence against jet blast along x0..x1 at z, the airside to +z: slatted steel panels leaning back on their struts. */
function blastFence(b, D, x0, x1, z) {
  const len = x1 - x0;
  if (len < 6) return;
  if (!D) {
    b.box(len, 2.6, 0.3, (x0 + x1) / 2, 1.3, z, 0x8f9498);
    return;
  }
  for (let x = x0; x < x1 - 0.1; x += 6) {
    const l = Math.min(6, x1 - x);
    D.box(l - 0.15, 2.8, 0.14, x + l / 2, 1.5, z, 0x9aa1a7);
    D.box(l - 0.15, 0.18, 0.5, x + l / 2, 2.95, z + 0.2, 0x7d848a);
    D.box(0.16, 1.5, 1.8, x + 0.1, 0.75, z - 0.95, 0x6f767c);
  }
}

/** The long-stay car park the layout gave the field: bays, cars, lamps, the pay booth, and the fence on its taxiway side. */
function carPark(b, D, cp, night) {
  bays(b, D, cp, 0.68);
  blastFence(b, D, cp.x0, cp.x1, cp.z1 + 2.5);
  if (D) {
    const z = (cp.z0 + cp.z1) / 2;
    D.box(2.2, 2.5, 2.2, cp.x0 - 1.6, 1.25, z - 4, 0xd4d2ca);
    D.box(2.8, 0.2, 2.8, cp.x0 - 1.6, 2.6, z - 4, 0x5a6068);
    D.box(0.12, 0.12, 4.2, cp.x0 - 1.6, 1.1, z + 0.4, 0xd0402a);
  }
  for (let x = cp.x0 + 20; x < cp.x1 - 10; x += 60) night.push([x, 8, (cp.z0 + cp.z1) / 2, 2.4, 0xfff1d6]);
}

/* ------------------------------------------------------------------ */
/* The forecourt                                                       */
/* ------------------------------------------------------------------ */

/**
 * The forecourt of a commercial field's terminal, as a plan (pure numbers; the
 * tests read it): the drop-off road along the kerb, the short-stay car park
 * behind it, the two roads round the car park to the road behind, and the way
 * out to the north. Null where there is no forecourt (a strip, a field with no
 * car park, a field with no site of its own). `head` is the terminal's head
 * house or, for a one-piece terminal, the whole of it.
 */
export function forecourtPlan(a, plan) {
  const term = plan.buildings.find((s) => s.kind === 'terminal');
  if (!term || !a.site || !plan.carPark || a.kind === 'ga') return null;
  const head = (term.parts || []).find((p) => p.head) || term;
  const W = head.x1 - head.x0;
  const mid = (head.x0 + head.x1) / 2;
  const hub = W > 300;
  const z0 = head.z0;
  const solid = solidExtras(a);
  const hits = (r, m = 5) => solid.some((e) => r.x0 < e.x1 + m && r.x1 > e.x0 - m && r.z0 < e.z1 + m && r.z1 > e.z0 - m);
  const road = { x0: head.x0 - 24, x1: head.x1 + 24, z0: z0 - 18, z1: z0 - 8 };
  if (hits(road, 0)) return null;
  // The car park and the roads round it: one block behind the road, as wide as will go clear of whatever the
  // field's persona stood there (a multi-storey), and as near the middle as it can be.
  const depth = hub ? 49.5 : 33;
  const bz1 = road.z0;
  const bz0 = bz1 - 5 - depth - 12;
  const want = Math.max(40, Math.min(W - 16, hub ? 250 : 150));
  let block = null;
  for (let pw = want; pw >= 40 && !block; pw -= 15) {
    for (let k = 0; k * 10 <= (road.x1 - road.x0 - pw - 20) / 2 && !block; k++) {
      for (const dx of k ? [-k * 10, k * 10] : [0]) {
        const r = { x0: mid + dx - pw / 2 - 10, x1: mid + dx + pw / 2 + 10, z0: bz0, z1: bz1 };
        if (r.x0 < road.x0 || r.x1 > road.x1 || hits(r)) continue;
        block = r;
        break;
      }
    }
  }
  if (!block) return { head, road, park: null, legs: [], back: null, out: null, hub };
  const park = { x0: block.x0 + 10, x1: block.x1 - 10, z0: road.z0 - 5 - depth, z1: road.z0 - 5 };
  const legs = [
    { x0: block.x0, x1: block.x0 + 8, z0: bz0, z1: road.z0 },
    { x0: block.x1 - 8, x1: block.x1, z0: bz0, z1: road.z0 },
  ];
  const back = { x0: block.x0, x1: block.x1, z0: bz0, z1: bz0 + 8 };
  // The way out, to the north: from the middle of the block, or beside whatever stands in its way.
  const north = Math.max(a.site.z0 - a.z + 40, back.z0 - (hub ? 150 : 90));
  const bm = (block.x0 + block.x1) / 2;
  let out = null;
  for (const dx of [0, -30, 30, -60, 60, -90, 90, -120, 120]) {
    const r = { x0: bm + dx - 4, x1: bm + dx + 4, z0: north, z1: back.z0 };
    if (r.x0 < block.x0 || r.x1 > block.x1 || hits(r, 6)) continue;
    out = r;
    break;
  }
  return { head, road, park, legs, back, out, hub };
}

function forecourt(b, D, a, plan, st, night) {
  const F = forecourtPlan(a, plan);
  if (!F) return;
  const flat = (r, col, y = 0.05) => b.flat(r.x1 - r.x0, r.z1 - r.z0, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2, col);
  flat(F.road, ASPHALT);
  if (F.back) flat(F.back, ASPHALT);
  for (const l of F.legs) flat(l, ASPHALT);
  if (F.out) flat(F.out, ASPHALT);
  if (F.park) {
    flat(F.park, PARK, 0.055);
    bays(b, D, F.park, F.hub ? 0.62 : 0.5);
    for (let x = F.park.x0 + 25; x < F.park.x1 - 10; x += 70) night.push([x, 8, (F.park.z0 + F.park.z1) / 2, 2.4, 0xfff1d6]);
  }
  if (!D) return;
  const { road, head } = F;
  const zm = (road.z0 + road.z1) / 2;
  // The road's paint: the lane line, the kerb-side lane's edge, a crossing at each way in.
  for (let x = road.x0 + 3; x < road.x1 - 5; x += 9) D.box(3, 0.012, 0.14, x + 1.5, 0.075, zm - 1.2, LINE);
  D.box(head.x1 - head.x0, 0.012, 0.12, (head.x0 + head.x1) / 2, 0.075, road.z1 - 2.9, 0xd9c02a);
  const W = head.x1 - head.x0;
  const mid = (head.x0 + head.x1) / 2;
  for (const q of W >= 50 ? [-0.18, 0.18] : [0]) {
    for (let k = 0; k < 7; k++) D.box(0.55, 0.012, road.z1 - road.z0 - 1, mid + q * W - 3.3 + k * 1.1, 0.078, zm, LINE);
  }
  if (F.out) for (let z = F.out.z0 + 4; z < F.out.z1 - 4; z += 9) D.box(0.14, 0.012, 3, (F.out.x0 + F.out.x1) / 2, 0.075, z + 1.5, LINE);
  // At the kerb: cars setting down, and (not at an air base) a bus or two at the stops.
  const lane = road.z1 - 1.6;
  let i = 0;
  for (let x = head.x0 + 14; x < head.x1 - 10; x += 7.5, i++) {
    const q = hash(x, lane);
    if (q > 0.34) continue;
    if (st.tower !== 'square' && q < 0.05 && x + 14 < head.x1) {
      D.box(11.5, 2.9, 2.5, x + 4, 1.75, lane, i % 2 ? 0xe8e8e2 : 0x2a6f97, 0);
      D.box(11.6, 0.9, 2.55, x + 4, 2.2, lane, 0x20262c, 0);
      x += 12;
      continue;
    }
    const col = CARS[Math.floor(q * 577) % CARS.length];
    D.box(4.3, 0.85, 1.8, x, 0.55, lane, col);
    D.box(2.1, 0.6, 1.6, x - 0.2, 1.25, lane, shade(col, 0.55));
  }
  // Way-in and way-out signs over the road at each end: plain blue boards on a gantry.
  for (const x of [road.x0 + 14, road.x1 - 14]) {
    for (const dz of [-0.5, road.z1 - road.z0 + 0.5]) D.box(0.3, 6, 0.3, x, 3, road.z0 + dz, STEEL);
    D.box(0.3, 0.3, road.z1 - road.z0 + 1.3, x, 6, zm, STEEL);
    D.box(0.12, 1.3, 5.2, x, 5.2, zm, 0x1f4e8c);
  }
}

/* ------------------------------------------------------------------ */
/* A strip                                                             */
/* ------------------------------------------------------------------ */

/** Behind a strip's clubhouse: a patch of gravel with a few cars on it, a picnic table, the aerodrome's C sign. */
function stripKit(b, D, a, plan) {
  const t = plan.buildings.find((s) => s.kind === 'terminal');
  if (!t) return;
  const cx = (t.x0 + t.x1) / 2;
  const z = t.z0 - 9;
  // Kept off anything the field's persona put there (a barn, huts).
  const taken = solidExtras(a).some((e) => inside(e, cx, z, 16));
  if (!taken) {
    b.flat(24, 11, cx, 0.05, z, GRAVEL);
    for (let i = 0; i < 6; i++) {
      const q = hash(a.x + i * 3.7, a.z);
      if (q < 0.4) continue;
      const col = CARS[Math.floor(q * 977) % CARS.length];
      const x = cx - 9 + i * 3.4;
      if (D) {
        D.box(1.8, 0.85, 4.3, x, 0.55, z, col);
        D.box(1.6, 0.6, 2.1, x, 1.25, z + 0.2, shade(col, 0.55));
      } else if (i % 2) b.box(1.8, 1.4, 4.3, x, 0.75, z, col);
    }
  }
  if (!D) return;
  // The yellow C on a black square: report here on arrival.
  D.box(0.1, 1.2, 0.1, t.x1 + 2, 0.6, t.z1 + 1.5, STEEL);
  D.box(1.3, 1.3, 0.08, t.x1 + 2, 1.7, t.z1 + 1.5, 0x1c1e20);
  D.box(0.7, 0.14, 0.1, t.x1 + 2, 2.0, t.z1 + 1.56, 0xe2c62a);
  D.box(0.7, 0.14, 0.1, t.x1 + 2, 1.4, t.z1 + 1.56, 0xe2c62a);
  D.box(0.14, 0.74, 0.1, t.x1 + 1.72, 1.7, t.z1 + 1.56, 0xe2c62a);
  // A picnic table on the grass by the apron.
  const px = t.x0 - 5;
  const pz = t.z1 - 2;
  D.box(1.8, 0.08, 0.8, px, 0.75, pz, 0x8a6a48);
  for (const dz of [-0.75, 0.75]) D.box(1.8, 0.06, 0.3, px, 0.45, pz + dz, 0x8a6a48);
  for (const dx of [-0.7, 0.7]) D.box(0.08, 0.75, 1.6, px + dx, 0.38, pz, 0x6b5238);
}

/* ------------------------------------------------------------------ */
/* All of it                                                           */
/* ------------------------------------------------------------------ */

/** Everything above for field `a` (its `plan` is outstation.js fieldPlan's), into the field's batch `b` and Detail `D` (null on Low). */
export function dressSite(b, D, a, plan, st, night) {
  fuelFarm(b, D, plan);
  if (plan.pump) fuelPump(b, D, a, plan.pump);
  if (plan.carPark) carPark(b, D, plan.carPark, night);
  if (a.kind === 'ga') stripKit(b, D, a, plan);
  else forecourt(b, D, a, plan, st, night);
}
