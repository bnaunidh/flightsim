/**
 * Skywriting for the Dev photo studio (owner, 2026-11-29: "on the flight sim
 * trailer dev mode. make cool planes write HAPPY BIRTHDAY ARKEON!").
 *
 * Done the way real skytyping teams do it: a formation flies line abreast
 * (here stacked one above another, so the words stand up facing the camera)
 * and each aeroplane puffs a dot of smoke as it crosses a column where its
 * row of the letter is lit. Seven aeroplanes per line of text (a 5 x 7 dot
 * font), one formation per line, flying left to right as the camera sees it.
 *
 * The aeroplanes are ordinary studio props (studio.js spawn), so they fly at
 * the studio's world speed, freeze with it, can be picked and followed. The
 * puffs are one Points object: each fades in over half a second (no pop, no
 * flash), swells from 26 m to about 60 m (the dots run together into smoky
 * letters, as real skytyping does), drifts a little and, after a few
 * minutes, thins away. Their clock is the studio's world clock, so a frozen
 * world freezes the writing for a picture.
 */

import * as THREE from '../../vendor/three.module.js';
import { heightAt } from '../../world/terrain.js';

/* ---------------------------------------------------------------- font -- */

/** 5 x 7 dot letters: each row a 5-bit number, top row first, bit 4 the left column. */
const GLYPHS = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31],
  3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
  6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4],
  '.': [0, 0, 0, 0, 0, 0, 4], ',': [0, 0, 0, 0, 4, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0],
  '-': [0, 0, 0, 31, 0, 0, 0], '&': [12, 18, 20, 8, 21, 18, 13], '+': [0, 4, 4, 31, 4, 4, 0],
  '<': [0, 10, 31, 31, 14, 4, 0], // a heart: type <3 or <
};
export const ROWS = 7;
const COLS = 5;
export const MAX_LINE = 14;
export const MAX_TEXT = 40;

/** Upper-case, the characters the font has, at most MAX_TEXT. "<3" is a heart. */
export function cleanText(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/<3/g, '<')
    .split('')
    .filter((ch) => GLYPHS[ch])
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT);
}

/** Lines of at most MAX_LINE characters, broken at spaces where it can. */
export function splitLines(text) {
  const words = cleanText(text).split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (w.length > MAX_LINE) {
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, MAX_LINE));
      w = w.slice(MAX_LINE);
    }
    if (!w) continue;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= MAX_LINE) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

/** A line as dot columns: cols[c][r] true where row r of column c is lit (a blank column between letters). */
export function columnsOf(line) {
  const cols = [];
  [...line].forEach((ch, i) => {
    const g = GLYPHS[ch] || GLYPHS[' '];
    for (let c = 0; c < COLS; c++) cols.push(g.map((bits) => !!(bits & (1 << (COLS - 1 - c)))));
    if (i < line.length - 1) cols.push(new Array(ROWS).fill(false));
  });
  return cols;
}

/* --------------------------------------------------------------- puffs -- */

const MAX_PUFFS = 6000;
const LIFE = 240; // seconds a puff lasts before it has thinned away

const VERT = `
attribute float aBirth;
attribute float aSeed;
uniform float uTime;
uniform float uScale;
uniform vec3 uDrift;
varying float vAlpha;
varying float vSeed;
void main() {
  float age = uTime - aBirth;
  vec3 p = position + uDrift * max(age, 0.0) + vec3(0.0, 0.25, 0.0) * max(age, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = 26.0 + 34.0 * (1.0 - exp(-max(age, 0.0) / 7.0));
  gl_PointSize = age < 0.0 ? 0.0 : size * uScale / max(1.0, -mv.z);
  vAlpha = age < 0.0 ? 0.0 : smoothstep(0.0, 0.6, age) * (1.0 - smoothstep(${(LIFE - 60).toFixed(1)}, ${LIFE.toFixed(1)}, age));
  vSeed = aSeed;
}`;

const FRAG = `
uniform float uFade;
uniform vec3 uLit;
uniform vec3 uShade;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q + vec2(sin(vSeed * 6.0) * 0.08, cos(vSeed * 9.0) * 0.08));
  float a = (1.0 - smoothstep(0.35, 1.0, d)) * vAlpha * uFade * 0.88;
  if (a < 0.01) discard;
  // Lit from above: whiter on top, a little grey underneath.
  vec3 col = mix(uShade, uLit, clamp(0.55 - q.y * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
}`;

class Puffs {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_PUFFS * 3);
    this.birth = new Float32Array(MAX_PUFFS).fill(1e9);
    this.seed = new Float32Array(MAX_PUFFS);
    for (let i = 0; i < MAX_PUFFS; i++) this.seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 800 }, uDrift: { value: new THREE.Vector3(0.6, 0, 0.2) },
        uFade: { value: 1 }, uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.78, 0.8, 0.84) },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.name = 'studio-skywriting';
    this.points.frustumCulled = false;
    // After the clouds (renderOrder 3-5, no depth writes): the words read over a cloud rather than vanish into it.
    this.points.renderOrder = 6;
    this.n = 0;
    scene.add(this.points);
  }

  add(x, y, z, t) {
    if (this.n >= MAX_PUFFS) return;
    const i = this.n++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.birth[i] = t;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aBirth.needsUpdate = true;
    this.geo.setDrawRange(0, this.n);
  }

  dispose() {
    if (this.points.parent) this.points.parent.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}

/* -------------------------------------------------------------- writer -- */

export const GAP = 36; // metres between dots, along and up
export const SPEED_KT = 215;
const LEAD = 700; // metres flown in formation before the first column
const RUN_OUT = 1600; // and after the last, before the aeroplanes are taken away

/**
 * A skywriting run. `studio` is the studio's api-like object: spawn(typeId, o)
 * -> prop, remove(id), and the scene. The words are centred `distance` metres
 * in front of the camera, facing it, their bottom row at least 450 m over the
 * ground there.
 */
export class Skywriter {
  constructor({ scene, spawn, remove, camera, text, typeId = 'f22', livery = 'house', distance = null, speedKt = SPEED_KT }) {
    this.lines = splitLines(text);
    this.text = this.lines.join(' / ');
    this.spawnFn = spawn;
    this.removeFn = remove;
    this.t = 0;
    this.done = false;
    this.puffs = new Puffs(scene);
    this.formations = [];
    if (!this.lines.length) {
      this.done = true;
      return;
    }
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x); // the camera's right, flat
    this.right = right;
    const cols = this.lines.map(columnsOf);
    const widest = Math.max(...cols.map((c) => c.length)) * GAP;
    const lineH = ROWS * GAP;
    const lineGap = GAP * 3;
    const totalH = this.lines.length * lineH + (this.lines.length - 1) * lineGap;
    // Far enough that the widest line fills about 70% of the picture.
    const fov = (camera.fov || 60) * (Math.PI / 180);
    const aspect = camera.aspect || 16 / 9;
    const hFov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
    const D = distance || Math.max(900, widest / 0.7 / (2 * Math.tan(hFov / 2)));
    const centre = camera.position.clone().addScaledVector(fwd, D);
    let ground = -Infinity;
    for (let k = -1; k <= 1; k += 0.5) {
      const x = centre.x + right.x * (widest / 2) * k;
      const z = centre.z + right.z * (widest / 2) * k;
      ground = Math.max(ground, heightAt(x, z), 0);
    }
    const bottom = Math.max(ground + 450, camera.position.y + 40 - totalH / 2);
    const top = bottom + totalH;
    this.centre = new THREE.Vector3(centre.x, (top + bottom) / 2, centre.z);
    this.distance = D;
    const heading = (Math.atan2(right.x, -right.z) * 180) / Math.PI;
    cols.forEach((c, li) => {
      const width = c.length * GAP;
      const lineTop = top - li * (lineH + lineGap);
      // The text's left edge; each aeroplane starts LEAD back from it.
      const origin = new THREE.Vector3(centre.x, 0, centre.z).addScaledVector(right, -width / 2);
      const planes = [];
      for (let r = 0; r < ROWS; r++) {
        const y = lineTop - r * GAP - GAP / 2;
        // A little stagger, as a real formation flies it: the middle leads.
        const stagger = Math.abs(r - (ROWS - 1) / 2) * 6;
        const start = origin.clone().addScaledVector(right, -LEAD - stagger);
        const p = spawn(typeId, { at: 'air', livery, pos: [start.x, y, start.z], heading: (heading + 360) % 360, speedKt, gear: false, engines: true });
        if (p) planes.push({ prop: p, row: r, y });
      }
      this.formations.push({ cols: c, origin, width, planes, next: 0, gone: false });
    });
  }

  /** Where along the line (metres past the text's left edge) a prop's tail is. */
  along(f, pl) {
    const p = pl.prop.pos;
    const s = (p.x - f.origin.x) * this.right.x + (p.z - f.origin.z) * this.right.z;
    return s - (pl.prop.radius || 8) * 0.6;
  }

  /** Advance by the studio's world time (0 while it is frozen). */
  update(gameDt, camera, renderer) {
    if (renderer && camera) {
      const h = renderer.domElement ? renderer.domElement.height : 800;
      this.puffs.mat.uniforms.uScale.value = h / (2 * Math.tan(((camera.fov || 60) * Math.PI) / 360));
    }
    if (!(gameDt > 0)) return;
    this.t += gameDt;
    this.puffs.mat.uniforms.uTime.value = this.t;
    let flying = 0;
    for (const f of this.formations) {
      if (f.gone) continue;
      flying++;
      const lead = f.planes.length ? Math.max(...f.planes.map((pl) => this.along(f, pl))) : 1e9;
      for (const pl of f.planes) {
        const s = this.along(f, pl);
        let c = Math.floor(s / GAP);
        if (pl.next === undefined) pl.next = 0;
        while (pl.next <= c && pl.next < f.cols.length) {
          if (pl.next >= 0 && f.cols[pl.next][pl.row]) {
            const x = f.origin.x + this.right.x * (pl.next * GAP + GAP / 2);
            const z = f.origin.z + this.right.z * (pl.next * GAP + GAP / 2);
            // Born when the tail passed it (a puff a frame late is still in its place).
            this.puffs.add(x, pl.y, z, this.t - Math.max(0, (s - (pl.next * GAP + GAP / 2)) / Math.max(1, pl.prop.speedKt * 0.514444)));
          }
          pl.next++;
        }
      }
      if (lead > f.width + RUN_OUT) {
        for (const pl of f.planes) this.removeFn(pl.prop.id);
        f.planes.length = 0;
        f.gone = true;
      }
    }
    if (!flying) this.done = true;
  }

  /** How far through: 0..1 (columns written over all of them). */
  progress() {
    let n = 0;
    let of = 0;
    for (const f of this.formations) {
      of += f.cols.length;
      n += f.gone ? f.cols.length : Math.min(f.cols.length, Math.max(0, ...f.planes.map((pl) => pl.next || 0)));
    }
    return of ? n / of : 1;
  }

  get puffCount() {
    return this.puffs.n;
  }

  dispose() {
    for (const f of this.formations) for (const pl of f.planes) this.removeFn(pl.prop.id);
    this.formations.length = 0;
    this.puffs.dispose();
  }
}
