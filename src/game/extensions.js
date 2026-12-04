/**
 * Features that plug into the game without editing main.js.
 *
 * Nineteen things were asked for at once — new aeroplanes, a warning system,
 * getting out and walking about, traffic that lands and parks, a meteor mode —
 * and every one of them wants to hook the same four places in main.js: when
 * the world is built, every frame, when a flight starts and when it ends.
 * Nineteen hands in one 4,000-line file at the same time is how a game stops
 * booting. So main.js calls these hooks once, here, and each feature is its
 * own module that registers itself.
 *
 * TWO RULES THAT ARE THE POINT OF THIS FILE:
 *
 * 1. A feature that throws is switched off, not allowed to take the game with
 *    it. Every hook is called inside its own try/catch; the first error logs
 *    once, names the feature, and disables it for the rest of the session.
 *    The game is played by a class on school laptops. One half-finished
 *    feature must never be the reason nobody can fly.
 *
 * 2. Nothing here knows what any feature does. It passes the game object and
 *    gets out of the way.
 *
 * A feature is a plain object:
 *
 *   registerExtension({
 *     id: 'warnings',                 // unique, used in error messages
 *     install(sim) {},                // once, after boot
 *     buildWorld(sim, group) {},      // every world (re)build; add objects to `group`,
 *                                     //   which is disposed with the world
 *     startMode(sim, mode, opts) {},  // a flight or a drive has just started
 *     stop(sim, why) {},              // back to the menu, or back to the runway
 *     update(sim, dt) {},             // every frame the game is running
 *     backdrop(sim, dt) {},           // every frame of the front page's aerial backdrop
 *     camera(sim, dt, camera) {},     // return true to own the camera this frame
 *     key(sim, code, down, e) {},     // raw keys while flying; return true to
 *                                     //   consume them so the aeroplane never sees them.
 *                                     //   NEVER compare `code` with 'KeyO': declare the key in
 *                                     //   `actions` and ask isKey(sim, 'getOut', code), so the
 *                                     //   player can move it in Settings (tests/features/keybinds.mjs)
 *     actions: { getOut: { label, group, ctx, default: ['KeyO'] } },
 *                                     // the feature's keys, in the one registry (flight/input.js)
 *     keyContext(sim) {},             // 'foot' | 'chute' | 'rocket' while this feature has the
 *                                     //   keys, else null — which game's keys the hints name
 *     hudAction(sim, action) {},      // a HUD pill's or a touch sheet's action that is not a key:
 *                                     //   return true when it was yours (main.js hudAction)
 *     touchState(sim) {},             // fields for the touch sheets' words and lights (main.js touchState)
 *     devActions: [{ label, hint, run(sim) }],   // buttons in the Dev mode panel
 *     code(sim, typed) {},            // a code typed in the hangar's "Got a code?" box:
 *                                     //   null if it is not this feature's, or a promise
 *                                     //   of null or { ok, note } (multiplayer's admin code)
 *   });
 *
 * Every field is optional except `id`.
 */

import { registerActions } from '../flight/input.js';

/** A feature's keys, for one that wants to declare them before (or without) registering. */
export { registerActions };

const EXTENSIONS = [];
const broken = new Set();
let layerEl = null;

export function registerExtension(ext) {
  if (!ext || !ext.id) throw new Error('registerExtension: an extension needs an id');
  if (EXTENSIONS.some((e) => e.id === ext.id)) {
    console.warn(`[ext] ${ext.id} registered twice; keeping the first`);
    return;
  }
  if (ext.actions) registerActions(ext.actions);
  const p = firstLoadPlace(ext.id);
  const at = p < FIRST_LOAD_ORDER.length ? EXTENSIONS.findIndex((e) => firstLoadPlace(e.id) > p) : -1;
  if (at < 0) EXTENSIONS.push(ext);
  else EXTENSIONS.splice(at, 0, ext);
}

/*
 * v81.8, the lighter first load: these were all in main.js's static graph and
 * registered in this order, before every feature in features/index.js. Some
 * (the wildfire, the blasts, the cargo ramp, Last Flight Out, the multiplayer
 * client and its bumping) now arrive with features/index.js, after the menu;
 * each still takes its old place, so every hook — keys, camera, update — and
 * the Dev panel run in the same order as before.
 */
const FIRST_LOAD_ORDER = [
  'van-headlights', 'heli-mission-props', 'courier-sky', 'courier-van', 'eventcards', 'wildfire', 'explosions', 'onfoot',
  'scp-site', 'cargo-ramp', 'scp-escape', 'airliners', 'multiplayer', 'mpplay-fx', 'bump', 'sky', 'afo', 'afo-president', 'airport',
];
function firstLoadPlace(id) {
  const i = FIRST_LOAD_ORDER.indexOf(id);
  return i < 0 ? FIRST_LOAD_ORDER.length : i;
}

/** Which game's keys a feature has taken over ('foot', 'chute', 'rocket'), or null. */
export function extKeyContext(sim) {
  for (const e of EXTENSIONS) {
    if (broken.has(e.id) || typeof e.keyContext !== 'function') continue;
    try {
      const c = e.keyContext(sim);
      if (c) return c;
    } catch (err) {
      broken.add(e.id);
      console.error(`[ext] "${e.id}" threw in keyContext() and has been switched off for this session:`, err);
    }
  }
  return null;
}

export function extensions() {
  return EXTENSIONS.filter((e) => !broken.has(e.id));
}

/** Call one hook on every live extension, fencing each off from the others. */
function each(hook, fn) {
  for (const e of EXTENSIONS) {
    if (broken.has(e.id) || typeof e[hook] !== 'function') continue;
    try {
      const out = fn(e);
      if (out === true) return true;
    } catch (err) {
      broken.add(e.id);
      console.error(`[ext] "${e.id}" threw in ${hook}() and has been switched off for this session:`, err);
    }
  }
  return false;
}

/**
 * A layer over the canvas for a feature's own on-screen bits — a warning
 * banner, a "press F to get out" prompt. Created on first ask; pointer events
 * off by default so it never swallows a click meant for the game.
 */
export function extLayer() {
  if (layerEl) return layerEl;
  layerEl = document.createElement('div');
  layerEl.id = 'ext-layer';
  Object.assign(layerEl.style, {
    position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '30',
  });
  document.body.appendChild(layerEl);
  return layerEl;
}

/** Is this action button covered by an open touch sheet (then it hides until the sheet closes)? */
export function sheetCovers(btn) {
  if (!btn || typeof document === 'undefined') return false;
  let over = false;
  if (!btn.hidden && document.documentElement.classList.contains('has-touch-sheet')) {
    const sheet = document.querySelector('.touch-layer > .touch-sheet:not([hidden])');
    if (sheet) {
      const a = btn.getBoundingClientRect();
      const b = sheet.getBoundingClientRect();
      over = a.width > 2 && b.width > 2 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }
  }
  const want = over ? 'hidden' : '';
  if (btn.style.visibility !== want) btn.style.visibility = want;
  return over;
}

/*
 * Installed ids. extInstall used to be called once, after boot, with every
 * feature already imported. The features are now imported AFTER the menu is
 * up (main.js: one dynamic import of features/index.js, so a slow connection
 * reaches the menu in half the bytes), so it is called twice -- once at boot
 * for the handful main.js imports itself, once when the bundle lands -- and
 * only the newcomers are installed each time.
 */
const installed = new Set();
let keysWired = false;

export function extInstall(sim) {
  const newcomers = [];
  each('install', (e) => {
    if (installed.has(e.id)) return;
    installed.add(e.id);
    newcomers.push(e);
    e.install(sim);
  });
  // An extension with no install() is still "installed" for the late-join bookkeeping below.
  for (const e of EXTENSIONS) installed.add(e.id);
  if (keysWired) return newcomers;
  keysWired = true;
  /*
   * One key listener for all of them, in the CAPTURE phase so it runs before
   * the game's own input. That is what lets a feature take the keys over —
   * walking about on foot uses W, A, S and D, and the parked aeroplane must
   * not taxi off because you walked forwards.
   */
  const onKey = (down) => (ev) => {
    if (!sim || sim.state !== 'flying') return;
    const t = ev.target;
    if (t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable)) return;
    const consumed = each('key', (e) => e.key(sim, ev.code, down, ev));
    if (consumed) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      /*
       * A key dispatched on window itself (the tests' keyboard) runs window's
       * listeners in the order they were added, so the game's input may have
       * heard it before this listener could stop it: a single P on T-Pose
       * Harrison flipped the autopilot. Take it back off the game's input.
       */
      const inp = sim.input;
      if (inp && down && inp.pressedThisFrame) {
        inp.pressedThisFrame.delete(ev.code);
      }
    }
  };
  window.addEventListener('keydown', onKey(true), true);
  window.addEventListener('keyup', onKey(false), true);
  return newcomers;
}

/**
 * The deferred feature bundle has landed (main.js featuresReady): install the
 * newcomers, give each its world group in the world that is already standing
 * (the menu's, or a flight's, if the player took off before the bundle came),
 * and, when a mode is already running, tell them it started -- the same
 * three calls a boot-time feature gets, in the same order. Returns the ids.
 */
export function extLateJoin(sim, THREE) {
  const before = new Set(installed);
  extInstall(sim);
  // Every extension that was not there before, with or without an install().
  const newcomers = EXTENSIONS.filter((e) => !before.has(e.id));
  const ids = newcomers.map((e) => e.id);
  if (sim && sim.scene && Array.isArray(sim.worldGroups)) {
    for (const e of newcomers) {
      if (broken.has(e.id) || typeof e.buildWorld !== 'function') continue;
      try {
        const g = new THREE.Group();
        g.name = `ext:${e.id}`;
        sim.scene.add(g);
        sim.worldGroups.push(g);
        e.buildWorld(sim, g);
      } catch (err) {
        broken.add(e.id);
        console.error(`[ext] "${e.id}" threw in buildWorld() (late join) and has been switched off for this session:`, err);
      }
    }
  }
  if (sim && sim.mode && (sim.state === 'flying' || sim.state === 'paused')) {
    for (const e of newcomers) {
      if (broken.has(e.id) || typeof e.startMode !== 'function') continue;
      try {
        e.startMode(sim, sim.mode, sim.modeOpts || {});
      } catch (err) {
        broken.add(e.id);
        console.error(`[ext] "${e.id}" threw in startMode() (late join) and has been switched off for this session:`, err);
      }
    }
  }
  return ids;
}

/** For the tests: which extensions have been installed so far. */
export function extInstalled() {
  return [...installed];
}

/** Returns the groups the features built, for the world to dispose later. */
export function extBuildWorld(sim, THREE) {
  const groups = [];
  each('buildWorld', (e) => {
    const g = new THREE.Group();
    g.name = `ext:${e.id}`;
    sim.scene.add(g);
    groups.push(g);
    e.buildWorld(sim, g);
  });
  return groups;
}

/**
 * extBuildWorld a piece at a time, for a build that gives the thread back
 * (main.js buildWorldSteps): the same hooks in the same order. A feature that
 * takes seconds may offer `buildWorldSteps(sim, group)`, a generator doing what
 * its buildWorld does, and it is stopped between its pieces too. `groups` is
 * filled as they are made.
 */
export function* extBuildWorldSteps(sim, THREE, groups) {
  for (const e of EXTENSIONS) {
    if (broken.has(e.id) || typeof e.buildWorld !== 'function') continue;
    try {
      const g = new THREE.Group();
      g.name = `ext:${e.id}`;
      sim.scene.add(g);
      groups.push(g);
      if (typeof e.buildWorldSteps === 'function') yield* e.buildWorldSteps(sim, g);
      else e.buildWorld(sim, g);
    } catch (err) {
      broken.add(e.id);
      console.error(`[ext] "${e.id}" threw in buildWorld() and has been switched off for this session:`, err);
    }
    yield;
  }
}

export function extStartMode(sim, mode, opts) {
  each('startMode', (e) => e.startMode(sim, mode, opts || {}));
}

export function extStop(sim, why) {
  each('stop', (e) => e.stop(sim, why));
}

/**
 * The game has just PUT the player's aeroplane somewhere, mid-flight, rather
 * than them flying there: `where` is 'airport' (the pause menu's "Return to
 * the airfield": the start of runway 09) or 'runway' (the taxi lesson's "Skip
 * to runway": the same spot, lined up). Not a stop — the flight carries on —
 * so a feature that must make room for them (the AI traffic clears the
 * runway) hears it here, and nothing else is torn down.
 */
export function extPlaced(sim, where) {
  each('placed', (e) => e.placed(sim, where));
}

export function extUpdate(sim, dt) {
  each('update', (e) => e.update(sim, dt));
}

/** Every frame of the front page's aerial backdrop (main.js menuAerialView), after its camera is placed. */
export function extBackdrop(sim, dt) {
  each('backdrop', (e) => e.backdrop(sim, dt));
}

/** True if a feature placed the camera itself this frame. */
export function extCamera(sim, dt) {
  return each('camera', (e) => e.camera(sim, dt, sim.camera));
}

/**
 * A code typed in the hangar's "Got a code?" box, offered to the features
 * before the hangar's own codes (menus.js). The first feature whose code()
 * answers { ok: true, note } has it; null from all of them — and a feature
 * that throws counts as null, and is switched off as anywhere else — and
 * the hangar's own codes answer, the same as before.
 */
export async function extCode(sim, typed) {
  for (const e of EXTENSIONS) {
    if (broken.has(e.id) || typeof e.code !== 'function') continue;
    try {
      const r = await e.code(sim, typed);
      if (r && r.ok) return r;
    } catch (err) {
      broken.add(e.id);
      console.error(`[ext] "${e.id}" threw in code() and has been switched off for this session:`, err);
    }
  }
  return null;
}

/** Every Dev-mode action any feature offers, for the settings panel. */
/** A pill's or a sheet's action: the first feature that says it was its own wins. */
export function extHudAction(sim, action) {
  return each('hudAction', (e) => e.hudAction(sim, action) === true);
}

/** Every feature's fields for the touch sheets, merged. */
export function extTouchState(sim) {
  const out = {};
  each('touchState', (e) => {
    const s = e.touchState(sim);
    if (s && typeof s === 'object') Object.assign(out, s);
  });
  return out;
}

export function extDevActions() {
  const out = [];
  for (const e of extensions()) {
    for (const a of e.devActions || []) out.push({ ...a, ext: e.id });
  }
  return out;
}

/** For the tests and the console: who is loaded and who has been switched off. */
export function extStatus() {
  return EXTENSIONS.map((e) => ({ id: e.id, live: !broken.has(e.id) }));
}
