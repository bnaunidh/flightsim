/**
 * A LIGHT AEROPLANE'S CABIN, moulded.
 *
 * The cabin is the inside of the aeroplane's own hull with its windows cut
 * on the exterior's lines (aircraft/cockpit/canopy.js): the windscreen
 * pillars, the door posts and the roof were flat bands of one colour. Here
 * every window gets its surround (liner.js): the pillars and posts get a
 * section, each pane a dark welt of piping round it; and under the side
 * windows the door gets its card: an arm rest along the sill, padded panels
 * below it (wall.js), a map pocket.
 */
import * as THREE from '../../vendor/three.module.js';
import { lineAt } from '../../aircraft/cockpit/canopy.js';
import { basis, local } from '../cockpit-deep/parts.js';
import { colour, metric, hullSurface } from './surface.js';
import { loopLiner, cut } from './liner.js';
import { wallStrip, sideWall } from './wall.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;

/** A trim colour as the room's own light shows it without the fabric map it was authored for. */
const tone = (hex, k) => colour(hex).multiplyScalar(k).getHex();

export function lightRoom(cp, room, E, { low = false } = {}) {
  const L = cp.userData.layout;
  const R = L && L.room;
  if (!R || !R.h || !R.ext || !R.glazing) return null;
  const S = hullSurface(cp, R);
  const g = R.glazing;
  const T = L.C.trim;
  const inset = R.inset * S.k;
  const look = { pad: tone(T.wall, 0.5), trim: tone(T.wall, 0.44), gasket: 0x2b2d30, sealant: 0.002, proud: 0.012, inset };
  const WIDTH = 0.032;
  const wins = g.windows.filter((w) => w.z1 > R.z0 && w.z0 < R.z1).map((w) => ({ ...w, z0: Math.max(w.z0, R.z0 + 1e-3), z1: Math.min(w.z1, R.z1 - 1e-3) }));
  const sOf = (name, z) => lineAt(g, name, z);
  const span = (w, z) => [Math.min(sOf(w.from, z), sOf(w.to, z)), Math.max(sOf(w.from, z), sOf(w.to, z))];
  room.as('window surround');
  let n = 0;
  for (const w of wins) {
    const zm = (w.z0 + w.z1) / 2;
    const [sa, sb] = span(w, zm);
    const [ez0, es0] = metric(S.h, zm, (sa + sb) / 2);
    const ez = ez0 * S.k;
    const es = es0 * S.k;
    // How far to the next window along the cabin, each way (those beside this one, not above or below it).
    const gapZ = (dirn) => {
      let gap = Infinity;
      for (const o of wins) {
        if (o === w) continue;
        const [oa, ob] = span(o, (o.z0 + o.z1) / 2);
        if (ob < sa + 0.05 || oa > sb - 0.05) continue;
        const d = dirn > 0 ? o.z0 - w.z1 : w.z0 - o.z1;
        if (d >= -1e-6) gap = Math.min(gap, d * ez);
      }
      return gap;
    };
    const steps = low ? 4 : Math.max(8, Math.min(18, Math.ceil(((w.z1 - w.z0) * ez) / 0.04)));
    const zs = Array.from({ length: steps + 1 }, (_, i) => lerp(w.z0, w.z1, i / steps));
    const lo = (z) => span(w, z)[1];
    const hi = (z) => span(w, z)[0];
    const pts = [];
    const W = [];
    const joined = [];
    const K = [];
    const push = (list, width, join, keep = 1) => {
      for (const p of list) {
        pts.push(p);
        W.push(width);
        joined.push(join);
        K.push(keep);
      }
    };
    // The windscreen's head (its aft edge, and its top at the centre strip) is over the view ahead: thin there.
    const isWs = hi((w.z0 + w.z1) / 2) < 0.2;
    // A surround stops at the cabin's own bulkheads.
    const room0 = (w.z0 - R.z0) * ez - 0.004;
    const room1 = (R.z1 - w.z1) * ez - 0.004;
    // Bottom edge, front to back.
    push(zs.slice(0, -1).map((z) => [z, lo(z)]), WIDTH, false);
    // The aft edge, up.
    const ga = gapZ(1);
    push(cut([w.z1, lo(w.z1)], [w.z1, hi(w.z1)], low ? 2 : 4), Math.max(0, Math.min(WIDTH, ga / 2, room1)), ga / 2 < WIDTH + 0.005, isWs ? 0.08 : 1);
    // The top edge, back to front: at the centre line the two sides' surrounds share the strip between them.
    const centre = hi(zm) < 0.12;
    const half = hi(zm) * es;
    push(zs.slice(1).reverse().map((z) => [z, hi(z)]), centre ? 0 : WIDTH, false, isWs ? 0.08 : 1);
    // The forward edge, down.
    const gf = gapZ(-1);
    push(cut([w.z0, hi(w.z0)], [w.z0, lo(w.z0)], low ? 2 : 4), Math.max(0, Math.min(WIDTH, gf / 2, room0)), gf / 2 < WIDTH + 0.005);
    n += loopLiner(room, S, { pts, W, joined, K }, look, { low, eye: E });
  }
  room.note('window surround', n);

  /* ---- The door cards ---- */
  const zOf = (zl) => S.toHull(V3(L.cx, E.y, zl)).z;
  // The side windows: those that come down to a belt line (not the windscreen, not a roof light).
  const sideWins = wins.filter((w) => span(w, (w.z0 + w.z1) / 2)[1] > 1.1 && span(w, (w.z0 + w.z1) / 2)[0] > 0.25);
  if (sideWins.length) {
    const D = { wall: tone(T.wall, 0.58), low: tone(T.low, 0.8), rail: tone(T.wall, 0.42), rib: tone(T.frame, 0.9), width: WIDTH };
    const st = wallStrip(
      S,
      {
        zA: Math.max(R.z0 + 0.02 / S.k, zOf(L.panelZ - 0.04)),
        zB: Math.min(R.z1 - 0.02 / S.k, zOf(L.zDoor - 0.03)),
        glassAt: (z) => {
          let top = -Infinity;
          for (const w of sideWins) if (z >= w.z0 && z <= w.z1) top = Math.max(top, span(w, z)[1]);
          return top;
        },
        width: WIDTH,
        yFloor: L.floorY,
        zlOf: (z) => E.z + (z - zOf(E.z)) * S.k,
      },
      low ? 0.14 : 0.06
    );
    const wall = sideWall(room, S, st, { inset, zPanel: L.panelZ, D, low, bay: 0.62, ribs: false, railK: 0.45 });
    // A map pocket low on each door, ahead of the seat, with a chart in it.
    const last = st.length - 1;
    for (const side of [1, -1]) {
      let fi = 0;
      const zl = lerp(L.panelZ, E.z, 0.55);
      for (let i = 0; i < last; i++) if (st[i + 1].zl >= zl) { fi = i + (zl - st[i].zl) / (st[i + 1].zl - st[i].zl || 1); break; }
      const depth = wall.depthAt(fi);
      if (depth < 0.42) continue;
      const d = 0.096 + (depth - 0.096) * 0.7;
      const o = wall.at(side, fi, d, 0.014);
      const ax = wall.at(side, Math.min(last, fi + 0.5), d, 0.014).sub(wall.at(side, Math.max(0, fi - 0.5), d, 0.014)).normalize();
      const up = wall.at(side, fi, d - 0.03, 0.014).sub(wall.at(side, fi, d + 0.03, 0.014)).normalize();
      const nz = new THREE.Vector3().crossVectors(ax, up).normalize();
      if (nz.dot(S.inward(st[Math.round(fi)].z, side * st[Math.round(fi)].top)) < 0) {
        ax.negate();
        nz.negate();
      }
      const F = basis(o, ax, new THREE.Vector3().crossVectors(nz, ax).normalize(), nz);
      room.as('map pocket');
      room.add(new THREE.BoxGeometry(0.3, 0.12, 0.026), tone(T.low, 0.45), local(F, 0, 0, 0.012, 0.12));
      room.add(new THREE.BoxGeometry(0.24, 0.13, 0.005), 0xdad5c4, local(F, -0.01, 0.03, 0.014, 0.12));
      if (!low) room.add(new THREE.BoxGeometry(0.2, 0.13, 0.005), 0x9fb7c9, local(F, 0.02, 0.02, 0.021, 0.12, 0, 0.04));
      room.note('map pocket');
    }
  }
  return 'light';
}
