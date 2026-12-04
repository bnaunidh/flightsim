/**
 * The cockpit weather radar, and its picture on the minimap (the arithmetic:
 * ./radar-math.js). Fetched the first time either is switched on.
 *
 *   the panel    a small nav-display style screen: the 120° arc ahead, range
 *                rings, green / yellow / red returns from the storm cells the
 *                clouds draw and the rain the sky has; RANGE steps 10 / 20 /
 *                40 / 80 NM. Fitted to the airliners and the jets (a light
 *                aeroplane is told so, and has the minimap picture instead).
 *                Swept four times a second, never per frame.
 *   the minimap  Settings → Flying → "Weather radar on the minimap": the same
 *                returns, round you, under the runways, redrawn twice a second.
 *
 * Nothing here flashes: the picture changes four times a second by a bin at
 * a time, as weather does.
 */
import { SPEC } from '../../aircraft/physics.js';
import { isAirlinerType } from '../passengers/layout.js';
import { NM, ARC_DEG, COLOURS, sweepColumns, intensityAt, levelOf, nextRange } from './radar-math.js';

const NR = 36;
const NA = 44;
export const RADAR = { open: false, rangeNm: 40, sweeps: 0, mapDraws: 0, lastLevels: null, own: null, el: null, mapOn: false, field: null, col: 0, drawT: 1, placed: false };
const _cond = {};

/** Is a weather radar fitted: the airliners and the jets. */
export function radarFitted(sim) {
  const t = sim && sim.aircraftType;
  if (!t || SPEC.rotor) return false;
  const p = t.shape && t.shape.power;
  return !!((p && p.kind === 'jet') || SPEC.yawDamper || isAirlinerType(t));
}

/*
 * The weather the radar sees, now: cells, the rain anywhere, a disaster's
 * storm. ONE object, filled in place (no arrays or closures made per sweep:
 * the hot path allocates nothing).
 */
const FIELD = { cells: [], rainAt: null, seed: 7, extra: [], _wx: null, _r: 0 };
const _tornado = { x: 0, z: 0, r: 3200, v: 1 };
function rainRegional(x, z) {
  const c = FIELD._wx.at(x, z, _cond);
  return Math.min(1, (c.rain || 0) + (c.snow || 0) * 0.7 + (c.storm || 0) * 0.3);
}
function rainHere() {
  return FIELD._r;
}
export function fieldOf(sim) {
  const w = sim.weather;
  const src = (sim.clouds && sim.clouds.cells) || [];
  FIELD.cells.length = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c.vis > 0.05 && (c.range == null || c.range > 0.05)) FIELD.cells.push(c);
  }
  const wx = w && w.wx;
  const here = w ? w.cond : null;
  FIELD._wx = wx;
  FIELD.rainAt = null;
  if (wx && wx.lines && wx.lines.length > 1) FIELD.rainAt = rainRegional;
  else if (here) {
    FIELD._r = Math.min(1, (here.rain || 0) + (here.snow || 0) * 0.7 + (here.storm || 0) * 0.3);
    FIELD.rainAt = rainHere;
  }
  FIELD.extra.length = 0;
  if (sim.tornado && sim.tornado.active && sim.tornado.pos) {
    _tornado.x = sim.tornado.pos.x;
    _tornado.z = sim.tornado.pos.z;
    FIELD.extra.push(_tornado);
  }
  FIELD.seed = (wx && wx.seed) || 7;
  return FIELD;
}

const _own = { x: 0, z: 0, hdgDeg: 0 };
function ownOf(sim) {
  const ac = sim.aircraft;
  _own.x = ac ? ac.pos.x : 0;
  _own.z = ac ? ac.pos.z : 0;
  _own.hdgDeg = (ac && (ac.heading ?? 0)) || 0;
  // The compass the pilot sees (a strike's compass fault reads through readouts): only when one is wrapped.
  if (ac && ac.__wxReadouts) _own.hdgDeg = ac.readouts().heading || 0;
  return _own;
}

/* ------------------------------------------------------------------ the panel */

function build() {
  const el = document.createElement('div');
  el.className = 'wxr';
  el.innerHTML = `<div class="wxr-top"><b>WX RADAR</b><span data-wxr-range></span><button type="button" data-wxr-act="range" aria-label="Radar range">RANGE</button><button type="button" data-wxr-act="close" aria-label="Close the weather radar">✕</button></div>
    <canvas width="440" height="270"></canvas><p class="wxr-note" data-wxr-note hidden></p>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wxr-act]');
    if (!b) return;
    e.preventDefault();
    b.blur();
    if (b.dataset.wxrAct === 'range') cycleRange();
    else setOpen(RADAR.sim, false);
  });
  document.body.appendChild(el);
  RADAR.el = el;
  RADAR.canvas = el.querySelector('canvas');
  RADAR.g = RADAR.canvas.getContext('2d');
  return el;
}

export function cycleRange() {
  RADAR.rangeNm = nextRange(RADAR.rangeNm);
  RADAR.col = 0; // a new pass at the new range
  RADAR.drawT = 1;
  paintHeader();
  return RADAR.rangeNm;
}

function paintHeader() {
  if (!RADAR.el) return;
  const s = RADAR.el.querySelector('[data-wxr-range]');
  const t = `${RADAR.rangeNm} NM`;
  if (s.textContent !== t) s.textContent = t;
}

export function setOpen(sim, on) {
  RADAR.sim = sim;
  RADAR.open = !!on;
  if (on && !RADAR.el) build();
  if (RADAR.el) RADAR.el.classList.toggle('is-on', RADAR.open);
  RADAR.col = 0;
  RADAR.drawT = 1;
  RADAR.placed = false; // measured once on the next tick, then only on a resize
  if (on && !RADAR.resizeHooked && typeof window !== 'undefined') {
    RADAR.resizeHooked = true;
    window.addEventListener('resize', () => { RADAR.placed = false; });
  }
  paintHeader();
  return RADAR.open;
}

function place(sim) {
  // Beside the minimap (left of it), or where it would be. One layout read, on opening and on a resize.
  const mm = sim.minimap && sim.minimap.el;
  let right = 16;
  if (mm && !mm.hidden) {
    const r = mm.getBoundingClientRect();
    if (r.width > 0) right = Math.max(16, innerWidth - r.left + 10);
  }
  RADAR.el.style.right = `${Math.round(right)}px`;
  RADAR.placed = true;
}

/*
 * Per frame, while open: a few bearing columns swept (the antenna turning —
 * the whole arc about four times a second at 60 fps, never all of it in one
 * frame), and the picture redrawn four times a second in four fills (one
 * path per colour), over a background of rings drawn once per range.
 */
const COLS_PER_FRAME = 3;
export function tick(sim, dt) {
  RADAR.sim = sim;
  if (!RADAR.open || !RADAR.el) return;
  if (!RADAR.placed) place(sim);
  const fitted = radarFitted(sim);
  if (fitted) {
    if (!RADAR.lastLevels) RADAR.lastLevels = new Uint8Array(NR * NA);
    if (RADAR.col === 0) {
      // A new pass: where you are and the weather, taken once for the pass.
      RADAR.passOwn = Object.assign(RADAR.passOwn || {}, ownOf(sim));
      RADAR.passField = fieldOf(sim);
      RADAR.passRange = RADAR.rangeNm * NM;
    }
    const j1 = Math.min(NA, RADAR.col + COLS_PER_FRAME);
    sweepColumns(RADAR.passOwn, RADAR.passRange, NR, NA, RADAR.passField, RADAR.lastLevels, RADAR.col, j1);
    RADAR.col = j1 >= NA ? 0 : j1;
    if (j1 >= NA) {
      RADAR.sweeps++;
      RADAR.own = RADAR.passOwn;
      RADAR.field = RADAR.passField;
    }
  }
  RADAR.drawT = (RADAR.drawT || 0) + dt;
  if (RADAR.drawT >= 0.25) {
    RADAR.drawT = 0;
    draw(sim, fitted);
  }
}

/** Sweep the whole arc and draw now (the tests). */
export function sweepNow(sim) {
  RADAR.col = 0;
  for (let k = 0; k < Math.ceil(NA / COLS_PER_FRAME); k++) tick(sim, 0);
  RADAR.drawT = 1;
  tick(sim, 0);
  return RADAR.lastLevels;
}

function background(W, H, cx, cy, R, a0, a1) {
  const key = `${RADAR.rangeNm}|${W}|${H}`;
  if (RADAR.bgKey === key) return RADAR.bg;
  const c = RADAR.bg || document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(140, 200, 255, 0.55)';
  g.lineWidth = 1.5;
  g.font = '600 15px "Jost", Arial, sans-serif';
  g.fillStyle = 'rgba(170, 215, 255, 0.85)';
  for (const f of [0.5, 1]) {
    g.beginPath();
    g.arc(cx, cy, R * f, a0, a1);
    g.stroke();
    g.fillText(`${Math.round(RADAR.rangeNm * f)}`, cx + Math.cos(a1) * R * f + 4, cy + Math.sin(a1) * R * f + 12);
  }
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
  g.stroke();
  g.setLineDash([4, 6]);
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx, cy - R);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#f2f6fa';
  g.beginPath();
  g.moveTo(cx, cy - 11);
  g.lineTo(cx - 7, cy + 6);
  g.lineTo(cx + 7, cy + 6);
  g.closePath();
  g.fill();
  RADAR.bg = c;
  RADAR.bgKey = key;
  return c;
}

function draw(sim, fitted) {
  const g = RADAR.g;
  const W = RADAR.canvas.width;
  const H = RADAR.canvas.height;
  if (RADAR.noteShown !== !fitted) {
    RADAR.noteShown = !fitted;
    const note = RADAR.el.querySelector('[data-wxr-note]');
    note.hidden = fitted;
    if (!fitted) note.textContent = 'No weather radar in this aircraft — the minimap can show the rain (Settings → Flying).';
  }
  g.fillStyle = '#05090f';
  g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H - 14;
  const R = H - 26;
  const a0 = -Math.PI / 2 - (ARC_DEG / 2) * (Math.PI / 180);
  const a1 = -Math.PI / 2 + (ARC_DEG / 2) * (Math.PI / 180);
  if (fitted && RADAR.lastLevels) {
    const L = RADAR.lastLevels;
    const da = (a1 - a0) / NA;
    // One path per colour; along each bearing, a run of bins of one level is one segment.
    for (let lv = 1; lv <= 3; lv++) {
      g.beginPath();
      let any = false;
      for (let j = 0; j < NA; j++) {
        const b0 = a0 + j * da;
        const b1 = b0 + da + 0.004;
        let i = 0;
        while (i < NR) {
          if (L[i * NA + j] !== lv) { i++; continue; }
          let k = i + 1;
          while (k < NR && L[k * NA + j] === lv) k++;
          const r0 = (i / NR) * R;
          const r1 = (k / NR) * R;
          g.moveTo(cx + Math.cos(b0) * r1, cy + Math.sin(b0) * r1);
          g.arc(cx, cy, r1, b0, b1);
          g.arc(cx, cy, r0, b1, b0, true);
          g.closePath();
          any = true;
          i = k;
        }
      }
      if (any) {
        g.fillStyle = COLOURS[lv];
        g.fill();
      }
    }
  }
  g.drawImage(background(W, H, cx, cy, R, a0, a1), 0, 0);
}

/* ------------------------------------------------------------- the minimap */

let mapHooked = null;
const MAPN = 48;
const MAP_ROWS_PER_FRAME = 6; // the whole picture in eight frames, then held for the rest of the half second
export function setMapOverlay(sim, on) {
  RADAR.mapOn = !!on;
  const mm = sim && sim.minimap;
  if (!mm || typeof document === 'undefined') return false;
  if (on && mapHooked !== mm) {
    const base = mm.drawFlight;
    const off = document.createElement('canvas');
    off.width = off.height = MAPN;
    const og = off.getContext('2d');
    const img = og.createImageData(MAPN, MAPN);
    // `st` is the picture on show; `nx` the one being built, a few rows a frame.
    const st = { cx: 0, cz: 0, span: 0, ready: false };
    const nx = { cx: 0, cz: 0, span: 0, row: -1, t: 9, field: null };
    const RGB = [null, [47, 191, 74], [232, 210, 58], [226, 56, 44]];
    mm.drawFlight = function drawFlightWithRadar(g) {
      if (RADAR.mapOn && g && g.ctx && g.craft) {
        try {
          const size = g.cx * 2;
          const span = size / g.k;
          const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
          if (nx.row < 0 && (now - nx.t > 0.5 || Math.abs(span - st.span) > span * 0.05)) {
            nx.t = now;
            nx.cx = g.craft.x;
            nx.cz = g.craft.z;
            nx.span = span;
            nx.field = fieldOf(RADAR.sim || sim);
            nx.row = 0;
          }
          if (nx.row >= 0) {
            const d = img.data;
            const y1 = Math.min(MAPN, nx.row + MAP_ROWS_PER_FRAME);
            for (let y = nx.row; y < y1; y++) {
              const wz = nx.cz + ((y + 0.5) / MAPN - 0.5) * nx.span;
              for (let x = 0; x < MAPN; x++) {
                const wx = nx.cx + ((x + 0.5) / MAPN - 0.5) * nx.span;
                const lv = levelOf(intensityAt(wx, wz, nx.field));
                const p = (y * MAPN + x) * 4;
                if (!lv) { d[p + 3] = 0; continue; }
                d[p] = RGB[lv][0]; d[p + 1] = RGB[lv][1]; d[p + 2] = RGB[lv][2]; d[p + 3] = 120;
              }
            }
            nx.row = y1 >= MAPN ? -1 : y1;
            if (nx.row < 0) {
              og.putImageData(img, 0, 0);
              st.cx = nx.cx;
              st.cz = nx.cz;
              st.span = nx.span;
              st.ready = true;
              RADAR.mapDraws++;
            }
          }
          if (st.ready) {
            // Where that picture is now, as the aeroplane has moved on since.
            const ctx = g.ctx;
            const s = st.span * g.k;
            ctx.drawImage(off, g.cx + (st.cx - g.craft.x) * g.k - s / 2, g.cy + (st.cz - g.craft.z) * g.k - s / 2, s, s);
          }
        } catch (e) {
          RADAR.mapOn = false;
          console.warn('[wx radar] the minimap picture failed and is off', e);
        }
      }
      return base.call(this, g);
    };
    mapHooked = mm;
  }
  return RADAR.mapOn;
}

export const RADAR_CSS = `
.wxr { position: fixed; right: 220px; bottom: 108px; z-index: 31; width: 230px; padding: 6px 7px 7px; border-radius: 12px; background: rgba(6, 11, 18, .9);
  border: 1.5px solid rgba(120, 170, 230, .45); box-shadow: 0 8px 26px rgba(0,0,0,.45); display: none; color: #cfe6ff; font: 600 11px "Jost", Arial, sans-serif; }
.wxr.is-on { display: block; }
.wxr-top { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; letter-spacing: .1em; }
.wxr-top b { font-weight: 720; color: #9fd0ff; }
.wxr-top span { flex: 1; color: #e8f3ff; }
.wxr-top button { min-height: 32px; min-width: 32px; padding: 3px 8px; border-radius: 8px; border: 1px solid rgba(140, 190, 240, .5); background: rgba(20, 36, 58, .9);
  color: #dff0ff; font: 700 11px "Jost", Arial, sans-serif; letter-spacing: .08em; cursor: pointer; }
.wxr canvas { display: block; width: 100%; height: auto; border-radius: 8px; }
.wxr-note { margin: 5px 2px 0; font-weight: 500; font-size: 11px; line-height: 1.3; color: #ffd9a8; }
html.is-touch-device .wxr-top button { min-height: 40px; min-width: 40px; }
@media (max-width: 700px) { .wxr { width: 180px; bottom: 96px; } }
`;
