/**
 * The woods on the regular maps, and the trees far off.
 *
 * land-look.js paints forest floor where landCover says forest; this stands
 * trees in it: the World Map's tree cards (worldmap/tree-cards.js, pictures of
 * the real trees), one draw call per tile in range. Like the World Map's own
 * woods they are not solid: the trees scenery.js plants still are.
 *
 * And on Medium and up, where the trees nearest the camera are the real models
 * (real-trees.js), scenery.js's own trees past those are drawn as the same
 * cards: the same instances and matrices with another geometry, so a far palm
 * looks like the palm it turns into and not like a toy. With the real models
 * off they go back to what they were.
 *
 * Fetched after the world is drawn (scenery.js lod), planted a little a frame.
 */
import * as THREE from '../vendor/three.module.js';
import { MAP, OBSTACLES, heightAt, openAt } from './terrain.js';
import { landClimate, landCover } from './land-look.js';
import { mergedCardGeometry, mergedCardMaterial, cardGeometry, cardMaterial, setCardNearFade } from './worldmap/tree-cards.js';
import { realSceneryOn } from './real-scenery.js';
import { qualityRank } from '../aircraft/model-quality.js';
import { makeRandom } from '../core/noise.js';

/** Metres between trees, the most of them, how far out a tile is drawn, the atlas's scale. */
export const TIERS = Object.freeze({
  low: Object.freeze({ gap: 48, cap: 1400, reach: 1000, atlas: 0.5, tile: 2400 }),
  medium: Object.freeze({ gap: 30, cap: 5000, reach: 1150, atlas: 1 }),
  high: Object.freeze({ gap: 22, cap: 10000, reach: 1250, atlas: 1 }),
  ultra: Object.freeze({ gap: 19, cap: 14000, reach: 1450, atlas: 1 }),
});
/** The cards' pictures are not equally bright (the real oak and palm are dark, the drawn hardwood bluish): brought to one wood. */
const TINT = { 0: [1.7, 1.75, 1.3], 1: [1.75, 1.8, 1.35], 2: [1.35, 1.4, 1.2], 4: [1.25, 1.25, 1.1], 6: [0.98, 0.86, 0.62] };
/*
 * The far woods' pictures read softer (2026-12-18). A card a few pixels across still showed its leaves at the mip-map
 * the card's footprint asked for, and dark leaf on white snow at a pixel or two crawled as the camera slid past: at
 * a Skylark's 45 m/s and 400 ft the woods were half of what flickered. Read two mip-maps further down from two
 * texels a pixel (and one more from eight), a far crown is its own shape and shade and its leaves run together, as
 * from a real aeroplane. A card near enough to show a texel a pixel is as drawn. Positive only: never sharper.
 */
export const WOOD = { bias: { value: 2 }, far: { value: 1 }, reach: { value: 1 } };
/*
 * WOOD.reach scales where the woods fade out (1: the tier's own reach). features/motion-calm.js brings it in when
 * the eye is low and fast with Reduce flashing on: a wood a kilometre off passing at a few pixels a frame is a row
 * of dark crowns on white crossing each pixel several times a second, and from there the forest floor's colour
 * (land-look.js) carries it, as it already does past the reach.
 */
const TILE = 1200; // (Low's tiles are bigger: fewer draw calls)
const BUDGET_MS = 1.5;
// tree-cards.js species: 0 palm 1 broadleaf 2 conifer 4 birch 6 hardwood; [species, share, height m]
const MIX = [
  [[2, 0.72, 14], [4, 0.2, 11], [1, 0.08, 10]],
  [[1, 0.62, 12], [2, 0.24, 15], [4, 0.14, 12]],
  [[1, 0.5, 12], [6, 0.34, 15], [0, 0.16, 11]],
];
const COAST = [null, null, [[0, 0.74, 10], [1, 0.26, 9]]];

function segDist2(px, pz, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return (px - a[0] - dx * t) ** 2 + (pz - a[1] - dz * t) ** 2;
}

/** The places nothing may stand: towns, pads, the delivery strip, roads. */
function keepOuts(map) {
  const sc = map.scenery || {};
  const rounds = [];
  if (sc.town) rounds.push([sc.town.cx, sc.town.cz, sc.town.radius]);
  for (const p of sc.pads || []) rounds.push([p.x, p.z, p.r + 40]);
  if (sc.deliveryPad) rounds.push([...sc.deliveryPad, 90]);
  if (sc.lighthouse) rounds.push([...sc.lighthouse, 40]);
  if (map.outpost) rounds.push([map.outpost.cx, map.outpost.cz, map.outpost.halfLen + 60]);
  const roads = ((map.waters && map.waters.roads) || []).filter((r) => r.path && r.path.length > 1);
  return (x, z) => {
    for (const r of rounds) if ((x - r[0]) ** 2 + (z - r[1]) ** 2 < r[2] * r[2]) return true;
    for (const r of roads) {
      const w = ((r.halfWidth || 10) + 8) ** 2;
      for (let i = 1; i < r.path.length; i++) if (segDist2(x, z, r.path[i - 1], r.path[i]) < w) return true;
    }
    return false;
  };
}

/** Every tree of the map's woods, a few hundred grid points a step: yields, then returns [x, y, z, height, species] rows. */
export function* placeWoods(map, tierName) {
  const tier = TIERS[tierName] || TIERS.high;
  const climate = landClimate(map);
  const rows = [];
  if (climate === null) return rows;
  const isles = map.islands.filter((i) => i.radius > 250);
  let area = 0;
  for (const i of isles) area += (i.radius * 2.3) ** 2;
  // A quarter of the land is wood, at most: so many trees, however big the map.
  const gap = Math.max(tier.gap, Math.sqrt((area * 0.22) / tier.cap));
  const out = keepOuts(map);
  const cover = [0, 0, 0];
  const seen = new Set();
  let n = 0;
  for (const isl of isles) {
    const R = isl.radius * 1.15;
    for (let gx = Math.floor((isl.cx - R) / gap); gx <= (isl.cx + R) / gap; gx++) {
      for (let gz = Math.floor((isl.cz - R) / gap); gz <= (isl.cz + R) / gap; gz++) {
        if (++n % 40 === 0) yield rows;
        const key = gx * 100003 + gz;
        if (seen.has(key)) continue;
        seen.add(key);
        const rnd = makeRandom((gx * 73856093) ^ (gz * 19349663));
        const x = (gx + rnd()) * gap;
        const z = (gz + rnd()) * gap;
        // The slow noise first: most of the island is settled without asking the ground.
        landCover(x, z, 60, 0.1, climate, 0, cover);
        if (cover[1] < 0.05) continue;
        const h = heightAt(x, z);
        if (h < 5) continue;
        const slope = Math.hypot(heightAt(x + 10, z) - heightAt(x - 10, z), heightAt(x, z + 10) - heightAt(x, z - 10)) / 20;
        landCover(x, z, h, slope, climate, openAt(x, z), cover);
        if (rnd() > cover[1] * 1.1 - 0.1 || out(x, z)) continue;
        let blocked = false;
        for (const o of OBSTACLES) {
          if (x > o.x0 - 6 && x < o.x1 + 6 && z > o.z0 - 6 && z < o.z1 + 6 && h < o.y1 + 2) { blocked = true; break; }
        }
        if (blocked) continue;
        const mix = (h < 22 && COAST[climate]) || MIX[climate];
        let r = rnd();
        let pick = mix[0];
        for (const m of mix) { pick = m; if ((r -= m[1]) < 0) break; }
        rows.push([x, h, z, pick[2] * (0.72 + rnd() * 0.6), pick[0]]);
        if (rows.length >= tier.cap) return rows;
      }
    }
  }
  return rows;
}

/** scenery.js's own trees as cards, or as themselves again. */
function dressFar(meshes, on) {
  for (const mesh of meshes) {
    const kind = mesh.userData.treeKind;
    if (kind === undefined || kind === 3 || kind === 5 || !!mesh.userData.own === on) continue;
    if (on) {
      const mat = cardMaterial(1);
      mat.color.setRGB(...(TINT[kind] || [1, 1, 1]));
      // Lit the same from both faces, as the merged cards are.
      mat.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
      };
      mat.customProgramCacheKey = () => 'tree-cards-far';
      mat.alphaToCoverage = true;
      // No shadows from the far cards: an alpha-tested card in the shadow pass cost about 2 ms a frame on High,
      // and the trees near enough to see a shadow under are the real ones, which cast theirs.
      mesh.userData.own = { geometry: mesh.geometry, material: mesh.material, castShadow: mesh.castShadow };
      mesh.castShadow = false;
      mesh.geometry = cardGeometry(kind);
      // Lit from above, whichever way a card happens to face (a card's own normal left half of them black).
      const nrm = mesh.geometry.attributes.normal;
      for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0.2, 0.95, 0.2);
      mesh.material = mat;
    } else {
      const own = mesh.userData.own;
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.geometry = own.geometry;
      mesh.material = own.material;
      mesh.castShadow = own.castShadow;
      mesh.userData.own = null;
    }
  }
}

export class Woods {
  /** `group` the scenery's, `trees` its own instanced trees. */
  constructor(group, trees, quality) {
    this.group = group;
    this.trees = trees;
    this.tier = TIERS[quality] || TIERS.high;
    this.steps = placeWoods(MAP, quality);
    this.tiles = [];
    this.count = 0;
    setCardNearFade(false);
  }

  /** Once a frame: a little planting, then which tiles are near enough to draw. */
  update(cam) {
    if (this.trees.length) dressFar(this.trees, qualityRank() >= 1 && realSceneryOn());
    if (this.steps) {
      const t0 = performance.now();
      while (performance.now() - t0 < BUDGET_MS) {
        const s = this.steps.next();
        if (!s.done) continue;
        this.steps = null;
        this.build(s.value);
        break;
      }
      return;
    }
    const reach = this.tier.reach + (this.tier.tile || TILE) * 0.72;
    for (const t of this.tiles) t.visible = (cam.x - t.userData.x) ** 2 + (cam.z - t.userData.z) ** 2 < reach * reach;
  }

  build(rows) {
    if (!rows.length || !this.group.parent) return;
    const byTile = new Map();
    for (const r of rows) {
      const T = this.tier.tile || TILE;
      const k = `${Math.floor(r[0] / T)}:${Math.floor(r[2] / T)}`;
      let list = byTile.get(k);
      if (!list) byTile.set(k, (list = []));
      list.push(r);
    }
    const base = mergedCardGeometry();
    const mat = mergedCardMaterial(this.tier.atlas);
    /*
     * Coverage from alpha (with the multisampling Medium and up draw with):
     * a cut-out leaf edge that is in or out by a hair at a time crawled as the
     * camera moved, and a moving crash camera over a wood measured as flashing
     * (tests/features/breakup.browser.js). Smoothed over the samples it does not.
     */
    mat.alphaToCoverage = true;
    /*
     * And none past the tier's reach, faded out over its last third: further
     * off a card is a few pixels and its leaves crawled as the camera moved (a
     * crash camera 1.4 km off, looking over the island, measured the woods at
     * 2 km as most of what flashed: 20-27% of a 10-degree field against 9% with
     * no woods; with this and the coverage, 9-13%). There the forest floor's own colour
     * (land-look.js) carries the woods, as on the World Map.
     */
    const own = mat.onBeforeCompile;
    const fade = [this.tier.reach * 0.65, this.tier.reach].map((v) => v.toFixed(1));
    mat.onBeforeCompile = (sh, r) => {
      own(sh, r);
      sh.uniforms.uWoodBias = WOOD.bias;
      sh.uniforms.uWoodFar = WOOD.far;
      sh.uniforms.uWoodReach = WOOD.reach;
      sh.fragmentShader = `uniform float uWoodBias;\nuniform float uWoodFar;\nuniform float uWoodReach;\n${sh.fragmentShader}`.replace('#include <map_fragment>', `
  {
    vec2 wD = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * vec2(textureSize(map, 0));
    float wLod = log2(max(max(wD.x, wD.y), 1e-4));
    vec4 wS = texture(map, vMapUv, uWoodBias * smoothstep(0.0, 2.0, wLod) + uWoodFar * smoothstep(3.0, 5.0, wLod));
    diffuseColor *= wS;
  }
  diffuseColor.a *= 1.0 - smoothstep(${fade[0]} * uWoodReach, ${fade[1]} * uWoodReach, length(vViewPosition));`);
    };
    mat.customProgramCacheKey = () => 'tree-cards-woods-' + fade[1];
    const d = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const list of byTile.values()) {
      const geo = new THREE.BufferGeometry();
      geo.index = base.index;
      for (const a of ['position', 'normal', 'uv']) geo.setAttribute(a, base.attributes[a]);
      geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(list.map((r) => r[4])), 1));
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((r, i) => {
        d.position.set(r[0], r[1] - 0.5, r[2]);
        d.rotation.y = r[0] * 7.1 + r[2];
        d.scale.setScalar(r[3]);
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
        const q = (((r[0] * 3.17 + r[2] * 7.61) % 1) + 1) % 1;
        const l = 0.78 + q * 0.3;
        const k = TINT[r[4]];
        m.setColorAt(i, tint.setRGB(l * k[0] * (0.95 + q * 0.1), l * k[1], l * k[2] * (1.02 - q * 0.1)));
      });
      // Named like scenery.js's, so a secret that clears its site clears these too.
      m.name = 'trees:woods';
      m.castShadow = false;
      m.receiveShadow = false;
      m.computeBoundingSphere();
      m.userData.x = m.boundingSphere.center.x;
      m.userData.z = m.boundingSphere.center.z;
      m.visible = false;
      this.group.add(m);
      this.tiles.push(m);
    }
    this.count = rows.length;
  }
}
