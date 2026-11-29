/**
 * DEMOS — the owner's try-before-you-decide features, behind /devmode/.
 *
 * Fetched only when localStorage says ifs-demos=1 (src/features/demos-door.js);
 * a normal player never loads a byte of this folder, and it is not in the
 * offline copy's precache. Six demos, one row on the front page:
 *
 *   spectator   the planespotter camera at an airport (spectator.js)
 *   daily       one challenge a day, from the date (daily.js)
 *   airport     buy a small field and grow it (airport.js)
 *   career      Albatross Blue, FO to Chief Pilot (career.js)
 *   logbook     every flight written down (logbook.js)
 *
 * It plugs in like any feature (game/extensions.js), late (extLateJoin): a
 * startMode hook arms the demo flight that just started, camera/key/update
 * hooks run the spectator, and onMissionComplete/onMissionFail are wrapped so
 * a demo's mission gets the demo's debrief. Nothing is released: the owner
 * says "release" first.
 */
import { registerExtension, extLateJoin } from '../../src/game/extensions.js';
import { GAME_UI } from '../../src/ui/game-ui.js';
import { UI, THREE, screen, card, esc, ensureCss, armRoute } from './kit.js';
import { createSpectator, SPOT_FIELDS, spotDef } from './spectator.js';
import { buildDailyScreen, renderDaily, dailyComplete, dailyFail, challengeFor, _dailyState, flyChallenge } from './daily.js';
import { buildAirportScreen, renderAirport, armAirport, disarmAirport, airportTick, airportSpectator, _airportState } from './airport.js';
import { buildCareerScreen, renderCareer, careerComplete, careerFail, _careerState, flyLeg } from './career.js';
import { bindLogbook, logStart, logTick, logEnd, buildLogbookScreen, renderLogbook, _logState } from './logbook.js';
import { flyMission } from './kit.js';

const FLAG = 'ifs-demos';
const M = { sim: null, spec: null, kind: null, installed: false };

const DEMOS = [
  { id: 'spot', title: 'Spectator camera', icon: '◉', sub: 'Planespotting', body: 'Stand at an airport and watch the traffic: the tower, the runway end, the gate, a free orbit, or follow one aeroplane from its gate to the take-off.' },
  { id: 'daily', title: 'Daily challenge', icon: '★', sub: 'One a day', body: 'A new challenge every day, from the date: an aeroplane, a field, the weather. Your best is kept; today\'s pays a few credits, once.' },
  { id: 'airport', title: 'Your own airfield', icon: '⌂', sub: 'Buy · build · watch', body: 'Buy a small country airfield with demo credits, build a runway, a terminal, fuel and lights, and watch the traffic grow.' },
  { id: 'career', title: 'Airline career', icon: '✈', sub: 'Albatross Blue', body: 'Join a parody airline as a first officer and fly its schedule. Points for good landings and on-time arrivals; ranks open bigger jets.' },
  { id: 'logbook', title: 'Pilot logbook', icon: '▤', sub: 'Every flight', body: 'Every flight written down by itself, with totals and milestone badges. The career\'s hours come from here.' },
];

/* ---- the front-page row and the screens -------------------------------- */

function addFrontRow(sim) {
  const menus = sim.menus;
  for (const g of ['flight', 'heli']) {
    const def = GAME_UI[g];
    if (!def || !def.cards || def.cards.some((c) => c.to === 'demos')) continue;
    def.cards.push({ to: 'demos', icon: 'target', title: 'Demos', sub: 'Not released — try them and decide', group: 'Demos' });
  }
  if (menus.applyGameUi) menus.applyGameUi();
  if (menus.screens.main && !menus._demosActBound) {
    menus._demosActBound = true;
    menus.screens.main.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="demos"]')) menus.show('demos');
    });
  }
}

function buildHub(sim) {
  const menus = sim.menus;
  const s = screen('demos', 'Demos', `
    <p class="hint">Features built as small slices to try before deciding. None of them is released — say "release" when one should ship. Demos are on for this device only (from /devmode/).</p>
    <div class="mission-grid" data-demo-cards>${DEMOS.map((d) => card({
      icon: d.icon, title: esc(d.title), diff: 'Demo', sub: esc(d.sub), body: esc(d.body), attrs: `data-demo-card="${d.id}"`,
      foot: `<span class="mission-best"></span><button class="primary" type="button" data-demo-open="${d.id}">Open</button>`,
    })).join('')}</div>
    <h3 class="fail-heading">Spectator camera — pick an airport</h3>
    <div class="mission-grid" data-spot-cards>${SPOT_FIELDS.map((f) => card({
      icon: f.icon, title: esc(f.name), sub: esc(f.sub), attrs: `data-spot-card="${f.map}"`,
      foot: `<span class="mission-best">Up to 6 AI aeroplanes</span><button class="primary" type="button" data-spot="${f.map}">Watch</button>`,
    })).join('')}</div>
    <div class="dm-row"><button class="ghost" type="button" data-demos-leave>Leave demos</button></div>`, 'main');
  s.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.demoOpen) openDemo(sim, b.dataset.demoOpen);
    else if (b.dataset.spot) {
      const f = SPOT_FIELDS.find((x) => x.map === b.dataset.spot);
      if (!f) return;
      b.disabled = true;
      flyMission(sim, spotDef(f)).finally(() => { b.disabled = false; });
    } else if (b.hasAttribute('data-demos-leave')) leaveDemos();
  });
  return s;
}

function openDemo(sim, id) {
  const menus = sim.menus;
  if (id === 'spot') {
    const host = menus.screens.demos.querySelector('[data-spot-cards]');
    if (host && host.scrollIntoView) host.scrollIntoView({ block: 'start' });
  } else if (id === 'daily') menus.show('demo-daily');
  else if (id === 'airport') menus.show('demo-airport');
  else if (id === 'career') menus.show('demo-career');
  else if (id === 'logbook') menus.show('demo-logbook');
}

/** Leave demos: the flag goes, and the page reloads without a byte of them. */
export function leaveDemos() {
  try { localStorage.removeItem(FLAG); } catch (e) { /* nothing to clear */ }
  if (window.__reloadPage) window.__reloadPage();
  else location.reload();
}

function wrapShow(menus) {
  const show = menus.show.bind(menus);
  menus.show = function demosShow(name) {
    show(name);
    if (name === 'demo-daily') renderDaily();
    else if (name === 'demo-airport') renderAirport();
    else if (name === 'demo-career') renderCareer();
    else if (name === 'demo-logbook') renderLogbook();
  };
}

/* A demo's mission gets the demo's debrief; everything else the game's. */
function wrapResults(sim) {
  const complete = sim.onMissionComplete;
  const fail = sim.onMissionFail;
  sim.onMissionComplete = function demosComplete(result) {
    const def = sim.runner && sim.runner.def;
    const kind = def && def.demoKind;
    if (kind === 'daily') return dailyComplete(sim, result, def);
    if (kind === 'career') return careerComplete(sim, result, def);
    return complete.call(this, result);
  };
  sim.onMissionFail = function demosFail(f) {
    const def = sim.runner && sim.runner.def;
    const kind = def && def.demoKind;
    if (kind === 'daily') return dailyFail(sim, f, def);
    if (kind === 'career') return careerFail(sim, f, def);
    return fail.call(this, f);
  };
}

/* ---- the flight ---------------------------------------------------------- */

function disarm() {
  if (M.spec) M.spec.destroy();
  M.spec = null;
  disarmAirport();
  M.kind = null;
}

function arm(sim, mode, opts) {
  disarm();
  // A World Map leg (career, a daily A → B): its steps go on the runner now, and again on Restart.
  if (mode === 'free' && opts && opts.demoRoute) armRoute(sim, opts.demoRoute);
  const def = sim.runner && sim.runner.def;
  const kind = def && def.demoKind;
  M.kind = kind || null;
  if (kind === 'spectator') M.spec = createSpectator(sim, { title: `SPECTATOR · ${(def.demoField && def.demoField.name) || ''}`.toUpperCase() });
  else if (kind === 'airport-watch' || kind === 'airport-fly') armAirport(sim, def);
}

const spectator = () => M.spec || airportSpectator();

function badgeToast(sim, list) {
  for (const b of list) sim.hud && sim.hud.notify(`Logbook: ${b.name}`, 'good', 5);
}

export function install(sim) {
  if (M.installed || !sim || !sim.menus) return;
  M.installed = true;
  M.sim = sim;
  UI.sim = sim;
  UI.menus = sim.menus;
  ensureCss();
  buildHub(sim);
  buildDailyScreen(sim);
  buildAirportScreen(sim);
  buildCareerScreen(sim);
  buildLogbookScreen(sim);
  wrapShow(sim.menus);
  wrapResults(sim);
  addFrontRow(sim);
  bindLogbook(sim, (list) => badgeToast(sim, list));
  window.addEventListener('pagehide', () => logEnd(sim, 'unload'));

  registerExtension({
    id: 'demos',
    startMode(s, mode, opts) {
      arm(s, mode, opts);
      logStart(s, mode, opts);
    },
    stop(s, why) {
      logEnd(s, why);
      disarm();
    },
    update(s, dt) {
      const sp = spectator();
      if (sp) sp.update(dt);
      if (M.kind === 'airport-watch' || M.kind === 'airport-fly') airportTick(s);
      logTick(s, dt);
      // A demo flight is nothing to resume after a reload (the Resume card would offer a hidden mission).
      if (M.kind || (s.modeOpts && s.modeOpts.demoRoute)) {
        M.cpT = (M.cpT || 0) + dt;
        if (M.cpT > 2) {
          M.cpT = 0;
          s.clearCheckpoint && s.clearCheckpoint();
        }
      }
    },
    camera(s, dt, camera) {
      const sp = spectator();
      return sp ? sp.camera(dt, camera) : false;
    },
    key(s, code, down) {
      const sp = spectator();
      return sp ? sp.key(code, down) : false;
    },
  });
  extLateJoin(sim, THREE);

  // For the checks and the console.
  sim.demos = {
    on: true,
    spectator,
    kind: () => M.kind,
    daily: _dailyState,
    challengeFor,
    flyChallenge: (key) => flyChallenge(sim, key),
    airport: _airportState,
    career: _careerState,
    flyLeg: (no) => flyLeg(sim, no),
    logbook: _logState,
    spot: (map = 'gateway') => flyMission(sim, spotDef(SPOT_FIELDS.find((f) => f.map === map) || SPOT_FIELDS[0])),
    leave: leaveDemos,
  };
}
