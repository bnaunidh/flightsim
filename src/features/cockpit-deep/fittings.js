/**
 * FITTINGS: the things a real cockpit has screwed to it, by kind of room.
 *
 *   airliner   the standby compass hanging from the centre post, the crew's
 *              grab handles over the windscreen, the eye-reference beads,
 *              MASTER WARN / CAUT caps on the glareshield, air outlets and
 *              a window handle on each side, a cup in the captain's holder
 *   light      door handles and window latches, a headset on the coaming,
 *              the hand microphone on its clip, the dome light
 *   jet        the angle-of-attack indexer beside the HUD, a standby compass,
 *              grab rails on the coaming, the canopy handle and lock, the mask hose
 *   heli       rotor brake and engine levers on the overhead, a standby
 *              compass on the coaming, door handles
 *
 * Nothing here knows a type's numbers: each part is put where the room
 * itself says (the panes' own vertices, a ray to the wall it hangs on, the
 * printed sheet it belongs to), so it fits a 747 and a regional jet alike,
 * and a part whose place cannot be found is left out. No maker's marks.
 * All of it goes into the room's one fittings mesh (parts.js).
 */
import * as THREE from '../../vendor/three.module.js';
import { basis, local, post, tube, sheetOf } from './parts.js';

const UP = new THREE.Vector3(0, 1, 0);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const FIT = Object.freeze({
  grey: 0x6f767e,
  dark: 0x1c1f23,
  black: 0x0e1012,
  metal: 0x8d939b,
  white: 0xe6e8eb,
  red: 0xb3241c,
  amber: 0xb8791a,
  yellow: 0xd6b01f,
  green: 0x4f6b49,
  hose: 0x3f4739,
  cup: 0xe9e3d3,
  lens: 0xefe7d2,
});

/** Rays into the room's own solid parts, in the cockpit's frame. */
export function probeOf(cp) {
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const solids = [];
  cp.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !(o.layers.mask & 1) || !o.visible) return;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || o.userData.display || m.name === 'pilot') return;
    solids.push(o);
  });
  const rc = new THREE.Raycaster();
  const scale = cp.getWorldScale(new THREE.Vector3()).x || 1;
  const o = new THREE.Vector3();
  const d = new THREE.Vector3();
  /** First hit from `from` along `dir` within `max` metres: { p, n (towards the ray's origin), mesh } or null. */
  return (from, dir, max = 2, pick = null) => {
    o.copy(from).applyMatrix4(cp.matrixWorld);
    d.copy(dir).transformDirection(cp.matrixWorld);
    rc.set(o, d);
    rc.near = 0;
    rc.far = max * scale;
    const hits = rc.intersectObjects(pick ? solids.filter(pick) : solids, false);
    if (!hits.length) return null;
    const h = hits[0];
    const p = h.point.clone().applyMatrix4(inv);
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).transformDirection(inv) : dir.clone().negate();
    if (n.dot(dir) > 0) n.negate();
    return { p, n, mesh: h.object, d: h.distance / scale };
  };
}

/** A frame on a wall: z out of it (`n`), y as near up as the wall allows. */
function onWall(p, n, out = new THREE.Matrix4()) {
  const N = n.clone().normalize();
  const U = new THREE.Vector3().crossVectors(Math.abs(N.y) > 0.95 ? V3(0, 0, -1) : UP, N).normalize();
  const V = new THREE.Vector3().crossVectors(N, U).normalize();
  return basis(p, U, V, N, 1, out);
}

/** The room's panes: each one's points in the cockpit's frame, front ones first. */
function panesOf(cp) {
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const out = [];
  cp.traverse((o) => {
    if (!o.isMesh || !/window glass/i.test(o.name) || !o.geometry.attributes.position) return;
    const P = o.geometry.attributes.position;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const pts = [];
    const box = new THREE.Box3();
    for (let i = 0; i < P.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(m);
      pts.push(v);
      box.expandByPoint(v);
    }
    out.push({ pts, box, c: box.getCenter(new THREE.Vector3()) });
  });
  return out.sort((a, b) => a.box.min.z - b.box.min.z);
}

function boxOf(cp, mesh) {
  cp.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(cp.matrixWorld).invert().multiply(mesh.matrixWorld);
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(m);
}

function find(cp, pick) {
  let f = null;
  cp.traverse((o) => {
    if (!f && o.isMesh && pick(o)) f = o;
  });
  return f;
}

/* ---------------- shared pieces ---------------- */

/** A wet compass: a round case on a stalk, its card band and lubber line facing +z of `F`. */
function compass(parts, F, r = 0.03, stalk = 0.05, hang = true) {
  parts.as('compass');
  const body = new THREE.SphereGeometry(r, 12, 8);
  body.scale(1, 0.86, 0.9);
  parts.add(body, FIT.black, F);
  parts.add(post(r * 0.78, r * 0.78, r * 0.12, 14), 0x2c3136, local(F, 0, 0, r * 0.84));
  const band = new THREE.BoxGeometry(r * 1.2, r * 0.36, r * 0.04);
  parts.add(band, 0xd9dde0, local(F, 0, 0, r * 0.95));
  parts.add(new THREE.BoxGeometry(r * 0.05, r * 0.5, r * 0.05), FIT.red, local(F, 0, 0, r * 0.98));
  const st = new THREE.CylinderGeometry(r * 0.16, r * 0.2, stalk, 6);
  parts.add(st, FIT.dark, local(F, 0, (hang ? 1 : -1) * (r * 0.8 + stalk / 2), 0));
  parts.note('compass');
}

/** A U-shaped grab handle lying along `F`'s x, standing `h` out along its z. */
function grab(parts, F, len = 0.14, h = 0.035, r = 0.008, colour = FIT.grey) {
  parts.as('grab handle');
  const a = len / 2;
  const pts = [V3(-a, 0, 0), V3(-a, 0, h * 0.8), V3(-a * 0.82, 0, h), V3(a * 0.82, 0, h), V3(a, 0, h * 0.8), V3(a, 0, 0)];
  parts.add(tube(pts, r, 14, 6), colour, F);
  for (const s of [-1, 1]) parts.add(post(r * 1.8, r * 1.5, r * 0.8, 8), FIT.dark, local(F, s * a, 0, 0));
  parts.note('grab handle');
}

/** A lever door handle on its escutcheon, lying along `F`'s x. */
function doorHandle(parts, F, len = 0.11) {
  parts.as('door handle');
  const plate = new THREE.BoxGeometry(len * 1.25, 0.04, 0.006);
  parts.add(plate, FIT.dark, local(F, 0, 0, 0.003));
  parts.add(post(0.012, 0.011, 0.022, 8), FIT.metal, local(F, -len * 0.4, 0, 0.004));
  const lever = new THREE.BoxGeometry(len, 0.016, 0.01);
  parts.add(lever, FIT.metal, local(F, 0.02, 0, 0.026));
  parts.note('door handle');
}

/** A round air outlet: ring, dark throat, two louvres. */
function outlet(parts, F, r = 0.028) {
  parts.as('air outlet');
  parts.add(new THREE.TorusGeometry(r, r * 0.22, 6, 14), 0x30353b, local(F, 0, 0, r * 0.2));
  parts.add(post(r * 0.9, r * 0.9, r * 0.12, 12), FIT.black, F);
  for (const y of [-0.3, 0.3]) parts.add(new THREE.BoxGeometry(r * 1.5, r * 0.12, r * 0.3), 0x3a3f46, local(F, 0, y * r, r * 0.25, 0.5));
  parts.note('air outlet');
}

/**
 * The rubber seal round every pane: a dark bead along each glass mesh's own
 * outline (the edges only one triangle uses), so a window is a pane set in a
 * frame and not a hole in a wall. `cap`: leave a glazing out if its outline is
 * longer than this many edges (Low).
 */
export function gaskets(cp, parts, { bead = 0.011, cap = Infinity, hit = null, eye = null } = {}) {
  parts.as('window seal');
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const key = (v) => `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
  let total = 0;
  cp.traverse((o) => {
    if (!o.isMesh || !/window glass/i.test(o.name) || !o.geometry.attributes.position) return;
    const P = o.geometry.attributes.position;
    const I = o.geometry.index;
    m.multiplyMatrices(inv, o.matrixWorld);
    const n = I ? I.count : P.count;
    const pts = new Map();
    const edges = new Map();
    const at = (i) => {
      const v = new THREE.Vector3().fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(m);
      const k = key(v);
      if (!pts.has(k)) pts.set(k, v);
      return k;
    };
    for (let t = 0; t < n; t += 3) {
      const k = [at(t), at(t + 1), at(t + 2)];
      for (let e = 0; e < 3; e++) {
        const a = k[e];
        const b = k[(e + 1) % 3];
        if (a === b) continue;
        const id = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(id, (edges.get(id) || 0) + 1);
      }
    }
    const rim = [...edges].filter(([, c]) => c === 1).map(([id]) => id.split('|'));
    if (!rim.length || rim.length > cap) return;
    const centre = new THREE.Vector3();
    for (const v of pts.values()) centre.add(v);
    centre.divideScalar(Math.max(1, pts.size));
    for (const [ka, kb] of rim) {
      const a = pts.get(ka);
      const b = pts.get(kb);
      /*
       * A seal sits in a frame. Where two panes meet with nothing between
       * them (the 737's windscreen and its side pane: a gap the eye sees
       * straight through), the edge has no frame, and a bead along it was
       * a black bar standing in the glass. Looked for: something solid just
       * outside the edge, on the line from the eye.
       */
      if (hit && eye) {
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const out = mid.clone().sub(centre);
        const along = b.clone().sub(a).normalize();
        out.addScaledVector(along, -out.dot(along)).normalize();
        const q = mid.clone().addScaledVector(out, 0.03);
        const toEye = eye.clone().sub(q).normalize();
        if (!hit(q.clone().addScaledVector(toEye, 0.1), toEye.clone().negate(), 0.24)) continue;
      }
      const d = b.clone().sub(a);
      const len = d.length();
      if (len < 1e-4) continue;
      d.divideScalar(len);
      const u = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.9 ? V3(1, 0, 0) : UP, d).normalize();
      const v = new THREE.Vector3().crossVectors(d, u);
      const g = new THREE.BoxGeometry(bead, bead, len + bead * 0.9);
      parts.add(g, FIT.black, basis(a.clone().add(b).multiplyScalar(0.5), u, v, d));
      total++;
    }
  });
  if (total) parts.note('window seal', total);
  return total;
}

/* ---------------- airliner ---------------- */

function airliner(cp, parts, E, hit) {
  const L = cp.userData.layout || {};
  const cx = L.cx != null ? L.cx : E.x;
  const side0 = L.side0 || Math.sign(E.x - cx) || -1;
  const panes = panesOf(cp);
  // The two windscreens: the panes furthest forward, one each side of the centre line.
  const front = panes.filter((p) => Math.abs(p.c.x - cx) < Math.abs(p.box.max.x - p.box.min.x) * 0.9).slice(0, 2);
  if (front.length === 2) {
    let top = -Infinity;
    let bot = Infinity;
    for (const f of front) {
      top = Math.max(top, f.box.max.y);
      bot = Math.min(bot, f.box.min.y);
    }
    // Where the centre post is at height y: the panes' inboard edges there.
    const zAt = (y) => {
      let z = 0;
      let n = 0;
      for (const f of front) for (const p of f.pts) if (Math.abs(p.y - y) < 0.06 && Math.abs(p.x - cx) < 0.25) (z += p.z), n++;
      if (n) return z / n;
      let zt = 0;
      let nt = 0;
      for (const f of front) for (const p of f.pts) if (Math.abs(p.x - cx) < 0.3) (zt += p.z), nt++;
      return nt ? zt / nt : front[0].c.z;
    };
    const fwd = V3(0, 0, 1);
    // Where the post is moulded (features/cockpit-rooms: a pad stands in from the skin), what hangs on it stands
    // clear of the pad: its place along the aeroplane is found on the post as moulded, by a ray forward from the
    // seats' side. (A fixed 4 cm further in was not enough on a deep post: the 747's compass sat behind its pad.)
    const moulded = cp.userData.rooms && cp.userData.rooms.parts && cp.userData.rooms.parts['window surround'];
    const onPost = (y, clear) => {
      const z0 = zAt(y);
      if (!moulded) return z0 + clear;
      // (The post only: the moulded room and the skin under it, not the overhead that hangs in front of it.)
      const h = hit(V3(cx, y, z0 + 0.3), V3(0, 0, -1), 0.5, (o) => o.userData.room || o.name === 'flight deck skin');
      return h ? Math.max(z0 + clear, h.p.z + clear * 0.55) : z0 + clear + 0.04;
    };
    const lift = moulded ? 0.04 : 0;
    // The standby compass, hanging under the head of the post.
    // (Under a moulded post's head it hangs as low as it must, on a longer stalk, for the captain's eye to have
    // a line to it past the post's own pad: looked for 2 cm at a time, 16 cm at most.)
    let yc = top - 0.085;
    let stalk = 0.05;
    if (moulded) {
      const post = (o) => o.userData.room || o.name === 'flight deck skin' || o.name === 'window reveals';
      for (let k = 0; k <= 8; k++) {
        const y = top - 0.085 - k * 0.02;
        const to = V3(cx - 0.015 * side0, y, onPost(y, 0.075));
        const d = to.clone().sub(E);
        const len = d.length();
        if (!hit(E, d.normalize(), len - 0.035, post)) {
          yc = y;
          stalk = 0.05 + k * 0.02;
          break;
        }
      }
    }
    compass(parts, basis(V3(cx, yc, onPost(yc, 0.075)), V3(1, 0, 0), UP, fwd), 0.032, stalk, true);
    // The eye-reference beads on the post: white, red, white.
    const ye = E.y + 0.035;
    const ze = onPost(ye, 0.06);
    parts.as('eye reference');
    parts.add(new THREE.BoxGeometry(0.075, 0.008, 0.03), FIT.dark, new THREE.Matrix4().makeTranslation(cx, ye - 0.012, ze - 0.012));
    for (const [dx, col] of [[-0.024, FIT.white], [0, FIT.red], [0.024, FIT.white]]) {
      parts.add(new THREE.SphereGeometry(0.0075, 8, 6), col, new THREE.Matrix4().makeTranslation(cx + dx, ye, ze));
    }
    parts.note('eye reference');
    // A grab handle over each windscreen, outboard of the overhead panel.
    const oh = find(cp, (o) => o.name === 'overhead panel');
    const ohHalf = oh ? (boxOf(cp, oh).max.x - boxOf(cp, oh).min.x) / 2 : 0.4;
    for (const f of front) {
      const s = Math.sign(f.c.x - cx) || 1;
      const x = cx + s * Math.min(ohHalf + 0.13, Math.abs(f.box[s > 0 ? 'max' : 'min'].x - cx) - 0.12);
      const y = top - 0.03;
      // (Only where the eye finds something behind it to bolt it to: over the Concorde's roof window it hung in the sky.)
      const at = V3(x, y, zAt(y) + 0.045 + lift);
      const to = at.clone().sub(E).normalize();
      if (!hit(at.clone().addScaledVector(to, -0.12), to, 1.5)) continue;
      grab(parts, basis(V3(x, y, zAt(y) + 0.045 + lift), V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)), 0.13, 0.03, 0.008);
    }
  }
  // MASTER WARN over MASTER CAUT, outboard of each EFIS control panel.
  const glare = find(cp, (o) => o.name === 'glareshield');
  const gb = glare ? boxOf(cp, glare) : null;
  cp.traverse((o) => {
    if (!o.isMesh || o.name !== 'EFIS panel') return;
    const sh = sheetOf(cp, o, E);
    if (!sh) return;
    const s = Math.sign(sh.mid.x - cx) || 1;
    const x = sh.mid.x + s * (sh.w / 2 + 0.034);
    if (gb && (x - 0.03 < gb.min.x || x + 0.03 > gb.max.x)) return;
    const F = basis(V3(x, sh.mid.y, sh.mid.z - 0.004), V3(1, 0, 0), UP, V3(0, 0, 1));
    parts.as('master warning');
    parts.add(new THREE.BoxGeometry(0.046, 0.074, 0.012), FIT.dark, local(F, 0, 0, 0.002));
    parts.add(new THREE.BoxGeometry(0.034, 0.028, 0.012), 0x7e1c15, local(F, 0, 0.017, 0.009));
    parts.add(new THREE.BoxGeometry(0.034, 0.028, 0.012), 0x8a5c14, local(F, 0, -0.017, 0.009));
    parts.note('master warning');
  });
  // Each side: an air outlet and a reading light on the wall, a handle on the sliding window.
  for (const s of [-1, 1]) {
    const from = V3(cx + s * (Math.abs(E.x - cx) + 0.2), E.y - 0.26, E.z - 0.22);
    const h = hit(from, V3(s, 0, 0), 2.5);
    if (h && Math.abs(h.n.x) > 0.5) {
      outlet(parts, onWall(h.p.clone().addScaledVector(h.n, 0.004), h.n), 0.03);
      const h2 = hit(V3(from.x, from.y, E.z + 0.12), V3(s, 0, 0), 2.5);
      if (h2 && Math.abs(h2.n.x) > 0.5) outlet(parts, onWall(h2.p.clone().addScaledVector(h2.n, 0.004), h2.n), 0.022);
    }
    // The sliding window: the first pane aft of the windscreen on this side.
    const sidePane = panes.find((p) => !front.includes(p) && Math.sign(p.c.x - cx) === s);
    if (sidePane) {
      // Its lower aft corner, a hand's width in.
      let best = null;
      let score = -Infinity;
      for (const p of sidePane.pts) {
        const sc = p.z * 1.0 - p.y * 1.2;
        if (sc > score) (score = sc), (best = p);
      }
      if (best) {
        const P = best.clone().add(V3(-s * 0.035, 0.05, -0.07));
        const F = basis(P, V3(0, 0, s), UP, V3(-s, 0, 0));
        parts.as('window handle');
        parts.add(new THREE.BoxGeometry(0.03, 0.05, 0.012), FIT.dark, local(F, 0, 0, 0.004));
        parts.add(new THREE.BoxGeometry(0.018, 0.11, 0.014), FIT.grey, local(F, 0, 0.045, 0.02, 0, 0, 0.35));
        parts.add(new THREE.SphereGeometry(0.013, 8, 6), FIT.dark, local(F, -0.036, 0.094, 0.022));
        parts.note('window handle');
      }
    }
  }
  // The captain's cup, in the holder outboard of the seat.
  const c = hit(V3(E.x + side0 * 0.36, E.y - 0.12, E.z - 0.46), V3(0, -1, 0), 0.7);
  if (c && c.n.y > 0.85 && c.p.y < E.y - 0.28 && c.p.y > E.y - 0.7 && !/stick|lever|pedal|yoke|seat/i.test(c.mesh.name)) {
    const F = new THREE.Matrix4().makeTranslation(c.p.x, c.p.y, c.p.z);
    parts.as('cup');
    parts.add(new THREE.TorusGeometry(0.04, 0.006, 6, 14).rotateX(Math.PI / 2), FIT.dark, local(F, 0, 0.012, 0));
    parts.add(new THREE.CylinderGeometry(0.036, 0.03, 0.09, 12), FIT.cup, local(F, 0, 0.047, 0));
    parts.add(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 12), FIT.dark, local(F, 0, 0.096, 0));
    parts.note('cup');
  }
}

/* ---------------- light aeroplanes ---------------- */

function headset(parts, F) {
  parts.as('headset');
  for (const s of [-1, 1]) {
    const cupG = new THREE.CylinderGeometry(0.043, 0.047, 0.034, 12);
    cupG.rotateZ(Math.PI / 2);
    parts.add(cupG, FIT.green, local(F, s * 0.085, 0.047, 0, 0, 0, s * 0.12));
    const pad = new THREE.TorusGeometry(0.036, 0.011, 6, 12);
    pad.rotateY(Math.PI / 2);
    parts.add(pad, FIT.black, local(F, s * 0.064, 0.047, 0));
  }
  const band = [V3(-0.088, 0.075, -0.005), V3(-0.075, 0.125, -0.03), V3(0, 0.15, -0.045), V3(0.075, 0.125, -0.03), V3(0.088, 0.075, -0.005)];
  parts.add(tube(band, 0.008, 14, 6), FIT.dark, F);
  const pad = [V3(-0.03, 0.146, -0.043), V3(0, 0.152, -0.046), V3(0.03, 0.146, -0.043)];
  parts.add(tube(pad, 0.013, 4, 6), FIT.black, F);
  // The boom and its microphone.
  const boom = [V3(-0.09, 0.04, 0.02), V3(-0.1, 0.02, 0.07), V3(-0.07, 0.012, 0.11), V3(-0.035, 0.014, 0.12)];
  parts.add(tube(boom, 0.0035, 10, 5), FIT.dark, F);
  parts.add(new THREE.SphereGeometry(0.012, 8, 6), FIT.black, local(F, -0.03, 0.014, 0.12));
  parts.note('headset');
}

function light(cp, parts, E, hit) {
  const L = cp.userData.layout || {};
  const cx = L.cx != null ? L.cx : E.x + 0.24;
  const coX = L.copilotX != null ? L.copilotX : 2 * cx - E.x;
  const frames = find(cp, (o) => o.name === 'window frames');
  const belt = frames ? boxOf(cp, frames).min.y : E.y - 0.33;
  for (const [x0, s] of [[E.x, -1], [coX, 1]]) {
    // The door handle, by the knee.
    const h = hit(V3(x0, Math.min(E.y - 0.42, belt - 0.1), E.z - 0.04), V3(s, 0, 0), 1.2);
    if (h && Math.abs(h.n.x) > 0.5) doorHandle(parts, onWall(h.p.clone().addScaledVector(h.n, 0.002), h.n));
    // The window latch, on the sill.
    const w = hit(V3(x0, belt - 0.025, E.z - 0.1), V3(s, 0, 0), 1.2);
    if (w && Math.abs(w.n.x) > 0.5) {
      const F = onWall(w.p.clone().addScaledVector(w.n, 0.002), w.n);
      parts.as('window latch');
      parts.add(new THREE.BoxGeometry(0.05, 0.022, 0.012), FIT.dark, local(F, 0, 0.02, 0.006));
      parts.add(new THREE.BoxGeometry(0.014, 0.075, 0.012), FIT.metal, local(F, 0, 0.05, 0.02, 0, 0, 0.5));
      parts.add(new THREE.SphereGeometry(0.011, 8, 6), FIT.black, local(F, -0.02, 0.084, 0.022));
      parts.note('window latch');
    }
  }
  // A headset left on the coaming, the co-pilot's side.
  const panelZ = L.panelZ != null ? L.panelZ : E.z - 0.85;
  const g = hit(V3(coX + 0.03, E.y + 0.04, panelZ - 0.085), V3(0, -1, 0), 0.5, (o) => o.name === 'glareshield');
  if (g && g.n.y > 0.5) headset(parts, local(new THREE.Matrix4().makeTranslation(g.p.x, g.p.y - 0.004, g.p.z), 0, 0, 0, 0, -0.25, 0));
  // The hand microphone on its clip under the panel, and its cord.
  const face = cp.userData.panelFace;
  if (face) {
    const b = boxOf(cp, face);
    const P = V3(b.min.x + 0.06, b.min.y - 0.03, b.max.z + 0.015);
    const F = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z);
    parts.as('hand microphone');
    parts.add(new THREE.BoxGeometry(0.04, 0.012, 0.03), FIT.metal, local(F, 0, 0.034, -0.006));
    parts.add(new THREE.BoxGeometry(0.038, 0.07, 0.026), FIT.black, F);
    parts.add(new THREE.BoxGeometry(0.03, 0.03, 0.006), 0x33373c, local(F, 0, 0.012, 0.015));
    parts.add(new THREE.BoxGeometry(0.008, 0.022, 0.014), FIT.red, local(F, -0.023, 0.006, 0));
    const cord = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      cord.push(V3(P.x + Math.sin(i * 2.4) * 0.006 + t * 0.07, P.y - 0.035 - Math.sin(t * Math.PI) * 0.09, P.z - 0.01 - t * 0.05 + Math.cos(i * 2.4) * 0.006));
    }
    parts.add(tube(cord, 0.0035, 28, 4), FIT.black);
    parts.note('hand microphone');
  }
  // The dome light in the headliner.
  const r = hit(V3(cx, E.y + 0.02, E.z + 0.16), UP, 0.8);
  if (r && r.n.y < -0.6) {
    const F = onWall(r.p.clone().addScaledVector(r.n, 0.002), r.n);
    parts.as('dome light');
    parts.add(post(0.05, 0.046, 0.008, 14), FIT.dark, F);
    parts.add(post(0.04, 0.034, 0.014, 14), FIT.lens, local(F, 0, 0, 0.006));
    parts.note('dome light');
  }
}

/* ---------------- fast jets ---------------- */

function jet(cp, parts, E, hit) {
  const hudMesh = find(cp, (o) => o.name === 'HUD combiner');
  // (Not on the racer's slim HUD: an indexer and a compass hung off its posts were a little traffic light and a ball in mid-air.)
  if (hudMesh && cp.userData.family !== 'racer') {
    const b = boxOf(cp, hudMesh);
    const z = (b.min.z + b.max.z) / 2;
    // The angle-of-attack indexer on the HUD's left post: slow, on speed, fast.
    const F = basis(V3(b.min.x - 0.026, b.min.y + (b.max.y - b.min.y) * 0.2, z + 0.004), V3(1, 0, 0), UP, V3(0, 0, 1));
    parts.as('AoA indexer');
    parts.add(new THREE.BoxGeometry(0.017, 0.046, 0.014), FIT.black, F);
    parts.add(new THREE.BoxGeometry(0.005, 0.03, 0.005), FIT.dark, local(F, 0.008, -0.036, 0));
    // Unlit lenses: dark glass with a breath of their colour.
    for (const [y, col] of [[0.014, 0x3a1512], [0, 0x143320], [-0.014, 0x3d2f10]]) parts.add(post(0.0052, 0.0052, 0.003, 10), col, local(F, 0, y, 0.007));
    parts.note('AoA indexer');
    // The standby compass on the HUD's right post.
    compass(parts, basis(V3(b.max.x + 0.034, b.min.y + (b.max.y - b.min.y) * 0.16, z + 0.01), V3(1, 0, 0), UP, V3(0, 0, 1)), 0.017, 0.022, false);
  }
  // The canopy handle on the right sill (yellow), the lock lever on the left: on the sill wall, below the rail.
  for (const s of [-1, 1]) {
    const h = hit(V3(E.x, E.y - 0.4, E.z - 0.16), V3(s, 0, 0), 0.7);
    if (!h || Math.abs(h.n.x) < 0.5 || h.d < 0.2) continue;
    const F = onWall(h.p.clone().addScaledVector(h.n, 0.002), h.n);
    if (s > 0) grab(parts, local(F, 0, 0.01, 0), 0.11, 0.03, 0.007, FIT.yellow);
    else {
      parts.as('canopy lock');
      parts.add(new THREE.BoxGeometry(0.05, 0.03, 0.012), FIT.dark, local(F, 0, 0.012, 0.006));
      // A short dark lever, its knob the only yellow (a whole yellow bar beside the hand read as a stray part).
      parts.add(new THREE.BoxGeometry(0.05, 0.011, 0.011), FIT.metal, local(F, 0.02, 0.016, 0.018, 0, 0, 0.3));
      parts.add(new THREE.SphereGeometry(0.011, 8, 6), FIT.yellow, local(F, 0.046, 0.024, 0.018));
      parts.note('canopy lock');
    }
  }
  // Two grab rails on the coaming, either side of the HUD: what a hand finds under g. (Not on the racer's low
  // hood: two black hooks standing on it, the first thing the eye found.)
  if (hudMesh && cp.userData.family !== 'racer') {
    const b = boxOf(cp, hudMesh);
    const z = (b.min.z + b.max.z) / 2;
    for (const s of [-1, 1]) {
      const x = (s < 0 ? b.min.x : b.max.x) + s * 0.13;
      const c = hit(V3(x, b.min.y + 0.1, z - 0.15), V3(0, -1, 0), 0.4);
      if (!c || c.n.y < 0.7) continue;
      grab(parts, basis(V3(c.p.x, c.p.y, c.p.z), V3(0, 0, 1), V3(1, 0, 0), UP), 0.1, 0.028, 0.0065, FIT.dark);
      parts.ranges[parts.ranges.length - 1].name = 'coaming rail';
      parts.note('coaming rail');
    }
  }
  // The mask hose: from the regulator on the right console up to the chest.
  const c = hit(V3(E.x + 0.3, E.y - 0.18, E.z + 0.2), V3(0, -1, 0), 0.6);
  if (c && c.n.y > 0.7) {
    const a = c.p;
    parts.as('mask hose');
    parts.add(new THREE.CylinderGeometry(0.03, 0.034, 0.03, 10), FIT.dark, new THREE.Matrix4().makeTranslation(a.x, a.y + 0.015, a.z));
    const pts = [V3(a.x, a.y + 0.03, a.z), V3(a.x - 0.02, a.y + 0.1, a.z - 0.03), V3(a.x - 0.09, a.y + 0.1, a.z - 0.1), V3(E.x + 0.13, E.y - 0.36, E.z - 0.04), V3(E.x + 0.07, E.y - 0.3, E.z - 0.06)];
    parts.add(tube(pts, 0.017, 18, 7), FIT.hose);
    parts.note('mask hose');
  }
}

/* ---------------- helicopters ---------------- */

function heli(cp, parts, E, hit) {
  const L = cp.userData.layout || {};
  const cx = L.cx != null ? L.cx : E.x + 0.24;
  const oh = find(cp, (o) => o.name === 'overhead console');
  const sh = oh && sheetOf(cp, oh, E);
  if (sh) {
    // Hanging from the overhead's forward edge: two engine levers (yellow), the rotor brake (red).
    const b = boxOf(cp, oh);
    const z = b.min.z - 0.012;
    const y = Math.min(b.min.y, b.max.y);
    parts.as('overhead levers');
    parts.add(new THREE.BoxGeometry(b.max.x - b.min.x, 0.03, 0.03), FIT.dark, new THREE.Matrix4().makeTranslation((b.min.x + b.max.x) / 2, y - 0.004, z));
    const mid = (b.min.x + b.max.x) / 2;
    for (const [dx, col, lean] of [[-0.05, FIT.yellow, 0.5], [0, FIT.yellow, 0.5], [0.075, FIT.red, 0.9]]) {
      const F = local(new THREE.Matrix4().makeTranslation(mid + dx, y - 0.01, z), 0, 0, 0, lean);
      parts.add(new THREE.BoxGeometry(0.009, 0.085, 0.006), FIT.metal, local(F, 0, -0.042, 0));
      const k = new THREE.CylinderGeometry(0.014, 0.014, 0.036, 8);
      k.rotateZ(Math.PI / 2);
      parts.add(k, col, local(F, 0, -0.09, 0));
    }
    parts.note('overhead levers', 3);
  }
  // The standby compass on the coaming.
  const panelZ = L.panelZ != null ? L.panelZ : E.z - 0.8;
  // (The first place along the coaming that has a top to stand it on.)
  let g = null;
  for (const dz of [-0.1, -0.04, 0.02, -0.18]) {
    // (A tandem canopy's windscreen comes down close over the hood: looking from above the eye it found the glass, and hung
    // there. On the hood's right shoulder, out of the line ahead.)
    const h = hit(V3(L.tandem ? E.x + 0.17 : cx, E.y + (L.tandem ? -0.14 : 0.02), panelZ + dz), V3(0, -1, 0), 0.5);
    if (h && h.n.y > 0.6 && h.p.y > E.y - 0.5) {
      g = h;
      break;
    }
  }
  if (g) compass(parts, basis(V3(g.p.x, g.p.y + 0.04, g.p.z), V3(1, 0, 0), UP, V3(0, 0, 1)), 0.022, 0.02, false);
  for (const s of [-1, 1]) {
    // A tandem seat has a wall each side of the one pilot.
    const x0 = L.tandem || s < 0 ? E.x : 2 * cx - E.x;
    const h = hit(V3(x0, E.y - 0.4, E.z - 0.02), V3(s, 0, 0), 1.4);
    if (h && Math.abs(h.n.x) > 0.5) doorHandle(parts, onWall(h.p.clone().addScaledVector(h.n, 0.002), h.n));
  }
}

/** Fit the room's own fittings. Returns the names of what went in (parts.made). */
export function fitFittings(cp, parts, E, { low = false } = {}) {
  const fam = cp.userData.family;
  const hit = probeOf(cp);
  // (A room whose panes sit in moulded surrounds has its gasket there: features/cockpit-rooms.)
  const moulded = cp.userData.rooms && cp.userData.rooms.parts && cp.userData.rooms.parts['window surround'];
  if (!moulded && (fam === 'airliner' || fam === 'light' || fam === 'heli')) gaskets(cp, parts, { bead: fam === 'airliner' ? 0.014 : 0.009, cap: low ? 140 : 900, hit, eye: E });
  parts.as('fittings');
  if (fam === 'airliner') airliner(cp, parts, E, hit);
  else if (fam === 'light') light(cp, parts, E, hit);
  else if (fam === 'jet' || fam === 'racer') jet(cp, parts, E, hit);
  else if (fam === 'heli') heli(cp, parts, E, hit);
  return parts.made;
}
