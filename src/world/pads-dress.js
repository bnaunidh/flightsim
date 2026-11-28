/**
 * What makes a pad a heliport: the paint, the lights, the windsock, the deck.
 *
 * pads.js works out where every pad stands, registers it to land on and draws
 * its bare disc, its legs and its building; it is in the game's first load,
 * so it stays small. This file is fetched once the pads are up (pads.js
 * buildPads) and dresses them, after ICAO Annex 14 Vol II (heliports):
 *
 *   paint      a white TLOF edge line, the yellow touchdown/positioning
 *              circle, a white H, the maximum-mass figure and an approach
 *              arrow; a hospital pad is a red H on a white cross.
 *   lights     sixteen green TLOF edge lights round every pad. STEADY: they
 *              are fixed lights in the Annex and nothing here may flash
 *              (render/flash-safety.js). At night each carries a small halo
 *              (the airfield's own, airport-kit glowPoints) and the paint is
 *              floodlit a little, so the H reads in the dark.
 *   windsock   orange and white, on a mast beside every pad, lit at night,
 *              streaming downwind and lifting with the wind like the field's.
 *   plinth     a pad on sloping ground lay half buried in the hillside. It
 *              stands on a concrete plinth now (pads.js levels it), drawn
 *              here down into the ground on every side.
 *   rigs       Ironhead Deep's platforms get a jacket, a crane, a flare boom
 *              and a working deck (rigTopsides).
 *   deck       a roof, rig or sea-stack pad was a paper disc on four legs.
 *              It is a square slab now, the size of the platform a helicopter
 *              can actually stand on (terrain addPlatform is square), with a
 *              white edge line and the safety net an elevated heliport has
 *              round it: 1.5 m of mesh on a yellow frame, sloping up outward.
 *
 * WHAT THIS COSTS TO DRAW, whatever the pad count: the lights (1; pads.js
 * drew its eight lamps a pad in one too), the windsocks (1), the steelwork —
 * slabs, edge lines, net frames, masts, the rigs' topsides — (1), the nets
 * (1, only where a pad is raised) and the halos (1, at night only). Four
 * draw calls by day and five at night, for eight rigs or for one; about 900
 * triangles a raised pad, 160 for one on the ground.
 */

import * as THREE from '../vendor/three.module.js';
import { heightAt, MAP } from './terrain.js';
import { PADS, padDiscLift } from './pads.js';
import { Batch, trs, trse, vcMaterial, glowPoints } from './airport-kit.js';

/** Edge lights per pad: 4.3 m apart round a 22 m pad (the Annex wants 5 m or less). */
export const PAD_LIGHTS = 16;
/** How far the safety net reaches out from a raised deck, metres. */
export const NET_WIDTH = 1.5;

const CONCRETE = '#74786f';
const ASPHALT = '#5f6468';

/* ------------------------------------------------------------------ */
/* Paint                                                               */
/* ------------------------------------------------------------------ */

/**
 * The painted top of a pad. One per marking per world build, and NOT cached
 * at module level: disposeWorld() in main.js disposes every texture it finds
 * on the world's materials, so a module-scope one is dead after the first
 * change of map.
 */
function padTexture(hospital) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const mid = S / 2;
  const R = mid - 2; // the pad's radius, in pixels
  // The same wear on every build, so two screenshots of a pad are the same pad.
  let s = hospital ? 7 : 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const base = hospital ? ASPHALT : CONCRETE;

  g.clearRect(0, 0, S, S);
  g.fillStyle = base;
  g.beginPath();
  g.arc(mid, mid, R, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.clip();
  // Cast in bays: the joints between them, every four metres or so.
  g.fillStyle = 'rgba(24, 28, 26, 0.2)';
  for (let k = -2; k <= 2; k++) {
    g.fillRect(mid + (k + 0.5) * R * 0.37 - 1, 0, 1.6, S);
    g.fillRect(0, mid + (k + 0.5) * R * 0.37 - 1, S, 1.6);
  }
  // Weather, and where skids and wheels have been.
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * R;
    const d = rnd();
    g.fillStyle = d < 0.5 ? `rgba(18, 22, 20, ${0.03 + rnd() * 0.06})` : `rgba(210, 214, 206, ${0.02 + rnd() * 0.04})`;
    g.fillRect(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 2 + rnd() * 4, 2 + rnd() * 4);
  }
  for (let i = 0; i < 16; i++) {
    const x = mid + (rnd() - 0.5) * R * 0.7;
    const y = mid + (rnd() - 0.5) * R * 0.5;
    g.fillStyle = `rgba(14, 14, 14, ${0.05 + rnd() * 0.05})`;
    g.fillRect(x, y, 3, 20 + rnd() * 46);
  }
  g.restore();

  const ring = (r, w, colour) => {
    g.strokeStyle = colour;
    g.lineWidth = w;
    g.beginPath();
    g.arc(mid, mid, r, 0, Math.PI * 2);
    g.stroke();
  };
  const letterH = (w, h, bar, colour) => {
    g.fillStyle = colour;
    g.fillRect(mid - w / 2, mid - h / 2, bar, h);
    g.fillRect(mid + w / 2 - bar, mid - h / 2, bar, h);
    g.fillRect(mid - w / 2, mid - bar / 2, w, bar);
  };
  const WHITE = '#eef1ec';

  // The TLOF perimeter marking: a continuous white line, 30 cm on a real one.
  ring(R * 0.955, R * 0.045, WHITE);
  if (hospital) {
    /*
     * A hospital heliport: a white cross of five squares with a red H in the
     * middle one (Annex 14 Vol II, 5.2.2). This was the other way about — a
     * red cross with a white H — which is nobody's marking.
     */
    ring(R * 0.8, R * 0.04, '#c4261d');
    const q = R * 0.2; // half a square
    g.fillStyle = WHITE;
    g.fillRect(mid - 3 * q, mid - q, 6 * q, 2 * q);
    g.fillRect(mid - q, mid - 3 * q, 2 * q, 6 * q);
    letterH(q * 1.2, q * 1.76, q * 0.34, '#c4261d');
  } else {
    // The touchdown/positioning circle: yellow, and the thing a pilot puts
    // the aircraft inside. Then the H, in a helideck's 4 x 3 proportion.
    ring(R * 0.62, R * 0.07, '#f2c230');
    letterH(R * 0.39, R * 0.52, R * 0.09, WHITE);
    // The way in: an arrow in the margin, pointing at the H from the side the
    // pad is open on (a rig's plant stands on the other).
    g.fillStyle = WHITE;
    g.fillRect(mid - R * 0.022, mid - R * 0.9, R * 0.044, R * 0.12);
    g.beginPath();
    g.moveTo(mid - R * 0.07, mid - R * 0.79);
    g.lineTo(mid + R * 0.07, mid - R * 0.79);
    g.lineTo(mid, mid - R * 0.69);
    g.fill();
    // The maximum allowable mass, in tonnes.
    g.font = `bold ${Math.round(R * 0.17)}px Helvetica, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('9t', mid, mid + R * 0.79);
  }
  // Paint wears: the deck shows through it in flecks.
  g.fillStyle = base;
  g.globalAlpha = 0.35;
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * R * 0.97;
    g.fillRect(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
  }
  g.globalAlpha = 1;

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** One cell of safety net: steel wire on nothing, repeated every 30 cm. */
function netTexture() {
  const S = 32;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#aeb3ae';
  g.fillRect(0, 0, S, 4);
  g.fillRect(0, 0, 4, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* ------------------------------------------------------------------ */
/* Where things stand                                                  */
/* ------------------------------------------------------------------ */

/** The height a pad's paint is drawn at: what a skid, a light and a net are measured from. */
const topOf = (p) => p.pos.y + padDiscLift(p);

/**
 * A pad's windsock mast: its foot and its top.
 *
 * Beside a raised deck it is the corner post of the net frame, clear of the
 * square a helicopter can stand on; beside a pad on the ground it stands on
 * the ground the same distance out. The top is 5.2 m over the deck either way
 * — over the rotor disc of anything hovering alongside, under it for nothing
 * on the pad (the mast is 17 m and more from the H).
 */
export function mastOf(p) {
  const out = p.kind === 'ground' ? p.r * 1.2 : p.r + NET_WIDTH;
  const x = p.pos.x + out;
  const z = p.pos.z + out;
  const foot = p.kind === 'ground' ? heightAt(x, z) - 0.4 : p.pos.y - 1.4;
  return { x, z, foot, top: Math.max(p.pos.y, foot) + 5.2 };
}

/** A pad on sloping ground, which pads.js stands on a level plinth. */
export const isPlinth = (p) => p.kind === 'ground' && p.pos.y > p.ground + 0.05;

/** Where the sixteen edge lights of a pad stand. */
export function lightsOf(p) {
  const out = [];
  const y = topOf(p);
  for (let i = 0; i < PAD_LIGHTS; i++) {
    // Half a step round, so none sits on the approach arrow.
    const a = ((i + 0.5) / PAD_LIGHTS) * Math.PI * 2;
    out.push([p.pos.x + Math.cos(a) * p.r * 0.985, y, p.pos.z + Math.sin(a) * p.r * 0.985]);
  }
  return out;
}

const _o = new THREE.Object3D();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _mx = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/* A rig                                                               */
/* ------------------------------------------------------------------ */

/**
 * What makes Ironhead Deep's platforms rigs. pads.js draws a helideck on four
 * legs with the plant module hung off one side of it — in the air, a box
 * cantilevered off nothing. Here the module gets its own two legs, the jacket
 * its bracing, and the module's roof what a production deck carries: a rail,
 * containers, tanks, a pipe rack, a crane stowed pointing away from the
 * helideck, a flare boom and a lifeboat on its davit.
 *
 * All of it on the plant side, which is the closed side of the deck (the
 * approach arrow points in from the other), and none of it within 1.3 radii
 * of the H; the tall things — crane and flare boom — lean away from it. It
 * goes into the steelwork's one mesh, so seven rigs cost no draw call.
 */
function rigTopsides(steel, p, glowPos, glowCol) {
  const { x, y, z } = p.pos;
  const r = p.r;
  const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  const drum = new THREE.CylinderGeometry(1, 1, 1, 10);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const STEEL = 0x7b8087; // the legs pads.js draws
  const YELLOW = 0xd3a92c;
  /** A tube from one point to another. */
  const run = (ax, ay, az, bx, by, bz, rad, colour = STEEL) => {
    _a.set(ax, ay, az);
    _b.set(bx, by, bz).sub(_a);
    const len = _b.length();
    _q.setFromUnitVectors(UP, _b.normalize());
    _a.addScaledVector(_b, len / 2);
    steel.add(tube, _mx.compose(_a, _q, _o.scale.set(rad, len, rad)), colour);
  };
  const d = r * 0.78; // the helideck's legs stand this far out (pads.js)
  const far = z + r * 2; // the module's own legs
  const under = y - 11; // the module's underside
  const top = y - 1.4; // …and its roof
  const w = r * 1.1; // half its width
  const mz = z + r * 1.1; // its middle

  // The jacket: two more legs, a ring of bracing over the splash zone, and
  // an X in every bay.
  for (const sx of [-1, 1]) {
    steel.add(drum, trs(x + sx * d, (under - 8) / 2, far, 0, 1.5, under + 8, 1.5), STEEL);
    run(x + sx * d, 4, z - d, x + sx * d, 4, far, 0.42);
    for (const [z0, z1] of [[z - d, z + d], [z + d, far]]) {
      run(x + sx * d, 4, z0, x + sx * d, under, z1, 0.32);
      run(x + sx * d, under, z0, x + sx * d, 4, z1, 0.32);
    }
  }
  for (const zz of [z - d, z + d, far]) {
    run(x - d, 4, zz, x + d, 4, zz, 0.42);
    if (zz === z + d) continue;
    run(x - d, 4, zz, x + d, under, zz, 0.32);
    run(x - d, under, zz, x + d, 4, zz, 0.32);
  }

  // The module's roof. A rail round the three sides the helideck is not on.
  steel.add(box, trs(x, top + 0.5, mz + w, 0, 2 * w, 1, 0.1), YELLOW);
  for (const sx of [-1, 1]) steel.add(box, trs(x + sx * w, top + 0.5, z + r + (mz + w - z - r) / 2, 0, 0.1, 1, mz + w - z - r), YELLOW);
  // Containers and tanks, against the far rail.
  steel.add(box, trs(x - w * 0.5, top + 1.25, mz + w - 2.2, 0, 6, 2.5, 2.4), 0x2f5d8a);
  steel.add(box, trs(x - w * 0.5 + 0.4, top + 1.25, mz + w - 5, 0.06, 6, 2.5, 2.4), 0x8a3b2a);
  for (const k of [0, 1]) steel.add(drum, trse(x + w * 0.42, top + 1.25, mz + w - 2 - k * 2.7, 0, 0, Math.PI / 2, 1.1, 5, 1.1), 0xe4e6e2);
  // The pipe rack, across the module behind the deck.
  for (const k of [0, 1, 2]) run(x - w + 0.6, top + 0.45 + k * 0.4, z + r + 1.6, x + w - 0.6, top + 0.45 + k * 0.4, z + r + 1.6, 0.16, k === 1 ? YELLOW : 0xb9bec2);
  for (const sx of [-0.7, 0, 0.7]) steel.add(box, trs(x + sx * w, top + 0.7, z + r + 1.6, 0, 0.14, 1.4, 0.7), STEEL);

  // The crane, on its pedestal at a far corner, boom stowed pointing out to sea.
  const cx = x - w + 1.6;
  const cz = mz + w - 8.5;
  steel.add(drum, trs(cx, top + 2.5, cz, 0, 0.8, 5, 0.8), 0xe4e6e2);
  steel.add(box, trs(cx, top + 6.1, cz, 0, 2.6, 2.2, 3), YELLOW);
  run(cx - 0.9, top + 6.4, cz, cx - 12, top + 13.5, cz + 5, 0.3, YELLOW);
  run(cx + 0.6, top + 8.6, cz, cx - 12, top + 13.5, cz + 5, 0.07, 0x4a4d50);

  // The flare boom: a three-chord truss off the far corner, away from the deck.
  const fx = x + w - 1;
  const fz = mz + w;
  const L = 26;
  const dir = [0.5, 0.42, 0.757]; // out, up and away
  const at = (t, ox = 0, oy = 0) => [fx + dir[0] * t + ox, top + 0.6 + dir[1] * t + oy, fz + dir[2] * t];
  for (const [ox, oy] of [[-0.6, 0], [0.6, 0], [0, 0.9]]) run(...at(0, ox, oy), ...at(L, ox * 0.3, oy * 0.3), 0.1, 0xb9bec2);
  for (let t = 3; t < L; t += 3.2) {
    const k = 1 - (0.7 * t) / L;
    run(...at(t, -0.6 * k, 0), ...at(t, 0.6 * k, 0), 0.06, 0xb9bec2);
    run(...at(t, -0.6 * k, 0), ...at(t + 1.6, 0, 0.9 * k), 0.06, 0xb9bec2);
    run(...at(t, 0.6 * k, 0), ...at(t + 1.6, 0, 0.9 * k), 0.06, 0xb9bec2);
  }
  const tip = at(L + 0.6, 0, 0.3);
  steel.add(drum, trs(tip[0], tip[1], tip[2], 0, 0.35, 1.2, 0.35), 0x3a3d40);
  // Its pilot flame, as a point of light at night: steady, like everything here.
  glowPos.push(tip[0], tip[1] + 0.9, tip[2]);
  glowCol.push(1, 0.62, 0.22);

  // The lifeboat, on its davit over the side.
  const lx = x + w + 1.5;
  steel.add(drum, trse(lx, top - 3.5, mz + 2, Math.PI / 2, 0, 0, 1, 6, 1), 0xe2591c);
  steel.add(box, trs(lx, top - 2.45, mz + 2.6, 0, 1.1, 0.6, 1.8), 0xe2591c);
  for (const k of [-1, 1]) {
    run(x + w, top + 0.2, mz + 2 + k * 2.6, lx, top - 0.6, mz + 2 + k * 2.6, 0.12, YELLOW);
    run(lx, top - 0.6, mz + 2 + k * 2.6, lx, top - 2.6, mz + 2 + k * 2.6, 0.04, 0x4a4d50);
  }
  tube.dispose();
  drum.dispose();
  box.dispose();
}

/* ------------------------------------------------------------------ */
/* Building                                                            */
/* ------------------------------------------------------------------ */

/**
 * Dress the pads `built` (what pads.js buildPads returned) stands for.
 * Returns what it added, or null if that world has gone in the meantime.
 */
export function dressPads(built) {
  const pads = built && built.pads;
  if (!pads || !pads.length || built.dressed) return null;
  // The map was changed while this file was on its way: those pads are gone.
  if (pads[0] !== PADS[0]) return null;
  const group = built.group;

  /* ---- paint: the discs pads.js drew, given their markings ---- */
  const maps = [];
  built.marks.forEach((inst, i) => {
    // pads.js builds 'pad' before 'hospital', and only the ones it has.
    const hospital = built.marks.length > 1 ? i === 1 : pads[0].role === 'hospital';
    const tex = padTexture(hospital);
    const m = inst.material;
    m.color.set(0xffffff);
    m.map = tex;
    // The pad's own floodlights, at night: a little of its paint, given back.
    m.emissive.set(0xffffff);
    m.emissiveMap = tex;
    m.emissiveIntensity = 0;
    m.needsUpdate = true;
    maps.push(m);
  });

  /* ---- lights ---- */
  const lampGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.2, 6);
  const lamps = new THREE.InstancedMesh(lampGeo, built.lampMat, pads.length * PAD_LIGHTS);
  lamps.name = 'pad-lights';
  const glowPos = [];
  const glowCol = [];
  let n = 0;
  for (const p of pads) {
    for (const [x, y, z] of lightsOf(p)) {
      _o.position.set(x, y + 0.1, z);
      _o.rotation.set(0, 0, 0);
      _o.updateMatrix();
      lamps.setMatrixAt(n++, _o.matrix);
      glowPos.push(x, y + 0.3, z);
      glowCol.push(0.12, 1, 0.42);
    }
  }
  lamps.instanceMatrix.needsUpdate = true;
  group.add(lamps);

  /* ---- steelwork, nets and masts ---- */
  const steel = new Batch();
  const net = new Batch();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8);
  const DECK = 0x74786f;
  const LINE = 0xe9ece6;
  const FRAME = 0xd3a92c;
  const MAST = 0xd9dcdf;
  const W = NET_WIDTH;
  const rise = 0.3; // the net's outer edge over its inner one
  const tilt = Math.atan2(rise, W);
  const masts = [];
  for (const p of pads) {
    const { x, y, z } = p.pos;
    const r = p.r;
    const mast = mastOf(p);
    masts.push(mast);
    steel.add(tube, trs(mast.x, (mast.foot + mast.top) / 2, mast.z, 0, 0.09, mast.top - mast.foot, 0.09), MAST);
    // The floodlight that lights the sock, on its own short arm.
    steel.add(box, trs(mast.x, mast.top + 0.25, mast.z, 0, 0.3, 0.14, 0.3), 0x3a3d40);
    glowPos.push(mast.x, mast.top + 0.1, mast.z);
    glowCol.push(1, 0.92, 0.74);
    const plinth = isPlinth(p);
    if (p.kind === 'ground' && !plinth) continue;

    // The deck: a slab the size of the platform, its top just under the paint.
    // A plinth's goes down into the hillside it was cast on.
    let foot = y - 0.52;
    if (plinth) for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, 0]]) foot = Math.min(foot, heightAt(x + sx * (r + 0.5), z + sz * (r + 0.5)) - 0.5);
    steel.add(box, trs(x, (y - 0.02 + foot) / 2, z, 0, 2 * r, y - 0.02 - foot, 2 * r), DECK);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      // Its white edge line.
      steel.add(box, trs(x + sx * (r - 0.22), y - 0.005, z + sz * (r - 0.22), 0, sx ? 0.3 : 2 * r - 0.74, 0.03, sz ? 0.3 : 2 * r - 0.14), LINE);
      if (plinth) continue;
      // The edge beam, which is what you see of a deck from below.
      steel.add(box, trs(x + sx * (r + 0.06), y - 0.4, z + sz * (r + 0.06), 0, sx ? 0.12 : 2 * r + 0.24, 0.8, sz ? 0.12 : 2 * r + 0.24), 0x565b60);
      // The net's outer rail, and an arm out to it every few metres.
      const o = r + W;
      steel.add(box, trs(x + sx * o, y - 0.3 + rise, z + sz * o, 0, sx ? 0.1 : 2 * o + 0.1, 0.1, sz ? 0.1 : 2 * o + 0.1), FRAME);
      const arms = Math.max(3, Math.round((2 * r) / 3.2));
      for (let k = 0; k <= arms; k++) {
        const t = -r + (2 * r * k) / arms;
        steel.add(
          box,
          trse(x + sx * (r + W / 2) + (sx ? 0 : t), y - 0.3 + rise / 2, z + sz * (r + W / 2) + (sz ? 0 : t), -sz * tilt, 0, sx * tilt, sx ? W + 0.05 : 0.07, 0.07, sz ? W + 0.05 : 0.07),
          FRAME
        );
      }
      // The mesh itself: one trapezoid a side, mitred at the corners, UV'd in cells.
      const a = [x + sx * r - sz * r, y - 0.3, z + sz * r + sx * r];
      const b = [x + sx * r + sz * r, y - 0.3, z + sz * r - sx * r];
      const c = [x + sx * o + sz * o, y - 0.3 + rise, z + sz * o - sx * o];
      const d = [x + sx * o - sz * o, y - 0.3 + rise, z + sz * o + sx * o];
      const u = (2 * r) / 0.3;
      net.tri(a, b, c, [0, 0], [u, 0], [u + 5, 5]);
      net.tri(a, c, d, [0, 0], [u + 5, 5], [-5, 5]);
    }
    if (plinth) continue;
    // A brace from the deck's corner out to the mast.
    steel.add(box, trs(x + r + W / 2, y - 0.6, z + r + W / 2, Math.PI / 4, 0.1, 0.1, W * 1.5), FRAME);
  }
  // Ironhead Deep's seven, and the World Map's two platforms (ids ending -rig). Not the task force's ships.
  for (const p of pads) if (p.kind === 'deck' && ((MAP && MAP.id === 'rigs') || /-rig$/.test(p.id))) rigTopsides(steel, p, glowPos, glowCol);
  const steelMesh = steel.mesh(vcMaterial({ roughness: 0.86, metalness: 0.08 }), { name: 'pad-steel' });
  group.add(steelMesh);
  let netMesh = null;
  if (net.vertexCount) {
    netMesh = net.mesh(
      new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.3 }),
      { cast: false, receive: false, name: 'pad-nets' }
    );
    group.add(netMesh);
  }
  box.dispose();
  tube.dispose();

  /* ---- windsocks: one geometry, one instance a pad ---- */
  const sock = new Batch();
  // 3.2 m long, 0.8 m across the mouth and 0.4 at the tail: a heliport's
  // sock (2.4 m by 0.6 by 0.3), a third larger so it reads from the hover.
  const bands = [0xf05a28, 0xf2f2f2, 0xf05a28, 0xf2f2f2, 0xf05a28];
  bands.forEach((colour, i) => {
    const seg = new THREE.CylinderGeometry(0.4 - (i + 1) * 0.04, 0.4 - i * 0.04, 0.64, 10, 1, true);
    sock.add(seg, trse(0, 0, 0.12 + i * 0.64 + 0.32, Math.PI / 2, 0, 0), colour);
    seg.dispose();
  });
  // The hoop that holds its mouth open.
  const hoop = new THREE.TorusGeometry(0.4, 0.03, 4, 12);
  sock.add(hoop, trs(0, 0, 0.12), 0x8d9296);
  hoop.dispose();
  const sockMat = vcMaterial({ roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffb27a, emissiveIntensity: 0 });
  const socks = new THREE.InstancedMesh(sock.geometry(), sockMat, masts.length);
  socks.name = 'pad-windsocks';
  socks.castShadow = true;
  // Its instances are moved every frame; the box it is culled by is not.
  socks.frustumCulled = false;
  group.add(socks);

  /* ---- halos: night only ---- */
  const glow = glowPoints(glowPos, glowCol, 1.5, { opacity: 0.9, name: 'pad-glow' });
  glow.frustumCulled = true;
  glow.visible = false;
  group.add(glow);

  let lit = null;
  /** Called by pads.js updatePads every frame: the socks fly, and night is switched once. */
  built.dress = (t, isNight) => {
    const wx = (typeof window !== 'undefined' && window.__sim && window.__sim.weather) || (MAP && MAP.weather) || {};
    const from = THREE.MathUtils.degToRad(Number.isFinite(wx.windDirDeg) ? wx.windDirDeg : 90);
    const lift = Math.min(1, (Number.isFinite(wx.windSpeedKts) ? wx.windSpeedKts : 6) / 15);
    // Wind FROM north blows toward +Z (weather.js windVector): the tail points there.
    const yaw = -from;
    const droop = (1 - lift) * 1.15 + Math.sin(t * 3.2) * 0.05 * lift;
    for (let i = 0; i < masts.length; i++) {
      const m = masts[i];
      _o.position.set(m.x, m.top - 0.45, m.z);
      _o.rotation.set(droop, yaw, 0, 'YXZ');
      _o.updateMatrix();
      socks.setMatrixAt(i, _o.matrix);
    }
    socks.instanceMatrix.needsUpdate = true;
    if (isNight === lit) return;
    lit = isNight;
    glow.visible = !!isNight;
    sockMat.emissiveIntensity = isNight ? 0.5 : 0;
    for (const m of maps) m.emissiveIntensity = isNight ? 0.16 : 0;
  };
  built.dress(0, false);

  built.dressed = { lamps, glow, socks, steel: steelMesh, nets: netMesh, masts, maps };
  return built.dressed;
}
