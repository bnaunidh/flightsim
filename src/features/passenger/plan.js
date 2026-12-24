/**
 * FLY AS PASSENGER — the numbers (features/passenger). Pure: no game, no
 * three.js, no DOM, so tests/features/passenger.mjs drives every one of these
 * with plain node.
 *
 *   PLACES       where a flight can go: the other island maps (each map has
 *                one airport, so an island flight is a hop to another map's
 *                field) or the World Map's own fields. { id, name, code,
 *                kind: 'map' | 'field', len, x, z }.
 *   THE PASS     makePass(): the airline (the game's parody airlines only),
 *                the flight number, from → to, the gate, the seat (window or
 *                aisle, in the cabin's own letters), the boarding and
 *                departure times and a QR-ish code drawn from the pass itself.
 *   THE PHASES   paxPhase(): what the captain (features/copilot/captain.js)
 *                is doing, as a passenger would say it, in one order:
 *                boarding, pushback, taxi, take-off, climb, cruise, descent,
 *                approach, landing, taxi-in, arrived. signsFor() and the
 *                cabin's announcements (PA) follow the phase.
 *   NEXT FLIGHTS nextOptions(): at the gate, a RETURN, the NEXT flight
 *                onward and a CONNECTING trip of two legs through a hub.
 */

/** The phases, in the order a flight goes through them. */
export const PHASES = Object.freeze(['boarding', 'pushback', 'taxi', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'taxi-in', 'arrived']);

/** Words dropped when an airport's three letters are made from its name. */
const PLAIN = /^(the|island|isle|air|base|station|international|regional|field|strip|airport)$/i;

/** A three-letter code from a field's name: Kestrel Island KES, Harrier Flats HFL, Gateway International GAT. */
export function airportCode(name) {
  const words = String(name || '').replace(/[^A-Za-z\s]/g, '').split(/\s+/).filter(Boolean);
  const keep = words.filter((w) => !PLAIN.test(w));
  const w = keep.length ? keep : words;
  if (!w.length) return 'XXX';
  if (w.length === 1) return (w[0] + 'XX').slice(0, 3).toUpperCase();
  return (w[0][0] + (w[1] + 'X').slice(0, 2)).toUpperCase();
}

/** A small seeded random (mulberry32): the same pass from the same seed. */
export function rng(seed) {
  let a = (Math.floor(Math.abs(seed)) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A string's own number (FNV-1a), for seeding from a pass. */
export function hashOf(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The seat letters across a cabin, left to right: A B C D E F (no I, as on a real aeroplane). */
export function seatLetters(abreast) {
  const all = 'ABCDEFGHJKLM';
  return all.slice(0, Math.max(1, Math.min(all.length, abreast))).split('');
}

/**
 * Which column is a window seat and which an aisle seat, from the seat blocks
 * (passengers/cabin.js seatColumns: one aisle 3-3, two aisles 3-4-3).
 * Returns { window: [cols], aisle: [cols] }.
 */
export function seatKinds(abreast, aisles) {
  const n = Math.max(1, abreast);
  let blocks;
  if (aisles === 1) blocks = [Math.ceil(n / 2), Math.floor(n / 2)];
  else {
    const mid = Math.max(2, n - 2 * Math.ceil((n - 2) / 3));
    const side = (n - mid) / 2;
    blocks = [Math.floor(side), mid, Math.ceil(side)];
  }
  const win = [0, n - 1];
  const aisle = [];
  let c = 0;
  blocks.forEach((b, bi) => {
    if (bi > 0) aisle.push(c);
    c += b;
    if (bi < blocks.length - 1) aisle.push(c - 1);
  });
  return { window: win, aisle: aisle.filter((x) => !win.includes(x)) };
}

/** "14:05" for minutes after midnight. */
export function clock(min) {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * Where a flight from `from` may go, for an aeroplane that needs `need`
 * metres of runway: every other place long enough. Nearest first when the
 * places have positions (the World Map), else in their own order.
 */
export function destinations(from, places, need = 0) {
  const ok = places.filter((p) => p && p.id !== (from && from.id) && (p.len || 0) >= need);
  if (from && Number.isFinite(from.x) && ok.every((p) => Number.isFinite(p.x))) {
    ok.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
  }
  return ok;
}

/** A World Map leg the captain can fly in one go: not next door, not across the whole sea (a passenger's: long enough for a cruise). */
export function legOk(a, b, { min = 12000, max = 95000 } = {}) {
  if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(b.x)) return true;
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  return d >= min && d <= max;
}

/**
 * Pick a destination: the one asked for (by id or name) when it is allowed,
 * else one of the allowed ones from the seed. null when there is nowhere.
 */
export function pickDestination(from, places, { need = 0, want = null, seed = 1, min = 12000 } = {}) {
  const list = destinations(from, places, need).filter((p) => legOk(from, p, { min }));
  const all = list.length ? list : destinations(from, places, need);
  if (!all.length) return null;
  if (want) {
    const w = String(want).toLowerCase();
    const hit = all.find((p) => p.id.toLowerCase() === w || String(p.name).toLowerCase() === w);
    if (hit) return hit;
  }
  const r = rng(seed);
  // The near ones more often on the World Map (a short hop is a flight you finish).
  const k = Math.floor(Math.pow(r(), 1.6) * Math.min(all.length, 5));
  return all[k];
}

/** The QR-ish code: a `n`×`n` grid of 0/1 with three finder squares, from the pass's own text. */
export function codeGrid(text, n = 21) {
  const r = rng(hashOf(text));
  const g = [];
  for (let y = 0; y < n; y++) {
    const row = [];
    for (let x = 0; x < n; x++) {
      const fx = x < 7 ? x : x > n - 8 ? x - (n - 7) : -1;
      const fy = y < 7 ? y : y > n - 8 ? y - (n - 7) : -1;
      const finder = fx >= 0 && fy >= 0 && !(x > n - 8 && y > n - 8);
      if (finder) row.push(fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx > 1 && fx < 5 && fy > 1 && fy < 5) ? 1 : 0);
      else if ((x === 7 || y === 7 || x === n - 8 || y === n - 8) && (x < 8 || y < 8)) row.push(0);
      else row.push(r() < 0.47 ? 1 : 0);
    }
    g.push(row);
  }
  return g;
}

/**
 * A boarding pass.
 *   o.airline   { id, name, brand } (a parody airline)
 *   o.from/to   places
 *   o.type      { id, name }
 *   o.cabin     { rows, abreast, aisles }
 *   o.gate      a gate number (or '' at a field with none)
 *   o.nowMin    minutes after midnight now
 *   o.seat      'window' | 'aisle' (else from the seed)
 *   o.flight    a flight's own name ("Kanal 412") from a departures board, kept
 *   o.seed      for everything else
 */
export function makePass(o) {
  const r = rng(o.seed || 1);
  const cab = o.cabin || { rows: 30, abreast: 6, aisles: 1 };
  const letters = seatLetters(cab.abreast);
  const kinds = seatKinds(cab.abreast, cab.aisles);
  const want = o.seat === 'window' || o.seat === 'aisle' ? o.seat : r() < 0.6 ? 'window' : 'aisle';
  const cols = want === 'window' ? kinds.window : kinds.aisle.length ? kinds.aisle : kinds.window;
  const col = cols[Math.floor(r() * cols.length)];
  // A row a little behind the middle: over or just behind the wing, the view out of the window.
  const rows = Math.max(1, cab.rows);
  const row = Math.max(0, Math.min(rows - 1, Math.round(rows * (0.45 + r() * 0.25))));
  const brand = (o.airline && (o.airline.brand || o.airline.name)) || 'OverSea';
  const asked = o.flight ? /(\d{2,4})\s*$/.exec(String(o.flight)) : null;
  const number = asked ? Number(asked[1]) : 100 + Math.floor(r() * 880);
  const short = brand.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'OS';
  const now = Number.isFinite(o.nowMin) ? o.nowMin : 12 * 60;
  const departs = now + 20;
  const pass = {
    airline: { id: (o.airline && o.airline.id) || 'oversea', name: (o.airline && o.airline.name) || 'OverSea Airways', brand },
    flight: `${brand} ${number}`,
    code: `${short} ${number}`,
    from: { id: o.from.id, name: o.from.name, code: o.from.code || airportCode(o.from.name), kind: o.from.kind || 'map' },
    to: { id: o.to.id, name: o.to.name, code: o.to.code || airportCode(o.to.name), kind: o.to.kind || 'map' },
    type: { id: (o.type && o.type.id) || 'a320', name: (o.type && o.type.name) || 'Airbus A320' },
    gate: o.gate == null || o.gate === '' ? '—' : String(o.gate),
    row,
    col,
    seat: `${row + 1}${letters[col] || 'A'}`,
    kind: kinds.window.includes(col) ? 'window' : 'aisle',
    boards: clock(departs - 20),
    departs: clock(departs),
    leg: o.leg || 1,
    legs: o.legs || 1,
    via: o.via || null,
    final: o.final || null,
  };
  pass.grid = codeGrid(`${pass.code}|${pass.from.code}|${pass.to.code}|${pass.seat}|${pass.departs}`);
  return pass;
}

/* ------------------------------------------------------------------ */
/* The phases                                                          */
/* ------------------------------------------------------------------ */

/**
 * The captain's phase (copilot/captain.js) as a passenger's phase. `ctx`:
 * { boarded, descending } — boarding is held at the gate until the cabin is
 * full, and a cruise flown after the hop (or past top of descent) is the
 * descent.
 */
export function paxPhase(cap, ctx = {}) {
  switch (cap) {
    case 'ready':
    case 'checklist':
      return ctx.boarded ? 'pushback' : 'boarding';
    case 'start':
    case 'started':
    case 'push':
      return 'pushback';
    case 'taxi-out':
    case 'hold-short':
    case 'lineup':
    case 'stabilise':
    case 'reject':
      return 'taxi';
    case 'takeoff':
      return 'takeoff';
    case 'climb':
      return 'climb';
    case 'cruise':
      return ctx.descending ? 'descent' : 'cruise';
    case 'reposition':
    case 'approach':
    case 'divert':
    case 'recover':
      return 'approach';
    case 'final':
    case 'go-around':
    case 'rollout':
      return 'landing';
    case 'taxi-in':
    case 'park':
      return 'taxi-in';
    case 'shutdown':
    case 'done':
      return 'arrived';
    default:
      return ctx.boarded ? 'taxi' : 'boarding';
  }
}

/** The two signs over the seats: the seat belt sign (off only in a settled cruise) and no smoking (always on). */
export function signsFor(phase) {
  return { belt: phase !== 'cruise' && phase !== 'arrived', smoke: true };
}

/** May the cruise be skipped now ("Skip to descent")? */
export const canSkip = (phase) => phase === 'cruise' || phase === 'climb';

/**
 * The cabin's announcements, as subtitles — never a voice. One for each phase
 * a passenger notices, with the pass's words in. Returns { who, text } or null.
 */
export function announcement(phase, pass, extra = {}) {
  const to = pass ? pass.to.name : 'our destination';
  const fl = pass ? pass.flight : '';
  const mins = extra.minutes || 0;
  switch (phase) {
    case 'boarding':
      return { who: 'Cabin crew', text: `Welcome aboard ${fl} to ${to}. Please find your seat — ${pass ? pass.seat : ''} — and stow your bags in the overhead bins.` };
    case 'pushback':
      return { who: 'Cabin crew', text: 'Boarding complete. Cabin crew, doors to automatic and cross-check. Please fasten your seat belt.' };
    case 'taxi':
      return { who: 'Flight deck', text: `Good day from the flight deck. We are taxiing to the runway now — flying time to ${to} about ${Math.max(2, mins || 12)} minutes.` };
    case 'takeoff':
      return { who: 'Flight deck', text: 'Cabin crew, please be seated for take-off.' };
    case 'climb':
      return null;
    case 'cruise':
      return { who: 'Cabin crew', text: 'We have reached our cruising altitude. The seat belt sign is off — please keep your belt fastened while seated.' };
    case 'descent':
      return { who: 'Flight deck', text: `We have started our descent into ${to}. Please return to your seat and fasten your seat belt.` };
    case 'approach':
      return { who: 'Cabin crew', text: 'Cabin crew, prepare the cabin for landing. Seat backs upright, tray tables stowed, window blinds open.' };
    case 'landing':
      return { who: 'Flight deck', text: 'Cabin crew, please take your seats for landing.' };
    case 'taxi-in':
      return { who: 'Cabin crew', text: `Welcome to ${to}. Please stay seated with your belt fastened until the aircraft has come to a complete stop.` };
    case 'arrived':
      return { who: 'Cabin crew', text: `We have arrived at ${to}. Thank you for flying ${pass ? pass.airline.name : 'with us'} — we hope to see you again soon.` };
    default:
      return null;
  }
}

/**
 * Check a run of phases against the one order: every phase seen once, in
 * order, with only the allowed loops (a go-around goes back to the approach).
 * Returns '' when it is good, else what is wrong.
 */
export function sequenceProblem(seen) {
  let at = -1;
  for (const p of seen) {
    const i = PHASES.indexOf(p);
    if (i < 0) return `unknown phase ${p}`;
    if (i < at && !(p === 'approach' && PHASES[at] === 'landing')) return `${p} after ${PHASES[at]}`;
    at = i;
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* At the gate: the next flights                                       */
/* ------------------------------------------------------------------ */

/**
 * The flights offered at the gate after `pass`: a RETURN to where it came
 * from, the NEXT flight onward (somewhere new), and a CONNECTING trip of two
 * legs through a third place. Each is { kind, legs: [{ from, to }], label }.
 * A connection still to fly (`pass.final`) comes first, as "Your connection".
 */
export function nextOptions(pass, places, { need = 0, seed = 1, min = 12000 } = {}) {
  const ok = (a, b) => legOk(a, b, { min });
  const here = places.find((p) => p.id === pass.to.id) || { ...pass.to };
  const back = places.find((p) => p.id === pass.from.id) || { ...pass.from };
  const out = [];
  if (pass.final && pass.final.id !== here.id) {
    const fin = places.find((p) => p.id === pass.final.id) || pass.final;
    out.push({ kind: 'connection', label: 'Your connection', legs: [{ from: here, to: fin }] });
  }
  if (back && back.id !== here.id && (back.len || need) >= need) out.push({ kind: 'return', label: 'Return flight', legs: [{ from: here, to: back }] });
  const others = destinations(here, places, need).filter((p) => p.id !== back.id && p.id !== (pass.final && pass.final.id));
  const r = rng(seed);
  const near = others.filter((p) => ok(here, p));
  const pool = near.length ? near : others;
  const next = pool.length ? pool[Math.floor(r() * Math.min(pool.length, 4))] : null;
  if (next) out.push({ kind: 'next', label: 'Next flight', legs: [{ from: here, to: next }] });
  // Connecting: through a hub (the longest runway that is not here), then on to somewhere else.
  const hubs = destinations(here, places, need).filter((p) => ok(here, p)).sort((a, b) => (b.len || 0) - (a.len || 0));
  const hub = hubs.find((p) => !next || p.id !== next.id) || hubs[0];
  if (hub) {
    const fins = destinations(hub, places, need).filter((p) => p.id !== here.id && p.id !== hub.id && ok(hub, p));
    const fin = fins.length ? fins[Math.floor(r() * Math.min(fins.length, 4))] : null;
    if (fin) out.push({ kind: 'connecting', label: 'Connecting flight', legs: [{ from: here, to: hub }, { from: hub, to: fin }] });
  }
  return out;
}

/** The trip history, newest first, at most `max` (the logbook is a later lane). */
export function addTrip(list, pass, max = 12) {
  const row = { flight: pass.flight, from: pass.from.code, to: pass.to.code, type: pass.type.id, seat: pass.seat };
  return [row, ...(Array.isArray(list) ? list : [])].slice(0, max);
}
