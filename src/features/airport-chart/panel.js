/**
 * The airport chart's panel (the owner, 2026-11-27: "add airport charts you
 * can inspect"). Fetched the first time a chart is opened — the door is
 * features/airport-chart.js, and nothing here is in the first load.
 *
 *   A SHEET   a paper chart over the flight: the field's code and name, its
 *             elevation, the frequencies, the diagram (draw.js: north up, to
 *             scale, a scale bar and a north arrow), the runway table and a
 *             legend. Drawn from the model (model.js) that sources.js reads
 *             out of the data the world is built from.
 *   LIVE      like the live map it never pauses and never resumes anything:
 *             the flight goes on behind it and "YOU" moves on the sheet. The
 *             red warnings that close the map (livemap.js URGENT) close the
 *             chart too, and say why.
 *   THE KEYS  are the chart's while it is open: none reaches the aeroplane
 *             (the door answers every key first). Esc — the Pause key,
 *             whatever it is bound to — closes it; Tab walks its buttons and
 *             Enter or Space presses one. There are no other keys, so there
 *             is nothing here a touchscreen cannot do.
 *   POINTER   drag pans, the wheel and a pinch zoom round the cursor or the
 *             fingers, a double tap zooms in; + − FIT and FIND ME are 44 px
 *             buttons, and so is the ✕.
 * No animation, nothing blinks.
 */

import { icon } from '../../ui/icons.js';
import { isKey } from '../../flight/input.js';
import { URGENT, placesOf } from '../livemap/livemap.js';
import { chartFor, fieldAt } from './sources.js';
import { drawChart, PAPER, INK } from './draw.js';
import { fitView, zoomLimits, zoomAbout, clampView, onSheet, sizeWords, sizeWordsFt, hdgWords, surfaceWords } from './model.js';

const WARN_WORDS = { pullup: 'PULL UP', windshear: 'WINDSHEAR', terrain: 'TERRAIN', tcasRA: 'TRAFFIC — CLIMB', stall: 'STALL', gear: 'GEAR NOT DOWN', engineFire: 'ENGINE FIRE', engineFail: 'ENGINE FAIL', overspeed: 'OVERSPEED' };

const S = {
  sim: null, ui: null, open: false, token: 0, model: null, fieldId: null,
  view: null, fitS: 1, atFit: true, W: 0, H: 0, dpr: 1,
  pointers: new Map(), drag: null, pinch: null, lastTap: 0,
  dirty: false, acc: 0, me: null, lastDraw: null, closedBy: null, hadMapOpen: false, ro: null, onKey: null, fonts: null,
};

const CSS = `
.ac { position: fixed; inset: 0; z-index: 90; pointer-events: auto; background: rgba(10, 11, 13, 0.5);
  padding: max(12px, 2.2vh) max(12px, 2.2vw); display: flex; justify-content: center; color: ${INK}; font: 500 13px var(--font); }
.ac[hidden] { display: none; }
.ac-sheet { width: min(1500px, 100%); height: 100%; display: flex; flex-direction: column; min-height: 0; background: ${PAPER};
  border-radius: var(--r-0, 6px); box-shadow: 0 18px 60px rgba(0,0,0,0.5); overflow: hidden; border: 1px solid #0d141c; }
.ac-head { display: flex; align-items: stretch; gap: 0; border-bottom: 2px solid ${INK}; flex: none; }
.ac-code { flex: none; display: flex; align-items: center; padding: 0 16px; background: ${INK}; color: ${PAPER};
  font: 700 30px/1 var(--mono); letter-spacing: 0.04em; }
.ac-ttl { flex: 1; min-width: 0; padding: 8px 14px 7px; display: flex; flex-direction: column; justify-content: center; }
.ac-ttl h2 { margin: 0; font: 700 20px/1.1 var(--font); letter-spacing: 0.01em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ac-ttl p { margin: 2px 0 0; font-size: 12.5px; color: #3c4854; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ac-kind { flex: none; padding: 8px 14px 7px; border-left: 1px solid ${INK}; display: flex; flex-direction: column; justify-content: center; text-align: right; }
.ac-kind span { font: 700 12px var(--font); letter-spacing: 0.14em; }
.ac-kind b { font: 700 20px/1.1 var(--mono); letter-spacing: 0.02em; white-space: nowrap; }
.ac-kind b small { font: 600 12px var(--font); letter-spacing: 0.08em; }
.ac-btn { flex: none; min-width: 44px; min-height: 44px; border: 1px solid ${INK}; border-radius: var(--r-0, 6px); background: ${PAPER}; color: ${INK};
  font: 700 18px/1 var(--font); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0 10px; gap: 6px;
  transition: none; animation: none; transform: none; }
.ac-btn:hover { background: #e6e2d4; }
.ac-btn:active { background: #d9d5c6; }
.ac-btn:focus-visible { outline: 3px solid #0b63c5; outline-offset: 2px; }
.ac-btn[disabled] { opacity: 0.4; cursor: default; }
.ac-x { border: 0; border-left: 1px solid ${INK}; border-radius: 0; min-width: 56px; }
.ac-freqs { display: flex; flex-wrap: wrap; border-bottom: 1px solid ${INK}; flex: none; }
.ac-freqs div { flex: 1 1 96px; padding: 5px 12px 4px; border-right: 1px solid rgba(23,32,43,0.35); display: flex; flex-direction: column; min-width: 0; }
.ac-freqs div:last-child { border-right: 0; }
.ac-freqs span { font: 700 12px var(--font); letter-spacing: 0.12em; color: #3c4854; }
.ac-freqs b { font: 700 20px/1.1 var(--mono); font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
.ac-map { position: relative; flex: 1; min-height: 120px; }
.ac-cv { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
.ac-cv.is-grab { cursor: grabbing; }
.ac-zoom { position: absolute; right: 12px; bottom: 12px; display: flex; flex-direction: column; gap: 8px; }
.ac-zoom .ac-btn { box-shadow: 0 1px 0 rgba(23,32,43,0.25); }
.ac-zoom .ac-btn span { font: 700 12px var(--font); letter-spacing: 0.08em; }
.ac-load { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 8px 14px; border: 1px solid ${INK}; background: ${PAPER}; font-weight: 600; }
.ac-load[hidden] { display: none; }
.ac-foot { flex: none; border-top: 2px solid ${INK}; display: flex; flex-wrap: wrap; align-items: stretch; }
.ac-rw { flex: 1 1 360px; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; align-self: flex-start; }
.ac-rw th { text-align: left; font: 700 12px var(--font); letter-spacing: 0.1em; color: #3c4854; padding: 5px 12px 2px; white-space: nowrap; }
.ac-rw td { padding: 2px 12px 4px; white-space: nowrap; border-top: 1px solid rgba(23,32,43,0.22); }
.ac-rw td:first-child { font: 700 16px/1.1 var(--mono); }
.ac-legend { flex: 1 1 300px; margin: 0; padding: 6px 12px; list-style: none; display: flex; flex-wrap: wrap; gap: 3px 14px; align-content: center;
  border-left: 1px solid rgba(23,32,43,0.35); font-size: 12px; color: #26313c; }
.ac-legend li { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.ac-legend i { flex: none; display: inline-block; width: 13px; height: 13px; box-sizing: border-box; border: 1.5px solid ${INK}; }
.ac-legend .k-gate { border-radius: 50%; background: ${INK}; }
.ac-legend .k-stand { border-radius: 50%; background: ${PAPER}; }
.ac-legend .k-hold { border: 0; height: 3px; width: 16px; background: #a35400; }
.ac-legend .k-pad { border-radius: 50%; font: 700 9px/10px var(--font); text-align: center; font-style: normal; }
.ac-legend .k-twr { background: ${INK}; outline: 1.5px solid ${INK}; outline-offset: 2px; border-radius: 1px; width: 8px; height: 8px; margin: 0 3px; }
.ac-legend .k-sock { border: 0; width: 15px; height: 9px; background: #c4601c; clip-path: polygon(0 0, 100% 25%, 100% 75%, 0 100%); }
.ac-legend .k-you { border: 0; width: 12px; height: 14px; background: #a8128f; clip-path: polygon(50% 0, 100% 100%, 50% 78%, 0 100%); }
.ac-note { flex: 1 1 100%; margin: 0; padding: 3px 12px 4px; border-top: 1px solid rgba(23,32,43,0.22); font-size: 12px; color: #3c4854; }
@media (max-width: 760px) {
  .ac { padding: 6px; }
  .ac-code { font-size: 22px; padding: 0 10px; }
  .ac-ttl h2 { font-size: 16px; }
  .ac-kind span { display: none; }
  .ac-freqs div { flex-basis: 76px; padding: 4px 8px 3px; }
  .ac-freqs b { font-size: 17px; }
  .ac-legend { display: none; }
}
@media (max-height: 560px) {
  .ac { padding: 6px; }
  .ac-ttl { padding: 4px 12px; }
  .ac-ttl p, .ac-legend, .ac-note { display: none; }
  .ac-freqs div { flex-direction: row; align-items: baseline; gap: 6px; padding: 3px 10px; }
  .ac-freqs b { font-size: 16px; }
  .ac-rw th { display: none; }
  .ac-zoom { flex-direction: row; }
}
`;

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function build(sim) {
  if (S.ui) return S.ui;
  if (!document.getElementById('ac-style')) {
    const st = document.createElement('style');
    st.id = 'ac-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const root = document.createElement('div');
  root.className = 'ac';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Airport chart');
  root.innerHTML = `
    <div class="ac-sheet">
      <header class="ac-head">
        <div class="ac-code" data-ac-code></div>
        <div class="ac-ttl"><h2 data-ac-name></h2><p data-ac-sub></p></div>
        <div class="ac-kind"><span>AERODROME CHART</span><b data-ac-elev></b></div>
        <button type="button" class="ac-btn ac-x" data-ac="close" aria-label="Close the chart">${icon('close', 20)}</button>
      </header>
      <div class="ac-freqs" data-ac-freqs aria-label="Frequencies, megahertz"></div>
      <div class="ac-map" data-ac-map>
        <canvas class="ac-cv" data-ac-cv role="img" aria-label="Airport diagram: drag to move it, pinch or scroll to zoom"></canvas>
        <div class="ac-load" data-ac-load hidden>Drawing the chart…</div>
        <div class="ac-zoom">
          <button type="button" class="ac-btn" data-ac="in" aria-label="Zoom in">+</button>
          <button type="button" class="ac-btn" data-ac="out" aria-label="Zoom out">−</button>
          <button type="button" class="ac-btn" data-ac="fit" aria-label="Show the whole airport"><span>FIT</span></button>
          <button type="button" class="ac-btn" data-ac="me" aria-label="Find my aircraft on the chart">${icon('target', 18)}</button>
        </div>
      </div>
      <footer class="ac-foot">
        <table class="ac-rw" data-ac-rw></table>
        <ul class="ac-legend" aria-label="Legend">
          <li><i class="k-gate"></i>Gate (jet bridge)</li>
          <li><i class="k-stand"></i>Remote stand</li>
          <li><i class="k-hold"></i>Holding point</li>
          <li><i class="k-twr"></i>Control tower</li>
          <li><i class="k-pad">H</i>Helipad</li>
          <li><i class="k-sock"></i>Windsock</li>
          <li><i class="k-you"></i>Your aircraft</li>
        </ul>
        <p class="ac-note" data-ac-note></p>
      </footer>
    </div>`;
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const ui = {
    root, cv: q('[data-ac-cv]'), map: q('[data-ac-map]'), load: q('[data-ac-load]'), code: q('[data-ac-code]'), name: q('[data-ac-name]'), sub: q('[data-ac-sub]'),
    elev: q('[data-ac-elev]'), freqs: q('[data-ac-freqs]'), rw: q('[data-ac-rw]'), note: q('[data-ac-note]'), zoom: q('.ac-zoom'),
    btn: (k) => q(`[data-ac="${k}"]`),
  };
  S.ui = ui;
  root.addEventListener('click', (e) => onClick(e));
  // A click on the dimmed margin (not the sheet) closes it, as a tap outside a card does.
  root.addEventListener('pointerdown', (e) => {
    if (e.target === root) close(S.sim);
  });
  wirePointer(ui.cv);
  if (typeof ResizeObserver === 'function') {
    S.ro = new ResizeObserver(() => {
      if (S.open) resized();
    });
    S.ro.observe(ui.map);
  }
  // The Pause key while the game is not flying (paused behind the sheet): the door's key() is not asked then.
  S.onKey = (e) => {
    if (!S.open || !S.sim || S.sim.state === 'flying') return;
    if (!isKey(S.sim, 'pause', e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close(S.sim);
  };
  window.addEventListener('keydown', S.onKey, true);
  const cs = getComputedStyle(document.documentElement);
  S.fonts = { sans: cs.getPropertyValue('--font').trim() || 'Arial, sans-serif', mono: cs.getPropertyValue('--mono').trim() || '"Arial Narrow", Arial, sans-serif' };
  return ui;
}

/** Take the panel out of the page (back at the menu: nothing is left behind). */
export function dispose() {
  close(S.sim);
  const ui = S.ui;
  if (!ui) return;
  if (S.ro) S.ro.disconnect();
  S.ro = null;
  if (S.onKey) window.removeEventListener('keydown', S.onKey, true);
  S.onKey = null;
  ui.root.remove();
  S.ui = null;
  S.model = null;
  S.view = null;
  S.lastDraw = null;
}

/* ------------------------------------------------------------------ */
/* The sheet's words                                                   */
/* ------------------------------------------------------------------ */

function fill(m) {
  const ui = S.ui;
  ui.code.textContent = m.code || '';
  ui.code.hidden = !m.code;
  ui.name.textContent = m.name;
  ui.sub.textContent = [m.place && m.place !== m.name ? m.place : '', m.kindWord, m.mapTitle && m.mapTitle !== m.place ? m.mapTitle : ''].filter(Boolean).join(' · ');
  ui.elev.innerHTML = `<small>ELEV</small> ${esc(m.elevFt.toLocaleString('en-GB'))} <small>FT</small>`;
  ui.freqs.innerHTML = m.freqs.map((f) => `<div data-ac-freq="${esc(f.id)}"><span>${esc(f.label)}</span><b>${esc(f.mhz)}</b></div>`).join('');
  ui.rw.innerHTML = `<tr><th>RUNWAY</th><th>LENGTH × WIDTH</th><th>HEADINGS</th><th>SURFACE</th></tr>${m.runways.map((r) => `<tr data-ac-rwy="${esc(r.name)}"><td>${esc(r.name)}</td><td>${esc(sizeWords(r))} <span style="opacity:.7">(${esc(sizeWordsFt(r))})</span></td><td>${esc(hdgWords(r.ends[0].hdg))} / ${esc(hdgWords(r.ends[1].hdg))}</td><td>${esc(surfaceWords(r.surface))}</td></tr>`).join('')}`;
  const gates = m.stands.filter((s) => s.gate).length;
  const bits = [];
  if (m.stands.length) bits.push(`${m.stands.length} stand${m.stands.length === 1 ? '' : 's'}${gates ? `, ${gates} with a jet bridge` : ''}`);
  if (m.helipads.length) bits.push(`${m.helipads.length} helipad${m.helipads.length === 1 ? '' : 's'}`);
  bits.push('Drawn from the airfield as it is built in the game. Not for real-world navigation.');
  ui.note.textContent = bits.join(' · ');
  ui.root.setAttribute('aria-label', `Airport chart: ${m.name}${m.code ? `, ${m.code}` : ''}`);
}

/* ------------------------------------------------------------------ */
/* The view                                                            */
/* ------------------------------------------------------------------ */

function measure() {
  const cv = S.ui.cv;
  const r = cv.getBoundingClientRect();
  S.W = Math.max(60, r.width);
  S.H = Math.max(60, r.height);
  const low = S.sim && S.sim.settings && S.sim.settings.quality === 'low';
  S.dpr = Math.min(low ? 1.5 : 2.5, window.devicePixelRatio || 1);
  const pw = Math.round(S.W * S.dpr);
  const ph = Math.round(S.H * S.dpr);
  if (cv.width !== pw) cv.width = pw;
  if (cv.height !== ph) cv.height = ph;
}

/** Room round the diagram for the runway idents, the scale bar and the buttons. */
function fitPad() {
  const small = S.W < 620;
  return { l: small ? 44 : 64, r: small ? 64 : 84, t: 44, b: 56 };
}

function fit() {
  if (!S.model) return;
  S.view = fitView(S.model, S.W, S.H, fitPad());
  S.fitS = S.view.s;
  S.atFit = true;
  S.dirty = true;
}

function resized() {
  if (!S.ui || !S.model) return;
  const was = S.fitS;
  measure();
  const f = fitView(S.model, S.W, S.H, fitPad());
  S.fitS = f.s;
  if (S.atFit || !S.view) S.view = f;
  else S.view = clampView({ ...S.view, s: (S.view.s * f.s) / (was || f.s) }, S.model, zoomLimits(S.fitS));
  draw();
}

/** The canvas may have changed size since it was last measured (a rotated tablet, a font arriving): measure before a finger moves it. */
function checkSize() {
  const r = S.ui.cv.getBoundingClientRect();
  if (Math.abs(r.width - S.W) > 0.5 || Math.abs(r.height - S.H) > 0.5) resized();
}

function setView(v, user = true) {
  if (!S.model) return;
  S.view = clampView(v, S.model, zoomLimits(S.fitS));
  if (user) S.atFit = false;
  S.dirty = true;
  // A finger is on the sheet: draw now, not at the next game frame (the game may be paused behind it).
  draw();
}

function zoomBy(k, sx = S.W / 2, sy = S.H / 2) {
  if (!S.view) return;
  setView(zoomAbout(S.view, k, sx, sy, S.W, S.H, zoomLimits(S.fitS)));
}

function reserved() {
  const ui = S.ui;
  const base = ui.cv.getBoundingClientRect();
  const r = ui.zoom.getBoundingClientRect();
  return r.width ? [[r.left - base.left - 6, r.top - base.top - 6, r.right - base.left + 6, r.bottom - base.top + 6]] : [];
}

function meOf(sim) {
  const drive = sim.mode === 'drive' && sim.vehicle;
  const b = drive ? sim.vehicle : sim.aircraft;
  if (!b || !b.pos) return null;
  let hdg = Number.isFinite(b.heading) ? b.heading : 0;
  if (!drive && typeof b.readouts === 'function') {
    try {
      hdg = b.readouts().heading;
    } catch (e) {
      /* a body with no readouts yet */
    }
  }
  return { x: b.pos.x, z: b.pos.z, hdg };
}

function draw() {
  const ui = S.ui;
  if (!ui || !S.model || !S.view || !S.open) return;
  const g = ui.cv.getContext('2d');
  if (!g) return;
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  const me = S.sim ? meOf(S.sim) : null;
  const here = me && onSheet(S.model, me.x, me.z) ? me : null;
  S.me = here;
  S.lastDraw = drawChart(g, S.model, S.view, { W: S.W, H: S.H, me: here, reserved: reserved(), fonts: S.fonts, pad: { l: 14, r: 14, t: 12, b: 14 } });
  S.dirty = false;
  const b = ui.btn('me');
  if (b.disabled !== !here) b.disabled = !here;
}

/* ------------------------------------------------------------------ */
/* Pointer, wheel, pinch                                               */
/* ------------------------------------------------------------------ */

function wirePointer(cv) {
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  cv.addEventListener('pointerdown', (e) => {
    checkSize();
    const p = pos(e);
    S.pointers.set(e.pointerId, p);
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (err) {
      /* a synthetic event has no capture: fine */
    }
    if (S.pointers.size === 1) S.drag = { x: p.x, y: p.y, moved: 0 };
    else if (S.pointers.size === 2) {
      const [a, b] = [...S.pointers.values()];
      S.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      S.drag = null;
    }
    cv.classList.add('is-grab');
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!S.pointers.has(e.pointerId) || !S.view) return;
    const p = pos(e);
    S.pointers.set(e.pointerId, p);
    if (S.pinch && S.pointers.size >= 2) {
      const [a, b] = [...S.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let v = S.view;
      if (S.pinch.d > 10) v = zoomAbout(v, d / S.pinch.d, mx, my, S.W, S.H, zoomLimits(S.fitS));
      // ...and the sheet follows the middle of the two fingers.
      v = { ...v, cx: v.cx - (mx - S.pinch.x) / v.s, cz: v.cz - (my - S.pinch.y) / v.s };
      S.pinch = { d, x: mx, y: my };
      setView(v);
      return;
    }
    const dr = S.drag;
    if (!dr) return;
    const dx = p.x - dr.x;
    const dy = p.y - dr.y;
    dr.moved += Math.abs(dx) + Math.abs(dy);
    dr.x = p.x;
    dr.y = p.y;
    if (dr.moved > 4) setView({ ...S.view, cx: S.view.cx - dx / S.view.s, cz: S.view.cz - dy / S.view.s });
  });
  const up = (e) => {
    const had = S.pointers.has(e.pointerId);
    S.pointers.delete(e.pointerId);
    if (S.pointers.size < 2) S.pinch = null;
    if (!S.pointers.size) cv.classList.remove('is-grab');
    const dr = S.drag;
    // A double tap zooms in on the spot (a mouse's double click is the same two taps).
    if (had && dr && dr.moved <= 6 && e.type === 'pointerup') {
      const now = performance.now();
      const p = pos(e);
      if (now - S.lastTap < 320) {
        zoomBy(2, p.x, p.y);
        S.lastTap = 0;
      } else S.lastTap = now;
    }
    if (!S.pointers.size) S.drag = null;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    checkSize();
    const p = pos(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    // A trackpad pinch arrives as ctrl+wheel with small deltas: the same, a little keener.
    zoomBy(Math.exp(-(e.deltaY * unit) * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
  }, { passive: false });
}

function onClick(e) {
  const b = e.target.closest('[data-ac]');
  if (!b || b.disabled) return;
  checkSize();
  const k = b.dataset.ac;
  if (k === 'close') close(S.sim);
  else if (k === 'in') zoomBy(1.6);
  else if (k === 'out') zoomBy(1 / 1.6);
  else if (k === 'fit') {
    fit();
    draw();
  } else if (k === 'me' && S.me && S.view) {
    setView({ s: Math.max(S.view.s, Math.min(zoomLimits(S.fitS).max, 1.6)), cx: S.me.x, cz: S.me.z });
  }
}

/* ------------------------------------------------------------------ */
/* Open, close, each frame, the keys                                   */
/* ------------------------------------------------------------------ */

export function isOpen() {
  return S.open;
}

function urgent(sim) {
  const w = sim && sim.warnings;
  if (!w || typeof w.active !== 'function') return null;
  const on = w.active();
  for (const id of URGENT) if (on.includes(id)) return id;
  return null;
}

/**
 * Open the chart of field `id` (a live-map airport id; the field you are at
 * when it is null). Resolves true once it is on the screen. Never pauses,
 * never resumes: it opens over a flight that is running and leaves it so.
 */
export async function open(sim, id = null) {
  if (!sim || sim.state !== 'flying') return false;
  const warn = sim.mode !== 'drive' ? urgent(sim) : null;
  if (warn) {
    S.closedBy = warn;
    if (sim.hud) sim.hud.notify(`Chart closed — ${WARN_WORDS[warn] || 'warning'}`, 'warn', 2.6);
    return false;
  }
  S.sim = sim;
  const ui = build(sim);
  const P = placesOf(sim);
  let fieldId = id;
  if (fieldId == null || !P.airports.some((a) => a.id === fieldId)) {
    const me = meOf(sim);
    fieldId = me ? fieldAt(sim, me.x, me.z, P) : P.airports[0] && P.airports[0].id;
  }
  const token = ++S.token;
  if (!S.open) {
    S.open = true;
    S.hadMapOpen = !!(sim.input && sim.input.mapOpen);
    // The mouse is the chart's while it is open, as it is the live map's (input.js mapOpen).
    if (sim.input) {
      sim.input.mapOpen = true;
      if (sim.input.mouse) {
        sim.input.mouse.x = 0;
        sim.input.mouse.y = 0;
      }
    }
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    ui.root.hidden = false;
    document.documentElement.classList.add('ac-open');
  }
  S.closedBy = null;
  ui.load.hidden = false;
  let m = null;
  try {
    m = await chartFor(sim, fieldId, P);
  } catch (err) {
    console.error('[airport-chart] the chart could not be made', err);
  }
  if (token !== S.token || !S.open) return S.open;
  ui.load.hidden = true;
  if (!m) {
    close(sim);
    if (sim.hud) sim.hud.notify('No chart for this field', 'info', 2.6);
    return false;
  }
  S.model = m;
  S.fieldId = m.id;
  fill(m);
  measure();
  fit();
  draw();
  try {
    ui.btn('close').focus({ preventScroll: true });
  } catch (e) {
    /* focus is a nicety */
  }
  return true;
}

export function close(sim, why = null) {
  if (!S.open) return;
  S.open = false;
  S.token++;
  S.closedBy = why;
  const ui = S.ui;
  if (ui) {
    if (document.activeElement && ui.root.contains(document.activeElement)) document.activeElement.blur();
    ui.root.hidden = true;
  }
  document.documentElement.classList.remove('ac-open');
  // The mouse goes back to whoever had it: the live map if the chart was opened from it, else the aeroplane.
  const s = sim || S.sim;
  if (s && s.input) s.input.mapOpen = !!(s.liveMap && typeof s.liveMap.isOpen === 'function' && s.liveMap.isOpen());
  S.pointers.clear();
  S.drag = null;
  S.pinch = null;
}

/** Every game frame while it is open (the door's update). */
export function frame(sim, dt) {
  if (!S.open) return;
  const warn = sim.mode !== 'drive' ? urgent(sim) : null;
  if (warn) {
    close(sim, warn);
    if (sim.hud) sim.hud.notify(`Chart closed — ${WARN_WORDS[warn] || 'warning'}`, 'warn', 2.6);
    return;
  }
  S.acc += dt;
  if (S.dirty) draw();
  else if (S.acc >= 0.25 && S.model) {
    S.acc = 0;
    // "YOU" moves: redraw when the aircraft has moved a pixel or turned a few degrees, or come onto the sheet.
    const me = meOf(sim);
    const here = me && onSheet(S.model, me.x, me.z) ? me : null;
    const was = S.me;
    const moved = !!here !== !!was || (here && was && (Math.hypot(here.x - was.x, here.z - was.z) * S.view.s > 0.8 || Math.abs(here.hdg - was.hdg) > 2));
    if (moved) draw();
  }
}

/**
 * A key while the chart is open (the door's key(), asked before every other
 * feature and before the aeroplane). Every key press is the chart's: true is
 * returned for all of them, so none flies the aeroplane. Releases are let
 * through, so a key that was held when the chart opened is let go of.
 */
export function key(sim, code, down, e) {
  if (!S.open) return false;
  if (!down) return false;
  if (e && e.repeat) return true;
  if (isKey(sim, 'pause', code)) {
    close(sim);
    return true;
  }
  const ui = S.ui;
  const t = e && e.target;
  const inside = !!(ui && t && t.nodeType === 1 && ui.root.contains(t));
  // The door swallows the key, so the browser's own Tab and Enter never happen: do them here.
  // (By the key's meaning, e.key, not a bindable code: these are a dialog's own focus keys, nobody's game action.)
  const k = e ? e.key : '';
  if (k === 'Tab' && ui) {
    const list = [...ui.root.querySelectorAll('button:not([disabled])')];
    const i = list.indexOf(document.activeElement);
    const n = list.length;
    if (n) list[(i + (e && e.shiftKey ? -1 : 1) + n) % n].focus();
  } else if ((k === 'Enter' || k === ' ') && inside && t.tagName === 'BUTTON') t.click();
  return true;
}

/** For the tests and the door: what is on the sheet now. */
export function state() {
  return {
    open: S.open, fieldId: S.fieldId, model: S.model, view: S.view ? { ...S.view } : null, fitS: S.fitS, W: S.W, H: S.H,
    me: S.me, drawn: S.lastDraw, closedBy: S.closedBy, ui: S.ui,
  };
}

/** Put the view somewhere (the tests; "FIND ME" uses the same path). */
export function view(v) {
  if (v) setView({ ...S.view, ...v });
  return S.view ? { ...S.view } : null;
}
