/**
 * SR-71 Blackbird and B-52H Stratofortress (owner, 2026-11-27: "add a sr71
 * blackhawk and b-52"). Drawn in src/fleet/extra/sr71.js and b52.js, where
 * the notes are; this is the roster entry only (it is in the first load).
 */
import { AIRLINER_GEOMETRY, planFrom, shapeFrom } from './airliners.js';
import { geometryFrom, jet } from './jets.js';

/** B-52H: 48.5 m long, 56.4 m span; bicycle gear (front and rear trucks), outriggers near the tips. */
export const B52_GEOMETRY = geometryFrom({
  span: 56.39,
  body: { noseZ: -24.3, length: 48.5, R: 1.45, T: 2.05, B: -1.95, nose: { style: 'b52', len: 6.2 }, tail: { style: 'narrow', start: 14.5 } },
  ground: -3.3,
  nose: { z: -9.8, r: 0.6 },
  main: { x: 1.3, z: 5.5, r: 0.6 },
  tip: { x: 28.2, y: 0.2 },
  wingZ: -8.0,
  engines: [
    { x: 8.95, y: -0.55, z: -3.3, r: 0.62, length: 4.6 },
    { x: 10.35, y: -0.55, z: -3.3, r: 0.62, length: 4.6 },
    { x: 16.75, y: -0.95, z: 2.7, r: 0.62, length: 4.6 },
    { x: 18.15, y: -0.95, z: 2.7, r: 0.62, length: 4.6 },
  ],
});
AIRLINER_GEOMETRY.b52 = B52_GEOMETRY;

export function TYPES(base) {
  const { TRAINER_SHAPE, TRAINER_AERO } = base;
  const G = B52_GEOMETRY;
  return [
    {
      id: 'sr71',
      name: 'SR-71 Blackbird',
      class: 'Fighter',
      classLabel: 'Recon', // what the cards say (unarmed, a spy plane); class stays the flight model's
      category: 'military',
      military: true,
      unarmed: true,
      carrier: false,
      minRunway: 2400,
      blurb:
        'The fastest jet ever built: long and black, with spikes in its engines. Climb as high as the sky goes ' +
        'and hold full throttle for over Mach 3. It has no flaps, so it lands fast, at about 155 knots — pull the ' +
        'drag chute on the roll. Two seats: you and the navigator behind.',
      stats: { speed: 5, handling: 2, ease: 1 },
      livery: '#202328',
      accent: '#2c3036',
      callsign: 'Sable two one',
      plan: { nose: -21.0, tail: 11.8, span: 16.94 },
      shape: {
        ...TRAINER_SHAPE,
        scale: 1,
        bodyLength: 3.68,
        bodyRadius: 1.2,
        halfSpan: 8.47,
        rootChord: 4.2,
        tipChord: 0.52,
        sweep: 3.0,
        dihedral: 0,
        wingY: 0,
        wingZ: 0.02,
        wingRootX: 0,
        struts: false,
        retractable: true,
        hSpan: 0.5,
        hRootChord: 0.5,
        hZ: 3.0,
        finHeight: 2.35,
        finRootChord: 1.36,
        finSweep: 0.7,
        finZ: 2.0,
        main: { x: 2.4, y: -2.6, z: 1.3 },
        nose: { x: 0, y: -2.6, z: -10.2 },
        wheelR: { nose: 0.33, main: 0.42 },
        gearStiffness: 1.3,
        power: { kind: 'jet', count: 2, x: 3.3, y: 0, z: 9.4, radius: 0.8, length: 3.0, afterburner: true },
        canopy: 'bubble',
        hook: false,
        eye: [0, 0.98, -13.5],
      },
      aero: {
        ...TRAINER_AERO,
        mass: 16000,
        wingArea: 66,
        wingSpan: 16.94,
        chord: 6.0,
        Ixx: 336000,
        Iyy: 413000,
        Izz: 77000,
        CL0: 0.1,
        CLa: 3.4,
        alphaStall: 0.23,
        flapCL: 0, // no flaps
        touchdownMax: 92, // it lands at 155 kt; the shared limit is 120
        CD0: 0.016,
        k: 0.16,
        CYb: -0.35,
        Cmalpha: -0.9,
        Cmq: -30.0,
        Cmde: -0.9,
        Clb: -0.08,
        Clp: -0.5,
        Clda: 0.11,
        Cnb: 0.12,
        Cnr: -0.17,
        Cndr: 0.011,
        idleRpm: 0.12,
        thrustMax: 90000,
        fuelCapacity: 10000,
        fuelBurnMax: 2.6,
        gearDragArea: 1.6,
        maxGearSpeed: 140,
        vne: 276,
        ceiling: 85000,
      },
    },
    {
      id: 'b52',
      name: 'B-52H Stratofortress',
      class: 'Airliner',
      classLabel: 'Bomber', // what the cards say; class stays the flight model's
      category: 'military',
      military: true,
      transport: true,
      unarmed: true,
      freighter: true,
      longHaul: true,
      minRunway: 2400,
      blurb:
        'The giant bomber: eight engines in four pods under a long drooping wing, a tall fin, and wheels in a ' +
        'line under its belly with little ones out by the wing tips. It lifts off flat, without rotating — and it ' +
        'needs a long runway.',
      stats: { speed: 3, handling: 1, ease: 2 },
      livery: '#5f666c',
      accent: '#454b50',
      callsign: 'Granite one one',
      price: 2800,
      why: 'Eight engines and a wing you can see bend',
      takeoffFlaps: 2,
      plan: planFrom(G),
      shape: shapeFrom(G, base, {
        radius: 1.45, wingRootX: 1.4, rootChord: 11.0, tipChord: 3.0, sweep: 20.0, rootY: 1.9,
        hSpan: 16.6, hRootChord: 4.6, hZ: 19.5, finHeight: 7.2, finRootChord: 8.0, finSweep: 5.5, finZ: 16.5,
        gearStiffness: 1.7,
      }),
      aero: jet(base, G, {
        // The wing's 6 degrees of incidence: it flies off level, nose down.
        CL0: 0.6, alphaStall: 0.15, CD0: 0.024, k: 0.045,
        mass: 30000, wingArea: 130, wingSpan: 56.39, chord: 6.6,
        Clda: 0.11, Cmq: -34.0,
        idleRpm: 0.12,
        thrustMax: 106000, fuelCapacity: 30000, fuelBurnMax: 1.4,
        gearDragArea: 3.8, maxGearSpeed: 125, vne: 200,
        ceiling: 50000,
      }),
    },
  ];
}
