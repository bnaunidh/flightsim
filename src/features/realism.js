/**
 * REALISTIC MODE, in the game. The owner, 2026-12-15: "in realistic mode use
 * every real life mechanic and thing to make it super realistic".
 *
 * Settings → Flying → Difficulty → Realistic was "no help at all". Now it is
 * also the things a real aeroplane does (./realism/rules.js has each one and
 * its numbers; ./realism/core.js keeps them on the aeroplane as `ac.rx`):
 *
 *   the air      a hot day is thin air: longer take-off, weaker climb (density altitude)
 *   ice          in cloud below freezing the wings ice up; a piston's carburettor ices on a cool damp day
 *   limits       flaps and gear out too fast jam and tear; too much g bends the wing, then breaks it;
 *                past its Mach limit an airliner buffets and tucks its nose down
 *   the stall    a wing drops if you stall with yaw or slip on, and it will spin
 *   the engine   P-factor and slipstream want right rudder in the climb; the ailerons drag the nose the
 *                wrong way; turbines spool slowly; fuel goes with power and height; weight changes the speeds
 *   the ground   brakes heat and fade; wet and snowy runways are slippery; tyres have a speed limit
 *   wake         a heavy aeroplane's vortices roll you if you follow below its path
 *   instruments  the altimeter needs setting (QNH, STANDARD above 18,000 ft); the vertical speed lags
 *   the take-off V1, rotate and V2 for THIS runway, weight and day: marks on a speed tape, the calls as each
 *                comes ("80 knots", "V1", "Rotate", "Positive rate"), Vref on the approach; a take-off
 *                rejected above V1 may not stop on the runway (./realism/vspeed-ui.js draws them)
 *   procedures   250 kt below 10,000 ft; a take-off clearance before you roll
 *
 * EASY AND NORMAL ARE NOT TOUCHED: off Realistic nothing here draws, says or
 * attaches anything (tests/features/realism-pin.mjs holds the flight model to
 * the digit; tests/features/realism-mode.browser.js holds the page).
 *
 * WHAT THE PLAYER GETS TO WORK IT
 *   the REFERENCE CARD   F7, the REALISTIC chip, or SYSTEMS → REFERENCE CARD on a touch screen: this
 *                        aeroplane's speeds at the weight it is now, its limits, the air, the runway,
 *                        the brakes, the ice — and a line on every mechanic above.
 *   SET ALTIMETER        F6, the chip that asks for it, the card's button, SYSTEMS → ALTIMETER.
 *   ANTI-ICE / CARB HEAT the game's own switch (F2, SYSTEMS → ANTI-ICE: features/weather-live.js).
 *   chips                a small steady row for what is biting now (ICE, BRAKES, SET QNH, 250 KT,
 *                        FLAPS JAMMED…): each one is a button that does the obvious thing.
 *   one-time words       each mechanic says what it is and what to do the first time it bites.
 *
 * Nothing here blinks (Reduce flashing; WCAG 2.3.1) and nothing makes a sound.
 */
import { registerExtension, extLayer } from '../game/extensions.js';
import { registerActions, isKey, keyName } from '../flight/input.js';
import { snowCoveredField, airportLayout } from '../world/airport.js';
import { isPaved, otherRunwayAt } from '../world/terrain.js';
import { bodies } from './sky.js';
import * as EM from './weather/emergencies.js';
import * as CORE from './realism/core.js';
import * as R from './realism/rules.js';
import * as VS from './realism/vspeed-ui.js';

registerActions({
  realismCard: { label: 'Realistic mode: the reference card (speeds, limits, the air, the brakes)', group: 'Flying', ctx: ['plane', 'heli'], default: ['F7'] },
  altimeterSet: { label: 'Realistic mode: set the altimeter (QNH, or STANDARD above 18,000 ft)', group: 'Flying', ctx: ['plane', 'heli'], default: ['F6'] },
});

/* ---- what the rules cannot know by themselves ---- */
/*
 * Snow on the pavement: the weather's own lying snow (cond.snow, what whitens the ground in a snowfall:
 * festive/snow.js reads the same number), or a field that lives under snow (Nunatak Reach: a ploughed
 * strip, compacted, so most of the way to snow). Not the Christmas decoration's white, which is paint.
 */
CORE.ENV.snow = (sim) => {
  const ac = sim.aircraft;
  if (!ac || !ac.onGround) return 0;
  try {
    if (!isPaved(ac.pos.x, ac.pos.z)) return 0;
    const c = sim.weather && sim.weather.cond;
    const lying = Math.min(1, Math.max(0, ((c && c.snow) || 0) * 1.7));
    return Math.max(lying, snowCoveredField() ? 0.7 : 0);
  } catch (e) { return 0; }
};
CORE.ENV.antiIce = () => !!EM.E.antiIce;
CORE.ENV.bodies = () => bodies();
/*
 * The runway for the take-off: the one it is lined up on and what is left of it ahead (from an intersection, less);
 * while it is still on the apron or a taxiway, the field's main runway from the usual start (80 m in).
 */
CORE.ENV.runway = (sim) => {
  const ac = sim.aircraft;
  if (!ac) return null;
  let list = null;
  try { list = airportLayout().runwayList; } catch (e) { list = null; }
  if (!list || !list.length) return null;
  let on = ac.onGround ? R.runwayAhead(ac.pos.x, ac.pos.z, ac.heading || 0, list) : null;
  // Another field's strip on the World Map (world/terrain.js keeps those as plain east-west rectangles, unnamed).
  if (!on && ac.onGround) {
    const far = otherRunwayAt(ac.pos.x, ac.pos.z, 2);
    if (far) on = R.runwayAhead(ac.pos.x, ac.pos.z, ac.heading || 0, [{ ...far, headingDeg: 90 }]);
  }
  if (on) return { ...on, planned: false };
  const main = list[0];
  // Not near this field at all (a strip somewhere else on the World Map): nothing to say about its runway.
  if (Math.hypot(ac.pos.x - main.cx, ac.pos.z - main.cz) > main.length / 2 + 1500) return null;
  return { aheadM: Math.max(0, main.length - 80), lengthM: main.length, name: main.name || '', planned: true };
};
CORE.ENV.profile = (sim) => (sim.warnings && sim.warnings.profile) || null;
let PAX = null;
CORE.ENV.payload = () => {
  if (!PAX || !PAX.active || !PAX.cabin) return null;
  const seats = PAX.cabin.seats ? PAX.cabin.seats.length : PAX.cabin.capacity || PAX.booked || 0;
  return seats > 0 ? Math.min(1, (PAX.aboard || 0) / seats) : null;
};

const CSS = `
.rx-flags { position: absolute; left: 50%; top: 118px; transform: translateX(-50%); display: flex; flex-wrap: wrap; gap: 6px;
  justify-content: center; width: max-content; max-width: min(92vw, 620px); pointer-events: none; z-index: 3; }
.rx-flag { pointer-events: auto; cursor: pointer; font: 600 11.5px/1 var(--font, system-ui, sans-serif); letter-spacing: 0.05em;
  padding: 6px 9px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.18); color: #e8eef7;
  background: rgba(10, 16, 26, 0.78); min-height: 26px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.rx-flag.is-warn { border-color: rgba(255, 190, 80, 0.7); color: #ffd58a; }
.rx-flag.is-bad { border-color: rgba(255, 110, 100, 0.8); color: #ffb3ac; }
.rx-flag.is-mode { opacity: 0.82; }
@media (pointer: coarse) { .rx-flag { min-height: 34px; padding: 9px 12px; } }
/* A phone: under the objective is the smoke chip's and the radio's; the chips go down the left edge, below them. */
.rx-flags.is-narrow { left: 8px; transform: none; flex-direction: column; align-items: flex-start; flex-wrap: nowrap; max-width: 62vw; }
.touch-sheet.rx-card { position: absolute; left: 50%; top: 50%; right: auto; bottom: auto; transform: translate(-50%, -50%);
  width: min(560px, calc(100% - 24px)); max-height: min(82vh, 640px); overflow-y: auto; overscroll-behavior: contain; z-index: 40; pointer-events: auto; }
.rx-card .touch-sheet-head { position: sticky; top: -8px; z-index: 1; margin: -8px -12px 6px; padding: 8px 12px 6px; background: rgba(10, 16, 26, 0.97); }
.rx-card h4 { margin: 10px 0 4px; font-size: 11px; letter-spacing: 0.09em; text-transform: uppercase; color: var(--text-dim, #9fb0c6); font-weight: 650; }
.rx-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
@media (max-width: 480px) { .rx-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.rx-cell { background: rgba(255, 255, 255, 0.055); border-radius: 8px; padding: 6px 8px; min-width: 0; }
.rx-cell b { display: block; font-size: 15px; font-weight: 650; color: var(--text, #eef3fa); font-variant-numeric: tabular-nums; white-space: nowrap; }
.rx-cell span { display: block; font-size: 10.5px; line-height: 1.25; color: var(--text-dim, #9fb0c6); }
.rx-cell b.is-long { font-size: 12.5px; line-height: 20px; letter-spacing: -0.01em; }
.rx-cell.is-warn b { color: #ffd58a; }
.rx-cell.is-bad b { color: #ffb3ac; }
.rx-btns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 8px; }
.rx-help { margin: 4px 0 0; padding: 0 0 0 16px; font-size: 12px; line-height: 1.45; color: var(--text-dim, #9fb0c6); }
.rx-help b { color: var(--text, #eef3fa); font-weight: 640; }
.rx-line { margin: 6px 0 0; font-size: 12px; line-height: 1.4; color: var(--text-dim, #9fb0c6); }
.rx-line.is-bad { color: #ffb3ac; font-weight: 640; }
`;

/** What Realistic adds, a line each: the card's own help, and the pause menu's. */
export const HELP = Object.freeze([
  ['Thin air', 'A hot day or a high field is thin air: a longer take-off roll and a weaker climb. The card shows the density altitude.'],
  ['Speeds', 'Fly the card’s speeds. They move with the weight: full tanks and a full cabin stall faster than the aeroplane you fly on Normal.'],
  ['Limits', 'Flaps and gear out above their speeds jam or tear. Past the g limit the wing bends; half as much again and it fails. Airliners buffet and tuck down past their Mach limit.'],
  ['The stall', 'Stall with the ball out of the middle and a wing drops, into a spin. Stick forward first, opposite rudder, then level the wings and ease out.'],
  ['Feet', 'A propeller at high power pulls the nose left: right rudder in the climb. Ailerons drag the nose the wrong way: lead turns with rudder.'],
  ['Ice', 'In cloud below freezing, ice builds: less lift, more drag, an earlier stall. ANTI-ICE melts it. A piston’s carburettor ices on cool damp days at low power: CARB HEAT.'],
  ['Brakes', 'Brakes heat with every stop and fade past 480 °C. Use reverse thrust and the spoilers, and let them cool. Wet and snowy runways need much more room.'],
  ['Fuel', 'Fuel goes with the power set, and a jet burns far less up high. Burning it off makes you lighter.'],
  ['Wake', 'A heavy aeroplane leaves vortices that sink behind it and roll you. Stay above its path, or two minutes behind.'],
  ['Altimeter', 'The altimeter is only right at the pressure it is set to. Set it when the chip asks (QNH), and to STANDARD above 18,000 ft.'],
  ['Rules', '250 kt is the limit below 10,000 ft. Ask the tower for take-off clearance before you roll (RADIO).'],
  ['Take-off', 'V1 is the last speed you can still stop from on the runway ahead: reject before it, go after it. Rotate at VR, climb at V2. The speed tape marks them 1, R and 2 and they are called as they come; REF is for landing.'],
]);

const U = {
  sim: null, flags: null, flagEls: new Map(), card: null, open: false, cardKey: '', t: 0, built: false,
  sheet: null, tipped: false, wasGround: true, topEl: null, foot: 0, wide: null, narrow: null, watching: false,
};

function addCss() {
  if (document.getElementById('rx-css')) return;
  const s = document.createElement('style');
  s.id = 'rx-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const rxOf = (sim) => (sim && sim.aircraft && sim.aircraft.rx) || null;
const num = (v) => Math.round(v).toLocaleString('en-US');
const notify = (sim, text, kind = 'info', secs = 4) => {
  try { sim.hud.notify(text, kind, secs); } catch (e) { void e; }
};
const antiWord = (sim) => (EM.antiIceWord(sim) === 'CARB HEAT' ? 'CARB HEAT' : 'ANTI-ICE');

/* ------------------------------------------------------------------ *
 * The switches
 * ------------------------------------------------------------------ */

export function setAltimeter(sim) {
  const rx = rxOf(sim);
  if (!rx) {
    notify(sim, 'The altimeter sets itself on Easy and Normal. Realistic (Settings → Flying → Difficulty) makes it yours.', 'info', 4);
    return null;
  }
  const out = CORE.setAltimeter(sim);
  notify(sim, out.std ? 'Altimeter: STANDARD, 1013 hPa (flight levels)' : `Altimeter set: QNH ${out.hpa} hPa`, 'good', 3);
  paint(sim, true);
  return out;
}

export function toggleCard(sim, on) {
  const want = on === undefined ? !U.open : !!on;
  if (want && !rxOf(sim)) {
    notify(sim, 'The reference card is Realistic mode’s: Settings → Flying → Difficulty → Realistic.', 'info', 4);
    return false;
  }
  U.open = want;
  if (want) {
    buildCard(sim);
    watchCard();
  }
  if (U.card) U.card.hidden = !want;
  U.cardKey = '';
  paint(sim, true);
  return U.open;
}

/** While the card is open: shut it the moment the flight is paused or left (update() does not run then). */
function watchCard() {
  if (U.watching || typeof requestAnimationFrame !== 'function') return;
  U.watching = true;
  const tick = () => {
    if (!U.open) {
      U.watching = false;
      return;
    }
    if (!U.sim || U.sim.state !== 'flying') {
      U.watching = false;
      toggleCard(U.sim, false);
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function hudAction(sim, a) {
  if (a === 'realismCard') {
    toggleCard(sim);
    return true;
  }
  if (a === 'altimeterSet') {
    setAltimeter(sim);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * The chips: what is biting now
 * ------------------------------------------------------------------ */

/** The chips for this state, worst first. Pure: { id, level, text, act }. */
export function flagsFor(rx, { keys = {}, touch = false, anti = 'ANTI-ICE' } = {}) {
  const out = [];
  if (!rx) return out;
  const push = (id, level, text, act = 'realismCard') => out.push({ id, level, text, act });
  if (rx.gStage >= 1) push('g', 'bad', 'WING OVERSTRESSED');
  if (rx.flapsJam != null) push('flaps', 'bad', 'FLAPS JAMMED');
  if (rx.gearHurt) push('gear', 'bad', 'GEAR DAMAGED');
  if (rx.tyreBurst) push('tyre', 'bad', 'TYRE BURST');
  if (rx.plane && rx.overG) push('overg', 'bad', `OVER ${rx.speeds.gPos} G — EASE OFF`);
  if (rx.overFlaps) push('vfe', 'warn', 'FLAP SPEED — SLOW DOWN');
  if (rx.overGear) push('vle', 'warn', 'GEAR SPEED — SLOW DOWN');
  if (rx.buffet > 0.3) push('mmo', 'warn', `MACH ${rx.mach.toFixed(2)} — SLOW DOWN`);
  if (rx.ice >= R.ICE.warnAt || (rx.icing && rx.ice > 0.02)) push('ice', rx.ice >= R.ICE.badAt ? 'bad' : 'warn', `ICE ${Math.round(rx.ice * 100)}%${rx.antiIce ? ' · melting' : ` · ${anti}`}`, rx.antiIce ? 'realismCard' : 'antiIce');
  if (rx.carbIce >= 0.25) push('carb', 'warn', `CARB ICE${rx.antiIce ? ' · clearing' : ' · CARB HEAT'}`, rx.antiIce ? 'realismCard' : 'antiIce');
  if (rx.brakeC >= R.BRAKE.hotC) push('brakes', rx.brakeC >= R.BRAKE.fadeFrom ? 'bad' : 'warn', `BRAKES ${num(rx.brakeC)} °C${rx.brakeC >= R.BRAKE.fadeFrom ? ' · FADING' : ''}`);
  if (Math.abs(rx.wake) > 0.012) push('wake', 'warn', 'WAKE TURBULENCE');
  if (rx.altState === 'std') push('alt', 'warn', 'SET STANDARD 1013', 'altimeterSet');
  else if (rx.altState === 'qnh' || rx.altState === 'reset') push('alt', 'warn', `SET QNH ${Math.round(rx.qnh)}`, 'altimeterSet');
  if (rx.fast250) push('250', 'warn', '250 KT BELOW 10,000');
  if (rx.rto && rx.ac.onGround) push('rto', rx.rto.above ? 'bad' : 'info', rx.rto.above ? 'REJECTED ABOVE V1 — STOP' : 'REJECTED TAKE-OFF');
  // Before the roll: the take-off's numbers for this runway and weight (the tape has them once it is rolling).
  // (Not with the engines shut down: parked, there is no take-off to brief.)
  else if (rx.plane && rx.to && rx.ac.onGround && !rx.roll && !rx.wasAir && rx.ac.engineOn !== false) {
    if (rx.to.short && !rx.to.planned) push('to', 'bad', `TOO SHORT FOR TAKE-OFF · ${num(rx.to.needM)} m needed`);
    else push('to', 'info', rx.to.line);
  }
  if (rx.plane && rx.grip !== 'dry' && rx.ac.onGround) push('grip', 'info', rx.grip === 'snow' ? 'RUNWAY: SNOW' : 'RUNWAY: WET');
  const rank = { bad: 0, warn: 1, info: 2 };
  out.sort((a, b) => rank[a.level] - rank[b.level]);
  const shown = out.slice(0, 3);
  shown.push({ id: 'mode', level: 'mode', text: touch ? 'REALISTIC · card' : `REALISTIC · ${keys.card || 'F7'} card`, act: 'realismCard' });
  return shown;
}

/** Where the chips live: in the HUD itself, so the pause menu and every screen over the HUD covers them too. */
const home = (sim) => (sim && sim.hud && sim.hud.wrap) || extLayer();

function buildFlags(sim) {
  addCss();
  const row = document.createElement('div');
  row.className = 'rx-flags';
  row.hidden = true;
  row.setAttribute('aria-label', 'Realistic mode');
  home(sim).appendChild(row);
  U.flags = row;
  U.built = true;
}

function paintFlags(sim, rx) {
  // In the cockpit only: not on foot, not a passenger in somebody else's aeroplane, not in a car or a boat.
  const show = !!rx && sim.state === 'flying' && sim.mode !== 'drive' && !sim.riding && !sim.vehicle && !(sim.onFoot && (sim.onFoot === true || sim.onFoot.active === true));
  if (U.flags.hidden === show) U.flags.hidden = !show;
  if (!show) return;
  const at = home(sim);
  if (U.flags.parentNode !== at) at.appendChild(U.flags);
  const touch = !!sim.touch;
  // Under the objective, wherever its foot is now (it folds and unfolds): four times a second, never per frame.
  if (!U.topEl || !U.topEl.isConnected) U.topEl = document.querySelector('#ui .hud-top');
  const narrow = typeof innerWidth === 'number' && innerWidth < 560;
  if (narrow !== U.narrow) {
    U.narrow = narrow;
    U.flags.classList.toggle('is-narrow', narrow);
  }
  const box = U.topEl ? U.topEl.getBoundingClientRect() : null;
  const foot = (box ? Math.round(box.bottom) : 108) + (narrow ? 76 : 10);
  if (foot !== U.foot && foot > 20) {
    U.foot = foot;
    U.flags.style.top = `${foot}px`;
  }
  // No wider than the objective above it (the columns either side are the instruments' and the cards'): it wraps.
  const wide = narrow || !box || box.width < 200 ? '' : `${Math.round(box.width)}px`;
  if (wide !== U.wide) {
    U.wide = wide;
    U.flags.style.maxWidth = wide;
  }
  const list = flagsFor(rx, { touch, anti: antiWord(sim), keys: { card: keyName('realismCard', sim) } });
  const seen = new Set();
  for (const f of list) {
    seen.add(f.id);
    let el = U.flagEls.get(f.id);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.dataset.rx = f.id;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.blur();
        if (U.sim) U.sim.hudAction(el.dataset.act);
      });
      U.flagEls.set(f.id, el);
    }
    const cls = `rx-flag is-${f.level}`;
    if (el.className !== cls) el.className = cls;
    if (el.textContent !== f.text) el.textContent = f.text;
    if (el.dataset.act !== f.act) el.dataset.act = f.act;
    U.flags.appendChild(el); // keeps the order: worst first, the mode chip last
  }
  for (const [id, el] of U.flagEls) if (!seen.has(id) && el.parentNode) el.remove();
}

/* ------------------------------------------------------------------ *
 * The reference card
 * ------------------------------------------------------------------ */

function buildCard(sim) {
  if (U.card) return;
  addCss();
  const root = document.createElement('div');
  root.className = 'touch-sheet rx-card';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Realistic mode reference card');
  root.innerHTML = `
    <div class="touch-sheet-head"><strong data-rx="title">Reference card</strong><button type="button" class="touch-sheet-close" aria-label="Close">✕</button></div>
    <h4 data-rx="to-title">Take-off</h4>
    <div class="rx-grid" data-rx="takeoff"></div>
    <p class="rx-line" data-rx="to-note"></p>
    <h4>Speeds at this weight (knots indicated)</h4>
    <div class="rx-grid" data-rx="speeds"></div>
    <h4>Now</h4>
    <div class="rx-grid" data-rx="now"></div>
    <div class="rx-btns">
      <button type="button" class="touch-sheet-btn" data-act="altimeterSet">SET ALTIMETER</button>
      <button type="button" class="touch-sheet-btn" data-act="antiIce">ANTI-ICE</button>
    </div>
    <h4>What Realistic adds</h4>
    <ul class="rx-help">${HELP.map(([k, v]) => `<li><b>${k}.</b> ${v}</li>`).join('')}</ul>`;
  root.querySelector('.touch-sheet-close').addEventListener('click', (e) => {
    e.preventDefault();
    toggleCard(U.sim, false);
  });
  for (const b of root.querySelectorAll('.rx-btns [data-act]')) {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      if (U.sim) U.sim.hudAction(b.dataset.act);
      U.cardKey = '';
    });
  }
  // Clicks on the card are the card's: never a click on the sky behind it.
  for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  // Over everything in the cockpit (the features' own buttons live in this layer too), so it closes itself when the
  // flight is paused or left: watchCard().
  extLayer().appendChild(root);
  U.card = root;
}

const cell = (big, small, level = '') => `<div class="rx-cell${level ? ` is-${level}` : ''}"><b${String(big).length > 9 ? ' class="is-long"' : ''}>${big}</b><span>${small}</span></div>`;

/** The card's cells, as data: [{ big, small, level }] for the speeds and for "now". Pure. */
export function cardCells(rx, { typeName = '', anti = 'ANTI-ICE' } = {}) {
  const V = rx.speeds;
  const speeds = [];
  if (rx.plane && V) {
    speeds.push(
      { big: `${V.vr}`, small: 'Vr · rotate (take-off flap)' },
      { big: `${V.v2}`, small: 'V2 · climb away' },
      { big: `${V.vref}`, small: 'Vref · over the threshold' },
      { big: `${V.vs0} / ${V.vs1}`, small: 'Stall · landing flap / clean' },
      { big: `${V.vfe[0]} · ${V.vfe[1]} · ${V.vfe[2]}`, small: 'Vfe · flaps 1 · 2 · FULL' },
      { big: `${V.vle}`, small: 'Vle · gear down' },
      { big: `${V.va}`, small: 'Va · full controls below this' },
      { big: V.mmo ? `${V.vne} / M ${V.mmo.toFixed(2)}` : `${V.vne}`, small: V.mmo ? 'Vmo / Mmo · never exceed' : 'Vne · never exceed' },
      { big: `+${V.gPos} / ${V.gNeg}`, small: 'g limits' },
      { big: `${V.xwind}`, small: 'Max crosswind' },
      { big: `${V.tyreKt}`, small: 'Tyre limit · on the ground' },
    );
  }
  // The take-off: V1, VR, V2 for the runway ahead (or the field's main runway while it is still taxiing).
  const T = rx.plane ? rx.to : null;
  const takeoff = { title: 'Take-off', cells: [], note: '', level: '' };
  if (T) {
    const where = T.runwayM == null ? '' : ` · runway ${T.name ? `${T.name} · ` : ''}${num(T.runwayM)} m ${T.planned ? 'from the start' : 'ahead'}${T.grip && T.grip !== 'dry' ? ` · ${T.grip.toUpperCase()}` : ''}`;
    takeoff.title = `Take-off${where}`;
    if (T.v1 != null) takeoff.cells.push({ big: `${T.v1}`, small: rx.cls === 'fighter' ? 'V1 · refusal: stop before, go after' : 'V1 · decision: stop before, go after', level: T.limited ? 'warn' : '' });
    else takeoff.cells.push({ big: '—', small: 'V1 · none in a light single' });
    takeoff.cells.push(
      { big: `${T.vr}`, small: 'VR · rotate' },
      { big: `${T.v2}`, small: 'V2 · climb away' },
      { big: '1', small: 'Flaps for take-off' },
      { big: `${num(T.needM)} m`, small: 'Runway needed', level: T.short ? 'bad' : '' },
    );
    if (T.short) {
      takeoff.level = 'bad';
      takeoff.note = `Runway too short at this weight: ${num(T.needM)} m needed, ${num(T.runwayM)} m ${T.planned ? 'from the start' : 'ahead'}. Use the full length, or go lighter (less fuel, fewer aboard).`;
    } else if (T.v1 != null && T.limited) takeoff.note = `V1 is held down to ${T.v1} kt by the runway: past it there is not room left to stop.`;
    else if (T.v1 != null) takeoff.note = 'Room to stop from any speed up to rotate: V1 is VR here.';
    else takeoff.note = 'A light single has no V1: keep it on the ground to VR, then fly.';
  }
  const now = [];
  const isa = rx.oatC - R.isaTempC(rx.ac.pos.y);
  now.push({ big: `${Math.round(rx.oatC)} °C`, small: `Outside air (ISA ${isa >= 0 ? '+' : ''}${Math.round(isa)})`, level: rx.plane && rx.oatC <= 0 ? 'warn' : '' });
  now.push({ big: `${num(Math.round(rx.daFt / 100) * 100)} ft`, small: 'Density altitude', level: rx.daFt - rx.ac.pos.y * R.FT > 1500 ? 'warn' : '' });
  now.push({ big: rx.std ? 'STD 1013' : `${rx.qnhSet}`, small: `Altimeter (QNH now ${Math.round(rx.qnh)})`, level: rx.altState ? 'warn' : '' });
  if (rx.plane && rx.load) {
    const m = Math.round(rx.massAdd / 10) * 10;
    now.push({ big: `${m >= 0 ? '+' : '−'}${num(Math.abs(m))} kg`, small: 'Weight against Normal’s aeroplane' });
    now.push({ big: `${Math.round(rx.load.cgShift * 100) >= 0 ? '+' : '−'}${Math.abs(Math.round(rx.load.cgShift * 100))}%`, small: 'Centre of gravity (+ aft, of chord)' });
    now.push({ big: `${num(rx.brakeC)} °C`, small: 'Brakes (fade from 480)', level: rx.brakeC >= R.BRAKE.fadeFrom ? 'bad' : rx.brakeC >= R.BRAKE.hotC ? 'warn' : '' });
    now.push({ big: rx.grip === 'dry' ? 'DRY' : rx.grip.toUpperCase(), small: 'Runway', level: rx.grip === 'dry' ? '' : 'warn' });
    now.push({ big: `${Math.round(rx.ice * 100)}%`, small: `Airframe ice · ${anti} ${rx.antiIce ? 'ON' : 'off'}`, level: rx.ice >= R.ICE.badAt ? 'bad' : rx.ice >= R.ICE.warnAt ? 'warn' : '' });
    if (rx.carb) now.push({ big: `${Math.round(rx.carbIce * 100)}%`, small: 'Carburettor ice', level: rx.carbIce >= 0.25 ? 'warn' : '' });
  }
  return { title: `Reference card${typeName ? ` · ${typeName}` : ''}`, takeoff, speeds, now };
}

function paintCard(sim, rx) {
  if (!U.card) return;
  if (!rx) {
    if (U.open) toggleCard(sim, false);
    return;
  }
  if (!U.open) return;
  const anti = antiWord(sim);
  const C = cardCells(rx, { typeName: sim.aircraftType ? sim.aircraftType.name : '', anti });
  const key = JSON.stringify(C) + (rx.antiIce ? 1 : 0);
  if (key === U.cardKey) return;
  U.cardKey = key;
  U.card.querySelector('[data-rx="title"]').textContent = C.title;
  U.card.querySelector('[data-rx="speeds"]').innerHTML = C.speeds.map((c) => cell(c.big, c.small, c.level)).join('');
  const toTitle = U.card.querySelector('[data-rx="to-title"]');
  const toGrid = U.card.querySelector('[data-rx="takeoff"]');
  const toNote = U.card.querySelector('[data-rx="to-note"]');
  const hasTo = C.takeoff.cells.length > 0;
  toTitle.hidden = toGrid.hidden = toNote.hidden = !hasTo;
  if (hasTo) {
    toTitle.textContent = C.takeoff.title;
    toGrid.innerHTML = C.takeoff.cells.map((c) => cell(c.big, c.small, c.level)).join('');
    toNote.textContent = C.takeoff.note;
    toNote.className = C.takeoff.level ? `rx-line is-${C.takeoff.level}` : 'rx-line';
  }
  U.card.querySelector('[data-rx="now"]').innerHTML = C.now.map((c) => cell(c.big, c.small, c.level)).join('');
  const ab = U.card.querySelector('.rx-btns [data-act="antiIce"]');
  const at = `${anti}: ${rx.antiIce ? 'ON' : 'OFF'}`;
  if (ab.textContent !== at) ab.textContent = at;
  ab.classList.toggle('is-on', !!rx.antiIce);
  const sb = U.card.querySelector('.rx-btns [data-act="altimeterSet"]');
  const st = rx.altState === 'std' ? 'SET STANDARD (1013)' : rx.altState ? `SET QNH ${Math.round(rx.qnh)}` : rx.std ? 'ALTIMETER: STD 1013' : `ALTIMETER: QNH ${rx.qnhSet}`;
  if (sb.textContent !== st) sb.textContent = st;
  sb.classList.toggle('is-on', !rx.altState);
}

/* ------------------------------------------------------------------ *
 * The touch SYSTEMS sheet: a Realistic row
 * ------------------------------------------------------------------ */

function touchButtons(sim) {
  const tc = sim.touch;
  if (!tc || !tc.sheets || !tc.sheets.systems || typeof tc.sheetButton !== 'function') return;
  if (U.sheet && U.sheet.tc === tc) return;
  const Y = tc.sheets.systems;
  const label = tc.sheetLabel(Y, 'Realistic mode');
  const card = tc.sheetButton(Y, 'REFERENCE CARD', 'realismCard', { closes: true });
  const alt = tc.sheetButton(Y, 'ALTIMETER', 'altimeterSet');
  U.sheet = { tc, label, card, alt, on: null, text: '' };
}

function paintSheet(rx) {
  const S = U.sheet;
  if (!S) return;
  const on = !!rx;
  if (S.on !== on) {
    S.on = on;
    S.label.hidden = S.card.hidden = S.alt.hidden = !on;
  }
  if (!on) return;
  const t = rx.std ? 'ALTIMETER: STD' : `ALTIMETER: ${rx.qnhSet}`;
  if (S.text !== t) {
    S.text = t;
    S.alt.textContent = t;
  }
  S.alt.classList.toggle('is-on', !rx.altState);
}

/* ------------------------------------------------------------------ *
 * Every frame
 * ------------------------------------------------------------------ */

function paint(sim, now = false) {
  if (!U.built) return;
  const rx = rxOf(sim);
  void now;
  paintFlags(sim, rx);
  paintCard(sim, rx);
  paintSheet(rx);
}

/** The tower, asked at lift-off: did you have a take-off clearance? (Only where the radio is in use.) */
function clearanceCheck(sim, rx) {
  const ac = sim.aircraft;
  const air = !ac.onGround;
  if (air && U.wasGround && rx.plane && (ac.groundSpeed || 0) > 15 && sim.mode === 'free') {
    const P = sim.atcPlus;
    try {
      const st = P && typeof P.state === 'function' ? P.state() : null;
      // Only a pilot who has been talking to the controllers is held to it: asked for something, or been given something.
      const said = sim.atc && sim.atc.said && sim.atc.said.clearance === true; // the tower's own automatic "cleared for take-off"
      if (!said && st && st.unit && st.instructions && st.instructions.length && !st.instructions.some((i) => i.kind === 'takeoff') && !st.emergency) {
        notify(sim, 'You took off without a take-off clearance. Ask the tower first: RADIO → Ready for departure.', 'warn', 6);
        rx.noClearance = true;
      }
    } catch (e) { void e; }
  }
  U.wasGround = !air;
}

/**
 * A take-off call in the cockpit's own voice: the callout voice's clip when it exists (aural.js VOICE_LINES; never in a
 * light aeroplane, where nothing talks), and nothing at all until then — the word is on the screen.
 */
function sayCall(c) {
  const sim = U.sim;
  if (sim && sim.rxLog) sim.rxLog.push(`call:${c.id}`);
  try {
    if (sim && sim.aural && typeof sim.aural.play === 'function') sim.aural.play({ sound: 'callout', id: c.voice });
  } catch (e) { void e; }
}

function update(sim, dt) {
  U.sim = sim;
  const rx = CORE.stepRealism(sim, dt);
  if (!rx) {
    if (U.built && (!U.flags.hidden || U.open)) {
      if (U.open) toggleCard(sim, false);
      paint(sim, true);
    }
    if (U.sheet && U.sheet.on !== false) paintSheet(null);
    VS.hide();
    return;
  }
  VS.update(sim, rx, dt, sayCall);
  if (!U.built) buildFlags(sim);
  touchButtons(sim);
  while (rx.notes.length) {
    const n = rx.notes.shift();
    notify(sim, n.text, n.kind === 'bad' ? 'warn' : n.kind, n.secs);
    if (sim.rxLog) sim.rxLog.push(n.id);
  }
  if (!U.tipped) {
    U.tipped = true;
    const how = sim.touch ? 'SYSTEMS → REFERENCE CARD' : `${keyName('realismCard', sim)}, or the REALISTIC chip`;
    notify(sim, `Realistic: real air, real limits, real brakes. This aeroplane’s speeds and what is new are on the reference card (${how}).`, 'info', 8);
  }
  clearanceCheck(sim, rx);
  U.t -= dt;
  if (U.t <= 0) {
    U.t = 0.25;
    paint(sim);
  }
}

registerExtension({
  id: 'realism',
  startMode(sim) {
    // A new flight: the aeroplane as it leaves the hangar (cold brakes, no ice, the altimeter set).
    CORE.resetFlight(sim);
    VS.reset();
    U.wasGround = true;
    U.cardKey = '';
    if (U.open) toggleCard(sim, false);
    if (!PAX) import('./passengers/state.js').then((m) => { PAX = m.PAX; }).catch(() => {});
  },
  stop(sim) {
    CORE.resetFlight(sim);
    VS.reset();
    if (U.open) toggleCard(sim, false);
    if (U.built) paint(sim, true);
  },
  update,
  key(sim, code, down, e) {
    if (!down || (e && e.repeat)) return false;
    if (isKey(sim, 'realismCard', code)) {
      toggleCard(sim);
      return true;
    }
    if (isKey(sim, 'altimeterSet', code)) {
      setAltimeter(sim);
      return true;
    }
    // The pause key (Esc) closes the card first, as it does the SYSTEMS panel.
    if (U.open && isKey(sim, 'pause', code)) {
      toggleCard(sim, false);
      return true;
    }
    return false;
  },
  hudAction,
  touchState(sim) {
    const rx = rxOf(sim);
    return { realism: !!rx, altimeter: rx ? (rx.std ? 'STD' : String(rx.qnhSet)) : '' };
  },
  devActions: [
    { label: 'Realistic: ice the wings', hint: 'Half a load of ice now (Realistic only); ANTI-ICE melts it', run: (sim) => { const rx = rxOf(sim); if (rx) rx.ice = 0.5; } },
    { label: 'Realistic: heat the brakes', hint: '600 °C: fading (Realistic only)', run: (sim) => { const rx = rxOf(sim); if (rx) rx.brakeC = 600; } },
    { label: 'Realistic: pressure falls 15 hPa', hint: 'The altimeter over-reads until it is set (Realistic only)', run: (sim) => { const rx = rxOf(sim); if (rx) rx.qnh -= 15; } },
  ],
});

export const __realism = { U, CORE, R, VS, flagsFor, cardCells, HELP };
