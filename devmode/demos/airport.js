/**
 * DEMO — the airport you own ("airport you own: hm sure. give me a demo").
 *
 * A small playable slice. Buy the field at Drover's Flat with demo credits
 * (5,000 to start, not your real ones), then buy upgrades — a paved runway, a
 * terminal, fuel, lights — and visit it: the spectator camera at your own
 * field, with more AI traffic the more you have built (the mission's
 * `traffic` count, features/traffic.js), a movement counter, and the landing
 * fees, passenger money and fuel sales they bring. Reputation grows with the
 * upgrades and the movements. While you are away it earns a little too.
 *
 * Clearly a demo: the upgrades change the traffic and the money, not the
 * buildings on the field yet.
 */
import { UI, screen, card, esc, load, store, flyMission, flightCard, setHtml, icon, THREE, RUNWAY, DEG } from './kit.js';
import { createSpectator, spotDef } from './spectator.js';
import { RUNWAY_START } from '../../src/game/missions.js';

const KEY = 'airport';
export const START_CREDITS = 5000;
export const FIELD = { map: 'drovers', name: 'Drover\'s Flat airfield', sub: 'A small country field among the farms', icon: '⌂' };
export const PRICE = 2500;
export const UPGRADES = [
  { id: 'paved', name: 'Paved runway', price: 1500, line: 'Bigger visitors, and one more aeroplane based here', icon: '▭' },
  { id: 'terminal', name: 'Terminal', price: 2000, line: 'Passengers: +15 a movement, and another aeroplane', icon: '⌂' },
  { id: 'fuel', name: 'Fuel', price: 800, line: 'Fuel sales: +10 a movement', icon: '⛽' },
  { id: 'lights', name: 'Runway lights', price: 1000, line: 'Night visits, and one more aeroplane', icon: '✦' },
];
const blank = () => ({ v: 1, credits: START_CREDITS, owned: false, up: {}, income: 0, movements: 0, lastSeen: Date.now(), night: false });

const A = { sim: null, spec: null, panel: null, phases: new Map(), session: 0 };

export const save = () => load(KEY, blank);
const put = (d) => store(KEY, d);

export function trafficFor(d) {
  let n = 1;
  for (const id of ['paved', 'terminal', 'lights']) if (d.up[id]) n++;
  if (d.up.fuel) n++;
  return Math.min(6, n + (d.movements >= 20 ? 1 : 0));
}
export function reputation(d) {
  const ups = UPGRADES.filter((u) => d.up[u.id]).length;
  return Math.max(1, Math.min(5, 1 + ups + Math.floor(d.movements / 15) - (ups ? 1 : 0)));
}
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
export function feePerMove(d) {
  return 20 + (d.up.paved ? 5 : 0) + (d.up.terminal ? 15 : 0) + (d.up.fuel ? 10 : 0);
}
/** What it earned while you were away: a little an hour per upgrade, up to eight hours. */
function collectAway(d) {
  const now = Date.now();
  const hrs = Math.min(8, Math.max(0, (now - (d.lastSeen || now)) / 3.6e6));
  d.lastSeen = now;
  if (!d.owned) return 0;
  const per = 10 + UPGRADES.filter((u) => d.up[u.id]).length * 25;
  const got = Math.floor(hrs * per);
  d.credits += got;
  d.income += got;
  return got;
}

/* ---- the visit ---- */

function visitDef(d, how) {
  const hour = how === 'night' ? 21.5 : 12.5;
  if (how === 'fly') {
    const def = spotDef(FIELD, { traffic: trafficFor(d), hour, kind: 'airport-fly', name: 'Your airfield — fly from it' });
    def.spawn = RUNWAY_START;
    def.aircraft = 'skylark';
    def.steps = [{ id: 'own', text: 'Your field: take her round, land, and watch the traffic come and go', hint: 'Your field\'s card is top right', check: () => false }];
    return def;
  }
  return spotDef(FIELD, { traffic: trafficFor(d), hour, kind: 'airport-watch', name: 'Your airfield' });
}

export function visit(sim, how = 'day') {
  const d = save();
  if (!d.owned) return Promise.resolve(false);
  return flyMission(sim, visitDef(d, how));
}

/** The flight started (the demos' startMode hook): the cameras, and the field's own card. */
export function armAirport(sim, def) {
  A.sim = sim;
  A.phases.clear();
  A.session = 0;
  const d = save();
  if (def.demoKind === 'airport-watch') {
    A.spec = createSpectator(sim, { title: 'YOUR FIELD', onLeave: () => sim.quitToMenu('demo-airport') });
  }
  A.panel = flightCard(`
    <div class="dm-head"><span>${icon('tower', 14)} ${esc(FIELD.name.toUpperCase())}</span><b>DEMO</b></div>
    <div class="dm-stat" data-air-stat></div>
    ${def.demoKind === 'airport-fly' ? '<div class="dm-grid"><button class="dm-btn is-wide" type="button" data-air-leave>BACK TO THE OFFICE<small>Your upgrades and money</small></button></div>' : ''}
    <div class="dm-note">Not released — the upgrades change the traffic and the money, not the buildings yet.</div>`, 'is-right');
  A.panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-air-leave]')) sim.quitToMenu('demo-airport');
  });
  paintPanel(d);
  return A.spec;
}

function paintPanel(d) {
  if (!A.panel) return;
  const on = UPGRADES.filter((u) => d.up[u.id]).map((u) => u.name).join(', ') || 'none yet';
  setHtml(A.panel.querySelector('[data-air-stat]'), `
    <span>Reputation</span><b>${stars(reputation(d))}</b>
    <span>Based and visiting</span><b>${trafficFor(d)} aeroplanes</b>
    <span>Movements today</span><b>${A.session}</b>
    <span>Each movement pays</span><b>${feePerMove(d)}</b>
    <span>Earned this visit</span><b>+${A.session * feePerMove(d)}</b>
    <span>Field balance</span><b>${d.credits.toLocaleString()}</b>
    <span>Built</span><b style="text-align:right;font-weight:600">${esc(on)}</b>`);
}

/** Each frame of a visit: count the landings and take-offs, and pay for them. */
export function airportTick(sim) {
  if (!A.panel) return;
  const list = Array.isArray(sim.traffic) ? sim.traffic : [];
  let moved = 0;
  for (const c of list) {
    if (!c || c.id == null) continue;
    const was = A.phases.get(c.id);
    const now = c.phase;
    if (was !== now) {
      if ((was === 'landing' && now === 'rollout') || (was === 'takeoff' && now === 'climb')) moved++;
      A.phases.set(c.id, now);
    }
  }
  if (!moved) return;
  const d = save();
  const fee = feePerMove(d) * moved;
  d.movements += moved;
  d.credits += fee;
  d.income += fee;
  d.lastSeen = Date.now();
  put(d);
  A.session += moved;
  paintPanel(d);
}

export function disarmAirport() {
  if (A.spec) A.spec.destroy();
  A.spec = null;
  if (A.panel) A.panel.remove();
  A.panel = null;
}
export const airportSpectator = () => A.spec;

/* ---- the office (menu screen) ---- */

export function buildAirportScreen(sim) {
  A.sim = sim;
  const s = screen('demo-airport', 'Your airfield', `
    <div class="rank-card">
      <div class="rank-badge" data-air-rep>☆☆☆☆☆</div>
      <div class="rank-meat">
        <div class="rank-line"><b data-air-credits>0</b> demo credits · <span data-air-income>0</span> earned by the field</div>
        <div class="rank-bar"><div class="rank-fill" data-air-fill></div></div>
        <div class="hint tiny" data-air-line></div>
      </div>
    </div>
    <p class="hint">Demo money, not your real credits. Buy the field, build it up, and visit: the more you build, the more aeroplanes use it and the more each one pays.</p>
    <div class="dm-row" data-air-visit></div>
    <h3 class="fail-heading">The field</h3>
    <div class="mission-grid" data-air-cards></div>
    <div class="dm-row"><button class="ghost" type="button" data-air-reset>Start the demo over</button></div>`);
  s.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = save();
    if (b.hasAttribute('data-air-buy')) {
      if (d.owned || d.credits < PRICE) return;
      d.credits -= PRICE;
      d.owned = true;
      d.lastSeen = Date.now();
      put(d);
      renderAirport();
    } else if (b.dataset.airUp) {
      const u = UPGRADES.find((x) => x.id === b.dataset.airUp);
      if (!u || !d.owned || d.up[u.id] || d.credits < u.price) return;
      d.credits -= u.price;
      d.up[u.id] = true;
      put(d);
      renderAirport();
    } else if (b.dataset.airGo) {
      b.disabled = true;
      visit(sim, b.dataset.airGo).finally(() => { b.disabled = false; });
    } else if (b.hasAttribute('data-air-reset')) {
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1';
        b.textContent = 'Tap again to start over';
        return;
      }
      put(blank());
      b.dataset.armed = '';
      b.textContent = 'Start the demo over';
      renderAirport();
    } else if (b.hasAttribute('data-air-top')) {
      d.credits += 2500;
      put(d);
      renderAirport();
    }
  });
  return s;
}

export function renderAirport() {
  const s = UI.screens['demo-airport'];
  if (!s) return;
  const d = save();
  const away = collectAway(d);
  put(d);
  const rep = reputation(d);
  s.querySelector('[data-air-rep]').textContent = d.owned ? stars(rep) : 'For sale';
  s.querySelector('[data-air-credits]').textContent = d.credits.toLocaleString();
  s.querySelector('[data-air-income]').textContent = d.income.toLocaleString();
  s.querySelector('[data-air-fill]').style.width = `${(rep / 5) * 100}%`;
  s.querySelector('[data-air-line]').textContent = d.owned
    ? `${trafficFor(d)} aeroplanes use it · ${feePerMove(d)} a movement · ${d.movements} movements so far${away ? ` · ${away} earned while you were away` : ''}`
    : `The field is for sale: ${PRICE.toLocaleString()} demo credits.`;
  setHtml(s.querySelector('[data-air-visit]'), d.owned
    ? `<button class="primary" type="button" data-air-go="day">Watch your field</button>
       <button type="button" data-air-go="fly">Fly from it</button>
       <button type="button" data-air-go="night" ${d.up.lights ? '' : 'disabled title="Needs the runway lights"'}>Watch at night${d.up.lights ? '' : ' (needs lights)'}</button>
       <button class="ghost" type="button" data-air-top>+2,500 demo credits</button>`
    : '<button class="ghost" type="button" data-air-top>+2,500 demo credits</button>');
  const buy = card({
    icon: FIELD.icon, title: esc(FIELD.name), diff: d.owned ? 'Yours' : 'For sale', sub: esc(FIELD.sub),
    body: d.owned ? 'Your field. Visit it from the buttons above.' : 'A small country field with room to grow (the game\'s grass strips get no AI traffic yet, so the demo starts here).',
    foot: d.owned ? '<span class="mission-best"><span class="ok">Owned</span></span>' : `<span class="mission-best">${PRICE.toLocaleString()} demo credits</span><button class="primary" type="button" data-air-buy ${d.credits < PRICE ? 'disabled' : ''}>Buy the field</button>`,
    attrs: 'data-air-card="field"',
  });
  const ups = UPGRADES.map((u) => card({
    icon: u.icon, title: esc(u.name), diff: d.up[u.id] ? 'Built' : 'Upgrade', sub: `${u.price.toLocaleString()} demo credits`, body: esc(u.line),
    foot: d.up[u.id] ? '<span class="mission-best"><span class="ok">Built</span></span>' : `<span class="mission-best">${d.owned ? '' : 'Buy the field first'}</span><button class="primary" type="button" data-air-up="${u.id}" ${!d.owned || d.credits < u.price ? 'disabled' : ''}>Build</button>`,
    attrs: `data-air-card="${u.id}"`,
  })).join('');
  setHtml(s.querySelector('[data-air-cards]'), buy + ups);
}

export function _airportState() {
  return { save: save(), traffic: trafficFor(save()), session: A.session, panel: !!A.panel, spectating: !!A.spec };
}
