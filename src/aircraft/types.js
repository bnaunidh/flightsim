/**
 * The fleet — five aeroplanes you can actually feel the difference between.
 *
 * Each entry carries two things:
 *
 *   `shape`  the dimensions the model is built from
 *   `spec`   the numbers the flight model flies
 *
 * They are in one file on purpose. The drawn wheels have to touch the ground
 * exactly where the physics thinks the wheels are, and the wing tips have to
 * be where the wing-strike test looks for them — so both are derived from the
 * same `shape` rather than typed in twice and left to drift apart.
 *
 * A note on honesty: these are not the real performance figures of any real
 * aeroplane, and the airliner and the fighter have been given more thrust and
 * a lower stalling speed than their real counterparts so that all five can use
 * the same 1,100 m runway. Everything else — the relative feel of a light
 * trainer against a swept-wing jet, the way a heavy one needs planning and a
 * fighter does not — is honest.
 */

import * as THREE from '../vendor/three.module.js';
import { extraAircraft } from './extra/index.js';
import { hasReversers, hasSpoilers } from './systems.js';
import { HIDDEN_AIRCRAFT } from '../core/edition.js';

/**
 * The trainer's aero numbers, which every other aeroplane is described as a
 * change from. These are the values the whole game was tuned around, so the
 * default aeroplane must keep them exactly.
 */
const TRAINER_AERO = {
  mass: 1100,
  wingArea: 16.2,
  wingSpan: 11,
  chord: 1.47,
  Ixx: 1800,
  Iyy: 2600,
  Izz: 1300,
  CL0: 0.25,
  CLa: 5.0,
  alphaStall: 0.29,
  CD0: 0.044,
  k: 0.0545,
  CYb: -0.31,
  Cmalpha: -1.05,
  Cmq: -16.0,
  Cmde: -0.75,
  Clb: -0.09,
  Clp: -0.52,
  Clda: 0.075,
  Cnb: 0.083,
  Cnr: -0.11,
  Cndr: 0.009,
  thrustMax: 3400,
  fuelCapacity: 160,
  fuelBurnMax: 0.0105,
  gearDragArea: 0.55,
  maxGearSpeed: 74,
  vne: 82,
};

/**
 * The trainer's shape, in metres, before the per-type scale is applied.
 * `halfSpan` is measured from the aircraft centreline to the wing tip.
 */
const TRAINER_SHAPE = {
  scale: 1,
  // Fuselage: the lathe profile is stretched by these.
  bodyLength: 1,
  bodyRadius: 1,
  // Wing
  halfSpan: 5.52,
  rootChord: 1.68,
  tipChord: 1.02,
  sweep: 0.28, // how far aft the tip sits relative to the root
  dihedral: 0.23, // how far up
  wingY: 0.72, // high wing
  wingZ: -1.05,
  wingRootX: 0.62,
  struts: true,
  // Tail
  hSpan: 1.75,
  hRootChord: 1.0,
  hZ: 2.85,
  finHeight: 1.55,
  finRootChord: 1.5,
  finSweep: 0.62,
  finZ: 2.55,
  // Powerplant
  power: { kind: 'prop', count: 1, propRadius: 1.05, z: -2.6 },
  canopy: 'cabin',
  hook: false,
  // Where the pilot's eyes are, before scaling. The camera rig reads this, so
  // the view out of an airliner flight deck is not the view out of a trainer.
  eye: [-0.24, 0.46, 0.06],
  // Undercarriage contact points, which the flight model uses verbatim.
  nose: { x: 0, y: -1.42, z: -1.15 },
  main: { x: 1.42, y: -1.5, z: 0.42 },
  wheelR: { nose: 0.3, main: 0.36 },
  gearStiffness: 1,
  retractable: false,
};

/** A rotorcraft's side strike, in its own words: it rolled over and the rotor struck the ground. */
export const ROLLOVER = {
  left: 'The helicopter rolled over to the left and the rotor struck the ground',
  right: 'The helicopter rolled over to the right and the rotor struck the ground',
};

/**
 * Ground-contact and strike points, worked out from the shape so the drawn
 * aeroplane and the flown one always agree.
 */
function pointsFor(shape, aero) {
  const s = shape.scale;
  // Spring rate has to scale with what it is holding up. On the trainer's
  // springs a 16.5 tonne airliner needed 1.4 m of travel and only had 0.53,
  // so its oleos bottomed out and it sat on its belly with the tail in the
  // ground. Scaling by mass makes every aeroplane sit at the same fraction of
  // its travel, and `gearStiffness` stays what it was meant to be — a
  // character knob, stiff for a naval undercarriage, soft for a light single.
  const massScale = (aero && aero.mass ? aero.mass : 1100) / 1100;
  const g = shape.gearStiffness * massScale;
  const tipX = (shape.wingRootX + shape.halfSpan) * s;
  const tipY = (shape.wingY + shape.dihedral) * s;
  const noseZ = -2.6 * shape.bodyLength * s;
  const tailZ = 3.95 * shape.bodyLength * s;
  return {
    gearPoints: [
      {
        name: 'nose',
        pos: new THREE.Vector3(shape.nose.x * s, shape.nose.y * s, shape.nose.z * s),
        steer: true,
        brake: false,
        k: 26000 * g,
        c: 4200 * g,
        travel: 0.2 * s,
        stopRate: 60,
      },
      {
        name: 'left',
        pos: new THREE.Vector3(-shape.main.x * s, shape.main.y * s, shape.main.z * s),
        steer: false,
        brake: true,
        k: 34000 * g,
        c: 5200 * g,
        travel: 0.26 * s,
        stopRate: 50,
      },
      {
        name: 'right',
        pos: new THREE.Vector3(shape.main.x * s, shape.main.y * s, shape.main.z * s),
        steer: false,
        brake: true,
        k: 34000 * g,
        c: 5200 * g,
        travel: 0.26 * s,
        stopRate: 50,
      },
    ],
    hardPoints: [
      {
        // How far under the CG the nose's lowest point is: 0.9 bodies for
        // every type that does not say; a tall-standing helicopter whose
        // nose tip is well up (the Chinook's cockpit floor) says so with
        // `hardNoseY`, or a run-on landing's rock onto the front wheels
        // read as a nose strike (measured 2026-10-24: -6.7 degrees).
        pos: new THREE.Vector3(0, (Number.isFinite(shape.hardNoseY) ? shape.hardNoseY : -0.9) * s, noseZ),
        what: shape.power.kind === 'jet' ? 'The nose struck the ground' : shape.power.rotor ? 'The nose struck the ground' : 'The propeller struck the ground',
        // Which section of the model took it. Named here, beside the point
        // itself, so the two can never drift apart.
        part: 'nose',
      },
      // A helicopter has no wing: the same two side points are where it goes
      // over on its side and the blades dig in (replay QA R6). Same points,
      // same parts, so every check that names a part still finds them.
      { pos: new THREE.Vector3(-tipX, tipY, -0.5 * s), what: shape.power.rotor ? ROLLOVER.left : 'The left wing tip hit the ground', part: 'leftWing' },
      { pos: new THREE.Vector3(tipX, tipY, -0.5 * s), what: shape.power.rotor ? ROLLOVER.right : 'The right wing tip hit the ground', part: 'rightWing' },
      { pos: new THREE.Vector3(0, -0.12 * s, tailZ), what: 'The tail struck the ground', part: 'tail' },
      { pos: new THREE.Vector3(0, -0.82 * s, 0.3 * s), what: 'The belly hit the ground', part: 'fuselage' },
    ],
  };
}

export const AIRCRAFT = [
  {
    id: 'skylark',
    name: 'Skylark 172',
    // The drawn aeroplane from above, metres, for the airfield's stand fitting
    // (airport-layout.js typeSize). Measured off the civil team's redrawn
    // model; tests/features/airport.mjs holds it to the drawing.
    plan: { nose: -2.8, tail: 4.62, span: 12.28 },
    class: 'Trainer',
    blurb:
      'The one everything else is measured against. Slow, steady and almost impossible to frighten — ' +
      'it will fly itself out of most mistakes if you let go.',
    stats: { speed: 1, handling: 3, ease: 5 },
    livery: '#eef1f5',
    accent: '#c8102e',
    callsign: 'Skylark one seven two',
    /*
     * A glasshouse, not a blister — and only here. TRAINER_SHAPE is spread
     * by the Courier too, and the Courier is a freighter with a small cabin
     * window, so the canopy is overridden on the aeroplane rather than
     * changed underneath both of them.
     */
    shape: {
      ...TRAINER_SHAPE,
      canopy: 'greenhouse',
      /*
       * Where the wing and tail are DRAWN (models/skylark.js). The flight
       * model reads none of these — its wing-strike points come from the
       * span, height and dihedral above, which are unchanged. The wing sat
       * 1.1 m ahead of the pilot's eye, so the windscreen was under the
       * middle of the chord and the cowl was half a metre long; a 172's
       * windscreen meets the wing root's leading edge. The fin was 3.2 m off
       * the ground (a 172 is 2.7) and the tail arm 0.6 m short.
       */
      wingZ: -0.6,
      hZ: 3.55,
      hRootChord: 1.05,
      finZ: 3.2,
      finRootChord: 1.35,
      finHeight: 0.95,
      finSweep: 0.62,
      wheelR: { nose: 0.2, main: 0.235 },
    },
    aero: { ...TRAINER_AERO, ceiling: 14000 }, // service ceiling, ft (a 172's); above it the air thins faster (physics.js ceilingFactor)
  },

  {
    id: 'courier',
    name: 'Kestrel Courier',
    // The drawn aeroplane from above, metres, for the airfield's stand fitting
    // (airport-layout.js typeSize). Measured off the civil team's redrawn
    // model; tests/features/airport.mjs holds it to the drawing.
    plan: { nose: -3.07, tail: 5.13, span: 12.79 },
    class: 'Tourer',
    blurb:
      'A quick low-wing single with the wheels tucked away. Twice the range and half again the speed ' +
      'of the trainer, and it will not tolerate a sloppy approach quite as kindly.',
    stats: { speed: 2, handling: 4, ease: 4 },
    livery: '#1d2b3a',
    accent: '#e0a838',
    callsign: 'Courier eight papa',
    // A courier carries a load, not a parcel: three crates a sortie.
    stores: 3,
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.08,
      bodyLength: 1.06,
      halfSpan: 5.3,
      rootChord: 1.72,
      tipChord: 0.94,
      sweep: 0.42,
      dihedral: 0.4,
      wingY: -0.42, // low wing
      wingZ: -0.9,
      struts: false,
      retractable: true,
      main: { x: 1.5, y: -1.5, z: 0.5 },
      power: { kind: 'prop', count: 1, propRadius: 1.15, z: -2.7 },
      // 10 cm higher and 35 cm nearer the windscreen than the trainer's seat
      // (the Courier's cabin runs further forward): the sill's frame cut the
      // view 3.5 degrees under the horizon, where a 3-degree approach puts
      // the runway; the cowl drops 9 degrees away now (wave-8 cockpit check).
      eye: [-0.24, 0.537, -0.37],
      /*
       * Drawing only (models/courier.js); the flight model reads none of
       * these. The tail was the trainer's, 0.9 m further forward than the
       * body now ends, and the tyres were the trainer's 0.62 m ones.
       */
      hZ: 3.8,
      hRootChord: 0.95,
      finZ: 3.35,
      finRootChord: 1.3,
      finHeight: 0.85,
      finSweep: 0.7,
      wheelR: { nose: 0.19, main: 0.23 },
    },
    aero: {
      ...TRAINER_AERO,
      mass: 1560,
      wingArea: 16.9,
      wingSpan: 11.6,
      chord: 1.5,
      Ixx: 2500,
      Iyy: 3500,
      Izz: 1850,
      CL0: 0.22,
      CD0: 0.031,
      k: 0.050,
      alphaStall: 0.28,
      Clda: 0.082,
      Clp: -0.48,
      thrustMax: 5400,
      fuelCapacity: 340,
      fuelBurnMax: 0.021,
      maxGearSpeed: 88,
      vne: 104,
      ceiling: 18500, // service ceiling, ft (a Bonanza's); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  {
    id: 'meridian',
    name: 'Meridian 220',
    // The drawn aeroplane from above, metres, for the airfield's stand fitting
    // (airport-layout.js typeSize). Measured off the civil team's redrawn
    // model; tests/features/airport.mjs holds it to the drawing.
    plan: { nose: -7.71, tail: 14.44, span: 29.24 },
    class: 'Airliner',
    blurb:
      'Forty seats, two engines and a lot of momentum. Think three miles ahead of it, start everything ' +
      'early, and it is the most satisfying thing here to land well.',
    stats: { speed: 4, handling: 2, ease: 2 },
    livery: '#f4f6f8',
    accent: '#12508c',
    callsign: 'Meridian four two zero',
    shape: {
      ...TRAINER_SHAPE,
      scale: 2.05,
      bodyLength: 1.35,
      bodyRadius: 1.15,
      halfSpan: 6.4,
      rootChord: 2.1,
      tipChord: 0.72,
      sweep: 2.55, // swept wing: 22 degrees at the leading edge
      dihedral: 0.5,
      wingY: -0.5,
      wingZ: -0.2,
      struts: false,
      retractable: true,
      /*
       * The tail, wheels and engines below are drawing-only (models/
       * meridian.js); the flight model reads none of them.
       *
       * The engines were y -1.5, radius 0.6: the bottom of each nacelle
       * 0.6 shape units BELOW the main wheels' contact point, 1.36 m under
       * the runway at this scale. They now hang 0.82 m clear of it, and a
       * banked touchdown scrapes the wing tip (14.8 degrees) before the
       * nacelle (15.4) — the order the wing-strike check assumes.
       *
       * The fin and tailplane sit 0.55 further aft than that commit put
       * them, on the end of a body that is slimmer and so longer before
       * its belly meets the tail-strike line (see models/meridian.js).
       */
      hSpan: 2.3,
      hRootChord: 1.15,
      hZ: 5.4,
      finHeight: 2.2,
      finRootChord: 1.9,
      finSweep: 1.45,
      finZ: 4.7,
      main: { x: 1.35, y: -1.5, z: 0.9 },
      nose: { x: 0, y: -1.42, z: -1.7 },
      wheelR: { nose: 0.17, main: 0.26 },
      gearStiffness: 1.7,
      power: { kind: 'jet', count: 2, x: 2.8, y: -0.76, z: 0.1, radius: 0.34, length: 0.75 },
      canopy: 'airliner',
      // 8.6 cm lower and 2 cm nearer the glass than first placed: the eye sat
      // above the windscreen's top at the captain's seat (2.5 degrees of sky);
      // 13.5 of sky and 11.5 of nose-drop now (the wave-8 cockpit check).
      // 15 cm nearer gave 14.5 of nose-drop but put the screens wholly under
      // the bottom of the default view (cockpits.mjs holds them in it).
      eye: [-0.3, 0.258, -1.51],
    },
    aero: {
      ...TRAINER_AERO,
      mass: 16500,
      wingArea: 78,
      wingSpan: 26.2,
      chord: 3.0,
      Ixx: 210000,
      Iyy: 420000,
      Izz: 160000,
      CL0: 0.20,
      CLa: 5.2,
      alphaStall: 0.26,
      CD0: 0.023,
      k: 0.044,
      CYb: -0.42,
      Cmalpha: -1.3,
      Cmq: -24.0,
      Cmde: -0.9,
      Clb: -0.12,
      Clp: -0.62,
      Clda: 0.046, // heavy in roll
      Cnb: 0.11,
      Cnr: -0.16,
      Cndr: 0.011,
      thrustMax: 60000,
      fuelCapacity: 5200,
      fuelBurnMax: 0.62,
      gearDragArea: 2.4,
      maxGearSpeed: 105,
      vne: 168,
      ceiling: 37000, // service ceiling, ft (a 50-seat regional jet's); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  {
    id: 'vanguard',
    name: 'Vanguard F-1',
    class: 'Fighter',
    blurb:
      'Enormous thrust, a wing built for speed rather than comfort, and a roll rate that will surprise ' +
      'you. Wonderful to throw around, unforgiving if you get slow.',
    stats: { speed: 5, handling: 5, ease: 1 },
    livery: '#6d7480',
    accent: '#22303f',
    callsign: 'Vanguard zero one',
    // A fighter is not a bomb truck. Two, and make them count.
    stores: 2,
    // The drawn aeroplane from above, for the airfield (see extra/index.js):
    // the shape's proportions put its nose 3 m inside the drawn one.
    plan: { nose: -7.62, tail: 6.49, span: 9.9 },
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.22,
      bodyLength: 1.45,
      bodyRadius: 0.86,
      halfSpan: 3.5,
      rootChord: 3.0,
      tipChord: 0.8,
      sweep: 2.3,
      dihedral: -0.1, // slight anhedral
      wingY: -0.28,
      wingZ: 0.15,
      wingRootX: 0.45,
      struts: false,
      retractable: true,
      hSpan: 1.5,
      hRootChord: 1.2,
      hZ: 2.9,
      finHeight: 1.5,
      finRootChord: 1.7,
      finSweep: 1.2,
      finZ: 2.2,
      // Tall gear, and the mains well aft. With the short legs it had, the
      // tail hit the ground at 14.6 degrees — before the wing had enough
      // angle to fly — so it could rotate but never unstick. Long legs are
      // why real carrier-capable fighters look like they are on stilts.
      main: { x: 1.1, y: -1.74, z: 0.9 },
      nose: { x: 0, y: -1.69, z: -1.5 },
      wheelR: { nose: 0.26, main: 0.3 },
      gearStiffness: 1.3,
      power: { kind: 'jet', count: 1, x: 0, y: -0.1, z: 2.9, radius: 0.6, length: 1.5, afterburner: true },
      canopy: 'bubble',
      eye: [0, 0.36, -0.62],
    },
    aero: {
      ...TRAINER_AERO,
      // A clean delta could not unstick inside 1,100 m: at the runway end it
      // was still below its own stalling speed. Real fighters solve that with
      // leading-edge slats and blown flaps, so this one has them — a higher
      // zero-alpha lift and a bigger wing. It still needs the most runway of
      // the five, which is the right answer.
      // Sized so it flies off at about 12 degrees of alpha. At the previous
      // wing loading it needed 18 degrees to lift its own weight, and it
      // strikes its tail at 16 — so it would rotate, sit there, and run off
      // the end. Lighter, a bigger wing and more lift at zero alpha fixes it
      // properly rather than by making the runway longer.
      mass: 7200,
      wingArea: 32,
      wingSpan: 9.9,
      chord: 3.4,
      Ixx: 46000,
      Iyy: 100000,
      Izz: 13000,
      CL0: 0.30,
      CLa: 4.0, // low aspect ratio: shallower lift curve, higher stall angle
      alphaStall: 0.45,
      CD0: 0.021,
      k: 0.108,
      CYb: -0.36,
      // "Agile" was taken too literally here: weak pitch stiffness, light
      // pitch damping and almost no weathercock stability together made it
      // wallow and then diverge — it would not hold an attitude hands-off,
      // which is not agility, it is just unflyable. Stiffness and damping are
      // back to sane values; the agility now comes from where it belongs, the
      // control power (Cmde, Clda), which is still far above the trainer's.
      Cmalpha: -0.98,
      Cmq: -19.0,
      Cmde: -1.15,
      Clb: -0.075,
      Clp: -0.58,
      Clda: 0.150, // still twice the trainer's roll authority
      Cnb: 0.115,
      Cnr: -0.19,
      Cndr: 0.012,
      thrustMax: 62000,
      fuelCapacity: 3200,
      fuelBurnMax: 0.95,
      // It could not be slowed to its own approach speed: at idle, gear and
      // full flap it still sat 20 knots fast and simply floated down the
      // runway. A fast jet's undercarriage and boards are enormous — this is
      // three times what it had, and it can now be flown at approach speed.
      gearDragArea: 3.4,
      maxGearSpeed: 128,
      vne: 300,
      ceiling: 59000, // service ceiling, ft (a Mirage 2000's); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  {
    id: 'osprey',
    name: 'Osprey CV',
    class: 'Carrier',
    blurb:
      'Built to be flown onto a moving deck: huge flaps, a very low approach speed and undercarriage ' +
      'you would struggle to break. Lands shorter than anything else here.',
    stats: { speed: 3, handling: 4, ease: 3 },
    livery: '#3a4854',
    accent: '#d8d2c4',
    callsign: 'Osprey two one',
    stores: 2,
    plan: { nose: -6.9, tail: 5.91, span: 13.2 },
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.28,
      bodyLength: 1.28,
      bodyRadius: 0.98,
      halfSpan: 4.3,
      rootChord: 2.3,
      tipChord: 1.0,
      sweep: 1.0,
      dihedral: 0.18,
      wingY: 0.55, // shoulder wing
      wingZ: -0.3,
      wingRootX: 0.55,
      struts: false,
      retractable: true,
      hSpan: 1.9,
      hRootChord: 1.15,
      hZ: 3.0,
      finHeight: 1.7,
      finRootChord: 1.6,
      finSweep: 0.9,
      finZ: 2.4,
      main: { x: 1.35, y: -1.5, z: 0.55 },
      nose: { x: 0, y: -1.45, z: -1.45 },
      wheelR: { nose: 0.3, main: 0.34 },
      gearStiffness: 2.6, // the whole point of a naval undercarriage
      hook: true,
      power: { kind: 'jet', count: 1, x: 0, y: -0.12, z: 2.95, radius: 0.66, length: 1.6 },
      canopy: 'bubble',
      eye: [0, 0.38, -0.55],
    },
    aero: {
      ...TRAINER_AERO,
      // The one that is supposed to land shorter than anything else, so it
      // gets the wing to do it: at the old loading it needed 20 degrees of
      // alpha to unstick, which is both past its stalling angle and past the
      // angle at which the tail hits the ground.
      mass: 8800,
      wingArea: 40,
      wingSpan: 13.2,
      chord: 2.8,
      Ixx: 34000,
      Iyy: 74000,
      Izz: 11000,
      CL0: 0.40, // big high-lift devices
      CLa: 4.6,
      alphaStall: 0.35,
      CD0: 0.030,
      k: 0.076,
      CYb: -0.34,
      Cmalpha: -0.95,
      Cmq: -17.0,
      Cmde: -0.95,
      Clb: -0.10,
      Clp: -0.50,
      Clda: 0.105,
      Cnb: 0.095,
      Cnr: -0.14,
      Cndr: 0.011,
      thrustMax: 52000,
      fuelCapacity: 2600,
      fuelBurnMax: 0.58,
      gearDragArea: 1.4,
      maxGearSpeed: 115,
      vne: 220,
      ceiling: 42000, // service ceiling, ft (an A-7's); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  /* ------------------------------------------------------------------ *
   * The storm penetrator.
   *
   * Built on the real hurricane-hunter idea: a heavy four-engine turboprop
   * with a spar strong enough to be flown deliberately into weather that
   * would take anything else apart. `stormProof` means exactly one thing —
   * the airframe does not fail from tornado loads. It does not mean the
   * tornado ignores it.
   *
   * That distinction is the whole point of the aeroplane. The wind field is
   * unchanged, and because this thing is big and slow it gets thrown about
   * *harder* than the trainer would: more surface for the gust to push on and
   * far more inertia to stop once it is moving. So you survive the core, and
   * you will not enjoy it.
   * ------------------------------------------------------------------ */
  {
    id: 'tempest',
    name: 'Tempest WR-4',
    // The drawn aeroplane from above, metres, for the airfield's stand fitting
    // (airport-layout.js typeSize). Measured off the civil team's redrawn
    // model; tests/features/airport.mjs holds it to the drawing.
    plan: { nose: -7.63, tail: 11.99, span: 25.97 },
    class: 'Tourer',
    blurb:
      'A twin-turboprop weather-research aeroplane with a reinforced spar, flown on purpose into the ' +
      'things everyone else flies around. A tornado cannot break it — but it is heavy and slab-sided, ' +
      'so getting close throws you about far worse than it would a light single. Survivable, not comfortable.',
    stats: { speed: 3, handling: 2, ease: 3 },
    livery: '#243a4e',
    accent: '#ff7a1a',
    callsign: 'Tempest research one',
    stores: 2,
    /** The airframe does not fail from tornado loads. Nothing else changes. */
    stormProof: true,
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.75,
      bodyLength: 1.3,
      bodyRadius: 1.1,
      halfSpan: 6.8,
      rootChord: 2.0,
      tipChord: 1.0,
      sweep: 0.5,
      dihedral: 0.55,
      wingY: 0.62, // high wing, as the survey aeroplanes have
      wingZ: -0.6,
      struts: false,
      retractable: true,
      /*
       * Tail, tyres and propellers below are drawing-only (models/
       * tempest.js). The tail sat 2.4 m further forward than the body now
       * ends; the tyres were 1.3 m across; the propellers 5.1 m, which is
       * a Q400's size on an aeroplane two-thirds as long. 4.55 m now, four
       * blades, hub slung under the wing at y 0.5: 0.93 m clear of the
       * runway and 1.17 m of the cabin side.
       *
       * The fin and tailplane are 0.6 further aft than that, on a body that
       * now runs to the tail-strike line's limit (models/tempest.js).
       */
      hSpan: 2.5,
      hRootChord: 1.15,
      hZ: 5.4,
      finHeight: 1.65,
      finRootChord: 1.55,
      finSweep: 0.8,
      finZ: 4.95,
      main: { x: 1.2, y: -1.35, z: 0.8 },
      nose: { x: 0, y: -1.3, z: -1.6 },
      wheelR: { nose: 0.2, main: 0.27 },
      gearStiffness: 1.6,
      /*
       * Two propellers, wing-mounted, in nacelles at x = 2.6.
       *
       * The note that used to sit here claimed the model "draws one or two",
       * and it was wrong: `power.count` was read only by the JET branch, so
       * this twin rendered as a single propeller on the nose and the nacelle
       * fields below were dead data. The claim was checked against jets and
       * generalised to propellers without being tested — which is worse than
       * saying nothing, because it made the bug look like a considered
       * decision. The propeller branch reads `count` now, and this really is
       * a twin.
       */
      // propRadius stays: specFor() copies it into rotorRadius for every
      // type, and the flight spec is kept byte-identical. drawRadius is the
      // propeller models/tempest.js actually draws.
      power: { kind: 'prop', count: 2, propRadius: 1.45, drawRadius: 1.3, z: -2.2, x: 2.6, y: 0.5, radius: 0.36, length: 1.1 },
      canopy: 'cabin',
      eye: [-0.28, 0.42, -1.1],
    },
    aero: {
      ...TRAINER_AERO,
      mass: 13500,
      wingArea: 74,
      wingSpan: 24.0,
      chord: 3.1,
      Ixx: 170000,
      Iyy: 330000,
      Izz: 130000,
      CL0: 0.26,
      CLa: 5.0,
      alphaStall: 0.29,
      CD0: 0.030,
      k: 0.045,
      CYb: -0.52, // slab-sided: the gust has a lot to push against
      Cmalpha: -1.4,
      Cmq: -26.0,
      Cmde: -0.85,
      Clb: -0.13,
      Clp: -0.60,
      Clda: 0.040, // heavy in roll, so a gust takes a while to undo
      Cnb: 0.12,
      Cnr: -0.18,
      Cndr: 0.012,
      thrustMax: 42000,
      fuelCapacity: 4200,
      fuelBurnMax: 0.5,
      gearDragArea: 2.0,
      maxGearSpeed: 110,
      vne: 175,
      ceiling: 28300, // service ceiling, ft (a P-3 Orion's, the hurricane hunter it is built on); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  /* ------------------------------------------------------------------ *
   * The flying wing.
   *
   * Asked for as "the B2". It is deliberately not one: an original stealth
   * bomber shape rather than a copy of an aircraft in current service, which
   * keeps this game's everything-here-is-ours licence intact. What makes it
   * interesting to fly is the same thing that makes the real ones interesting
   * — no tail at all. Directional stability comes from the wing alone, so Cnb
   * is tiny and it hunts in yaw unless the damper is doing its job.
   * ------------------------------------------------------------------ */
  {
    id: 'nightjar',
    name: 'Nightjar B-2',
    class: 'Fighter',
    classLabel: 'Bomber', // what the cards say (a flying-wing bomber); class stays the flight model's
    blurb:
      'A flying wing with no tail at all. Enormous range, almost no directional stability, and a yaw '
      + 'damper working quietly the whole time. Smooth hands, or it will wander.',
    stats: { speed: 4, handling: 2, ease: 2 },
    livery: '#2b2f35',
    accent: '#6f7681',
    callsign: 'Nightjar zero two',
    military: true,
    /*
     * How many stores it carries. A bomber's whole point is that it does not
     * come all this way to drop one thing: three runs at the range is three
     * goes at judging a release, which is how the skill is actually learned.
     */
    stores: 3,
    plan: { nose: -6.4, tail: 6.67, span: 33.5 },
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.95,
      /*
       * Built as a flying wing rather than as a body with wings on it — see
       * flyingWingPlanform() in model.js. These five numbers are the whole
       * shape: how far the apex is ahead of the origin, how far the centre
       * trailing edge is behind it, the tangent of the leading-edge sweep,
       * the chord left at the tip, and how deep the centre section is.
       *
       * 33 degrees of sweep and a length about four tenths of the span, which
       * is a B-2 to within a few per cent.
       */
      flyingWing: true,
      fwNose: 4.3,
      fwTail: 2.6,
      fwSweep: 0.649,
      fwTipChord: 1.35,
      fwThick: 1.5,
      bodyLength: 0.72,
      bodyRadius: 0.78,
      halfSpan: 8.6,
      rootChord: 4.4,
      tipChord: 0.9,
      sweep: 3.6,
      // No dihedral, and the wing is the aeroplane: it sits on the datum.
      dihedral: 0,
      wingRootX: 0,
      wingY: 0,
      wingZ: 0,
      struts: false,
      retractable: true,
      hSpan: 0.2,
      hRootChord: 0.2,
      hZ: 2.2,
      finHeight: 0.05,
      finRootChord: 0.1,
      finSweep: 0.02,
      finZ: 2.0,
      /*
       * It has to stand on its wheels.
       *
       * Shortening these to suit a wing that is only two and a half metres
       * thick left the airframe's own nose point lower than the nose wheel,
       * so the aeroplane pitched onto its face the instant it was put on the
       * runway: the Weapons Range mission failed at one and a half
       * thousandths of a second, every time, before anyone touched anything.
       * Long legs and a wide track, which is what a B-2 has anyway.
       */
      main: { x: 2.2, y: -1.3, z: 0.9 },
      nose: { x: 0, y: -1.3, z: -2.6 },
      wheelR: { nose: 0.26, main: 0.34 },
      gearStiffness: 1.4,
      power: { kind: 'jet', count: 2, x: 2.2, y: -0.2, z: -0.4, radius: 0.5, length: 1.0 },
      canopy: 'wing',
      // You sit almost on the leading edge of a flying wing, not amidships.
      eye: [-0.2, 0.46, -2.5],
    },
    aero: {
      ...TRAINER_AERO,
      mass: 9800,
      wingArea: 96,
      wingSpan: 33.5,
      chord: 3.4,
      Ixx: 120000,
      Iyy: 180000,
      Izz: 260000,
      CL0: 0.14,
      CLa: 4.4,
      alphaStall: 0.24,
      CD0: 0.015,
      k: 0.036,
      CYb: -0.18,
      Cmalpha: -0.7,
      Cmq: -14.0,
      Cmde: -0.7,
      Clb: -0.06,
      Clp: -0.5,
      Clda: 0.055,
      Cnb: 0.022,
      Cnr: -0.05,
      Cndr: 0.006,
      thrustMax: 40000,
      fuelCapacity: 6200,
      fuelBurnMax: 0.4,
      gearDragArea: 1.6,
      maxGearSpeed: 130,
      vne: 235,
      ceiling: 50000, // service ceiling, ft (the B-2's); above it the air thins faster (physics.js ceilingFactor)
    },
  },

  /* ------------------------------------------------------------------ *
   * The helicopter.
   *
   * Asked for as its own game; built as an airframe instead, because the
   * 6-DOF body was already right and the only thing genuinely missing was a
   * thrust vector that points up out of the machine rather than forward out
   * of the nose. Collective is the throttle, cyclic is the stick you already
   * have, and the tail rotor is the rudder.
   *
   * The wing is deliberately tiny with almost no lift curve: this thing must
   * not fly when the rotor stops, and a stub wing generating lift would let it
   * glide, which is the one thing a helicopter must not do.
   * ------------------------------------------------------------------ */
  {
    id: 'harrier',
    name: 'Skyhook H-3',
    class: 'Helicopter',
    blurb:
      'Hovers, which nothing else here does. The lever is the collective and the stick the cyclic (Shift, Ctrl and W A S D '
      + 'on a keyboard, Q and E the pedals); the stability assist holds the height and levels her out when you let go. It will not '
      + 'glide — that and the hover are the same fact.',
    stats: { speed: 2, handling: 3, ease: 2 },
    livery: '#2f4a63',
    accent: '#f0a020',
    callsign: 'Skyhook three',
    // A helicopter can hold still over the spot, so it gets plenty.
    stores: 4,
    // The rotor disc, not the stub wing the shape's span is.
    plan: { nose: -5.12, tail: 6.72, span: 10.49 }, // civil redraw: tail 1.0 m longer
    shape: {
      ...TRAINER_SHAPE,
      scale: 1.25,
      bodyLength: 1.15,
      bodyRadius: 1.05,
      // A stub wing, because the model needs something to hang the gear from.
      halfSpan: 1.5,
      rootChord: 1.0,
      tipChord: 0.6,
      sweep: 0.1,
      dihedral: 0.05,
      wingY: -0.2,
      wingZ: 0.2,
      struts: false,
      retractable: false,
      hSpan: 1.2,
      hRootChord: 0.6,
      hZ: 3.6,
      finHeight: 1.3,
      finRootChord: 0.9,
      finSweep: 0.3,
      finZ: 3.4,
      main: { x: 1.15, y: -1.35, z: 0.55 },
      nose: { x: 0, y: -1.3, z: -1.0 },
      wheelR: { nose: 0.24, main: 0.28 },
      gearStiffness: 1.1,
      // `rotor` is what switches the flight model over. `propRadius` is the
      // flight model's rotorRadius; `y` is only where the hub is drawn
      // (models/skyhook.js) — it was 1.6, which stood the hub 3.7 m off
      // the ground on a 2.9 m class of machine.
      power: { kind: 'prop', count: 1, rotor: true, propRadius: 4.2, z: 0.1, y: 1.28 },
      canopy: 'cabin',
      eye: [-0.22, 0.4, -0.9],
    },
    aero: {
      ...TRAINER_AERO,
      mass: 2200,
      // A token wing area. It must not be able to glide.
      wingArea: 3.0,
      wingSpan: 3.6,
      chord: 0.9,
      Ixx: 4200,
      Iyy: 6000,
      Izz: 3000,
      CL0: 0.0,
      CLa: 0.6,
      alphaStall: 0.6,
      CD0: 0.09,
      k: 0.09,
      CYb: -0.36,
      Cmalpha: -0.45,
      Cmq: -12.0,
      Cmde: -0.62,
      Clb: -0.05,
      Clp: -0.42,
      Clda: 0.065,
      Cnb: 0.045,
      Cnr: -0.09,
      Cndr: 0.022, // a tail rotor has a great deal of yaw authority
      /*
       * The three rotor arms, solved backwards from the rates the machine is
       * meant to fly at rather than guessed.
       *
       * They were 1.1 / 0.85 / 0.9 (the defaults in specFor below) and they
       * were three to four times too large. Measured on the unmodified build,
       * full deflection held for three seconds in a hover: 206 deg/s of roll,
       * 165 deg/s of pitch, 197 deg/s of yaw. A real light helicopter does
       * about 70, 45 and 65. On a keyboard, where the input is bang-bang, a
       * 0.2 s tap of the roll key bought FORTY-THREE degrees of bank, which
       * is not a hover, it is a crash with a delay on it.
       *
       * arm = rate * damping * axis inertia / (0.675 * m * g), with the
       * damping constants from rotor-assist.js. Change a number there and
       * describeRotorFeel() will tell you what these now produce.
       */
      rotorPitchArm: 0.33, // 45 deg/s
      rotorRollArm: 0.45, // 69 deg/s
      rotorYawArm: 0.79, // 65 deg/s
      rotorDrag: 260,
      thrustMax: 1,
      fuelCapacity: 420,
      fuelBurnMax: 0.035,
      gearDragArea: 0.2,
      maxGearSpeed: 200,
      vne: 140,
      ceiling: 23000, // service ceiling, ft (an H125's); above it the air thins faster (physics.js ceilingFactor)
    },
  },
];

/*
 * And the ones added since, from ./extra/. Appended here rather than written
 * into the array above so that adding an aeroplane is a new file, not an
 * edit to this one.
 */
AIRCRAFT.push(...extraAircraft({ TRAINER_SHAPE, TRAINER_AERO, roster: AIRCRAFT }).filter((t) => !HIDDEN_AIRCRAFT.has(t.id)));
/*
 * (The filter: the thankdapro copy of the game has no T-Pose Harrison and no
 * Air Massimo — core/edition.js. Leaving them out of the roster itself takes
 * them out of the hangar, the picker, the traffic and every list built from
 * this one; elsewhere HIDDEN_AIRCRAFT is empty and nothing changes.)
 */

export const DEFAULT_AIRCRAFT_ID = 'skylark';

/** Is this type a helicopter — a rotor instead of a wing? The one test every feature should ask. */
export function isHelicopter(type) {
  if (!type) return false;
  if (type.shape && type.shape.power && type.shape.power.rotor) return true;
  return /heli|rotor/.test(String(type.class || '').toLowerCase());
}

export function getAircraft(id) {
  const found = AIRCRAFT.find((a) => a.id === id);
  if (found) return found;
  // Hidden on this copy (core/edition.js): a saved pick of one is the trainer, quietly — it is expected, not a bug.
  if (HIDDEN_AIRCRAFT.has(id)) return AIRCRAFT[0];
  /*
   * Falling back to the trainer is right for a stale saved setting, but it
   * must not be silent. A mission asking for an aeroplane that does not exist
   * quietly flew you round an erupting volcano in a Skylark instead of the
   * fighter, and nothing anywhere said so — it simply felt wrong to fly.
   */
  if (id) console.warn(`No aircraft "${id}" — falling back to ${AIRCRAFT[0].id}.`);
  return AIRCRAFT[0];
}

/**
 * The roster type a type is a version of (a secret plane, ./extra/secret.js:
 * `variantOf`), or its own id. For the few places that key a behaviour on a
 * type id — the airliners' take-off flap, an escape profile — so a version of
 * an aeroplane behaves like it.
 */
export function baseTypeId(typeOrId) {
  const t = typeof typeOrId === 'string' ? AIRCRAFT.find((a) => a.id === typeOrId) : typeOrId;
  if (!t) return typeof typeOrId === 'string' ? typeOrId : null;
  return t.variantOf || t.id;
}

/** The full flight-model spec for one aeroplane. */
export function specFor(id) {
  const t = getAircraft(id);
  return {
    ...t.aero,
    // Whether there is actually a propeller out front. Engine torque, P-factor
    // and the corkscrewing slipstream are all propeller effects — a turbofan
    // has none of them, and applying them anyway rolled the jets off on their
    // own with the stick centred.
    propeller: t.shape.power.kind === 'prop' && !t.shape.power.rotor,
    /*
     * A rotor instead of a wing. The flight model reads this to add thrust
     * along the body's up axis; everything else about the 6-DOF body is
     * unchanged, which is why a helicopter costs one branch rather than a
     * second physics engine.
     */
    rotor: !!t.shape.power.rotor,
    rotorDrag: t.aero.rotorDrag || 0,
    // How much moment the disc makes per unit of stick, as a fraction of the
    // machine's own weight times a lever arm. Tuned by feel, then measured.
    rotorPitchArm: t.aero.rotorPitchArm || 1.1,
    rotorRollArm: t.aero.rotorRollArm || 0.85,
    rotorYawArm: t.aero.rotorYawArm || 0.9,
    /*
     * The disc, as a drag plate.
     *
     * Needed because a rotor going straight up or straight down is a fifty-
     * square-metre board and nothing modelled that. The model drew its radius
     * from here already; the flight model never asked for it.
     */
    rotorRadius: (t.shape && t.shape.power && t.shape.power.propRadius) || 4.2,
    /*
     * The rest of the rotor, for the air model in rotor-assist.js (rotorAir)
     * and the models: where the hub is (metres above the CG), which way it
     * turns seen from above (+1 anticlockwise, the American way; -1 the
     * French/Russian way), how many blades, how fast, and where the
     * retreating blade stalls (m/s; the Skyhook's ROTOR_TUNE.stallAt when a
     * type does not say). `tandem` is the Chinook: two rotors, counter-
     * rotating, no tail rotor and no torque to hold.
     */
    rotorHubY: ((t.shape.power && t.shape.power.y) ?? 1.3) * (t.shape.scale || 1),
    rotorDir: (t.shape.power && t.shape.power.dir) || 1,
    rotorBlades: (t.shape.power && t.shape.power.blades) || 4,
    rotorHz: (t.shape.power && t.shape.power.hz) || 6.5,
    rotorTandem: !!(t.shape.power && t.shape.power.tandem),
    rotorStallAt: t.aero.rotorStallAt || 0,
    // A yaw damper, which is what a real swept-wing jet has and a light single
    // does not. Without one the fighter's Dutch roll sits at a damping ratio
    // of about 0.06 — it wallows from wingtip to wingtip and never settles.
    // This is not a cheat to paper over the aerodynamics; it is the piece of
    // equipment the aerodynamics makes necessary.
    yawDamper: t.shape.power.kind === 'jet',
    /*
     * The engine's idle, as a fraction of full power: 0.18 for every type
     * that does not say (what physics.js always had). A big high-bypass
     * turbofan idles at a twentieth of its thrust, and at 0.18 the C-17's
     * four (aircraft/extra/c17.js: 102 kN) pushed 21 kN against brakes that
     * are a viscous 3 kN per metre a second a wheel, so it crept down the
     * runway at 3.4 m/s with the brakes full on and never counted as
     * stopped. physics.js reads it in the three places the idle lives.
     */
    idleRpm: Number.isFinite(t.aero.idleRpm) ? t.aero.idleRpm : 0.18,
    // The pilot's levers this type really has (systems.js): reversers on the
    // airliners and heavies, spoilers / a speedbrake on those and the fast
    // jets, neither on the light aeroplanes or the helicopters.
    reversers: hasReversers(t),
    spoilers: hasSpoilers(t),
    ...pointsFor(t.shape, t.aero),
  };
}

/**
 * Speeds worth quoting in the hangar, worked out from the aerodynamics rather
 * than written down beside them — so they cannot be wrong.
 */
export function performanceFor(id) {
  const t = getAircraft(id);
  const a = t.aero;
  const W = a.mass * 9.80665;
  const rho = 1.225;
  const clean = a.CL0 + a.CLa * a.alphaStall;
  const landing = clean + (a.flapCL == null ? 0.9 : a.flapCL * 1.45); // full flap
  const vs = (cl) => Math.sqrt((2 * W) / (rho * a.wingArea * cl));
  const kt = (ms) => Math.round(ms * 1.94384);
  return {
    stallClean: kt(vs(clean)),
    stallLanding: kt(vs(landing)),
    vne: kt(a.top || a.vne),
    thrustToWeight: +(a.thrustMax / W).toFixed(2),
    // The published service ceiling (feet) the physics fades the air above; null when a type has none.
    ceilingFt: Number.isFinite(a.ceiling) && a.ceiling > 0 ? a.ceiling : null,
    // Still-air endurance at full power, which is the pessimistic case.
    enduranceMin: Math.round(a.fuelCapacity / a.fuelBurnMax / 60),
  };
}
