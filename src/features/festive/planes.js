/**
 * The holidays on the aeroplanes (the owner, 2026-12-09: "christmas decor
 * should be on planes aswell"). Fetched by ../festive.js only while the
 * decorations are up; nothing here is in the first load.
 *
 * REALISTIC, NOT CARTOON — what airlines and ground crews really do:
 *   - a festive LIVERY LAYER on every aeroplane and helicopter in the scene
 *     (yours, the traffic, other players): a snowflake on each side of the
 *     fin and a small "Season's Greetings" (or "Happy Holidays") title on the
 *     forward fuselage, above the window line, in the airline's own colour;
 *   - on the aeroplanes PARKED at the stands: a wreath with a red bow on the
 *     nose, and after dark a short string of steady warm lights along the
 *     forward service door's sill.
 * No hats, no faces.
 *
 * ON THE SKIN, NEVER FLOATING: nothing is placed from a table. Every decal is
 * laid on the hull the model actually shows by casting rays at it (the fin is
 * found by looking for it; a decal that would hang over an edge is made
 * smaller or left off), each vertex lifted 12 mm off the hit. A model that
 * changes its skin (a downloaded airframe arriving) is fitted again. NOT ON
 * A PART THAT MOVES: a rudder, a flap or a door is passed over by name, and
 * every part a decal does lie on is watched — the first time one moves under
 * its decal (a rudder nobody named), that part is struck off for the type
 * and the decal is laid again clear of it. A parked
 * aeroplane's wreath and lights are cast against the very geometry it is
 * drawn from (the apron's bake).
 *
 * FLASH-SAFE: paint and steady bulbs. Nothing here changes with time.
 * CHEAP: one small mesh (about a hundred triangles, one shared material) per
 * aeroplane within 400 m of the camera, none beyond; the fitting is done once
 * per type and skin, a ray or two a frame, and kept; the parked aeroplanes'
 * wreaths are one mesh and their lights one Points draw for the whole apron.
 */
import * as THREE from '../../vendor/three.module.js';
import { modelMade } from '../../aircraft/model-adapter.js';
import { schemeFor } from '../../aircraft/liveries.js';
import { liveryOf } from '../../core/plane-paint.js';
import { Merge, GREEN, RED, bulbMaterial, greenMaterial } from '../festive.js';

/** How far off an aeroplane's livery layer is drawn, and how near it must be to be fitted. */
export const SEE_M = 400;
export const FIT_M = 650;
/** A decal's vertices stand this far off the skin (metres). */
export const LIFT = 0.012;
/** Milliseconds of fitting a frame (at least one ray). */
const BUDGET_MS = 1.2;
/** Parts of a model that are not its skin: the rays pass them by. */
const NOT_SKIN = /prop|rotor|blade|disc|haze|glow|shadow|beam|smoke|flame|exhaust|contrail|strobe|holiday/i;
/** Parts that move on their own hinges: no decal lies on one. (What is not named is found out: sweep, `moved`.) */
const MOVES = /rudder|elevator|aileron|flap|slat|spoiler|brake|canopy|door|hatch|ramp|gear|stabil|nozzle|pivot|swing|elevon|taileron/i;
/** Hull that is spoken for: the airline's own name, its registration, its emblem. The greeting goes beside them, not over them. */
const TAKEN = /titl|registration|\breg\b|emblem|logo|decal|roundel|flag/i;
const TITLES = ["Season's Greetings", 'Happy Holidays'];

const P = {
  on: false,
  sim: null,
  group: null,
  /** { model, typeId, ink, n, decor, sig, queued, gone, fit } */
  tracked: [],
  byModel: new WeakMap(),
  /** `${type}|${factory}|${skin}` -> fit */
  cache: new Map(),
  /** the same key -> the parts (by their place in the model) found moving under a decal, and how often it has been learnt */
  avoid: new Map(),
  learnt: new Map(),
  jobs: [],
  mat: null,
  clock: 0,
  count: 0,
  parked: { apron: null, sig: '', root: null, list: [], fits: new WeakMap(), job: null, lights: null, minPx: { value: 1.8 } },
  stats: { fitted: 0, rays: 0, fitMs: 0, worstMs: 0 },
};

/* ------------------------------------------------------------------ */
/* The atlas: a snowflake, and the two titles                          */
/* ------------------------------------------------------------------ */

const ATLAS = { w: 1024, h: 256, flake: [0, 0.25, 0, 1], title: [[0.25, 1, 0.5, 1], [0.25, 1, 0, 0.5]] };

function atlasTexture() {
  const c = document.createElement('canvas');
  c.width = ATLAS.w;
  c.height = ATLAS.h;
  const g = c.getContext('2d');
  // The snowflake: six arms with two pairs of barbs, white with a thin navy edge so it reads on any fin.
  const flake = (ink, width) => {
    g.save();
    g.translate(128, 128);
    g.strokeStyle = ink;
    g.lineWidth = width;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -104);
      for (const [at, len] of [[-46, 30], [-76, 22]]) {
        g.moveTo(0, at);
        g.lineTo(-len, at - len * 0.8);
        g.moveTo(0, at);
        g.lineTo(len, at - len * 0.8);
      }
      g.stroke();
    }
    g.restore();
  };
  flake('rgba(22,40,78,0.9)', 20);
  flake('#ffffff', 11);
  // The titles: white, tinted by each aeroplane's own ink.
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  TITLES.forEach((t, i) => {
    let px = 96;
    g.font = `italic 600 ${px}px Georgia, "Times New Roman", serif`;
    const w = g.measureText(t).width;
    if (w > 730) {
      px = Math.floor((px * 730) / w);
      g.font = `italic 600 ${px}px Georgia, "Times New Roman", serif`;
    }
    g.fillText(t, 256 + 384, 64 + i * 128 + 4);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function material() {
  if (P.mat) return P.mat;
  P.mat = new THREE.MeshStandardMaterial({
    map: atlasTexture(),
    vertexColors: true,
    transparent: true,
    alphaTest: 0.03,
    depthWrite: false,
    roughness: 0.55,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  P.mat.name = 'Holiday livery';
  return P.mat;
}

/* ------------------------------------------------------------------ */
/* Ink: the airline's own colour, where it shows on the hull           */
/* ------------------------------------------------------------------ */

const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function colour(v) {
  if (v == null || v === '') return null;
  try {
    const c = new THREE.Color();
    if (typeof v === 'string' && /^rgba?\(/.test(v)) {
      const m = v.match(/[\d.]+/g);
      return m && m.length >= 3 ? c.setRGB(m[0] / 255, m[1] / 255, m[2] / 255, THREE.SRGBColorSpace) : null;
    }
    c.set(v);
    return c;
  } catch {
    return null;
  }
}

/** The title's colour for a type in a livery (a scheme object, a colour string or nothing): the tail's or the accent, whichever stands out from the hull; else navy or white. */
export function inkFor(type, livery) {
  const L = livery && typeof livery === 'object' ? livery : null;
  const base = colour(L ? L.base : livery) || colour(type && type.livery) || new THREE.Color(0xeef1f5);
  const picks = [L && L.tail != null ? colour(L.tail) : null, colour(L ? L.accent : null) || colour(type && type.accent), new THREE.Color(0x1c2a44), new THREE.Color(0xffffff)];
  let title = picks[3];
  for (const c of picks) {
    if (c && Math.abs(lum(c) - lum(base)) > 0.16) {
      title = c;
      break;
    }
  }
  return { title, flake: new THREE.Color(0xffffff) };
}

/* ------------------------------------------------------------------ */
/* Casting at a model                                                  */
/* ------------------------------------------------------------------ */

const _rc = new THREE.Raycaster();
const _M = new THREE.Matrix4();
const _MI = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _b = new THREE.Box3();

/** The meshes that are the model's skin right now: shown, on the drawn layer, solid. */
export function skinMeshes(model) {
  const out = [];
  const walk = (o, top) => {
    if ((!top && !o.visible) || (o.userData && o.userData.festive) || NOT_SKIN.test(o.name || '')) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.layers.isEnabled(0) && o.geometry && o.geometry.attributes.position) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.visible !== false && !(m.transparent && m.opacity < 0.6) && !m.isMeshBasicMaterial && !m.isShaderMaterial) out.push(o);
    }
    for (const c of o.children) walk(c, false);
  };
  walk(model, true);
  return out;
}

/**
 * The casting frame, to the world and back: the model's own axes in metres
 * (x right, y up, z aft; its scale taken out), carried by the AIRFRAME node
 * E.F — which is the model's root, or the node inside it that the whole hull
 * rides on (the factories lift the airframe on its undercarriage's springs:
 * civil-build.js squash, blender-models.js skidSquash — nine centimetres
 * between standing and flying, and a decal fixed to the root would float by
 * as much). E.T0 is that frame in E.F's own coordinates.
 */
function frame(E) {
  E.model.updateWorldMatrix(true, true);
  _M.multiplyMatrices(E.F.matrixWorld, E.T0);
  _MI.copy(_M).invert();
}

/** Start in the root's frame. */
function rootFrame(E) {
  E.model.updateWorldMatrix(true, true);
  const s = _v.setFromMatrixScale(E.model.matrixWorld).x || 1;
  E.F = E.model;
  E.T0 = new THREE.Matrix4().makeScale(1 / s, 1 / s, 1 / s);
}

/** Move the frame onto node F without moving it in the world (now). */
function rideOn(E, F) {
  frame(E);
  E.T0 = new THREE.Matrix4().copy(F.matrixWorld).invert().multiply(_M);
  E.F = F;
}

/** The deepest node that every one of `objs` is under (or is). */
function commonNode(model, objs) {
  let lca = null;
  for (const o of objs) {
    const up = [];
    for (let n = o; n; n = n.parent) {
      up.push(n);
      if (n === model) break;
    }
    if (up[up.length - 1] !== model) continue;
    if (!lca) lca = up;
    else {
      const i = lca.findIndex((n) => up.includes(n));
      lca = i < 0 ? [model] : lca.slice(i);
    }
  }
  return lca ? lca[0] : model;
}

/** One ray, given and answered in the model's metre frame: { x, y, z, nx, ny, nz } or null. */
function cast(E, ox, oy, oz, dx, dy, dz, far = 400) {
  frame(E);
  _o.set(ox, oy, oz).applyMatrix4(_M);
  _d.set(dx, dy, dz).transformDirection(_M);
  _rc.set(_o, _d);
  _rc.far = far;
  P.stats.rays++;
  const hits = _rc.intersectObjects(E.meshes, false);
  const h = hits[0];
  if (!h || !h.face) return null;
  _n.copy(h.face.normal).transformDirection(h.object.matrixWorld);
  if (_n.dot(_d) > 0) _n.negate();
  _n.transformDirection(_MI);
  _v.copy(h.point).applyMatrix4(_MI);
  return { x: _v.x, y: _v.y, z: _v.z, nx: _n.x, ny: _n.y, nz: _n.z, obj: h.object };
}

/** A part's place in its model: the child indices from the root down (the same in every model built the same way). */
function placeOf(model, o) {
  const at = [];
  for (let n = o; n && n !== model; n = n.parent) {
    if (!n.parent) return null;
    at.push(n.parent.children.indexOf(n));
  }
  return at.reverse().join('/');
}

function partAt(model, place) {
  let n = model;
  if (place === '') return n;
  for (const i of place.split('/')) {
    n = n && n.children[Number(i)];
    if (!n) return null;
  }
  return n;
}

/** A part's matrix in the airframe node's own frame (what changes when it moves on the airframe, and only then). */
function relOf(F, o, out) {
  return out.copy(F.matrixWorld).invert().multiply(o.matrixWorld);
}

function movesByName(model, o) {
  if (TAKEN.test(o.name || '')) return true;
  for (let n = o; n && n !== model; n = n.parent) if (MOVES.test(n.name || '')) return true;
  return false;
}

function boundsOf(E) {
  frame(E);
  const box = new THREE.Box3();
  for (const o of E.meshes) {
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _b.copy(o.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(_MI, o.matrixWorld));
    box.union(_b);
  }
  return box;
}

/**
 * A patch of decal laid on the skin: a grid of rays from the side (`side` +1
 * starboard, -1 port) round (y, z), `w` along the hull and `h` up it. Every
 * ray must land on one continuous outward-facing surface, or there is no patch.
 */
function* fitPatch(E, role, side, y, z, w, h, nu, nv, X0, limX) {
  const pts = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const hit = cast(E, side * X0, y + (j / nv - 0.5) * h, z + (i / nu - 0.5) * w, -side, 0, 0);
      yield;
      if (!hit || hit.nx * side < 0.4 || Math.abs(hit.x) > limX) return null;
      // Not on a part that moves: by its name, or found out before (sweep).
      let a = E.parts.get(hit.obj);
      if (!a) {
        const place = placeOf(E.model, hit.obj);
        a = { place, rel: relOf(E.F, hit.obj, new THREE.Matrix4()).toArray(), no: place == null || movesByName(E.model, hit.obj) || (E.avoid && E.avoid.has(place)) };
        E.parts.set(hit.obj, a);
      }
      if (a.no) return null;
      pts.push(hit);
    }
  }
  const anchors = {};
  for (const p of pts) {
    const a = E.parts.get(p.obj);
    anchors[a.place] = a.rel;
  }
  const c = pts[(nv >> 1) * (nu + 1) + (nu >> 1)];
  // One surface: no step onto another part (a fin's root onto the hull, a hull onto a nacelle).
  for (const p of pts) if (Math.abs(p.x - c.x) > 0.1 + Math.abs(p.y - c.y) * 0.9 + Math.abs(p.z - c.z) * 0.3) return null;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = pts[j * (nu + 1) + i];
      pos.push(p.x + p.nx * LIFT, p.y + p.ny * LIFT, p.z + p.nz * LIFT);
      nor.push(p.nx, p.ny, p.nz);
      // Read from outside: on the starboard side the nose is to the reader's right.
      uv.push(side > 0 ? 1 - i / nu : i / nu, j / nv);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const d = a + nu + 1;
      const e = d + 1;
      // Wound to face out of the hull.
      if (side > 0) idx.push(a, d, b, b, d, e);
      else idx.push(a, b, d, b, e, d);
    }
  }
  return { role, side, pos, nor, uv, idx, at: [c.x, c.y, c.z], w, h, anchors };
}

/** The widest point of the hull's side at station z, looking down from `top`: the hit, or null. */
function* widest(E, top, bottom, z, X0, limX) {
  const span = Math.max(0.3, top - bottom);
  let best = null;
  for (let k = 1; k <= 8; k++) {
    const hit = cast(E, X0, top - (k * span) / 14, z, -1, 0, 0);
    yield;
    if (!hit || hit.nx < 0.25 || Math.abs(hit.x) > limX) {
      if (best) break;
      continue;
    }
    if (!best || hit.x > best.x + 0.01) best = hit;
    else if (hit.x < best.x - 0.05) break;
  }
  return best;
}

/**
 * Fit the livery layer to a model: find the fin and lay a snowflake on each
 * side of it, find the forward fuselage's side and lay the title on each. A
 * generator (a ray, then a breath); returns { patches, box }.
 */
export function* fitModel(E) {
  rootFrame(E);
  let box = boundsOf(E);
  const patches = [];
  if (box.isEmpty()) return { patches, box: null, framePlace: '', T0: E.T0.toArray() };
  /*
   * What the hull rides on: six rays at it (down its back and at its side, at
   * three stations), and the deepest node all the parts they found are under.
   * The root, on most; the sprung airframe on the rest. (A rotor head or a
   * wing found by one ray only raises the answer towards the root: it can
   * never be a part that moves on the hull.)
   */
  {
    const seen = [];
    const L0 = box.max.z - box.min.z;
    const X = Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) + 3;
    for (const at of [0.3, 0.45, 0.6]) {
      const z = box.min.z + L0 * at;
      const top = cast(E, 0, box.max.y + 2, z, 0, -1, 0);
      yield;
      if (!top) continue;
      seen.push(top.obj);
      const side = cast(E, X, top.y - (top.y - box.min.y) * 0.3, z, -1, 0, 0);
      yield;
      if (side) seen.push(side.obj);
    }
    let F = commonNode(E.model, seen);
    // (One mesh for the whole hull: the node it hangs from.)
    if (F.isMesh && F !== E.model && F.parent) F = F.parent;
    if (F !== E.model) {
      rideOn(E, F);
      box = boundsOf(E);
    }
  }
  const L = box.max.z - box.min.z;
  const halfSpan = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  const X0 = halfSpan + 3;
  // Not a wing tip or a winglet: within the inner 42% of the span (all of it, on a hull with no wings: a helicopter).
  const limX = Math.max(0.42 * halfSpan, Math.min(halfSpan, 2.2)) + 0.05;
  let h = cast(E, 0, box.max.y + 2, box.min.z + L * 0.45, 0, -1, 0);
  yield;
  const bodyTop = h ? h.y : box.min.y + (box.max.y - box.min.y) * 0.6;
  const finH = box.max.y - bodyTop;

  /* The fin: from the tail forward, the first run of sideways-facing skin above the hull. */
  let fin = null;
  if (finH > 0.5) {
    const step = (L * 0.42) / 12;
    for (const fy of [0.5, 0.36, 0.66]) {
      const y = bodyTop + fy * finH;
      let run = [];
      for (let k = 0; k <= 12; k++) {
        const hit = cast(E, X0, y, box.max.z - k * step, -1, 0, 0);
        yield;
        if (hit && hit.nx > 0.55 && Math.abs(hit.x) < limX) run.push(hit);
        else if (run.length >= 2) break;
        else run = [];
      }
      if (run.length >= 2) {
        // Forward of the middle: the rudder is the fin's rear third.
        const chord = run[0].z - run[run.length - 1].z + step;
        fin = { y, z: run[run.length - 1].z - step / 2 + chord * 0.42, chord };
        break;
      }
    }
  }
  if (fin) {
    const size = Math.max(0.3, Math.min(fin.chord * 0.5, finH * 0.5, 2.6));
    for (const side of [1, -1]) {
      for (const k of [1, 0.7, 0.5]) {
        const p = yield* fitPatch(E, 'flake', side, fin.y, fin.z, size * k, size * k, 2, 2, X0, limX);
        if (p) {
          patches.push(p);
          break;
        }
      }
    }
  }

  /*
   * The title: forward fuselage, above the window line — or, where that is
   * glass or a door (a light aeroplane, a helicopter, a fighter's canopy), the
   * first plain panel of hull that will take it: [station along the hull, height
   * between its widest point and its top]. Both sides at one station if any has both.
   */
  const lay = function* (role, at, up, size) {
    const z = box.min.z + L * at;
    h = cast(E, 0, box.max.y + 2, z, 0, -1, 0);
    yield;
    const top = h ? h.y : bodyTop;
    const wide = yield* widest(E, top, box.min.y, z, X0, limX);
    const got = [];
    if (!wide) return got;
    const y = wide.y + up * (top - wide.y);
    const w = role === 'title' ? Math.max(0.8, Math.min(L * 0.085, 3.4)) : Math.max(0.3, Math.min((top - wide.y) * 0.9, 0.9)) * size;
    for (const side of [1, -1]) {
      for (const k of [1, 0.75, 0.55]) {
        const p = yield* fitPatch(E, role, side, y, z, w * k, role === 'title' ? (w * k) / 6 : w * k, role === 'title' ? 6 : 2, 2, X0, limX);
        if (p) {
          got.push(p);
          break;
        }
      }
    }
    return got;
  };
  let title = [];
  for (const [at, up] of [[0.22, 0.55], [0.22, 0.1], [0.31, 0.1], [0.4, 0.45], [0.48, 0.1], [0.14, 0.1], [0.58, 0.3]]) {
    const got = yield* lay('title', at, up, 1);
    if (got.length > title.length) title = got;
    if (title.length === 2) break;
  }
  patches.push(...title);
  // Without a fin to carry it, the snowflake goes aft on the hull.
  if (!fin || !patches.some((p) => p.role === 'flake')) {
    for (const [at, up] of [[0.7, 0.2], [0.62, 0.2], [0.8, 0.3]]) {
      const got = yield* lay('flake', at, up, 1);
      if (got.length) {
        patches.push(...got);
        break;
      }
    }
  }
  return { patches, box: { min: box.min.toArray(), max: box.max.toArray() }, framePlace: placeOf(E.model, E.F), T0: E.T0.toArray() };
}

/* ------------------------------------------------------------------ */
/* Every aeroplane in the scene                                        */
/* ------------------------------------------------------------------ */

function sceneOf(o) {
  let p = o;
  while (p.parent) p = p.parent;
  return p.isScene ? p : null;
}
const inScene = (o) => !!sceneOf(o);

function skinSig(model) {
  const ud = model.userData || {};
  const rm = ud.realModel;
  const skin = rm && typeof rm === 'object' ? `${rm.state}${rm.on ? '+' : '-'}` : '';
  // (The traffic's own are re-meshed, their still parts merged: features/traffic/lod.js. The same hull, other parts.)
  return `${ud.fleetBridge ? 'f' : ud.civil ? 'c' : 'o'}${/^traffic:/.test(model.name || '') ? 't' : ''}|${skin}`;
}

const crashed = (sim, model) => {
  const ud = model.userData || {};
  return !!(ud.gameCrash || ud.crashBody || ud.crashRetired || (sim && model === sim.model && sim.aircraft && sim.aircraft.crashed));
};

/** Follow a model from now on (model-adapter calls this for every one it builds). */
export function track(model, type, opts = {}) {
  if (!model || !model.isObject3D || P.byModel.has(model)) return P.byModel.get(model) || null;
  const E = { model, typeId: (type && type.id) || 'unknown', ink: inkFor(type, opts.livery), n: P.count++, decor: null, sig: '', key: '', F: null, T0: null, queued: false, gone: 0, born: performance.now(), fit: null, meshes: null, parts: null, avoid: null, anchors: null };
  P.byModel.set(model, E);
  P.tracked.push(E);
  return E;
}

function undress(E) {
  E.anchors = null;
  if (!E.decor) return;
  E.decor.removeFromParent();
  E.decor.traverse((o) => o.geometry && o.geometry.dispose());
  E.decor = null;
}

/** Wear a fit: one mesh, in a group that undoes the model's own scale (the fit is in metres). */
function dress(E, fit, sig) {
  undress(E);
  E.fit = fit;
  E.sig = sig;
  E.F = partAt(E.model, fit.framePlace || '') || E.model;
  E.T0 = new THREE.Matrix4().fromArray(fit.T0);
  if (!fit.patches.length) return;
  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const idx = [];
  const title = ATLAS.title[E.n % ATLAS.title.length];
  for (const p of fit.patches) {
    const base = pos.length / 3;
    const r = p.role === 'title' ? title : ATLAS.flake;
    const ink = p.role === 'title' ? E.ink.title : E.ink.flake;
    for (let i = 0; i < p.pos.length / 3; i++) {
      pos.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]);
      nor.push(p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]);
      uv.push(r[0] + (r[1] - r[0]) * p.uv[i * 2], r[2] + (r[3] - r[2]) * p.uv[i * 2 + 1]);
      col.push(ink.r, ink.g, ink.b);
    }
    for (const k of p.idx) idx.push(base + k);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material());
  mesh.name = 'Holiday livery';
  mesh.userData.festive = true;
  mesh.renderOrder = 2;
  const g = new THREE.Group();
  g.name = 'Holiday dressing';
  g.userData.festive = true;
  // In the airframe node, at the frame the decals were cast in.
  g.matrixAutoUpdate = false;
  g.matrix.fromArray(fit.T0);
  g.matrixWorldNeedsUpdate = true;
  g.add(mesh);
  // The parts it lies on, in THIS model, and where each was when the decal was laid.
  E.anchors = [];
  for (const p of fit.patches) {
    for (const place of Object.keys(p.anchors || {})) {
      if (E.anchors.some((a) => a.place === place)) continue;
      E.anchors.push({ place, rel: p.anchors[place], obj: partAt(E.model, place) });
    }
  }
  E.F.add(g);
  E.decor = g;
}

/**
 * Has a part gone from under its decal? null (no), 'gone' (the part itself is
 * off the aeroplane or hidden: damage — the decal is hidden with it, nothing
 * is learnt), or the place of a part that has MOVED on the airframe.
 */
function moved(E) {
  if (!E.anchors || !E.anchors.length) return null;
  E.model.updateWorldMatrix(true, true);
  for (const a of E.anchors) {
    if (!a.obj) return a.place;
    for (let n = a.obj; n !== E.model; n = n.parent) if (!n || !n.visible) return 'gone';
    if (!E.F.parent && E.F !== E.model) return 'gone';
    if (!a.obj.layers.isEnabled(0)) return 'gone';
    const e = relOf(E.F, a.obj, _m).elements;
    for (let i = 0; i < 16; i++) if (Math.abs(e[i] - a.rel[i]) > 2e-3) return a.place;
  }
  return null;
}

/** A part moved under a decal: strike it off for the type, and lay every such model's decals again. */
function learn(E, place) {
  const n = (P.learnt.get(E.key) || 0) + 1;
  P.learnt.set(E.key, n);
  // (A model built some other way under the same name would have us chase it for ever: six goes, then leave it.)
  if (n > 6) {
    E.anchors = null;
    return;
  }
  if (!P.avoid.has(E.key)) P.avoid.set(E.key, new Set());
  P.avoid.get(E.key).add(place);
  P.cache.delete(E.key);
  P.stats.learnt = (P.stats.learnt || 0) + 1;
  for (const T of P.tracked) {
    if (T.key !== E.key || (!T.decor && !T.fit)) continue;
    undress(T);
    T.fit = null;
    queue(T);
  }
}

/** A model's fitting, as a job: from the cache when its type and skin have been fitted before. */
function* fitJob(E) {
  const sig = skinSig(E.model);
  const key = `${E.typeId}|${sig}`;
  E.key = key;
  let fit = P.cache.get(key);
  if (!fit) {
    const t0 = performance.now();
    E.meshes = skinMeshes(E.model);
    E.parts = new Map();
    E.avoid = P.avoid.get(key) || null;
    fit = yield* fitModel(E);
    E.meshes = null;
    E.parts = null;
    // The skin changed under the rays (a downloaded airframe arrived): this fit is of neither.
    if (skinSig(E.model) !== sig) return;
    P.cache.set(key, fit);
    P.stats.fitted++;
    P.stats.fitMs += performance.now() - t0;
  }
  if (P.on && !E.dead) dress(E, fit, sig);
}

function runJobs(ms) {
  const t0 = performance.now();
  while (P.jobs.length) {
    const j = P.jobs[0];
    let r;
    try {
      r = j.gen.next();
    } catch (e) {
      console.warn('[festive] a fitting failed', e);
      r = { done: true };
    }
    if (r.done) {
      P.jobs.shift();
      if (j.E) j.E.queued = false;
      if (j.done) j.done();
    }
    const dt = performance.now() - t0;
    if (dt > ms) {
      if (dt > P.stats.worstMs) P.stats.worstMs = dt;
      break;
    }
  }
}

function queue(E) {
  if (E.queued) return;
  E.queued = true;
  P.jobs.push({ gen: fitJob(E), E });
}

function sweep(sim, everyone = false) {
  const cam = sim && sim.camera ? sim.camera.position : null;
  for (let i = P.tracked.length - 1; i >= 0; i--) {
    const E = P.tracked[i];
    const m = E.model;
    const scene = sceneOf(m);
    if (!scene) {
      // Built to be baked, or taken out of the world: let it go after a while.
      if (++E.gone > 40) {
        E.dead = true;
        undress(E);
        P.byModel.delete(m);
        P.tracked.splice(i, 1);
      }
      continue;
    }
    E.gone = 0;
    if (!P.on) continue;
    const e = m.matrixWorld.elements;
    // (In a scene of its own — the hangar's turntable, the paint studio — it is always near.)
    const d = cam && scene === sim.scene ? Math.hypot(cam.x - e[12], cam.y - e[13], cam.z - e[14]) : 0;
    const rm = m.userData && m.userData.realModel;
    const loading = rm && typeof rm === 'object' && rm.state === 'loading' && performance.now() - E.born < 8000;
    if (E.decor || E.fit) {
      if (E.sig !== skinSig(m) && !loading) {
        undress(E);
        E.fit = null;
        queue(E);
      } else if (E.decor) {
        const down = crashed(sim, m);
        E.decor.visible = d < SEE_M && !down;
        if (E.decor.visible || (everyone && !down)) {
          const place = moved(E);
          if (place === 'gone') E.decor.visible = false;
          else if (place != null) learn(E, place);
        }
      }
    } else if (!loading && (everyone || d < FIT_M)) queue(E);
  }
}

/* ------------------------------------------------------------------ */
/* The aeroplanes parked at the stands: a wreath, and the door's lights */
/* ------------------------------------------------------------------ */

/** Cast at a bake's own geometry, in the aeroplane's frame (x right, y up, z aft; metres). */
function bakeCaster(bake) {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const meshes = bake.parts.map((p) => new THREE.Mesh(p.geometry, mat));
  for (const m of meshes) m.updateMatrixWorld(true);
  return (ox, oy, oz, dx, dy, dz, far = 200) => {
    _rc.set(_o.set(ox, oy, oz), _d.set(dx, dy, dz));
    _rc.far = far;
    P.stats.rays++;
    const h = _rc.intersectObjects(meshes, false)[0];
    if (!h || !h.face) return null;
    _n.copy(h.face.normal);
    if (_n.dot(_d) > 0) _n.negate();
    return { x: h.point.x, y: h.point.y, z: h.point.z, nx: _n.x, ny: _n.y, nz: _n.z };
  };
}

/**
 * Where a parked aeroplane's wreath and door lights go, from its bake and its
 * measurements (apron.js infoFromMeasure):
 *   wreath  { y, z, r, tube, tilt }  a ring round the nose's own axis, slid back until it rests on the skin
 *   sill    [[x, y, z], ...]         bulbs on the skin along the forward starboard door's sill
 */
export function* fitParked(bake, info) {
  const ray = bakeCaster(bake);
  const out = { wreath: null, sill: [] };
  const hw = Math.max(0.3, info.hw || 1);
  const z0 = info.noseZ - 4;
  // The nose's point: the height at which the hull reaches furthest forward.
  let apex = null;
  let step = (hw * 0.7) / 3;
  for (let k = -3; k <= 3; k++) {
    const h = ray(0, info.yc + k * step, z0, 0, 0, 1);
    yield;
    if (h && (!apex || h.z < apex.z - 0.005)) apex = h;
  }
  // ...to a few centimetres (a ring a hand off the nose's axis rests on one side and stands a metre off the other).
  for (let pass = 0; apex && pass < 2; pass++) {
    const y0 = apex.y;
    step /= 3;
    for (const k of [-2, -1, 1, 2]) {
      const h = ray(0, y0 + k * step, z0, 0, 0, 1);
      yield;
      if (h && h.z < apex.z - 0.002) apex = h;
    }
  }
  if (apex) {
    let best = null;
    for (const r of [Math.max(0.26, Math.min(hw * 0.28, 0.75)), Math.max(0.2, Math.min(hw * 0.2, 0.5))]) {
      const tube = r * 0.2;
      const hits = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const h = ray(Math.cos(a) * r, apex.y + Math.sin(a) * r, z0, 0, 0, 1);
        yield;
        if (h && h.z < apex.z + Math.max(3, hw * 2.5)) hits.push(h);
      }
      if (hits.length < 8) continue;
      // The ring's plane through the eight touches (it leans with the nose: z = c + b (y - y0)).
      let sy = 0;
      let sz = 0;
      let syy = 0;
      let syz = 0;
      for (const h of hits) {
        const y = h.y - apex.y;
        sy += y;
        sz += h.z;
        syy += y * y;
        syz += y * h.z;
      }
      const n = hits.length;
      let b = (n * syz - sy * sz) / Math.max(1e-6, n * syy - sy * sy);
      b = Math.max(-1.2, Math.min(1.2, b));
      let c = (sz - b * sy) / n;
      // Resting on the skin, not in it: forward until no touch is behind the ring's plane.
      let worst = 0;
      for (const h of hits) worst = Math.max(worst, c + b * (h.y - apex.y) - h.z);
      c -= worst;
      const k = 1 / Math.hypot(1, b);
      // How far the skin stands behind the ring at its worst touch.
      let float = 0;
      for (const h of hits) float = Math.max(float, h.z - (c + b * (h.y - apex.y)));
      const w = { y: apex.y + b * k * tube, z: c - k * tube, r, tube, tilt: Math.atan(b), float, touch: hits.map((h) => [h.x, h.y, h.z]) };
      if (!best || w.float < best.float) best = w;
      if (w.float < r * 0.35) break;
    }
    out.wreath = best;
  }
  // The door's sill, on an airliner: seven bulbs on the skin, starboard (the bridge is on the port door).
  if ((info.halfSpan || 0) * 2 >= 18 && Number.isFinite(info.frontDoorZ) && Number.isFinite(info.sill)) {
    for (let i = 0; i < 7; i++) {
      const z = info.frontDoorZ + (i - 3) * 0.2;
      const h = ray(hw * 3 + 2, info.sill + 0.06, z, -1, 0, 0);
      yield;
      if (h && h.nx > 0.3 && Math.abs(h.x) < hw * 1.5) out.sill.push([h.x + h.nx * 0.05, h.y + h.ny * 0.05, h.z]);
    }
    if (out.sill.length < 5) out.sill = [];
  }
  return out;
}

function parkedSig(apron) {
  if (!apron || !apron.bakes || !apron.parked) return '';
  let s = `${apron.parked.length}`;
  for (const [k, e] of apron.bakes) s += `|${k}:${e.bake && e.bake.parts ? e.bake.parts.length + ':' + (e.bake.parts[0] ? e.bake.parts[0].geometry.uuid : '') : ''}`;
  return s;
}

function clearParked() {
  const K = P.parked;
  if (K.root) {
    K.root.removeFromParent();
    K.root.traverse((o) => o.geometry && o.geometry.dispose());
  }
  K.root = null;
  K.lights = null;
  K.list = [];
  K.job = null;
}

/** A parked aeroplane's frame to the world (apron.js makeTarget and local). */
function standMatrix(tg, O, out) {
  out.makeBasis(_o.set(tg.rx, 0, tg.rz), _d.set(0, 1, 0), _n.set(-tg.fx, 0, -tg.fz));
  out.setPosition(tg.ox - O.x, tg.oy - O.y, tg.oz - O.z);
  return out;
}

function* parkedJob(sim, apron, sig) {
  const K = P.parked;
  const users = apron.parked.slice();
  const fits = [];
  for (const p of users) {
    const e = apron.bakes.get(p.key);
    if (!e || !e.bake || !e.bake.parts || !p.tg) {
      fits.push(null);
      continue;
    }
    let f = K.fits.get(e.bake);
    if (!f) {
      f = yield* fitParked(e.bake, p.tg.info);
      K.fits.set(e.bake, f);
    }
    fits.push(f);
  }
  if (!P.on || sim.apron !== apron || parkedSig(apron) !== sig || !P.group) return;
  clearParked();
  const first = users.find((p) => p.tg);
  if (!first) return;
  const O = { x: first.tg.ox, y: first.tg.oy, z: first.tg.oz };
  const root = new THREE.Group();
  root.name = 'Holiday parked dressing';
  root.userData.festive = true;
  root.position.set(O.x, O.y, O.z);
  const G = new Merge();
  const bulbs = { pos: [], col: [] };
  const warm = new THREE.Color(0xffe2b0);
  const S = new THREE.Matrix4();
  const Lm = new THREE.Matrix4();
  users.forEach((p, i) => {
    const f = fits[i];
    if (!f) return;
    standMatrix(p.tg, O, S);
    const rec = { key: p.key, typeId: p.tg.info.typeId, wreath: null, sill: 0, at: [p.tg.ox, p.tg.oy, p.tg.oz] };
    if (f.wreath) {
      const w = f.wreath;
      // The ring's own frame: on the nose's axis, leaning with it.
      Lm.makeRotationX(w.tilt).setPosition(0, w.y, w.z);
      const M = new THREE.Matrix4().multiplyMatrices(S, Lm);
      G.addM(new THREE.TorusGeometry(w.r, w.tube, 6, 16), M, GREEN);
      // The bow at the bottom: two loops and a knot, proud of the ring.
      for (const s of [-1, 1]) {
        G.addM(new THREE.ConeGeometry(w.r * 0.22, w.r * 0.5, 5), new THREE.Matrix4().multiplyMatrices(M, _m.makeRotationZ((s * Math.PI) / 2).setPosition(s * w.r * 0.27, -w.r, -w.tube * 0.9)), RED);
      }
      G.addM(new THREE.BoxGeometry(w.r * 0.2, w.r * 0.2, w.r * 0.2), new THREE.Matrix4().multiplyMatrices(M, _m.makeTranslation(0, -w.r, -w.tube * 0.9)), RED);
      rec.wreath = { ...w, world: new THREE.Vector3(0, 0, 0).applyMatrix4(M).add(root.position).toArray() };
    }
    for (const s of f.sill) {
      _v.set(s[0], s[1], s[2]).applyMatrix4(S);
      bulbs.pos.push(_v.x, _v.y, _v.z);
      bulbs.col.push(warm.r, warm.g, warm.b);
      rec.sill++;
    }
    K.list.push(rec);
  });
  const mesh = G.mesh(K.green || (K.green = greenMaterial()));
  if (mesh) {
    mesh.name = 'Holiday wreaths';
    mesh.castShadow = true;
    root.add(mesh);
  }
  if (bulbs.pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(bulbs.col, 3));
    geo.setAttribute('bs', new THREE.Float32BufferAttribute(new Float32Array(bulbs.pos.length / 3).fill(1), 1));
    geo.computeBoundingSphere();
    const pts = new THREE.Points(geo, K.bulbMat || (K.bulbMat = bulbMaterial(0.16, K.minPx)));
    pts.name = 'Holiday door lights';
    pts.visible = false;
    root.add(pts);
    K.lights = pts;
  }
  P.group.add(root);
  K.root = root;
}

function watchParked(sim) {
  const K = P.parked;
  const apron = sim && sim.apron;
  if (!P.on || !P.group || !apron || !apron.parked || !apron.parked.length) {
    if (K.root && (!P.on || !apron || !apron.parked || !apron.parked.length)) clearParked();
    K.sig = '';
    return;
  }
  const sig = parkedSig(apron);
  if (sig === K.sig && K.apron === apron) return;
  K.sig = sig;
  K.apron = apron;
  P.jobs.push({ gen: parkedJob(sim, apron, sig) });
}

/* ------------------------------------------------------------------ */
/* The door                                                            */
/* ------------------------------------------------------------------ */

function night(sim) {
  const w = sim && sim.weather;
  return !!(w && (w.isNight || w.time === 'dusk'));
}

/** Up or down. Down takes every decal, wreath and bulb out of the scene and frees it. */
export function setOn(sim, on, group = null) {
  P.sim = sim || P.sim;
  if (group) P.group = group;
  if (!!on === P.on) return;
  P.on = !!on;
  if (P.on) {
    modelMade.fn = track;
    // The aeroplane built before this file arrived: the player's own.
    if (sim && sim.model && sim.aircraftType) {
      let livery = null;
      try {
        livery = sim.flightPaint ? schemeFor(sim.aircraftType, sim.flightPaint) : schemeFor(sim.aircraftType, liveryOf(sim.settings, sim.aircraftType.id));
      } catch {
        livery = null;
      }
      track(sim.model, sim.aircraftType, { livery });
    }
    P.clock = 1;
  } else {
    for (const E of P.tracked) {
      undress(E);
      E.fit = null;
      E.sig = '';
    }
    P.jobs = [];
    for (const E of P.tracked) E.queued = false;
    clearParked();
    P.parked.sig = '';
  }
}

/** A new world: the parked aeroplanes' dressing goes in its group (disposed with it). */
export function worldBuilt(sim, group) {
  P.sim = sim || P.sim;
  P.parked.root = null;
  P.parked.lights = null;
  P.parked.list = [];
  P.parked.sig = '';
  P.parked.job = null;
  P.parked.green = null;
  P.parked.bulbMat = null;
  P.group = group || null;
}

export function update(sim, dt) {
  P.sim = sim;
  if (P.on && P.jobs.length) runJobs(BUDGET_MS);
  P.clock += dt || 0;
  if (P.clock < 0.35) return;
  P.clock = 0;
  // (Down, the sweep only lets go of the models that have left the scene.)
  sweep(sim);
  if (!P.on) return;
  watchParked(sim);
  if (P.parked.lights) P.parked.lights.visible = night(sim);
}

/** For the tests and the console. */
export function debug() {
  return {
    on: P.on,
    stats: { ...P.stats, cached: P.cache.size, jobs: P.jobs.length },
    avoided: [...P.avoid.entries()].map(([k, v]) => `${k}: ${[...v].join(' ')}`),
    tracked: P.tracked.map((E) => ({ typeId: E.typeId, inScene: inScene(E.model), dressed: !!E.decor, shown: !!(E.decor && E.decor.visible), sig: E.sig, patches: E.fit ? E.fit.patches.map((p) => ({ role: p.role, side: p.side, at: p.at, w: p.w, h: p.h })) : [], box: E.fit ? E.fit.box : null, model: E.model, entry: E })),
    parked: P.parked.list.slice(),
    parkedRoot: P.parked.root,
    doorLights: P.parked.lights,
  };
}

/** For the tests: what a dressed model's decals lie on, and whether any of it has gone or moved. */
export function lieOn(model) {
  const E = P.byModel.get(model);
  if (!E) return null;
  return {
    key: E.key,
    shown: !!(E.decor && E.decor.visible),
    frame: E.fit ? E.fit.framePlace : null,
    frameName: E.F ? E.F.name || E.F.type : null,
    moved: E.decor ? moved(E) : null,
    parts: (E.anchors || []).map((a) => `${a.place}:${a.obj ? a.obj.name || a.obj.type : 'missing'}${a.obj && !a.obj.visible ? '(hidden)' : ''}`),
  };
}

/** Fit everything now, however far (the tests do not wait a ray a frame). */
export function flush(sim) {
  sweep(sim || P.sim, true);
  watchParked(sim || P.sim);
  let n = 0;
  while (P.jobs.length && n++ < 200000) runJobs(50);
  sweep(sim || P.sim, true);
  if (P.parked.lights) P.parked.lights.visible = night(sim || P.sim);
  return P.jobs.length;
}

/**
 * How well a dressed model's decals sit on its skin: for every decal vertex, a
 * ray back down its normal from 0.3 m out. -> { n, misses, maxGap } where gap
 * is how far the vertex is from the surface under it, less the LIFT (metres).
 */
export function skinGap(model) {
  const E = P.byModel.get(model);
  if (!E || !E.decor || !E.fit) return null;
  E.meshes = skinMeshes(model);
  let n = 0;
  let misses = 0;
  let maxGap = 0;
  let worst = '';
  // From 5 cm out (nearer than anything that merely stands over the hull there: a wing's underside, a strut).
  const OUT = 0.05;
  for (const p of E.fit.patches) {
    for (let i = 0; i < p.pos.length / 3; i++) {
      const h = cast(E, p.pos[i * 3] + p.nor[i * 3] * OUT, p.pos[i * 3 + 1] + p.nor[i * 3 + 1] * OUT, p.pos[i * 3 + 2] + p.nor[i * 3 + 2] * OUT, -p.nor[i * 3], -p.nor[i * 3 + 1], -p.nor[i * 3 + 2], 1.5);
      n++;
      if (!h) {
        misses++;
        continue;
      }
      const gap = Math.abs(Math.hypot(h.x - p.pos[i * 3], h.y - p.pos[i * 3 + 1], h.z - p.pos[i * 3 + 2]) - LIFT);
      if (gap > maxGap) {
        maxGap = gap;
        worst = `${p.role}${p.side > 0 ? 'R' : 'L'} on ${h.obj.name || h.obj.type}`;
      }
    }
  }
  E.meshes = null;
  return { n, misses, maxGap, worst };
}
