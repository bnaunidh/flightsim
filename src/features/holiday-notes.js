/**
 * THE FRONT PAGE'S HOLIDAY SHELF (the owner, 2026-12-14: "give everyone 1000
 * credits as a gift, and make a flight sim wrapped thing").
 *
 * One shelf of notes under Fly, in the mount point ui/menus.js leaves for it
 * ([data-main-notes]), a row each:
 *
 *   THE GIFT     "A gift from Island Flight Sim: 1,000 credits" and OPEN. Once
 *                (./holiday/gift.js); it adds to the credits, not to the rank,
 *                repaints every credit readout and becomes a short thank-you.
 *                On offer for the decorations' season (Dec 1 to Jan 6),
 *                whatever the decorations' look setting says.
 *   WRAPPED      "Your 2026 Wrapped": the year in review (./holiday/wrapped-stats.js
 *                for the numbers; the pages are ./holiday/wrapped-ui.js, fetched
 *                when first opened). It stays, all year, on Rank & records.
 *   THE CABINS   "New for the holidays: the real 747 and A380 cabins". A note
 *                with a close button, and it stays closed.
 *
 * The Wrapped row and the cabins note follow the season AND the Holiday
 * decorations setting (Off is the game as it was, bar the gift). ?festive=1
 * puts all three up for the tests.
 *
 * It also keeps Wrapped's small log (time in the air, distance, the aircraft
 * and the map), which nothing in the game recorded before: a few additions a
 * frame while flying, saved every quarter of a minute and when a flight ends.
 *
 * Flash safety: nothing here moves by itself. No twinkle, no shimmer, no
 * blinking; the rows appear and stay (WCAG 2.3.1).
 */
import { registerExtension } from '../game/extensions.js';
import * as Prog from '../game/progression.js';
import { WORLD_MAP } from '../core/storage.js';
import { getAircraft } from '../aircraft/types.js';
import { MAPS } from '../world/maps.js';
import { loadBests, isButter } from '../ui/touchdown.js';
import { inSeason } from './festive.js';
import * as AchStore from './achievements/store.js';
import { ACHIEVEMENTS } from './achievements/data.js';
import { GIFT, giftState, giftClaimed, claimGift, seasonYear } from './holiday/gift.js';
import * as W from './holiday/wrapped-stats.js';

const NOTES_KEY = 'islandsim.holidaynotes.v1';
/** Seconds of flying between two saves of the log. */
const SAVE_EVERY = 15;

const H = {
  sim: null,
  shelf: null,
  more: null,
  today: null,
  forced: forcedByUrl(),
  thanks: false,
  warn: '',
  notes: loadNotes(),
  rec: null,
  flight: { airS: 0 },
  dirty: false,
  saveT: 0,
  pollT: 0,
  key: '',
  ui: null,
  opener: null,
};

function forcedByUrl() {
  try {
    return /[?&]festive=1\b/.test(location.search);
  } catch (e) {
    return false;
  }
}

function loadNotes() {
  try {
    const v = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    return {};
  }
}

function saveNotes() {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(H.notes));
  } catch (e) {
    /* a private window: closed for this visit only */
  }
}

const now = () => H.today || new Date();

/** The season, for the two rows that follow the Holiday decorations setting. */
function seasonOn(sim) {
  if (H.forced) return true;
  const setting = sim && sim.settings ? sim.settings.festive : 'auto';
  return setting !== 'off' && inSeason(now());
}

/** Which rows are up: { gift: 'offer' | 'thanks' | 'none', wrapped, cabins, year }. */
export function shelfState(sim = H.sim) {
  const p = sim && sim.prog;
  const g = giftState(p, now(), H.forced);
  const on = seasonOn(sim);
  return {
    // The thank-you is for the visit it was opened in; after that the row is simply gone.
    gift: g === 'offer' ? 'offer' : g === 'thanks' && H.thanks && !H.notes.thanks ? 'thanks' : 'none',
    wrapped: on,
    cabins: on && !H.notes.cabins,
    year: seasonYear(now()),
  };
}

/* ------------------------------------------------------------------ */
/* The shelf                                                           */
/* ------------------------------------------------------------------ */

const ICON = {
  gift: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="10" width="17" height="10.5" rx="1"/><rect x="2.5" y="6.5" width="19" height="3.5" rx="1"/><path d="M12 6.5v14M12 6.5c-1.2-3.6-5.6-3.6-5 0M12 6.5c1.2-3.6 5.6-3.6 5 0"/></svg>',
  wrapped: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3M3 7v10M21 7v10"/></svg>',
  cabins: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v9a3 3 0 0 0 3 3h6M7 9h6a3 3 0 0 1 3 3v4M6 20h12M10 16v4M16 16v4"/></svg>',
};
const CLOSE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function injectStyle() {
  if (document.getElementById('holiday-notes-style')) return;
  const st = document.createElement('style');
  st.id = 'holiday-notes-style';
  // The xmas-ui lane's tokens (--fest-* on .festive) when they are there; these when they are not.
  st.textContent = `
.main-notes { --hn-red: var(--fest-red, #b5121b); --hn-green: var(--fest-green, #1e4a2b); --hn-gold: var(--fest-gold, #e9c46a); --hn-snow: var(--fest-snow, #f7f3ea);
  display: flex; flex-direction: column; min-width: 0; border-radius: var(--r-2, 10px); overflow: hidden;
  background: var(--sign-black, #14161a); color: var(--text, #f2f4f7); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32); }
.main-notes[hidden] { display: none; }
.hn-note { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 10px 8px 12px; border-left: 4px solid transparent; }
.hn-note + .hn-note { border-top: 1px solid rgba(255, 255, 255, 0.1); }
.hn-note.is-gift { border-left-color: var(--hn-red); background: linear-gradient(90deg, rgba(181, 18, 27, 0.22), rgba(181, 18, 27, 0) 70%); }
.hn-note.is-wrapped { border-left-color: var(--hn-gold); }
.hn-note.is-cabins { border-left-color: var(--hn-green); }
.hn-icon { flex: none; width: 30px; display: grid; place-items: center; color: var(--hn-gold); }
.hn-body { display: flex; flex-direction: column; gap: 2px; flex: 1 1 0; min-width: 0; }
.hn-body strong { font-size: 15.5px; line-height: 1.2; font-weight: 700; }
.hn-body em { font-style: normal; font-size: 13px; line-height: 1.3; color: var(--text-dim, #b8c0cc); }
.hn-go { flex: none; min-height: 44px; min-width: 76px; padding: 8px 16px; border: 0; border-radius: var(--r-2, 10px); cursor: pointer;
  font: 700 15px/1 var(--mono, ui-monospace, monospace); letter-spacing: 0.04em; text-transform: uppercase; background: var(--hn-gold); color: #14161a; }
.hn-go.is-big { min-height: 48px; min-width: 96px; font-size: 17px; background: var(--hn-snow); }
.hn-go.is-quiet { background: rgba(255, 255, 255, 0.1); color: var(--text, #f2f4f7); }
.hn-go:focus-visible, .hn-x:focus-visible, .hn-more:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.hn-x { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border: 0; border-radius: var(--r-2, 10px); cursor: pointer;
  background: transparent; color: var(--text-dim, #b8c0cc); }
.hn-x:hover, .hn-x:active { background: rgba(255, 255, 255, 0.1); color: #fff; }
.hn-warn { color: var(--hn-gold); }
.hn-more { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; margin: 12px 0 0; padding: 8px 14px; border: 0; border-left: 4px solid #e9c46a;
  border-radius: var(--r-2, 10px); cursor: pointer; text-align: left; font: inherit; background: var(--sign-black, #14161a); color: var(--text, #f2f4f7); }
.hn-more .hn-icon { color: #e9c46a; }
.hn-more .hn-chev { flex: none; margin-left: auto; font: 700 20px/1 var(--mono, monospace); color: #e9c46a; }
@media (max-width: 620px) {
  .hn-note { gap: 10px; padding: 8px 8px 8px 10px; }
  .hn-icon { width: 26px; }
  .hn-body strong { font-size: 14.5px; }
  .hn-go { min-width: 64px; padding: 8px 12px; }
}
@media (max-height: 460px) {
  .hn-note { min-height: 52px; padding: 4px 8px; }
  .hn-body em { display: none; }
}`;
  document.head.appendChild(st);
}

function mount(sim) {
  const main = sim.menus && sim.menus.screens && sim.menus.screens.main;
  if (!main) return null;
  let m = main.querySelector('[data-main-notes]');
  if (!m) {
    // A front page without the mount point: under the Continue card, where menus.js would have put it.
    m = document.createElement('div');
    m.className = 'main-notes';
    m.setAttribute('data-main-notes', '');
    const after = main.querySelector('[data-resume]');
    if (after && after.parentNode) after.parentNode.insertBefore(m, after.nextSibling);
    else main.appendChild(m);
  }
  return m;
}

function row(kind, icon, title, sub, tail) {
  return `<div class="hn-note is-${kind}" data-note="${kind}">
    <span class="hn-icon">${ICON[icon]}</span>
    <span class="hn-body"><strong>${title}</strong>${sub ? `<em>${sub}</em>` : ''}</span>
    ${tail}
  </div>`;
}

const closeBtn = (what, label) => `<button type="button" class="hn-x" data-note-close="${what}" aria-label="${label}" title="${label}">${CLOSE}</button>`;

function render(sim = H.sim) {
  if (!sim || !H.shelf) return;
  const st = shelfState(sim);
  const credits = GIFT.credits.toLocaleString('en-GB');
  const rows = [];
  if (st.gift === 'offer') {
    rows.push(row('gift', 'gift', `A gift from Island Flight Sim: ${credits} credits`, 'Happy holidays, and thank you for flying with us.',
      '<button type="button" class="hn-go is-big" data-gift-open>Open</button>'));
  } else if (st.gift === 'thanks') {
    rows.push(row('gift', 'gift', `Thank you. ${credits} credits are yours.`,
      H.warn ? `<span class="hn-warn">${H.warn}</span>` : 'Spend them on an aircraft in the hangar.',
      `<button type="button" class="hn-go is-quiet" data-note-goto="hangar">Hangar</button>${closeBtn('thanks', 'Close this note')}`));
  }
  if (st.wrapped) {
    rows.push(row('wrapped', 'wrapped', `Your ${st.year} Wrapped`, 'Your year in the air, a page at a time.',
      '<button type="button" class="hn-go" data-wrapped-open>View</button>'));
  }
  if (st.cabins) {
    rows.push(row('cabins', 'cabins', 'New for the holidays: the real 747 and A380 cabins',
      'Fly as a passenger in one, or as the pilot: SYSTEMS, then WALK THE CABIN, on the ground.',
      closeBtn('cabins', 'Close this note')));
  }
  H.shelf.innerHTML = rows.join('');
  H.shelf.hidden = rows.length === 0;
  if (H.more) {
    H.more.querySelector('[data-more-wrapped-title]').textContent = `Your ${st.year} Wrapped`;
  }
  H.key = stateKey(sim);
}

/** What the shelf was last drawn for: redrawn only when this changes. */
function stateKey(sim) {
  const d = now();
  const p = sim && sim.prog;
  return [sim && sim.settings ? sim.settings.festive : '', d.getFullYear(), d.getMonth(), d.getDate(), giftClaimed(p) ? 1 : 0, H.thanks ? 1 : 0, H.notes.thanks ? 1 : 0, H.notes.cabins ? 1 : 0].join('|');
}

function openGift(sim) {
  const p = sim.prog;
  if (!p) return;
  // Another tab may have opened it since this one loaded: the saved copy decides.
  const saved = Prog.load();
  if (giftClaimed(saved) && !giftClaimed(p)) {
    p.gifts = { ...(p.gifts || {}), ...saved.gifts };
    p.credits = Math.max(Number(p.credits) || 0, Number(saved.credits) || 0);
    if (sim.menus.syncProgression) sim.menus.syncProgression(p);
    render(sim);
    return;
  }
  const res = claimGift(p, { date: now(), forced: H.forced, save: Prog.save });
  if (!res.ok) {
    render(sim);
    return;
  }
  H.thanks = true;
  H.warn = res.warn || '';
  // The bar's pill, the hangar's rank card and Rank & records all repaint from here.
  if (sim.menus.syncProgression) sim.menus.syncProgression(p);
  render(sim);
  const again = H.shelf.querySelector('[data-note="gift"] button');
  if (again) again.focus({ preventScroll: true });
}

function onShelfClick(sim, e) {
  const t = e.target.closest('button');
  if (!t) return;
  e.stopPropagation();
  if (t.hasAttribute('data-gift-open')) openGift(sim);
  else if (t.hasAttribute('data-wrapped-open')) openWrapped(sim, t);
  else if (t.dataset.noteGoto) sim.menus.show(t.dataset.noteGoto);
  else if (t.dataset.noteClose) {
    H.notes[t.dataset.noteClose] = true;
    saveNotes();
    render(sim);
  }
}

/* ------------------------------------------------------------------ */
/* Wrapped                                                             */
/* ------------------------------------------------------------------ */

function aircraftName(id) {
  const a = getAircraft(id);
  return a && a.id === id ? a.name : null;
}

function mapName(id) {
  if (id === WORLD_MAP) return 'The World Map';
  const m = MAPS.find((x) => x.id === id);
  return m ? m.name : null;
}

/** Everything the story is read from, gathered now. */
export function wrappedSources(sim = H.sim, year = seasonYear(now())) {
  const p = (sim && sim.prog) || Prog.load();
  const store = AchStore.load();
  return {
    year,
    progress: sim && sim.progress,
    prog: p,
    rank: Prog.rankFor(p),
    next: Prog.nextRank(p),
    bought: (p.unlocked || []).filter((id) => Prog.costOf(id) > 0).length,
    fleet: (p.unlocked || []).length,
    ach: { unlocked: store.unlocked, counts: store.counts, list: ACHIEVEMENTS.filter((a) => !a.later).map((a) => ({ id: a.id, name: a.name })) },
    bests: loadBests(),
    rec: H.rec,
    aircraftName,
    mapName,
    isButter,
  };
}

export function wrappedCards(sim = H.sim, year) {
  return W.buildWrapped(wrappedSources(sim, year));
}

/** The pages (./holiday/wrapped-ui.js), fetched the first time they are asked for. */
export function loadWrappedUi() {
  if (!H.ui) H.ui = import('./holiday/wrapped-ui.js');
  return H.ui;
}

export async function openWrapped(sim = H.sim, opener = null) {
  if (!sim) return null;
  flush();
  const year = seasonYear(now());
  const ui = await loadWrappedUi();
  return ui.openWrapped({ year, cards: wrappedCards(sim, year), opener });
}

/** The way back in, all year: a row on Rank & records, under the rank card. */
function addMoreEntry(sim) {
  const more = sim.menus && sim.menus.screens && sim.menus.screens.more;
  if (!more || more.querySelector('[data-more-wrapped]')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'hn-more';
  b.setAttribute('data-more-wrapped', '');
  b.innerHTML = `<span class="hn-icon">${ICON.wrapped}</span>
    <span class="hn-body"><strong data-more-wrapped-title>Your Wrapped</strong><em>Your year in the air, a page at a time</em></span>
    <span class="hn-chev" aria-hidden="true">›</span>`;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    openWrapped(sim, b);
  });
  const card = more.querySelector('.rank-card');
  if (card && card.parentNode) card.parentNode.insertBefore(b, card.nextSibling);
  else more.appendChild(b);
  H.more = b;
}

/* ------------------------------------------------------------------ */
/* The log                                                             */
/* ------------------------------------------------------------------ */

function flush() {
  if (!H.dirty || !H.rec) return;
  H.dirty = false;
  H.saveT = 0;
  W.saveRec(H.rec);
}

registerExtension({
  id: 'holiday-notes',

  install(sim) {
    H.sim = sim;
    H.rec = W.loadRec();
    injectStyle();
    H.shelf = mount(sim);
    if (H.shelf) H.shelf.addEventListener('click', (e) => onShelfClick(sim, e));
    addMoreEntry(sim);
    render(sim);
    // A tab closed mid-flight keeps what it flew.
    window.addEventListener('pagehide', flush);
  },

  /** A flight has started: one more in this year's log (a boat or a van is not a flight). */
  startMode(sim, mode) {
    if (mode === 'drive' || !H.rec) return;
    W.noteFlight(H.rec, now(), H.flight);
    H.dirty = true;
  },

  /** While flying: the time, the distance, the aircraft and the map. */
  update(sim, dt) {
    const ac = sim.aircraft;
    if (!ac || !H.rec || sim.mode === 'drive') return;
    const counted = W.tick(H.rec, now(), {
      dt,
      airborne: !ac.onGround && !ac.crashed,
      speedMs: ac.groundSpeed,
      altM: ac.pos ? ac.pos.y : 0,
      plane: sim.aircraftType && sim.aircraftType.id,
      map: sim.settings && sim.settings.map,
    }, H.flight);
    if (counted) H.dirty = true;
    if (!H.dirty) return;
    H.saveT += dt;
    if (H.saveT >= SAVE_EVERY) flush();
  },

  /** Back at the menu: keep the log, and the shelf is right for whatever changed while flying. */
  stop(sim) {
    flush();
    render(sim);
  },

  /** On the front page, once a second: the setting, the day, the save. Redrawn only when one of them changed. */
  backdrop(sim, dt) {
    H.pollT -= dt || 0;
    if (H.pollT > 0) return;
    H.pollT = 1;
    if (stateKey(sim) !== H.key) render(sim);
  },
});

/** For the tests and the console. */
export function holidayDebug() {
  return {
    state: () => shelfState(H.sim),
    shelf: H.shelf,
    rec: () => H.rec,
    forced: H.forced,
    /** Pretend it is another day, or null for the device's clock. */
    setToday(date) {
      H.today = date || null;
      render(H.sim);
    },
    setForced(v) {
      H.forced = !!v;
      render(H.sim);
    },
    /** As if the page had just been loaded: nothing closed, no thank-you showing. */
    resetNotes() {
      H.notes = {};
      H.thanks = false;
      H.warn = '';
      saveNotes();
      render(H.sim);
    },
    render: () => render(H.sim),
    flush,
    open: (opener) => openWrapped(H.sim, opener),
    cards: (year) => wrappedCards(H.sim, year),
  };
}
