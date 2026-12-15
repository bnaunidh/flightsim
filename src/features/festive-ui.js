/**
 * THE HOLIDAYS, IN THE UI.
 *
 * features/festive.js dresses the world (the tree, the bulbs, the wreaths);
 * this dresses the screens while it is up: a pine, cranberry and gold skin on
 * the menus, a wreath round the mark, a string of bulbs on the board, holly by
 * the titles, the loading screens, and a little snow behind the front page.
 *
 * WHEN: the world's own switch and nothing else —
 * decorationsOn(settings.festive, the date, ?festive=1) from ./festive.js
 * (Settings → Graphics → Holiday decorations; auto is Dec 1 to Jan 6). It is
 * read again whenever it can have changed, so the picker in Settings turns
 * the skin on and off as you choose, with no reload.
 *
 * HOW: one class, `festive`, on <html>, and one stylesheet, styles/festive.css,
 * whose every rule sits under that class. Off = the class and the stylesheet
 * are both gone: the game looks exactly as it does without this file.
 * index.html sets the same class in the first instant (so the loading screen
 * is dressed too, and the menu does not change colour a beat after it shows);
 * this module, which arrives with the features after the menu, takes over
 * from it. tests/features/festive-ui.mjs holds the two to the same answer.
 *
 * THE SNOW is a 2D canvas behind the front page only: under a hundred small,
 * slow, soft flakes, 30 frames a second at most. A flake never changes
 * brightness, so nothing blinks. It is a STILL picture — no frames at all —
 * when the player has Reduce flashing or Reduced motion on, when the device
 * asks for reduced motion, and in Performance mode or the battery saver. Off
 * the front page (another screen, a flight, a pause) it is not drawn and asks
 * for no frames.
 */
import { registerExtension } from '../game/extensions.js';
import { provide } from '../core/late.js';
import { decorationsOn, festiveDebug } from './festive.js';
import * as self from './festive-ui.js';

export const CLASS = 'festive';
export const CSS_ID = 'festive-css';
export const CSS_HREF = 'styles/festive.css';

/** The snow, in numbers (CSS px and seconds). Slow, small, low contrast. */
export const SNOW = Object.freeze({
  perPx: 1 / 15000, // a flake per this much screen
  min: 36,
  max: 96,
  rMin: 0.8,
  rMax: 2.3,
  fallMin: 12, // px/s for the smallest
  fallMax: 34, // px/s for the biggest (the near ones fall faster)
  sway: 14, // px, side to side
  swayHz: 0.12, // well under one sway in eight seconds... a drift, not a wobble
  alphaMin: 0.22,
  alphaMax: 0.58,
  fps: 30,
  maxDpr: 1.5,
  colour: '255, 247, 234',
});

/** What makes the snow a still picture: classes main.js keeps on <html> for the player's two settings. */
// Reduce flashing is NOT here (the owner, 2026-12-14: "add snow and stuff"): slow small flakes are motion, not a flash,
// and Reduce flashing is on by default. Reduced motion (the game's, or the device's) keeps it still.
export const STILL_CLASSES = Object.freeze(['reduce-motion']);

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** How many flakes a screen this big gets. */
export function flakeCount(w, h) {
  const n = Math.round(Math.max(0, w) * Math.max(0, h) * SNOW.perPx);
  return Math.max(SNOW.min, Math.min(SNOW.max, n));
}

/** A field of flakes for a w x h screen: the same field for the same seed. */
export function makeFlakes(w, h, seed = 1225) {
  const R = rng(seed);
  const out = [];
  const n = flakeCount(w, h);
  for (let i = 0; i < n; i++) {
    const k = R(); // 0 far and small … 1 near and big
    out.push({
      x: R() * w,
      y: R() * h,
      r: SNOW.rMin + (SNOW.rMax - SNOW.rMin) * k,
      fall: SNOW.fallMin + (SNOW.fallMax - SNOW.fallMin) * k,
      sway: SNOW.sway * (0.4 + 0.6 * R()),
      phase: R() * Math.PI * 2,
      a: SNOW.alphaMin + (SNOW.alphaMax - SNOW.alphaMin) * (0.35 * R() + 0.65 * k),
    });
  }
  return out;
}

/** Let them fall for dt seconds. Only x and y ever change: a flake keeps its size and its brightness. */
export function stepFlakes(flakes, dt, w, h) {
  const d = Math.max(0, Math.min(0.1, dt || 0)); // a long gap (a hidden tab) is not a jump
  for (const f of flakes) {
    f.y += f.fall * d;
    f.phase += Math.PI * 2 * SNOW.swayHz * d;
    if (f.y - f.r > h) {
      f.y = -f.r - 2;
      f.x = (f.x * 1.6180339 + 97) % Math.max(1, w);
    }
  }
  return flakes;
}

/** Where a flake is drawn (its sway is a slow sine about its own column). */
export function flakeX(f) {
  return f.x + Math.sin(f.phase) * f.sway;
}

/** Is the UI skin wanted, for this setting on this date? The world's rule, word for word. */
export function uiWanted(setting, date, forced) {
  return decorationsOn(setting || 'auto', date, forced);
}

const S = {
  sim: null,
  on: false,
  forced: null, // ?festive=1, read once
  dev: false, // the dev panel's button
  today: null, // a test's date
  still: null, // a test's answer for "is motion reduced"
  canvas: null,
  ctx: null,
  flakes: null,
  w: 0,
  h: 0,
  dpr: 1,
  running: false,
  raf: 0,
  last: 0,
  frames: 0, // frames drawn while falling
  stills: 0, // still pictures drawn
  asked: 0, // requestAnimationFrame calls made
  clock: 0,
  seen: { festive: undefined, state: undefined, screen: undefined, hidden: undefined },
  listening: false,
};

function forcedByUrl() {
  if (S.forced == null) {
    try {
      S.forced = /[?&]festive=1\b/.test(location.search);
    } catch {
      S.forced = false;
    }
  }
  return S.forced;
}

function wanted(sim) {
  const setting = sim && sim.settings ? sim.settings.festive : 'auto';
  return uiWanted(setting, S.today || new Date(), forcedByUrl() || S.dev);
}

/** The dev panel's "Holiday decorations" button (features/festive.js): looked at twice a second, not on every call. */
function readDev() {
  try {
    S.dev = !!festiveDebug().forced;
  } catch {
    S.dev = false;
  }
}

/** Should the snow hold still? */
function stillNow(sim) {
  if (S.still != null) return !!S.still;
  const c = document.documentElement.classList;
  for (const k of STILL_CLASSES) if (c.contains(k)) return true;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch {
    /* no media queries: fall */
  }
  const st = sim && sim.settings;
  return !!(st && (st.performanceMode || st.batterySaver === 'on'));
}

/** The snow belongs behind the front page and nowhere else. */
function snowWanted(sim) {
  if (!S.on || !sim || sim.state !== 'menu') return false;
  const m = sim.menus;
  return !!(m && m.layer && !m.layer.hidden && m.current === 'main');
}

function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const l = document.createElement('link');
  l.id = CSS_ID;
  l.rel = 'stylesheet';
  l.href = CSS_HREF;
  document.head.appendChild(l);
}

function dropCss() {
  const l = document.getElementById(CSS_ID);
  if (l) l.remove();
}

function ensureCanvas(sim) {
  if (S.canvas && S.canvas.isConnected) return S.canvas;
  const root = (sim.menus && sim.menus.root) || document.getElementById('ui');
  if (!root) return null;
  const c = document.createElement('canvas');
  c.className = 'fest-snow';
  c.setAttribute('aria-hidden', 'true');
  // Fixed, behind everything in the UI, and deaf to the pointer — set here too, so it is right before the stylesheet lands.
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;';
  // First in the UI root: every menu and panel is drawn over it.
  root.insertBefore(c, root.firstChild);
  S.canvas = c;
  S.ctx = c.getContext('2d');
  S.flakes = null;
  return c;
}

function fit() {
  const c = S.canvas;
  if (!c) return;
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  const dpr = Math.min(SNOW.maxDpr, window.devicePixelRatio || 1);
  if (w === S.w && h === S.h && dpr === S.dpr && S.flakes) return;
  S.w = w;
  S.h = h;
  S.dpr = dpr;
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  S.flakes = makeFlakes(w, h);
}

function draw() {
  const g = S.ctx;
  if (!g || !S.flakes) return;
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  g.clearRect(0, 0, S.w, S.h);
  for (const f of S.flakes) {
    g.fillStyle = `rgba(${SNOW.colour}, ${f.a.toFixed(3)})`;
    g.beginPath();
    g.arc(flakeX(f), f.y, f.r, 0, Math.PI * 2);
    g.fill();
  }
}

function frame(now) {
  S.raf = 0;
  if (!S.running) return;
  ask();
  const gap = now - S.last;
  if (gap < 1000 / SNOW.fps - 1) return; // a 120 Hz screen still gets 30
  S.last = now;
  fit();
  stepFlakes(S.flakes, gap / 1000, S.w, S.h);
  draw();
  S.frames++;
}

function ask() {
  if (S.raf || !S.running) return;
  S.asked++;
  S.raf = window.requestAnimationFrame(frame) || -1;
}

function stopSnow(hide) {
  S.running = false;
  if (S.raf > 0 && window.cancelAnimationFrame) window.cancelAnimationFrame(S.raf);
  S.raf = 0;
  if (hide && S.canvas) S.canvas.hidden = true;
}

function removeCanvas() {
  stopSnow(false);
  if (S.canvas) S.canvas.remove();
  S.canvas = S.ctx = S.flakes = null;
  S.w = S.h = 0;
}

function snow(sim) {
  if (!snowWanted(sim)) {
    if (S.canvas && !S.canvas.hidden) stopSnow(true);
    else if (S.running) stopSnow(true);
    return;
  }
  const c = ensureCanvas(sim);
  if (!c) return;
  const still = stillNow(sim);
  const sized = S.w === (window.innerWidth || 0) && S.h === (window.innerHeight || 0) && !!S.flakes;
  const wasHidden = c.hidden;
  c.hidden = false;
  c.dataset.snow = still ? 'still' : 'falling';
  if (still) {
    const wasRunning = S.running;
    stopSnow(false);
    if (wasRunning || wasHidden || !sized || !S.stills) {
      fit();
      draw();
      S.stills++;
    }
    return;
  }
  if (!S.running) {
    fit();
    draw();
    S.running = true;
    S.last = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    ask();
  }
}

/** Put the skin up or take it down, and see to the snow. Cheap: call it whenever something may have changed. */
export function sync(sim) {
  S.sim = sim || S.sim;
  if (typeof document === 'undefined' || !S.sim) return S.on;
  const on = wanted(S.sim);
  if (on !== S.on || on !== document.documentElement.classList.contains(CLASS)) {
    S.on = on;
    document.documentElement.classList.toggle(CLASS, on);
    if (on) ensureCss();
    else {
      dropCss();
      removeCanvas();
    }
  }
  if (on) {
    ensureCss();
    snow(S.sim);
  }
  return on;
}

/** Every frame, from whichever loop is running: four compares, and a full look twice a second. */
function watch(sim, dt) {
  S.clock += dt || 0;
  const m = sim.menus;
  const festive = sim.settings ? sim.settings.festive : undefined;
  const screen = m ? m.current : undefined;
  const hidden = m && m.layer ? m.layer.hidden : undefined;
  const k = S.seen;
  const same = k.festive === festive && k.state === sim.state && k.screen === screen && k.hidden === hidden;
  if (same && S.clock < 0.5) return;
  k.festive = festive;
  k.state = sim.state;
  k.screen = screen;
  k.hidden = hidden;
  if (S.clock >= 0.5) readDev(); // ...and the motion settings, which sync() reads itself
  S.clock = 0;
  sync(sim);
}

function listen() {
  if (S.listening || typeof document === 'undefined') return;
  S.listening = true;
  // A setting changed, or a button took us to another screen, while no frame loop is calling in
  // (Settings over a paused flight; a menu screen that is only redrawn when it changes).
  // Not in a flight: there the game's own loop calls in every frame, and a pilot's keys are not our business.
  const soon = () => {
    if (S.sim && S.sim.state !== 'flying') setTimeout(() => sync(S.sim), 0);
  };
  document.addEventListener('change', soon, true);
  document.addEventListener('click', soon, true);
  document.addEventListener('keyup', soon, true); // Escape back to the front page, Enter on a button
  window.addEventListener('resize', () => {
    if (S.canvas && !S.canvas.hidden) {
      S.stills = 0;
      sync(S.sim);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync(S.sim);
  });
}

registerExtension({
  id: 'festive-ui',
  install(sim) {
    S.sim = sim;
    listen();
    readDev();
    sync(sim);
  },
  startMode(sim) {
    sync(sim);
  },
  stop(sim) {
    // The game's state is set after this hook: look again once it has been.
    setTimeout(() => sync(sim), 0);
  },
  update(sim, dt) {
    watch(sim, dt);
  },
  backdrop(sim, dt) {
    watch(sim, dt);
  },
});

/** Is the holiday skin on the UI now? */
export function festiveUiOn() {
  return !!S.on;
}

/** For the tests and the console. */
export function festiveUiDebug() {
  return {
    on: S.on,
    snow: {
      canvas: !!(S.canvas && S.canvas.isConnected),
      shown: !!(S.canvas && S.canvas.isConnected && !S.canvas.hidden),
      mode: S.canvas ? S.canvas.dataset.snow || null : null,
      running: S.running,
      pending: S.raf !== 0,
      frames: S.frames,
      stills: S.stills,
      asked: S.asked,
      flakes: S.flakes ? S.flakes.length : 0,
      list: () => (S.flakes || []).map((f) => ({ ...f })),
    },
    sync: (sim) => sync(sim || S.sim),
    /** Pretend it is another day, or null for the device's clock. */
    setToday(date) {
      S.today = date || null;
      return sync(S.sim);
    },
    /** Say whether motion is reduced (true / false), or null to ask the page. */
    setStill(v) {
      S.still = v == null ? null : !!v;
      S.stills = 0;
      return sync(S.sim);
    },
    /** One frame of snow, `ms` after the last, as the browser would have asked for it. */
    frame(ms = 40) {
      if (!S.running) return false;
      S.raf = 0;
      const before = S.frames;
      frame(S.last + ms);
      return S.frames > before;
    },
  };
}

provide('festive-ui', self);
