/**
 * A hero airliner's screens made crisp, and its sheets worn (cockpit team,
 * round 2).
 *
 *   crisp   the PFD, ND, the engine and systems pages, the CDUs and the
 *           autopilot panel are repainted on a bigger canvas (GLASS.res of
 *           the painter's square, not 0.75), sampled sharper (anisotropy 8,
 *           and a mip bias that keeps a screen seen from the seat on its
 *           sharper level instead of the blurrier one below). Not on Low:
 *           there they keep the shipped canvas.
 *   worn    the main panel, the overhead and the pedestal top get what years
 *           of hands leave: the paint rubbed through at the edges a knee or a
 *           sleeve touches, fine scratches, screw heads at the plates'
 *           corners, the seams between the units, and a few placards. Painted
 *           once into the canvases they already have (Low: fewer marks).
 *
 * Nothing here runs a frame.
 */
import * as THREE from '../../vendor/three.module.js';
import { FONT } from '../cockpit-dress/art.js';

export const GLASS = Object.freeze({
  /** The canvas, as a share of the painter's logical size (displays.js Display: 0.75). */
  res: 1.25,
  /** The autopilot panel's strip of digits, finer still. */
  resFcu: 1.5,
  aniso: 8,
  /** Mip bias in the screens' shader: negative = sharper. */
  bias: -0.7,
  names: /PFD|ND$|EICAS|CDU|^FCU$|^MCP$|MFD|UFD|^map$/,
});

/** The screens' shader with the bias: one program shared by every screen (customProgramCacheKey). */
function biased(mat) {
  if (!mat || mat.userData.heroBias) return;
  mat.userData.heroBias = true;
  const chunk = THREE.ShaderChunk.emissivemap_fragment;
  if (!chunk || !chunk.includes('texture2D( emissiveMap, vEmissiveMapUv )')) return;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', chunk.replace('texture2D( emissiveMap, vEmissiveMapUv )', `texture2D( emissiveMap, vEmissiveMapUv, ${GLASS.bias.toFixed(2)} )`));
  };
  mat.customProgramCacheKey = () => 'hero-glass-bias';
  mat.needsUpdate = true;
}

/** Repaint each named screen of `displays` on a bigger canvas. Returns how many. */
export function sharpen(displays, { low = false } = {}) {
  if (low || !Array.isArray(displays)) return 0;
  let n = 0;
  for (const d of displays) {
    if (!d || d.hud || !d.canvas || !GLASS.names.test(d.name)) continue;
    const res = /^(FCU|MCP)$/.test(d.name) ? GLASS.resFcu : GLASS.res;
    if (d.res >= res) continue;
    d.res = res;
    d.canvas.width = Math.max(16, Math.round(d.W * res));
    d.canvas.height = Math.max(16, Math.round(d.H * res));
    const old = d.texture;
    const t = new THREE.CanvasTexture(d.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = GLASS.aniso;
    d.texture = t;
    if (d.material.emissiveMap === old) d.material.emissiveMap = t;
    if (d.material.map === old) d.material.map = t;
    d.material.addEventListener('dispose', () => t.dispose());
    if (old) old.dispose();
    biased(d.material);
    d.material.needsUpdate = true;
    // Painted again at once, on the next pass of the bus.
    d.sig = null;
    d.age = Math.max(d.age || 0, d.period || 1);
    n++;
  }
  return n;
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function screw(g, x, y, r) {
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.arc(x + r * 0.15, y + r * 0.2, r * 1.1, 0, Math.PI * 2);
  g.fill();
  const f = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  f.addColorStop(0, '#c9ced4');
  f.addColorStop(1, '#5c6268');
  g.fillStyle = f;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(20,22,25,0.8)';
  g.lineWidth = Math.max(1, r * 0.28);
  g.beginPath();
  g.moveTo(x - r * 0.7, y - r * 0.2);
  g.lineTo(x + r * 0.7, y + r * 0.2);
  g.stroke();
}

/** Rubbed paint along a band (x0..x1, y0..y1 in pixels), heavier towards `edge` ('top' | 'bottom'). */
function rub(g, rand, x0, x1, y0, y1, n, edge = 'bottom', scale = 1) {
  for (let i = 0; i < n; i++) {
    const x = x0 + rand() * (x1 - x0);
    const k = Math.pow(rand(), 2.2);
    const y = edge === 'bottom' ? y1 - k * (y1 - y0) : y0 + k * (y1 - y0);
    g.fillStyle = `rgba(170,175,182,${0.04 + rand() * 0.08})`;
    g.beginPath();
    g.ellipse(x, y, (2 + rand() * 9) * scale, (0.8 + rand() * 2.2) * scale, rand() * 0.5 - 0.25, 0, Math.PI * 2);
    g.fill();
  }
}

function scratches(g, rand, W, H, n, scale = 1) {
  g.strokeStyle = 'rgba(215,220,226,0.08)';
  g.lineWidth = Math.max(1, 0.7 * scale);
  for (let i = 0; i < n; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const a = rand() * Math.PI;
    const l = (5 + rand() * 24) * scale;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

function placard(g, x, y, w, h, lines, size) {
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x + 1, y + 1.5, w, h);
  g.fillStyle = '#d9d6cc';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#26282b';
  g.font = `700 ${Math.max(5, Math.round(size))}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((t, i) => g.fillText(t, x + w / 2, y + (h * (i + 0.5)) / lines.length));
}

/**
 * The main panel (a GaugePanel): the glareshield's shadow under its lip, seams
 * and screws between the units, wear at the knee edge, placards by the gear.
 * `L` the deck's layout (flightdeck.js). Returns true if painted.
 */
export function wearPanel(panel, L, { low = false, airbus = true } = {}) {
  const g = panel && panel.ctx;
  if (!g || !panel.canvas || !L) return false;
  const W = panel.canvas.width;
  const H = panel.canvas.height;
  const X = (u) => panel.px(u);
  const Y = (v) => panel.py(v);
  const S = (m) => panel.pr(m);
  const rand = rnd(airbus ? 3207 : 7370);
  g.save();
  // The glareshield's shadow: deeper, softer under the lip.
  const top = g.createLinearGradient(0, 0, 0, H * 0.3);
  top.addColorStop(0, 'rgba(0,0,0,0.38)');
  top.addColorStop(0.4, 'rgba(0,0,0,0.12)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, W, H * 0.3);
  // Seams between the units: either side of the centre screen, and outboard of each pilot's pair.
  const du = L.du || 0.2;
  const gap = L.gapU || du / 2 + 0.035;
  const seams = [-gap - 0.002, gap + 0.002];
  const pu = Math.abs(L.pilotU || 0.5);
  for (const s of [-1, 1]) seams.push(s * (pu + du * 1.1 + 0.03));
  for (const u of seams) {
    if (Math.abs(u) > panel.width / 2 - 0.02) continue;
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(X(u) - S(0.001), 0, S(0.002), H);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(X(u) + S(0.001), 0, S(0.0008), H);
    for (const f of [0.08, 0.5, 0.92]) screw(g, X(u + (u < 0 ? 0.006 : -0.006)), H * f, S(0.0028));
  }
  // Screws along the top and bottom edges.
  for (let i = 0; i <= 8; i++) {
    const u = -panel.width / 2 + 0.03 + (i * (panel.width - 0.06)) / 8;
    screw(g, X(u), H * 0.035, S(0.0026));
    screw(g, X(u), H * 0.965, S(0.0026));
  }
  // Wear: the knee edge, the corners a sleeve rubs, fine scratches everywhere.
  rub(g, rand, 0, W, H * 0.82, H, low ? 40 : 140, 'bottom', S(0.001));
  for (const s of [-1, 1]) rub(g, rand, s < 0 ? 0 : W * 0.9, s < 0 ? W * 0.1 : W, 0, H, low ? 10 : 40, 'bottom', S(0.001));
  scratches(g, rand, W, H, low ? 20 : 80, S(0.001));
  // Placards: under the gear lever, the speeds; by the autobrake, the brake's.
  const gu = (L.gapU ? -Math.sign(L.side0 || -1) * (L.gapU + 0.03) : 0.15);
  const gv = (L.dv || 0) - 0.01;
  placard(g, X(gu - 0.032), Y(gv - 0.098), S(0.064), S(0.026), airbus ? ['VLO EXT 250', 'VLE 280 KT'] : ['GEAR LIMIT', '270K / .82M'], S(0.0075));
  placard(g, X(-gu - 0.06), Y(gv - 0.14), S(0.05), S(0.014), ['NO SMOKING'], S(0.0065));
  g.restore();
  panel.texture.needsUpdate = true;
  return true;
}

/** A printed sheet (cockpit-dress's overhead or pedestal top): scuffs, scratches, and screws at its corners. */
export function wearSheet(mat, { low = false, seed = 1, corners = true, placards = null } = {}) {
  const tex = mat && mat.map;
  const c = tex && tex.image;
  const g = c && c.getContext && c.getContext('2d');
  if (!g || !c.width) return false;
  const W = c.width;
  const H = c.height;
  const k = W / 512;
  const rand = rnd(seed);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  rub(g, rand, 0, W, 0, H, low ? 20 : 70, rand() > 0.5 ? 'top' : 'bottom', k);
  scratches(g, rand, W, H, low ? 15 : 50, k);
  if (corners) for (const [x, y] of [[0.012, 0.012], [0.988, 0.012], [0.012, 0.988], [0.988, 0.988]]) screw(g, x * W, y * H, 3.2 * k);
  if (placards) for (const p of placards) placard(g, p.x * W, p.y * H, p.w * W, p.h * H, p.lines, p.size * k);
  g.restore();
  tex.needsUpdate = true;
  return true;
}

/** Any other panel (a fighter's, a helicopter's): the hood's shadow, screws round the edge, wear, placards ([{ u, v, w, h, lines }], panel metres). */
export function wearGeneric(panel, { low = false, seed = 5, placards = [], seams = [] } = {}) {
  const g = panel && panel.ctx;
  if (!g || !panel.canvas) return false;
  const W = panel.canvas.width;
  const H = panel.canvas.height;
  const X = (u) => panel.px(u);
  const Y = (v) => panel.py(v);
  const S = (m) => panel.pr(m);
  const rand = rnd(seed);
  g.save();
  const top = g.createLinearGradient(0, 0, 0, H * 0.3);
  top.addColorStop(0, 'rgba(0,0,0,0.4)');
  top.addColorStop(0.45, 'rgba(0,0,0,0.12)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, W, H * 0.3);
  for (const u of seams) {
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(X(u) - S(0.001), 0, S(0.002), H);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(X(u) + S(0.001), 0, S(0.0008), H);
    for (const f of [0.1, 0.5, 0.9]) screw(g, X(u + (u < 0 ? 0.006 : -0.006)), H * f, S(0.0026));
  }
  for (let i = 0; i <= 6; i++) {
    const u = -panel.width / 2 + 0.03 + (i * (panel.width - 0.06)) / 6;
    screw(g, X(u), H * 0.03, S(0.0025));
  }
  rub(g, rand, 0, W, H * 0.8, H, low ? 30 : 110, 'bottom', S(0.001));
  scratches(g, rand, W, H, low ? 15 : 60, S(0.001));
  for (const p of placards) placard(g, X(p.u - p.w / 2), Y(p.v + p.h / 2), S(p.w), S(p.h), p.lines, S(p.size || 0.006));
  g.restore();
  panel.texture.needsUpdate = true;
  return true;
}
