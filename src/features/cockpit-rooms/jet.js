/**
 * A FIGHTER'S CANOPY, detailed.
 *
 * A fast jet's room is its canopy: the sill rails at the shoulders, the bow
 * overhead where the type has one, the coaming under the head-up display
 * (aircraft/cockpit/jet.js). They were bare tubes and sheets. Here: the
 * canopy's rubber seal along each rail and the lock hooks it closes on, a
 * pad for the forearm on each sill, the bow's seal and the row of fasteners
 * that hold it to the glass with a shoe where it lands on each rail.
 * (Piping along the coaming's edges was tried and taken out: from the seat
 * it was two thin lines standing over the coaming.)
 */
import * as THREE from '../../vendor/three.module.js';
import { basis, local, post, tube } from '../cockpit-deep/parts.js';
import { colour, shade } from './surface.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;

export function jetRoom(cp, room, E, { low = false } = {}) {
  const K = cp.userData.canopyRoom;
  if (!K) return null;
  const { cx, ySill, zLip, railZ0, railZ1, rim, canopyAt, bowZ } = K;
  const rubber = 0x0d0e10;
  const steel = 0x7d848c;
  const pad = colour(0x23262a);
  for (const s of [-1, 1]) {
    /* The canopy seal: a bead along the top of each rail, outboard. */
    room.as('canopy seal');
    const n = low ? 8 : 18;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      // (From the panel aft: ahead of it the rail runs behind the coaming's side, and a bead on top of it there
      // stood over the coaming as a black line in the glass.)
      const z = lerp(Math.max(railZ0 + 0.02, zLip + 0.03), railZ1 - 0.02, i / n);
      pts.push(V3(cx + s * (rim(z) - 0.012), ySill + 0.009 + (K.railR || 0.022), z)); // on the rail's top, whatever its size
    }
    room.add(tube(pts, 0.0065, low ? 12 : 30, low ? 4 : 6), rubber);
    /* The hooks the canopy locks down on: along the rail's inner face, from the panel back past the seat. */
    room.as('canopy hook');
    const hooks = low ? 3 : 5;
    for (let i = 0; i < hooks; i++) {
      const z = lerp(Math.max(railZ0 + 0.08, E.z - 0.55), Math.min(railZ1 - 0.08, E.z + 0.3), i / (hooks - 1));
      const x = cx + s * (rim(z) - 0.046);
      const F = new THREE.Matrix4().makeTranslation(x, ySill + 0.014, z);
      room.add(new THREE.BoxGeometry(0.014, 0.026, 0.034), steel, F);
      room.add(new THREE.BoxGeometry(0.02, 0.008, 0.02), 0x2a2d31, local(F, -s * 0.006, 0.016, 0));
      if (!low) room.add(post(0.004, 0.004, 0.003, 6), 0xd6b01f, local(F, -s * 0.0075, 0, 0, 0, (-s * Math.PI) / 2));
    }
    room.note('canopy hook', hooks);
    /* The forearm's pad on the sill, beside the seat. */
    room.as('sill pad');
    {
      const z0 = Math.max(railZ0 + 0.05, E.z - 0.42);
      const z1 = Math.min(railZ1 - 0.05, E.z + 0.22);
      const m = low ? 3 : 8;
      const rows = [];
      for (let i = 0; i <= m; i++) {
        const z = lerp(z0, z1, i / m);
        const end = Math.sin((Math.min(i, m - i) / m) * Math.PI * 0.5 + 0.0001) > 0.2 || (i > 0 && i < m) ? 1 : 0.2;
        const xo = rim(z) - 0.052;
        rows.push(
          [[0, -0.004, 0.7], [0.004, 0.01 * end, 0.95], [0.016, 0.014 * end, 1.1], [0.03, 0.01 * end, 0.95], [0.036, -0.006, 0.7]].map(([d, y, k]) => ({ p: V3(cx + s * (xo - d), ySill - 0.006 + y, z), c: shade(pad, k) }))
        );
      }
      room.sheet(rows, V3(0, 1, 0));
      room.note('sill pad');
    }
  }
  room.note('canopy seal', 2);
  /* The bow: its seal against the glass, the fasteners along its flange, a shoe where it lands on each rail. */
  if (bowZ != null) {
    room.as('bow seal');
    const n = low ? 10 : 24;
    const arc = [];
    for (let i = 0; i <= n; i++) arc.push(canopyAt(bowZ - 0.028, -Math.PI / 2 + 0.06 + ((Math.PI - 0.12) * i) / n, 0.014));
    room.add(tube(arc, 0.006, low ? 16 : 40, low ? 4 : 6), rubber);
    room.note('bow seal');
    room.as('bow fastener');
    const bolts = low ? 7 : 15;
    for (let i = 0; i < bolts; i++) {
      const a = -Math.PI / 2 + 0.16 + ((Math.PI - 0.32) * i) / (bolts - 1);
      for (const dz of low ? [0.015] : [-0.015, 0.015]) {
        const p = canopyAt(bowZ + dz, a, 0.023);
        const N = V3(cx - p.x, ySill - p.y, 0).normalize();
        const U = V3(0, 0, 1);
        room.add(post(0.0042, 0.0036, 0.004, 6), 0x4a5057, basis(p, U, new THREE.Vector3().crossVectors(N, U), N));
      }
    }
    room.note('bow fastener', bolts);
    room.as('bow shoe');
    for (const s of [-1, 1]) {
      const p = canopyAt(bowZ, s * (Math.PI / 2 - 0.05), 0.03);
      room.add(new THREE.BoxGeometry(0.034, 0.05, 0.07), 0x2a2e33, new THREE.Matrix4().makeTranslation(p.x - s * 0.006, ySill + 0.03, bowZ));
      if (!low) for (const dz of [-0.022, 0.022]) room.add(post(0.005, 0.0045, 0.004, 6), steel, local(new THREE.Matrix4().makeTranslation(p.x - s * 0.023, ySill + 0.036, bowZ + dz), 0, 0, 0, 0, (-s * Math.PI) / 2));
    }
    room.note('bow shoe', 2);
  }
  return 'jet';
}
