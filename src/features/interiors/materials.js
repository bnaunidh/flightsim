/**
 * What the 747's and the A380's interiors are MADE OF (the polish pass: the
 * first build was the right layout in flat, untextured boxes).
 *
 *   TEXTURES   eight small JPGs in assets/textures/interiors/ (247 KB in all),
 *              made by tools/interiors/make-textures.py from CC0 PBR sets by
 *              ambientCG (wood, leather, brushed metal, a woven wall fabric,
 *              marble, a carpet's pile) and from patterns drawn there (the
 *              first and business carpets, the galley's vinyl). Fetched only
 *              when an interior is built (never in the first load), and never
 *              on Low quality.
 *   DETAIL     the five furniture textures are DETAIL maps: the surface's
 *              grain round an average of one half, so the material doubles it
 *              and multiplies by each vertex's own colour. A piece of
 *              furniture keeps the colour its builder gave it — and where the
 *              texture is not there (Low quality, offline before it has been
 *              seen, a failed fetch) it is exactly that colour: the
 *              vertex-colour fallback is the same mesh, not another one.
 *   BAKED      nothing here costs a real-time shadow. The light is in the
 *              vertex colours: Chan.geometry() darkens what faces down, what
 *              is near the floor and under something, and brightens what
 *              faces the ceiling's light (bakeShell does the same for the
 *              generic cabin's walls, bins and ceiling: a wash of light down
 *              the wall from under the bins, the coves' glow on the ceiling,
 *              daylight round each window whose shade is up).
 *   THE SKY    that daylight is not in the colours themselves: the shell's
 *              colours are the cabin at NIGHT (the wall by a window no
 *              brighter than the wall beside it, the window's reveal a dark
 *              recess) and the day's part is a second colour set (dayGlow)
 *              the shell's material adds, times one uniform: the sim's
 *              daylight level, tinted warm when the sun is low
 *              (Materials.setSky). Nothing is rebuilt as the day goes.
 *   MERGED     one Chan (a Mesher with texture coordinates) per material, one
 *              mesh each: build.js adds a mesh per channel, not per piece.
 *
 * STEADY: no material here has a clock. A texture arriving is the only change,
 * once, and it is a grain over the same colour (Reduce flashing, WCAG 2.3.1).
 */
import * as THREE from '../../vendor/three.module.js';
import { Mesher, cabinLit, roundedBox } from '../passenger/cabin.js';

/** The textures: file, the metres one repeat covers, and whether it is a detail map (doubled, over vertex colours). */
export const TEXTURES = Object.freeze({
  wood: { file: 'wood.jpg', tile: 1.15, detail: true },
  leather: { file: 'leather.jpg', tile: 0.5, detail: true },
  metal: { file: 'metal.jpg', tile: 0.8, detail: true },
  panel: { file: 'panel.jpg', tile: 0.45, detail: true },
  stone: { file: 'stone.jpg', tile: 1.0, detail: true },
  carpetFirst: { file: 'carpet-first.jpg', tile: 1.2, flat: 0x4a1e28 },
  carpetBusiness: { file: 'carpet-business.jpg', tile: 1.2, flat: 0x28354d },
  vinyl: { file: 'vinyl.jpg', tile: 0.5, flat: 0x595e63 },
});

/** The furniture's channels: one mesh each. 'plain' has no texture at all (people, plastics, small parts). */
export const CHANNELS = Object.freeze(['plain', 'panel', 'wood', 'leather', 'metal', 'stone']);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _n3 = new THREE.Matrix3();
const _c = new THREE.Color();
const smooth = (t) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

/** Can this page fetch an image at all? (The node tests build the interior with a stub document: no.) */
function canLoad() {
  return typeof document !== 'undefined' && typeof document.createElementNS === 'function' && typeof Image !== 'undefined';
}

/**
 * The interior's materials and their textures. `low`: no texture is fetched,
 * every material is its vertex colours (or its flat colour).
 */
export class Materials {
  constructor(low = false) {
    this.low = !!low;
    this.mats = {};
    this.tex = {};
    this.wanted = 0;
    this.loaded = 0;
    this.failed = 0;
    this.disposed = false;
    this.waiters = [];
    this.followers = {};
    /** The day outside, as the shell's material has it: the daylight level (0 night .. 1 day) times its tint. */
    this.sky = { value: new THREE.Color(1, 1, 1) };
    this.loader = !this.low && canLoad() ? new THREE.TextureLoader() : null;
  }

  /**
   * The day outside: `daylight` 0 (night) .. 1 (the sun up), `sunElev` the
   * sun's height in degrees (low: the light round the windows is warm, not
   * the blue-white of midday). One uniform; no geometry is touched.
   */
  setSky(daylight = 1, sunElev = 60) {
    const d = Math.max(0, Math.min(1, Number.isFinite(daylight) ? daylight : 1));
    const low = 1 - smooth(((Number.isFinite(sunElev) ? sunElev : 60) - 2) / 14);
    this.sky.value.setRGB(d * (1 + 0.1 * low), d * (1 - 0.14 * low), d * (1 - 0.42 * low));
    return d;
  }

  /**
   * The material of both decks' shells: the lit material, plus the day
   * (the geometry's dayGlow times the sky). It wears the wall fabric's grain
   * as the furniture's panels do (the same texture, fetched once); on Low it
   * is its vertex colours.
   */
  shell() {
    if (this.mats.shell) return this.mats.shell;
    const mat = cabinLit({ vertex: true });
    const lit = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      lit.call(mat, shader, renderer);
      shader.uniforms.uSky = this.sky;
      shader.vertexShader = `attribute vec3 dayGlow;\nuniform vec3 uSky;\n${shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n\tvColor.rgb += dayGlow * uSky;')}`;
    };
    mat.customProgramCacheKey = () => 'interior-shell';
    mat.name = 'interior: shell';
    this.mats.shell = mat;
    if (this.loader) {
      (this.followers.panel || (this.followers.panel = [])).push(mat);
      this.get('panel');
      if (this.tex.panel) this.wear(mat, this.tex.panel, TEXTURES.panel);
    }
    return mat;
  }

  wear(mat, tex, T) {
    mat.map = tex;
    // A detail map is the grain round one half: doubled, it leaves the vertex colour as it was. A floor is its own colours.
    mat.color.setScalar(T.detail ? 2 : 1);
    mat.needsUpdate = true;
  }

  /** The lit material of a channel or a floor (made once). */
  get(name) {
    if (this.mats[name]) return this.mats[name];
    const T = TEXTURES[name];
    const flat = T && T.flat != null;
    const mat = cabinLit(flat ? { extra: { color: T.flat } } : { vertex: true });
    mat.customProgramCacheKey = () => `interior-${flat ? 'floor' : 'lit'}`;
    mat.name = `interior: ${name}`;
    this.mats[name] = mat;
    if (T && this.loader) this.fetch(name, T, mat);
    return mat;
  }

  fetch(name, T, mat) {
    this.wanted++;
    const url = new URL(`../../../assets/textures/interiors/${T.file}`, import.meta.url).href;
    this.loader.load(
      url,
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        this.tex[name] = tex;
        this.wear(mat, tex, T);
        for (const f of this.followers[name] || []) this.wear(f, tex, T);
        this.loaded++;
        this.settle();
      },
      undefined,
      () => {
        // The material stays as it is: its vertex (or flat) colours. Once, and quietly: the cabin is whole without it.
        this.failed++;
        this.settle();
      }
    );
  }

  settle() {
    if (this.loaded + this.failed < this.wanted) return;
    for (const w of this.waiters.splice(0)) w(this.stats());
  }

  /** Resolves when every texture asked for has arrived or failed (at once on Low). */
  ready() {
    if (this.loaded + this.failed >= this.wanted) return Promise.resolve(this.stats());
    return new Promise((res) => this.waiters.push(res));
  }

  stats() {
    return {
      low: this.low,
      wanted: this.wanted,
      loaded: this.loaded,
      failed: this.failed,
      maps: Object.keys(this.mats).filter((k) => !!this.mats[k].map),
      plain: Object.keys(this.mats).filter((k) => !this.mats[k].map),
    };
  }

  dispose() {
    this.disposed = true;
    for (const t of Object.values(this.tex)) t.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.tex = {};
  }
}

/**
 * Texture coordinates for a triangle soup by BOX PROJECTION: each triangle is
 * mapped along the axis its face looks down, in metres over `tile` — so a
 * material's grain is one size on every piece, with no unwrapping.
 */
export function boxUV(geo, tile) {
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  const uv = new Float32Array(P.count * 2);
  const k = 1 / tile;
  for (let i = 0; i + 2 < P.count; i += 3) {
    const nx = Math.abs(N.getX(i) + N.getX(i + 1) + N.getX(i + 2));
    const ny = Math.abs(N.getY(i) + N.getY(i + 1) + N.getY(i + 2));
    const nz = Math.abs(N.getZ(i) + N.getZ(i + 1) + N.getZ(i + 2));
    for (let j = i; j < i + 3; j++) {
      const x = P.getX(j);
      const y = P.getY(j);
      const z = P.getZ(j);
      if (ny >= nx && ny >= nz) {
        uv[j * 2] = z * k;
        uv[j * 2 + 1] = x * k;
      } else if (nx >= nz) {
        uv[j * 2] = z * k;
        uv[j * 2 + 1] = y * k;
      } else {
        uv[j * 2] = x * k;
        uv[j * 2 + 1] = y * k;
      }
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** The floor under a height: the highest of `floors` at or below it (a hand's tolerance), else the lowest. */
function floorUnder(floors, y) {
  let best = floors[0];
  for (const f of floors) if (f <= y + 0.03 && f > best) best = f;
  return best;
}

/**
 * The baked light of a piece of furniture, into its vertex colours: what
 * faces down is in its own shade, what faces up catches the ceiling's light,
 * and everything darkens towards the floor it stands on (the corner where a
 * thing meets the carpet is the darkest place in a cabin).
 */
export function bakeFurniture(geo, floors) {
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  const C = geo.attributes.color;
  const fl = floors.slice().sort((a, b) => a - b);
  for (let i = 0; i < P.count; i++) {
    const ny = N.getY(i);
    const h = P.getY(i) - floorUnder(fl, P.getY(i));
    let f = ny >= 0 ? 0.93 + 0.11 * ny : 0.93 + 0.25 * ny;
    const contact = 0.7 + 0.3 * smooth(h / 0.5);
    f *= 1 - (1 - contact) * (ny > 0.5 ? 0.35 : 1);
    C.setXYZ(i, C.getX(i) * f, C.getY(i) * f, C.getZ(i) * f);
  }
  C.needsUpdate = true;
  return geo;
}

/**
 * A Mesher with a few more shapes: a cylinder, a geometry put by position and
 * turn, a RIBBON (a wall of some thickness along a path on the floor: the
 * rounded shells of the suites and pods, the bar's bowed front, a curtain's
 * folds). geometry() bakes the light in and adds texture coordinates.
 */
export class Chan extends Mesher {
  /** A geometry at (x, y, z), turned `ry` about the vertical and `rx` about X, scaled. */
  put(geo, x, y, z, col, ry = 0, rx = 0, sx = 1, sy = 1, sz = 1) {
    _q.setFromEuler(_e.set(rx, ry, 0, 'YXZ'));
    _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.add(geo, _m, col);
  }

  /** An upright cylinder (or cone: rTop ≠ rBot), `h` tall, its middle at (x, y, z). */
  cyl(rTop, rBot, h, x, y, z, col, seg = 10, open = false) {
    this.put(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), x, y, z, col);
  }

  /** A round bar from a to b ([x, y, z]), radius r. */
  rod(a, b, r, col, seg = 8) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-6)) return;
    _q.setFromUnitVectors(_v.set(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    _m.compose(_v.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(1, 1, 1));
    this.add(new THREE.CylinderGeometry(r, r, len, seg, 1, false), _m, col);
  }

  /** A rounded box turned `ry` about the vertical (a cushion set at an angle). */
  rboxY(w, h, d, x, y, z, col, r, k, ry = 0, rx = 0) {
    this.put(r > 0 && k > 0 ? roundedBox(w, h, d, r, k) : new THREE.BoxGeometry(w, h, d), x, y, z, col, ry, rx);
  }

  /**
   * A wall `t` thick from height y0 to y1 along `path` ([[x, z], ...] on the
   * floor; `closed`: back to its start). Both faces, the top, and the two
   * ends; the faces' normals are the path's own (smooth round a curve).
   * `top`: the colour of its top edge (the cap), if not the wall's.
   */
  ribbon(path, y0, y1, t, col, opts = {}) {
    const n = path.length;
    if (n < 2) return;
    const closed = !!opts.closed;
    const cc = _c.set(col);
    const r = cc.r;
    const g = cc.g;
    const b = cc.b;
    const tc = opts.top != null ? new THREE.Color(opts.top) : cc;
    // Each point's normal: across the path, averaged from the segments either side.
    const nor = [];
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const c = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const dx = c[0] - a[0];
      const dz = c[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      nor.push([dz / l, -dx / l]);
    }
    const h = t / 2;
    const push = (x, y, z, nx, ny, nz, cr, cg, cb) => {
      this.p.push(x, y, z);
      this.n.push(nx, ny, nz);
      this.c.push(cr, cg, cb);
    };
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const A = path[i];
      const B = path[j];
      const na = nor[i];
      const nb = nor[j];
      for (const s of [1, -1]) {
        const ax = A[0] + na[0] * h * s;
        const az = A[1] + na[1] * h * s;
        const bx = B[0] + nb[0] * h * s;
        const bz = B[1] + nb[1] * h * s;
        const q = s > 0 ? [[ax, y0, az, na], [bx, y0, bz, nb], [bx, y1, bz, nb], [ax, y0, az, na], [bx, y1, bz, nb], [ax, y1, az, na]] : [[bx, y0, bz, nb], [ax, y0, az, na], [ax, y1, az, na], [bx, y0, bz, nb], [ax, y1, az, na], [bx, y1, bz, nb]];
        for (const v of q) push(v[0], v[1], v[2], v[3][0] * s, 0, v[3][1] * s, r, g, b);
      }
      // The top edge.
      const a0 = [A[0] + na[0] * h, A[1] + na[1] * h];
      const a1 = [A[0] - na[0] * h, A[1] - na[1] * h];
      const b0 = [B[0] + nb[0] * h, B[1] + nb[1] * h];
      const b1 = [B[0] - nb[0] * h, B[1] - nb[1] * h];
      for (const v of [a0, b0, b1, a0, b1, a1]) push(v[0], y1, v[1], 0, 1, 0, tc.r, tc.g, tc.b);
    }
    if (closed) return;
    // The two ends.
    for (const [i, s] of [[0, -1], [n - 1, 1]]) {
      const A = path[i];
      const na = nor[i];
      const tx = -na[1] * s;
      const tz = na[0] * s;
      const p0 = [A[0] + na[0] * h, A[1] + na[1] * h];
      const p1 = [A[0] - na[0] * h, A[1] - na[1] * h];
      for (const v of [[p0, y0], [p1, y0], [p1, y1], [p0, y0], [p1, y1], [p0, y1]]) push(v[0][0], v[1], v[0][1], tx, 0, tz, r, g, b);
    }
  }

  /** Another Chan's triangles, moved by matrix `m` (a piece built at the origin and turned into place). */
  merge(other, m) {
    _n3.getNormalMatrix(m);
    for (let i = 0; i < other.p.length; i += 3) {
      _v.set(other.p[i], other.p[i + 1], other.p[i + 2]).applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      _v.set(other.n[i], other.n[i + 1], other.n[i + 2]).applyMatrix3(_n3).normalize();
      this.n.push(_v.x, _v.y, _v.z);
      this.c.push(other.c[i], other.c[i + 1], other.c[i + 2]);
    }
  }

  /** The geometry, its light baked in (`floors`: the heights of the floors things stand on) and, with `tile`, texture coordinates. */
  built(floors, tile) {
    const g = super.geometry();
    if (floors && floors.length) bakeFurniture(g, floors);
    if (tile) boxUV(g, tile);
    return g;
  }
}

/**
 * The furniture's channels: { plain, panel, wood, leather, metal, stone }, each a Chan; `glow` the lights; `panels`
 * the ceiling's long light panels (lit by day, out at night: build.js fitHourLights).
 */
export class Parts {
  constructor() {
    for (const k of CHANNELS) this[k] = new Chan();
    this.glow = new Chan();
    this.panels = new Chan();
  }

  /** Everything in `other` moved by `m` into this. */
  merge(other, m) {
    for (const k of CHANNELS) this[k].merge(other[k], m);
    this.glow.merge(other.glow, m);
    this.panels.merge(other.panels, m);
  }

  get count() {
    return CHANNELS.reduce((s, k) => s + this[k].count, 0);
  }
}

/** A quarter (or any part) of a circle on the floor: points from angle a0 to a1 round (cx, cz), radius r. */
export function arc(cx, cz, r, a0, a1, seg = 4) {
  const out = [];
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

/**
 * The generic cabin's shell (PaxCabin's walls, bins, ceiling and end walls:
 * one mesh), LIT: the light baked into its vertex colours, and texture
 * coordinates for the wall fabric's grain.
 *
 *   the wall       darkest at the dado where it meets the carpet, washed with
 *                  light from under the bins at its top;
 *   the bins       their undersides in shade, their faces catching the cove;
 *   the ceiling    brightest (and warmest) beside each cove, falling away to
 *                  the crown;
 *   the windows    daylight on the wall round every window whose shade is up
 *                  (none round one whose shade is down) — in the `dayGlow`
 *                  attribute, not the colour: the colour is the cabin at
 *                  night, when an open window is a dark recess, and the
 *                  material adds dayGlow times the daylight (Materials.shell);
 *   the end walls  darker towards the floor.
 *
 * `lean` (metres): the wall above the windows leans in that much more by the
 * time it reaches the bins, and the crown comes down a little — the A380's
 * upper deck, high in the fuselage's curve.
 */
export function bakeShell(cabin, opts = {}) {
  const geo = cabin.shell.geometry;
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  const C = geo.attributes.color;
  const y0 = cabin.y0;
  const W = cabin.W;
  const wy0 = cabin.wy0;
  const wy1 = cabin.wy1;
  const binLow = cabin.binLow;
  const binTop = cabin.binTop;
  const binIn = cabin.binIn;
  const crown = cabin.cab.ceilingY;
  const lean = opts.lean || 0;
  const drop = opts.crownDrop || 0;
  const wins = cabin.windows || [];
  const shades = cabin.shades || [];
  const wy = cabin.cab.windowY;
  const edgeY = binTop + 0.04;
  const centre = cabin.cab.wide && cabin.cols.aisles.length === 2 ? cabin.centerBin() : null;
  const pitch = cabin.cab.windowPitch;
  const first = wins.length ? wins[0] : 0;
  const day = new Float32Array(P.count * 3);
  /** How open the shade of the window nearest z on side s is (1 up, 0 down); 0 where there is no window. */
  const open = (s, z) => {
    if (!wins.length) return 0;
    const i = Math.round((z - first) / pitch);
    if (i < 0 || i >= wins.length || Math.abs(wins[i] - z) > 0.2) return 0;
    const d = shades[(s < 0 ? 0 : wins.length) + i] || 0;
    return 1 - d;
  };
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i);
    let y = P.getY(i);
    const z = P.getZ(i);
    const ax = Math.abs(x);
    const ny = N.getY(i);
    const nz = Math.abs(N.getZ(i));
    const h = y - y0;
    let f = 1;
    let warm = 0;
    // The day's part (the colour itself is the night's): its factor, and how blue-white it is.
    let fDay = -1;
    let cool = 0;
    if (nz > 0.9 && ax < W + 0.02 && !(ax > W - 0.01 && Math.abs(y - wy) < 0.3)) {
      // An end wall, or a thing on it: darker towards the floor.
      f = 0.8 + 0.2 * smooth(h / 1.4);
    } else if (y > edgeY - 0.005 && ax < binIn + 0.01) {
      // The ceiling: the cove's glow beside each of its edges.
      const dSide = Math.abs(ax - (binIn - 0.02));
      const dMid = centre ? Math.abs(ax - (centre.x + 0.02)) : 9;
      const d = Math.min(dSide, dMid);
      const k = 1 - smooth(d / 0.55);
      f = 0.93 + 0.17 * k;
      warm = 0.05 * k;
      if (drop) y = edgeY + (y - edgeY) * (1 - drop / Math.max(0.05, crown - edgeY));
    } else if (ny < -0.6) {
      // The underside of a bin, the service strip: in its own shade.
      f = 0.78;
    } else if (ax > binIn + 0.03 && y <= binLow + 0.005) {
      // The side wall.
      if (y < wy0 + 0.005) f = 0.72 + 0.28 * smooth(h / Math.max(0.3, wy0 - y0));
      else if (y > wy1 - 0.005) {
        const t = Math.max(0, Math.min(1, (y - wy1) / Math.max(0.05, binLow - wy1)));
        f = 1.0 + 0.1 * t;
        warm = 0.04 * t;
        if (lean && ax > W - 0.12) x -= Math.sign(x) * lean * Math.pow(t, 1.4);
      } else {
        // The window band: daylight round an open shade.
        const o = open(Math.sign(x), z);
        if (o > 0 && Math.abs(y - wy) < 0.25) {
          fDay = 1.0 + 0.1 * o;
          cool = 0.05 * o;
        }
      }
      if (ax > W + 0.02) {
        // Inside a window's reveal: lit by the day outside; at night a recess darker than the wall it is in.
        const o = open(Math.sign(x), z);
        f = 0.92 - 0.24 * o;
        fDay = 0.92 + 0.3 * o;
        cool = 0.06 * o;
      }
    } else if (y >= binLow - 0.005 && y <= edgeY + 0.01) {
      // A bin's face: brighter towards the cove over it.
      const t = Math.max(0, Math.min(1, (y - binLow) / Math.max(0.05, binTop - binLow)));
      f = 0.9 + 0.14 * t;
    }
    const r = C.getX(i);
    const g = C.getY(i);
    const b = C.getZ(i);
    C.setXYZ(i, r * f * (1 + warm), g * f, b * f * (1 - warm));
    if (fDay >= 0) {
      day[i * 3] = r * (fDay * (1 + warm - cool) - f * (1 + warm));
      day[i * 3 + 1] = g * (fDay - f);
      day[i * 3 + 2] = b * (fDay * (1 - warm + cool) - f * (1 - warm));
    }
    if (lean || drop) P.setXYZ(i, x, y, z);
  }
  C.needsUpdate = true;
  geo.setAttribute('dayGlow', new THREE.BufferAttribute(day, 3));
  if (lean || drop) {
    P.needsUpdate = true;
    geo.computeBoundingSphere();
  }
  return geo;
}
