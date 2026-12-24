/**
 * FLY AS CO-PILOT (the owner, 2026-11-28: "i say we make co pilot flying,
 * then passenger"). Fetched the first time the right-hand seat is chosen
 * (./hook.js: the jet bridge's door menu, a walk-up to a parked airliner, the
 * SYSTEMS panel), never at first load.
 *
 *   THE SEAT     the camera's eye moves across to the first officer's side
 *                (the cockpit's eye mirrored over the centreline), with your
 *                own hands on the right-hand yoke and the thrust levers
 *                (cockpit-plus/pilot.js, seat 'right'); the captain is the
 *                left seat's pilot, with a head now.
 *   THE CAPTAIN  ./captain.js flies a short trip: start-up, pushback, taxi,
 *                take-off, a route via NAV, the approach, the landing, the
 *                taxi to a stand. On an island map it is round a neighbouring
 *                island and back (each map has one airport); on the World Map
 *                to the nearest other field that can take the type.
 *   TALKING      short subtitle lines in the instructor's style — never
 *                text-to-speech (./lines.js) — and his radio calls; the tower
 *                answers as it always does (game/atc-director.js).
 *   JOBS         he asks: the checklists (tapped through on the card), flaps,
 *                gear, the parking brake, the approach from ATC on the RADIO
 *                card. Done in time scores; missed, he does it himself.
 *   CONTROL      3 (copilotControl) or the card's button: I HAVE CONTROL —
 *                you fly, he monitors and calls out (speed, sink rate, bank
 *                angle...) — and back again, when he picks the plan up from
 *                wherever you are. Anything dangerous and he takes it back.
 *   DEBRIEF      at the stand: Flight complete, the trip, the landing, the
 *                co-pilot score and credits (game/progression.js award, priced
 *                like an Easy airline mission).
 */
import { registerExtension } from '../../game/extensions.js';
import { isKey, keyName } from '../../flight/input.js';
import * as THREE from '../../vendor/three.module.js';
import { VOICES } from '../../audio/atc.js';
import { AIRPORT, MAP } from '../../world/terrain.js';
import { MAPS } from '../../world/maps.js';
import { isBigJet } from '../../world/spawns.js';
import { landingDir } from '../../world/navfield.js';
import { standAt } from '../../world/airport-layout.js';
import { SPEC } from '../../aircraft/physics.js';
import { performanceFor } from '../../aircraft/types.js';
import * as Prog from '../../game/progression.js';
import { quickStart } from '../aircraft-power.js';
import { atcPlusReady } from '../pilot-systems.js';
import { onServicesPrompt } from '../airport-services.js';
import { buildPilot, seatEye, OUTFIT } from '../cockpit-plus/pilot.js';
import { Captain, islandRoute, worldRoute, groundField, routeTop, wayInNow } from './captain.js';
import { makeLines, CAPTAINS, CHECKLISTS } from './lines.js';
import { buildCard, syncCard, removeCard, cardEl } from './ui.js';
import { multiCrew } from './hook.js';

const FT = 3.28084;
const KT = 0.514444;
const COPILOT_AS = { difficulty: 'Easy', category: 'airline' };
const POINTS = 10;

const S = {
  active: false,
  sim: null,
  cap: null,
  you: false,
  name: '',
  say: null,
  tasks: new Map(),
  order: [],
  talk: [],
  talkCool: 0,
  said: [],
  seat: { cp: null, base: null, want: null, dx: 0, fo: null, head: null, tried: false },
  callCool: {},
  callAll: 0,
  takeovers: 0,
  handovers: 0,
  trip: null,
  t: 0,
  since: 0,
  plus: null,
  doneT: 0,
  debrief: null,
  landing: null,
  landedBy: '',
  syncT: 0,
  ctrl: null,
  prevOverride: null,
  from: '',
};

/* ------------------------------------------------------------------ */
/* Talking                                                             */
/* ------------------------------------------------------------------ */

function slots() {
  const sim = S.sim;
  const atc = sim && sim.atc;
  const T = S.trip || {};
  return {
    name: S.name,
    cs: (atc && atc.callsign) || (sim.aircraftType && sim.aircraftType.callsign) || '',
    field: (atc && atc.field) || '',
    rw: T.F ? (T.F.dir > 0 ? 'zero nine' : 'two seven') : '',
    dest: T.destName || '',
    via: T.viaName || '',
    min: T.minutes || 8,
  };
}

/** Queue a line. `urgent`: now, ahead of anything waiting (a callout). */
function say(key, extra = null, { urgent = false } = {}) {
  if (!S.say) return '';
  const text = S.say(key, { ...slots(), ...(extra || {}) });
  if (!text) return '';
  if (urgent) S.talk.unshift({ text, urgent: true });
  else {
    S.talk.push({ text });
    // A long queue is old news: keep the latest few.
    while (S.talk.length > 4) S.talk.splice(S.talk.findIndex((l) => !l.urgent), 1);
  }
  return text;
}

function speak(sim, text) {
  S.said.push(text);
  if (S.said.length > 200) S.said.shift();
  try {
    if (sim.audio && sim.audio.available) sim.speak(text, 'captain');
    else if (sim.hud && sim.hud.setSubtitle) sim.hud.setSubtitle(text, `Captain ${S.name}`, 3.5);
  } catch (e) {
    /* words are a nicety */
  }
}

function talkTick(sim, dt) {
  S.talkCool -= dt;
  if (!S.talk.length || S.talkCool > 0) return;
  const atc = sim.atc;
  const line = S.talk[0];
  if (!line.urgent && atc && atc.cool > 0) return;
  S.talk.shift();
  speak(sim, line.text);
  S.talkCool = 1.4 + line.text.length * 0.045;
  // The tower waits for him to finish (atc-director.js: say() is silent while it cools).
  if (atc) atc.cool = Math.max(atc.cool || 0, S.talkCool * 0.85);
}

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

const touch = () => !!(S.sim && S.sim.touch) || (typeof document !== 'undefined' && document.documentElement.classList.contains('is-touch-device'));
const kn = (a) => {
  try {
    return keyName(a, S.sim);
  } catch (e) {
    return '';
  }
};
const hint = (key, pad) => (touch() ? `Tap ${pad}` : `Press ${kn(key)}${pad ? ` or tap ${pad}` : ''}`);

/** What each job is, how it is done, and what he does if it is not. */
const JOBS = {
  checklist: { title: 'Read the before-start checklist', list: 'before', window: 45, ask: 'checklistAsk', thanks: 'checklistDone' },
  flapsTakeoff: { title: 'Flaps 1 for take-off', hint: () => hint('flapsDown', 'FLAPS'), window: 25, ask: 'flapsTakeoffAsk', check: (ac) => ac.flapStep() >= 1, fallback: (ac) => ac.setFlaps(1) },
  gearUp: { title: 'Gear up', hint: () => hint('gear', 'GEAR'), window: 12, ask: 'gearUpAsk', check: (ac) => !ac.gearDown, fallback: (ac) => ac.gearDown && ac.toggleGear() },
  flapsUp: { title: 'Flaps up', hint: () => (touch() ? 'Tap FLAPS until UP' : `Press ${kn('flapsUp')} until flaps are up`), window: 20, ask: 'flapsUpAsk', check: (ac) => ac.flapStep() === 0, fallback: (ac) => ac.setFlaps(0) },
  radio: {
    title: 'Ask ATC for the approach',
    hint: () => (touch() ? 'Tap ATC (the radio), then ILS APPROACH' : `Press ${kn('atcRequest')} for the radio, then ILS APPROACH`),
    window: 60, ask: 'radioAsk', thanks: 'radioDone',
    check: () => radioAsked(),
  },
  readback: {
    title: 'Answer ATC: read it back',
    hint: () => (touch() ? 'Tap READBACK' : `Press ${kn('atcRequest')} or click READBACK`),
    window: 14, ask: 'readbackAsk',
    check: () => !pendingAtc(),
    fallback: () => {
      try {
        if (S.plus && pendingAtc()) S.plus.readback(S.sim);
      } catch (e) {
        /* the controller will ask again */
      }
    },
  },
  approachChecklist: { title: 'Read the approach checklist', list: 'approach', window: 45, ask: 'approachChkAsk', thanks: 'checklistDone' },
  flaps1: { title: 'Flaps 1', hint: () => hint('flapsDown', 'FLAPS'), window: 20, ask: 'flaps1Ask', check: (ac) => ac.flapStep() >= 1, fallback: (ac) => ac.flapStep() < 1 && ac.setFlaps(1) },
  gearDown: { title: 'Gear down', hint: () => hint('gear', 'GEAR'), window: 15, ask: 'gearDownAsk', check: (ac) => ac.gearDown, fallback: (ac) => !ac.gearDown && ac.toggleGear() },
  parkBrake: {
    title: 'Set the parking brake',
    hint: () => (touch() ? 'Tap GROUND, then PARKING BRAKE' : `Press ${kn('parkingBrake')}`),
    window: 20, ask: 'parkAsk', check: (ac) => !!ac.parkingBrake,
    fallback: (ac) => {
      ac.parkingBrake = true;
      ac.parkSet = true;
    },
  },
};

/** How many of the controller's instructions wait for a readback (features/atc-plus.js). */
function pendingAtc() {
  try {
    return S.plus && typeof S.plus.pendingCount === 'function' ? S.plus.pendingCount() : 0;
  } catch (e) {
    return 0;
  }
}

function radioAsked() {
  const P = S.plus;
  if (!P || typeof P.state !== 'function') return false;
  try {
    const st = P.state();
    const you = String(st.lastYou || '');
    return (you && you !== S.radioWas && /ils|visual|approach/i.test(you)) || (!!st.approach && st.approach !== S.approachWas);
  } catch (e) {
    return false;
  }
}

/** A job's kind: 'readback:3' is the third readback. */
const jobOf = (id) => String(id).split(':')[0];

/** The captain asks for a job (once a trip). */
function ask(id, delay = 0, window = 0) {
  if (!S.active || S.tasks.has(id) || !JOBS[jobOf(id)]) return;
  const J = JOBS[jobOf(id)];
  const ac = S.sim.aircraft;
  if (id === 'radio' && S.plus) {
    try {
      const st = S.plus.state();
      S.radioWas = String(st.lastYou || '');
      S.approachWas = st.approach;
    } catch (e) {
      /* asked fresh */
    }
  }
  const task = { id, state: delay > 0 ? 'soon' : 'open', t: -delay, window: window || J.window, at: 0, items: J.list ? CHECKLISTS[J.list].items : null };
  S.tasks.set(id, task);
  S.order.push(id);
  if (delay <= 0) openTask(task, ac);
}

function openTask(task, ac) {
  const J = JOBS[jobOf(task.id)];
  task.state = 'open';
  task.t = 0;
  say(J.ask);
  // Done already (the gear up before he asked): that counts.
  if (J.check && J.check(ac)) closeTask(task, 'done');
}

function closeTask(task, how) {
  if (task.state === 'done' || task.state === 'missed') return;
  task.state = how;
  task.took = task.t;
  const J = JOBS[jobOf(task.id)];
  if (how === 'done') say(J.thanks || 'thanks');
  else {
    if (J.fallback) {
      try {
        J.fallback(S.sim.aircraft);
      } catch (e) {
        /* he tried */
      }
    }
    say('missed');
  }
}

function tasksTick(sim, dt) {
  const ac = sim.aircraft;
  for (const id of S.order) {
    const task = S.tasks.get(id);
    if (task.state === 'soon') {
      if (!S.you) task.t += dt;
      if (task.t >= 0) openTask(task, ac);
      continue;
    }
    if (task.state !== 'open') continue;
    const J = JOBS[jobOf(id)];
    // Not while you fly: he is not asking, he is watching.
    if (!S.you) task.t += dt;
    if (J.check ? J.check(ac) : task.items && task.at >= task.items.length) closeTask(task, 'done');
    else if (task.t > task.window) closeTask(task, 'missed');
  }
}

/** The first job waiting, for the card. */
function currentTask() {
  for (const id of S.order) {
    const t = S.tasks.get(id);
    if (t.state === 'open') return t;
  }
  return null;
}

/** The checklist's next line, ticked (the card's ✓ button). */
function checkLine() {
  const t = currentTask();
  if (!t || !t.items) return false;
  if (t.at < t.items.length) t.at++;
  if (t.at >= t.items.length) closeTask(t, 'done');
  return true;
}

function score() {
  let max = 0;
  let got = 0;
  let done = 0;
  let asked = 0;
  for (const t of S.tasks.values()) {
    if (t.state !== 'done' && t.state !== 'missed') continue;
    asked++;
    max += POINTS;
    if (t.state === 'done') {
      done++;
      got += POINTS;
    }
  }
  const pct = max ? Math.round((100 * got) / max) : 100;
  return { pct: Math.max(0, Math.min(100, pct - 15 * S.takeovers)), done, asked };
}

const C = {
  say: (key, extra, opts) => say(key, extra, opts || {}),
  radio: (key, extra) => say(key, extra),
  ask: (id, delay) => ask(id, delay),
  isDone: (id) => !!S.tasks.get(id) && S.tasks.get(id).state === 'done',
  isClosed: (id) => {
    const t = S.tasks.get(id);
    return !t || t.state === 'done' || t.state === 'missed';
  },
  slots: () => slots(),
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

/* ------------------------------------------------------------------ */
/* The seat                                                            */
/* ------------------------------------------------------------------ */

function captainHead(cp) {
  const o = OUTFIT.airliner;
  const E = cp.userData.eye || new THREE.Vector3(-0.24, 0.46, 0.06);
  const g = new THREE.Group();
  g.name = 'copilot: the captain\'s head';
  const skin = new THREE.MeshStandardMaterial({ color: o.hand, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.9 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), skin);
  head.scale.set(0.92, 1.12, 1);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), dark);
  hair.position.set(0, 0.02, 0.006);
  hair.scale.set(0.95, 1.05, 1.02);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.008, 6, 18, Math.PI), dark);
  band.rotation.y = Math.PI / 2;
  band.position.y = 0.005;
  const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), dark);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(-0.098, -0.01, 0);
  const cupR = cupL.clone();
  cupR.position.x = 0.098;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 10), skin);
  neck.position.y = -0.13;
  for (const m of [head, hair, band, cupL, cupR, neck]) {
    m.renderOrder = -100;
    m.userData.noBatch = true;
    g.add(m);
  }
  g.position.set(E.x, E.y - 0.01, E.z + 0.06);
  cp.add(g);
  g.userData.dispose = () => {
    cp.remove(g);
    g.traverse((m) => m.geometry && m.geometry.dispose());
    skin.dispose();
    dark.dispose();
  };
  return g;
}

function seatTick(sim, dt) {
  const cp = sim.cockpit;
  const rig = sim.rig;
  const Z = S.seat;
  if (!cp || !rig || !rig.eye) return;
  if (Z.cp !== cp) {
    dropSeat(false);
    Z.cp = cp;
    Z.base = rig.eye.clone();
    const E = cp.userData.eye || new THREE.Vector3(-0.24, 0.46, 0.06);
    const R = seatEye(cp, 'right');
    Z.dx = (R.x - E.x) * cp.scale.x * (sim.model ? sim.model.scale.x || 1 : 1);
    Z.want = Z.base.clone();
    Z.want.x += Z.dx;
    Z.tried = false;
  }
  if (rig.eye.distanceToSquared(Z.want) > 1e-10) {
    // The aeroplane set its own eye again (a repaint, a rebuilt cockpit): the right seat from that one.
    if (rig.eye.distanceToSquared(Z.base) > 1e-10) {
      Z.base.copy(rig.eye);
      Z.want.copy(Z.base);
      Z.want.x += Z.dx;
    }
    rig.eye.copy(Z.want);
  }
  const plus = cp.userData.plus;
  if (plus && !Z.tried) {
    Z.tried = true;
    const fam = cp.userData.family;
    try {
      const low = (sim.qualityBuilt || (sim.settings && sim.settings.quality)) === 'low';
      Z.fo = buildPilot(cp, fam, { low, seat: 'right' });
      if (Z.fo) Z.fo.mesh.name = 'pilot (first officer)';
    } catch (e) {
      console.warn('[copilot] no hands in the right seat', e);
      Z.fo = null;
    }
    if (plus.pilot) {
      try {
        Z.head = captainHead(cp);
      } catch (e) {
        Z.head = null;
      }
    }
  }
  if (Z.fo && rig.mode === 'cockpit' && cp.visible) Z.fo.update(dt, !!rig.realisticCockpit, false);
}

function dropSeat(restoreEye = true) {
  const Z = S.seat;
  if (Z.fo) {
    try {
      Z.fo.dispose();
    } catch (e) {
      /* gone with the cockpit */
    }
  }
  if (Z.head && Z.head.userData.dispose) Z.head.userData.dispose();
  const rig = S.sim && S.sim.rig;
  if (restoreEye && rig && rig.eye && Z.base && Z.want && S.sim.cockpit === Z.cp && rig.eye.distanceToSquared(Z.want) < 1e-8) rig.eye.copy(Z.base);
  Z.fo = null;
  Z.head = null;
  Z.cp = null;
  Z.tried = false;
}

/* ------------------------------------------------------------------ */
/* Who flies                                                           */
/* ------------------------------------------------------------------ */

function makeCtrl() {
  const o = {};
  for (const k of ['pitch', 'roll', 'yaw', 'throttle', 'brakes']) {
    Object.defineProperty(o, k, { enumerable: true, get: () => (S.cap && !S.you ? S.cap.out[k] : null) });
  }
  return o;
}

/** I have control: the player flies, the captain watches. */
function youTake(sim) {
  if (!S.active || S.you) return false;
  const ac = sim.aircraft;
  S.you = true;
  S.handovers++;
  if (sim.override === S.ctrl) sim.override = S.prevOverride || null;
  if (sim.input) {
    const th = ac.controls.throttle || 0;
    sim.input.throttleTarget = th;
    if (sim.input.out) sim.input.out.throttle = th;
  }
  if (S.cap) {
    S.cap.ap.handBack(ac);
    S.cap.ap.setEngaged(false, ac);
    // On the ground he was walking her along a taxiway: she rolls on, yours now.
    S.cap.ground = null;
  }
  ac.parkingBrake = false;
  // Hers on a steep final (captain.js steepBrake): in, or you are left sinking with them out.
  if (!ac.onGround) ac.speedbrake = 0;
  say('youHave', null, { urgent: true });
  if (sim.hud && sim.hud.notify) sim.hud.notify(`You have control — ${touch() ? 'tap YOU HAVE CONTROL' : `${kn('copilotControl')}`} gives it back`, 'info', 3.5);
  return true;
}

/** The captain has control: handed back (`why` 'handback'), or taken (`why` 'danger'). */
function captainTakes(sim, why = 'handback') {
  if (!S.active || !S.you) return false;
  S.you = false;
  if (sim.autopilot && sim.autopilot.engaged && typeof sim.toggleAutopilot === 'function') sim.toggleAutopilot(false);
  S.prevOverride = sim.override === S.ctrl ? S.prevOverride : sim.override;
  sim.override = S.ctrl;
  const ac = sim.aircraft;
  if (why === 'danger') {
    S.takeovers++;
    say('myControls', null, { urgent: true });
    if (!ac.onGround) S.cap.go('recover');
    else S.cap.resume();
    if (sim.hud && sim.hud.notify) sim.hud.notify('The captain took control', 'warn', 3);
  } else {
    say('iHave', null, { urgent: true });
    S.cap.resume();
  }
  return true;
}

function toggle(sim) {
  if (!S.active || !S.cap || S.cap.phase === 'done') return false;
  return S.you ? captainTakes(sim, 'handback') : youTake(sim);
}

/** While you fly: his callouts, and when it is too much, his hands. */
function monitor(sim, dt) {
  const ac = sim.aircraft;
  S.callAll -= dt;
  for (const k in S.callCool) S.callCool[k] -= dt;
  if (ac.onGround || ac.crashed) return;
  const r = ac.readouts();
  const bank = Math.abs(ac.bankAngleDeg());
  const pitch = ac.pitchAngleDeg();
  const perf = S.perf;
  const stallK = ac.flapStep() >= 2 ? perf.stallLanding : perf.stallClean;
  const vne = (SPEC.vne || 200) / KT;
  const sinkS = r.vsFpm < -300 ? r.aglFt / (-r.vsFpm / 60) : 999;
  const nearRunway = ac.gearDown && ac.flapStep() >= 2;
  const danger = bank > 70 || pitch < -30 || (r.aglFt < 1000 && r.vsFpm < -3500) || (sinkS < 6 && r.vsFpm < -1500 && !nearRunway) || (r.iasKts < stallK * 0.92 && r.aglFt < 1500);
  if (danger) {
    captainTakes(sim, 'danger');
    return;
  }
  const call = (key, cond) => {
    if (!cond || S.callAll > 0 || (S.callCool[key] || 0) > 0) return;
    S.callCool[key] = 6;
    S.callAll = 2.5;
    say(key, null, { urgent: true });
  };
  call('callTerrain', r.aglFt < 500 && r.vsFpm < -900 && !nearRunway);
  call('callSink', r.vsFpm < -2000 && r.aglFt < 2500);
  call('callBank', bank > 40);
  call('callSpeed', r.iasKts < stallK * 1.12);
  call('callFast', r.iasKts > vne * 0.95);
  call('callPitch', pitch > 22);
}

/* ------------------------------------------------------------------ */
/* The trip                                                            */
/* ------------------------------------------------------------------ */

async function worldPreview() {
  try {
    const m = await import('../world-preview.js');
    return m && typeof m.active === 'function' && m.active() ? m : null;
  } catch (e) {
    return null;
  }
}

async function planTrip(sim) {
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
  const WP = await worldPreview();
  const fieldName = (MAP && MAP.name) || 'the field';
  if (WP) {
    const PV = await import('../../world/worldmap/preview.js');
    const dep = PV.nearestAirport(ac.pos.x, ac.pos.z).airport;
    const perf = performanceFor(type.id);
    const need = Math.max(1500, (perf.stallLanding || 100) * 14);
    let best = null;
    let bd = Infinity;
    for (const a of PV.AIRPORTS) {
      if (a.id === dep.id || a.length < need) continue;
      const d = Math.hypot(a.x - dep.x, a.z - dep.z);
      if (d < 12000 || d > 90000) continue;
      // (and a way in for this aeroplane: captain.js wayIn)
      if (d < bd && wayInNow(sim, { cx: a.x, cz: a.z, elev: a.elev, length: a.length, halfWidth: a.halfWidth }).ok) {
        bd = d;
        best = a;
      }
    }
    if (best) {
      const F = { cx: best.x, cz: best.z, elev: best.elev, length: best.length, halfWidth: best.halfWidth, dir: landingDir(w.windDirDeg ?? 80), name: best.name, code: best.code };
      try {
        WP.setDestination(sim, best.id);
      } catch (e) {
        /* the guidance is a nicety */
      }
      const { route, viaName } = worldRoute(depF, F);
      const top = routeTop([{ x: ac.pos.x, z: ac.pos.z }, ...route]);
      return {
        dir, F, depF, field, destField: groundField({ ...best, loaded: false }), route, viaName, standFrom,
        dest: best, destName: best.name, cruiseFt: Math.max(5000, Math.ceil(((top + 600) * FT) / 500) * 500),
        minutes: Math.round(bd / 1000 / 7 + 6), from: dep.code, to: best.code,
      };
    }
  }
  const { route, viaName } = islandRoute(depF);
  const top = routeTop([{ x: depF.cx, z: depF.cz }, ...route]);
  const cruiseFt = Math.max(Math.ceil(((depF.elev + 900) * FT) / 500) * 500, Math.ceil(((top + 500) * FT) / 500) * 500);
  return {
    dir, F: depF, depF, field, destField: field, route, viaName, standFrom, dest: null,
    destName: fieldName.split(' ')[0], cruiseFt: Math.min(cruiseFt, 11000), minutes: 9, from: fieldName, to: fieldName,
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

/** Why this flight cannot be co-piloted now ('' when it can). */
export function whyNot(sim) {
  const ac = sim && sim.aircraft;
  if (!ac || sim.state !== 'flying') return 'Not flying';
  if (sim.mode !== 'free') return 'Free Flight only';
  if (!multiCrew(sim.aircraftType)) return 'This aeroplane is flown by one pilot';
  if (!ac.onGround || ac.crashed) return 'On the ground only';
  if ((ac.groundSpeed || 0) > 1.5) return 'Stop first';
  return '';
}

/** Why there is no way in, in a few plain words. */
export const NO_WAY = { hill: 'hills on both approaches', wind: 'not in this wind', short: 'the runway is too short' };

/** Island maps with an airport this type can be flown round from (not this one): the nearest in kind first, three at most. */
export function elsewhere(type, hereId = MAP && MAP.id) {
  const need = isBigJet(type) ? 2300 : 1000;
  return MAPS.filter((m) => m.id !== hereId && (!m.game || m.game === 'flight') && !/airbase|nunatak/.test(m.id)
    && ((m.airport && m.airport.runway && m.airport.runway.length) || 1100) >= need).slice(0, 3);
}

/**
 * The trip is refused before it starts: the captain says why, and offers the airfields this aeroplane can be flown
 * from instead (buttons: a tap does it). Nothing has been started, so "Not now" is the flight you were in.
 */
function refuse(sim, why) {
  const type = sim.aircraftType;
  const here = (S.trip && (S.trip.dest ? S.trip.destName : S.trip.to)) || 'this airfield';
  const alts = MAP && MAP.id === 'world-preview' ? [] : elsewhere(type);
  S.refused = { why, here, alts: alts.map((m) => m.id) };
  const back = () => {
    sim.menus.hide();
    if (sim.hud) sim.hud.setVisible(true);
    sim.state = 'flying';
    if (sim.clock && sim.clock.getDelta) sim.clock.getDelta();
  };
  if (!sim.menus || !sim.menus.showDebrief) {
    if (sim.hud && sim.hud.notify) sim.hud.notify(`Co-pilot: no safe way in to ${here} — ${NO_WAY[why]}`, 'warn', 5);
    return;
  }
  sim.state = 'debrief';
  if (sim.hud) sim.hud.setVisible(false);
  sim.menus.showDebrief({
    title: 'No safe way in',
    kind: 'bad',
    body: `<p>The captain will not fly the ${type.name} back in to ${here}: ${NO_WAY[why]}.</p>${alts.length ? '<p>Fly it as co-pilot from another airfield?</p>' : ''}`,
    actions: [
      ...alts.map((m, i) => ({
        label: m.name,
        primary: i === 0,
        onClick: async () => {
          back();
          sim.setMap(m.id);
          await sim.startMode('free', { aircraft: type.id, startAt: 'gate', taxi: false, airborne: false });
          start(sim, { from: 'refused', wait: true, typeId: type.id });
        },
      })),
      { label: 'Not now', primary: !alts.length, onClick: back },
    ],
  });
}

/** Into the right-hand seat. Resolves true once the captain has the aeroplane. */
export async function start(sim, opts = {}) {
  if (S.active) return true;
  if (opts.wait) {
    await until(() => sim.state === 'flying' && sim.aircraft && sim.aircraftType && (!opts.typeId || sim.aircraftType.id === opts.typeId) && sim.aircraft.onGround);
    await new Promise((r) => setTimeout(r, 350));
  }
  const why = whyNot(sim);
  if (why) {
    if (sim.hud && sim.hud.notify) sim.hud.notify(`Co-pilot: ${why}`, 'info', 3);
    return false;
  }
  install(sim);
  const ac = sim.aircraft;
  S.sim = sim;
  S.from = opts.from || '';
  S.perf = performanceFor(sim.aircraftType.id);
  S.trip = await planTrip(sim);
  if (whyNot(sim)) return false;
  // No safe way in at the other end for this aeroplane (captain.js wayIn): said now, not found out on the approach.
  const way = wayInNow(sim, S.trip.F);
  if (!way.ok) {
    refuse(sim, way.why);
    return false;
  }
  try {
    S.plus = await atcPlusReady(sim);
  } catch (e) {
    S.plus = null;
  }
  S.name = CAPTAINS[Math.floor(Math.random() * CAPTAINS.length)];
  S.say = makeLines();
  S.tasks = new Map();
  S.order = [];
  S.talk = [];
  S.said = [];
  S.talkCool = 0.6;
  S.takeovers = 0;
  S.handovers = 0;
  S.callCool = {};
  S.t = 0;
  S.doneT = 0;
  S.debrief = null;
  S.landing = null;
  S.landedBy = '';
  S.you = false;
  S.endWhy = '';
  S.endWho = '';
  S.rbN = 0;
  S.rbWait = 0;
  VOICES.captain = { ...VOICES.instructor, label: `Captain ${S.name}` };
  S.cap = new Captain(sim, C, S.trip);
  S.ctrl = makeCtrl();
  S.prevOverride = sim.override && sim.override !== S.ctrl ? sim.override : null;
  sim.override = S.ctrl;
  if (sim.autopilot && sim.autopilot.engaged && typeof sim.toggleAutopilot === 'function') sim.toggleAutopilot(false);
  ac.parkingBrake = true;
  S.active = true;
  S.since = 0;
  sim.copilot = {
    active: true,
    get you() { return S.you; },
    captain: S.cap,
    toggle: () => toggle(sim),
    end: (w) => end(sim, w),
    state,
  };
  if (sim.rig && sim.rig.setMode) sim.rig.setMode('cockpit');
  buildCard(sim, { control: () => toggle(sim), check: () => checkLine() });
  if (sim.hud && sim.hud.setObjective) {
    sim.hud.setObjective(`Co-pilot — ${sim.aircraftType.name}`, `Captain ${S.name} flies to ${S.trip.destName}. Do the jobs on the card; ${touch() ? 'I HAVE CONTROL' : `${kn('copilotControl')} or I HAVE CONTROL`} lets you fly.`);
  }
  say('welcome');
  say('plan');
  return true;
}

/** Out of the right-hand seat. `why`: 'done', 'seat' (the left seat taken back), 'crash', 'new flight', 'menu'. */
export function end(sim, why = 'seat') {
  if (!S.active) return false;
  S.active = false;
  S.endWhy = why;
  const ac = sim.aircraft;
  if (sim.override === S.ctrl) sim.override = S.prevOverride || null;
  if (S.cap && ac && why === 'seat') S.cap.ap.handBack(ac);
  if (S.cap) S.cap.ap.setEngaged(false, ac);
  if (ac && sim.input && why === 'seat') {
    const th = ac.controls.throttle || 0;
    sim.input.throttleTarget = th;
    if (sim.input.out) sim.input.out.throttle = th;
  }
  dropSeat(true);
  removeCard(sim);
  S.talk = [];
  sim.copilot = null;
  if (why === 'seat' && sim.hud && sim.hud.notify) sim.hud.notify('You are in the left seat — you are the pilot now', 'info', 3.5);
  return true;
}

/* ------------------------------------------------------------------ */
/* Flight complete                                                     */
/* ------------------------------------------------------------------ */

function debrief(sim) {
  const sc = score();
  const L = S.landing || (sim.aircraft && sim.aircraft.lastTouchdown) || null;
  const land = L && Number.isFinite(L.score) ? Math.round(L.score) : 70;
  const total = Math.round(land * 0.5 + sc.pct * 0.5);
  let paid = { credits: 0, total: sim.prog ? sim.prog.credits : 0, max: 0 };
  try {
    paid = Prog.award(sim.prog, { kind: 'mission', mission: COPILOT_AS, score: total, crashed: false, difficulty: (sim.settings && sim.settings.difficulty) || 'normal', label: `Co-pilot · ${S.trip.to}` });
    if (sim.menus && sim.menus.syncProgression) sim.menus.syncProgression(sim.prog);
  } catch (e) {
    console.warn('[copilot] no credits this time', e);
  }
  const mins = Math.floor(S.t / 60);
  const secs = Math.round(S.t % 60);
  const T = S.trip;
  const trip = T.dest ? `${T.from} → ${T.to}` : `${T.from}, round ${T.viaName}`;
  const body = `
      <div class="debrief-score">${total}<span>/100</span></div>
      <ul class="debrief-list">
        <li>Trip <b>${trip}</b></li>
        <li>Time <b>${mins}m ${String(secs).padStart(2, '0')}s</b></li>
        ${L ? `<li>Touchdown <b>${Math.abs(Math.round(L.vsFpm || 0))} ft/min</b> (${L.quality || 'landed'}${S.landedBy === 'you' ? ', yours' : `, Captain ${S.name}`})</li>` : ''}
        <li>Landing score <b>${land}/100</b></li>
        <li>Co-pilot score <b>${sc.pct}/100</b> · ${sc.done} of ${sc.asked} jobs${S.takeovers ? ` · captain took control ${S.takeovers}×` : ''}</li>
        ${Prog.debriefPayRow(paid)}
      </ul>
      <p>Captain ${S.name}: “${S.say('goodbye', slots())}”</p>`;
  S.debrief = { total, land, copilot: sc.pct, jobs: sc, paid, trip };
  if (paid.credits > 0 && sim.hud && sim.hud.notify) sim.hud.notify(`+${paid.credits} credits · ${paid.total} total`, 'good', 4);
  end(sim, 'done');
  sim.state = 'debrief';
  if (sim.hud) sim.hud.setVisible(false);
  sim.menus.showDebrief({
    title: 'Flight complete',
    kind: 'good',
    body,
    paid,
    actions: [
      {
        label: 'Keep flying', primary: true,
        onClick: () => {
          sim.menus.hide();
          if (sim.hud) sim.hud.setVisible(true);
          sim.state = 'flying';
          if (sim.clock && sim.clock.getDelta) sim.clock.getDelta();
        },
      },
      {
        label: 'Co-pilot again',
        onClick: () => {
          sim.menus.hide();
          if (sim.hud) sim.hud.setVisible(true);
          sim.state = 'flying';
          if (sim.clock && sim.clock.getDelta) sim.clock.getDelta();
          start(sim, { from: 'again' });
        },
      },
      { label: 'Main menu', onClick: () => sim.quitToMenu('main') },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Every frame                                                         */
/* ------------------------------------------------------------------ */

function control(you) {
  const k = kn('copilotControl');
  return you ? ['YOU HAVE CONTROL', touch() ? 'tap to give it back' : `${k} · give it back`] : ['I HAVE CONTROL', touch() ? 'tap to fly it yourself' : `${k} · fly it yourself`];
}

function cardTick(sim, dt) {
  S.syncT -= dt;
  if (S.syncT > 0) return;
  S.syncT = 0.2;
  const t = currentTask();
  const J = t ? JOBS[jobOf(t.id)] : null;
  const sc = score();
  syncCard({
    you: S.you,
    doing: S.you ? `You are flying · Captain ${S.name} monitoring` : `Captain ${S.name} · ${S.cap.doing()}`,
    task: t ? {
      title: J.title,
      hint: t.items ? `Tap ✓ for each line (${t.at} of ${t.items.length})` : J.hint ? J.hint() : '',
      frac: 1 - t.t / t.window,
      items: t.items,
      at: t.at,
    } : null,
    control: control(S.you),
    score: sc.asked ? `Co-pilot score ${sc.pct} · ${sc.done} of ${sc.asked} jobs` : 'Co-pilot score —',
  });
}

function update(sim, dt) {
  if (!S.active) return;
  const ac = sim.aircraft;
  if (!ac || sim.mode !== 'free') {
    end(sim, 'new flight');
    return;
  }
  if (ac.crashed) {
    end(sim, 'crash');
    return;
  }
  S.t += dt;
  S.since += dt;
  const cap = S.cap;
  if (!S.you) cap.update(dt);
  else monitor(sim, dt);
  // No way in, found out in the air (the wind came round; you flew her somewhere): she says so and it is yours.
  // (A passenger's flight crosses to another field: passenger/index.js. Here there is a pilot in the other seat.)
  if (cap.divert && !S.you) {
    const why = NO_WAY[cap.divert] || NO_WAY.hill;
    cap.divert = null;
    youTake(sim);
    if (sim.hud && sim.hud.notify) sim.hud.notify(`No safe way in — ${why}. You have control: land elsewhere, or by hand`, 'warn', 7);
  }
  if (ac.lastTouchdown && !S.landing && cap.departed && ac.onGround) {
    S.landing = ac.lastTouchdown;
    S.landedBy = S.you ? 'you' : 'captain';
  }
  // Up again after a touchdown (a go-around, yours): the next landing is the one that counts.
  if (S.landing && !ac.onGround && ac.agl > 30) S.landing = null;
  // The controller wants a readback (features/atc-plus.js): the first officer works the radio.
  if (!S.you && pendingAtc() > 0) {
    S.rbWait = (S.rbWait || 0) + dt;
    const open = [...S.tasks.values()].some((t) => jobOf(t.id) === 'readback' && t.state === 'open');
    if (!open && S.rbWait > 2.5) {
      S.rbN = (S.rbN || 0) + 1;
      ask(`readback:${S.rbN}`);
    }
  } else S.rbWait = 0;
  tasksTick(sim, dt);
  talkTick(sim, dt);
  seatTick(sim, dt);
  cardTick(sim, dt);
  if (cap.phase === 'done' && !S.you) {
    S.doneT += dt;
    if (S.doneT > 3 && !S.talk.length) debrief(sim);
  }
}

let installed = false;
function install(sim) {
  if (installed) return;
  installed = true;
  // The stand's prompt ("press P for the ground crew") is the captain's business while he has her.
  onServicesPrompt(() => (S.active && !S.you ? { html: `Captain ${S.name} is working with the ground crew.` } : null));
  registerExtension({
    id: 'copilot',
    update,
    key(s, code, down) {
      if (!S.active || !isKey(s, 'copilotControl', code)) return false;
      if (down) toggle(s);
      return true;
    },
    startMode(s, mode, opts) {
      // Another flight (not the one we have just sat down in).
      if (S.active && S.since > 1.5) {
        S.endWho = `${mode} ${opts ? Object.keys(opts).join(',') : ''} ${String(new Error().stack || '').split('\n').slice(2, 7).map((l) => l.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\//, '')).join(' < ')}`;
        end(s, 'new flight');
      }
    },
    stop(s) {
      if (S.active) end(s, 'menu');
    },
    touchState() {
      return { copilot: S.active, copilotYou: S.active && S.you };
    },
  });
}

/** For the tests and the console. */
export function state() {
  const sc = score();
  return {
    active: S.active,
    ended: S.endWhy ? `${S.endWhy}${S.endWho ? ` (${S.endWho})` : ''}` : '',
    you: S.you,
    phase: S.cap ? S.cap.phase : '',
    captain: S.name,
    trip: S.trip ? { from: S.trip.from, to: S.trip.to, via: S.trip.viaName, dir: S.trip.dir, route: S.trip.route.length, cruiseFt: S.trip.cruiseFt } : null,
    tasks: [...S.tasks.values()].map((t) => ({ id: t.id, state: t.state, t: Math.round(t.t * 10) / 10, at: t.at })),
    score: sc,
    takeovers: S.takeovers,
    handovers: S.handovers,
    trafficHolds: S.cap ? S.cap.trafficHolds || 0 : 0,
    refused: S.refused || null,
    said: S.said.slice(-12),
    log: S.cap ? S.cap.log.slice(-30) : [],
    debrief: S.debrief,
    eyeDx: S.seat.dx,
    fo: !!S.seat.fo,
    head: !!S.seat.head,
    card: cardEl(),
  };
}

export const __copilot = { S, C, ask, checkLine, toggle, youTake, captainTakes, JOBS, debrief, monitor };
