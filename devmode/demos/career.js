/**
 * DEMO — the airline career. You join Albatross Blue (a parody airline, like
 * every airline in the game) as a junior first officer. The schedule board
 * offers a few World Map legs; each is flown A → B on the mission runner
 * (kit.js flyRoute), and pays career points for the landing score and for
 * arriving on time. Rank goes First Officer → Senior First Officer → Captain
 * → Chief Pilot, on points and on hours — the hours are the pilot logbook's
 * (logbook.js) — and each rank opens bigger types: Q400 → A320 → 787 → 747.
 *
 * The right seat: this build has no co-pilot mode, so the first officer flies
 * the leg (the card says so). A slice: a few routes, kept on this device.
 */
import { UI, screen, card, esc, load, store, typeName, flyRoute, debrief, setHtml, airportOf, legKm, blockMinutes, hhmm } from './kit.js';
import { totals } from './logbook.js';

const KEY = 'career';
export const AIRLINE = { name: 'Albatross Blue', code: 'AB' };
export const RANKS = [
  { id: 'fo', name: 'First Officer', pts: 0, hrs: 0, types: ['q400'] },
  { id: 'sfo', name: 'Senior First Officer', pts: 150, hrs: 1, types: ['q400', 'a320'] },
  { id: 'capt', name: 'Captain', pts: 400, hrs: 3, types: ['q400', 'a320', 'b787'] },
  { id: 'chief', name: 'Chief Pilot', pts: 800, hrs: 6, types: ['q400', 'a320', 'b787', 'b747'] },
];
export const SCHEDULE = [
  { no: 204, from: 'haven', to: 'tern', dep: 14.5, type: 'q400' },
  { no: 211, from: 'tern', to: 'haven', dep: 16.2, type: 'q400' },
  { no: 230, from: 'haven', to: 'marram', dep: 8.75, type: 'q400' },
  { no: 233, from: 'marram', to: 'aldermere', dep: 11.3, type: 'q400' },
  { no: 402, from: 'haven', to: 'aldermere', dep: 7.25, type: 'a320' },
  { no: 417, from: 'farhold', to: 'frigate', dep: 13.1, type: 'a320' },
  { no: 455, from: 'aldermere', to: 'haven', dep: 19.7, type: 'a320' },
  { no: 801, from: 'aldermere', to: 'farhold', dep: 10, type: 'b787' },
  { no: 815, from: 'haven', to: 'farwatch', dep: 21.5, type: 'b787' },
  { no: 901, from: 'aldermere', to: 'farwatch', dep: 9.5, type: 'b747' },
];
const blank = () => ({ v: 1, joined: false, points: 0, bonusHrs: 0, done: [], last: null });
const C = { sim: null };
const data = () => load(KEY, blank);
const flightNo = (f) => `${AIRLINE.code} ${f.no}`;

export function hours(d = data()) {
  return totals().hours + (d.bonusHrs || 0);
}
export function rankOf(d = data()) {
  const h = hours(d);
  let r = RANKS[0];
  for (const k of RANKS) if (d.points >= k.pts && h >= k.hrs) r = k;
  return r;
}
const nextRank = (r) => RANKS[RANKS.indexOf(r) + 1] || null;
export const canFly = (f, d = data()) => rankOf(d).types.includes(f.type);

/** The next flight: the first open leg after the last one flown, round the board. */
export function nextFlight(d = data()) {
  const open = SCHEDULE.filter((f) => canFly(f, d));
  if (!open.length) return null;
  const i = d.last == null ? -1 : open.findIndex((f) => f.no === d.last);
  return open[(i + 1) % open.length];
}

function legSpec(sim, f) {
  return {
    id: `demo-career-${f.no}`, kind: 'career', flightNo: f.no, flight: flightNo(f),
    name: `${flightNo(f)} ${f.from} → ${f.to}`, from: f.from, to: f.to, aircraft: f.type, hour: f.dep, condition: 'clear', windSpeedKts: 8, windDirDeg: 250,
  };
}

export function flyLeg(sim, no) {
  const f = SCHEDULE.find((x) => x.no === Number(no));
  if (!f || !canFly(f)) return Promise.resolve(false);
  const d = data();
  d.joined = true;
  store(KEY, d);
  return flyRoute(sim, legSpec(sim, f));
}

export function careerComplete(sim, result, def) {
  const spec = def.demoSpec || {};
  const f = SCHEDULE.find((x) => x.no === spec.flightNo);
  const d = data();
  const before = rankOf(d);
  const l = result.landing;
  const A = f && airportOf(sim, f.from);
  const B = f && airportOf(sim, f.to);
  const sched = f && A && B ? blockMinutes(legKm(A, B), f.type) : 30;
  const mins = Math.round((result.time || 0) / 60);
  const onTime = mins <= sched ? 40 : mins <= sched * 1.25 ? 15 : 0;
  const land = l && !l.crashed ? Math.round(l.score) : 0;
  const pts = land + onTime;
  d.points += pts;
  d.done.unshift({ no: spec.flightNo, pts, mins, sched, land, at: Date.now() });
  d.done = d.done.slice(0, 40);
  d.last = spec.flightNo;
  store(KEY, d);
  const after = rankOf(d);
  const up = after.id !== before.id;
  debrief(sim, {
    title: up ? `Promoted — ${after.name}!` : `${spec.flight || 'Flight'} on blocks`,
    body: `
      <div class="debrief-score">+${pts}<span> pts</span></div>
      <ul class="debrief-list">
        <li>Landing <b>${land}/100</b>${l ? ` (${Math.abs(l.vsFpm)} ft/min)` : ''}</li>
        <li>Block time <b>${mins} min</b> of ${sched} scheduled — ${onTime === 40 ? 'on time, +40' : onTime ? 'a little late, +15' : 'late, +0'}</li>
        <li>Career points <b>${d.points}</b> · ${esc(after.name)}</li>
        ${up ? `<li>New types <b>${esc(after.types.map(typeName).join(', '))}</b></li>` : ''}
      </ul>
      <p>Airline career demo — ${esc(AIRLINE.name)}.</p>`,
    actions: [
      { label: 'Next flight', primary: true, onClick: () => { const n = nextFlight(); if (n) flyLeg(sim, n.no); else sim.quitToMenu('demo-career'); } },
      { label: 'Schedule board', onClick: () => sim.quitToMenu('demo-career') },
      { label: 'Main menu', onClick: () => sim.quitToMenu('main') },
    ],
  });
}

export function careerFail(sim, f, def) {
  const spec = def.demoSpec || {};
  debrief(sim, {
    title: `${spec.flight || 'Flight'} did not arrive`,
    kind: 'bad',
    body: `<p>${esc(f.reason || 'The flight ended.')}</p><p class="hint">No career points. The leg is still on the board.</p>`,
    actions: [
      { label: 'Try again', primary: true, onClick: () => flyLeg(sim, spec.flightNo) },
      { label: 'Schedule board', onClick: () => sim.quitToMenu('demo-career') },
      { label: 'Main menu', onClick: () => sim.quitToMenu('main') },
    ],
  });
}

/* ---- the screen ---- */

export function buildCareerScreen(sim) {
  C.sim = sim;
  const s = screen('demo-career', `${AIRLINE.name} — career`, `
    <div class="rank-card">
      <div class="rank-badge" data-car-rank>First Officer</div>
      <div class="rank-meat">
        <div class="rank-line"><b data-car-pts>0</b> career points · <span data-car-hrs>0.0</span> hours (from the logbook)</div>
        <div class="rank-bar"><div class="rank-fill" data-car-fill></div></div>
        <div class="hint tiny" data-car-next></div>
      </div>
    </div>
    <p class="hint">A parody airline. Points for every leg: the landing score, and +40 for arriving on time. The right seat: this build has no co-pilot mode, so the first officer flies the leg.</p>
    <div class="dm-row" data-car-go></div>
    <h3 class="fail-heading">Schedule board</h3>
    <div class="mission-grid" data-car-board></div>
    <div class="dm-row"><button class="ghost" type="button" data-car-boost>Demo: +100 points</button><button class="ghost" type="button" data-car-hours>Demo: +1 hour</button><button class="ghost" type="button" data-car-reset>Start the career over</button></div>`);
  s.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = data();
    if (b.dataset.carFly) {
      b.disabled = true;
      b.textContent = 'Loading…';
      flyLeg(sim, b.dataset.carFly).finally(() => { b.disabled = false; b.textContent = 'Fly this leg'; });
    } else if (b.hasAttribute('data-car-boost')) {
      d.points += 100;
      store(KEY, d);
      renderCareer();
    } else if (b.hasAttribute('data-car-hours')) {
      d.bonusHrs = (d.bonusHrs || 0) + 1;
      store(KEY, d);
      renderCareer();
    } else if (b.hasAttribute('data-car-reset')) {
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1';
        b.textContent = 'Tap again to start over';
        return;
      }
      store(KEY, blank());
      b.dataset.armed = '';
      b.textContent = 'Start the career over';
      renderCareer();
    }
  });
  return s;
}

export function renderCareer() {
  const s = UI.screens['demo-career'];
  if (!s) return;
  const sim = C.sim;
  const d = data();
  const r = rankOf(d);
  const n = nextRank(r);
  const h = hours(d);
  s.querySelector('[data-car-rank]').textContent = r.name;
  s.querySelector('[data-car-pts]').textContent = d.points.toLocaleString();
  s.querySelector('[data-car-hrs]').textContent = h.toFixed(1);
  const pct = n ? Math.min(1, Math.min((d.points - r.pts) / (n.pts - r.pts), n.hrs > r.hrs ? (h - r.hrs) / (n.hrs - r.hrs) : 1)) : 1;
  s.querySelector('[data-car-fill]').style.width = `${Math.max(0, pct) * 100}%`;
  s.querySelector('[data-car-next]').textContent = n
    ? `Next: ${n.name} at ${n.pts} points and ${n.hrs} h (${Math.max(0, n.pts - d.points)} points, ${Math.max(0, n.hrs - h).toFixed(1)} h to go) — opens the ${typeName(n.types[n.types.length - 1])}`
    : 'Chief Pilot: every type is yours.';
  const nx = nextFlight(d);
  const A = nx && airportOf(sim, nx.from);
  const B = nx && airportOf(sim, nx.to);
  setHtml(s.querySelector('[data-car-go]'), nx
    ? `<span class="hint" style="margin:0">Next flight: <b>${esc(flightNo(nx))} ${esc(A ? A.name : nx.from)} → ${esc(B ? B.name : nx.to)} ${hhmm(nx.dep)}, ${esc(typeName(nx.type))}</b></span><button class="primary" type="button" data-car-fly="${nx.no}">Fly the next flight</button>`
    : '');
  setHtml(s.querySelector('[data-car-board]'), SCHEDULE.map((f) => {
    const a = airportOf(sim, f.from);
    const b = airportOf(sim, f.to);
    const km = a && b ? legKm(a, b) : 0;
    const open = canFly(f, d);
    const need = RANKS.find((k) => k.types.includes(f.type));
    const flown = d.done.filter((x) => x.no === f.no).length;
    return card({
      icon: '✈',
      title: `${esc(flightNo(f))} · ${esc(a ? a.code : f.from)} → ${esc(b ? b.code : f.to)} ${hhmm(f.dep)}`,
      diff: open ? 'Open' : need.name,
      sub: esc(typeName(f.type)),
      body: `${esc(a ? a.name : f.from)} → ${esc(b ? b.name : f.to)} · ${km.toFixed(0)} km · ${blockMinutes(km, f.type)} min scheduled`,
      attrs: `data-car-leg="${f.no}"`,
      foot: open
        ? `<span class="mission-best">${flown ? `Flown ${flown}×` : 'Not flown yet'}</span><button class="primary" type="button" data-car-fly="${f.no}">Fly this leg</button>`
        : `<span class="mission-best">Opens at ${esc(need.name)}</span>`,
    });
  }).join(''));
}

export function _careerState() {
  const d = data();
  return { data: d, rank: rankOf(d).id, hours: hours(d), next: nextFlight(d) };
}
