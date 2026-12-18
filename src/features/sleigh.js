/**
 * Santa's sleigh, plugged in (owner, 2026-12-17: "add santas sleigh as a special plen (max it goes is
 * mach 17)"). The type and its flight law are aircraft/extra/sleigh.js (first load); the drawing is
 * aircraft/models/sleigh.js. This file arrives with the features, after the menu, and every flight
 * waits for those (main.js featuresReady), so the sleigh is never flown undrawn:
 *
 *   - gives the roster entry its builder, its card (a side view of the team) and its seat (the
 *     driver's eyes over the dash: no panel, no glass);
 *   - redraws a sleigh that was already standing as the stand-in (the saved pick, restored at boot);
 *   - a wreck is an empty sleigh: the reindeer, their harness and the driver are not drawn from the
 *     moment of the crash until the next flight, in every view. Nothing living is ever shown hurt
 *     (school-safe; the crash itself is the game's own: the card, the smoke, the pieces).
 *
 * Nothing here adds a key or a button: it flies on the controls every aeroplane has.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { getAircraft } from '../aircraft/types.js';
import { registerCockpitBuilder } from '../aircraft/cockpit/families.js';
import { buildSleigh, PAIR_Z, GROUND_Y } from '../aircraft/models/sleigh.js';

export const SLEIGH_ID = 'sleigh';
/** The most the follow view's lens may lead its spring, metres (what it leads by at about 180 knots). */
export const LEAD_MAX = 1.5;
/** How many times further off the Orbit view stands for it. */
export const ORBIT = 2.4;

const type = () => {
  const t = getAircraft(SLEIGH_ID);
  return t && t.id === SLEIGH_ID ? t : null;
};

/* ---------------- the card: the team from the side ---------------- */

/** Drawn into the Hangar's and the picker's card (ui/menus.js aircraftThumbnail: type.cardArt). */
export function drawSleighCard(g, W, H, c = {}) {
  const red = c.livery || '#d98a8c';
  const gold = c.accent || '#c9a23f';
  const fur = '#b89a78';
  // 14.5 m of sleigh and team across the card.
  const k = (W * 0.9) / 14.6;
  const x = (z) => W * 0.05 + (z + 12.4) * k; // z -12.4 .. 2.2, nose to the LEFT
  const y = (h) => H * 0.72 - (h - GROUND_Y) * k;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // The gang line and the reins.
  g.strokeStyle = 'rgba(70,48,30,0.9)';
  g.lineWidth = Math.max(1, k * 0.05);
  g.beginPath();
  g.moveTo(x(-1.4), y(-0.3));
  g.lineTo(x(PAIR_Z[PAIR_Z.length - 1] + 0.9), y(GROUND_Y + 0.8));
  g.moveTo(x(-0.3), y(0.2));
  g.lineTo(x(PAIR_Z[0] - 0.5), y(GROUND_Y + 1.2));
  g.stroke();
  // Four reindeer (the near one of each pair).
  for (const pz of PAIR_Z) {
    const at = (dz, h) => [x(pz + dz), y(GROUND_Y + h)];
    g.fillStyle = fur;
    g.beginPath();
    g.ellipse(...at(0.05, 0.93), 0.62 * k, 0.29 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = fur;
    g.lineWidth = 0.2 * k;
    g.beginPath();
    g.moveTo(...at(-0.5, 1.0));
    g.lineTo(...at(-0.98, 1.44));
    g.stroke();
    g.lineWidth = 0.15 * k;
    g.beginPath();
    g.moveTo(...at(-1.0, 1.5));
    g.lineTo(...at(-1.36, 1.41));
    g.stroke();
    g.lineWidth = 0.09 * k;
    for (const [dz, top, kn] of [[-0.42, 0.86, 0.06], [-0.3, 0.86, -0.04], [0.5, 0.86, 0.12], [0.6, 0.86, 0.2]]) {
      g.beginPath();
      g.moveTo(...at(dz, top));
      g.lineTo(...at(dz + kn, 0.44));
      g.lineTo(...at(dz, 0.03));
      g.stroke();
    }
    g.strokeStyle = '#cdbb98';
    g.lineWidth = 0.05 * k;
    g.beginPath();
    g.moveTo(...at(-1.02, 1.6));
    g.quadraticCurveTo(...at(-0.7, 2.1), ...at(-1.1, 2.42));
    g.moveTo(...at(-0.84, 1.95));
    g.lineTo(...at(-0.62, 2.0));
    g.moveTo(...at(-0.9, 2.2));
    g.lineTo(...at(-0.72, 2.32));
    g.moveTo(...at(-1.04, 1.6));
    g.lineTo(...at(-1.34, 1.74));
    g.stroke();
    // The collar.
    g.strokeStyle = gold;
    g.lineWidth = 0.07 * k;
    g.beginPath();
    g.moveTo(...at(-0.56, 1.2));
    g.lineTo(...at(-0.7, 0.84));
    g.stroke();
  }
  // The sleigh: the hull, the sack, the driver, the runner.
  g.fillStyle = '#9a7b55';
  g.beginPath();
  g.ellipse(x(1.14), y(0.4), 0.42 * k, 0.6 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = red;
  g.beginPath();
  g.moveTo(x(1.62), y(0.84));
  g.lineTo(x(1.62), y(-0.36));
  g.lineTo(x(1.48), y(-0.5));
  g.lineTo(x(-0.8), y(-0.5));
  g.quadraticCurveTo(x(-1.5), y(-0.4), x(-1.5), y(0.3));
  g.quadraticCurveTo(x(-1.48), y(0.8), x(-1.2), y(0.9));
  g.quadraticCurveTo(x(-1.3), y(0.3), x(-0.8), y(0.2));
  g.lineTo(x(0.3), y(0.14));
  g.quadraticCurveTo(x(1.1), y(0.4), x(1.48), y(0.9));
  g.closePath();
  g.fill();
  // The driver: coat, head, hat.
  g.fillStyle = red;
  g.beginPath();
  g.ellipse(x(0.42), y(0.36), 0.24 * k, 0.36 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f1efe8';
  g.beginPath();
  g.arc(x(0.4), y(0.78), 0.17 * k, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = red;
  g.beginPath();
  g.moveTo(x(0.24), y(0.86));
  g.lineTo(x(0.56), y(0.86));
  g.lineTo(x(0.66), y(1.14));
  g.closePath();
  g.fill();
  // The runner, with its scroll.
  g.strokeStyle = gold;
  g.lineWidth = Math.max(1.5, 0.07 * k);
  g.beginPath();
  g.moveTo(x(1.95), y(-0.8));
  g.quadraticCurveTo(x(1.8), y(-0.94), x(1.2), y(-0.94));
  g.lineTo(x(-1.4), y(-0.94));
  g.quadraticCurveTo(x(-2.1), y(-0.8), x(-1.95), y(-0.1));
  g.quadraticCurveTo(x(-1.8), y(0.25), x(-1.5), y(0.12));
  for (const z of [1.25, 0.25, -0.85]) {
    g.moveTo(x(z), y(-0.94));
    g.lineTo(x(z), y(-0.5));
  }
  g.stroke();
}

/* ---------------- the seat ---------------- */

/** The cockpit view: the driver's own eyes. The model is the room; nothing is added but the hook that hides him. */
function buildSeat({ model }) {
  const group = new THREE.Group();
  group.name = 'cockpit';
  const setEyes = model && model.userData && model.userData.setEyes;
  group.userData.update = () => {};
  // main.js tells the cockpit when it is being looked out of: the driver is not drawn in front of his own eyes.
  group.userData.viewing = (on) => {
    if (setEyes) setEyes(on);
  };
  // 'none' is every cockpit add-on's word for "no room" (the fittings, the pilot's hands, the dressing): nothing is put in a sleigh.
  group.userData.family = 'none';
  group.userData.builder = 'sleigh';
  group.userData.displays = [];
  group.userData.viewPitchDeg = 0;
  return group;
}

/* ---------------- the roster entry, made whole ---------------- */

/** Give the type its builder, card and seat. Safe to call twice. Returns the type (null on a copy without it). */
export function installSleigh() {
  const t = type();
  if (!t) return null;
  if (typeof t.buildModel !== 'function') t.buildModel = (opts) => buildSleigh(opts.type || t, opts.livery);
  if (!t.cardArt) t.cardArt = drawSleighCard;
  registerCockpitBuilder('sleigh', buildSeat, { types: [SLEIGH_ID], name: 'sleigh' });
  return t;
}
installSleigh();

const isSleigh = (sim) => !!(sim && sim.aircraftType && sim.aircraftType.id === SLEIGH_ID);

/** A sleigh built before this file arrived is the generic stand-in: build it again, as itself. */
function redraw(sim) {
  if (!isSleigh(sim) || !sim.model || (sim.model.userData && sim.model.userData.isSleigh)) return false;
  if (sim.state === 'flying') return false;
  sim.aircraftType = null;
  sim.setAircraft(SLEIGH_ID);
  return true;
}

const S = { teamShown: true };

registerExtension({
  id: 'sleigh',
  install(sim) {
    installSleigh();
    try {
      if (sim.menus && sim.menus.repaintFleetArt) sim.menus.repaintFleetArt(SLEIGH_ID);
    } catch (e) {
      /* the card is drawn again when the Hangar is next opened */
    }
    redraw(sim);
  },
  startMode(sim) {
    S.teamShown = true;
    const ud = sim.model && sim.model.userData;
    if (ud && ud.setTeam) ud.setTeam(true);
  },
  update(sim) {
    // The follow view's lens runs ahead of its spring by a sixtieth of a second of the speed (flight/camera.js
    // CHASE_LEAD): a metre or two on an aeroplane, 93 m at Mach 17, which put it in front of the team looking back.
    if (sim.rig) sim.rig.leadMax = isSleigh(sim) ? LEAD_MAX : 0;
    if (!isSleigh(sim)) return;
    // Orbit stands off by the shorter of span and length: 1 m for a team 13.5 m long. Further round, to see all of it.
    if (sim.rig && sim.rig.tune && sim.rig.tune.orbit !== ORBIT) sim.rig.tune = { ...sim.rig.tune, orbit: ORBIT };
    const ud = sim.model && sim.model.userData;
    const ac = sim.aircraft;
    if (!ud || !ud.setTeam || !ac) return;
    const show = !ac.crashed;
    if (show !== S.teamShown) {
      S.teamShown = show;
      ud.setTeam(show);
    }
  },
});

/** For the tests and the console. */
export function sleighState(sim) {
  const ud = sim && sim.model && sim.model.userData;
  return {
    flying: isSleigh(sim),
    drawn: !!(ud && ud.isSleigh),
    team: !!(ud && ud.team && ud.team.visible),
    rider: !!(ud && ud.rider && ud.rider.visible),
    gait: ud && ud.gait ? ud.gait() : null,
    effects: ud && ud.effects ? ud.effects() : null,
  };
}
