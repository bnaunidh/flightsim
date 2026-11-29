/**
 * DEMO — the daily challenge ("a demo of daily challenges").
 *
 * One challenge a day, the same for everybody on that date: the date is
 * hashed (kit.js hash32) into a pick from TEMPLATES and the day's wind. Each is
 * flown on the game's own mission runner and scored by its own landing grade
 * (a hidden mission: runway approaches and circuits on a field's map, or an
 * A → B leg on the World Map). Your best per day is kept on this device. No
 * leaderboard (the owner: not needed). Today's pays a few real credits, once
 * a day; any other day picked with the arrows is practice.
 */
import {
  UI, screen, card, esc, load, store, dayKey, hash32, rng, typeName, approachSpawn, windOffRunway, flyMission, flyRoute,
  debrief, payCredits, hhmm, hourPick, setHtml, airportOf, legKm, blockMinutes,
} from './kit.js';
import { landedAndStopped, RUNWAY_START } from '../../src/game/missions.js';
import { MAPS } from '../../src/world/maps.js';

export const DAILY_PAY = 60;
const KEY = 'daily';
const blank = () => ({ v: 1, best: {}, paidOn: null, tries: {} });

const SKY = { clear: 'Clear', cloudy: 'Cloudy', rainy: 'Rain', stormy: 'Storm' };

/* kind: approach (on a long final, land and stop), circuit (take off, 1,000 ft, land), route (World Map A → B). */
export const TEMPLATES = [
  { kind: 'approach', map: 'airbase', aircraft: 'sr71', hour: 13, condition: 'clear', wind: [16, 24], cross: 75, title: 'Land the SR-71 at Ironhead in a crosswind' },
  { kind: 'route', from: 'aldermere', to: 'marram', aircraft: 'q400', hour: 22, condition: 'clear', wind: [6, 12], title: 'Gateway → Longbank at night in the Q400' },
  { kind: 'approach', map: 'northwatch', aircraft: 'b747', hour: 23, condition: 'cloudy', wind: [10, 18], cross: 30, title: 'A 747 into Northwatch at night' },
  { kind: 'circuit', map: 'kestrel', aircraft: 'skylark', hour: 11, condition: 'rainy', wind: [14, 20], cross: 50, title: 'A circuit at Kestrel in the rain' },
  { kind: 'approach', map: 'gateway', aircraft: 'a320', hour: 18.5, condition: 'rainy', wind: [12, 20], cross: 40, title: 'Gateway at sunset in an A320, rain on the screen' },
  { kind: 'route', from: 'haven', to: 'farhold', aircraft: 'b737', hour: 10, condition: 'cloudy', wind: [8, 16], title: 'Haven → Cutter Bay in the 737' },
  { kind: 'approach', map: 'nunatak', aircraft: 'c17', hour: 14, condition: 'cloudy', wind: [14, 22], cross: 80, title: 'The C-17 onto Nunatak\'s ice in a crosswind' },
  { kind: 'circuit', map: 'drovers', aircraft: 'skylark', hour: 19, condition: 'clear', wind: [4, 9], cross: 20, title: 'A sunset circuit at Drover\'s Flat' },
  { kind: 'approach', map: 'airbase', aircraft: 'f22', hour: 2, condition: 'clear', wind: [5, 12], cross: 25, title: 'The F-22 home to Ironhead at night' },
  { kind: 'route', from: 'haven', to: 'tern', aircraft: 'skylark', hour: 18.8, condition: 'clear', wind: [6, 12], title: 'Haven → Harrier Flats at sunset in the Skylark' },
  { kind: 'approach', map: 'kestrel', aircraft: 'q400', hour: 9, condition: 'clear', wind: [14, 20], cross: 70, title: 'The Q400 into Kestrel\'s short runway, crosswind' },
  { kind: 'route', from: 'farhold', to: 'frigate', aircraft: 'a320', hour: 15, condition: 'cloudy', wind: [10, 18], title: 'Cutter Bay → Coral Lagoon in the A320' },
];

const D = { sim: null, day: null };

const data = () => load(KEY, blank);
const parseDay = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const shiftDay = (k, n) => {
  const d = parseDay(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
const niceDay = (k) => parseDay(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** The challenge of a date: deterministic, from the date alone. */
export function challengeFor(key) {
  const seed = hash32(`ifs-daily:${key}`);
  const t = TEMPLATES[seed % TEMPLATES.length];
  const r = rng(seed);
  const windKts = Math.round(t.wind[0] + r() * (t.wind[1] - t.wind[0]));
  const crossSign = r() < 0.5 ? -1 : 1;
  return { key, ...t, windKts, crossSign, index: seed % TEMPLATES.length };
}

function mapName(id) {
  const m = MAPS.find((x) => x.id === id);
  return m ? m.name : id;
}

function goalLine(c, sim) {
  if (c.kind === 'route') {
    const A = airportOf(sim, c.from);
    const B = airportOf(sim, c.to);
    const km = A && B ? legKm(A, B) : 0;
    return `Fly ${A ? A.name : c.from} → ${B ? B.name : c.to} (${km.toFixed(0)} km), land and stop. Par ${A && B ? blockMinutes(km, c.aircraft) : '—'} min.`;
  }
  if (c.kind === 'circuit') return `Take off from ${mapName(c.map)}, climb to 1,000 ft, come round and land on the runway.`;
  return `Start on a long final for ${mapName(c.map)}. Gear down, land on the runway and stop.`;
}
function condLine(c) {
  const sky = hourPick(c.hour).time;
  const wind = c.kind === 'route' ? `${c.windKts} kt` : `${c.windKts} kt, ${c.cross >= 55 ? 'across the runway' : c.cross >= 25 ? 'off the nose' : 'down the runway'}`;
  return `${hhmm(c.hour)} (${sky}) · ${SKY[c.condition] || c.condition} · wind ${wind}`;
}

/** The hidden mission for a runway day (approach or circuit). */
function missionFor(c) {
  const id = `demo-daily-${c.key}`;
  const base = {
    id,
    name: `Daily challenge — ${c.title}`,
    demoKind: 'daily',
    demoDay: c.key,
    map: c.map,
    aircraft: c.aircraft,
    failOnCrash: true,
    difficulty: 'Medium',
    // A getter: read after the map is loaded, so the crosswind is off THIS runway.
    get weather() {
      return { time: hourPick(c.hour).time, hour: c.hour, condition: c.condition, windSpeedKts: c.windKts, windDirDeg: windOffRunway(c.crossSign * (c.cross || 0)) };
    },
  };
  if (c.kind === 'circuit') {
    return Object.assign(base, {
      spawn: RUNWAY_START,
      parTime: 300,
      steps: [
        { id: 'takeoff', text: 'Take off', hint: 'Full power, rotate, climb straight ahead.', check: (ctx) => !ctx.ac.onGround && ctx.ac.agl > 30 },
        { id: 'climb', text: 'Climb to 1,000 ft above the field', hint: 'Then turn back for the runway.', check: (ctx) => ctx.ac.agl * 3.28084 > 950 },
        { id: 'land', text: 'Come round, land on the runway and stop', hint: 'Line up with the runway from either end; gear down, flaps out.', check: landedAndStopped },
      ],
    });
  }
  return Object.assign(base, {
    spawn: approachSpawn(c.aircraft),
    parTime: 240,
    steps: [{ id: 'land', text: 'Gear down — land on the runway and stop', hint: 'Keep the runway centred; the PAPI lights show the slope.', check: landedAndStopped }],
  });
}

export async function flyChallenge(sim, key) {
  const c = challengeFor(key);
  D.day = key;
  const d = data();
  d.tries[key] = (d.tries[key] || 0) + 1;
  store(KEY, d);
  if (c.kind === 'route') {
    return flyRoute(sim, {
      id: `demo-daily-${key}`, kind: 'daily', demoDay: key, name: `Daily challenge — ${c.title}`,
      from: c.from, to: c.to, aircraft: c.aircraft, hour: c.hour, condition: c.condition, windSpeedKts: c.windKts, windDirDeg: 200 + Math.round(c.crossSign * 40),
    });
  }
  return flyMission(sim, missionFor(c));
}

/** The runner finished a daily: the best for the day, and today's few credits once. */
export function dailyComplete(sim, result, def) {
  const key = def.demoDay || (def.demoSpec && def.demoSpec.demoDay) || D.day;
  const d = data();
  const prev = d.best[key] || 0;
  const score = Math.round(result.score || 0);
  if (score > prev) d.best[key] = score;
  const today = dayKey();
  let paid = 0;
  if (key === today && d.paidOn !== today) {
    paid = payCredits(sim, DAILY_PAY);
    d.paidOn = today;
  }
  store(KEY, d);
  const l = result.landing;
  const body = `
    <div class="debrief-score">${score}<span>/100</span></div>
    <ul class="debrief-list">
      <li>Challenge <b>${esc(niceDay(key))}</b></li>
      ${l ? `<li>Touchdown <b>${Math.abs(l.vsFpm)} ft/min</b> (${esc(l.quality)})</li><li>Landing score <b>${l.score}/100</b></li>` : ''}
      <li>Your best that day <b>${Math.max(prev, score)}/100</b>${score > prev && prev ? ' — a new best' : ''}</li>
      <li class="debrief-pay">Credits <b>${paid ? `+${paid}` : key === today ? 'paid already today' : 'practice day — today\'s pays'}</b></li>
    </ul>
    <p>Daily challenge demo. Fly it again for a better score, or pick another day.</p>`;
  debrief(sim, {
    title: 'Challenge complete!',
    body,
    actions: [
      { label: 'Fly again', primary: true, onClick: () => flyChallenge(sim, key) },
      { label: 'Daily challenge', onClick: () => sim.quitToMenu('demo-daily') },
      { label: 'Main menu', onClick: () => sim.quitToMenu('main') },
    ],
  });
}

export function dailyFail(sim, f, def) {
  const key = def.demoDay || (def.demoSpec && def.demoSpec.demoDay) || D.day;
  debrief(sim, {
    title: 'Challenge not completed',
    kind: 'bad',
    body: `<p>${esc(f.reason || 'The flight ended.')}</p><p class="hint">Daily challenge demo — try it again.</p>`,
    actions: [
      { label: 'Try again', primary: true, onClick: () => flyChallenge(sim, key) },
      { label: 'Daily challenge', onClick: () => sim.quitToMenu('demo-daily') },
      { label: 'Main menu', onClick: () => sim.quitToMenu('main') },
    ],
  });
}

/* ---- the screen ---- */

export function buildDailyScreen(sim) {
  D.sim = sim;
  const s = screen('demo-daily', 'Daily challenge', `
    <p class="hint">One challenge a day, the same for everybody on that date. Today's pays ${DAILY_PAY} credits, once. No leaderboard — your own best is kept on this device.</p>
    <div class="dm-row" role="group" aria-label="Pick another day">
      <button type="button" data-day="-1">◀ Day before</button>
      <button type="button" data-day="0">Today</button>
      <button type="button" data-day="1">Next day ▶</button>
      <button type="button" data-day="r">Any day</button>
    </div>
    <div class="mission-grid" data-daily-card></div>`);
  s.addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (b) {
      const v = b.dataset.day;
      if (v === '0') D.day = dayKey();
      else if (v === 'r') D.day = shiftDay(dayKey(), Math.floor(Math.random() * 120) - 60);
      else D.day = shiftDay(D.day || dayKey(), Number(v));
      renderDaily();
      return;
    }
    const go = e.target.closest('[data-daily-fly]');
    if (go) {
      go.disabled = true;
      go.textContent = 'Loading…';
      flyChallenge(sim, D.day || dayKey()).finally(() => { go.disabled = false; go.textContent = 'Fly the challenge'; });
    }
  });
  return s;
}

export function renderDaily() {
  const s = UI.screens['demo-daily'];
  if (!s) return;
  const sim = D.sim;
  const key = D.day || (D.day = dayKey());
  const c = challengeFor(key);
  const d = data();
  const today = dayKey();
  const best = d.best[key];
  const pay = key !== today ? 'Practice day — only today\'s challenge pays' : d.paidOn === today ? `Paid today ✓ (${DAILY_PAY} credits)` : `Pays ${DAILY_PAY} credits, once today`;
  setHtml(s.querySelector('[data-daily-card]'), card({
    icon: c.kind === 'route' ? '➜' : c.kind === 'circuit' ? '◎' : '⤓',
    title: esc(c.title),
    diff: key === today ? 'Today' : 'Other day',
    sub: esc(niceDay(key)),
    body: `<b>${esc(typeName(c.aircraft))}</b> · ${esc(condLine(c))}<br>${esc(goalLine(c, sim))}`,
    learn: esc(pay),
    attrs: `data-daily="${esc(key)}"`,
    foot: `<span class="mission-best">${best ? `Your best: <span class="ok">${best}/100</span>` : 'Not flown yet'}${d.tries[key] ? ` · ${d.tries[key]} tr${d.tries[key] === 1 ? 'y' : 'ies'}` : ''}</span><button class="primary" type="button" data-daily-fly>Fly the challenge</button>`,
  }));
}

export function _dailyState() {
  return { day: D.day, data: data() };
}
