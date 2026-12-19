/**
 * The COLD AND DARK checklist card: fetched the first time a cold-and-dark
 * start happens (never at first load). The flows and every rule are
 * ./cold-dark.js; features/aircraft-power.js drives this and answers its
 * buttons (doStep, quick).
 *
 *   one row per item; the item to do now is a big button (a finger on an
 *   iPad, a click, or I on the keyboard / the START pad); an item that is
 *   only waiting (an APU or an engine spooling, the rotor winding up) shows
 *   how far it has got, steadily; done items carry a tick.
 *   QUICK START (F3) at the foot does the whole flow in about five seconds.
 *   A steady line says why the power lever does nothing while no engine runs.
 *
 * Nothing here blinks: the ticks just appear, the card and the HUD fade in
 * and out (Reduce flashing; WCAG 2.3.1). It makes no sound.
 */

import { extLayer } from '../../game/extensions.js';

const CSS = `
.cd-card { position: absolute; left: 50%; top: 168px; transform: translateX(-50%); width: min(360px, calc(100% - 24px));
  max-height: calc(100% - 330px); min-height: 0; overflow-y: auto; overscroll-behavior: contain; z-index: 40; pointer-events: auto;
  background: rgba(10, 16, 26, 0.97); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 12px; padding: 10px 12px 12px;
  color: #e8eef7; font: 500 12.5px/1.3 var(--font, system-ui, sans-serif); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
  opacity: 1; transition: opacity 0.6s ease; }
.cd-card.is-out { opacity: 0; pointer-events: none; }
.cd-card[hidden] { display: none; }
.cd-head { display: flex; align-items: baseline; gap: 8px; margin: 0 0 6px; }
.cd-tag { font-weight: 700; font-size: 11px; letter-spacing: 0.1em; color: #9fd0ff; }
.cd-type { font-weight: 600; font-size: 12px; color: #c9d6e6; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cd-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.cd-row { display: flex; align-items: center; gap: 8px; min-height: 24px; padding: 2px 6px; border-radius: 7px; color: #8fa1b8; }
.cd-row .cd-tick { width: 16px; flex: none; text-align: center; font-weight: 700; }
.cd-row.is-done { color: #b8c7d9; }
.cd-row.is-done .cd-tick { color: #7fd99a; }
.cd-row .cd-lab { flex: 1; min-width: 0; letter-spacing: 0.02em; }
.cd-row small { display: block; font-size: 11px; color: #8fa1b8; font-weight: 450; letter-spacing: 0; }
.cd-do { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 10px;
  border-radius: 9px; cursor: pointer; background: #1f6fd1; color: #fff; font-weight: 650; letter-spacing: 0.03em; touch-action: manipulation; }
.cd-do:focus-visible { outline: 2px solid #9fd0ff; outline-offset: 2px; }
.cd-do small { color: rgba(255, 255, 255, 0.82); }
.cd-do .cd-key { flex: none; font: 600 11px/1 var(--font, system-ui, sans-serif); padding: 4px 6px; border-radius: 5px; background: rgba(255, 255, 255, 0.18); }
.cd-row.is-now { padding: 0; }
.cd-row.is-busy { min-height: 52px; background: rgba(255, 255, 255, 0.06); color: #e8eef7; font-weight: 600; flex-wrap: wrap; }
.cd-bar { flex-basis: 100%; height: 5px; border-radius: 3px; background: rgba(255, 255, 255, 0.12); overflow: hidden; margin: 2px 0 2px 24px; }
.cd-bar i { display: block; height: 100%; width: 0; background: #9fd0ff; transition: width 0.25s linear; }
.cd-pct { font-variant-numeric: tabular-nums; color: #9fd0ff; font-weight: 600; }
.cd-why { margin: 8px 0 0; padding: 7px 9px; border-radius: 8px; background: rgba(255, 190, 80, 0.12); border: 1px solid rgba(255, 190, 80, 0.45); color: #ffd58a; font-weight: 600; }
.cd-why[hidden] { display: none; }
.cd-ready { margin: 8px 0 0; color: #7fd99a; font-weight: 650; }
.cd-ready[hidden] { display: none; }
.cd-foot { display: flex; gap: 8px; margin-top: 10px; }
.cd-quick { all: unset; box-sizing: border-box; flex: 1; text-align: center; min-height: 46px; padding: 8px 10px; border-radius: 9px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.22); background: rgba(255, 255, 255, 0.07); color: #e8eef7; font-weight: 650; letter-spacing: 0.04em; touch-action: manipulation; }
.cd-quick small { display: block; font-weight: 450; font-size: 11px; color: #9fb0c6; letter-spacing: 0; }
.cd-quick.is-on { border-color: rgba(159, 208, 255, 0.7); color: #9fd0ff; }
.cd-quick:focus-visible { outline: 2px solid #9fd0ff; outline-offset: 2px; }
/* Wide screens: top left, over the instruments' column (all zeros on a stand, and back when the card goes), clear of the
   windscreen's middle, the objective and the stand's prompts. */
@media (min-width: 900px) { .cd-card { left: 12px; top: 16px; transform: none; width: 300px; max-height: calc(100% - 300px); } }
@media (max-width: 560px) { .cd-card { top: 150px; max-height: calc(100% - 300px); } }
/* The HUD's instruments while the aeroplane has no power: faded right down, and back up gently when it comes. */
.hud.is-cd .hud-left, .hud.is-cd .hud-bottom-content { transition: opacity 1.2s ease; }
.hud.is-cd.is-cold-dark .hud-left, .hud.is-cd.is-cold-dark .hud-bottom-content { opacity: 0.1; }
`;

const C = { root: null, list: null, why: null, ready: null, quick: null, type: null, key: '', on: false, bars: [] };

function addCss() {
  if (document.getElementById('cd-css')) return;
  const s = document.createElement('style');
  s.id = 'cd-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** Built once. `act(name)` answers the buttons: 'step' or 'quick'. */
export function build(act) {
  if (C.root) return C.root;
  addCss();
  const root = document.createElement('div');
  root.className = 'cd-card is-out';
  root.hidden = true;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Start-up checklist');
  root.innerHTML = `
    <div class="cd-head"><span class="cd-tag">COLD AND DARK</span><span class="cd-type"></span></div>
    <ol class="cd-list"></ol>
    <p class="cd-why" hidden></p>
    <p class="cd-ready" hidden>Ready to taxi.</p>
    <div class="cd-foot"><button type="button" class="cd-quick" data-cd="quick" data-act="coldQuickStart">QUICK START<small>does it all in about 5 s</small></button></div>`;
  root.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-cd]') : null;
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    e.stopPropagation();
    b.blur();
    act(b.dataset.cd);
  });
  // Touches on the card are the card's: never a stick on the sky behind it.
  for (const ev of ['pointerdown', 'mousedown', 'wheel', 'touchstart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  extLayer().appendChild(root);
  C.root = root;
  C.list = root.querySelector('.cd-list');
  C.why = root.querySelector('.cd-why');
  C.ready = root.querySelector('.cd-ready');
  C.quick = root.querySelector('.cd-quick');
  C.type = root.querySelector('.cd-type');
  return root;
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Paint the card. `v`: { show, name, rows (cold-dark.js cardState), cur, done, why, quick, keyStep, keyQuick, touch }.
 * The rows are rebuilt only when a row's state changes; a busy row's bar and figure are just updated.
 */
export function paint(v) {
  if (!C.root) return;
  const show = !!v.show;
  if (show && (C.root.hidden || C.root.classList.contains('is-out'))) {
    C.root.hidden = false;
    // Laid out at opacity 0 first (the reflow), then the fade in.
    void C.root.offsetWidth;
    C.root.classList.remove('is-out');
  }
  C.on = show;
  if (!show) {
    if (!C.root.classList.contains('is-out')) C.root.classList.add('is-out');
    return;
  }
  if (C.type.textContent !== (v.name || '')) C.type.textContent = v.name || '';
  const key = `${v.rows.map((r) => r.state[0]).join('')}|${v.keyStep}|${v.touch ? 1 : 0}`;
  if (key !== C.key) {
    C.key = key;
    C.list.innerHTML = v.rows.map((r) => {
      if (r.state === 'now') {
        const k = v.touch ? '' : `<span class="cd-key">${esc(v.keyStep)}</span>`;
        return `<li class="cd-row is-now"><button type="button" class="cd-do" data-cd="step" data-step="${r.id}"><span class="cd-lab">${esc(r.label)}<small>${esc(r.sub)}</small></span>${k}</button></li>`;
      }
      if (r.state === 'busy') {
        return `<li class="cd-row is-busy" data-step="${r.id}"><span class="cd-tick">·</span><span class="cd-lab">${esc(r.label)}<small>${esc(r.sub)}</small></span><span class="cd-pct">0%</span><span class="cd-bar"><i></i></span></li>`;
      }
      return `<li class="cd-row is-${r.state}" data-step="${r.id}"><span class="cd-tick">${r.state === 'done' ? '✓' : ''}</span><span class="cd-lab">${esc(r.label)}</span></li>`;
    }).join('');
  }
  const busy = v.rows.find((r) => r.state === 'busy');
  if (busy) {
    const li = C.list.querySelector('.cd-row.is-busy');
    if (li) {
      const pct = `${Math.round(busy.progress * 100)}%`;
      const t = li.querySelector('.cd-pct');
      if (t.textContent !== pct) t.textContent = pct;
      const bar = li.querySelector('.cd-bar i');
      if (bar.style.width !== pct) bar.style.width = pct;
    }
  }
  const why = v.why || '';
  if (C.why.textContent !== why) C.why.textContent = why;
  if (C.why.hidden === !!why) C.why.hidden = !why;
  if (v.ready && C.ready.textContent !== v.ready) C.ready.textContent = v.ready;
  if (C.ready.hidden === !!v.done) C.ready.hidden = !v.done;
  const q = v.done ? 'DONE' : v.quick ? 'QUICK START…' : 'QUICK START';
  const qs = v.done ? 'everything is running' : v.quick ? 'working through the list' : `does it all in about 5 s${v.touch ? '' : ` · ${v.keyQuick}`}`;
  const qh = `${q}<small>${esc(qs)}</small>`;
  if (C.quick.innerHTML !== qh) C.quick.innerHTML = qh;
  C.quick.classList.toggle('is-on', !!v.quick);
}

export function hide() {
  if (C.root) paint({ show: false });
}

export function isShown() {
  return !!(C.root && C.on && !C.root.hidden);
}

/** For the tests. */
export const __card = C;
