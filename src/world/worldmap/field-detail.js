/**
 * The far fields, up close: what stops an airport you did not start from being
 * a few boxes. Land at one and it should look used.
 *
 *   curtain wall   the same glazing as the main terminal (world/terminal-look.js),
 *                  lit rooms and all, one quad a face in one shared material,
 *                  above Low
 *   small details  fins, doors, a kerb with bollards, benches and lamps, apron
 *                  stairs, ground power, baggage carts, cones, stand numbers,
 *                  parked cars, bay lines, a fire engine (worldmap/field-site.js):
 *                  one InstancedMesh of one unit box, a matrix and a colour each,
 *                  so a field's thousand small things are one draw call and a
 *                  twentieth of the memory of baking them in. Hidden past
 *                  DETAIL_RANGE, none at all on Low.
 *
 * Not in the first load: the World Map's fields only.
 */
import * as THREE from '../../vendor/three.module.js';
import { Batch, trs, layer } from '../airport-kit.js';
import { glassMaterial } from '../../render/surfaces.js';
import { glazingTextures, TILE_W_M, TILE_H_M } from '../terminal-look.js';

/** Metres from a field at which its small things are still drawn. */
export const DETAIL_RANGE = Object.freeze({ low: 0, medium: 3000, high: 5000, ultra: 8000 });

const WHITE = 0xe8ecef;
const STEEL = 0x8d949c;
const DARK = 0x20262c;
const HI = 0xf3a01c;

const UNIT = new THREE.BoxGeometry(1, 1, 1);
UNIT.userData.shared = true;
let unitMat = null;
const _m = new THREE.Matrix4();
const _c = new THREE.Color();

export class Detail {
  constructor() {
    this.a = [];
  }

  get count() {
    return this.a.length;
  }

  box(w, h, d, x, y, z, hex, ry = 0) {
    this.a.push([w, h, d, x, y, z, hex, ry]);
  }

  /** One mesh, or null if there is nothing in it. */
  mesh() {
    const n = this.a.length;
    if (!n) return null;
    if (!unitMat) {
      unitMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      unitMat.userData.shared = true;
      layer(unitMat, 'runway'); // over the field batch's own pavement pull
    }
    const m = new THREE.InstancedMesh(UNIT, unitMat, n);
    m.name = 'field-detail';
    this.a.forEach(([w, h, d, x, y, z, hex, ry], i) => {
      m.setMatrixAt(i, trs(x, y, z, ry, w, h, d, _m));
      m.setColorAt(i, _c.set(hex));
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = false;
    m.receiveShadow = false;
    this.a = [];
    return m;
  }
}

/** Curtain wall, one quad a face: dark tinted glass, and the rooms behind it after dark. */
let glassMat = null;
function fieldGlassMaterial() {
  if (glassMat) return glassMat;
  const t = glazingTextures(false);
  glassMat = glassMaterial({ map: t.day, emissiveMap: t.night, roughness: 0.14, metalness: 0.55 });
  glassMat.emissive = new THREE.Color(0xffffff);
  glassMat.emissiveIntensity = 0;
  glassMat.userData.shared = true;
  layer(glassMat, 'runway');
  return glassMat;
}

/** How lit the far terminals are: 0 by day. */
export function setFieldGlow(k) {
  if (glassMat) glassMat.emissiveIntensity = k;
}

export class Glazing {
  constructor() {
    this.b = new Batch();
  }

  /** `len` by `h` at centre (x, y, z), looking along `ry`. */
  pane(len, h, x, y, z, ry) {
    const g = new THREE.PlaneGeometry(len, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / TILE_W_M, (uv.getY(i) * h) / TILE_H_M);
    this.b.add(g, trs(x, y, z, ry), 0xffffff);
    g.dispose();
  }

  mesh() {
    if (!this.b.vertexCount) return null;
    const m = this.b.mesh(fieldGlassMaterial(), { cast: false, receive: false, name: 'field-glass' });
    if (m) m.geometry.deleteAttribute('color');
    return m;
  }
}

const GLAZED = new Set(['glass', 'hall', 'block']);

/**
 * Doors, glass, fins and a working kerb on a terminal `s` (airside z1, kerb z0).
 * A long one comes in `s.parts` (a head house and two wings: outstation.js
 * fieldPlan): each part is glazed to its own height, and the kerb is the head's.
 */
export function dressTerminal(D, G, s, st) {
  const glazed = GLAZED.has(st.terminal);
  const parts = s.parts && s.parts.length > 1 ? s.parts : [s];
  for (const p of parts) {
    const W = p.x1 - p.x0;
    const cx = (p.x0 + p.x1) / 2;
    const h = p.h;
    const wing = p.head === false;
    // A glazed hall is glass to its eaves; the others have two storeys of it at most.
    const gh = st.terminal === 'hall' ? h * 0.97 - 1.6 : Math.min(h * 0.72, 12);
    if (glazed && G) {
      // The real curtain wall, airside and (the hall) to the kerb, over the style's own walls.
      G.pane(W * 0.97, gh, cx, 1.6 + gh / 2, p.z1 + 0.62, 0);
      if (!wing) {
        if (st.terminal === 'hall') G.pane(W * 0.97, gh, cx, 1.6 + gh / 2, p.z0 - 0.52, Math.PI);
        else G.pane(W * 0.97, gh * 0.55, cx, 1.6 + gh * 0.55 * 0.5 + 2.2, p.z0 - 0.42, Math.PI);
      }
    }
    if (!D) continue;
    if (glazed) {
      for (let x = p.x0 + 6; x < p.x1 - 3; x += 6) D.box(0.26, gh, 0.6, x, 1.6 + gh / 2, p.z1 + 0.95, STEEL);
      D.box(W * 0.97, 0.4, 0.5, cx, 1.6 + gh / 2, p.z1 + 0.9, 0xd3d8dc);
      // ...and lighter along the kerb, over the pane there.
      if (!wing) {
        const kh = st.terminal === 'hall' ? gh : gh * 0.55;
        for (let x = p.x0 + 6; x < p.x1 - 3; x += 12) D.box(0.2, kh, 0.3, x, (st.terminal === 'hall' ? 1.6 : 3.8) + kh / 2, p.z0 - 0.7, STEEL);
      }
      // Plant on a flat roof, clear of the lantern and the top floor.
      if (st.terminal !== 'hall') for (let x = p.x0 + 16; x < p.x1 - 14; x += 38) D.box(5, 1.8, 3.4, x, h + 1.9, p.z0 + (p.z1 - p.z0) * 0.14, 0x8d949c);
    }
    // Airside: a door every so often, with a light over it.
    for (let x = p.x0 + 14; x < p.x1 - 8; x += 44) {
      D.box(3, 2.6, 0.3, x, 1.3, p.z1 + 0.85, DARK);
      D.box(3.4, 0.22, 0.5, x, 2.72, p.z1 + 0.85, WHITE);
    }
    // A wing's landside is the service side: roller shutters, a door, bins.
    if (wing) {
      for (let x = p.x0 + 20; x < p.x1 - 12; x += 52) {
        D.box(5, 4, 0.2, x, 2, p.z0 - 0.12, 0x9aa0a4);
        D.box(1.1, 2.1, 0.2, x + 5, 1.05, p.z0 - 0.12, DARK);
        D.box(1.6, 1.3, 1.1, x + 9, 0.65, p.z0 - 1, 0x3f6a4a);
        D.box(1.6, 1.3, 1.1, x + 11, 0.65, p.z0 - 1, 0x3f6a4a);
      }
    }
  }
  if (!D) return;
  const k = parts.find((p) => p.head) || s;
  const W = k.x1 - k.x0;
  const cx = (k.x0 + k.x1) / 2;
  // The kerb: a pavement, bollards, the way in (under the hall's own canopy, or a small one), benches and lamps.
  const zk = k.z0 - 1;
  D.box(W * 0.9, 0.16, 6, cx, 0.08, zk - 3, 0xb9b7ae);
  D.box(W * 0.9, 0.2, 0.3, cx, 0.1, zk - 6, 0xd4d2c8);
  const can = Math.min(W * 0.7, 130);
  if (W >= 50 && !glazed) {
    D.box(can, 0.36, 5, cx, 4.6, zk - 2, st.terminal === 'modules' ? WHITE : 0x8a8d90);
    for (let x = cx - can / 2 + 3; x <= cx + can / 2 - 3; x += 12) D.box(0.34, 4.5, 0.34, x, 2.25, zk - 4.2, STEEL);
  }
  for (const q of W >= 50 ? [-0.18, 0.18] : [0]) {
    const x = cx + q * W;
    D.box(6.4, 3, 0.4, x, 1.5, k.z0 - 0.3, DARK);
    D.box(7, 0.34, 0.6, x, 3.14, k.z0 - 0.3, WHITE);
    D.box(0.12, 3, 0.5, x, 1.5, k.z0 - 0.32, STEEL);
  }
  for (let x = k.x0 + 10; x < k.x1 - 8; x += 5.5) D.box(0.16, 0.92, 0.16, x, 0.46, zk - 5.6, 0x3c4148);
  for (let x = k.x0 + 18, i = 0; x < k.x1 - 14; x += 26, i++) {
    D.box(2.2, 0.1, 0.5, x, 0.5, zk - 1.2, 0x8a6a48);
    D.box(2.2, 0.5, 0.08, x, 0.74, zk - 0.98, 0x8a6a48);
    D.box(0.5, 0.9, 0.5, x + 3, 0.45, zk - 1.2, 0x4c5660);
    D.box(0.16, 7, 0.16, x + 8, 3.5, zk - 5, 0x5a6068);
    D.box(1.5, 0.14, 0.3, x + 8, 7, zk - 5, 0x5a6068);
    if (i % 3 === 0) {
      // A bus shelter: a roof, a back and a timetable.
      D.box(4, 0.12, 1.7, x + 13, 2.5, zk - 4.4, 0x5a6068);
      D.box(4, 2.3, 0.06, x + 13, 1.2, zk - 3.6, 0x8fb0c0);
      D.box(0.1, 2.5, 0.1, x + 11.2, 1.25, zk - 5, 0x5a6068);
    }
  }
  // Three flags at the entrance (one at a clubhouse): plain colours, nobody's.
  for (const [i, c] of W >= 50 ? [[-1, 0x2a6f97], [0, 0xd9a02e], [1, 0xb7372a]] : [[0, 0x2a6f97]]) {
    const fx = W >= 50 ? cx + i * 3 : k.x0 - 3;
    D.box(0.12, 9, 0.12, fx, 4.5, zk - 6.4, 0xd5d8da);
    D.box(1.8, 1.1, 0.05, fx + 0.96, 8.3, zk - 6.4, c);
  }
}

/**
 * A parked airliner's ground kit: apron stairs at the front door, stairs aft at
 * a turboprop, ground power, a baggage train, cones. Nose to -z at (x, z).
 */
export function dressStand(D, x, z, L, S, turbo, stairs) {
  if (!D) return;
  const r = L * 0.055;
  // Left-hand door: stairs from the apron at the door's sill, on a little truck.
  const door = z - L * 0.28;
  const sill = turbo ? 1.5 : r + 1.6 + r * 0.25;
  if (stairs) {
    const sx = x - r - 1.4;
    const n = Math.max(4, Math.round(sill / 0.26));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      D.box(1.4 * 1 + 0.9 * (1 - t) * 3.2, 0.1, 1.5, sx - 0.72 - 3.2 * (1 - t) * 0.9, sill * t, door, WHITE);
    }
    D.box(3.8, 0.9, 1.9, sx - 2.2, 0.55, door, 0xd9a02e);
    D.box(1.6, 1.0, 1.6, sx - 4.6, 1.5, door, 0xd9a02e);
    for (const dz of [-0.75, 0.75]) D.box(4.2, 0.08, 0.06, sx - 1.9, sill * 0.55 + 0.95, door + dz, STEEL);
  }
  // Ground power and its cable, and a tug.
  D.box(1.3, 1.1, 1.1, x + r + 5, 0.55, z - L * 0.36, 0xe0e2e2);
  D.box(0.1, 0.06, 4.6, x + r + 2.6, 0.03, z - L * 0.36, 0x16181a);
  // A baggage train aft of the wing, a belt to the hold.
  D.box(1.5, 0.9, 2.6, x + r + 4.2, 0.6, z + L * 0.18, HI);
  for (let i = 0; i < 3; i++) {
    D.box(1.4, 0.5, 2.1, x + r + 4.2, 0.45, z + L * 0.18 + 3.1 + i * 2.6, 0x4a5462);
    D.box(1.3, 0.9, 1.9, x + r + 4.2, 1.08, z + L * 0.18 + 3.1 + i * 2.6, 0x2f6fbd);
  }
  // Cones at the nose and each wingtip.
  for (const [cx0, cz0] of [[x, z - L * 0.56], [x - S / 2 - 1, z + L * 0.06], [x + S / 2 + 1, z + L * 0.06]]) D.box(0.3, 0.55, 0.3, cx0, 0.28, cz0, 0xf06a1a);
}

/** Seven-segment strokes of the digits (a b c d e f g: top, upper right, lower right, bottom, lower left, upper left, middle). */
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd'];

/**
 * A number painted in block strokes: standing on a wall that faces +z at `z`
 * (`flat` false), or lying on the ground at height `y`, read from the south
 * (`flat` true). `hgt` its height, metres.
 */
export function paintNumber(D, n, x, y, z, hgt, col, flat = false) {
  if (!D) return;
  const s = String(n);
  const cw = hgt * 0.5;
  const t = hgt * 0.18;
  let x0 = x - (s.length * cw * 1.4 - cw * 0.4) / 2;
  const q = hgt / 4;
  for (const ch of s) {
    const segs = SEG[+ch] || '';
    const mx = x0 + cw / 2;
    const put = (dx, dy, hw, hh) => {
      if (flat) D.box(hw, 0.02, hh, mx + dx, y, z - dy, col);
      else D.box(hw, hh, 0.08, mx + dx, y + dy, z, col);
    };
    if (segs.includes('a')) put(0, hgt / 2, cw + t, t);
    if (segs.includes('g')) put(0, 0, cw + t, t);
    if (segs.includes('d')) put(0, -hgt / 2, cw + t, t);
    if (segs.includes('b')) put(cw / 2, q, t, hgt / 2 + t);
    if (segs.includes('c')) put(cw / 2, -q, t, hgt / 2 + t);
    if (segs.includes('e')) put(-cw / 2, -q, t, hgt / 2 + t);
    if (segs.includes('f')) put(-cw / 2, q, t, hgt / 2 + t);
    x0 += cw * 1.4;
  }
}

/** A stand's paint, aircraft on it or not: the lead-in line, the stop bar, and its number beside the line at the taxiway end. */
export function standPaint(D, x, z, L, n) {
  if (!D) return;
  D.box(0.22, 0.015, L * 1.36, x, 0.075, z + L * 0.03, 0xd9c02a);
  D.box(4, 0.015, 0.3, x, 0.075, z - L * 0.46, 0xeeeeea);
  // The number in a yellow panel, the way a stand is signed on the ground.
  const nz = z + L * 0.62;
  D.box(String(n).length * 2.3 + 1.6, 0.012, 4.6, x + 4.5, 0.07, nz, 0x22262a);
  paintNumber(D, n, x + 4.5, 0.085, nz, 3, 0xe2c62a, true);
}

/** A light aircraft's tie-down on a strip's apron: the painted T it parks on, the rings, the chocks. */
export function tieDown(D, x, z) {
  if (!D) return;
  D.box(7, 0.015, 0.14, x, 0.07, z - 0.8, 0xd9c02a);
  D.box(0.14, 0.015, 6.4, x, 0.07, z + 1.2, 0xd9c02a);
  for (const [dx, dz] of [[-3.6, -0.8], [3.6, -0.8], [0, 3.4]]) D.box(0.26, 0.1, 0.26, x + dx, 0.07, z + dz, 0x2a2d30);
  for (const dx of [-1.15, 1.15]) D.box(0.5, 0.2, 0.22, x + dx, 0.1, z - 0.45, 0xe0a428);
}

/**
 * Where the ground equipment waits, on the apron from (x0, z0), `w` by `d`: a
 * box painted on the concrete, baggage dollies and containers along the back,
 * carts under their canopies, ground power units, a tug, a belt loader, steps.
 */
export function gsePark(D, x0, z0, w, d, seed = 0) {
  if (!D || w < 9 || d < 9) return;
  const cx = x0 + w / 2;
  const cz = z0 + d / 2;
  const q = (i) => Math.abs(Math.sin(seed * 0.013 + i * 12.9898) * 43758.5453) % 1;
  for (const z of [z0, z0 + d]) D.box(w, 0.012, 0.16, cx, 0.07, z, 0xeeeeea);
  for (const x of [x0, x0 + w]) D.box(0.16, 0.012, d, x, 0.07, cz, 0xeeeeea);
  // Dollies, every other one with a container on it.
  let i = 0;
  for (let x = x0 + 1.6; x < x0 + w - 1.2; x += 2.3, i++) {
    D.box(1.6, 0.35, 2.6, x, 0.42, z0 + 2.4, 0x4a5462);
    if (q(i) > 0.45) D.box(1.5, 1.6, 1.6, x, 1.4, z0 + 2.4, q(i) > 0.75 ? 0xcfd4d8 : 0xb9c2c8);
  }
  // Baggage carts with their rain covers.
  for (let x = x0 + 1.8; x < x0 + w * 0.55; x += 2.4) {
    D.box(1.5, 0.5, 2.8, x, 0.5, z0 + 6.6, 0x4a5462);
    D.box(1.5, 0.08, 2.9, x, 1.95, z0 + 6.6, 0x2f6fbd);
    D.box(0.08, 1.2, 2.6, x - 0.7, 1.35, z0 + 6.6, 0x2f6fbd);
  }
  // Ground power units, a tug, a belt loader and a set of steps.
  const gx = x0 + w * 0.62;
  D.box(1.4, 1.2, 2.4, gx, 0.7, z0 + 6.6, 0xe0e2e2);
  D.box(1.4, 1.2, 2.4, gx + 2.2, 0.7, z0 + 6.6, 0xd9a02e);
  if (d >= 14) {
    D.box(1.9, 0.9, 3.4, x0 + 2.2, 0.6, z0 + 11.4, WHITE);
    D.box(1.5, 0.7, 1.1, x0 + 2.2, 1.35, z0 + 10.6, 0x2a3640);
    D.box(1.8, 0.8, 5.4, x0 + 6, 0.55, z0 + 11.4, WHITE);
    D.box(1.1, 0.16, 6.6, x0 + 6, 1.5, z0 + 11.2, DARK);
    if (w > 16) {
      D.box(2, 0.9, 4.2, x0 + 10.4, 0.6, z0 + 11.4, 0xd9a02e);
      for (let k = 0; k < 6; k++) D.box(1.5, 0.12, 0.5, x0 + 10.4, 1.1 + k * 0.42, z0 + 12.8 - k * 0.55, WHITE);
    }
  }
}
