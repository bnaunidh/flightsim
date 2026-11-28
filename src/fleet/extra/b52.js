/**
 * The Boeing B-52H Stratofortress, drawn at full size from B52_GEOMETRY
 * (../../aircraft/extra/strategic.js, the same metres the flight model
 * flies), with the airliner kit the C-17 and the giants use: the lofted
 * fuselage in plain grey, framed flight-deck glazing, real undercarriage.
 *
 * WHAT MAKES IT ITSELF, against the published B-52H figures (48.5 m long,
 * 56.4 m span, 12.4 m tall, 35 degrees of sweep, eight TF33s):
 *
 *   - a long, deep, slab-sided fuselage, the flight deck stepped up on a
 *     round nose with two sensor blisters under the chin;
 *   - a thin wing on the crown, swept 35 degrees, drooping to the tips on
 *     the ground, with the slim external tanks near the tips;
 *   - EIGHT engines in FOUR twin pods, hung well ahead of the wing on
 *     forward-raked pylons;
 *   - a very tall, broad fin, and the tailplane low on the tail cone;
 *   - BICYCLE gear: two trucks side by side ahead of the bomb bay and two
 *     behind it, each with two wheels in tandem, and a small outrigger wheel
 *     under each outer wing that keeps the tips off the ground;
 *   - CROSSWIND CRAB: the real trucks swivel so it can land pointing into
 *     the wind while rolling straight down the runway. Here it is the
 *     drawing only: on a crosswind approach the four trucks turn to the
 *     track over the ground (the angle between where the nose points and
 *     where the aeroplane is going) and straighten as it slows on the roll.
 *     The flight model's wheels already roll along the runway.
 *
 * No unit or service markings: a generic serial and the game's own grey.
 */

import * as THREE from '../../vendor/three.module.js';
import { B52_GEOMETRY } from '../../aircraft/extra/strategic.js';
import { dressAirliner as dress, refitAirlinerLeg as refitLeg, bodyOf, plate, wingAt, findByName, tyres, ellipseStation as ell } from './airliners.js';
import { enginesOf, specOf, removeNamed } from './jets.js';
import { meshOf } from './airliner-kit.js';
import { hull } from '../../aircraft/models/civil-kit.js';

const clamp = THREE.MathUtils.clamp;
const G = B52_GEOMETRY;
const axleY = (r) => G.ground + r;

const B52 = specOf(G, {
  tailStart: 14.5,
  ringStep: 1.6,
  radial: 18,
  cuts: [-15.5, 14.5],
  alongNose: 0.14,
  bellyY: -1.6,
  laps: [1.9, -1.5],
  cheat: null,
  reg: { z: 17.4, y: 3.2, w: 3.0 },
  windows: [],
  doors: [],
  // The bomb bay doors: a shallow strip along the belly between the trucks.
  fairing: [[-8.0, 0.9, 0.05, -1.97], [-6.0, 1.0, 0.07, -1.97], [3.0, 1.0, 0.07, -1.97], [4.4, 0.9, 0.05, -1.97]],
  aerials: { crown: [-12.0, -4.0, 9.0], belly: [-17.0, -14.0] },
  beaconZ: -11.0,
});

/** Two wheels in tandem on a short beam: one truck. Returned group sits at the axle line's centre. */
function truck(ctx, parent, label, { r, width, pitch, M }) {
  const g = new THREE.Group();
  g.name = label;
  parent.add(g);
  tyres(ctx, g, `${label} tyres`, [[0, 0, -pitch / 2], [0, 0, pitch / 2]], r, width, M.tyre);
  ctx.box(`${label} beam`, [r * 0.3, r * 0.35, pitch + r * 0.6], [0, r * 0.15, 0], M.gear, g);
  for (const z of [-pitch / 2, pitch / 2]) ctx.tube(`${label} axle`, [-width * 0.65, 0, z], [width * 0.65, 0, z], r * 0.12, M.gear, g, 8);
  return g;
}

/**
 * The front trucks: two legs side by side, each with its own oleo and a
 * tandem truck, retracting forward into the fuselage. Not the core's (it has
 * one nose leg on the centreline, which the physics' front contact still
 * is); the core's nose leg keeps its place and loses its picture.
 */
function frontTrucks(ctx, M) {
  const legs = [];
  const r = G.nose.r;
  for (const s of [-1, 1]) {
    const g = ctx.group(s < 0 ? 'leftFrontGear' : 'rightFrontGear', s < 0 ? 'Port front truck' : 'Starboard front truck', 600, 'fuselage', ctx.parts.fuselage);
    const attachY = -1.6;
    g.position.set(s * G.main.x, attachY, G.nose.z);
    const drop = axleY(r) - attachY;
    ctx.tube('Front truck oleo', [0, 0, 0], [0, drop + r * 0.3, 0], 0.17, M.gear, g, 10);
    ctx.tube('Front truck oleo collar', [0, drop * 0.55, 0], [0, drop * 0.65, 0], 0.21, M.gear, g, 10);
    ctx.tube('Front truck drag brace', [0, -0.05, 1.3], [0, drop * 0.6, 0.08], 0.08, M.gear, g, 6);
    const t = truck(ctx, g, `${s < 0 ? 'port' : 'starboard'} front truck`, { r, width: 0.42, pitch: 1.3, M });
    t.position.set(0, drop, 0);
    legs.push({ leg: g, truck: t });
  }
  return legs;
}

/** An outrigger: a strut from the wing's underside down to a small wheel just clear of the runway. */
function outriggers(ctx, M) {
  const w = ctx.config.wing;
  const x = 22.55; // the real outrigger track, 148 ft
  const wa = wingAt(w, x);
  const r = 0.36;
  const out = [];
  for (const s of [-1, 1]) {
    const wing = ctx.parts[s < 0 ? 'leftWing' : 'rightWing'];
    const g = ctx.group(s < 0 ? 'leftOutrigger' : 'rightOutrigger', s < 0 ? 'Port outrigger' : 'Starboard outrigger', 80, s < 0 ? 'leftWing' : 'rightWing', wing);
    const z = wa.le + wa.chord * 0.45;
    g.position.set(s * x, wa.under + 0.02, z);
    const drop = axleY(r) + 0.06 - g.position.y;
    ctx.tube('Outrigger strut', [0, 0, 0], [0, drop + r * 0.2, 0], 0.09, M.gear, g, 8);
    ctx.tube('Outrigger brace', [0, -0.02, 0.9], [0, drop * 0.6, 0.05], 0.05, M.gear, g, 6);
    ctx.tube('Outrigger fork', [-0.14, drop, 0], [0.14, drop, 0], 0.05, M.gear, g, 6);
    tyres(ctx, g, 'Outrigger tyre', [[0, drop, 0]], r, 0.22, M.tyre);
    // The fairing it folds into.
    ctx.box('Outrigger fairing', [0.5, 0.28, 2.6], [0, -0.1, 0.3], M.skin, g);
    out.push(g);
  }
  return out;
}

const b52 = {
  id: 'b52', name: 'B-52H Stratofortress', kind: 'airliner', massKg: 30000,
  paint: '#5f666c', accent: '#454b50', registration: 'AF 52-08', bodySegments: 8,
  body: bodyOf(B52.fuselage.stations),
  wing: {
    rootX: 1.4, span: G.tip.x - 1.4, rootZ: G.wingZ, rootY: 1.9,
    rootChord: 11.0, tipChord: 3.0, sweep: 20.0, dihedral: G.tip.y - 1.9,
    thickness: 1.2, tipThickness: 0.28, flaps: true, struts: false,
  },
  tail: {
    rootX: 0.5, span: 7.4, rootZ: 17.6, rootY: 0.7,
    rootChord: 4.8, tipChord: 1.8, sweep: 4.0, dihedral: 0, thickness: 0.42, tipThickness: 0.14,
  },
  fin: { rootZ: 13.6, rootY: 1.6, height: 7.3, rootChord: 9.4, tipChord: 3.2, sweep: 6.2, thickness: 0.62 },
  canopy: null,
  gear: {
    nose: [0, axleY(G.nose.r), G.nose.z], main: [G.main.x, axleY(G.main.r), G.main.z],
    noseRadius: G.nose.r, mainRadius: G.main.r,
    noseAttach: [0, -1.6, G.nose.z], mainAttach: [G.main.x, -1.6, G.main.z],
    retractable: true, dualMain: false, doors: false,
  },
  // Eight: engines 1-4 from the left tip in, 5-8 from the centre out (the crew's numbering).
  engines: enginesOf(G, { names: ['leftNo4Engine', 'leftNo3Engine', 'leftNo2Engine', 'leftNo1Engine', 'rightNo5Engine', 'rightNo6Engine', 'rightNo7Engine', 'rightNo8Engine'] }),
  eye: G.eye,
  decorate(ctx) {
    const { M } = dress(ctx, B52);
    const { parts } = ctx;
    // Twin pods: one pylon per pod (the inboard engine of each pair keeps it), a fairing between the pair.
    const E = ctx.config.engines;
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      const pairX = Math.abs(e.x) < 13 ? 9.65 : 17.45;
      const outerOfPair = Math.abs(e.x) > pairX;
      const g = parts[e.id];
      if (!g) continue;
      if (outerOfPair) {
        g.traverse((o) => { if (/pylon/i.test(o.name)) o.visible = false; });
        continue;
      }
      const s = Math.sign(e.x);
      const cx = s * pairX;
      // The pod's shared body between the two cowls, and its pylon raked forward up into the wing.
      plate(ctx, 'Pod centre fairing', [[cx, e.y + 0.42, e.z - 1.9], [cx, e.y + 0.42, e.z + 2.1], [cx, e.y - 0.42, e.z + 2.1], [cx, e.y - 0.42, e.z - 1.9]], 0.9, M.nacelle, g, 0);
      const wa = wingAt(ctx.config.wing, Math.abs(cx));
      plate(ctx, 'Pod pylon', [
        [cx, e.y + 0.55, e.z - 1.6], [cx, e.y + 0.55, e.z + 1.9], [cx, wa.under + 0.1, wa.le + wa.chord * 0.5], [cx, wa.under + 0.1, wa.le + 0.2],
      ], 0.34, M.nacelle, g, 0);
    }
    // The slim external tanks under the outer wings.
    for (const s of [-1, 1]) {
      const x = 24.6;
      const wa = wingAt(ctx.config.wing, x);
      const tank = hull({ stations: [[-2.6, 0.02], [-1.8, 0.3], [-0.6, 0.48], [1.6, 0.48], [3.0, 0.3], [3.9, 0.04]].map(([z, r]) => ell([z, r, r, 0])), radial: 12, maxStep: 1.0, closeTail: true });
      tank.geometry.translate(s * x, wa.under - 0.62, wa.le + wa.chord * 0.3);
      meshOf(ctx, 'External tank', tank.geometry, M.skin, parts[s < 0 ? 'leftWing' : 'rightWing']);
      plate(ctx, 'Tank pylon', [[s * x, wa.under + 0.05, wa.le + 0.5], [s * x, wa.under + 0.05, wa.le + 2.4], [s * x, wa.under - 0.3, wa.le + 2.2], [s * x, wa.under - 0.3, wa.le + 0.7]], 0.14, M.skin, parts[s < 0 ? 'leftWing' : 'rightWing'], 0);
    }
    // Two sensor blisters under the chin, and the tail cone's radome.
    for (const s of [-1, 1]) {
      const b = hull({ stations: [[-0.5, 0.02], [-0.3, 0.26], [0.2, 0.3], [0.6, 0.14], [0.75, 0.02]].map(([z, r]) => ell([z, r, r * 0.8, 0])), radial: 10, maxStep: 0.4, closeTail: true });
      b.geometry.translate(s * 0.62, -1.55, -21.2);
      meshOf(ctx, 'Chin sensor blister', b.geometry, M.nacelle, parts.nose);
    }
    // A dorsal spine of antennas and the refuelling receptacle behind the flight deck.
    ctx.box('Refuelling receptacle', [0.5, 0.04, 0.9], [0, 2.08, -15.0], M.core, parts.fuselage);

    // The undercarriage: the core's centre nose leg loses its picture; the four trucks and the outriggers.
    const nose = parts.noseGear;
    if (nose) {
      for (const c of [...nose.children]) c.visible = false;
      nose.traverse((o) => { if (o.isMesh) o.visible = false; });
    }
    const front = frontTrucks(ctx, M);
    const rear = [];
    for (const id of ['leftGear', 'rightGear']) {
      const leg = parts[id];
      if (!leg) continue;
      refitLeg(ctx, id, { kind: 'dual', track: 0.01, r: G.main.r, width: 0.42, oleo: 0.17, mats: M });
      const wheel = findByName(leg, 'Rolling wheels');
      removeNamed(leg, 'Twin tyres');
      removeNamed(leg, 'Gear leg door');
      const steering = findByName(leg, 'Wheel steering');
      if (steering && wheel) {
        // The truck's rear axle on the contact point: it runs forward from it.
        const t = truck(ctx, steering, `${id} truck`, { r: G.main.r, width: 0.42, pitch: 1.3, M });
        t.position.z = -0.65;
        rear.push(t);
      }
    }
    const rig = outriggers(ctx, M);

    // Retraction and the crab.
    const q = new THREE.Quaternion();
    const fwd = new THREE.Vector3();
    let crab = 0;
    ctx.registerAnimation((dt, state) => {
      const gear = state.gear ?? 1;
      for (const f of front) {
        f.leg.visible = gear > 0.025;
        f.leg.rotation.x = (1 - gear) * 1.5;
      }
      for (const [i, g] of rig.entries()) {
        const s = i === 0 ? -1 : 1;
        g.rotation.z = -s * (1 - gear) * 1.45;
        g.visible = gear > 0.025;
      }
      // Crab: the drift angle, while low with the gear down or rolling fast; straight otherwise.
      const v = state.worldVelocity;
      let want = 0;
      const speed = v ? Math.hypot(v.x || 0, v.z || 0) : 0;
      if (gear > 0.9 && speed > 15 && (state.onGround ? speed > 25 : (state.agl ?? 999) < 300)) {
        ctx.model.getWorldQuaternion(q);
        fwd.set(0, 0, -1).applyQuaternion(q);
        const a = Math.atan2(v.x, -v.z) - Math.atan2(fwd.x, -fwd.z);
        want = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.35, 0.35);
      }
      const k = 1 - Math.exp(-(dt || 0) * 2.5);
      crab = dt > 0 ? crab + (want - crab) * k : want;
      for (const f of front) f.truck.rotation.y = -crab;
      for (const t of rear) t.rotation.y = -crab;
    });
    ctx.exports.crab = () => crab;
  },
  description: 'The B-52H: a long slab-sided fuselage with the flight deck stepped up on a round nose, a thin 35-degree wing on the crown drooping to its tips, eight engines in four twin pods on forward-raked pylons, external tanks near the tips, a very tall fin, bicycle gear with outrigger wheels, trucks that crab.',
  inspiration: 'Drawn to the B-52H\'s published dimensions; no service markings — the game names no air force.',
};

export const DEFINITIONS = [b52];
export const DRAWS = ['b52'];
export const B52_SPECS = { b52: B52 };
