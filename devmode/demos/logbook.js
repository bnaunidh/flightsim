/**
 * DEMO — the pilot logbook. Every flight is written down by itself: the date,
 * the aircraft, from → to, the block time, the landing score, day or night,
 * and notes (a go-around, a crosswind, a bounce, a crash). Totals at the top,
 * milestone badges under them. localStorage only (ifs-demo-logbook); the
 * career demo reads its hours from here.
 *
 * Only while the Demos flag is on — a normal player's flights are not logged.
 */
import { load, store, esc, dayKey, typeName, UI, screen, setHtml, DEG, KT, worldAirports } from './kit.js';
import { EVENTS } from '../../src/aircraft/physics.js';
import { MAP } from '../../src/world/terrain.js';
import { RUNWAY } from '../../src/world/airport.js';

const KEY = 'logbook';
const blank = () => ({ v: 1, entries: [], badges: {} });
export const HEAVIES = new Set(['b747', 'a380', 'b777', 'b787', 'a350', 'an225', 'c5', 'c17', 'dreamlifter', 'belugaxl', 'b52', 'af1', 'concorde']);

export const BADGES = [
  { id: 'first', name: 'First entry', line: 'Log your first flight', test: (t) => t.flights >= 1 },
  { id: 'night', name: 'First night landing', line: 'Land in the dark', test: (t) => t.nightLandings >= 1 },
  { id: 'cross', name: 'Crosswind', line: 'Land with 10 kt or more across', test: (t) => t.crosswind >= 1 },
  { id: 'butter', name: 'Butter', line: 'A landing scored 90 or more', test: (t) => t.best >= 90 },
  { id: 'heavy', name: 'First heavy jet', line: 'Fly a 747, 777, 787, A350, A380 or bigger', test: (t) => t.heavy >= 1 },
  { id: 'sr71', name: 'Blackbird', line: 'Your first SR-71 flight', test: (t) => t.sr71 >= 1 },
  { id: 'ten-landings', name: '10 landings', line: 'Ten landings in the book', test: (t) => t.landings >= 10 },
  { id: 'hours1', name: 'First hour', line: 'One hour of block time', test: (t) => t.hours >= 1 },
  { id: 'hours10', name: '10 hours', line: 'Ten hours of block time', test: (t) => t.hours >= 10 },
];

const L = { sim: null, cur: null, book: null, bound: false, onBadge: null };

export function book() {
  if (!L.book) L.book = load(KEY, blank);
  return L.book;
}
function saveBook() {
  store(KEY, book());
}

export function totals(b = book()) {
  const t = { flights: 0, hours: 0, landings: 0, nightLandings: 0, crosswind: 0, best: 0, heavy: 0, sr71: 0 };
  for (const e of b.entries) {
    t.flights++;
    t.hours += (e.blockMin || 0) / 60;
    t.landings += e.landings || 0;
    if (e.night) t.nightLandings += e.landings || 0;
    if ((e.notes || []).some((n) => /crosswind/.test(n)) && e.landings) t.crosswind++;
    if (e.score != null) t.best = Math.max(t.best, e.score);
    if (HEAVIES.has(e.type)) t.heavy++;
    if (e.type === 'sr71') t.sr71++;
  }
  return t;
}

/** Where the aircraft is: the World Map's nearest field, else this map's. */
function placeName(sim, pos) {
  const wm = sim.worldPreview && sim.worldPreview.active && sim.worldPreview.active();
  if (wm) {
    let best = null;
    let d = Infinity;
    for (const a of worldAirports(sim)) {
      const dd = Math.hypot(a.x - pos.x, a.z - pos.z);
      if (dd < d) {
        d = dd;
        best = a;
      }
    }
    if (best && d < 6000) return best.code || best.name;
    return 'At sea';
  }
  const near = Math.hypot(pos.x - (RUNWAY.cx ?? 0), pos.z - (RUNWAY.cz ?? 0)) < (RUNWAY.length || 1200) / 2 + 3000;
  return near ? (MAP && MAP.name) || 'Field' : `Near ${(MAP && MAP.name) || 'the field'}`;
}

/* ---- watching the flight ---- */

export function bindLogbook(sim, onBadge) {
  L.sim = sim;
  L.onBadge = onBadge;
  if (L.bound || !sim.aircraft || !sim.aircraft.on) return;
  L.bound = true;
  const ac = sim.aircraft;
  ac.on(EVENTS.LIFTOFF, () => {
    const c = L.cur;
    if (!c) return;
    c.airborne = true;
    c.minAgl = Infinity;
    c.sinceLift = 0;
  });
  ac.on(EVENTS.TOUCHDOWN, (g) => {
    const c = L.cur;
    if (!c || !g) return;
    if (g.bounce) {
      if (!c.notes.includes('bounced')) c.notes.push('bounced');
      return;
    }
    c.landings++;
    c.lastScore = g.score;
    c.best = Math.max(c.best ?? 0, g.score || 0);
    c.to = placeName(sim, ac.pos);
    const w = sim.weather;
    if (w && w.isNight) c.nightLandings++;
    // The wind across the runway, the way the tower reads it out.
    const hdg = Number.isFinite(ac.heading) ? ac.heading : (RUNWAY.headingDeg ?? 90);
    const across = w ? Math.abs((w.windSpeedKts || 0) * Math.sin(((w.windDirDeg || 0) - hdg) * DEG)) : 0;
    if (across >= 10) c.notes.push(`crosswind ${Math.round(across)} kt`);
    if (g.crashed) c.notes.push('crashed on landing');
  });
  ac.on(EVENTS.CRASH, () => {
    if (L.cur && !L.cur.notes.includes('crashed')) L.cur.notes.push('crashed');
  });
}

export function logStart(sim, mode, opts) {
  logEnd(sim, 'restart');
  if (mode !== 'free' && mode !== 'mission' && mode !== 'tutorial') return;
  const ac = sim.aircraft;
  const def = sim.runner && sim.runner.def;
  L.cur = {
    date: dayKey(),
    at: Date.now(),
    type: sim.aircraftType ? sim.aircraftType.id : (opts && opts.aircraft) || 'skylark',
    from: ac ? placeName(sim, ac.pos) : '',
    to: '',
    sec: 0,
    airborne: !!(ac && !ac.onGround),
    landings: 0,
    nightLandings: 0,
    best: null,
    lastScore: null,
    notes: [],
    what: def && def.name && def.id !== 'free' ? def.name : mode === 'free' ? 'Free Flight' : '',
    night: !!(sim.weather && sim.weather.isNight),
    minAgl: Infinity,
    sinceLift: 0,
    spectator: !!(def && (def.demoKind === 'spectator' || def.demoKind === 'airport-watch')),
  };
}

export function logTick(sim, dt) {
  const c = L.cur;
  const ac = sim.aircraft;
  if (!c || !ac || sim.state !== 'flying') return;
  // Block time: from the start to the stop with the engine running or moving (game time, so the warp counts).
  if (ac.engineOn || ac.groundSpeed > 1 || !ac.onGround) c.sec += dt;
  if (!ac.onGround) {
    c.sinceLift += dt;
    if (sim.weather && sim.weather.isNight) c.night = true;
    // A go-around: down low near a field, then climbing away without touching.
    const agl = ac.agl || 0;
    if (c.sinceLift > 45) c.minAgl = Math.min(c.minAgl, agl);
    if (c.minAgl < 60 && agl > 180) {
      c.notes.push('go-around');
      c.minAgl = Infinity;
    }
  }
}

/** Close the open entry; written only if it was a flight (in the air, or landed). */
export function logEnd(sim, why) {
  const c = L.cur;
  L.cur = null;
  if (!c || c.spectator) return null;
  if (!c.airborne && !c.landings) return null;
  const minutes = Math.max(1, Math.round(c.sec / 60));
  const notes = [...new Set(c.notes)];
  const e = {
    date: c.date, type: c.type, name: typeName(c.type), from: c.from, to: c.to || (c.airborne ? 'In the air' : c.from),
    blockMin: minutes, landings: c.landings, night: c.night, score: c.best, notes, what: c.what,
  };
  const b = book();
  const before = new Set(Object.keys(b.badges));
  b.entries.unshift(e);
  b.entries = b.entries.slice(0, 400);
  const t = totals(b);
  const fresh = [];
  for (const bd of BADGES) {
    if (!before.has(bd.id) && bd.test(t)) {
      b.badges[bd.id] = e.date;
      fresh.push(bd);
    }
  }
  saveBook();
  if (fresh.length && L.onBadge) L.onBadge(fresh);
  if (UI.screens['demo-logbook'] && !UI.screens['demo-logbook'].hidden) renderLogbook();
  return e;
}

/* ---- the page ---- */

export function buildLogbookScreen() {
  const s = screen('demo-logbook', 'Pilot logbook', `
    <p class="hint">Every flight is written in here by itself while Demos are on: Free Flight, missions, the demos. Kept on this device only.</p>
    <div class="dm-totals" data-log-totals></div>
    <h3 class="fail-heading">Milestones</h3>
    <div class="dm-badges" data-log-badges></div>
    <h3 class="fail-heading">Flights</h3>
    <div class="board" data-log-list></div>
    <div class="dm-row"><button class="ghost" type="button" data-log-clear>Clear the logbook</button></div>`);
  s.addEventListener('click', (e) => {
    const b = e.target.closest('[data-log-clear]');
    if (!b) return;
    if (b.dataset.armed !== '1') {
      b.dataset.armed = '1';
      b.textContent = 'Tap again to clear every entry';
      return;
    }
    L.book = blank();
    saveBook();
    b.dataset.armed = '';
    b.textContent = 'Clear the logbook';
    renderLogbook();
  });
  return s;
}

export function renderLogbook() {
  const s = UI.screens['demo-logbook'];
  if (!s) return;
  const b = book();
  const t = totals(b);
  setHtml(s.querySelector('[data-log-totals]'), [
    ['Hours', t.hours.toFixed(1)], ['Flights', t.flights], ['Landings', t.landings], ['Night landings', t.nightLandings], ['Best landing', t.best ? `${t.best}/100` : '—'],
  ].map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join(''));
  setHtml(s.querySelector('[data-log-badges]'), BADGES.map((bd) => {
    const on = b.badges[bd.id];
    return `<div class="dm-badge ${on ? 'is-on' : 'is-off'}" data-badge="${bd.id}"><b>${on ? '★' : '☆'} ${esc(bd.name)}</b><small>${on ? `Earned ${esc(on)}` : esc(bd.line)}</small></div>`;
  }).join(''));
  setHtml(s.querySelector('[data-log-list]'), b.entries.length
    ? b.entries.slice(0, 60).map((e) => `<div class="board-row dm-log" data-log-entry><span class="board-date">${esc(e.date)}</span><span class="board-name"><b>${esc(e.from)} → ${esc(e.to)}</b> · ${esc(e.name)}${e.what ? ` · ${esc(e.what)}` : ''}<br><span class="board-date">${e.blockMin} min · ${e.landings} landing${e.landings === 1 ? '' : 's'} · ${e.night ? 'night' : 'day'}${e.notes.length ? ` · ${esc(e.notes.join(', '))}` : ''}</span></span><span class="board-score">${e.score != null ? `${e.score}/100` : '—'}</span><span class="board-date">${e.night ? '☾' : '☀'}</span></div>`).join('')
    : '<p class="hint">No flights yet. Fly anything — it is written here when you stop or go back to the menu.</p>');
}

export function _logState() {
  return { cur: L.cur ? { ...L.cur } : null, book: book() };
}
