/**
 * The achievement catalogue.
 *
 * What is SHOWN — a name, a one-line how-to, an icon glyph, hidden or not,
 * and which group it sits under on the Achievements page — and, for the ones
 * with a progress bar, what they count towards and out of how many. Deciding
 * WHEN one unlocks is rules.js; nothing here fires anything, so adding an
 * achievement to this list never touches the logic that checks it (and
 * forgetting to check it is exactly what tests/features/achievements.mjs's
 * "every id in the catalogue has a rule that can unlock it" guards against).
 *
 * Replaces the sticker book (fun.js, before v57), which paid for smoke
 * colours with points from a star hunt and a stunt meter — all three gone,
 * see git history. These are not currency: nothing here is spent.
 */

import { UNLOCKS } from '../../game/progression.js';
import { MAPS } from '../../world/maps.js';
import { HIDDEN_AIRCRAFT } from '../../core/edition.js';
import { BUTTER_FPM } from '../../ui/touchdown.js';

/**
 * Free from the first flight — progression.js's own private FREE list,
 * mirrored here for display only (it is not exported; this is the same three
 * ids, and the node test checks it against the live hangar economy via
 * UNLOCKS + FREE_AIRCRAFT.length matching what the game actually sells).
 */
export const FREE_AIRCRAFT = ['skylark', 'courier', 'harrier'];

/** Every aeroplane that can be landed and counted — free or bought, military included. */
export const ALL_LANDABLE_AIRCRAFT = [...FREE_AIRCRAFT, ...UNLOCKS.map((u) => u.aircraft)];

/** Every map in the game, read live off world/maps.js so a new map raises the target on its own. */
export const ALL_MAP_IDS = MAPS.map((m) => m.id);

export const CATEGORY_LABELS = {
  training: 'Training',
  airline: 'Passengers & cargo',
  delivery: 'Deliveries',
  rescue: 'Rescue',
  fire: 'Firefighting',
  challenge: 'Challenges',
  events: 'Emergencies',
  meteor: 'Meteor mode',
  military: 'Military',
};

function categoryAchievement(id, name, how, hidden = false, tier = 'bronze') {
  return { id: `cat-${id}`, name, how, glyph: 'medal', group: 'missions', hidden, tier };
}

export const ACHIEVEMENTS = [
  /* ---- Flying --------------------------------------------------------- */
  { id: 'first-takeoff', name: 'Wheels Up', how: 'Take off for the first time.', glyph: 'wing', group: 'flying', tier: 'bronze' },
  { id: 'butter-landing', name: 'Butter', how: `Land at under ${BUTTER_FPM} ft/min — what the touchdown card calls a Butter.`, glyph: 'feather', group: 'flying', tier: 'silver' },
  { id: 'crosswind-landing', name: 'Crab Walk', how: 'Land safely on the runway in a strong crosswind.', glyph: 'windsock', group: 'flying', tier: 'silver' },
  { id: 'every-plane', name: 'Hangar Full', how: 'Land every aeroplane you can unlock.', glyph: 'hangar', group: 'flying', tier: 'gold', progress: { key: 'planes', target: ALL_LANDABLE_AIRCRAFT.length } },
  { id: 'every-map', name: 'Island Hopper', how: 'Land on every map in the game.', glyph: 'globe', group: 'flying', tier: 'gold', progress: { key: 'maps', target: ALL_MAP_IDS.length } },
  { id: 'carrier-trap', name: 'Trapped', how: 'Catch the wire on a carrier landing.', glyph: 'anchor', group: 'flying', tier: 'silver' },
  { id: 'night-landing', name: 'Night Owl', how: 'Land safely at night.', glyph: 'moon', group: 'flying', tier: 'bronze' },
  { id: 'storm-landing', name: 'Through the Weather', how: 'Land safely in strong wind or rain.', glyph: 'cloud', group: 'flying', tier: 'silver' },
  // The owner, 2026-10-04: "if you hit the max of the sky, 70,000 feet you
  // get the achievement: The Sky's the Limit". Exact name, exact how-to line.
  { id: 'sky-limit', name: "The Sky's the Limit", how: 'Reach the top of the sky: 70,000 ft.', glyph: 'star', group: 'flying', tier: 'gold' },
  // Passengers (features/passengers.js): the comfort meter, and the evacuation the owner asked for.
  { id: 'smooth-operator', name: 'Smooth Operator', how: 'Land an airliner with the passengers rating the flight 4.8 out of 5 or better.', glyph: 'feather', group: 'flying', tier: 'gold' },
  { id: 'last-one-out', name: 'Last One Out', how: 'Evacuate an airliner: every passenger, then the cabin crew, then you — everybody floats down safely.', glyph: 'shield', group: 'flying', tier: 'silver' },

  /* ---- Missions -------------------------------------------------------- */
  categoryAchievement('training', 'Learner', 'Finish a Training mission.', false, 'bronze'),
  categoryAchievement('airline', 'Cabin Crew Cleared', 'Finish a Passengers & cargo mission.', false, 'bronze'),
  categoryAchievement('delivery', 'Signed For', 'Finish a Delivery mission.', false, 'bronze'),
  categoryAchievement('rescue', 'On Scene', 'Finish a Rescue mission.', false, 'bronze'),
  categoryAchievement('fire', 'Fire Out', 'Finish a Firefighting mission.', false, 'bronze'),
  categoryAchievement('challenge', 'Against the Clock', 'Finish a Challenge mission.', false, 'silver'),
  categoryAchievement('events', 'Stayed Calm', 'Finish an Emergencies mission.', false, 'silver'),
  categoryAchievement('meteor', 'Rock Dodger', 'Finish a Meteor Mode run.', false, 'silver'),
  categoryAchievement('military', 'Cleared Hot', 'Finish a Military mission.', true, 'gold'),
  { id: 'gold-medal', name: 'Gold Medal', how: 'Score 90 or more on any mission.', glyph: 'medal', group: 'missions', tier: 'silver' },
  { id: 'five-golds', name: 'Golden Run', how: 'Score gold on five different missions.', glyph: 'medal', group: 'missions', tier: 'gold', progress: { key: 'golds', target: 5 } },

  /* ---- The other games --------------------------------------------------*/
  { id: 'heli-first', name: 'Rotors Up', how: 'Fly the helicopter for the first time.', glyph: 'rotor', group: 'games', tier: 'bronze' },
  { id: 'boat-first', name: 'Casting Off', how: 'Take the boat out for the first time.', glyph: 'boat', group: 'games', tier: 'bronze' },
  { id: 'car-first', name: 'Key in the Ignition', how: 'Drive the car for the first time.', glyph: 'car', group: 'games', tier: 'bronze' },
  { id: 'rocket-first', name: 'Three, Two, One', how: 'Launch the rocket for the first time.', glyph: 'rocket', group: 'games', tier: 'bronze' },

  /* ---- Multiplayer ------------------------------------------------------*/
  { id: 'race-win', name: 'Chequered Flag', how: 'Win a multiplayer race.', glyph: 'flag', group: 'multiplayer', tier: 'silver' },
  { id: 'squadron', name: 'Squadron', how: 'Fly online with three friends at once.', glyph: 'formation', group: 'multiplayer', tier: 'gold' },

  /* ---- Secret planes (features/secrets.js) --------------------------------*/
  { id: 'secret-found', name: 'Secret Found', how: 'Find a secret plane in a hidden hangar.', glyph: 'hangar', group: 'flying', tier: 'silver' },
  { id: 'secret-all', name: 'Nothing Stays Hidden', how: 'Find every secret plane hidden in the hangars.', glyph: 'trophy', group: 'flying', tier: 'gold' },

  /* ---- Air Force One -----------------------------------------------------*/
  { id: 'afo-unlock', name: 'Air Force One Unlocked', how: 'Score 80 or more on Air Force One — Under Attack, and fly it in Free Flight.', glyph: 'seal', group: 'afo', tier: 'gold' },
  { id: 'afo-captain', name: 'Commander in Chief', how: 'Land Air Force One safely as Captain.', glyph: 'seal', group: 'afo', tier: 'gold' },
  { id: 'afo-secure', name: 'To the Secure Room', how: 'As the President, reach the secure room safely.', glyph: 'shield', group: 'afo', hidden: true, tier: 'gold' },

  /* ---- Massimo & T-Pose Harrison (kept, a few fun ones) -------------------*/
  { id: 'massimo-fast', name: 'Mach Massimo', how: 'Take off in Air Massimo at full tilt.', glyph: 'bolt', group: 'fun', hidden: true, tier: 'silver' },
  { id: 'tpose-up', name: 'Floats Like Harrison', how: 'Take off as T-Pose Harrison.', glyph: 'star', group: 'fun', hidden: true, tier: 'silver' },

  /* ---- Story — Signal Zero (src/story) -------------------------------------*/
  { id: 'story-glint', name: 'The Glint', how: 'Finish Chapter 1 of Signal Zero.', glyph: 'star', group: 'story', tier: 'bronze' },
  { id: 'story-through-the-eye', name: 'Through the Eye', how: 'Chapter 1: fly the marked gap in the squall wall.', glyph: 'cloud', group: 'story', tier: 'silver' },
  { id: 'story-early-bird', name: 'Early Bird', how: 'Chapter 1: pass the faint light in Condor Rock’s west cliff.', glyph: 'moon', group: 'story', hidden: true, tier: 'silver' },
  { id: 'story-fire-line', name: 'Ahead of the Wall', how: 'Finish Chapter 2 of Signal Zero: get the lookout crew out ahead of the fire.', glyph: 'flame', group: 'story', tier: 'bronze' , later: true },
  { id: 'story-treetop', name: 'Treetop', how: 'Chapter 2: put a bucket on the fire from under 20 m above the canopy.', glyph: 'rotor', group: 'story', tier: 'silver' , later: true },
  { id: 'story-range-control', name: 'Thank You for Your Cooperation', how: 'Finish Chapter 3 of Signal Zero: lose the shape and deliver the insulin.', glyph: 'cloud', group: 'story', tier: 'bronze' , later: true },
  { id: 'story-low-road', name: 'Low Road', how: 'Chapter 3: never above 500 ft over the ground through the fjord.', glyph: 'wing', group: 'story', tier: 'silver' , later: true },
  { id: 'story-low-water', name: 'Out Before the Tide', how: 'Finish Chapter 4 of Signal Zero: bring Gannet Two’s flight case off Longbank.', glyph: 'anchor', group: 'story', tier: 'bronze' , later: true },
  { id: 'story-short-cut', name: 'Short Cut', how: 'Chapter 4: straight across the bank instead of down the channel.', glyph: 'boat', group: 'story', tier: 'silver' , later: true },
  { id: 'story-red-flag', name: 'Red Flag', how: 'Finish Chapter 5 of Signal Zero: keep the truck in sight until the police box it in on Gateway Bridge.', glyph: 'flag', group: 'story', tier: 'bronze', later: true },
  { id: 'story-bridge-run', name: 'Bridge Run', how: 'Chapter 5: fly under Gateway Bridge’s deck, between the towers, while tracking the truck.', glyph: 'rotor', group: 'story', tier: 'silver', later: true },
  { id: 'story-two-bottles', name: 'Two Bottles', how: 'Finish Chapter 6 of Signal Zero: put out the engine fire and land at Ironhead on one engine.', glyph: 'flame', group: 'story', tier: 'bronze', later: true },
  { id: 'story-one-engine-greaser', name: 'One-Engine Greaser', how: 'Chapter 6: touch down at Ironhead on one engine, under 1.5 m/s.', glyph: 'wing', group: 'story', tier: 'silver', later: true },

  /* ---- Milestones ---------------------------------------------------------*/
  { id: 'rank-pilot', name: 'Pilot', how: 'Reach the rank of Pilot.', glyph: 'seal', group: 'progress', tier: 'bronze' },
  { id: 'rank-captain', name: 'Captain', how: 'Reach the rank of Captain.', glyph: 'seal', group: 'progress', tier: 'silver' },
  { id: 'ten-flights', name: 'Frequent Flyer', how: 'Complete ten flights.', glyph: 'ticket', group: 'progress', tier: 'bronze', progress: { key: 'flights', target: 10 } },
  { id: 'full-house', name: 'Full House', how: 'Unlock every other achievement.', glyph: 'trophy', group: 'progress', hidden: true, tier: 'platinum' },
/*
 * `later`: Signal Zero chapters 2-4, which are Dev-mode only until a person has
 * played them through: not on the page and not counted until they ship.
 * The two about T-Pose Harrison and Air Massimo, on a copy without them
 * (core/edition.js: thankdapro): not on the page, not counted towards Full
 * House. Everywhere else the whole list.
 */
].filter((a) => !((a.id === 'tpose-up' && HIDDEN_AIRCRAFT.has('tpose')) || (a.id === 'massimo-fast' && HIDDEN_AIRCRAFT.has('massimo'))));

export const ACHIEVEMENTS_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
