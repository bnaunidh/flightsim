/**
 * The HD detail textures: which files each quality fetches, and where each
 * came from. Read by ../textures-hd.js (what to load) and by
 * tests/features/textures-hd.mjs (every file exists, the bytes are under the
 * budget, every source has its licence line in assets/textures/LICENSES.md).
 *
 * Made by tools/textures-hd/make-textures.py from CC0 sets by ambientCG.
 */

/** Where the files are, from the site's root. */
export const HD_DIR = 'assets/textures/hd/';

/** The most a quality may fetch, all its files together (bytes). */
export const HD_BUDGET = Object.freeze({ low: 0, medium: 3_000_000, high: 6_000_000, ultra: 6_000_000 });

/**
 * The files. `tiered`: 1k/ on Medium, 2k/ on High and Ultra (the surfaces a
 * player stands on); the others are one 1K file for every quality.
 * `channels`: what each of R, G and B is a detail of.
 */
export const HD_FILES = Object.freeze({
  groundA: { file: 'ground-a.jpg', tiered: true, group: 'ground', channels: ['asphalt', 'concrete', 'stains'], sets: ['Asphalt031', 'Concrete049', 'Concrete031'] },
  groundN: { file: 'ground-n.jpg', tiered: false, group: 'ground', channels: ['normal x', 'normal y', 'roughness'], sets: ['Asphalt031'] },
  grass: { file: 'terrain-grass.jpg', tiered: true, group: 'terrain', channels: ['grass r', 'grass g', 'grass b'], sets: ['Grass004'] },
  mix: { file: 'terrain-mix.jpg', tiered: true, group: 'terrain', channels: ['sand', 'rock', 'snow'], sets: ['Ground054', 'Rock030', 'Snow006'] },
  built: { file: 'built.jpg', tiered: false, group: 'built', channels: ['wall', 'roof', 'stains'], sets: ['Concrete048', 'Concrete034', 'Concrete031'] },
  skin: { file: 'skin.jpg', tiered: false, group: 'skin', channels: ['paint', 'scratches', 'sheen'], sets: ['Metal027', 'PaintedMetal004', 'Asphalt010'] },
});

/** The CC0 sets, by ambientCG's own names. */
export const HD_SETS = Object.freeze({
  Asphalt031: 'Asphalt 031',
  Asphalt010: 'Asphalt 010',
  Concrete031: 'Concrete 031',
  Concrete034: 'Concrete 034',
  Concrete048: 'Concrete 048',
  Concrete049: 'Concrete 049',
  Grass004: 'Grass 004',
  Ground054: 'Ground 054',
  Rock030: 'Rock 030',
  Snow006: 'Snow 006',
  Metal027: 'Metal 027',
  PaintedMetal004: 'Painted Metal 004',
});

/** The texture tier a quality gets: null (none), '1k' or '2k'. */
export function hdTier(quality) {
  return quality === 'medium' ? '1k' : quality === 'high' || quality === 'ultra' ? '2k' : null;
}

/** A file's path for a tier, from the site's root. */
export function hdPath(key, tier) {
  const f = HD_FILES[key];
  return HD_DIR + (f.tiered ? tier + '/' : '') + f.file;
}

/** Every path a quality fetches. */
export function hdPaths(quality) {
  const tier = hdTier(quality);
  return tier ? Object.keys(HD_FILES).map((k) => hdPath(k, tier)) : [];
}
