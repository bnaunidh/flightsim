/**
 * Island terrain.
 *
 * A single analytic height function drives everything: the mesh, the aircraft's
 * ground collision, and where trees and buildings get placed. That means the
 * wheels always touch exactly the ground you can see.
 *
 * The airport sits on a flattened coastal plateau on the main island. The
 * delivery island is a second, smaller landmass to the south-east.
 */

import * as THREE from '../vendor/three.module.js';
import { fbm, clamp, smoothstep, lerp, makeRandom } from '../core/noise.js';
import { getMap, DEFAULT_MAP_ID } from './maps.js';
import {
  grassTexture,
  sandTexture,
  rockTexture,
  terrainSplatNoise,
  groundNormal,
} from '../render/textures.js';
import { cloudShadow, CLOUD_SHADE_GLSL } from './clouds.js';
import { RENDER_ORIGIN } from '../render/render-origin.js';
import { LAND_DEPTH } from '../render/depth-layers.js';
import { SNOW_COVER, SNOW_BEACH } from '../render/surfaces.js';
import { landClimate, landCover, landGlsl, LAND_FRAG_COMMON } from './land-look.js';

/**
 * Airport geometry. Heading 090 means the runway points east (+X).
 *
 * Deliberately identical on every map: same position, same length, same
 * elevation. That is what lets the tutorial, all the missions and the landing
 * scoring work unchanged wherever you choose to fly.
 */
const KESTREL_AIRPORT = {
  elev: 14,
  headingDeg: 90,
  runway: { cx: 0, cz: 0, length: 1100, halfWidth: 17 },
  /**
   * The crosswind runway, 18/36, crossing the main one east of the apron.
   *
   * One runway means a strong crosswind is simply a bad day. Two crossing
   * runways means it is a decision — which is the interesting version, and it
   * is why real airfields are laid out like this. Deliberately shorter and
   * narrower than 09/27, so choosing it costs you something.
   */
  runway2: { cx: 250, cz: -70, length: 900, halfWidth: 15, headingDeg: 180 },
  // Smooth flattening region (a bit larger than the paved area).
  pad: { x0: -680, x1: 680, z0: -230, z1: 190, blend: 190 },
  // ...and a second one for 18/36, so its ends are level too.
  pad2: { x0: 170, x1: 330, z0: -580, z1: 440, blend: 170 },
};

/**
 * The valley kept clear along the extended runway centreline, so runway 09/27
 * has a flyable approach and departure at both ends. Every map gets one,
 * including the mountainous ones — especially the mountainous ones.
 *
 * These used to be fixed for the whole game, which was fine while every map
 * was an island with a 1,100 m strip in the middle of it. It is not fine for a
 * map built for driving: a 5.4 km trench 760 m wide, held down to field
 * elevation plus ten, will flatten the entire spine of a peninsula and leave
 * nothing for a road to climb. So the numbers are defaults now and a map may
 * say otherwise. The objects are mutated in place rather than replaced,
 * because they are exported and `scatter` holds the binding.
 */
/*
 * How steeply the cleared lane climbs away from the threshold, metres per
 * metre. A light aeroplane climbs at about one in ten.
 *
 * The WIDTH of the lane was not the problem and narrowing it broke the
 * circuit: measured, the aeroplane stopped reaching the runway at all and the
 * crosswind landing came down at 1,209 fpm, 39 m off the centreline. The lane
 * has to be wide because a ten-year-old's final approach is wide. What made
 * the maps ugly was DEPTH — flattening a three-hundred-metre peak to twenty-
 * four — and that is what the cap below fixes.
 */
const APPROACH_SLOPE = 0.12;
/**
 * How fast the lane's ceiling rises SIDEWAYS from the centreline.
 *
 * The corridor used to hold one flat ceiling right across its width, so what
 * it produced was a trench with a level floor seven hundred metres wide —
 * which is why the sheet still showed a bright green band through Kestrel
 * after the glideslope fix, a third of the island cut by up to 345 m. An
 * aeroplane on final is over the centreline, not over the hillside a quarter
 * of a mile to the left of it; the ground out there only has to be below the
 * wing, not level with the runway. So the ceiling climbs away from the
 * centreline too, and what you get is a VALLEY with sides, which is both what
 * the approach needs and what the ground looks like anywhere real.
 *
 * 0.35 is about nineteen degrees — a hillside, not a cliff and not a plain.
 */
const APPROACH_SIDE_SLOPE = 0.35;
/**
 * The deepest a corridor may cut.
 *
 * Generous, because on Kestrel there is a 278 m hill one kilometre short of
 * the runway and carving the approach valley through it is the corridor's
 * actual job — capped at 70 m the aeroplane flew into it and the circuit
 * stopped working at all. What the cap is for is the far end: a mountain four
 * kilometres out is scenery, not an obstacle, and the rising ceiling has
 * already let it alone by then. This only stops the pathological case.
 */
const MAX_APPROACH_CUT = 260;
const CORRIDOR_DEFAULT = Object.freeze({ halfWidth: 380, blend: 320, fadeFrom: 3600, length: 5400 });
/**
 * The same idea for 18/36, running north-south instead — at a fifth of the
 * size, because the second runway is not the one anybody flies.
 *
 * This was 300/260/2600/4200: a lane 1,120 m wide and 8.4 km end to end, laid
 * at right angles across the first one, on maps whose island is 2.4 km across.
 * The two of them crossing IS the green cross, and the north-south arm of it
 * is paid for by a runway a ten-year-old will use about never. Measured over
 * all thirty-two maps: cutting it to this takes Fjord from 16% of its land
 * cut to 7% and costs nothing anywhere else. The lane is still there, and
 * still clear enough to land 18/36 on if you want it.
 */
const CORRIDOR2_DEFAULT = Object.freeze({ halfWidth: 200, blend: 180, fadeFrom: 1500, length: 2400 });
export const CORRIDOR = { ...CORRIDOR_DEFAULT };
export const CORRIDOR2 = { ...CORRIDOR2_DEFAULT };

/* ------------------------------------------------------------------ */
/* Active map                                                          */
/* ------------------------------------------------------------------ */

/**
 * These are `let`, not `const`, and everything that imports them gets a live
 * binding — so swapping the map really does swap the world underneath.
 * Call `applyMap()` and then rebuild the terrain, ocean and scenery.
 */
/**
 * The airfield you are flying from.
 *
 * This was a `const`, which quietly meant every map in the game had the same
 * runway in the same place — fine while every map was an island with one strip,
 * and wrong the moment a real airport with four parallel runways turns up. It
 * is now a live binding like MAP and ISLANDS, so a map may bring its own.
 *
 * A map that does not specify one gets Kestrel's, so nothing that existed
 * before has to change.
 */
export let AIRPORT = KESTREL_AIRPORT;

export let MAP = getMap(DEFAULT_MAP_ID);
export let SEA_FLOOR = MAP.seaFloor;
export let ISLANDS = MAP.islands;
export let PALETTE = MAP.palette;

export function applyMap(idOrDef) {
  const was = MAP;
  MAP = typeof idOrDef === 'string' ? getMap(idOrDef) : idOrDef;
  if (MAP !== was) WORLD_FLAT = null;
  SEA_FLOOR = MAP.seaFloor;
  ISLANDS = MAP.islands;
  buildIslandGrid();
  AIRPORT = MAP.airport || KESTREL_AIRPORT;
  PALETTE = MAP.palette;
  // A map that says nothing about its approach corridors gets the numbers the
  // game has always used, so nothing that existed before changes.
  Object.assign(CORRIDOR, CORRIDOR_DEFAULT, MAP.corridor || {});
  Object.assign(CORRIDOR2, CORRIDOR2_DEFAULT, MAP.corridor2 || {});
  // Work out where the authored flat ground actually sits before anything asks
  // heightAt a question. Done here rather than at a fifth call site because
  // applyMap is already called from four places and one of them would be
  // forgotten.
  resolveFlats();
  // The World Map's relief, rivers and lakes (nothing on any other map).
  resolveShape(MAP);
  // Harbours, channels, shoals and roads: bounding boxes and, for the nine
  // flight maps, the harbour's position on a coastline that is made of noise.
  // Once per map load, not once per sample.
  resolveWaters(MAP);
  return MAP;
}

/*
 * A big sea's islands, binned.
 *
 * heightAt asks every island in turn, and on the nine maps that is three to
 * eighteen cheap distance checks. The World Map preview's sea has eighty
 * islands over 400 km, and most of any sample's eighty checks are against
 * islands a hundred kilometres away. So past ISLAND_GRID_MIN islands they are
 * binned into ISLAND_CELL squares by the box their coast can reach (1.45 R,
 * islandField's own cut-off), and a sample asks only its own square's list.
 * The answer is the same number: the islands left out are exactly the ones
 * islandField would have returned 0 for, and heightAt takes the max over the
 * rest, which does not care about order. Maps with fewer islands never build
 * a grid and run the loop they always ran.
 */
const ISLAND_GRID_MIN = 24;
const ISLAND_CELL = 8192;
let ISLAND_GRID = null;
const NO_ISLANDS = Object.freeze([]);
function buildIslandGrid() {
  ISLAND_GRID = null;
  const list = ISLANDS || [];
  if (list.length < ISLAND_GRID_MIN) return;
  const cells = new Map();
  for (const isl of list) {
    const r = isl.radius * 1.45;
    const i0 = Math.floor((isl.cx - r) / ISLAND_CELL);
    const i1 = Math.floor((isl.cx + r) / ISLAND_CELL);
    const k0 = Math.floor((isl.cz - r) / ISLAND_CELL);
    const k1 = Math.floor((isl.cz + r) / ISLAND_CELL);
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        const key = i * 65536 + k;
        let c = cells.get(key);
        if (!c) cells.set(key, (c = []));
        c.push(isl);
      }
    }
  }
  ISLAND_GRID = cells;
}
function islandsNear(x, z) {
  return ISLAND_GRID.get(Math.floor(x / ISLAND_CELL) * 65536 + Math.floor(z / ISLAND_CELL)) || NO_ISLANDS;
}

/**
 * How "inside" an island a point is: 1 in the middle, 0 out at sea.
 * The early distance rejection matters — this runs millions of times while the
 * terrain mesh is built and a few hundred times a frame for wheel contact.
 */
function islandField(x, z, isl) {
  const dx = x - isl.cx;
  const dz = z - isl.cz;
  const d2 = dx * dx + dz * dz;
  // Coastline wobble is at most ±42%, so anything past 1.45 R is open water.
  const maxR = isl.radius * 1.45;
  if (d2 > maxR * maxR) return 0;
  const d = Math.sqrt(d2);
  // Wobble the coastline so islands are not circles.
  const ang = Math.atan2(dz, dx);
  const wob =
    fbm(Math.cos(ang) * 2 + isl.seed, Math.sin(ang) * 2, { octaves: 3, seed: isl.seed }) - 0.5;
  const r = isl.radius * (1 + wob * 0.42);
  return 1 - smoothstep(r * 0.55, r, d);
}

/** Weight of the flattened airport plateau at this point (0..1). */
function regionWeight(p, x, z) {
  // A map with only one runway has no second pad, and reading x0 off nothing
  // threw on the first height sample — before a single frame had been drawn.
  if (!p) return 0;
  if (x < p.x0 - p.blend || x > p.x1 + p.blend || z < p.z0 - p.blend || z > p.z1 + p.blend) return 0;
  const inX = smoothstep(p.x0 - p.blend, p.x0, x) * (1 - smoothstep(p.x1, p.x1 + p.blend, x));
  const inZ = smoothstep(p.z0 - p.blend, p.z0, z) * (1 - smoothstep(p.z1, p.z1 + p.blend, z));
  return inX * inZ;
}

/** Both runways sit on the same level plateau, so take whichever is stronger. */
export function padWeight(x, z) {
  return Math.max(regionWeight(AIRPORT.pad, x, z), regionWeight(AIRPORT.pad2, x, z));
}

/**
 * The outlying delivery strip. Somebody bulldozed this flat, exactly like the
 * airfield — which is why you can put a cargo crate on it or, if you are
 * feeling brave, land on it. On the fjords map it is the only level ground for
 * miles.
 */
function outpostWeight(x, z) {
  const o = MAP.outpost;
  if (!o) return 0;
  const dx = Math.abs(x - o.cx);
  const dz = Math.abs(z - o.cz);
  if (dx > o.halfLen + o.blend || dz > o.halfWidth + o.blend) return 0;
  const inX = 1 - smoothstep(o.halfLen, o.halfLen + o.blend, dx);
  const inZ = 1 - smoothstep(o.halfWidth, o.halfWidth + o.blend, dz);
  return inX * inZ;
}

/* ------------------------------------------------------------------ */
/* Authored level ground                                               */
/* ------------------------------------------------------------------ */

/**
 * Flat ground a map asks for by name: a quay, a depot yard, a village green,
 * a causeway, a bench on a hillside for a relay mast.
 *
 * Until now the only places in this world that were deliberately level were
 * the airfield pad and the outlying strip, both special-cased inside heightAt.
 * That is enough for a game about aeroplanes, where the only flat thing you
 * need is somewhere to land. It is not enough for a game about driving, where
 * every destination is somewhere a lorry has to be able to stand.
 *
 * The hard part is not the flattening — it is the same regionWeight blend the
 * pad already uses, and deliberately so, because a second way to deform
 * terrain is a thing that drifts. The hard part is the ELEVATION. The ground
 * is noise: nobody, including whoever wrote the map, knows what height the
 * land is at a given point until it is evaluated. Hand-tuned numbers are why
 * every existing map carries a magic `outpost.elev` like 52 or 74, and why a
 * bench authored at the wrong height would cut a two-hundred-metre pit into a
 * hillside.
 *
 * So `elev: 'auto'` means "sample the natural ground and level to that". Nine
 * samples over the middle of the rectangle, median rather than mean so one
 * noise spike cannot drag the whole bench, and `minElev` / `maxElev` to clamp.
 * The rectangle's own corners are left to the blend skirt, which is what a
 * cutting or an embankment is.
 *
 * One rule that is not optional: a flat whose seaward end hangs over water
 * must give a NUMBER, not 'auto'. Auto would average land and seabed and level
 * the quay to something like minus twelve.
 */
export let FLATS = [];
/** Weight of the flat that `flatAt` last returned — avoids computing it twice. */
let FLAT_W = 0;
/**
 * True only while resolveFlats is measuring the natural ground.
 *
 * This is the recursion guard, and it is a flag rather than a second height
 * function because a second height function is a thing that drifts. It turns
 * off the two features that would otherwise poison a measurement: a carrier
 * deck moored over the quay, and the outlying strip's own blend.
 */
let RESOLVING = false;
/** The outlying strip's resolved elevation — see resolveFlats. */
let OUTPOST_ELEV = 0;

function flatWeight(f, x, z) {
  const b = f.blend;
  if (x < f.x0 - b || x > f.x1 + b || z < f.z0 - b || z > f.z1 + b) return 0;
  const inX = smoothstep(f.x0 - b, f.x0, x) * (1 - smoothstep(f.x1, f.x1 + b, x));
  const inZ = smoothstep(f.z0 - b, f.z0, z) * (1 - smoothstep(f.z1, f.z1 + b, z));
  return inX * inZ;
}

/**
 * The strongest flat at this point, or null.
 *
 * The precomputed bounds make the miss path — which is nearly everywhere in
 * the world — four compares per flat, and a map has about five. heightAt runs
 * roughly 200,000 times per terrain build, so this has to stay arithmetic and
 * never allocate.
 */
export function flatAt(x, z) {
  let best = null;
  let bw = 0;
  const list = FLAT_GRID ? FLAT_GRID.get(Math.floor(x / FLAT_CELL) * 100003 + Math.floor(z / FLAT_CELL)) || NO_FLATS : FLATS;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (x < f.bx0 || x > f.bx1 || z < f.bz0 || z > f.bz1) continue;
    const w = flatWeight(f, x, z);
    if (w > bw) { bw = w; best = f; }
  }
  FLAT_W = bw;
  return best;
}

export function getFlat(id) {
  for (let i = 0; i < FLATS.length; i++) if (FLATS[i].id === id) return FLATS[i];
  return null;
}

/**
 * What this point is surfaced with, if a map said so — 'tarmac', 'gravel' or
 * 'grass'. Null everywhere else, so whoever writes surfaceAt() can ask this
 * first and fall back to its own rules.
 */
export function flatSurfaceAt(x, z) {
  if (!FLATS.length) return null;
  const f = flatAt(x, z);
  return f && FLAT_W > 0.5 ? f.surface : null;
}

/**
 * How far into a flat's blend skirt its made surface still counts, as the
 * flat's weight there: 0.98 is about the first twelfth of the skirt (9 m on
 * a 110 m blend). flatSurfaceAt()'s 0.5 reaches half way down the skirt —
 * right for "what is this ground" questions, wrong for tyres: 55 m of ice
 * on the snow beside the strip, and 130 m of it up the lake's banks.
 */
const SURFACE_CORE = 0.98;

/** The flat whose made surface is under the wheels here, or null (the skirt is natural ground). */
function coreFlatAt(x, z) {
  if (!FLATS.length) return null;
  const f = flatAt(x, z);
  return f && FLAT_W >= SURFACE_CORE ? f : null;
}

/**
 * Standing on ice: a flat surfaced 'ice' (Nunatak Reach's Site airstrip and
 * its frozen lake). The wheel-contact code asks this every contact point, so
 * it is the same bounding-box reject flatAt does, and nothing is allocated.
 * A lake is round (features/scp-site.js draws it as the disc inside its
 * rectangle), so only the disc is ice; the rectangle's corners are snow.
 */
export function iceAt(x, z) {
  const f = coreFlatAt(x, z);
  if (!f || f.surface !== 'ice') return false;
  if (f.kind === 'lake') {
    const r = Math.min(f.x1 - f.x0, f.z1 - f.z0) / 2 + 4;
    const dx = x - f.cx;
    const dz = z - f.cz;
    return dx * dx + dz * dz <= r * r;
  }
  return true;
}

/** Median of nine samples over a rectangle — one spike cannot move it. */
function medianGround(x0, x1, z0, z1) {
  const s = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) s.push(heightAt(lerp(x0, x1, i / 2), lerp(z0, z1, j / 2)));
  }
  s.sort((a, b) => a - b);
  return s[4];
}

/**
 * One more level rectangle for this map, worked out once its airport is laid
 * out: the terminal's landside (features/life/landside-plan.js), so the kerb,
 * its road and the car park are level however the hill rises behind it. Not
 * part of the map's own data, so a node test that never builds a world never
 * sees it. Null takes it away; a new map forgets it.
 */
let WORLD_FLAT = null;
export function setWorldFlat(def) {
  WORLD_FLAT = def || null;
  resolveFlats();
}

/**
 * Run `fn` on the ground as the map made it, without that rectangle. The
 * airport's layout is measured this way: it steers round flats, so measured
 * with its own forecourt levelled it moved the whole terminal (Kestrel's by
 * 560 m) the next time it was worked out.
 */
export function withoutWorldFlat(fn) {
  const keep = WORLD_FLAT;
  if (!keep) return fn();
  WORLD_FLAT = null;
  resolveFlats();
  try {
    return fn();
  } finally {
    WORLD_FLAT = keep;
    resolveFlats();
  }
}

export function resolveFlats() {
  // Empty FIRST: that is what stops the flats seeing themselves while their
  // own elevations are being measured.
  FLATS = [];
  RESOLVING = true;

  /*
   * The outlying strip, resolved the same way.
   *
   * Every map in the game carries a hand-measured number here — 52 at San
   * Francisco, 74 at Los Angeles — which somebody worked out by flying there
   * and looking. `elev: 'auto'` makes that unnecessary and makes it impossible
   * to get wrong when an island's seed changes. A plain number still works, so
   * no existing map has to be touched.
   */
  const o = MAP.outpost;
  if (o) {
    OUTPOST_ELEV = typeof o.elev === 'number'
      ? o.elev
      : medianGround(
          o.cx - o.halfLen * 0.6, o.cx + o.halfLen * 0.6,
          o.cz - o.halfWidth * 0.6, o.cz + o.halfWidth * 0.6
        );
    if (typeof o.minElev === 'number') OUTPOST_ELEV = Math.max(OUTPOST_ELEV, o.minElev);
    if (typeof o.maxElev === 'number') OUTPOST_ELEV = Math.min(OUTPOST_ELEV, o.maxElev);
  }

  const out = [];
  for (const d of WORLD_FLAT ? [...(MAP.flats || []), WORLD_FLAT] : MAP.flats || []) {
    const f = {
      id: d.id || `flat${out.length}`,
      name: d.name || d.id || 'level ground',
      kind: d.kind || 'yard',
      x0: Math.min(d.x0, d.x1), x1: Math.max(d.x0, d.x1),
      z0: Math.min(d.z0, d.z1), z1: Math.max(d.z0, d.z1),
      blend: d.blend ?? 90,
      surface: d.surface || 'tarmac',
      y: 0,
    };
    // Nothing grows on made ground. A green is still a green, though, which is
    // why this follows the surface rather than being true for every flat —
    // otherwise the town builder, which scatters, would refuse to put a single
    // building on its own village green.
    f.clear = d.clear ?? (f.surface === 'tarmac' || f.surface === 'gravel');
    // A World Map town's own facts (preview.js makeDef): the street plan reads them (worldmap/town-grid.js).
    if (d.town) f.town = d.town;
    f.cx = (f.x0 + f.x1) / 2;
    f.cz = (f.z0 + f.z1) / 2;
    f.bx0 = f.x0 - f.blend; f.bx1 = f.x1 + f.blend;
    f.bz0 = f.z0 - f.blend; f.bz1 = f.z1 + f.blend;
    // Sample the middle 70%, not the corners: the corners are what the blend
    // skirt is for, and including them drags a hillside bench down the hill.
    f.y = typeof d.elev === 'number'
      ? d.elev
      : medianGround(
          lerp(f.x0, f.x1, 0.15), lerp(f.x0, f.x1, 0.85),
          lerp(f.z0, f.z1, 0.15), lerp(f.z0, f.z1, 0.85)
        );
    if (typeof d.minElev === 'number') f.y = Math.max(f.y, d.minElev);
    if (typeof d.maxElev === 'number') f.y = Math.min(f.y, d.maxElev);
    out.push(f);
  }

  RESOLVING = false;
  FLATS = out;
  // Binned when there are many (the World Map's sixty-odd: runways, sites, towns, villages), like the islands.
  FLAT_GRID = null;
  if (FLATS.length > 24) {
    FLAT_GRID = new Map();
    for (const f of FLATS) {
      for (let i = Math.floor(f.bx0 / FLAT_CELL); i <= Math.floor(f.bx1 / FLAT_CELL); i++) {
        for (let j = Math.floor(f.bz0 / FLAT_CELL); j <= Math.floor(f.bz1 / FLAT_CELL); j++) {
          const key = i * 100003 + j;
          let l = FLAT_GRID.get(key);
          if (!l) FLAT_GRID.set(key, (l = []));
          l.push(f);
        }
      }
    }
  }
  return FLATS;
}
const FLAT_CELL = 4096;
let FLAT_GRID = null;
const NO_FLATS = Object.freeze([]);

/**
 * Solid structures you can fly into.
 *
 * The ground has always been solid; buildings were not, so the tower and the
 * terminal were scenery you passed straight through. Each entry is an
 * axis-aligned box in world metres — good enough for a tower, a hangar or a
 * terminal, and cheap enough to test every hard point against every frame.
 *
 * The world owns these: `buildWorld` clears the list and each piece registers
 * itself as it is built, so switching map or graphics level cannot leave a
 * ghost building behind to crash into.
 */
export const OBSTACLES = [];

export function clearObstacles() {
  OBSTACLES.length = 0;
}

/**
 * @param {object} box {x0,x1,y0,y1,z0,z1, what} — `what` is the crash message.
 */
export function addObstacle(box) {
  OBSTACLES.push(box);
  return box;
}

/** Register a box by centre and size, which is how everything is modelled. */
export function addObstacleAt(cx, cz, width, depth, baseY, height, what) {
  return addObstacle({
    x0: cx - width / 2,
    x1: cx + width / 2,
    z0: cz - depth / 2,
    z1: cz + depth / 2,
    y0: baseY,
    y1: baseY + height,
    what,
  });
}

/** The structure at this point, or null. */
export function obstacleAt(x, y, z) {
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    if (x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && y >= o.y0 && y <= o.y1) return o;
  }
  return null;
}

/** Terrain height in metres above sea level (sea level is y = 0). */
/**
 * Flat surfaces standing above the world: the carrier deck, and anything else
 * you are meant to be able to land on that is not the ground.
 *
 * Kept as a list the world can register into, rather than special-cased inside
 * heightAt, so adding a second ship — or an oil rig, or a rooftop pad — costs
 * one push and nothing else has to know.
 */
export const PLATFORMS = [];

export function clearPlatforms() {
  PLATFORMS.length = 0;
}

/**
 * @param {number} cx centre
 * @param {number} cz centre
 * @param {number} w  full width  (across)
 * @param {number} d  full depth  (along)
 * @param {number} y  deck height above sea level
 * @param {string} name
 */
/**
 * @param {object} [arrest] world-space {z0, z1} band where the wires are, if
 *   this deck has any. A deck without it is just somewhere to land.
 */
export function addPlatform(cx, cz, w, d, y, name, arrest = null) {
  PLATFORMS.push({ cx, cz, hw: w / 2, hd: d / 2, y, name, arrest });
}

/** The swell's height over mean sea level at a point: 0 until the sea sets `SWELL.at` (sea-state.js). */
export const SWELL = { at: null };
export const swellAt = (x, z) => (SWELL.at ? SWELL.at(x, z) : 0);

/** The deck under this point, or null. */
export function platformAt(x, z) {
  for (let i = 0; i < PLATFORMS.length; i++) {
    const p = PLATFORMS[i];
    // A ship under way tests its own turned, heaving deck (carrier-underway.js).
    if (p.at ? p.at(x, z) : Math.abs(x - p.cx) <= p.hw && Math.abs(z - p.cz) <= p.hd) return p;
  }
  return null;
}


/* ==================================================================== *
 * Waters: harbours, dredged channels, shoals and shelves.
 *
 * Why these exist at all. Run the height function out to sea on any map in
 * the game and it returns exactly `seaFloor` — the same number, every sample,
 * everywhere outside an island's own radius. The sea is a flat plate. That is
 * invisible from an aeroplane at 3,000 ft and it is the whole problem with the
 * boat: there is nothing out there to steer round, nothing to read a chart
 * for, and nowhere that is different from anywhere else. These three terms are
 * what put shape under the water, and they are the only thing in the boat game
 * that the terrain system does not already do.
 *
 * All three are shaped like `outpostWeight` above: a bounding-box reject that
 * returns immediately for essentially every sample on the map, and only then
 * a smoothstep blend. That reject is not optional. heightAt runs a few hundred
 * times a frame for hull contact, about ninety thousand times while the mesh
 * is built, and 262,144 times to build one chart tile. Measured over a window
 * the size of that tile: 160 ns a sample as it stands, 174 ns with Sennen's
 * harbour and shoals, 179 ns with the Skerries' sixteen. That is +9% and +12%,
 * and away from the harbour it is nearer nothing.
 *
 * ONE RULE, and the brief had it the other way round: a dredged channel only
 * ever DEEPENS. Writing the floor to -7 the way it was first specified would
 * have built a shallow bar down the middle of the approach on every existing
 * map in the game, because their sea floors are -22 (the atoll) to -60 (the
 * fjords) and -7 is nineteen metres of sand piled up. The test below is
 * `if (h > floor)`, and a channel is therefore worth having only on a map with
 * a shelf to cut it into — which is why the three boat maps carry one and the
 * nine flight maps get an approach shelf generated for them.
 * ==================================================================== */

/**
 * Work out, once per map load, everything the per-sample terms would
 * otherwise have to recompute millions of times: the harbour's mouth axis and
 * its bounding radius, and the bounding boxes of the channel and the shoals.
 *
 * A harbour may give its position two ways. Three hand-authored boat maps know
 * exactly where their harbour is and say so. The nine flight maps do not — and
 * hand-measuring nine wobbling noise coastlines, then re-measuring all nine
 * every time somebody nudges an island's peak, is precisely the sort of
 * authoring cost that never gets paid twice. So they give an island and a
 * bearing, and the shore is found the way `coastline` in features.js already
 * finds it: march out along the bearing until the ground goes under water,
 * then bisect. About a hundred height samples, once, at map load.
 *
 * `_pending` is the trick that keeps that from eating itself: the ray-march
 * calls heightAt, heightAt asks the harbour term for its answer, and the
 * harbour term does not have one yet. While the flag is up the term returns
 * the natural ground, so the search sees the coastline the harbour is about
 * to be cut into rather than the harbour.
 */
export function resolveWaters(map) {
  const w = map.waters;
  if (!w || w._ready) return;

  const H = w.harbour;
  if (H) {
    if (H.cx === undefined || H.cz === undefined) {
      H._pending = true;
      const isl = map.islands[H.island || 0];
      // Game bearing, the same as everywhere else: 0 is -z, 90 is +x.
      const a = ((H.bearingDeg ?? 180) * Math.PI) / 180;
      const dx = Math.sin(a);
      const dz = -Math.cos(a);
      const step = isl.radius * 0.01;
      let r = isl.radius * 1.6;
      while (r > isl.radius * 0.1 && heightAt(isl.cx + dx * r, isl.cz + dz * r) < 0) r -= step;
      let lo = r;
      let hi = r + step;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (heightAt(isl.cx + dx * mid, isl.cz + dz * mid) > 0) lo = mid;
        else hi = mid;
      }
      const shore = (lo + hi) / 2;
      // Far enough out that the quay stands just inside the natural shoreline
      // and the basin is in the water, whatever the coast wobble did here.
      const out = shore + (H.offset ?? H.length / 2 - 20);
      H.cx = Math.round(isl.cx + dx * out);
      H.cz = Math.round(isl.cz + dz * out);
      H.mouthDeg = H.mouthDeg ?? H.bearingDeg ?? 180;
      H._pending = false;
      /*
       * And an approach shelf, unless the map says otherwise.
       *
       * An auto-sited harbour on a flight map opens straight into fifty metres
       * of water, so the depth gauge reads "deep water" from the berth to the
       * horizon and the chart is one flat blue. A shoaling approach is what a
       * coast actually has, it is one more entry in a list the loop below
       * already walks, and it is what gives the nine flight maps a chart worth
       * looking at without a line of per-map authoring.
       */
      if (H.shelf !== false) {
        /*
         * Four lobes, not one circle.
         *
         * This was a single r=1150 shoal, and on the contact sheet of all
         * thirty-two maps it read as exactly what it was: a perfect pale blue
         * disc stamped on the sea off Longbank and the Skerries, with a
         * compass-drawn edge you could see from three thousand feet. Nothing
         * in the sea is a circle. A bank built out of overlapping lobes at
         * different depths costs three more bounding-box rejects per sample
         * and stops looking drawn.
         *
         * The angles and sizes come off the harbour's own coordinates, so a
         * map gets the same bank every load and two maps do not get the same
         * bank as each other.
         */
        const a2 = ((H.mouthDeg) * Math.PI) / 180;
        const R0 = H.shelfR || 1150;
        const T0 = H.shelfTop ?? -8;
        const n = Math.abs(Math.sin(H.cx * 0.0137 + H.cz * 0.0091));
        const lobes = [
          { turn: 0, out: 520, r: R0, top: T0 },
          { turn: 0.62 + n * 0.35, out: 700 + n * 220, r: R0 * 0.74, top: T0 - 3.4 },
          { turn: -0.74 - n * 0.3, out: 640 + n * 260, r: R0 * 0.82, top: T0 - 2.6 },
          { turn: 0.16 - n * 0.4, out: 1420 + n * 320, r: R0 * 0.62, top: T0 - 6.5 },
        ];
        /*
         * Held until the harbour's own axis is resolved, a few lines below.
         *
         * They cannot be placed here. heightAt runs the harbour term on
         * every sample, and that term reads H._du, H._dv and H._reach —
         * which are assigned AFTER this block. Ask it a question now and
         * the bbox reject compares against undefined, the arithmetic goes
         * to NaN, and a test like `height > -1` is false for NaN, so a lobe
         * on a hillside passes as a lobe in the sea. Seven of them did.
         */
        H._pendingLobes = lobes.map((L, i) => {
          const a = a2 + L.turn;
          return {
            name: i ? 'approach bank' : 'approach shelf',
            cx: Math.round(H.cx + Math.sin(a) * L.out),
            cz: Math.round(H.cz - Math.cos(a) * L.out),
            r: Math.round(L.r),
            top: Math.round(L.top * 10) / 10,
            pow: 0.7,
          };
        });
      }
    }
    const rad = (H.mouthDeg * Math.PI) / 180;
    H._du = Math.sin(rad);
    H._dv = -Math.cos(rad);
    H._reach =
      Math.hypot(H.length / 2, H.width / 2) + (H.wallW || 26) * 1.7 + (H.blend || 150);

    /*
     * And now the approach bank, where there is sea to put it in.
     *
     * The lobes are swung off the harbour's mouth bearing, and on a coast
     * that curves away one of them lands inland — measured, seven of them,
     * on Meadow, Fjord, Sennen, the Skerries and the Archipelago, one at
     * +295 m. A bank on a hillside does nothing to the ground (shoalHeight
     * will not lower terrain it finds above the shoal's top) but it is a
     * bank on a hillside as far as the chart, and any audit of the data,
     * is concerned.
     */
    if (H._pendingLobes) {
      const arr = w.shoals || (w.shoals = []);
      for (let i = H._pendingLobes.length - 1; i >= 0; i--) {
        const L = H._pendingLobes[i];
        if (!(heightAt(L.cx, L.cz) <= -1)) continue;
        arr.unshift(L);
      }
      H._pendingLobes = null;
    }
  }

  const C = w.channel;
  if (C && C.path && C.path.length > 1) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of C.path) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const pad = (C.halfWidth || 55) + (C.blend || 40);
    C._x0 = x0 - pad;
    C._x1 = x1 + pad;
    C._z0 = z0 - pad;
    C._z1 = z1 + pad;
  }

  const S = w.shoals;
  if (S && S.length) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const s of S) {
      x0 = Math.min(x0, s.cx - s.r);
      x1 = Math.max(x1, s.cx + s.r);
      z0 = Math.min(z0, s.cz - s.r);
      z1 = Math.max(z1, s.cz + s.r);
    }
    w._sx0 = x0;
    w._sx1 = x1;
    w._sz0 = z0;
    w._sz1 = z1;
  }
  /*
   * And the roads. Same trick as the channel: one bounding box per road, grown
   * by the corridor's own width, so a sample away from the road costs four
   * compares instead of walking every segment of every road. Without this the
   * bbox test silently compares against `undefined`, which is false every
   * time, and the reject never fires — the road is correct and the terrain
   * build is several times slower than it needs to be.
   */
  const R = w.roads;
  if (R && R.length) {
    for (const rd of R) {
      const reach = (rd.halfWidth || 26) + (rd.blend || 55);
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const pt of rd.path) {
        if (pt[0] < x0) x0 = pt[0];
        if (pt[0] > x1) x1 = pt[0];
        if (pt[1] < z0) z0 = pt[1];
        if (pt[1] > z1) z1 = pt[1];
      }
      rd._x0 = x0 - reach;
      rd._x1 = x1 + reach;
      rd._z0 = z0 - reach;
      rd._z1 = z1 + reach;
    }
    /*
     * The World Map's network is a hundred kilometres of road in a few long
     * polylines, whose bounding boxes cover whole islands: every sample on
     * the mainland would walk every segment of the highway. So there the
     * segments are binned (ROAD_CELL squares, each segment in every square
     * its reach touches) and roadHeight asks only its own square's.
     */
    w._segGrid = map && map.worldPreview ? roadSegGrid(R) : null;
  } else w._segGrid = null;

  w._ready = true;
}

const ROAD_CELL = 512;
function roadSegGrid(R) {
  const grid = new Map();
  R.forEach((rd, ri) => {
    const reach = (rd.halfWidth || 26) + (rd.blend || 55);
    const p = rd.path;
    for (let k = 1; k < p.length; k++) {
      const i0 = Math.floor((Math.min(p[k - 1][0], p[k][0]) - reach) / ROAD_CELL);
      const i1 = Math.floor((Math.max(p[k - 1][0], p[k][0]) + reach) / ROAD_CELL);
      const j0 = Math.floor((Math.min(p[k - 1][1], p[k][1]) - reach) / ROAD_CELL);
      const j1 = Math.floor((Math.max(p[k - 1][1], p[k][1]) + reach) / ROAD_CELL);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const key = i * 100003 + j;
          let c = grid.get(key);
          if (!c) grid.set(key, (c = []));
          c.push(ri, k);
        }
      }
    }
  });
  return grid;
}

/** Is path segment k (from point k-1 to k) on one of this road's bridges? */
function onBridge(rd, k) {
  const B = rd.bridges;
  if (!B) return false;
  for (let i = 0; i < B.length; i++) if (k > B[i][0] && k <= B[i][1]) return true;
  return false;
}

/** roadHeight over the binned segments (the World Map; see resolveWaters). Bridges leave the river alone. */
function roadHeightGrid(h, x, z, R, grid) {
  const cell = grid.get(Math.floor(x / ROAD_CELL) * 100003 + Math.floor(z / ROAD_CELL));
  if (!cell) return h;
  let bestW = 0;
  let bestY = h;
  // Per road: nearest segment, inverse-square weighted height, as roadHeight.
  let ri = -1;
  let near = Infinity;
  let nearK = 0;
  let sum = 0;
  let wsum = 0;
  const flush = () => {
    if (ri < 0) return;
    const rd = R[ri];
    const hw = rd.halfWidth || 18;
    const blend = rd.blend || 55;
    const d = Math.sqrt(near);
    if (d <= hw + blend && !onBridge(rd, nearK)) {
      const y = wsum > 0 ? sum / wsum : h;
      const w = 1 - smoothstep(hw, hw + blend, d);
      if (w > bestW) {
        bestW = w;
        bestY = y;
      }
    }
  };
  for (let c = 0; c < cell.length; c += 2) {
    if (cell[c] !== ri) {
      flush();
      ri = cell[c];
      near = Infinity;
      nearK = 0;
      sum = 0;
      wsum = 0;
    }
    const p = R[ri].path;
    const k = cell[c + 1];
    const ax = p[k - 1][0];
    const az = p[k - 1][1];
    const ex = p[k][0] - ax;
    const ez = p[k][1] - az;
    const len2 = ex * ex + ez * ez;
    let t = len2 > 0 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t - x;
    const qz = az + ez * t - z;
    const d2 = qx * qx + qz * qz;
    if (d2 < near) {
      near = d2;
      nearK = k;
    }
    const wk = 1 / (d2 + 400);
    sum += lerp(p[k - 1][2] ?? h, p[k][2] ?? h, t) * wk;
    wsum += wk;
  }
  flush();
  return bestW > 0 ? lerp(h, bestY, bestW) : h;
}

/**
 * Shoals — and, with the same six lines, drying rocks, offshore stacks and the
 * coastal shelf.
 *
 * They started as three ideas and collapsed into one when the island system
 * turned out not to be able to make a rock. Every island in the game, whatever
 * its profile, begins with a fixed lerp out of the water — `lerp(-8, 34, ...)`
 * for a ridge — and that lerp saturates within a couple of hundred metres of
 * the middle. So an island of radius 150 is not a stack, it is a flat-topped
 * mesa forty-four metres high with sheer sides, and every one of them is the
 * same height as every other. A bump on the sea floor with a top you choose is
 * a rock when the top is above water, a shoal when it is just under, and a
 * shelf when it is enormous and gentle.
 *
 * `top` is an absolute height, not a rise, because the number a chart band and
 * a depth gauge care about is how much water is over the thing — not how far
 * it stands off a sea floor nobody can see. Shelves go FIRST in the array:
 * each entry lifts from whatever the last one left, so a rock listed after a
 * shelf stands on the shelf, which is what a rock does.
 *
 * `if (s.top <= h) continue` is what stops a shelf from flooding an island.
 * A shoal may only ever raise the bottom, never lower the land.
 */
function shoalHeight(h, x, z) {
  const w = MAP.waters;
  const S = w && w.shoals;
  if (!S || !S.length) return h;
  if (x < w._sx0 || x > w._sx1 || z < w._sz0 || z > w._sz1) return h;
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    const dx = x - s.cx;
    const dz = z - s.cz;
    if (dx < -s.r || dx > s.r || dz < -s.r || dz > s.r) continue;
    if (s.top <= h) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= s.r) continue;
    let t = 1 - smoothstep(0, s.r, d);
    if (s.pow) t = Math.pow(t, s.pow);
    h = lerp(h, s.top, t);
  }
  return h;
}

/**
 * A dredged channel: a lane cut through shallow water, deep enough to float a
 * boat that the ground either side of it would stop.
 *
 * This is what makes the buoys mean something. Without it a line of marks on
 * the water is decoration you can ignore by steering round the outside of it,
 * which is exactly what a ten-year-old will do the first time.
 *
 * It only ever deepens. See the note at the head of this section — writing the
 * floor unconditionally would raise a bar down the middle of the approach on
 * every map whose sea floor is deeper than the channel, which is nine of the
 * twelve.
 */
function channelHeight(h, x, z) {
  const C = MAP.waters && MAP.waters.channel;
  if (!C || !C.depth) return h;
  if (x < C._x0 || x > C._x1 || z < C._z0 || z > C._z1) return h;
  const floor = -C.depth;
  if (h <= floor) return h;
  const hw = C.halfWidth || 55;
  const blend = C.blend || 40;
  const p = C.path;
  let best = Infinity;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1][0];
    const az = p[i - 1][1];
    const ex = p[i][0] - ax;
    const ez = p[i][1] - az;
    const len2 = ex * ex + ez * ez;
    let t = len2 > 0 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t - x;
    const qz = az + ez * t - z;
    const d2 = qx * qx + qz * qz;
    if (d2 < best) best = d2;
  }
  const d = Math.sqrt(best);
  if (d > hw + blend) return h;
  return lerp(h, floor, 1 - smoothstep(hw, hw + blend, d));
}

/**
 * The harbour.
 *
 * An airfield gives a flight a beginning and an end and the world has nine of
 * them. It has no harbour at all, which is the single reason the boat reads as
 * a toy inside the flight sim: you start off a beach, nowhere, and there is
 * nowhere to come back to.
 *
 * Everything is measured in the harbour's own frame: `u` along the axis the
 * mouth faces, `v` across it. `sd` is the signed distance to a rectangle — the
 * standard box distance field, five arithmetic operations — so one expression
 * gives the basin, the walls, the quay and the blend into whatever is behind.
 *
 *   sd <= 0            the dredged basin, flat at -depth, so coming alongside
 *                      is the same job on every map in the game
 *   the mouth          a gap in the seaward side, basin depth carried straight
 *                      out through it, which is where the channel begins
 *   sd small, u < 0    the quay: a flat stone apron at +3.2, landward
 *   sd small, u > 0    the breakwater arms: steep inner face, rubble slope out
 *   beyond             blended back into the natural ground over `blend`
 *
 * What the height field deliberately does NOT try to do is LOOK like a
 * harbour. The terrain mesh is twenty-five metres a vertex, so a twenty-six
 * metre breakwater is one vertex wide and would render as a smear. The
 * breakwaters, the quay edge, the bollards and the buoys are geometry, built
 * by harbour.js and sitting on this. What this owes the game is the three
 * things the mesh cannot fake: the depth under the keel, somewhere flat to
 * come alongside, and a bottom that stops you. That is also why the boat maps
 * need no fine terrain chunks and cost no extra draw calls.
 */
function harbourHeight(h, x, z) {
  const H = MAP.waters && MAP.waters.harbour;
  if (!H || H._pending) return h;
  const dx = x - H.cx;
  const dz = z - H.cz;
  if (dx < -H._reach || dx > H._reach || dz < -H._reach || dz > H._reach) return h;

  const u = dx * H._du + dz * H._dv;
  const v = -dx * H._dv + dz * H._du;
  const A = H.length / 2;
  const B = H.width / 2;
  const qx = Math.abs(u) - A;
  const qz = Math.abs(v) - B;
  const sd =
    Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);

  const wallW = H.wallW || 26;
  const blend = H.blend || 150;
  const floor = -(H.depth || 6);

  if (sd <= 0) return floor;

  // The mouth. Carrying the basin depth out through the gap is what stops
  // there being a bar across the entrance you would touch on the way out.
  if (u > 0 && Math.abs(v) < (H.mouthWidth || 70) / 2) {
    const outer = wallW * 1.6;
    if (sd < outer) return floor;
    const w = 1 - smoothstep(outer, outer + blend, sd);
    return h > floor ? lerp(h, floor, w) : h;
  }

  if (u < 0) {
    // The quay, and the ground behind it. A flat apron first, then a blend up
    // into whatever the island is doing — which at Sennen is a cliff, and that
    // is right: the harbour is cut into a headland.
    const quayW = H.quayW || wallW;
    const top = H.quayY ?? 3.2;
    if (sd < quayW) return lerp(floor, top, smoothstep(0, quayW * 0.55, sd));
    const w = 1 - smoothstep(quayW, quayW + blend, sd);
    return lerp(h, top, w);
  }

  // A breakwater arm: near-vertical on the harbour side, armoured slope on the
  // sea side, which is both what one looks like and what the coarse mesh can
  // actually draw.
  const top = H.wallY ?? 4.2;
  const crest = wallW * 0.5;
  if (sd < crest) return lerp(floor, top, smoothstep(0, crest, sd));
  const outer = wallW * 1.7;
  const bed = h > floor ? floor : h;
  if (sd < outer) return lerp(top, bed, smoothstep(crest, outer, sd));
  const w = 1 - smoothstep(outer, outer + blend * 0.5, sd);
  return h > floor ? lerp(h, floor, w) : h;
}

/**
 * The three of them, in the order that makes sense: the sea floor is shaped
 * first, the channel is cut through whatever shape that left, and the harbour
 * is built last because a harbour wins over everything.
 */
/**
 * A road: a corridor of ground levelled along a path.
 *
 * Not a ribbon laid on top of the terrain — a cut through it, the same way
 * the runway pad and the approach corridors already work, because a ribbon
 * drawn on this mesh cannot be seen. The terrain is 30 to 70 metres per quad
 * (39 on Kestrel), so the narrowest feature the geometry can actually hold is
 * about three quads, 70 to 120 m. A 10 m road is a quarter of one quad: it
 * would float over every rise and sink into every dip between two vertices,
 * and no amount of care in the road's own mesh would fix that, because the
 * error is in the ground underneath it.
 *
 * So the corridor is deliberately wide and blended wider still. What the
 * player reads as "a road" is the strip of tarmac drawn down the middle of
 * it; what makes the strip sit flat is that the land around it was levelled
 * to meet it.
 */
function roadHeight(h, x, z) {
  const R = MAP.waters && MAP.waters.roads;
  if (!R || !R.length) return h;
  if (MAP.waters._segGrid) return roadHeightGrid(h, x, z, R, MAP.waters._segGrid);
  /*
   * Never on the runway.
   *
   * A road corridor levels the ground it crosses, and a road passing near
   * runway zero nine would happily level the runway to its own height and dig
   * a trench across it. The pad is already flat and already correct, so the
   * road has no say there — the same rule the approach corridors follow, for
   * the same reason. It fades out over the last of the pad rather than
   * stopping dead, or the ground steps at the boundary.
   */
  const padW = padWeight(x, z);
  if (padW > 0.98) return h;
  const padFade = 1 - smoothstep(0.86, 0.98, padW);
  /*
   * THE STRONGEST ROAD WINS, rather than each one being blended in turn.
   *
   * Applying them in sequence averages them where two corridors overlap, and
   * two roads that converge on the same town from different directions overlap
   * for hundreds of metres. Measured on Cullen Sands, where the Cullen road
   * and the quay road pass within 46 m of each other at different heights: the
   * sequential blend put the ground 7.5 m above the road that was directly
   * underfoot and made a 42% wall out of two roads that were each a flat 8%.
   * Taking the nearest road's own answer means the ground under a road is that
   * road's height, whatever else is nearby.
   */
  let bestW = 0;
  let bestY = h;
  for (let i = 0; i < R.length; i++) {
    const rd = R[i];
    if (x < rd._x0 || x > rd._x1 || z < rd._z0 || z > rd._z1) continue;
    const hw = rd.halfWidth || 18;
    const blend = rd.blend || 55;
    const p = rd.path;
    let near = Infinity;
    /*
     * The height is a weighted average of every segment within reach, not the
     * single nearest one.
     *
     * Taking the nearest is right in the middle of a straight and wrong at a
     * bend: the nearest segment switches from one leg to the other in a single
     * step, and the two legs' profiles differ by a whole profile step, so the
     * ground jumps. Measured on Cape Vessel: 39% at a bend on a road whose own
     * profile is a flat 8%. Weighting by inverse square distance blends the
     * two legs through the corner, which is what a road does at a corner.
     */
    let sum = 0;
    let wsum = 0;
    // A path point is [x, z, y]: the two map coordinates first, the elevation
    // last. See the note over `path.push` in roads.js — the authored networks
    // in maps.js are written the same way, and a transposed one would look
    // perfectly ordinary here and cut a trench in the wrong place.
    for (let k = 1; k < p.length; k++) {
      const ax = p[k - 1][0];
      const az = p[k - 1][1];
      const ex = p[k][0] - ax;
      const ez = p[k][1] - az;
      const len2 = ex * ex + ez * ez;
      let t = len2 > 0 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + ex * t - x;
      const qz = az + ez * t - z;
      const d2 = qx * qx + qz * qz;
      if (d2 < near) near = d2;
      if (d2 < 40000) {
        // The road's own height at this point: the eased profile, so it follows
        // the land at a grade a child can drive rather than ignoring it.
        const wk = 1 / (d2 + 400);
        sum += lerp(p[k - 1][2] ?? h, p[k][2] ?? h, t) * wk;
        wsum += wk;
      }
    }
    const y = wsum > 0 ? sum / wsum : h;
    const d = Math.sqrt(near);
    if (d > hw + blend) continue;
    const w = 1 - smoothstep(hw, hw + blend, d);
    if (w > bestW) {
      bestW = w;
      bestY = y;
    }
  }
  return bestW > 0 ? lerp(h, bestY, bestW * padFade) : h;
}

function applyWaters(h, x, z) {
  if (!MAP.waters) return h;
  h = shoalHeight(h, x, z);
  h = channelHeight(h, x, z);
  h = harbourHeight(h, x, z);
  return roadHeight(h, x, z);
}

/**
 * What is under the keel, which is the one number a small boat is steered by.
 *
 * heightAt is negative at sea, so -h is the depth of water, and taking the
 * draught off it gives what actually matters: the gap between the bottom of
 * the boat and the bottom of the sea. It is the altimeter upside down, and it
 * belongs in the altimeter's slot on the HUD.
 */
export function depthUnderKeel(x, z, draughtM = 1.0) {
  return -heightAt(x, z) - draughtM;
}

/** Where the lifeboat lies: alongside the quay, inside the basin. */
export function harbourBerth() {
  const H = MAP.waters && MAP.waters.harbour;
  if (!H) return null;
  const u = -H.length / 2 + 46;
  const v = -H.width / 2 + 34;
  return {
    x: H.cx + H._du * u - H._dv * v,
    z: H.cz + H._dv * u + H._du * v,
    headingDeg: H.mouthDeg,
  };
}

/** The middle of the entrance, looking out. Where the channel starts. */
export function harbourMouth() {
  const H = MAP.waters && MAP.waters.harbour;
  if (!H) return null;
  const u = H.length / 2 + (H.wallW || 26);
  return { x: H.cx + H._du * u, z: H.cz + H._dv * u, headingDeg: H.mouthDeg };
}

/**
 * The buoyage, worked out from the channel rather than listed by hand.
 *
 * IALA Region A, and the direction of buoyage is always INTO the harbour — so
 * walking the path outward, as it is stored, the red can buoys lie to the
 * outward-bound boat's starboard hand. Say it to the child once, in the first
 * mission, in one sentence: coming home, keep the red ones on your left.
 *
 * Derived rather than authored because a hand-written buoy list drifts out of
 * step with the channel the moment anybody moves a waypoint, and then the
 * marks are lying — which is worse than having none.
 */
export function channelMarks(spacing = 260) {
  let C = MAP.waters && MAP.waters.channel;
  /*
   * A harbour with no authored channel gets one anyway.
   *
   * Only four of the seventeen boat-capable maps declare a `channel`, so on
   * the other thirteen the chart was a blank blue rectangle where the buoyage
   * should be — and buoyage is how a child learns which water is safe. The
   * harbour already knows where the quay is and which way the mouth faces, and
   * a channel is a line from one out through the other: berth, mouth, and
   * eight hundred metres of approach on the same bearing. Authored beats
   * derived, so an authored one always wins.
   */
  if (!C || !C.path || C.path.length < 2) {
    const b = harbourBerth();
    const m = harbourMouth();
    if (b && m) {
      const dx = m.x - b.x;
      const dz = m.z - b.z;
      const l = Math.hypot(dx, dz) || 1;
      C = {
        halfWidth: (MAP.waters.harbour && MAP.waters.harbour.mouthWidth / 2) || 55,
        path: [
          [b.x, b.z],
          [m.x, m.z],
          [m.x + (dx / l) * 800, m.z + (dz / l) * 800],
        ],
      };
    }
  }
  if (!C || !C.path || C.path.length < 2) return [];
  const hw = (C.halfWidth || 55) + 14;
  const out = [];
  let carried = 0;
  let side = 1;
  for (let i = 1; i < C.path.length; i++) {
    const ax = C.path[i - 1][0];
    const az = C.path[i - 1][1];
    const ex = C.path[i][0] - ax;
    const ez = C.path[i][1] - az;
    const len = Math.hypot(ex, ez);
    if (len < 1) continue;
    const ix = ex / len;
    const iz = ez / len;
    // Port hand of the OUTWARD direction is (-iz, ix); the red marks are the
    // other side, because the direction of buoyage runs the other way.
    for (let d = spacing - carried; d < len; d += spacing) {
      const x = ax + ix * d;
      const z = az + iz * d;
      const red = side > 0;
      const n = red ? 1 : -1;
      out.push({
        x: x + -iz * hw * n,
        z: z + ix * hw * n,
        kind: red ? 'port' : 'starboard', // named for the boat coming home
        colour: red ? 0xc0392b : 0x2e9e52,
        topmark: red ? 'can' : 'cone',
      });
      side = -side;
      carried = 0;
    }
    carried = (carried + len) % spacing;
  }
  const end = C.path[C.path.length - 1];
  out.push({ x: end[0], z: end[1], kind: 'fairway', colour: 0xd44b3c, topmark: 'sphere' });
  /*
   * And a buoy that came out ashore is not a buoy.
   *
   * The marks are offset from the centreline by half the channel width, so
   * where the channel runs close to a headland one side of the pair lands on
   * the headland. Measured across the seventeen: three of them. A missing
   * mark is a gap in the buoyage; a mark standing in a field is the chart
   * lying about where the water is, which is worse.
   */
  return out.filter((k) => heightAt(k.x, k.z) < -0.3);
}

/**
 * The shoals shallow enough that the sea breaks over them.
 *
 * A hazard nothing marks is not a challenge, it is an ambush: the ocean is an
 * opaque plane at y=0, so a rock with a metre of water over it is completely
 * invisible from the helm and the first a child knows of it is the bang. The
 * chart answers for the deep ones. The shallow ones get broken water, drawn by
 * seamarks.js, and that split IS the difficulty gradient — what you can see,
 * and what you have to have read.
 */
export function dryingShoals(limit = 1.8) {
  const S = (MAP.waters && MAP.waters.shoals) || [];
  return S.filter((s) => s.top > -limit && s.r < 900);
}


/**
 * A corridor is a clearing, not a quarry.
 *
 * The rule was: anywhere inside the lane, take the ground down to the ceiling,
 * however far down that is. Measured, that removed 46% of Kestrel's land and
 * 42% of Fjord's, cutting up to 345 m on one and 800 m on the other — a bright
 * green cross carved through thirty of the thirty-two maps, and on Fjord a
 * canyon straight through both of its named mountains. It is invisible from
 * the cockpit on final, which is the only place anyone ever looked at it.
 *
 * So the cut is capped. Where the ground is gently above the lane it is taken
 * down and you get a valley; where it is a mountain, the mountain stays and
 * the map has a blocked approach, which is a fact about the map and something
 * its author can fix. Levelling a 300 m peak to make the numbers work is not
 * fixing it, it is hiding it.
 */
function clearForApproach(h, ceiling, w) {
  if (h <= ceiling || w <= 0) return h;
  const wanted = h - ceiling;
  return h - Math.min(wanted, MAX_APPROACH_CUT) * w;
}

/**
 * How high the ground may be, this far out along an approach.
 *
 * This was a FLAT ceiling — field elevation plus ten metres, held for five and
 * a half kilometres, in a band nearly a mile wide, in both directions. On an
 * island 2.4 km across that is not a corridor, it is a cross bulldozed through
 * the whole place, and it is why thirty of the thirty-two maps have a bright
 * green plus-sign carved into them. You cannot see it from the cockpit on
 * final, which is the only place anybody ever looked; you can see nothing else
 * the moment you look down at the island from above.
 *
 * An approach does not need a trench. It needs the ground to stay below the
 * glideslope, and a glideslope RISES. Three degrees from the threshold is what
 * every real instrument approach uses, and at five and a half kilometres that
 * is nearly three hundred metres of clearance — so the hills at the far end of
 * the valley keep their tops, and only what would actually be in the way is
 * taken down.
 *
 * Measured after the change: Kestrel's peak goes from 341 m to its declared
 * 300-odd, Fjord stops having a 3.3 by 5.2 km flat trench through both of its
 * named mountains, and the cross is gone from every map that had one.
 */
function approachCeiling(along, across, floorW, runwayLength, glidePath = true) {
  /*
   * Flat over the strip itself, then a climb-out gradient away from it.
   *
   * `along` is measured from the runway CENTRE, so the flat part only has to
   * reach the threshold — half the runway's own length. Past that the ceiling
   * climbs at the rate a light aeroplane climbs, which is what the corridor is
   * for: not a level trench to the horizon, a lane you can get out along.
   */
  const flat = (runwayLength || AIRPORT.runway.length || 1100) / 2;
  const rise = Math.max(0, along - flat) * APPROACH_SLOPE;
  // And the valley sides. The floor stays a runway's width across — wide
  // enough that a wandering final is still over flat ground — and climbs from
  // there, so a hill beside the lane keeps most of itself.
  const shoulder = Math.max(0, (across || 0) - 120) * APPROACH_SIDE_SLOPE;
  /*
   * And the floor is not a floor. Clamping to one number gives a valley with
   * a spirit-level bottom, which from three thousand feet is the one thing
   * that says "somebody levelled this". A few metres of undulation costs
   * nothing and no aeroplane ever notices it.
   */
  const roll = 9 * wobble(along * 1.7 + (floorW || 0) * 3.1, 0.0013, 5.1);
  const climbOut = AIRPORT.elev + 10 + rise + shoulder + roll;
  /*
   * And under the path you actually LAND on.
   *
   * The ceiling above rises at APPROACH_SLOPE, 0.12, which is 6.8 degrees —
   * a climb-out gradient — from the threshold, plus 10 m, plus up to 9 m of
   * roll. The PAPI's path is three degrees to the touchdown point, 200 m
   * inside the threshold. Measured over all 32 maps before this: the
   * three-degree path went INTO the ground on 19 of them, on at least one
   * end — 3.6 m on Kestrel 09 (a 44 m ridge 500 m short), 115 m on
   * Firewatch. A child following the lights flew into the hill, and the
   * TERRAIN warning was right to shout about it.
   *
   * So the ground also stays GLIDE_MARGIN under the three-degree surface to
   * touchdown (never lower than GLIDE_FLOOR above the field, so the ends of
   * the runway are an overrun, not a ditch), with the same valley sides and
   * no roll. The steeper climb-out ceiling still decides everywhere the
   * glide surface is higher, which is almost everywhere past a kilometre.
   */
  if (!glidePath) return climbOut;
  const toTouchdown = Math.max(0, along - (flat - TOUCHDOWN_INSET));
  // Its own, narrower valley: an aeroplane on final is over the centreline,
  // and a lane the full corridor wide under a three-degree ceiling is the
  // bulldozed cross again (it was, on Rigs, before this was narrowed).
  const glideSide = Math.max(0, (across || 0) - GLIDE_HALF_LANE) * GLIDE_SIDE_SLOPE;
  const glide = AIRPORT.elev + Math.max(GLIDE_FLOOR, toTouchdown * GLIDE_TAN - GLIDE_MARGIN) + glideSide;
  return Math.min(climbOut, glide);
}

/** The PAPI's touchdown point, this far inside each threshold (see RUNWAY in airport.js). */
const TOUCHDOWN_INSET = 200;
/** Three degrees: what the PAPI shows and every real instrument approach flies. */
const GLIDE_TAN = Math.tan((3 * Math.PI) / 180);
/** How far below that path the ground must stay. */
const GLIDE_MARGIN = 12;
/** The least the ground under the approach may sit above the field. */
const GLIDE_FLOOR = 3;
/** Half-width of the lane held under the glide surface, m, and how steeply its sides rise. */
const GLIDE_HALF_LANE = 90;
const GLIDE_SIDE_SLOPE = 0.5;

/** Level ground past each end of 09/27, m: ICAO's minimum runway end safety area. */
const RESA_LEVEL = 90;
/** ...then this far to hand over to the approach valley (240 m in all: ICAO's recommendation). */
const RESA_BLEND = 150;
/** Level either side of the centreline past the runway's own half-width, m. */
const RESA_MARGIN = 45;
/** And the skirt, sideways and back along the runway, over which it fades out. */
const RESA_SIDE = 60;
/** The deepest it cuts, m, and where past the level ground that limit fades out (from, to). */
const RESA_MAX_CUT = 8;
const RESA_FADE_FROM = 50;
const RESA_FADE = 170;
/**
 * Where something applied after it holds the ground (see cutBesideLater):
 * from this much of that thing's own blend weight the cut starts to fade,
 * and from this much it is gone; and the corner where a cut hill meets that
 * thing's height is rounded over this many metres.
 */
const RESA_KEEP_FROM = 0.3;
const RESA_KEEP = 0.8;
const RESA_ROUND = 4;

/**
 * Runway end safety areas: level, clear ground off both ends of the main
 * runway, on every map.
 *
 * A real runway has one at each end, so an aeroplane that lands long or stops
 * late rolls out onto flat grass. Here it rolled into a bank. The pad holds
 * the field level for 130 m past Kestrel's thresholds and then lets the hill
 * back in over its 190 m blend until the glide surface above clamps it, so
 * measured along the centreline: nothing for 130 m, then 9 m of climb by
 * 200 m out at up to 22% (35% on Fjord and Ember, 40% on Rigs), and a crest
 * where the clamp takes over (x 741 on Kestrel) sharp enough to lift a wheel
 * off at 11 m/s, 22 kt. The self-test's long landing rolled into it, hopped,
 * and was scored as a 34 kt touchdown on the grass. Where the pad is short
 * (Sennen, Skerries, Longbank, Firewatch) the ground was already 3-5 m above
 * the runway 90 m past its end. Over all 64 ends of 09/27, 45 had a crest
 * within 300 m that lifts a wheel under 30 m/s.
 *
 * So: level with the runway for RESA_LEVEL, or for as long as the pad already
 * holds it level if that is longer, then a ceiling that rises over RESA_BLEND
 * into the approach valley and meets it with the valley's own slope. It only
 * ever lowers ground, never below the field (so never below the sea). A
 * road, a harbour or authored flat ground still wins over it, because they
 * are applied after it, and the cut gives way in front of them rather than
 * steepen the bank up to them: see cutBesideLater. Three things keep it
 * from being a trench:
 *
 *   - The rise starts where the pad's blend starts, not at 90 m. Measured the
 *     other way, the pad's own steep climb crossed the new ceiling from below
 *     150-190 m out and left a crest there: 25-30 m/s on Kestrel, Fjord and
 *     Rigs, where it is 54 now.
 *   - Where the ground meets the ceiling the corner is rounded (a smooth
 *     minimum over `k`), which is what took Meridian's 27 end — a natural
 *     hump the ceiling runs up into — from 28 m/s to 43.
 *   - The cut is capped at RESA_MAX_CUT and the cap fades out. Firewatch's
 *     runway ends in a 50% hillside that no corridor clears; uncapped, this
 *     dug a slot 58 m deep into it and left a cliff where it stopped. Capped,
 *     it is a level bench and a cut face, 8 m at most, gone 260 m past the
 *     threshold, the steepest grade there 59% where the hill's own was 53%.
 *
 * Measured after, on lines every 5 m out to 125 m either side of the
 * centreline, 0-400 m past each threshold (convex curvature over 4 m): 2115
 * of the 3264 lines had a crest that lifts a wheel under 30 m/s, 1163 now.
 * On the centrelines alone 43 of 64 ends, 13 now, all of them ends this
 * does not touch (a coast dropping to the sea off the pad, or ground below
 * the ceiling 220-300 m out). Kestrel's centreline lifts a wheel only above
 * 55 m/s (09) and 57 m/s (27); 15 m south of it on 27, 35.6 m/s where it
 * was 18.1; no line on Kestrel is 0.2 m/s worse. Worse than before:
 * Meridian 27, where the ceiling hands over at the top of a natural hump
 * (45-66 m/s from 50 m south of the centreline to 40 m north, to 38-44;
 * 45, 50 and 55 m north 48.5 to 34.7, 31.5 to 27.9 and 28.3 to 26.0),
 * Carrier Group (27: 42-51 to 34-49; and 0.4 m/s on three lines, both
 * ends, that were already under 31) and Airfield Perimeter 09's south side
 * (61-75 to 45-59). Land lowered by more than 1 m: 0.09% of all 32 maps,
 * 8 m deepest (Firewatch), 6 m anywhere else. The approach clearance is
 * unchanged, and heightAt over a whole map costs the same.
 *
 * What it does NOT fix is the landing gear, and until that is fixed this
 * turns some overruns that ended in a hop into crashes. Rolling off Kestrel
 * at idle, stick centred, from 50 m short of the threshold (62 runs, 10-30
 * m/s, both ends, six types): before, the wheels left the ground in 45 runs
 * and 5 crashed; now they leave it in 1 and 14 crash. Skylark 1 to 3 of 12,
 * Courier 1 to 5 of 10, A320 0 to 2, 747 3 to 4, Tempest and Meridian none
 * either way. A Skylark or Courier at 20-30 m/s used to hop the crest and
 * roll on (2 of those 14 runs crashed); now it rolls up the 12-13% rise into
 * the approach valley, pitches nose-down where the rise eases 200-300 m out
 * (one Courier 440 m out) and strikes its propeller (8 of 14). That ground is
 * smooth (a wheel stays down below 55 m/s), and the A320's two and the 747's
 * one are 500-800 m out, on ground this does not touch: what changed is
 * where and how fast they arrive; the pitch-over is the gear's.
 * Sequencing after settleOnGear's rewrite does not help: the Skylark,
 * Courier and A320 runs with this on integrate/wishlist at 497b4d8 crash the
 * same 10 of 32 times, each within a metre of where they crash here.
 *
 * `x` is the world x, `d` metres past the nearer threshold (negative back
 * along the runway), `along` and `across` from the runway centre, as for
 * approachCeiling.
 */
function clearForOverrun(h, x, z, d, along, across, flat, flatW) {
  // Never below the field, and so never below the sea.
  const floor = Math.max(AIRPORT.elev, 0.5);
  if (h <= floor) return h;
  const rw = AIRPORT.runway;
  const p = AIRPORT.pad;
  // Where the pad stops holding this end level. The rise starts there, and
  // never before RESA_LEVEL.
  const padLevel = p ? (x > rw.cx ? p.x1 - (rw.cx + rw.length / 2) : rw.cx - rw.length / 2 - p.x0) : 0;
  const d0 = Math.max(RESA_LEVEL, padLevel);
  if (d >= d0 + RESA_FADE) return h;
  const halfW = rw.halfWidth + RESA_MARGIN;
  const w = (1 - smoothstep(halfW, halfW + RESA_SIDE, across)) * smoothstep(-RESA_SIDE, 0, d);
  if (w <= 0) return h;
  const t = smoothstep(d0, d0 + RESA_BLEND, d);
  const valley = t > 0 ? approachCeiling(along, across, laneWidth(CORRIDOR.halfWidth, along)) : floor;
  const ceiling = floor + (valley - floor) * t;
  const k = Math.min(ceiling - floor, (ceiling - floor) * (1 - t) + 0.9 * t * Math.max(0, valley - h));
  if (h <= ceiling - k) return h;
  let g = Math.min(h, ceiling);
  const gap = Math.abs(h - ceiling);
  if (gap < k) g -= (k / 4) * (1 - gap / k) * (1 - gap / k);
  const cut = Math.min(h - g, RESA_MAX_CUT * (1 - smoothstep(d0 + RESA_FADE_FROM, d0 + RESA_FADE, d))) * w;
  if (cut <= 0) return h;
  return cutBesideLater(h, h - cut, x, z, flat, flatW);
}

/**
 * What the cut leaves, given what is applied after the safety area: a road,
 * an authored flat, the harbour, the channel or a shoal.
 *
 * Those win, and should: the safety area cannot take away a road. But it can
 * still cut the ground in front of one, and that is worse than leaving it. On
 * Kestrel's 27 end the island road runs 50-80 m south of the centreline,
 * 5.5 m above the field, and the pad holds it off until its blend lets go
 * 150-170 m out, so its bank rises along the runway. The cut took the ground
 * at the foot of that bank from 1.2 m to 0.4 m and left the top where the
 * road put it: 30-65 m south of the centreline the crest there went from
 * lifting a wheel at 20.7-26.3 m/s to 16.5-20.6 (convex curvature over 4 m),
 * and a Skylark rolling off 50 m south at 25 m/s hopped 0.72 s instead of
 * 0.23 s and struck its propeller.
 *
 * Holding the cut off wherever the road's blend reaches was worse. That
 * blend reaches to within 5 m of the centreline, and 10-30 m south of it
 * the hill between the road and the runway stood 7-8 m high beside a
 * centreline cut to 3.5-4 m: a ridge 3.1 m above the centreline within
 * 15 m of it. A Meridian rolling off 27 at 20-30 m/s put its right wing tip
 * into it 195 m out, three runs in ten, where it had rolled on before.
 *
 * So each of them is read for its own blend weight `wt` (a road's from its
 * lateral blend, NOT the pad's fade that switches it off, because that fade
 * is exactly the "in front of" that went wrong) and its own height `y`:
 *
 *   - the cut may take the ground down to `y` and no lower, in proportion to
 *     `wt`. Ground below the road is the foot of its bank, and stays; a hill
 *     above it comes down to it, and leaves no ridge;
 *   - from RESA_KEEP_FROM of `wt` to RESA_KEEP, the cut fades out
 *     altogether. There the thing decides the ground, and all the cut could
 *     do is show through the pad's fade in front of it. Faded from 0.5 to 1,
 *     30 m south of Kestrel 27's centreline (where the road's weight is 0.65
 *     at the crest) the cut still showed through: that crest went from
 *     lifting a wheel at 26.3 m/s to 24.8 (4 m curvature), and 33 m south
 *     24.6 to 24.2. From 0.3 to 0.8 every line 1 m apart from 125 m south
 *     of that centreline to 125 m north is within 0.16 m/s of before or
 *     better. What it leaves is a slope up to the road beside the level
 *     centreline: 176 m out the ground 15 m south stands 1.5 m above the
 *     centreline and 32 m south 3.6 m, where before the cut both were level
 *     with it (held off across the whole blend, 3.1 m within 15 m; cut
 *     through regardless, as at first, 1.0 and 2.6 m but with the crest
 *     above);
 *   - the corner where the hill comes down to `y` is rounded over
 *     RESA_ROUND, or a bank running up into it gains a crest of its own.
 *
 * The flat's weight is its blend. The harbour, channel and shoals are asked
 * rather than re-derived: each is a lerp towards its own height, so what they
 * make of the ground cut and uncut gives back both. (None of the 32 maps has
 * water or a quay inside a safety area; a road overlaps one on Kestrel and
 * Airfield Perimeter, a flat at 0.3 weight on Drovers 27.)
 */
function cutBesideLater(h, cutTo, x, z, flat, flatW) {
  let g = cutTo;
  let keep = 0;
  if (flat && flatW > 0) {
    g = Math.max(g, heldTo(h, cutTo, flatW, flat.y));
    keep = smoothstep(RESA_KEEP_FROM, RESA_KEEP, flatW);
  }
  const W = MAP.waters;
  if (W) {
    // Under a millimetre h - cutTo can round to zero, and 0 / 0 is a NaN height.
    if (h - cutTo > 0.001) {
      const a = harbourHeight(channelHeight(shoalHeight(h, x, z), x, z), x, z);
      const b = harbourHeight(channelHeight(shoalHeight(cutTo, x, z), x, z), x, z);
      const wt = 1 - clamp((a - b) / (h - cutTo), 0, 1);
      if (wt > 0.001) {
        g = Math.max(g, heldTo(h, cutTo, wt, (a - h * (1 - wt)) / wt));
        keep = Math.max(keep, smoothstep(RESA_KEEP_FROM, RESA_KEEP, wt));
      }
    }
    const R = W.roads;
    for (let i = 0; R && i < R.length; i++) {
      const rd = R[i];
      if (x < rd._x0 || x > rd._x1 || z < rd._z0 || z > rd._z1) continue;
      const hw = rd.halfWidth || 18;
      const reach = hw + (rd.blend || 55);
      const p = rd.path;
      let near = Infinity;
      let sum = 0;
      let wsum = 0;
      // The road's distance and its own height, exactly as roadHeight finds them.
      for (let k = 1; k < p.length; k++) {
        const ax = p[k - 1][0];
        const az = p[k - 1][1];
        const ex = p[k][0] - ax;
        const ez = p[k][1] - az;
        const len2 = ex * ex + ez * ez;
        let t = len2 > 0 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + ex * t - x;
        const qz = az + ez * t - z;
        const d2 = qx * qx + qz * qz;
        if (d2 < near) near = d2;
        if (d2 < 40000) {
          const wk = 1 / (d2 + 400);
          sum += lerp(p[k - 1][2] ?? h, p[k][2] ?? h, t) * wk;
          wsum += wk;
        }
      }
      if (near >= reach * reach || wsum <= 0) continue;
      const wt = 1 - smoothstep(hw, reach, Math.sqrt(near));
      g = Math.max(g, heldTo(h, cutTo, wt, sum / wsum));
      keep = Math.max(keep, smoothstep(RESA_KEEP_FROM, RESA_KEEP, wt));
    }
  }
  return g + (h - g) * keep;
}

/** How low the cut may take `h` beside something of blend weight `wt` at height `y`: see cutBesideLater. */
function heldTo(h, cutTo, wt, y) {
  let to = Math.min(h, y);
  const gap = Math.abs(h - y);
  if (gap < RESA_ROUND) to -= (RESA_ROUND / 4) * (1 - gap / RESA_ROUND) * (1 - gap / RESA_ROUND);
  return to > cutTo ? cutTo + (to - cutTo) * wt : cutTo;
}

/**
 * A slow wobble in [0, 1]. Two sines at incommensurable rates: not noise, but
 * it never repeats over the five kilometres anybody sees of it, and it costs
 * two sines rather than three octaves of fbm on a function that runs a
 * quarter of a million times to build one chart tile.
 */
function wobble(t, rate, phase) {
  return 0.5 + 0.35 * Math.sin(t * rate + phase) + 0.15 * Math.sin(t * rate * 2.7 + phase * 1.9);
}

/**
 * The lane's own half-width at this distance out.
 *
 * A valley is not a corridor of constant width and an island with one through
 * it looks like an airfield somebody bulldozed — which is exactly what the
 * contact sheet showed. This keeps the lane at least 210 m wide either side,
 * which is wider than any final approach a ten-year-old flies, and lets it
 * open out and neck in between.
 */
function laneWidth(halfWidth, along) {
  return Math.max(210, halfWidth * (0.72 + 0.5 * wobble(along, 0.0011, 0.8)));
}

/* ==================================================================== *
 * The World Map's own shape: relief, eroded ranges, cliffs, rivers, lakes.
 *
 * Owner, Oct 26: "maps sad as hell" — the islands were flat, every one of
 * them. These terms exist only for islands and maps that carry the numbers
 * (worldmap/preview-data.js: an island's `relief`, `erode`, `cliff`; the
 * map's `calm`, `rivers`, `lakes`), which no regular map does, so the nine
 * flight maps and the rest come out of heightAt exactly as before.
 *
 *   relief  rolling country on a plains island: broad hills and valleys up
 *           to `relief` metres, faded out over the coast and to nothing in
 *           the CALM zones — every field's runway lanes, its site, every
 *           town and every road (tools/worldmap/preview-layout.mjs writes
 *           them), so the placement rules and the level ground are kept;
 *   erode   a ridge or a hill island's range made to rise to its middle and
 *           cut by sharp ridged gullies, instead of a flat-topped table;
 *   cliff   a coast that rises `cliff` metres in a few tens of metres;
 *   rivers  polylines with a water level at each point (falling to the sea),
 *           the ground cut to a bed below it and banks either side;
 *   lakes   a level, a radius, the ground cut to a bowl under it.
 * ==================================================================== */
let CALM = [];
let CALM_GRID = null;
const CALM_CELL = 4096;
let RIVERS = [];
let LAKES = [];
/** Road bridges' decks (World Map): what the wheels touch over a river; the ground under them stays the river's. */
let BRIDGES = [];
const RELIEF_NOISE = { octaves: 4, gain: 0.5, seed: 0 };
const ERODE_NOISE = { octaves: 3, gain: 0.55, seed: 0 };
const CLIFF_NOISE = { octaves: 2, seed: 77 };

function resolveShape(map) {
  CALM = [];
  CALM_GRID = null;
  RIVERS = [];
  LAKES = [];
  BRIDGES = [];
  RIVER_GRID = null;
  if (!map || !map.worldPreview) return;
  for (const b of map.bridges || []) {
    const r = b.halfWidth + 1;
    BRIDGES.push({ ...b, bx0: Math.min(b.ax, b.bx) - r, bx1: Math.max(b.ax, b.bx) + r, bz0: Math.min(b.az, b.bz) - r, bz1: Math.max(b.az, b.bz) + r });
  }
  for (const c of map.calm || []) {
    if (c.ax != null) {
      const r = c.r + c.blend;
      CALM.push({ ...c, seg: true, bx0: Math.min(c.ax, c.bx) - r, bx1: Math.max(c.ax, c.bx) + r, bz0: Math.min(c.az, c.bz) - r, bz1: Math.max(c.az, c.bz) + r });
    } else CALM.push({ ...c, seg: false, bx0: c.x0 - c.blend, bx1: c.x1 + c.blend, bz0: c.z0 - c.blend, bz1: c.z1 + c.blend });
  }
  // Binned, like the islands: the network's calm corridors are hundreds of entries.
  if (CALM.length > 24) {
    CALM_GRID = new Map();
    for (const c of CALM) {
      for (let i = Math.floor(c.bx0 / CALM_CELL); i <= Math.floor(c.bx1 / CALM_CELL); i++) {
        for (let j = Math.floor(c.bz0 / CALM_CELL); j <= Math.floor(c.bz1 / CALM_CELL); j++) {
          const key = i * 100003 + j;
          let l = CALM_GRID.get(key);
          if (!l) CALM_GRID.set(key, (l = []));
          l.push(c);
        }
      }
    }
  }
  for (const r of map.rivers || []) {
    const reach = r.halfWidth + r.bank;
    let bx0 = Infinity;
    let bx1 = -Infinity;
    let bz0 = Infinity;
    let bz1 = -Infinity;
    for (const p of r.path) {
      bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]);
      bz0 = Math.min(bz0, p[1]); bz1 = Math.max(bz1, p[1]);
    }
    RIVERS.push({ ...r, bx0: bx0 - reach, bx1: bx1 + reach, bz0: bz0 - reach, bz1: bz1 + reach });
  }
  for (const l of map.lakes || []) LAKES.push({ ...l, reach: l.r + (l.bank || 260) });
  for (const l of LAKES) Object.assign(l, { bx0: l.x - l.reach, bx1: l.x + l.reach, bz0: l.z - l.reach, bz1: l.z + l.reach });
  // The rivers' segments binned (a river's box covers half the mainland; a sample asks only its own square's).
  RIVER_GRID = new Map();
  RIVERS.forEach((r, ri) => {
    const reach = r.halfWidth + r.bank;
    const p = r.path;
    for (let k = 1; k < p.length; k++) {
      for (let i = Math.floor((Math.min(p[k - 1][0], p[k][0]) - reach) / RIVER_CELL); i <= Math.floor((Math.max(p[k - 1][0], p[k][0]) + reach) / RIVER_CELL); i++) {
        for (let j = Math.floor((Math.min(p[k - 1][1], p[k][1]) - reach) / RIVER_CELL); j <= Math.floor((Math.max(p[k - 1][1], p[k][1]) + reach) / RIVER_CELL); j++) {
          const key = i * 100003 + j;
          let c = RIVER_GRID.get(key);
          if (!c) RIVER_GRID.set(key, (c = []));
          c.push(ri, k);
        }
      }
    }
  });
}
const RIVER_CELL = 1024;
let RIVER_GRID = null;

/** How calm the ground must be here, 0..1 (1: no relief at all). */
export function calmAt(x, z) {
  let w = 0;
  const list = CALM_GRID ? CALM_GRID.get(Math.floor(x / CALM_CELL) * 100003 + Math.floor(z / CALM_CELL)) || [] : CALM;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (x < c.bx0 || x > c.bx1 || z < c.bz0 || z > c.bz1) continue;
    let k;
    if (c.seg) {
      const dx = c.bx - c.ax;
      const dz = c.bz - c.az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l2));
      const d = Math.hypot(x - c.ax - dx * t, z - c.az - dz * t);
      k = 1 - smoothstep(c.r, c.r + c.blend, d);
    } else {
      const inX = smoothstep(c.x0 - c.blend, c.x0, x) * (1 - smoothstep(c.x1, c.x1 + c.blend, x));
      const inZ = smoothstep(c.z0 - c.blend, c.z0, z) * (1 - smoothstep(c.z1, c.z1 + c.blend, z));
      k = inX * inZ;
    }
    if (k > w) {
      w = k;
      if (w >= 1) return 1;
    }
  }
  return w;
}

/** Rolling country on a plains island: broad hills, wide valleys, flat where it must be. */
function relief(x, z, isl, m) {
  const inland = smoothstep(0.1, 0.55, m);
  if (inland <= 0) return 0;
  const calm = calmAt(x, z);
  if (calm >= 1) return 0;
  RELIEF_NOISE.seed = isl.seed * 5 + 1;
  const n = fbm(x / 5200, z / 5200, RELIEF_NOISE);
  const rolling = smoothstep(0.24, 0.8, n);
  return inland * isl.relief * Math.pow(rolling, 1.3) * (1 - calm);
}

/** A range that rises to its middle, with ridged gullies cut down its sides. */
function eroded(local, x, z, isl, inland) {
  const d = Math.min(1, Math.hypot(x - isl.cx, z - isl.cz) / isl.radius);
  const dome = 1 - d * d;
  ERODE_NOISE.seed = isl.seed * 11 + 3;
  const r = 1 - Math.abs(fbm(x / 1100, z / 1100, ERODE_NOISE) - 0.5) * 2;
  const g = 1 - Math.abs(fbm(x / 360 + 9, z / 360, ERODE_NOISE) - 0.5) * 2;
  return local * (0.5 + 0.5 * dome) + inland * isl.erode * (Math.pow(r, 2.2) * 0.75 + Math.pow(g, 3) * 0.25 - 0.32);
}

/** Rivers and lakes into the ground: a bed under the water, banks up to the land. */
function carveWaters(h, x, z) {
  const cell = RIVER_GRID ? RIVER_GRID.get(Math.floor(x / RIVER_CELL) * 100003 + Math.floor(z / RIVER_CELL)) : null;
  for (let c = 0; cell && c < cell.length;) {
    const ri = cell[c];
    const r = RIVERS[ri];
    const p = r.path;
    let best = Infinity;
    let lv = 0;
    // This river's segments in this square (they are listed together).
    for (; c < cell.length && cell[c] === ri; c += 2) {
      const k = cell[c + 1];
      const ax = p[k - 1][0];
      const az = p[k - 1][1];
      const dx = p[k][0] - ax;
      const dz = p[k][1] - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) {
        best = d;
        lv = p[k - 1][2] + (p[k][2] - p[k - 1][2]) * t;
      }
    }
    const reach = r.halfWidth + r.bank;
    if (best >= reach) continue;
    const bed = lv - r.depth;
    // The channel: the bed across the water, then the bank rising to the land.
    const k = smoothstep(r.halfWidth * 0.6, reach, best);
    const cut = bed + (Math.max(h, lv + 0.6) - bed) * k;
    if (cut < h) h = cut;
  }
  for (let i = 0; i < LAKES.length; i++) {
    const l = LAKES[i];
    if (x < l.bx0 || x > l.bx1 || z < l.bz0 || z > l.bz1) continue;
    const d = Math.hypot(x - l.x, z - l.z);
    if (d >= l.reach) continue;
    const bowl = l.level - l.depth * (1 - smoothstep(0, l.r, d) * 0.7);
    const k = smoothstep(l.r * 0.92, l.reach, d);
    const cut = bowl + (Math.max(h, l.level + 0.6) - bowl) * k;
    if (cut < h) h = cut;
  }
  return h;
}

/** The bridge deck under this point, or null (World Map). */
export function bridgeAt(x, z) {
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    if (x < b.bx0 || x > b.bx1 || z < b.bz0 || z > b.bz1) continue;
    const dx = b.bx - b.ax;
    const dz = b.bz - b.az;
    const l2 = dx * dx + dz * dz || 1;
    const t = ((x - b.ax) * dx + (z - b.az) * dz) / l2;
    if (t < 0 || t > 1) continue;
    const d = Math.abs((x - b.ax) * dz - (z - b.az) * dx) / Math.sqrt(l2);
    if (d <= b.halfWidth) return b;
  }
  return null;
}

/** The World Map's bridges as resolved (the feature draws their structure). */
export function shapeBridges() {
  return BRIDGES;
}

/** The World Map's rivers and lakes, as applyMap resolved them (worldmap/waters.js draws them). */
export function shapeWaters() {
  return { rivers: RIVERS, lakes: LAKES };
}

/** True while groundHeightAt is sampling: the decks are not ground. */
let SKIP_DECKS = false;

/**
 * The ground and sea floor only — no carrier deck or rig on top.
 *
 * What a terrain MESH is built from. heightAt answers "what do the wheels
 * touch", which over a carrier is the 104 m flight deck; a ground mesh built
 * from that is a 360 x 1,500 m plateau of grass and cliff standing in the sea
 * with the ship buried inside it (World Map — Preview, owner playtest Oct 26:
 * the streamed tiles primed on the main thread after the carrier registered
 * its deck). Physics keeps heightAt; anything that draws the ground uses this.
 */
export function groundHeightAt(x, z) {
  if (!PLATFORMS.length && !BRIDGES.length) return heightAt(x, z);
  SKIP_DECKS = true;
  try {
    return heightAt(x, z);
  } finally {
    SKIP_DECKS = false;
  }
}

export function heightAt(x, z) {
  // A deck wins over whatever is underneath it — that is the point of a deck.
  // Not, however, while the authored flats are being measured: a carrier
  // moored across a quay would hand the quay a twenty-metre deck height and
  // bury the harbour under it for the rest of the session.
  if (PLATFORMS.length && !RESOLVING && !SKIP_DECKS) {
    const p = platformAt(x, z);
    if (p) return p.y;
  }
  // A road bridge's deck, the same way (World Map: the river stays under it).
  if (BRIDGES.length && !RESOLVING && !SKIP_DECKS) {
    const b = bridgeAt(x, z);
    if (b) return b.y;
  }

  // Past the World Map's sea (worldmap/farlands.js); nothing on any other map.
  if (MAP._outer && MAP._outer.past(x, z)) return MAP._outer.height(x, z);

  /*
   * Authored level ground, found here so the airfield short-circuit below
   * cannot skip past it. On the nine maps that have no flats this is a single
   * array-length check; on a courier map it is about twenty compares, against
   * the three fbm evaluations the island loop below is about to do.
   */
  const flat = FLATS.length ? flatAt(x, z) : null;
  const flatW = flat ? FLAT_W : 0;

  // Ground operations happen almost entirely on the airfield, so short-circuit
  // the whole noise stack when we are well inside the flattened plateau.
  const padW = padWeight(x, z);
  if (padW > 0.9995 && !flat) return AIRPORT.elev;

  let h = SEA_FLOOR;

  const isles = ISLAND_GRID ? islandsNear(x, z) : ISLANDS;
  for (let i = 0; i < isles.length; i++) {
    const isl = isles[i];
    const m = islandField(x, z, isl);
    if (m <= 0.0001) continue;

    const s = 1 / 900;
    const hills = fbm(x * s, z * s, { octaves: 4, gain: 0.52, seed: isl.seed * 7 });
    const ridge =
      1 - Math.abs(fbm(x * s * 0.45 + 30, z * s * 0.45, { octaves: 3, seed: isl.seed * 13 }) - 0.5) * 2;
    const detail = fbm(x / 130, z / 130, { octaves: 2, seed: isl.seed * 3 });

    // Beach → inland: rise quickly out of the water, then roll into whatever
    // shape this island is supposed to be.
    let local;
    switch (isl.profile) {
      case 'plains': {
        // Wide and gentle. No ridge term at all, so there is nothing steep
        // anywhere — this is the map you learn to land on.
        const inland = smoothstep(0.02, 0.6, m);
        local =
          lerp(-4, 22, smoothstep(0, 0.3, m)) + inland * hills * isl.peak * 0.85 + inland * detail * 5;
        // World Map: rolling country, down to the level ground the fields, towns and roads need.
        if (isl.relief) local += relief(x, z, isl, m);
        break;
      }
      case 'flat': {
        // A sandy cay barely out of the water: broad beaches, a low spine of
        // scrub down the middle.
        const inland = smoothstep(0.04, 0.5, m);
        local =
          lerp(-3, 9, smoothstep(0, 0.36, m)) + inland * hills * isl.peak * 0.6 + inland * detail * 3;
        break;
      }
      case 'ridge': {
        // Steep and craggy, with the ridges running right down into the water.
        const inland = smoothstep(0.01, 0.42, m);
        local =
          lerp(-8, 34, smoothstep(0, 0.2, m)) +
          inland * (Math.pow(ridge, 1.5) * isl.peak * 1.05 + hills * isl.peak * 0.3) +
          inland * detail * 15;
        // World Map: a range that rises to its middle, cut by gullies, not a table.
        if (isl.erode) local = eroded(local, x, z, isl, inland);
        break;
      }
      case 'cone': {
        // A volcano, shaped from the radius and not from `m`, which saturates
        // at 1 across the middle and made a flat table with no crater. The
        // summit is the crater rim, the flanks fall away from there with a
        // real cone's slight concavity, and the middle is a bowl to fly into.
        const dRel = Math.min(1, Math.hypot(x - isl.cx, z - isl.cz) / isl.radius);
        const rimRel = (isl.craterRadius || isl.radius * 0.12) / isl.radius;
        const inland = smoothstep(0.02, 0.5, m);

        // 1 at the rim, 0 down at the shoreline.
        const flank = Math.pow(clamp((1 - dRel) / (1 - rimRel), 0, 1), 1.55);
        // Radial gullies down the flanks, at three rates that do not divide
        // into each other: one sine gives identical flutes, a dartboard from above.
        const ang = Math.atan2(z - isl.cz, x - isl.cx);
        const flute =
          0.55 * Math.sin(ang * 9 + isl.seed) +
          0.28 * Math.sin(ang * 17 + isl.seed * 1.7) +
          0.17 * Math.sin(ang * 29 + isl.seed * 0.6);
        const gully = (flute * 0.5 + 0.5) * smoothstep(rimRel, 0.85, dRel);
        // The crater bowl: flat-floored in the middle, up to the rim.
        const bowl = 1 - smoothstep(rimRel * 0.55, rimRel, dRel);

        local =
          lerp(-5, 20, smoothstep(0, 0.3, m)) +
          inland * (flank * isl.peak * (1 - gully * 0.045) + hills * isl.peak * 0.06) -
          inland * (isl.crater || 0) * bowl +
          inland * detail * 7;
        break;
      }
      default: {
        const inland = smoothstep(0.02, 0.55, m);
        local =
          lerp(-4, 26, smoothstep(0, 0.28, m)) +
          inland * (hills * isl.peak * 0.55 + Math.pow(ridge, 2.2) * isl.peak * 0.75) +
          inland * detail * 9;
        if (isl.erode) local = eroded(local, x, z, isl, inland);
      }
    }

    // Islands are far apart, so max() keeps each coastline clean.
    let candidate = lerp(SEA_FLOOR, local, smoothstep(0, 0.16, m));
    // World Map: a coast that is a cliff rather than a slope.
    if (isl.cliff) candidate += isl.cliff * smoothstep(0.095, 0.13, m) * (0.55 + 0.45 * fbm(x / 600, z / 600, CLIFF_NOISE));
    if (candidate > h) h = candidate;
  }

  // World Map: the desert's dunes (worldmap/biomes.js), then rivers and lakes (worldmap/waters.js).
  if (MAP._sculpt) h = MAP._sculpt(h, x, z, calmAt);
  if (RIVERS.length || LAKES.length) h = carveWaters(h, x, z);

  if (padW > 0) h = lerp(h, AIRPORT.elev, padW);

  // The outlying strip. Its elevation is resolved once at map load rather than
  // read from the map every call, so a map may write `elev: 'auto'` and stop
  // guessing at a number it cannot know.
  const outW = RESOLVING ? 0 : outpostWeight(x, z);
  if (outW > 0) h = lerp(h, OUTPOST_ELEV, outW);

  // Approach corridor. Without this the airfield sits in a bowl with 1,100 ft
  // hills a kilometre off each end of the runway, and every take-off and every
  // approach flies straight into one. Keeping the extended centreline low turns
  // it into a valley through the hills, which is both flyable and good-looking.
  const along = Math.abs(x - AIRPORT.runway.cx);
  const across = Math.abs(z - AIRPORT.runway.cz);
  if (along < CORRIDOR.length && across < (CORRIDOR.halfWidth + CORRIDOR.blend) * 1.5) {
    const hw = laneWidth(CORRIDOR.halfWidth, along);
    const bl = CORRIDOR.blend * (0.75 + 0.5 * wobble(along, 0.0019, 2.6));
    if (across < hw + bl) {
      const lateral = 1 - smoothstep(hw, hw + bl, across);
      const longitudinal = 1 - smoothstep(CORRIDOR.fadeFrom, CORRIDOR.length, along);
      const w = lateral * longitudinal;
      h = clearForApproach(h, approachCeiling(along, across, hw), w);
    }
  }

  // And level ground off both ends of it: see clearForOverrun.
  const resaD = along - AIRPORT.runway.length / 2;
  if (resaD > -RESA_SIDE && across < AIRPORT.runway.halfWidth + RESA_MARGIN + RESA_SIDE) {
    h = clearForOverrun(h, x, z, resaD, along, across, flat, flatW);
  }

  /*
   * And the same the other way, for 18/36. A second runway you cannot approach
   * is not a second runway.
   *
   * Which way "the other way" runs has to be read off the runway rather than
   * assumed. This measured `along` up the z axis and `across` up x whatever
   * the map said, which is right for a strip on heading 180 and wrong at Los
   * Angeles, where the second runway is parallel to the first: there the
   * canyon was cut sideways across the runway and off into the ground either
   * side of it, while the approach it exists to clear was left alone.
   */
  const r2 = AIRPORT.runway2;
  /*
   * A map may have one runway. regionWeight and isOnRunway2 already allowed
   * for that; this did not, and reading a heading off nothing threw a
   * TypeError on the very first height sample — before a single frame was
   * drawn, so the whole game came up black. Found by building a boat map
   * whose airfield is one grass strip.
   */
  if (r2) {
    const r2AlongX = Math.abs((((r2.headingDeg ?? 180) % 180) - 90)) < 45;
    const along2 = r2AlongX ? Math.abs(x - r2.cx) : Math.abs(z - r2.cz);
    const across2 = r2AlongX ? Math.abs(z - r2.cz) : Math.abs(x - r2.cx);
    if (along2 < CORRIDOR2.length && across2 < (CORRIDOR2.halfWidth + CORRIDOR2.blend) * 1.5) {
      const hw2 = laneWidth(CORRIDOR2.halfWidth, along2 + 1900);
      const bl2 = CORRIDOR2.blend * (0.75 + 0.5 * wobble(along2 + 1900, 0.0019, 2.6));
      if (across2 < hw2 + bl2) {
        const lateral = 1 - smoothstep(hw2, hw2 + bl2, across2);
        const longitudinal = 1 - smoothstep(CORRIDOR2.fadeFrom, CORRIDOR2.length, along2);
        const w = lateral * longitudinal;
        // 18/36 keeps its climb-out ceiling only: see the glide surface note.
        h = clearForApproach(h, approachCeiling(along2, across2, hw2, r2.length, false), w);
      }
    }
  }

  /*
   * Last, so a shoal can raise the sea floor without fighting the island
   * field or the approach corridors — and so that a map with no `waters`
   * block pays one property read and nothing else.
   */
  // Harbour, dredged channel, shoals and roads. Last, because a harbour wins
  // over the ground it was dug out of, and because every one of them rejects
  // on a bounding box before it costs anything.
  /*
   * Authored level ground, applied LAST so it beats everything else.
   *
   * The pad goes on before the approach corridors, which is right for a pad —
   * the corridor should be free to carve a valley through a hill the airfield
   * happens to sit under. A quay is the opposite: whoever wrote the map said
   * the ground is level here, and nothing downstream should argue. Putting it
   * last also means the causeway on Cullen Sands survives the corridor running
   * the length of it, which it would not if the order were the other way.
   */
  if (flat && flatW > 0) h = lerp(h, flat.y, flatW);

  return MAP.waters ? applyWaters(h, x, z) : h;
}

/** Surface normal from finite differences — used for tyre friction and props. */
export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 4;
  const hl = heightAt(x - e, z);
  const hr = heightAt(x + e, z);
  const hd = heightAt(x, z - e);
  const hu = heightAt(x, z + e);
  out.set(hl - hr, 2 * e, hd - hu).normalize();
  return out;
}

/** The main runway and any parallel to it (extraRunways), main first. */
export function runwayLanes() {
  const out = [AIRPORT.runway];
  for (const r of AIRPORT.runways || []) if (r && r !== AIRPORT.runway && Math.abs((((r.headingDeg ?? 90) % 180) + 180) % 180 - 90) < 5) out.push(r);
  return out;
}

export function isOnRunway(x, z, margin = 0) {
  const r = AIRPORT.runway;
  return (
    Math.abs(z - r.cz) <= r.halfWidth + margin &&
    Math.abs(x - r.cx) <= r.length / 2 + margin
  );
}

/**
 * The second runway.
 *
 * It used to be assumed north-south, because on Kestrel it is. At a real field
 * the second strip may well be parallel to the first — that is exactly what
 * makes Los Angeles feel like Los Angeles — so it now reads its own heading
 * and tests along whichever axis it actually lies on. Assuming was fine while
 * there was one airport; it is a silent bug the moment there are four.
 */
export function isOnRunway2(x, z, margin = 0) {
  const r = AIRPORT.runway2;
  if (!r) return false;
  const alongX = Math.abs((((r.headingDeg ?? 180) % 180) - 90)) < 45;
  if (alongX) {
    return (
      Math.abs(z - r.cz) <= r.halfWidth + margin &&
      Math.abs(x - r.cx) <= r.length / 2 + margin
    );
  }
  return (
    Math.abs(x - r.cx) <= r.halfWidth + margin &&
    Math.abs(z - r.cz) <= r.length / 2 + margin
  );
}

/*
 * Other fields' runways, 09/27, on a map that has more than one airport (the
 * World Map preview sets them: features/world-preview.js). Empty on every
 * other map, so the test below is one length check there.
 */
let OTHER_RUNWAYS = [];
export function setOtherRunways(list) {
  OTHER_RUNWAYS = Array.isArray(list) ? list.map((r) => ({ cx: r.cx, cz: r.cz, length: r.length, halfWidth: r.halfWidth })) : [];
}
/** The list itself, for the look-ahead. */
export function otherRunwayList() {
  return OTHER_RUNWAYS;
}
/** The other field's runway under this point, or null. */
export function otherRunwayAt(x, z, margin = 0) {
  for (let i = 0; i < OTHER_RUNWAYS.length; i++) {
    const r = OTHER_RUNWAYS[i];
    if (Math.abs(z - r.cz) <= r.halfWidth + margin && Math.abs(x - r.cx) <= r.length / 2 + margin) return r;
  }
  return null;
}

/** On either runway — what landing scoring and the ATC should ask. */
export function isOnAnyRunway(x, z, margin = 0) {
  return isOnRunway(x, z, margin) || isOnRunway2(x, z, margin) || (OTHER_RUNWAYS.length > 0 && !!otherRunwayAt(x, z, margin));
}

/**
 * Which runway the wind favours, and by how much.
 * Returns the better of the four directions with its head- and crosswind.
 */
export function bestRunway(windDirDeg, windKts) {
  const options = [
    { name: '09', headingDeg: 90, runway: AIRPORT.runway },
    { name: '27', headingDeg: 270, runway: AIRPORT.runway },
    { name: '18', headingDeg: 180, runway: AIRPORT.runway2 },
    { name: '36', headingDeg: 360, runway: AIRPORT.runway2 },
  ].map((o) => {
    const rel = ((windDirDeg - o.headingDeg + 540) % 360) - 180;
    const rad = (rel * Math.PI) / 180;
    return {
      ...o,
      headwind: Math.cos(rad) * windKts,
      crosswind: Math.abs(Math.sin(rad)) * windKts,
    };
  });
  // Most headwind wins; a tailwind is disqualifying before anything else.
  options.sort((a, b) => b.headwind - a.headwind);
  return options[0];
}

/** True when the point is paved (runway, taxiway or apron). */
export function isPaved(x, z) {
  // A steel deck is as paved as it gets.
  if (PLATFORMS.length && platformAt(x, z)) return true;
  if (isOnRunway(x, z, 2)) return true;
  // The crosswind runway.
  if (isOnRunway2(x, z, 2)) return true;
  // Taxiway running parallel, south of the runway.
  if (Math.abs(z + 95) <= 12 && Math.abs(x) <= 430) return true;
  // Two connectors.
  if (Math.abs(x - -430) <= 12 && z >= -95 && z <= 0) return true;
  if (Math.abs(x - 0) <= 12 && z >= -95 && z <= 0) return true;
  // Apron.
  // The apron runs right up to the taxiway edge. It used to stop 3 m short,
  // leaving a strip of grass between them that you had to taxi across.
  if (x >= -260 && x <= 100 && z >= -190 && z <= -106) return true;
  /*
   * Everything else the airport layout paved.
   *
   * The rectangles above are Kestrel's and only Kestrel's. The airport now
   * lays out taxiways, aprons and hangar lead-ins per map, and on 26 of the 32
   * maps those were grass as far as the wheels were concerned: the aeroplane
   * rolled on painted tarmac with grass friction. The layout registers its own
   * test here on every world build (src/world/airport.js).
   */
  if (pavedExtra && pavedExtra(x, z)) return true;
  /*
   * Authored made ground: a quay, a yard, the Site's ice strip. Levelled and
   * surfaced by the map, so the tyres roll on it as on a runway (ice keeps
   * its own grip rule — iceAt(), read by the same contact code).
   */
  if (FLATS.length) {
    // The made surface itself, not its skirt (see SURFACE_CORE).
    const f = coreFlatAt(x, z);
    if (f && (f.surface === 'tarmac' || (f.surface === 'ice' && iceAt(x, z)))) return true;
  }
  return false;
}

let pavedExtra = null;

/**
 * Made ground the airport layout knows on every map: taxiways, aprons, hangar
 * lead-ins. Called on every world build. The test runs in the wheel-contact
 * loop, so it must reject on a bounding box first and allocate nothing.
 */
export function setPavedExtra(fn) {
  pavedExtra = typeof fn === 'function' ? fn : null;
}

/** How much of the land at (x, z) is kept open (0..1): the airfield, made ground, the approach lanes. What landCover wants. */
export function openAt(x, z) {
  const f = FLATS.length ? flatAt(x, z) : null;
  if (f && f.clear !== false) return 1;
  const lane = (1 - smoothstep(CORRIDOR.halfWidth - 60, CORRIDOR.halfWidth + 60, Math.abs(z))) * (Math.abs(x) < CORRIDOR.length ? 1 : 0);
  return Math.max(padWeight(x, z) > 0 ? 1 : 0, lane);
}

function buildChunk(centerX, centerZ, size, segments, materialFactory) {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const count = pos.count;
  const blend = new Float32Array(count * 3);
  const climate = landClimate(MAP);
  const land = climate === null ? null : new Float32Array(count * 3);
  const cover = [0, 0, 0];
  const arr = pos.array;

  // Pass 1: sample the height once per vertex. PlaneGeometry lays vertices out
  // row by row, which lets pass 2 read slopes straight out of this array
  // instead of calling the (expensive) height function four more times.
  const W = segments + 1;
  const heights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = arr[i * 3] + centerX;
    const z = arr[i * 3 + 2] + centerZ;
    const h = heightAt(x, z);
    heights[i] = h;
    arr[i * 3 + 1] = h;
  }
  pos.needsUpdate = true;

  // Pass 2: slope from neighbouring samples → sand / grass / rock weights.
  const spacing = size / segments;
  for (let iy = 0; iy < W; iy++) {
    for (let ix = 0; ix < W; ix++) {
      const i = iy * W + ix;
      const h = heights[i];
      const hl = heights[iy * W + Math.max(0, ix - 1)];
      const hr = heights[iy * W + Math.min(W - 1, ix + 1)];
      const hd = heights[Math.max(0, iy - 1) * W + ix];
      const hu = heights[Math.min(W - 1, iy + 1) * W + ix];
      const slope = Math.hypot(hr - hl, hu - hd) / (2 * spacing);

      let sand = 1 - smoothstep(2, 30, h);
      let rock = clamp(smoothstep(0.30, 0.95, slope) * 0.9 + smoothstep(150, 300, h) * 0.5, 0, 1);
      let grass = clamp(1 - sand - rock, 0, 1);
      // The airfield plateau is mown grass, never sand or rock.
      const x = arr[i * 3] + centerX;
      const z = arr[i * 3 + 2] + centerZ;
      if (Math.abs(x) < 900 && z > -420 && z < 360 && Math.abs(h - AIRPORT.elev) < 3) {
        sand = 0;
        rock = 0;
        grass = 1;
      }
      const sum = sand + grass + rock || 1;
      blend[i * 3] = sand / sum;
      blend[i * 3 + 1] = grass / sum;
      blend[i * 3 + 2] = rock / sum;
      if (land) {
        landCover(x, z, h, slope, climate, openAt(x, z), cover);
        land.set(cover, i * 3);
      }
    }
  }

  if (land) geo.setAttribute('aLand', new THREE.BufferAttribute(land, 3));
  geo.setAttribute('aBlend', new THREE.BufferAttribute(blend, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, materialFactory());
  mesh.position.set(centerX, 0, centerZ);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.onBeforeRender = seaCut;
  return mesh;
}

/*
 * Medium and up: two additions to the terrain shader, injected only there so
 * Low's shader source is byte-for-byte what it always was.
 *
 *   Cloud shadows. clouds.js paints each puff's footprint (cast along the
 *   sun) into a small texture round the aeroplane; here it takes that much
 *   off the SUN's light only, inside three's own directional-light loop, so
 *   the sky still lights a hillside under a cloud. A fade at the texture's
 *   edge hides where it stops.
 *
 *   Cliffs that do not smear. The rock layer is projected straight down like
 *   everything else, which stretches it into streaks on a steep face. Where
 *   the ground is steep it is also sampled on two upright planes (world X–Y
 *   and Z–Y, in metres), blended by which way the face looks, and that
 *   replaces the smeared sample by how steep it is and how much rock there
 *   is (vBlend.z). Two texture reads, and only where there is rock.
 */
const RICH_VERTEX_COMMON = '\nvarying vec2 vCloudXZ;\nvarying vec3 vCliffN;\nuniform vec2 uRenderOrigin;';
const RICH_VERTEX_BEGIN = `
  vec4 richWorld = modelMatrix * vec4(transformed, 1.0);
  vCloudXZ = richWorld.xz + uRenderOrigin;
  vCliffN = normalize(objectNormal);`;
const RICH_FRAGMENT_COMMON = `
         varying vec2 vCloudXZ;
         varying vec3 vCliffN;` + CLOUD_SHADE_GLSL;
// After texRock is sampled, before the layers are blended.
const RICH_FRAGMENT_ROCK = `
        if (vBlend.z > 0.02) {
          float steep = smoothstep(0.86, 0.55, vCliffN.y);
          if (steep > 0.0) {
            vec2 wx = vec2(vCloudXZ.y, vGroundY) / 38.0;
            vec2 wz = vec2(vCloudXZ.x, vGroundY) / 38.0;
            vec2 aw = abs(vCliffN.xz) + 1e-3;
            aw /= (aw.x + aw.y);
            vec4 side = texture2D(uRock, wx) * aw.x + texture2D(uRock, wz) * aw.y;
            side.rgb *= uTintRock;
            texRock = mix(texRock, side, steep);
          }
        }`;
// The cross-faded, drifting cloud shade (clouds.js CLOUD_SHADE_GLSL): 1 lit .. 0 shaded.
/*
 * The swash (Medium and up): a soft broken white line on the last half metre of sand. Drawn on the land, which knows
 * where the waterline is (the sea knows its depth to a coarse texel). It does not move, so it cannot flicker.
 */
const RICH_FRAGMENT_SWASH = `
        {
          float up = vGroundY - max(uSeaCut, -9.0);
          float lace = smoothstep(0.35, 0.6, tint * 0.75 + mask * 0.25);
          float swash = (1.0 - smoothstep(0.1, 0.55 + 0.5 * lace, up)) * smoothstep(0.35, 0.8, vBlend.x) * (0.35 + 0.65 * lace);
          blended.rgb = mix(blended.rgb, vec3(0.9, 0.93, 0.94), swash * 0.72);
        }`;
const RICH_FRAGMENT_SHADE = `
        float cloudShade = cloudShadeAt(vCloudXZ);`;
const LIGHTS_WITH_CLOUD_SHADE = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= cloudShade;'
);

/**
 * Where the terrain stops being drawn: sea level, while the camera is above it.
 *
 * THE FLICKER (the owner: "graphic errors that can cause seziure"). The sea is
 * an opaque plane at y = 0 and the terrain carries on underneath it, a few
 * metres down over every beach, bank and shoal. Which of the two is nearer is
 * the depth buffer's call, and with a 0.4 m near plane and a 60 km far plane
 * its step is about 15 m at 10 km. So from the air every pixel where the sea
 * floor lies within a few metres of the surface was decided at random, again
 * every frame: measured from 27,700 ft over Kestrel (tests/flicker-probe.js),
 * 3% of the screen flickering more than three times a second, the shelf round
 * the island and the sandbanks as strobing discs, all of it gone with the
 * terrain or the sea hidden.
 *
 * With the camera above the sea, nothing under the sea can be seen: a ray
 * that reaches ground below y = 0 has gone through the surface first. So
 * those fragments are not drawn at all and never enter the depth contest;
 * the sea (pushed a little back in depth, render/depth-layers.js) loses to anything
 * of the land above it. Exactly the same picture, decided by height instead
 * of by depth precision. The camera below the sea (nothing does that today)
 * gets the old behaviour: the cut drops out of the way.
 */
export const SEA_CUT = { value: 0 };
/** The season on the ground (features/weather/seasons.js): x autumn, y winter, z lush, w the season's snow line (m; 0 none). Neutral until set. */
export const SEASON_LOOK = { value: new THREE.Vector4(0, 0, 0, 0) };
export function seaCut(renderer, scene, camera) {
  SEA_CUT.value = camera.position.y > 0 ? SEA_CUT.d || 0 : -1e9;
}

/**
 * Terrain material: three procedural textures blended per-vertex by
 * height + slope, with a low-frequency tint to hide the tiling.
 */
export function makeTerrainMaterial(quality = 'high', climate = null) {
  const rich = quality !== 'low';
  const grass = grassTexture();
  const sand = sandTexture();
  const rock = rockTexture();
  const splat = terrainSplatNoise();
  grass.repeat.set(150, 150);
  sand.repeat.set(150, 150);
  rock.repeat.set(150, 150);
  splat.repeat.set(6, 6);

  // A relief normal map at a different tiling rate from the colour maps gives
  // the ground real surface texture instead of flat shading.
  const nrm = groundNormal().clone();
  nrm.needsUpdate = true;
  nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
  nrm.repeat.set(620, 620);

  const mat = new THREE.MeshStandardMaterial({
    map: grass,
    normalMap: nrm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.35,
    // Behind everything that lies on it (render/depth-layers.js LAND_DEPTH).
    ...LAND_DEPTH,
  });

  // Per-map ground tint. The three procedural textures are generated once and
  // shared by every map; a multiply in the shader is what turns tropical green
  // into fjord grey or volcanic ash, for no extra memory and no rebuild cost.
  const tint = PALETTE || {};
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSand = { value: sand };
    shader.uniforms.uRock = { value: rock };
    shader.uniforms.uSplat = { value: splat };
    shader.uniforms.uTintGrass = { value: new THREE.Vector3(...(tint.grass || [1, 1, 1])) };
    shader.uniforms.uTintSand = { value: new THREE.Vector3(...(tint.sand || [1, 1, 1])) };
    shader.uniforms.uTintRock = { value: new THREE.Vector3(...(tint.rock || [1, 1, 1])) };
    shader.uniforms.uShallow = { value: new THREE.Vector3(...(tint.shallow || [0.31, 0.84, 0.78])) };
    // Snow line. Off by default — a start height above anything on the map
    // costs one compare per fragment and changes nothing.
    shader.uniforms.uSnow = { value: new THREE.Vector2(...(tint.snow || [99999, 99999])) };
    // Snow lying from the weather (render/surfaces.js updateSurfaces), on every map.
    shader.uniforms.uSnowCover = SNOW_COVER;
    shader.uniforms.uSnowBeach = SNOW_BEACH;
    shader.uniforms.uSeaCut = SEA_CUT;
    shader.uniforms.uSeason = SEASON_LOOK;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aBlend;\nvarying vec3 vBlend;\nvarying float vGroundY;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vBlend = aBlend;\n  vGroundY = position.y;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vBlend;
         varying float vGroundY;
         uniform sampler2D uSand;
         uniform sampler2D uRock;
         uniform sampler2D uSplat;
         uniform vec3 uTintGrass;
         uniform vec3 uTintSand;
         uniform vec3 uTintRock;
         uniform vec3 uShallow;
         uniform vec2 uSnow;
         uniform float uSnowCover;
         uniform float uSnowBeach;
         uniform float uSeaCut;
         uniform vec4 uSeason;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        // Under the sea: never seen, and never a contest with it (SEA_CUT).
        if (vGroundY < uSeaCut) discard;`
      )
      .replace(
        '#include <map_fragment>',
        `
        // De-tiling: sample every ground texture twice — once at the base
        // scale and once smaller, rotated and offset — then cross-fade with a
        // very low-frequency mask. A single tiled sample reads as an obvious
        // repeating grid from the air; this does not.
        vec2 uvA = vMapUv;
        mat2 rot = mat2(0.8433, -0.5374, 0.5374, 0.8433); // ~32 degrees
        vec2 uvB = rot * vMapUv * 0.41 + vec2(0.37, 0.61);
        float mask = texture2D(uSplat, vMapUv * 0.0045).r;
        mask = smoothstep(0.25, 0.75, mask);

        vec4 texGrass = mix(texture2D(map, uvA), texture2D(map, uvB), mask);
        vec4 texSand  = mix(texture2D(uSand, uvA), texture2D(uSand, uvB), mask);
        vec4 texRock  = mix(texture2D(uRock, uvA), texture2D(uRock, uvB), mask);
        texGrass.rgb *= uTintGrass;
        texSand.rgb  *= uTintSand;
        texRock.rgb  *= uTintRock;/*RICH_ROCK*/
        vec4 blended  = texSand * vBlend.x + texGrass * vBlend.y + texRock * vBlend.z;
        // Large-scale tint breaks up the repeating pattern.
        float tint = texture2D(uSplat, vMapUv * 0.012).r;
        float tint2 = texture2D(uSplat, vMapUv * 0.0031).r;
        blended.rgb *= mix(0.80, 1.16, tint);
        // A second, much larger-scale variation stops the island looking like
        // one flat colour from the air.
        blended.rgb *= mix(0.88, 1.10, tint2);
        // Warm the low ground and cool the high ground very slightly.
        blended.rgb *= mix(vec3(1.03, 1.0, 0.94), vec3(0.95, 0.99, 1.05), vBlend.z);
        /*LAND*/
        // The season (SEASON_LOOK): the green turns gold in autumn, dormant in winter, lusher in spring.
        if (uSeason.x + uSeason.y + uSeason.z > 0.001) {
          float lum = dot(blended.rgb, vec3(0.3, 0.59, 0.11));
          float leaf = clamp((blended.g - max(blended.r, blended.b)) / max(blended.g, 0.002) * 2.5, 0.0, 1.0) * (1.0 - vBlend.z);
          blended.rgb = mix(blended.rgb, mix(vec3(1.55, 1.0, 0.36), vec3(1.4, 0.62, 0.3), tint2) * lum, uSeason.x * leaf * mix(0.55, 1.0, tint));
          blended.rgb = mix(blended.rgb, vec3(1.45, 1.2, 0.7) * lum, uSeason.y * leaf);
          blended.rgb *= mix(vec3(1.0), vec3(0.86, 1.12, 0.84), uSeason.z * leaf);
        }
        // Wet sand. The terrain grid is tens of metres across, so where nearly
        // flat land crosses sea level the waterline lands on polygon edges and
        // reads as a hard staircase from the air. Fading the last few metres
        // into the shallow-water colour hides the geometry under a gradient
        // that matches the sea it meets.
        float wet = 1.0 - smoothstep(-0.6, 3.2, vGroundY - max(uSeaCut, -9.0));
        blended.rgb = mix(blended.rgb, uShallow, wet * 0.88);/*RICH_SWASH*/
        // Snow on the high ground. The splat noise ragged-edges the snow line
        // so it follows the terrain instead of drawing a contour ring, and
        // steep faces keep their rock — snow does not sit on a cliff.
        float snow = smoothstep(uSnow.x, uSnow.y, vGroundY + (tint - 0.5) * 90.0);
        // Snow from the weather lies on everything above the tide line, thinnest where the splat noise is low.
        // (The season's snow, uSnowBeach: a dusting — thin where the grass shows through it, none on the sand, and a
        // little greyer than the high ground's: the picture is exposed for grass, and a whole island of sunlit white burns out.)
        float lying = uSnowCover * smoothstep(0.5, 3.0, vGroundY) * mix(mix(0.75, 1.0, tint), 0.4 + 0.6 * smoothstep(0.25, 0.85, tint * 0.5 + mask * 0.5), uSnowBeach) * (1.0 - uSnowBeach * smoothstep(0.25, 0.6, vBlend.x));
        vec3 snowCol = mix(vec3(0.93, 0.95, 0.99), vec3(0.60, 0.63, 0.69), uSnowBeach * step(snow, lying));
        snow = max(snow, lying);
        if (uSeason.w > 0.5) snow = max(snow, smoothstep(uSeason.w, uSeason.w + 140.0, vGroundY + (tint - 0.5) * 90.0));
        snow *= 1.0 - vBlend.z * 0.55;
        blended.rgb = mix(blended.rgb, snowCol, snow);
        diffuseColor *= blended;
        `
      );
    if (climate !== null) {
      shader.uniforms.uRenderOrigin = RENDER_ORIGIN;
      shader.vertexShader = shader.vertexShader
        .replace('attribute vec3 aBlend;', `attribute vec3 aBlend;\nattribute vec3 aLand;\nvarying vec3 vLand;\nvarying vec2 vLandXZ;${rich ? '' : '\nuniform vec2 uRenderOrigin;'}`)
        .replace('vBlend = aBlend;', 'vBlend = aBlend;\n  vLand = aLand;\n  vLandXZ = (modelMatrix * vec4(position, 1.0)).xz + uRenderOrigin;');
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform float uSeaCut;', 'uniform float uSeaCut;' + LAND_FRAG_COMMON)
        .replace('/*LAND*/', landGlsl(climate, rich));
    }
    if (rich) {
      // The shared uniform objects (both textures, the mix, the drift): one update reaches every chunk.
      Object.assign(shader.uniforms, cloudShadow.uniforms);
      // World metres for the patterns, whatever the draw's floating origin (render/render-origin.js).
      shader.uniforms.uRenderOrigin = RENDER_ORIGIN;
      shader.vertexShader = shader.vertexShader
        .replace('varying float vGroundY;', 'varying float vGroundY;' + RICH_VERTEX_COMMON)
        .replace('vGroundY = position.y;', 'vGroundY = position.y;' + RICH_VERTEX_BEGIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform vec2 uSnow;', 'uniform vec2 uSnow;' + RICH_FRAGMENT_COMMON)
        .replace('/*RICH_ROCK*/', RICH_FRAGMENT_ROCK)
        .replace('/*RICH_SWASH*/', RICH_FRAGMENT_SWASH)
        .replace('diffuseColor *= blended;', 'diffuseColor *= blended;' + RICH_FRAGMENT_SHADE)
        .replace('#include <lights_fragment_begin>', LIGHTS_WITH_CLOUD_SHADE);
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('/*RICH_ROCK*/', '').replace('/*RICH_SWASH*/', '');
    }
  };
  // Low and the richer tiers patch different shaders from this one function.
  mat.customProgramCacheKey = () => (rich ? 'terrain-rich' : 'terrain') + (climate === null ? '' : climate);
  return mat;
}

export function createTerrain(scene, quality = 'high') {
  const group = new THREE.Group();
  group.name = 'terrain';
  const detail = quality === 'low' ? 0.55 : quality === 'medium' ? 0.78 : quality === 'ultra' ? 1.4 : 1;
  const mat = makeTerrainMaterial(quality, landClimate(MAP));
  const factory = () => mat;

  for (const c of MAP.chunks) {
    group.add(buildChunk(c.cx, c.cz, c.size, Math.round(c.segments * detail), factory));
  }
  scene.add(group);
  return group;
}

/**
 * Scatter helper: returns positions on land that satisfy a predicate.
 * Used for palm trees and the island town.
 */
export function scatter({ cx, cz, radius, count, seed = 1, minH = 3, maxH = 400, maxSlope = 0.4, avoidAirport = true }) {
  const rnd = makeRandom(seed);
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * radius;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < minH || h > maxH) continue;
    const e = 12;
    const slope =
      Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) /
      (2 * e);
    if (slope > maxSlope) continue;
    /*
     * Nothing on the airfield itself. This test was the box `Math.abs(x) < 900
     * && z > -420 && z < 380`, which is Kestrel's pad plus its blend skirt
     * written out by hand — so on every other map the exclusion was the wrong
     * size and in the wrong place. Los Angeles puts its second runway a
     * kilometre south of the first, well outside that little box, and got a
     * solid stand of trees planted the length of it. padWeight() already knows
     * both pads of whichever map is loaded, blend included, and is what the
     * height field itself flattens by.
     */
    if (avoidAirport && padWeight(x, z) > 0) continue;
    /*
     * Nothing grows on made ground. Unconditional, not guarded by
     * `avoidAirport`, because a palm tree standing in the middle of the quay is
     * the same bug as a palm tree on the runway whoever asked for the scatter.
     * Village greens set `clear: false` and keep their trees.
     */
    if (FLATS.length) {
      const f = flatAt(x, z);
      if (f && f.clear) continue;
    }
    // Nothing tall in the approach corridor.
    if (avoidAirport && Math.abs(x) < CORRIDOR.length && Math.abs(z) < CORRIDOR.halfWidth) continue;
    out.push({ x, z, y: h, rot: rnd() * Math.PI * 2, scale: 0.75 + rnd() * 0.6 });
  }
  return out;
}
