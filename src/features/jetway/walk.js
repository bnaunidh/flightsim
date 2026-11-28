/**
 * Walking a jet bridge (the owner: "make it so you can also just climb into a
 * airplane via jet bridge"). Fetched by ../jetway-walk.js the first time a
 * walker is upstairs in a terminal with a docked bridge, or steps out of an
 * aeroplane that is on one.
 *
 * ONE BRIDGE AT A TIME. World/apron.js draws every bridge as closed boxes: an
 * instanced tunnel, collars and cab, and a rotunda and link merged into the
 * apron's one mesh. When a walker comes to a gate whose bridge is on an
 * aeroplane's door, THAT bridge's boxes are put away (the instances to
 * nothing, the merged triangles folded up, as terminal/interior.js folds the
 * hall) and a hollow one is stood in its place, drawn from ./shape.js's walls:
 * seen from inside and, through the lounge's glass, from outside. Then the
 * gate door slides. Walk away and the door shuts and every box is put back.
 * A gate with no aeroplane on it never opens.
 *
 * The floor, the walls and the camera's limits go through the terminal's own
 * interior (interior.jetFloor / jetCam, one floor hook), the walls through
 * onFoot's providers, the door at the aeroplane through ./board.js.
 */
import * as THREE from '../../vendor/three.module.js';
import { onFoot } from '../onfoot.js';
import { addInteractSource } from '../interact.js';
import { keyName } from '../../flight/input.js';
import { fromWorld, JET } from '../terminal/plan.js';
import { bridgeShape, pieceSolid, HEAD, CAB_MOUTH, CAB_HW, CAB_BACK, ROT_R, LINK_HW, TUNNEL_HW } from './shape.js';
import * as Board from './board.js';

/** Metres from a gate door, upstairs: the bridge is made ready and the door slides. */
const OPEN_M = 5.5;
/** Vertices of the apron's mesh looked through a frame, finding this bridge's. */
const SCAN = 90000;

const J = {
  sim: null,
  /** The bridge being walked: { I, i, jet, b, shape, key, group, cut, scan, ready, inB }. */
  A: null,
  /** Which gate was last told "no aircraft", so it is said once an approach. */
  told: -1,
  /** A way up from the apron asked for before the bridge was ready. */
  pending: null,
  /** The getting-out that has had its "leave by the jet bridge" said. */
  hinted: null,
  stats: { opened: 0, ejected: 0, up: 0 },
};

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();

/* ------------------------------------------------------------------ */
/* Which bridge, and may it be walked                                  */
/* ------------------------------------------------------------------ */

export function bridgeOf(sim, stand) {
  const list = (sim.apron && sim.apron.bridges) || [];
  return list.find((b) => b.st === stand) || null;
}

/** Hard on an aeroplane's door and staying there. */
function docked(b) {
  return !!(b && b.dock && b.ext === 1 && b.target === 1);
}

/** Whose door a docked bridge is on: 'parked' (the airport's own airliner), 'player', or null (nobody you can board). */
export function whose(sim, b) {
  if (!docked(b)) return null;
  if (b.st.parked) return 'parked';
  if (b.visitor === 'player' && sim.aircraft && sim.aircraft.onGround && !sim.aircraft.crashed) return 'player';
  return null;
}

/**
 * Has the bridge been put somewhere else since the hollow one was built? A
 * hand's width does not count: a stopped aeroplane that creeps a centimetre is
 * docked afresh (apron.js setVisitors), and the door must not shut for that.
 */
function moved(A) {
  const d = A.b.dock;
  const o = A.at;
  if (!d) return true;
  const yaw = Math.atan2(Math.sin(A.b.dockYaw - o.yaw), Math.cos(A.b.dockYaw - o.yaw));
  return Math.hypot(d.x - o.x, d.y - o.y, d.z - o.z) > 0.15 || Math.abs(yaw) > 0.02;
}

/* ------------------------------------------------------------------ */
/* Drawing the inside                                                  */
/* ------------------------------------------------------------------ */

class Sheet {
  constructor() {
    this.p = [];
    this.c = [];
  }

  quad(a, b, c, d, hex, k = 1) {
    _c.set(hex);
    const col = [_c.r * k, _c.g * k, _c.b * k];
    for (const v of [a, b, c, a, c, d]) {
      this.p.push(v[0], v[1], v[2]);
      this.c.push(col[0], col[1], col[2]);
    }
  }

  mesh(mat, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  }
}

const WALL = 0xe3e6e9;
const DADO = 0xc9ced3;
const POST = 0x9299a1;
const CARPET = 0x4c5869;
const CEILING = 0xd9dde0;
const LAMP = 0xffffff;
const BELLOWS = 0x2c3137;

/** The hollow bridge: walls from the shape's pieces, floors and ceilings a room at a time. */
function draw(S, ground) {
  const solid = new Sheet();
  const glass = new Sheet();
  for (const p of S.pieces) {
    if (p.mouth) continue;
    // The light is from above and a little to one side: enough to tell one wall from the next.
    const k = 0.86 + 0.12 * Math.abs(p.nx);
    const at = (h0, h1, sheet, hex, kk = k) => sheet.quad([p.x0, p.y0 + h0, p.z0], [p.x1, p.y1 + h0, p.z1], [p.x1, p.y1 + h1, p.z1], [p.x0, p.y0 + h1, p.z0], hex, kk);
    // Windows down both sides, a post every fifth piece; none in the stubs where two rooms meet.
    const win = p.n % 5 !== 0 && !p.cut;
    at(-0.14, 0.92, solid, DADO);
    if (win) {
      at(0.92, 0.97, solid, POST);
      at(0.97, 1.98, glass, 0x9fc6da, 1);
      at(1.98, 2.03, solid, POST);
    } else {
      at(0.92, 2.03, solid, POST, k * 1.05);
    }
    at(2.03, HEAD + 0.12, solid, WALL);
  }
  const flat = (pts, hex, k = 1) => solid.quad(pts[0], pts[1], pts[2], pts[3], hex, k);
  const room = (r, a0, a1, hw, y0, y1, dy, hex, k) => {
    const p = [r.at(a0, -hw), r.at(a1, -hw), r.at(a1, hw), r.at(a0, hw)];
    flat([[p[0].x, y0 + dy, p[0].z], [p[1].x, y1 + dy, p[1].z], [p[2].x, y1 + dy, p[2].z], [p[3].x, y0 + dy, p[3].z]], hex, k);
  };
  const lamp = (r, a, y, w = 0.32, l = 1.1) => room(r, a - l / 2, a + l / 2, w / 2, y, y, HEAD - 0.012, LAMP, 1);
  // The link and the rotunda: level.
  room(S.link, 0, S.link.s1, LINK_HW, S.floor0, S.floor0, 0, CARPET, 0.96);
  room(S.link, 0, S.link.s1, LINK_HW, S.floor0, S.floor0, HEAD, CEILING, 1);
  lamp(S.link, (ROT_R + S.link.s1) / 2 + 0.3, S.floor0);
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const c = ((i + 1) / N) * Math.PI * 2;
    const R = ROT_R + 0.02;
    for (const [dy, hex] of [[0.002, CARPET], [HEAD + 0.002, CEILING]]) {
      const y = S.floor0 + dy;
      solid.quad([S.rot.x, y, S.rot.z], [S.rot.x + Math.cos(a) * R, y, S.rot.z + Math.sin(a) * R], [S.rot.x + Math.cos(c) * R, y, S.rot.z + Math.sin(c) * R], [S.rot.x, y, S.rot.z], hex, 1);
    }
  }
  const drumLamp = { at: (a, l) => ({ x: S.rot.x + a, z: S.rot.z + l }) };
  lamp(drumLamp, 0, S.floor0 - 0.004, 0.9, 0.9);
  // The tunnel: one ramp, the lamps down its middle.
  const t0 = S.sA - 0.5;
  const t1 = S.sB + 0.3;
  room(S.tun, t0, t1, TUNNEL_HW, S.ramp(t0), S.ramp(t1), 0.004, CARPET, 1.04);
  room(S.tun, t0, t1, TUNNEL_HW, S.ramp(t0), S.ramp(t1), HEAD - 0.004, CEILING, 0.97);
  for (let a = S.sA + 2; a < S.sB - 1; a += 3.2) lamp(S.tun, a, S.ramp(a) - 0.006);
  // A yellow line each side of the ramp's floor, to walk between.
  for (const s of [-1, 1]) {
    const p = [S.tun.at(t0, s * (TUNNEL_HW - 0.22)), S.tun.at(t1, s * (TUNNEL_HW - 0.22)), S.tun.at(t1, s * (TUNNEL_HW - 0.14)), S.tun.at(t0, s * (TUNNEL_HW - 0.14))];
    flat([[p[0].x, S.ramp(t0) + 0.012, p[0].z], [p[1].x, S.ramp(t1) + 0.012, p[1].z], [p[2].x, S.ramp(t1) + 0.012, p[2].z], [p[3].x, S.ramp(t0) + 0.012, p[3].z]], 0xd9b53a, 1);
  }
  // The cab, out to the aeroplane's skin, and the bellows round its mouth.
  const lip = CAB_MOUTH + 0.42;
  room(S.cab, -CAB_BACK, lip, CAB_HW, S.cabFloor, S.cabFloor, -0.004, CARPET, 0.92);
  room(S.cab, -CAB_BACK, lip, CAB_HW, S.cabFloor, S.cabFloor, HEAD + 0.004, CEILING, 0.94);
  lamp(S.cab, 0.6, S.cabFloor, 0.9, 0.9);
  for (const s of [-1, 1]) {
    const a = S.cab.at(CAB_MOUTH, s * CAB_HW);
    const c = S.cab.at(lip, s * CAB_HW);
    solid.quad([a.x, S.cabFloor - 0.14, a.z], [c.x, S.cabFloor - 0.14, c.z], [c.x, S.cabFloor + HEAD + 0.12, c.z], [a.x, S.cabFloor + HEAD + 0.12, a.z], BELLOWS, 1);
    // ...and a dark frame on the mouth itself, each side of the door.
    const f = S.cab.at(CAB_MOUTH, s * (CAB_HW - 0.28));
    solid.quad([a.x, S.cabFloor, a.z], [f.x, S.cabFloor, f.z], [f.x, S.cabFloor + HEAD, f.z], [a.x, S.cabFloor + HEAD, a.z], BELLOWS, 1.25);
  }
  {
    const a = S.cab.at(CAB_MOUTH, -CAB_HW);
    const c = S.cab.at(CAB_MOUTH, CAB_HW);
    solid.quad([a.x, S.cabFloor + 2.12, a.z], [c.x, S.cabFloor + 2.12, c.z], [c.x, S.cabFloor + HEAD, c.z], [a.x, S.cabFloor + HEAD, a.z], BELLOWS, 1.25);
    // A yellow strip on the sill: mind the step.
    const f = S.cab.at(CAB_MOUTH - 0.12, -CAB_HW + 0.3);
    const g = S.cab.at(CAB_MOUTH - 0.12, CAB_HW - 0.3);
    const h = S.cab.at(CAB_MOUTH, CAB_HW - 0.3);
    const i = S.cab.at(CAB_MOUTH, -CAB_HW + 0.3);
    flat([[f.x, S.cabFloor + 0.01, f.z], [g.x, S.cabFloor + 0.01, g.z], [h.x, S.cabFloor + 0.01, h.z], [i.x, S.cabFloor + 0.01, i.z]], 0xd9b53a, 1);
  }
  // The lift column under the tunnel: two rams and the beam they carry it on.
  {
    const c = S.leg;
    const top = S.ramp(S.tun.along(c.x, c.z)) - 0.16;
    const px = -S.dir.z;
    const pz = S.dir.x;
    const col = (ox, oz, hw, hd, y0, y1, hex) => {
      const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, d]) => [ox + px * hw * a + S.dir.x * hd * d, oz + pz * hw * a + S.dir.z * hd * d]);
      for (let i = 0; i < 4; i++) {
        const a = k[i];
        const d = k[(i + 1) % 4];
        solid.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], hex, i % 2 ? 0.8 : 0.95);
      }
    };
    for (const s of [-0.55, 0.55]) col(c.x + px * s, c.z + pz * s, 0.16, 0.16, ground + 1.3, top - 0.18, 0xb9bfc5);
    col(c.x, c.z, 0.85, 0.28, top - 0.18, top, 0x5c6168);
  }
  const group = new THREE.Group();
  group.name = 'jetway:inside';
  const m1 = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  const m2 = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.22, depthWrite: false, fog: false });
  const a = solid.mesh(m1, 'jetway:walls');
  const b = glass.mesh(m2, 'jetway:glass');
  b.renderOrder = 3;
  group.add(a, b);
  return group;
}

/* ------------------------------------------------------------------ */
/* Putting the apron's own bridge away, and back                       */
/* ------------------------------------------------------------------ */

/** The triangles of the apron's merged mesh that are this bridge's rotunda and link: a few thousand vertices a frame. */
function* scanShell(mesh, b, P) {
  const pos = mesh.geometry.attributes.position;
  const a = pos.array;
  const n = pos.count;
  const rx = b.rot.x;
  const rz = b.rot.z;
  const ry = b.rot.y;
  const F = P.F;
  const za = F.z(P.T.front - 3.3);
  const zb = F.z(P.T.front + 0.46);
  const z0 = Math.min(za, zb);
  const z1 = Math.max(za, zb);
  const inside = (i) => {
    const x = a[i * 3];
    const y = a[i * 3 + 1];
    const z = a[i * 3 + 2];
    const dx = x - rx;
    if (dx > 3 || dx < -3 || y < ry - 0.62 || y > ry + 3.22) return false;
    const dz = z - rz;
    if (dx * dx + dz * dz <= 2.9 * 2.9) return true;
    return Math.abs(dx) <= 1.7 && z >= z0 && z <= z1 && y >= ry - 0.35 && y <= ry + 2.95;
  };
  const runs = [];
  let run = null;
  for (let i = 0; i + 2 < n; i += 3) {
    if (inside(i) && inside(i + 1) && inside(i + 2)) {
      if (run && run[1] === i) run[1] = i + 3;
      else runs.push((run = [i, i + 3]));
    }
    if (i % SCAN === 0 && i) yield null;
  }
  return runs;
}

function fold(A) {
  const mesh = A.shell;
  const pos = mesh.geometry.attributes.position;
  A.saved = [];
  for (const [a, c] of A.runs) {
    A.saved.push({ a, span: pos.array.slice(a * 3, c * 3) });
    for (let i = a; i < c; i++) {
      pos.array[i * 3] = A.b.rot.x;
      pos.array[i * 3 + 1] = A.b.rot.y;
      pos.array[i * 3 + 2] = A.b.rot.z;
    }
    pos.addUpdateRange(a * 3, (c - a) * 3);
  }
  pos.needsUpdate = true;
}

function unfold(A) {
  if (!A.saved) return;
  const pos = A.shell.geometry.attributes.position;
  for (const s of A.saved) {
    pos.array.set(s.span, s.a * 3);
    pos.addUpdateRange(s.a * 3, s.span.length);
  }
  pos.needsUpdate = true;
  A.saved = null;
}

/** The instanced tunnel, collars and cab of this one bridge: to nothing. Again whenever the apron has posed it afresh. */
function hideInstances(A) {
  const ap = J.sim.apron;
  const s = A.b.slot;
  const cab = ap.bridgeCab;
  if (!cab || cab.instanceMatrix.array[s * 16] === 0) return;
  // (The lift column too: its cross-beam stands through the floor, and is solid to a walker. A plain one stands in.)
  for (const m of [ap.bridgeTunnel, ap.bridgeTunnelB, ap.bridgeTunnelC, cab, ap.bridgeLeg]) {
    m.setMatrixAt(s, HIDDEN);
    m.instanceMatrix.needsUpdate = true;
  }
  ap.bridgeCollar.setMatrixAt(s * 2, HIDDEN);
  ap.bridgeCollar.setMatrixAt(s * 2 + 1, HIDDEN);
  ap.bridgeCollar.instanceMatrix.needsUpdate = true;
}

function showInstances(A) {
  const ap = J.sim.apron;
  if (!ap || !ap.bridgeCab || typeof ap.poseBridge !== 'function' || !ap.bridges.includes(A.b)) return;
  ap.poseBridge(A.b);
  for (const m of ap.bridgeParts()) m.instanceMatrix.needsUpdate = true;
}

/* ------------------------------------------------------------------ */
/* One bridge, made ready and let go                                   */
/* ------------------------------------------------------------------ */

function begin(I, i) {
  const sim = J.sim;
  const jet = I.jets[i];
  const b = bridgeOf(sim, jet.g.stand);
  const ap = sim.apron;
  const shell = ap.group.getObjectByName('apron-structures');
  if (!b || !shell || shell.geometry.index || !ap.bridgeCab) return null;
  const P = I.P;
  const F = P.F;
  // From the rotunda to the gate door's threshold, along the fixed link.
  const zDoor = F.z(P.T.front + JET.b0);
  const door = Math.abs(zDoor - b.rot.z);
  const A = {
    I, i, jet, b, shell,
    at: { x: b.dock.x, y: b.dock.y, z: b.dock.z, yaw: b.dockYaw },
    shape: bridgeShape({ rot: b.rot, dock: b.dock, yaw: b.dockYaw, wall: { x: 0, z: Math.sign(zDoor - b.rot.z) || 1 }, door }),
    scan: null,
    runs: null,
    saved: null,
    group: null,
    ready: false,
    inB: false,
    who: whose(sim, b),
  };
  const S = A.shape;
  A.floorFn = (x, z, y) => {
    const h = S.floor(x, z);
    return h !== null && y > h - 1.6 ? h : null;
  };
  A.camFn = (x, y, z) => {
    if (fromWorld(P, x, z).b >= JET.b0 - 0.05) return false;
    const h = S.floor(x, z);
    return h === null || !S.inside(x, z, 0.14) || y < h + 0.18 || y > h + HEAD - 0.14;
  };
  A.scan = scanShell(shell, b, P);
  J.A = A;
  return A;
}

/** A step of getting a bridge ready; true once it is hollow and standing. */
function prepare(A) {
  if (A.ready) return true;
  const r = A.scan.next();
  if (!r.done) return false;
  A.runs = r.value || [];
  // No rotunda found to fold: the box would stand in the doorway. The gate stays shut.
  if (!A.runs.length) {
    A.failed = true;
    return false;
  }
  A.group = draw(A.shape, A.I.e);
  J.sim.apron.group.add(A.group);
  fold(A);
  hideInstances(A);
  A.ready = true;
  J.stats.opened++;
  return true;
}

function end() {
  const A = J.A;
  if (!A) return;
  J.A = null;
  const I = A.I;
  if (I) {
    if (I.jets[A.i]) I.jets[A.i].want = false;
    I.jetFloor = null;
    I.jetCam = null;
    I.inJet = false;
  }
  if (A.ready) {
    try {
      unfold(A);
      showInstances(A);
    } catch (e) {
      console.warn('[jetway] the bridge would not go back as it was', e);
    }
  }
  if (A.group) {
    A.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    if (A.group.parent) A.group.parent.remove(A.group);
  }
  Board.hideMenu();
}

/** The world is being thrown away: nothing of the old one is ours to put back. */
export function forget() {
  const A = J.A;
  J.A = null;
  J.pending = null;
  if (A && A.group) {
    A.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
  Board.hideMenu();
  Board.forget();
}

/** Off foot, back to the menu, the building shut: everything as it was. */
export function idle() {
  J.pending = null;
  end();
}

/** Onto a bridge from somewhere that is not its floor: the feet are put on it. */
function put(A, spot, headingDeg) {
  const w = onFoot.walker;
  onFoot.place(spot.x, spot.z, headingDeg);
  w.y = A.shape.floor(spot.x, spot.z);
  w.air = false;
  w.vy = 0;
}

const compass = (x, z) => ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;

/* ------------------------------------------------------------------ */
/* Every frame on foot near a gate                                     */
/* ------------------------------------------------------------------ */

export function update(sim, dt, I) {
  J.sim = sim;
  const w = onFoot.walker;
  const P = I.P;
  const e = I.e;
  const up = w.y > e + 3;
  let A = J.A;
  if (A && (A.I !== I || !I.jets[A.i])) {
    end();
    A = null;
  }
  // The nearest gate door, upstairs.
  let near = -1;
  let nd = 1e9;
  if (up) {
    for (let i = 0; i < I.jets.length; i++) {
      const g = I.jets[i].g;
      const d = Math.hypot(P.F.x(g.link) - w.x, P.F.z(P.T.front + JET.b0) - w.z);
      if (d < nd) {
        nd = d;
        near = i;
      }
    }
  }
  if (A) {
    const b = A.b;
    const who = whose(sim, b);
    A.who = who;
    const S = A.shape;
    const q = fromWorld(P, w.x, w.z);
    const f = S.floor(w.x, w.z);
    A.inB = A.ready && q.b < JET.b0 && f !== null && Math.abs(w.y - f) < 1.4 && S.inside(w.x, w.z, -0.5);
    if (!who || moved(A) || A.failed) {
      // The aeroplane has gone, or the bridge is on the move: nobody rides it.
      if (A.inB) {
        const g = A.jet.g;
        onFoot.place(P.F.x(g.link), P.F.z(P.T.front + 2.6), w.heading);
        w.y = e + 4.66;
        J.stats.ejected++;
        if (sim.hud && sim.hud.notify) sim.hud.notify('The bridge is pulling back: you are at the gate', 'info', 3.5);
      }
      const failed = A.failed;
      end();
      if (failed) J.told = -2;
      return;
    }
    if (!A.ready) prepare(A);
    const here = up && near === A.i && nd < OPEN_M;
    const want = A.ready && (A.inB || here || J.pending === A.i);
    A.jet.want = want;
    if (!A.ready && !here && J.pending !== A.i && !(up && near === A.i && nd < OPEN_M + 2)) {
      // Walked on before it was ready.
      end();
      return;
    }
    if (A.ready) {
      hideInstances(A);
      I.jetFloor = A.floorFn;
      I.inJet = A.inB;
      // On the bridge the lens stays on it: in a room, over the floor, under the ceiling.
      I.jetCam = A.inB ? A.camFn : null;
      if (J.pending === A.i) {
        // Up from the apron: into the cab, facing the way to the terminal.
        J.pending = null;
        put(A, S.cabSpot, compass(-S.dir.x, -S.dir.z));
        onFoot.setCamera(compass(-S.dir.x, -S.dir.z), -8);
        J.stats.up++;
        A.inB = true;
      }
      Board.atDoor(sim, A, w);
    }
    if (A.ready && !want && A.jet.open === 0 && !A.inB) end();
    return;
  }
  // Nobody on a bridge: is there one to open?
  let i = J.pending != null ? J.pending : up && nd < OPEN_M ? near : -1;
  if (i < 0 || !I.jets[i]) {
    if (nd > OPEN_M + 2) J.told = -1;
    J.pending = null;
    return;
  }
  const b = bridgeOf(sim, I.jets[i].g.stand);
  if (whose(sim, b) && J.told !== -2) {
    begin(I, i);
    return;
  }
  J.pending = null;
  if (nd < 2.6 && J.told !== i && J.told !== -2) {
    J.told = i;
    // (Somebody else's aeroplane on the bridge — the traffic's — is not one to walk onto.)
    const busy = b && b.dock && b.ext > 0;
    if (sim.hud && sim.hud.notify) sim.hud.notify(`Gate ${I.jets[i].g.number}: ${busy ? 'boarding is closed' : 'no aircraft at this gate'}`, 'info', 3);
  }
}

/* ------------------------------------------------------------------ */
/* Walls, and the ways on and off                                      */
/* ------------------------------------------------------------------ */

const PROVIDER = {
  solids(sim, add) {
    const A = J.A;
    const w = onFoot.walker;
    if (!A || !A.ready || !w || !onFoot.active) return;
    const lo = A.shape.floor0 < A.shape.cabFloor ? A.shape.floor0 : A.shape.cabFloor;
    if (w.y < lo - 1.2) return;
    for (const p of A.shape.pieces) {
      if (Math.abs((p.x0 + p.x1) / 2 - w.x) > 2.4 || Math.abs((p.z0 + p.z1) / 2 - w.z) > 2.4) continue;
      pieceSolid(p, add, p.mouth ? 'the aircraft door' : 'the bridge wall');
    }
  },
  enterables(sim, w, add) {
    const A = J.A;
    if (A && A.ready && A.inB) Board.enterables(sim, A, w, add);
  },
};

/** E on the apron beside your own docked aeroplane: up the bridge instead of across the tarmac. */
const SOURCE = {
  id: 'jetway',
  list(sim, w, add) {
    const A = J.A;
    if (A && A.ready && A.inB) {
      Board.candidates(sim, A, w, add);
      return;
    }
    const I = sim.walkIn && sim.walkIn.inside;
    const f = onFoot.from;
    if (!I || !I.open || !f || f.type !== 'aircraft' || !sim.apron) return;
    if (w.y > I.e + 2.5) return;
    for (let i = 0; i < I.jets.length; i++) {
      const b = bridgeOf(sim, I.jets[i].g.stand);
      if (!b || b.visitor !== 'player' || whose(sim, b) !== 'player') continue;
      const d = Math.hypot(b.dock.x - w.x, b.dock.z - w.z);
      if (d > 9) continue;
      // Said once each time you step down here: O (back in) has the prompt line, so this would go unseen.
      if (J.hinted !== f) {
        J.hinted = f;
        if (sim.hud && sim.hud.notify) sim.hud.notify(sim.touch ? 'Tap Bridge to leave by the jet bridge' : `Press ${keyName('interact', sim)} to leave by the jet bridge`, 'info', 5);
      }
      add({
        id: 'jetway:up', label: 'Leave by the jet bridge', short: 'Bridge', x: b.dock.x, z: b.dock.z, reach: 9, look: 180,
        run: () => {
          J.pending = i;
          return '';
        },
      });
    }
  },
};

let installed = false;
export function install(sim) {
  J.sim = sim;
  if (installed) return;
  installed = true;
  onFoot.addProvider(PROVIDER);
  addInteractSource(SOURCE);
}

/** For the tests and the console. */
export function state() {
  const A = J.A;
  return {
    active: A ? A.i : -1,
    gate: A ? A.jet.g.number : null,
    ready: !!(A && A.ready),
    inside: !!(A && A.inB),
    who: A ? A.who : null,
    door: A ? A.jet.open : 0,
    pieces: A ? A.shape.pieces.length : 0,
    folded: A && A.runs ? A.runs.reduce((n, r) => n + (r[1] - r[0]) / 3, 0) : 0,
    stats: { ...J.stats },
    menu: Board.menuState(),
    taken: Board.takenState(),
  };
}

export function shape() {
  return J.A ? J.A.shape : null;
}

export { Board };
