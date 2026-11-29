/**
 * The co-pilot's card (features/copilot): one card down the HUD's right-hand
 * column (ui/hud-stack.js, with the mission panels), drawn with the radio
 * card's own classes (.ps-card, .ps-head, .ps-grid, .ps-btn, .ps-note:
 * features/pilot-systems.js) so it is the v81.4 HUD's look, font and sizes.
 *
 *   CO-PILOT                    CAPTAIN FLYING | YOU FLY
 *   what the aeroplane is doing now
 *   the job the captain asked for, how to do it, and a bar for the time left
 *   [ I HAVE CONTROL ]          the key (3) or a tap; YOU HAVE CONTROL back
 *   [ ✓ next checklist line ]   only while a checklist is being read
 *   co-pilot score
 *
 * Nothing on it blinks or flashes (Reduce flashing, WCAG 2.3.1): the time bar
 * shrinks steadily and a lit button is the sheets' steady .is-on.
 */

const CSS = `
.ps-card.cop-card { width: 214px; }
.cop-doing { font-size: 11px; color: var(--text-dim, #9fb2cc); margin: -2px 0 6px; }
.cop-task { margin: 0 0 6px; padding: 6px 8px; border-radius: 9px; background: rgba(255,255,255,.05); border: 1px solid rgba(140,180,230,.18); }
.cop-task[hidden] { display: none; }
.cop-task b { display: block; font-size: 12.5px; line-height: 1.2; color: var(--text, #eaf1fb); }
.cop-task small { display: block; margin-top: 2px; font-size: 10.5px; font-weight: 600; color: #bfe6ff; }
.cop-time { margin-top: 5px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.1); overflow: hidden; }
.cop-time i { display: block; height: 100%; background: rgba(124,199,255,.8); }
.cop-list { margin: 4px 0 0; padding: 0; list-style: none; font-size: 10.5px; line-height: 1.35; color: var(--text-dim, #9fb2cc); }
.cop-list li.is-done { color: #bfe6ff; }
.cop-list li.is-done::before { content: '✓ '; }
.cop-list li.is-next { color: var(--text, #eaf1fb); }
.cop-card .ps-btn[hidden] { display: none; }
@media (max-width: 700px) { .ps-card.cop-card { width: 190px; } }
@media (max-height: 560px) { .cop-list { display: none; } }
`;

const U = { el: null, parts: null, key: '' };

function addCss() {
  if (document.getElementById('cop-css')) return;
  const s = document.createElement('style');
  s.id = 'cop-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** Build the card (once) and put it in the HUD's right-hand stack. `on`: { control(), check() }. */
export function buildCard(sim, on) {
  if (typeof document === 'undefined') return null;
  addCss();
  if (!U.el) {
    const el = document.createElement('div');
    el.className = 'ps-card cop-card';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Co-pilot');
    el.innerHTML = '<div class="ps-head"><span>CO-PILOT</span><b class="cop-who">CAPTAIN FLYING</b></div>'
      + '<div class="cop-doing"></div>'
      + '<div class="cop-task" hidden><b></b><small></small><ul class="cop-list"></ul><div class="cop-time"><i></i></div></div>'
      + '<div class="ps-grid">'
      + '<button class="ps-btn is-wide" type="button" data-cop-check hidden>CHECKED<small></small></button>'
      + '<button class="ps-btn is-wide" type="button" data-cop-control>I HAVE CONTROL<small></small></button>'
      + '</div>'
      + '<div class="ps-note cop-score"></div>';
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      if (b.hasAttribute('data-cop-control') && U.on) U.on.control();
      else if (b.hasAttribute('data-cop-check') && U.on) U.on.check();
    });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    U.el = el;
    U.parts = {
      who: el.querySelector('.cop-who'),
      doing: el.querySelector('.cop-doing'),
      task: el.querySelector('.cop-task'),
      title: el.querySelector('.cop-task b'),
      hint: el.querySelector('.cop-task small'),
      list: el.querySelector('.cop-list'),
      time: el.querySelector('.cop-time i'),
      check: el.querySelector('[data-cop-check]'),
      control: el.querySelector('[data-cop-control]'),
      score: el.querySelector('.cop-score'),
    };
  }
  U.on = on;
  const stack = sim && sim.hud && sim.hud.stack;
  if (stack && typeof stack.add === 'function' && stack.el) {
    if (U.el.parentNode !== stack.el) stack.add(U.el, { prio: 1.05, id: 'copilot', chip: false, keep: true });
  } else if (!U.el.parentNode) {
    (sim.hud && sim.hud.wrap ? sim.hud.wrap : document.body).appendChild(U.el);
  }
  U.el.classList.add('is-shown');
  U.key = '';
  return U.el;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Write what changed. `v`: { you, doing, task: { title, hint, frac, items?, at? } | null,
 * control: [name, small], score }.
 */
export function syncCard(v) {
  const P = U.parts;
  if (!P) return;
  const t = v.task;
  const key = `${v.you}|${v.doing}|${t ? `${t.title}|${t.hint}|${t.at}` : ''}|${v.control.join('|')}|${v.score}`;
  if (key !== U.key) {
    U.key = key;
    P.who.textContent = v.you ? 'YOU FLY' : 'CAPTAIN FLYING';
    P.who.classList.toggle('is-on', !!v.you);
    P.doing.textContent = v.doing || '';
    P.task.hidden = !t;
    if (t) {
      P.title.textContent = t.title;
      P.hint.textContent = t.hint || '';
      if (t.items) {
        P.list.innerHTML = t.items.map((s, i) => `<li class="${i < t.at ? 'is-done' : i === t.at ? 'is-next' : ''}">${esc(s)}</li>`).join('');
        P.list.hidden = false;
      } else {
        P.list.innerHTML = '';
        P.list.hidden = true;
      }
    }
    const checking = !!(t && t.items && t.at < t.items.length);
    P.check.hidden = !checking;
    if (checking) {
      P.check.firstChild.textContent = `✓ ${t.items[t.at].split(' — ')[0].toUpperCase()}`;
      P.check.querySelector('small').textContent = t.items[t.at].split(' — ')[1] || 'checked';
      P.check.classList.add('is-on');
      P.check.setAttribute('aria-label', `Checked: ${t.items[t.at]}`);
    }
    P.control.firstChild.textContent = v.control[0];
    P.control.querySelector('small').textContent = v.control[1];
    P.control.setAttribute('aria-label', v.control[0]);
    P.score.textContent = v.score || '';
  }
  if (t && Number.isFinite(t.frac)) P.time.style.width = `${Math.round(Math.max(0, Math.min(1, t.frac)) * 100)}%`;
}

export function removeCard(sim) {
  const stack = sim && sim.hud && sim.hud.stack;
  if (U.el && stack && typeof stack.remove === 'function' && U.el.parentNode === stack.el) stack.remove(U.el);
  if (U.el) {
    U.el.classList.remove('is-shown');
    if (U.el.parentNode) U.el.parentNode.removeChild(U.el);
  }
  U.on = null;
  U.key = '';
}

/** For the tests. */
export const cardEl = () => U.el;
