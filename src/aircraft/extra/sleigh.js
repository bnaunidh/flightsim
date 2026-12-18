/** Santa's sleigh: the roster entry and its flight law (this is in the first load; the notes are in ../models/sleigh.js). */
import { speedOfSound } from '../reheat.js';

export const SLEIGH_MACH = 17;
const MASS = 1400;
const c3 = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * The team's pull, newtons along the nose (negative: holding back). Rolling and slow, all of it; flying, it is along
 * the way the sleigh is GOING (cap() adds it to the velocity): at 30 g a nose two degrees off the path would
 * otherwise out-push the wing.
 */
function pull(ac, mach) {
  ac._sa = 0;
  if (!ac.engineOn) return 0;
  const a = speedOfSound(ac.pos.y);
  const gain = 8 + 18 * mach;
  const want = Math.max(18 * c3((ac.rpm - 0.18) / 0.82, 0, 1) ** 3, ac.onGround ? 0 : 0.085);
  const acc = Math.min(c3((want - mach) * a * 0.5, -gain, gain), (SLEIGH_MACH - mach) * a * 20);
  const along = ac.onGround ? 0 : c3((mach * a - 20) / 30, 0, 1);
  ac._sa = acc * along;
  return MASS * acc * (1 - along);
}

/** Never over Mach 17 through the air: with `V` as it is measured, without it after the forces (`dt` s). */
function cap(ac, V, dt) {
  const v = ac.vel;
  const w = ac._sw || (ac._sw = v.clone());
  const lim = SLEIGH_MACH * speedOfSound(ac.pos.y);
  if (V === undefined) {
    V = v.add(w).length();
    if (ac._sa && V > 1) V = v.multiplyScalar(1 + (ac._sa * dt) / V).length();
    if (V > lim) v.multiplyScalar(lim / V);
    v.sub(w);
    const sink = -2.5 - Math.max(0, V - 24) * 4;
    if (v.y < sink) v.y = sink;
  } else {
    w.copy(ac._airRel).sub(v);
    if (V > lim) v.copy(ac._airRel.multiplyScalar(lim / V)).sub(w);
  }
  return Math.min(V, lim);
}

export const TYPES = (base) => [
  {
    id: 'sleigh',
    name: 'Santa’s Sleigh',
    class: 'Sleigh',
    category: 'special',
    unarmed: true,
    cockpit: 'sleigh',
    blurb: 'A red sleigh on brass runners, a sack of presents and eight reindeer. The throttle is how hard the team pulls: a trot down the runway, then up to Mach 17 and not a knot more.',
    stats: { speed: 5, handling: 3, ease: 5 },
    livery: '#a3161c',
    accent: '#c9a23f',
    callsign: 'Sleigh one',
    plan: { nose: -11.6, tail: 1.9, span: 2.2 },
    shape: {
      ...base.TRAINER_SHAPE,
      bodyLength: 0.5,
      halfSpan: 0.5,
      dihedral: 0,
      wingY: -0.2,
      nose: { x: 0, y: -1.16, z: -1.5 },
      hardNoseY: -0.3,
      main: { x: 0.62, y: -1.05, z: 0.9 },
      wheelR: { nose: 0.05, main: 0.05 },
      power: { kind: 'jet', count: 1, x: 0, y: 0, z: 0, radius: 0.1, length: 0.1 },
      canopy: 'none',
      eye: [0, 0.75, 0.35],
    },
    aero: {
      ...base.TRAINER_AERO,
      mass: MASS,
      wingArea: 24,
      wingSpan: 8,
      alphaStall: 0.34,
      CD0: 0.035,
      touchdownMax: 60,
      thrustMax: 14000,
      fuelBurnMax: 0.004,
      gearDragArea: 0,
      maxGearSpeed: 7300,
      vne: 7300,
      top: 5785,
      ceiling: 70000,
      qMax: 900,
      pull,
      cap,
    },
  },
];
