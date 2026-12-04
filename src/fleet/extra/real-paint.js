/**
 * Fitting the paint to a downloaded airframe (aircraft/real-models.js). The
 * files carry no coordinates and no images, so all of a model's paint is
 * mapped here, once per type, from where each vertex is:
 *
 *   fuselage  u along the body exactly as the procedural skin, v round it by
 *             the same (z, y) -> v, the left side's half of the canvas or the
 *             right's.
 *   scraps    plain wing grey in the shape of lightning bolts on a dark belly,
 *             and half a nacelle: see sortScraps.
 *   fin       its own outline read off its vertices, each vertex placed at the
 *             same chord and height on the fin the canvas was drawn for, so
 *             the mark lands inside whatever shape this fin is.
 *   cowls     v from the lip back, u from the crown round to the belly
 *             (mirrored, so there is no seam to see).
 *   wing      u root to tip with the winglet unrolled after it, v along the chord.
 *
 * Only ever reached through userData.realPaint, so none of it weighs on the
 * first load.
 */
import * as THREE from '../../vendor/three.module.js';
import { finBox, finCentre, finUV } from './livery-art.js';
import { WINGLET_U } from './airliner-kit.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

/** The v of a skin point, on the hump's own band where there is a hump. */
function skinV(P, z, y) {
  const hump = P.hump && P.vHump && P.hull ? P.hump : null;
  const onHump = hump && z > hump.zMin && z < hump.zMax && y > P.hull.topAt(z) - 0.15;
  const v = onHump ? P.vHump(z, y) : P.vAt(z, y);
  return Number.isFinite(v) ? clamp(v, 0, 1) : y > 0 ? 1 : 0;
}

/**
 * The two sides share one canvas, the left's belly row against the right's roof row. A real hull
 * that hangs below the game's own (the 777's, 787's and A350's aft belly) has whole triangles at
 * v = 0, on that seam, and the filter mixed the other side's white roof into a navy belly: a pale
 * stepped wedge under the tail. Kept a few texels inside its own half, where the paint is one colour.
 */
const SEAM = 0.015;
function skinUV(P, uv, i, z, y, left) {
  const a = P.along(z);
  const v = clamp(skinV(P, z, y), SEAM, 1 - SEAM);
  uv[i * 2] = Number.isFinite(a) ? clamp(a, 0, 1) : 0;
  uv[i * 2 + 1] = left ? 0.5 + 0.5 * v : 0.5 * v;
}

/** The skin's (u, v) at a point (aircraft/real-gear.js paints the patch over a cut-away chin with it). */
export function skinUVAt(P, z, y, left) {
  const uv = new Float32Array(2);
  skinUV(P, uv, 0, z, y, left);
  return uv;
}

/** Some of a mesh's triangles as a mesh of their own, on the same vertices. */
function partOf(mesh, list, name, uv) {
  const g = mesh.geometry;
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', g.attributes.position);
  if (g.attributes.normal) b.setAttribute('normal', g.attributes.normal);
  if (uv) b.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Detail maps' UVs too, and where their maps are kept (aircraft/real-packed.js).
  for (const k of ['uv1', 'uv2']) if (g.attributes[k]) b.setAttribute(k, g.attributes[k]);
  Object.defineProperty(b, 'detailFrom', { value: g.detailFrom || g });
  b.setIndex(list);
  const m = new THREE.Mesh(b, mesh.material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * New corners on a mesh's own vertices (sortScraps' cut triangles): a corner is [x, y, z, ...every
 * attribute's values], interpolated by cutTo; commit() appends them to the geometry's attributes.
 */
class Cutter {
  constructor(g) {
    this.g = g;
    this.keys = ['position', ...Object.keys(g.attributes).filter((k) => k !== 'position')];
    this.n0 = g.attributes.position.count;
    this.added = [];
  }
  corner(i) {
    const out = [];
    for (const k of this.keys) {
      const a = this.g.attributes[k];
      for (let c = 0; c < a.itemSize; c++) out.push(a.getComponent(i, c));
    }
    return out; // position first: [x, y, z, ...]
  }
  fan(poly, list) {
    if (poly.length < 3) return;
    const ids = poly.map((c) => this.n0 + this.added.push(c) - 1);
    for (let i = 1; i + 1 < ids.length; i++) list.push(ids[0], ids[i], ids[i + 1]);
  }
  commit() {
    if (!this.added.length) return;
    const n = this.n0 + this.added.length;
    let off = 0;
    for (const k of this.keys) {
      const a = this.g.attributes[k];
      const s = a.itemSize;
      const arr = new Float32Array(n * s);
      for (let i = 0; i < this.n0; i++) for (let c = 0; c < s; c++) arr[i * s + c] = a.getComponent(i, c);
      this.added.forEach((q, j) => {
        for (let c = 0; c < s; c++) arr[(this.n0 + j) * s + c] = q[off + c];
      });
      if (k === 'normal') for (let j = this.n0; j < n; j++) {
        const l = Math.hypot(arr[j * 3], arr[j * 3 + 1], arr[j * 3 + 2]) || 1;
        for (let c = 0; c < 3; c++) arr[j * 3 + c] /= l;
      }
      this.g.setAttribute(k, new THREE.BufferAttribute(arr, s));
      off += s;
    }
  }
}

/**
 * The fuselage's side by station, as far out as the body's own paint reaches under a real skin (a
 * table: the big jets have 25,000 triangles here; read between its stations, or a cut line along it
 * steps at every one). Aft of the wing the stubs a tailplane sits on are the body too.
 */
function bodySide(P) {
  const hull = P.hull;
  const W = hull.section((hull.zMin + hull.zMax) / 2).w;
  const aft = P.wing ? P.wing.rootZ + P.wing.rootChord + (P.wing.sweep || 0) * 0.3 : Infinity;
  const sideAt = Array.from({ length: 64 }, (_, i) => {
    const z = hull.zMin + ((hull.zMax - hull.zMin) * i) / 63;
    return Math.max(1.3 * hull.section(z).w, (z > aft ? 1.25 : 0.75) * W) + 0.2;
  });
  return (z) => {
    const f = clamp(((z - hull.zMin) / (hull.zMax - hull.zMin)) * 63, 0, 63);
    const i = Math.min(62, Math.floor(f));
    return mix(sideAt[i], sideAt[i + 1], f - i);
  };
}

/**
 * ...and the other way: the source's skin role reaching out under the wing root past the body's
 * line (the 737's navy teeth on a grey wing; its wing-root fillets, at the cheatline's height, wore
 * the cheatline: dark wedges beside the engines). Below the waist (a little over it, for what lies
 * wholly outboard). Outboard is wing, cut where a triangle crosses. Returns the wing's share, or null.
 */
function skinOffWing(mesh, P) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  const idx = g.index;
  const hull = P.hull;
  if (!idx || !hull || !P.wing) return null;
  const sideOf = bodySide(P);
  const keep = [];
  const wing = [];
  const cut = new Cutter(g);
  for (let t = 0; t < idx.count; t += 3) {
    const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const z = (p.getZ(v[0]) + p.getZ(v[1]) + p.getZ(v[2])) / 3;
    const y = (p.getY(v[0]) + p.getY(v[1]) + p.getY(v[2])) / 3;
    const sec = hull.section(clamp(z, hull.zMin, hull.zMax));
    const side = sideOf(z);
    const out = v.filter((i) => Math.abs(p.getX(i)) >= side).length;
    if (!out || z < hull.zMin || z > hull.zMax || y > sec.yc + (out === 3 ? 0.3 * sec.ht : 0)) keep.push(...v);
    else if (out === 3) wing.push(...v);
    else {
      const poly = v.map((i) => cut.corner(i));
      cut.fan(cutTo(cutTo(poly, 0, side, -1), 0, -side, 1), keep);
      cut.fan(cutTo(poly, 0, side, 1), wing);
      cut.fan(cutTo(poly, 0, -side, -1), wing);
    }
  }
  if (!wing.length) return null;
  cut.commit();
  g.setIndex(keep);
  return partOf(mesh, wing, 'wing', null);
}

/**
 * The source's "wing" role is what was left over when the rest was sorted:
 * with the wings and tailplanes come scraps of the belly fairing and the tail
 * cone, and half a nacelle on the big jets. Sort them again by where they lie:
 * inboard of the fuselage's side at every corner is fuselage (a wing's or a
 * tailplane's triangles reach out past it), round an engine's axis is cowl.
 */
function sortScraps(mesh, P) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  const idx = g.index;
  const hull = P.hull;
  if (!idx || !hull) return { skin: [], cowl: [] };
  const keep = [];
  const sides = [[], []];
  const cowl = [];
  const eng = jets(P);
  const sideOf = bodySide(P);
  const cut = new Cutter(g);
  for (let t = 0; t < idx.count; t += 3) {
    const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const z = (p.getZ(v[0]) + p.getZ(v[1]) + p.getZ(v[2])) / 3;
    const x = p.getX(v[0]) + p.getX(v[1]) + p.getX(v[2]);
    const side = sideOf(z);
    const inZ = z > hull.zMin - 1 && z < hull.zMax + 3;
    const inboard = v.filter((i) => Math.abs(p.getX(i)) < side).length;
    if (inZ && inboard === 3) sides[x < 0 ? 0 : 1].push(...v);
    else if (eng.some((e) => v.every((i) => Math.hypot(p.getX(i) - e.x, p.getY(i) - e.y) < e.radius * 1.8 && Math.abs(p.getZ(i) - e.z) < e.length * 1.1))) cowl.push(...v);
    else if (inZ && inboard && (p.getY(v[0]) + p.getY(v[1]) + p.getY(v[2])) / 3 < hull.section(clamp(z, hull.zMin, hull.zMax)).yc) {
      /*
       * A big belly-fairing triangle that reaches from under the body out onto the wing: it went to
       * the wing whole, and a row of them was a saw-tooth of wing paint across the belly (737, 747,
       * Air Force One, A320 from below). Cut at the body's line: inboard is belly, outboard wing.
       */
      const poly = v.map((i) => cut.corner(i));
      for (const s of [-1, 1]) cut.fan(cutTo(cutTo(poly, 0, 0, s), 0, side * s, -s), sides[s < 0 ? 0 : 1]);
      cut.fan(cutTo(poly, 0, side, 1), keep);
      cut.fan(cutTo(poly, 0, -side, -1), keep);
    } else keep.push(...v);
  }
  cut.commit();
  const part = (list, name, uv) => partOf(mesh, list, name, uv);
  const out = { skin: [], cowl: [] };
  const q = g.attributes.position; // (with the cut's new corners)
  sides.forEach((list, s) => {
    if (!list.length) return;
    const uv = new Float32Array(q.count * 2);
    for (const i of new Set(list)) skinUV(P, uv, i, q.getZ(i), q.getY(i), s === 0); // only what these triangles use
    const m = part(list, s === 0 ? 'skin_l' : 'skin_r', uv);
    outwardNormals(m.geometry, list, hull);
    out.skin.push(m);
  });
  if (cowl.length) out.cowl.push(part(cowl, 'cowl', null));
  if (out.skin.length || out.cowl.length) g.setIndex(keep);
  return out;
}

/**
 * The belly-fairing scraps keep the WING mesh's normals, and some of those face into the body: lit from inside,
 * they were dark wedges across a fairing that should read as one smooth shape (the 737 from below). Their own
 * copy of the normals, every one turned to face out from the body's axis.
 */
function outwardNormals(g, list, hull) {
  const n = g.attributes.normal;
  const p = g.attributes.position;
  if (!n || !p) return 0;
  const own = new THREE.BufferAttribute(new Float32Array(n.array.length), 3);
  own.array.set(n.array);
  let flipped = 0;
  for (const i of new Set(list)) {
    const z = clamp(p.getZ(i), hull.zMin, hull.zMax);
    const ox = p.getX(i);
    const oy = p.getY(i) - hull.section(z).yc;
    if (own.getX(i) * ox + own.getY(i) * oy < 0) {
      own.setXYZ(i, -own.getX(i), -own.getY(i), -own.getZ(i));
      flipped++;
    }
  }
  g.setAttribute('normal', own);
  return flipped;
}

const jets = (P) => (P.engines || []).filter((e) => e.kind === 'jet');

/**
 * A real fin as you see it, from its own triangles: the side-on area sampled
 * so each triangle weighs its size, stopped at the top of the body. Returns its
 * centre, [z, y], and the room there: how far the nearest edge is, in metres.
 */
function finSeen(meshes, P) {
  const hull = P.hull;
  const crown = hull ? (z) => hull.topAt(clamp(z, hull.zMin, hull.zMax)) : () => -Infinity;
  const N = 12;
  const dots = [];
  let [W, zs, ys] = [0, 0, 0];
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    const at = (t) => (idx ? idx.getX(t) : t);
    for (let t = 0; t + 2 < n; t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const [ax, ay, az] = [pos.getX(a), pos.getY(a), pos.getZ(a)];
      // One face of the fin: the far one is the same area over again.
      if (ax + pos.getX(b) + pos.getX(c) > 0) continue;
      const [ey, ez, fy, fz] = [pos.getY(b) - ay, pos.getZ(b) - az, pos.getY(c) - ay, pos.getZ(c) - az];
      const area = Math.abs(ey * fz - ez * fy) / 2; // as seen from the side
      if (!(area > 1e-5)) continue;
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N - i; j++) {
          const [p, q] = [(i + 0.33) / N, (j + 0.33) / N];
          const [y, z] = [ay + ey * p + fy * q, az + ez * p + fz * q];
          if (y < crown(z) + 0.25) continue;
          W += area;
          zs += z * area;
          ys += y * area;
          dots.push(z, y);
        }
      }
    }
  }
  if (!(W > 0)) return null;
  const [z, y] = [zs / W, ys / W];
  let [z0, z1, y0, y1, H] = [z, z, y, y, 0];
  for (let i = 0; i < dots.length; i += 2) H = Math.max(H, Math.abs(dots[i + 1] - y));
  const near = 0.08 * H;
  for (let i = 0; i < dots.length; i += 2) {
    const [q, r] = [dots[i], dots[i + 1]];
    if (Math.abs(r - y) < near) {
      z0 = Math.min(z0, q);
      z1 = Math.max(z1, q);
    }
    if (Math.abs(q - z) < near) {
      y0 = Math.min(y0, r);
      y1 = Math.max(y1, r);
    }
  }
  // (0.8: along the chord the edge is swept, and nearer than it looks)
  return { z, y, room: Math.max(0.2, Math.min(0.8 * Math.min(z - z0, z1 - z), y - y0, y1 - y)) };
}

/**
 * A real fin's coordinates on the canvas drawn for the procedural fin: the
 * middle of the fin you can see goes on the canvas's own middle, where the mark
 * is, at one scale both ways. So the mark lands dead centre on whatever shape
 * this fin is, as big as this fin allows, and is never stretched.
 */
function finUVs(meshes, P) {
  const to = P.finProfile || null;
  const box = to ? finBox(to) : null;
  const aim = to ? finCentre(to) : null;
  const seen = to ? finSeen(meshes, P) : null;
  const k = seen ? aim.r / seen.room : 1;
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count && seen; i++) {
      const [u, v] = finUV(to, box, aim.z + (pos.getZ(i) - seen.z) * k, aim.y + (pos.getY(i) - seen.y) * k);
      // Left unclamped, for the sampler to clamp: a fin is a few long triangles, and pinning one corner
      // to the canvas's edge would shear the mark across the whole of it. (A fillet running on ahead of
      // the canvas takes its edge, the tail colour.)
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
    o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return !!seen;
}

/**
 * A 737's "cowl" has the wing's leading edge and its root in it, and they wore
 * the engine's colour out to the tip. Nowhere near an engine it is wing.
 */
function wingOffCowl(mesh, P) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  const idx = g.index;
  const eng = jets(P);
  if (!idx || !eng.length || !P.wing) return null;
  const near = (i) => eng.some((e) => Math.hypot(p.getX(i) - e.x, p.getY(i) - e.y) < e.radius * 1.8);
  const keep = [];
  const wing = [];
  for (let t = 0; t < idx.count; t += 3) {
    const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    (v.every(near) ? keep : wing).push(...v);
  }
  if (!wing.length) return null;
  g.setIndex(keep);
  return partOf(mesh, wing, 'wing', null);
}

function cowlUVs(meshes, P) {
  const eng = jets(P);
  if (!eng.length) return false;
  const reach = (x, y, e) => Math.hypot(x - e.x, y - e.y) < e.radius * 1.8;
  // Each engine's length from all its pieces, or the scraps would be measured on their own.
  const zs = eng.map(() => [Infinity, -Infinity]);
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t++) {
      const i = idx ? idx.getX(t) : t;
      eng.forEach((e, k) => {
        if (!reach(pos.getX(i), pos.getY(i), e)) return;
        zs[k][0] = Math.min(zs[k][0], pos.getZ(i));
        zs[k][1] = Math.max(zs[k][1], pos.getZ(i));
      });
    }
  }
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const [x, y] = [pos.getX(i), pos.getY(i)];
      const k = eng.findIndex((e) => reach(x, y, e));
      if (k < 0) {
        uv[i * 2] = 0.5; // whatever else the role caught: plain cowl paint
        uv[i * 2 + 1] = 0.45;
        continue;
      }
      const e = eng[k];
      uv[i * 2] = Math.acos(clamp((y - e.y) / Math.max(0.01, Math.hypot(x - e.x, y - e.y)), -1, 1)) / Math.PI;
      uv[i * 2 + 1] = clamp((pos.getZ(i) - zs[k][0]) / Math.max(0.1, zs[k][1] - zs[k][0]), 0, 1);
    }
    o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return true;
}

function wingUVs(meshes, P) {
  const w = P.wing;
  if (!w) return false;
  const tipRise = Math.max(0.5, 0.07 * w.span);
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const nor = o.geometry.attributes.normal;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      const y = pos.getY(i);
      const t = clamp((x - w.rootX) / w.span, 0, 1);
      const le = w.rootZ + (w.sweep || 0) * t;
      const ch = mix(w.rootChord, w.tipChord, t);
      const c = (pos.getZ(i) - le) / ch;
      // A winglet stands up from the line of the wing. (A raked tip lies a little above it: P.raked.)
      const up = !nor || nor.getY(i) >= 0;
      const rise = t > 0.86 && !P.raked ? y - (w.rootY + (w.dihedral || 0) * t) - 0.03 * w.span : 0;
      if (rise <= 0 && (c < -0.2 || c > 1.25)) {
        uv[i * 2] = 0.45; // a tailplane, a fairing: plain wing paint
        uv[i * 2 + 1] = 0.25;
      } else {
        uv[i * 2] = rise > 0 ? WINGLET_U + (1 - WINGLET_U) * clamp(0.1 + rise / tipRise, 0, 1) : t * WINGLET_U * 0.998;
        const row = rise > 0 ? 0.25 : 0.5 * clamp(c, 0, 1);
        uv[i * 2 + 1] = up ? 1 - row : row;
      }
    }
    o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return true;
}

/**
 * Holes in a download's skin (a spec's `holes`: boxes z0, z1, y0, y1): the Q400's cabin windows are
 * cut right through it, and through each the far wall's white inside showed -- with the painted
 * window row (not where the cut-outs are) the windows read as broken fragments. A liner 2 cm under
 * the real skin, as wide as the skin is there (read off its own vertices), in the same paint: the
 * holes vanish and the painted windows are whole. (A patch of the game's own hull 20 cm in, painted
 * by angle, sat out of step with the paint round it and shifted against it as you moved.)
 */
const LINER = { dz: 0.3, dy: 0.08, inset: 0.02 };
function patchHoles(root, P, skins) {
  if (!P.holes || !P.holes.length) return;
  for (const [z0, z1, y0, y1] of P.holes) {
    const nz = Math.max(1, Math.ceil((z1 - z0) / LINER.dz));
    const ny = Math.max(1, Math.ceil((y1 - y0) / LINER.dy));
    for (const side of [1, -1]) {
      const left = side < 0;
      // The skin's half-width at each grid point: where a line out from the axis meets its triangles
      // (the outermost; seen side-on, in (z, y)). In a hole: the nearest station's at that height.
      const wide = new Float32Array((nz + 1) * (ny + 1)).fill(-1);
      const [sz, sy] = [(z1 - z0) / nz, (y1 - y0) / ny];
      for (const [o] of skins) {
        const q = o.geometry.attributes.position;
        const idx = o.geometry.index;
        const n = idx ? idx.count : q.count;
        for (let t = 0; t + 2 < n; t += 3) {
          const [i, j, k] = idx ? [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] : [t, t + 1, t + 2];
          const [xa, xb, xc] = [q.getX(i) * side, q.getX(j) * side, q.getX(k) * side];
          if (xa <= 0 && xb <= 0 && xc <= 0) continue;
          const [za, zb, zc, ya, yb, yc] = [q.getZ(i), q.getZ(j), q.getZ(k), q.getY(i), q.getY(j), q.getY(k)];
          const d = (zb - za) * (yc - ya) - (zc - za) * (yb - ya);
          if (Math.abs(d) < 1e-9) continue;
          const [a0, a1] = [Math.max(0, Math.ceil((Math.min(za, zb, zc) - z0) / sz)), Math.min(nz, Math.floor((Math.max(za, zb, zc) - z0) / sz))];
          const [b0, b1] = [Math.max(0, Math.ceil((Math.min(ya, yb, yc) - y0) / sy)), Math.min(ny, Math.floor((Math.max(ya, yb, yc) - y0) / sy))];
          for (let ga = a0; ga <= a1; ga++) {
            for (let gb = b0; gb <= b1; gb++) {
              const [pz, py] = [z0 + ga * sz, y0 + gb * sy];
              const u = ((pz - za) * (yc - ya) - (zc - za) * (py - ya)) / d;
              const v = ((zb - za) * (py - ya) - (pz - za) * (yb - ya)) / d;
              if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
              const x = xa + (xb - xa) * u + (xc - xa) * v;
              const g = ga * (ny + 1) + gb;
              if (x > wide[g]) wide[g] = x;
            }
          }
        }
      }
      for (let gb = 0; gb <= ny; gb++) {
        for (let ga = 0; ga <= nz; ga++) {
          if (wide[ga * (ny + 1) + gb] > 0) continue;
          for (let r = 1; r <= nz; r++) {
            const near = [ga - r, ga + r].filter((c) => c >= 0 && c <= nz).map((c) => wide[c * (ny + 1) + gb]).filter((x) => x > 0);
            if (near.length) {
              wide[ga * (ny + 1) + gb] = -2 - Math.min(...near) + 0.01 * r; // (marked: a hole's, read below; the hull may taper)
              break;
            }
          }
        }
      }
      for (let g = 0; g < wide.length; g++) if (wide[g] < -1.5) wide[g] = -2 - wide[g];
      // A point no vertex came near: the procedural hull there, for want of better.
      const pos = [];
      const uvs = [];
      const uv2 = new Float32Array(2);
      for (let a = 0; a <= nz; a++) {
        const z = z0 + ((z1 - z0) * a) / nz;
        for (let b = 0; b <= ny; b++) {
          const y = y0 + ((y1 - y0) * b) / ny;
          let x = wide[a * (ny + 1) + b];
          if (!(x > 0)) x = Math.abs(P.hull.point(clamp(z, P.hull.zMin, P.hull.zMax), side * P.hull.angleAt(clamp(z, P.hull.zMin, P.hull.zMax), y)).x);
          pos.push(side * Math.max(0, x - LINER.inset), y, z);
          skinUV(P, uv2, 0, z, y, left);
          uvs.push(uv2[0], uv2[1]);
        }
      }
      const index = [];
      for (let a = 0; a < nz; a++) {
        for (let b = 0; b < ny; b++) {
          const [p00, p01, p10, p11] = [a * (ny + 1) + b, a * (ny + 1) + b + 1, (a + 1) * (ny + 1) + b, (a + 1) * (ny + 1) + b + 1];
          // Facing out: +z then +y is a right-handed turn about -x on the right side, +x on the left.
          if (side > 0) index.push(p00, p01, p10, p10, p01, p11);
          else index.push(p00, p10, p01, p10, p11, p01);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(index);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g);
      m.name = left ? 'skin_l' : 'skin_r';
      m.userData.liner = true;
      root.add(m);
    }
  }
}

/** Every coordinate a model's paint needs, once per type. `root` is the template. */
export function realUVs(root, P) {
  const by = { skin: [], fin: [], cowl: [], wing: [] };
  root.traverse((o) => {
    if (!o.isMesh) return;
    const role = o.parent && o.parent !== root ? o.parent.name : o.name;
    if (role === 'skin_l' || role === 'skin_r') by.skin.push([o, role === 'skin_l']);
    else if (by[role]) by[role].push(o);
  });
  for (const [o] of by.skin) {
    const off = skinOffWing(o, P);
    if (off) {
      root.add(off);
      by.wing.push(off);
    }
  }
  for (const [o, left] of by.skin) {
    const p = o.geometry.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) skinUV(P, uv, i, p.getZ(i), p.getY(i), left);
    o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  for (const o of by.cowl) {
    const stray = wingOffCowl(o, P);
    if (stray) {
      root.add(stray);
      by.wing.push(stray);
    }
  }
  for (const o of by.wing) {
    const got = sortScraps(o, P);
    for (const m of [...got.skin, ...got.cowl]) root.add(m);
    by.cowl.push(...got.cowl);
    by.skin.push(...got.skin.map((m) => [m, m.name === 'skin_l']));
  }
  patchHoles(root, P, by.skin);
  return { fin: by.fin.length ? finUVs(by.fin, P) : false, cowl: cowlUVs(by.cowl, P), wing: wingUVs(by.wing, P) };
}

/**
 * A decal's own patch on a real hull: the skin's own triangles where the decal
 * falls, a hair proud of them, so it follows that model's surface exactly and
 * keeps its own texels (the skin's are spread over the whole aeroplane: a
 * name in them is soft close to, and softer on the lower tiers). u along the
 * body, reading left to right from each side; v by height. Cached on the
 * template: `tpl.patches`. Null if the hull has nothing there.
 */
/** A polygon of [x, y, z, ...] corners cut by a plane: what lies on side `s` of coordinate `k` = `lim`. */
function cutTo(poly, k, lim, s) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const [da, db] = [(a[k] - lim) * s, (b[k] - lim) * s];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) out.push(a.map((v, j) => v + ((b[j] - v) * da) / (da - db)));
  }
  return out;
}

export function decalPatch(tpl, d) {
  const cache = (tpl.patches = tpl.patches || new Map());
  const key = [d.z, d.y, d.w, d.h].map((n) => n.toFixed(3)).join();
  if (cache.has(key)) return cache.get(key);
  const zA = d.z - d.w / 2;
  const yA = d.y - d.h / 2;
  const [zB, yB] = [zA + d.w, yA + d.h];
  const out = { p: [], n: [], uv: [] };
  tpl.root.traverse((o) => {
    if (!o.isMesh) return;
    const role = o.parent && o.parent !== tpl.root ? o.parent.name : o.name;
    if (role !== 'skin_l' && role !== 'skin_r') return;
    const side = role === 'skin_l' ? -1 : 1;
    const g = o.geometry;
    const pos = g.attributes.position;
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const at = (t) => (idx ? idx.getX(t) : t);
    for (let t = 0; t + 2 < n; t += 3) {
      let [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const [z0, z1, z2] = [pos.getZ(a), pos.getZ(b), pos.getZ(c)];
      if (Math.max(z0, z1, z2) < zA || Math.min(z0, z1, z2) > zB) continue;
      const [y0, y1, y2] = [pos.getY(a), pos.getY(b), pos.getY(c)];
      if (Math.max(y0, y1, y2) < yA || Math.min(y0, y1, y2) > yB) continue;
      const [x0, x1, x2] = [pos.getX(a), pos.getX(b), pos.getX(c)];
      if ((x0 + x1 + x2) * side <= 0) continue;
      // Wound outward whatever the file did: its faces are not all one way round.
      const nx = (y1 - y0) * (z2 - z0) - (z1 - z0) * (y2 - y0);
      if (nx * side < 0) [b, c] = [c, b];
      const tri = [a, b, c].map((i) => {
        const q = g.attributes.normal;
        const [ox, oy, oz] = q ? [q.getX(i), q.getY(i), q.getZ(i)] : [side, 0, 0];
        const flip = ox * side < 0 ? -1 : 1;
        return [pos.getX(i), pos.getY(i), pos.getZ(i), ox * flip, oy * flip, oz * flip];
      });
      // Cut to the decal's own rectangle. A hull triangle that only overlaps it used to go in whole,
      // its corners past the canvas's edge, and the edge texels smeared across it: a grey ghost of the
      // letters above and below the name (worst on the long thin title of the President's 747).
      const poly = cutTo(cutTo(cutTo(cutTo(tri, 2, zA, 1), 2, zB, -1), 1, yA, 1), 1, yB, -1);
      for (let k = 1; k + 1 < poly.length; k++) {
        for (const [x, y, z, ox, oy, oz] of [poly[0], poly[k], poly[k + 1]]) {
          // Out along the skin's own normal: 5 cm, over a door's top frame where the name crosses one.
          out.p.push(x + ox * 0.05, y + oy * 0.05, z + oz * 0.05);
          const u = (z - zA) / d.w;
          out.uv.push(side > 0 ? 1 - u : u, (y - yA) / d.h);
          out.n.push(ox, oy, oz);
        }
      }
    }
  });
  let geo = null;
  if (out.p.length) {
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.p), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(out.n), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.uv), 2));
  }
  cache.set(key, geo);
  return geo;
}

/**
 * A decal on the skin canvas, cut into rows, each row at the height the skin
 * really puts it: the map from height to canvas row is not straight on a round
 * body, and drawn as one block a tall name came out squashed at its top.
 */
export function drawDecal(g, d, U, V, vAt, mirror, knots = []) {
  const img = d.texture && d.texture.image;
  if (!img) return;
  const zA = d.z - d.w / 2;
  const zB = d.z + d.w / 2;
  const x0 = U(zA);
  const x1 = U(zB);
  // (the best filter is not free, and Low's name is drawn near its own size)
  if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = x1 - x0 > img.width * 0.6 ? 'medium' : 'high';
  if (mirror && d.mirror !== false) {
    g.save();
    g.translate(x0 + x1, 0);
    g.scale(-1, 1);
  }
  // Across a knot of the along map the canvas changes scale: each piece of the word at its own.
  const cuts = [zA, ...knots.filter((k) => k > zA && k < zB), zB];
  const rows = 8;
  const sh = img.height / rows;
  const at = (i) => V(d.z, d.y + d.h / 2 - (d.h * i) / rows, vAt);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const [a, b] = [cuts[c], cuts[c + 1]];
    const sx = ((a - zA) / d.w) * img.width;
    const sw = ((b - a) / d.w) * img.width;
    const dw = U(b) - U(a);
    for (let i = 0; i < rows; i++) {
      const top = at(i);
      g.drawImage(img, sx, i * sh, sw, sh, U(a), top, dw, at(i + 1) - top + 0.4);
    }
  }
  if (mirror && d.mirror !== false) g.restore();
}
