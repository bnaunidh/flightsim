/**
 * COCKPITS, DEEPER (the owner, 2026-11-17: "make better cockpits"). Fetched with
 * features/cockpit-plus the first time the player sits in a cockpit, never in
 * the first-load bundle, and it only ever touches the cockpit in view.
 *
 *   fittings    what a real cockpit has screwed to it, per kind of room: the
 *               standby compass, grab handles, eye-reference beads, air
 *               outlets, door and window handles, a headset, canopy hooks,
 *               the mask hose, overhead levers ... (fittings.js)
 *   switchgear  every printed toggle, knob and push-button on the overhead,
 *               the pedestal, the consoles and the glareshield panels gets its
 *               solid part standing out of the sheet (switchgear.js)
 *   bake        daylight comes in through the room's own windows and falls
 *               off: bright sills, dim back walls, a dark footwell (bake.js)
 *   rain        the droplets on the panes drawn as water: lens-dark edges,
 *               glints, the big ones run with a tail (rain.js; not on Low)
 *
 *   decks       the maker's own flight deck, modelled over the shared plan: the
 *               coaming and the autopilot unit, a Boeing's control wheels, an
 *               Airbus's levers and trim wheels, a light single's wheel, a
 *               fighter's stick and throttle heads (decks.js, movers.js)
 *
 * Cost: the fittings and the switchgear are ONE mesh, one draw (parts.js);
 * what moves with the controls is one more (movers.js);
 * the bake is a colour attribute on the draws the room already had. Nothing
 * runs a frame. On Low the push-button rims are left out and the rest has
 * fewer sides (DEEP.lowTriangles).
 *
 * Runs before cockpit-plus's pilot and night (index.js there calls it first),
 * so what it adds goes dark at night with the rest of the room.
 */
import * as THREE from '../../vendor/three.module.js';
import { Parts } from './parts.js';
import { fitFittings, probeOf } from './fittings.js';
import { Movers } from './movers.js';
import { airlinerDeck, lightDeck, jetDeck } from './decks.js';
import { fitSwitchgear } from './switchgear.js';
import { bakeWindowLight } from './bake.js';
import { rainGlass } from './rain.js';
import { rooms } from '../cockpit-rooms/index.js';
import { hero, finish as finishHero, isHero, heroSkip, HERO } from '../cockpit-hero/index.js';

export const DEEP = Object.freeze({
  /** The most the fittings mesh may be, in triangles (tests/features/cockpit-deep.mjs holds every type to it). */
  triangles: 22000,
  lowTriangles: 6500,
  /** And the parts that move with the controls (movers.js), their own draw. */
  moving: 5000,
  lowMoving: 1500,
});

const EYE = new THREE.Vector3(-0.24, 0.46, 0.06);
const COCKPIT_FIRST = -100;

export function deep(cp, sim, { low = false } = {}) {
  const ud = cp.userData;
  const fam = ud.family;
  const made = { draws: 0, bake: null, room: null, fittings: null, moving: null, movingParts: {}, movingTriangles: 0, kit: null, parts: {}, switches: 0, triangles: 0, rain: 0, hero: null, low };
  if (!fam || fam === 'none') return made;
  const E = ud.eye || (ud.layout && ud.layout.E) || EYE;
  // The room's own mouldings first (features/cockpit-rooms: its own mesh, one draw): what is fitted below finds
  // its place by a ray into the wall, and should land on the wall as moulded.
  try {
    // A hero light aeroplane is moulded too (features/cockpit-hero HERO.mouldLight).
    const force = HERO.mouldLight && ud.family === 'light' && isHero(cp) && !(typeof globalThis !== 'undefined' && globalThis.__heroRoom === false);
    const room = rooms(cp, { low, force });
    if (room.mesh) {
      made.room = room;
      made.draws++;
    }
  } catch (e) {
    console.warn('[cockpit-deep] rooms', e);
  }
  // A hero room's own switchgear stands where some of the printed switches are: what it leaves to the hero.
  try {
    ud.heroSkip = heroSkip(cp);
  } catch (e) {
    ud.heroSkip = null;
  }
  const parts = new Parts();
  const movers = new Movers(cp);
  // The maker's deck first (decks.js): it moves the controls to where they belong, and the rest is fitted round them.
  try {
    if (fam === 'airliner') made.kit = airlinerDeck(cp, parts, movers, E, probeOf(cp), { low });
    else if (fam === 'light') made.kit = lightDeck(cp, parts, movers, E, { low });
    else if (fam === 'jet' || fam === 'racer') made.kit = jetDeck(cp, parts, movers, E, { low });
  } catch (e) {
    console.warn('[cockpit-deep] deck', e);
  }
  try {
    fitFittings(cp, parts, E, { low });
  } catch (e) {
    console.warn('[cockpit-deep] fittings', e);
  }
  try {
    made.switches = fitSwitchgear(cp, parts, E, { low });
  } catch (e) {
    console.warn('[cockpit-deep] switchgear', e);
  }
  // Emissive: the room's bounced light (cockpit-dress's fill, which cockpit-plus's night owns), off until it is set.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.22, emissive: new THREE.Color().setRGB(0.3, 0.3, 0.3), emissiveIntensity: 0 });
  mat.name = 'cockpit fittings';
  const mesh = parts.mesh(mat, 'cockpit fittings');
  if (mesh) {
    mesh.renderOrder = COCKPIT_FIRST;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.deep = true;
    cp.add(mesh);
    made.fittings = mesh;
    made.parts = parts.made;
    made.triangles = parts.triangles;
    made.draws++;
  }
  // What moves with the controls: one more draw, the same material.
  try {
    const moving = movers.build(mat);
    if (moving) {
      moving.renderOrder = COCKPIT_FIRST;
      moving.receiveShadow = true;
      moving.castShadow = !low;
      moving.userData.deep = true;
      made.moving = moving;
      made.movingParts = movers.made;
      made.movingTriangles = movers.triangles;
      made.draws++;
    }
  } catch (e) {
    console.warn('[cockpit-deep] movers', e);
  }
  // A hero room's own switchgear (features/cockpit-hero: the Skylark, the A320): its own mesh and budget,
  // built before the bake so the window light falls on it too; not counted in made.draws (made.hero.draws).
  try {
    made.hero = hero(cp, sim, { low });
  } catch (e) {
    console.warn('[cockpit-deep] hero', e);
  }
  try {
    made.bake = bakeWindowLight(cp, E);
  } catch (e) {
    console.warn('[cockpit-deep] no bake', e);
  }
  try {
    if (made.hero && made.hero.mesh) finishHero(cp, made.hero, E, { low });
  } catch (e) {
    console.warn('[cockpit-deep] hero finish', e);
  }
  if (!low) {
    try {
      made.rain = rainGlass(cp).length;
    } catch (e) {
      console.warn('[cockpit-deep] rain', e);
    }
  }
  ud.deep = made;
  return made;
}
