/**
 * THE SKYLARK, a hero cockpit (the owner: "can we PLEASE make cockpits even
 * better"; the most-flown aeroplane in the game). Over the room light.js
 * builds and cockpit-deep dresses, this finishes the panel the way a real
 * trainer's is:
 *
 *   paint    the panel's own canvas, worked over once: sub-panels with their
 *            seams and screws, the shadow each instrument and the glareshield
 *            throw on the paint (soft, from the windscreen above), worn edges
 *            where knees and hands rub, a switch plate, the key's plate, the
 *            flap slot, a breaker panel, placards
 *   parts    real solid switchgear standing out of it, in ONE mesh: a split
 *            red MASTER and eight rocker switches in their bezels, the
 *            ignition key in its lock, the parking-brake T-handle, the flap
 *            lever in its slot, the autopilot's button rim, a row of circuit
 *            breakers
 *   working  every one of them CLICKABLE (clickable.js): the lights, the
 *            master and avionics (the radios go dark; the engine runs on its
 *            magnetos, as a real one does), fuel pump, pitot heat, the key
 *            (start; off needs a second turn in the air), the parking brake,
 *            the flaps a step up or down, the autopilot. Each shows what the
 *            aeroplane is doing however it was set: a key, a touch sheet, here.
 *
 * Nothing a frame unless a switch moves (its few vertices, rewritten) or the
 * pointer is over one (its colours). Low: no bezels round the rockers, no
 * breakers, fewer sides.
 */
import * as THREE from '../../vendor/three.module.js';
import { label, roundRect } from '../../aircraft/cockpit/paint.js';
import { LAMP_KINDS, LAMP_WORDS, defaultLights } from '../../aircraft/systems.js';
import { rim } from '../cockpit-deep/parts.js';

const DIM = '#a9aeb5';
const INK = '#e9ebee';

/** Where everything goes, in panel metres (u right, v up) from light.js's own layout. */
export function skylarkPlan(L) {
  const P = L.panel;
  const W = P.width;
  const H = P.height;
  const bot = -H / 2;
  // light.js: the radio stack runs from 7.5 cm left of the centreline to 13.5 cm right of it.
  const stack = { u0: -0.075, u1: 0.135 };
  // The switch plate runs from the panel's left edge to just short of the radio stack (a narrower cabin, a tighter row).
  const left = -W / 2 + 0.012;
  const plate = { u0: left, u1: -0.052, v0: bot + 0.006, v1: bot + 0.072 };
  const rv = bot + 0.034;
  const kinds = [
    ['pump', 'FUEL', 'PUMP'],
    ['beacon', 'BCN', ''],
    ['landing', 'LAND', ''],
    ['taxi', 'TAXI', ''],
    ['nav', 'NAV', ''],
    ['strobe', 'STROBE', ''],
    ['pitot', 'PITOT', 'HEAT'],
    ['avionics', 'AVN', 'BUS'],
  ];
  const mu = left + 0.0245;
  // The pilot's control-wheel shaft comes out of the panel at the six-pack's centre (light.js), right in front
  // of this row: no rocker behind it. As many as fit go left of it (3 cm apart), the rest right of it.
  const shaft = L.up;
  const lo = mu + 0.044;
  const nLeft = Math.max(0, Math.min(kinds.length, Math.floor((shaft - 0.032 - lo) / 0.03) + 1));
  const r0 = shaft + 0.034;
  const r1 = -0.072;
  const nRight = kinds.length - nLeft;
  const rockers = kinds.map(([id, a, b], i) => ({
    id, a, b, v: rv,
    u: i < nLeft ? lo + i * 0.03 : r0 + (nRight > 1 ? ((r1 - r0) * (i - nLeft)) / (nRight - 1) : 0),
  }));
  return {
    W, H, bot, stack, plate, rockers,
    master: { u: mu, v: rv },
    key: { u: left + 0.036, v: bot + 0.118 },
    brake: { u: -0.118, v: bot + 0.098 },
    flap: { u: stack.u1 + 0.07, v: bot + 0.073 },
    cb: { u0: 0.2, u1: Math.min(W / 2 - 0.035, 0.37), v: bot + 0.03 },
  };
}

/* ------------------------------------------------------------------ *
 * The state each switch shows
 * ------------------------------------------------------------------ */

/** What a lamp is doing now: its switch, or the automatic logic (model.js) when the switch is AUTO. */
export function lampLit(ac, kind) {
  const s = (ac && ac.lights && ac.lights[kind]) || 'auto';
  if (s === 'on') return true;
  if (s === 'off' || !ac || ac.crashed) return false;
  const running = !!ac.engineOn || (ac.rpm || 0) > 0.05;
  const slowGround = !!ac.onGround && (ac.groundSpeed || 0) < 15;
  const low = running && (ac.gearDown !== false || (ac.agl || 0) < 400);
  if (kind === 'nav' || kind === 'beacon') return running;
  if (kind === 'strobe') return running && (!ac.onGround || (ac.groundSpeed || 0) > 15);
  if (kind === 'landing') return low && !slowGround;
  if (kind === 'taxi') return low && slowGround;
  return false;
}

/** The switches with no system of their own in the game (master, avionics, fuel pump, pitot heat) live on the aeroplane. */
export function heroSwitches(ac) {
  if (!ac) return { master: true, avionics: true, pump: false, pitot: false };
  if (!ac.heroSwitches) ac.heroSwitches = { master: true, avionics: true, pump: false, pitot: false };
  return ac.heroSwitches;
}

/** Are the radios alive? (master and avionics both on) */
export const radiosAlive = (ac) => {
  const s = heroSwitches(ac);
  return !!(s.master && s.avionics);
};

const say = (sim, text, kind = 'info', s = 1.8) => {
  try {
    if (sim && sim.hud) sim.hud.notify(text, kind, s);
  } catch (e) {
    void e;
  }
  return text;
};

/** The actions, by switch id. Each returns what it said. Exported for the checks. */
export const ACTS = {
  master(sim) {
    const s = heroSwitches(sim.aircraft);
    s.master = !s.master;
    if (!s.master && sim.autopilot && sim.autopilot.engaged && sim.toggleAutopilot) sim.toggleAutopilot(false);
    return say(sim, s.master ? 'Master switch ON' : 'Master switch OFF: radios and autopilot dead (the engine runs on its magnetos)', s.master ? 'info' : 'warn', 2.6);
  },
  avionics(sim) {
    const s = heroSwitches(sim.aircraft);
    s.avionics = !s.avionics;
    if (!s.avionics && sim.autopilot && sim.autopilot.engaged && sim.toggleAutopilot) sim.toggleAutopilot(false);
    return say(sim, `Avionics ${s.avionics ? 'ON' : 'OFF'}`);
  },
  pump(sim) {
    const s = heroSwitches(sim.aircraft);
    s.pump = !s.pump;
    return say(sim, `Fuel pump ${s.pump ? 'ON' : 'OFF'}`);
  },
  pitot(sim) {
    const s = heroSwitches(sim.aircraft);
    s.pitot = !s.pitot;
    return say(sim, `Pitot heat ${s.pitot ? 'ON' : 'OFF'}`);
  },
  key(sim) {
    const ac = sim.aircraft;
    if (!ac) return null;
    if (!ac.engineOn) {
      if (sim.hudAction) sim.hudAction('starter');
      return say(sim, 'Key to START', 'info', 1.4);
    }
    // In the air an engine is not turned off by a slip of the finger: a second turn within 3 s.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!ac.onGround && !(ACTS._armed > now)) {
      ACTS._armed = now + 3000;
      return say(sim, 'Turn the key OFF in flight? Click it again within 3 s', 'warn', 3);
    }
    ACTS._armed = 0;
    if (sim.pressStarter) sim.pressStarter(true);
    return say(sim, 'Key OFF: engine stopped', 'info', 2);
  },
  brake(sim) {
    if (sim.hudAction) sim.hudAction('parkingBrake');
    return 'parking brake';
  },
  flaps(sim, zone) {
    const ac = sim.aircraft;
    if (!ac || !ac.setFlaps) return null;
    const now = ac.flapStep();
    const next = Math.max(0, Math.min(3, now + (zone === 'up' ? -1 : 1)));
    if (next === now) return say(sim, next ? 'Flaps already FULL' : 'Flaps already UP', 'info', 1.4);
    const set = ac.setFlaps(next);
    try {
      if (sim.audio && sim.audio.available) sim.audio.ambience.playFlaps();
    } catch (e) {
      void e;
    }
    return say(sim, set ? `Flaps ${set * 10}°` : 'Flaps up');
  },
  autopilot(sim) {
    if (!radiosAlive(sim.aircraft)) return say(sim, 'No power to the autopilot: the master and avionics switches are off', 'warn', 2.6);
    if (sim.hudAction) sim.hudAction('autopilot');
    return 'autopilot';
  },
};
for (const k of LAMP_KINDS) {
  ACTS[k] = (sim) => {
    const ac = sim.aircraft;
    if (!ac) return null;
    if (!ac.lights) ac.lights = defaultLights();
    const on = lampLit(ac, k);
    ac.lights[k] = on ? 'off' : 'on';
    return say(sim, `${LAMP_WORDS[k]}: ${on ? 'OFF' : 'ON'}`, 'info', 1.6);
  };
}

/** Each switch's position 0..1 (or the key's 0..4), from the aeroplane. */
export function stateOf(id, sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  if (LAMP_KINDS.includes(id)) return lampLit(ac, id) ? 1 : 0;
  const s = heroSwitches(ac);
  if (id in s) return s[id] ? 1 : 0;
  if (id === 'key') return ac.engineOn ? 3 : ac.starting > 0 ? 4 : 0;
  if (id === 'brake') return ac.parkingBrake ? 1 : 0;
  if (id === 'flaps') return (ac.flapStep ? ac.flapStep() : Math.round((ac.flaps || 0) * 3)) / 3;
  return 0;
}

/* ------------------------------------------------------------------ *
 * Paint: the panel's canvas, once
 * ------------------------------------------------------------------ */

function screw(g, x, y, r) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#c9cdd2');
  gr.addColorStop(0.6, '#7b8188');
  gr.addColorStop(1, '#2b2f34');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(20,22,25,0.85)';
  g.lineWidth = Math.max(1, r * 0.28);
  g.beginPath();
  g.moveTo(x - r * 0.6, y);
  g.lineTo(x + r * 0.6, y);
  g.moveTo(x, y - r * 0.6);
  g.lineTo(x, y + r * 0.6);
  g.stroke();
}

/** A soft shadow ring round a circle (light from above: it falls a little low). */
function ringShadow(g, x, y, r0, r1, a = 0.5, drop = 0) {
  const gr = g.createRadialGradient(x, y + drop, r0, x, y + drop, r1);
  gr.addColorStop(0, `rgba(0,0,0,${a})`);
  gr.addColorStop(0.45, `rgba(0,0,0,${a * 0.35})`);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y + drop, r1, 0, Math.PI * 2);
  g.arc(x, y, r0, 0, Math.PI * 2, true);
  g.fill('evenodd');
}

/** A soft shadow round a rectangle. */
function boxShadow(g, x, y, w, h, s, a = 0.45) {
  g.save();
  g.shadowColor = `rgba(0,0,0,${a})`;
  g.shadowBlur = s;
  g.shadowOffsetY = s * 0.35;
  g.fillStyle = 'rgba(0,0,0,0.01)';
  roundRect(g, x, y, w, h, s * 0.3);
  g.fill();
  g.restore();
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function paintSkylark(panel, L, plan, { low = false } = {}) {
  const g = panel.ctx;
  if (!g || !panel.canvas) return false;
  const P = panel;
  const X = (u) => P.px(u);
  const Y = (v) => P.py(v);
  const S = (m) => P.pr(m);
  const W = panel.canvas.width;
  const H = panel.canvas.height;
  const rand = rnd(1720172);

  // 1. The light on the panel: the glareshield's shadow deeper and softer under the lip, the ends darker where the walls close in.
  {
    const top = g.createLinearGradient(0, 0, 0, H * 0.32);
    top.addColorStop(0, 'rgba(0,0,0,0.42)');
    top.addColorStop(0.35, 'rgba(0,0,0,0.16)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, H * 0.32);
    for (const side of [0, 1]) {
      const e = g.createLinearGradient(side ? W : 0, 0, side ? W * 0.86 : W * 0.14, 0);
      e.addColorStop(0, 'rgba(0,0,0,0.34)');
      e.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = e;
      g.fillRect(side ? W * 0.86 : 0, 0, W * 0.14, H);
    }
    const foot = g.createLinearGradient(0, H, 0, H * 0.8);
    foot.addColorStop(0, 'rgba(0,0,0,0.3)');
    foot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = foot;
    g.fillRect(0, H * 0.8, W, H * 0.2);
  }

  // 2. Sub-panels: the avionics stack is a separate plate, with a seam and screws each side.
  const seam = (u) => {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(X(u) - S(0.0012), 0, S(0.0024), H);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(X(u) + S(0.0012), 0, S(0.0008), H);
  };
  const seams = [plan.stack.u0 - 0.012, plan.stack.u1 + 0.012];
  for (const u of seams) seam(u);
  for (const u of seams) for (const f of [0.1, 0.36, 0.62, 0.86]) screw(g, X(u + (u < 0 ? 0.007 : -0.007)), H * f, S(0.0032));
  // Screws round the panel's edge.
  for (const [u, f] of [[-0.36, 0.06], [-0.12, 0.05], [0.25, 0.05], [0.36, 0.08], [-0.37, 0.94], [0.37, 0.94]]) screw(g, X(u), H * f, S(0.0034));

  // 3. Each instrument's shadow on the paint, and a ring of wear round the bezel.
  const seen = new Set();
  for (const [u, v, R] of panel.dials || []) {
    const k = `${u.toFixed(3)},${v.toFixed(3)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    ringShadow(g, X(u), Y(v), S(R * 1.16), S(R * 1.62), 0.55, S(R * 0.12));
    // The face sits down in its case: the bezel's own shadow round the rim, deepest across the top
    // (the light comes in through the windscreen above), so the dial reads as recessed, not printed.
    g.save();
    g.beginPath();
    g.arc(X(u), Y(v), S(R), 0, Math.PI * 2);
    g.clip();
    const rimS = g.createRadialGradient(X(u), Y(v), S(R * 0.8), X(u), Y(v), S(R));
    rimS.addColorStop(0, 'rgba(0,0,0,0)');
    rimS.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = rimS;
    g.fillRect(X(u) - S(R), Y(v) - S(R), S(2 * R), S(2 * R));
    const top = g.createRadialGradient(X(u), Y(v) + S(R * 0.32), S(R * 0.9), X(u), Y(v) + S(R * 0.32), S(R * 1.32));
    top.addColorStop(0, 'rgba(0,0,0,0)');
    top.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = top;
    g.fillRect(X(u) - S(R), Y(v) - S(R), S(2 * R), S(2 * R));
    g.restore();
  }

  // 4. The switch plate (over light.js's painted row), labels above each rocker.
  const pl = plan.plate;
  boxShadow(g, X(pl.u0), Y(pl.v1), S(pl.u1 - pl.u0), S(pl.v1 - pl.v0), S(0.006));
  {
    const gr = g.createLinearGradient(0, Y(pl.v1), 0, Y(pl.v0));
    gr.addColorStop(0, '#1d2024');
    gr.addColorStop(1, '#121417');
    g.fillStyle = gr;
    roundRect(g, X(pl.u0), Y(pl.v1), S(pl.u1 - pl.u0), S(pl.v1 - pl.v0), S(0.004));
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = S(0.001);
    g.stroke();
    for (const [u, v] of [[pl.u0 + 0.006, pl.v1 - 0.006], [pl.u1 - 0.006, pl.v1 - 0.006], [pl.u0 + 0.006, pl.v0 + 0.006], [pl.u1 - 0.006, pl.v0 + 0.006]]) screw(g, X(u), Y(v), S(0.0026));
    const fs = Math.round(S(0.0052));
    const m = plan.master;
    label(g, X(m.u), Y(m.v + 0.024), 'MASTER', fs, INK, 'center', 700);
    label(g, X(m.u - 0.0068), Y(m.v - 0.022), 'ALT', Math.round(fs * 0.85), DIM);
    label(g, X(m.u + 0.0068), Y(m.v - 0.022), 'BAT', Math.round(fs * 0.85), DIM);
    for (const r of plan.rockers) {
      label(g, X(r.u), Y(r.v + (r.b ? 0.0275 : 0.0235)), r.a, fs, INK, 'center', 700);
      if (r.b) label(g, X(r.u), Y(r.v + 0.0205), r.b, Math.round(fs * 0.85), DIM);
      label(g, X(r.u), Y(r.v - 0.0215), 'OFF', Math.round(fs * 0.7), '#6e747c');
    }
    // A thin white line ties MASTER's two halves together, as on the real placard.
    g.fillStyle = 'rgba(233,235,238,0.5)';
    g.fillRect(X(m.u - 0.012), Y(m.v + 0.0185), S(0.024), S(0.0008));
  }

  // 5. The key's plate: OFF  R  L  BOTH  START round it.
  {
    const k = plan.key;
    const r = S(0.017);
    boxShadow(g, X(k.u) - r, Y(k.v) - r, r * 2, r * 2, S(0.006), 0.5);
    g.fillStyle = '#111316';
    g.beginPath();
    g.arc(X(k.u), Y(k.v), r, 0, Math.PI * 2);
    g.fill();
    const marks = ['OFF', 'R', 'L', 'BOTH', 'START'];
    marks.forEach((t, i) => {
      const a = (-150 + i * 30) * (Math.PI / 180);
      const rr = S(0.026);
      label(g, X(k.u) + Math.cos(a) * rr, Y(k.v) + Math.sin(a) * rr, t, Math.round(S(i === 4 ? 0.0046 : 0.005)), i === 4 ? '#e2574a' : INK, 'center', 700);
    });
    label(g, X(k.u), Y(k.v - 0.031), 'MAGNETOS', Math.round(S(0.0042)), DIM);
  }

  // 6. The parking brake's placard, the flap slot and its detents.
  {
    const b = plan.brake;
    ringShadow(g, X(b.u), Y(b.v), S(0.007), S(0.02), 0.6, S(0.002));
    g.fillStyle = '#0b0c0e';
    g.beginPath();
    g.arc(X(b.u), Y(b.v), S(0.0075), 0, Math.PI * 2);
    g.fill();
    label(g, X(b.u), Y(b.v - 0.022), 'PARKING BRAKE', Math.round(S(0.0044)), INK, 'center', 700);
    label(g, X(b.u), Y(b.v - 0.03), 'PULL TO SET', Math.round(S(0.0036)), DIM);
    const f = plan.flap;
    const sw = S(0.007);
    g.fillStyle = '#08090b';
    roundRect(g, X(f.u) - sw / 2, Y(f.v + 0.024), sw, S(0.05), sw / 2);
    g.fill();
    ['UP', '10°', '20°', 'FULL'].forEach((t, i) => {
      const v = f.v + 0.02 - (i * 0.04) / 3;
      g.fillStyle = INK;
      g.fillRect(X(f.u + 0.006), Y(v) - S(0.0005), S(0.005), S(0.001));
      label(g, X(f.u + 0.0135), Y(v), t, Math.round(S(0.0042)), INK, 'left', 700);
    });
    label(g, X(f.u), Y(f.v + 0.032), 'WING FLAPS', Math.round(S(0.0042)), DIM);
  }

  // 7. The breaker panel (over the old glovebox outline) and the placards above it.
  {
    const c = plan.cb;
    const x0 = X(c.u0 - 0.012);
    const x1 = X(c.u1 + 0.012);
    const y0 = Y(c.v + 0.05);
    const y1 = Y(c.v - 0.022);
    g.fillStyle = '#1a1d21';
    roundRect(g, x0, y0, x1 - x0, y1 - y0, S(0.004));
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = S(0.001);
    g.stroke();
    const names = ['FLAP', 'INST', 'AVN 1', 'AVN 2', 'NAV', 'BCN', 'LAND', 'TAXI', 'STRB', 'PITOT', 'PUMP', 'ALT FLD'];
    const n = names.length;
    names.forEach((t, i) => {
      const u = c.u0 + ((c.u1 - c.u0) * i) / (n - 1);
      label(g, X(u), Y(c.v + 0.014), t, Math.round(S(0.0034)), DIM);
      if (low) {
        g.fillStyle = '#0a0b0d';
        g.beginPath();
        g.arc(X(u), Y(c.v), S(0.0045), 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e7e7e2';
        g.beginPath();
        g.arc(X(u), Y(c.v), S(0.0028), 0, Math.PI * 2);
        g.fill();
      }
    });
    label(g, X((c.u0 + c.u1) / 2), Y(c.v + 0.026), 'CIRCUIT BREAKERS', Math.round(S(0.0042)), INK, 'center', 700);
    label(g, X((c.u0 + c.u1) / 2), Y(c.v + 0.04), 'NO ACROBATIC MANOEUVRES  -  FUEL 100LL ONLY', Math.round(S(0.0038)), DIM);
  }

  // 8. Wear: paint rubbed through to the primer at the lower edge and round the knobs, a few fine scratches.
  {
    g.save();
    for (let i = 0; i < (low ? 30 : 90); i++) {
      const u = -0.39 + rand() * 0.78;
      const v = plan.bot + 0.004 + Math.pow(rand(), 2.2) * 0.05;
      g.fillStyle = `rgba(160,164,170,${0.04 + rand() * 0.07})`;
      g.beginPath();
      g.ellipse(X(u), Y(v), S(0.002 + rand() * 0.008), S(0.0008 + rand() * 0.002), rand() * 0.4 - 0.2, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(205,210,216,0.07)';
    g.lineWidth = Math.max(1, S(0.0005));
    for (let i = 0; i < (low ? 20 : 60); i++) {
      const u = -0.39 + rand() * 0.78;
      const v = plan.bot + rand() * plan.H;
      const a = rand() * Math.PI;
      const l = S(0.004 + rand() * 0.02);
      g.beginPath();
      g.moveTo(X(u), Y(v));
      g.lineTo(X(u) + Math.cos(a) * l, Y(v) + Math.sin(a) * l);
      g.stroke();
    }
    g.restore();
  }
  panel.texture.needsUpdate = true;
  return true;
}

/* ------------------------------------------------------------------ *
 * Parts: the switchgear, one mesh
 * ------------------------------------------------------------------ */

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/** A rocker switch: its body (with the ON half's white bar) about the hinge at its middle. */
function rockerGeo(w, h, d, seg = 1) {
  const g = new THREE.BoxGeometry(w, h, d, 1, seg, 1);
  // A rocker's face dips in the middle: pull the front face's centre back.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) - (1 - Math.abs(p.getY(i)) / (h / 2)) * d * 0.28);
  }
  g.translate(0, 0, d / 2);
  g.computeVertexNormals();
  return g;
}

export function buildSkylark(cp, hp, clicks, { low = false } = {}) {
  const ud = cp.userData;
  const L = ud.layout;
  const panel = ud.panel;
  if (!L || !panel || !panel.group) return null;
  const plan = skylarkPlan(L);
  paintSkylark(panel, L, plan, { low });
  const frame = panel.group;
  const ids = [];
  const box = (u, v, w, h, d) => new THREE.Box3(new THREE.Vector3(u - w / 2, v - h / 2, -0.002), new THREE.Vector3(u + w / 2, v + h / 2, d));
  const reg = (id, label, b, opts = {}) => {
    clicks.add({ id, label, frame, box: b, act: ACTS[id], ...opts });
    ids.push(id);
  };

  // --- The rockers: MASTER (split, red) and eight white ones, each in a raised bezel. ---
  const RW = 0.0105;
  const RH = 0.021;
  const RD = 0.0075;
  const tilt = 0.2;
  const rockerPose = (t, out) => out.makeRotationX(t > 0.5 ? -tilt * (2 * t - 1) : tilt * (1 - 2 * t));
  const one = (id, u, v, colour, w = RW) => {
    hp.group(id);
    if (!low) hp.add(rim(w + 0.002, RH + 0.002, 0.0022, 0.0028), 0x0b0c0e, T(u, v, 0));
    hp.moving(id, rockerGeo(w, RH, RD, low ? 1 : 2), colour, T(u, v, 0.001), rockerPose, 1);
    // The ON half's white bar, on the rocker's own face, moves with it.
    hp.moving(id, new THREE.BoxGeometry(w * 0.62, RH * 0.14, 0.0012).translate(0, RH * 0.3, RD * 0.95), id === 'master' ? 0xf1f1ee : 0x2d3136, T(u, v, 0.001), rockerPose, 1);
    hp.group(null);
  };
  const m = plan.master;
  // The master's two halves move as one (the alternator and the battery, together).
  for (const du of [-0.0068, 0.0068]) one('master', m.u + du, m.v, 0xb3261e, 0.0118);
  reg('master', 'MASTER: battery and alternator', box(m.u, m.v, 0.03, 0.03, 0.014));
  for (const r of plan.rockers) {
    one(r.id, r.u, r.v, 0xe4e3dd);
    reg(r.id, r.id in LAMP_WORDS ? LAMP_WORDS[r.id] : r.a, box(r.u, r.v, 0.022, 0.03, 0.014));
  }

  // --- The ignition key in its lock. ---
  {
    const k = plan.key;
    hp.group('key');
    const ring = new THREE.CylinderGeometry(0.0125, 0.0135, 0.006, low ? 12 : 28);
    ring.rotateX(Math.PI / 2);
    hp.add(ring, 0xb7bcc2, T(k.u, k.v, 0.003));
    const face = new THREE.CylinderGeometry(0.0095, 0.0095, 0.0015, low ? 10 : 24);
    face.rotateX(Math.PI / 2);
    hp.add(face, 0x16181b, T(k.u, k.v, 0.0065));
    // The key: a blade into the lock and a bow to hold, turned by the state (0 OFF .. 4 START).
    // L (t = 2) straight up; each position 30 degrees clockwise of the last, as the plate's marks are.
    const keyPose = (t, out) => out.makeRotationZ(-((t - 2) * 30 * Math.PI) / 180);
    const blade = new THREE.BoxGeometry(0.0035, 0.012, 0.012).translate(0, 0, 0.012);
    hp.moving('key', blade, 0xc9ccd0, T(k.u, k.v, 0.004), keyPose, 0, 8);
    const bow = new THREE.CylinderGeometry(0.0085, 0.0085, 0.0032, low ? 10 : 20);
    bow.rotateZ(Math.PI / 2);
    bow.scale(1, 1.25, 1);
    bow.translate(0, 0.0, 0.024);
    hp.moving('key', bow, 0x2a2c30, T(k.u, k.v, 0.004), keyPose, 0, 8);
    hp.group(null);
    reg('key', 'Ignition key: start / stop', box(k.u, k.v, 0.04, 0.04, 0.035));
  }

  // --- The parking brake: a T-handle that pulls out. ---
  {
    const b = plan.brake;
    hp.group('brake');
    const pull = (t, out) => out.makeTranslation(0, 0, t * 0.04);
    // Long enough to stay in the panel pulled out; its far end is behind the sheet (the checks allow the brake that).
    const shaft = new THREE.CylinderGeometry(0.0032, 0.0032, 0.07, 8);
    shaft.rotateX(Math.PI / 2);
    shaft.translate(0, 0, -0.02);
    hp.moving('brake', shaft, 0xaeb3b9, T(b.u, b.v, 0), pull, 0, 10);
    const bar = new THREE.CapsuleGeometry(0.0055, 0.03, 3, low ? 6 : 10);
    bar.rotateZ(Math.PI / 2);
    bar.translate(0, 0, 0.014);
    hp.moving('brake', bar, 0x2b2d31, T(b.u, b.v, 0), pull, 0, 10);
    const band = new THREE.CylinderGeometry(0.0059, 0.0059, 0.008, low ? 6 : 10);
    band.rotateZ(Math.PI / 2);
    band.translate(0, 0, 0.014);
    hp.moving('brake', band, 0xc0281f, T(b.u, b.v, 0), pull, 0, 10);
    hp.group(null);
    reg('brake', 'Parking brake', box(b.u, b.v, 0.05, 0.03, 0.06));
  }

  // --- The flap lever in its slot: UP at the top, FULL at the foot. ---
  {
    const f = plan.flap;
    hp.group('flaps');
    const slide = (t, out) => out.makeTranslation(0, -t * 0.04, 0);
    const stalk = new THREE.BoxGeometry(0.003, 0.004, 0.012).translate(0, 0, 0.006);
    hp.moving('flaps', stalk, 0x8f959c, T(f.u, f.v + 0.02, 0), slide, 0, 6);
    // The handle is shaped like a little wing flap, as the real one is.
    const shape = new THREE.Shape();
    shape.moveTo(-0.009, -0.003);
    shape.lineTo(0.009, -0.003);
    shape.lineTo(0.007, 0.004);
    shape.lineTo(-0.007, 0.004);
    shape.closePath();
    const handle = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: !low, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 1 });
    handle.translate(0, 0, 0.011);
    hp.moving('flaps', handle, 0xf0f0ec, T(f.u, f.v + 0.02, 0), slide, 0, 6);
    hp.group(null);
    // Two-way: the upper half of the box raises them a step, the lower half lowers them.
    reg('flaps', 'Wing flaps: click above to raise, below to lower', box(f.u, f.v, 0.03, 0.06, 0.03), { zones: true });
  }

  // --- The autopilot's button: a rim round the AP lamp (which lights itself), and the click. ---
  const apLamp = frame.children.find((o) => o.name === 'lamp AP');
  if (apLamp) {
    const a = apLamp.position;
    const w = (apLamp.geometry.parameters && apLamp.geometry.parameters.width) || 0.024;
    const h = (apLamp.geometry.parameters && apLamp.geometry.parameters.height) || 0.014;
    hp.group('autopilot');
    hp.add(rim(w + 0.001, h + 0.001, 0.0022, 0.0035), 0x2f3338, T(a.x, a.y, 0));
    hp.group(null);
    reg('autopilot', 'Autopilot on / off', box(a.x, a.y, w + 0.01, h + 0.01, 0.02));
  }

  // --- Circuit breakers: a row of push-pull buttons. ---
  if (!low) {
    const c = plan.cb;
    const n = 12;
    for (let i = 0; i < n; i++) {
      const u = c.u0 + ((c.u1 - c.u0) * i) / (n - 1);
      const collar = new THREE.CylinderGeometry(0.0048, 0.0052, 0.003, 12);
      collar.rotateX(Math.PI / 2);
      hp.add(collar, 0x0c0d0f, T(u, c.v, 0.0015));
      const btn = new THREE.CylinderGeometry(0.0029, 0.0031, 0.0055, 10);
      btn.rotateX(Math.PI / 2);
      hp.add(btn, i === 11 ? 0xd9d9d4 : 0x1d1f22, T(u, c.v, 0.0055));
      const cap = new THREE.CylinderGeometry(0.0026, 0.0029, 0.0008, 10);
      cap.rotateX(Math.PI / 2);
      hp.add(cap, 0xeeeeea, T(u, c.v, 0.0086));
    }
    hp.note('circuit breakers', n);
  }

  hp.note('switches', ids.length);
  return { plan, ids, frame };
}

/** The radios die with the master or the avionics switch: their dead-display covers (gauges.js lcd) show. */
export function applyPower(cp, sim) {
  const panel = cp.userData.panel;
  const ac = sim && sim.aircraft;
  if (!panel || !ac) return;
  if (!radiosAlive(ac)) for (const l of panel.lcds) l.visible = true;
  const ap = panel.group.children.find((o) => o.name === 'lamp AP');
  if (ap && !radiosAlive(ac)) ap.visible = false;
  // However it was engaged (its key, the menu), an autopilot with no power drops out.
  if (!radiosAlive(ac) && sim.autopilot && sim.autopilot.engaged && sim.toggleAutopilot) {
    sim.toggleAutopilot(false);
    say(sim, 'No power to the autopilot: the master and avionics switches are off', 'warn', 2.6);
  }
}
