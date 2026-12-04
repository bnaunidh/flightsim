/**
 * The seats' cards: what the "Fly as" chooser on a mission card shows (id,
 * label, line, icon, actor), for the missions that carry `roles:` — the two
 * hijacks (src/game/extra/events.js) and Air Force One (src/game/extra/afo.js).
 *
 * The rest of each seat — its aeroplane, start, steps, score, story — lives in
 * hijack-lead.js, afo-lead.js and afo-president.js, which arrive with the
 * plug-in features (features/index.js) after the menu, and seat() fills it
 * into these SAME objects. Every flight waits for the features (main.js
 * startMode: featuresReady), so a seat is whole before withRole() reads it;
 * the menu only ever needs the card. (v83.2, the slimmer first load: the four
 * role files and the on-foot cabin they pull in were 157 KB gzipped of it.)
 */
import { AIRCRAFT, getAircraft } from '../../aircraft/types.js';
import { longHaulId } from '../../features/events/common.js';

/** Fill a seat's card in with the rest of it (property descriptors, so getters stay getters). Returns the card. */
export function seat(card, body) {
  Object.defineProperties(card, Object.getOwnPropertyDescriptors(body));
  return card;
}

/** "747", "A380", "Meridian": the airliner's name as a pilot would say it. */
export function shortName(id) {
  if (id === 'b747') return '747';
  if (id === 'a380') return 'A380';
  const t = AIRCRAFT.find((a) => a.id === id) || getAircraft(id);
  return t && t.name ? String(t.name).split(' ')[0] : 'airliner';
}

/** Air Force One under attack: where the 747 and its escort start, in the air (afo-lead.js). */
export const ATTACK_AIR_START = { x: -9800, z: -2300, y: 1450, hdg: 100 };

/* ---- the hijacks (the fighter's seats: hijack-lead.js) ---- */

const hijackCaptain = (line) => ({
  id: 'captain',
  base: true,
  actor: 'airliner',
  label: () => `The ${shortName(longHaulId())} captain`,
  line,
  icon: '👨‍✈️',
});

export const HIJACK_FILM_ROLES = [
  hijackCaptain('Squawk 7500 in secret, and land where he says.'),
  { id: 'shadow', label: 'The lead fighter', line: 'Stay hidden low behind his tail, all the way to the island.', icon: '✈️', actor: 'lead' },
];

export const HIJACK_REAL_ROLES = [
  hijackCaptain('Keep the door locked, squawk 7500, and follow the fighters in.'),
  { id: 'lead', label: 'The lead fighter', line: 'Intercept him by the rules, and lead him to the remote runway.', icon: '✈️', actor: 'lead' },
];

/* ---- Air Force One (the escort: afo-lead.js; the President: afo-president.js) ---- */

const afoCaptain = (line) => ({
  id: 'captain',
  base: true,
  actor: 'airliner',
  label: 'The president\'s captain',
  line,
  icon: '👨‍✈️',
});

export const AFO_NORMAL_ROLES = [
  afoCaptain('Fly Air Force One: a proper departure, cruise, approach and landing.'),
  { id: 'escort', label: 'The lead fighter', line: 'Scramble, join up on his wing, and bring him home.', icon: '✈️', actor: 'lead' },
  {
    id: 'president',
    label: 'The President',
    line: 'Ride along, on foot in the cabin: a call, a briefing, a wave to your escort, the cockpit for the approach, and your seat for landing.',
    icon: '🎗️',
    actor: 'president',
  },
];

export const AFO_ATTACK_ROLES = [
  afoCaptain('Fly evasive, decoy the missiles, and get Air Force One down safely.'),
  { id: 'escort', label: 'The lead fighter', line: 'Shoot down the drones before their missiles get through, then escort him home.', icon: '✈️', actor: 'lead' },
  {
    id: 'president',
    label: 'The President',
    line: 'The Secret Service moves you to the secure room while the escort clears the drones — then you send the Captain home.',
    icon: '🎗️',
    actor: 'president',
  },
];
