/**
 * Santa's sleigh, drawn (owner, 2026-12-17: "add santas sleigh as a special plen (max it goes is
 * mach 17)"). The roster entry and the flight law are ../extra/sleigh.js (in the first load, so it is
 * kept to the numbers); this file and ../../features/sleigh.js arrive after the menu.
 *
 * WHAT IT IS. A wooden sleigh in red lacquer with a curled dash, brass trim on the rim and brass
 * runners that scroll up at the front; a bench with a green leather cushion; a burlap sack of wrapped
 * presents behind it; the driver in a red coat with white fur, a white beard and a soft hat, reins in
 * his mittens; and eight reindeer in four harness pairs on a gang line ahead: leather collars with a
 * row of brass bells, a girth, a red saddle cloth, traces back to a swingletree behind each pair. The
 * near leader carries a small brass lantern on its collar. A folklore Santa and plain caribou, drawn
 * from scratch: no film's or brand's design, no named reindeer and no red nose.
 *
 * Metres, -Z forward, +Y up, the origin at the centre of gravity; the ground the flight model rests
 * it on is GROUND_Y below that (measured: tests/features/sleigh.mjs).
 *
 * THE TEAM RUNS WITH THE SPEED. Standing still they stand; rolling, a trot (diagonal legs together)
 * whose rate follows the ground speed; in the air a stretched gallop; past Mach 4 the legs fold and by
 * Mach 6 they are tucked and still, as a diver's are. Nothing cycles faster than GAIT_HZ_MAX (under
 * the 3 Hz every flashing rule starts at), and at the speeds where the picture is hardest to hold
 * nothing on the team moves at all.
 *
 * SPEED, SHOWN (all three steady: each is a smooth function of the Mach number and nothing else, no
 * timers, no noise, no twinkle):
 *   vapour  a soft collar of condensation round the middle of the team through Mach 1 (0.88-1.2);
 *   sheath  above Mach 8 a faint warm bow of heated air standing ahead of the leaders and sweeping
 *           back to the sleigh's tail, where it has faded to nothing, full by Mach 14; additive, at
 *           most SHEATH_MAX. It ends ahead of the follow view's lens, so the lens is never inside it;
 *   trail   a long soft wake of snow behind the runners from a trot upward, longer with speed: one
 *           blurred texture that never moves against the wake.
 *
 * userData:
 *   update(dt, ac, weather)   gait, reins, the three effects
 *   setRider(on)              the driver (features/eject.js and onfoot call this on any model that has it)
 *   setEyes(on)              the cockpit view: the driver is not drawn in front of his own eyes
 *   setTeam(on)               the reindeer and their harness (features/sleigh.js: never drawn in a wreck)
 *   sleigh, team, rider       for the tests
 *   gait()                    { hz, trot, gallop, tuck } as drawn this frame
 *   effects()                 { vapour, sheath, trail } opacities as drawn this frame
 */
import * as THREE from '../../vendor/three.module.js';
import { createPerson, part, mergeParts, personMaterial } from '../../features/staff/person.js';
import { speedOfSound } from '../reheat.js';

/** The ground under it at rest, metres below the centre of gravity. */
export const GROUND_Y = -0.969;
/** Pairs of reindeer, and where each pair stands (metres ahead of the CG). */
export const PAIR_Z = [-3.7, -5.9, -8.1, -10.3];
export const PAIR_X = 0.56;
export const TEAM = PAIR_Z.length * 2;
/** The fastest any leg cycles, Hz. */
export const GAIT_HZ_MAX = 2.4;
/** The legs fold from and to these Mach numbers. */
export const TUCK = [4, 6];
export const VAPOUR = [0.88, 1.0, 1.2];
export const SHEATH = [8, 14];
export const SHEATH_MAX = 0.3;
export const TRAIL_MAX = 0.62;
/** The driver's eyes, metres from the CG (the roster's `eye`). */
export const EYE = [0, 0.75, 0.35];

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/* Colours                                                              */
/* ------------------------------------------------------------------ */
const FUR = 0x6b5038;
const FUR_DARK = 0x4a3524;
const FUR_PALE = 0xcbbfa6;
const FUR_BELLY = 0x9a8466;
const ANTLER = 0x9c8763;
const HOOF = 0x1d1814;
const NOSE = 0x241c18;
const LEATHER = 0x3a2416;
const CLOTH = 0x8a1418;
const BRASS = 0xc9a23f;
const WOOD = 0x5a3a22;
const CUSHION = 0x1f3d2b;
const SACK = 0x8a6b46;
const COAT = 0xa3161c;
const FUR_WHITE = 0xf1efe8;

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                     */
/* ------------------------------------------------------------------ */
let PR = null;
function prims() {
  if (PR) return PR;
  PR = {
    ball: new THREE.SphereGeometry(1, 10, 7),
    ballLo: new THREE.SphereGeometry(1, 7, 5),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(1, 1, 8),
  };
  return PR;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** A tapered round bar from `a` to `b` (arrays), radius ra at a and rb at b. */
function bar(a, b, ra, rb, color, seg = 8) {
  _a.fromArray(a);
  _b.fromArray(b);
  const len = _a.distanceTo(_b);
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1);
  _q.setFromUnitVectors(_up, _b.clone().sub(_a).normalize());
  _e.setFromQuaternion(_q);
  return part(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, _e.x, _e.y, _e.z);
}

/** A round tube through points (arrays). */
function tube(points, r, color, seg = 24, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return part(new THREE.TubeGeometry(curve, seg, r, radial, false), color);
}

function standard(opts) {
  return new THREE.MeshStandardMaterial(opts);
}

function meshOf(parts, material, name) {
  const m = new THREE.Mesh(mergeParts(parts), material);
  m.name = name;
  m.castShadow = true;
  return m;
}

/* ------------------------------------------------------------------ */
/* A reindeer                                                           */
/* ------------------------------------------------------------------ */
/** Leg pivots in the reindeer's own frame (feet at y 0, -Z forward): [x, y, z], and the two bone lengths. */
export const LEGS = {
  fore: { pivot: [0.14, 0.86, -0.42], upper: 0.42, lower: 0.44, rest: [0.05, -0.05] },
  hind: { pivot: [0.14, 0.865, 0.5], upper: 0.45, lower: 0.45, rest: [-0.35, 0.55] },
};

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
/**
 * A caribou's coat, painted by where on the animal a vertex is (its own frame, feet at y 0): the back
 * darkest, the flank brown, the belly and the underside of the neck paler, a cream patch round the tail.
 */
function coat(g) {
  const p = g.attributes.position;
  const c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const z = p.getZ(i);
    _c1.setHex(FUR);
    const back = smooth(1.02, 1.2, y) * (z > -0.55 ? 1 : 0.4);
    _c1.lerp(_c2.setHex(FUR_DARK), back * 0.85);
    const belly = z > -0.55 ? smooth(0.86, 0.68, y) : 0;
    _c1.lerp(_c2.setHex(FUR_BELLY), belly);
    // Under the neck: the pale mane (the neck's own axis runs from y 1.0 at z -0.58 up to 1.44 at -0.98).
    const under = 1.0 + (-0.58 - z) * 1.1 - y;
    const mane = z < -0.56 && z > -1.02 ? smooth(-0.02, 0.07, under) : 0;
    _c1.lerp(_c2.setHex(FUR_PALE), mane * 0.8);
    const rump = smooth(0.72, 0.83, z) * smooth(0.82, 0.94, y);
    _c1.lerp(_c2.setHex(FUR_PALE), rump * 0.9);
    c.setXYZ(i, _c1.r, _c1.g, _c1.b);
  }
  return g;
}

/** The trunk, chest to rump: z, half-width, the line of the back, the line of the belly (its own frame, feet at y 0). */
export const TRUNK = [
  [-0.66, 0.06, 1.0, 0.84],
  [-0.58, 0.17, 1.12, 0.68],
  [-0.42, 0.235, 1.2, 0.6],
  [-0.18, 0.25, 1.165, 0.61],
  [0.12, 0.25, 1.15, 0.67],
  [0.38, 0.24, 1.17, 0.74],
  [0.6, 0.22, 1.165, 0.74],
  [0.76, 0.14, 1.1, 0.82],
  [0.83, 0.04, 1.03, 0.92],
];

/** One skin over the stations: a deep chest, a tucked flank, a round rump. */
function trunkGeometry(around = 10) {
  const pos = [];
  for (const [z, w, top, bot] of TRUNK) {
    // Widest a little above the middle, as a deer's barrel is.
    const yc = bot + (top - bot) * 0.56;
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      const c = Math.cos(a);
      pos.push(Math.sin(a) * w, yc + c * (c > 0 ? top - yc : yc - bot), z);
    }
  }
  const idx = [];
  for (let i = 0; i < TRUNK.length - 1; i++) {
    for (let k = 0; k < around; k++) {
      const a = i * around + k;
      const b = i * around + ((k + 1) % around);
      idx.push(a, a + around, b + around, a, b + around, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The body of one reindeer: fur, antlers and leather in one mesh's parts; the brass in another's. */
function reindeerParts(lantern) {
  const P = prims();
  const fur = [];
  const brass = [];
  // The trunk in one skin, then the coat's colours over it.
  fur.push(coat(part(trunkGeometry(), FUR)));
  fur.push(part(P.ballLo, FUR_PALE, 0, 1.0, 0.82, 0.5, 0, 0, 0.04, 0.075, 0.035)); // tail
  // Shoulders and haunches: the muscle the legs hang from.
  for (const s of [-1, 1]) {
    fur.push(coat(part(P.ballLo, FUR, s * 0.15, 0.9, -0.42, 0, 0, 0, 0.1, 0.2, 0.15)));
    fur.push(coat(part(P.ballLo, FUR, s * 0.145, 0.93, 0.47, 0, 0, 0, 0.11, 0.22, 0.2)));
  }
  // Neck, and the pale mane hanging under it.
  fur.push(coat(bar([0, 1.0, -0.56], [0, 1.44, -0.98], 0.165, 0.1, FUR, 10)));
  fur.push(part(P.ballLo, FUR_PALE, 0, 1.08, -0.74, 0.75, 0, 0, 0.08, 0.22, 0.09));
  // Head: the skull, a long muzzle, a dark nose pad, ears, eyes.
  fur.push(part(P.ball, FUR, 0, 1.5, -1.07, 0.25, 0, 0, 0.095, 0.105, 0.15));
  fur.push(bar([0, 1.48, -1.13], [0, 1.4, -1.38], 0.078, 0.052, FUR, 10));
  fur.push(part(P.ball, FUR_PALE, 0, 1.385, -1.36, 0, 0, 0, 0.05, 0.04, 0.05));
  fur.push(part(P.ball, NOSE, 0, 1.405, -1.4, 0, 0, 0, 0.04, 0.034, 0.03));
  for (const s of [-1, 1]) {
    fur.push(part(P.cone, FUR, s * 0.115, 1.57, -0.99, 0.2, 0, -s * 1.05, 0.034, 0.13, 0.022));
    fur.push(part(P.ballLo, NOSE, s * 0.082, 1.525, -1.13, 0, 0, 0, 0.016, 0.018, 0.016));
  }
  // Antlers: a main beam sweeping back, up and forward again, three tines off it and a brow tine.
  for (const s of [-1, 1]) {
    const beam = [
      [s * 0.055, 1.59, -1.02], [s * 0.13, 1.8, -0.9], [s * 0.26, 2.04, -0.8], [s * 0.35, 2.26, -0.9], [s * 0.34, 2.4, -1.1],
    ];
    fur.push(tube(beam, 0.016, ANTLER, 14, 5));
    fur.push(bar([s * 0.2, 1.93, -0.84], [s * 0.27, 2.0, -0.62], 0.012, 0.005, ANTLER, 5));
    fur.push(bar([s * 0.31, 2.15, -0.84], [s * 0.43, 2.3, -0.72], 0.012, 0.005, ANTLER, 5));
    fur.push(bar([s * 0.35, 2.3, -0.96], [s * 0.45, 2.46, -0.98], 0.011, 0.005, ANTLER, 5));
    fur.push(bar([s * 0.34, 2.4, -1.1], [s * 0.3, 2.47, -1.26], 0.011, 0.005, ANTLER, 5));
    fur.push(tube([[s * 0.06, 1.6, -1.04], [s * 0.085, 1.67, -1.17], [s * 0.075, 1.74, -1.27]], 0.011, ANTLER, 6, 5));
  }
  // Harness: a collar round the base of the neck, a girth, a strap along the back, a saddle cloth.
  const collar = new THREE.TorusGeometry(0.2, 0.036, 5, 12);
  fur.push(part(collar, LEATHER, 0, 1.03, -0.63, 0.82, 0, 0, 1, 1.12, 1));
  const girth = new THREE.TorusGeometry(0.265, 0.02, 4, 12);
  fur.push(part(girth, LEATHER, 0, 0.895, -0.22, 0, 0, 0, 0.94, 1.14, 1));
  fur.push(bar([0, 1.205, -0.5], [0, 1.19, -0.22], 0.016, 0.016, LEATHER, 4));
  // The saddle cloth: draped over the back and a third of the way down each flank.
  const drape = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true, Math.PI - 1.2, 2.4);
  drape.rotateX(Math.PI / 2);
  fur.push(part(drape, CLOTH, 0, 0.9, 0.02, 0, 0, 0, 0.262, 0.278, 0.3));
  // Brass: the bells along the collar's lower arc, the girth's buckles, the cloth's trim.
  for (let i = -3; i <= 3; i++) {
    const a = (i / 3) * 1.15;
    // On the collar's own ring (radius 0.2, tilted 0.82 about X), lower half.
    const x = Math.sin(a) * 0.2;
    const yy = -Math.cos(a) * 0.2 * 1.12;
    const y = 1.03 + yy * Math.cos(0.82) - 0.035;
    const z = -0.63 + yy * Math.sin(0.82) - 0.03;
    brass.push(part(P.ballLo, BRASS, x, y, z, 0, 0, 0, 0.03, 0.03, 0.03));
  }
  for (const s of [-1, 1]) {
    brass.push(part(P.box, BRASS, s * 0.252, 0.93, -0.22, 0, 0, 0, 0.012, 0.05, 0.04));
    // The cloth's gilt hem, each side.
    brass.push(bar([s * 0.247, 1.0, -0.13], [s * 0.247, 1.0, 0.17], 0.008, 0.008, BRASS, 4));
  }
  if (lantern) {
    // A small brass lantern on the collar: a frame, a cap, a ring; the glass is its own mesh (built by the caller).
    brass.push(part(P.cyl, BRASS, 0, 0.71, -0.75, 0, 0, 0, 0.05, 0.012, 0.05));
    brass.push(part(P.cyl, BRASS, 0, 0.6, -0.75, 0, 0, 0, 0.05, 0.012, 0.05));
    brass.push(part(P.cone, BRASS, 0, 0.735, -0.75, 0, 0, 0, 0.05, 0.04, 0.05));
    for (const [x, z] of [[0.04, 0.04], [-0.04, 0.04], [0.04, -0.04], [-0.04, -0.04]]) brass.push(bar([x, 0.6, -0.75 + z], [x, 0.71, -0.75 + z], 0.005, 0.005, BRASS, 4));
    brass.push(bar([0, 0.755, -0.75], [0, 0.81, -0.72], 0.005, 0.005, BRASS, 4));
  }
  return { fur, brass };
}

/** The upper and lower leg, hanging down from their joints, for the two instanced meshes. */
function legGeometries() {
  const P = prims();
  const up = (L, r0, r1) => {
    const g = new THREE.CylinderGeometry(r1, r0, L, 6, 1);
    g.translate(0, -L / 2, 0);
    return g;
  };
  // One geometry serves fore and hind (the lengths differ by 3 cm; the matrix scales Y).
  const upper = mergeParts([
    part(up(1, 0.082, 0.046), FUR, 0, 0, 0),
    part(P.ballLo, FUR, 0, -0.04, 0, 0, 0, 0, 0.085, 0.1, 0.095),
  ]);
  const lower = mergeParts([
    part(up(0.62, 0.04, 0.03), FUR_DARK, 0, 0, 0),
    part(up(0.3, 0.031, 0.034), FUR_PALE, 0, -0.62, 0),
    part(P.ballLo, FUR_DARK, 0, 0, 0, 0, 0, 0, 0.046, 0.05, 0.046), // the knee
    part(up(0.085, 0.036, 0.05), HOOF, 0, -0.915, -0.006),
  ]);
  return { upper, lower };
}

/* ------------------------------------------------------------------ */
/* The sleigh                                                           */
/* ------------------------------------------------------------------ */
/** Hull stations, rear to front: z, floor y, rim y, half-width at the floor, half-width at the rim. */
export const HULL = [
  [1.62, -0.36, 0.84, 0.42, 0.5],
  [1.48, -0.5, 0.9, 0.46, 0.56],
  [1.1, -0.52, 0.66, 0.5, 0.6],
  [0.75, -0.52, 0.34, 0.5, 0.6],
  [0.3, -0.52, 0.14, 0.5, 0.59],
  [-0.25, -0.52, 0.08, 0.5, 0.58],
  [-0.8, -0.5, 0.2, 0.46, 0.55],
  [-1.2, -0.37, 0.42, 0.4, 0.5],
  [-1.44, -0.06, 0.6, 0.34, 0.44],
  [-1.5, 0.3, 0.74, 0.3, 0.4],
  [-1.39, 0.6, 0.86, 0.28, 0.38],
  [-1.2, 0.78, 0.9, 0.26, 0.36],
];

/** The stations, with `sub` more between each pair on a smooth curve through them. */
function hullStations(sub = 4) {
  const out = [];
  const n = HULL.length;
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < n - 1; i++) {
    const A = HULL[Math.max(0, i - 1)];
    const B = HULL[i];
    const C = HULL[i + 1];
    const D = HULL[Math.min(n - 1, i + 2)];
    for (let k = 0; k < sub; k++) out.push(B.map((_, q) => cr(A[q], B[q], C[q], D[q], k / sub)));
  }
  out.push(HULL[n - 1].slice());
  return out;
}

function hullGeometry() {
  // Each station's section: rim, down the bowed side, the floor edge, the keel, and back up the other side.
  const SIDE = 5;
  const ring = (st) => {
    const [z, yf, yr, wf, wr] = st;
    const side = (s) => {
      const out = [];
      for (let k = 0; k <= SIDE; k++) {
        const t = k / SIDE;
        // Bowed outward a little, and turned in to the floor: a tub, not a box.
        const w = wr + (wf - wr) * t * t + 0.04 * Math.sin(Math.PI * t);
        out.push([s * w, yr + (yf - yr) * t, z]);
      }
      return out;
    };
    return [...side(-1), [0, yf - 0.015, z], ...side(1).reverse()];
  };
  const rings = hullStations().map(ring);
  const n = rings[0].length;
  const pos = [];
  for (const r of rings) for (const p of r) pos.push(...p);
  const idx = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = (i + 1) * n + j;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The back panel, flat (its own vertices, so the tub's shading does not bend round onto it).
  const r0 = rings[0];
  const back = [];
  for (let j = 1; j < n - 1; j++) back.push(...r0[0], ...r0[j], ...r0[j + 1]);
  const gb = new THREE.BufferGeometry();
  gb.setAttribute('position', new THREE.BufferAttribute(new Float32Array(back), 3));
  gb.computeVertexNormals();
  return [g, gb];
}

/** A runner's centre line (side view: z, y), ground to scroll. */
const RUNNER = [
  [1.95, -0.8], [1.7, -0.925], [1.2, -0.941], [0, -0.941], [-1.2, -0.941], [-1.6, -0.9], [-1.86, -0.72], [-2.0, -0.42], [-1.97, -0.1], [-1.82, 0.12], [-1.62, 0.2], [-1.5, 0.12],
];

function sleighParts(paint = COAT) {
  const P = prims();
  const lacquer = hullGeometry().map((g) => part(g, paint));
  const wood = [];
  const brass = [];
  // Rim trim, both sides, across the back and the dash's lip.
  for (const s of [-1, 1]) {
    brass.push(tube(hullStations(2).map((h) => [s * (h[4] + 0.012), h[2] + 0.012, h[0]]), 0.024, BRASS, 60, 6));
    // A gilt line along the flank.
    brass.push(tube(HULL.slice(1, 10).map((h) => [s * ((h[3] + h[4]) / 2 + 0.045), h[1] + (h[2] - h[1]) * 0.42, h[0]]), 0.011, BRASS, 30, 5));
  }
  const b0 = HULL[0];
  const bN = HULL[HULL.length - 1];
  brass.push(bar([-b0[4], b0[2] + 0.012, b0[0]], [b0[4], b0[2] + 0.012, b0[0]], 0.024, 0.024, BRASS, 6));
  brass.push(bar([-bN[4], bN[2] + 0.012, bN[0]], [bN[4], bN[2] + 0.012, bN[0]], 0.026, 0.026, BRASS, 6));
  // Runners, their struts and the cross braces.
  for (const s of [-1, 1]) {
    brass.push(tube(RUNNER.map(([z, y]) => [s * 0.62, y, z]), 0.028, BRASS, 48, 6));
    for (const z of [1.25, 0.25, -0.85]) brass.push(bar([s * 0.62, -0.94, z], [s * 0.5, -0.5, z], 0.018, 0.018, BRASS, 5));
    brass.push(bar([s * 0.62, -0.5, -1.86 + 0.4], [s * 0.44, -0.1, -1.44], 0.014, 0.014, BRASS, 5));
  }
  for (const z of [1.25, -0.85]) brass.push(bar([-0.62, -0.9, z], [0.62, -0.9, z], 0.014, 0.014, BRASS, 5));
  // The floor boards, the bench and its back board.
  wood.push(part(P.box, WOOD, 0, -0.5, 0.1, 0, 0, 0, 0.96, 0.03, 2.5));
  wood.push(part(P.box, WOOD, 0, -0.31, 0.47, 0, 0, 0, 1.0, 0.38, 0.5));
  wood.push(part(P.box, WOOD, 0, 0.0, 0.76, -0.12, 0, 0, 1.02, 0.56, 0.05));
  wood.push(part(P.box, CUSHION, 0, -0.09, 0.45, 0, 0, 0, 0.96, 0.09, 0.48));
  wood.push(part(P.box, CUSHION, 0, 0.1, 0.72, -0.12, 0, 0, 0.92, 0.3, 0.05));
  // The foot board under the dash.
  wood.push(part(P.box, WOOD, 0, -0.4, -0.9, 0.5, 0, 0, 0.8, 0.03, 0.5));
  // The pole the gang line runs from.
  wood.push(bar([0, -0.42, -1.3], [0, -0.2, -2.6], 0.03, 0.022, WOOD, 6));
  return { lacquer, wood, brass };
}

function sackParts() {
  const P = prims();
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Lumps (what is inside), and gathered in towards the tie at the top.
    const lump = 1 + 0.07 * Math.sin(x * 5.1 + 1.3) * Math.sin(y * 4.3 + 0.4) + 0.06 * Math.sin(z * 6.2 + x * 2.1);
    const neck = y > 0.55 ? 1 - (y - 0.55) * 1.25 : 1;
    p.setXYZ(i, x * lump * neck, y * (y < 0 ? 0.82 : 1), z * lump * neck);
  }
  g.computeVertexNormals();
  const cloth = [part(g, SACK, 0, 0.36, 1.14, 0.1, 0, 0, 0.47, 0.62, 0.4)];
  // The gathered mouth, tied with a cord; three wrapped presents showing.
  cloth.push(part(P.cone, SACK, 0, 1.02, 1.2, Math.PI, 0, 0, 0.17, 0.16, 0.15));
  cloth.push(part(new THREE.TorusGeometry(0.085, 0.016, 5, 12), BRASS, 0, 0.93, 1.19, Math.PI / 2 + 0.1, 0, 0));
  const gift = (x, y, z, sx, sy, sz, col, rib, ry) => {
    cloth.push(part(P.box, col, x, y, z, 0.15, ry, 0.1, sx, sy, sz));
    cloth.push(part(P.box, rib, x, y, z, 0.15, ry, 0.1, sx * 1.02, sy * 1.02, sz * 0.16));
    cloth.push(part(P.box, rib, x, y, z, 0.15, ry, 0.1, sx * 0.16, sy * 1.02, sz * 1.02));
  };
  gift(-0.27, 0.5, 0.86, 0.26, 0.2, 0.22, 0x1f4a7a, 0xd8d8d0, 0.4);
  gift(0.28, 0.42, 0.9, 0.22, 0.26, 0.2, 0x1f5a34, BRASS, -0.3);
  gift(0.02, 0.2, 1.52, 0.3, 0.16, 0.14, 0xe9e4d6, CLOTH, 0.1);
  return cloth;
}

/* ------------------------------------------------------------------ */
/* The driver                                                           */
/* ------------------------------------------------------------------ */
function buildDriver() {
  const P = prims();
  const person = createPerson({ outfit: 'passenger', seed: 3, skin: 0xe6b796, hair: 0xf1efe8, shirt: COAT, trousers: COAT });
  const rig = person.userData.rig;
  const add = (to, parts) => {
    const m = new THREE.Mesh(mergeParts(parts), personMaterial());
    m.castShadow = true;
    to.add(m);
    return m;
  };
  // The coat: a full belly, its skirt over the lap, white fur down the front, at the hem and the collar, a belt.
  add(rig.chest, [
    part(P.ball, COAT, 0, 0.2, -0.03, 0, 0, 0, 0.235, 0.27, 0.2),
    part(P.ball, COAT, 0, 0.42, 0, 0, 0, 0, 0.225, 0.16, 0.15),
    part(P.cyl, COAT, 0, -0.02, -0.02, 0, 0, 0, 0.24, 0.2, 0.2),
    part(P.box, FUR_WHITE, 0, 0.2, -0.2, 0.06, 0, 0, 0.07, 0.56, 0.05),
    part(P.cyl, FUR_WHITE, 0, -0.13, -0.02, 0, 0, 0, 0.255, 0.07, 0.215),
    part(P.cyl, FUR_WHITE, 0, 0.54, 0, 0, 0, 0, 0.13, 0.06, 0.12),
    part(P.cyl, 0x17140f, 0, 0.08, -0.025, 0, 0, 0, 0.243, 0.06, 0.205),
    part(P.box, BRASS, 0, 0.08, -0.225, 0, 0, 0, 0.075, 0.075, 0.02),
  ]);
  // The head: a beard and moustache, brows, the hat with its band and bobble.
  add(rig.head, [
    part(P.ball, FUR_WHITE, 0, -0.1, -0.075, 0.2, 0, 0, 0.135, 0.15, 0.1),
    part(P.ball, FUR_WHITE, 0, -0.2, -0.085, 0, 0, 0, 0.095, 0.12, 0.075),
    part(P.ball, FUR_WHITE, -0.045, -0.04, -0.145, 0, 0, 0.25, 0.05, 0.022, 0.02),
    part(P.ball, FUR_WHITE, 0.045, -0.04, -0.145, 0, 0, -0.25, 0.05, 0.022, 0.02),
    part(P.ball, FUR_WHITE, -0.052, 0.058, -0.138, 0, 0, -0.15, 0.03, 0.01, 0.012),
    part(P.ball, FUR_WHITE, 0.052, 0.058, -0.138, 0, 0, 0.15, 0.03, 0.01, 0.012),
    part(P.ball, 0xe0a58a, 0, -0.005, -0.152, 0, 0, 0, 0.024, 0.024, 0.024),
    part(P.ball, FUR_WHITE, 0, 0.0, 0.05, 0, 0, 0, 0.16, 0.14, 0.13), // hair at the back and sides
    part(P.cyl, FUR_WHITE, 0, 0.1, 0.005, -0.1, 0, 0, 0.168, 0.06, 0.168),
    part(P.cone, COAT, 0, 0.23, 0.04, -0.45, 0, 0, 0.15, 0.3, 0.15),
    part(P.cone, COAT, 0, 0.3, 0.17, -1.5, 0, 0, 0.075, 0.2, 0.075),
    part(P.ball, FUR_WHITE, 0, 0.27, 0.29, 0, 0, 0, 0.05, 0.05, 0.05),
  ]);
  // Sleeves with fur cuffs and dark mittens; trousers into black boots with a fur top.
  for (const a of rig.arms) {
    add(a.arm, [part(P.cyl, COAT, 0, -0.14, 0, 0, 0, 0, 0.068, 0.3, 0.068)]);
    add(a.elbow, [
      part(P.cyl, COAT, 0, -0.1, 0, 0, 0, 0, 0.06, 0.2, 0.06),
      part(P.cyl, FUR_WHITE, 0, -0.215, 0, 0, 0, 0, 0.068, 0.05, 0.068),
      part(P.ball, 0x1c1a17, 0, -0.275, 0, 0, 0, 0, 0.056, 0.065, 0.056),
    ]);
  }
  for (const L of rig.legs) {
    add(L.leg, [part(P.cyl, COAT, 0, -0.2, 0, 0, 0, 0, 0.09, 0.4, 0.09)]);
    add(L.knee, [
      part(P.cyl, 0x17140f, 0, -0.26, 0, 0, 0, 0, 0.076, 0.24, 0.076),
      part(P.box, 0x17140f, 0, -0.39, -0.05, 0, 0, 0, 0.13, 0.1, 0.28),
      part(P.cyl, FUR_WHITE, 0, -0.13, 0, 0, 0, 0, 0.084, 0.05, 0.084),
    ]);
  }
  // Seated: thighs forward along the bench, shins down to the foot board, the hands forward on the reins.
  for (const L of rig.legs) {
    L.leg.rotation.set(1.42, 0, L.side * 0.1);
    L.knee.rotation.set(-1.15, 0, 0);
  }
  for (const a of rig.arms) {
    a.arm.rotation.set(0.75, 0, a.side * 0.1);
    a.elbow.rotation.set(0.75, 0, 0);
  }
  rig.chest.rotation.x = 0.04;
  person.userData.driver = true;
  return person;
}

/* ------------------------------------------------------------------ */
/* The effects' textures                                                */
/* ------------------------------------------------------------------ */
/** A canvas texture painted by `paint(g, w, h)`; null where there is no canvas (Node). */
function canvasTexture(w, h, paint) {
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g || !g.createLinearGradient) return null;
    paint(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    // v = 0 is the canvas's first row: the gradients below read nose to tail as they are written.
    t.flipY = false;
    return t;
  } catch (e) {
    return null;
  }
}

/** u runs round, v along: an alpha that swells in from nothing and fades out again (no edge anywhere). */
function bandTexture(stops) {
  return canvasTexture(8, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of stops) grad.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

/** The trail: soft along and across, with large blurred flecks of snow baked in (they never move against the wake). */
function trailTexture() {
  return canvasTexture(128, 512, (g, w, h) => {
    const along = g.createLinearGradient(0, 0, 0, h);
    along.addColorStop(0, 'rgba(255,255,255,0)');
    along.addColorStop(0.06, 'rgba(255,255,255,0.95)');
    along.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    along.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = along;
    g.fillRect(0, 0, w, h);
    // Across: nothing at either edge.
    g.globalCompositeOperation = 'destination-in';
    const across = g.createLinearGradient(0, 0, w, 0);
    across.addColorStop(0, 'rgba(255,255,255,0)');
    across.addColorStop(0.5, 'rgba(255,255,255,1)');
    across.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = across;
    g.fillRect(0, 0, w, h);
    // Flecks: wide and faint (a fifth brighter than the wake under them at most).
    g.globalCompositeOperation = 'source-atop';
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 46; i++) {
      const x = w * (0.2 + 0.6 * rnd());
      const y = h * (0.04 + 0.8 * rnd());
      const r = 5 + 9 * rnd();
      const dot = g.createRadialGradient(x, y, 0, x, y, r);
      dot.addColorStop(0, 'rgba(255,255,255,0.2)');
      dot.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = dot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

/** A body of revolution along Z from [z, r] pairs (z from the nose back), v = 0 at the nose. */
function revolve(profile, radial = 20) {
  const pts = profile.map(([z, r]) => new THREE.Vector2(r, -z));
  const g = new THREE.LatheGeometry(pts, radial);
  // Lathe turns about Y with y = -z: lay it along Z, nose to -Z.
  g.rotateX(-Math.PI / 2);
  return g;
}

/* ------------------------------------------------------------------ */
/* The whole thing                                                      */
/* ------------------------------------------------------------------ */
const _m4 = new THREE.Matrix4();
const _m4b = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();

/** The hull's lacquer for a Hangar paint: its base colour (the house scheme is the sleigh's own red); the brass and the driver stay as they are. */
function lacquerOf(livery) {
  const base = livery && typeof livery === 'object' ? livery.base : typeof livery === 'string' ? livery : null;
  if (base == null) return COAT;
  try {
    return new THREE.Color(base).getHex();
  } catch (e) {
    return COAT;
  }
}

export function buildSleigh(type, livery = null) {
  const S = (type && type.shape) || {};
  const root = new THREE.Group();
  root.name = 'aircraft:sleigh';
  root.scale.setScalar(S.scale || 1);

  const furMat = standard({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  furMat.name = 'sleigh:fur';
  const brassMat = standard({ vertexColors: true, roughness: 0.32, metalness: 0.85 });
  brassMat.name = 'sleigh:brass';
  const lacquerMat = standard({ vertexColors: true, roughness: 0.22, metalness: 0.05, side: THREE.DoubleSide });
  lacquerMat.name = 'sleigh:lacquer';
  const woodMat = standard({ vertexColors: true, roughness: 0.75, metalness: 0 });
  woodMat.name = 'sleigh:wood';
  const clothMat = standard({ vertexColors: true, roughness: 0.95, metalness: 0 });
  clothMat.name = 'sleigh:cloth';

  /* ---- the sleigh ---- */
  const sleigh = new THREE.Group();
  sleigh.name = 'sleigh';
  root.add(sleigh);
  const sp = sleighParts(lacquerOf(livery));
  sleigh.add(meshOf(sp.lacquer, lacquerMat, 'sleigh:hull'));
  sleigh.add(meshOf(sp.wood, woodMat, 'sleigh:boards'));
  sleigh.add(meshOf(sp.brass, brassMat, 'sleigh:runners'));
  sleigh.add(meshOf(sackParts(), clothMat, 'sleigh:sack'));

  /* ---- the driver ---- */
  const rider = new THREE.Group();
  rider.name = 'sleigh:driver';
  const person = buildDriver();
  // Hips on the cushion: the rig's body sits HIP_Y (0.845) above the person's feet.
  person.position.set(0, -0.045 + 0.09 - 0.845, 0.42);
  rider.add(person);
  sleigh.add(rider);
  const rig = person.userData.rig;

  /* ---- the team ---- */
  const team = new THREE.Group();
  team.name = 'sleigh:team';
  root.add(team);
  const P = prims();
  const lg = legGeometries();
  const upperLegs = new THREE.InstancedMesh(lg.upper, furMat, TEAM * 4);
  const lowerLegs = new THREE.InstancedMesh(lg.lower, furMat, TEAM * 4);
  for (const m of [upperLegs, lowerLegs]) {
    m.castShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    team.add(m);
  }
  upperLegs.name = 'sleigh:legs:upper';
  lowerLegs.name = 'sleigh:legs:lower';
  const plain = reindeerParts(false);
  const furGeo = mergeParts(plain.fur);
  const brassGeo = mergeParts(plain.brass);
  const deer = [];
  let lanternGlass = null;
  let glow = null;
  for (let p = 0; p < PAIR_Z.length; p++) {
    for (const s of [-1, 1]) {
      const i = deer.length;
      const g = new THREE.Group();
      g.name = `reindeer:${i}`;
      // A little taller or shorter each, so they are eight animals and not one stamped out.
      const k = 0.96 + 0.07 * (((i * 37) % 8) / 7);
      g.scale.setScalar(k);
      const base = new THREE.Vector3(s * PAIR_X, GROUND_Y, PAIR_Z[p]);
      g.position.copy(base);
      const lead = p === PAIR_Z.length - 1 && s === -1;
      const body = new THREE.Mesh(furGeo, furMat);
      body.name = 'reindeer:body';
      body.castShadow = true;
      g.add(body);
      if (lead) {
        g.add(meshOf(reindeerParts(true).brass, brassMat, 'reindeer:brass'));
        // The lantern's glass: a warm, steady light (never the nose).
        lanternGlass = new THREE.Mesh(P.cyl, new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb45a, emissiveIntensity: 1.6, roughness: 0.4 }));
        lanternGlass.name = 'sleigh:lantern';
        lanternGlass.scale.set(0.04, 0.1, 0.04);
        lanternGlass.position.set(0, 0.655, -0.75);
        g.add(lanternGlass);
      } else {
        const b = new THREE.Mesh(brassGeo, brassMat);
        b.name = 'reindeer:brass';
        g.add(b);
      }
      team.add(g);
      deer.push({ group: g, base, k, side: s, pair: p, phase: ((i * 0.37) % 1) * 0.5 });
    }
  }
  // The harness between them: a gang line from the pole to the leaders, a swingletree behind each pair and
  // two traces from it to each girth; the reins from the driver's hands to the wheel pair's collars.
  const lines = [];
  const lineY = GROUND_Y + 0.8;
  lines.push(bar([0, -0.2, -2.6], [0, lineY, PAIR_Z[0] + 0.95], 0.014, 0.014, LEATHER, 5));
  lines.push(bar([0, lineY, PAIR_Z[0] + 0.95], [0, lineY, PAIR_Z[PAIR_Z.length - 1] + 0.95], 0.014, 0.014, LEATHER, 5));
  for (const z of PAIR_Z) {
    lines.push(bar([-PAIR_X, lineY, z + 0.95], [PAIR_X, lineY, z + 0.95], 0.02, 0.02, WOOD, 5));
    for (const s of [-1, 1]) {
      for (const o of [-1, 1]) lines.push(bar([s * PAIR_X + o * 0.24, lineY, z + 0.95], [s * PAIR_X + o * 0.275, GROUND_Y + 0.93, z - 0.2], 0.011, 0.011, LEATHER, 4));
      // The neck strap from the collar to the gang line.
      lines.push(bar([s * (PAIR_X - 0.2), GROUND_Y + 0.95, z - 0.62], [0, lineY, z - 0.3], 0.01, 0.01, LEATHER, 4));
    }
  }
  for (const s of [-1, 1]) {
    lines.push(tube([[s * 0.2, 0.2, -0.28], [s * 0.3, 0.32, -1.6], [s * 0.42, 0.24, -2.9], [s * (PAIR_X - 0.12), GROUND_Y + 1.2, PAIR_Z[0] - 0.5]], 0.011, LEATHER, 16, 4));
  }
  const harness = meshOf(lines, woodMat, 'sleigh:harness');
  team.add(harness);

  /* ---- the lantern's glow, the vapour, the sheath, the trail ---- */
  const fx = new THREE.Group();
  fx.name = 'sleigh:fx';
  root.add(fx);
  const soft = (map, color, blending) =>
    new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: blending || THREE.NormalBlending, fog: false });
  // Vapour: a collar round the middle of the team, widening aft.
  const vapMat = soft(bandTexture([[0, 0], [0.25, 0.75], [0.6, 0.35], [1, 0]]), 0xf4f8fc);
  vapMat.name = 'sleigh:vapour';
  const vapour = new THREE.Mesh(revolve([[0, 1.25], [0.7, 1.7], [1.8, 2.3], [3.2, 2.9]], 24), vapMat);
  vapour.name = 'sleigh:vapourCone';
  vapour.position.set(0, -0.1, -8.0);
  vapour.renderOrder = 2;
  vapour.visible = false;
  fx.add(vapour);
  // Sheath: a blunt bow ahead of the leaders, sweeping back past the sleigh.
  const sheathMat = soft(bandTexture([[0, 0], [0.03, 0.95], [0.12, 0.6], [0.4, 0.3], [0.75, 0.12], [1, 0]]), 0xffb27a, THREE.AdditiveBlending);
  sheathMat.name = 'sleigh:sheath';
  const sheath = new THREE.Mesh(revolve([[0, 0.02], [0.08, 0.42], [0.3, 0.85], [0.9, 1.4], [2.5, 1.95], [6.0, 2.35], [11.0, 2.5], [15.6, 2.42]], 36), sheathMat);
  sheath.name = 'sleigh:sheathBow';
  sheath.position.set(0, -0.1, PAIR_Z[PAIR_Z.length - 1] - 2.7);
  sheath.renderOrder = 3;
  sheath.visible = false;
  fx.add(sheath);
  // Trail: two crossed ribbons behind the runners, one unit long (scaled by the speed).
  const trailMat = soft(trailTexture(), 0xeef6ff);
  trailMat.name = 'sleigh:trail';
  const trailGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  trailGeo.rotateX(-Math.PI / 2); // flat, v along Z
  trailGeo.translate(0, 0, 0.5); // from the sleigh back
  const trail = new THREE.Group();
  trail.name = 'sleigh:trailWake';
  const flat = new THREE.Mesh(trailGeo, trailMat);
  const upright = new THREE.Mesh(trailGeo, trailMat);
  upright.rotation.z = Math.PI / 2;
  trail.add(flat, upright);
  flat.renderOrder = upright.renderOrder = 3;
  trail.position.set(0, -0.45, 1.6);
  trail.renderOrder = 2;
  trail.visible = false;
  fx.add(trail);
  // The lantern's glow: a small steady sprite.
  const glowTex = canvasTexture(64, 64, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255,220,160,1)');
    r.addColorStop(0.3, 'rgba(255,190,110,0.45)');
    r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  if (glowTex && lanternGlass) {
    glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.name = 'sleigh:lanternGlow';
    glow.scale.setScalar(0.7);
    glow.position.copy(lanternGlass.position);
    lanternGlass.parent.add(glow);
  }

  /* ---- live ---- */
  const G = { phase: 0, hz: 0, trot: 0, gallop: 0, tuck: 0, air: 0 };
  const FX = { vapour: 0, sheath: 0, trail: 0 };
  let teamOn = true;

  /** One leg's two joint angles (radians about X; + swings the hoof forward). */
  function legAngles(def, front, phi, out) {
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    const lift = Math.max(0, c); // the leg folds as it swings forward
    // Standing.
    let a = def.rest[0];
    let b = def.rest[1];
    // Trot: a modest swing, the knee lifting on the way forward.
    const tA = def.rest[0] + 0.3 * s;
    const tB = def.rest[1] + (front ? -0.55 : 0.4) * lift;
    // Gallop: fore legs reach, hind legs drive, long and folded high.
    const gA = def.rest[0] + (front ? 0.2 : -0.05) + 0.7 * s;
    const gB = def.rest[1] + (front ? -1.0 : 0.75) * lift;
    // Tucked: folded up under the body, still.
    const kA = front ? 1.0 : -1.0;
    const kB = front ? -2.1 : 1.9;
    a += (tA - a) * G.trot;
    b += (tB - b) * G.trot;
    a += (gA - a) * G.gallop;
    b += (gB - b) * G.gallop;
    a += (kA - a) * G.tuck;
    b += (kB - b) * G.tuck;
    out[0] = a;
    out[1] = b;
  }
  const _ang = [0, 0];

  function poseTeam() {
    let n = 0;
    for (const d of deer) {
      const phi0 = G.phase + d.phase * Math.PI * 2;
      // The body rides the stride: up and a little nose-up as the fore legs reach.
      const ride = G.gallop * (1 - G.tuck);
      d.group.position.set(d.base.x, d.base.y + 0.05 * ride * Math.sin(phi0 * 1 + 0.6) + 0.012 * G.trot * (1 - G.gallop) * Math.sin(phi0 * 2), d.base.z);
      d.group.rotation.x = 0.045 * ride * Math.sin(phi0 + 1.6) - 0.02 * G.tuck;
      d.group.updateMatrix();
      for (const front of [true, false]) {
        const def = front ? LEGS.fore : LEGS.hind;
        for (const s of [-1, 1]) {
          // Trot: diagonals together. Gallop: the pair nearly together, hind half a stride behind the fore.
          const trotPh = (front ? 0 : Math.PI) + (s < 0 ? 0 : Math.PI);
          const galPh = (front ? 0 : Math.PI * 0.9) + (s < 0 ? 0 : 0.55);
          const phi = phi0 + trotPh + (galPh - trotPh) * G.gallop;
          legAngles(def, front, phi, _ang);
          // upper = deer · T(pivot) · Rx(a) · S(1, upperLen, 1)
          _m4.makeRotationX(_ang[0]);
          _m4.setPosition(_pos.set(s * def.pivot[0], def.pivot[1], def.pivot[2]));
          _m4.premultiply(d.group.matrix);
          _m4b.copy(_m4).scale(_scl.set(1, def.upper, 1));
          upperLegs.setMatrixAt(n, _m4b);
          // lower = upper(unscaled) · T(0, -upperLen, 0) · Rx(b) · S(1, lowerLen, 1)
          _m4b.makeRotationX(_ang[1]);
          _m4b.setPosition(_pos.set(0, -def.upper, 0));
          _m4.multiply(_m4b).scale(_scl.set(1, def.lower, 1));
          lowerLegs.setMatrixAt(n, _m4);
          n++;
        }
      }
    }
    upperLegs.instanceMatrix.needsUpdate = true;
    lowerLegs.instanceMatrix.needsUpdate = true;
  }
  team.updateMatrix();
  poseTeam();

  root.userData.sleigh = sleigh;
  root.userData.team = team;
  root.userData.rider = rider;
  root.userData.person = person;
  root.userData.deer = deer;
  root.userData.isSleigh = true;
  // Where the body is (the sleigh, not the team): getting out is beside the bench (features/staff/jobs.js planeProfile).
  root.userData.fuselage = { nose: -2.05, tail: 1.97, halfWidth: 0.65, bottom: GROUND_Y, top: 0.92 };
  // It leaves its own wake: no smoke tank (features/fun.js).
  root.userData.ownTrail = true;
  // Very fast and low, the ground under it streams (features/speed-blur.js).
  root.userData.speedBlur = true;
  let riderOn = true;
  let eyes = false;
  const seat = () => {
    rider.visible = riderOn && !eyes && teamOn;
  };
  root.userData.setRider = (on) => {
    riderOn = !!on;
    seat();
  };
  // Looked out of (the cockpit view): the driver is not drawn in front of his own eyes.
  root.userData.setEyes = (on) => {
    eyes = !!on;
    seat();
  };
  // A wreck is an empty sleigh: no team, no harness, nobody on the bench.
  root.userData.setTeam = (on) => {
    teamOn = !!on;
    team.visible = teamOn;
    seat();
    if (!teamOn) vapour.visible = sheath.visible = trail.visible = false;
  };
  root.userData.gait = () => ({ ...G });
  root.userData.effects = () => ({ ...FX });

  root.userData.update = (dt, ac = {}, weather = {}) => {
    dt = Math.max(0, Math.min(0.1, dt || 0));
    const v = ac.vel && ac.vel.isVector3 ? ac.vel.length() : 0;
    const alt = ac.pos && ac.pos.isVector3 ? ac.pos.y : 0;
    const M = v / speedOfSound(alt);
    const ground = ac.onGround !== false;
    const wreck = !!ac.crashed;
    // ---- the gait ----
    G.air += ((ground ? 0 : 1) - G.air) * Math.min(1, dt * 2.5);
    const move = smooth(0.3, 3, v);
    G.tuck = smooth(TUCK[0], TUCK[1], M);
    G.trot = wreck ? 0 : move;
    G.gallop = wreck ? 0 : Math.max(G.air * smooth(12, 30, v), smooth(22, 40, v));
    G.hz = wreck ? 0 : Math.min(GAIT_HZ_MAX, (0.9 + v / 22) * move) * (1 - G.tuck);
    G.phase = (G.phase + dt * G.hz * Math.PI * 2) % (Math.PI * 2);
    if (teamOn) poseTeam();
    // ---- the driver: leans into the turn, the reins give with the stride ----
    const c = ac.controls || {};
    rig.chest.rotation.z += (-(c.roll || 0) * 0.12 - rig.chest.rotation.z) * Math.min(1, dt * 4);
    rig.head.rotation.y += (-(c.roll || 0) * 0.35 - rig.head.rotation.y) * Math.min(1, dt * 4);
    const give = 0.04 * G.gallop * (1 - G.tuck) * Math.sin(G.phase);
    for (const a of rig.arms) a.arm.rotation.x = 0.75 + give;
    // ---- the effects: each a smooth function of the Mach number ----
    const show = teamOn && !wreck;
    FX.vapour = show ? 0.5 * smooth(VAPOUR[0], VAPOUR[1], M) * (1 - smooth(VAPOUR[1], VAPOUR[2], M)) : 0;
    FX.sheath = show ? SHEATH_MAX * smooth(SHEATH[0], SHEATH[1], M) : 0;
    FX.trail = show && !ground ? TRAIL_MAX * smooth(15, 110, v) * (1 - 0.35 * smooth(2, 8, M)) : 0;
    const night = weather && weather.isNight ? 1 : 0;
    vapour.visible = FX.vapour > 0.004;
    if (vapour.visible) vapMat.opacity = FX.vapour;
    sheath.visible = FX.sheath > 0.004;
    if (sheath.visible) {
      sheathMat.opacity = FX.sheath;
      // Hotter as it builds: amber towards a pale rose-white.
      const h = smooth(SHEATH[0], 17, M);
      sheathMat.color.setRGB(1, 0.5 + 0.18 * h, 0.22 + 0.2 * h);
    }
    trail.visible = FX.trail > 0.004;
    if (trail.visible) {
      trailMat.opacity = FX.trail;
      const len = 5 + 70 * smooth(20, 340, v) + 110 * smooth(340, 3000, v);
      trail.scale.set(1.5 + 2.2 * smooth(20, 1500, v), 1.5 + 2.2 * smooth(20, 1500, v), len);
    }
    if (glow) glow.material.opacity = 0.28 + 0.4 * night;
  };

  root.userData.dispose = () => {
    const seen = new Set();
    root.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry) && !Object.values(PR || {}).includes(o.geometry)) {
        seen.add(o.geometry);
        o.geometry.dispose();
      }
    });
    for (const m of [furMat, brassMat, lacquerMat, woodMat, clothMat, vapMat, sheathMat, trailMat]) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  };
  return root;
}
