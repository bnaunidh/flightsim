/**
 * The seam between the game and the fleet pack in `src/fleet/`.
 *
 * The pack is a set of procedurally-built aeroplanes generated from the model
 * brief — seven airframes with their own fuselage lofts, panel textures,
 * moving surfaces and breakaway sections. It is a genuinely better set of
 * models than the ones in `model.js`, and it was written against this game's
 * own vendored Three (byte-identical copy) and this game's own axis
 * convention, so it drops in rather than being ported.
 *
 * It does NOT replace `model.js`. That factory still builds anything the pack
 * does not cover, and it is still the fallback if the pack fails to load — a
 * new aeroplane arriving in types.js must not be able to break the game before
 * anyone has drawn it.
 *
 * What this file does is make the two look the same from the outside:
 *
 *   createAircraftModel({ type, livery }) -> Group with userData.update(dt, ac, weather)
 *
 * which is the whole contract the rest of the game relies on (main.js for the
 * aeroplane you fly, apron.js for the ones parked at the stands).
 */

import * as THREE from '../vendor/three.module.js';
import { createAircraftModel as createLegacyModel, glowSprite } from './model.js';
export { loadHeliModels, heliModelReady } from './model.js';
import { getAircraft, DEFAULT_AIRCRAFT_ID } from './types.js';
import { findLivery } from './liveries.js';
import { strobeLevel, blinkLevel } from '../render/flash-safety.js';
import { resolveLamps } from './systems.js';
// BLENDER MODELS: the Skyhook from tools/blender/, when it loaded.
import { blenderAircraftModel } from '../vehicles/blender-models.js';
// REAL MODELS: a downloaded airframe worn over the fleet model, when that type's file is here (real-models.js).
import { wearRealModel } from './real-models.js';
import { qualityRank } from './model-quality.js';

/**
 * The pack is loaded eagerly at module scope so there is no first-frame stall
 * the moment someone changes aeroplane. If it throws — a syntax error, a
 * missing file, an incompatible Three — we say so once and quietly carry on
 * with the models the game has always had.
 */
let fleet = null;
let fleetIds = new Set();
let fleetList = null; // the pack's live list: the Javelin joins it after the first load

let fleetError = null;
try {
  fleet = await import('../fleet/aircraft-game-bridge.js');
  const list = await import('../fleet/aircraft-fleet.js');
  fleetIds = new Set(list.aircraftIds);
  fleetList = list.aircraftIds;
} catch (e) {
  fleet = null;
  fleetError = e;
  console.warn('The fleet models could not be loaded; using the built-in ones.', e);
}

/*
 * Off by default — except for the military aeroplanes, which the pack draws
 * better than anything here does.
 *
 * That split is the verdict after flying both sets side by side, and it is
 * consistent: the pack is very good at hard-edged military shapes and much
 * less good at civil ones. Its trainer's wings are flat plates and its
 * airliner cabin is a wedge, and at any distance where you can read the shape
 * at all, that is what you read. Its fighter, its carrier aeroplane and its
 * flying wing are the best in the game.
 *
 * So each aeroplane gets whichever factory draws it better, and the Settings
 * switch still forces the whole pack on for anyone who wants to compare. That
 * this is decided per type rather than by one global flag is the point —
 * arguing about which set is "better" was always the wrong question.
 *
 * Nothing here touches the pack's ship, its boats or its ground vehicles:
 * those have no built-in rival and are not in question.
 */
let useFleet = false;

/** Turn the pack on or off. Takes effect the next time a model is built. */
export function setFleetModels(on) {
  useFleet = !!on;
}

export function fleetModelsOn() {
  return useFleet;
}

/**
 * The three the pack draws better, listed rather than derived.
 *
 * `type.military` would have been the tidy test, and it is the wrong one: it
 * is what the hangar's Military heading reads, so flagging the Vanguard and the
 * Osprey to pick a model would have moved both aeroplanes under Military
 * as a side effect. Which aeroplane looks better is not the same question
 * as who is allowed to fly it, and the two should not share a flag.
 */
const PACK_DRAWS_BETTER = new Set(['vanguard', 'osprey', 'nightjar']);
/*
 * Plus whatever the added aeroplanes say the pack should draw. Read lazily,
 * from the pack's own module once it has loaded, so this file never has to
 * be edited to add one.
 */
function packDraws(id) {
  if (PACK_DRAWS_BETTER.has(id)) return true;
  const extra = fleet && fleet.EXTRA_DRAWS;
  return !!(extra && extra.includes(id));
}

/** Which ids the pack can actually build. Everything else goes to model.js. */
export function fleetCovers(id) {
  if (!fleet || !(fleetIds.has(id) || (fleetList && fleetList.includes(id)))) return false;
  return useFleet || packDraws(id);
}

/** For the tests and the console: what the pack brought, and what is missing. */
export const fleetIdList = () => [...fleetIds];

export const fleetStatus = () => ({
  loaded: !!fleet,
  error: fleetError ? String(fleetError) : null,
});

/**
 * Paint, translated.
 *
 * The game thinks in livery *schemes* — a base, an accent, a cheatline and a
 * separate tail colour, because a painted cheatline unwraps into a ring unless
 * the fin is its own material. The pack thinks in two colours. So the scheme is
 * flattened on the way in, never passed as `livery` (an object the pack would
 * try to read as a colour); the airliners, which do paint a cheatline, a tail
 * and a registration, get the whole scheme alongside as `scheme`.
 */
function paintFor(livery, type) {
  if (livery && typeof livery === 'object') {
    return {
      livery: livery.base || (type && type.livery) || '#eef1f5',
      accent: livery.accent || (type && type.accent) || '#c8102e',
      // The whole scheme as well, as `scheme`, for the decorators that can
      // paint a cheatline and a tail (the airliners); the rest read only the
      // two colours above and never look at it.
      scheme: livery,
    };
  }
  return {
    livery: livery || (type && type.livery) || '#eef1f5',
    accent: (type && type.accent) || '#c8102e',
  };
}

/**
 * Build an aeroplane. Same signature as the original factory, on purpose.
 */
export function createAircraftModel(opts = {}) {
  const t = opts.type || getAircraft(DEFAULT_AIRCRAFT_ID);
  const m = deepen(buildModel(opts), t);
  if (modelMade.fn) modelMade.fn(m, t, opts);
  return m;
}
/** Told of every model built (features/festive/planes.js: the holiday livery). */
export const modelMade = { fn: null };

// PLANE DEPTH (plane-depth.js, on demand): Medium up, never on a weak device.
let pd;
function deepen(m, t) {
  const n = typeof window == 'object' && navigator;
  if (!n || qualityRank() < 1 || /iPad|iPhone|CrOS|Node/.test(n.userAgent) || n.maxTouchPoints > 1 || n.hardwareConcurrency < 5) return m;
  if (pd && pd.deepen) pd.deepen(m, t);
  else (pd ||= import('./plane-depth.js').then((x) => (pd = x))).then((x) => x.deepen(m, t), () => {});
  return m;
}

function buildModel(opts) {
  // The same default the original factory applies. main.js builds a placeholder
  // aeroplane before it knows which one you picked, and passes no type at all.
  const type = opts.type || getAircraft(DEFAULT_AIRCRAFT_ID);
  /*
   * A version of another aeroplane (the secret planes, ./extra/secret.js) is
   * drawn as that aeroplane, in its own paint: the house scheme the caller
   * resolved for it carries its colours (liveries.js schemeFor reads the
   * type's own livery and accent), or the named scheme it wears instead
   * (`houseScheme` — Air Force One in 'potus'). Any other scheme the player
   * picked is passed through as it is. Unless the pack draws the variant
   * under its own id (the Javelin: fleet/extra/javelin.js).
   */
  if (type.variantOf && type.variantOf !== type.id && !fleetCovers(type.id)) {
    const base = getAircraft(type.variantOf);
    if (base && base.id !== type.id && !base.variantOf) {
      let livery = opts.livery;
      const house = !livery || typeof livery === 'string' || livery.id === 'house';
      if (house && type.houseScheme) livery = findLivery(type.houseScheme);
      else if (!livery || typeof livery === 'string') livery = { id: 'house', base: type.livery, accent: type.accent, cheatline: 'rgba(30,44,74,0.85)', tail: null, reg: null };
      return createAircraftModel({ ...opts, type: base, livery });
    }
  }
  // An aeroplane that draws itself (T-Pose Harrison: extra/tpose.js). If it
  // throws, the generic factory still puts something on the runway.
  if (typeof type.buildModel === 'function') {
    try {
      return type.buildModel({ ...opts, type });
    } catch (e) {
      console.warn(`The ${type.id} model failed to build; drawing the generic one.`, e);
      return createLegacyModel(opts);
    }
  }
  // BLENDER MODELS: the helicopter (harrier) drawn by the Blender model, its
  // rotor spun from the rotor speed; null (not loaded) falls through to the old one.
  const blender = blenderAircraftModel(type, opts);
  if (blender) return blender;
  if (!fleetCovers(type.id)) {
    const legacy = createLegacyModel(opts);
    // REAL MODELS: the helicopters wear theirs over the civil builder's (or never, silently).
    try {
      wearRealModel(legacy, type, opts);
    } catch (e) {
      console.warn(`The real ${type.id} model could not be worn; keeping the built-in one.`, e);
    }
    return legacy;
  }

  try {
    const model = fleet.createGameAircraft(
      { ...opts, type, ...paintFor(opts.livery, type) },
      createLegacyModel
    );
    // Hang the game's own lamps on it, and drive them alongside the pack's
    // own animation rather than instead of it.
    const rig = addLights(model);
    if (rig) {
      const inner = model.userData.update;
      model.userData.update = (dt, ac = {}, weather = {}) => {
        inner(dt, ac, weather);
        updateLights(rig, dt, ac, weather);
      };
    }
    // REAL MODELS: the skin goes on over all of the above (or never, silently).
    try {
      wearRealModel(model, type, opts);
    } catch (e) {
      console.warn(`The real ${type.id} model could not be worn; keeping the built-in one.`, e);
    }
    return model;
  } catch (e) {
    // One aeroplane failing to build must not take the game with it.
    console.warn(`The fleet model for ${type.id} failed to build; using the built-in one.`, e);
    return createLegacyModel(opts);
  }
}

/**
 * Put the model where the aeroplane is.
 *
 * Normally that is a copy of position and attitude. After a crash it is not:
 * the fleet models hand the wreck to their own rigid body, which is what makes
 * a wing come off and cartwheel rather than the whole aeroplane sliding along
 * still in one piece. So the bridge owns the transform while a crash is
 * running, and gives it back when you restart.
 */
/** How far a wreck is allowed to sink before it stops, in metres. */
const SINK_FLOOR = -7;

/**
 * Stop the wreck at the bottom.
 *
 * A crash in the sea hands the aeroplane to the pack's sinking effect, which
 * sinks it for eighteen seconds and has no floor — so you went down through
 * the water, past the sea bed and out of the world, with the camera following
 * you into the dark. That reads exactly like falling through the map, because
 * that is what it is.
 *
 * Seven metres is enough to be under and out of sight, and shallow enough that
 * the debrief arrives while there is still something to look at. Call this
 * AFTER the model's own update, which is the thing doing the sinking.
 */
export function clampSinking(model, ac) {
  const crash = model && model.userData && model.userData.gameCrash;
  if (!crash || !crash.water || crash.deep || !ac || !ac.pos) return;
  if (ac.pos.y >= SINK_FLOOR) return;
  ac.pos.y = SINK_FLOOR;
  if (ac.vel) ac.vel.set(0, 0, 0);
  model.position.y = SINK_FLOOR;
}

export function syncAircraftModel(model, ac) {
  if (fleet && model.userData.fleetBridge) {
    fleet.synchronizeGameAircraft(model, ac);
    const crash = model.userData.gameCrash;
    if (!crash) {
      model.position.y += model.userData.groundOffsetY || 0;
      return;
    }
    return;
  }
  model.position.copy(ac.pos);
  model.quaternion.copy(ac.quat);
}

/**
 * Break the aeroplane up, if it is one of the models that can.
 *
 * Returns false for the built-in models, which have no breakaway sections —
 * the fireball, the splash and the floating debris come from wreck.js either
 * way, and that is deliberately left alone: it is additive, it owns its own
 * meshes, and it is what draws the water crash the class asked for.
 */
export function crashAircraftModel(model, ac, event = {}, opts = {}) {
  if (!fleet || !model.userData.fleetBridge) return false;
  try {
    return fleet.beginGameAircraftCrash(model, ac, event, opts);
  } catch (e) {
    console.warn('The fleet crash could not start; the wreck effect still runs.', e);
    return false;
  }
}

/**
 * Where the pilot actually sits in THIS model.
 *
 * The game keeps an eye point per aeroplane in types.js, measured against the
 * old models. The fleet aeroplanes are longer — the Meridian's flight deck is
 * eight metres forward of where the old one's was — so reusing the old figure
 * seats you in the middle of the cabin looking at the back of the cockpit
 * wall. Measured: skylark 0.86 m out, vanguard 2.3, tempest 5.0, meridian 8.0.
 *
 * `flightGeometry.eye` is the pack's own measurement of its own aeroplane, in
 * metres, already at final scale. Prefer it, and fall back to the game's own
 * figure for the models the game still builds itself.
 */
export function eyeFor(model, fallback) {
  const fg = model && model.userData && model.userData.flightGeometry;
  if (fg && Array.isArray(fg.eye)) return [...fg.eye];
  return fallback;
}

/**
 * How far to drop the model so its wheels meet the ground.
 *
 * Measured off the tyre meshes, not off the declared gear points: the pack
 * publishes AXLE positions, and a tyre hangs a wheel radius below its axle.
 * Trusting the declared figure pushed every aeroplane further into the tarmac
 * than it already was — the Meridian by half a metre.
 *
 * So the visible tyre bottom is measured and lined up with the contact height
 * the flight model actually lands on. That is the same place the old models
 * put theirs, so the fleet now sits exactly as the game has always sat.
 *
 * This moves the picture, not the aeroplane: the physics keeps its own gear
 * points, so contact, bounce and wing strikes are unchanged. Reconciling the
 * two properly means rewriting SPEC.gearPoints from the model, and SPEC is a
 * live module binding that the flight model, the taxi system and the crash
 * detection all read — not something a model pack should reach into.
 */
export function groundOffsetFor(model, spec) {
  if (!model || !spec || !spec.gearPoints || !spec.gearPoints.length) return 0;
  const gameLow = Math.min(...spec.gearPoints.map((p) => p.pos.y));
  if (!Number.isFinite(gameLow)) return 0;

  model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tyres = new THREE.Box3().makeEmpty();
  let found = false;
  model.traverse((o) => {
    if (!o.isMesh || !/wheel|tyre|tire/i.test(o.name)) return;
    tyres.union(box.setFromObject(o));
    found = true;
  });
  if (!found) return 0;

  // Into the model's own frame, since that is where the offset is applied.
  const local = model.worldToLocal(new THREE.Vector3(0, tyres.min.y, 0));
  return gameLow - local.y;
}

/**
 * Navigation lights, strobes and a landing light for the fleet models.
 *
 * The fleet aeroplanes carry two always-on navigation lamps and nothing else:
 * no strobes, no beacon, no landing light, and no day/night response. Flying
 * the circuit at night, the aeroplane is simply a dark shape — which is the
 * one condition where an aeroplane is mostly its lights.
 *
 * So the game's own lamps are hung on the fleet model afterwards, positioned
 * from the wing span and length the model reports rather than guessed, and
 * driven by the same rule the built-in models use: barely visible in daylight,
 * the whole show at night.
 */
function addLights(model) {
  const fg = model.userData.flightGeometry;
  if (!fg) return null;
  const halfSpan = (fg.wingSpan || 10) / 2;
  const nose = fg.bounds ? fg.bounds.min[2] : -3;
  const tail = fg.bounds ? fg.bounds.max[2] : 4;
  const y = fg.eye ? fg.eye[1] - 0.35 : 0.2;
  /*
   * A model that knows where its own lamps go says so as userData.lamps
   * (the airliners: the navigation lights on the real wing tips, which on a
   * swept wing sit 10-20 m behind the guess below; the beacon on the crown;
   * the tail light on the end of the cone). The guess from the bounds is for
   * everything else.
   */
  const own = model.userData.lamps || {};
  const at = (k, guess) => (Array.isArray(own[k]) && own[k].length === 3 && own[k].every(Number.isFinite) ? own[k] : guess);

  const lights = {
    navLeft: [glowSprite(0xff2020, 0.42), at('navLeft', [-halfSpan, y, tail * 0.1])],
    navRight: [glowSprite(0x20ff40, 0.42), at('navRight', [halfSpan, y, tail * 0.1])],
    tail: [glowSprite(0xffffff, 0.3), at('tail', [0, y + 0.5, tail * 0.96])],
    strobeL: [glowSprite(0xffffff, 0.8), at('strobeL', [-halfSpan, y, tail * 0.1 + 0.1])],
    strobeR: [glowSprite(0xffffff, 0.8), at('strobeR', [halfSpan, y, tail * 0.1 + 0.1])],
    beacon: [glowSprite(0xff3010, 0.5), at('beacon', [0, y - 0.9, 0])],
    landing: [glowSprite(0xfff0c0, 0.75), at('landing', [-halfSpan * 0.3, y - 0.2, nose * 0.35])],
  };
  for (const k in lights) {
    const [sprite, pos] = lights[k];
    sprite.position.set(pos[0], pos[1], pos[2]);
    sprite.userData.baseScale = sprite.scale.x;
    model.add(sprite);
    lights[k] = sprite;
  }

  // A real spot, so the landing light actually puts something on the runway.
  //
  // From the nose, not from halfway along it. Half the nose was right beside
  // the pilot in the jets (0.1 m ahead of the Hornet's eye, 1.3 m behind the
  // Nightjar's), so the beam lit the cockpit's own panel from inside — a
  // white blot across the screens — where no fuselage can stop it (the spot
  // casts no shadow). From the tip the beam only meets what is ahead. The
  // same for an airliner whose lamp is on the wing root: its glow stays
  // there (the sprite), its beam starts ahead of the flight deck, or it
  // floodlit the panel from eleven metres behind.
  const spot = new THREE.SpotLight(0xfff0c8, 0, 260, 0.34, 0.45, 1.2);
  spot.position.set(0, y - 0.3, nose + Math.min(1, (tail - nose) * 0.04));
  const target = new THREE.Object3D();
  target.position.set(0, -0.3, nose - 60);
  model.add(target);
  spot.target = target;
  model.add(spot);

  return { lights, spot, t: 0 };
}

/**
 * Drive them. Strobes flash twice a second; the beacon turns; the landing
 * light comes on with the gear, which is what a real one does and is also the
 * version that teaches you something.
 */
function updateLights(rig, dt, ac, weather) {
  if (!rig) return;
  rig.t += dt;
  const dark = weather
    ? weather.isNight
      ? 1
      : weather.cond && weather.cond.cloud > 0.75
        ? 0.55
        : 0.18
    : 0.5;
  // A wreck's lamps go out with it. The ground rules below (strobes only
  // rolling fast or airborne, the dimmer taxi light under 15 m/s) read
  // onGround and the ground speed, and a bouncing, sliding wreck crosses both
  // every few frames: the landing spot stepped between its two brightnesses
  // over the ground round an A380 nosing in, a flicker the crash sweep counts.
  const on = !ac.crashed && (ac.engineOn !== false || (ac.rpm || 0) > 0.05);
  const L = rig.lights;
  // The real patterns. Strobes: a double flash (two quick pulses, then a
  // gap), which reads as an aeroplane from a long way off in a way a steady
  // blink does not — and only once the aeroplane is on the runway or in the
  // air, as the checklist has it (on the apron they would blind the ramp).
  // Beacon: a hard red blink about 45 a minute, on whenever an engine runs.
  // With Reduce flashing, both become soft pulses at the same rate
  // (render/flash-safety.js).
  const onGround = ac.onGround !== false;
  const gs = ac.groundSpeed || 0;
  const flash = strobeLevel(rig.t, 1.4, 0.06, 0.1);
  const strobesOn = on && (!onGround || gs > 15);
  const beacon = blinkLevel(rig.t, 1.3, 0.28);
  const set = (sprite, lit) => {
    sprite.material.opacity = lit * dark * 0.95;
    sprite.scale.setScalar(sprite.userData.baseScale * (0.55 + dark * 0.45) * (0.85 + lit * 0.3));
    sprite.visible = lit > 0.02;
  };
  // Landing lights with the gear; on the ground, rolling slowly, the same
  // lamp is the taxi light: dimmer, and it stays on the tarmac ahead. That
  // is the automatic logic; the pilot's switches (aircraft/systems.js
  // resolveLamps: ac.lights, 'auto' | 'on' | 'off' per lamp) have the last word.
  const gearDown = (ac.gearPos ?? 1) > 0.5;
  const taxiing = onGround && gs < 15;
  const want = resolveLamps(ac.lights, {
    nav: on ? 1 : 0, beacon: on ? 1 : 0, strobe: strobesOn ? 1 : 0,
    landing: on && gearDown && !taxiing ? 1 : 0, taxi: on && gearDown && taxiing ? 1 : 0,
  }, { crashed: !!ac.crashed });
  set(L.navLeft, want.nav);
  set(L.navRight, want.nav);
  // The tail light is the aft white strobe on a jet: it flashes with the wing tips.
  set(L.tail, want.nav ? (want.strobe ? 0.4 + 0.6 * flash : 0.4) : 0);
  set(L.strobeL, want.strobe * flash);
  set(L.strobeR, want.strobe * flash);
  set(L.beacon, want.beacon * beacon);
  const landing = Math.max(want.landing, want.taxi * 0.55);
  set(L.landing, landing);
  rig.spot.intensity = landing * (0.4 + dark * 2.6) * 90;
}
