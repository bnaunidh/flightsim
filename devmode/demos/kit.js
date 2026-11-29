/**
 * DEMOS — the shared kit: storage, the screens, the in-flight card, launching
 * a demo flight (a hidden mission on the runner, or a World Map route) and the
 * debrief. Loaded only behind the owner's flag (src/features/demos-door.js).
 *
 * Nothing here restyles the game: the menu screens are the game's own
 * .screen-list / .mission-card / .rank-card / .board pieces, the in-flight card
 * is the v81.4 HUD card look (features/pilot-systems.js .ps-card), copied under
 * a dm- prefix so it does not depend on that card having been built.
 */
import * as THREE from '../../src/vendor/three.module.js';
import { MISSIONS } from '../../src/game/missions.js';
import { STATUS } from '../../src/game/runner.js';
import { RUNWAY } from '../../src/world/airport.js';
import { getAircraft, performanceFor } from '../../src/aircraft/types.js';
import { extLayer } from '../../src/game/extensions.js';
import { icon } from '../../src/ui/icons.js';
import { hourPick } from '../../src/ui/menus.js';
import * as Prog from '../../src/game/progression.js';
import { saveSettings } from '../../src/core/storage.js';

export { THREE, RUNWAY, STATUS, icon, getAircraft, performanceFor, Prog };

export const DEG = Math.PI / 180;
export const KT = 1.94384;

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/* ---- storage: one key per demo, all under ifs-demo- ---------------- */
export function load(key, blank) {
  try {
    const v = JSON.parse(localStorage.getItem(`ifs-demo-${key}`) || 'null');
    return v && typeof v === 'object' ? { ...blank(), ...v } : blank();
  } catch (e) {
    return blank();
  }
}
export function store(key, v) {
  try { localStorage.setItem(`ifs-demo-${key}`, JSON.stringify(v)); } catch (e) { /* private window: the demo forgets */ }
}

/* ---- dates and a seeded pick ---------------------------------------- */
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function hash32(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hhmm = (hour) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.round((hour % 1) * 60) % 60).padStart(2, '0')}`;
export { hourPick };

/* ---- the screens ---------------------------------------------------- */
export const UI = { sim: null, menus: null, screens: {} };

/** A menu screen in the game's own list style: Back, a title, a body. */
export function screen(id, title, bodyHtml, back = 'demos') {
  const menus = UI.menus;
  const s = h(`
    <section class="screen screen-list dm-screen" data-screen="${id}" hidden>
      <header class="screen-head">
        <button class="ghost" data-back>← Back</button>
        <h2>${esc(title)}</h2>
        <span class="dm-head-tag">DEMO</span>
      </header>
      <div class="dm-body">${bodyHtml}</div>
    </section>`);
  s.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) menus.show(typeof back === 'function' ? back() : back);
  });
  menus.layer.appendChild(s);
  menus.screens[id] = s;
  UI.screens[id] = s;
  return s;
}

/** A mission-card article (the Missions board's card). */
export function card({ icon: ic = '◎', title, diff = '', sub = '', body = '', learn = '', foot = '', attrs = '' }) {
  return `<article class="mission-card" ${attrs}>
    <div class="mission-top">
      <span class="mission-icon">${ic}</span>
      <div>
        <h3>${title}</h3>
        ${diff ? `<span class="mission-diff diff-${diff.toLowerCase().replace(/[^a-z]+/g, '-')}">${esc(diff)}</span>` : ''}
        ${sub ? `<span class="mission-sub">${sub}</span>` : ''}
      </div>
    </div>
    ${body ? `<p>${body}</p>` : ''}
    ${learn ? `<p class="mission-learn">${learn}</p>` : ''}
    ${foot ? `<div class="mission-foot">${foot}</div>` : ''}
  </article>`;
}

/* ---- the in-flight card (the v81.4 HUD card, .ps-card's look) -------- */
const CSS = `
.dm-screen .screen-head .ghost { min-height: 44px; }
.dm-head-tag { font: 700 11px/1 var(--font); letter-spacing: .12em; color: var(--text-dim); padding: 6px 8px; border: 1px solid var(--panel-line); border-radius: 8px; }
.dm-body .mission-grid { margin-top: 6px; }
.dm-body .rank-card { margin-bottom: 6px; }
.dm-body .dm-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0; }
.dm-body .dm-row > button, .dm-body .mission-foot button { min-height: 44px; }
.dm-body .dm-badges { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 6px; }
.dm-body .dm-badge { padding: 8px 10px; border-radius: 10px; border: 1px solid var(--panel-line); background: rgba(255,255,255,.04); font-size: 13px; }
.dm-body .dm-badge b { display: block; }
.dm-body .dm-badge small { color: var(--text-dim); }
.dm-body .dm-badge.is-off { opacity: .5; }
.dm-body .dm-badge.is-on { border-color: rgba(125,255,180,.5); background: rgba(125,255,180,.10); }
.dm-body .board-row.dm-log { grid-template-columns: 84px minmax(0,1fr) auto auto; }
.dm-body .dm-totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; margin: 6px 0 4px; }
.dm-body .dm-totals > div { padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,.04); font-size: 12px; color: var(--text-dim); }
.dm-body .dm-totals b { display: block; font-size: 20px; color: var(--text); }
.dm-card { position: absolute; left: max(12px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); width: 300px; max-width: calc(100vw - 24px);
  padding: 8px 10px 9px; border-radius: 14px; background: rgba(12,20,34,.8); border: 1px solid var(--panel-line, rgba(140,180,230,.18));
  color: var(--text, #eaf1fb); font: 600 12px/1.25 var(--font, system-ui, sans-serif); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  user-select: none; pointer-events: auto; }
.dm-card.is-right { left: auto; right: max(12px, env(safe-area-inset-right)); bottom: auto; top: max(12px, env(safe-area-inset-top)); width: 250px; }
.dm-card .dm-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; }
.dm-card .dm-head span { color: var(--text-dim, #9fb2cc); font-size: 10.5px; letter-spacing: .08em; display: inline-flex; align-items: center; gap: 5px; }
.dm-card .dm-head b { font-size: 10px; letter-spacing: .06em; padding: 1px 6px; border-radius: 6px; background: rgba(255,255,255,.08); color: #c9d4e2; }
.dm-card .dm-label { min-height: 2.6em; margin: 0 0 6px; font-size: 13px; }
.dm-card .dm-label small { display: block; color: var(--text-dim, #9fb2cc); font-size: 11px; font-weight: 600; }
.dm-card .dm-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
.dm-card .dm-grid + .dm-grid { margin-top: 5px; }
.dm-card .dm-btn { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 1px; padding: 6px 8px; border-radius: 9px; min-height: 44px;
  border: 1px solid rgba(140,180,230,.3); background: rgba(255,255,255,.05); color: inherit; cursor: pointer; text-align: left;
  font: 700 10.5px/1.15 var(--font, system-ui, sans-serif); letter-spacing: .03em; touch-action: manipulation; transition: none; }
.dm-card .dm-btn small { font-size: 9.5px; font-weight: 600; opacity: .72; letter-spacing: 0; }
.dm-card .dm-btn.is-on { background: rgba(88,198,255,.2); border-color: rgba(124,199,255,.75); }
.dm-card .dm-btn.is-wide { grid-column: span 2; }
.dm-card .dm-btn[disabled] { opacity: .45; cursor: default; }
.dm-card .dm-note { margin-top: 6px; font-size: 10px; color: var(--text-dim, #9fb2cc); }
.dm-card .dm-stat { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; font-size: 12px; margin-bottom: 6px; }
.dm-card .dm-stat b { text-align: right; }
html.dm-spectating .touch-layer, html.dm-spectating .minimap { display: none !important; }
@media (max-width: 440px) { .dm-card { width: auto; right: max(12px, env(safe-area-inset-right)); } .dm-card.is-right { left: auto; width: 200px; } }
`;
let cssDone = false;
export function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const st = document.createElement('style');
  st.dataset.demos = '';
  st.textContent = CSS;
  document.head.appendChild(st);
}

/** A card over the flight, on the features' layer. Returns the element. */
export function flightCard(html, cls = '') {
  ensureCss();
  const el = h(`<div class="dm-card ${cls}" data-dm-flight>${html}</div>`);
  // The flight does not see a tap on the card (the touch layer and the look drag).
  for (const t of ['pointerdown', 'touchstart']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  extLayer().appendChild(el);
  return el;
}

/** Write text only when it changed: the card never repaints for nothing (steady, no blinking). */
export function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}
export function setHtml(el, html) {
  if (el && el._dmHtml !== html) {
    el._dmHtml = html;
    el.innerHTML = html;
  }
}

/* ---- demo missions -------------------------------------------------- */

/** Put a demo's mission where findMission() sees it (hidden: game 'demo', never on a board). Replaces one with the same id. */
export function registerDef(def) {
  def.game = 'demo';
  def.hidden = true;
  const i = MISSIONS.findIndex((m) => m.id === def.id);
  if (i >= 0) MISSIONS.splice(i, 1, def);
  else MISSIONS.push(def);
  return def;
}

/** Start a demo mission from wherever the game is (menu, debrief, a flight). */
export async function flyMission(sim, def) {
  registerDef(def);
  if (sim.state !== 'menu') sim.quitToMenu('demos');
  await sim.startMode('mission', { id: def.id });
}

/** On the extended centreline of runway 09 (whichever map is loaded): `dist` m out, `alt` m up, flying. */
export function approachSpawn(typeId, dist = 7000, alt = 380) {
  return {
    get pos() {
      const r = (RUNWAY.headingDeg ?? 90) * DEG;
      const t = RUNWAY.thresholdWest;
      return new THREE.Vector3(t.x - Math.sin(r) * dist, RUNWAY.elev + alt, t.z + Math.cos(r) * dist);
    },
    get headingDeg() {
      return RUNWAY.headingDeg ?? 90;
    },
    speed: Math.max(62, performanceFor(typeId).stallClean * 1.3) / KT,
    altAGL: alt,
    fuel: 0.5,
  };
}

/** A wind `angle` degrees off runway 09's heading (a crosswind is ~60-90). */
export function windOffRunway(angle) {
  return (((RUNWAY.headingDeg ?? 90) + angle) % 360 + 360) % 360;
}

/* ---- World Map routes (career, and the daily's A → B days) ----------- */

export function worldAirports(sim) {
  try {
    return (sim.worldPreview && sim.worldPreview.airports()) || [];
  } catch (e) {
    return [];
  }
}
export function airportOf(sim, id) {
  return worldAirports(sim).find((a) => a.id === id) || null;
}
export const legKm = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) / 1000;
export function headingTo(a, b) {
  return ((Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG) % 360 + 360) % 360;
}

/** Minutes a leg is scheduled for: the cruise, plus twelve for the taxi, the climb and the approach. */
export function blockMinutes(km, typeId) {
  const cruiseKt = Math.min(460, Math.max(110, performanceFor(typeId).vne * 0.78));
  return Math.round(12 + (km / 1.852 / cruiseKt) * 60);
}

/** The runner's steps for a leg from `from` to `to` (World Map airports). */
export function routeDef(sim, spec) {
  const A = airportOf(sim, spec.from);
  const B = airportOf(sim, spec.to);
  if (!A || !B) return null;
  const km = legKm(A, B);
  const at = new THREE.Vector3(B.x, (B.elev || 0) + 450, B.z);
  const flat = (ac) => Math.hypot(ac.pos.x - B.x, ac.pos.z - B.z);
  return {
    id: spec.id,
    name: spec.name,
    game: 'demo',
    hidden: true,
    demoKind: spec.kind,
    demoSpec: spec,
    failOnCrash: true,
    parTime: blockMinutes(km, spec.aircraft) * 60,
    steps: [
      {
        id: 'depart',
        text: `${spec.flight ? `${spec.flight}: ` : ''}take off from ${A.name}`,
        hint: 'Taxi to the runway and take off. Tap the map to see the route.',
        check: (ctx) => !ctx.ac.onGround && ctx.ac.agl > 40,
      },
      {
        id: 'cruise',
        text: `Fly to ${B.code} ${B.name} — ${km.toFixed(0)} km, heading ${String(Math.round(headingTo(A, B))).padStart(3, '0')}°`,
        hint: 'Climb, then follow the arrow. The time warp on the live map makes a long leg shorter.',
        targetLabel: B.code,
        target: () => at,
        check: (ctx) => flat(ctx.ac) < 9000,
      },
      {
        id: 'land',
        text: `Land at ${B.name} and stop`,
        hint: 'Line up with the runway, gear down, and bring her to a stop.',
        targetLabel: B.code,
        target: () => at,
        check: (ctx) => {
          const t = ctx.data.lastTouchdown;
          return !!t && !t.crashed && ctx.ac.onGround && ctx.ac.groundSpeed < 3 && flat(ctx.ac) < B.length / 2 + 900;
        },
      },
    ],
  };
}

/**
 * Fly a World Map leg: build the map round `from`, start at a gate there in
 * the demo's aircraft and weather, then the leg's steps on the runner (armed
 * by the demos' startMode hook from opts.demoRoute, so Restart re-arms it).
 * The Free Flight screen's aircraft and sky are put back afterwards: a demo
 * leg is not the owner's own setup.
 */
export async function flyRoute(sim, spec) {
  const wp = sim.worldPreview;
  if (!wp || !airportOf(sim, spec.from) || !airportOf(sim, spec.to)) {
    sim.hud && sim.hud.notify('The World Map is not ready yet — try again in a moment', 'warn', 4);
    return false;
  }
  if (sim.state !== 'menu') sim.quitToMenu('demos');
  const keep = { aircraft: sim.settings.aircraft, weather: sim.settings.weather && { ...sim.settings.weather }, freeSetup: sim.settings.freeSetup && { ...sim.settings.freeSetup } };
  const built = wp.whenBuilt();
  wp.choose(spec.from);
  const ok = await Promise.race([built.then(() => true), new Promise((r) => setTimeout(() => r(false), 90000))]);
  if (!ok) {
    sim.hud && sim.hud.notify('The World Map did not load. Please try again.', 'warn', 4);
    return false;
  }
  const sky = hourPick(spec.hour ?? 12);
  try {
    await sim.startMode('free', {
      aircraft: spec.aircraft, time: sky.time, hour: spec.hour ?? 12, condition: spec.condition || 'clear',
      windSpeedKts: spec.windSpeedKts ?? 6, windDirDeg: spec.windDirDeg ?? 250, fuel: 1, startAt: 'gate', taxi: false,
      demoRoute: spec,
    });
  } finally {
    sim.settings.aircraft = keep.aircraft;
    if (keep.weather) sim.settings.weather = keep.weather;
    sim.settings.freeSetup = keep.freeSetup;
    saveSettings(sim.settings);
  }
  return true;
}

/** Arm a leg's steps on a flight that has just started (the startMode hook). */
export function armRoute(sim, spec) {
  const def = routeDef(sim, spec);
  if (!def) return null;
  sim.runner.start(def);
  try { sim.worldPreview.setDestination(spec.to); } catch (e) { /* the guidance is a nicety */ }
  return def;
}

/* ---- the debrief ------------------------------------------------------ */

/** The game's own debrief card, with a demo's words and buttons. */
export function debrief(sim, { title, kind = 'good', body, actions }) {
  sim.clearCheckpoint && sim.clearCheckpoint();
  sim.state = 'debrief';
  sim.hud.setVisible(false);
  sim.menus.showDebrief({ title, kind, body, actions });
}

/** Pay real credits (the daily challenge's few). */
export function payCredits(sim, n) {
  const p = sim.prog || sim.menus.prog;
  if (!p || !(n > 0)) return 0;
  p.credits += n;
  p.earned += n;
  Prog.save(p);
  sim.menus.syncProgression && sim.menus.syncProgression(p);
  sim.menus.syncBar && sim.menus.syncBar();
  return n;
}

/** The plane's display name. */
export const typeName = (id) => {
  try {
    return getAircraft(id).name;
  } catch (e) {
    return id;
  }
};
