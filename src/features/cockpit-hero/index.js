/**
 * HERO COCKPITS (the owner, 2026-11-28: "can we PLEASE make cockpits even
 * better"). Rather than a little more on every room, one or two rooms done
 * properly: the Skylark first (the most-flown aeroplane), then the A320.
 *
 *   skylark.js   the trainer's panel worked over: sub-panels, screws, the
 *                instruments' shadows and the wear on the paint; solid
 *                switchgear (rockers in bezels, the key, the parking brake,
 *                the flap lever, breakers); every switch clickable
 *   a320.js      the airliner's: the screens framed, the switches that matter
 *                clickable
 *   clickable.js hover / click with the mouse, tap on an iPad (the owner's
 *                long-standing request), wired to the game's own actions
 *   parts.js     all of it ONE vertex-coloured mesh whose switches move and
 *                light up by rewriting their own few vertices
 *   ao.js        ambient occlusion baked into the whole room's vertex colours
 *                (corners, creases, the gaps between parts), once
 *
 * Called by cockpit-deep (index.js there) after the fittings and before the
 * window-light bake, so the bake lights these parts with the rest; finish()
 * after it bakes the AO and keeps the colours a lit switch returns to. Comes
 * with cockpit-plus, the first time anyone sits in a cockpit: never in the
 * first-load bundle.
 *
 * Cost: one draw (HERO.triangles; Low HERO.lowTriangles). Per frame: one ray
 * against the switch boxes while the pointer is on the picture; a switch's
 * vertices only while it moves.
 */
import * as THREE from '../../vendor/three.module.js';
import { HeroParts } from './parts.js';
import { Clickables } from './clickable.js';
import { buildSkylark, stateOf, applyPower } from './skylark.js';
import { buildA320, a320State } from './a320.js';
import { bakeAO } from './ao.js';
import { dressSurfaces } from './materials.js';
import { bakeTargets } from '../cockpit-deep/bake.js';

export const HERO = Object.freeze({
  /** Which rooms are heroes (by builder). */
  rooms: ['light:skylark', 'airliner:a320'],
  /** A hero light aeroplane's cabin gets cockpit-rooms' moulded surrounds and door cards (ROOMS.light keeps them off elsewhere). */
  mouldLight: true,
  triangles: 9000,
  lowTriangles: 3500,
  /** The colour a switch takes under the pointer. */
  lit: 0xffd36b,
});

const COCKPIT_FIRST = -100;
/** One set of listeners at a time: a new hero room retires the last one's. */
let current = null;

export function isHero(cp) {
  return !!(cp && cp.userData && HERO.rooms.includes(cp.userData.builder));
}

/** Build the hero parts into `cp`. Returns made: { mesh, parts, clicks, triangles, draws, kind }. */
export function hero(cp, sim, { low = false } = {}) {
  const ud = cp.userData;
  const made = { mesh: null, parts: null, clicks: null, triangles: 0, draws: 0, kind: null, low, ao: null };
  if (!isHero(cp) || ud.noHero) return made;
  const hp = new HeroParts();
  const clicks = new Clickables(cp, sim);
  let built = null;
  let frame = null;
  let state = stateOf;
  if (ud.builder === 'light:skylark') {
    built = buildSkylark(cp, hp, clicks, { low });
    made.kind = 'skylark';
    try {
      made.surfaces = dressSurfaces(cp, { low });
    } catch (e) {
      console.warn('[cockpit-hero] surfaces', e);
    }
  } else if (ud.builder === 'airliner:a320') {
    built = buildA320(cp, hp, clicks, { low });
    made.kind = 'a320';
    state = a320State;
  }
  if (!built) return made;
  frame = built.frame || cp;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.18, emissive: new THREE.Color().setRGB(0.3, 0.3, 0.3), emissiveIntensity: 0 });
  mat.name = 'hero switchgear';
  const mesh = hp.build(mat, 'hero switchgear');
  if (!mesh) return made;
  mesh.renderOrder = COCKPIT_FIRST;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.hero = true;
  frame.add(mesh);
  made.mesh = mesh;
  made.parts = hp;
  made.clicks = clicks;
  made.triangles = hp.triangles;
  made.draws = 1;
  made.built = built;
  if (current && current !== clicks) current.detach();
  current = clicks;
  clicks.attach();

  // Each frame: switches follow the aeroplane, the one under the pointer lights.
  const inner = ud.update;
  const game = () => sim || (typeof window !== 'undefined' && window.__sim) || null;
  ud.update = (dt, ac, weather, s, ...rest) => {
    inner(dt, ac, weather, s, ...rest);
    const g = s || game();
    if (!g) return;
    if (!clicks.sim) clicks.sim = g;
    made.tick(dt, g);
  };
  made.tick = (dt, g) => {
    for (const mv of hp.movers) mv.want = state(mv.id, g);
    hp.step(dt);
    clicks.update();
    hp.light(clicks.lit() ? clicks.lit().id : null, HERO.lit);
    if (made.kind === 'skylark') applyPower(cp, g);
  };
  ud.hero = made;
  return made;
}

/** After the window-light bake: AO over the whole room, and the colours a lit switch goes back to. */
export function finish(cp, made, E, { low = false } = {}) {
  if (!made || !made.mesh) return made;
  try {
    const targets = [];
    for (const meshes of bakeTargets(cp).values()) for (const o of meshes) targets.push(o);
    if (!targets.includes(made.mesh)) targets.push(made.mesh);
    made.ao = bakeAO(cp, E, targets, { low });
  } catch (e) {
    console.warn('[cockpit-hero] ao', e);
  }
  made.parts.keepColours();
  return made;
}
