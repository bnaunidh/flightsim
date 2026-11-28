/**
 * The inside of one docked jet bridge, in numbers: no meshes, so
 * tests/features/jetway-walk.mjs can walk it in node.
 *
 * Four rooms laid over world/apron.js's own bridge (buildBridges/poseBridge),
 * in the world's x and z:
 *
 *   LINK     the fixed box from the terminal's wall to the rotunda
 *   ROTUNDA  the round drum the tunnel swings about
 *   TUNNEL   from the rotunda to the cab, sloping to the aeroplane's sill
 *   CAB      square to the fuselage, its mouth on the door
 *
 * They overlap where they join, and the WALLS are what is left of each room's
 * edge once the bits inside another room are cut away: short pieces, each a
 * solid for the walker and a strip of wall to draw. The link's end at the
 * terminal has no wall (the gate door is there, terminal/plan.js JET); the
 * cab's mouth is a wall you cannot pass, with the aeroplane's door beyond.
 */

/** Metres. Half-widths inside the walls, the rotunda's radius, the cab fore and aft of its centre. */
export const LINK_HW = 1.3;
export const ROT_R = 2.3;
export const TUNNEL_HW = 1.2;
export const CAB_HW = 1.65;
export const CAB_BACK = 1.5;
export const CAB_MOUTH = 2.5;
/** Floor to ceiling. */
export const HEAD = 2.5;
/** The floor's finish over the bridge's own floor line. */
export const LIFT = 0.06;
const PIECE = 0.3;
/** How far a room reaches back into the one it joins. */
const LAP = 1.2;

function rect(ox, oz, ax, az, s0, s1, hw, kind) {
  return {
    kind,
    ox, oz, ax, az, s0, s1, hw,
    along(x, z) {
      return (x - ox) * ax + (z - oz) * az;
    },
    across(x, z) {
      return (x - ox) * -az + (z - oz) * ax;
    },
    /** Inside, with `m` metres to spare (negative: that far outside still counts). */
    inside(x, z, m = 0) {
      const a = (x - ox) * ax + (z - oz) * az;
      const l = (x - ox) * -az + (z - oz) * ax;
      return a > s0 + m && a < s1 - m && Math.abs(l) < hw - m;
    },
    at(a, l) {
      return { x: ox + ax * a - az * l, z: oz + az * a + ax * l };
    },
  };
}

function disc(ox, oz, r, kind) {
  return {
    kind,
    ox, oz, r,
    inside(x, z, m = 0) {
      return Math.hypot(x - ox, z - oz) < r - m;
    },
  };
}

/**
 * @param {object} o
 *   rot   { x, y, z }   the rotunda's centre, y its floor (apron.bridges[i].rot)
 *   dock  { x, y, z }   the cab's centre when docked (its floor is y - 1.7)
 *   yaw   radians       the cab's yaw (dockYaw): it looks along (-sin, -cos)
 *   wall  { x, z }      unit vector from the rotunda to the terminal's wall
 *   door  metres        from the rotunda's centre to the gate door's threshold
 */
export function bridgeShape({ rot, dock, yaw, wall, door }) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const dx = dock.x - rot.x;
  const dz = dock.z - rot.z;
  const L = Math.hypot(dx, dz) || 1;
  const tx = dx / L;
  const tz = dz / L;
  const floor0 = rot.y + LIFT;
  const cabFloor = dock.y - 1.7 + LIFT;
  const link = rect(rot.x, rot.z, wall.x, wall.z, LAP, door, LINK_HW, 'link');
  const drum = disc(rot.x, rot.z, ROT_R, 'rot');
  const tun = rect(rot.x, rot.z, tx, tz, LAP, L, TUNNEL_HW, 'tun');
  const cab = rect(dock.x, dock.z, fx, fz, -CAB_BACK, CAB_MOUTH, CAB_HW, 'cab');
  const rooms = [link, drum, tun, cab];
  // The slope: level in the rotunda, level in the cab, one straight ramp between.
  const sA = ROT_R;
  const sB = Math.max(sA + 1, L - CAB_BACK);
  const ramp = (a) => floor0 + (cabFloor - floor0) * Math.max(0, Math.min(1, (a - sA) / (sB - sA)));

  const S = {
    rot, dock, yaw, L, floor0, cabFloor, link, drum, tun, cab, rooms, sA, sB,
    fwd: { x: fx, z: fz },
    dir: { x: tx, z: tz },
    slope: (cabFloor - floor0) / (sB - sA),
    ramp,
    /** In any room, with `m` to spare. */
    inside(x, z, m = 0) {
      return link.inside(x, z, m) || drum.inside(x, z, m) || tun.inside(x, z, m) || cab.inside(x, z, m);
    },
    /** The floor's height at (x, z), or null clear of the bridge (0.6 m of grace, so a wall never drops anybody). */
    floor(x, z) {
      if (tun.inside(x, z, 0)) return ramp(tun.along(x, z));
      if (cab.inside(x, z, -0.6)) return cabFloor;
      if (drum.inside(x, z, -0.6) || link.inside(x, z, -0.6)) return floor0;
      if (tun.inside(x, z, -0.6)) return ramp(tun.along(x, z));
      return null;
    },
    /** Where you stand to board: just inside the mouth. */
    mouth: cab.at(CAB_MOUTH - 0.2, 0),
    /** Where the walker is put down in the cab (the way off the aeroplane). */
    cabSpot: cab.at(-0.5, 0),
    /** The gate door's threshold, on the bridge's side. */
    doorSpot: link.at(door, 0),
    /** Under the tunnel, where the apron's lift column stands (poseBridge: 0.68 of the way from 2.4 m out to 1.7 m short). */
    leg: tun.at(2.4 + (L - 4.1) * 0.68, 0),
    pieces: [],
  };

  /* ---- the walls ---- */
  const others = (room, x, z) => rooms.some((r) => r !== room && r.inside(x, z, 0));
  const push = (room, x0, z0, x1, z1, nx, nz, o = {}) => {
    // What is inside another room is not wall: gone, or cut back to where it comes out of that room.
    const in0 = others(room, x0, z0);
    const in1 = others(room, x1, z1);
    if (in0 && in1) return;
    if (in0 !== in1) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 14; k++) {
        const m = (lo + hi) / 2;
        if (others(room, x0 + (x1 - x0) * m, z0 + (z1 - z0) * m) === in0) lo = m;
        else hi = m;
      }
      // (A few centimetres into the other room: the rotunda's wall is drawn as flats, and a hair of daylight showed at each join.)
      const len0 = Math.hypot(x1 - x0, z1 - z0) || 1;
      hi = in0 ? Math.max(0, hi - 0.05 / len0) : Math.min(1, hi + 0.05 / len0);
      const cx = x0 + (x1 - x0) * hi;
      const cz = z0 + (z1 - z0) * hi;
      if (in0) {
        x0 = cx;
        z0 = cz;
      } else {
        x1 = cx;
        z1 = cz;
      }
      o = { ...o, cut: true };
    }
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.01) return;
    const y0 = room === tun ? ramp(tun.along(x0, z0)) : room === cab ? cabFloor : floor0;
    const y1 = room === tun ? ramp(tun.along(x1, z1)) : room === cab ? cabFloor : floor0;
    S.pieces.push({ x0, z0, x1, z1, nx, nz, y0, y1, kind: room.kind, mouth: !!o.mouth, cut: !!o.cut, n: o.n || 0, len });
  };
  const edge = (room, a0, l0, a1, l1, na, nl, o = {}) => {
    const len = Math.hypot(a1 - a0, l1 - l0);
    const n = Math.max(1, Math.round(len / PIECE));
    // The normal, out of the room, in the world.
    const nx = room.ax * na - room.az * nl;
    const nz = room.az * na + room.ax * nl;
    for (let i = 0; i < n; i++) {
      const p = room.at(a0 + ((a1 - a0) * i) / n, l0 + ((l1 - l0) * i) / n);
      const q = room.at(a0 + ((a1 - a0) * (i + 1)) / n, l0 + ((l1 - l0) * (i + 1)) / n);
      push(room, p.x, p.z, q.x, q.z, nx, nz, { ...o, n: i });
    }
  };
  for (const r of [link, tun, cab]) {
    edge(r, r.s0, -r.hw, r.s1, -r.hw, 0, -1);
    edge(r, r.s0, r.hw, r.s1, r.hw, 0, 1);
    edge(r, r.s0, -r.hw, r.s0, r.hw, -1, 0);
    // The link's far end is the gate door; the cab's is the aeroplane's.
    if (r !== link) edge(r, r.s1, -r.hw, r.s1, r.hw, 1, 0, { mouth: r === cab });
  }
  const SEG = 48;
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    const c = ((i + 1) / SEG) * Math.PI * 2;
    const m = (a + c) / 2;
    push(drum, rot.x + Math.cos(a) * ROT_R, rot.z + Math.sin(a) * ROT_R, rot.x + Math.cos(c) * ROT_R, rot.z + Math.sin(c) * ROT_R, Math.cos(m), Math.sin(m), { n: i });
  }
  return S;
}

/** Each wall piece as the walker's oriented box: fn(x, z, headingDeg, halfLength, halfWidth, y0, y1). */
export function pieceSolid(p, fn, tag) {
  const T = 0.25;
  const heading = (Math.atan2(p.x1 - p.x0, -(p.z1 - p.z0)) * 180) / Math.PI;
  const lo = Math.min(p.y0, p.y1);
  const hi = Math.max(p.y0, p.y1);
  fn((p.x0 + p.x1) / 2 + p.nx * T, (p.z0 + p.z1) / 2 + p.nz * T, heading, p.len / 2 + 0.04, T, lo - 0.6, hi + HEAD + 0.6, tag);
}
