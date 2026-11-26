/**
 * A SIDE WALL, moulded: under the side windows a padded sill rail, then
 * panels in bays (an upper row and a lower, a rail between them, a rib at
 * each joint). Laid out in the hull's own (z, s) (surface.js), so it follows
 * the wall round its curve from the sill to the floor.
 */
import * as THREE from '../../vendor/three.module.js';
import { colour, shade, metric } from './surface.js';

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

/**
 * The wall under the side windows, as a strip in (z, s): stations along the
 * room, at each the angle the wall starts at (under the lowest pane there and
 * its surround) and where it meets the floor.
 */
export function wallStrip(S, { zA, zB, glassAt, width, yFloor, zlOf }, step = 0.05) {
  const n = Math.max(8, Math.ceil(((zB - zA) * S.k) / step));
  const yOf = (z, s) => S.at(z, s, 0).y;
  const st = [];
  for (let i = 0; i <= n; i++) {
    const z = lerp(zA, zB, i / n);
    const top = glassAt(z);
    st.push({ z, glass: top });
  }
  // Between panes (a post), ahead of the first and past the last: the sill's HEIGHT is carried across
  // from the nearest pane each side (the lower of the two), so the wall's top runs level.
  for (let i = 0; i < st.length; i++) {
    if (st[i].glass > -Infinity) continue;
    let a = i;
    let b = i;
    while (a >= 0 && st[a].glass === -Infinity) a--;
    while (b < st.length && st[b].glass === -Infinity) b++;
    const ya = a >= 0 ? yOf(st[a].z, st[a].glass) : null;
    const yb = b < st.length ? yOf(st[b].z, st[b].glass) : null;
    const y = ya != null && yb != null ? Math.min(ya, yb) : ya != null ? ya : yb;
    st[i].carried = y != null ? S.angleAtLocalY(st[i].z, y) : Math.PI / 2;
  }
  for (const x of st) {
    if (x.carried != null) x.glass = x.carried;
    const [, es0] = metric(S.h, x.z, x.glass);
    x.es = es0 * S.k;
    x.top = x.glass + (width + 0.014) / x.es;
    x.floor = S.angleAtLocalY(x.z, yFloor + 0.015);
    x.zl = zlOf(x.z);
    x.depth = (x.floor - x.top) * x.es;
  }
  // Smoothed along the room, never above what is over it: a wall's top edge is a line, not a staircase.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < st.length - 1; i++) st[i].top = Math.max(st[i].top, (st[i - 1].top + st[i + 1].top) / 2);
  }
  for (const x of st) x.depth = (x.floor - x.top) * x.es;
  return st;
}

export function sideWall(room, S, st, { inset, zPanel, D, low = false, bay = 0.46, ribs = true, railK = 1 }) {
  const cWall = colour(D.wall);
  const cLow = colour(D.low);
  const cRail = colour(D.rail);
  const cRib = colour(D.rib);
  // A point on the wall: station i (fractional), `d` metres down the wall from its top, `t` in from the liner.
  const at = (side, fi, d, t) => {
    const i0 = clamp(Math.floor(fi), 0, st.length - 2);
    const f = fi - i0;
    const a = st[i0];
    const b = st[i0 + 1];
    const z = lerp(a.z, b.z, f);
    const s = lerp(a.top, b.top, f) + d / lerp(a.es, b.es, f);
    return S.at(z, side * Math.min(s, lerp(a.floor, b.floor, f)), inset + t);
  };
  const depthAt = (fi) => {
    const i0 = clamp(Math.floor(fi), 0, st.length - 2);
    return lerp(st[i0].depth, st[i0 + 1].depth, fi - i0);
  };
  const faceAt = (side, fi) => {
    const i0 = clamp(Math.round(fi), 0, st.length - 1);
    return S.inward(st[i0].z, side * (st[i0].top + 0.2 / st[i0].es));
  };
  const last = st.length - 1;
  for (const side of [1, -1]) {
    /* The sill rail: a padded roll under the windows, the whole length. */
    room.as('sill rail');
    {
      const sec = low
        ? [[0, 0.004, 0.8], [0.012, 0.05, 1], [0.05, 0.046, 1], [0.082, 0.008, 0.7]]
        : [[0, 0.004, 0.75], [0.004, 0.034, 0.95], [0.016, 0.052, 1.08], [0.036, 0.056, 1], [0.058, 0.046, 0.92], [0.074, 0.026, 0.8], [0.084, 0.006, 0.66]];
      const rows = [];
      for (let i = 0; i <= last; i++) rows.push(sec.map(([d, t, k]) => ({ p: at(side, i, d, Math.max(0.004, t * railK)), c: shade(cRail, k) })));
      room.sheet(rows, faceAt(side, last / 2));
      room.note('sill rail');
    }
    /* Panels in bays: an upper row and a lower, a rail between them, a rib between bays. */
    const lenM = (st[last].z - st[0].z) * S.k;
    // Bays from the instrument panel aft (a rib at each joint); ahead of the panel, behind it, one plain stretch.
    let fP = 0;
    for (let i = 0; i < last; i++) if (st[i].zl < zPanel + 0.012) fP = i + clamp((zPanel + 0.012 - st[i].zl) / (st[i + 1].zl - st[i].zl || 1), 0, 1);
    const bays = Math.max(2, Math.round((lenM * (last - fP)) / last / bay));
    const gap = 0.012;
    const top0 = 0.096;
    const spans = [];
    if (fP > 1) spans.push([0, fP, false]);
    for (let bI = 0; bI < bays; bI++) spans.push([lerp(fP, last, bI / bays), lerp(fP, last, (bI + 1) / bays), ribs && bI > 0]);
    for (const [f0, f1, ribbed] of spans) {
      const dMin = Math.min(depthAt(f0), depthAt(f1), depthAt((f0 + f1) / 2));
      if (dMin < top0 + 0.2) continue;
      const split = top0 + (dMin - top0) * 0.44;
      const cells = [
        ['wall panel', top0, split - 0.022, cWall, 0.014],
        ['wall panel', split + 0.022, dMin - 0.02, cLow, 0.011],
      ];
      for (const [name, d0, d1, c, proud] of cells) {
        room.as(name);
        const fa = f0 + (gap / lenM) * last;
        const fb = f1 - (gap / lenM) * last;
        // A pillow: flat on top, rolled over at its edges (the roll `bev` metres wide).
        const bev = 0.022;
        const lenX = ((fb - fa) / last) * lenM;
        const hgt = d1 - d0;
        const marks = (total) => (low ? [0, bev, total - bev, total] : [0, bev * 0.4, bev, total / 3, (total * 2) / 3, total - bev, total - bev * 0.4, total]);
        const lift = (x, total) => Math.sin((Math.min(1, Math.min(x, total - x) / bev) * Math.PI) / 2);
        const xs = marks(lenX);
        const ys = marks(hgt);
        const rows = [];
        for (const x of xs) {
          const row = [];
          for (const yy of ys) {
            const k = Math.min(lift(x, lenX), lift(yy, hgt));
            row.push({ p: at(side, lerp(fa, fb, x / lenX), d0 + yy, -0.002 + proud * k), c: shade(c, 0.7 + 0.3 * k) });
          }
          rows.push(row);
        }
        room.sheet(rows, faceAt(side, (f0 + f1) / 2));
        room.note(name);
      }
      // The rail between the rows: a bright strip in its channel.
      room.as('wall rail');
      {
        const rows = [];
        const nn = low ? 1 : 3;
        for (let a = 0; a <= nn; a++) {
          const fi = lerp(f0, f1, a / nn);
          rows.push([[split - 0.012, 0.003, 0.7], [split - 0.008, 0.012, 1.05], [split + 0.008, 0.012, 0.95], [split + 0.012, 0.003, 0.65]].map(([d, t, k]) => ({ p: at(side, fi, d, t), c: shade(cRib, k) })));
        }
        room.sheet(rows, faceAt(side, (f0 + f1) / 2));
      }
      // The rib at the bay's forward edge: a half-round from the sill rail to the floor.
      if (ribbed) {
        room.as('wall rib');
        const w = 0.011;
        const fw = (w / lenM) * last;
        const rows = [];
        const nn = low ? 2 : 5;
        for (let a = 0; a <= nn; a++) {
          const d = lerp(0.086, dMin - 0.01, a / nn);
          rows.push([[-fw, 0.002, 0.65], [-fw * 0.5, 0.017, 0.95], [0, 0.021, 1.08], [fw * 0.5, 0.017, 0.95], [fw, 0.002, 0.65]].map(([df, t, k]) => ({ p: at(side, f0 + df, d, t), c: shade(cRib, k) })));
        }
        room.sheet(rows, faceAt(side, f0));
        room.note('wall rib');
      }
    }
    room.note('wall rail');
  }
  return { st, at, depthAt };
}

