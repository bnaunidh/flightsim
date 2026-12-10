/**
 * The holidays, wherever the player is (the owner, 2026-11-01: "nov 1st its
 * time to get ready for christmas"; 2026-12-09: "christmas stuff doesnt work,
 * and christmas decor should be on planes aswell").
 *
 * WHY IT "DID NOT WORK" (v83.2 and before), measured on December 9th:
 *   - the roof string was drawn at the terminal's WALL line at roof height,
 *     which is inside the roof slab, three to six metres back from the eave
 *     the roof oversails the glass by: every bulb was buried in the roof;
 *   - the tower's ring was inside the cab's roof slab (the strip's tower) or
 *     hidden behind the gallery's edge (the tall one);
 *   - the one tree stood on the kerb, behind the terminal from the runway;
 *   - a bulb was 0.9 m of soft sprite: under a pixel from the runway;
 *   - and none of it was built at the World Map's other fifteen fields.
 * So from the cockpit, by day or night, there was nothing to see.
 *
 * NOW, at every field with a terminal or a tower (the home field of every
 * map, and every field of the World Map):
 *   - a string of steady bulbs along the terminal's eaves, both sides, on the
 *     fascia where it can be seen;
 *   - wreaths with red bows along the airside fascia and one on the tower;
 *   - a ring of bulbs on the tower's gallery rail;
 *   - a tree with baubles and a star on the kerb, and another by the tower's
 *     foot, where the runway can see it;
 *   - on the aeroplanes: ./festive/planes.js (fetched only while the
 *     decorations are up).
 *
 * WHEN: Settings → Graphics → Holiday decorations. 'auto' (the default) is
 * December 1st to January 6th by the device's own clock; 'on' and 'off' are
 * the player's. ?festive=1 in the address turns it on for a test.
 *
 * FLASH-SAFE: the bulbs are steady. No twinkle, no chase, nothing that blinks;
 * a bulb is never drawn under a pixel and a half, so it does not shimmer.
 * CHEAP: per field one mesh (trees, wreaths: vertex colours, one material) and
 * one Points draw for every bulb; built once per field and only while the
 * decorations are on; taken down, and its geometry freed, when they go off.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { airportLayout, terminalParts, onAirportPavement } from '../world/airport-layout.js';
import { groundHeightAt } from '../world/terrain.js';

/** Month (0-based) and day the 'auto' season runs from and to, inclusive. */
export const SEASON = { from: [11, 1], to: [0, 6] };
export const TREE = { height: 11, tiers: 6, baseR: 4.2, bulbs: 96, kerb: 16, baubles: 30 };
const BULB_GAP = 1.6;
const MAX_EAVE_BULBS = 420;
const TOWER_BULBS = 48;
const WREATH_GAP = 30;
/** How far off a field's decorations are drawn (the fields beyond are not in view at all). */
export const SEE_M = 9000;
/** Warm white most of all, then the classic red, green, gold and blue. */
const BULB_COLOURS = [0xfff1d6, 0xfff1d6, 0xfff1d6, 0xff4a3d, 0x3fd06a, 0xffc94a, 0x5a8cff];
export const GREEN = 0x1e4a2b;
export const RED = 0xb5121b;

/** Is a date inside the holiday season (December 1st to January 6th)? */
export function inSeason(date) {
  const m = date.getMonth();
  const d = date.getDate();
  if (m === SEASON.from[0]) return d >= SEASON.from[1];
  if (m === SEASON.to[0]) return d <= SEASON.to[1];
  return false;
}

/** Are the decorations up, for this setting ('auto' | 'on' | 'off') on this date? */
export function decorationsOn(setting, date, forced) {
  if (forced) return true;
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return inSeason(date);
}

function forcedByUrl() {
  try {
    return /[?&]festive=1\b/.test(location.search);
  } catch {
    return false;
  }
}

const S = {
  forced: forcedByUrl(),
  /** A date for the tests ('auto' out of season), else the device's clock. */
  today: null,
  sim: null,
  group: null,
  /** key -> { root, x, y, z, stats, parent } */
  sites: new Map(),
  homeTried: false,
  out: null,
  outQueue: [],
  outMod: null,
  mats: null,
  clock: 0,
  lastSetting: undefined,
  lastPlanes: undefined,
  on: false,
  planes: null,
  planesWanted: false,
  stats: { trees: 0, bulbs: 0, wreaths: 0, sites: 0 },
};

/* ------------------------------------------------------------------ */
/* Materials: one for the greenery, one for every bulb                 */
/* ------------------------------------------------------------------ */

let _bulbTex = null;
function bulbTexture() {
  if (_bulbTex) return _bulbTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  // A solid bulb with a short soft edge (a wide soft one read as a third of its size).
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.62, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  _bulbTex = new THREE.CanvasTexture(c);
  _bulbTex.colorSpace = THREE.SRGBColorSpace;
  return _bulbTex;
}

/**
 * A bulb is `size` metres across (times its own `bs`: a wreath's are smaller,
 * the star's bigger) so that close to, a string is a string and not a row of
 * lanterns — but never drawn under `minPx` pixels, so it is seen from the
 * runway and does not shimmer, nor over 40. The same by day and by night:
 * nothing about a bulb ever changes.
 */
export const BULB = Object.freeze({ size: 0.4, minPx: 4 });

/** A Points material for steady bulbs `size` metres across (times each point's `bs` attribute), never drawn under `minPx.value` pixels. */
export function bulbMaterial(size, minPx) {
  const m = new THREE.PointsMaterial({
    size,
    map: bulbTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true,
    toneMapped: false,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.festiveMinPx = minPx;
    sh.vertexShader = sh.vertexShader
      .replace('uniform float size;', 'uniform float size;\nuniform float festiveMinPx;\nattribute float bs;')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * bs;')
      .replace('#include <logdepthbuf_vertex>', 'gl_PointSize = clamp( gl_PointSize, festiveMinPx, 40.0 );\n\t#include <logdepthbuf_vertex>');
  };
  m.customProgramCacheKey = () => 'festive-bulbs';
  return m;
}

/** The greenery's material: vertex colours, one for every tree and wreath. */
export function greenMaterial() {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, flatShading: true });
}

function materials() {
  if (S.mats) return S.mats;
  const r = S.sim && S.sim.renderer;
  const minPx = { value: BULB.minPx * Math.min(2, (r && r.getPixelRatio && r.getPixelRatio()) || 1) };
  S.mats = { bulbs: bulbMaterial(BULB.size, minPx), green: greenMaterial(), minPx };
  return S.mats;
}

/** A small LCG, so the bulbs' colours are the same every build (and in the tests). */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* One field's decorations, from a plain description of the field      */
/* ------------------------------------------------------------------ */

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();

/** Geometry into one vertex-coloured mesh. */
export class Merge {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
  }
  add(geo, x, y, z, colour, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    this.addM(geo, _m, colour);
  }
  /** The same, placed by a matrix. The geometry is used up (disposed). */
  addM(geo, matrix, colour) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    _c.set(colour);
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r, _c.g, _c.b);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  mesh(material) {
    if (!this.pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, material);
  }
}

function bulb(B, x, y, z, rnd, colour, bs = 1) {
  B.pos.push(x, y, z);
  B.bs.push(bs);
  _c.set(colour !== undefined ? colour : BULB_COLOURS[Math.floor(rnd() * BULB_COLOURS.length)]);
  B.col.push(_c.r, _c.g, _c.b);
}

/** A tree `h` tall standing at (x, y, z): trunk, tiers, baubles and a star; its bulbs go to B. */
function tree(G, B, x, y, z, h, rnd) {
  const k = h / TREE.height;
  G.add(new THREE.CylinderGeometry(0.35 * k, 0.45 * k, 1.6 * k, 8), x, y + 0.8 * k, z, 0x4a3322);
  const tierH = (h - 1.2 * k) / TREE.tiers;
  for (let i = 0; i < TREE.tiers; i++) {
    const t = i / (TREE.tiers - 1);
    const r = TREE.baseR * k * (1 - t * 0.82);
    G.add(new THREE.ConeGeometry(r, tierH * 1.7, 12), x, y + 1.2 * k + i * tierH + tierH * 0.85, z, GREEN, 0, i * 0.7, 0);
  }
  // The star: a gold octahedron, flattened, and one warm bulb in it.
  G.add(new THREE.OctahedronGeometry(0.55 * k, 0), x, y + h + 0.6 * k, z, 0xffd27a, 0, 0, 0, 1, 1.35, 0.45);
  bulb(B, x, y + h + 0.6 * k, z + 0.3 * k, rnd, 0xffe2a0, 1.6);
  const rAt = (hh) => TREE.baseR * k * (1 - ((hh - 1.2 * k) / (h - 1.2 * k)) * 0.9) * 0.92;
  // Baubles, so it is a Christmas tree by day too.
  for (let i = 0; i < TREE.baubles; i++) {
    const t = (i + 0.5) / TREE.baubles;
    const hh = 1.9 * k + t * (h - 3.2 * k);
    const a = i * 2.399963;
    const r = rAt(hh) * 0.86;
    G.add(new THREE.IcosahedronGeometry(0.2 * k, 0), x + Math.cos(a) * r, y + hh, z + Math.sin(a) * r, [RED, 0xd9a520, 0xd8dde2, 0x2456b8][i % 4]);
  }
  // Bulbs on a spiral down the cones' outside.
  for (let i = 0; i < TREE.bulbs; i++) {
    const t = i / TREE.bulbs;
    const hh = 1.6 * k + t * (h - 2.2 * k);
    const a = t * Math.PI * 2 * 7;
    const r = rAt(hh) + 0.12;
    bulb(B, x + Math.cos(a) * r, y + hh, z + Math.sin(a) * r, rnd, undefined, 0.8);
  }
}

/** A wreath of radius R hung at (x, y, z), facing along the unit (nx, nz): a green ring, a red bow at the bottom, a few warm bulbs. */
function wreath(G, B, x, y, z, nx, nz, R, rnd) {
  const yaw = Math.atan2(nx, nz);
  const tube = R * 0.2;
  G.add(new THREE.TorusGeometry(R, tube, 6, 14), x, y, z, GREEN, 0, yaw, 0);
  // The bow: two loops and a knot, proud of the ring.
  const ox = nx * tube * 0.9;
  const oz = nz * tube * 0.9;
  const tx = Math.cos(yaw);
  const tz = -Math.sin(yaw);
  for (const s of [-1, 1]) G.add(new THREE.ConeGeometry(R * 0.22, R * 0.5, 5), x + ox + tx * s * R * 0.27, y - R, z + oz + tz * s * R * 0.27, RED, 0, yaw, s * Math.PI / 2);
  G.add(new THREE.BoxGeometry(R * 0.2, R * 0.2, R * 0.2), x + ox, y - R, z + oz, RED, 0, yaw, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    bulb(B, x + nx * (tube + 0.03) + tx * Math.cos(a) * R, y + Math.sin(a) * R, z + nz * (tube + 0.03) + tz * Math.cos(a) * R, rnd, 0xfff1d6, Math.min(0.5, R * 0.35));
  }
}

/** Bulbs along a line, about BULB_GAP apart. */
function string(B, x0, y0, z0, x1, y1, z1, rnd, budget) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const n = Math.max(1, Math.min(budget.left, Math.round(len / budget.gap)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    bulb(B, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, rnd);
  }
  budget.left = Math.max(1, budget.left - n);
}

/**
 * Build one field's decorations from its description `d` (every coordinate in
 * the field's own frame, metres from `d.origin`):
 *   eaves    [{ x0, z0, x1, z1, y }]             a string of bulbs along each
 *   rings    [{ x, z, y, r }] or [{ x, z, y, hx, hz }]  round, or a rectangle
 *   wreaths  [{ x, y, z, nx, nz, r }]
 *   trees    [{ x, y, z, h }]
 * -> { root, trees, bulbs, wreaths } or null when there is nothing to hang anything on.
 */
export function buildSite(d) {
  if (!d || !(d.eaves.length + d.rings.length + d.trees.length + d.wreaths.length)) return null;
  const rnd = lcg(1225);
  const G = new Merge();
  const B = { pos: [], col: [], bs: [] };
  const root = new THREE.Group();
  root.name = 'Holiday decorations';
  root.userData.festive = true;
  root.position.set(d.origin.x, d.origin.y, d.origin.z);
  const total = d.eaves.reduce((s, e) => s + Math.hypot(e.x1 - e.x0, e.z1 - e.z0), 0);
  const budget = { left: MAX_EAVE_BULBS, gap: Math.max(BULB_GAP, total / MAX_EAVE_BULBS) };
  for (const e of d.eaves) string(B, e.x0, e.y, e.z0, e.x1, e.y, e.z1, rnd, budget);
  for (const r of d.rings) {
    if (r.r) {
      for (let i = 0; i < TOWER_BULBS; i++) {
        const a = (i / TOWER_BULBS) * Math.PI * 2;
        bulb(B, r.x + Math.cos(a) * r.r, r.y, r.z + Math.sin(a) * r.r, rnd);
      }
    } else {
      const per = { left: TOWER_BULBS, gap: Math.max(0.5, ((r.hx + r.hz) * 4) / TOWER_BULBS) };
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let i = 0; i < 4; i++) {
        const a = c[i];
        const b = c[(i + 1) % 4];
        string(B, r.x + a[0] * r.hx, r.y, r.z + a[1] * r.hz, r.x + b[0] * r.hx, r.y, r.z + b[1] * r.hz, rnd, per);
      }
    }
  }
  for (const w of d.wreaths) wreath(G, B, w.x, w.y, w.z, w.nx, w.nz, w.r, rnd);
  for (const t of d.trees) tree(G, B, t.x, t.y, t.z, t.h, rnd);
  const M = materials();
  const green = G.mesh(M.green);
  if (green) {
    green.name = 'Holiday tree';
    green.castShadow = true;
    green.userData.trees = d.trees.map((t) => ({ x: d.origin.x + t.x, y: d.origin.y + t.y, z: d.origin.z + t.z, h: t.h }));
    root.add(green);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  geo.setAttribute('bs', new THREE.Float32BufferAttribute(B.bs, 1));
  geo.computeBoundingSphere();
  const bulbs = new THREE.Points(geo, M.bulbs);
  bulbs.name = 'Holiday lights';
  root.add(bulbs);
  return { root, trees: d.trees.length, bulbs: B.pos.length / 3, wreaths: d.wreaths.length };
}

const inRect = (r, x, z, m = 0) => x > Math.min(r.x0, r.x1) - m && x < Math.max(r.x0, r.x1) + m && z > Math.min(r.z0, r.z1) - m && z < Math.max(r.z0, r.z1) + m;

/* ------------------------------------------------------------------ */
/* The home field (every map): from the airport's own layout           */
/* ------------------------------------------------------------------ */

/**
 * The home field's description, from its layout and (for the terminal's real
 * roofs) the apron that drew it. Null where the field has neither a terminal
 * nor a tower (a carrier, a boat map).
 */
export function homeSite(lay, apron = null) {
  if (!lay || !lay.frame || (!lay.terminal && !lay.tower)) return null;
  const F = lay.frame;
  const E = lay.elev || 0;
  const O = { x: lay.runway.cx, y: E, z: lay.runway.cz };
  const d = { origin: O, eaves: [], rings: [], wreaths: [], trees: [] };
  const T = lay.terminal && lay.terminal.rect ? lay.terminal : null;
  if (T) {
    const zFront = F.z(T.front);
    const zBack = F.z(T.back);
    const dz = Math.sign(zBack - zFront) || 1;
    const zMid = (zFront + zBack) / 2;
    const D = Math.abs(zBack - zFront);
    const x0 = F.x(T.u0);
    const x1 = F.x(T.u1);
    const W = x1 - x0;
    const cx = (x0 + x1) / 2;
    const H = T.H || 10;
    const kind = lay.military ? 'ops' : lay.shape === 'strip' ? 'club' : 'terminal';
    if (kind === 'terminal') {
      // The roofs as apron.js drew them (it keeps the list); the same sums where it did not.
      let roofs = apron && Array.isArray(apron.roofs) && apron.roofs.length ? apron.roofs : null;
      if (!roofs) {
        roofs = terminalParts(T.u0, T.u1, H).map((p) => {
          const oF = Math.min(6, Math.max(3, p.H * 0.18));
          const span = D + oF + 1.5;
          return { x0: F.x(p.u0), x1: F.x(p.u1), zC: zMid + (dz * (1.5 - oF)) / 2, span, eave: E + p.H + 0.4, head: p.head };
        });
      }
      for (const r of roofs) {
        const zf = r.zC - (dz * r.span) / 2;
        const zb = r.zC + (dz * r.span) / 2;
        // On the fascia's top edge, a hand outside its face: seen from the apron, the kerb and the air.
        d.eaves.push({ x0: r.x0 - O.x, x1: r.x1 - O.x, z0: zf - dz * 0.14 - O.z, z1: zf - dz * 0.14 - O.z, y: r.eave + 0.3 - E });
        d.eaves.push({ x0: r.x0 - O.x, x1: r.x1 - O.x, z0: zb + dz * 0.14 - O.z, z1: zb + dz * 0.14 - O.z, y: r.eave + 0.3 - E });
        // Wreaths hung from the airside fascia.
        const len = r.x1 - r.x0;
        const n = Math.min(8, Math.max(1, Math.floor(len / WREATH_GAP)));
        for (let i = 0; i < n; i++) {
          d.wreaths.push({ x: r.x0 + ((i + 0.5) * len) / n - O.x, y: r.eave - 0.55 - E, z: zf - dz * 0.27 - O.z, nx: 0, nz: -dz, r: 0.8 });
        }
      }
    } else {
      // The club's flat roof oversails its walls by 1.5 m; the operations block's parapet by 0.2 m.
      const over = kind === 'club' ? 1.38 : 0.15;
      const y = (kind === 'club' ? H + 0.68 : H + 0.98);
      d.rings.push({ x: cx - O.x, z: zMid - O.z, y, hx: W / 2 + over, hz: D / 2 + over });
      d.wreaths.push({ x: cx - O.x, y: Math.min(H - 1, H * 0.7), z: zFront - dz * (kind === 'club' ? 0.2 : 0.42) - O.z, nx: 0, nz: -dz, r: Math.min(0.8, H * 0.12) });
    }
    // The tree on the kerb, in the middle of the terminal.
    const tx = cx;
    const tz = F.z(T.back + TREE.kerb);
    const ty = groundHeightAt(tx, tz);
    if (Number.isFinite(ty)) d.trees.push({ x: tx - O.x, y: ty - E, z: tz - O.z, h: TREE.height });
  }
  const tw = lay.tower;
  if (tw && Number.isFinite(tw.x)) {
    const s = tw.size || 12;
    const H = tw.H || 30;
    const back = lay.side || -1;
    if (tw.kind === 'small') {
      // The cab's roof slab (s + 1.2 wide): round its top edge.
      d.rings.push({ x: tw.x - O.x, z: tw.z - O.z, y: H + 0.36, hx: s / 2 + 0.52, hz: s / 2 + 0.52 });
      d.wreaths.push({ x: tw.x - O.x, y: (H - 4) * 0.62, z: tw.z - back * (s / 2 + 0.28) - O.z, nx: 0, nz: -back, r: Math.min(1.1, s * 0.13) });
    } else {
      // The gallery's rail (airport.js buildTower: 11.1 k out, its top 0.7 m over the cab's floor).
      const k = s / 16;
      d.rings.push({ x: tw.x - O.x, z: tw.z - O.z, y: H + 0.85, r: 11.1 * k });
      // On the shaft's runway face, between its second and third rings.
      const fromTop = 12.75;
      if (H - fromTop > 13) {
        const R = 1.7 * k;
        const sr = 4.6 * k + 1.8 * k * ((fromTop + R) / H);
        d.wreaths.push({ x: tw.x - O.x, y: H - fromTop, z: tw.z - back * (sr + R * 0.2 + 0.05) - O.z, nx: 0, nz: -back, r: R });
      }
    }
    // A tree by the tower's foot, on grass, where the runway can see it.
    const reach = s / 2 + 8;
    const clear = (x, z) => {
      for (const [ox, oz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) if (onAirportPavement(x + ox, z + oz)) return false;
      for (const b of lay.buildings || []) if (b && inRect(b.rect || b, x, z, 5)) return false;
      if (T && inRect(T.rect, x, z, 8)) return false;
      return true;
    };
    for (const [ox, oz] of [[0, -back], [-1, 0], [1, 0], [-0.75, -back * 0.75], [0.75, -back * 0.75], [0, back]]) {
      const x = tw.x + ox * reach;
      const z = tw.z + oz * reach;
      const y = groundHeightAt(x, z);
      if (!Number.isFinite(y) || Math.abs(y - E) > 2 || !clear(x, z)) continue;
      d.trees.push({ x: x - O.x, y: y - E, z: z - O.z, h: 9 });
      break;
    }
  }
  return d;
}

/* ------------------------------------------------------------------ */
/* A World Map field: from its plan (world/worldmap/outstation.js)     */
/* ------------------------------------------------------------------ */

/**
 * A World Map field's description from its plan and style, in the field's own
 * frame (x along the runway, the buildings' airside face their z1). `ground`
 * gives the ground's height above the field at a local (x, z). `stands`
 * (field-look.js standsOf), when the aeroplanes are dressed too: a wreath on
 * the nose of each airliner drawn parked there.
 */
export function fieldSite(a, plan, st, low, ground = () => 0, stands = null) {
  const d = { origin: { x: a.x, y: a.elev, z: a.z }, eaves: [], rings: [], wreaths: [], trees: [] };
  const term = plan.buildings.find((b) => b.kind === 'terminal');
  const twr = plan.buildings.find((b) => b.kind === 'tower');
  const blocked = (x, z) => plan.paved.some((p) => inRect(p, x, z, 4)) || plan.buildings.some((b) => inRect(b, x, z, 5)) || Math.abs(z) < a.halfWidth + 40;
  const plant = (spots, h) => {
    for (const [x, z] of spots) {
      if (blocked(x, z)) continue;
      const y = ground(x, z);
      if (!Number.isFinite(y) || Math.abs(y) > 2.5) continue;
      d.trees.push({ x, y, z, h });
      return;
    }
  };
  if (term) {
    // Under the eaves, clear of the glass and its mullions, along each house or hall.
    const parts = [];
    const W = term.x1 - term.x0;
    if (low && W > 110) {
      const n = Math.max(2, Math.round(W / 95));
      const seg = (W - 16 * (n - 1)) / n;
      for (let i = 0; i < n; i++) parts.push({ x0: term.x0 + i * (seg + 16), x1: term.x0 + i * (seg + 16) + seg, h: i % 2 === 0 ? term.h : term.h * 0.75 });
    } else if (term.parts && term.parts.length > 1 && !low) for (const p of term.parts) parts.push({ x0: p.x0, x1: p.x1, h: p.h });
    else parts.push({ x0: term.x0, x1: term.x1, h: term.h });
    for (const p of parts) {
      d.eaves.push({ x0: p.x0 + 0.5, x1: p.x1 - 0.5, z0: term.z1 + 1.25, z1: term.z1 + 1.25, y: p.h - 0.3 });
      const len = p.x1 - p.x0;
      const n = Math.min(6, Math.max(1, Math.floor(len / WREATH_GAP)));
      const R = Math.min(0.8, p.h * 0.13);
      for (let i = 0; i < n; i++) d.wreaths.push({ x: p.x0 + ((i + 0.5) * len) / n, y: p.h - 0.6 - R, z: term.z1 + 1.3 + R * 0.2, nx: 0, nz: 1, r: R });
    }
    const cx = (term.x0 + term.x1) / 2;
    plant([[cx, term.z0 - 18], [cx, term.z0 - 26], [cx - W * 0.3, term.z0 - 18], [cx + W * 0.3, term.z0 - 18], [cx, term.z0 - 36]], a.kind === 'ga' ? 7 : TREE.height);
  }
  for (const s of stands || []) {
    if (!s.on || s.light || s.turbo) continue;
    // field-look.js parkedJet: nose to -z, a cone from the hull's radius r to 0.18 r over 0.15 L, its axis 0.16 r low.
    const r = s.L * 0.055;
    const R = Math.max(0.3, Math.min(r * 0.3, 0.75));
    // Slid back along the cone until the ring's inside touches it.
    const t = Math.max(0, ((R * 0.8 - r * 0.18) * s.L * 0.15) / (r * 0.82));
    d.wreaths.push({ x: s.x, y: r + 1.6 - r * 0.16, z: s.z - s.L * 0.5 + t, nx: 0, nz: -1, r: R, nose: true });
  }
  if (twr) {
    const w = twr.x1 - twr.x0;
    const dd = twr.z1 - twr.z0;
    const cx = (twr.x0 + twr.x1) / 2;
    const cz = (twr.z0 + twr.z1) / 2;
    const h = twr.h;
    const T = st.tower;
    // Each style's own ledge (field-look.js tower): the bulbs lie on it.
    if (T === 'slender') d.rings.push({ x: cx, z: cz, y: h + 7.56, r: w * 0.72 - 0.12 });
    else if (T === 'square') d.rings.push({ x: cx, z: cz, y: h + 4.86, hx: (w * 0.5 + 3.8) / 2 - 0.04, hz: (w * 0.5 + 3.8) / 2 - 0.04 });
    else if (T === 'club') {
      const tall = h > 10;
      d.rings.push({ x: cx, z: cz, y: h + 0.06, hx: (Math.min(w, tall ? 7 : 6) + 2.2) / 2 - 0.08, hz: (Math.min(dd, tall ? 7 : 6) + 2.2) / 2 - 0.08 });
    } else if (T === 'lattice') d.rings.push({ x: cx, z: cz, y: h + 0.36, hx: (Math.min(w, 6.5) + 0.6) / 2 - 0.05, hz: (Math.min(w, 6.5) + 0.6) / 2 - 0.05 });
    else d.rings.push({ x: cx, z: cz, y: h + 0.27, r: (Math.max(5, w * 0.45) * 0.5 + 4.3) * 0.9 });
    const reach = Math.max(w, dd) / 2 + 8;
    plant([[cx, cz + reach], [cx - reach, cz], [cx + reach, cz], [cx - reach, cz + reach], [cx + reach, cz + reach], [cx, cz - reach]], a.kind === 'ga' ? 6 : 9);
  }
  return d;
}

/* ------------------------------------------------------------------ */
/* Up and down                                                         */
/* ------------------------------------------------------------------ */

function wanted(sim) {
  const setting = sim && sim.settings ? sim.settings.festive : 'auto';
  return decorationsOn(setting || 'auto', S.today || new Date(), S.forced);
}

function planesWanted(sim) {
  return wanted(sim) && !(sim && sim.settings && sim.settings.festivePlanes === false);
}

function tally() {
  const t = { trees: 0, bulbs: 0, wreaths: 0, sites: 0 };
  for (const s of S.sites.values()) {
    t.trees += s.stats.trees;
    t.bulbs += s.stats.bulbs;
    t.wreaths += s.stats.wreaths;
    t.sites++;
  }
  S.stats = t;
}

function put(key, parent, built, d, local) {
  if (!built) return;
  if (local) built.root.position.set(0, 0, 0);
  parent.add(built.root);
  S.sites.set(key, { root: built.root, parent, x: d.origin.x, y: d.origin.y, z: d.origin.z, stats: { trees: built.trees, bulbs: built.bulbs, wreaths: built.wreaths } });
  tally();
}

function takeDown() {
  for (const s of S.sites.values()) {
    s.root.removeFromParent();
    s.root.traverse((o) => o.geometry && o.geometry.dispose());
  }
  S.sites.clear();
  S.homeTried = false;
  S.out = null;
  S.outQueue = [];
  tally();
}

function buildHome(sim) {
  if (S.homeTried || !S.group) return;
  S.homeTried = true;
  const d = homeSite(airportLayout(), sim && sim.apron);
  if (d) put('home', S.group, buildSite(d), d, false);
}

/** The World Map's other fields: each one's decorations ride in its own group (shown and hidden with it). */
function watchOutstations(sim) {
  const wp = sim && sim.worldPreview;
  const out = wp && typeof wp.outstations === 'function' ? wp.outstations() : null;
  if (!out || !out.fields || out === S.out) return;
  S.out = out;
  for (const k of [...S.sites.keys()]) if (k !== 'home') S.sites.delete(k);
  S.outQueue = out.fields.slice();
  if (!S.outMod) {
    S.outMod = Promise.all([import('../world/worldmap/outstation.js'), import('../world/worldmap/personas.js'), import('../world/worldmap/field-look.js')]).then(
      ([O, P, L]) => (S.outMod = { fieldPlan: O.fieldPlan, fieldGround: O.fieldGround, styleOf: P.styleOf, LOW: L.LOW_TERMINALS, standsOf: L.standsOf }),
      () => (S.outMod = { failed: true })
    );
  }
}

function buildNextOutstation() {
  const M = S.outMod;
  if (!S.outQueue.length || !M || M.then || M.failed) return;
  const f = S.outQueue.shift();
  const a = f && f.userData && f.userData.airport;
  if (!a || !f.parent) return;
  const st = M.styleOf(a);
  const d = fieldSite(a, M.fieldPlan(a), st, M.LOW.has(st.terminal), (x, z) => M.fieldGround(a, x, z) - a.elev, S.planesWanted ? M.standsOf(a, st) : null);
  put(`field:${a.id}`, f, buildSite(d), d, true);
}

function loadPlanes(sim) {
  if (S.planes) return;
  S.planes = import('./festive/planes.js').then(
    (P) => {
      S.planes = P;
      P.setOn(sim, S.planesWanted, S.group);
      return P;
    },
    (e) => {
      console.warn('[festive] the aeroplanes\' holiday dressing could not be loaded', e);
      S.planes = { failed: true, setOn() {}, update() {}, worldBuilt() {}, debug: () => null };
    }
  );
}

function refresh(sim) {
  S.sim = sim || S.sim;
  const on = wanted(sim);
  S.on = on;
  const planes = planesWanted(sim);
  // (The far fields' parked airliners wear their wreaths with the rest of the aeroplanes' dressing.)
  if (S.sites.size && (!on || planes !== S.planesWanted)) takeDown();
  S.planesWanted = planes;
  if (on) {
    buildHome(sim);
    watchOutstations(sim);
  }
  if (S.planesWanted && !S.planes) loadPlanes(sim);
  else if (S.planes && S.planes.setOn) S.planes.setOn(sim, S.planesWanted, S.group);
}

registerExtension({
  id: 'festive',
  buildWorld(sim, group) {
    // The world's group is disposed with the world; the next build starts again.
    S.group = group;
    S.sites.clear();
    S.homeTried = false;
    S.out = null;
    S.outQueue = [];
    S.mats = null;
    S.stats = { trees: 0, bulbs: 0, wreaths: 0, sites: 0 };
    if (S.planes && S.planes.worldBuilt) S.planes.worldBuilt(sim, group);
    refresh(sim);
  },
  startMode(sim) {
    refresh(sim);
  },
  update(sim, dt) {
    // Settings → Graphics changed it: two compares a frame.
    const setting = sim && sim.settings ? sim.settings.festive : 'auto';
    const planes = sim && sim.settings ? sim.settings.festivePlanes : undefined;
    if (setting !== S.lastSetting || planes !== S.lastPlanes) {
      S.lastSetting = setting;
      S.lastPlanes = planes;
      refresh(sim);
    }
    if (S.planes && S.planes.update) S.planes.update(sim, dt);
    if (!S.on) return;
    if (S.outQueue.length) buildNextOutstation();
    S.clock += dt || 0;
    if (S.clock < 0.5) return;
    S.clock = 0;
    watchOutstations(sim);
    const cam = sim.camera && sim.camera.position;
    if (cam) for (const s of S.sites.values()) s.root.visible = Math.hypot(cam.x - s.x, cam.z - s.z) < SEE_M;
  },
  devActions: [
    {
      label: 'Holiday decorations',
      hint: 'Put the tree and lights up now (or take them down)',
      run(sim) {
        S.forced = !S.forced;
        refresh(sim);
      },
    },
  ],
});

/** For the tests and the console. */
export function festiveDebug() {
  const home = S.sites.get('home');
  return {
    forced: S.forced,
    on: S.on,
    built: !!home,
    visible: !!(home && home.root.visible && home.root.parent),
    stats: { ...S.stats },
    sites: [...S.sites.entries()].map(([key, s]) => ({ key, x: s.x, y: s.y, z: s.z, shown: !!s.root.parent && s.root.visible, ...s.stats })),
    planes: S.planes && S.planes.debug ? S.planes : null,
    planesWanted: S.planesWanted,
    /** Build whatever is still queued, now (the tests do not wait a frame a field). */
    flush() {
      let n = 0;
      while (S.outQueue.length && S.outMod && !S.outMod.then && n++ < 64) buildNextOutstation();
      return S.outQueue.length;
    },
    whenReady: () => Promise.all([S.outMod, S.planes].filter((p) => p && p.then)),
    /** Pretend it is another day ('auto' out of season), or null for the device's clock. */
    setToday(date) {
      S.today = date || null;
      refresh(S.sim);
    },
    refresh,
  };
}
