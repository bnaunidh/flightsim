/**
 * The fun pack on screen: the smoke-trail chip in flight, the "Fun Stuff"
 * button on the start screen and the Fun Stuff screen behind it (just the
 * smoke colour picker now — see git history for the Star Hunt, Stunts and
 * sticker book this used to also carry).
 *
 * All of it is added from here, to elements main.js and menus.js already
 * built; neither file knows it exists.
 */

import { extLayer } from '../../game/extensions.js';
import { keyName, bindingsVersion } from '../../flight/input.js';
import { SMOKE_COLOURS } from './smoke.js';

import { icon } from '../../ui/icons.js';

/** The smoke button in the HUD's dock where there is room (owner decision 7, 2026-11-26). */
const DOCK_SMOKE = true;

const CSS = /* css */ `
.fun-chip {
  position: absolute; left: 16px; top: 270px; display: flex; align-items: center; gap: 8px;
  padding: 6px 8px 6px 12px; border-radius: 14px; background: rgba(12, 20, 34, 0.72);
  border: 1px solid rgba(255, 200, 70, 0.35); color: #eaf1fb; pointer-events: none;
  font: 700 15px/1 var(--font);
  box-shadow: 0 8px 24px rgba(0,0,0,0.35); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  transition: transform 0.2s ease; z-index: 31;
}
.fun-chip[hidden] { display: none; }
.fun-smoke {
  pointer-events: auto; cursor: pointer; border: 1px solid rgba(255,255,255,0.18); border-radius: 10px;
  background: rgba(255,255,255,0.08); color: #eaf1fb; font-family: inherit; font-weight: 700; font-size: 15px; line-height: 1; padding: 5px 8px;
  display: inline-flex; align-items: center; gap: 4px; min-height: 30px;
}
.fun-smoke small { font-size: 10px; opacity: 0.7; font-weight: 700; }
.fun-smoke .fun-word { display: none; font-style: normal; }
/* In the dock: a dock button like its neighbours — icon, the word, and the tank under them. */
.fun-chip.in-dock {
  position: relative; left: auto; top: auto; flex-direction: row; gap: 0; padding: 0;
  border-radius: 14px; border: 1px solid rgba(160, 195, 240, 0.16); background: var(--glass-hud, rgba(10, 17, 30, 0.8));
  box-shadow: none; pointer-events: auto; height: 50px; align-items: stretch;
}
.fun-chip.in-dock .fun-smoke {
  flex-direction: column; justify-content: center; gap: 3px; min-width: 50px; min-height: 0; height: 100%; padding: 4px 6px;
  border: 0; border-radius: 14px; background: none; font-size: 12px;
}
.fun-chip.in-dock .fun-smoke .fun-word { display: block; font-size: 12px; line-height: 1; color: var(--ink-2, #b6c6dc); }
.fun-chip.in-dock .fun-smoke small { display: none; }
.fun-chip.in-dock .fun-smoke[aria-pressed="true"] { background: rgba(255, 200, 70, 0.22); }
.fun-chip.in-dock .fun-smoke[aria-pressed="true"] .fun-word { color: #ffd98a; }
.fun-chip.in-dock .fun-tank { align-self: center; width: 24px; height: 6px; margin: 0 8px 0 0; }
.fun-smoke[aria-pressed="true"] { background: rgba(255, 200, 70, 0.28); border-color: rgba(255, 210, 90, 0.8); }
.fun-smoke[hidden] { display: none; }
.is-touch-fun .fun-smoke { min-height: 44px; min-width: 44px; justify-content: center; }
.is-touch-fun .fun-smoke small { display: none; }

/* The smoke tank: a thin, quiet bar. It only ever fills or empties smoothly; nothing about it blinks. */
.fun-tank {
  position: relative; flex: none; width: 46px; height: 7px; margin-right: 4px; border-radius: 4px;
  background: rgba(255, 255, 255, 0.14); overflow: hidden;
}
.fun-tank i {
  position: absolute; inset: 0; border-radius: 4px; background: #cfe0f5;
  transform-origin: 0 50%; transform: scaleX(1); transition: transform 0.4s linear, background-color 0.6s linear;
}
.fun-tank.is-low i { background: #f0cd80; }
.fun-tank.is-empty i { background: #8d9bb0; }
.fun-tank[hidden] { display: none; }
.is-touch-fun .fun-tank { width: 40px; }
@media (prefers-reduced-motion: reduce) { .fun-tank i { transition: none; } }

.fun-side { position: absolute; left: 16px; top: 322px; width: min(330px, 44vw); display: flex; flex-direction: column; gap: 8px; pointer-events: none; z-index: 32; }
.fun-note {
  padding: 8px 12px; border-radius: 12px; text-align: left;
  background: rgba(12, 20, 34, 0.82); border: 1px solid rgba(255, 200, 70, 0.35); color: #eaf1fb;
  font: 600 14px/1.35 var(--font);
  animation: fun-fade 4s linear forwards;
}
@keyframes fun-fade { 0% { opacity: 0; } 10% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; } }
@media (max-width: 700px), (max-height: 480px) {
  .fun-chip { font-size: 14px; }
}

.fun-screen .fun-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
.fun-card {
  border-radius: 16px; border: 1px solid var(--panel-line, rgba(140,180,230,0.18)); padding: 14px 16px;
  background: linear-gradient(160deg, rgba(20, 32, 52, 0.9), rgba(11, 18, 32, 0.9)); color: var(--text, #eaf1fb);
  min-width: 0;
}
.fun-card h3 { margin: 0 0 6px; font-size: 18px; }
.fun-card p { margin: 0 0 8px; color: var(--text-dim, #9fb2cc); font-size: 14px; line-height: 1.4; }
.fun-swatches { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.fun-swatch {
  display: flex; flex-direction: column; align-items: center; gap: 4px; width: 74px; padding: 6px 4px; border-radius: 12px;
  border: 2px solid transparent; background: rgba(255,255,255,0.05); color: var(--text, #eaf1fb); cursor: pointer; font-family: inherit; font-weight: 600; font-size: 11px; line-height: 1.2;
}
.fun-swatch i { width: 30px; height: 30px; border-radius: 50%; display: block; box-shadow: inset 0 -3px 0 rgba(0,0,0,0.2); }
.fun-swatch.is-on { border-color: #ffd45a; background: rgba(255, 212, 90, 0.14); }
`;

function injectStyle() {
  if (typeof document === 'undefined' || document.getElementById('fun-style')) return;
  const s = document.createElement('style');
  s.id = 'fun-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

/* ------------------------------------------------------------------ *
 * In flight
 * ------------------------------------------------------------------ */

export class FunHud {
  constructor({ onSmoke, touch = false }) {
    injectStyle();
    const layer = extLayer();
    this.layer = layer;
    this.chip = el(
      'div',
      'fun-chip',
      `<button class="fun-smoke" type="button" data-fun-smoke aria-pressed="false" title="Smoke trail — press ${keyName('smoke')}">${icon('smoke', 20)}<i class="fun-word">Smoke</i><small>${keyName('smoke')}</small></button>
       <span class="fun-tank" data-fun-tank role="meter" aria-label="Smoke tank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100" title="Smoke tank: full"><i></i></span>`
    );
    this.chip.hidden = true;
    // Our own messages ("Smoke on: ...") under the chip, off to the side, so
    // nothing but the game's own toasts ever sits in front of the plane.
    this.side = el('div', 'fun-side');
    layer.appendChild(this.chip);
    layer.appendChild(this.side);
    this.$smoke = this.chip.querySelector('[data-fun-smoke]');
    this.$tank = this.chip.querySelector('[data-fun-tank]');
    this.$tankBar = this.$tank.querySelector('i');
    this.$smoke.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onSmoke && onSmoke();
      this.$smoke.blur();
    });
    // Touch (the game's own decision: it has put its on-screen controls
    // up): the button is the only way to smoke, so it is finger-sized.
    if (touch) this.chip.classList.add('is-touch-fun');
    this.placeT = 0;
    this.last = '';
    // A phone turned (or a window resized): placed again on the next frame,
    // not up to a second later. The multiplayer badge places itself round
    // this chip a quarter-second after a resize (multiplayer/ui.js), and with
    // the chip still where the old layout had it, the badge sat on it.
    // And when the passengers card moves into this corner (passengers/ui.js), so it is never on top of it.
    if (typeof window !== 'undefined' && window.addEventListener) for (const ev of ['resize', 'hud-moved']) window.addEventListener(ev, () => { this.placeT = 0; });
  }

  setVisible(on) {
    if (this.chip.hidden === !on) return;
    this.chip.hidden = !on;
  }

  /**
   * smoke on/off, whether this craft can smoke at all, and how full the
   * smoke tank is (0..1; the bar beside the button).
   */
  set({ smokeOk, smokeOn, tank = 1, dry = false }) {
    const pct = Math.round(Math.min(1, Math.max(0, tank)) * 100);
    const key = `${smokeOk}|${smokeOn}|${pct}|${dry}|${bindingsVersion()}`;
    if (key === this.last) return;
    this.last = key;
    // The smoke key, as the player has it now (Settings → Controls → Fun Stuff).
    const sk = keyName('smoke');
    const small = this.$smoke.querySelector('small');
    if (small && small.textContent !== sk) small.textContent = sk;
    this.$smoke.title = `Smoke trail — press ${sk}`;
    this.$smoke.hidden = !smokeOk;
    this.$smoke.setAttribute('aria-pressed', smokeOn ? 'true' : 'false');
    // The tank.
    this.$tank.hidden = !smokeOk;
    this.$tankBar.style.transform = `scaleX(${(pct / 100).toFixed(2)})`;
    // `dry` is "too low to start": the bar stays grey while it fills that far, not for the single frame it is at zero.
    this.$tank.classList.toggle('is-low', !dry && pct < 20);
    this.$tank.classList.toggle('is-empty', !!dry);
    this.$tank.setAttribute('aria-valuenow', String(pct));
    this.$tank.title = pct >= 100 ? 'Smoke tank: full' : dry && !smokeOn ? 'Smoke tank: empty, filling up' : `Smoke tank: ${pct}%`;
  }

  /**
   * Sit under whatever is in the top-left corner — the instrument panel on a
   * laptop, the round map on a phone — and never on top of the touch stick.
   * Measured once a second, because the HUD rearranges itself by screen size.
   */
  place(dt, root) {
    this.placeT -= dt;
    if (this.placeT > 0 || this.chip.hidden || !root) return;
    // Every two seconds (ui/frame-budget.js): five rectangles a time.
    this.placeT = 2;
    /*
     * Clear Air (2026-11-26, owner decision 7): the smoke button lives in the
     * HUD's dock, beside Pause and View, wherever the screen has room — not
     * as a chip that picks its own spot in the top-left corner (it sat on
     * the minimap on an iPad, and on the fighter's missile card). An upright
     * or sideways phone keeps the old placement below: its dock is three
     * buttons wide on purpose. DOCK_SMOKE = false puts it back everywhere.
     */
    const dock = DOCK_SMOKE ? root.querySelector('.hud > .hud-buttons') : null;
    const roomy = typeof window !== 'undefined' && window.innerWidth > 600 && window.innerHeight > 500;
    if (dock && roomy) {
      if (this.chip.parentNode !== dock) {
        dock.insertBefore(this.chip, dock.firstChild);
        this.chip.classList.add('in-dock');
        this.chip.style.top = '';
        this.chip.style.left = '';
      }
      // Its notes ("Smoke on") above the dock, at the right.
      const r = dock.getBoundingClientRect();
      if (r.width) {
        this.side.style.left = `${Math.round(Math.max(8, r.right - 330))}px`;
        this.side.style.top = `${Math.round(Math.max(8, r.top - 120))}px`;
      }
      return;
    }
    if (this.chip.parentNode !== this.layer) {
      this.layer.appendChild(this.chip);
      this.chip.classList.remove('in-dock');
    }
    const H = window.innerHeight;
    let bottom = 8;
    let left = 16;
    // .hud-heli: the helicopter's card hangs under its hover strip on a
    // touch screen, and the chip sat on top of it (on a phone it covered
    // the card's HOVERING). .race-solobar: the Races button is not in the
    // HUD's tree, and while the helicopter's hover strip is up on a touch
    // screen it waits on the left under the map (main.css) — exactly where
    // this chip sits; measured on an emulated 1024 x 768 iPad, the chip was
    // on top of it (2,400 px²). .px-panel: an airliner's passengers card
    // sits just under the instruments too, and the chip covered its stars.
    const under = [...root.querySelectorAll('.hud-panel, .minimap, .hud-heli, .px-panel:not([hidden])'), ...document.querySelectorAll('.race-solobar')];
    for (const e of under) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || r.left > 240 || r.top > H * 0.45 || r.width > 420) continue;
      if (r.bottom > bottom) {
        // Line up with whatever we are sitting under.
        bottom = r.bottom;
        left = Math.max(8, r.left);
      }
    }
    let top = bottom + 10;
    // Nor on the objective line (on a phone the helicopter's card brings it down to that row), nor on "Tap
    // here to get out" (staff/ui.js), nor back on a card above after one of those pushed it down: the
    // passengers card under the map on an iPad sat right where the objective sent the chip.
    const w = this.chip.offsetWidth || 118;
    const h = this.chip.offsetHeight || 54;
    const avoid = [...under, root.querySelector('.hud-top'), document.querySelector('.of-prompt.on')]
      .filter(Boolean).map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height && r.top < H * 0.6);
    for (let pass = 0, moved = true; moved && pass < 4; pass++) {
      moved = false;
      for (const r of avoid) {
        if (r.left < left + w && r.right > left && top < r.bottom && top + h > r.top) {
          top = r.bottom + 8;
          moved = true;
        }
      }
    }
    const stick = root.querySelector('.touch-stick');
    if (stick) {
      const r = stick.getBoundingClientRect();
      if (r.width && top + 44 > r.top) top = Math.max(8, r.top - 52);
    }
    this.chip.style.top = `${Math.round(top)}px`;
    this.chip.style.left = `${Math.round(left)}px`;
    this.side.style.top = `${Math.round(top + (this.chip.offsetHeight || 44) + 8)}px`;
    this.side.style.left = `${Math.round(left)}px`;
  }

  /**
   * A line of our own — "smoke on" — in our own column, never in the
   * game's toast stack: that holds four, and a test or a child waiting on
   * one of the game's messages must not lose it to ours.
   */
  note(text, secs = 4) {
    const t = el('div', 'fun-note');
    t.textContent = text;
    t.style.animationDuration = `${secs}s`;
    this.side.appendChild(t);
    this.trimSide();
    setTimeout(() => t.remove(), secs * 1000 + 100);
  }

  /** Back to the menu: nothing of the flight's is left over the menu. */
  clearPops() {
    this.side.textContent = '';
  }

  /** At most three things at the side; on a short screen, where the stick is close, two. */
  trimSide() {
    const max = typeof window !== 'undefined' && window.innerHeight < 500 ? 1 : 3;
    while (this.side.children.length > max) this.side.firstChild.remove();
  }
}

/* ------------------------------------------------------------------ *
 * The start screen button, and the Fun Stuff screen
 * ------------------------------------------------------------------ */

export function addMenuButton(menus, onOpen) {
  injectStyle();
  const main = menus && menus.screens && menus.screens.main;
  if (!main || main.querySelector('[data-fun-open]')) return null;
  const b = el(
    'button',
    'fun-open board-mini',
    `<span class="board-mini-icon">${icon('cloud', 20)}</span>
     <span><strong>Fun Stuff</strong>
     <em>Smoke trails</em></span>`
  );
  b.type = 'button';
  b.setAttribute('data-fun-open', '');
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onOpen();
  });
  const nav = main.querySelector('.main-nav');
  if (nav && nav.parentNode) nav.parentNode.insertBefore(b, nav.nextSibling);
  else main.appendChild(b);
  return b;
}

/**
 * The screen. `model()` is asked for everything it shows each time it opens,
 * so it is always current; `onColour(id)` picks a smoke colour.
 */
export function buildFunScreen(menus, { model, onColour }) {
  injectStyle();
  if (!menus || !menus.layer || !menus.screens) return null;
  const s = el('section', 'screen screen-list fun-screen');
  s.setAttribute('data-screen', 'fun');
  s.hidden = true;
  s.innerHTML = `
    <header class="screen-head">
      <button class="ghost" data-back>← Back</button>
      <h2>Fun Stuff</h2>
      <span></span>
    </header>
    <p class="trigger-note">Anywhere in the game. It all saves on this device, and works offline.</p>
    <div class="fun-grid" data-fun-cards></div>`;
  s.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) {
      menus.show('main');
      return;
    }
    const sw = e.target.closest('[data-colour]');
    if (sw) {
      onColour(sw.dataset.colour);
      render();
    }
  });
  menus.layer.appendChild(s);
  menus.screens.fun = s;

  const render = () => {
    const m = model();
    const swatches = SMOKE_COLOURS.map((c) => {
      const on = m.colour === c.id;
      const bg = c.rgb ? `rgb(${c.rgb.map((v) => Math.round(v * 255)).join(',')})` : 'conic-gradient(#ff4a4a, #ffc247, #4fd684, #58c6ff, #b06bff, #ff4a4a)';
      return `<button type="button" class="fun-swatch${on ? ' is-on' : ''}" data-colour="${c.id}"
        title="${c.name}"><i style="background:${bg}"></i>${c.name}</button>`;
    }).join('');
    s.querySelector('[data-fun-cards]').innerHTML = `
      <article class="fun-card">
        <h3>💨 Smoke trails</h3>
        <p>While flying, press <b>${keyName('smoke')}</b> (or the 💨 button) to leave a smoke trail. It spreads into a cloud, drifts with the wind and fades away after a minute or so, so a loop or a circle hangs in the sky for a while. The tank gives about 20 seconds of smoke and fills again in about 30. Pick a colour:</p>
        <div class="fun-swatches">${swatches}</div>
      </article>`;
  };
  s.render = render;
  return s;
}
