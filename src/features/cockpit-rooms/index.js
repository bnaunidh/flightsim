/**
 * COCKPIT ROOMS (the owner, 2026-11-23: cockpits improved "alot"; the bar is
 * a free Roblox sim's). Three passes gave the rooms light, fittings, each
 * maker's deck and hands; the rooms themselves were still the shells they
 * were cut as: flat posts, flat walls, a bare shelf. This moulds them.
 *
 *   airliner   padded surrounds round every pane (the posts get a section),
 *              the side wall in panels under a sill rail, the glareshield's
 *              seams and demist outlets, the overhead's brow (airliner.js)
 *   light      the same surrounds round the cabin's windows, a door card
 *              with its arm rest and map pocket (light.js): OFF (ROOMS.light),
 *              not plainly better than the shipped cabin
 *   jet        the canopy's seal and lock hooks on the sill rails, a forearm
 *              pad, the bow's seal, fasteners and shoes
 *              (jet.js: detail on the room it has, not a new room)
 *
 * It comes with features/cockpit-deep (which calls it FIRST, so the fittings
 * that find their place by a ray into the wall land on the moulded wall, and
 * the window light is baked into the mouldings with the rest), the first
 * time the player sits in a cockpit: never in the first-load bundle.
 *
 * Cost: ONE mesh, one draw, vertex-coloured, the fittings' own material;
 * nothing runs a frame. ROOMS holds the triangle budgets.
 */
import * as THREE from '../../vendor/three.module.js';
import { Room } from './surface.js';
import { airlinerRoom } from './airliner.js';
import { lightRoom } from './light.js';
import { jetRoom } from './jet.js';

export const ROOMS = Object.freeze({
  /** The most a room's mouldings may be, in triangles (tests/features/cockpit-rooms.mjs holds every type to it). */
  triangles: 16000,
  lowTriangles: 4500,
  /**
   * Light aeroplanes keep the room they shipped with. Their moulded room (light.js) was looked at in the
   * default view beside the shipped one (2026-11-25, Skylark and Courier): different, not plainly better.
   * The code and its checks stay; turn this on to see it.
   */
  light: false,
});

const EYE = new THREE.Vector3(-0.24, 0.46, 0.06);
const COCKPIT_FIRST = -100;

/** Mould the room. Returns { mesh, triangles, parts, kind } (mesh null where the room has nothing moulded). */
export function rooms(cp, { low = false, material = null, force = false } = {}) {
  const ud = cp.userData;
  const fam = ud.family;
  const made = { mesh: null, triangles: 0, parts: {}, kind: null, low };
  // (`userData.noRooms`: the room as it was, for a before-and-after count.)
  if (!fam || fam === 'none' || ud.noRooms) return made;
  const E = ud.eye || (ud.layout && ud.layout.E) || EYE;
  const room = new Room();
  try {
    if (fam === 'airliner') made.kind = airlinerRoom(cp, room, E, { low, force });
    else if (fam === 'light' && (ROOMS.light || force)) made.kind = lightRoom(cp, room, E, { low });
    else if (fam === 'jet' || fam === 'racer') made.kind = jetRoom(cp, room, E, { low });
  } catch (e) {
    console.warn('[cockpit-rooms]', e);
    return made;
  }
  const mat = material || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04, emissive: new THREE.Color().setRGB(0.3, 0.3, 0.3), emissiveIntensity: 0 });
  if (!material) mat.name = 'cockpit room';
  const mesh = room.mesh(mat, 'cockpit room');
  if (!mesh) return made;
  mesh.renderOrder = COCKPIT_FIRST;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.room = true;
  mesh.userData.bakeWell = 0.4;
  cp.add(mesh);
  made.mesh = mesh;
  made.triangles = room.triangles;
  made.parts = room.made;
  ud.rooms = made;
  return made;
}
