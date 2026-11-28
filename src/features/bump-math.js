/**
 * The bumping maths, on plain numbers (no multiplayer, no THREE): one contact,
 * the swept test for two who passed through each other between frames, and
 * the sizes. Its own module so features/sky.js can use the same rule for
 * every body without pulling the multiplayer client into the first load;
 * ./bump.js re-exports all of it.
 */

/** A ride's bumping size: most of what is drawn, so wingtips can touch but a fin alone does not. */
export const BODY = 0.7;
export const SPAWN_SAFE_MS = 6000;
export const STUCK_START = 0.5;
export const STUCK_MS = 1000;
export const APART = 1.3;
export const RESTITUTION = 0.35;
export const MIN_PART = 2.5;
export const CRASH_SPEED = 12;
export const FX_COOL_MS = 800;
export const AIR_DV_MAX = 12;

/**
 * One contact, worked out: returns what this side should do, or null for no
 * contact. Pure maths on plain numbers, for the node tests.
 *   me, other: { x, y, z, vx, vy, vz, r, flat }  (`flat` for boats and cars: the push stays level)
 */
export function contact(me, other) {
  let nx = me.x - other.x;
  let ny = me.flat ? 0 : me.y - other.y;
  let nz = me.z - other.z;
  let d = Math.hypot(nx, ny, nz);
  const reach = me.r + other.r + lagSlack(me, other, nx, ny, nz, d);
  if (!(d < reach)) return null;
  if (d < 1e-3) {
    // Exactly on top of each other: part sideways, the same way on both sides would push both one way — use the ids' order at the caller.
    nx = 1;
    ny = 0;
    nz = 0;
    d = 1e-3;
  }
  nx /= d;
  ny /= d;
  nz /= d;
  const pen = reach - d;
  const vn = (me.vx - other.vx) * nx + (me.vy - other.vy) * ny + (me.vz - other.vz) * nz;
  let dv = 0;
  if (vn < 0) dv = -(1 + RESTITUTION) * vn * 0.5;
  // Always parting afterwards, at least a little: no two rides grinding along each other.
  if (vn + 2 * dv < MIN_PART) dv = Math.max(dv, (MIN_PART - vn) * 0.5);
  return { nx, ny, nz, pen, push: pen * 0.5 + 0.05, dv, closing: Math.max(0, -vn), frac: pen / reach };
}

/*
 * Closing fast, a little more room. Each game sees the other where it DRAWS
 * them, and on a busy machine that picture can be ten or twenty metres off
 * (the eight-tab playtest: two aeroplanes flown dead level at each other drew
 * each other 21 m apart at the nearest, and passed through). So the faster
 * two are coming together, the less close they must be to meet: 0.08 s of
 * their closing speed, at most 10 m — nothing at all for a gentle drift, a
 * wingspan for a head-on at 110 m/s. At that speed, passing that close IS a
 * collision, for a ten-year-old.
 */
export const LAG_SLACK_S = 0.08;
export const LAG_SLACK_MAX = 10;
export function lagSlack(me, other, nx, ny, nz, d) {
  const rvx = me.vx - other.vx;
  const rvy = me.flat ? 0 : me.vy - other.vy;
  const rvz = me.vz - other.vz;
  const closing = d > 1e-3 ? -(rvx * nx + rvy * ny + rvz * nz) / d : Math.hypot(rvx, rvy, rvz);
  return Math.min(LAG_SLACK_MAX, Math.max(0, closing) * LAG_SLACK_S);
}

/**
 * Two who went THROUGH each other since the last frame — a hitch, or 100 m/s
 * and more between them: measured in the eight-tab playtest on a busy Mac, two
 * aeroplanes closing head-on at 110 m/s were 27 m apart one frame and past
 * each other the next, and neither game saw them touch. `prev` and `cur` are
 * where I was relative to them then and now: if the line between passes
 * within reach, it was a bump — taken from the side we came from, so both
 * bounce back the way they came, the same as if the frames had been there.
 */
export function swept(prev, cur, me, other) {
  const flat = me.flat;
  const py = flat ? 0 : prev.y;
  const cy = flat ? 0 : cur.y;
  const lp = Math.hypot(prev.x, py, prev.z);
  const reach = me.r + other.r + lagSlack(me, other, prev.x, py, prev.z, lp);
  if (!(lp >= reach)) return null;
  const dx = cur.x - prev.x;
  const dy = cy - py;
  const dz = cur.z - prev.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  if (len2 < 1e-9) return null;
  const u = Math.max(0, Math.min(1, -(prev.x * dx + py * dy + prev.z * dz) / len2));
  if (Math.hypot(prev.x + dx * u, py + dy * u, prev.z + dz * u) >= reach) return null;
  const nx = prev.x / lp;
  const ny = py / lp;
  const nz = prev.z / lp;
  const along = cur.x * nx + cy * ny + cur.z * nz;
  const pen = reach - along;
  const vn = (me.vx - other.vx) * nx + (me.vy - other.vy) * ny + (me.vz - other.vz) * nz;
  let dv = 0;
  if (vn < 0) dv = -(1 + RESTITUTION) * vn * 0.5;
  if (vn + 2 * dv < MIN_PART) dv = Math.max(dv, (MIN_PART - vn) * 0.5);
  return { nx, ny, nz, pen, push: Math.min(30, pen * 0.5 + 0.05), dv, closing: Math.max(0, -vn), frac: 0, swept: true };
}

/**
 * Did we fly into each other (apart last frame, and no further since than
 * our speeds allow), or did one of us just appear there (a respawn, a
 * teleport)? Only the second is "stuck inside each other".
 */
export function flewInto(prev, cur, relVel, dt, reach, flat = false) {
  if (!prev || !(dt > 0)) return false;
  if (Math.hypot(prev.x, flat ? 0 : prev.y, prev.z) < reach) return false;
  const moved = Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z);
  return moved <= Math.hypot(relVel.x, relVel.y, relVel.z) * dt * 2 + 10;
}
