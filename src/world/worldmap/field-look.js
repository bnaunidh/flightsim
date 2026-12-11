/**
 * World Map — Preview: how each field's buildings and landmarks are drawn,
 * in the style of the map whose airport it is (worldmap/personas.js).
 *
 * Everything big goes into the field's one vertex-coloured Batch (airport-kit.js)
 * and everything small into its one instanced Detail (field-detail.js), so a
 * field is still a handful of draw calls by day however many shelters, silos or
 * radomes it has; the lights at night are one more (glowPoints). Every solid
 * thing is an obstacle box (terrain.js addObstacleAt), like the buildings
 * the field already had.
 *
 * Coordinates: the field's own frame — x along the runway from its centre,
 * z across it (north negative), y up from field elevation — the frame of
 * `a.layout`, `a.extras` and the group outstation.js puts the field in.
 * Landmarks are stored in world coordinates and converted here.
 */
import { dressStand, standPaint, tieDown, gsePark, paintNumber } from './field-detail.js';
import * as THREE from '../../vendor/three.module.js';
import { addObstacleAt } from '../terrain.js';
import { STYLES, styleOf } from './personas.js';

const ID = new THREE.Matrix4();

function shade(hex, k) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return c.getHex();
}

/* ------------------------------------------------------------------ */
/* Shapes                                                              */
/* ------------------------------------------------------------------ */

/**
 * A pitched roof over x0..x1 × z0..z1 at height y, ridge `rise` above it,
 * along the longer side (or along `axis`, 'x' or 'z'); `over` metres of eave
 * all round. Two slopes and two gable ends (in `endCol`: the wall's, where the
 * gable is a wall).
 */
export function gableRoof(b, x0, x1, z0, z1, y, rise, col, over = 0.8, axis = null, endCol = null) {
  x0 -= over; x1 += over; z0 -= over; z1 += over;
  const alongX = axis ? axis === 'x' : x1 - x0 >= z1 - z0;
  const end = endCol == null ? shade(col, 0.82) : endCol;
  if (alongX) {
    const zm = (z0 + z1) / 2;
    const top = y + rise;
    b.quad([x0, y, z1], [x1, y, z1], [x1, top, zm], [x0, top, zm], [0, 0, 1, 1], col);
    b.quad([x1, y, z0], [x0, y, z0], [x0, top, zm], [x1, top, zm], [0, 0, 1, 1], col);
    b.tri([x0, y, z0], [x0, y, z1], [x0, top, zm], [0, 0], [1, 0], [0.5, 1], end);
    b.tri([x1, y, z1], [x1, y, z0], [x1, top, zm], [0, 0], [1, 0], [0.5, 1], end);
  } else {
    const xm = (x0 + x1) / 2;
    const top = y + rise;
    b.quad([x1, y, z1], [x1, y, z0], [xm, top, z0], [xm, top, z1], [0, 0, 1, 1], col);
    b.quad([x0, y, z0], [x0, y, z1], [xm, top, z1], [xm, top, z0], [0, 0, 1, 1], col);
    b.tri([x0, y, z1], [x1, y, z1], [xm, top, z1], [0, 0], [1, 0], [0.5, 1], end);
    b.tri([x1, y, z0], [x0, y, z0], [xm, top, z0], [0, 0], [1, 0], [0.5, 1], end);
  }
}

/** A hipped roof (four slopes; a short ridge along the longer side): thatch and chalets. */
export function hipRoof(b, x0, x1, z0, z1, y, rise, col, over = 1.5) {
  x0 -= over; x1 += over; z0 -= over; z1 += over;
  const w = x1 - x0;
  const d = z1 - z0;
  const top = y + rise;
  const alongX = w >= d;
  const inset = (alongX ? d : w) / 2;
  const r0 = alongX ? [x0 + inset, top, (z0 + z1) / 2] : [(x0 + x1) / 2, top, z0 + inset];
  const r1 = alongX ? [x1 - inset, top, (z0 + z1) / 2] : [(x0 + x1) / 2, top, z1 - inset];
  const A = [x0, y, z1];
  const B = [x1, y, z1];
  const C = [x1, y, z0];
  const D = [x0, y, z0];
  const side = shade(col, 0.88);
  if (alongX) {
    b.quad(A, B, r1, r0, [0, 0, 1, 1], col);
    b.quad(C, D, r0, r1, [0, 0, 1, 1], col);
    b.tri(D, A, r0, [0, 0], [1, 0], [0.5, 1], side);
    b.tri(B, C, r1, [0, 0], [1, 0], [0.5, 1], side);
  } else {
    b.quad(B, C, r0, r1, [0, 0, 1, 1], col);
    b.quad(D, A, r1, r0, [0, 0, 1, 1], col);
    b.tri(A, B, r1, [0, 0], [1, 0], [0.5, 1], side);
    b.tri(C, D, r0, [0, 0], [1, 0], [0.5, 1], side);
  }
}

/** A barrel vault: a half (or shallower) cylinder lying along x or z. */
export function vault(b, x0, x1, z0, z1, y, rise, col, alongX = true, seg = 14) {
  const span = alongX ? z1 - z0 : x1 - x0;
  const len = alongX ? x1 - x0 : z1 - z0;
  const r = span / 2;
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false, Math.PI / 2, Math.PI);
  // Axis along z, the arc upwards (see the frame note in the header).
  g.rotateX(Math.PI / 2);
  g.scale(1, rise / r, 1);
  if (alongX) g.rotateY(Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  b.add(g, ID, col);
  g.dispose();
}

function sphere(b, r, x, y, z, col, seg = 14) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
  g.translate(x, y, z);
  b.add(g, ID, col);
  g.dispose();
}

/* ------------------------------------------------------------------ */
/* Buildings                                                           */
/* ------------------------------------------------------------------ */

const ROOFLIGHT = 0x5f7887;

/** The styles whose terminal is a house, not a hall: a long footprint is a row of them. */
export const LOW_TERMINALS = new Set(['pavilion', 'cottage', 'chalet', 'stilts']);

/**
 * How far this style's roof stands above the eaves `p.h` of a terminal part
 * (a whole terminal, a head house or a wing), metres: for the solid box round it.
 */
export function terminalRoofRise(p, st) {
  const T = st.terminal;
  const d = p.z1 - p.z0;
  const wing = p.head === false;
  if (T === 'hall') return p.h * (wing ? 0.2 : 0.28);
  if (T === 'block') return st.roof === 'sawtooth' && !wing ? 5 : wing ? 1.2 : 1.6 + p.h * 0.22;
  if (T === 'pavilion') return p.h * 0.35;
  if (T === 'chalet') return Math.min(d * 0.55, 11) - p.h * 0.2;
  if (T === 'stilts' || T === 'cottage') return Math.min(d * 0.45, 6) + 1;
  if (T === 'modules') return 1;
  return wing ? 1 : 1.5 + Math.max(3, p.h * 0.16);
}

/**
 * The terminal in this style. `s` is the plan's rect {x0,x1,z0,z1,h}; the
 * airside face is z1 (towards the runway). A long one comes with `s.parts`
 * (outstation.js fieldPlan, from airport-layout.js terminalParts): a head
 * house and a lower concourse wing either side. Pushes night windows to `night`.
 */
export function terminal(b, s, st, night) {
  // A clubhouse, a pavilion, a chalet or a stilt house is not a kilometre
  // long: on a big field's terminal footprint, a row of them with covered
  // walkways between.
  const low = LOW_TERMINALS.has(st.terminal);
  const W = s.x1 - s.x0;
  if (low && W > 110) {
    const n = Math.max(2, Math.round(W / 95));
    const gap = 16;
    const seg = (W - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x0 = s.x0 + i * (seg + gap);
      // Every other one a storey taller, set back a little: a village, not a terrace.
      const tall = i % 2 === 0;
      const d = s.z1 - s.z0;
      terminalBody(b, { x0, x1: x0 + seg, z0: s.z0 + (tall ? 0 : d * 0.15), z1: s.z1, h: tall ? s.h : s.h * 0.75 }, st, night, {});
      if (i) {
        b.box(gap + 2, 0.4, 5, x0 - gap / 2, 3.2, s.z1 - 4, shade(st.roofCol, 0.9));
        for (const dx of [-gap / 2 + 1, gap / 2 - 1]) b.box(0.4, 3, 0.4, x0 - gap / 2 + dx, 1.5, s.z1 - 2, shade(st.wall, 0.7));
      }
    }
    return;
  }
  if (s.parts && s.parts.length > 1) {
    for (const p of s.parts) terminalBody(b, p, st, night, { wing: !p.head, joined: true });
    const head = s.parts.find((p) => p.head);
    if (head) forecourtCanopy(b, head, st);
    return;
  }
  terminalBody(b, s, st, night, {});
  if (!low && st.terminal !== 'modules' && W >= 60) forecourtCanopy(b, s, st);
}

/**
 * The way in, on the landside (z0) of a head house or a one-piece terminal: a
 * canopy over the drop-off kerb on columns, and glazed entrance lobbies under it.
 */
function forecourtCanopy(b, s, st) {
  const W = s.x1 - s.x0;
  const cx = (s.x0 + s.x1) / 2;
  const len = Math.min(W * 0.82, 330);
  const y = Math.min(7.5, s.h * 0.45);
  const dep = W > 300 ? 14 : 9;
  b.box(len, 0.6, dep, cx, y, s.z0 - dep / 2, shade(st.roofCol, 0.95));
  b.box(len + 0.4, 1.1, 0.5, cx, y + 0.25, s.z0 - dep, st.trim);
  for (let x = cx - len / 2 + 4; x <= cx + len / 2 - 3.9; x += 24) b.box(0.7, y, 0.7, x, y / 2, s.z0 - 7.3, 0x8a8f92);
  const n = W > 300 ? 3 : W > 120 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = cx + (i - (n - 1) / 2) * (len / n);
    b.box(16, y - 1.2, 3.6, x, (y - 1.2) / 2, s.z0 - 1.8, st.glass);
    b.box(16.8, 0.5, 4.2, x, y - 0.95, s.z0 - 1.9, st.trim);
  }
}

/** One building of a terminal: `o.wing` a concourse wing (lower, plainer), `o.joined` one of several parts. */
function terminalBody(b, s, st, night, o) {
  const w = s.x1 - s.x0;
  const d = s.z1 - s.z0;
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  const h = s.h;
  const T = st.terminal;
  const wing = !!o.wing;
  if (T === 'hall') {
    // Gateway: a glazed hall, full height glass on the airside, a pale wave roof floating over it.
    b.box(w, h * 0.35, d, cx, h * 0.175, cz, st.wall);
    b.box(w * 0.985, h * 0.62, 0.5, cx, h * 0.66, s.z1 + 0.25, st.glass);
    b.box(w * 0.985, h * 0.62, 0.5, cx, h * 0.66, s.z0 - 0.25, shade(st.glass, 0.85));
    for (let x = s.x0 + 12; x < s.x1 - 6; x += 18) b.box(0.8, h * 0.62, 1.2, x, h * 0.66, s.z1 + 0.5, st.trim);
    b.box(w, h * 0.65, d - 2, cx, h * 0.675, cz, shade(st.wall, 0.92));
    // A wing's roof is shallower and stops at the head house's wall; the head's sails out past its ends.
    const ox = wing ? 0 : 6;
    const air = wing ? 6 : 10;
    const land = wing ? 3 : 8;
    vault(b, s.x0 - ox, s.x1 + ox, s.z0 - land, s.z1 + air, h, h * (wing ? 0.2 : 0.28), st.roofCol, true);
    b.box(w + ox * 2, 0.5, 0.5, cx, h - 0.05, s.z1 + air - 0.3, st.trim);
    // Roof plant, low on the crown.
    for (let x = s.x0 + 40; x < s.x1 - 30; x += wing ? 120 : 90) b.box(9, 2.2, 6, x, h + h * (wing ? 0.2 : 0.28) + 0.6, cz + 1, 0x8d9296);
    night.push([cx, h * 0.6, s.z1 + 1.5, w * 0.9]);
  } else if (T === 'block') {
    // Concrete or brick, punched windows, a parapet round a flat roof.
    b.box(w, h, d, cx, h / 2, cz, st.wall);
    const rows = wing ? [[h * 0.56, h * 0.3]] : [[h * 0.3, h * 0.18], [h * 0.72, h * 0.18]];
    for (const [y, wh] of rows) for (let x = s.x0 + 6; x < s.x1 - 4; x += 9) b.box(5, wh, 0.4, x, y, s.z1 + 0.2, st.glass);
    b.box(w + 0.8, 1, d + 0.8, cx, h + 0.5, cz, shade(st.wall, 0.8));
    if (st.roof === 'sawtooth' && !wing) {
      for (let x = s.x0; x < s.x1 - 8; x += 16) gableRoof(b, x, x + 16, s.z0, s.z1, h, 5, st.roofCol, 0);
    } else {
      b.box(w - 1.6, 0.12, d - 1.6, cx, h + 1.04, cz, st.roofCol);
      if (wing) {
        for (let x = s.x0 + 30; x < s.x1 - 20; x += 70) b.box(8, 2.4, 5, x, h + 2.2, cz, 0x8d9296);
      } else if (w > 120) {
        // The top floor, set back: offices over the hall, with a strip of glass all the way round.
        const tw = w * 0.5;
        const th = h * 0.22;
        const td = d * 0.5;
        b.box(tw, th, td, cx, h + 1 + th / 2, cz, shade(st.wall, 1.06));
        b.box(tw + 0.3, th * 0.45, td + 0.3, cx, h + 1 + th * 0.55, cz, st.glass);
        b.box(tw + 1.2, 0.5, td + 1.2, cx, h + 1 + th + 0.25, cz, st.roofCol);
      }
    }
    night.push([cx, h * 0.5, s.z1 + 1.5, w * 0.8]);
  } else if (T === 'modules') {
    // A polar station: insulated red modules on legs, linked, snow on top.
    const n = Math.max(2, Math.round(w / 28));
    const mw = (w - (n - 1) * 4) / n;
    for (let i = 0; i < n; i++) {
      const x = s.x0 + mw / 2 + i * (mw + 4);
      for (const lx of [-mw / 2 + 1.5, mw / 2 - 1.5]) for (const lz of [-d / 2 + 1.5, d / 2 - 1.5]) b.box(0.6, 2.4, 0.6, x + lx, 1.2, cz + lz, 0x55595c);
      b.box(mw, h - 2.4, d, x, 2.4 + (h - 2.4) / 2, cz, i % 2 ? shade(st.wall, 1.1) : st.wall);
      for (let k = -1; k <= 1; k++) b.box(2.2, 1.2, 0.3, x + k * mw * 0.3, 2.4 + (h - 2.4) * 0.55, s.z1 + 0.15, st.glass);
      b.box(mw + 0.4, 0.5, d + 0.4, x, h + 0.25, cz, st.roofCol);
      if (i) b.box(4, 2.4, 3, x - mw / 2 - 2, 2.4 + 1.6, cz, 0x8a8f92);
      // The steps up to the door of the first one.
      if (!i) for (let k = 0; k < 4; k++) b.box(2, 0.3, 0.7, x, 0.3 + k * 0.6, s.z1 + 2.6 - k * 0.7, 0x6a6f73);
    }
    night.push([cx, h * 0.6, s.z1 + 1.5, w * 0.8]);
  } else if (T === 'pavilion') {
    // The tropics: white columns, open sides, a deep thatch overhang.
    b.box(w, 0.6, d, cx, 0.3, cz, 0xd8d0be);
    b.box(w * 0.6, h * 0.62, d * 0.55, cx, h * 0.31, cz, st.wall);
    for (let x = s.x0 + 2; x <= s.x1 - 2; x += 8) for (const z of [s.z0 + 1.5, s.z1 - 1.5]) b.cyl(0.45, 0.5, h * 0.7, x, 0, z, 0xf4f1ea, 8);
    hipRoof(b, s.x0, s.x1, s.z0, s.z1, h * 0.7, h * 0.65, st.roofCol, 3.5);
    // A ridge vent under its own little roof, the way a big thatch breathes.
    if (w > 40) hipRoof(b, cx - w * 0.16, cx + w * 0.16, cz - 2.5, cz + 2.5, h * 1.3, h * 0.2, shade(st.roofCol, 0.9), 1);
    night.push([cx, h * 0.35, s.z1, w * 0.6]);
  } else if (T === 'chalet') {
    // Mountains: a stone footing, a timber upper storey, a steep dark roof with deep eaves.
    b.box(w, h * 0.42, d, cx, h * 0.21, cz, 0x8c8a84);
    b.box(w, h * 0.38, d, cx, h * 0.61, cz, st.wall);
    for (let x = s.x0 + 5; x < s.x1 - 3; x += 7) b.box(3.2, h * 0.16, 0.35, x, h * 0.62, s.z1 + 0.2, st.glass);
    const rise = Math.min(d * 0.55, 11);
    gableRoof(b, s.x0, s.x1, s.z0, s.z1, h * 0.8, rise, st.roofCol, 2.2, w >= d ? 'x' : 'z');
    if (w > 36) {
      // A cross gable through the middle: the hall, a tall window to the apron and the door to the road.
      const gw = Math.min(16, w * 0.3);
      b.box(gw, h * 0.8, d + 6, cx, h * 0.4, cz, st.wall);
      b.box(gw + 0.3, h * 0.3, d + 6.3, cx, h * 0.15, cz, 0x8c8a84);
      b.box(gw * 0.6, h * 0.5, 0.4, cx, h * 0.5, s.z1 + 3.2, st.glass);
      gableRoof(b, cx - gw / 2, cx + gw / 2, s.z0 - 3, s.z1 + 3, h * 0.8, rise * 0.8, st.roofCol, 1.6, 'z', shade(st.wall, 0.9));
    }
    b.box(2, rise + 2, 2, s.x0 + w * 0.2, h * 0.8 + (rise + 2) / 2, cz - d * 0.2, 0x7a7872);
    night.push([cx, h * 0.6, s.z1 + 1.5, w * 0.8]);
  } else if (T === 'stilts') {
    // A delta: tarred timber on piles above the flood line.
    for (let x = s.x0 + 2; x <= s.x1 - 2; x += 6) for (const z of [s.z0 + 1.5, s.z1 - 1.5]) b.box(0.5, 2.2, 0.5, x, 1.1, z, 0x3c3226);
    b.box(w, 0.5, d + 3, cx, 2.35, cz + 1.5, 0x6b5a44);
    b.box(w, h - 2.6, d, cx, 2.6 + (h - 2.6) / 2, cz, st.wall);
    for (let x = s.x0 + 4; x < s.x1 - 2; x += 6) b.box(2, 1.2, 0.3, x, 2.6 + (h - 2.6) * 0.5, s.z1 + 0.15, st.glass);
    gableRoof(b, s.x0, s.x1, s.z0, s.z1, h, Math.min(d * 0.45, 6), st.roofCol, 1);
    // The steps down from the deck to the apron.
    for (let k = 0; k < 5; k++) b.box(2.4, 0.25, 0.6, cx, 2.2 - k * 0.5, s.z1 + 3.3 + k * 0.6, 0x6b5a44);
    night.push([cx, h * 0.6, s.z1 + 1.5, w * 0.8]);
  } else if (T === 'cottage') {
    // A clubhouse: rendered or stone walls, small windows, a pitched roof and a chimney.
    const hh = Math.min(h, 8);
    b.box(w, hh, d, cx, hh / 2, cz, st.wall);
    const storeys = hh > 6.5 ? [hh * 0.28, hh * 0.72] : [hh * 0.5];
    for (const y of storeys) for (let x = s.x0 + 4; x < s.x1 - 2; x += 6) b.box(2.2, 1.5, 0.3, x, y, s.z1 + 0.15, st.glass);
    const rise = Math.min(d * 0.45, 6);
    gableRoof(b, s.x0, s.x1, s.z0, s.z1, hh, rise, st.roofCol, 0.7, w >= d ? 'x' : 'z');
    // A porch to the apron under its own gable, the door in it.
    const pw = Math.min(7, w * 0.3);
    b.box(pw, hh * 0.62, 3, cx, hh * 0.31, s.z1 + 1.5, shade(st.wall, 0.96));
    b.box(2.2, 2.3, 0.3, cx, 1.15, s.z1 + 3.05, st.trim);
    gableRoof(b, cx - pw / 2, cx + pw / 2, s.z1 - 2, s.z1 + 3, hh * 0.62, pw * 0.3, st.roofCol, 0.5, 'z');
    b.box(1.4, rise + 1.5, 1.4, s.x0 + 3, hh + (rise + 1.5) / 2, cz, shade(st.wall, 0.8));
    night.push([cx, hh * 0.5, s.z1 + 1.2, w * 0.7]);
  } else {
    // 'glass': a rendered box with a band of glass along the airside (Kestrel's own).
    b.box(w, h, d, cx, h / 2, cz, st.wall);
    b.box(w * 0.96, h * 0.42, 0.4, cx, h * 0.55, s.z1 + 0.2, st.glass);
    for (let x = s.x0 + 8; x < s.x1 - 4; x += 12) b.box(0.6, h * 0.42, 0.7, x, h * 0.55, s.z1 + 0.4, st.trim);
    if (wing) {
      // A wing: its roof a plain slab, a brow over the gates' doors.
      b.box(w, 0.7, d + 4, cx, h + 0.35, cz + 1, st.roofCol);
      for (let x = s.x0 + 30; x < s.x1 - 20; x += 80) b.box(8, 2.2, 5, x, h + 1.8, cz - 2, 0x8d9296);
    } else {
      // The hall: the roof floats out past the glass over the stands and over the kerb, and a
      // long glazed lantern down the middle lights the floor under it.
      b.box(w * 0.96, h * 0.3, 0.4, cx, h * 0.6, s.z0 - 0.2, shade(st.glass, 0.85));
      const ox = o.joined ? 2 : Math.min(3, w * 0.04);
      b.box(w + ox * 2, 0.9, d + 12, cx, h + 0.45, cz - 1, st.roofCol);
      b.box(w + ox * 2 + 0.3, 0.5, d + 12.3, cx, h - 0.2, cz - 1, shade(st.wall, 0.78));
      const mh = Math.max(3, h * 0.16);
      const mw = w * 0.72;
      const md = d * 0.34;
      b.box(mw, mh, md, cx, h + 0.9 + mh / 2, cz, st.glass);
      b.box(mw + 3, 0.6, md + 3, cx, h + 0.9 + mh + 0.3, cz, st.roofCol);
    }
    night.push([cx, h * 0.55, s.z1 + 1.5, w * 0.9]);
  }
  if (st.snow && T !== 'modules') b.box(w * 0.98, 0.3, d * 0.98, cx, (T === 'cottage' ? Math.min(h, 8) : h) + (T === 'block' ? 1.15 : 1.05), cz, 0xf4f7fa);
}

/** The control tower in this style. `s` its rect; `h` the cab floor. */
export function tower(b, s, st, night) {
  const w = s.x1 - s.x0;
  const d = s.z1 - s.z0;
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  const h = s.h;
  const T = st.tower;
  if (T === 'slender') {
    // A tall tapering shaft and a wide flared cab, on a low round base building.
    b.cyl(w * 0.5, w * 0.5, 5, cx, 0, cz, shade(st.towerCol, 0.92), 16);
    b.cyl(w * 0.51, w * 0.51, 1.6, cx, 2.2, cz, st.glass, 16);
    b.cyl(w * 0.24, w * 0.36, h, cx, 0, cz, st.towerCol, 16);
    b.cyl(w * 0.58, w * 0.3, 3, cx, h - 1, cz, shade(st.towerCol, 0.9), 16);
    b.cyl(w * 0.66, w * 0.58, 4.6, cx, h + 2, cz, st.glass, 16);
    b.cyl(w * 0.72, w * 0.66, 0.9, cx, h + 6.6, cz, st.trim, 16);
    b.cyl(w * 0.2, w * 0.2, 1.6, cx, h + 7.5, cz, 0xb9bec2, 10);
    b.cyl(0.3, 0.3, 8, cx, h + 9.1, cz, 0xd0d0d0, 6);
    night.push([cx, h + 4, cz, 3]);
  } else if (T === 'square') {
    // Military: an ops block, a concrete tower rising out of it, a glazed square cab, an aerial.
    const sw = w * 0.5;
    const bh = Math.min(9, h * 0.3);
    b.box(w, bh, d, cx, bh / 2, cz, shade(st.towerCol, 0.94));
    for (const y of [bh * 0.3, bh * 0.72]) b.box(w * 0.8, bh * 0.16, d + 0.3, cx, y, cz, st.glass);
    b.box(w + 0.6, 0.6, d + 0.6, cx, bh + 0.3, cz, shade(st.towerCol, 0.75));
    b.box(sw, h, sw, cx, h / 2, cz, st.towerCol);
    b.box(sw + 2.6, 0.6, sw + 2.6, cx, h - 0.3, cz, shade(st.towerCol, 0.8));
    b.box(sw + 3, 4, sw + 3, cx, h + 2, cz, st.glass);
    b.box(sw + 3.8, 0.8, sw + 3.8, cx, h + 4.4, cz, shade(st.towerCol, 0.75));
    b.cyl(0.25, 0.25, 9, cx + sw / 3, h + 4.8, cz, 0x9a9a9a, 6);
    if (st.snow) {
      b.box(sw + 3.6, 0.3, sw + 3.6, cx, h + 4.95, cz, 0xf4f7fa);
      b.box(w + 0.4, 0.3, d + 0.4, cx, bh + 0.75, cz, 0xf4f7fa);
    }
    night.push([cx, h + 2, cz, 2]);
  } else if (T === 'club') {
    // A small field: a slim tower in the clubhouse's walls with a glass room on top; at a strip, a hut and a lookout.
    const tall = h > 10;
    const sw = tall ? Math.min(w, 7) : Math.min(w, 6);
    const sd = tall ? Math.min(d, 7) : Math.min(d, 6);
    if (tall) {
      // The base: the briefing room it grows out of.
      b.box(Math.min(w, 13), 4.2, Math.min(d, 11), cx, 2.1, cz, st.towerCol);
      b.box(Math.min(w, 13) + 0.2, 1.3, Math.min(d, 11) + 0.2, cx, 2.4, cz, st.glass);
      b.box(Math.min(w, 13) + 0.8, 0.4, Math.min(d, 11) + 0.8, cx, 4.4, cz, st.roofCol);
    }
    b.box(sw, h, sd, cx, h / 2, cz, st.towerCol);
    b.box(sw + 2.2, 0.4, sd + 2.2, cx, h - 0.2, cz, shade(st.towerCol, 0.8));
    b.box(sw + 1.6, 3.2, sd + 1.6, cx, h + 1.6, cz, st.glass);
    if (st.roof === 'gable' || st.roof === 'steep' || st.roof === 'thatch') gableRoof(b, cx - sw / 2 - 1, cx + sw / 2 + 1, cz - sd / 2 - 1, cz + sd / 2 + 1, h + 3.2, 2.2, st.roofCol, 0.5);
    else b.box(sw + 2.4, 0.5, sd + 2.4, cx, h + 3.45, cz, st.roofCol);
    b.cyl(0.08, 0.08, 4, cx + sw * 0.3, h + 3.4, cz, 0xb0b0b0, 5);
    night.push([cx, h + 1.6, cz, 2]);
  } else if (T === 'lattice') {
    // A steel lattice tower with a cab: four splayed legs, braces, a small cab on top, the steps up to it.
    const tw = Math.min(w, 6.5);
    const o = tw / 2 - 0.3;
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.tube(cx + lx * o * 1.7, 0, cz + lz * o * 1.7, cx + lx * o, h, cz + lz * o, 0.22, st.towerCol, 6);
    for (let y = 3; y < h - 1; y += 3) {
      const k = o * (1.7 - (0.7 * y) / h);
      for (const f of [-1, 1]) {
        b.box(k * 2, 0.22, 0.22, cx, y, cz + f * k, st.towerCol);
        b.box(0.22, 0.22, k * 2, cx + f * k, y, cz, st.towerCol);
      }
    }
    b.box(tw + 0.6, 0.3, tw + 0.6, cx, h + 0.15, cz, 0x55595c);
    b.box(tw, 2.8, tw, cx, h + 1.7, cz, st.wall);
    b.box(tw + 0.1, 1.3, tw + 0.1, cx, h + 2, cz, st.glass);
    b.box(tw + 0.8, 0.4, tw + 0.8, cx, h + 3.3, cz, st.roofCol);
    b.cyl(0.07, 0.07, 3.5, cx + o, h + 3.5, cz - o, 0xb0b0b0, 5);
    night.push([cx, h + 1.8, cz, 2]);
  } else {
    // 'concrete': Kestrel's: a two-storey base, a slim ribbed shaft, a gallery, an eight-sided glazed cab and its roof.
    const sw = Math.max(5, w * 0.45);
    const bh = Math.min(7, h * 0.25);
    b.box(w, bh, d, cx, bh / 2, cz, shade(st.towerCol, 0.95));
    b.box(w + 0.2, bh * 0.3, d + 0.2, cx, bh * 0.62, cz, st.glass);
    b.box(w + 0.8, 0.5, d + 0.8, cx, bh + 0.25, cz, st.roofCol);
    b.box(sw, h, sw, cx, h / 2, cz, st.towerCol);
    for (const k of [-1, 1]) b.box(sw * 0.3, h - 2, sw + 0.5, cx + k * sw * 0.22, h / 2 - 1, cz, shade(st.towerCol, 0.9));
    const R = sw * 0.5 + 3.4;
    b.cyl(R + 0.9, R - 1.4, 1.6, cx, h - 1.4, cz, shade(st.towerCol, 0.85), 8);
    b.cyl(R + 0.4, R - 0.3, 4.2, cx, h + 0.2, cz, st.glass, 8);
    b.cyl(R + 1, R + 1, 0.6, cx, h + 4.4, cz, st.roofCol, 8);
    b.cyl(R * 0.3, R * 0.3, 1.4, cx, h + 5, cz, 0xb9bec2, 8);
    b.cyl(0.2, 0.2, 7, cx, h + 6.4, cz, 0xd0d0d0, 6);
    night.push([cx, h + 2.1, cz, 2]);
  }
}

/* ------------------------------------------------------------------ */
/* Hangars                                                             */
/* ------------------------------------------------------------------ */

/** Translucent sheets let into a pitched roof: `n` a slope, each `len` along the ridge, from 25% to 80% of the way up. */
function roofLights(b, x0, x1, z0, z1, y, rise, axis, n) {
  const lift = 0.12;
  const u0 = 0.25;
  const u1 = 0.8;
  if (axis === 'z') {
    const xm = (x0 + x1) / 2;
    const step = (z1 - z0) / n;
    const len = Math.min(step * 0.42, 6);
    for (let i = 0; i < n; i++) {
      const za = z0 + (i + 0.5) * step - len / 2;
      const zb = za + len;
      const W = (u, z) => [x0 + (xm - x0) * u, y + rise * u + lift, z];
      const E = (u, z) => [x1 - (x1 - xm) * u, y + rise * u + lift, z];
      b.quad(W(u0, za), W(u0, zb), W(u1, zb), W(u1, za), [0, 0, 1, 1], ROOFLIGHT);
      b.quad(E(u0, zb), E(u0, za), E(u1, za), E(u1, zb), [0, 0, 1, 1], ROOFLIGHT);
    }
  } else {
    const zm = (z0 + z1) / 2;
    const step = (x1 - x0) / n;
    const len = Math.min(step * 0.42, 6);
    for (let i = 0; i < n; i++) {
      const xa = x0 + (i + 0.5) * step - len / 2;
      const xb = xa + len;
      const S = (u, x) => [x, y + rise * u + lift, z1 - (z1 - zm) * u];
      const N = (u, x) => [x, y + rise * u + lift, z0 + (zm - z0) * u];
      b.quad(S(u0, xa), S(u0, xb), S(u1, xb), S(u1, xa), [0, 0, 1, 1], ROOFLIGHT);
      b.quad(N(u0, xb), N(u0, xa), N(u1, xa), N(u1, xb), [0, 0, 1, 1], ROOFLIGHT);
    }
  }
}

/** A gambrel (two pitches a side) over x0..x1, its ridge along z: a barn's roof, with its board ends. */
function gambrelRoof(b, x0, x1, z0, z1, y, rise, col, wallCol, over = 0.6) {
  const q = (x1 - x0) * 0.2;
  const k = rise * 0.62;
  const xm = (x0 + x1) / 2;
  const za = z0 - over;
  const zb = z1 + over;
  const P = [[x0 - over, y - 0.2], [x0 + q, y + k], [xm, y + rise], [x1 - q, y + k], [x1 + over, y - 0.2]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = P[i];
    const [bx, by] = P[i + 1];
    b.quad([ax, ay, za], [ax, ay, zb], [bx, by, zb], [bx, by, za], [0, 0, 1, 1], i === 0 || i === 3 ? shade(col, 0.9) : col);
  }
  // The ends, in the walls' boards.
  for (const [z, f] of [[z1, 1], [z0, -1]]) {
    const pt = (i) => [P[i][0], Math.max(P[i][1], y), z];
    const A = f > 0 ? [x0, y, z] : [x1, y, z];
    const B = f > 0 ? [x1, y, z] : [x0, y, z];
    const a1 = f > 0 ? pt(1) : pt(3);
    const b1 = f > 0 ? pt(3) : pt(1);
    b.quad(A, B, b1, a1, [0, 0, 1, 1], wallCol);
    b.tri(a1, b1, pt(2), [0, 0], [1, 0], [0.5, 1], wallCol);
  }
}

/**
 * The doors of a hangar, on a wall that faces +z at `z`: sliding leaves on two
 * tracks (alternate leaves stand a little proud), the track's header over
 * them, and the bottom rail's kerb.
 */
function hangarDoor(b, cx, z, dw, dh, col, trim) {
  const n = Math.max(2, Math.min(8, Math.round(dw / Math.max(6, dh * 0.75))));
  const lw = dw / n;
  for (let i = 0; i < n; i++) {
    const out = i % 2 ? 0.5 : 0.22;
    b.box(lw + 0.3, dh, 0.25, cx - dw / 2 + (i + 0.5) * lw, dh / 2, z + out, i % 2 ? col : shade(col, 1.14));
    // A row of small windows across each leaf.
    if (dh > 4.5) b.box(lw * 0.7, Math.min(1.1, dh * 0.09), 0.1, cx - dw / 2 + (i + 0.5) * lw, dh * 0.56, z + out + 0.13, 0x33414c);
  }
  b.box(dw + 1.6, Math.max(0.7, dh * 0.07), 1, cx, dh + Math.max(0.35, dh * 0.035), z + 0.4, trim);
}

/**
 * A hangar in this style, doors on the airside (z1). `n` its number on the
 * field, painted over the door; `D` the field's small things (or null).
 */
export function hangar(b, s, st, night = null, D = null, n = 0) {
  const d = s.z1 - s.z0;
  const cz = (s.z0 + s.z1) / 2;
  const h = s.h;
  const T = st.hangar;
  const door = shade(st.hangarCol, 0.46);
  const trim = shade(st.hangarCol, 0.3);
  const W = s.x1 - s.x0;
  if (T === 'shelter' || T === 'quonset') {
    const cx = (s.x0 + s.x1) / 2;
    // A hardened aircraft shelter (a squat concrete vault) or a Quonset hut (ribbed steel): the arch from the ground.
    vault(b, s.x0, s.x1, s.z0, s.z1, 0, h, st.hangarCol, false, T === 'shelter' ? 12 : 14);
    if (T === 'shelter') {
      // The concrete portal the doors hang in, a little proud of the arch.
      vault(b, s.x0 - 0.8, s.x1 + 0.8, s.z1 - 2.4, s.z1 + 0.4, 0, h + 0.8, shade(st.hangarCol, 0.86), false, 12);
      hangarDoor(b, cx, s.z1 + 0.4, W * 0.7, h * 0.74, door, trim);
      // The exhaust deflector behind.
      b.box(W * 0.5, h * 0.4, 1.2, cx, h * 0.2, s.z0 - 0.6, shade(st.hangarCol, 0.8));
    } else {
      for (let k = 1; k <= 3; k++) vault(b, s.x0 - 0.2, s.x1 + 0.2, s.z0 + (d * k) / 4 - 0.4, s.z0 + (d * k) / 4 + 0.4, 0, h + 0.2, shade(st.hangarCol, 0.82), false, 14);
      hangarDoor(b, cx, s.z1, W * 0.62, h * 0.66, door, trim);
      // Snow lying on the crown: as wide as the arch is at that height.
      if (st.snow) vault(b, cx - W * 0.33, cx + W * 0.33, s.z0 + 0.5, s.z1 - 0.5, h * 0.745, h * 0.27, 0xf4f7fa, false, 10);
    }
    if (D) {
      D.box(1, 2.1, 0.12, cx + W * 0.4, 1.05, s.z1 + (T === 'shelter' ? 0.5 : 0.1), 0x2a2f33);
      if (n) paintNumber(D, n, cx, h * (T === 'shelter' ? 0.74 : 0.66) + h * 0.11, s.z1 + (T === 'shelter' ? 1.5 : 0.7), h * 0.1, 0xf2f2ee);
    }
    if (night) night.push([cx, h * 0.8, s.z1 + 1.5, 2, 0xfff1d6]);
    return;
  }
  // The others have an office and stores down one side, inside the same footprint: the outboard side.
  const aw = Math.max(4, Math.min(14, W * 0.14));
  const left = (s.x0 + s.x1) / 2 <= 0;
  const hx0 = left ? s.x0 + aw : s.x0;
  const hx1 = left ? s.x1 : s.x1 - aw;
  const w = hx1 - hx0;
  const cx = (hx0 + hx1) / 2;
  const ax = left ? s.x0 + aw / 2 : s.x1 - aw / 2;
  const ah = Math.max(3.2, Math.min(8, h * 0.42));
  const ad = d * 0.78;
  const az = s.z0 + ad / 2;
  b.box(aw, ah, ad, ax, ah / 2, az, shade(st.hangarCol, 1.04));
  for (const y of ah > 6 ? [ah * 0.28, ah * 0.74] : [ah * 0.55]) {
    b.box(0.3, ah > 6 ? 1.3 : 1.2, ad * 0.86, left ? s.x0 - 0.05 : s.x1 + 0.05, y, az, st.glass);
    b.box(aw * 0.8, ah > 6 ? 1.3 : 1.2, 0.3, ax, y, s.z0 + ad + 0.05, st.glass);
  }
  b.box(aw + 0.5, 0.4, ad + 0.5, ax, ah + 0.2, az, shade(st.roofCol, 0.9));
  let dh;
  if (T === 'barn') {
    // A farm barn: boards, a gambrel roof, a big white sliding door with a hay door over it.
    const wall = h * 0.5;
    b.box(w, wall, d, cx, wall / 2, cz, st.hangarCol);
    gambrelRoof(b, hx0, hx1, s.z0, s.z1, wall, h - wall, 0x4d4a46, st.hangarCol);
    dh = wall * 0.9;
    hangarDoor(b, cx, s.z1, w * 0.62, dh, 0xe9e2d4, 0x4d4a46);
    b.box(w * 0.14, (h - wall) * 0.3, 0.3, cx, wall + (h - wall) * 0.42, s.z1 + 0.15, 0xe9e2d4);
  } else if (T === 'shed') {
    // A steel shed: clad walls, a shallow pitch with rooflights, the doors in the gable end.
    const wall = h * 0.76;
    const rise = h - wall;
    b.box(w, wall, d, cx, wall / 2, cz, st.hangarCol);
    gableRoof(b, hx0, hx1, s.z0, s.z1, wall, rise, st.roofCol, 0.5, 'z', shade(st.hangarCol, 0.95));
    roofLights(b, hx0 - 0.5, hx1 + 0.5, s.z0, s.z1, wall, rise, 'z', Math.max(2, Math.round(d / 14)));
    b.box(w + 0.3, Math.min(1.4, wall * 0.14), d + 0.2, cx, Math.min(0.7, wall * 0.07), cz - 0.2, shade(st.hangarCol, 0.5));
    dh = wall * 0.86;
    hangarDoor(b, cx, s.z1, w * 0.84, dh, door, trim);
  } else {
    // 'arch': a big maintenance hangar, the doors in the arched end, bands of rooflight over the bays.
    const wall = h * 0.5;
    b.box(w, wall, d, cx, wall / 2, cz, st.hangarCol);
    vault(b, hx0, hx1, s.z0, s.z1, wall, h - wall, shade(st.hangarCol, 0.92), false, 16);
    const nb = Math.max(2, Math.round(d / 26));
    for (let k = 0; k < nb; k++) {
      const z = s.z0 + ((k + 0.5) * d) / nb;
      vault(b, hx0 + w * 0.1, hx1 - w * 0.1, z - 2.2, z + 2.2, wall + (h - wall) * 0.36, (h - wall) * 0.64 + 0.3, ROOFLIGHT, false, 10);
    }
    // The eaves gutter along each side and a darker plinth.
    b.box(w + 0.7, 0.6, d + 0.3, cx, wall - 0.1, cz, trim);
    b.box(w + 0.3, 1.4, d + 0.2, cx, 0.7, cz - 0.2, shade(st.hangarCol, 0.5));
    dh = wall * 0.94;
    hangarDoor(b, cx, s.z1, w * 0.88, dh, door, trim);
  }
  if (D) {
    // A way in for people, a lamp over the doors, vents on the ridge.
    D.box(1.1, 2.1, 0.12, ax, 1.05, s.z0 + ad + 0.2, 0x2a2f33);
    D.box(1.5, 0.12, 0.5, ax, 2.3, s.z0 + ad + 0.3, 0xd8dadb);
    for (let k = 1; k <= 3; k++) D.box(1.6, 0.9, 1.6, cx, h + 0.3, s.z0 + (d * k) / 4, 0x8d949c);
    // The door tracks let into the apron, and the hangar's number over the doors.
    D.box(w * 0.9, 0.03, 0.14, cx, 0.07, s.z1 + 0.3, 0x2a2d30);
    D.box(w * 0.9, 0.03, 0.14, cx, 0.07, s.z1 + 0.62, 0x2a2d30);
    if (n) paintNumber(D, n, cx, dh + Math.max(1.7, h * 0.13), s.z1 + 0.62, Math.max(1.5, h * 0.13), T === 'barn' ? 0xe9e2d4 : 0x23282d);
  }
  if (night) night.push([cx, dh + 1.5, s.z1 + 2, 2.4, 0xfff1d6]);
}

/* ------------------------------------------------------------------ */
/* Extras and landmarks                                                */
/* ------------------------------------------------------------------ */

/** Height of each extra's solid box (for addObstacleAt), metres. */
function solidH(e) {
  return e.h + (e.kind === 'radome' || e.kind === 'radar' ? 2 : 1);
}

/**
 * One extra (personas.js EXTRA_SIZES) into the batch, in its style. Palms go
 * to `palms` ([x, z, h]) for the caller's instanced trees; the small things
 * (cars, trailers, lamps) to `D`, the field's Detail, where there is one.
 * Returns false for things that are not solid (paths, bladders) or not drawn.
 */
export function extra(b, e, st, night, palms, D = null) {
  const w = e.x1 - e.x0;
  const d = e.z1 - e.z0;
  const cx = (e.x0 + e.x1) / 2;
  const cz = (e.z0 + e.z1) / 2;
  const h = e.h;
  switch (e.kind) {
    case 'concourse':
      /*
       * Not drawn (owner, 2026-11-27: "a second orange-roofed box jammed into" the terminal). The site plan keeps
       * every extra 45 m clear of the paving (personas.js placeExtras), so a "satellite concourse" could only ever
       * land on the forecourt, where no concourse stands. A long terminal's own wings are its concourses now
       * (terminal, above); the spot it held is the forecourt's short-stay car park (worldmap/field-site.js).
       */
      return false;
    case 'multistorey': {
      // A multi-storey car park: precast decks with a parapet round each, stair cores at two corners,
      // the helical ramp's drum at one end, cars on every level and lamps on the open top deck.
      const decks = 4;
      const fh = h / decks;
      const drum = Math.min(d * 0.5 - 2, 11);
      const dx1 = e.x1 - drum * 2 - 1;
      const dw = dx1 - e.x0;
      const dcx = (e.x0 + dx1) / 2;
      const conc = 0xa9a8a1;
      const pale = 0xc6c4bb;
      for (let k = 0; k < decks; k++) {
        const y = k * fh;
        b.box(dw, 0.5, d, dcx, y + 0.25, cz, conc);
        if (!k) continue;
        for (const z of [e.z0, e.z1]) b.box(dw + 0.4, 1.25, 0.3, dcx, y + 0.9, z, pale);
        b.box(0.3, 1.25, d, e.x0, y + 0.9, cz, pale);
        b.box(0.3, 1.25, d, dx1, y + 0.9, cz, pale);
      }
      const top = (decks - 1) * fh;
      for (let x = e.x0 + 3.5; x < dx1 - 2; x += 7.5) for (const z of [e.z0 + 0.6, cz, e.z1 - 0.6]) b.box(0.6, top, 0.6, x, top / 2, z, 0x8f8e88);
      // The stair and lift cores, a storey over the top deck, a strip of glass up each.
      for (const [x, z] of [[e.x0 + 3.5, e.z1 - 3.5], [dx1 - 3.5, e.z0 + 3.5]]) {
        b.box(7, h, 7, x, h / 2, z, 0xd4d2ca);
        b.box(1.6, h - 3, 0.3, x, h / 2, z + (z > cz ? 3.55 : -3.55), st.glass);
        b.box(7.6, 0.4, 7.6, x, h + 0.2, z, 0x8a8a86);
      }
      // The ramp: a drum with a dark slot at each level, and the bridge from it to each deck.
      const rx = e.x1 - drum - 0.5;
      b.cyl(drum, drum, top + 1.5, rx, 0, cz, pale, 18);
      for (let k = 0; k < decks; k++) b.cyl(drum + 0.12, drum + 0.12, fh * 0.42, rx, k * fh + fh * 0.5, cz, 0x4a4b4a, 18);
      b.cyl(drum * 0.45, drum * 0.45, top + 2.4, rx, 0, cz, conc, 10);
      const put = D ? (...q) => D.box(...q) : null;
      const cols = [0xb8bec4, 0x2f3a46, 0x8a1f24, 0xe6e6e0, 0x3a5a3a, 0x20262c];
      for (let k = 0; k < decks; k++) {
        if (!put && k < decks - 1) continue;
        for (const [zr, turn] of [[e.z0 + 3.2, 0], [cz - 2.6, 0], [cz + 2.6, 0], [e.z1 - 3.2, 0]]) {
          for (let x = e.x0 + 10; x < dx1 - 9; x += 2.7) {
            const q = Math.abs(Math.sin(x * 3.1 + k * 7.7 + zr * 1.3) * 43758.5453) % 1;
            if (q < (put ? 0.3 : 0.7)) continue;
            (put || ((...a2) => b.box(...a2)))(1.8, 1.4, 4.4, x, k * fh + 1.2, zr, cols[Math.floor(q * 60) % cols.length], turn);
          }
        }
      }
      if (put) {
        for (let x = e.x0 + 15; x < dx1 - 8; x += 22) {
          put(0.16, 5, 0.16, x, top + 3, cz, 0x6a7078);
          put(0.4, 0.14, 2.4, x, top + 5.5, cz, 0x6a7078);
        }
        // The way in at ground level: a barrier and its booth.
        put(2, 2.4, 2, e.x0 - 1.4, 1.2, cz + 5, 0xd4d2ca);
        put(0.12, 0.12, 4, e.x0 - 1.4, 1.1, cz + 0.4, 0xd0402a);
      }
      for (let x = e.x0 + 15; x < dx1 - 8; x += 44) night.push([x, top + 5.3, cz, 2.2, 0xfff1d6]);
      return true;
    }
    case 'cargo':
    case 'warehouses':
    case 'rescue': {
      const asphalt = 0x4a4d50;
      const put = D ? (...q) => D.box(...q) : null;
      const doorCol = shade(st.hangarCol, 0.62);
      if (e.kind === 'rescue') {
        // The mountain-rescue base: a shed with two wide doors under a red band, and the helicopter's pad in front.
        b.box(w, h * 0.7, d, cx, h * 0.35, cz, st.hangarCol);
        gableRoof(b, e.x0, e.x1, e.z0, e.z1, h * 0.7, h * 0.3, st.roofCol, 0.5, 'z', shade(st.hangarCol, 0.95));
        for (const k of [-1, 1]) hangarDoor(b, cx + k * w * 0.24, e.z1, w * 0.4, h * 0.5, doorCol, shade(st.hangarCol, 0.5));
        b.box(w * 0.96, 1, 0.3, cx, h * 0.62, e.z1 + 0.2, 0xd0402a);
        b.flat(w + 8, 16, cx, 0.05, e.z1 + 8, asphalt);
        b.cyl(10, 10, 0.08, cx, 0.02, e.z1 + 30, 0x8d8d88, 20);
        if (put) {
          put(0.9, 0.02, 7, cx - 2.6, 0.12, e.z1 + 30, 0xf2f2ee);
          put(0.9, 0.02, 7, cx + 2.6, 0.12, e.z1 + 30, 0xf2f2ee);
          put(5.2, 0.02, 0.9, cx, 0.12, e.z1 + 30, 0xf2f2ee);
        }
        return true;
      }
      // Freight: long sheds with a raised dock down the side that faces the field, a door a lorry, a canopy over
      // them, and the yard the lorries turn in. The warehouses are three units under three roofs.
      const units = e.kind === 'warehouses' ? 3 : 1;
      const uw = w / units;
      for (let i = 0; i < units; i++) {
        const ux = e.x0 + (i + 0.5) * uw;
        const wall = e.kind === 'warehouses' ? (i % 2 ? shade(st.wall, 0.92) : st.wall) : st.hangarCol;
        if (units > 1) {
          b.box(uw - 0.4, h * 0.72, d, ux, h * 0.36, cz, wall);
          gableRoof(b, ux - uw / 2, ux + uw / 2, e.z0, e.z1, h * 0.72, h * 0.28, st.roofCol, 0.3, 'z', shade(wall, 0.95));
          roofLights(b, ux - uw / 2, ux + uw / 2, e.z0, e.z1, h * 0.72, h * 0.28, 'z', 2);
        } else {
          b.box(w, h * 0.8, d, cx, h * 0.4, cz, wall);
          gableRoof(b, e.x0, e.x1, e.z0, e.z1, h * 0.8, h * 0.2, st.roofCol, 0.4, 'x', shade(wall, 0.95));
          roofLights(b, e.x0, e.x1, e.z0, e.z1, h * 0.8, h * 0.2, 'x', Math.max(3, Math.round(w / 22)));
          // The offices at one end: two floors of windows.
          for (const y of [h * 0.28, h * 0.55]) b.box(26, 1.6, 0.3, e.x1 - 15, y, e.z1 + 0.15, st.glass);
        }
      }
      const dockW = units > 1 ? w * 0.96 : w - 34;
      const dockX = units > 1 ? cx : e.x0 + 1 + dockW / 2;
      b.box(dockW, 1.2, 3.2, dockX, 0.6, e.z1 + 1.6, 0x9a9a94);
      b.box(dockW, 0.35, 6.5, dockX, 6.3, e.z1 + 3.2, shade(st.roofCol, 0.85));
      let k = 0;
      for (let x = dockX - dockW / 2 + 5; x < dockX + dockW / 2 - 3; x += 8.5, k++) {
        b.box(3.6, 3.8, 0.3, x, 3.1, e.z1 + 0.15, doorCol);
        const q = Math.abs(Math.sin(x * 7.3 + cz) * 43758.5453) % 1;
        // A trailer backed on to about one door in three (a few, baked, where there are no small things).
        if (q < (put ? 0.4 : 0.14)) {
          (put || ((...a2) => b.box(...a2)))(2.6, 2.8, 13, x, 2.7, e.z1 + 9.8, k % 3 ? 0xe4e6e6 : 0x39566f);
          if (put) {
            put(2.5, 2.6, 2.4, x, 1.9, e.z1 + 18, [0xb7372a, 0xe8e8e2, 0x2a6f97][k % 3]);
            put(2.4, 0.9, 12, x, 0.85, e.z1 + 10.4, 0x25282b);
          }
        }
      }
      b.flat(w + 16, 40, cx, 0.05, e.z1 + 20, asphalt);
      if (put) {
        // Bays painted on the yard, and a gatehouse on the way in.
        for (let x = dockX - dockW / 2 + 0.75; x < dockX + dockW / 2; x += 8.5) put(0.14, 0.02, 15, x, 0.1, e.z1 + 11, 0xe6e6e0);
        put(4, 2.8, 3, e.x0 - 3, 1.4, e.z1 + 36, 0xd4d2ca);
        put(4.6, 0.25, 3.6, e.x0 - 3, 2.95, e.z1 + 36, 0x5a6068);
      }
      night.push([cx, 6, e.z1 + 7, w * 0.5, 0xfff1d6]);
      return true;
    }
    case 'shelters':
      vault(b, e.x0, e.x1, e.z0, e.z1, 0, h, st.hangarCol, false, 12);
      b.box(w * 0.84, h * 0.82, 0.9, cx, h * 0.41, e.z1, shade(st.hangarCol, 0.7));
      b.flat(w * 0.9, 22, cx, 0.05, e.z1 + 11, 0x8d8d88);
      return true;
    case 'blastwalls':
      for (let x = e.x0; x < e.x1 - 0.1; x += 3.6) b.box(3.4, h, d * 0.6, x + 1.7, h / 2, cz, 0xa9a49a);
      return true;
    case 'radar': {
      b.box(4, h - 4, 4, cx, (h - 4) / 2, cz, 0x8a8f86);
      b.box(11, 3, 1, cx, h - 2, cz, 0xd9dcdf);
      return true;
    }
    case 'radome': {
      // A radome: a white sphere on a short tower, the way Northwatch has them.
      const r = w / 2 - 1;
      b.box(w * 0.7, h - 2 * r, d * 0.7, cx, (h - 2 * r) / 2, cz, 0x8f9692);
      sphere(b, r, cx, h - r, cz, 0xf2f3f0);
      return true;
    }
    case 'silos':
      for (let i = 0; i < 3; i++) {
        const x = e.x0 + 5 + i * 10;
        b.cyl(4.4, 4.4, h - 3, x, 0, cz, 0xc8ccce, 16);
        b.cyl(0.4, 4.4, 3, x, h - 3, cz, 0x9ea4a8, 16);
      }
      return true;
    case 'barn':
      b.box(w, h * 0.55, d, cx, h * 0.275, cz, 0x9c3a2c);
      gableRoof(b, e.x0, e.x1, e.z0, e.z1, h * 0.55, h * 0.45, 0x4d4a46, 0.6);
      b.box(w * 0.4, h * 0.45, 0.3, cx, h * 0.225, e.z1 + 0.15, 0xe9e2d4);
      return true;
    case 'mast': {
      // A lattice radio mast with red and white bands and a red light on top.
      for (let y = 0; y < h; y += 6) b.box(1.6, 6, 1.6, cx, y + 3, cz, Math.floor(y / 6) % 2 ? 0xe9e9e6 : 0xc8402a);
      for (const [dx, dz] of [[-24, 0], [24, 0], [0, -24]]) b.tube(cx, h * 0.8, cz, cx + dx, 0, cz + dz, 0.06, 0x9a9a9a, 4);
      night.push([cx, h + 0.5, cz, 1.4, 0xff3020]);
      return true;
    }
    case 'boardwalk':
      for (let x = e.x0; x <= e.x1; x += 4) b.box(0.3, 1.6, 0.3, x, 0.8, cz - d / 2, 0x3c3226);
      b.box(w, 0.25, d, cx, 1.4, cz, 0x7a6a52);
      return false;
    case 'palms': {
      // A clump of six to nine palms, leaning a little every which way.
      const n = 6 + (Math.abs(Math.round(cx * 7 + cz * 3)) % 4);
      for (let i = 0; i < n; i++) {
        const q = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233 + i * 37.719) * 43758.5453) % 1;
        const r = Math.abs(Math.sin(cx * 4.1 + i * 9.7) * 1531.7) % 1;
        palms.push([cx + (q - 0.5) * w, cz + (r - 0.5) * d, h * (0.75 + q * 0.5)]);
      }
      return false;
    }
    case 'cabanas':
    case 'huts':
      b.box(w * 0.7, h * 0.5, d * 0.7, cx, h * 0.25, cz, st.wall);
      if (e.kind === 'cabanas') hipRoof(b, e.x0 + w * 0.1, e.x1 - w * 0.1, e.z0 + d * 0.1, e.z1 - d * 0.1, h * 0.5, h * 0.5, st.roofCol, 1.2);
      else gableRoof(b, e.x0 + w * 0.15, e.x1 - w * 0.15, e.z0 + d * 0.15, e.z1 - d * 0.15, h * 0.5, h * 0.4, st.roofCol, 0.4);
      return true;
    case 'watertower':
      for (const [dx, dz] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) b.tube(cx + dx * 1.3, 0, cz + dz * 1.3, cx + dx, h * 0.65, cz + dz, 0.35, 0x6b6560, 6);
      b.cyl(6, 6, h * 0.3, cx, h * 0.65, cz, 0xe9e5dc, 16);
      for (let k = 0; k < 8; k++) b.box(2.4, h * 0.3 + 0.1, 0.2, cx + Math.cos((k / 8) * Math.PI * 2) * 6, h * 0.8, cz + Math.sin((k / 8) * Math.PI * 2) * 6, k % 2 ? 0xc8402a : 0xe9e5dc, -(k / 8) * Math.PI * 2 + Math.PI / 2);
      b.cyl(0.4, 6.4, 1.6, cx, h * 0.95, cz, 0x6b6560, 16);
      return true;
    case 'bladders':
      for (let i = 0; i < 3; i++) b.box(10, h, 18, e.x0 + 7 + i * 13, h / 2, cz, 0x2d3438);
      return false;
    case 'boathouse':
      b.box(w, h * 0.6, d, cx, h * 0.3, cz, st.wall);
      gableRoof(b, e.x0, e.x1, e.z0, e.z1, h * 0.6, h * 0.4, st.roofCol, 0.5);
      b.box(w * 0.5, h * 0.5, 0.3, cx, h * 0.25, e.z1 + 0.15, 0x37506a);
      return true;
    case 'beacon':
      // An aerodrome beacon on a lattice: a white and green light at night.
      for (const [dx, dz] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) b.tube(cx + dx, 0, cz + dz, cx + dx * 0.4, h, cz + dz * 0.4, 0.2, 0xd8d8d4, 4);
      b.box(2.6, 1.6, 2.6, cx, h + 0.8, cz, 0x2f3438);
      night.push([cx, h + 1, cz, 2.2, 0x9cff9a]);
      return true;
    default:
      return false;
  }
}

/** A landmark (world coordinates in `L`), drawn into the field's batch at its own ground. */
export function landmark(b, L, a, night) {
  const x = L.x - a.x;
  const z = L.z - a.z;
  const y = (L.y || 0) - a.elev;
  if (L.kind === 'lighthouse' || L.kind === 'daymark') {
    const h = L.h;
    if (L.kind === 'lighthouse') {
      // White tower with a red band, a gallery, the lantern and its keeper's cottage.
      b.cyl(2.6, 3.6, h, x, y, z, 0xf2f1ec, 16);
      b.cyl(3.62, 3.62, 4, x, y + h * 0.45, z, 0xb53a2a, 16);
      b.cyl(3.4, 3.0, 0.8, x, y + h, z, 0x2a2f33, 16);
      b.cyl(1.9, 1.9, 3, x, y + h + 0.8, z, 0xdfe8ee, 12);
      b.cyl(0.2, 2.2, 1.8, x, y + h + 3.8, z, 0xb53a2a, 12);
      b.box(9, 4, 6, x + 9, y + 2, z + 4, 0xf2f1ec);
      gableRoof(b, x + 4.5, x + 13.5, z + 1, z + 7, y + 4, 2.4, 0x3d4248, 0.5);
      night.push([x, y + h + 2.3, z, 5, 0xfff2c4]);
    } else {
      // A daymark: a black-and-white banded beacon on a sandbank.
      for (let k = 0; k < 6; k++) b.cyl(2.2 - k * 0.18, 2.4 - k * 0.18, h / 6, x, y + (k * h) / 6, z, k % 2 ? 0x222428 : 0xf2f1ec, 12);
    }
    addObstacleAt(L.x, L.z, 8, 8, (L.y || 0) - 1, L.h + 6, `You flew into the ${L.kind === 'lighthouse' ? 'lighthouse' : 'daymark'}`);
    return;
  }
  if (L.kind === 'cranes') {
    // Dock gantry cranes on the shore, booms raised over the water.
    const ang = ((L.faceDeg || 0) * Math.PI) / 180;
    const fx = Math.sin(ang);
    const fz = -Math.cos(ang);
    const sx = -fz;
    const sz = fx;
    for (let i = 0; i < (L.count || 3); i++) {
      const cx = x + sx * (i - 1) * 40;
      const cz = z + sz * (i - 1) * 40;
      for (const [a1, a2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.tube(cx + sx * a1 * 8 + fx * a2 * 9, y, cz + sz * a1 * 8 + fz * a2 * 9, cx + sx * a1 * 7 + fx * a2 * 8, y + L.h * 0.62, cz + sz * a1 * 7 + fz * a2 * 8, 0.6, 0xc8402a, 6);
      }
      // The boom out over the water, and the machinery house.
      b.tube(cx - fx * 16, y + L.h * 0.62, cz - fz * 16, cx + fx * 46, y + L.h * 0.62, cz + fz * 46, 1.1, 0xc8402a, 6);
      b.box(10, 6, 10, cx, y + L.h * 0.62 + 3, cz, 0xe9e5dc, -ang);
      b.tube(cx, y + L.h * 0.62 + 6, cz, cx, y + L.h, cz, 0.5, 0xc8402a, 6);
      addObstacleAt(cx, cz, 22, 22, (L.y || 0) - 1, L.h + 2, 'You flew into a dock crane');
    }
    // Stacked containers on the quay behind them.
    for (let i = 0; i < 18; i++) {
      const row = Math.floor(i / 6);
      const col = i % 6;
      const px = x - fx * (24 + row * 4) + sx * (col - 2.5) * 13;
      const pz = z - fz * (24 + row * 4) + sz * (col - 2.5) * 13;
      b.box(12, 2.6, 2.5, px, y + 1.3 + (i % 2) * 2.6, pz, [0x2f6f9a, 0xb84a2e, 0x4a7a3a, 0xd9a032, 0x6a6e72][i % 5], -ang + Math.PI / 2);
    }
    return;
  }
  if (L.kind === 'escort') {
    // A frigate of the carrier group, at anchor beside the carrier: hull, superstructure, mast.
    b.box(16, 8, 130, x, y + 1, z, 0x5d646c);
    b.cyl(0.1, 8, 22, x, y + 1, z - 76, 0x5d646c, 4, { rx: -Math.PI / 2 });
    b.box(12, 10, 34, x, y + 10, z - 8, 0x6b737b);
    b.box(9, 6, 16, x, y + 18, z - 10, 0x737b83);
    b.cyl(0.6, 0.9, 16, x, y + 24, z - 10, 0x4b5259, 6);
    b.box(6, 3, 8, x, y + 6.5, z - 40, 0x6b737b);
    addObstacleAt(L.x, L.z, 18, 140, -6, 42, 'You flew into a frigate of the carrier group');
  }
}

/* ------------------------------------------------------------------ */
/* The apron of a field you did not start from                         */
/* ------------------------------------------------------------------ */

/** Tail colours for the parked airliners: plain paint, no airline (no real names or liveries). */
const TAILS = [0x1f4e8c, 0xb7372a, 0x2e7d5b, 0xe0a428, 0x4b3f8f, 0x1d8a9e, 0x8c2f55, 0x37474f];

/** `A B C` as a triangle facing `dir` ([x, y, z]), whichever way they were given. */
function triFacing(b, A, B, C, dir, col) {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
  const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  const dot = (uy * vz - uz * vy) * dir[0] + (uz * vx - ux * vz) * dir[1] + (ux * vy - uy * vx) * dir[2];
  if (dot >= 0) b.tri(A, B, C, [0, 0], [1, 0], [1, 1], col);
  else b.tri(A, C, B, [0, 0], [1, 1], [1, 0], col);
}

/**
 * A flat plate cut to an outline: a wing, a tailplane, a fin. `pts` its convex
 * outline, [x, z] for a plate lying flat at height `at` (`axis` 'y') or [z, y]
 * for one standing on edge at x = `at` (`axis` 'x'); `thick` through it.
 */
function plate(b, pts, axis, at, thick, col, edge = col) {
  const P = (p, k) => (axis === 'y' ? [p[0], at + k * thick / 2, p[1]] : [at + k * thick / 2, p[1], p[0]]);
  const up = axis === 'y' ? [0, 1, 0] : [1, 0, 0];
  const dn = [-up[0], -up[1], -up[2]];
  let mx = 0;
  let my = 0;
  for (const p of pts) { mx += p[0] / pts.length; my += p[1] / pts.length; }
  for (let i = 1; i < pts.length - 1; i++) {
    triFacing(b, P(pts[0], 1), P(pts[i], 1), P(pts[i + 1], 1), up, col);
    triFacing(b, P(pts[0], -1), P(pts[i], -1), P(pts[i + 1], -1), dn, col);
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const ox = (p[0] + q[0]) / 2 - mx;
    const oy = (p[1] + q[1]) / 2 - my;
    const out = axis === 'y' ? [ox, 0, oy] : [0, oy, ox];
    triFacing(b, P(p, -1), P(q, -1), P(q, 1), out, edge);
    triFacing(b, P(p, -1), P(q, 1), P(p, 1), out, edge);
  }
}

/**
 * A parked airliner's nose cone, in the aeroplane's own frame (nose to -z, the
 * middle of the stand at 0): the hull's radius `r`, the height of the cone's
 * axis `y`, the tip's z (`tipZ`), its length and the tip's share of `r`.
 * parkedJet and parkedTurboprop draw it, and the holiday wreath on the nose
 * (features/festive.js fieldSite) rests on it: one set of numbers, so the ring
 * cannot drift off the drawing. A turboprop's props are on its wings, so its
 * nose is as clear as a jet's.
 */
export function noseOf(turbo, L) {
  if (turbo) {
    const r = L * 0.045;
    return { r, y: r + 1.1 - r * 0.15, tipZ: -L * 0.48, len: L * 0.13, tip: 0.2 };
  }
  const r = L * 0.055;
  return { r, y: r + 1.6 - r * 0.16, tipZ: -L * 0.5, len: L * 0.15, tip: 0.18 };
}

/**
 * An airliner into the batch, parked with its nose to -z at (x, z): a round
 * fuselage drawn in to a nose and a tail cone, swept tapered wings with the
 * engines under them, a swept fin in the tail's colour, the cabin windows.
 * `L` length, `S` span. White with a coloured tail.
 */
export function parkedJet(b, x, z, L, S, tail, heavy = false) {
  const r = L * 0.055;
  const body = 0xeef0f2;
  const wing = 0xd9dde1;
  const y = r + 1.6;
  const g = new THREE.CylinderGeometry(r, r, L * 0.7, 10, 1);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z + L * 0.0);
  b.add(g, ID, body);
  g.dispose();
  // The nose: drawn in and down to the radome.
  const nz = noseOf(false, L);
  const n = new THREE.CylinderGeometry(r * nz.tip, r, nz.len, 10, 1);
  n.rotateX(-Math.PI / 2);
  n.translate(x, nz.y, z + nz.tipZ + nz.len / 2);
  b.add(n, ID, body);
  n.dispose();
  // The tail cone: narrowing aft, its top line kept level.
  const t = new THREE.CylinderGeometry(r * 0.22, r, L * 0.2, 10, 1);
  t.rotateX(Math.PI / 2);
  t.translate(x, y + r * 0.34, z + L * 0.45);
  b.add(t, ID, body);
  t.dispose();
  // The flight deck's glass and the line of cabin windows down each side.
  b.box(r * 1.5, r * 0.34, L * 0.035, x, y + r * 0.42, z - L * 0.39, 0x232b33);
  for (const side of [-1, 1]) b.box(0.12, r * 0.2, L * 0.62, x + side * r * 0.985, y + r * 0.22, z, 0x39444e);
  // Swept, tapered wings low on the body; engines under them on their pylons; the tailplane.
  const zw = z - L * 0.07;
  const chord = L * 0.2;
  for (const side of [-1, 1]) {
    const tipX = x + (side * S) / 2;
    const sweep = S * 0.29;
    plate(b, [[x + side * r * 0.5, zw], [tipX, zw + sweep + chord * 0.1], [tipX, zw + sweep + chord * 0.38], [x + side * r * 0.5, zw + chord]], 'y', y - r * 0.55, 0.55, wing);
    // The winglet.
    plate(b, [[zw + sweep + chord * 0.08, y - r * 0.55], [zw + sweep + chord * 0.4, y - r * 0.55], [zw + sweep + chord * 0.48, y - r * 0.55 + S * 0.035], [zw + sweep + chord * 0.3, y - r * 0.55 + S * 0.035]], 'x', tipX, 0.25, wing);
    const tz = z + L * 0.415;
    plate(b, [[x + side * r * 0.3, tz], [x + side * L * 0.18, tz + L * 0.075], [x + side * L * 0.18, tz + L * 0.11], [x + side * r * 0.3, tz + L * 0.085]], 'y', y + r * 0.55, 0.35, wing);
    for (const k of heavy ? [0.17, 0.31] : [0.17]) {
      const ex = x + side * S * k;
      const ez = zw + S * k * 0.58 - L * 0.035;
      const er = r * (heavy ? 0.5 : 0.56);
      const e = new THREE.CylinderGeometry(er, er * 0.82, L * 0.095, 10, 1);
      e.rotateX(-Math.PI / 2);
      e.translate(ex, y - r * 0.55 - er * 1.05, ez);
      b.add(e, ID, 0xc4c8cc);
      e.dispose();
      b.box(er * 1.7, 0.1, 0.4, ex, y - r * 0.55 - er * 1.05, ez - L * 0.0478, 0x2a2d30);
      b.box(0.3, er * 0.7, L * 0.06, ex, y - r * 0.55 - er * 0.2, ez + L * 0.02, wing);
    }
  }
  // The fin: swept, in the tail's colour.
  const fz = z + L * 0.36;
  const fy = y + r * 0.9;
  const fh = L * 0.17;
  plate(b, [[fz, fy], [fz + L * 0.14, fy], [fz + L * 0.19, fy + fh], [fz + L * 0.115, fy + fh]], 'x', x, 0.5, tail);
  // Gear: the main legs under the wing roots and the nose leg.
  for (const side of [-1, 1]) b.box(r * 0.5, 1.5, 1.8, x + side * r * 1.1, 0.75, z + L * 0.045, 0x2a2d30);
  b.box(0.5, 1.5, 0.8, x, 0.75, z - L * 0.35, 0x2a2d30);
}

/** A regional turboprop: a round fuselage, a straight high wing, two props, a T-tail. Nose to -z. */
function parkedTurboprop(b, x, z, L, S, tail) {
  const r = L * 0.045;
  const body = 0xeef0f2;
  const wing = 0xd9dde1;
  const y = r + 1.1;
  const g = new THREE.CylinderGeometry(r, r, L * 0.66, 10, 1);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z - L * 0.02);
  b.add(g, ID, body);
  g.dispose();
  const nz = noseOf(true, L);
  const n = new THREE.CylinderGeometry(r * nz.tip, r, nz.len, 10, 1);
  n.rotateX(-Math.PI / 2);
  n.translate(x, nz.y, z + nz.tipZ + nz.len / 2);
  b.add(n, ID, body);
  n.dispose();
  const t = new THREE.CylinderGeometry(r * 0.25, r, L * 0.22, 10, 1);
  t.rotateX(Math.PI / 2);
  t.translate(x, y + r * 0.3, z + L * 0.42);
  b.add(t, ID, body);
  t.dispose();
  b.box(r * 1.4, r * 0.34, L * 0.03, x, y + r * 0.42, z - L * 0.385, 0x232b33);
  for (const side of [-1, 1]) b.box(0.1, r * 0.22, L * 0.5, x + side * r * 0.985, y + r * 0.25, z - L * 0.04, 0x39444e);
  // The wing on top of the body, a little taper; the engines under it with their props; the gear in their nacelles.
  const zw = z - L * 0.08;
  plate(b, [[x - S / 2, zw + L * 0.02], [x, zw], [x + S / 2, zw + L * 0.02], [x + S / 2, zw + L * 0.075], [x, zw + L * 0.1], [x - S / 2, zw + L * 0.075]], 'y', y + r * 1.05, 0.36, wing);
  for (const side of [-1, 1]) {
    const ex = x + side * S * 0.19;
    b.box(1, 1, L * 0.16, ex, y + r * 0.62, zw + L * 0.03, 0xd0d3d7);
    b.cyl(1.8, 1.8, 0.07, ex, y + r * 0.62 - 0.035, zw - L * 0.055, 0x2b2f33, 12, { rx: Math.PI / 2 });
    b.cyl(0.28, 0.1, 0.7, ex, y + r * 0.62 - 0.35, zw - L * 0.065, 0xe6e8ea, 8, { rx: -Math.PI / 2 });
    b.box(0.45, y + r * 0.2, 1.6, ex, (y + r * 0.2) / 2, zw + L * 0.05, 0x2a2d30);
  }
  const fz = z + L * 0.34;
  const fy = y + r * 0.85;
  const fh = L * 0.2;
  plate(b, [[fz, fy], [fz + L * 0.13, fy], [fz + L * 0.185, fy + fh], [fz + L * 0.11, fy + fh]], 'x', x, 0.4, tail);
  plate(b, [[x - L * 0.14, fz + L * 0.13], [x, fz + L * 0.105], [x + L * 0.14, fz + L * 0.13], [x + L * 0.14, fz + L * 0.17], [x, fz + L * 0.185], [x - L * 0.14, fz + L * 0.17]], 'y', fy + fh, 0.26, wing);
  b.box(0.45, 1.3, 0.7, x, 0.65, z - L * 0.34, 0x2a2d30);
}

/** A light aircraft: a cabin with its windows, a tapering tail, a high wing, the prop, three wheels. Nose to -z. */
function parkedLight(b, x, z, col) {
  const w = 0xf2f2f0;
  b.box(1.2, 1.25, 2.9, x, 1.35, z - 0.9, w);
  b.box(1.23, 0.48, 1.7, x, 1.7, z - 0.9, 0x2b3640);
  b.box(1.24, 0.14, 2.9, x, 1.05, z - 0.9, col);
  b.box(1.05, 0.9, 1.3, x, 1.15, z - 2.9, w);
  const t = new THREE.CylinderGeometry(0.16, 0.6, 3.7, 8, 1);
  t.rotateX(Math.PI / 2);
  t.translate(x, 1.45, z + 2.35);
  b.add(t, ID, w);
  t.dispose();
  b.box(10.8, 0.16, 1.5, x, 2.06, z - 0.8, w);
  b.box(3.2, 0.1, 0.85, x, 1.5, z + 3.75, w);
  plate(b, [[z + 3.0, 1.5], [z + 4.15, 1.5], [z + 4.35, 2.85], [z + 3.85, 2.85]], 'x', x, 0.1, col);
  b.cyl(0.95, 0.95, 0.05, x, 1.2 - 0.025, z - 3.62, 0x2b2f33, 10, { rx: Math.PI / 2 });
  for (const dx of [-1.1, 1.1]) b.box(0.18, 0.75, 0.5, x + dx, 0.38, z - 0.7, 0x2a2d30);
  b.box(0.16, 0.75, 0.45, x, 0.38, z - 2.8, 0x2a2d30);
}

/**
 * The stands on a field's apron, west to east, in the field's frame: where an
 * aircraft's middle is (nose to -z, to the terminal), how big the stand is and
 * whether one is on it. Pure numbers (the tests read it too).
 *   { n, x, z, L, S, heavy, turbo, light, on, bridge, nose (noseOf) }
 */
export function standsOf(a, st = styleOf(a)) {
  const lay = a.layout || {};
  const ap = (lay.pavement || []).find((p) => p.kind === 'apron');
  if (!ap) return [];
  const cls = lay.cls;
  const seed = (i) => Math.abs(Math.sin((a.x + i * 131.7) * 0.0123 + a.z * 0.0071) * 43758.5453) % 1;
  const t = lay.terminal;
  const out = [];
  if (cls === 'strip' || a.kind === 'ga') {
    for (let x = ap.x0 + 10, i = 0; x < ap.x1 - 8; x += 15, i++) out.push({ n: i + 1, x, z: ap.z0 + 9, L: 7.4, S: 10.8, light: true, on: seed(i) >= 0.35 });
    return out;
  }
  // A regional field boards by the apron stairs: a short terminal, a few stands, no bridges.
  const regional = a.kind === 'regional';
  const glazed = ['hall', 'glass', 'block'].includes(st.terminal);
  const bridges = !regional && (cls === 'hub' || cls === 'regional') && glazed && t && t.z1 <= ap.z0 + 4;
  const depth = ap.z1 - ap.z0;
  // A short runway's airliner is a turboprop (a Q400 wants 1,400 m; a 737 or an A320, 1,800 or more).
  const turbo = regional && a.length < 1700;
  // The wide-bodies stand at the head house, in the middle; the wings' gates are for the narrow-bodies.
  const mid = t ? (t.x0 + t.x1) / 2 : 0;
  const widebodies = cls === 'hub' && !regional;
  let x = regional && t ? Math.max(ap.x0, t.x0) + 8 : ap.x0 + 30;
  let i = 0;
  while (x < ap.x1 - 25 && !(regional && i >= 4)) {
    const heavy = widebodies && Math.abs(x + 37 - mid) < 165;
    const L = heavy ? 64 : turbo ? 33 : 38;
    const S = heavy ? 62 : turbo ? 28 : 34;
    const pitch = heavy ? 82 : 46;
    const cx = x + pitch / 2 - 4;
    if (cx + S / 2 > ap.x1 - 4 || L + 8 > depth) break;
    // A bridge only where there is terminal behind the stand: the ones past its end are remote stands, boarded by the stairs.
    const atTerminal = !!t && cx - 6 > t.x0 + 4 && cx - 6 < t.x1 - 4;
    out.push({ n: i + 1, x: cx, z: ap.z0 + 6 + L / 2, L, S, heavy, turbo, on: seed(i) > 0.22, bridge: bridges && atTerminal, pitch, nose: noseOf(turbo, L) });
    x += pitch;
    i++;
  }
  return out;
}

/**
 * Stands with airliners on them (most occupied, not all), jet bridges at the
 * bigger fields, every stand's lead-in line and number, floodlight masts along
 * the back of the apron, the ground equipment's park, light aircraft tied down
 * on a strip's apron. Pushes night lights (steady). For the outstations only:
 * at the field you start from apron.js parks the real aircraft.
 */
export function apronDressing(b, a, st, night, D = null) {
  const lay = a.layout || {};
  const ap = (lay.pavement || []).find((p) => p.kind === 'apron');
  if (!ap) return;
  const stands = standsOf(a, st);
  const small = lay.cls === 'strip' || a.kind === 'ga';
  stands.forEach((s, i) => {
    if (s.light) {
      if (s.on) parkedLight(b, s.x, s.z, TAILS[i % TAILS.length]);
      tieDown(D, s.x, s.z);
      return;
    }
    standPaint(D, s.x, s.z, s.L, s.n);
    if (!s.on) return;
    const tail = TAILS[(i * 3 + Math.round(a.x)) % TAILS.length];
    if (s.turbo) parkedTurboprop(b, s.x, s.z, s.L, s.S, tail);
    else parkedJet(b, s.x, s.z, s.L, s.S, tail, s.heavy);
    dressStand(D, s.x, s.z, s.L, s.S, s.turbo, !s.bridge);
    if (s.bridge) {
      // The bridge: from the terminal's airside face to the front door, on its wheeled leg.
      b.box(3.4, 3.4, 12, s.x - 6, 5.2, ap.z0 + 3, 0xb9bec2);
      b.box(0.9, 4, 0.9, s.x - 6, 2, ap.z0 + 8, 0x5a5f63);
      b.cyl(2.6, 2.6, 4, s.x - 6, 3.2, ap.z0 - 3, 0x9aa0a4, 10);
    }
  });
  if (small) return;
  // Floodlight masts at the back of the apron, between the stands (not out on the taxiway side, where a wing would find them).
  const edges = [];
  stands.forEach((s, i) => {
    if (i % 3 === 0) edges.push(s.x - s.pitch / 2 + 4);
  });
  if (stands.length) edges.push(stands[stands.length - 1].x + stands[stands.length - 1].pitch / 2 + 2);
  for (const x of edges) {
    const z = ap.z0 + 1.2;
    b.cyl(0.3, 0.45, 25, x, 0, z, 0x8f9498, 8);
    b.box(5, 0.9, 1.1, x, 25.3, z + 0.4, 0x3d4246);
    b.box(3.4, 0.9, 1.1, x, 23.9, z + 0.4, 0x3d4246);
    night.push([x, 24.6, z + 1, 4, 0xfff1d6]);
  }
  // Where the tugs, the steps and the baggage carts wait: marked boxes past the last stand and between the banks of stands.
  const last = stands[stands.length - 1];
  if (last && ap.x1 - (last.x + last.S / 2) > 34) gsePark(D, last.x + last.S / 2 + 8, ap.z0 + 4, Math.min(30, ap.x1 - last.x - last.S / 2 - 12), 18, a.x);
  const first = stands[0];
  if (first && first.x - first.S / 2 - ap.x0 > 30) gsePark(D, ap.x0 + 4, ap.z0 + 4, Math.min(24, first.x - first.S / 2 - ap.x0 - 8), 16, a.z);
}

/* ------------------------------------------------------------------ */
/* The far carrier                                                     */
/* ------------------------------------------------------------------ */

/**
 * A carrier as one grey mesh (hull, bow, deck, island): what is drawn past
 * the real ship's range, and where the carrier group lies off a field you
 * did not start from. `deck` is { length, width, y } (carrier.js DECK).
 */
export function carrierProxyGeometry(deck) {
  const L = deck.length;
  const W = deck.width;
  const H = deck.y;
  const b = { pos: [], nrm: [], idx: [] };
  const parts = [];
  const box = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  box(W * 0.62, H, L * 0.86, 0, H / 2 - 2, L * 0.02);
  const bow = new THREE.CylinderGeometry(0.01, W * 0.31, L * 0.14, 3, 1);
  bow.rotateX(-Math.PI / 2);
  bow.rotateZ(Math.PI);
  bow.scale(1, H / (W * 0.31), 1);
  bow.translate(0, H / 2 - 2, -L * 0.48);
  parts.push(bow);
  box(W, 2, L, 0, H, 0);
  box(W * 0.19, H * 0.3, L * 0.1, W * 0.34, H + H * 0.15, L * 0.08);
  let base = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    b.pos.push(...g.attributes.position.array);
    b.nrm.push(...g.attributes.normal.array);
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(g.index.array[i] + base);
    else for (let i = 0; i < c; i++) b.idx.push(i + base);
    base += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  out.setIndex(b.idx);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/* ------------------------------------------------------------------ */
/* A whole field's dressing                                            */
/* ------------------------------------------------------------------ */

/**
 * The field's extras and landmarks into `b` (and their obstacles). Used for
 * every field: outstation.js for the ones you did not start from, and the
 * World Map feature for the one you did (whose buildings airport.js makes).
 * Returns { palms } for the caller's instanced palms.
 */
export function dress(b, a, night, D = null) {
  const st = styleOf(a);
  const palms = [];
  for (const e of a.extras || []) {
    const solid = extra(b, e, st, night, palms, D);
    if (solid) addObstacleAt(a.x + (e.x0 + e.x1) / 2, a.z + (e.z0 + e.z1) / 2, e.x1 - e.x0 + 1, e.z1 - e.z0 + 1, a.elev - 1, solidH(e), `You flew into the ${e.kind.replace(/s$/, '')} at ${a.name}`);
  }
  for (const L of a.landmarks || []) landmark(b, L, a, night);
  return { palms };
}

export { STYLES };
