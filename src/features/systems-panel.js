/**
 * The SYSTEMS panel — fetched the first time it opens (features/aircraft-power.js
 * panelModule), never at first load.
 *
 * It is drawn with the touch sheets' own classes (.touch-sheet, -head, -grid,
 * -label, -btn, -close: styles/main.css), so the desktop panel and the iPad's
 * sheets are the same panel, the same buttons and the same fonts as the v81.4
 * dock and HUD. A lit switch is the sheets' own steady .is-on — nothing here
 * blinks (Reduce flashing; WCAG 2.3.1). A "STARTING 40%" counts up in words.
 *
 *   desktop   one panel above the dock, bottom right: START, POWER, ENGINES,
 *             TRIM, BRAKES & LIGHTS, FLIGHT, RADIO & MAP, GROUND SERVICE.
 *             The SYSTEMS button or 1 opens and closes it; ✕ or the pause key (Esc,
 *             aircraft-power.js handleKey) closes it first.
 *   touch     two more sheets beside GROUND and SYSTEMS, placed the same way
 *             (ui/touch.js placeSheet): OVERHEAD (start, power, engines, trim,
 *             the parking brake) and GROUND SERVICE. The rest is already on
 *             the SYSTEMS sheet.
 *
 * Every switch calls aircraft-power.js through `api` (handed in, not
 * imported, so the panel's fetch is the only thing that waits for it), and
 * the switches the game already had — lights, the speedbrake, the
 * reversers, the autopilot, trim, the map — go through main.js hudAction
 * exactly as the touch sheets' do, so Settings → Controls still applies.
 */
import * as GS from './ground-service.js';
import { seatWhy, flyAsCopilot, copilotOn, copilotModule } from './copilot/hook.js';
import { paxWhy, flyAsPassenger } from './passenger/hook.js';
import { cabinWalkOffered, cabinWalkOn, cabinWalkWhy, walkCabin } from './interiors/hook.js';

const CSS = `
.touch-sheet.sys-panel { position: absolute; left: auto; right: 16px; bottom: 66px; width: min(460px, calc(100% - 32px));
  max-height: min(58vh, 500px); overflow-y: auto; overscroll-behavior: contain; z-index: 12; }
/* Compact and scrollable (the owner, 2026-11-28: "systems ui shouldn't be too big, it should be scrollable"):
   four across, shorter switches on a desktop, the title row staying put while the switches scroll under it. */
.sys-panel .touch-sheet-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.sys-panel .touch-sheet-head { position: sticky; top: -8px; z-index: 1; margin: -8px -12px 4px; padding: 8px 12px 6px; background: rgba(10, 16, 26, 0.96); }
.sys-panel .touch-sheet-btn small, .touch-sheet.sys-sheet .touch-sheet-btn small { display: block; margin-top: 2px; font-size: 10.5px; font-weight: 600; opacity: 0.78; letter-spacing: 0.04em; }
.sys-panel .touch-sheet-btn { min-height: 38px; padding: 4px 6px; font-size: 11.5px; }
@media (pointer: coarse) { .sys-panel .touch-sheet-btn { min-height: 44px; } }
.sys-note { grid-column: 1 / -1; margin: 0; font-size: 12px; line-height: 1.35; color: var(--text-dim); }
.sys-note b { color: var(--text); font-weight: 640; }
`;

const UI = { sim: null, api: null, root: null, rows: [], open: false, touch: false, sheets: null, keyOff: null, built: '' };

function addCss() {
  if (document.getElementById('sys-panel-css')) return;
  const s = document.createElement('style');
  s.id = 'sys-panel-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const pct = (v) => `${Math.round(Math.max(0, Math.min(1, v || 0)) * 100)}%`;
/** A steady progress bar: a plain width that grows with the work, nothing moving on its own (Reduce flashing). */
const bar = (p) => `<span class="gs-bar" style="display:block;height:5px;margin:3px 0 6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><i style="display:block;height:100%;width:${pct(p)};background:#f2b13a"></i></span>`;

/**
 * One switch. `d`: { act, wide, hold, text(v) → [name, state], lit(v), able(v), show(v), run(v) }.
 * A hold switch presses its action's key from finger (or button) down to up.
 */
function button(grid, d) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `touch-sheet-btn${d.wide ? ' is-wide' : ''}${d.hold ? ' is-hold' : ''}`;
  if (d.act) b.dataset.act = d.act;
  if (d.hold) {
    let on = false;
    const set = (v) => {
      if (v === on) return;
      on = v;
      b.classList.toggle('is-held', v);
      if (UI.sim && UI.sim.holdAction) UI.sim.holdAction(d.hold, v);
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (err) { void err; }
      set(true);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) b.addEventListener(ev, () => set(false));
    b._release = () => set(false);
  } else {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      if (b.getAttribute('aria-disabled') === 'true') {
        if (b._why) note(b._why);
        return;
      }
      d.run(view());
    });
  }
  grid.appendChild(b);
  UI.rows.push({ b, d, key: '' });
  return b;
}
function label(grid, text) {
  const l = document.createElement('div');
  l.className = 'touch-sheet-label';
  l.textContent = text;
  grid.appendChild(l);
  UI.rows.push({ b: l, d: { text: typeof text === 'function' ? text : null }, key: '', label: true });
  return l;
}
function noteLine(grid, fn) {
  const p = document.createElement('p');
  p.className = 'sys-note';
  grid.appendChild(p);
  UI.rows.push({ b: p, d: { note: fn }, key: '' });
  return p;
}
function note(text) {
  try { UI.sim.hud.notify(text, 'info', 2.6); } catch (e) { void e; }
}

function view() {
  const sim = UI.sim;
  const v = UI.api.view(sim);
  v.ts = typeof sim.touchState === 'function' ? sim.touchState() : {};
  v.gs = GS.serviceStatus(sim);
  v.spot = GS.serviceSpot(sim);
  v.items = Object.fromEntries(GS.serviceItems(sim).map((it) => [it.id, it]));
  v.picked = new Set(GS.picked());
  return v;
}

const press = (a) => () => UI.sim.hudAction(a);

/* ---- the sections ---- */

function startSection(g) {
  const A = UI.api;
  label(g, 'Start');
  button(g, {
    act: 'sysQuickStart', wide: true,
    text: (v) => ['QUICK START', v.running && v.p.eng.every((e) => e.st === 'run') ? 'RUNNING' : `one ${v.touch ? 'tap' : 'click'} — everything on`],
    lit: (v) => v.running && v.p.eng.every((e) => e.st === 'run'),
    run: () => A.quickStart(UI.sim),
  });
  button(g, {
    act: 'sysRealistic', wide: true,
    text: (v) => ['REALISTIC START', v.realistic ? 'ON — cold and dark when parked' : 'OFF'],
    lit: (v) => v.realistic,
    run: (v) => A.setRealistic(UI.sim, !v.realistic),
  });
  noteLine(g, (v) => (v.next ? `Next: <b>${v.next}</b>` : v.running ? 'All engines running.' : ''));
  // FLY AS CO-PILOT (features/copilot): the captain takes the left seat and flies a short trip; you help.
  button(g, {
    act: 'sysCopilot', wide: true,
    text: () => ['FLY AS CO-PILOT', copilotOn(UI.sim) ? 'ON — tap to take the left seat back' : copilotWhy() || 'the captain flies a short trip, you help'],
    lit: () => copilotOn(UI.sim),
    able: () => copilotOn(UI.sim) || !copilotWhy(),
    why: () => copilotWhy(),
    run: () => {
      close();
      if (copilotOn(UI.sim)) copilotModule().then((m) => m && m.end(UI.sim, 'seat'));
      else flyAsCopilot(UI.sim, { from: 'systems' });
    },
  });
  // FLY AS PASSENGER (features/passenger): a seat in the cabin of this aeroplane, a boarding pass, and the crew flies you somewhere.
  button(g, {
    act: 'sysPassenger', wide: true,
    text: () => ['FLY AS PASSENGER', passengerWhy() || 'take a seat — the crew flies you somewhere'],
    lit: () => false,
    able: () => !passengerWhy(),
    why: () => passengerWhy(),
    run: () => {
      close();
      flyAsPassenger(UI.sim, { from: 'systems' });
    },
  });
  // WALK THE CABIN (features/interiors): out of your seat and through the 747's or the A380's real interior, both decks
  // and the stairs. Not drawn at all in another type, or before the interiors are out (interiors/gate.js).
  const walkBtn = button(g, {
    act: 'sysCabinWalk', wide: true,
    show: () => cabinWalkOffered(UI.sim),
    text: () => ['WALK THE CABIN', cabinWalkOn(UI.sim) ? 'ON — tap to sit down again' : cabinWalkWhy(UI.sim) || 'leave your seat — both decks and the stairs'],
    lit: () => cabinWalkOn(UI.sim),
    able: () => cabinWalkOn(UI.sim) || !cabinWalkWhy(UI.sim),
    why: () => cabinWalkWhy(UI.sim),
    run: () => {
      close();
      if (cabinWalkOn(UI.sim)) UI.sim.cabinWalk.end('seat');
      else walkCabin(UI.sim);
    },
  });
  // Hidden from the moment it is made (sync() shows it where an interior is offered): never an empty switch in the grid.
  walkBtn.hidden = true;
}

/** Why a passenger seat cannot be taken from here now ('' when it can): stopped on the ground, in an airliner with a cabin. */
function passengerWhy() {
  const sim = UI.sim;
  const no = paxWhy(sim, sim.aircraftType);
  if (no) return no;
  if (copilotOn(sim)) return 'you are the co-pilot';
  const ac = sim.aircraft;
  if (!ac || !ac.onGround || ac.crashed) return 'on the ground only';
  if ((ac.groundSpeed || 0) > 1) return 'stop first';
  return '';
}

/** Why the right-hand seat cannot be taken from here now ('' when it can): stopped on the ground, in a two-pilot type. */
function copilotWhy() {
  const sim = UI.sim;
  const no = seatWhy(sim, sim.aircraftType);
  if (no) return no;
  const ac = sim.aircraft;
  if (!ac || !ac.onGround || ac.crashed) return 'on the ground only';
  if ((ac.groundSpeed || 0) > 1) return 'stop first';
  return '';
}

function powerSection(g) {
  const A = UI.api;
  label(g, 'Power');
  const sw = (name, words, on = 'ON', off = 'OFF', show = null) => button(g, {
    act: `sysPow-${name}`,
    text: (v) => [words(v), v.p[name] ? on : off],
    lit: (v) => !!v.p[name],
    show,
    run: () => A.flip(UI.sim, name),
  });
  const turb = (v) => v.kind === 'turbine';
  const pist = (v) => v.kind === 'piston';
  sw('battery', (v) => (v.kind === 'piston' ? 'MASTER' : 'BATTERY'), 'ON', 'OFF', (v) => v.kind !== 'rotor');
  button(g, {
    act: 'sysPow-apu', show: turb,
    text: (v) => ['APU', v.p.apu === 'on' ? 'RUNNING' : v.p.apu === 'start' ? `STARTING ${pct(v.p.apuT / 7)}` : 'OFF'],
    lit: (v) => v.p.apu === 'on',
    run: () => A.flip(UI.sim, 'apu'),
  });
  button(g, {
    act: 'sysPow-ext', show: turb,
    text: (v) => ['GROUND PWR', v.p.ext ? 'CONNECTED' : 'ask Ground Service'],
    lit: (v) => !!v.p.ext,
    run: (v) => (v.p.ext ? note('Ground power disconnects when you move off') : GS.requestService(UI.sim, ['power'])),
  });
  sw('pumps', () => 'FUEL PUMPS', 'ON', 'OFF', turb);
  sw('gens', () => 'GENERATORS', 'ON', 'OFF', turb);
  button(g, { act: 'sysPow-bus', show: turb, text: (v) => ['ELEC BUS', v.bus === 'ac' ? 'AC — screens on' : v.bus === 'batt' ? 'BATTERY only' : 'NO POWER'], lit: (v) => v.bus === 'ac', able: () => false, why: 'The bus is what the switches make: APU, ground power or a generator gives AC' });
  sw('fuel', () => 'FUEL', 'ON', 'OFF', pist);
  sw('mixture', () => 'MIXTURE', 'RICH', 'CUT-OFF', pist);
  button(g, { act: 'sysPow-prime', show: pist, text: (v) => ['PRIMER', v.p.primed ? `PRIMED ×${v.p.primed}` : 'push to prime'], lit: (v) => v.p.primed > 0, run: () => A.flip(UI.sim, 'prime') });
  sw('mags', () => 'MAGS', 'BOTH', 'OFF', pist);
  button(g, {
    act: 'sysPow-starter', show: pist,
    text: (v) => ['STARTER', v.p.eng[0].st === 'run' ? 'RUNNING' : v.p.eng[0].st === 'start' ? 'CRANKING…' : 'press to start'],
    lit: (v) => v.p.eng[0].st === 'run',
    run: (v) => (v.p.eng[0].st === 'off' ? A.setEngine(UI.sim, 0, true) : note('The engine is running — the ENGINE switch below stops it')),
  });
}

function enginesSection(g, n) {
  const A = UI.api;
  label(g, n > 1 ? `Engines (${n}) — tap one to shut it down or restart it` : 'Engine');
  for (let i = 0; i < n; i++) {
    button(g, {
      act: `sysEng${i + 1}`, wide: n === 1,
      text: (v) => {
        const e = v.p.eng[i];
        // A failed engine says so (FAILED / FIRE / NO FUEL), not OFF like one that was switched off.
        const bad = v.cond && v.cond[i];
        return [n > 1 ? `ENG ${i + 1}` : 'ENGINE', bad || (e.st === 'run' ? 'RUN' : e.st === 'start' ? `START ${pct(e.n / 0.6)}` : 'OFF')];
      },
      lit: (v) => v.p.eng[i] && v.p.eng[i].st === 'run' && !(v.cond && v.cond[i]),
      bad: (v) => !!(v.cond && v.cond[i]),
      run: () => A.toggleEngine(UI.sim, i),
    });
  }
  if (n > 1) {
    label(g, 'Rudder trim');
    button(g, { act: 'sysTrimL', text: () => ['◀ LEFT', 'rudder trim'], run: () => A.trimRudder(UI.sim, -1) });
    button(g, {
      act: 'sysTrimC',
      text: (v) => ['CENTRE', v.rudderTrim ? `${pct(Math.abs(v.rudderTrim))} ${v.rudderTrim < 0 ? 'L' : 'R'}` : 'trim 0'],
      lit: (v) => Math.abs(v.rudderTrim) > 0.005,
      run: () => A.trimRudder(UI.sim, 0),
    });
    button(g, { act: 'sysTrimR', text: () => ['RIGHT ▶', 'rudder trim'], run: () => A.trimRudder(UI.sim, 1) });
    button(g, {
      act: 'sysYawComp', wide: true,
      text: (v) => ['YAW COMP', v.p.yawComp ? 'ON — trims out an engine shut down' : 'OFF — the rudder is yours'],
      lit: (v) => !!v.p.yawComp,
      run: () => A.flip(UI.sim, 'yawComp'),
    });
  }
}

function brakesSection(g, { all }) {
  label(g, all ? 'Brakes and lights' : 'Parking brake');
  button(g, {
    act: 'parkingBrake', wide: true,
    text: (v) => ['PARKING BRAKE', v.parkingBrake ? (v.parkSet ? 'SET — holds against power' : 'ON — power releases it') : 'OFF'],
    lit: (v) => v.parkingBrake,
    show: (v) => !v.ts.rotor,
    run: () => UI.api.pressPark(UI.sim),
  });
  if (!all) return;
  button(g, { act: 'lights', text: (v) => ['LIGHTS', v.ts.lights || 'AUTO'], lit: (v) => v.ts.lightsAuto === false, run: press('lights') });
  button(g, {
    act: 'spoilers', show: (v) => !v.ts.rotor && v.ts.hasSpoilers !== false,
    text: (v) => {
      const sb = v.ts.speedbrake || 0;
      return ['SPEEDBRAKE', sb >= 1 ? 'FULL' : sb > 0 ? '½' : v.ac && v.ac.onGround ? (v.ts.spoilersArmed ? 'IN · ARMED' : 'IN') : 'IN'];
    },
    lit: (v) => (v.ts.speedbrake || 0) > 0,
    run: press('spoilers'),
  });
  button(g, {
    act: 'reversers', show: (v) => !v.ts.rotor && v.ts.hasReversers !== false,
    text: (v) => ['REVERSERS', (v.ts.reverse || 0) >= 1 ? 'MAX' : (v.ts.reverse || 0) > 0 ? 'IDLE' : 'STOWED'],
    lit: (v) => (v.ts.reverse || 0) > 0,
    run: press('reversers'),
  });
}

function flightSection(g) {
  label(g, 'Flight');
  button(g, { act: 'autopilot', text: (v) => ['AUTOPILOT', v.ts.autopilot ? 'ON' : 'OFF'], lit: (v) => !!v.ts.autopilot, run: press('autopilot') });
  button(g, { act: 'heliAssist', show: (v) => !!v.ts.rotor, text: (v) => ['STABILITY ASSIST', v.ts.assist ? 'ON' : 'OFF'], lit: (v) => !!(v.ts.rotor && v.ts.assist), run: press('heliAssist') });
  button(g, { act: 'lookBehind', hold: 'lookBehind', text: () => ['LOOK BEHIND', 'hold'] });
  button(g, { act: 'trimDown', hold: 'trimDown', text: () => ['▼ NOSE DOWN', 'trim, hold'] });
  button(g, { act: 'trimReset', text: () => ['NEUTRAL', 'pitch trim'], run: press('trimReset') });
  button(g, { act: 'trimUp', hold: 'trimUp', text: () => ['NOSE UP ▲', 'trim, hold'] });
  label(g, 'Radio and map');
  button(g, { act: 'atcRequest', text: (v) => ['RADIO', v.ts.radioOpen ? 'OPEN' : 'ATC'], lit: (v) => !!v.ts.radioOpen, run: press('atcRequest') });
  button(g, { act: 'minimap', text: () => ['MAP', 'on / off'], run: press('minimap') });
  button(g, { act: 'minimapRange', text: () => ['MAP RANGE', 'zoom'], run: press('minimapRange') });
  button(g, { act: 'help', wide: true, text: () => ['CONTROLS', 'every key'], run: () => { close(); UI.sim.hudAction('help'); } });
}

function serviceSection(g) {
  label(g, 'Ground Service');
  noteLine(g, (v) => {
    if (v.gs.recovery) return `${v.gs.recovery.kind === 'tow' ? GS.RECOVERY_WORDS.towing : GS.RECOVERY_WORDS.respawn}${bar(v.gs.recovery.p)}`;
    if (v.gs.active) {
      if (v.gs.waiting) return 'The ground crew is driving out to you…';
      return v.gs.jobs.map((j) => (j.lines && j.lines.length > 1
        ? j.lines.map((l) => `<span class="gs-line" data-part="${l.id}">${l.label} <b>${l.done ? 'done' : pct(l.p)}</b>${bar(l.p)}</span>`).join('')
        : `<span class="gs-line" data-job="${j.id}">${GS.ITEM_WORDS[j.id]} <b>${j.done ? 'done' : pct(j.p)}</b>${bar(j.done ? 1 : j.p)}</span>`)).join('');
    }
    if (v.spot.recovery) return `${v.spot.why}. Call the recovery crew, or restart at the airfield.`;
    if (v.spot.why) return `${v.spot.why} — then pick what you need and request it.`;
    return `Ready (${v.spot.where}). Pick what you need, then request it.`;
  });
  const item = (id, extra = {}) => button(g, {
    act: `sysSvc-${id}`,
    text: (v) => {
      const it = v.items[id];
      // Realistic's repair says how much there is: "3 jobs, 2:25 · tap to pick".
      const size = id === 'repair' && it.can && it.label !== GS.ITEM_WORDS.repair ? `${it.label.slice(GS.ITEM_WORDS.repair.length + 2, -1)} · ` : '';
      return [id === 'fuel' ? 'REFUEL' : GS.ITEM_WORDS[id].toUpperCase(), it.can ? `${size}${v.picked.has(id) ? 'PICKED' : 'tap to pick'}` : it.why];
    },
    lit: (v) => v.items[id].can && v.picked.has(id),
    able: (v) => v.items[id].can,
    why: (v) => v.items[id].why,
    run: () => GS.togglePick(id),
    ...extra,
  });
  item('fuel');
  button(g, { act: 'sysSvc-fuelTo', text: (v) => ['FUEL TO', `${pct(v.gs.fuelTo)} (tap to change)`], run: () => GS.cycleFuelTo() });
  item('repair');
  button(g, {
    act: 'sysSvc-quick', show: (v) => GS.realistic(UI.sim),
    text: (v) => ['QUICK SERVICE', v.gs.quick ? `ON · all repairs in ${GS.QUICK_SECS} s` : 'OFF · real repair times'],
    lit: (v) => !!v.gs.quick,
    run: () => GS.toggleQuick(),
  });
  button(g, {
    act: 'sysSvc-tow', show: (v) => !!v.spot.recovery && !v.gs.recovery,
    text: () => ['RECOVERY CREW', 'crane + low-loader to the apron'],
    run: () => GS.requestRecovery(UI.sim, 'tow'),
  });
  button(g, {
    act: 'sysSvc-respawn', show: (v) => !!v.spot.recovery && !v.gs.recovery,
    text: () => ['RESTART AT AIRFIELD', 'set down on the apron now'],
    run: () => GS.requestRecovery(UI.sim, 'respawn'),
  });
  item('chute', { show: (v) => v.items.chute.why !== 'No drag chute on this type' });
  item('smoke');
  item('flares', { show: (v) => v.items.flares.why !== 'Military jets only' });
  item('power', { show: (v) => v.kind === 'turbine' });
  button(g, {
    act: 'sysSvc-request', wide: true,
    text: (v) => ['REQUEST GROUND SERVICE', v.gs.active ? 'working…' : v.spot.why ? v.spot.why : 'the crew comes to you'],
    lit: (v) => v.gs.active,
    able: (v) => !v.gs.active && !v.spot.why,
    why: (v) => (v.gs.active ? 'Ground Service is already working' : v.spot.why),
    run: () => GS.requestService(UI.sim),
  });
}

/* ---- the shells ---- */

function head(root, title) {
  const h = document.createElement('div');
  h.className = 'touch-sheet-head';
  const s = document.createElement('strong');
  s.textContent = title;
  h.appendChild(s);
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'touch-sheet-close';
  x.setAttribute('aria-label', `Close ${title}`);
  x.innerHTML = '<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  x.addEventListener('click', (e) => {
    e.preventDefault();
    close();
  });
  h.appendChild(x);
  root.appendChild(h);
}

function buildDesktop(sim) {
  const root = document.createElement('div');
  root.className = 'touch-sheet sys-panel';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Systems');
  root.hidden = true;
  head(root, 'Systems');
  const g = document.createElement('div');
  g.className = 'touch-sheet-grid';
  root.appendChild(g);
  const n = UI.api.powerOf(sim).n;
  startSection(g);
  powerSection(g);
  enginesSection(g, n);
  brakesSection(g, { all: true });
  flightSection(g);
  serviceSection(g);
  (sim.hud && sim.hud.wrap ? sim.hud.wrap : document.body).appendChild(root);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  return root;
}

function buildTouch(sim) {
  const tc = sim.touch;
  const n = UI.api.powerOf(sim).n;
  for (const id of ['overhead', 'service']) {
    if (tc.sheets[id]) {
      tc.sheets[id].remove();
      delete tc.sheets[id];
    }
  }
  const O = tc.buildSheet('overhead', 'Overhead', '');
  O.classList.add('sys-sheet');
  startSection(O.grid);
  powerSection(O.grid);
  enginesSection(O.grid, n);
  brakesSection(O.grid, { all: false });
  const V = tc.buildSheet('service', 'Ground Service', '');
  V.classList.add('sys-sheet');
  serviceSection(V.grid);
  return { O, V };
}

function rebuild(sim) {
  const n = UI.api.powerOf(sim).n;
  const kind = UI.api.powerOf(sim).kind;
  const key = `${UI.touch ? 't' : 'd'}:${n}:${kind}:${sim.aircraftType ? sim.aircraftType.id : ''}`;
  if (key === UI.built && (UI.touch ? UI.sheets && UI.tc === sim.touch && sim.touch.sheets.overhead === UI.sheets.O : UI.root)) return;
  UI.tc = UI.touch ? sim.touch : null;
  UI.built = key;
  UI.rows = [];
  if (UI.root) UI.root.remove();
  UI.root = null;
  if (UI.touch) UI.sheets = buildTouch(sim);
  else UI.root = buildDesktop(sim);
}

/** Write what changed: the words, the lamp, whether it can be pressed, whether it is there. */
export function sync(sim, api) {
  if (!UI.open) return;
  UI.sim = sim;
  UI.api = api || UI.api;
  if (UI.touch && sim.touch && !/^(overhead|service)$/.test(sim.touch.openSheet || '')) {
    UI.open = false;
    return;
  }
  const v = view();
  for (const r of UI.rows) {
    const d = r.d;
    if (d.note) {
      const h = d.note(v) || '';
      if (r.key !== h) {
        r.key = h;
        r.b.innerHTML = h;
        r.b.hidden = !h;
      }
      continue;
    }
    if (r.label) continue;
    const show = d.show ? !!d.show(v) : true;
    if (r.b.hidden === show) r.b.hidden = !show;
    if (!show) continue;
    const [name, state] = d.text(v);
    const lit = d.lit ? !!d.lit(v) : false;
    const able = d.able ? !!d.able(v) : true;
    const key = `${name}|${state}|${lit}|${able}`;
    if (key === r.key) continue;
    r.key = key;
    r.b.innerHTML = '';
    r.b.appendChild(document.createTextNode(name));
    const sm = document.createElement('small');
    sm.textContent = state;
    r.b.appendChild(sm);
    r.b.setAttribute('aria-label', `${name}: ${state}`);
    r.b.classList.toggle('is-on', lit);
    r.b.classList.toggle('is-failed', !!(d.bad && d.bad(v)));
    r.b.classList.toggle('is-off', !able);
    r.b.setAttribute('aria-disabled', able ? 'false' : 'true');
    r.b._why = !able && d.why ? (typeof d.why === 'function' ? d.why(v) : d.why) : '';
  }
}

export function open(sim, api, section = null) {
  UI.sim = sim;
  UI.api = api;
  UI.touch = !!(sim.touch && sim.touch.sheets && sim.touch.sheets.systems) && !!(api.view(sim).touch);
  addCss();
  rebuild(sim);
  UI.open = true;
  if (UI.touch) {
    const id = section === 'service' ? 'service' : 'overhead';
    if (sim.touch.openSheet !== id) sim.touch.toggleSheet(id);
  } else {
    UI.root.hidden = false;
    if (sim.hud && sim.hud.setTrayOpen) sim.hud.setTrayOpen(false);
    const btn = document.querySelector('.hud-btn-systems');
    if (btn) {
      btn.classList.add('is-on');
      btn.setAttribute('aria-expanded', 'true');
    }
    if (section === 'service') {
      const s = UI.root.querySelector('[data-act="sysSvc-request"]');
      if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
    } else UI.root.scrollTop = 0;
  }
  for (const r of UI.rows) r.key = '';
  sync(sim, api);
  return true;
}

export function close() {
  if (!UI.open) return;
  UI.open = false;
  for (const r of UI.rows) if (r.b._release) r.b._release();
  if (UI.touch) {
    const tc = UI.sim && UI.sim.touch;
    if (tc && /^(overhead|service)$/.test(tc.openSheet || '')) tc.closeSheets();
    return;
  }
  if (UI.root) UI.root.hidden = true;
  const btn = document.querySelector('.hud-btn-systems');
  if (btn) {
    btn.classList.remove('is-on');
    btn.setAttribute('aria-expanded', 'false');
  }
}

export const isOpen = () => UI.open;
/** For the tests: the panel's root (desktop) or sheets (touch). */
export const panelEls = () => ({ root: UI.root, sheets: UI.sheets });
