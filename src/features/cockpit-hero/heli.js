/**
 * THE HERO HELICOPTER: the Bell 407 (cockpit team, round 2). heli.js builds
 * the cabin (the six, the engine gauges, the map, the radios, the overhead
 * console, the cyclic and the collective); here it gets:
 *
 *   the collective's head   what a real one carries: the switch box's
 *                           starter button under a guard ring, the landing
 *                           light switch, the governor's beep switch, the
 *                           idle release; the twist grip knurled with its
 *                           idle mark, the friction collar at the hinge. All
 *                           of it rides the lever as it rises (one mesh with
 *                           the rest, re-placed only while the lever moves).
 *                           The starter button and the landing light switch
 *                           work (the game's own starter; the lamp switch).
 *   the overhead            its EXT LT, BATT / GEN and fuel switches work
 *                           and MOVE, as an airliner's (airliner.js)
 *   HOLD                    the lamp is the stability assist's switch (F)
 *   breakers                a breaker panel right of the caution lamps, and
 *                           PITOT HEAT and FUEL VALVE toggles that work
 *   the panel               worn, screwed down and placarded; the map crisp
 */
import * as THREE from '../../vendor/three.module.js';
import { post } from '../cockpit-deep/parts.js';
import { ACTS as SKY, lampLit, heroSwitches } from './skylark.js';
import { overheadSwitches } from './airliner.js';
import { sharpen, wearGeneric } from './glass.js';

const say = (sim, text, kind = 'info', s = 2) => {
  try {
    if (sim && sim.hud) sim.hud.notify(text, kind, s);
  } catch (e) {
    void e;
  }
  return text;
};

function flip(sim, key, words) {
  const s = heroSwitches(sim.aircraft);
  s[key] = !s[key];
  return say(sim, `${words} ${s[key] ? 'ON' : 'OFF'}`, 'info', 1.6);
}

export const ACTS = {
  ...SKY,
  master: (sim) => flip(sim, 'master', 'Battery'),
  avionics: (sim) => flip(sim, 'avionics', 'Generator'),
  pump: (sim) => flip(sim, 'pump', 'Fuel boost pumps'),
  pump2: (sim) => flip(sim, 'pump', 'Fuel boost pumps'),
  pitot: (sim) => flip(sim, 'pitot', 'Pitot heat'),
  valve(sim) {
    // Open from the start (the engine runs): closing it is said, not flown (the game has no fuel system to shut).
    const s = heroSwitches(sim.aircraft);
    s.valve = s.valve === false;
    return say(sim, s.valve ? 'Fuel valve OPEN' : 'Fuel valve CLOSED (placard only: the engine is not starved)', 'info', 2.2);
  },
  starter(sim) {
    if (sim.hudAction) sim.hudAction('starter');
    return 'starter';
  },
  hold(sim) {
    if (typeof sim.setHeliAssist === 'function' && sim.settings) sim.setHeliAssist(!sim.settings.heliAssist);
    else if (sim.aircraft) sim.aircraft.hoverAssist = !sim.aircraft.hoverAssist;
    return 'hold';
  },
};

export function heliState(id, sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  if (['strobe', 'beacon', 'taxi', 'nav', 'landing'].includes(id)) return lampLit(ac, id) ? 1 : 0;
  const s = heroSwitches(ac);
  if (id === 'pump2') return s.pump ? 1 : 0;
  if (id === 'valve') return s.valve === false ? 0 : 1;
  if (id in s) return s[id] ? 1 : 0;
  return 0;
}

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

export function buildHeli(cp, hp, clicks, { low = false } = {}) {
  const ud = cp.userData;
  const panel = ud.panel;
  const C = ud.controls || {};
  if (!panel) return null;
  const ids = [];
  // The overhead's switches.
  overheadSwitches(cp, hp, clicks, ids, { low, airbus: false, keys: ['top'], acts: ACTS });

  // The collective's head, riding the lever.
  const col = C.collective;
  const live = { landing: 0, want: 0 };
  if (col) {
    col.updateMatrix();
    const follow = (local) => (t, out) => {
      col.updateMatrix();
      return out.copy(col.matrix).multiply(local);
    };
    const len = 0.5;
    // The switch box at the lever's end, ahead of the twist grip (the hand is on the grip, not over it).
    const zb = -len - 0.04 - 0.065 - 0.026; // its middle
    const yb = 0.02; // its top
    const seg = low ? 8 : 14;
    const add = (geo, hex, local, id = 'collective head') => hp.moving(id, geo, hex, new THREE.Matrix4(), follow(local), 0, 30);
    hp.group('collective head');
    add(new THREE.BoxGeometry(0.046, 0.04, 0.05), 0x2b2f34, T(0, 0, zb));
    if (!low) add(new THREE.BoxGeometry(0.042, 0.002, 0.046), 0x4a5058, T(0, yb + 0.001, zb));
    hp.group(null);
    hp.group('starter');
    // The starter button under its guard ring.
    add(new THREE.TorusGeometry(0.0075, 0.0018, 6, seg).rotateX(Math.PI / 2), 0xb3241c, T(-0.012, yb + 0.003, zb - 0.006));
    add(post(0.005, 0.005, 0.004, seg).rotateX(-Math.PI / 2), 0x2a2c30, T(-0.012, yb, zb - 0.006));
    hp.group(null);
    // The landing light switch: a toggle thrown forward when on.
    hp.group('landing');
    add(post(0.0045, 0.0045, 0.003, 6).rotateX(-Math.PI / 2), 0x8d939b, T(0.013, yb, zb - 0.004));
    const bat = post(0.0014, 0.0024, 0.014, 6).rotateX(-Math.PI / 2);
    hp.moving('landing-bat', bat, 0xd3d7dc, new THREE.Matrix4(), (t, out) => {
      col.updateMatrix();
      return out.copy(col.matrix).multiply(T(0.013, yb + 0.002, zb - 0.004)).multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.lerp(0.5, -0.5, live.landing)));
    }, 0, 30);
    hp.group(null);
    if (!low) {
      // The governor's beep switch (a four-way hat) and the idle release.
      add(new THREE.CylinderGeometry(0.004, 0.005, 0.006, 8), 0x1a1c1f, T(0, yb + 0.003, zb + 0.012));
      add(new THREE.BoxGeometry(0.003, 0.006, 0.008), 0xc9ced4, T(0, yb + 0.008, zb + 0.012));
      add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 8).rotateZ(Math.PI / 2), 0x101114, T(-0.025, 0, zb + 0.01));
      // The twist grip: knurled rings and the white idle mark; the friction collar at the hinge.
      for (const z of [-0.5, -0.54, -0.58]) add(new THREE.CylinderGeometry(0.0215, 0.0215, 0.006, seg).rotateX(Math.PI / 2), 0x0d0e10, T(0, 0, z));
      add(new THREE.BoxGeometry(0.002, 0.004, 0.11), 0xe8ecef, T(0, 0.0205, -0.54));
      add(new THREE.CylinderGeometry(0.028, 0.028, 0.03, seg).rotateX(Math.PI / 2), 0x3a3f45, T(0, 0, -0.07));
      add(new THREE.CylinderGeometry(0.033, 0.033, 0.006, seg).rotateX(Math.PI / 2), 0x8a9097, T(0, 0, -0.087));
    }
    clicks.add({ id: 'starter', label: 'Starter button', frame: col, box: new THREE.Box3(new THREE.Vector3(-0.024, yb - 0.004, zb - 0.018), new THREE.Vector3(-0.001, yb + 0.02, zb + 0.006)), act: ACTS.starter });
    clicks.add({ id: 'landing', label: 'Landing light', frame: col, box: new THREE.Box3(new THREE.Vector3(0.001, yb - 0.004, zb - 0.018), new THREE.Vector3(0.026, yb + 0.022, zb + 0.008)), act: ACTS.landing });
    ids.push('starter', 'landing');
    hp.note('collective head', 1);
  }
  // The band right of the caution lamps: a breaker panel and two working switches (PITOT HEAT, FUEL VALVE), on the panel.
  const G = panel.group;
  const PW = G.matrix;
  G.updateMatrix();
  const vt = panel.height / 2;
  const x0 = 0.27;
  const x1 = panel.width / 2 - 0.045;
  if (x1 - x0 >= 0.06) {
    const at = (u, v, z = 0) => PW.clone().multiply(T(u, v, z));
    const n = Math.max(3, Math.min(8, Math.floor((x1 - x0) / 0.016)));
    hp.group(null);
    for (let row = 0; row < (low ? 1 : 2); row++) {
      for (let i = 0; i < n; i++) {
        const u = x0 + ((i + 0.5) * (x1 - x0)) / n;
        hp.add(post(0.0045, 0.0045, 0.006, low ? 6 : 10), 0x121315, at(u, vt - 0.05 - row * 0.026));
        if (!low) hp.add(post(0.0025, 0.0025, 0.002, 6), 0xe8ecef, at(u, vt - 0.05 - row * 0.026, 0.006));
      }
    }
    const sws = [['pitot', x0 + (x1 - x0) * 0.28, 'PITOT HEAT'], ['valve', x0 + (x1 - x0) * 0.72, 'FUEL VALVE']];
    const r = 0.005;
    const vs = vt - 0.135;
    for (const [id, u] of sws) {
      hp.group(id);
      hp.add(post(r * 1.3, r * 1.3, r * 0.6, low ? 6 : 10), 0x8d939b, at(u, vs));
      hp.moving(id, post(r * 0.3, r * 0.48, r * 3.1, low ? 6 : 8), 0xd3d7dc, at(u, vs, r * 0.4), (t, out) => out.makeRotationX(THREE.MathUtils.lerp(0.5, -0.5, t)), 0, 12);
      hp.group(null);
      clicks.add({ id, label: id === 'pitot' ? 'Pitot heat' : 'Fuel valve', frame: G, box: new THREE.Box3(new THREE.Vector3(u - 0.012, vs - 0.016, -0.002), new THREE.Vector3(u + 0.012, vs + 0.016, 0.022)), act: ACTS[id] });
      ids.push(id);
    }
    panel.paint((g, P) => {
      g.font = `700 ${Math.round(P.pr(0.0062))}px "Titillium Web", Arial, sans-serif`;
      g.fillStyle = '#d9dde2';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('CIRCUIT BREAKERS', P.px((x0 + x1) / 2), P.py(vt - 0.032));
      for (const [, u, words] of sws) {
        g.fillText(words, P.px(u), P.py(vs + 0.024));
        g.fillText('ON', P.px(u + 0.014), P.py(vs + 0.012));
        g.fillText('OFF', P.px(u + 0.015), P.py(vs - 0.012));
      }
    });
    hp.note('breakers and switches', 1);
  }
  // HOLD: the stability assist.
  const hold = panel.group.children.find((o) => o.name === 'lamp HOLD');
  if (hold) {
    const p = hold.geometry.parameters || {};
    clicks.add({ id: 'hold', label: 'Stability assist (HOLD)', frame: panel.group, box: new THREE.Box3(new THREE.Vector3(hold.position.x - (p.width || 0.04) / 2 - 0.004, hold.position.y - (p.height || 0.015) / 2 - 0.004, -0.002), new THREE.Vector3(hold.position.x + (p.width || 0.04) / 2 + 0.004, hold.position.y + (p.height || 0.015) / 2 + 0.004, 0.02)), act: ACTS.hold, halo: true });
    ids.push('hold');
  }
  const looks = { sharpened: 0, worn: 0 };
  try {
    const H = panel.height;
    if (wearGeneric(panel, { low, seed: 4070, seams: [-0.17, 0.17].filter((u) => Math.abs(u) < panel.width / 2 - 0.03), placards: [{ u: 0, v: H / 2 - 0.235, w: 0.1, h: 0.014, lines: ['VNE 140 KIAS  -  NO SMOKING'], size: 0.0052 }] })) looks.worn++;
    looks.sharpened = sharpen(ud.displays, { low });
  } catch (e) {
    console.warn('[cockpit-hero] heli looks', e);
  }
  hp.note('switches', ids.length);
  const state = (id, sim) => {
    if (id === 'collective head' || id === 'landing-bat') {
      const ac = sim && sim.aircraft;
      live.want = ac && lampLit(ac, 'landing') ? 1 : 0;
      // A change detector: the lever's angle, and the switch's throw (the pose reads both live).
      return (col ? col.rotation.x : 0) + (id === 'landing-bat' ? live.landing * 2 : 0);
    }
    return heliState(id, sim);
  };
  return {
    ids,
    frame: cp,
    looks,
    state,
    tick(dt) {
      live.landing += (live.want - live.landing) * Math.min(1, dt * 14);
      if (Math.abs(live.want - live.landing) < 0.002) live.landing = live.want;
    },
  };
}
