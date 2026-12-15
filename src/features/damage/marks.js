/**
 * WHERE IT HIT — the mark a knock leaves on the drawn aeroplane, at the spot
 * (the owner, 2026-12-14: "if u hit a tree where the tree hit plane should be
 * damaged"). The break-up (../breakup.js) already bends or takes off a whole
 * zone when the knock is hard enough; this is the small, local thing under
 * that: what you see where a branch went along the wing.
 *
 *   a gash     a dark, dented notch where the part met the wood, with a few
 *              tongues of torn bare skin round it when it was hard
 *   a scrape   streaks of bare metal and dark rubbed paint on the skin behind
 *              it, laid along the way the tree went past
 *   leaves     leaves and a twig or two caught in it, which the airflow takes
 *              away one by one over the next half a minute (sooner the faster
 *              she flies)
 *
 * No gore, no cartoon: paint, metal, wood and leaves. Nothing glows, nothing
 * blinks, nothing moves but a leaf leaving.
 *
 * placeMark() finds the skin with two rays against the drawn meshes — one
 * along the way the tree came, one down onto the top skin just behind — so a
 * mark sits on what is drawn (a bent tip included: it is placed the frame
 * after the knock, when the break-up has bent it), for the procedural models
 * and the pack's alike. Marks are children of the model in its own frame, so
 * they ride with it; ../damage-model.js clears them on a repair, a new
 * flight or a crash, and drops the ones on a zone that has since come off.
 */

import * as THREE from '../../vendor/three.module.js';

/** At most this many marks on an aeroplane (the oldest goes), and what one is made of. */
export const MARKS = Object.freeze({ cap: 12, leavesMin: 5, leavesMax: 14, twigsMax: 3, shedMin: 6, shedMax: 34, petalsFrom: 0.25 });

const K = { geo: null, mat: null };

/** A seeded 0..1 (marks are the same marks for the same knock: the tests, the replay). */
function lcg(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function scrapeTexture() {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g || !g.createLinearGradient || !g.getImageData) return null;
  const rnd = lcg(977);
  g.clearRect(0, 0, 128, 64);
  // Streaks along x, densest and darkest at the left (where it hit), thinning out behind.
  for (let i = 0; i < 70; i++) {
    const y = 6 + rnd() * 52;
    const x0 = rnd() * 22;
    const len = 26 + rnd() * 92 * (1 - Math.abs(y - 32) / 40);
    const bare = rnd() < 0.38;
    const v = bare ? 168 + Math.round(rnd() * 50) : 26 + Math.round(rnd() * 34);
    const grad = g.createLinearGradient(x0, 0, x0 + len, 0);
    grad.addColorStop(0, `rgba(${v},${v},${v + (bare ? 4 : 0)},${bare ? 0.85 : 0.75})`);
    grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.strokeStyle = grad;
    g.lineWidth = 0.7 + rnd() * 2.6;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x0 + len, y + (rnd() - 0.5) * 3);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function kit() {
  if (K.geo) return K;
  const leaf = new THREE.BufferGeometry();
  // A leaf: a kite, creased a little along its rib.
  leaf.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.5, 0.06, 0.3, 1, 0, 0, 0.5, 0.06, -0.3]), 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3]);
  leaf.computeVertexNormals();
  const petal = new THREE.BufferGeometry();
  petal.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.12, 1, 0.35]), 3));
  petal.computeVertexNormals();
  K.geo = {
    leaf,
    petal,
    twig: new THREE.CylinderGeometry(0.5, 0.8, 1, 5, 1),
    gash: new THREE.IcosahedronGeometry(1, 1),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  K.geo.twig.translate(0, 0.5, 0);
  const map = scrapeTexture();
  K.mat = {
    leaves: [0x4f7a34, 0x3d6a2c, 0x6c8a3a].map((color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })),
    twig: new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
    gash: new THREE.MeshLambertMaterial({ color: 0x232527 }),
    petal: new THREE.MeshLambertMaterial({ color: 0xa9adb1, side: THREE.DoubleSide }),
    scrape: new THREE.MeshLambertMaterial({ color: map ? 0xffffff : 0x3a3c3e, map, transparent: true, opacity: map ? 1 : 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  return K;
}

/**
 * One mark, in metres, in its own frame: +Z out of the skin, +X the way the
 * tree went along it. { severity 0..1, leaves (true for a tree), size (how
 * big the aeroplane is, 1 for a light one), seed, scrape (false to leave the
 * streaks out: they are laid separately on the top skin) }
 */
export function buildMark({ severity = 0.2, leaves = true, size = 1, seed = 1, gash = true, scrape = true } = {}) {
  const k = kit();
  const rnd = lcg(seed);
  const sev = Math.max(0.03, Math.min(1, severity));
  const g = new THREE.Group();
  g.name = 'damage-mark';
  g.userData.damageMark = true;
  const parts = { gash: 0, petals: 0, scrape: 0, leaves: [], twigs: [] };
  const r = (0.07 + 0.3 * sev) * size;
  if (gash && sev >= 0.06) {
    const m = new THREE.Mesh(k.geo.gash, k.mat.gash);
    m.scale.set(r * 1.5, r * (0.7 + rnd() * 0.3), r * 0.45);
    m.rotation.z = (rnd() - 0.5) * 0.8;
    g.add(m);
    parts.gash = 1;
    if (sev >= MARKS.petalsFrom) {
      const n = 3 + Math.round(sev * 4);
      for (let i = 0; i < n; i++) {
        const p = new THREE.Mesh(k.geo.petal, k.mat.petal);
        const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
        p.position.set(Math.cos(a) * r * 1.2, Math.sin(a) * r * 0.7, 0);
        p.rotation.z = a - Math.PI / 2;
        const s = r * (0.5 + rnd() * 0.6);
        p.scale.set(s * 0.8, s, s);
        g.add(p);
        parts.petals++;
      }
    }
  }
  if (scrape) {
    const m = streaks(sev, size);
    m.position.set(m.scale.x * 0.42, 0, 0.012 * size);
    g.add(m);
    parts.scrape = 1;
  }
  if (leaves) {
    const n = MARKS.leavesMin + Math.round((MARKS.leavesMax - MARKS.leavesMin) * Math.min(1, sev * 2.2));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(k.geo.leaf, k.mat.leaves[i % 3]);
      const s = (0.13 + rnd() * 0.12) * Math.sqrt(size);
      m.scale.set(s, s, s);
      m.position.set((rnd() - 0.3) * r * 3, (rnd() - 0.5) * r * 3.2, rnd() * r * 0.6 + 0.02);
      m.rotation.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
      m.userData.shed = MARKS.shedMin + rnd() * (MARKS.shedMax - MARKS.shedMin);
      g.add(m);
      parts.leaves.push(m);
    }
    const tw = 1 + Math.round(rnd() * (MARKS.twigsMax - 1));
    for (let i = 0; i < tw; i++) {
      const m = new THREE.Mesh(k.geo.twig, k.mat.twig);
      const len = (0.3 + rnd() * 0.45) * Math.sqrt(size);
      m.scale.set(0.014 * size, len, 0.014 * size);
      m.position.set((rnd() - 0.4) * r * 1.5, (rnd() - 0.5) * r * 2, 0.02);
      m.rotation.set((rnd() - 0.5) * 1.2, 0, Math.PI / 2 + (rnd() - 0.5) * 1.6);
      m.userData.shed = MARKS.shedMax * (0.8 + rnd() * 0.9);
      g.add(m);
      parts.twigs.push(m);
    }
  }
  g.userData.parts = parts;
  g.userData.age = 0;
  return g;
}

/** The streaks alone: a flat patch, x along the scrape, for the top skin. */
function streaks(sev, size) {
  const k = kit();
  const m = new THREE.Mesh(k.geo.plane, k.mat.scrape);
  m.scale.set((0.5 + 1.5 * sev) * size, (0.22 + 0.5 * sev) * size, 1);
  m.renderOrder = 3;
  return m;
}

// (Its own layer 0 only: under a real model's skin the built-in surfaces are still there, moved to a layer nothing draws.)
const _ray = new THREE.Raycaster();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _mi = new THREE.Matrix4();
const _q = new THREE.Quaternion();

function shown(o, model) {
  for (let p = o; p; p = p.parent) {
    if (!p.visible || (p.userData && p.userData.damageMark)) return false;
    if (p === model) return true;
  }
  return false;
}

/** The first drawn skin a ray meets: { point, normal } in the world, or null. */
function skin(model, origin, dir, far) {
  _ray.set(origin, dir);
  _ray.near = 0;
  _ray.far = far;
  // The meshes only, one by one: a model carries sprites too (its lights' glows), and a sprite cannot be met without a camera.
  const hits = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry || (o.userData && o.userData.damageMark)) return;
    try {
      _ray.intersectObject(o, false, hits);
    } catch (e) {
      /* a mesh that cannot be met is not skin */
    }
  });
  hits.sort((p, q) => p.distance - q.distance);
  for (const h of hits) {
    const o = h.object;
    if (!h.face || !shown(o, model)) continue;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat && mat.transparent && mat.opacity < 0.5) continue;
    _n.copy(h.face.normal);
    if (o.isInstancedMesh && h.instanceId != null) {
      o.getMatrixAt(h.instanceId, _m);
      _n.transformDirection(_m);
    }
    _n.transformDirection(o.matrixWorld);
    if (_n.dot(dir) > 0) _n.negate();
    return { point: h.point.clone(), normal: _n.clone() };
  }
  return null;
}

/** A group in the model's frame at world `point`, +Z along world `normal`, +X as near world `along` as the skin allows, 1 unit = 1 metre. */
function seat(model, group, point, normal, along) {
  _x.copy(along).addScaledVector(normal, -along.dot(normal));
  if (_x.lengthSq() < 1e-6) _x.set(0, 0, 1).addScaledVector(normal, -normal.z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(normal, _x).normalize();
  _m.makeBasis(_x, _y, normal).setPosition(point);
  _mi.copy(model.matrixWorld).invert();
  _m.premultiply(_mi);
  _m.decompose(group.position, group.quaternion, group.scale);
  model.add(group);
}

/**
 * Put a mark on `model` where a knock landed.
 *   world   where the part met it (world metres)
 *   dir     the way the tree went past the aeroplane (world, unit): against
 *           her speed, for a tree standing still
 *   up      the aeroplane's up (world, unit)
 * Returns { group, placed: 'edge' (on the leading skin) | 'top' (on the top skin) | 'none' (no skin there: no
 * mark, group null), top (the streaks went on the top skin behind it) }.
 */
export function placeMark(model, { world, dir, up, severity = 0.2, leaves = true, size = 1, seed = 1 }) {
  model.updateMatrixWorld(true);
  const reach = 2.5 * size;
  const down = _y.copy(up).negate().clone();
  // The top skin just behind the point: a wing is a hand's breadth thick, and the point is only near it (the
  // drawn wing — a real model's above all — is not quite where the flight model's is: tried a little further
  // back each time). Its height is where the wing really is; the ray along the way the tree came is then sent
  // in just under that, from well ahead of it.
  let near = null;
  let back = 0;
  for (const b of [0.25, 0.6, 1.1]) {
    near = skin(model, _b.copy(world).addScaledVector(dir, b * size).addScaledVector(up, reach), down, reach * 2);
    if (near) {
      back = b * size;
      break;
    }
  }
  let front = null;
  for (const under of near ? [0.05, 0.14] : [0]) {
    const from = near ? _a.copy(near.point).addScaledVector(up, -under * size) : _a.copy(world);
    front = skin(model, from.addScaledVector(dir, -(back + reach)), dir, reach * 2 + back);
    if (front) break;
  }
  if (!front && !near) return { group: null, placed: 'none', top: false };
  // The top skin a little further back: where the streaks lie, seen from the chase camera.
  const at = front ? front.point : near.point;
  const top = front ? skin(model, _b.copy(at).addScaledVector(dir, (0.25 + 0.5 * severity) * size).addScaledVector(up, reach), down, reach * 1.6) : null;
  const flat = !front || Math.abs(front.normal.dot(dir)) < 0.5;
  const group = buildMark({ severity, leaves, size, seed, scrape: flat || !top });
  seat(model, group, at, front ? front.normal : near.normal, dir);
  let topMark = null;
  if (top && !flat) {
    topMark = new THREE.Group();
    topMark.name = 'damage-streaks';
    topMark.userData.damageMark = true;
    const m = streaks(Math.max(0.03, Math.min(1, severity)), size);
    m.position.set(m.scale.x * 0.3, 0, 0.012 * size);
    topMark.add(m);
    seat(model, topMark, top.point, top.normal, dir);
    group.userData.parts.scrape = 1;
    group.userData.top = topMark;
  }
  return { group, placed: front ? 'edge' : 'top', top: !!topMark };
}

/** A mark's leaves leave: `dt` seconds at `speed` m/s of air over it. Returns how many are still caught. */
export function shedLeaves(group, dt, speed) {
  const p = group.userData.parts;
  if (!p) return 0;
  group.userData.age += dt * (0.4 + Math.max(0, speed) / 40);
  const age = group.userData.age;
  let left = 0;
  for (const list of [p.leaves, p.twigs]) {
    for (const m of list) {
      if (!m.visible) continue;
      if (age >= m.userData.shed) m.visible = false;
      else left++;
    }
  }
  return left;
}

/** Take a mark off its model. (Its geometry and materials are the shared kit's: nothing to dispose.) */
export function dropMark(group) {
  if (!group) return;
  if (group.userData.top) group.userData.top.removeFromParent();
  group.removeFromParent();
}
