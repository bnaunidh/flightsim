/**
 * FLIGHT SIM WRAPPED, the numbers (the owner, 2026-12-14: "make a flight sim
 * wrapped thing"). A year in review, a card at a time. This file is the pure
 * half: what was recorded, and which cards that makes. The pages you tap
 * through are ./wrapped-ui.js; the door is ../holiday-notes.js.
 *
 * TWO RULES.
 *  1. Never an invented number. Every figure is read from something the game
 *     saved: core/storage.js's progress (flights, landings, missions, the best
 *     landing), game/progression.js (credits earned, the rank, the aeroplanes
 *     bought), the achievements, ui/touchdown.js's best touchdown per
 *     aeroplane, and the small log below.
 *  2. A card with nothing to say is not shown. A new player gets a short story.
 *
 * THE LOG (islandsim.wrapped.v1). The game never kept time in the air, the
 * distance, or which aeroplane and map you were in (progress.hoursFlown was
 * declared and never counted). From the day this shipped it does, per year:
 * a few additions a frame while flying, saved every quarter of a minute and
 * when a flight ends. Those cards say the day the count began, because the
 * flying before it was not counted and is not guessed at.
 */

export const REC_KEY = 'islandsim.wrapped.v1';
const KT = 1.943844;
const FT = 3.28084;
const NM = 1852;
/** A frame that claims more than this is a teleport or a stalled tab, not flying (Mach 5 is about 1,700 m/s). */
const MAX_MS = 2400;
const MAX_DT = 0.5;

export function blankRec() {
  return { v: 1, since: null, years: {} };
}

function blankYear() {
  return { airS: 0, distM: 0, flights: 0, longestS: 0, topAltM: 0, topKts: 0, planes: {}, maps: {}, days: [] };
}

const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
function timeMap(o) {
  const out = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o)) if (num(o[k]) > 0) out[k] = o[k];
  return out;
}

/** A saved log made safe to read: wrong shapes become empty ones, never a throw. */
export function cleanRec(raw) {
  const out = blankRec();
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.since)) out.since = raw.since;
  const ys = raw.years && typeof raw.years === 'object' ? raw.years : {};
  for (const y of Object.keys(ys)) {
    const r = ys[y];
    if (!/^\d{4}$/.test(y) || !r || typeof r !== 'object') continue;
    out.years[y] = {
      airS: num(r.airS), distM: num(r.distM), flights: Math.round(num(r.flights)), longestS: num(r.longestS),
      topAltM: num(r.topAltM), topKts: num(r.topKts), planes: timeMap(r.planes), maps: timeMap(r.maps),
      days: Array.isArray(r.days) ? [...new Set(r.days.filter((d) => typeof d === 'string' && /^\d{2}-\d{2}$/.test(d)))].slice(0, 366) : [],
    };
  }
  return out;
}

function storageOf(store) {
  if (store) return store;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    return null;
  }
}

export function loadRec(store) {
  const s = storageOf(store);
  if (!s) return blankRec();
  try {
    const raw = s.getItem(REC_KEY);
    return cleanRec(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return blankRec();
  }
}

export function saveRec(rec, store) {
  const s = storageOf(store);
  if (!s) return false;
  try {
    s.setItem(REC_KEY, JSON.stringify(rec));
    return true;
  } catch (e) {
    return false;
  }
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function rowFor(rec, date) {
  if (!rec.since) rec.since = isoDay(date);
  const y = String(date.getFullYear());
  if (!rec.years[y]) rec.years[y] = blankYear();
  return rec.years[y];
}

/** A flight has started (not a boat or a van). `flight` is this flight's own running tally. */
export function noteFlight(rec, date, flight) {
  const row = rowFor(rec, date);
  row.flights++;
  const day = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (!row.days.includes(day) && row.days.length < 366) row.days.push(day);
  if (flight) flight.airS = 0;
}

/**
 * One frame of flying. Counts only while off the ground and not wrecked.
 * @param {object} f { dt, airborne, speedMs (over the ground), altM, plane, map }
 */
export function tick(rec, date, f, flight) {
  const dt = Math.min(MAX_DT, num(f.dt));
  if (!dt || !f.airborne) return false;
  const v = num(f.speedMs);
  if (v > MAX_MS) return false;
  const row = rowFor(rec, date);
  row.airS += dt;
  row.distM += v * dt;
  if (f.plane) row.planes[f.plane] = (row.planes[f.plane] || 0) + dt;
  if (f.map) row.maps[f.map] = (row.maps[f.map] || 0) + dt;
  if (num(f.altM) > row.topAltM) row.topAltM = f.altM;
  if (v * KT > row.topKts) row.topKts = v * KT;
  if (flight) {
    flight.airS = (flight.airS || 0) + dt;
    if (flight.airS > row.longestS) row.longestS = flight.airS;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

const int = (n) => Math.round(Number(n) || 0).toLocaleString('en-GB');
const plural = (n, one, many) => `${int(n)} ${Math.round(n) === 1 ? one : many || `${one}s`}`;

/** 7,512 s → "2 h 5 min"; under an hour, "14 min"; under a minute, "40 s". */
export function duration(s) {
  const t = Math.max(0, Math.round(Number(s) || 0));
  if (t < 60) return `${t} s`;
  const m = Math.round(t / 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** '2026-12-14' → '14 December' (and the year when it is not `year`). */
export function dayWords(iso, year) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return '';
  return `${Number(m[3])} ${month}${year != null && Number(m[1]) !== Number(year) ? ` ${m[1]}` : ''}`;
}

function top(map) {
  let best = null;
  for (const k of Object.keys(map || {})) if (!best || map[k] > map[best]) best = k;
  return best;
}

/* ------------------------------------------------------------------ */
/* The cards                                                           */
/* ------------------------------------------------------------------ */

/**
 * What kind of pilot the numbers describe: the first row that fits, top down.
 * Every line quotes the number it was read from.
 */
export function personality(n) {
  if (!(n.flights > 0 || n.landings > 0 || n.airS > 0)) return null;
  if (n.butterRate != null && n.isButter && n.landings >= 5) {
    return { id: 'butter', name: 'The Smooth Operator', line: `Your softest touchdown was ${int(n.butterRate)} ft/min. The passengers did not notice they had landed.` };
  }
  if (n.crashes >= 5 && n.crashes > n.landings) {
    return { id: 'test', name: 'The Test Pilot', line: `${plural(n.crashes, 'crash', 'crashes')} to ${plural(n.landings, 'landing')}. Somebody has to find where the limits are.` };
  }
  if (n.missions >= 15) return { id: 'pro', name: 'The Professional', line: `${plural(n.missions, 'mission')} finished. You fly the job, not just the aeroplane.` };
  if (n.planes >= 8) return { id: 'collector', name: 'The Collector', line: `${plural(n.planes, 'aircraft', 'aircraft')} in your hangar. There is always one more to try.` };
  if (n.topKts >= 600) return { id: 'fast', name: 'The Fast Mover', line: `${int(n.topKts)} knots at your quickest. The scenery was a blur.` };
  if (n.topAltFt >= 40000) return { id: 'high', name: 'The High Flyer', line: `${int(n.topAltFt)} feet at your highest. The sky goes dark blue up there.` };
  if (n.maps >= 4) return { id: 'explorer', name: 'The Explorer', line: `${plural(n.maps, 'map')} landed on. You like to see what is over the horizon.` };
  if (n.landings >= 20) return { id: 'circuit', name: 'The Circuit Regular', line: `${plural(n.landings, 'landing')}. Round again, and a little better each time.` };
  if (n.flights >= 5) return { id: 'steady', name: 'The Steady Hand', line: `${plural(n.flights, 'flight')} and counting. You keep coming back to the runway.` };
  return { id: 'new', name: 'The New Arrival', line: 'Your logbook has only just been opened. The best pages are still blank.' };
}

/**
 * The story for `year`, in order. Each card: { id, kicker, big, unit?, lines:[], note? }.
 *
 * @param {object} s
 * @param {number} s.year
 * @param {object} [s.progress]  core/storage.js loadProgress()
 * @param {object} [s.prog]      game/progression.js load()
 * @param {object} [s.rank]      rankFor(prog)            { name, blurb }
 * @param {object} [s.next]      nextRank(prog)           { rank, need }
 * @param {number} [s.bought]    aeroplanes bought (unlocked, less the free ones)
 * @param {number} [s.fleet]     aircraft in the hangar, free ones included
 * @param {object} [s.ach]       { unlocked: { id: ISO }, list: [{ id, name }], counts }
 * @param {object} [s.bests]     ui/touchdown.js loadBests()  { aircraftId: { rate, date } }
 * @param {object} [s.rec]       the log above
 * @param {function} [s.aircraftName] id → name
 * @param {function} [s.mapName]      id → name
 * @param {function} [s.isButter]     ft/min → boolean
 */
export function buildWrapped(s) {
  const year = Number(s.year);
  const P = s.progress && typeof s.progress === 'object' ? s.progress : {};
  const G = s.prog && typeof s.prog === 'object' ? s.prog : {};
  const rec = cleanRec(s.rec);
  const row = rec.years[String(year)] || blankYear();
  const acName = (id) => (s.aircraftName && s.aircraftName(id)) || id;
  const mapName = (id) => (s.mapName && s.mapName(id)) || id;
  // The log covers the whole year only if it was already running before it began.
  const wholeYear = !!rec.since && Number(rec.since.slice(0, 4)) < year;
  const sinceNote = rec.since && !wholeYear ? `Counted since ${dayWords(rec.since, year)}` : '';
  const ALL = 'All-time on this device';
  const cards = [];

  /* Time in the air, and how far. */
  if (row.airS >= 60) {
    const lines = [];
    if (row.days.length > 0) lines.push(`On ${plural(row.days.length, 'day')}`);
    if (row.longestS >= 60) lines.push(`Longest flight: ${duration(row.longestS)}`);
    cards.push({ id: 'hours', kicker: 'Time in the air', big: duration(row.airS), lines, note: sinceNote });
  }
  if (row.distM >= 1000) {
    const lines = [`${int(row.distM / NM)} nautical miles`];
    if (row.topKts >= 30) lines.push(`Fastest: ${int(row.topKts)} knots over the ground`);
    if (row.topAltM * FT >= 500) lines.push(`Highest: ${int(row.topAltM * FT)} ft`);
    cards.push({ id: 'distance', kicker: 'Distance flown', big: int(row.distM / 1000), unit: 'km', lines, note: sinceNote });
  }

  /* Flights. The yearly count once the log has seen a whole year; the save's own count until then. */
  const flights = wholeYear ? row.flights : num(P.flights);
  if (flights > 0) {
    const lines = [];
    if (!wholeYear && num(P.takeoffs) > 0) lines.push(`${plural(P.takeoffs, 'take-off')}`);
    if (!wholeYear && num(P.crashes) > 0) lines.push(`${plural(P.crashes, 'aeroplane')} bent along the way`);
    cards.push({ id: 'flights', kicker: 'Flights', big: int(flights), unit: flights === 1 ? 'flight' : 'flights', lines, note: wholeYear ? '' : ALL });
  }

  /* Landings: how many, the best scored, the softest. */
  let butter = null;
  const bests = s.bests && typeof s.bests === 'object' ? s.bests : {};
  for (const id of Object.keys(bests)) {
    const b = bests[id];
    if (b && Number.isFinite(b.rate) && (!butter || b.rate < butter.rate)) butter = { id, rate: b.rate, date: b.date };
  }
  const landings = num(P.landings);
  if (landings > 0 || butter) {
    const lines = [];
    const bl = P.bestLanding;
    if (bl && Number.isFinite(bl.score)) lines.push(`Best landing: ${int(bl.score)}/100${bl.date ? `, on ${dayWords(bl.date, year)}` : ''}`);
    if (butter) lines.push(`Softest touchdown: ${int(butter.rate)} ft/min in the ${acName(butter.id)}`);
    const flown = Object.keys(bests).length;
    if (flown > 1) lines.push(`Landed in ${plural(flown, 'different aircraft', 'different aircraft')}`);
    cards.push(landings > 0
      ? { id: 'landings', kicker: 'Landings', big: int(landings), unit: landings === 1 ? 'landing' : 'landings', lines, note: ALL }
      : { id: 'landings', kicker: 'Softest touchdown', big: int(butter.rate), unit: 'ft/min', lines: [`In the ${acName(butter.id)}`], note: ALL });
  }

  /* The aeroplane and the map you spent longest in. */
  const plane = top(row.planes);
  if (plane && row.planes[plane] >= 30) {
    const others = Object.keys(row.planes).length - 1;
    const lines = [`${duration(row.planes[plane])} at the controls`];
    if (others > 0) lines.push(`and ${plural(others, 'other aircraft', 'other aircraft')} flown`);
    cards.push({ id: 'plane', kicker: 'Your top aircraft', big: acName(plane), lines, note: sinceNote, text: true });
  }
  const map = top(row.maps);
  if (map && row.maps[map] >= 30) {
    const others = Object.keys(row.maps).length - 1;
    const lines = [`${duration(row.maps[map])} in its sky`];
    if (others > 0) lines.push(`and ${plural(others, 'other map')} flown over`);
    cards.push({ id: 'map', kicker: 'Your home sky', big: mapName(map), lines, note: sinceNote, text: true });
  }

  /* Missions and credits. */
  const missions = Object.values(P.missions && typeof P.missions === 'object' ? P.missions : {}).filter((m) => m && m.complete);
  const earned = num(G.earned);
  if (missions.length > 0 || earned > 0) {
    const lines = [];
    const golds = missions.filter((m) => num(m.bestScore) >= 90).length;
    if (golds > 0) lines.push(`${int(golds)} of them at 90 or better`);
    if (earned > 0) lines.push(`${int(earned)} credits earned by flying`);
    if (num(s.bought) > 0) lines.push(`${plural(s.bought, 'aircraft', 'aircraft')} bought for the hangar`);
    const best = Array.isArray(G.best) && G.best[0];
    if (best && best.label && Number.isFinite(best.score)) lines.push(`Best flight: ${best.label}, ${int(best.score)}/100`);
    cards.push(missions.length > 0
      ? { id: 'missions', kicker: 'Missions', big: int(missions.length), unit: missions.length === 1 ? 'mission done' : 'missions done', lines, note: ALL }
      : { id: 'missions', kicker: 'Credits', big: int(earned), unit: 'credits earned', lines: lines.slice(1), note: ALL });
  }

  /* Achievements: the ones dated this year when there are any, the newest named. */
  const A = s.ach && typeof s.ach === 'object' ? s.ach : {};
  const list = Array.isArray(A.list) ? A.list : [];
  const un = A.unlocked && typeof A.unlocked === 'object' ? A.unlocked : {};
  const have = list.filter((a) => un[a.id]);
  if (have.length > 0) {
    const inYear = have.filter((a) => String(un[a.id]).slice(0, 4) === String(year));
    const newest = [...have].sort((a, b) => String(un[b.id]).localeCompare(String(un[a.id])))[0];
    const lines = [`${int(have.length)} of ${int(list.length)} unlocked`];
    if (newest && newest.name) lines.push(`Latest: ${newest.name}`);
    cards.push(inYear.length > 0
      ? { id: 'achievements', kicker: 'Achievements', big: int(inYear.length), unit: `unlocked in ${year}`, lines }
      : { id: 'achievements', kicker: 'Achievements', big: int(have.length), unit: 'unlocked', lines: lines.slice(1), note: ALL });
  }

  /* Rank: only once something has been flown for it. */
  const anything = flights > 0 || landings > 0 || row.airS > 0 || earned > 0;
  if (s.rank && s.rank.name && anything) {
    const lines = [];
    if (s.rank.blurb) lines.push(s.rank.blurb);
    if (s.next && s.next.rank && s.next.need > 0) lines.push(`${int(s.next.need)} credits of flying to ${s.next.rank.name}`);
    cards.push({ id: 'rank', kicker: 'Your rank', big: s.rank.name, lines, text: true });
  }

  /* What kind of pilot that makes you. */
  const who = personality({
    flights, landings, airS: row.airS, crashes: num(P.crashes), missions: missions.length,
    planes: num(s.fleet), topKts: row.topKts, topAltFt: row.topAltM * FT,
    maps: A.counts && Array.isArray(A.counts.maps) ? A.counts.maps.length : 0,
    butterRate: butter ? butter.rate : null, isButter: !!(butter && s.isButter && s.isButter(butter.rate)),
  });
  if (who) cards.push({ id: 'personality', kicker: 'Your flying personality', big: who.name, lines: [who.line], text: true, who: who.id });

  /* The first page and the last. */
  const facts = [];
  const fact = (label, value) => { if (facts.length < 6) facts.push({ label, value }); };
  if (row.airS >= 60) fact('In the air', duration(row.airS));
  if (flights > 0) fact('Flights', int(flights));
  if (landings > 0) fact('Landings', int(landings));
  if (row.distM >= 1000) fact('Distance', `${int(row.distM / 1000)} km`);
  if (missions.length > 0) fact('Missions', int(missions.length));
  if (have.length > 0) fact('Achievements', int(have.length));
  if (plane && row.planes[plane] >= 30) fact('Top aircraft', acName(plane));
  if (s.rank && s.rank.name && anything) fact('Rank', s.rank.name);

  const intro = { id: 'intro', kicker: 'Island Flight Simulator', big: `Your ${year} Wrapped`, lines: [cards.length ? 'Your year in the air, a page at a time.' : 'Your year in the air.'], text: true };
  const outro = cards.length
    ? { id: 'summary', kicker: `${year}, all told`, big: who ? who.name : 'Well flown', lines: ['Thank you for flying with us. See you on the runway.'], facts, text: true, last: true }
    : { id: 'summary', kicker: `${year}`, big: 'Nothing in the logbook yet', lines: ['Fly something and this fills in: the hours, the landings, the aircraft you liked best.'], facts: [], text: true, last: true };
  return [intro, ...cards, outro];
}
