/**
 * THE HERO FIGHTER: the F-22 (cockpit team, round 2). jet.js builds the
 * Raptor's pit (the big map display, the two up-front displays, the HUD on
 * its glareshield, the gear handle at the left knee); here:
 *
 *   the gear handle   clickable through its whole travel (the game's own
 *                     gear action); it already moves with the gear
 *   MASTER ARM        a guarded toggle on a yellow-and-black plate above the
 *                     gear handle. ARM (up, the way every flight starts, so
 *                     nothing changes for a pilot who never touches it) or
 *                     SAFE: the missiles (features/heatseek.js) will not fire
 *                     on SAFE, and say why
 *   the A/P lamp      by the up-front display: the autopilot on and off
 *   the panel         worn and screwed down, placarded; the displays crisp
 *
 * The game has no opening canopy, so there is no canopy switch.
 */
import * as THREE from '../../vendor/three.module.js';
import { post, rim } from '../cockpit-deep/parts.js';
import { heroSwitches } from './skylark.js';
import { sharpen, wearGeneric } from './glass.js';

const say = (sim, text, kind = 'info', s = 2) => {
  try {
    if (sim && sim.hud) sim.hud.notify(text, kind, s);
  } catch (e) {
    void e;
  }
  return text;
};

export const ACTS = {
  gear(sim) {
    if (sim.hudAction) sim.hudAction('gear');
    return 'gear';
  },
  arm(sim) {
    const s = heroSwitches(sim.aircraft);
    s.arm = s.arm === false;
    return say(sim, s.arm ? 'MASTER ARM: ARM' : 'MASTER ARM: SAFE (the missiles will not fire)', s.arm ? 'warn' : 'info', 2.4);
  },
  autopilot(sim) {
    if (sim.hudAction) sim.hudAction('autopilot');
    return 'autopilot';
  },
};

export function fighterState(id, sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  if (id === 'arm') return heroSwitches(ac).arm === false ? 0 : 1;
  if (id === 'gear') return ac.gearDown ? 1 : 0;
  return 0;
}

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

export function buildFighter(cp, hp, clicks, { low = false } = {}) {
  const ud = cp.userData;
  const panel = ud.panel;
  if (!panel) return null;
  const G = panel.group;
  const ids = [];
  // The gear handle: its whole travel.
  const gh = G.children.find((o) => o.name === 'gear handle');
  let gu = -0.33;
  let gv = 0;
  if (gh) {
    gu = gh.position.x;
    gv = gh.userData.v0 != null ? gh.userData.v0 : gh.position.y;
    clicks.add({ id: 'gear', label: 'Landing gear handle', frame: G, box: new THREE.Box3(new THREE.Vector3(gu - 0.026, gv - 0.055, -0.002), new THREE.Vector3(gu + 0.026, gv + 0.055, 0.08)), act: ACTS.gear, halo: true });
    ids.push('gear');
  }
  // MASTER ARM: right of the gear handle's top, on its striped plate, a guard either side.
  const mu = gu + 0.075;
  const mv = gv + 0.035;
  const r = 0.0055;
  hp.group('arm');
  hp.add(new THREE.BoxGeometry(0.044, 0.05, 0.002).translate(0, 0, 0.001), 0x14161a, T(mu, mv, 0));
  if (!low) hp.add(rim(0.04, 0.046, 0.0016, 0.0022), 0x2a2d32, T(mu, mv, 0.001));
  hp.add(post(r * 1.3, r * 1.3, r * 0.6, low ? 6 : 10), 0x8d939b, T(mu, mv, 0.002));
  for (const s of [-1, 1]) hp.add(new THREE.BoxGeometry(0.003, 0.03, 0.02).translate(0, 0, 0.01), 0xd6b021, T(mu + s * 0.011, mv, 0.002));
  const lever = post(r * 0.32, r * 0.5, r * 3.2, low ? 6 : 8);
  hp.moving('arm', lever, 0xe8ecef, T(mu, mv, 0.002 + r * 0.4), (t, out) => out.makeRotationX(THREE.MathUtils.lerp(0.5, -0.5, t)), 1, 12);
  hp.group(null);
  clicks.add({ id: 'arm', label: 'MASTER ARM', frame: G, box: new THREE.Box3(new THREE.Vector3(mu - 0.016, mv - 0.02, -0.002), new THREE.Vector3(mu + 0.016, mv + 0.02, 0.03)), act: ACTS.arm });
  ids.push('arm');
  // The A/P lamp by the up-front display.
  const ap = G.children.find((o) => o.name === 'lamp A/P');
  if (ap) {
    const p = ap.geometry.parameters || {};
    clicks.add({ id: 'autopilot', label: 'Autopilot on / off', frame: G, box: new THREE.Box3(new THREE.Vector3(ap.position.x - (p.width || 0.03) / 2 - 0.004, ap.position.y - (p.height || 0.014) / 2 - 0.004, -0.002), new THREE.Vector3(ap.position.x + (p.width || 0.03) / 2 + 0.004, ap.position.y + (p.height || 0.014) / 2 + 0.004, 0.02)), act: ACTS.autopilot, halo: true });
    ids.push('autopilot');
  }
  // The panel: the plate's paint (its labels), worn, placarded; the displays crisp.
  const looks = { sharpened: 0, worn: 0 };
  try {
    panel.paint((g, P) => {
      // The striped surround behind the master arm, and its words.
      const x0 = P.px(mu - 0.026);
      const y0 = P.py(mv + 0.03);
      const w = P.pr(0.052);
      const h = P.pr(0.06);
      g.save();
      g.beginPath();
      g.rect(x0, y0, w, h);
      g.clip();
      g.fillStyle = '#d6b021';
      g.fillRect(x0, y0, w, h);
      g.strokeStyle = '#15171a';
      g.lineWidth = P.pr(0.004);
      for (let i = -6; i < 12; i++) {
        g.beginPath();
        g.moveTo(x0 + i * P.pr(0.008), y0 + h);
        g.lineTo(x0 + i * P.pr(0.008) + h, y0);
        g.stroke();
      }
      g.restore();
      g.font = `700 ${Math.round(P.pr(0.0058))}px "Titillium Web", Arial, sans-serif`;
      g.fillStyle = '#e9ecef';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('MASTER ARM', P.px(mu), P.py(mv + 0.037));
      g.fillText('ARM', P.px(mu + 0.019), P.py(mv + 0.017));
      g.fillText('SAFE', P.px(mu + 0.02), P.py(mv - 0.017));
    });
    if (wearGeneric(panel, { low, seed: 2202, seams: [-0.15, 0.15], placards: [{ u: 0, v: -panel.height / 2 + 0.045, w: 0.07, h: 0.014, lines: ['G LIMIT +9 / -3'], size: 0.0055 }] })) looks.worn++;
    looks.sharpened = sharpen(ud.displays, { low });
  } catch (e) {
    console.warn('[cockpit-hero] fighter looks', e);
  }
  hp.note('switches', ids.length);
  return { ids, frame: G, looks, state: fighterState };
}
