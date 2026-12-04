/**
 * BATTERY SAVER, and the menus' idle frames (Performance & Battery, v83.1).
 *
 * The owner: "the flightsim eats battery like crazy … its been 40 mins and
 * im at 50%" — on the class iPad, in Safari.
 *
 * FOR EVERYONE (main.js coveredFrameSkipped asks backdropSkip, once this
 * has arrived with features/index.js):
 *   - a STATIC screen — the pause card, and every menu page but the front
 *     page — is a picture that does not move. It is drawn when it changed
 *     (the camera, the drawing buffer, the screen, a setting, the world, the
 *     sun, the fog: signature()), at MENU_RENDER_HZ for STATIC_SETTLE_S after
 *     a change (fades finish), and once in STATIC_REDRAW_S otherwise as a
 *     safety net. It was drawn 30 times a second;
 *   - the front page's aerial backdrop at MENU_BACKDROP_HZ (20; was 30): it
 *     turns once in nine minutes behind the panels;
 *   - behind the menus the loop itself ticks no faster than it draws: the
 *     front page at 20, a static screen at STATIC_TICK_HZ (tickCap);
 *   - (main.js) a hidden tab runs and draws nothing and makes no sound, and
 *     (audio/mixer.js) with the sound off — the default — the AudioContext
 *     sleeps instead of rendering silence all session.
 *
 * BATTERY SAVER (Settings > Graphics: Auto / On / Off; settings.batterySaver).
 * Auto is on while the computer runs on its battery (navigator.getBattery,
 * Chrome); Safari cannot say, so on an iPad Auto does nothing and On is the
 * switch. While it is on (SAVER):
 *   - 30 frames a second, paced on the display's own frames — every other
 *     one at 60 Hz, every fourth at 120 Hz (FramePacer; main.js loop skips
 *     the frame before it reads the clock, so the next update covers both).
 *     Never a timer: a setTimeout loop drifts against the display and judders;
 *   - the picture a step smaller (x0.85: sim.saverScale in main.js pixelCap);
 *     the dynamic resolution reads 30 of 30 as full speed (sim.fpsScale);
 *   - half-size sun shadows (not under 1024), 70% of the clouds (they fade
 *     out, never pop) and their ground shadows repainted once a second;
 *   - the front page's backdrop at 12 Hz, static screens never redrawn
 *     unless they changed;
 *   - the street life and the airfield's people and vans ticked every 2nd
 *     frame (every 3rd with the aeroplane 400 m up), with the time since
 *     their last tick; AI traffic more than 5 km from the camera every 4th
 *     (features/traffic.js).
 * The flight model is untouched: it always steps in 1/120 s pieces that add
 * up to the frame (aircraft/physics.js frameSteps), at 30 fps as at 60.
 *
 * sim.saverState() is the whole picture for the checks
 * (tests/features/battery-saver.browser.js).
 */
import { registerExtension, extensions } from '../game/extensions.js';
import { MENU_RENDER_HZ } from '../ui/frame-budget.js';

export const MENU_BACKDROP_HZ = 20;
export const STATIC_SETTLE_S = 0.5;
export const STATIC_REDRAW_S = 2;
/** Behind a static screen the game itself ticks at this rate (the keys, the music's scheduler with its 0.35 s lookahead): it was 60. */
export const STATIC_TICK_HZ = 20;

export const SAVER = Object.freeze({
  fps: 30,
  paceSlackMs: 4,
  resolution: 0.85,
  shadowMapMin: 1024,
  cloudTrim: 0.7,
  backdropHz: 12,
  staticTickHz: 10,
  background: ['street-life', 'world-life'],
  backgroundEvery: 2,
  backgroundEveryHigh: 3,
  highAboveM: 400,
  farTrafficM: 5000,
  farTrafficEvery: 4,
});

/** Is Battery saver on? `setting` 'on' | 'off' | 'auto'; `battery` a BatteryManager, or null where the browser cannot say. */
export function saverActive(setting, battery) {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return !!(battery && battery.charging === false);
}

/**
 * Frame pacing by skipping animation frames: due(now, fps) is true on the
 * display frame to draw for an `fps` cap (0: every frame). A late frame
 * carries its lateness, up to half a period, into the next, so a 75 Hz
 * display averages 30 too; a long gap (a hitch) starts afresh.
 */
export class FramePacer {
  constructor() {
    this.at = -1e9;
  }

  due(now, fps, slackMs = 4) {
    if (!(fps > 0)) return true;
    const iv = 1000 / fps;
    const el = now - this.at;
    if (el < 0) {
      this.at = now; // a clock that went back (a test's own timestamps): start again
      return true;
    }
    if (el < iv - slackMs) return false;
    this.at = el > iv * 2 ? now : now - Math.min(Math.max(0, el - iv), iv / 2);
    return true;
  }
}

/** How often a background feature is ticked now: every frame, or every 2nd / 3rd in Battery saver (live frames only). */
export function backgroundEvery(sim) {
  if (!sim.batterySaving || !sim._liveFrame) return 1;
  const ac = sim.state === 'flying' && sim.mode !== 'drive' ? sim.aircraft : null;
  return ac && ac.agl > SAVER.highAboveM ? SAVER.backgroundEveryHigh : SAVER.backgroundEvery;
}

/** A feature's update(sim, dt), ticked every backgroundEvery-th call with the time since its last tick. */
export function throttled(update, phase = 0) {
  let acc = 0;
  let n = phase;
  return function (sim, dt) {
    acc += dt;
    n++;
    const every = backgroundEvery(sim);
    if (every > 1 && n % every) return undefined;
    const d = acc;
    acc = 0;
    return update.call(this, sim, d);
  };
}

const B = { battery: null, pacer: new FramePacer(), extCount: -1 };

/**
 * The frame loop's own rate (sim.pace): uncapped in a flight (30 in Battery
 * saver); behind the menus no faster than they are drawn — the front page
 * at its backdrop's rate, a static screen at STATIC_TICK_HZ — so a frame is
 * not updated three times for every one drawn. The hangar's podium (drawn
 * instead of the world) and anything else keep the display's rate.
 */
export function tickCap(sim) {
  const on = !!sim.batterySaving;
  const covered = sim.menus && sim.menus.layer && !sim.menus.layer.hidden;
  const kind = covered && sim.state !== 'flying' ? backdropKind(sim) : 'live';
  if (kind === 'static' && !(sim.state === 'menu' && sim.menus.current === 'hangar')) return on ? SAVER.staticTickHz : STATIC_TICK_HZ;
  if (kind === 'front') return on ? SAVER.backdropHz : MENU_BACKDROP_HZ;
  return on ? SAVER.fps : 0;
}

/** What is behind the menu layer: 'front' (the aerial backdrop), 'static' or 'live' (the debrief: a wreck may still be settling). */
function backdropKind(sim) {
  if (sim.state === 'paused') return 'static';
  if (sim.state !== 'menu') return 'live';
  return sim.menus && sim.menus.current === 'main' ? 'front' : 'static';
}

/*
 * What a static screen's picture depends on, as one string — the drawing
 * buffer, the screen, the revision every setting / resize / world build
 * bumps, the scene's top level, the sun, the fog (to 2%) — and the camera,
 * compared with where it was at the last draw: past 10 cm or a milliradian
 * (a pixel or so, behind the menu's blur) it is a change. The chase view
 * still settling, or a look round, draws; the engine's sway of the lens,
 * which goes on behind the pause card, does not.
 */
function signature(sim) {
  const c = sim.renderer.domElement;
  const sun = sim.sky && sim.sky.sun ? sim.sky.sun.position : null;
  const fog = sim.scene.fog;
  const r = (v) => Math.round(v);
  return [
    c.width, c.height, sim.state, sim.menus && sim.menus.current, sim._renderRev || 0, sim.scene.children.length,
    sun ? `${r(sun.x)},${r(sun.y)},${r(sun.z)}` : '', fog ? `${fog.color.getHex()},${Math.round(Math.log(fog.density || 1e-9) * 50)}` : '',
    sim.qualityBuilt, sim.rig && sim.rig.mode,
  ].join('|');
}

const _cam = new Float64Array(9);
function cameraMoved(sim, keep) {
  const e = sim.camera.matrixWorld.elements;
  const now = [e[12], e[13], e[14], e[8], e[9], e[10], e[4], e[5], e[6]];
  const moved = Math.hypot(now[0] - _cam[0], now[1] - _cam[1], now[2] - _cam[2]) > 0.1
    || Math.hypot(now[3] - _cam[3], now[4] - _cam[4], now[5] - _cam[5]) > 0.001
    || Math.hypot(now[6] - _cam[6], now[7] - _cam[7], now[8] - _cam[8]) > 0.001;
  if (moved || keep) _cam.set(now);
  return moved;
}

/** On a static screen, is this frame drawn? On a change, while it settles, and once in STATIC_REDRAW_S (never in Battery saver). */
function staticDue(sim, dt) {
  const sig = signature(sim);
  const fresh = sig !== sim._staticSig;
  if (cameraMoved(sim, fresh) || fresh) {
    sim._staticSig = sig;
    sim._staticT = 0;
    sim._staticSettle = STATIC_SETTLE_S;
    sim._coverAcc = 0;
    return true;
  }
  sim._staticT = (sim._staticT || 0) + dt;
  if (sim._staticSettle > 0) {
    sim._staticSettle -= dt;
    sim._coverAcc = (sim._coverAcc || 0) + dt;
    if (sim._coverAcc < 1 / MENU_RENDER_HZ) return false;
    sim._coverAcc = 0;
    return true;
  }
  if (!sim.batterySaving && sim._staticT >= STATIC_REDRAW_S) {
    sim._staticT = 0;
    return true;
  }
  return false;
}

/** main.js coveredFrameSkipped, behind a menu: is this frame's draw skipped? */
export function backdropSkip(sim, dt) {
  const kind = backdropKind(sim);
  if (kind === 'static') return !staticDue(sim, dt);
  sim._staticSig = null;
  const period = kind === 'front' ? 1 / (sim.batterySaving ? SAVER.backdropHz : MENU_BACKDROP_HZ) : 1 / MENU_RENDER_HZ;
  sim._coverAcc = (sim._coverAcc || 0) + dt;
  if (sim._coverAcc < period - 0.004) return true; // a tick a hair early (the loop runs at this rate) still draws
  sim._coverAcc = 0;
  return false;
}

/** The world's share: half-size sun shadows and fewer clouds while on, the tier's own when off. A new world is told again (buildWorld). */
function applyWorld(sim) {
  const on = !!sim.batterySaving;
  const q = sim.qualityBuilt || sim.settings.quality;
  const full = q === 'ultra' ? 4096 : q === 'high' ? 2048 : 1024;
  if (sim.sky && sim.sky.shadowsEnabled && sim.sky.setShadowsEnabled) sim.sky.setShadowsEnabled(true, on ? Math.max(SAVER.shadowMapMin, full / 2) : full);
  if (sim.clouds) sim.clouds.saver = on ? SAVER.cloudTrim : 0;
}

/** Apply Battery saver as the setting and the battery say now; `say` puts a notice up when it changed. */
export function sync(sim, say = false) {
  const on = saverActive(sim.settings.batterySaver || 'auto', B.battery);
  if (on === !!sim.batterySaving) return on;
  sim.batterySaving = on;
  sim.saverScale = on ? SAVER.resolution : 1;
  sim.fpsScale = on ? 60 / SAVER.fps : 1;
  if (sim.renderer && sim.pixelCap) sim.renderer.setPixelRatio(sim.pixelCap(sim.qualityBuilt || sim.settings.quality) * (sim.dynRes ? sim.dynRes.scale : 1));
  applyWorld(sim);
  sim._renderRev = (sim._renderRev || 0) + 1;
  if (say && sim.hud && sim.hud.notify) {
    const why = (sim.settings.batterySaver || 'auto') === 'auto' ? (on ? ' — running on battery' : ' — plugged in') : '';
    sim.hud.notify(`Battery saver ${on ? 'on' : 'off'}${why}`, 'info', 3);
  }
  return on;
}

/** The background features (SAVER.background) ticked through throttled(); features that arrive later (features/later.js) too. */
function wrapBackground() {
  const list = extensions();
  if (list.length === B.extCount) return;
  B.extCount = list.length;
  list.forEach((e, i) => {
    if (!SAVER.background.includes(e.id) || e.__saverWrapped || typeof e.update !== 'function') return;
    e.update = throttled(e.update, i);
    e.__saverWrapped = true;
  });
}

function watchBattery(sim) {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.getBattery !== 'function') return;
    navigator.getBattery().then((b) => {
      B.battery = b;
      if (b && b.addEventListener) b.addEventListener('chargingchange', () => sync(sim, true));
      sync(sim, true);
    }).catch(() => {});
  } catch (e) {
    /* no battery to ask: Auto stays off */
  }
}

/** Everything the checks read. */
export function state(sim) {
  const fs = sim.frameStats || null;
  const cap = sim.batterySaving ? SAVER.fps : 60;
  return {
    setting: sim.settings.batterySaver || 'auto',
    active: !!sim.batterySaving,
    battery: B.battery ? { charging: !!B.battery.charging, level: B.battery.level } : null,
    canAsk: typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function',
    saverScale: sim.saverScale || 1,
    clouds: sim.clouds ? sim.clouds.saver || 0 : null,
    shadowMap: sim.sky && sim.sky.sun && sim.sky.sun.shadow ? sim.sky.sun.shadow.mapSize.x : null,
    frame: fs ? { fps: fs.fps, drawn: fs.drawn, busyMs: Math.round(fs.busyMs * 100) / 100, idleMs: Math.round(Math.max(0, 1000 / cap - fs.busyMs) * 100) / 100, budgetMs: Math.round((1000 / cap) * 100) / 100 } : null,
  };
}

registerExtension({
  id: 'battery-saver',
  install(sim) {
    sim.pace = (now) => B.pacer.due(typeof now === 'number' ? now : performance.now(), tickCap(sim), SAVER.paceSlackMs);
    sim.backdropSkip = (dt) => backdropSkip(sim, dt);
    sim.syncBatterySaver = (say) => sync(sim, say);
    sim.requestRender = () => {
      sim._renderRev = (sim._renderRev || 0) + 1;
    };
    sim.saverState = () => state(sim);
    wrapBackground();
    sync(sim, false);
    watchBattery(sim);
  },
  buildWorld(sim) {
    if (sim.batterySaving) applyWorld(sim);
    sim._renderRev = (sim._renderRev || 0) + 1;
  },
  update() {
    wrapBackground();
  },
});
