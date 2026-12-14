/**
 * The passenger's two cards (features/passenger), in the HUD's own look — the
 * radio card's classes (.ps-card, .ps-head, .ps-grid, .ps-btn, .ps-note:
 * features/pilot-systems.js), so they are the v81.4 HUD's glass, font and
 * sizes. Mockup A of three (~/Desktop/passenger-team/mockups/): the one that
 * changes the least.
 *
 *   THE BOARDING PASS   a wider glass card in the middle of the screen:
 *                       BOARDING PASS · the airline and flight · FROM → TO
 *                       in big letters · GATE, SEAT, BOARDS, DEPARTS · a
 *                       tear-off stub with the seat and a QR-ish code drawn
 *                       from the pass. BOARD and CLOSE; at the gate after a
 *                       flight, the next flights instead (RETURN, NEXT,
 *                       CONNECTING, your connection) and the trips so far.
 *   THE CABIN CARD      down the HUD's right-hand column, where the co-pilot
 *                       card goes: PASSENGER · SEAT 14A, what the flight is
 *                       doing, the two signs, and a button for every key:
 *                       VIEW, STAND UP / SIT DOWN, ◀ LOOK ▶, ▲ ▼ (standing),
 *                       SKIP, and GET OUT at the gate (boarding, arrived: the
 *                       walker's own rule, as O). Drag on the picture to look round.
 *
 * No rating, no stars, no "happy": passenger mode is its own trip, not the
 * pilot's passengers card (features/passengers/ui.js), which it never shows.
 * Nothing blinks (Reduce flashing, WCAG 2.3.1): a lit sign is a steady tint.
 */

const CSS = `
.pax-pass { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 6; width: min(470px, calc(100vw - 32px));
  display: none; grid-template-columns: 1fr 112px; border-radius: 14px; background: rgba(12,20,34,.88); color: var(--text, #eaf1fb);
  border: 1px solid var(--panel-line, rgba(140,180,230,.18)); font: 600 12px/1.25 var(--font, system-ui, sans-serif);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); box-shadow: 0 18px 50px rgba(0,0,0,.45); overflow: hidden;
  pointer-events: auto; user-select: none; -webkit-user-select: none; max-height: calc(100% - 24px); overflow-y: auto; }
.pax-pass.is-shown { display: grid; }
.pax-pass .pp-main { padding: 10px 12px 12px; min-width: 0; }
.pax-pass .ps-head { margin-bottom: 8px; }
.pp-air { font-size: 15px; font-weight: 700; margin-bottom: 6px; }
.pp-air small { font-weight: 600; color: var(--text-dim, #9fb2cc); font-size: 11px; margin-left: 6px; }
.pp-route { display: flex; align-items: center; gap: 10px; margin: 2px 0 10px; }
.pp-route .c { display: block; font: 700 30px/1 var(--mono, 'Arial Narrow', sans-serif); letter-spacing: .02em; }
.pp-route .n { display: block; font-size: 10.5px; line-height: 1.2; color: var(--text-dim, #9fb2cc); max-width: 140px; }
.pp-route .to { text-align: right; }
.pp-route .ar { flex: 1; height: 1px; min-width: 24px; background: linear-gradient(90deg, transparent, rgba(124,199,255,.7), transparent); position: relative; }
.pp-route .ar::after { content: '\\2708'; position: absolute; left: 50%; top: -9px; transform: translateX(-50%); color: #bfe6ff; font-size: 13px; }
.pp-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pp-grid div { background: rgba(255,255,255,.05); border: 1px solid rgba(140,180,230,.18); border-radius: 9px; padding: 5px 7px; min-width: 0; }
.pp-grid i { display: block; font-style: normal; font-size: 9.5px; color: var(--text-dim, #9fb2cc); letter-spacing: .06em; }
.pp-grid b { font: 700 17px/1.1 var(--mono, 'Arial Narrow', sans-serif); white-space: nowrap; }
.pp-via { margin-top: 6px; font-size: 10.5px; color: #bfe6ff; }
.pp-stub { border-left: 1px dashed rgba(160,195,240,.35); padding: 10px; display: flex; flex-direction: column; align-items: center; gap: 6px; background: rgba(255,255,255,.03); }
.pp-stub small { color: var(--text-dim, #9fb2cc); font-size: 9.5px; letter-spacing: .06em; text-align: center; }
.pp-stub b { font: 700 22px/1 var(--mono, 'Arial Narrow', sans-serif); }
.pp-code { width: 84px; height: 84px; background: #eaf1fb; border-radius: 6px; }
.pax-pass .ps-grid { margin-top: 10px; }
.pp-opts { display: grid; gap: 5px; margin-top: 8px; }
.pp-opts .ps-btn { width: 100%; }
.pp-hist { margin-top: 8px; font-size: 10px; color: var(--text-dim, #9fb2cc); }
@media (max-width: 460px) { .pax-pass { grid-template-columns: 1fr; } .pp-stub { border-left: 0; border-top: 1px dashed rgba(160,195,240,.35); flex-direction: row; justify-content: center; } .pp-route .c { font-size: 24px; } }
@media (max-height: 520px) { .pp-code { width: 60px; height: 60px; } .pp-route .c { font-size: 22px; } }
/* Touch (an iPad): the top of the screen, above the HUD's own strip (airspeed, altitude, vertical speed and heading start about 75 px down there: the chip at 62 px sat on them once you were back in the aeroplane).
   Keyboard and mouse: the top middle is the heading tape's, so the chip sits at the bottom middle, under the subtitles, between the HUD's bottom panel and its buttons. */
.pax-chip { position: absolute; left: 50%; top: max(8px, env(safe-area-inset-top, 0px)); transform: translateX(-50%); z-index: 6; display: flex;
  flex-direction: column; align-items: center; min-height: 40px; min-width: 150px; padding: 4px 16px; border-radius: 22px; background: rgba(12,20,34,.88);
  color: var(--text, #eaf1fb); border: 1px solid var(--panel-line, rgba(140,180,230,.3)); font: 700 12px/1.25 var(--font, system-ui, sans-serif);
  letter-spacing: .04em; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); box-shadow: 0 8px 24px rgba(0,0,0,.35); pointer-events: auto;
  cursor: pointer; user-select: none; -webkit-user-select: none; }
.pax-chip.at-foot { top: auto; bottom: calc(env(safe-area-inset-bottom, 0px) + 16px); }
/* Touch PHONES (v83.4.4): the top is full there (minimap, the HUD strip, the buttons, the subtitles and the autopilot prompt), so the chip takes the free column down the right-hand edge, clear of the pads, the throttle and the sticks. On its side (a phone is at most 430 px tall: iPads are 768 and up) it sits under the subtitles and the autopilot prompt, to the right of the objective card, where nothing else is drawn on foot or in the aeroplane; upright it sits in the band below the objective card, above the coach and the subtitles. */
@media (max-height: 430px) and (orientation: landscape) { .is-touch-device .pax-chip { left: auto; right: max(8px, env(safe-area-inset-right, 0px)); top: 120px; transform: none; text-align: center; } }
@media (max-height: 430px) and (max-width: 720px) and (orientation: landscape) { .is-touch-device .pax-chip { min-width: 0; max-width: 72px; padding: 4px 6px; border-radius: 14px; } }
@media (max-width: 480px) and (orientation: portrait) { .is-touch-device .pax-chip { left: auto; right: max(8px, env(safe-area-inset-right, 0px)); top: 330px; transform: none; text-align: center; } }
.pax-chip small { font-weight: 600; font-size: 10px; letter-spacing: 0; color: var(--text-dim, #9fb2cc); }
.ps-card.pax-card { width: 214px; }
.pax-doing { font-size: 11px; color: var(--text-dim, #9fb2cc); margin: -2px 0 6px; }
.pax-signs { display: flex; gap: 5px; margin-bottom: 6px; }
.pax-sign { flex: 1; display: flex; align-items: center; gap: 4px; padding: 4px 6px; border-radius: 8px; background: rgba(255,255,255,.05);
  border: 1px solid rgba(140,180,230,.18); font-size: 10px; color: var(--text-dim, #9fb2cc); }
.pax-sign.is-lit { color: #ffe3a3; border-color: rgba(255,194,71,.55); background: rgba(255,194,71,.12); }
.pax-card .ps-btn[hidden] { display: none; }
.pax-card .pax-walk { touch-action: none; }
@media (max-width: 700px) { .ps-card.pax-card { width: 190px; } }
html.pax-riding .hud-left, html.pax-riding .hud-bottom, html.pax-riding .hud-chevron, html.pax-riding .hud-right,
html.pax-riding .hud-cargo, html.pax-riding .hud-coach, html.pax-riding .hud-stall, html.pax-riding .hud-papi,
html.pax-riding .hud-taxi, html.pax-riding .hud-waypoint, html.pax-riding .hud-pills, html.pax-riding .hud-keys,
html.pax-riding .hud-damage, html.pax-riding .ap-prompt { display: none !important; }
`;

const U = { pass: null, chip: null, chipOn: null, card: null, parts: null, key: '', on: null, passOn: null, held: Object.create(null) };

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function addCss() {
  if (typeof document === 'undefined' || document.getElementById('pax-css')) return;
  const s = document.createElement('style');
  s.id = 'pax-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** Draw a pass's code (codeGrid) into a canvas. */
export function drawCode(canvas, grid) {
  const g = canvas && canvas.getContext && canvas.getContext('2d');
  if (!g || !grid) return 0;
  const n = grid.length;
  const pad = 4;
  const k = (canvas.width - pad * 2) / n;
  g.fillStyle = '#eaf1fb';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#0e1726';
  let dark = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!grid[y][x]) continue;
      dark++;
      g.fillRect(Math.floor(pad + x * k), Math.floor(pad + y * k), Math.ceil(k), Math.ceil(k));
    }
  }
  return dark;
}

/* ------------------------------------------------------------------ */
/* The boarding pass                                                   */
/* ------------------------------------------------------------------ */

function passEl(host) {
  if (U.pass) {
    if (host && U.pass.parentNode !== host) host.appendChild(U.pass);
    return U.pass;
  }
  addCss();
  const el = document.createElement('div');
  el.className = 'pax-pass';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Boarding pass');
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('button') : null;
    if (!b || b.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    b.blur();
    const a = b.getAttribute('data-pax-pass');
    if (a && U.passOn) U.passOn(a);
  });
  (host || document.body).appendChild(el);
  U.pass = el;
  return el;
}

/**
 * Show a pass. `v`: { pass, mode: 'offer' | 'next', options?: [{ kind, label, legs }],
 * history?: [rows], note?, keys?: boolean } and `on(action)`: 'board', 'close',
 * 'back', 'opt:N'.
 */
export function showPass(host, v, on) {
  if (typeof document === 'undefined') return null;
  const el = passEl(host);
  U.passOn = on;
  const p = v.pass;
  const k = (s) => (v.keys ? `<kbd style="margin-left:4px;opacity:.75">${s}</kbd>` : '');
  let btns = '';
  if (v.mode === 'next') {
    btns = `<div class="pp-opts">${(v.options || []).map((o, i) => {
      const legs = o.legs.map((l) => `${l.from.code || ''} → ${l.to.code || ''}`).join(' · ');
      return `<button class="ps-btn${i === 0 ? ' is-on' : ''}" type="button" data-pax-pass="opt:${i}">${esc(o.label.toUpperCase())}${k(i + 1)}<small>${esc(legs)} · ${esc(o.legs.map((l) => l.to.name).join(', then '))}</small></button>`;
    }).join('')}<button class="ps-btn" type="button" data-pax-pass="close">CLOSE${k('E')}<small>stay here and look round</small></button></div>`;
  } else {
    btns = `<div class="ps-grid"><button class="ps-btn is-on" type="button" data-pax-pass="board">BOARD${k('1')}<small>find seat ${esc(p.seat)}</small></button>`
      + `<button class="ps-btn" type="button" data-pax-pass="${v.back ? 'back' : 'close'}">${v.back ? 'BACK' : 'CLOSE'}${k('E')}<small>${v.back ? 'the other flights' : 'keep your pass for later'}</small></button></div>`;
  }
  const hist = v.history && v.history.length ? `<div class="pp-hist">Your trips: ${v.history.slice(0, 4).map((h) => `${esc(h.from)}→${esc(h.to)}`).join(' · ')}${v.history.length > 4 ? ` · +${v.history.length - 4}` : ''}</div>` : '';
  const via = p.legs > 1 ? `<div class="pp-via">Leg ${p.leg} of ${p.legs}${p.final ? ` · connecting to ${esc(p.final.name)}` : ''}</div>` : '';
  const note = v.note ? `<div class="pp-via">${esc(v.note)}</div>` : '';
  el.innerHTML = `<div class="pp-main">
      <div class="ps-head"><span>${v.mode === 'next' ? 'YOU HAVE ARRIVED' : 'BOARDING PASS'}</span><b class="${v.mode === 'next' ? '' : 'is-on'}">${v.mode === 'next' ? esc(p.to.code) : 'ECONOMY'}</b></div>
      <div class="pp-air">${esc(p.flight)}<small>${esc(p.type.name)} · ${esc(p.airline.name)}</small></div>
      <div class="pp-route"><div><span class="c">${esc(p.from.code)}</span><span class="n">${esc(p.from.name)}</span></div><div class="ar"></div><div class="to"><span class="c">${esc(p.to.code)}</span><span class="n">${esc(p.to.name)}</span></div></div>
      <div class="pp-grid"><div><i>GATE</i><b>${esc(p.gate)}</b></div><div><i>SEAT</i><b>${esc(p.seat)}</b></div><div><i>BOARDS</i><b>${esc(p.boards)}</b></div><div><i>DEPARTS</i><b>${esc(p.departs)}</b></div></div>
      ${via}${note}${btns}${hist}
    </div>
    <div class="pp-stub"><small>${esc(p.seat)} · ${esc(p.kind.toUpperCase())}</small><canvas class="pp-code" width="84" height="84" aria-label="Boarding pass code"></canvas><small>${esc(p.code)} · ${esc(p.from.code)}–${esc(p.to.code)}</small></div>`;
  drawCode(el.querySelector('.pp-code'), p.grid);
  el.classList.add('is-shown');
  dropChip();
  return el;
}

function dropChip() {
  if (U.chip && U.chip.parentNode) U.chip.parentNode.removeChild(U.chip);
  U.chipOn = null;
}

export function hidePass() {
  if (U.pass) {
    U.pass.classList.remove('is-shown');
    if (U.pass.parentNode) U.pass.parentNode.removeChild(U.pass);
  }
  U.passOn = null;
  dropChip();
}

/**
 * The pass put away to a small chip (a button: a tap, a click, Enter) that brings it back as it was — the
 * arrival pass once you have walked off from the gate, so it is not in the middle of the picture for the rest
 * of the walk. `words`: [name, small]; `on()` is called on the tap, after the pass is back.
 */
export function collapsePass(words, on) {
  if (typeof document === 'undefined' || !passShown()) return null;
  const host = U.pass.parentNode;
  U.pass.classList.remove('is-shown');
  if (!U.chip) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pax-chip';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      const f = U.chipOn;
      expandPass();
      if (f) f();
    });
    U.chip = b;
  }
  U.chip.innerHTML = `${esc(words[0])}<small>${esc(words[1] || '')}</small>`;
  U.chip.setAttribute('aria-label', `${words[0]}: ${words[1] || 'show the pass'}`);
  U.chipOn = on || null;
  // The touch HUD keeps the top middle free; the keyboard HUD's heading tape is there (see the CSS).
  U.chip.classList.toggle('at-foot', !document.querySelector('.is-touch'));
  host.appendChild(U.chip);
  return U.chip;
}

/** The pass back from its chip. */
export function expandPass() {
  if (!passCollapsed()) return false;
  dropChip();
  U.pass.classList.add('is-shown');
  return true;
}

export const passCollapsed = () => !!(U.chip && U.chip.parentNode && U.pass && U.pass.parentNode && !U.pass.classList.contains('is-shown'));
export const chipEl = () => U.chip;

export const passShown = () => !!(U.pass && U.pass.classList.contains('is-shown') && U.pass.parentNode);
export const passEl_ = () => U.pass;

/* ------------------------------------------------------------------ */
/* The cabin card                                                      */
/* ------------------------------------------------------------------ */

/** Build the card (once) and put it in the HUD's right-hand stack. `on(act, down)`. */
export function buildCard(sim, on) {
  if (typeof document === 'undefined') return null;
  addCss();
  if (!U.card) {
    const el = document.createElement('div');
    el.className = 'ps-card pax-card';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Passenger');
    el.innerHTML = '<div class="ps-head"><span>PASSENGER</span><b class="pax-seat is-on">SEAT</b></div>'
      + '<div class="pax-doing"></div>'
      + '<div class="pax-signs"><div class="pax-sign" data-sign="smoke">No smoking</div><div class="pax-sign" data-sign="belt">Seat belt</div></div>'
      + '<div class="ps-grid">'
      + '<button class="ps-btn" type="button" data-pax-act="view">VIEW<small></small></button>'
      + '<button class="ps-btn" type="button" data-pax-act="stand">STAND UP<small></small></button>'
      + '<button class="ps-btn pax-walk" type="button" data-pax-act="left">◀ LOOK<small></small></button>'
      + '<button class="ps-btn pax-walk" type="button" data-pax-act="right">LOOK ▶<small></small></button>'
      + '<button class="ps-btn pax-walk" type="button" data-pax-act="fwd" hidden>▲ FORWARD<small></small></button>'
      + '<button class="ps-btn pax-walk" type="button" data-pax-act="back" hidden>▼ BACK<small></small></button>'
      + '<button class="ps-btn is-wide" type="button" data-pax-act="skip" hidden>SKIP<small></small></button>'
      + '<button class="ps-btn is-wide" type="button" data-pax-act="out" hidden>GET OUT<small></small></button>'
      + '</div>'
      + '<div class="ps-note pax-note"></div>';
    const act = (e) => {
      const b = e.target.closest ? e.target.closest('button[data-pax-act]') : null;
      return b && !b.hidden ? b : null;
    };
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = act(e);
      if (!b) return;
      e.preventDefault();
      const a = b.getAttribute('data-pax-act');
      if (b.classList.contains('pax-walk')) {
        U.held[a] = true;
        try {
          b.setPointerCapture(e.pointerId);
        } catch (err) {
          /* a synthetic event has no pointer to capture */
        }
        if (U.on) U.on(a, true);
      }
    });
    const up = (e) => {
      const b = act(e);
      if (!b) return;
      const a = b.getAttribute('data-pax-act');
      if (U.held[a]) {
        U.held[a] = false;
        if (U.on) U.on(a, false);
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('click', (e) => {
      const b = act(e);
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      if (!b.classList.contains('pax-walk') && U.on) U.on(b.getAttribute('data-pax-act'), true);
    });
    U.card = el;
    U.parts = {
      seat: el.querySelector('.pax-seat'),
      doing: el.querySelector('.pax-doing'),
      smoke: el.querySelector('[data-sign="smoke"]'),
      belt: el.querySelector('[data-sign="belt"]'),
      note: el.querySelector('.pax-note'),
      b: Object.fromEntries([...el.querySelectorAll('[data-pax-act]')].map((b) => [b.getAttribute('data-pax-act'), b])),
    };
  }
  U.on = on;
  const stack = sim && sim.hud && sim.hud.stack;
  if (stack && typeof stack.add === 'function' && stack.el) {
    if (U.card.parentNode !== stack.el) stack.add(U.card, { prio: 1.05, id: 'passenger', chip: false, keep: true });
  } else if (!U.card.parentNode) {
    (sim.hud && sim.hud.wrap ? sim.hud.wrap : document.body).appendChild(U.card);
  }
  U.card.classList.add('is-shown');
  U.key = '';
  return U.card;
}

/**
 * Write what changed. `v`: { seat, doing, belt, smoke, view: [name, small],
 * stand: [name, small], standing, skip: [name, small] | null, out: [name, small] | null, keys: { left, right, fwd, back }, note }.
 */
export function syncCard(v) {
  const P = U.parts;
  if (!P) return;
  const key = JSON.stringify(v);
  if (key === U.key) return;
  U.key = key;
  P.seat.textContent = `SEAT ${v.seat}`;
  P.doing.textContent = v.doing || '';
  P.smoke.classList.toggle('is-lit', !!v.smoke);
  P.belt.classList.toggle('is-lit', !!v.belt);
  P.smoke.setAttribute('aria-label', `No smoking sign ${v.smoke ? 'on' : 'off'}`);
  P.belt.setAttribute('aria-label', `Seat belt sign ${v.belt ? 'on' : 'off'}`);
  const set = (b, words) => {
    b.firstChild.textContent = words[0];
    b.querySelector('small').textContent = words[1] || '';
    b.setAttribute('aria-label', words[0]);
  };
  set(P.b.view, v.view);
  set(P.b.stand, v.stand);
  P.b.stand.classList.toggle('is-on', !!v.standing);
  set(P.b.left, ['◀ LOOK', v.keys.left]);
  set(P.b.right, ['LOOK ▶', v.keys.right]);
  set(P.b.fwd, ['▲ FORWARD', v.keys.fwd]);
  set(P.b.back, ['▼ BACK', v.keys.back]);
  P.b.fwd.hidden = !v.standing;
  P.b.back.hidden = !v.standing;
  P.b.skip.hidden = !v.skip;
  if (v.skip) set(P.b.skip, v.skip);
  P.b.out.hidden = !v.out;
  if (v.out) set(P.b.out, v.out);
  P.note.textContent = v.note || '';
}

export function removeCard(sim) {
  const stack = sim && sim.hud && sim.hud.stack;
  if (U.card && stack && typeof stack.remove === 'function' && U.card.parentNode === stack.el) stack.remove(U.card);
  if (U.card) {
    U.card.classList.remove('is-shown');
    if (U.card.parentNode) U.card.parentNode.removeChild(U.card);
  }
  U.on = null;
  U.key = '';
  U.held = Object.create(null);
}

/** For the tests. */
export const cardEl = () => U.card;
export const held = () => U.held;
