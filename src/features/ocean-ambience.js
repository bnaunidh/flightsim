/**
 * The sea you can hear (./ocean/sea.js), on the game's own audio, after the
 * menu. This file is the wiring: where the ear is, how far the waterline is
 * from it and on which side, whether the aeroplane (or the boat) is afloat.
 *
 * THE EAR is the camera, as it is for the rest of the soundscape: parked at a
 * coastal stand, taxiing by the beach, walking on the sand, low along the
 * shore, all the same sum. The waterline is found by a ring of ground heights
 * round the ear (./ocean/maths.js shoreProbe), three times a second while it
 * is within reach and less often when it is not; not at all above 200 m, or
 * with sound off (how the game starts), when nothing here is built or run.
 *
 * No setting of its own: the sea is part of the Environment volume.
 */
import { registerExtension } from '../game/extensions.js';
import { groundHeightAt, MAP } from '../world/terrain.js';
import { Sea } from './ocean/sea.js';
import { shoreProbe, AGL_GONE } from './ocean/maths.js';

/** Seconds between the sea's updates. */
export const TICK = 0.05;

const S = {
  sea: null,
  acc: 0,
  probeT: 0,
  probe: { sea: false, dist: Infinity, dx: 0, dz: 0, calls: 0 },
  ear: { shore: Infinity, overSea: false, agl: 0, alt: 0, afloat: false, hull: 0, speed: 0, inside: false, doors: false, rpm: 0, windKts: 0, storm: 0, night: false, panTo: 0 },
  inT: 0,
  indoors: false,
  /** Probes taken and the time they took (ms), for the frame-cost check. */
  cost: { n: 0, ms: 0, calls: 0 },
};

/** The ground for the probe: the sea floor under a ship's deck, and no sea past the edge of the World Map. */
function ground(x, z) {
  if (MAP && MAP._outer && MAP._outer.past(x, z)) return 1;
  return groundHeightAt(x, z);
}

/** Where the ear is, and what is round it. Exported for the checks. */
export function listen(sim, dt) {
  const cam = sim.camera && sim.camera.position;
  if (!cam) return null;
  const ear = S.ear;
  const driving = sim.mode === 'drive';
  const boat = driving && sim.vehicle && sim.vehicle.isBoat ? sim.vehicle : null;
  const ac = driving ? null : sim.aircraft;
  const p = S.probe;

  // The waterline: three times a second near it, every 1.5 s with none in reach, never high up.
  const h = ground(cam.x, cam.z);
  const agl = cam.y - Math.max(0, h);
  S.probeT -= dt;
  if (agl > AGL_GONE + 50) {
    p.dist = Infinity;
    p.sea = h < 0;
  } else if (S.probeT <= 0) {
    const t0 = performance.now();
    shoreProbe(ground, cam.x, cam.z, p);
    S.cost.ms += performance.now() - t0;
    S.cost.n++;
    S.cost.calls += p.calls;
    S.probeT = p.dist < Infinity ? 0.33 : 1.5;
  }
  ear.shore = p.dist;
  ear.overSea = p.sea;
  ear.agl = Math.max(0, agl);
  ear.alt = Math.max(0, cam.y);
  // Which side the water is on: the bearing to it against the camera's right-hand side.
  const e = sim.camera.matrixWorld && sim.camera.matrixWorld.elements;
  ear.panTo = e ? p.dx * e[0] + p.dz * e[2] : 0;

  // Afloat: a seaplane on the water, an aeroplane ditched and floating, the boat.
  const hull = boat || (ac && (ac.onWater || ac.ditched) && !ac.crashed ? ac : null);
  ear.afloat = !!hull;
  ear.hull = hull && hull.pos ? Math.hypot(cam.x - hull.pos.x, cam.y - hull.pos.y, cam.z - hull.pos.z) : 0;
  ear.speed = boat ? Math.abs(boat.speed || 0) : hull ? hull.groundSpeed || 0 : 0;

  // Rooms: the cockpit or cabin (a door open lets the sea in), and the terminal on foot.
  S.inT -= dt;
  if (S.inT <= 0) {
    S.inT = 0.25;
    let st = null;
    try {
      st = sim.walkIn && typeof sim.walkIn.state === 'function' ? sim.walkIn.state() : null;
    } catch (err) {
      st = null;
    }
    S.indoors = !!(st && st.indoors);
  }
  const seat = !!(sim.audio.engine && sim.audio.engine.interior);
  ear.inside = seat || S.indoors;
  ear.doors = seat && !S.indoors && !!(sim.passengers && sim.passengers.doorsOpen);
  // The engine covers the sea from where the ear is: walk away from an idling aeroplane and the sea comes back.
  const heard = sim.audio.mixer.view ? sim.audio.mixer.view.gain : 1;
  ear.rpm = (ac && ac.engineOn !== false ? ac.rpm || 0 : boat ? 0.3 : 0) * Math.min(1, heard);

  const w = sim.weather || {};
  ear.windKts = w.windSpeedKts || 0;
  ear.storm = (w.cond && w.cond.storm) || 0;
  ear.night = !!w.isNight;
  return ear;
}

/** GameAudio.hush (the menus, the debrief) takes the sea with it; `unwrap` puts the original back. */
export function wrap(audio, sea) {
  const hush = audio.hush;
  audio.hush = function () {
    hush.call(this);
    sea.silence();
  };
  return () => {
    audio.hush = hush;
  };
}

registerExtension({
  id: 'ocean-ambience',
  install(sim) {
    const a = sim.audio;
    if (!a || !a.mixer) return;
    S.sea = a.sea = new Sea(a.mixer);
    S.unwrap = wrap(a, S.sea);
    S.sea.state = S;
  },
  startMode() {
    S.acc = TICK;
    S.probeT = 0;
    S.inT = 0;
  },
  stop() {
    if (S.sea) S.sea.silence();
  },
  update(sim, dt) {
    const sea = S.sea;
    if (!sea || !sim.audio.available) return;
    // Muted (how the game starts): nothing built, nothing probed. `hold` keeps it on for a check that wants the numbers.
    const muted = (sim.settings && sim.settings.muted) || sim.audio.mixer.muted;
    if (muted && !sea.hold) {
      sea.park();
      return;
    }
    if (!sea.built) sea.build();
    // Twenty times a second, not every frame: the swell is slow, and a frame should not pay for it.
    S.acc += dt;
    if (S.acc < TICK) return;
    const ear = listen(sim, S.acc);
    if (ear) sea.update(S.acc, ear);
    S.acc = 0;
  },
});
