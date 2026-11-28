/**
 * Parts more than one civil airframe uses: the tail group, an oleo gear leg,
 * a row of cabin windows, a jet nacelle. Each takes the Builder from
 * civil-build.js and adds to it; nothing here keeps state of its own.
 */
import * as THREE from '../../vendor/three.module.js';
import { wing, tubePath, turned, plainUV } from './civil-kit.js';
import { skinPatch, mergeGeometries } from './airliner-parts.js';
import { lettersTexture } from '../../render/textures.js';

const X = new THREE.Vector3(1, 0, 0);

/**
 * Fin with rudder and a dorsal fillet, and a tailplane with elevators.
 *
 * fin: { base (y at the root), le (z of the root leading edge), root, tip
 *        (chords), height, sweep (tip LE aft of root LE), dorsal: { len,
 *        rise }, hinge, t }
 * stab: { y, le, root, tip, span (per side, from the centreline), sweep,
 *         dihedral, hinge, inner (where the elevator starts), t }
 */
export function tailGroup(b, { fin, stab }) {
  const { m } = b;
  const F = fin;
  const d = F.dorsal || { len: 0.8, rise: 0.12 };
  const finStations = [
    { s: -0.14, chord: F.root + d.len + 0.25, le: F.le - d.len - 0.25, y: 0 },
    { s: d.rise * 0.35, chord: F.root + d.len * 0.62, le: F.le - d.len * 0.62, y: 0 },
    { s: d.rise, chord: F.root, le: F.le, y: 0 },
    { s: F.height, chord: F.tip, le: F.le + F.sweep, y: 0 },
  ];
  const f = wing({
    frame: 'fin',
    origin: [0, F.base, 0],
    stations: finStations,
    t: F.t ?? 0.1,
    m: 0,
    steps: 6,
    cuts: [{ name: 'rudder', s0: d.rise + 0.01, s1: F.height - (F.rudderTop ?? 0.08), hinge: F.hinge ?? 0.62 }],
    tipRound: F.round ?? 0.07,
    uvV: [0.66, 0.98],
  });
  b.put(f.fixed, m.tail);
  b.addSurface('rudder', f.surfaces.rudder, m.tailMatte);

  const T = stab;
  const hStations = [
    { s: 0, chord: T.root, le: T.le, y: T.y },
    { s: T.span, chord: T.tip, le: T.le + T.sweep, y: T.y + (T.dihedral || 0) },
  ];
  for (const side of ['right', 'left']) {
    const s = wing({
      frame: side,
      stations: hStations,
      t: T.t ?? 0.1,
      m: 0,
      steps: 6,
      cuts: [{ name: 'elevator', s0: T.inner ?? 0.16, s1: T.span - (T.outer ?? 0.1), hinge: T.hinge ?? 0.62 }],
      tipRound: T.round ?? 0.08,
    });
    b.put(s.fixed, T.mat === 'tail' ? m.tail : m.body);
    b.addSurface('elevator', s.surfaces.elevator, T.mat === 'tail' ? m.tailMatte : m.matte);
  }
  return f;
}

/**
 * An oleo leg: a cylinder from the attachment down to a chromed piston, a
 * torque link, and one or two wheels on the axle.
 *
 * { top, axle (centre of the axle, aircraft coords), R, width, twin: gap
 *   between the two tyres' centres (0 for one), fold: { axis, angle },
 *   door: 'outboard' | 'front' | null, steer, name, rake }
 */
export function oleoLeg(b, o) {
  const { m } = b;
  const rec = b.addLeg({ pivot: o.top, axis: o.fold ? o.fold.axis : X, angle: o.fold ? o.fold.angle : 0, name: o.name || 'gear leg' });
  const top = new THREE.Vector3(...o.top);
  const axle = new THREE.Vector3(...o.axle);
  const len = top.distanceTo(axle);
  const rOut = o.strut ?? Math.max(0.045, o.R * 0.22);
  const upper = top.clone().lerp(axle, 0.62);
  const lower = axle.clone().add(new THREE.Vector3(0, o.R * 0.15, 0));
  rec.add(tubePath([top, upper], rOut, 8), m.grey);
  rec.add(tubePath([upper.clone().add(new THREE.Vector3(0, 0.02, 0)), lower], rOut * 0.62, 8), m.metal);
  // Torque link: a small scissor on the front of the leg.
  const mid = top.clone().lerp(axle, 0.75);
  rec.add(
    tubePath(
      [upper.clone().add(new THREE.Vector3(0, -0.02, -rOut * 1.1)), mid.clone().add(new THREE.Vector3(0, 0, -rOut * 2.2)), lower.clone().add(new THREE.Vector3(0, 0.02, -rOut * 1.1))],
      rOut * 0.3,
      5
    ),
    m.grey
  );
  const twin = o.twin || 0;
  if (twin) {
    // The axle across both tyres.
    rec.add(tubePath([axle.clone().add(new THREE.Vector3(-twin / 2, 0, 0)), axle.clone().add(new THREE.Vector3(twin / 2, 0, 0))], o.R * 0.16, 6), m.grey);
  }
  const w = b.addWheel(rec, [axle.x, axle.y, axle.z], o.R, o.width, { steer: !!o.steer, twin });
  const wheels = [w];
  const holder = w.holder;
  /*
   * The well's doors, hinged at the bay's edges in the skin (`bay.y`, the
   * belly or wing underside there): a nose bay's pair swinging down either
   * side of the leg, a main bay's one door on its outboard edge. They open
   * while the leg travels and shut at both ends (civil-build.js updateCivil).
   * `bay: { y, len?, width? }`; only on a leg that folds.
   */
  if (o.bay && o.fold && typeof b.addBayDoor === 'function') {
    const y = o.bay.y;
    const len0 = o.bay.len ?? Math.max(o.R * 2.8, len * 0.9);
    const z = o.bay.z ?? (top.z + axle.z) / 2;
    if (o.steer) {
      const hw = o.bay.width ?? o.R * 1.1;
      for (const s of [-1, 1]) b.addBayDoor({ hinge: [top.x + s * hw, y, z], width: hw, length: len0, sign: s });
    } else {
      const side = Math.sign(top.x) || 1;
      const hw = o.bay.width ?? Math.max(o.R * 1.6, Math.abs(axle.x - top.x) + o.R * 0.8);
      b.addBayDoor({ hinge: [Math.max(Math.abs(top.x), Math.abs(axle.x)) * side + side * o.R * 0.6, y, z], width: hw, length: len0, sign: side });
    }
  }
  if (o.door === 'front') {
    // A nose leg's two narrow doors, hung from the belly either side of the strut.
    const hw = rOut + o.R * 0.75;
    const y = (o.doorY ?? (o.bay ? o.bay.y : top.y)) + 0.03 - o.R * 0.55;
    for (const s of [-1, 1]) rec.add(plainUV(new THREE.BoxGeometry(0.014, o.R * 1.1, o.R * 2.2)), m.body, { p: [top.x + s * hw, y, top.z + o.R * 0.4], r: [0, 0, s * 0.12] });
  } else if (o.door) {
    // A main leg's door: a narrow panel on the strut, tapered to its foot.
    const h = len * 0.62;
    const g = plainUV(new THREE.BoxGeometry(0.014, h, Math.min(o.doorWidth ?? 1, Math.max(rOut * 3.6, o.R * 0.9))));
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) q.setZ(i, q.getZ(i) * 0.55);
    const c = top.clone().lerp(axle, 0.33);
    rec.add(g, m.body, { p: [c.x + Math.sign(o.top[0] || 1) * (rOut + 0.025), c.y, c.z] });
  }
  return { rec, wheels, holder, len };
}

/**
 * Cabin windows that are not part of the hull grid: rounded panes laid on
 * the skin at their own station, facing the way the skin faces there. For
 * rows of passenger windows, which are too small and too many for the grid.
 *
 * { z0, z1, pitch, y (height above the axis), w, h, sides, skip: [z...] }
 */
export function windowRow(b, hull, o) {
  if (!b.m.glassDecal) {
    b.m.glassDecal = b.m.glass.clone();
    b.m.glassDecal.polygonOffset = true;
    b.m.glassDecal.polygonOffsetFactor = -2;
    b.m.glassDecal.polygonOffsetUnits = -2;
  }
  const pane = roundedRect(o.w, o.h, o.r ?? Math.min(o.w, o.h) * 0.35, 1);
  const n = Math.floor((o.z1 - o.z0) / o.pitch + 1e-6) + 1;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const mtx = new THREE.Matrix4();
  const one = new THREE.Vector3(1, 1, 1);
  let count = 0;
  for (const side of o.sides || [1, -1]) {
    for (let i = 0; i < n; i++) {
      const z = o.z0 + i * o.pitch;
      if (o.skip && o.skip.some((sz) => Math.abs(sz - z) < o.pitch * 0.5)) continue;
      const s = side * hull.angleAt(z, o.y);
      hull.point(z, s, P);
      hull.normal(z, s, N);
      // `lift`: how far out of the skin. The hull is flat quads between its
      // vertices; a pane closer than the facet's sag is half buried.
      P.addScaledVector(N, o.lift ?? 0.006);
      // The pane lies in the skin: its +Z faces out along the normal, its
      // +Y points up the skin.
      const zAxis = N.clone();
      const xAxis = new THREE.Vector3(0, 1, 0).cross(zAxis).normalize();
      const yAxis = zAxis.clone().cross(xAxis).normalize();
      mtx.makeBasis(xAxis, yAxis, zAxis);
      q.setFromRotationMatrix(mtx);
      b.static.add(pane.clone(), b.m.glassDecal, new THREE.Matrix4().compose(P.clone(), q, one));
      count++;
    }
  }
  pane.dispose();
  return count;
}

/**
 * A door or hatch outline: a thin flat ribbon lying ON the skin, round a
 * closed loop of `corners` given as [dz, y] offsets from station z, on the
 * given side (+1 right, -1 left).
 *
 * The outlines were tubes through their corners only, so each edge was a
 * straight chord across a curved side. The Meridian's side bulges 0.1
 * between a door's sill and its top, which buried all but the top of every
 * door in the skin: from outside, a small dark bracket over nothing. Each
 * edge is now walked in steps and every step put back on the skin, and the
 * seam is a two-triangle-per-step ribbon rather than a tube — walking the
 * edges as tubes cost the Meridian 480 triangles for four doors.
 */
export function seamOnSkin(hull, z, side, corners, { width = 0.024, step = 0.15, lift = 0.006 } = {}) {
  const path = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const a = corners[i];
    const c = corners[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / step));
    for (let k = 0; k < n; k++) path.push([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]);
  }
  const P = [];
  const N = [];
  for (const [dz, y] of path) {
    const s = side * hull.angleAt(z + dz, y);
    const n = hull.normal(z + dz, s, new THREE.Vector3());
    P.push(hull.point(z + dz, s, new THREE.Vector3()).addScaledVector(n, lift));
    N.push(n);
  }
  const count = P.length;
  const pos = [];
  const T = new THREE.Vector3();
  const B = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    T.subVectors(P[(i + 1) % count], P[(i - 1 + count) % count]).normalize();
    B.crossVectors(N[i], T).normalize().multiplyScalar(width / 2);
    pos.push(P[i].x + B.x, P[i].y + B.y, P[i].z + B.z, P[i].x - B.x, P[i].y - B.y, P[i].z - B.z);
  }
  const idx = [];
  const face = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const v = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  for (let i = 0; i < count; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = ((i + 1) % count) * 2;
    const d = c + 1;
    // Wind each quad so it faces out along the skin normal.
    face.crossVectors(e1.subVectors(v(b), v(a)), e2.subVectors(v(c), v(a)));
    if (face.dot(N[i]) >= 0) idx.push(a, b, c, b, d, c);
    else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(count * 4).fill(0.5), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat rounded rectangle in the XY plane, facing +Z. */
function roundedRect(w, h, r, seg = 3) {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(shape, seg);
  return g;
}

/**
 * A turbofan nacelle on a pylon: cowl, inlet lip, a dark throat with the
 * fan and its spinner inside, the core and a nozzle that warms with power.
 * `at` is the centre of the nacelle's front face; it points along -Z.
 */
export function jetNacelle(b, { at, radius: r, length: L, pylonTo, pylonZ }) {
  const { m } = b;
  const [x, y, z] = at;
  const bat = b.static;
  const nac = m.nacelle || (m.nacelle = m.body);
  // Outer cowl: lip, fattest a third of the way back, then tapering.
  const outer = turned(
    [
      [r * 0.86, 0],
      [r * 0.97, 0.05],
      [r, 0.22],
      [r * 1.0, L * 0.4],
      [r * 0.9, L * 0.8],
      [r * 0.74, L],
    ],
    14
  );
  bat.place(outer, nac, { p: [x, y, z] });
  // Inside of the lip, turning in to the throat.
  const inner = turned([[r * 0.74, L * 0.3], [r * 0.86, 0]], 14);
  bat.place(inner, m.dark, { p: [x, y, z] });
  // Fan face and spinner — and the fan itself, turning with the engine, a
  // little ahead of the dark face so the blades read against it.
  const fan = new THREE.CircleGeometry(r * 0.75, 14);
  bat.place(fan, m.dark, { p: [x, y, z + L * 0.3], r: [Math.PI, 0, 0] });
  bat.place(turned([[0, -0.2 * r], [r * 0.16, -0.08 * r], [r * 0.26, 0.08 * r]], 12, { closeEnds: true }), m.metal, { p: [x, y, z + L * 0.3] });
  if (typeof b.addFan === 'function') b.addFan({ at: [x, y, z + L * 0.3 - 0.03], radius: r * 0.74, blades: 14 });
  // The thrust reverser: the aft of the cowl as a sleeve that slides back on the landing roll.
  if (typeof b.addReverser === 'function') b.addReverser({ at: [x, y, z], radius: r, length: L });
  // Core and exhaust plug, behind the cowl.
  const core = turned([[r * 0.66, 0], [r * 0.5, L * 0.3]], 14);
  if (!m.hot) {
    m.hot = new THREE.MeshStandardMaterial({ color: 0x3a3430, emissive: 0xff7020, emissiveIntensity: 0, roughness: 0.5, metalness: 0.5 });
    b.nozzles.push(m.hot);
  }
  bat.place(core, m.hot, { p: [x, y, z + L] });
  bat.place(turned([[r * 0.42, 0], [r * 0.3, L * 0.14], [0.001, L * 0.36]], 12, { closeEnds: true }), m.grey, { p: [x, y, z + L + L * 0.3] });
  // Pylon: a thin blade from the top of the cowl up into the wing.
  if (pylonTo !== undefined) {
    const z0 = pylonZ ? pylonZ[0] : z + L * 0.25;
    const z1 = pylonZ ? pylonZ[1] : z + L * 1.15;
    const h = pylonTo - (y + r * 0.85);
    const g = plainUV(new THREE.BoxGeometry(r * 0.22, h + 0.08, z1 - z0));
    // Taper the front edge so it is not a brick.
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < 0 && p.getY(i) < 0) p.setZ(i, p.getZ(i) + (z1 - z0) * 0.25);
    }
    g.computeVertexNormals();
    bat.place(g, m.body, { p: [x, y + r * 0.85 + (h + 0.08) / 2 - 0.04, (z0 + z1) / 2] });
  }
}

/**
 * A skid at the tail, reaching down to the flight model's tail-strike point,
 * so that when the physics says the tail touched, the thing drawn there is
 * what touched.
 */
export function tailBumper(b, hull, z, y, len = 0.35) {
  const top0 = hull.botAt(z - len) + 0.03;
  const top1 = hull.botAt(z + len * 0.4) + 0.03;
  b.put(tubePath([[0, top0, z - len], [0, y + 0.025, z], [0, top1, z + len * 0.4]], 0.025, 6), b.m.metal);
}

/**
 * The scheme's lettering, laid ON the fuselage: its registration and, for a
 * scheme with words, a titling line ("UNITED STATES OF AMERICA" on Air Force
 * One), each as a decal once per side that reads left to right from either
 * (the u flip), a shade out of the skin so it neither buries in the hull's
 * facets nor fights it for the depth buffer. This replaces painting them
 * into the shared airframe skin (render/textures.js airframeTexture), which
 * wrapped them round the fuselage lathe in pieces and repeated them across
 * the wings and nacelles.
 *
 * regAt / titleAt: { z, y, w } — the centre station, the height above the
 * axis and the length along the body, in shape units. The label's height
 * follows its texture (a quarter of w for a registration, a sixteenth for a
 * title). A type that gives no spot for one gets none of it.
 *
 * Returns the meshes it added (for the tests).
 */
export function fuselageLettering(b, hull, { regAt = null, titleAt = null } = {}) {
  const scheme = b.scheme || {};
  const out = [];
  const reg = typeof scheme.reg === 'string' && scheme.reg.trim() ? scheme.reg.trim() : '';
  const title = typeof scheme.title === 'string' && scheme.title.trim() ? scheme.title.trim() : '';
  const k = new THREE.Color(scheme.base || '#eef1f5');
  const light = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b > 0.35;
  const ink = light ? '#1f272e' : '#e9eef2';
  // A grid as coarse as the patch can be: the Meridian and the Tempest are within 30 triangles of their 6000 budget
  // (tests/features/civil.mjs). Four steps along the body and one across; across, a label a quarter of a metre
  // tall sags 2-3 cm off a round fuselage, inside the 4 cm it stands out and the polygon offset.
  if (reg && regAt) out.push(lettering(b, hull, 'Airframe registration', lettersTexture(reg, { color: ink, width: 512, height: 128, weight: 600, spacing: 0.08 }), regAt, 0.25, 4, 1));
  if (title && titleAt) {
    const titleInk = typeof scheme.cheatline === 'string' ? scheme.cheatline : ink;
    out.push(lettering(b, hull, 'Titling', lettersTexture(title, { color: titleInk, width: 2048, height: 128, weight: 700, spacing: 0.06 }), titleAt, 1 / 16, 6, 1));
  }
  return out;
}

/**
 * Any flat mark laid on the hull, once per side (a roundel on a door): the
 * same patch as the lettering, `at` = { z, y, w }, height w * aspect.
 */
export function skinDecal(b, hull, name, texture, at, aspect = 1, nu = 4, nv = 2) {
  return lettering(b, hull, name, texture, at, aspect, nu, nv);
}

function lettering(b, hull, name, texture, at, aspect, nu = 6, nv = 1) {
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: true,
  });
  const height = at.w * aspect;
  const parts = [];
  for (const side of [1, -1]) {
    const s0 = hull.angleAt(at.z, at.y + height / 2);
    const s1 = hull.angleAt(at.z, at.y - height / 2);
    const quad = [[at.z - at.w / 2, s0], [at.z + at.w / 2, s0], [at.z + at.w / 2, s1], [at.z - at.w / 2, s1]];
    const g = skinPatch(hull, quad, side, at.lift ?? 0.02, nu, nv, null);
    // u runs nose to tail along the patch, v top to bottom: the label wants
    // u along the text (tail to nose on the starboard side, which is where the
    // reader's left is) and v up.
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, side > 0 ? 1 - uv.getX(i) : uv.getX(i), 1 - uv.getY(i));
    parts.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.lettering = true;
  b.root.add(mesh);
  return mesh;
}
