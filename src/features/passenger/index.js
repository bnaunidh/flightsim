/**
 * FLY AS PASSENGER (the owner: "passenger mode … you should have a boarding
 * pass that gives u return flights or next flight etc", "we need interior of
 * planes later for passenger mode", and "if you walk up to sum plane itll be
 * like: fly as pilot, fly as passenger, fly as co pilot"). Fetched the first
 * time a passenger seat is chosen (./hook.js), never at first load.
 *
 *   THE PASS     ./plan.js makePass, shown by ./ui.js: a parody airline, the
 *                flight, from → to, gate, seat (window or aisle), boarding
 *                time and a drawn code. BOARD takes the seat.
 *   THE CREW     features/copilot/captain.js flies YOUR aeroplane, exactly as
 *                he does for a co-pilot: start-up, the airport's own pushback
 *                tug, the real taxiways (giving way to the AI traffic), the
 *                take-off, the game's Autopilot along a route, the approach,
 *                the landing, the taxi to a stand. The jobs he would ask a
 *                first officer for he does himself.
 *   THE ROUTE    on the World Map, from this field to another (its real
 *                runway, approach and apron). On an island map — one airport
 *                each — the flight is to ANOTHER map: it climbs out over the
 *                island and, in the cruise, crosses to the destination (the
 *                new map is built behind a "Cruising to …" curtain) and comes
 *                down on its approach, lands and taxis to the gate there.
 *   THE CABIN    ./cabin.js: seats, bins, windows with the world outside, the
 *                aisle, the galley, the bulkhead, everybody aboard, two crew,
 *                and the seat belt and no-smoking signs, changing with the
 *                phase (plan.js signsFor). Your seat at the window or the
 *                aisle; drag to look round (or ◀ ▶); STAND UP and walk the
 *                aisle (▲ ▼); VIEW for the outside view and back.
 *   THE PA       the cabin's announcements as subtitles, never a voice
 *                (plan.js announcement). The tower is not heard back here.
 *   SKIP         SKIP BOARDING at the gate; SKIP TO DESCENT in the cruise.
 *   ARRIVAL      at the stand: off by the jet bridge into the terminal where
 *                there is one (or down onto the apron), and the pass again,
 *                with a RETURN, the NEXT flight and a CONNECTING trip of two
 *                legs; a short trip history (localStorage).
 *
 * No rating card: passenger mode is its own trip, not the pilot's passengers
 * (features/passengers.js stays off in Free Flight).
 */
import * as THREE from '../../vendor/three.module.js';
import { registerExtension, extLayer } from '../../game/extensions.js';
import { isKey, keyName } from '../../flight/input.js';
import { AIRPORT, MAP, heightAt } from '../../world/terrain.js';
import { MAPS } from '../../world/maps.js';
import { landingDir, thresholdOf } from '../../world/navfield.js';
import { standAt } from '../../world/airport-layout.js';
import { isBigJet } from '../../world/spawns.js';
import { SPEC } from '../../aircraft/physics.js';
import { getAircraft, performanceFor } from '../../aircraft/types.js';
import { AIRLINE_LIVERIES, radioBrand } from '../../aircraft/liveries.js';
import { doorsFor } from '../../aircraft/extra/airliners.js';
import { quickStart } from '../aircraft-power.js';
import { onServicesPrompt } from '../airport-services.js';
import { onFoot } from '../onfoot.js';
import { Captain, islandRoute, worldRoute, groundField, routeTop, wayInNow } from '../copilot/captain.js';
import { hasSeats, paxWhy } from './hook.js';
import * as P from './plan.js';
import { PaxCabin, paxCabin, rowsOf } from './cabin.js';
// The real two-deck interiors of the 747 and the A380 (features/interiors): asked for only when they are out (the gate),
// fetched only for those two types.
import { hasInterior } from '../interiors/gate.js';
import * as UI from './ui.js';

const FT = 3.28084;
const KT = 0.514444;
const D2R = Math.PI / 180;
/** Seconds of boarding watched (skippable): the cabin fills seat by seat. */
const BOARD_S = 22;
/** Seconds of an island map's cruise before the crossing to the other map. */
const HOP_AFTER = 40;
const HIST_KEY = 'ifs.passengerTrips';
/**
 * Metres a second on your feet in a real interior: the generic cabin's own aisle walk. No faster on purpose — rows of
 * seats going by are a flicker by the game's own measure (tests/flicker-probe.js), and it grows with the pace.
 */
const WALK_MS = 1.1;
/** A World Map passenger flight is at least this long (metres): a climb, a cruise and a descent, not a hop over the bay. */
export const WORLD_LEG_MIN = 40000;
const legMin = () => (worldMapOn() ? WORLD_LEG_MIN : 0);

/** The STAND UP button's words: a real interior is the whole aeroplane to walk, not one aisle. */
const WALK_WORDS = (c) => (c && c.interior ? 'walk the cabin' : 'walk the aisle');
const PLACE_WORDS = { main: 'Main deck', upper: 'Upper deck', cockpit: 'Flight deck', stair: 'On the stairs' };

/** features/interiors/build.js, once a 747 or an A380 with its interior out has been boarded; else null. */
let INTERIORS = null;
async function loadInterior(type) {
  if (INTERIORS || !type || !hasInterior(type.id)) return INTERIORS;
  try {
    INTERIORS = await import('../interiors/build.js');
  } catch (e) {
    console.warn('[passenger] the interior did not load; the generic cabin instead', e);
    INTERIORS = null;
  }
  return INTERIORS;
}

const S = {
  active: false,
  sim: null,
  cap: null,
  pass: null,
  trip: null,
  cabin: null,
  ctrl: null,
  prevOverride: null,
  t: 0,
  since: 0,
  phase: '',
  seen: [],
  pa: [],
  hushed: [],
  capSaid: [],
  atcHeard: [],
  boardT: 0,
  boarded: false,
  cruiseT: 0,
  skip: false,
  skips: 0,
  hopping: false,
  hopped: false,
  hopErr: '',
  descending: false,
  doneT: 0,
  arrived: false,
  view: 'seat',
  standing: false,
  aisleZ: 0,
  yaw: 0,
  pitch: -6,
  held: Object.create(null),
  drag: null,
  syncT: 0,
  endWhy: '',
  offer: null,
  options: null,
  last: null,
  history: [],
  frames: { n: 0, cabin: 0 },
  touchHidden: false,
  atcPrev: null,
  from: '',
  dist0: 0,
};

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

let WPV = null;
/** The World Map's own data (world/worldmap/preview.js), fetched with this module's first use. */
async function preview() {
  if (!WPV) WPV = await import('../../world/worldmap/preview.js');
  return WPV;
}

function worldMapOn() {
  return !!(MAP && MAP.id === 'world-preview');
}

/** Civil island maps with an airport an airliner can use (the military base and the Site are not on the boards). */
function islandPlaces() {
  return MAPS.filter((m) => (!m.game || m.game === 'flight') && !/airbase|nunatak/.test(m.id)).map((m) => {
    const len = (m.airport && m.airport.runway && m.airport.runway.length) || 1100;
    return { id: m.id, name: m.name, code: P.airportCode(m.name), kind: 'map', len };
  });
}

function fieldPlaces(V) {
  return V.AIRPORTS.map((a) => ({ id: a.id, name: a.name, code: a.code, kind: 'field', len: a.length, x: a.x, z: a.z }));
}

/** Every place a flight can go from the world that is up now. */
export async function places() {
  if (worldMapOn()) return fieldPlaces(await preview());
  return islandPlaces();
}

/** Where you are now: the World Map field nearest (x, z), or this map. */
async function here(sim, x, z) {
  if (worldMapOn()) {
    const V = await preview();
    const a = V.nearestAirport(x, z).airport;
    return { id: a.id, name: a.name, code: a.code, kind: 'field', len: a.length, x: a.x, z: a.z };
  }
  const m = MAPS.find((q) => q.id === (MAP && MAP.id)) || MAP || { id: 'kestrel', name: 'Kestrel Island' };
  return { id: m.id, name: m.name, code: P.airportCode(m.name), kind: 'map', len: (AIRPORT.runway && AIRPORT.runway.length) || 1100 };
}

/** Metres of runway this type needs at the other end. */
function needFor(type, world) {
  if (!type) return 0;
  if (isBigJet(type)) return 2300;
  if (!world) return 0;
  try {
    return Math.max(1300, (performanceFor(type.id).stallLanding || 100) * 13);
  } catch (e) {
    return 1300;
  }
}

/** The airline: the paint at the gate if it is an airline's, else one that flies the type (never a freighter). */
function airlineFor(liveryId, typeId, seed) {
  const pax = AIRLINE_LIVERIES.filter((l) => !/freight|express|flexship|dash|parcel/i.test(l.name));
  let l = liveryId ? pax.find((q) => q.id === liveryId) : null;
  if (!l) {
    const fits = pax.filter((q) => !Array.isArray(q.fleet) || q.fleet.includes(typeId));
    const list = fits.length ? fits : pax;
    l = list[Math.floor(P.rng(seed)() * list.length)] || pax[0];
  }
  return l ? { id: l.id, name: l.name, brand: radioBrand(l) } : { id: 'oversea', name: 'OverSea Airways', brand: 'OverSea' };
}

function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function cabinShape(sim, type) {
  const own = sim.aircraftType && type && sim.aircraftType.id === type.id;
  const md = own && sim.model && sim.model.userData && sim.model.userData.doors;
  const doors = md && Array.isArray(md.list) && md.list.length ? md.list : doorsFor(type.id) || [];
  const cab = paxCabin(type, doors);
  return { rows: rowsOf(cab), abreast: cab.abreast, aisles: cab.aisles, family: cab.family };
}

/** A pass for `type` from `from` to `to` (places), the rest from `o`. */
function passFor(sim, type, from, to, o = {}) {
  const seed = o.seed || ((Date.now() / 1000) | 0) + Math.floor(Math.random() * 9999);
  const cab = cabinShape(sim, type);
  const pass = P.makePass({
    seed,
    airline: o.airline || airlineFor(o.livery, type.id, seed),
    flight: o.flight,
    from,
    to,
    type,
    cabin: cab,
    gate: o.gate,
    nowMin: nowMin(),
    seat: o.seat,
    leg: o.leg,
    legs: o.legs,
    final: o.final,
  });
  pass.rowFrac = cab.rows > 1 ? pass.row / (cab.rows - 1) : 0;
  pass.family = cab.family;
  return pass;
}

/* ------------------------------------------------------------------ */
/* Talking                                                             */
/* ------------------------------------------------------------------ */

function pa(sim, line) {
  if (!line) return;
  S.pa.push(line.text);
  if (S.pa.length > 60) S.pa.shift();
  try {
    if (sim.hud && sim.hud.setSubtitle) sim.hud.setSubtitle(line.text, line.who, 5);
  } catch (e) {
    /* words are a nicety */
  }
}

/** A notice of the passenger's own (the crew asking you to sit, a failed crossing): through while riding hushes the rest. */
function tell(sim, text, kind = 'info', secs = 3) {
  const hud = sim && sim.hud;
  if (!hud || typeof hud.notify !== 'function') return;
  S.paxSay = true;
  try {
    hud.notify(text, kind, secs);
  } finally {
    S.paxSay = false;
  }
}

/**
 * While riding, the pilot's notices ("Starting the engine…", "Quick start — both engines coming up", a
 * destination's heading) are not a passenger's: they are held back. Through: the cabin's own (tell above),
 * the announcements (subtitles, not notices) and achievements.
 */
function hushNotices(sim, on) {
  const hud = sim && sim.hud;
  if (!hud) return;
  if (on) {
    if (S.hushOn || typeof hud.notify !== 'function') return;
    // Over whatever is there (another feature may have wrapped it already), and put back exactly as it was.
    S.hushPrev = Object.getOwnPropertyDescriptor(hud, 'notify') || null;
    const inner = hud.notify;
    S.hushOn = true;
    hud.notify = function hushedNotify(text, kind, secs) {
      if (S.paxSay || kind === 'unlock' || !S.active) return inner.call(this, text, kind, secs);
      S.hushed.push(String(text || '').slice(0, 80));
      if (S.hushed.length > 40) S.hushed.shift();
      return null;
    };
  } else if (S.hushOn) {
    S.hushOn = false;
    if (S.hushPrev) Object.defineProperty(hud, 'notify', S.hushPrev);
    else delete hud.notify;
    S.hushPrev = null;
  }
}

/** The tower is not heard in the cabin: its calls still count (the clearance), nobody hears them. */
function quietAtc(sim, on) {
  const atc = sim && sim.atc;
  if (!atc) return;
  if (on) {
    if (atc._paxQuiet) return;
    S.atcPrev = Object.getOwnPropertyDescriptor(atc, 'say') || null;
    const inner = atc.say;
    atc._paxQuiet = true;
    atc.say = function quietSay(text, voice, urgency) {
      if (!S.active) return inner.call(this, text, voice, urgency);
      if (this.cool > 0) return false;
      this.cool = 3.2 + String(text || '').length * 0.035;
      S.atcHeard.push(String(text || '').slice(0, 80));
      if (S.atcHeard.length > 30) S.atcHeard.shift();
      return true;
    };
  } else if (atc._paxQuiet) {
    delete atc._paxQuiet;
    if (S.atcPrev) Object.defineProperty(atc, 'say', S.atcPrev);
    else delete atc.say;
    S.atcPrev = null;
  }
}

/* ------------------------------------------------------------------ */
/* The captain's session: no first officer, so he does every job       */
/* ------------------------------------------------------------------ */

const C = {
  say: (key) => {
    S.capSaid.push(key);
    if (S.capSaid.length > 80) S.capSaid.shift();
    return '';
  },
  radio: (key) => C.say(key),
  ask: (id) => {
    const ac = S.sim && S.sim.aircraft;
    if (!ac) return;
    const job = String(id).split(':')[0];
    try {
      if (job === 'flapsTakeoff' || job === 'flaps1') {
        if (ac.flapStep() < 1) ac.setFlaps(1);
      } else if (job === 'gearUp') {
        if (ac.gearDown) ac.toggleGear();
      } else if (job === 'gearDown') {
        if (!ac.gearDown) ac.toggleGear();
      } else if (job === 'flapsUp') ac.setFlaps(0);
      else if (job === 'parkBrake') {
        ac.parkingBrake = true;
        ac.parkSet = true;
      }
    } catch (e) {
      /* he tried */
    }
  },
  isDone: () => true,
  isClosed: (id) => (id === 'checklist' ? S.boarded : true),
  slots: () => ({ name: '', cs: '', field: '', rw: S.trip && S.trip.F ? (S.trip.F.dir > 0 ? 'zero nine' : 'two seven') : '', dest: S.pass ? S.pass.to.name : '', via: '', min: S.trip ? S.trip.minutes : 8 }),
  startEngines: () => {
    const sim = S.sim;
    try {
      quickStart(sim);
    } catch (e) {
      if (!sim.aircraft.engineOn) sim.pressStarter();
    }
    if (!sim.aircraft.engineOn && !(sim.aircraft.starting > 0)) sim.pressStarter();
  },
};

function makeCtrl() {
  const o = {};
  for (const k of ['pitch', 'roll', 'yaw', 'throttle', 'brakes']) {
    Object.defineProperty(o, k, { enumerable: true, get: () => (S.cap ? S.cap.out[k] : null) });
  }
  return o;
}

/* ------------------------------------------------------------------ */
/* The trip                                                            */
/* ------------------------------------------------------------------ */

async function planTrip(sim, pass) {
  const ac = sim.aircraft;
  const type = sim.aircraftType;
  const w = sim.weather || {};
  const dir = (w.windSpeedKts || 0) < 3 ? 1 : landingDir(w.windDirDeg ?? 90);
  const r = AIRPORT.runway;
  const depF = { cx: r.cx, cz: r.cz, elev: AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir };
  const field = groundField(null);
  let standFrom = null;
  try {
    standFrom = standAt(ac.pos.x, ac.pos.z, 3);
  } catch (e) {
    standFrom = null;
  }
  if (worldMapOn() && pass.to.kind === 'field') {
    const V = await preview();
    const best = V.airportById(pass.to.id);
    if (best) {
      const F = { cx: best.x, cz: best.z, elev: best.elev, length: best.length, halfWidth: best.halfWidth, dir: landingDir(w.windDirDeg ?? 80), name: best.name, code: best.code };
      try {
        const WP = await import('../world-preview.js');
        if (WP.active()) WP.setDestination(sim, best.id);
      } catch (e) {
        /* the guidance is a nicety */
      }
      const { route, viaName } = worldRoute(depF, F);
      const top = routeTop([{ x: ac.pos.x, z: ac.pos.z }, ...route]);
      const d = Math.hypot(best.x - ac.pos.x, best.z - ac.pos.z);
      return {
        dir, F, depF, field, destField: groundField({ ...best, loaded: false }), route, viaName, standFrom, dest: best, destName: best.name,
        cruiseFt: Math.max(5000, Math.min(11000, Math.ceil(((top + 600) * FT) / 500) * 500)), minutes: Math.round(d / 1000 / 7 + 6), hop: null,
      };
    }
  }
  const hop = pass.to.kind === 'map' && pass.to.id !== (MAP && MAP.id) ? pass.to : null;
  const isl = islandRoute(depF);
  // To another map: out over the sea the way the runway points, far enough for a climb and a cruise before the
  // crossing; the island round and the approach after it are only for a crossing that never came.
  const route = hop ? [isl.route[0], { x: depF.cx + depF.dir * 32000, z: depF.cz, code: 'CRZ', quiet: true, crz: true }, ...isl.route.slice(-2)] : isl.route;
  const viaName = isl.viaName;
  const top = routeTop([{ x: depF.cx, z: depF.cz }, ...route.slice(0, 2)]);
  const cruiseFt = Math.max(Math.ceil(((depF.elev + 900) * FT) / 500) * 500, Math.ceil(((top + 500) * FT) / 500) * 500);
  return {
    dir, F: depF, depF, field, destField: field, route, viaName, standFrom, dest: null, destName: pass.to.name,
    cruiseFt: Math.min(cruiseFt, 11000), minutes: hop ? 14 : 9, hop,
  };
}

/* ------------------------------------------------------------------ */
/* In and out                                                          */
/* ------------------------------------------------------------------ */

const until = (fn, ms = 15000) => new Promise((res) => {
  const t0 = Date.now();
  const look = () => {
    let ok = false;
    try {
      ok = fn();
    } catch (e) {
      ok = false;
    }
    if (ok) res(true);
    else if (Date.now() - t0 > ms) res(false);
    else setTimeout(look, 60);
  };
  look();
});

/** Why this flight cannot be ridden as a passenger now ('' when it can). */
export function whyNot(sim) {
  const ac = sim && sim.aircraft;
  if (!ac || sim.state !== 'flying') return 'Not flying';
  if (sim.mode !== 'free') return 'Free Flight only';
  if (!hasSeats(sim.aircraftType)) return 'This aeroplane has no passenger cabin';
  if (!ac.onGround || ac.crashed) return 'On the ground only';
  if ((ac.groundSpeed || 0) > 1.5) return 'Stop first';
  if (sim.copilot && sim.copilot.active) return 'You are the co-pilot on this flight';
  return '';
}

function touch() {
  return !!(S.sim && S.sim.touch) || (typeof document !== 'undefined' && document.documentElement.classList.contains('is-touch-device'));
}

const kn = (a) => {
  try {
    return keyName(a, S.sim);
  } catch (e) {
    return '';
  }
};

function seatYaw(c) {
  if (!c) return 0;
  if (c.windowSide) return c.windowSide < 0 ? 62 : -62;
  return c.seatX < c.aisleX ? 18 : -18;
}

/** Riding: the HUD's instruments away, the flying thumbs away, the tower quiet, the camera ours. */
function ride(sim, on) {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('pax-riding', !!on);
  if (on) {
    sim.riding = sim.aircraft;
    // The pilot's tips ("your speed is the top number…", "take-off flaps set…") are not a passenger's.
    const ts = sim.hud && Array.isArray(sim.hud.toasts) ? sim.hud.toasts : [];
    for (let i = ts.length - 1; i >= 0; i--) if (ts[i].kind !== 'unlock' && ts[i].node) ts.splice(i, 1)[0].node.remove();
    if (typeof sim.hintOnce === 'function' && !Object.prototype.hasOwnProperty.call(sim, 'hintOnce')) sim.hintOnce = () => false;
    hushNotices(sim, true);
    quietAtc(sim, true);
    if (sim.touch && sim.touch.setVisible) {
      sim.touch.setVisible(false);
      S.touchHidden = true;
    }
    if (sim.rig && sim.rig.setMode && sim.rig.mode === 'cockpit') sim.rig.setMode('chase');
  } else {
    if (Object.prototype.hasOwnProperty.call(sim, 'hintOnce')) delete sim.hintOnce;
    hushNotices(sim, false);
    if (sim.riding === sim.aircraft) sim.riding = null;
    quietAtc(sim, false);
    if (S.touchHidden && sim.touch && sim.touch.setVisible && !onFoot.active) sim.touch.setVisible(true);
    S.touchHidden = false;
  }
}

/** Into a seat. Resolves true once the crew has the aeroplane. `opts`: { pass, wait, typeId, from }. */
export async function start(sim, opts = {}) {
  if (S.active) return true;
  S.sim = sim;
  install(sim);
  if (opts.wait) {
    await until(() => sim.state === 'flying' && sim.aircraft && sim.aircraftType && (!opts.typeId || sim.aircraftType.id === opts.typeId) && sim.aircraft.onGround);
    await new Promise((r) => setTimeout(r, 350));
  }
  const why = whyNot(sim);
  if (why) {
    tell(sim, `Passenger: ${why}`, 'info', 3);
    return false;
  }
  const ac = sim.aircraft;
  const type = sim.aircraftType;
  let pass = opts.pass;
  if (!pass || pass.type.id !== type.id) {
    const from = await here(sim, ac.pos.x, ac.pos.z);
    const to = P.pickDestination(from, await places(), { need: needFor(type, worldMapOn()), seed: Date.now() % 100000, min: legMin() }) || from;
    let gate = '';
    try {
      const st = standAt(ac.pos.x, ac.pos.z, 3);
      gate = st ? st.number : '';
    } catch (e) {
      gate = '';
    }
    pass = passFor(sim, type, from, to, { gate, livery: sim.flightPaint || null });
  }
  // A next flight's gate is known once its aeroplane is at one.
  if (pass.gate === '—') {
    try {
      const st = standAt(ac.pos.x, ac.pos.z, 3);
      if (st && st.number != null) pass.gate = String(st.number);
    } catch (e) {
      /* a remote stand keeps its dash */
    }
  }
  await loadInterior(type);
  S.pass = pass;
  S.descendingLine = false;
  S.seatMoved = 0;
  S.hushed = [];
  S.from = opts.from || '';
  S.trip = await planTrip(sim, pass);
  if (whyNot(sim)) return false;
  // A flight that comes back to this field, or goes to one on this map, with no safe way in for this aeroplane
  // (captain.js wayIn): not boarded. (Another map's field is looked at when it is there: update(), the diversion.)
  if (!S.trip.hop && !wayInNow(sim, S.trip.F).ok) {
    tell(sim, `No flight today: the ${type.name} cannot land safely at ${pass.to.name}`, 'warn', 5);
    return false;
  }
  S.t = 0;
  S.since = 0;
  S.folded = false;
  S.phase = '';
  S.seen = [];
  S.pa = [];
  S.capSaid = [];
  S.atcHeard = [];
  S.boardT = 0;
  S.boarded = false;
  S.cruiseT = 0;
  S.climbT = 0;
  S.skip = false;
  S.skips = 0;
  S.skipMoved = 0;
  S.hopping = false;
  S.hopped = false;
  S.hopErr = '';
  S.diverted = null;
  S.divertAt = 0;
  S.descending = false;
  S.doneT = 0;
  S.arrived = false;
  S.view = 'seat';
  S.standing = false;
  S.held = Object.create(null);
  S.endWhy = '';
  S.frames = { n: 0, cabin: 0 };
  // In the seat, not on the apron beside it (on foot is "got out": update()).
  if (onFoot.active && typeof onFoot.end === 'function') onFoot.end(sim);
  S.cap = new Captain(sim, C, S.trip);
  S.ctrl = makeCtrl();
  S.prevOverride = sim.override && sim.override !== S.ctrl ? sim.override : null;
  sim.override = S.ctrl;
  if (sim.autopilot && sim.autopilot.engaged && typeof sim.toggleAutopilot === 'function') sim.toggleAutopilot(false);
  ac.parkingBrake = true;
  S.active = true;
  UI.hidePass();
  sim.paxTrip = {
    active: true,
    get pass() { return S.pass; },
    get phase() { return S.phase; },
    /** In the cabin with the camera inside it (not the OUTSIDE view, not walked off): the season's snow stops falling. */
    get inside() { return S.active && S.view !== 'outside' && !!S.cabin && !onFoot.active; },
    end: (w) => end(sim, w),
    state,
  };
  ride(sim, true);
  UI.buildCard(sim, (a, down) => press(sim, a, down));
  objective(sim);
  S.dist0 = 0;
  return true;
}

/** The banner's line: the flight, where to, and the seat — the same seat as the pass and the card. */
function objective(sim) {
  const p = S.pass;
  if (!p || !sim.hud || typeof sim.hud.setObjective !== 'function') return;
  if (S.descendingLine) sim.hud.setObjective(`Passenger — ${p.flight}`, `Descending into ${p.to.name}, seat ${p.seat}.`);
  else sim.hud.setObjective(`Passenger — ${p.flight}`, `${p.from.name} to ${p.to.name}, seat ${p.seat}. Sit back: the crew flies. ${touch() ? 'Drag' : 'Drag the mouse'} to look round.`);
}

/** Out of the seat. `why`: 'arrived', 'crash', 'new flight', 'menu', 'left'. */
export function end(sim, why = 'left') {
  if (!S.active) return false;
  S.active = false;
  S.endWhy = why;
  const ac = sim.aircraft;
  if (sim.override === S.ctrl) sim.override = S.prevOverride || null;
  // Handed the aeroplane in the air (no way in): in trim, with the power she had, the speedbrakes in. Not idle at 1,500 ft.
  const flying = why === 'no way in' && ac && !ac.onGround;
  if (S.cap && ac) {
    if (flying) S.cap.ap.handBack(ac);
    S.cap.ap.setEngaged(false, ac);
  }
  if (flying) ac.speedbrake = 0;
  if (ac && sim.input) {
    const th = flying ? ac.controls.throttle || 0 : 0;
    sim.input.throttleTarget = th;
    if (sim.input.out) sim.input.out.throttle = th;
  }
  ride(sim, false);
  unclipModel(sim);
  dropCabin();
  UI.removeCard(sim);
  stopDrag(sim);
  if (sim.camera && S.fovWas) {
    sim.camera.fov = S.fovWas;
    sim.camera.updateProjectionMatrix();
  }
  S.fovWas = null;
  if (sim.rig) sim.rig.initialised = false;
  sim.paxTrip = { active: false, state };
  if (why === 'got out' && S.pass) tell(sim, `You have left ${S.pass.flight} — the aeroplane stays where it is`, 'info', 4);
  return true;
}

function dropCabin() {
  if (S.cabin) S.cabin.dispose();
  S.cabin = null;
}

/* ------------------------------------------------------------------ */
/* The boarding pass                                                   */
/* ------------------------------------------------------------------ */

function passHost() {
  if (typeof document === 'undefined') return null;
  return document.querySelector('.of-root') || extLayer();
}

/** Show the pass for a flight to be boarded (`ctx`: hook.js offerPass). */
export async function offer(sim, ctx = {}) {
  S.sim = sim;
  install(sim);
  if (S.active) return false;
  const type = getAircraft(ctx.typeId) || sim.aircraftType;
  const why = paxWhy(sim, type);
  if (why) {
    tell(sim, `Passenger: ${why}`, 'info', 3);
    return false;
  }
  const w = onFoot.active ? onFoot.walker : sim.aircraft ? sim.aircraft.pos : { x: 0, z: 0 };
  const from = await here(sim, w.x, w.z);
  const list = await places();
  const to = P.pickDestination(from, list, { need: needFor(type, worldMapOn()), want: ctx.to, seed: P.hashOf(`${ctx.flight || ''}${ctx.gate || ''}${type.id}`), min: legMin() }) || from;
  const pass = ctx.pass || passFor(sim, type, from, to, { gate: ctx.gate, flight: ctx.flight, livery: ctx.airline });
  S.offer = { ctx, pass };
  showOffer(sim, pass, null);
  return pass;
}

function showOffer(sim, pass, back) {
  S.passMode = 'offer';
  UI.showPass(passHost(), { pass, mode: 'offer', back: !!back, keys: !touch(), history: S.history }, (a) => {
    if (a === 'board') board(sim);
    else if (a === 'back' && back) back();
    else closePass();
  });
}

function closePass() {
  UI.hidePass();
  S.offer = null;
}

async function board(sim) {
  const o = S.offer;
  if (!o) return false;
  S.offer = null;
  UI.hidePass();
  const { ctx, pass } = o;
  let ok = true;
  S.boarding = true;
  try {
    if (typeof ctx.go === 'function') ok = await ctx.go();
  } catch (e) {
    console.warn('[passenger] could not board', e);
    ok = false;
  } finally {
    S.boarding = false;
  }
  if (!ok) {
    tell(sim, 'That flight is not boarding just now', 'warn', 3);
    return false;
  }
  return start(sim, { pass, wait: true, typeId: pass.type.id, from: ctx.from || '' });
}

/* ------------------------------------------------------------------ */
/* The crossing to another map (island maps)                           */
/* ------------------------------------------------------------------ */

let curtain = null;
function showCurtain(text) {
  if (typeof document === 'undefined') return;
  if (!curtain) {
    curtain = document.createElement('div');
    curtain.className = 'pax-curtain';
    curtain.setAttribute('role', 'status');
    curtain.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;'
      + 'background:rgba(7,12,21,.94);color:#eaf1fb;font:600 18px/1.3 var(--font,system-ui,sans-serif);opacity:0;transition:opacity .6s ease;pointer-events:none;text-align:center;padding:16px;';
  }
  curtain.innerHTML = `<div style="font-size:11px;letter-spacing:.12em;color:#9fb2cc">IN THE CRUISE</div><div>${String(text).replace(/</g, '&lt;')}</div>`;
  if (!curtain.parentNode) document.body.appendChild(curtain);
  // A slow fade, never a flash (Reduce flashing).
  setTimeout(() => {
    if (curtain) curtain.style.opacity = '1';
  }, 20);
}

function hideCurtain() {
  if (!curtain) return;
  curtain.style.opacity = '0';
  const c = curtain;
  setTimeout(() => {
    if (c.style.opacity === '0' && c.parentNode) c.parentNode.removeChild(c);
  }, 700);
}

/** A moment for the curtain to be painted (a timer: the game's own frame loop may be held, as the tests hold it). */
const frame = () => new Promise((r) => setTimeout(r, 60));

/** Across to the other map: built behind the curtain, and on its approach, coming down to land. */
async function hop(sim, why = '') {
  if (S.hopping || S.hopped || !S.trip || !S.trip.hop) return false;
  S.hopWhy = `${why} (wp ${S.cap ? S.cap.wp : '-'}, ${S.cap ? S.cap.phase : ''})`;
  const dest = S.trip.hop;
  const typeId = sim.aircraftType.id;
  const paint = sim.flightPaint || null;
  const mo = sim.modeOpts || {};
  S.hopping = true;
  showCurtain(`Cruising to ${dest.name}…`);
  await new Promise((r) => setTimeout(r, 650));
  await frame();
  if (!S.active) {
    S.hopping = false;
    hideCurtain();
    return false;
  }
  if (sim.override === S.ctrl) sim.override = S.prevOverride || null;
  S.cap = null;
  unclipModel(sim);
  dropCabin();
  try {
    if (sim.game && sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
    sim.setMap(dest.id);
    await sim.startMode('free', {
      aircraft: typeId, airborne: true, taxi: false, loadingScreen: false,
      time: mo.time, condition: mo.condition, windSpeedKts: mo.windSpeedKts, windDirDeg: mo.windDirDeg,
    });
    await until(() => sim.state === 'flying' && sim.aircraft && MAP && MAP.id === dest.id, 30000);
    if (!S.active || MAP.id !== dest.id) throw new Error(`the map is ${MAP && MAP.id}`);
    if (paint && sim.aircraftType && sim.aircraftType.id === typeId) {
      try {
        sim.flightPaint = paint;
        sim.aircraftType = null;
        sim.setAircraft(typeId);
      } catch (e) {
        sim.flightPaint = null;
        if (!sim.aircraftType) sim.setAircraft(typeId);
      }
    }
    onApproach(sim);
    S.hopped = true;
  } catch (e) {
    console.warn('[passenger] the crossing did not work', e);
    S.hopErr = String((e && e.message) || e);
    S.hopping = false;
    hideCurtain();
    end(sim, 'crossing');
    tell(sim, 'The flight could not continue — you are back in the pilot\'s seat', 'warn', 4);
    return false;
  }
  S.hopping = false;
  setTimeout(hideCurtain, 300);
  return true;
}

/** Why the crew cannot land, for the cabin. */
const NO_WAY = { hill: 'high ground on the approach', wind: 'the wind on the runway', short: 'the runway is too short for us' };

/**
 * The crew cannot land here (captain.js: `divert` says why, and she is flying the way round at a safe height). The
 * cabin is told why and where to, and a few seconds later the flight crosses to that field as any crossing does.
 * Nowhere to go (the World Map, or no other field long enough): you are told, and it is your aeroplane.
 */
function divertTick(sim) {
  if (S.hopping) return;
  if (!S.divertAt) {
    const why = NO_WAY[S.cap.divert] || NO_WAY.hill;
    const type = sim.aircraftType;
    const from = { id: MAP && MAP.id };
    // (Once: a second field that cannot be landed at is not a third crossing.)
    const alt = worldMapOn() || S.diverted ? null : P.destinations(from, islandPlaces(), needFor(type, false)).sort((a, b) => b.len - a.len)[0] || null;
    // (The longest runway there is: the one most sure to take her.)
    if (!alt) {
      end(sim, 'no way in');
      tell(sim, `The crew cannot land here — ${why}. You are in the pilot's seat`, 'warn', 6);
      return;
    }
    S.diverted = { from: S.pass.to.name, to: alt.name, why: S.cap.divert };
    pa(sim, { who: 'Flight deck', text: `From the flight deck: we cannot land at ${S.pass.to.name} — ${why}. We are diverting to ${alt.name}.` });
    tell(sim, `Diverting to ${alt.name} — ${why}`, 'warn', 6);
    S.pass.to = alt;
    S.divertTo = alt;
    S.divertAt = S.t + 6;
  } else if (S.t > S.divertAt) {
    S.divertAt = 0;
    S.trip.hop = S.divertTo;
    S.hopped = false;
    hop(sim, 'divert');
  }
}

/** On the destination's approach: 11.5 km out on the centreline at the approach's height, configured, and the crew carrying on. */
function onApproach(sim) {
  const ac = sim.aircraft;
  const w = sim.weather || {};
  let dir = (w.windSpeedKts || 0) < 3 ? 1 : landingDir(w.windDirDeg ?? 90);
  const r = AIRPORT.runway;
  const F = { cx: r.cx, cz: r.cz, elev: AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir };
  // (On the side she will land from: captain.js wayIn.)
  const way = wayInNow(sim, F);
  if (way.ok) dir = F.dir = way.dir;
  const thr = thresholdOf(F);
  // 18 km out on the centreline, a little above the approach's height: the descent to the fix, then the approach.
  const x = thr.x - dir * 18000;
  const z = F.cz;
  const y = F.elev + 700;
  const perf = performanceFor(sim.aircraftType.id);
  const vApp = Math.max(30, perf.stallLanding * KT * 1.3);
  ac.reset({ pos: new THREE.Vector3(x, 0, z), headingDeg: dir > 0 ? 90 : 270, speed: vApp + 40 * KT, altAGL: Math.max(150, y - heightAt(x, z)), engineOn: true, gearDown: false, fuel: 0.6 });
  try {
    ac.setFlaps(1);
  } catch (e) {
    /* clean is fine too */
  }
  ac.controls.throttle = 0.6;
  if (sim.input) sim.input.throttleTarget = 0.6;
  const field = groundField(null);
  const trip = {
    dir, F, depF: F, field, destField: field, route: [{ x: thr.x - dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true }], viaName: '',
    standFrom: null, dest: null, destName: S.pass.to.name, cruiseFt: (F.elev + 460) * FT, minutes: 3, hop: null,
  };
  S.trip = { ...trip, hopFrom: S.trip };
  const cap = new Captain(sim, C, S.trip);
  cap.departed = true;
  cap.flags.platform = true;
  cap.flags.descending = true;
  cap.engage('level', (F.elev + 460) * FT, 1000);
  cap.ap.targetSpeedKts = vApp / KT + 40;
  cap.go('cruise');
  cap.pt = 1;
  S.cap = cap;
  S.descending = true;
  sim.override = S.ctrl;
  sim.riding = sim.aircraft;
  ride(sim, true);
  if (sim.rig) {
    sim.rig.initialised = false;
    if (sim.rig.setMode && sim.rig.mode === 'cockpit') sim.rig.setMode('chase');
  }
  UI.buildCard(sim, (a, down) => press(sim, a, down));
  S.descendingLine = true;
  objective(sim);
  S.since = 0;
  S.folded = false;
}

/** SKIP TO DESCENT on the World Map: on along the route, 30 km from the field, still at the cruise's height. */
function skipAlong(sim) {
  const ac = sim.aircraft;
  const T = S.trip;
  const cap = S.cap;
  if (!ac || !T || !cap || !T.dest) return false;
  const D = T.F;
  const dx = ac.pos.x - D.cx;
  const dz = ac.pos.z - D.cz;
  const d = Math.hypot(dx, dz);
  // On to just short of the top of descent (the captain starts down 26 km out).
  if (d < 31000) return false;
  const nx = D.cx + (dx / d) * 28000;
  const nz = D.cz + (dz / d) * 28000;
  const b = Math.max(cap.wp, T.route.findIndex((p) => p.base));
  const goal = T.route[b >= 0 ? b : T.route.length - 1];
  const hdg = (Math.atan2(goal.x - nx, -(goal.z - nz)) / D2R + 360) % 360;
  const spd = Math.hypot(ac.vel.x, ac.vel.z) || 100;
  ac.pos.x = nx;
  ac.pos.z = nz;
  ac.pos.y = Math.max(ac.pos.y, heightAt(nx, nz) + 400);
  // Turned to face the next leg, at the speed she had.
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(ac.quat);
  const cur = (Math.atan2(f.x, -f.z) / D2R + 360) % 360;
  const dh = ((((hdg - cur) + 540) % 360) + 360) % 360 - 180;
  ac.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -dh * D2R)).normalize();
  ac.vel.set(Math.sin(hdg * D2R) * spd, 0, -Math.cos(hdg * D2R) * spd);
  if (b >= 0) cap.wp = b;
  if (sim.rig) sim.rig.initialised = false;
  S.skipMoved = (S.skipMoved || 0) + 1;
  return true;
}

function doSkip(sim) {
  if (!S.active) return false;
  if (!S.boarded) {
    S.boardT = BOARD_S;
    S.skips++;
    return true;
  }
  if (!P.canSkip(S.phase)) return false;
  S.skips++;
  if (S.trip && S.trip.hop && !S.hopped) {
    hop(sim, 'skip');
    return true;
  }
  showCurtain(`On towards ${S.pass.to.name}…`);
  setTimeout(() => {
    if (S.active) skipAlong(sim);
    setTimeout(hideCurtain, 250);
  }, 650);
  return true;
}

/* ------------------------------------------------------------------ */
/* Arrival, and the next flights                                       */
/* ------------------------------------------------------------------ */

function loadHistory() {
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage.getItem(HIST_KEY) : null;
    S.history = s ? JSON.parse(s) : [];
  } catch (e) {
    S.history = [];
  }
  if (!Array.isArray(S.history)) S.history = [];
}

function saveHistory() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HIST_KEY, JSON.stringify(S.history));
  } catch (e) {
    /* a private window keeps it for the session */
  }
}

async function arrive(sim) {
  if (S.arrived) return;
  S.arrived = true;
  const pass = S.pass;
  S.history = P.addTrip(S.history, pass);
  saveHistory();
  S.last = pass;
  const ac = sim.aircraft;
  end(sim, 'arrived');
  if (ac) {
    ac.parkingBrake = true;
    ac.parkSet = true;
  }
  deboard(sim);
  await showNext(sim, pass);
}

/** Off the aeroplane: by the jet bridge into the terminal where one is docked, else down onto the apron. */
function deboard(sim) {
  let why = null;
  try {
    why = onFoot.getOut(sim);
  } catch (e) {
    why = String(e);
  }
  S.arr = null;
  if (why) {
    S.deboard = `stayed: ${why}`;
    return;
  }
  S.deboard = 'apron';
  S.deboardBridge = false;
  // Where you are once nothing more will move you (arrivalTick): not known while the bridge is being looked for.
  const A = { looking: true, anchor: null, view: '' };
  S.arr = A;
  const settle = (at) => {
    const q = at || onFoot.walker;
    A.anchor = { x: q.x, z: q.z };
    A.view = onFoot.view;
    A.looking = false;
  };
  // The walk-in's own "Leave by the jet bridge" (jetway/walk.js), once the terminal and the bridge are ready.
  let tries = 0;
  let spot = null;
  let stood = false;
  const look = async () => {
    tries++;
    if (!onFoot.active || S.active || tries > 125) return settle();
    try {
      const w = onFoot.walker;
      // Walked off across the apron: the apron it is (and nobody is put back at the bridge).
      if (spot && Math.hypot(spot.x - w.x, spot.z - w.z) > 10) return settle(spot);
      // The bridge on your door (apron.js docks it to the player's aeroplane on a stand): stand under its cab, once.
      const br = stood ? null : ((sim.apron && sim.apron.bridges) || []).find((q) => q && q.visitor === 'player' && q.dock);
      if (br) {
        stood = true;
        S.deboardBridge = true;
        if (Math.hypot(br.dock.x - w.x, br.dock.z - w.z) > 7) onFoot.place(br.dock.x, br.dock.z, w.heading);
        spot = null;
      }
      if (!spot) spot = { x: w.x, z: w.z };
      const IA = await import('../interact.js');
      const list = IA.gather(sim, onFoot.walker) || [];
      const c = list.find((q) => q && q.id === 'jetway:up');
      if (c && typeof c.run === 'function') {
        const x0 = w.x;
        const z0 = w.z;
        c.run(sim);
        S.deboard = 'bridge';
        // Up into the bridge's cab on a frame soon (jetway/walk.js): settled once you are put there.
        let n = 0;
        const put = () => {
          n++;
          if (!onFoot.active || n > 50 || Math.hypot(onFoot.walker.x - x0, onFoot.walker.z - z0) > 2) return settle();
          return setTimeout(put, 100);
        };
        setTimeout(put, 100);
        return;
      }
    } catch (e) {
      /* the apron it is */
    }
    setTimeout(look, 200);
  };
  setTimeout(look, 300);
}

/** Metres walked from where getting off left you before the arrival pass folds to its chip. */
export const ARRIVE_AWAY = 10;

/**
 * The arrival pass is in the middle of the picture: read at the gate, in the way on the walk (the owner: "passenger
 * ui still there when i get out"). Once getting off has finished with you — never while the jet bridge is still
 * being looked for or is taking you up — walking off, another view, or getting back in folds it to a chip
 * (UI.collapsePass); a tap on the chip brings it back, and it folds again after another walk. CLOSE is CLOSE.
 */
function arrivalTick() {
  const A = S.arr;
  if (!A || A.looking || !A.anchor || S.passMode !== 'next' || !UI.passShown()) return false;
  const w = onFoot.walker;
  const gone = !onFoot.active || onFoot.view !== A.view || Math.hypot(w.x - A.anchor.x, w.z - A.anchor.z) > ARRIVE_AWAY;
  if (!gone) return false;
  const p = S.last;
  UI.collapsePass([p ? `ARRIVED ${p.to.code}` : 'ARRIVED', touch() ? 'tap for your next flights' : 'click for your next flights'], () => {
    A.anchor = { x: onFoot.walker.x, z: onFoot.walker.z };
    A.view = onFoot.view;
  });
  return true;
}

async function showNext(sim, pass) {
  const list = await places();
  const type = getAircraft(pass.type.id);
  const opts = P.nextOptions(pass, list, { need: needFor(type, worldMapOn()), seed: P.hashOf(pass.code + pass.to.id), min: legMin() });
  S.options = opts;
  S.passMode = 'next';
  const note = /^stayed/.test(S.deboard || '') ? `Still aboard: ${S.deboard.slice(8)}` : S.deboard === 'bridge' ? 'Off by the jet bridge' : '';
  UI.showPass(passHost(), { pass, mode: 'next', options: opts, keys: !touch(), history: S.history, note }, (a) => {
    if (a.startsWith('opt:')) pickOption(sim, Number(a.slice(4)));
    else {
      UI.hidePass();
      S.options = null;
    }
  });
}

/** A next flight chosen: its pass, with BOARD (and BACK to the list). */
function pickOption(sim, i) {
  const o = S.options && S.options[i];
  const last = S.last;
  if (!o || !last) return false;
  const type = getAircraft(last.type.id);
  const leg = o.legs[0];
  const final = o.legs.length > 1 ? o.legs[1].to : null;
  const conn = o.kind === 'connection';
  const pass = passFor(sim, type, leg.from, leg.to, {
    airline: last.airline, seat: last.kind, gate: '',
    leg: conn ? 2 : 1, legs: o.legs.length > 1 ? 2 : conn ? 2 : 1, final,
  });
  S.offer = { ctx: { from: 'next', go: () => goNext(sim, pass) }, pass };
  showOffer(sim, pass, () => showNext(sim, last));
  return pass;
}

/** The world for the next flight's field, then a new Free Flight in the same aeroplane at one of its gates. */
async function goNext(sim, pass) {
  const typeId = pass.type.id;
  const mo = sim.modeOpts || {};
  const weather = { time: mo.time, condition: mo.condition, windSpeedKts: mo.windSpeedKts, windDirDeg: mo.windDirDeg };
  if (pass.from.kind === 'field') {
    const WP = await import('../world-preview.js');
    const V = await preview();
    const built = V.departure ? V.departure() : null;
    if (!WP.active() || !built || built.id !== pass.from.id) {
      const done = WP.whenBuilt();
      WP.choosePreview(sim, pass.from.id);
      const ok = await Promise.race([done.then(() => true), new Promise((r) => setTimeout(() => r(false), 150000))]);
      if (!ok || !WP.active()) return false;
    }
  } else if (MAP && MAP.id !== pass.from.id) {
    sim.setMap(pass.from.id);
  }
  await sim.startMode('free', { aircraft: typeId, startAt: 'gate', taxi: false, airborne: false, ...weather });
  return sim.state === 'flying' && sim.aircraftType && sim.aircraftType.id === typeId;
}

/* ------------------------------------------------------------------ */
/* Looking, standing, walking                                          */
/* ------------------------------------------------------------------ */

function press(sim, act, down) {
  if (!S.active) return false;
  if (act === 'left' || act === 'right' || act === 'fwd' || act === 'back') {
    S.held[act] = !!down;
    return true;
  }
  if (!down) return true;
  if (act === 'view') toggleView(sim);
  else if (act === 'stand') toggleStand(sim);
  else if (act === 'skip') doSkip(sim);
  // The same way out as the key: onfoot.js getOut ends this flight, then you step down.
  else if (act === 'out') onFoot.pressO(sim);
  return true;
}

function toggleView(sim) {
  S.view = S.view === 'outside' ? 'seat' : 'outside';
  if (S.view === 'outside' && S.cabin) {
    clipModel(sim, S.cabin, false);
    S.cabin.root.visible = false;
  }
  if (S.view === 'outside' && sim.rig) {
    sim.rig.initialised = false;
    if (sim.rig.setMode && sim.rig.mode === 'cockpit') sim.rig.setMode('chase');
    if (sim.camera && S.fovWas) {
      sim.camera.fov = S.fovWas;
      sim.camera.updateProjectionMatrix();
    }
  }
  return S.view;
}

function toggleStand(sim) {
  if (S.view === 'outside') S.view = 'seat';
  if (S.standing) {
    S.standing = false;
    if (S.cabin && S.cabin.interior) S.cabin.sit();
    S.yaw = seatYaw(S.cabin);
    S.pitch = -6;
    return false;
  }
  if (S.phase === 'takeoff' || S.phase === 'landing') {
    tell(sim, 'The crew asks you to stay seated for take-off and landing', 'info', 3);
    return false;
  }
  S.standing = true;
  // A real interior: on your feet in the aisle, free to walk the whole aeroplane (its own floors, stairs and walls).
  if (S.cabin && S.cabin.interior) S.cabin.standAtSeat();
  S.aisleZ = S.cabin ? S.cabin.seatZ : 0;
  S.yaw = 0;
  S.pitch = -4;
  if (S.cabin && S.cabin.signs.belt) tell(sim, 'The seat belt sign is on — the crew would like you back in your seat soon', 'info', 3);
  return true;
}

function onPointerDown(e) {
  if (!S.active || S.view === 'outside' || S.hopping) return;
  if (e.button != null && e.button > 0) return;
  S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
}

function onPointerMove(e) {
  const d = S.drag;
  if (!d || (d.id != null && e.pointerId !== d.id)) return;
  const k = e.pointerType === 'touch' ? 0.3 : 0.22;
  S.yaw -= (e.clientX - d.x) * k;
  S.pitch -= (e.clientY - d.y) * k;
  d.x = e.clientX;
  d.y = e.clientY;
  clampLook();
}

function onPointerUp(e) {
  if (S.drag && (S.drag.id == null || e.pointerId === S.drag.id)) S.drag = null;
}

let dragOn = null;
function startDrag(sim) {
  const el = sim.renderer && sim.renderer.domElement;
  if (!el || dragOn === el) return;
  stopDrag(sim);
  el.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  dragOn = el;
}

function stopDrag() {
  if (!dragOn) return;
  dragOn.removeEventListener('pointerdown', onPointerDown);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerUp);
  dragOn = null;
  S.drag = null;
}

/**
 * The look round, held inside the cabin: seated, as far as a head turns (never round into your own seat back,
 * never down through the seat in front); standing, all the way round, the floor and the bins the limits.
 */
export const LOOK = Object.freeze({ seatYaw: 100, seatUp: 38, seatDown: -48, standUp: 50, standDown: -60 });
function clampLook() {
  if (S.standing) {
    S.yaw = ((((S.yaw + 180) % 360) + 360) % 360) - 180;
    S.pitch = Math.max(LOOK.standDown, Math.min(LOOK.standUp, S.pitch));
  } else {
    S.yaw = Math.max(-LOOK.seatYaw, Math.min(LOOK.seatYaw, S.yaw));
    S.pitch = Math.max(LOOK.seatDown, Math.min(LOOK.seatUp, S.pitch));
  }
}

/* ------------------------------------------------------------------ */
/* Every frame                                                         */
/* ------------------------------------------------------------------ */

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _ql = new THREE.Quaternion();
const _eye = new THREE.Vector3();

function ensureCabin(sim) {
  if (S.cabin || !sim.aircraftType) return S.cabin;
  const md = sim.model && sim.model.userData && sim.model.userData.doors;
  const doors = md && Array.isArray(md.list) && md.list.length ? md.list : doorsFor(sim.aircraftType.id) || [];
  try {
    const low = ((sim.qualityBuilt || (sim.settings && sim.settings.quality)) === 'low');
    const seed = P.hashOf(S.pass.code) % 100000;
    if (INTERIORS && hasInterior(sim.aircraftType.id)) {
      try {
        S.cabin = new INTERIORS.Interior(sim.aircraftType, doors, S.pass, seed, { low });
      } catch (e) {
        console.warn('[passenger] the interior could not be built; the generic cabin instead', e);
        S.cabin = null;
      }
    }
    if (!S.cabin) S.cabin = new PaxCabin(sim.aircraftType, doors, S.pass, seed, { low });
  } catch (e) {
    console.warn('[passenger] no cabin', e);
    S.cabin = null;
    return null;
  }
  sim.scene.add(S.cabin.root);
  // The pass names the seat in this cabin's own rows; if this cabin moved it (a pass made before the aeroplane's
  // own doors were known), the pass, the card and the banner all take the seat you are really in.
  const letters = P.seatLetters(S.cabin.abreast);
  const seat = `${S.cabin.row + 1}${letters[S.cabin.col] || 'A'}`;
  S.pass.row = S.cabin.row;
  S.pass.col = S.cabin.col;
  S.pass.kind = S.cabin.kind;
  if (seat !== S.pass.seat) {
    S.pass.seat = seat;
    S.seatMoved = (S.seatMoved || 0) + 1;
    objective(sim);
  }
  if (S.syncT != null) S.syncT = 0;
  S.yaw = seatYaw(S.cabin);
  S.pitch = -6;
  S.cabin.setBoarding(S.boarded ? null : 0);
  S.cabin.setSigns(true, true);
  return S.cabin;
}

/*
 * The aeroplane's own model has parts that run through the cabin's space (a
 * wing box, a real model's inner faces): seen from a seat they cover the
 * carpet and come up through the seats. While riding, every material of the
 * model clips away what lies inside the cabin's box (six planes, their
 * intersection clipped: three.js clipIntersection), following the aeroplane
 * every frame; the skin, the wings and the engines outside it are untouched.
 * Out of the cabin view the box is moved out of the world, so nothing
 * recompiles; at the end of the trip the planes come off.
 */
const CLIP = { planes: null, mats: new Set(), model: null, wasLocal: null };
const _cn = new THREE.Vector3();
const _cp = new THREE.Vector3();

function clipModel(sim, c, on) {
  const model = sim.model;
  const r = sim.renderer;
  if (!CLIP.planes) CLIP.planes = [0, 1, 2, 3, 4, 5].map(() => new THREE.Plane());
  if (!on) {
    // Nothing is behind every plane at once when one of them has the whole world in front of it.
    for (const p of CLIP.planes) p.set(_cn.set(1, 0, 0), 1e9);
    return;
  }
  if (r && CLIP.wasLocal == null) {
    CLIP.wasLocal = !!r.localClippingEnabled;
    r.localClippingEnabled = true;
  }
  // (Again now and then: a real model's skin or a repaint brings new materials.)
  CLIP.scan = (CLIP.scan || 0) + 1;
  if (model && (CLIP.model !== model || CLIP.scan % 90 === 0)) {
    CLIP.model = model;
    model.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || CLIP.mats.has(m)) continue;
        m.clippingPlanes = CLIP.planes;
        m.clipIntersection = true;
        m.needsUpdate = true;
        CLIP.mats.add(m);
      }
    });
  }
  const C = c.cab;
  const q = model ? model.quaternion : sim.aircraft.quat;
  const o = model ? model.position : sim.aircraft.pos;
  // (A real interior is two decks and a flight deck: one box round all of it, its own numbers.)
  const K = c.clip || { x: c.W - 0.01, y1: C.ceilingY + 0.02, y0: c.y0 - 0.25, zr: c.zr - 0.02, zf: c.zf + 0.02 };
  const box = [
    [1, 0, 0, K.x, 0, 0], [-1, 0, 0, -K.x, 0, 0],
    [0, 1, 0, 0, K.y1, 0], [0, -1, 0, 0, K.y0, 0],
    [0, 0, 1, 0, 0, K.zr], [0, 0, -1, 0, 0, K.zf],
  ];
  box.forEach((b, i) => {
    _cn.set(b[0], b[1], b[2]).applyQuaternion(q);
    _cp.set(b[3], b[4], b[5]).applyQuaternion(q).add(o);
    CLIP.planes[i].setFromNormalAndCoplanarPoint(_cn, _cp);
  });
}

function unclipModel(sim) {
  for (const m of CLIP.mats) {
    m.clippingPlanes = null;
    m.clipIntersection = false;
    m.needsUpdate = true;
  }
  CLIP.mats.clear();
  CLIP.model = null;
  if (sim.renderer && CLIP.wasLocal != null) sim.renderer.localClippingEnabled = CLIP.wasLocal;
  CLIP.wasLocal = null;
}

function cabinCamera(sim, dt, cam) {
  const c = ensureCabin(sim);
  if (!c) return false;
  clipModel(sim, c, true);
  const model = sim.model;
  const ac = sim.aircraft;
  const pos = model ? model.position : ac.pos;
  const q = model ? model.quaternion : ac.quat;
  c.root.position.copy(pos);
  c.root.quaternion.copy(q);
  c.root.visible = true;
  S.camOn = true;
  if (S.standing) c.aisleEye(S.aisleZ, _eye);
  else c.seatEye(_eye);
  _eye.applyQuaternion(q).add(pos);
  cam.position.copy(_eye);
  _e.set(S.pitch * D2R, S.yaw * D2R, 0, 'YXZ');
  _ql.setFromEuler(_e);
  cam.quaternion.copy(q).multiply(_ql);
  cam.up.set(0, 1, 0);
  if (S.fovWas == null) S.fovWas = cam.fov;
  // The rig's own views keep their near plane 0.3-0.5 m out: in a seat the wall and the seat back are closer than that.
  if (Math.abs(cam.fov - 70) > 0.01 || cam.near !== 0.05) {
    cam.fov = 70;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
  }
  cam.updateMatrixWorld();
  S.frames.cabin++;
  return true;
}

function progress(sim) {
  const T = S.trip;
  const ac = sim.aircraft;
  if (!T || !ac) return 0;
  if (S.arrived) return 1;
  if (!S.cap || !S.cap.departed) return 0;
  if (T.hopFrom || S.hopped) return 0.75 + 0.25 * Math.max(0, Math.min(1, 1 - Math.hypot(ac.pos.x - T.F.cx, ac.pos.z - T.F.cz) / 12000));
  if (T.dest) {
    const d = Math.hypot(ac.pos.x - T.F.cx, ac.pos.z - T.F.cz);
    if (!S.dist0) S.dist0 = Math.max(d, 1);
    return Math.max(0, Math.min(0.98, 1 - d / S.dist0));
  }
  // An island crossing: up to three quarters by the crossing.
  return Math.min(0.7, (S.cruiseT / HOP_AFTER) * 0.5 + (S.phase === 'cruise' ? 0.2 : S.phase === 'climb' ? 0.1 : 0));
}

function doing() {
  const p = S.pass;
  const alt = S.sim && S.sim.aircraft ? `${(Math.round((S.sim.aircraft.readouts().altFt || 0) / 100) * 100).toLocaleString('en-GB')} ft` : '';
  switch (S.phase) {
    case 'boarding': return `Boarding · ${Math.min(100, Math.round((S.boardT / BOARD_S) * 100))}% aboard`;
    case 'pushback': return 'Doors closed · pushing back';
    case 'taxi': return 'Taxiing to the runway';
    case 'takeoff': return 'Take-off';
    case 'climb': return `Climbing · ${alt}`;
    case 'cruise': return `Cruise · ${alt} · to ${p.to.name}`;
    case 'descent': return `Descending into ${p.to.name}`;
    case 'approach': return `Approach · ${alt}`;
    case 'landing': return 'Landing';
    case 'taxi-in': return `Taxiing to the gate · ${p.to.name}`;
    case 'arrived': return `Arrived · ${p.to.name}`;
    default: return '';
  }
}

function cardTick(sim, dt) {
  S.syncT -= dt;
  if (S.syncT > 0) return;
  S.syncT = 0.2;
  const c = S.cabin;
  const signs = P.signsFor(S.phase || 'boarding');
  const t = touch();
  const skip = !S.boarded ? ['SKIP BOARDING', t ? 'everybody aboard now' : `${kn('paxSkip')} · everybody aboard now`]
    : P.canSkip(S.phase) ? ['SKIP TO DESCENT', t ? 'the cruise goes by' : `${kn('paxSkip')} · the cruise goes by`] : null;
  UI.syncCard({
    seat: S.pass.seat,
    doing: `${S.pass.flight} · ${doing()}`,
    belt: signs.belt,
    smoke: signs.smoke,
    view: S.view === 'outside' ? ['YOUR SEAT', t ? 'back inside' : `${kn('paxView')} · back inside`] : ['OUTSIDE', t ? 'see the aeroplane' : `${kn('paxView')} · see the aeroplane`],
    stand: S.standing ? ['SIT DOWN', t ? 'back to your seat' : `${kn('paxStand')} · back to your seat`] : ['STAND UP', t ? WALK_WORDS(c) : `${kn('paxStand')} · ${WALK_WORDS(c)}`],
    standing: S.standing,
    skip,
    // The way off, when the walker's own rule would let you step down (at the gate, onfoot.cannotGetOut): O, as a button.
    out: !S.hopping && !onFoot.cannotGetOut(sim) ? ['GET OUT', t ? 'leave the flight here' : `${kn('getOut')} · leave the flight here`] : null,
    keys: { left: t ? 'hold' : kn('paxLookLeft'), right: t ? 'hold' : kn('paxLookRight'), fwd: t ? 'hold' : kn('paxForward'), back: t ? 'hold' : kn('paxBack') },
    note: S.view === 'outside' ? 'Outside view' : S.standing && c && c.interior ? `${PLACE_WORDS[String(c.place()).split(':')[0]] || 'On board'} · walk the way you look, the stairs join the decks` : t ? 'Drag on the picture to look round' : 'Drag the mouse to look round',
  });
  if (c) c.drawMap(progress(sim), S.pass.from.code, S.pass.to.code, S.phase === 'cruise' ? `${S.pass.to.name}` : doing().split(' · ')[0]);
}

function phaseTick(sim) {
  const cap = S.cap;
  if (!cap) return;
  const ph = P.paxPhase(cap.phase, { boarded: S.boarded, descending: S.descending || !!(cap.flags && cap.flags.descending && S.trip && S.trip.dest) });
  if (ph === S.phase) return;
  S.phase = ph;
  S.seen.push(ph);
  const sg = P.signsFor(ph);
  if (S.cabin) S.cabin.setSigns(sg.belt, sg.smoke);
  pa(sim, P.announcement(ph, S.pass, { minutes: S.trip && S.trip.minutes }));
  if (ph === 'cruise') S.cruiseT = 0;
  // Up for the take-off or the landing: back to the seat.
  if ((ph === 'takeoff' || ph === 'landing') && S.standing) {
    S.standing = false;
    if (S.cabin && S.cabin.interior) S.cabin.sit();
    S.yaw = seatYaw(S.cabin);
    tell(sim, 'Back to your seat: the crew is seated for ' + (ph === 'takeoff' ? 'take-off' : 'landing'), 'info', 3);
  }
}

function update(sim, dt) {
  if (!S.active) {
    arrivalTick();
    return;
  }
  if (S.hopping) return;
  const ac = sim.aircraft;
  if (!ac || sim.mode !== 'free') {
    end(sim, 'new flight');
    return;
  }
  if (ac.crashed) {
    end(sim, 'crash');
    return;
  }
  // On the apron, however you got there (O is answered by onfoot.js getOut, which ends the flight itself): not riding.
  if (onFoot.active) {
    end(sim, 'got out');
    return;
  }
  if (!(dt > 0)) return;
  // The cabin is only in the world while you look from inside it (cabinCamera, after this, puts it in the
  // aeroplane and shows it): from the outside view, or with the camera somebody else's, it was left hanging
  // where the aeroplane had been — a white box of windows over the apron, people walking down its aisle.
  if (S.cabin && !S.camOn) S.cabin.root.visible = false;
  S.camOn = false;
  dt = Math.min(dt, 0.1);
  S.t += dt;
  S.since += dt;
  // Riding: the HUD and thumbs stay away even after something else brought them back.
  if (sim.riding !== ac) sim.riding = ac;
  if (sim.override !== S.ctrl) {
    if (sim.override) S.prevOverride = sim.override;
    sim.override = S.ctrl;
  }
  if (!S.boarded) {
    S.boardT += dt;
    const f = S.boardT / BOARD_S;
    if (S.cabin) S.cabin.setBoarding(Math.min(1, f));
    if (f >= 1) {
      S.boarded = true;
      if (S.cabin) S.cabin.setBoarding(null);
    }
  }
  if (S.cap) S.cap.update(dt);
  if (S.cap && S.cap.divert) divertTick(sim);
  phaseTick(sim);
  // The trip's line folds away after a read, as a pilot's does (the HUD keeps a rider's open: hud.js _riding).
  if (S.since > 9 && !S.folded && sim.hud && typeof sim.hud.foldObjective === 'function') {
    S.folded = true;
    try {
      sim.hud.foldObjective();
    } catch (e) {
      /* it stays open */
    }
  }
  if (S.phase === 'cruise') S.cruiseT += dt;
  // The island crossing: a while into the cruise, or before the route turns for home.
  const T = S.trip;
  if (T && T.hop && !S.hopped && S.cap) {
    // (A cruise that never comes — a long climb — crosses after a while of it, before the route turns for home.)
    if (S.phase === 'climb') S.climbT = (S.climbT || 0) + dt;
    if (S.phase === 'cruise' && S.cruiseT > HOP_AFTER) hop(sim, 'cruise');
    else if (S.phase === 'climb' && S.climbT > 300) hop(sim, 'long climb');
    else if (T.route.findIndex((p) => p.crz) >= 0 && S.cap.wp > T.route.findIndex((p) => p.crz)) hop(sim, 'out of sea');
    else if (S.cap.phase === 'approach' || S.cap.phase === 'reposition') hop(sim, S.cap.phase);
  }
  if (S.cap && S.cap.phase === 'done') {
    S.doneT += dt;
    if (S.doneT > 2.5) {
      arrive(sim);
      return;
    }
  }
  // Walking and looking with the keys or the card's held buttons.
  if (S.held.left) S.yaw += 70 * dt;
  if (S.held.right) S.yaw -= 70 * dt;
  if (S.standing && S.cabin && S.cabin.interior) {
    // A real interior: the way you are looking, on its floors and stairs, round its furniture (interiors/plan.js stepWalk).
    const v = (S.held.fwd ? 1 : 0) - (S.held.back ? 1 : 0);
    if (v) {
      const a = S.yaw * D2R;
      S.cabin.walk(-Math.sin(a) * v * WALK_MS * dt, -Math.cos(a) * v * WALK_MS * dt);
    }
    S.aisleZ = S.cabin.walker.z;
  } else if (S.standing && S.cabin) {
    const v = (S.held.fwd ? -1 : 0) + (S.held.back ? 1 : 0);
    if (v) {
      // Along the cabin, the way you face (forward is -z), at a walk.
      const fwd = Math.cos(S.yaw * D2R) >= 0 ? 1 : -1;
      S.aisleZ = S.cabin.clampAisle(S.aisleZ + v * fwd * 1.1 * dt);
    }
  }
  clampLook();
  if (S.cabin) {
    S.cabin.poseCrew(dt, S.phase === 'cruise');
    S.cabin.setNight(!!(sim.weather && sim.weather.isNight));
    // A real interior (the 747's, the A380's) follows the hour itself: the day round its windows, its night lights.
    const sky = S.cabin.setSky && sim.weather && sim.weather.timeInfo;
    if (sky) S.cabin.setSky(sky.daylight, sky.sunElev);
    // ... and what is outside its windows (snow going by, while the holiday decorations are up and it is snowing).
    if (S.cabin.setOutside) S.cabin.setOutside(sim, dt);
    // The rounded seats and the full people follow you up and down the aisle.
    S.cabin.setFocus(S.standing ? S.aisleZ : S.cabin.seatZ);
  }
  if (S.view !== 'outside') startDrag(sim);
  cardTick(sim, dt);
}

/** Keys while riding: ours, the game's pause/help/map/mute ones, and nothing that would touch the aeroplane. */
const PASS_THROUGH = ['pause', 'help', 'mute', 'hideUi', 'minimap', 'minimapRange', 'worldMap'];
function key(sim, code, down) {
  if (!S.active) {
    // At the gate with a pass up: 1-4 choose, as the departures board's own numbers do.
    if (!down || !UI.passShown()) return false;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (!m) return false;
    const n = Number(m[1]);
    if (S.offer && n === 1) {
      board(sim);
      return true;
    }
    if (S.options && !S.offer && n <= S.options.length) {
      pickOption(sim, n - 1);
      return true;
    }
    return false;
  }
  if (S.hopping) return true;
  const held = (id) => {
    if (!isKey(sim, id, code)) return false;
    return true;
  };
  if (held('paxLookLeft')) S.held.left = down;
  else if (held('paxLookRight')) S.held.right = down;
  else if (held('paxForward')) S.held.fwd = down;
  else if (held('paxBack')) S.held.back = down;
  else if (isKey(sim, 'paxView', code)) {
    if (down) toggleView(sim);
  } else if (isKey(sim, 'paxStand', code)) {
    if (down) toggleStand(sim);
  } else if (isKey(sim, 'paxSkip', code)) {
    if (down) doSkip(sim);
  } else if (PASS_THROUGH.some((id) => isKey(sim, id, code))) return false;
  return true;
}

let installed = false;
function install(sim) {
  if (installed) return;
  installed = true;
  loadHistory();
  UI.addCss();
  // The stand's prompt ("press P for the ground crew") is the crew's business, not the passenger's.
  onServicesPrompt(() => (S.active ? { html: 'The crew is working with the ground crew.' } : null));
  registerExtension({
    id: 'passenger',
    update,
    key,
    camera(s, dt, cam) {
      if (!S.active || S.hopping || S.view === 'outside' || !cam || s.state !== 'flying') return false;
      return cabinCamera(s, dt, cam);
    },
    startMode(s, mode) {
      // Another flight (not the one being sat down in, not the crossing).
      if (S.active && !S.hopping && S.since > 1.5) end(s, 'new flight');
      // A pass left up over a flight started some other way goes away.
      if (!S.boarding && !S.active) {
        UI.hidePass();
        S.offer = null;
        S.options = null;
      }
      void mode;
    },
    stop(s) {
      if (S.active && !S.hopping) end(s, 'menu');
      if (!S.hopping) {
        UI.hidePass();
        S.offer = null;
        S.options = null;
      }
    },
    hudAction(s, action) {
      // The HUD's camera button is VIEW while riding.
      if (!S.active || action !== 'camera') return false;
      toggleView(s);
      return true;
    },
    touchState() {
      return { passenger: S.active };
    },
    devActions: [
      {
        label: 'Passenger: an A320 at a gate, as a passenger',
        hint: 'Free Flight at a gate, then the boarding pass and the cabin (the crew flies)',
        run(s) {
          if (typeof s.startMode !== 'function') return;
          s.startMode('free', { aircraft: 'a320', startAt: 'gate', taxi: false }).then(() => start(s, { wait: true, typeId: 'a320', from: 'dev' }));
        },
      },
    ],
  });
}

/** For the tests and the console. */
export function state() {
  const c = S.cabin;
  return {
    active: S.active,
    ended: S.endWhy,
    phase: S.phase,
    seen: S.seen.slice(),
    capPhase: S.cap ? S.cap.phase : '',
    seats: (() => {
      if (!S.pass) return null;
      const card = UI.cardEl();
      const cs = card && card.querySelector('.pax-seat') ? card.querySelector('.pax-seat').textContent.replace(/^SEAT\s*/, '') : '';
      const ob = typeof document !== 'undefined' && document.querySelector('.hud-objective-text') ? document.querySelector('.hud-objective-text').textContent : '';
      const bm = /seat (\w+)/i.exec(ob);
      const cab = S.cabin ? `${S.cabin.row + 1}${P.seatLetters(S.cabin.abreast)[S.cabin.col] || 'A'}` : '';
      return { pass: S.pass.seat, card: cs, banner: bm ? bm[1] : '', cabin: cab, moved: S.seatMoved || 0 };
    })(),
    hushed: S.hushed.slice(-10),
    pass: S.pass ? { flight: S.pass.flight, from: S.pass.from.code, to: S.pass.to.code, toId: S.pass.to.id, seat: S.pass.seat, kind: S.pass.kind, gate: S.pass.gate, airline: S.pass.airline.name, leg: S.pass.leg, legs: S.pass.legs } : null,
    trip: S.trip ? { hop: S.trip.hop ? S.trip.hop.id : null, dest: S.trip.dest ? S.trip.dest.id : null, route: S.trip.route.length, cruiseFt: S.trip.cruiseFt, hopFrom: !!S.trip.hopFrom } : null,
    boarded: S.boarded,
    hopped: S.hopped,
    hopping: S.hopping,
    hopErr: S.hopErr,
    hopWhy: S.hopWhy || '',
    diverted: S.diverted || null,
    skips: S.skips,
    skipMoved: S.skipMoved || 0,
    view: S.view,
    standing: S.standing,
    yaw: S.yaw,
    pitch: S.pitch,
    aisleZ: S.aisleZ,
    pa: S.pa.slice(-12),
    atcHeard: S.atcHeard.length,
    cabin: c ? c.stats() : null,
    frames: { ...S.frames },
    deboard: S.deboard || '',
    deboardBridge: !!S.deboardBridge,
    options: S.options ? S.options.map((o) => ({ kind: o.kind, legs: o.legs.map((l) => `${l.from.code}-${l.to.code}`) })) : null,
    offer: S.offer ? { flight: S.offer.pass.flight, from: S.offer.pass.from.code, to: S.offer.pass.to.code } : null,
    history: S.history.slice(),
    log: S.cap ? S.cap.log.slice(-20) : [],
    passShown: UI.passShown(),
    passChip: UI.passCollapsed(),
    arriving: !!(S.arr && S.arr.looking),
    card: UI.cardEl(),
  };
}

export const __passenger = { S, C, CLIP, press, doSkip, hop, skipAlong, toggleView, toggleStand, arrive, showNext, pickOption, board, passFor, places, here };
