/**
 * Snow for the holidays (the owner, 2026-12-14: "add snow and stuff").
 * Fetched by ../festive.js only while the snow is wanted (Settings → Graphics
 * → Holiday decorations → Snow: Automatic follows the decorations, On, Off);
 * nothing here is in the first load.
 *
 * WHAT IS SEEN
 *   - LYING SNOW. The ground is white over (the terrain's own snow term,
 *     render/surfaces.js SNOW_COVER, held up by SNOW_SEASON.floor): hills,
 *     fields, the airport's grass. NOT the beaches or the desert's sand
 *     (SNOW_BEACH), not the sea, and never the runways, taxiways, aprons or
 *     roads — those are their own dark pavement, so a landing reads better
 *     than in summer, not worse. Roofs and trees are dusted on the faces
 *     that look up (a few lines added to the materials they already have:
 *     no new mesh, no new draw).
 *   - A few ploughed PILES off the apron's ends. No snowmen.
 *   - FALLING SNOW, gentle, round the camera near the ground (the weather's
 *     own flakes, world/precip.js): on foot, driving and flying low. It thins
 *     out with height and with speed and is gone by 450 m up or 70 m/s, so it
 *     never streaks or strobes past a windscreen. Not indoors.
 *
 * FLASH-SAFE: nothing here blinks; the fall's opacity only ever moves with the
 * aeroplane's own height and speed.
 * CHEAP: the cover is a uniform. On Low graphics there are no flakes and the
 * roofs and trees are left as they are (the ground alone is white).
 */
import * as THREE from '../../vendor/three.module.js';
import { SNOW_COVER, SNOW_SEASON } from '../../render/surfaces.js';
import { groundHeightAt } from '../../world/terrain.js';
import { airportLayout, onAirportPavement } from '../../world/airport-layout.js';
import { Merge } from '../festive.js';

/** How white the ground is held (the weather's own snow can take it to 1). */
export const COVER = 0.92;
/** The fall: its strength, the share of the flake block drawn by tier, and where it thins out (metres up, metres a second). */
export const FALL = Object.freeze({ amount: 0.3, share: Object.freeze({ low: 0, medium: 0.35, high: 0.5, ultra: 0.5 }), aglFull: 120, aglNone: 450, vFull: 20, vNone: 70 });
/** What is dusted, by the mesh's name: [pattern, kind]. A kind is how up-facing a face must be, and how white it goes. */
const DUST_KINDS = { roof: [0.3, 0.8, 0.95], tree: [0.05, 0.7, 0.8], card: null };
const DUST_NAMES = [
  [/^trees:woods$/, 'card'],
  [/^(trees:|real-trees:.*leaves)/, 'tree'],
  [/^Holiday (town )?tree$/, 'tree'],
  [/(^|[-:])roofs?(-r)?$|^terminal-roof$|^town-block-walls$|^town-rooftop-/, 'roof'],
];
/** How white a tree drawn as a flat card goes (it has no faces that look up). */
const CARD_WHITE = 0.3;
export const PILES = Object.freeze({ max: 6, off: 9, gap: 45 });
const SNOW_WHITE = 0xeef3f8;

const N = {
  on: false,
  sim: null,
  group: null,
  /** 0/1: the dusting's own switch (the materials stay as they are when the snow goes off). */
  dust: { value: 0 },
  seen: new WeakSet(),
  dusted: 0,
  clock: 9,
  piles: null,
  pilesFor: null,
  pileMat: null,
  fade: 0,
};

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The fall's opacity, 0..1, at a height over the ground (m) and a speed (m/s). */
export function fallFade(aglM, speedMs) {
  return (1 - smooth(FALL.aglFull, FALL.aglNone, aglM)) * (1 - smooth(FALL.vFull, FALL.vNone, speedMs));
}

/* ------------------------------------------------------------------ */
/* Dusting: a white blend on the faces that look up                    */
/* ------------------------------------------------------------------ */

const DUSTABLE = (m) => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.transparent;

function dustMaterial(mat, kind) {
  if (N.seen.has(mat)) return false;
  N.seen.add(mat);
  if (!DUSTABLE(mat)) return false;
  const own = mat.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const k = DUST_KINDS[kind];
  const amount = k ? `smoothstep(${k[0].toFixed(2)}, ${k[1].toFixed(2)}, vSnowUp) * ${k[2].toFixed(2)}` : CARD_WHITE.toFixed(2);
  mat.onBeforeCompile = (sh, r) => {
    if (own) own.call(mat, sh, r);
    sh.uniforms.uSnowCover = SNOW_COVER;
    sh.uniforms.uSnowDust = N.dust;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n  vSnowUp = inverseTransformDirection(transformedNormal, viewMatrix).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp;\nuniform float uSnowCover;\nuniform float uSnowDust;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.69, 0.75), uSnowCover * uSnowDust * ${amount});`);
  };
  // (three's own key is the hook's text: every wrapped hook reads the same, so the key carries what it wraps.)
  mat.customProgramCacheKey = () => `${ownKey ? ownKey.call(mat) : own ? own.toString() : ''}|snow:${kind}`;
  mat.needsUpdate = true;
  N.dusted++;
  return true;
}

function kindOf(o) {
  const name = o.name || '';
  if (!name) return null;
  for (const [re, kind] of DUST_NAMES) {
    if (!re.test(name)) continue;
    // A far tree standing in as a flat card (world/woods.js dressFar).
    return kind === 'tree' && o.userData && o.userData.own ? 'card' : kind;
  }
  return null;
}

/** Dust every roof and tree in the scene that is not dusted yet (they come and go: towns stream in, far trees turn to cards). */
function dustScene(sim) {
  const scene = sim && sim.scene;
  if (!scene || typeof scene.traverse !== 'function') return 0;
  let n = 0;
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const kind = kindOf(o);
    if (!kind) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (dustMaterial(m, kind)) n++;
  });
  return n;
}

/* ------------------------------------------------------------------ */
/* The plough's piles, off the apron's ends                            */
/* ------------------------------------------------------------------ */

/** Where the piles go: off the two ends of the apron, on ground that is not paved. [[x, z, along], ...] */
export function pileSpots(lay, paved = onAirportPavement) {
  const r = lay && lay.apron && lay.apron.rect;
  if (!r) return [];
  const out = [];
  const T = lay.terminal && lay.terminal.rect;
  const clear = (x, z) => {
    for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) if (paved(x + dx, z + dz)) return false;
    return !(T && x > T.x0 - 8 && x < T.x1 + 8 && z > T.z0 - 8 && z < T.z1 + 8);
  };
  const zs = [];
  for (let z = Math.min(r.z0, r.z1) + 12; z <= Math.max(r.z0, r.z1) - 12; z += PILES.gap) zs.push(z);
  for (const x of [Math.min(r.x0, r.x1) - PILES.off, Math.max(r.x0, r.x1) + PILES.off]) {
    for (const z of zs) if (out.length < PILES.max && clear(x, z)) out.push([x, z, 1]);
  }
  return out;
}

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clearPiles() {
  if (N.piles) {
    N.piles.removeFromParent();
    N.piles.geometry.dispose();
  }
  N.piles = null;
  N.pilesFor = null;
}

function buildPiles() {
  const lay = airportLayout();
  if (!N.group || !lay || N.pilesFor === lay) return;
  clearPiles();
  N.pilesFor = lay;
  const spots = pileSpots(lay);
  if (!spots.length) return;
  const G = new Merge();
  const rnd = lcg(771);
  for (const [x, z] of spots) {
    const y = groundHeightAt(x, z);
    // Three lumps to a pile: what a plough's blade leaves, a man high at most.
    for (let i = 0; i < 3; i++) {
      const s = 1.2 + rnd() * 1.1;
      G.add(new THREE.IcosahedronGeometry(1, 1), x + (rnd() - 0.5) * 3, y + s * 0.18, z + (i - 1) * 3.4 + (rnd() - 0.5), SNOW_WHITE, 0, rnd() * 6, 0, 2.3 + rnd(), s, 2.6 + rnd());
    }
  }
  const mesh = G.mesh(N.pileMat || (N.pileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 })));
  if (!mesh) return;
  mesh.name = 'Holiday snow piles';
  mesh.userData.festive = true;
  mesh.receiveShadow = true;
  N.group.add(mesh);
  N.piles = mesh;
}

/* ------------------------------------------------------------------ */
/* The door                                                            */
/* ------------------------------------------------------------------ */

const tierOf = (sim) => (sim && (sim.qualityBuilt || (sim.settings && sim.settings.quality))) || 'high';

function stopFall() {
  SNOW_SEASON.fall = 0;
  SNOW_SEASON.fade = 1;
  N.fade = 0;
}

/** Up or down. Down: the ground is the weather's again at once, the flakes stop, the piles go. */
export function setOn(sim, on, group = null) {
  N.sim = sim || N.sim;
  if (group) N.group = group;
  if (!!on === N.on) return;
  N.on = !!on;
  if (N.on) {
    N.clock = 9;
    return;
  }
  SNOW_SEASON.floor = 0;
  stopFall();
  N.dust.value = 0;
  const c = N.sim && N.sim.weather && N.sim.weather.cond;
  SNOW_COVER.value = Math.min(SNOW_COVER.value, Math.min(1, ((c && c.snow) || 0) * 1.7));
  clearPiles();
}

/** Back on the menu: no flakes over the front page (the lying snow stays). */
export function rest() {
  stopFall();
}

/** A new world: its materials are new (and to be dusted), and the piles go in its group. */
export function worldBuilt(sim, group) {
  N.sim = sim || N.sim;
  N.group = group || null;
  N.piles = null;
  N.pilesFor = null;
  N.pileMat = null;
  N.clock = 9;
}

export function update(sim, dt) {
  if (!N.on) return;
  N.sim = sim;
  const tier = tierOf(sim);
  // Lying already when you arrive (it does not take the weather's minute to settle), and it does not melt.
  SNOW_SEASON.floor = COVER;
  if (SNOW_COVER.value < COVER) SNOW_COVER.value = COVER;
  N.dust.value = tier === 'low' ? 0 : 1;

  // The fall: near the ground, out of doors, and not at speed.
  const share = FALL.share[tier] ?? FALL.share.high;
  const cam = sim.camera && sim.camera.position;
  // Indoors: the pilot's cabin walk, or a passenger in the cabin (its windows draw their own snow: interiors/window-snow.js).
  const indoors = !!(sim.cabinWalk && sim.cabinWalk.active) || !!(sim.paxTrip && sim.paxTrip.active && sim.paxTrip.inside);
  if (!share || !cam || indoors || sim.state === 'menu') stopFall();
  else {
    const ac = sim.aircraft;
    const v = sim.vehicle && sim.vehicle.vel ? sim.vehicle.vel : ac && ac.vel;
    const speed = v && typeof v.length === 'function' ? v.length() : 0;
    const fade = fallFade(cam.y - Math.max(0, groundHeightAt(cam.x, cam.z)), speed);
    N.fade = fade;
    SNOW_SEASON.share = share;
    SNOW_SEASON.fade = fade;
    SNOW_SEASON.fall = fade > 0.02 ? FALL.amount : 0;
  }

  N.clock += dt || 0;
  if (N.clock < 2.5) return;
  N.clock = 0;
  if (tier !== 'low') dustScene(sim);
  buildPiles();
}

/** For the tests and the console. */
export function debug() {
  return {
    on: N.on,
    floor: SNOW_SEASON.floor,
    cover: SNOW_COVER.value,
    fall: SNOW_SEASON.fall,
    fade: N.fade,
    share: SNOW_SEASON.share,
    dust: N.dust.value,
    dusted: N.dusted,
    piles: N.piles ? N.piles.geometry.attributes.position.count / 720 : 0,
    pileMesh: N.piles,
    /** Do the scan and the piles now (the tests do not wait two and a half seconds). */
    flush(sim) {
      N.clock = 9;
      update(sim || N.sim, 0);
    },
  };
}
