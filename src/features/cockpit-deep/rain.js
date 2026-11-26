/**
 * RAIN ON THE GLASS, as water: the panes' droplet layer (common.js rainMaterial,
 * which slides it down the glass faster the faster you fly) was white specks.
 * Each drop here is a little lens: a dark edge where it bends the light away,
 * the sky's highlight on its shoulder, a bright crescent low in it; the big
 * ones have run, and left a tail up the glass behind them.
 *
 * Only the picture changes: the same material, the same panes, hidden when it
 * is dry as before (common.js updateRain). Drawn once a session; each cockpit
 * slides its own copy. Not on Low (its droplets stay as they were).
 */
import * as THREE from '../../vendor/three.module.js';

let _base = null;

function paint(S) {
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g || typeof g.createRadialGradient !== 'function') return null;
  g.clearRect(0, 0, S, S);
  let s = 4217;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Drawn at the nine tiles round the sheet, so a drop on an edge wraps.
  const tiled = (x, y, r, draw) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) draw(x + ox, y + oy);
  };
  for (let i = 0; i < 430; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const big = rnd() < 0.14;
    const r = big ? 4.5 + rnd() * 3.5 : 1.3 + rnd() * 3.2;
    const tail = big ? 26 + rnd() * 70 : 0;
    tiled(x, y, r + tail, (px, py) => {
      if (tail) {
        // Where it ran: a wet track up the glass, fading.
        const t = g.createLinearGradient(0, py - tail, 0, py);
        t.addColorStop(0, 'rgba(205,220,238,0)');
        t.addColorStop(1, 'rgba(205,220,238,0.2)');
        g.fillStyle = t;
        g.fillRect(px - r * 0.34, py - tail, r * 0.68, tail);
      }
      const body = g.createRadialGradient(px, py, 0, px, py, r);
      body.addColorStop(0, 'rgba(215,228,242,0.1)');
      body.addColorStop(0.62, 'rgba(150,170,195,0.16)');
      body.addColorStop(0.9, 'rgba(28,38,52,0.46)');
      body.addColorStop(1, 'rgba(28,38,52,0)');
      g.fillStyle = body;
      g.beginPath();
      g.ellipse(px, py, r, r * (big ? 1.25 : 1.05), 0, 0, Math.PI * 2);
      g.fill();
      // The sky, upside down in the lens: a bright crescent low in the drop.
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = Math.max(0.6, r * 0.22);
      g.beginPath();
      g.arc(px, py, r * 0.56, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
      // And the glint on its shoulder.
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath();
      g.arc(px - r * 0.34, py - r * 0.4, Math.max(0.5, r * 0.2), 0, Math.PI * 2);
      g.fill();
    });
  }
  return c;
}

/** Swap the picture on this cockpit's rain layer. Returns the materials changed. */
export function rainGlass(cp) {
  const mats = new Set();
  cp.traverse((o) => {
    if (!o.isMesh || !/window glass/i.test(o.name)) return;
    const m = o.material;
    if (m && m.isMeshBasicMaterial && m.transparent && m.map && !m.userData.deepRain) mats.add(m);
  });
  if (!mats.size) return [];
  if (_base === null) _base = paint(512) || false;
  if (!_base) return [];
  for (const m of mats) {
    const old = m.map;
    const t = new THREE.CanvasTexture(_base);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.copy(old.repeat);
    t.offset.copy(old.offset);
    t.anisotropy = 4;
    m.map = t;
    m.userData.deepRain = true;
    m.needsUpdate = true;
    // The copy the builder made for this cockpit, not the session's shared one.
    old.dispose();
    m.addEventListener('dispose', () => t.dispose());
  }
  return [...mats];
}
