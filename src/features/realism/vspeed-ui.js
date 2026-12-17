/**
 * REALISTIC MODE — the take-off and landing speeds on the screen.
 *
 * The owner, 2026-12-16: "can we add v1 etc stuff". ./rules.js has the sums
 * (takeoffData: V1 for the runway ahead, the weight and the day), ./core.js
 * the roll (`rx.to`, `rx.roll`, `rx.bugs`, `rx.calls`). This draws them:
 *
 *   the speed tape   a small strip beside the instruments with the speed
 *                    running through it and the marks a real one carries:
 *                    1, R, 2 for the take-off, REF on the approach. Up from
 *                    standing on the ground to the climb, and again on
 *                    final. (The glass cockpit's own PFD has the same marks:
 *                    aircraft/cockpit/displays.js.)
 *   the calls        "80 KNOTS · V1 · ROTATE · POSITIVE RATE · V2", each as
 *                    its speed comes, in a steady line by the tape (the newest
 *                    large, the two before it small), and in the callout
 *                    voice once its clips exist (aural.js).
 *
 * Realistic only: ../realism.js calls update() with the aeroplane's `rx` and
 * hide() without one. Nothing here blinks: a call appears, stays, and goes.
 */
import { extLayer } from '../../game/extensions.js';

/** Pixels a knot on the tape, and how much of it shows. */
export const TAPE = Object.freeze({ pxPerKt: 3, w: 78, h: 148, stepKt: 10, labelKt: 20 });
/** Seconds the line of calls stays after the last one. */
export const CALL_HOLD_S = 5;
/** How many calls the line shows at once (the newest and the ones just before it). */
export const CALLS_SHOWN = 3;

const CSS = `
.rx-tape { position: absolute; left: 16px; top: 250px; width: ${TAPE.w}px; height: ${TAPE.h}px; overflow: hidden; z-index: 3; pointer-events: none;
  border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(10, 16, 26, 0.78); color: #e8eef7;
  font: 600 11px/1 var(--font, system-ui, sans-serif); font-variant-numeric: tabular-nums; }
.rx-tape-strip { position: absolute; left: 0; top: 50%; width: 100%; height: 0; will-change: transform; }
.rx-tick { position: absolute; left: 0; width: 7px; height: 0; border-top: 1px solid rgba(232, 238, 247, 0.55); }
.rx-tick.is-major { width: 11px; border-top-color: rgba(232, 238, 247, 0.9); }
.rx-tick span { position: absolute; left: 14px; top: -6px; font-size: 10.5px; color: rgba(232, 238, 247, 0.8); }
.rx-bug { position: absolute; right: 0; height: 0; width: 34px; border-top: 2px solid #7dffa0; color: #7dffa0; }
.rx-bug b { position: absolute; right: 4px; top: -15px; font-size: 11px; font-weight: 750; letter-spacing: 0.02em; }
.rx-bug[data-bug="v2"] { border-top-color: #ff8ee0; color: #ff8ee0; }
.rx-bug.is-low b { top: 3px; }
.rx-tape-now { position: absolute; left: 0; right: 0; top: 50%; height: 0; border-top: 2px solid #ffd58a; }
.rx-tape-now b { position: absolute; left: 4px; top: -11px; min-width: 30px; padding: 4px 5px; border-radius: 5px; background: #0a101a; border: 1px solid #ffd58a;
  color: #fff; font-size: 12.5px; font-weight: 700; text-align: right; }
.rx-tape-cap { position: absolute; left: 0; right: 0; top: 0; padding: 4px 6px 3px; font-size: 9px; letter-spacing: 0.09em; text-transform: uppercase;
  color: #9fb0c6; background: rgba(10, 16, 26, 0.92); }
.rx-calls { position: absolute; left: 104px; top: 300px; z-index: 3; pointer-events: none; display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center;
  max-width: min(60vw, 420px); padding: 6px 9px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(10, 16, 26, 0.82);
  font: 650 12px/1 var(--font, system-ui, sans-serif); letter-spacing: 0.06em; color: #9fb0c6; white-space: nowrap; }
.rx-calls span.is-now { color: #fff; font-size: 17px; font-weight: 760; }
.rx-calls i { font-style: normal; opacity: 0.5; }
`;

const U = {
  built: false, tape: null, strip: null, now: null, cap: null, bugEls: new Map(), calls: null,
  ticksTo: 0, bugSig: '', shownKt: -1, y: NaN, callList: [], callN: 0, callT: 0, callSig: '', placeT: 0, place: '', fits: false, log: [],
};

function addCss() {
  if (document.getElementById('rx-vs-css')) return;
  const s = document.createElement('style');
  s.id = 'rx-vs-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const home = (sim) => (sim && sim.hud && sim.hud.wrap) || extLayer();

function build(sim) {
  addCss();
  const tape = document.createElement('div');
  tape.className = 'rx-tape';
  tape.hidden = true;
  tape.setAttribute('role', 'img');
  tape.setAttribute('aria-label', 'Speed tape with the take-off and landing speeds');
  tape.innerHTML = '<div class="rx-tape-strip"></div><div class="rx-tape-now"><b>0</b></div><div class="rx-tape-cap">TAKE-OFF</div>';
  const calls = document.createElement('div');
  calls.className = 'rx-calls';
  calls.hidden = true;
  calls.setAttribute('role', 'status');
  calls.setAttribute('aria-live', 'polite');
  const at = home(sim);
  at.appendChild(tape);
  at.appendChild(calls);
  U.tape = tape;
  U.strip = tape.firstChild;
  U.now = tape.querySelector('.rx-tape-now b');
  U.cap = tape.querySelector('.rx-tape-cap');
  U.calls = calls;
  U.built = true;
}

/** The scale, once per aeroplane: a tick every ten knots to past its never-exceed speed. */
function ticks(maxKt) {
  const to = Math.ceil((maxKt + 40) / 50) * 50;
  if (to === U.ticksTo) return;
  U.ticksTo = to;
  for (const n of [...U.strip.querySelectorAll('.rx-tick')]) n.remove();
  const frag = document.createDocumentFragment();
  for (let kt = 0; kt <= to; kt += TAPE.stepKt) {
    const t = document.createElement('div');
    const major = kt % TAPE.labelKt === 0;
    t.className = major ? 'rx-tick is-major' : 'rx-tick';
    t.style.top = `${-kt * TAPE.pxPerKt}px`;
    if (major) t.innerHTML = `<span>${kt}</span>`;
    frag.appendChild(t);
  }
  U.strip.insertBefore(frag, U.strip.firstChild);
}

function paintBugs(bugs) {
  if (bugs.sig === U.bugSig) return;
  U.bugSig = bugs.sig;
  const seen = new Set();
  let prev = null;
  for (const b of bugs.list) {
    seen.add(b.id);
    let el = U.bugEls.get(b.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'rx-bug';
      el.dataset.bug = b.id;
      el.appendChild(document.createElement('b'));
      U.bugEls.set(b.id, el);
    }
    el.dataset.kt = String(b.kt);
    el.style.top = `${-b.kt * TAPE.pxPerKt}px`;
    if (el.firstChild.textContent !== b.label) el.firstChild.textContent = b.label;
    // Two marks a few knots apart (V1 at the rotate speed): the lower one's letter hangs under its line.
    el.classList.toggle('is-low', false);
    if (prev && Math.abs(b.kt - prev.kt) * TAPE.pxPerKt < 14) U.bugEls.get(prev.id).classList.add('is-low');
    prev = b;
    if (el.parentNode !== U.strip) U.strip.appendChild(el);
  }
  for (const [id, el] of U.bugEls) if (!seen.has(id) && el.parentNode) el.remove();
  U.cap.textContent = bugs.mode === 'app' ? 'LANDING' : 'TAKE-OFF';
}

/**
 * Where they go: the first clear stretch of the left edge under the
 * instruments (whatever else lives there now: the throttle strip, a chip, the
 * touch stick — measured, never assumed), the calls beside the tape. No room
 * (a small phone held upright): the tape stays away and the calls go under
 * the Realistic chips; the marks are still on the cockpit's own screen.
 * Asked four times a second, and only while there is something to show.
 */
function place(sim) {
  const wrap = home(sim);
  if (U.tape.parentNode !== wrap) {
    wrap.appendChild(U.tape);
    wrap.appendChild(U.calls);
  }
  const base = wrap.getBoundingClientRect();
  const W = base.width || innerWidth;
  const H = base.height || innerHeight;
  const left = wrap.querySelector(':scope > .hud-left');
  const lb = left && !left.hidden ? left.getBoundingClientRect() : null;
  const x = lb && lb.width < W * 0.5 ? Math.round(lb.left - base.left) : 8;
  // Everything on the screen that reaches into the tape's column.
  const taken = [];
  const layers = [wrap, extLayer()];
  for (const layer of layers) {
    if (!layer) continue;
    for (const n of layer.children) {
      if (n === U.tape || n === U.calls || n.hidden) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || (r.width > W * 0.9 && r.height > H * 0.9)) continue;
      if (r.right - base.left <= x - 4 || r.left - base.left >= x + TAPE.w + 4) continue;
      taken.push([r.top - base.top, r.bottom - base.top]);
    }
  }
  taken.sort((p, q) => p[0] - q[0]);
  let y = -1;
  let top = lb ? lb.bottom - base.top + 8 : 60;
  for (const [t, b] of taken) {
    if (b <= top) continue;
    if (t - top >= TAPE.h + 8) break;
    top = Math.max(top, b + 8);
  }
  if (top + TAPE.h <= H - 8) y = Math.round(top);
  const key = `${x}|${y}|${Math.round(W)}`;
  if (key === U.place) return;
  U.place = key;
  U.fits = y >= 0;
  if (U.fits) {
    U.tape.style.left = `${x}px`;
    U.tape.style.top = `${y}px`;
    U.calls.style.left = `${x + TAPE.w + 8}px`;
    U.calls.style.top = `${y + Math.round(TAPE.h / 2) - 15}px`;
    U.calls.style.transform = '';
    // Clear of the middle of the screen, which is the coach's and the radio's.
    U.calls.style.maxWidth = `${Math.max(150, Math.min(420, W * 0.34 - (x + TAPE.w + 8)))}px`;
  } else {
    const flags = wrap.querySelector(':scope > .rx-flags');
    const fb = flags && !flags.hidden ? flags.getBoundingClientRect() : null;
    U.calls.style.left = '50%';
    U.calls.style.transform = 'translateX(-50%)';
    U.calls.style.top = `${Math.round(fb ? fb.bottom - base.top + 8 : H * 0.3)}px`;
    U.calls.style.maxWidth = `${Math.round(W - 24)}px`;
  }
}

function paintCalls() {
  const sig = U.callList.map((c) => c.id).join('|');
  if (sig === U.callSig) return;
  U.callSig = sig;
  const want = U.callList.length > 0;
  if (U.calls.hidden === want) U.calls.hidden = !want;
  if (!want) {
    U.calls.textContent = '';
    return;
  }
  // The newest, large, after the two before it: the line never grows past three.
  const list = U.callList.slice(-CALLS_SHOWN);
  U.calls.innerHTML = list.map((c, i) => `<span data-call="${c.id}"${i === list.length - 1 ? ' class="is-now"' : ''}>${c.text}</span>`).join('<i>·</i>');
}

/** One frame on Realistic. `speak(call)` is asked once for each new call (the voice, when there is one). */
export function update(sim, rx, dt, speak = null) {
  const show = !!rx && rx.plane && sim.state === 'flying' && sim.mode !== 'drive' && !sim.riding && !sim.vehicle && !(sim.onFoot && (sim.onFoot === true || sim.onFoot.active === true));
  if (!show) {
    hide();
    if (rx && rx.calls) rx.calls.length = 0;
    return;
  }
  // The calls.
  while (rx.calls.length) {
    const c = rx.calls.shift();
    if (!U.built) build(sim);
    // A new roll starts a new line.
    if (c.n !== U.callN) {
      U.callN = c.n;
      U.callList.length = 0;
    }
    U.callList.push(c);
    U.callT = CALL_HOLD_S;
    U.log.push({ id: c.id, kt: c.kt, t: +rx.t.toFixed(2) });
    if (U.log.length > 24) U.log.shift();
    if (speak) speak(c);
  }
  if (U.callT > 0) {
    U.callT -= dt;
    if (U.callT <= 0) U.callList.length = 0;
  }
  const bugs = rx.bugs;
  if (!bugs && !U.built) return;
  if (!U.built) build(sim);
  paintCalls();
  if (bugs || U.callList.length) {
    U.placeT -= dt;
    if (U.placeT <= 0 || U.place === '') {
      U.placeT = 0.25;
      place(sim);
    }
  }
  // Not in the realistic cockpit view, where the HUD's own instruments stand aside for the panel's (.hud.is-minimal):
  // the marks are on the panel's speed tape there, and the calls still come up.
  const tape = !!bugs && U.fits && !home(sim).classList.contains('is-minimal');
  if (U.tape.hidden === tape) U.tape.hidden = !tape;
  if (!tape) return;
  ticks(rx.speeds ? rx.speeds.vne : 300);
  paintBugs(bugs);
  const kt = Math.max(0, (sim.aircraft.ias || 0) * 1.94384);
  const y = Math.round(kt * TAPE.pxPerKt * 2) / 2;
  if (y !== U.y) {
    U.y = y;
    U.strip.style.transform = `translateY(${y}px)`;
  }
  const r = Math.round(kt);
  if (r !== U.shownKt) {
    U.shownKt = r;
    U.now.textContent = String(r);
  }
}

export function hide() {
  if (!U.built) return;
  if (!U.tape.hidden) U.tape.hidden = true;
  if (!U.calls.hidden) U.calls.hidden = true;
  U.callList.length = 0;
  U.callT = 0;
  U.callSig = '';
}

/** A new flight: nothing left over from the last one. */
export function reset() {
  hide();
  U.log.length = 0;
  U.bugSig = '';
}

export const __vspeedUi = { U, TAPE };
