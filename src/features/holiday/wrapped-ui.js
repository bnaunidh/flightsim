/**
 * FLIGHT SIM WRAPPED, the pages: full-screen cards you go through one at a
 * time. Fetched the first time Wrapped is opened (../holiday-notes.js); the
 * cards themselves are ./wrapped-stats.js buildWrapped().
 *
 *   forward   tap the right two thirds, swipe left, → / Space / Enter / PageDown, the › button
 *   back      tap the left third, swipe right, ← / PageUp, the ‹ button
 *   close     the ✕ (top right), Escape, DONE on the last page
 *
 * Flash safety (WCAG 2.3.1): a page change is one short cross-fade with a
 * small slide, nothing else moves, and nothing repeats. With "reduce motion"
 * asked for in the system settings the pages simply swap.
 */

const SWIPE_PX = 44;
let open = null;

/** One ground per page, steady: deep green, red, night blue, pine, plum. Gold and snow on top. */
const GROUNDS = ['g-green', 'g-red', 'g-night', 'g-pine', 'g-plum'];

function injectStyle() {
  if (document.getElementById('wrapped-style')) return;
  const st = document.createElement('style');
  st.id = 'wrapped-style';
  st.textContent = `
.wr { --wr-red: var(--fest-red, #8f1820); --wr-green: var(--fest-green, #1e4a2b); --wr-gold: var(--fest-gold, #e9c46a); --wr-snow: var(--fest-snow, #f7f3ea);
  position: fixed; inset: 0; z-index: 60; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; outline: 0;
  background: #101814; color: var(--wr-snow); font-family: inherit; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
.wr-top { position: relative; z-index: 3; display: flex; align-items: center; gap: 12px;
  padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 6px max(16px, env(safe-area-inset-left)); }
.wr-bars { display: flex; gap: 4px; flex: 1 1 0; min-width: 0; }
.wr-bars i { flex: 1 1 0; height: 4px; border-radius: 2px; background: rgba(247, 243, 234, 0.28); }
.wr-bars i.is-done { background: var(--wr-snow); }
.wr-close, .wr-nav { flex: none; width: 48px; height: 48px; display: grid; place-items: center; border: 0; border-radius: 50%; cursor: pointer;
  background: rgba(0, 0, 0, 0.28); color: var(--wr-snow); font: 700 26px/1 var(--mono, ui-monospace, monospace); }
.wr-close:focus-visible, .wr-nav:focus-visible, .wr-done:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.wr-stage { position: relative; min-height: 0; cursor: pointer; }
.wr-card { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 14px; overflow: hidden;
  padding: 8px max(28px, 7vw); opacity: 0; visibility: hidden; transform: translateX(18px);
  transition: opacity 0.26s ease, transform 0.26s ease, visibility 0s linear 0.26s; }
.wr-card.is-before { transform: translateX(-18px); }
.wr-card.is-on { opacity: 1; visibility: visible; transform: none; transition: opacity 0.26s ease, transform 0.26s ease, visibility 0s; }
.wr-ground { position: absolute; inset: 0; z-index: 0; opacity: 0; transition: opacity 0.26s ease; }
.wr-ground.is-on { opacity: 1; }
.wr-ground.g-green { background: radial-gradient(120% 90% at 85% 10%, #2f6b41 0%, #1e4a2b 45%, #10261a 100%); }
.wr-ground.g-red { background: radial-gradient(120% 90% at 15% 15%, #a8232c 0%, #7c151c 48%, #3d0a0f 100%); }
.wr-ground.g-night { background: radial-gradient(120% 90% at 80% 85%, #27406b 0%, #16284a 50%, #0a1326 100%); }
.wr-ground.g-pine { background: radial-gradient(120% 90% at 20% 85%, #23594a 0%, #143a31 50%, #0a1f1b 100%); }
.wr-ground.g-plum { background: radial-gradient(120% 90% at 85% 80%, #6a2a4f 0%, #451a35 50%, #220c1b 100%); }
.wr-stage, .wr-foot { z-index: 2; }
.wr-kicker { margin: 0; font: 700 clamp(13px, 1.9vw, 17px)/1.2 var(--mono, ui-monospace, monospace); letter-spacing: 0.14em; text-transform: uppercase; color: var(--wr-gold); }
.wr-big { margin: 0; font: 700 clamp(64px, 17vw, 190px)/0.92 var(--mono, ui-monospace, monospace); letter-spacing: -0.02em; overflow-wrap: anywhere; }
.wr-big.is-text { font-size: clamp(40px, 9.5vw, 112px); line-height: 0.98; text-transform: uppercase; }
.wr-unit { margin: -6px 0 0; font: 700 clamp(20px, 3.6vw, 40px)/1.05 var(--mono, ui-monospace, monospace); text-transform: uppercase; color: var(--wr-gold); }
.wr-lines { margin: 6px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; max-width: 34em; font-size: clamp(16px, 2.3vw, 22px); line-height: 1.3; }
.wr-note { margin: 4px 0 0; font-size: clamp(12.5px, 1.6vw, 15px); color: rgba(247, 243, 234, 0.72); }
.wr-facts { margin: 8px 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 8px; max-width: 760px; }
.wr-facts li { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: 10px; background: rgba(0, 0, 0, 0.26); min-width: 0; }
.wr-facts span { font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--wr-gold); }
.wr-facts b { font: 700 clamp(17px, 2.4vw, 22px)/1.1 var(--mono, ui-monospace, monospace); overflow-wrap: anywhere; }
.wr-done { align-self: flex-start; min-height: 48px; margin-top: 10px; padding: 10px 26px; border: 0; border-radius: 10px; cursor: pointer;
  font: 700 17px/1 var(--mono, ui-monospace, monospace); letter-spacing: 0.06em; text-transform: uppercase; background: var(--wr-snow); color: #14161a; }
.wr-foot { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 6px max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
.wr-count { font: 700 14px/1 var(--mono, ui-monospace, monospace); letter-spacing: 0.08em; color: rgba(247, 243, 234, 0.8); }
.wr-nav[disabled] { opacity: 0.3; cursor: default; }
@media (max-height: 460px) {
  .wr-card { gap: 6px; padding: 2px max(20px, 5vw); }
  .wr-big { font-size: clamp(40px, 22vh, 96px); }
  .wr-big.is-text { font-size: clamp(28px, 13vh, 56px); }
  .wr-lines { font-size: 14.5px; gap: 2px; margin-top: 2px; }
  .wr-facts { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .wr-facts li { padding: 5px 8px; }
  .wr-done { min-height: 44px; margin-top: 4px; padding: 8px 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .wr-card, .wr-card.is-on, .wr-ground { transition: none; transform: none; }
}`;
  document.head.appendChild(st);
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function cardHtml(c, i) {
  const lines = (c.lines || []).filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join('');
  const facts = (c.facts || []).map((f) => `<li><span>${esc(f.label)}</span><b>${esc(f.value)}</b></li>`).join('');
  return `<article class="wr-card" data-card="${esc(c.id)}" data-i="${i}" aria-hidden="true">
    <p class="wr-kicker">${esc(c.kicker)}</p>
    <h2 class="wr-big${c.text ? ' is-text' : ''}">${esc(c.big)}</h2>
    ${c.unit ? `<p class="wr-unit">${esc(c.unit)}</p>` : ''}
    ${lines ? `<ul class="wr-lines">${lines}</ul>` : ''}
    ${facts ? `<ul class="wr-facts">${facts}</ul>` : ''}
    ${c.note ? `<p class="wr-note">${esc(c.note)}</p>` : ''}
    ${c.last ? '<button type="button" class="wr-done" data-wr-close>Done</button>' : ''}
  </article>`;
}

/**
 * Put the story up. Returns a handle: { el, index(), count, go(i), next(), prev(), close() }.
 * @param {{ year:number, cards:object[], opener?:HTMLElement }} o
 */
export function openWrapped({ year, cards, opener = null }) {
  if (open) open.close();
  injectStyle();
  const list = Array.isArray(cards) ? cards : [];
  const el = document.createElement('div');
  el.className = 'wr';
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `Your ${year} Wrapped`);
  el.setAttribute('data-wrapped', '');
  el.innerHTML = `
    ${GROUNDS.map((g) => `<div class="wr-ground ${g}" aria-hidden="true"></div>`).join('')}
    <div class="wr-top">
      <div class="wr-bars" aria-hidden="true">${list.map(() => '<i></i>').join('')}</div>
      <button type="button" class="wr-close" data-wr-close aria-label="Close Wrapped" title="Close">✕</button>
    </div>
    <div class="wr-stage" data-wr-stage aria-live="polite">${list.map(cardHtml).join('')}</div>
    <div class="wr-foot">
      <button type="button" class="wr-nav" data-wr-prev aria-label="Previous page">‹</button>
      <span class="wr-count" data-wr-count></span>
      <button type="button" class="wr-nav" data-wr-next aria-label="Next page">›</button>
    </div>`;

  const cardEls = [...el.querySelectorAll('.wr-card')];
  const bars = [...el.querySelectorAll('.wr-bars i')];
  const grounds = [...el.querySelectorAll('.wr-ground')];
  const stage = el.querySelector('[data-wr-stage]');
  let at = -1;

  const go = (i) => {
    const n = Math.max(0, Math.min(cardEls.length - 1, i));
    if (n === at) return at;
    at = n;
    cardEls.forEach((c, k) => {
      c.classList.toggle('is-on', k === n);
      c.classList.toggle('is-before', k < n);
      c.setAttribute('aria-hidden', k === n ? 'false' : 'true');
    });
    bars.forEach((b, k) => b.classList.toggle('is-done', k <= n));
    grounds.forEach((g, k) => g.classList.toggle('is-on', k === n % grounds.length));
    el.querySelector('[data-wr-count]').textContent = `${n + 1} / ${cardEls.length}`;
    el.querySelector('[data-wr-prev]').disabled = n === 0;
    el.querySelector('[data-wr-next]').disabled = n === cardEls.length - 1;
    el.dataset.at = String(n);
    return at;
  };
  const next = () => go(at + 1);
  const prev = () => go(at - 1);

  const onKey = (e) => {
    const k = e.key;
    // A button with the focus answers its own Enter and Space.
    const onButton = e.target && e.target.closest && e.target.closest('button');
    if (k === 'Escape') close();
    else if (k === 'ArrowRight' || k === 'PageDown' || ((k === ' ' || k === 'Enter') && !onButton)) next();
    else if (k === 'ArrowLeft' || k === 'PageUp') prev();
    else if (k === 'Home') go(0);
    else if (k === 'End') go(cardEls.length - 1);
    else if (k === 'Tab') return;
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  /* A swipe is a drag of SWIPE_PX or more, mostly sideways; the tap it would otherwise end in is dropped. */
  let down = null;
  let swiped = false;
  const onDown = (e) => {
    down = { x: e.clientX, y: e.clientY };
    swiped = false;
  };
  const onUp = (e) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    down = null;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped = true;
      if (dx < 0) next();
      else prev();
    }
  };
  const onClick = (e) => {
    if (e.target.closest('[data-wr-close]')) {
      close();
      return;
    }
    if (e.target.closest('[data-wr-prev]')) {
      prev();
      return;
    }
    if (e.target.closest('[data-wr-next]')) {
      next();
      return;
    }
    if (!e.target.closest('[data-wr-stage]')) return;
    if (swiped) {
      swiped = false;
      return;
    }
    const r = stage.getBoundingClientRect();
    if (e.clientX - r.left < r.width / 3) prev();
    else next();
  };

  function close() {
    if (open !== handle) return;
    open = null;
    window.removeEventListener('keydown', onKey, true);
    el.remove();
    if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true });
  }

  el.addEventListener('click', onClick);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', () => { down = null; });
  // In front of the game's own key listeners, which must not hear the arrows while this is up.
  window.addEventListener('keydown', onKey, true);

  document.body.appendChild(el);
  go(0);
  el.focus({ preventScroll: true });

  const handle = { el, count: cardEls.length, index: () => at, go, next, prev, close };
  open = handle;
  return handle;
}

export function wrappedOpen() {
  return open;
}
