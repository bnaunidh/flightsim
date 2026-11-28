/**
 * Airline liveries.
 *
 * A named paint scheme: base colour, cheatline, tail colour, registration. The
 * class asked for real airlines by name; these are originals styled after that
 * kind of airline, because the real ones are trademarks and this is a public site.
 *
 * The names are parody, in the manner of "Kanal Royal Dutch Air": each sounds
 * like a real carrier and nods at one, and is never its name, a retired name
 * (Continental was a real airline), its callsign or its logo; a colour is
 * near the real one's, never its exact brand value. tests/features/
 * parody-names.mjs holds the real names none may match or contain.
 */

/** Every scheme. `base`/`accent` feed the shared texture; `tail` is its own. */
export const LIVERIES = [
  {
    id: 'house',
    name: 'House colours',
    blurb: 'The factory scheme each aeroplane arrives in',
    house: true, // means "use whatever the aircraft type already declares"
  },
  {
    id: 'abyssinia',
    name: 'Abyssinia Air',
    blurb: 'Indigo and terracotta over cream, a lone acacia on the fin',
    base: '#f6f1e6',
    accent: '#b4462b',
    cheatline: 'rgba(224,164,88,0.9)',
    tail: 0x262c66,
    callsign: 'Abyssinia',
    reg: 'ET-ABY',
    titling: 'Abyssinia Air',
    emblem: 'acacia',
    fleet: ['b737', 'b787', 'a350', 'b777', 'q400', 'meridian'],
    // The highlands at dusk: terracotta rising to an indigo fin, an ochre sun behind an acacia.
    style: {
      layout: 'cheatline',
      bands: ['#262c66', '#b4462b', '#e0a458'],
      belly: '#b7aea0',
      cowl: '#262c66',
      cowlBand: '#e0a458',
      emblemInks: ['#e0a458'],
      // A warm, slightly flared bold sans.
      titleFont: { family: 'Kanit', weight: 600, style: 'normal' },
    },
  },
  {
    // The id stays 'continental' (saved hangars and multiplayer keys hold it);
    // the name was "Continental States", then "Ununited", whose hull read as
    // the real name from any distance. United-style: two blues and gold.
    id: 'continental',
    name: 'Unison Airways',
    callsign: 'Unison',
    blurb: 'Two blues and a gold line',
    base: '#dfe4ea',
    accent: '#1a4f8a',
    cheatline: 'rgba(13,47,86,0.92)',
    tail: 0x0d2f56,
    reg: 'N480UU',
    titling: 'UNISON',
    emblem: 'compass',
    fleet: ['b737', 'b777', 'b787', 'a320', 'a321', 'meridian'],
    // White over a deep-blue belly, a gold pinstripe, a compass where that one wears a globe.
    style: {
      layout: 'two-tone',
      belly: '#1a4f8a',
      pinstripe: '#d4a62a',
      cowl: '#0d2f56',
      cowlBand: '#d4a62a',
      // United-style: a clean, wide geometric sans.
      titleFont: { family: 'Montserrat', weight: 700, style: 'normal' },
    },
  },
  {
    id: 'liberty',
    name: 'Liberty National Airways',
    callsign: 'Liberty',
    blurb: 'Bare metal, red and blue',
    base: '#d6dadf',
    accent: '#c8102e',
    cheatline: 'rgba(20,52,120,0.9)',
    tail: 0x143478,
    reg: 'N711LB',
    titling: 'LIBERTY',
    emblem: 'star',
    fleet: ['b737', 'a320', 'a321', 'b787', 'b777', 'meridian'],
    // Bare polished metal, a thin red-over-blue cheatline, a navy fin with one big star.
    style: {
      layout: 'metal',
      metal: true,
      bands: ['#c8102e', '#143478'],
      cowl: '#c9ced3',
      cowlBand: '#143478',
      emblemInks: ['#f4f6f8'],
      // American-style: a humanist sans of medium weight (owner-approved face, 2026-11-09).
      titleFont: { family: 'Nunito Sans', weight: 600, style: 'normal' },
      titleInk: '#12306b',
    },
  },
  {
    id: 'bleuciel',
    name: 'Bleu Ciel',
    callsign: 'Bleu Ciel',
    blurb: 'White, navy capitals, a pale fin with a navy-and-red sweep',
    base: '#f7f8fa',
    accent: '#12306b',
    cheatline: 'rgba(200,20,40,0.9)',
    tail: 0xd3dbe4,
    reg: 'F-BCLX',
    titling: 'BLEU CIEL',
    emblem: 'wave',
    // The A380 and Concorde: flown once, remembered for it.
    fleet: ['a320', 'a321', 'a350', 'b777', 'b787', 'a380', 'concorde', 'meridian'],
    // Eurowhite: white body, navy capitals, a pale fin with the sweep.
    style: {
      layout: 'eurowhite',
      belly: '#b4bcc4',
      cowl: null,
      cowlBand: '#12306b',
      emblemInks: ['#12306b', '#c8142a'],
      // Air France-style: a Parisian geometric, Futura's cousin.
      titleFont: { family: 'Jost', weight: 700, style: 'normal' },
    },
  },
  {
    id: 'bharat',
    name: 'Surya Bharat Airways',
    callsign: 'Surya',
    blurb: 'Saffron and green',
    base: '#fbf7f0',
    accent: '#e8721f',
    cheatline: 'rgba(31,122,68,0.9)',
    tail: 0xe8721f,
    reg: 'VT-BHA',
    titling: 'Surya Bharat',
    emblem: 'sun',
    fleet: ['a320', 'a321', 'b787', 'b777', 'a350', 'b747', 'meridian'],
    // Warm white, a saffron sweep edged in red swelling to the tail, a red sun (surya) on the saffron fin.
    style: {
      layout: 'cheatline',
      bands: ['#e8721f', '#b3121b'],
      bandWeights: [3, 1],
      belly: '#b9bfc5',
      cowl: '#b3121b',
      cowlBand: '#e8721f',
      emblemInks: ['#b3121b'],
      // Air India-style: the flowing italic of the old titling.
      titleFont: { family: 'Lora', weight: 600, style: 'italic' },
      titleInk: '#960d15',
    },
  },
  {
    id: 'nightfreight',
    name: 'Night Freight',
    callsign: 'Night Freight',
    blurb: 'Charcoal, for the small hours',
    base: '#3a4046',
    accent: '#e8a33c',
    cheatline: 'rgba(232,163,60,0.5)',
    tail: 0x24282d,
    reg: 'N90NF',
    titling: 'NIGHT FREIGHT',
    emblem: 'moon',
    fleet: ['b747', 'b777', 'q400', 'meridian'],
    style: {
      layout: 'billboard',
      belly: '#1f2327',
      cowl: '#24282d',
      cowlBand: '#e8a33c',
      emblemInks: ['#e8a33c'],
      // night-freighter: a condensed cargo face.
      titleFont: { family: 'Oswald', weight: 600, style: 'normal' },
      titleInk: '#f0b24a',
    },
  },
  /*
   * The owner's safe-parody table (2026-10-22), renamed 2026-11-27 ("fix
   * airline names, make them more realistic"): colours near the real
   * airline's under a new name, the game's own mark on the fin. Each flies
   * only the types the airline it is styled after really flies (`fleet`).
   * `callsign` is the brand the radio reads: never a real callsign.
   */
  {
    // KLM-style: sky blue over white, a tulip for the crown.
    id: 'krd',
    name: 'Kanal Royal Dutch Air',
    callsign: 'Kanal',
    blurb: 'Sky blue over white, a tulip on the tail',
    base: '#f4f7fa',
    accent: '#0a86c6',
    cheatline: 'rgba(10,59,110,0.9)',
    tail: 0x0a86c6,
    reg: 'PH-KRD',
    titling: 'KANAL ROYAL DUTCH',
    emblem: 'tulip',
    fleet: ['b737', 'b777', 'b787', 'a321', 'meridian'],
    // A deeper crown blue, so the white name on it holds 3.5:1.
    style: {
      layout: 'crown',
      crown: '#0a86c6',
      pinstripe: '#0a3b6e',
      belly: '#d6dde4',
      cowl: '#0a86c6',
      emblemInks: ['#f4f7fa', '#0a3b6e'],
      // KLM-style: a bold, round geometric.
      titleFont: { family: 'League Spartan', weight: 700, style: 'normal' },
      titleInk: '#f4f7fa',
    },
  },
  {
    // Delta-style: white over a navy belly, a red fin, a river's flowing lines on it. (Was "Riverdelta": the real name sat in it.)
    id: 'riverdelta',
    name: 'Bayou Air Lines',
    callsign: 'Bayou',
    blurb: 'White over navy, a red tail',
    base: '#f6f7f9',
    accent: '#0b3566',
    cheatline: 'rgba(11,53,102,0.9)',
    tail: 0xc21f33,
    reg: 'N917BY',
    titling: 'BAYOU',
    emblem: 'riverlines',
    fleet: ['b737', 'a320', 'a321', 'a350', 'meridian'],
    style: {
      layout: 'two-tone',
      belly: '#0b3566',
      pinstripe: '#c21f33',
      cowl: '#0b3566',
      emblemInks: ['#f6f7f9'],
      // Delta-style: a heavy, square-shouldered sans.
      titleFont: { family: 'Montserrat', weight: 800, style: 'normal' },
    },
  },
  {
    // Emirates-style: a plain white body, gold titles, a red fin with a falcon.
    id: 'desertpearl',
    name: 'Desert Pearl Airlines',
    callsign: 'Desert Pearl',
    blurb: 'White, gold lettering, a red fin',
    base: '#f8f8f6',
    accent: '#c8a24a',
    cheatline: 'rgba(200,162,74,0.9)',
    tail: 0xc4202b,
    reg: 'A6-DPL',
    titling: 'Desert Pearl',
    emblem: 'falcon',
    fleet: ['a380', 'b777', 'a350', 'meridian'],
    style: {
      layout: 'eurowhite',
      belly: '#c9ced3',
      cowl: null,
      cowlBand: '#c8a24a',
      emblemInks: ['#c8a24a', '#f8f8f6'],
      // Emirates-style: a soft old-style serif, one line, painted taller than most (owner-approved face, 2026-11-09).
      titleFont: { family: 'Cormorant Garamond', weight: 700, style: 'normal' },
      titleInk: '#9a7420',
      titleCap: 0.34,
    },
  },
  {
    // Etihad-style: warm sand over white, a geometric lattice on the fin.
    id: 'sandline',
    name: 'Sandline Air',
    callsign: 'Sandline',
    blurb: 'Warm sand and gold, a lattice tail',
    base: '#f7f4ee',
    accent: '#c9a66b',
    cheatline: 'rgba(160,120,70,0.9)',
    tail: 0xb08d57,
    reg: 'A6-SLN',
    titling: 'SANDLINE',
    emblem: 'lattice',
    fleet: ['a320', 'a321', 'a350', 'b787', 'b777', 'a380', 'meridian'],
    style: {
      layout: 'two-tone',
      belly: '#c9a66b',
      pinstripe: '#7a5a30',
      cowl: '#b08d57',
      emblemInks: ['#f7f4ee', '#e3cfa6', '#7a5a30'],
      // Etihad-style: light geometric capitals, widely spaced, quiet luxury (owner-approved face, 2026-11-09).
      titleFont: { family: 'Josefin Sans', weight: 600, style: 'normal' },
      titleInk: '#523a18',
    },
  },
  {
    // A fast freighter: cobalt all over, a white billboard name, a coral comet on the fin and a single line running up to it.
    id: 'dashfreight',
    name: 'Dash Freight',
    callsign: 'Dash Freight',
    blurb: 'Cobalt all over, a white name and a coral comet — a freighter',
    base: '#1b3fb5',
    accent: '#ff6b4a',
    cheatline: 'rgba(255,107,74,0.9)',
    tail: 0x1b3fb5,
    reg: 'D-ADSF',
    titling: 'DASH FREIGHT',
    emblem: 'comet',
    fleet: ['b737', 'b747', 'b777', 'meridian'],
    style: {
      layout: 'billboard',
      belly: '#14308a',
      cowl: '#1b3fb5',
      cowlBand: '#ff6b4a',
      emblemInks: ['#ff6b4a', '#f5f7fb'],
      // A fast, heavy italic.
      titleFont: { family: 'Exo 2', weight: 700, style: 'italic' },
    },
  },
  {
    // White over graphite, a lime line where they meet, and two links of a chain on the fin. (Was "FlexShip".)
    id: 'flexship',
    name: 'Swiftline Express',
    callsign: 'Swiftline',
    blurb: 'White over graphite, a lime line, two chain links on the fin — a freighter',
    base: '#f5f7f6',
    accent: '#8fc31f',
    cheatline: 'rgba(143,195,31,0.9)',
    tail: 0x2b3138,
    reg: 'N77SX',
    titling: 'Swiftline',
    emblem: 'links',
    fleet: ['b777', 'q400', 'meridian'],
    style: {
      layout: 'billboard',
      belly: '#2b3138',
      cowl: '#2b3138',
      cowlBand: '#8fc31f',
      emblemInks: ['#8fc31f', '#f5f7f6'],
      // A round geometric face, open and well spaced.
      titleFont: { family: 'Montserrat', weight: 700, style: 'normal' },
    },
  },
  {
    // UPS-style freighter: white over a dark belly, an amber stripe, two parcels on the fin and
    // no badge round them (the real mark IS a shield). "Brown" is that carrier's own word and
    // its brown a registered colour for delivery: ours is "Allied Parcel", in walnut.
    id: 'parcelbrown',
    name: 'Allied Parcel Express',
    callsign: 'Allied Parcel',
    blurb: 'White over walnut, an amber stripe — a freighter',
    base: '#f6f4f0',
    accent: '#4a2f22',
    cheatline: 'rgba(74,47,34,0.9)',
    tail: 0x4a2f22,
    reg: 'N58AP',
    titling: 'ALLIED PARCEL',
    emblem: 'parcel',
    fleet: ['b747', 'meridian'],
    style: {
      layout: 'two-tone',
      belly: '#4a2f22',
      pinstripe: '#f0a626',
      cowl: '#4a2f22',
      cowlBand: '#f0a626',
      emblemInks: ['#f0a626', '#4a2f22'],
      // UPS-style: a sturdy condensed sans.
      titleFont: { family: 'Barlow Condensed', weight: 700, style: 'normal' },
    },
  },
  {
    // British Airways-style: white over a navy belly, the ribbon redrawn as a sea wave.
    id: 'royalisles',
    name: 'Royal Isles Airways',
    callsign: 'Royal Isles',
    blurb: 'White over navy, a red-and-white wave on the tail',
    base: '#f7f8fa',
    accent: '#0c5a9e',
    cheatline: 'rgba(12,90,158,0.9)',
    tail: 0x13326a,
    reg: 'G-RIAW',
    titling: 'ROYAL ISLES',
    emblem: 'seawave',
    fleet: ['a320', 'a321', 'a350', 'a380', 'b777', 'b787', 'concorde', 'meridian'],
    style: {
      layout: 'two-tone',
      belly: '#13326a',
      pinstripe: '#d62a31',
      cowl: '#13326a',
      emblemInks: ['#d62a31', '#f7f8fa'],
      // British Airways-style: a crisp, upright geometric.
      titleFont: { family: 'Jost', weight: 700, style: 'normal' },
    },
  },
  {
    // Turkish Airlines-style: white, a red fin with a standing crane, navy titles.
    id: 'bosphorus',
    name: 'Bosphorus Air',
    callsign: 'Bosphorus',
    blurb: 'White with a red fin and a crane',
    base: '#f7f8fa',
    accent: '#be1622',
    cheatline: 'rgba(190,22,34,0.9)',
    tail: 0xbe1622,
    reg: 'TC-BOS',
    titling: 'BOSPHORUS',
    emblem: 'crane',
    fleet: ['a320', 'a321', 'a350', 'b737', 'b777', 'b787', 'meridian'],
    style: {
      layout: 'eurowhite',
      belly: '#b9bfc5',
      cowl: null,
      cowlBand: '#be1622',
      emblemInks: ['#f7f8fa'],
      // Turkish-style: bold, even geometric capitals, spaced out.
      titleFont: { family: 'League Spartan', weight: 700, style: 'normal' },
    },
  },
  {
    // Qatar Airways-style: light grey, a maroon fin. Our mark: an open oyster and its pearl.
    id: 'pearlgulf',
    name: 'Pearl Gulf Airways',
    callsign: 'Pearl Gulf',
    blurb: 'Pearl grey with a maroon fin',
    base: '#d4d6d9',
    accent: '#66123c',
    cheatline: 'rgba(102,18,60,0.9)',
    tail: 0x66123c,
    reg: 'A7-PGA',
    titling: 'PEARL GULF',
    emblem: 'pearlshell',
    fleet: ['a320', 'a350', 'a380', 'b777', 'b787', 'meridian'],
    style: {
      layout: 'eurowhite',
      belly: '#a9adb2',
      cowl: '#66123c',
      cowlBand: '#d4d6d9',
      emblemInks: ['#d4d6d9', '#ffffff'],
      // Qatar-style: a refined serif, widely spaced.
      titleFont: { family: 'Playfair Display', weight: 700, style: 'normal' },
    },
  },
  {
    // Japan Airlines-style: white, a red fin, black titles. A cherry blossom, not a crane in a
    // sun disc: that is the real one's mark. (Was "Rising Crane"; the id stays.)
    id: 'risingcrane',
    name: 'Sakura Pacific Airlines',
    callsign: 'Sakura',
    blurb: 'White with a red fin and a cherry blossom',
    base: '#f8f8f8',
    accent: '#b3121c',
    cheatline: 'rgba(179,18,28,0.9)',
    tail: 0xb3121c,
    reg: 'JA801S',
    titling: 'SAKURA PACIFIC',
    emblem: 'blossom',
    fleet: ['b737', 'b777', 'b787', 'a350', 'meridian'],
    style: {
      layout: 'eurowhite',
      belly: '#bfc3c7',
      cowl: null,
      cowlBand: '#b3121c',
      emblemInks: ['#f8f8f8'],
      // JAL-style: a firm sans with an Asian warmth.
      titleFont: { family: 'Kanit', weight: 600, style: 'normal' },
    },
  },
  {
    // Spirit-style: yellow all over, black lettering, an exclamation mark. (Was "Spit Air": an insult, not a name.)
    id: 'spit',
    name: 'Verve Air',
    callsign: 'Verve',
    blurb: 'Bright yellow all over, black lowercase lettering, black engines',
    base: '#ffe73a',
    accent: '#1a1a1a',
    cheatline: 'rgba(26,26,26,0.9)',
    tail: 0xffe73a,
    reg: 'N52VV',
    titling: 'verve',
    emblem: 'bang',
    fleet: ['a320', 'a321', 'meridian'],
    // Yellow to the belly, black cowls, a tall lowercase name.
    style: {
      layout: 'billboard',
      belly: '#e3c92a',
      cowl: '#1a1a1a',
      cowlBand: '#ffe73a',
      emblemInks: ['#1a1a1a'],
      // Spirit-style: black, loud, low-cost: a rounded geometric at its heaviest (owner-approved face, 2026-11-09).
      titleFont: { family: 'Rubik', weight: 900, style: 'normal' },
      titleCap: 0.38,
    },
  },
  {
    // The owner's own: ocean teal over white, a ring horizon on the fin. Original.
    id: 'oversea',
    name: 'OverSea Airways',
    callsign: 'OverSea',
    blurb: 'White over ocean teal — the island\'s own airline',
    base: '#f5f8fa',
    accent: '#0f6e8c',
    cheatline: 'rgba(15,110,140,0.9)',
    tail: 0x0f6e8c,
    reg: 'N70SA',
    titling: 'OverSea',
    emblem: 'horizon',
    // The island's own airline, not styled after a real one: it may fly the A380 (owner, 2026-11-11) and the 747 (owner, 2026-11-12).
    fleet: ['a320', 'a321', 'b737', 'b787', 'a350', 'b777', 'a380', 'b747', 'q400', 'meridian'],
    style: {
      layout: 'two-tone',
      belly: '#0f6e8c',
      pinstripe: '#f2b84b',
      cowl: '#0f6e8c',
      cowlBand: '#f2b84b',
      emblemInks: ['#f5f8fa', '#f2b84b'],
      // the island's own: a sporty, forward-leaning italic.
      titleFont: { family: 'Exo 2', weight: 700, style: 'italic' },
      titleInk: '#084a62',
    },
  },
  /*
   * "Air Force One" (src/game/extra/afo.js). A VC-25-style scheme with an
   * invented tail code: this game names no real person or craft. `title` is a
   * line of words along the body (the light aeroplanes paint it too).
   */
  {
    id: 'potus',
    name: 'Air Force One',
    blurb: 'White over light blue, flies the Commander in Chief',
    base: '#f4f3ee',
    accent: '#7fa9d6',
    cheatline: 'rgba(28,54,94,0.95)',
    tail: 0x1c365e,
    reg: 'SAM 42',
    title: 'UNITED STATES OF AMERICA',
    // White over a light-blue belly; our own art, no seal.
    style: {
      layout: 'two-tone',
      belly: '#7fa9d6',
      pinstripe: '#c9a227',
      cowl: '#7fa9d6',
      // the VC-25's Caslon-style serif.
      titleFont: { family: 'Playfair Display', weight: 700, style: 'normal' },
    },
    // Story-only: the hangar offers it, nothing draws it at random ("Air Force One 47" on the radio).
    special: true,
  },
];

/** The schemes a stand or a sky may hand out at random: not the house colours, not a `special` one. */
export const AIRLINE_LIVERIES = Object.freeze(LIVERIES.filter((l) => !l.house && !l.special));

/** Every fin mark the airliner models can draw (fleet/extra/emblems.js; `globe` is an old name for the compass). */
export const EMBLEMS = Object.freeze([
  'acacia', 'compass', 'star', 'wave', 'sun', 'moon',
  'tulip', 'riverlines', 'falcon', 'lattice', 'comet', 'links', 'parcel', 'seawave', 'crane', 'pearlshell', 'blossom', 'bang', 'horizon', 'spire', 'globe',
]);

/** The paint layouts liveryTexture knows. */
export const LAYOUTS = Object.freeze(['cheatline', 'eurowhite', 'two-tone', 'billboard', 'metal', 'crown']);

/** The brand an ambient aeroplane's radio call starts with: "Kanal four two", "Night Freight one five". */
export function radioBrand(livery) {
  if (!livery) return '';
  if (typeof livery.callsign === 'string' && livery.callsign.trim()) return livery.callsign.trim();
  return String(livery.name || '').replace(/\s+(Air|States)$/i, '');
}

/**
 * One aeroplane's own number: the airline's with its last two digits (or last two letters)
 * taken from `seed`, in the country's own format. No seed: the airline's.
 */
export function regFor(livery, seed) {
  const reg = livery && livery.reg;
  if (!reg || !Number.isFinite(seed) || /\s/.test(reg)) return reg || null;
  const n = Math.abs(Math.floor(seed)) % 676;
  const two = /\d\d/.test(reg);
  const put = two ? String(10 + (n % 90)) : String.fromCharCode(65 + ((n / 26) | 0), 65 + (n % 26));
  return two ? reg.replace(/\d\d(?=\D*$)/, put) : reg.slice(0, -2) + put;
}

/** An airline's scheme for ONE of its aeroplanes (the traffic's): the same paint under its own number. */
export const oneOf = (l, seed) => (l && l.reg && !l.house && !l.special ? { ...l, reg: regFor(l, seed) } : l);

/**
 * The airlines a type may be painted for when the world paints it for itself
 * (an apron, the traffic): each scheme's `fleet` is the types the airline it is
 * styled after really flies, so a Night Freight 787 never appears. A light
 * aeroplane may wear any. An airliner no airline lists (a Beluga) gets an
 * empty list, and its caller keeps the house colours.
 *
 * What a scheme carries besides its colours (fleet/extra/airliners.js dress()):
 *   titling   the name along the forward fuselage, over the windows (`title` is
 *             Air Force One's, which the light aeroplanes paint too)
 *   callsign  the brand the radio reads ("Kanal four two")
 *   emblem    the mark on the fin, one of EMBLEMS: the game's own, never a real logo
 *   style     how the paint is coloured and, with no drawing of its own in
 *             fleet/extra/livery-art.js, laid out (airliner-kit.js; all optional):
 *     layout      one of LAYOUTS
 *     crown       the upper body's colour (crown layout); the accent if not set
 *     bands       the cheatline as colours, top to bottom; bandWeights their heights
 *     belly       the belly colour; a greyer shade of the body if not set
 *     pinstripe   a thin line where the belly colour meets the body
 *     metal       true for bare metal
 *     cowl        the fan cowls' colour; the body colour if null
 *     cowlBand    a ring round the front of each cowl
 *     emblemInks  the mark's colours; the body colour if not set
 * *     titleInk    an ink of the name's that is none of the scheme's other colours (the name's inks are
 *                 fleet/extra/wordmarks.js `inks`: a test holds the two together)
 *     titleCap    the tallest the name may be, in body heights (0.28 if not set)
 *     titleFont   the name's typeface, { family, weight, style }: a bundled OFL face
 *                 (render/airline-fonts.js), never the real airline's own. The name
 *                 itself is drawn in fleet/extra/wordmarks.js.
 */
export function airlinesFor(type) {
  if (!type) return AIRLINE_LIVERIES;
  const airliner = type.category === 'airliner' || String(type.class || '').toLowerCase() === 'airliner';
  if (!airliner) return AIRLINE_LIVERIES;
  return AIRLINE_LIVERIES.filter((l) => Array.isArray(l.fleet) && l.fleet.includes(type.id));
}

/**
 * Does this type wear an airline's colours when the world paints it for itself?
 * Airliners and the civil light aeroplanes do; a fighter or a racer keeps its own
 * (a parked F-22 once stood in Night Freight charcoal).
 */
export function wearsAirlinePaint(type) {
  if (!type) return false;
  if (type.military || type.category === 'military' || type.category === 'special') return false;
  const cls = String(type.class || '').toLowerCase();
  if (type.category === 'airliner' || cls === 'airliner') return true;
  return cls === 'trainer' || cls === 'tourer';
}

/**
 * The registration each type wears in its own house colours, keyed by type
 * id, matching what the radio calls it (the Meridian is "four two zero").
 * Service types get a tail code, not an N-number.
 *
 * A type that is not listed gets no registration at all, and nothing is
 * painted: a blank fuselage is honest, and someone else's number is not.
 */
const HOUSE_REGS = {
  skylark: 'N172SK',
  courier: 'N8PK',
  meridian: 'N420MD',
  tempest: 'N4WR',
  harrier: 'N3SH',
  bell407: 'N407IB',
  h145: 'N145HX',
  r44: 'N44RJ',
  aw139: 'N139SR',
  uh60: '26-021',
  ch47: '08-771',
  ah64: '09-640',
  vanguard: 'VG-01',
  osprey: 'CV-21',
  nightjar: 'NJ-02',
};

/*
 * Schemes that belong to ONE type and are never offered to any other: the
 * presidential Sea King's white top over dark green (aircraft/extra/helis.js
 * 'vh3d', `fixedLivery`). The game's own art, no seal, no real serial; not in
 * LIVERIES, so nothing can hand it out at random.
 */
export const TYPE_SCHEMES = Object.freeze([
  {
    id: 'marine-one',
    name: 'Marine One',
    blurb: 'White top over dark green, flies the Commander in Chief',
    base: '#22352a',
    accent: '#c9a227',
    // The titling ink (civil-details.js fuselageLettering reads the cheatline).
    cheatline: '#f2f1ea',
    tail: null,
    reg: null,
    title: 'UNITED STATES OF AMERICA',
    upper: '#f3f2ec',
    upperTo: 0.6,
    pinstripe: '#b8962e',
    special: true,
  },
]);

export function findLivery(id) {
  return LIVERIES.find((l) => l.id === id) || TYPE_SCHEMES.find((l) => l.id === id) || LIVERIES[0];
}

/** The paints this type may be shown in: its own fixed scheme alone, or every scheme. */
export function liveriesFor(type) {
  if (type && type.fixedLivery) {
    const own = TYPE_SCHEMES.find((l) => l.id === type.fixedLivery);
    if (own) return [own];
  }
  return LIVERIES;
}

/** Resolve a scheme for one aircraft. "House colours" is no scheme of its own: it means whatever the type declares. */
export function schemeFor(type, liveryId) {
  // A type with a scheme of its own (Marine One) wears it whatever is picked,
  // the way the President's 747 is only ever in the Air Force One paint.
  if (type && type.fixedLivery) {
    const own = TYPE_SCHEMES.find((l) => l.id === type.fixedLivery);
    if (own) return own;
  }
  const l = findLivery(liveryId);
  // A scheme that belongs to one type is never worn by another.
  if (l.house || !type || TYPE_SCHEMES.includes(l)) {
    // `paint` (helicopters): `plain` for no stripes, `finish: 'matte'` for an army machine's flat paint.
    const paint = (type && type.paint) || {};
    return {
      id: 'house',
      name: 'House colours',
      base: (type && type.livery) || '#eef1f5',
      accent: (type && type.accent) || '#c8102e',
      cheatline: 'rgba(30,44,74,0.85)',
      tail: null, // null means "leave the fin in the body colour"
      reg: (type && HOUSE_REGS[type.id]) || null, // null means "paint no number"
      ...(paint.plain ? { plain: true } : {}),
      ...(paint.finish ? { finish: paint.finish } : {}),
    };
  }
  return l;
}
