/**
 * Input: keyboard (fully remappable), optional mouse flying and gamepad.
 *
 * Raw key presses are turned into smoothly moving control surfaces — real
 * controls do not snap to full deflection — and the springs recentre faster in
 * simplified mode so the aeroplane always settles down when you let go.
 *
 * ONE KEY REGISTRY. Every key the game listens to, in every game and every
 * plug-in feature, is a named action in ACTIONS below: a label a child can
 * read, a group (one per game, plus the shared ones), the games it works in
 * (`ctx`) and its default keys. The game's own actions are declared here; a
 * feature declares its own with registerActions() when it loads, and then
 * ASKS — isKey(sim, 'getOut', code), heldKey(sim, 'jump', keys),
 * keyName('eject') — instead of writing 'KeyO' into its code. That is what
 * lets Settings move any of them, and what lets the hints on the screen name
 * the key you actually have to press. tests/features/keybinds.mjs fails the
 * build if a feature goes back to comparing raw key codes.
 */

import { clamp, lerp } from '../core/noise.js';
import { Controllers } from './controllers.js';
import { HIDDEN_AIRCRAFT } from '../core/edition.js';

/** A sim thrust lever this far forward (0..1) or less is at idle: it may take the throttle from there. */
export const HW_IDLE = 0.03;
/** ...or once it passes within this much of the power the game has set (a key, a spawn in the air). */
export const HW_SYNC = 0.05;

/*
 * The games a key can belong to. Two actions may share a key when they never
 * listen at the same time (W walks on foot and pitches the aeroplane); they
 * clash when their games overlap.
 */
export const CONTEXTS = ['plane', 'heli', 'boat', 'car', 'rocket', 'foot', 'chute'];
const ALL = CONTEXTS;
const AIR = ['plane', 'heli'];
const VEHICLES = ['plane', 'heli', 'boat', 'car'];
/** Everywhere the game's own keys still work (the rocket takes every key but Pause and Mute). */
const NOT_ROCKET = ['plane', 'heli', 'boat', 'car', 'foot', 'chute'];

/** The groups in Settings and on the H card, in order. `ctx` is the game a group belongs to. */
export const GROUPS = [
  { id: 'Flying', ctx: 'plane' },
  { id: 'Autopilot', ctx: 'plane' },
  // The military jets' heat-seekers and flares (src/features/heatseek.js).
  { id: 'Weapons', ctx: 'plane' },
  { id: 'Helicopter', ctx: 'heli' },
  { id: 'Boat', ctx: 'boat' },
  { id: 'Car', ctx: 'car' },
  { id: 'Rocket', ctx: 'rocket' },
  { id: 'On foot', ctx: 'foot' },
  { id: 'Multiplayer & PvP' },
  { id: 'Racing' },
  { id: 'Fun Stuff' },
  { id: 'Missions & events' },
  { id: 'View' },
  { id: 'Game' },
];
const GROUP_IDS = GROUPS.map((g) => g.id);
/** The group a game's own keys are in — the one Settings and the H card open with. */
export const CONTEXT_GROUP = { plane: 'Flying', heli: 'Helicopter', boat: 'Boat', car: 'Car', rocket: 'Rocket', foot: 'On foot', chute: 'Flying' };

export const ACTIONS = {
  pitchDown: { label: 'Nose down', group: 'Flying', ctx: ['plane'], default: ['KeyW'] },
  pitchUp: { label: 'Nose up', group: 'Flying', ctx: ['plane'], default: ['KeyS'] },
  rollLeft: { label: 'Bank left', group: 'Flying', ctx: ['plane'], default: ['KeyA'] },
  rollRight: { label: 'Bank right', group: 'Flying', ctx: ['plane'], default: ['KeyD'] },
  yawLeft: { label: 'Turn left (rudder)', group: 'Flying', ctx: ['plane'], default: ['KeyQ'] },
  yawRight: { label: 'Turn right (rudder)', group: 'Flying', ctx: ['plane'], default: ['KeyE'] },
  // Arrow keys are bound alongside Shift/Ctrl because "how do I slow down?" is
  // the first question every new pilot asks, and Ctrl is easy to miss.
  throttleUp: { label: 'More power', group: 'Flying', ctx: ['plane'], default: ['ShiftLeft', 'ShiftRight', 'ArrowUp'] },
  throttleDown: { label: 'Less power', group: 'Flying', ctx: ['plane'], default: ['ControlLeft', 'ControlRight', 'ArrowDown'] },
  starter: { label: 'Start / stop engine', group: 'Flying', ctx: AIR, default: ['KeyI'] },
  brakes: { label: 'Wheel brakes', group: 'Flying', ctx: AIR, default: ['Space'] },
  /*
   * The landing drag chute (features/eject/dragchute.js): it comes out only
   * when you pull it, and only Air Massimo and T-Pose Harrison carry one.
   * Semicolon, because every letter and digit already means something in the
   * cockpit (T smoke, R hush the warnings, Y ground crew, Z the zapper, O get
   * out, 3-6 quick chat, 7-0 the event cards) — and it sits on the home row,
   * right of L. A touch screen gets a CHUTE button on the landing roll.
   */
  dragChute: { label: HIDDEN_AIRCRAFT.has('massimo') ? 'Drag chute (SR-71: on the landing roll)' : 'Drag chute (Air Massimo, T-Pose Harrison, SR-71: on the landing roll)', group: 'Flying', ctx: ['plane'], default: ['Semicolon'] },
  gear: { label: 'Wheels up / down', group: 'Flying', ctx: AIR, default: ['KeyG'] },
  flapsDown: { label: 'Flaps down', group: 'Flying', ctx: ['plane'], default: ['KeyF'] },
  flapsUp: { label: 'Flaps up', group: 'Flying', ctx: ['plane'], default: ['KeyV'] },
  camera: { label: 'Change camera view', group: 'View', ctx: VEHICLES, default: ['KeyC'] },
  lookBehind: { label: 'Look behind (hold)', group: 'View', ctx: AIR, default: ['KeyB'] },
  // L, because it is nowhere near the flight controls. Pressing it by
  // accident would shut the engine off, so it asks twice — see main.js.
  drop: { label: 'Release cargo / drop water', group: 'Missions & events', ctx: AIR, default: ['KeyX'] },
  pause: { label: 'Pause / menu', group: 'Game', ctx: ALL, default: ['Escape'] },
  help: { label: 'Show controls', group: 'Game', ctx: NOT_ROCKET, default: ['KeyH'] },
  // Full / Clean / Photo (ui/conditions.js). Every letter is spoken for (H is
  // the controls card), so this takes Delete: on every keyboard, in nobody's
  // way, and the dock has a button for it. Settings → Controls moves it.
  hudMode: { label: 'HUD mode: Full / Clean / Photo', group: 'View', ctx: ['plane', 'heli', 'boat', 'car'], default: ['Delete'] },
  hideUi: { label: 'Hide / show the whole interface', group: 'View', ctx: NOT_ROCKET, default: ['KeyU'] },
  guide: { label: 'Guidance lines to the target', group: 'View', ctx: NOT_ROCKET, default: ['KeyN'] },
  autopilot: { label: 'Autopilot on / off', group: 'Flying', ctx: AIR, default: ['KeyY'] },
  // Free look. These share the arrow keys with the throttle: whichever one is
  // listening depends on whether free look is switched on, and the throttle
  // always has Shift and Ctrl regardless.
  lookUp: { label: 'Look up (free look on)', group: 'View', ctx: AIR, default: ['ArrowUp'], noHint: true },
  lookDown: { label: 'Look down (free look on)', group: 'View', ctx: AIR, default: ['ArrowDown'], noHint: true },
  lookLeft: { label: 'Look left (free look on)', group: 'View', ctx: AIR, default: ['ArrowLeft'], noHint: true },
  lookRight: { label: 'Look right (free look on)', group: 'View', ctx: AIR, default: ['ArrowRight'], noHint: true },
  mute: { label: 'Mute sound', group: 'Game', ctx: ALL, default: ['KeyM'] },
  // M was already the mute key, so the map gets J — next to the other
  // view keys and free on every layout that matters.
  minimap: { label: 'Show the map', group: 'Game', ctx: NOT_ROCKET, default: ['KeyJ'] },
  minimapRange: { label: 'Map range', group: 'Game', ctx: NOT_ROCKET, default: ['KeyK'] },
  /*
   * Trim. Comma and full stop, because they sit side by side like the wheel
   * they represent and because every other sensible key was already taken.
   * Held down they wind continuously, which is how a trim wheel works.
   */
  trimDown: { label: 'Trim nose down', group: 'Flying', ctx: AIR, default: ['Comma'] },
  trimUp: { label: 'Trim nose up', group: 'Flying', ctx: AIR, default: ['Period'] },
  trimReset: { label: 'Trim back to neutral', group: 'Flying', ctx: AIR, default: ['Slash'] },

  /*
   * Dial the autopilot's bugs while it keeps flying — the owner's long-
   * standing ask. Every letter, digit and the punctuation a trim wheel or a
   * mission key could want was already spoken for in the aeroplane, so these
   * take what was left: the two quote keys for heading, minus/equal (the
   * keyboard's own -/+) for speed, and the numeric keypad's own +/- for the
   * climb and descent rate. Plane only — the stick still overrides exactly
   * as before, and these never touch it.
   */
  apHdgLeft: { label: 'Autopilot: heading left 5 degrees', group: 'Autopilot', ctx: ['plane'], default: ['Backquote'] },
  apHdgRight: { label: 'Autopilot: heading right 5 degrees', group: 'Autopilot', ctx: ['plane'], default: ['Quote'] },
  apSpdDown: { label: 'Autopilot: speed -5 kt', group: 'Autopilot', ctx: ['plane'], default: ['Minus'] },
  apSpdUp: { label: 'Autopilot: speed +5 kt', group: 'Autopilot', ctx: ['plane'], default: ['Equal'] },
  apVsDown: { label: 'Autopilot: climb/descend rate -100 ft/min', group: 'Autopilot', ctx: ['plane'], default: ['NumpadSubtract'] },
  apVsUp: { label: 'Autopilot: climb/descend rate +100 ft/min', group: 'Autopilot', ctx: ['plane'], default: ['NumpadAdd'] },

  /*
   * The helicopter, the boat and the van. They used to borrow the aeroplane's
   * keys (the van's "go" was More power OR Pitch down), so moving the
   * aeroplane's W moved the van's too. Each game has its own now, with the
   * same defaults: the helicopter and the boat through Input.update()'s map,
   * the van through vehicles/driving.js.
   */
  heliForward: { label: 'Tilt forward', group: 'Helicopter', ctx: ['heli'], default: ['KeyW'] },
  heliBack: { label: 'Tilt back (slows you down)', group: 'Helicopter', ctx: ['heli'], default: ['KeyS'] },
  heliLeft: { label: 'Tilt left', group: 'Helicopter', ctx: ['heli'], default: ['KeyA'] },
  heliRight: { label: 'Tilt right', group: 'Helicopter', ctx: ['heli'], default: ['KeyD'] },
  heliTurnLeft: { label: 'Turn left', group: 'Helicopter', ctx: ['heli'], default: ['KeyQ'] },
  heliTurnRight: { label: 'Turn right', group: 'Helicopter', ctx: ['heli'], default: ['KeyE'] },
  heliUp: { label: 'Go up', group: 'Helicopter', ctx: ['heli'], default: ['ShiftLeft', 'ShiftRight', 'ArrowUp'] },
  heliDown: { label: 'Go down', group: 'Helicopter', ctx: ['heli'], default: ['ControlLeft', 'ControlRight', 'ArrowDown'] },
  // F, which the helicopter does not use (flaps are the aeroplane's).
  heliAssist: { label: 'Auto-steady on / off', group: 'Helicopter', ctx: ['heli'], default: ['KeyF'] },

  boatFaster: { label: 'Faster', group: 'Boat', ctx: ['boat'], default: ['ShiftLeft', 'ShiftRight', 'ArrowUp', 'KeyW'] },
  boatSlower: { label: 'Slower', group: 'Boat', ctx: ['boat'], default: ['ControlLeft', 'ControlRight', 'ArrowDown', 'KeyS'] },
  boatLeft: { label: 'Steer left', group: 'Boat', ctx: ['boat'], default: ['KeyA', 'ArrowLeft'] },
  boatRight: { label: 'Steer right', group: 'Boat', ctx: ['boat'], default: ['KeyD', 'ArrowRight'] },
  boatStop: { label: 'Crash stop', group: 'Boat', ctx: ['boat'], default: ['Space'] },

  carGo: { label: 'Go', group: 'Car', ctx: ['car'], default: ['ShiftLeft', 'ShiftRight', 'ArrowUp', 'KeyW'] },
  carBrake: { label: 'Brake (hold when stopped to reverse)', group: 'Car', ctx: ['car'], default: ['ControlLeft', 'ControlRight', 'ArrowDown', 'KeyS'] },
  carLeft: { label: 'Steer left', group: 'Car', ctx: ['car'], default: ['KeyA', 'ArrowLeft'] },
  carRight: { label: 'Steer right', group: 'Car', ctx: ['car'], default: ['KeyD', 'ArrowRight'] },
  carHandbrake: { label: 'Handbrake', group: 'Car', ctx: ['car'], default: ['Space'] },
};
/*
 * Only Air Massimo and T-Pose Harrison carry a drag chute. On a copy with
 * neither (core/edition.js: thankdapro) nothing has one, so its key is not
 * in Settings either (features/eject.js copes with the action being absent).
 */
if (HIDDEN_AIRCRAFT.has('massimo') && HIDDEN_AIRCRAFT.has('tpose') && HIDDEN_AIRCRAFT.has('sr71')) delete ACTIONS.dragChute;
/** The actions declared above, which the game's own loop reads (as against a feature's). */
for (const k in ACTIONS) ACTIONS[k].core = true;

/** Which flying actions the helicopter and the boat read in place of the aeroplane's. */
export const HELI_MAP = Object.freeze({
  pitchDown: 'heliForward', pitchUp: 'heliBack', rollLeft: 'heliLeft', rollRight: 'heliRight',
  yawLeft: 'heliTurnLeft', yawRight: 'heliTurnRight', throttleUp: 'heliUp', throttleDown: 'heliDown',
});
export const BOAT_MAP = Object.freeze({ rollLeft: 'boatLeft', rollRight: 'boatRight' });

const STORAGE_KEY = 'islandsim.bindings.v1';
const LOOK_ACTIONS = ['lookUp', 'lookDown', 'lookLeft', 'lookRight'];

/*
 * SAVED KEYS FROM BEFORE A DEFAULT MOVED.
 *
 * save() keeps EVERY binding, the ones the player never touched included. So
 * when v69.3 moved the autopilot from P to Y and gave P to the ground crew
 * (services), anyone who had ever saved their settings kept autopilot = P:
 * one press of P at the stand called the pushback AND switched the autopilot
 * on, and the POWER bar climbed while the tug pushed (the owner, 2026-10-17).
 *
 * The saved set carries a version (BINDINGS_VERSION, under `_v` in the same
 * object; a plain array-only object is version 1). On load, a saved binding
 * that still equals an action's OLD default is moved to the NEW one, once; a
 * binding the player genuinely changed (anything else) is kept exactly. The
 * whole saved object is migrated, not only the actions registered so far, so
 * a feature that registers after the game started (_adopt) finds its keys
 * already moved: the order the features load in does not matter.
 *
 * To move a default again: bump BINDINGS_VERSION and add a row
 * { v: <the new version>, action, from: [old default], to: [new default] }.
 */
export const BINDINGS_VERSION = 3;
export const MIGRATIONS = Object.freeze([
  { v: 2, action: 'autopilot', from: ['KeyP'], to: ['KeyY'] },
  { v: 2, action: 'services', from: ['KeyY'], to: ['KeyP'] },
  { v: 2, action: 'harrisonBoost', from: ['KeyP'], to: ['KeyY'] },
  /*
   * v3 (w17): the radio gets a letter, Z, beside F8 (a MacBook's F8 is
   * Play/Pause without fn), and F8 is named first. `shares` lists the actions
   * that may hold the new key too by design (the Meteor zapper: Z zaps while
   * a zap mode runs, pilot-systems.js); any OTHER action the player saved on
   * Z keeps it, and the radio just goes without (migrateSaved).
   */
  { v: 3, action: 'atcRequest', from: ['Insert', 'F8'], to: ['F8', 'KeyZ', 'Insert'], shares: ['zap'] },
]);
const VERSION_KEY = '_v';

/** The saved set's version: 1 for one saved before versions were kept. */
export function savedVersion(saved) {
  const v = saved && saved[VERSION_KEY];
  return Number.isInteger(v) && v > 0 ? v : 1;
}

/** Are these the same keys, in order? */
function sameKeys(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((c, i) => c === b[i]);
}

/**
 * The keys `action` should have, given what was saved for it at version
 * `fromV`: the saved keys moved on by every migration newer than that whose
 * OLD default they still equal; otherwise exactly what was saved.
 * `codes` may be null (nothing saved for it) — null comes back.
 */
export function migrateBinding(action, codes, fromV) {
  if (!Array.isArray(codes)) return codes;
  let out = codes;
  for (const m of MIGRATIONS) {
    if (m.v <= fromV || m.action !== action) continue;
    if (sameKeys(out, m.from)) out = m.to.slice();
  }
  return out;
}

/**
 * A whole saved set brought up to BINDINGS_VERSION: { bindings, moved }, where
 * `moved` lists the actions whose keys changed. Pure: the saved object is not
 * touched.
 */
export function migrateSaved(saved) {
  const fromV = savedVersion(saved);
  const out = {};
  const moved = [];
  for (const k in saved || {}) {
    if (k === VERSION_KEY) continue;
    const v = saved[k];
    if (!Array.isArray(v)) continue;
    const next = migrateBinding(k, v, fromV);
    out[k] = next;
    if (next !== v) moved.push(k);
  }
  // A key a migration ADDS (a row with `shares`; the v2 rows swapped keys)
  // is only added where nobody else the player saved has it, bar the
  // designed shares.
  for (const m of MIGRATIONS) {
    if (!Array.isArray(m.shares) || m.v <= fromV || !Array.isArray(out[m.action]) || moved.indexOf(m.action) < 0) continue;
    const added = m.to.filter((c) => m.from.indexOf(c) < 0);
    for (const c of added) {
      const taken = Object.keys(out).some((id) => id !== m.action && id !== VERSION_KEY && !(m.shares || []).includes(id) && Array.isArray(out[id]) && out[id].indexOf(c) >= 0);
      if (taken) out[m.action] = out[m.action].filter((x) => x !== c);
    }
  }
  out[VERSION_KEY] = BINDINGS_VERSION;
  return { bindings: out, moved };
}

/** The one live Input (main.js makes exactly one); null in node tests. */
let LIVE_INPUT = null;
/** For the tests and the console: make this Input the one the hints and features ask. */
export function useInput(inp) {
  LIVE_INPUT = inp || null;
  VERSION++;
}
/** Bumped whenever any binding changes, so cached hint text can tell it is stale. */
let VERSION = 0;
export function bindingsVersion() {
  return VERSION;
}

/**
 * A feature's keys, declared once when it loads:
 *
 *   registerActions({
 *     getOut: { label: 'Get out / get in', group: 'On foot', ctx: [...], default: ['KeyO'] },
 *   });
 *
 * `group` is one of GROUPS; `ctx` the games it listens in (all of them if
 * left out). Registering an id twice keeps the first, as extensions do.
 * Returns the ids it registered.
 */
export function registerActions(defs) {
  const out = [];
  for (const id in defs || {}) {
    const d = defs[id];
    if (!d || !Array.isArray(d.default)) throw new Error(`registerActions: "${id}" needs a default key list`);
    if (ACTIONS[id]) continue;
    ACTIONS[id] = {
      label: d.label || id,
      group: GROUP_IDS.includes(d.group) ? d.group : 'Game',
      ctx: Array.isArray(d.ctx) && d.ctx.length ? d.ctx.slice() : ALL,
      default: d.default.slice(),
      ...(d.noHint ? { noHint: true } : null),
    };
    placeFirstLoadAction(id);
    out.push(id);
    if (LIVE_INPUT) LIVE_INPUT._adopt(id);
  }
  if (out.length) VERSION++;
  return out;
}

/*
 * v81.8, the lighter first load: the cargo ramp's, Last Flight Out's and the
 * multiplayer client's keys were registered at boot, just before Air Force
 * One's and the ground crew's. They now arrive with features/index.js, after
 * the menu; each still takes its old place, so Settings -> Controls lists
 * every key in the same order as before.
 */
const FIRST_LOAD_ACTIONS = ['cargoRamp', 'lastFlightClose', 'mpPlayers', 'mpChat1', 'mpChat2', 'mpChat3', 'mpChat4', 'afoFire', 'afoFlare', 'services'];
function placeFirstLoadAction(id) {
  const p = FIRST_LOAD_ACTIONS.indexOf(id);
  if (p < 0) return;
  const keys = Object.keys(ACTIONS);
  const at = keys.findIndex((k) => k !== id && FIRST_LOAD_ACTIONS.indexOf(k) > p);
  if (at < 0) return;
  // Re-add it, and everything from its place on after it: an object keeps its keys in the order they were added.
  const tail = keys.slice(at).filter((k) => k !== id).map((k) => [k, ACTIONS[k]]);
  const mine = ACTIONS[id];
  for (const [k] of tail) delete ACTIONS[k];
  delete ACTIONS[id];
  ACTIONS[id] = mine;
  for (const [k, v] of tail) ACTIONS[k] = v;
}

export function defaultBindings() {
  const out = {};
  for (const k in ACTIONS) out[k] = [...ACTIONS[k].default];
  return out;
}

/** Keys whose name is a symbol a child can find on the keyboard: ; not "Semicolon". */
const PUNCT = {
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '\\',
};

/*
 * A Mac keyboard has no Insert, Page Up / Down, Home, End or forward-Delete
 * keys. A MacBook reaches the last five with fn and an arrow (fn ⌫ for
 * Delete), which the browser reports as those very keys, and has no Insert
 * at all. So on a Mac the hints name them the way a Mac user finds them, and
 * an action bound to Insert and another key names the other one (the radio's
 * F8). Found playing the game the way an A320 home-cockpit pilot on a Mac
 * would: the radio card said "Insert", the reversers "End".
 */
const MAC_KEYS = { PageUp: 'fn ↑', PageDown: 'fn ↓', Home: 'fn ←', End: 'fn →', Delete: 'fn ⌫' };
/*
 * And the function keys. On a MacBook (and an Apple keyboard) F1-F12 are the
 * brightness, Mission Control and media keys unless fn is held: F8 alone is
 * Play/Pause, so "press F8 for the radio" started the music instead. On a
 * Mac they are named "fn F8".
 */
for (let i = 1; i <= 12; i++) MAC_KEYS[`F${i}`] = `fn F${i}`;
const NOT_ON_MAC = new Set(['Insert']);
let macOverride = null;
/** Tests: force the Mac names on (true), off (false), or back to detecting (null). */
export function setMacKeyboard(on) {
  macOverride = on == null ? null : !!on;
}
/** A Mac (not an iPad, which says "Macintosh" too but has a touch screen). */
export function isMacKeyboard() {
  if (macOverride !== null) return macOverride;
  try {
    const nav = globalThis.navigator;
    return !!nav && /Macintosh|Mac OS X/.test(nav.userAgent || '') && !(nav.maxTouchPoints > 1);
  } catch (e) {
    return false;
  }
}

export function keyLabel(code) {
  if (!code) return '—';
  if (MAC_KEYS[code] && isMacKeyboard()) return MAC_KEYS[code];
  if (PUNCT[code]) return PUNCT[code];
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  return code
    .replace('Key', '')
    .replace('Digit', '')
    .replace('Arrow', '')
    .replace('Left', ' L')
    .replace('Right', ' R')
    .replace('Shift', 'Shift')
    .replace('Control', 'Ctrl')
    .replace('Space', 'Space')
    .replace('Escape', 'Esc');
}

/** The short name a hint uses: Shift, Ctrl, ↑, Space, O, Enter. */
const SHORT = {
  ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  MetaLeft: 'Cmd', MetaRight: 'Cmd', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc',
  Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', Comma: ',', Period: '.',
  Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=',
  Backquote: '`', CapsLock: 'Caps Lock', Delete: 'Delete', NumpadAdd: 'Num +', NumpadSubtract: 'Num -',
};
export function shortKey(code) {
  if (!code) return '—';
  if (MAC_KEYS[code] && isMacKeyboard()) return MAC_KEYS[code];
  if (SHORT[code]) return SHORT[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return code.slice(6);
  return keyLabel(code);
}

/* ------------------------------------------------------------------ */
/* Asking the registry                                                 */
/* ------------------------------------------------------------------ */

/**
 * The keys bound to an action right now. `sim` is optional: a feature tested
 * in node against a stand-in game (no input, or bindings that list only a
 * few actions) gets the defaults, which is what the game would have.
 */
export function codesFor(action, sim) {
  const inp = sim ? sim.input : LIVE_INPUT;
  const b = inp && inp.bindings;
  if (b && Array.isArray(b[action])) return b[action];
  const a = ACTIONS[action];
  return a ? a.default : [];
}

/** Is `code` one of the keys for `action`? (For a feature's key(sim, code, down) hook.) */
export function isKey(sim, action, code) {
  return !!code && codesFor(action, sim).indexOf(code) >= 0;
}

/**
 * Is `action` held down? `keys` is whatever the caller tracks pressed keys
 * in — a Set (the game's input.keys) or a plain { code: true } table (the
 * walker's, the parachute's, the rocket's). Without one, the game's own.
 */
export function heldKey(sim, action, keys) {
  const k = keys || (sim && sim.input && sim.input.keys) || (LIVE_INPUT && LIVE_INPUT.keys);
  if (!k) return false;
  const set = typeof k.has === 'function';
  for (const c of codesFor(action, sim)) if (set ? k.has(c) : k[c]) return true;
  return false;
}

/**
 * The key to name in a hint: "Press O", "<kbd>Enter</kbd> fly again". The
 * first key bound, in its short form; '—' when the player has unbound it.
 * `all` joins every key ("Shift / ↑ / W").
 */
export function keyName(action, sim, all = false) {
  const names = shortNames(action, sim);
  if (!names.length) return '—';
  return all ? names.join(' / ') : names[0];
}

/**
 * <kbd> for the key of an action (or each of its keys, de-duplicated: Shift L
 * and Shift R are both "Shift"). class="k" marks it as already live, so
 * rekey() leaves it alone wherever it ends up.
 */
export function kbd(action, sim, all = false) {
  const names = shortNames(action, sim);
  if (!names.length) return '<kbd class="k">—</kbd>';
  return (all ? names : names.slice(0, 1)).map((s) => `<kbd class="k">${escapeKey(s)}</kbd>`).join('');
}

/**
 * Every key of an action in its short form, de-duplicated, the way the hints
 * name them (no Insert on a Mac when there is another). `keep(code)` may
 * leave some out. "F8 or Z" is keyNames('atcRequest').slice(0, 2).join(' or ').
 */
export function keyNames(action, sim, keep = null) {
  return shortNames(action, sim, keep);
}

function shortNames(action, sim, keep = null) {
  const out = [];
  let codes = codesFor(action, sim);
  if (keep) codes = codes.filter((c) => keep(c));
  if (isMacKeyboard() && codes.some((c) => NOT_ON_MAC.has(c)) && codes.some((c) => !NOT_ON_MAC.has(c))) codes = codes.filter((c) => !NOT_ON_MAC.has(c));
  for (const c of codes) {
    const s = shortKey(c);
    if (out.indexOf(s) < 0) out.push(s);
  }
  return out;
}

function escapeKey(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Has the player moved one of the game's OWN actions (the aeroplane's, not
 * a feature's) onto `code`? A feature that has a key by default — R to hush
 * the warnings, Z for the zapper — leaves it to a player who has put
 * something of their own there. A key the two share by default (and so by
 * design) does not count.
 */
export function playerClaimed(sim, code, mine) {
  const inp = sim && sim.input;
  const b = inp && inp.bindings;
  if (!b) return false;
  const own = ACTIONS[mine];
  for (const id in b) {
    if (id === mine || !Array.isArray(b[id]) || b[id].indexOf(code) < 0) continue;
    const a = ACTIONS[id];
    if (a && !a.core) continue;
    if (a && own && a.default.indexOf(code) >= 0 && own.default.indexOf(code) >= 0) continue;
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Clashes                                                             */
/* ------------------------------------------------------------------ */

function overlaps(a, b) {
  for (const c of a.ctx) if (b.ctx.indexOf(c) >= 0) return true;
  return false;
}

/**
 * Two actions clash on a key when they both have it, they listen in the same
 * game, and it is not a share the game was designed with (both defaults have
 * it: Space is the brakes and the PvP trigger, T is smoke and the F-35B's
 * hover, the arrows are power and free look).
 */
function clashOn(idA, idB, code) {
  const a = ACTIONS[idA];
  const b = ACTIONS[idB];
  if (!a || !b || !overlaps(a, b)) return false;
  return !(a.default.indexOf(code) >= 0 && b.default.indexOf(code) >= 0);
}

/** Who else answers to `code` in a game `action` plays in: [{ id, label, group }]. */
export function clashesFor(bindings, action, code) {
  const out = [];
  for (const id in ACTIONS) {
    if (id === action) continue;
    const codes = bindings[id] || [];
    if (codes.indexOf(code) < 0) continue;
    if (clashOn(action, id, code)) out.push({ id, label: ACTIONS[id].label, group: ACTIONS[id].group });
  }
  return out;
}

/** Every clash in a set of bindings: { action: [{ code, with: [{ id, label, group }] }] }. */
export function findConflicts(bindings) {
  const out = {};
  for (const id in ACTIONS) {
    for (const code of bindings[id] || []) {
      const w = clashesFor(bindings, id, code);
      if (w.length) (out[id] = out[id] || []).push({ code, with: w });
    }
  }
  return out;
}

/**
 * The groups, in order, each with its actions — the game you are in first,
 * then the rest. With `onlyCtx`, only the actions that work in that game (the
 * H card). Returns [{ id, items: [{ key, label, group, ctx, default }] }].
 */
export function groupedActions(ctx, { onlyCtx = false } = {}) {
  const first = ctx ? CONTEXT_GROUP[ctx] : null;
  const order = first ? [first, ...GROUP_IDS.filter((g) => g !== first)] : GROUP_IDS.slice();
  const by = {};
  for (const key in ACTIONS) {
    const a = ACTIONS[key];
    if (onlyCtx && ctx && a.ctx.indexOf(ctx) < 0) continue;
    (by[a.group] = by[a.group] || []).push({ key, ...a });
  }
  return order.filter((g) => by[g] && by[g].length).map((g) => ({ id: g, items: by[g] }));
}

/** The same, as an ACTIONS-shaped object in that order, for hud.showControls(). */
export function actionsFor(ctx) {
  const out = {};
  for (const g of groupedActions(ctx, { onlyCtx: !!ctx })) for (const it of g.items) out[it.key] = ACTIONS[it.key];
  return out;
}

/* ------------------------------------------------------------------ */
/* Hints that name keys                                                */
/* ------------------------------------------------------------------ */

/*
 * The game's own instructions were written with the default keys in them —
 * "Hold <kbd>Shift</kbd> for full power", "Press X to release the crate" —
 * in a hundred places. rekey() puts the player's key in their place when the
 * player has moved it, at the few points they reach the screen (the coach
 * pill, the objective, the toasts, the key lines). It only touches a key it
 * can pin on exactly one of the game's own actions in the game being played,
 * so "Space" in a boat is the crash stop and in the van the handbrake.
 *
 * A feature that already names the live key (keyName(), kbd()) marks its text
 * with live() so it is left alone: after a swap its "press P" is the new P,
 * not the autopilot's old one.
 */
export const LIVE_MARK = '⁣';
export function live(text) {
  return typeof text === 'string' && !text.endsWith(LIVE_MARK) ? text + LIVE_MARK : text;
}

/** The words the hints use for keys, and the codes they mean. */
const WORDS = {
  Shift: ['ShiftLeft', 'ShiftRight'], Ctrl: ['ControlLeft', 'ControlRight'], Space: ['Space'],
  Esc: ['Escape'], Enter: ['Enter'], Backspace: ['Backspace'], Tab: ['Tab'],
  '↑': ['ArrowUp'], '↓': ['ArrowDown'], '←': ['ArrowLeft'], '→': ['ArrowRight'],
  '&uarr;': ['ArrowUp'], '&darr;': ['ArrowDown'], '&larr;': ['ArrowLeft'], '&rarr;': ['ArrowRight'],
  ',': ['Comma'], '.': ['Period'], '/': ['Slash'],
};
for (let c = 65; c <= 90; c++) WORDS[String.fromCharCode(c)] = [`Key${String.fromCharCode(c)}`];
for (let d = 0; d <= 9; d++) WORDS[String(d)] = [`Digit${d}`];

function rekeyWord(word, ctx, bindings) {
  const codes = WORDS[word];
  if (!codes) return null;
  let hit = null;
  for (const id in ACTIONS) {
    const a = ACTIONS[id];
    if (!a.core || a.noHint || (ctx && a.ctx.indexOf(ctx) < 0)) continue;
    if (!a.default.some((c) => codes.indexOf(c) >= 0)) continue;
    if (hit) return null; // two of the game's actions: cannot tell which is meant
    hit = id;
  }
  if (!hit) return null;
  const now = bindings[hit] || [];
  if (!now.length || now.some((c) => codes.indexOf(c) >= 0)) return null; // unbound, or still there
  return shortKey(now[0]);
}

/** The game's own hint text, with the player's keys in it. See above. */
export function rekey(text, ctx) {
  if (typeof text !== 'string' || !text) return text;
  if (text.endsWith(LIVE_MARK)) return text.slice(0, -1);
  const inp = LIVE_INPUT;
  if (!inp || !inp.anyCoreRebound()) return text;
  const c = ctx || inp.context;
  const b = inp.bindings;
  return text
    .replace(/<kbd>([^<]{1,10})<\/kbd>/g, (m, w) => {
      const r = rekeyWord(w, c, b);
      return r ? `<kbd>${escapeKey(r)}</kbd>` : m;
    })
    .replace(/\b(Press|press|Hold|hold|Tap|tap) (Shift|Ctrl|Space|Esc|Enter|[A-Z0-9])(?![\w'’])/g, (m, verb, w) => {
      const r = rekeyWord(w, c, b);
      return r ? `${verb} ${r}` : m;
    });
}

/* ------------------------------------------------------------------ */
/* The keyboard                                                        */
/* ------------------------------------------------------------------ */

export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.bindings = defaultBindings();
    /** What was saved, kept whole: a feature that registers later still gets its saved keys. */
    this._saved = null;
    this.load();
    LIVE_INPUT = this;
    /**
     * The game being played, for the hints and the H card: 'plane', 'heli',
     * 'boat', 'car', 'rocket', 'foot' or 'chute'. Set every frame by main.js.
     */
    this.context = 'plane';

    this.keys = new Set();
    this.pressedThisFrame = new Set();
    this.mouseEnabled = false;
    this.gamepadEnabled = true;
    /**
     * Every connected controller (flight/controllers.js): the standard pads
     * still go through the Xbox layout below; sim gear (a sidestick, a
     * throttle quadrant, rudder pedals) through its profile. `hw` is that
     * gear's state this frame, for main.js (the levers, the masters).
     */
    this.controllers = new Controllers();
    this.hw = null;
    /** The hardware thrust lever owns the throttle once it has synced (armed) and moved (see update()). */
    this._hwThr = { own: false, armed: false, waiting: false, anchor: null, last: null, movedT: 99 };
    /** Engines on the aeroplane being flown (main.js setAircraft): one takes the further-forward lever. */
    this.engineCount = 1;
    this.sensitivity = 1;
    this.invertMouse = false;

    this.mouse = { x: 0, y: 0, active: false, locked: false };
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.rightDown = false;
    /**
     * Free look: move your head around the cockpit with the mouse or the
     * arrow keys, without holding anything down. Off by default because it
     * takes the arrow keys away from the throttle; toggled from the pause
     * menu or Settings.
     */
    this.freeLook = false;
    /** The full-screen live map is open (features/livemap): the mouse is the map's, not the stick's. */
    this.mapOpen = false;
    /** Seconds since you last moved your head, used to ease it back forward. */
    this._lookIdle = 0;
    /**
     * Head look with a finger: in the cockpit view (main.js sets
     * `touchLook` while it is up), a finger dragged across the picture
     * itself — not on a control — turns your head the way the mouse does with
     * free look on. It needs no setting: a touch screen has no mouse to free.
     * The head stays where the finger leaves it while it is down, and eases
     * back to straight ahead after, unless free look is on.
     */
    this.touchLook = false;
    this._lookFinger = null;

    // Smoothed control outputs. `leverHeld` is true while a hand is on the
    // throttle or collective — a key held, a trigger pulled, a thumb on the
    // touch slider — so the helicopter's height hold can tell the pilot's
    // hand from its own (rotor-assist.js) without guessing from movement.
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 0, trim: 0, leverHeld: false };
    /** Manual trim, -1 (nose down) to +1 (nose up). Does not spring back. */
    this.trimInput = 0;
    this.throttleTarget = 0;
    /**
     * Set by the on-screen controls on a touch device. Left null when there is
     * no touch layer, so a keyboard flight never pays for this.
     */
    this.touch = null;

    this._onKeyDown = (e) => {
      // Let the browser handle typing, but only for things you actually type
      // into. This used to bail on any INPUT or SELECT, which meant that after
      // touching a slider or a dropdown in Settings the focus stayed on it and
      // *every* game key stopped working — including the one that brings the
      // interface back. A range slider is not a text field.
      const el = e.target;
      if (el) {
        const tag = el.tagName;
        const typing =
          tag === 'TEXTAREA' ||
          el.isContentEditable ||
          (tag === 'INPUT' && !/^(range|checkbox|radio|button|submit|color)$/i.test(el.type || 'text'));
        if (typing) return;
      }
      // A real keyboard, not a touch button's key (main.css: key caps on a tablet).
      if (e.isTrusted) document.documentElement.classList.add('has-keys');
      // Settings is waiting for a key: it is Settings' (see _onCapture).
      if (this.captureNext) return;
      // Tab moves focus round the menus; it is a game key only if a game
      // action has been put on it.
      if (e.code === 'Tab' && !this.isGameKey('Tab')) return;
      if (!this.keys.has(e.code)) this.pressedThisFrame.add(e.code);
      this.keys.add(e.code);
      // Stop the page scrolling / browser shortcuts for game keys.
      if (this.isGameKey(e.code)) e.preventDefault();
    };
    /*
     * Settings asking "press the new key": the very next key goes to it, and
     * to nothing else — in the capture phase, so no other listener (a menu's
     * Enter, the pause key resuming the game, a feature) acts on it too.
     * Esc cancels, which is why Esc itself cannot be chosen here (Pause keeps
     * it by default, and "Reset" puts it back).
     */
    this._onCapture = (e) => {
      if (!this.captureNext) return;
      if (/^(Meta|Alt|OS)/.test(e.code) || !e.code) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const cb = this.captureNext;
      this.captureNext = null;
      cb(e.code === 'Escape' ? null : e.code);
    };
    window.addEventListener('keydown', this._onCapture, true);
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    this._onBlur = () => this.keys.clear();

    this._onMouseMove = (e) => {
      if (!this.mouseEnabled && !this.rightDown && !this.freeLook) return;
      // The full-screen live map is open: the mouse is the map's (features/livemap), the keys and a joystick still fly.
      if (this.mapOpen) return;
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      // Holding the right button looks around, only with free look on.
      if ((this.freeLook && (this.rightDown || !this.mouse.locked))) {
        this.lookYaw = clamp(this.lookYaw - dx * 0.0035, -2.4, 2.4);
        this.lookPitch = clamp(this.lookPitch - dy * 0.0035, -1.0, 0.75);
        this._lookIdle = 0;
        return;
      }
      const s = 0.0022 * this.sensitivity;
      this.mouse.x = clamp(this.mouse.x + dx * s, -1, 1);
      this.mouse.y = clamp(this.mouse.y + dy * s * (this.invertMouse ? -1 : 1), -1, 1);
      this.mouse.active = true;
    };
    this._onMouseDown = (e) => {
      if (e.button === 2) this.rightDown = true;
    };
    this._onMouseUp = (e) => {
      if (e.button === 2) this.rightDown = false;
    };
    this._onContext = (e) => e.preventDefault();
    this._onLookDown = (e) => {
      // A finger flying the floating stick (ui/touch.js, Drag anywhere) is not a look.
      if (e.__flyClaimed) return;
      if (e.pointerType !== 'touch' || !this.touchLook || this._lookFinger || e.target !== this.dom) return;
      this._lookFinger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    this._onLookMove = (e) => {
      const f = this._lookFinger;
      if (!f || e.pointerId !== f.id) return;
      const dx = e.clientX - f.x;
      const dy = e.clientY - f.y;
      f.x = e.clientX;
      f.y = e.clientY;
      // The mouse's way round: swipe right to look right, up to look up. A
      // full swipe across a tablet (~1000 px) turns the head about 110 degrees.
      this.lookYaw = clamp(this.lookYaw - dx * 0.0019, -2.4, 2.4);
      this.lookPitch = clamp(this.lookPitch - dy * 0.0019, -1.0, 0.75);
      this._lookIdle = 0;
    };
    this._onLookUp = (e) => {
      if (this._lookFinger && e.pointerId === this._lookFinger.id) this._lookFinger = null;
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    this.dom.addEventListener('contextmenu', this._onContext);
    // Mouse flying: a click on the sky (the canvas, only under the pointer in a flight) captures the pointer.
    this._onSkyClick = (e) => {
      if (!this.mouseEnabled || e.button !== 0) return;
      this.lockPointer();
    };
    this.dom.addEventListener('click', this._onSkyClick);
    window.addEventListener('pointerdown', this._onLookDown, { passive: true });
    window.addEventListener('pointermove', this._onLookMove, { passive: true });
    window.addEventListener('pointerup', this._onLookUp, { passive: true });
    window.addEventListener('pointercancel', this._onLookUp, { passive: true });
  }

  /**
   * A key the game's own loop listens for, so the browser should not also
   * act on it (scroll on Space, find on '). Only the game's own actions: a
   * feature's key is stopped by the feature when it takes it, and Enter —
   * the eject key — must still press a focused button in the menus.
   */
  isGameKey(code) {
    for (const a in this.bindings) {
      if (ACTIONS[a] && !ACTIONS[a].core) continue;
      if (this.bindings[a].includes(code)) return true;
    }
    return false;
  }

  /**
   * A feature registered after the game started: its saved keys (brought up
   * to date if they were saved before its default moved), or its defaults.
   */
  _adopt(id) {
    // load() brought the whole saved set up to date, this feature's keys with it.
    const saved = this._saved && this._saved[id];
    this.bindings[id] = Array.isArray(saved) ? saved.filter((c) => typeof c === 'string') : [...ACTIONS[id].default];
    this._noteChange();
  }

  load() {
    /** The version the saved set was read at, and the actions the read moved on (for Settings and the tests). */
    this._savedVersion = BINDINGS_VERSION;
    this._migrated = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const fromV = savedVersion(parsed);
          const { bindings: saved, moved } = migrateSaved(parsed);
          this._saved = saved;
          this._savedVersion = fromV;
          this._migrated = moved;
          for (const k in this.bindings) {
            if (Array.isArray(saved[k])) this.bindings[k] = saved[k].filter((c) => typeof c === 'string');
          }
          // Written back at once, so the move happens exactly once.
          if (fromV < BINDINGS_VERSION) {
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            } catch (e) {
              /* storage blocked: it is migrated again next time, to the same keys */
            }
          }
        }
      }
    } catch (e) {
      /* first run, or storage blocked — defaults are fine */
    }
    this._noteChange();
  }

  /**
   * Saved with the settings: everything bound, plus whatever was saved for a
   * feature that has not loaded this time (so switching one off does not
   * lose its keys). resetAll() in core/storage.js clears it with the rest.
   */
  save() {
    this._noteChange();
    try {
      const out = { ...(this._saved || {}), ...this.bindings, [VERSION_KEY]: BINDINGS_VERSION };
      this._saved = out;
      this._savedVersion = BINDINGS_VERSION;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) {
      /* ignore */
    }
  }

  _noteChange() {
    VERSION++;
    let moved = false;
    for (const id in ACTIONS) {
      if (!ACTIONS[id].core) continue;
      const now = this.bindings[id] || [];
      const def = ACTIONS[id].default;
      if (now.length !== def.length || now.some((c, i) => c !== def[i])) {
        moved = true;
        break;
      }
    }
    this._coreMoved = moved;
  }

  /** Has the player moved any of the game's own keys? (rekey() does nothing until they have.) */
  anyCoreRebound() {
    return !!this._coreMoved;
  }

  /** Every key back to the default — or only one group's ("Reset Car keys"). */
  resetBindings(group) {
    if (!group) {
      this.bindings = defaultBindings();
      this._saved = null;
    } else {
      for (const id in ACTIONS) if (ACTIONS[id].group === group) this.bindings[id] = [...ACTIONS[id].default];
    }
    this.save();
  }

  /** Who else answers to `code` in a game `action` plays in (the "already does X" question). */
  clashes(action, code) {
    return clashesFor(this.bindings, action, code);
  }

  /** Every clash there is now, for Settings to mark. */
  conflicts() {
    return findConflicts(this.bindings);
  }

  /**
   * Put `action` on `code` (it then answers to that key alone).
   *
   * swap: every action that clashed on that key takes this one's old key in
   * its place — "This key already does X — swap them?" — as long as that
   * does not make a new clash for it somewhere else (eject's Enter would
   * clash with "fly again" on foot if it went to the map); then the next of
   * the old keys, and if none fits it is left with no key, which Settings
   * says plainly. Without swap the key is simply shared, and the clash shows
   * in Settings until it is sorted out.
   *
   * Returns [{ id, label, gets }] — who lost the key and what they got
   * instead (a code, or null). dryRun works it out without changing a thing,
   * for the question Settings asks first.
   */
  bind(action, code, { swap = false, dryRun = false } = {}) {
    if (!ACTIONS[action] || !code) return [];
    const was = this.bindings;
    const b = {};
    for (const id in was) b[id] = was[id].slice();
    const old = (b[action] || []).slice();
    const others = swap ? clashesFor(b, action, code) : [];
    b[action] = [code];
    const out = [];
    for (const o of others) {
      const list = b[o.id] || [];
      let gets = null;
      for (const c of old) {
        if (c === code || list.indexOf(c) >= 0) continue;
        const trial = list.map((x) => (x === code ? c : x));
        b[o.id] = trial;
        if (!clashesFor(b, o.id, c).length) {
          gets = c;
          break;
        }
      }
      b[o.id] = gets ? list.map((x) => (x === code ? gets : x)) : list.filter((x) => x !== code);
      out.push({ id: o.id, label: o.label, gets });
    }
    if (!dryRun) {
      this.bindings = b;
      this.save();
    }
    return out;
  }

  /** The next key pressed, for Settings; null if it was Esc (cancel). */
  listen(done) {
    this.captureNext = done;
  }

  /** The old one-step form: the next key goes straight onto the action (and swaps out of anything it clashed with). */
  capture(action, done) {
    this.listen((code) => {
      if (code) this.bind(action, code, { swap: true });
      done(code);
    });
  }

  cancelCapture() {
    this.captureNext = null;
  }

  /**
   * Wind the throttle lever by a small amount, in lever units per call.
   *
   * The hover assist's height hold produces a steady collective correction,
   * and if it simply holds that correction for ever it is a hidden integrator
   * that runs to its stop and then drops the machine with no warning. So it
   * hands the correction back to the lever, which is exactly what a real
   * force-trim does, and the lever on screen moves to where the hover is.
   *
   * A finger on the touch slider owns the lever outright while it is down;
   * the assist does not fight a thumb.
   */
  nudgeThrottle(d) {
    if (!d) return;
    if (this.touch && this.touch.dragging) return;
    this.throttleTarget = Math.max(0, Math.min(1, this.throttleTarget + d));
  }

  /**
   * Let go of the throttle from sim gear's thrust lever (a new flight, a
   * reset): the power stays what the game set until the lever next moves.
   */
  releaseHardwareLevers() {
    const H = this._hwThr;
    H.own = false;
    H.armed = false;
    H.waiting = false;
    H.anchor = H.last;
  }

  /** A sim lever is being moved but has not synced yet (idle, or through the power set now): say so. */
  get hwLeverWaiting() {
    return !!this._hwThr.waiting;
  }

  /** The lever's power right now (0..1), or null without one. */
  get hwLeverValue() {
    return this._hwThr.last;
  }

  /** A key free look uses (so, while it is on, the camera's). */
  _isLookCode(code) {
    for (const id of LOOK_ACTIONS) {
      const codes = this.bindings[id];
      if (codes && codes.indexOf(code) >= 0) return true;
    }
    return false;
  }

  held(action) {
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (this.keys.has(c)) return true;
    return false;
  }

  pressed(action) {
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (this.pressedThisFrame.has(c)) return true;
    return false;
  }

  // Not captured here: this is called from Settings, where it hid the cursor. A sky click captures it (_onSkyClick).
  requestMouseFlying(on) {
    this.mouseEnabled = on;
    if (!on && document.exitPointerLock && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.mouse.x = 0;
    this.mouse.y = 0;
  }

  /** Capture the pointer; a refused capture is no error (the mouse still flies). */
  lockPointer() {
    if (!this.dom || typeof this.dom.requestPointerLock !== 'function') return false;
    if (typeof document !== 'undefined' && document.pointerLockElement === this.dom) return true;
    try {
      const p = this.dom.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {
      return false;
    }
    return true;
  }

  /**
   * The first pad with the standard (Xbox / PlayStation) layout — what the
   * van and the old flight code read. Sim gear is not one: a throttle
   * quadrant's second axis read as a stick's would be the rudder.
   */
  gamepad() {
    const pads = this.gamepads();
    return pads.length ? pads[0] : null;
  }

  /** Every standard-layout pad connected (each one reads the Xbox layout, as one pad always did). */
  gamepads() {
    if (!this.gamepadEnabled || typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    const C = this.controllers;
    if (!C) return [];
    if (!C._scannedFrame) C.scan();
    return C.standardPads();
  }

  /**
   * Produce control values for this frame.
   * `simple` gives stronger self-centring, which suits younger pilots.
   *
   * `map` swaps in another game's actions for the aeroplane's — HELI_MAP for
   * the helicopter, BOAT_MAP for the boat's wheel — so each game has keys of
   * its own and still gets exactly the same feel. While free look is on, a
   * mapped key that is also a look key (the boat's ← →) is the camera's.
   */
  update(dt, { simple = true, map = null } = {}) {
    const rate = simple ? 3.1 : 2.3; // how fast the controls move
    const center = simple ? 4.4 : 2.4; // how fast they spring back
    const A = (id) => (map && map[id]) || id;
    const axis = (id) => {
      if (!map || !map[id]) return this.held(id);
      const codes = this.bindings[map[id]];
      if (!codes) return false;
      for (const c of codes) {
        if (!this.keys.has(c)) continue;
        if (this.freeLook && this._isLookCode(c)) continue;
        return true;
      }
      return false;
    };

    /*
     * Trim, wound by hand.
     *
     * Unlike every other control this one does NOT spring back — that is the
     * entire point of it. You set it and the aeroplane holds the attitude
     * without you holding the stick, which is what makes long flights and
     * precise approaches possible. It winds while the key is held, at a rate
     * chosen so a full sweep takes about four seconds: fast enough not to be
     * tedious, slow enough to stop on the value you wanted.
     */
    if (this.held('trimReset')) this.trimInput = 0;
    else {
      const tRate = 0.5;
      if (this.held('trimUp')) this.trimInput = clamp((this.trimInput || 0) + tRate * dt, -1, 1);
      if (this.held('trimDown')) this.trimInput = clamp((this.trimInput || 0) - tRate * dt, -1, 1);
    }
    this.out.trim = this.trimInput || 0;

    let pitchIn = 0;
    let rollIn = 0;
    let yawIn = 0;

    if (axis('pitchUp')) pitchIn += 1;
    if (axis('pitchDown')) pitchIn -= 1;
    if (axis('rollRight')) rollIn += 1;
    if (axis('rollLeft')) rollIn -= 1;
    if (axis('yawRight')) yawIn += 1;
    if (axis('yawLeft')) yawIn -= 1;

    // ---- Free look -------------------------------------------------------
    // Arrow keys swing your head around the cockpit. They only do this while
    // free look is on; otherwise they stay on the throttle, where beginners
    // find them.
    // A joystick's hat switch looks round, held (the TCA sidestick's thumb hat:
    // flight/controllers.js reads it), whether or not free look is on, and the
    // head comes back when it is let go — as on a real sim's view hat.
    const hat = this.hw && this.hw.hat;
    const hatOn = !!(hat && (hat.x || hat.y));
    if (hatOn) {
      this.lookYaw = clamp(this.lookYaw - hat.x * 1.8 * dt, -2.4, 2.4);
      this.lookPitch = clamp(this.lookPitch + hat.y * 1.8 * dt, -1.0, 0.75);
      this._lookIdle = 0;
    }
    if (this.freeLook) {
      const lookRate = 1.5 * dt;
      let moved = false;
      if (this.held('lookLeft')) { this.lookYaw += lookRate; moved = true; }
      if (this.held('lookRight')) { this.lookYaw -= lookRate; moved = true; }
      if (this.held('lookUp')) { this.lookPitch += lookRate; moved = true; }
      if (this.held('lookDown')) { this.lookPitch -= lookRate; moved = true; }
      this.lookYaw = clamp(this.lookYaw, -2.4, 2.4);
      this.lookPitch = clamp(this.lookPitch, -1.0, 0.75);
      this._lookIdle = moved || hatOn ? 0 : this._lookIdle + dt;
      // Ease the head back to straight ahead once you stop looking around, so
      // you never end up flying an approach staring at the side window.
      if (this._lookIdle > 1.6) {
        const back = clamp((this._lookIdle - 1.6) * dt * 1.6, 0, 1);
        this.lookYaw = lerp(this.lookYaw, 0, back);
        this.lookPitch = lerp(this.lookPitch, 0, back);
      }
    } else if ((this._lookFinger && this.touchLook) || hatOn) {
      // A finger, or the hat, is turning the head: it stays where it is held.
      this._lookIdle = 0;
    } else {
      /*
       * Free look is off, so the head always comes back to straight ahead.
       *
       * This used to be skipped while the right button was held, and nothing
       * re-centred when the setting was switched off — so turning free look
       * off while your head was turned left you stuck staring at the side
       * window with no way back short of restarting. Off means off.
       */
      this.lookYaw = lerp(this.lookYaw, 0, clamp(dt * 3, 0, 1));
      this.lookPitch = lerp(this.lookPitch, 0, clamp(dt * 3, 0, 1));
      if (Math.abs(this.lookYaw) < 0.002) this.lookYaw = 0;
      if (Math.abs(this.lookPitch) < 0.002) this.lookPitch = 0;
    }

    // On-screen controls. They add to the keyboard rather than replacing it,
    // so a tablet with a keyboard attached can use either at any moment.
    if (this.touch) {
      if (this.touch.stickHeld) {
        rollIn = clamp(rollIn + this.touch.roll, -1, 1);
        pitchIn = clamp(pitchIn + this.touch.pitch, -1, 1);
      }
      if (this.touch.rudderHeld) yawIn = clamp(yawIn + this.touch.yaw, -1, 1);
    }

    // Mouse flying overrides the keyboard when it is moving.
    if (this.mouseEnabled) {
      // The virtual stick slowly recentres so you can let go.
      this.mouse.x = lerp(this.mouse.x, 0, clamp(dt * 0.8, 0, 1));
      this.mouse.y = lerp(this.mouse.y, 0, clamp(dt * 0.8, 0, 1));
      rollIn = clamp(rollIn + this.mouse.x * 1.6, -1, 1);
      pitchIn = clamp(pitchIn - this.mouse.y * 1.6, -1, 1);
    }

    /*
     * Every controller. Sim gear first (flight/controllers.js: its profile or
     * the player's own setup), then each standard pad through the game's
     * original Xbox layout, unchanged — one pad reads exactly as it always
     * has; a second simply adds to it.
     */
    const C = this.gamepadEnabled ? this.controllers : null;
    // Switched off with a button held: its action's key comes up, not stuck down.
    if (!C && this.controllers && this.controllers._down.size) this.controllers.releaseAll();
    const hw = C ? C.poll(dt) : null;
    if (C) C._scannedFrame = true;
    this.hw = hw && hw.any ? hw : null;
    const pads = this.gamepads();
    if (C) C._scannedFrame = false;
    let padThrottle = null;
    if (pads.length) {
      const edges = { gear: false, camera: false, brakes: false, pause: false, drop: false };
      this.padButtons = this.padButtons || {};
      pads.forEach((pad, n) => {
        const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v);
        rollIn = clamp(rollIn + dz(pad.axes[0] || 0), -1, 1);
        pitchIn = clamp(pitchIn - dz(pad.axes[1] || 0), -1, 1);
        yawIn = clamp(yawIn + dz(pad.axes[2] || 0), -1, 1);
        // Triggers as throttle (standard mapping puts them on buttons 6/7).
        const rt = pad.buttons[7] ? pad.buttons[7].value : 0;
        const lt = pad.buttons[6] ? pad.buttons[6].value : 0;
        if (rt > 0.02 || lt > 0.02) padThrottle = clamp((padThrottle ?? this.throttleTarget) + (rt - lt) * dt * 1.2, 0, 1);
        const edge = (i) => {
          const k = n ? `${n}:${i}` : i;
          const now = pad.buttons[i] && pad.buttons[i].pressed;
          const was = this.padButtons[k];
          this.padButtons[k] = now;
          return now && !was;
        };
        edges.gear = edge(0) || edges.gear;
        edges.camera = edge(3) || edges.camera;
        edges.brakes = !!(pad.buttons[1] && pad.buttons[1].pressed) || edges.brakes;
        edges.pause = edge(9) || edges.pause;
        edges.drop = edge(2) || edges.drop;
      });
      this.padEdges = edges;
    } else {
      this.padEdges = null;
    }

    // Sim gear's stick, rudder and thrust levers (null: no device has that axis).
    const hwAxis = { pitch: 0, roll: 0, yaw: 0 };
    let hwLever = false;
    if (this.hw) {
      if (hw.roll !== null) hwAxis.roll = hw.roll;
      if (hw.pitch !== null) hwAxis.pitch = hw.pitch;
      if (hw.yaw !== null) hwAxis.yaw = hw.yaw;
      /*
       * The thrust lever is a lever: where it is, is the power. But the
       * keyboard, the touch slider, a spawn in the air and the autopilot all
       * set the power too, and a lever that rewrote it every frame would make
       * all of them dead. So it owns the throttle once it has MOVED (from
       * where it sat when something else last set the power), and lets go
       * the moment a key or a finger takes over — the way a real
       * sim's hardware lever "picks up" the throttle.
       */
      const H = this._hwThr;
      H.movedT += dt;
      H.waiting = false;
      if (hw.throttle !== null) {
        /*
         * A single-engined aeroplane takes the further-forward of two
         * levers (controllers.js throttleMax): one lever at the stop is full
         * power, not half of it. A twin keeps the average and the split.
         */
        const v = this.engineCount > 1 || !(hw.throttleMax >= 0) ? hw.throttle : hw.throttleMax;
        if (H.last !== null && Math.abs(v - H.last) > 0.004) H.movedT = 0;
        H.last = v;
        if (H.anchor === null) H.anchor = v;
        const moved = Math.abs(v - H.anchor) > 0.03;
        /*
         * ...and it must SYNC before it takes over: at idle, or passing
         * through the power the game has now. Tomm1z's Skylark rolled off
         * its stand into the grass the moment the engine started, because
         * the quadrant's levers had been moved (the connect-time "move each
         * lever" card) and sat at climb power: owning the throttle from the
         * first key press. A lever that has not synced is "waiting" (the
         * HUD says "Move the throttle to idle to take control"), and a key
         * on the power makes it wait again — so the keyboard and the lever
         * never fight over the same number.
         */
        if (!H.armed && (v <= HW_IDLE || Math.abs(v - this.throttleTarget) < HW_SYNC)) H.armed = true;
        if (!H.own && H.armed && moved) H.own = true;
        if (!H.own && !H.armed && moved) H.waiting = true;
        if (H.own) {
          padThrottle = v;
          hwLever = H.movedT < 0.8;
        }
      } else {
        H.own = false;
        H.armed = false;
        H.anchor = null;
        H.last = null;
      }
    }

    // Move the smoothed controls toward the input.
    /*
     * The keyboard's, the touch stick's and the pads' part is smoothed (the
     * keys snap, real controls do not); a sim stick or pedals are real
     * controls already, so their part goes straight on top. With no sim gear
     * `_smooth` IS the output, exactly as before.
     */
    const sm = this._smooth || (this._smooth = { pitch: 0, roll: 0, yaw: 0 });
    for (const [key, target] of [['pitch', pitchIn], ['roll', rollIn], ['yaw', yawIn]]) {
      // Something outside wrote the output (a test, a feature): carry on from it.
      if (!hwAxis[key] && this._hwLast && this.out[key] !== this._hwLast[key]) sm[key] = this.out[key];
      const cur = sm[key];
      if (Math.abs(target) > 0.01) {
        sm[key] = clamp(cur + Math.sign(target) * rate * dt * (0.4 + Math.abs(target)), -1, 1);
        // Do not overshoot a partial analogue input.
        if (Math.abs(sm[key]) > Math.abs(target) && Math.abs(target) < 0.98) sm[key] = target;
      } else {
        sm[key] = Math.abs(cur) < 0.02 ? 0 : cur - Math.sign(cur) * Math.min(Math.abs(cur), center * dt);
      }
      this.out[key] = hwAxis[key] ? clamp(sm[key] + hwAxis[key], -1, 1) : sm[key];
    }
    this._hwLast = { pitch: this.out.pitch, roll: this.out.roll, yaw: this.out.yaw };

    // Throttle: held keys ramp it, gamepad triggers set it.
    if (padThrottle !== null) this.throttleTarget = padThrottle;
    if (this.touch && this.touch.throttle !== null && this.touch.throttle !== undefined) {
      this.throttleTarget = this.touch.throttle;
    }
    // The arrow keys belong to the throttle until free look claims them, so
    // check the modifier keys separately from the shared arrows.
    const throttleKey = (action, arrows) => {
      const codes = this.bindings[A(action)] || [];
      for (const c of codes) {
        if (!arrows && (c === 'ArrowUp' || c === 'ArrowDown')) continue;
        if (this.keys.has(c)) return true;
      }
      return false;
    };
    const arrowsFree = !this.freeLook;
    const up = throttleKey('throttleUp', arrowsFree);
    const down = throttleKey('throttleDown', arrowsFree);
    if (up) this.throttleTarget = clamp(this.throttleTarget + dt * 0.62, 0, 1);
    if (down) this.throttleTarget = clamp(this.throttleTarget - dt * 0.62, 0, 1);
    // A key or a finger on the power: the hardware lever lets go until it moves again.
    const touchThr = !!(this.touch && this.touch.throttle !== null && this.touch.throttle !== undefined);
    if ((up || down || touchThr) && this._hwThr.own) {
      this._hwThr.own = false;
      this._hwThr.armed = false;
      this._hwThr.anchor = this._hwThr.last;
    }
    this.out.throttle = lerp(this.out.throttle, this.throttleTarget, clamp(dt * 6, 0, 1));
    // A standard pad's triggers are a hand on the lever whenever they are in; a sim lever only while it is moving.
    const padHeld = padThrottle !== null && !(this._hwThr.own && !pads.some((p) => (p.buttons[7] && p.buttons[7].value > 0.02) || (p.buttons[6] && p.buttons[6].value > 0.02)));
    this.out.leverHeld = up || down || padHeld || hwLever || touchThr;
    // Split thrust levers (engine 2 minus engine 1) and the reverse range below idle, for main.js.
    this.out.thrustSplit = this.hw && this._hwThr.own ? this.hw.split || 0 : 0;

    const braking =
      this.held('brakes') ||
      (this.padEdges && this.padEdges.brakes) ||
      !!(this.touch && this.touch.brakes) ||
      !!(this.hw && this.hw.brakeHold);
    const brakeTo = braking ? 1 : 0;
    // Toe brakes are analogue and per side: the harder one is "the brakes", each side its own wheel.
    if (this.hw && this.hw.brakes !== null) {
      const k = clamp(dt * 9, 0, 1);
      this._toe = this._toe || { l: 0, r: 0 };
      this._toe.l = lerp(this._toe.l, Math.max(this.hw.brakeL, brakeTo), k);
      this._toe.r = lerp(this._toe.r, Math.max(this.hw.brakeR, brakeTo), k);
      this.out.brakeL = this._toe.l;
      this.out.brakeR = this._toe.r;
      this.out.brakes = Math.max(this._toe.l, this._toe.r);
    } else {
      this.out.brakeL = null;
      this.out.brakeR = null;
      this.out.brakes = lerp(this.out.brakes, brakeTo, clamp(dt * 9, 0, 1));
    }

    return this.out;
  }

  endFrame() {
    this.pressedThisFrame.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keydown', this._onCapture, true);
    if (LIVE_INPUT === this) LIVE_INPUT = null;
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('pointerdown', this._onLookDown);
    window.removeEventListener('pointermove', this._onLookMove);
    window.removeEventListener('pointerup', this._onLookUp);
    window.removeEventListener('pointercancel', this._onLookUp);
    this.dom.removeEventListener('contextmenu', this._onContext);
    this.dom.removeEventListener('click', this._onSkyClick);
  }
}
