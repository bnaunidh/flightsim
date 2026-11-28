/**
 * Where everything on the airfield goes, worked out from the map.
 *
 * The airfield used to be written in Kestrel's coordinates: taxiway at
 * z = -95, apron at x -260..100, terminal at (-60, -212), hangars at z = -250.
 * Every map moves its runway, and thirty-two maps later that put the terminal
 * of Town's 450 m strip 2 km from the strip, in a hillside, and Lagoon's
 * taxiway out over the water. So nothing here is a coordinate any more — it
 * is a distance from whichever runway is loaded, and every building is
 * checked against the ground before it is allowed to stand there.
 *
 * FRAME. All 32 runways run along X (headingDeg 90). The layout is written in
 * two numbers measured from the runway centre:
 *
 *   u  metres along the runway, +X
 *   w  metres away from the runway centreline, on the airfield side
 *
 * and `side` says which side that is: -1 north (-Z, where Kestrel's apron has
 * always been) or +1 south. So world x = cx + u, z = cz + side * w.
 *
 * THREE SIZES, chosen by runway length:
 *   strip     < 600 m   a flying club: light stands, a clubhouse, a small tower
 *   regional  < 1500 m  Kestrel: jet bridges, a 40 m tower, maintenance hangars
 *   hub       otherwise the 3-4 km fields: a long terminal, heavy stands, big hangars
 * and when a size does not fit its field, the next one down is tried:
 * `compact` (a regional airport on 140 m of level ground — Sennen, Skerries,
 * Longbank, Firewatch) and `mini` (a strip on 90 m — The Stacks).
 *
 * KESTREL IS NOT MOVED. The taxi tutorial drives to (-430, -95), the tower view
 * stands at (40, -195), the physics' isPaved() knows the taxiway at z = -95 and
 * the apron at x -260..100, and the road on Kestrel crosses the apron at
 * (-80, -150). The regional template is those numbers, so on Kestrel (and the
 * five maps that share its runway) every one of them comes out where it was.
 *
 * THE RULES a building has to pass (groundOk, clearOf and keepOutHit below):
 *   - dry: every sample of its footprint is more than 1.5 m above the sea
 *   - level: within 2 m above and 0.8 m below field elevation, which a
 *     plinth and a wall cut into the rise can hide; made ground you can see
 *     — pavement, the car park, a hangar floor — within +4 / -35 cm
 *   - clear of both runways, every taxiway, the apron and every stand
 *   - clear of the map's own furniture: helipads, the air base's shelters and
 *     blast walls, the delivery strip's huts, authored roads, flats
 *   - clear of every other building by six metres
 * A building that fails is slid along the field until it passes, and dropped
 * — logged in `layout.dropped` — if nowhere does. Nothing is placed on trust.
 *
 * INTERNATIONAL (owner, 2026-11-27: "intl airports should have lots of
 * runways"). A hub that is named one — Gateway International, and the World
 * Map's Haven, Cutter Bay and Gateway Internationals — gets, where the ground
 * passes the same rules:
 *   - a PARALLEL RUNWAY on the far side of the main one (PARALLEL.sep metres
 *     off, the spacing of Los Angeles' south pair), so the main runway is
 *     09L/27R and the new one 09R/27L (the other way round on a field whose
 *     apron is to the south). The main runway does not move: same place,
 *     same length, same objects. Regionals, strips and the air bases are
 *     laid out exactly as before, and never get one.
 *   - taxiway B between the two, links B1.. from the main runway to it in
 *     line with the A connectors and C1.. from it on to the parallel, each
 *     with a holding position and the runway's red sign;
 *   - rapid exits E1.. off the main runway to taxiway A, at 30 degrees;
 *   - a cargo apron with its shed, and a general-aviation apron.
 * What does not fit is logged in `dropped`, never forced.
 *
 * NEW FIELDS (every layout has them; empty where there is nothing):
 *   runwayList   every runway: [{ id: 'main' | 'r2' | 'p1', idents: ['09L',
 *                '27R'], name: '09L/27R', cx, cz, length, halfWidth,
 *                headingDeg, extra }]. `idents[0]` is the end named by
 *                `headingDeg`. THE place a runway's name comes from: the
 *                paint, the signs, the radio and the charts all read it
 *                (runwayName() below for the main runway by direction).
 *   suffix       ['L', 'R'] the main runway's letters, 09 end then 27 end;
 *                ['', ''] at a field with no parallel.
 *   extraRunways the runways this layout added: [{ id, cx, cz, length,
 *                halfWidth, headingDeg: 90, elev, idents, name }]. Also in
 *                `runways` (as rectangles carrying `ident`) and, once
 *                airportLayout() has run, in terrain.js AIRPORT.runways,
 *                which the landing zones, the traffic's priority rules and
 *                the carrier's berth already read.
 *   taxiways     every parallel taxiway, A first: [{ id, rect, u0, u1, w,
 *                width }]. `taxiway` is still A.
 *   links        the short taxiways joining runways and taxiway B:
 *                [{ id: 'B2' | 'C1', u, rect, from, to, hold: { u, w },
 *                toward: 'main' | 'p1' }]. In `pavement` too (kind 'link',
 *                with `id`).
 *   rapidExits   [{ id: 'E1', dir: +1 (off a 09 landing) | -1, ua, ub, w0,
 *                w1, halfU, poly: [[x, z] x4], line: [[x, z], [x, z]] }]: a
 *                slanted strip from the runway edge (centre u = ua at w0) to
 *                taxiway A's edge (ub at w1), halfU wide each way along u.
 *                NOT in `pavement` (those are rectangles); pavedIn() knows.
 *   holds        the holding positions of everything above, in the shape
 *                airport-markings.js gives the connectors': [{ x, z, ax, az,
 *                nx, nz, half, runway: 'main' | 'p1' | 'r2', on: 'B2' }].
 *   aprons       the other aprons: [{ id: 'cargo' | 'ga', name, rect, u0,
 *                u1, w0, w1, stands: [{ id, size, x, z, noseX, noseZ,
 *                headingDeg, depth, pitch, maxSpan, box }], shed: { rect, H }
 *                | null }]. Their stands are not in `stands` or `slots`: the
 *                terminal's stands, bridges and traffic are untouched.
 *   omitted      the aprons above that found no room ('cargo apron', 'GA
 *                apron'). A parallel runway that does not fit is in `dropped`.
 *
 * PURE. No meshes, no THREE. The world builders, parkingSlots() and the node
 * test all read the same object, memoised per map, so what the traffic is told
 * is a stand is exactly what is drawn as one.
 */

import { AIRPORT, MAP, heightAt, flatAt, withoutWorldFlat, setPavedExtra, setOtherRunways } from './terrain.js';
import { AIRCRAFT } from '../aircraft/types.js';

/* ------------------------------------------------------------------ */
/* Sizes                                                               */
/* ------------------------------------------------------------------ */

/**
 * Stand sizes. `span` is the widest wing that fits with 3 m to spare each
 * side of the neighbours; `pitch` is the centre-to-centre spacing along the
 * terminal; `depth` is the longest aeroplane the box takes, nose to tail.
 *
 * Heavy is sized for the A380 (79.8 m span, 72.7 m long) and the 747 (64.4 m,
 * 70.7 m). Medium takes an A320 (35.8 m) or the Meridian (28.8 m drawn).
 *
 * These are the most a stand is given. Where the apron is shallower its
 * stands are cut to it (place(), below): 70 m heavy stands on the regional
 * template, 36 m medium ones on the compact. What goes on a stand is decided
 * by standFits() against that stand's own numbers, never by its class.
 */
export const STAND_SIZES = Object.freeze({
  light: Object.freeze({ span: 16, pitch: 22, depth: 18 }),
  medium: Object.freeze({ span: 38, pitch: 44, depth: 44 }),
  heavy: Object.freeze({ span: 80, pitch: 86, depth: 76 }),
});

/** Gap kept between any two buildings, and between a building and pavement. */
const GAP = 6;

/**
 * CODE F (wave 18, owner: "make sure taxi bigger btw so big planes arent
 * cooked"). The hubs are the fields that offer the big jets a gate, a stand
 * or the open apron (A380 79.8 m across, BelugaXL, 747, C-17, An-225, C-5),
 * so their taxiways are laid out to ICAO's Code F numbers:
 *   width        44 m of paving: the 25 m taxiway and its shoulders, the
 *                yellow centreline in the middle, the blue edge lights out at
 *                the new edge (airport.js lights every pavement's edge);
 *   objectClear  51 m from the taxiway's centreline to any building — the
 *                hangars and the fire station that stood 25 m in front of it
 *                (an A380's wing reaches 40 m, an An-225's 44);
 *   signClear    50 m from the centreline to a runway's red sign beside the
 *                taxiway or a connector, so no wing passes over one; the
 *                information signs (location, direction, the junction
 *                arrays) 66 m on the runway side (infoClear), out of a
 *                pushing-back jumbo's swing too; and none in the sweep of a big
 *                jet as it turns at a junction (turnR, the turn's radius;
 *                `sweep` how far its wingtip-to-wingtip, nose-to-tail outline
 *                reaches): an information sign there slides along the taxiway
 *                or goes, a red one steps out beside its hold;
 *   turn pads    at both ends of the runway, the runway widened by padHalf
 *                each side for its last padLen metres (and 15 m past the end),
 *                so a jumbo can turn round at the end without a wheel on the grass;
 *   the parallel taxiway runs on 40 m past the end connectors, so the turn into
 *                them stays on the paving.
 * Smaller fields keep their own numbers (Kestrel's are fixed, see the header)
 * and are never offered a big jet's gate or taxi start (world/spawns.js).
 */
export const CODE_F = Object.freeze({ width: 44, objectClear: 51, signClear: 50, infoClear: 66, sweep: 60, turnR: 26, padHalf: 22, padLen: 140 });

/**
 * The parallel runway of an international field, and what goes with it.
 *   sep      centreline to centreline. 240 m is a close pair (Los Angeles'
 *            25L/25R, with its centre taxiway): all Gateway's level ground
 *            takes, and the World Map's sites are levelled to it
 *            (tools/worldmap/preview-layout.mjs, parallelSite()).
 *   share    its length, as a share of the main runway's (to the 100 m)
 *   twy      taxiway B's centreline, from the main runway's
 *   exitDeg  a rapid exit's angle to the runway; exitWidth its paving;
 *   exitIn   how far along the runway from a connector a rapid exit starts
 *   exitRoll the least landing roll before one is any use
 */
export const PARALLEL = Object.freeze({ sep: 240, share: 0.84, minLen: 1500, shoulder: 14, twy: 120, exitDeg: 30, exitWidth: 30, exitIn: 190, exitRoll: 1000 });

/** Is this hub an international airport? One that is named one (a World Map field by its own name). */
export function isInternational(map = MAP, length = AIRPORT.runway.length) {
  const d = map && map._departure;
  return classFor(length) === 'hub' && /International/.test(String((d ? d.name : map && map.name) || ''));
}

/** How far past the main runway's centreline, on the side away from the apron, an international field needs level ground. */
export function parallelSite(halfWidth) {
  return PARALLEL.sep + halfWidth + PARALLEL.shoulder + 26;
}

/** "09" for 90 degrees, "36" for 0 or 360: the number painted on the runway. */
export function designatorFor(headingDeg) {
  const n = Math.round((((headingDeg % 360) + 360) % 360) / 10);
  return String(n === 0 ? 36 : n).padStart(2, '0');
}

/** Is (x, z) on this rapid exit (a slanted strip, see the header), `m` metres of margin round it? */
export function onRapidExit(e, F, x, z, m = 0) {
  const w = (z - F.cz) * F.side;
  if (w < e.w0 - m || w > e.w1 + m) return false;
  const uc = e.ua + ((e.ub - e.ua) * (w - e.w0)) / (e.w1 - e.w0);
  return Math.abs(x - F.cx - uc) <= e.halfU + m;
}

/*
 * How far the ground may stray from field elevation under made ground.
 * Pavement is drawn 5 cm above the field, so ground more than 4 cm higher
 * pokes up through it; ground lower than 35 cm leaves a visible lip at the
 * edge. The first hangar on Kestrel was sited with the building tolerance
 * (2 m up) and the hillside grew up through the back of its floor.
 */
const PAVE_UP = 0.04;
const PAVE_DOWN = 0.35;

/* ------------------------------------------------------------------ */
/* Small geometry                                                      */
/* ------------------------------------------------------------------ */

/** Axis-aligned world rectangle. */
function rect(x0, x1, z0, z1) {
  return { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
}

function overlaps(a, b, margin = 0) {
  return a.x0 < b.x1 + margin && a.x1 > b.x0 - margin && a.z0 < b.z1 + margin && a.z1 > b.z0 - margin;
}

function inside(r, x, z, margin = 0) {
  return x >= r.x0 - margin && x <= r.x1 + margin && z >= r.z0 - margin && z <= r.z1 + margin;
}

/** Distance from a point to a segment, in the ground plane. */
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px;
  const qz = az + dz * t - pz;
  return Math.sqrt(qx * qx + qz * qz);
}

/* ------------------------------------------------------------------ */
/* The frame                                                           */
/* ------------------------------------------------------------------ */

class Frame {
  constructor(cx, cz, side) {
    this.cx = cx;
    this.cz = cz;
    this.side = side;
  }
  x(u) {
    return this.cx + u;
  }
  z(w) {
    return this.cz + this.side * w;
  }
  /** A rectangle given in (u, w) ranges. */
  rect(u0, u1, w0, w1) {
    return rect(this.cx + u0, this.cx + u1, this.cz + this.side * w0, this.cz + this.side * w1);
  }
  /** Heading of something whose nose points away from the runway (+w). */
  get awayDeg() {
    return this.side < 0 ? 0 : 180;
  }
  /** Heading of something facing the runway (-w). */
  get towardDeg() {
    return this.side < 0 ? 180 : 0;
  }
}

/* ------------------------------------------------------------------ */
/* What the map already has standing on the field                      */
/* ------------------------------------------------------------------ */

/**
 * Circles and rectangles this airfield must keep off, taken from the map's own
 * data. Each is { kind: 'circle', x, z, r } or { kind: 'rect', ...rect }.
 */
function keepOuts(map) {
  const out = [];
  const sc = (map && map.scenery) || {};
  // Helipads. The Kestrel clones all carry one at (-520, -150), just west of
  // the apron, and a hangar on it would be a pad nobody can land on.
  for (const p of (map && (map.pads || sc.pads)) || []) {
    if (Number.isFinite(p.x) && Number.isFinite(p.z)) out.push({ kind: 'circle', x: p.x, z: p.z, r: (p.r || 11) + 16 });
  }
  /*
   * The delivery strip and its village. scenery.js plants nine huts on a ring
   * 70-114 m round it, and on Sennen, Skerries and Longbank the strip IS the
   * runway centre — so a terminal there would have been built through them.
   */
  if (Array.isArray(sc.deliveryPad)) {
    out.push({ kind: 'circle', x: sc.deliveryPad[0], z: sc.deliveryPad[1], r: 128 });
  }
  /*
   * The air base's own furniture, by the formulas scenery.js places it with
   * (addAirBase). Shelters, revetments, blast walls, the radar and the fuel
   * tanks are all registered as obstacles after this airfield is built, so
   * nothing would have stopped a hangar going up inside a blast wall.
   */
  const base = sc.base;
  if (base) {
    const cx = base.cx || 0;
    const cz = base.cz || 0;
    const spread = base.spread ?? 620;
    const n = base.shelters ?? 8;
    for (let i = 0; i < n; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const along = (Math.floor(i / 2) - (n / 4 - 0.5)) * 150;
      const x = cx + along;
      const z = cz + s * spread;
      out.push({ kind: 'rect', ...rect(x - 15, x + 15, z - 13, z + 13), pad: 30 });
    }
    const revs = base.revetments ?? 6;
    for (let i = 0; i < revs; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const along = (Math.floor(i / 2) - (revs / 4 - 0.5)) * 170 + 80;
      const x = cx + along;
      const z = cz + s * (spread + 210);
      out.push({ kind: 'rect', ...rect(x - 22, x + 22, z - 20, z + 20) });
    }
    const walls = base.walls ?? 14;
    for (let i = 0; i < walls; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const along = (Math.floor(i / 2) - (walls / 4 - 0.5)) * 96;
      const x = cx + along;
      const z = cz + s * spread * 0.62;
      out.push({ kind: 'rect', ...rect(x - 30, x + 30, z - 1.1, z + 1.1) });
    }
    const off = base.radarOffset ?? 900;
    out.push({ kind: 'circle', x: cx - off, z: cz + spread * 1.5, r: 12 });
    const fx = cx + off * 1.15;
    const fz = cz - spread * 1.35;
    out.push({ kind: 'rect', ...rect(fx - 88, fx + 88, fz - 36, fz + 36) });
  }
  return out;
}

/**
 * Authored road centrelines, as segments. Only AUTHORED: a generated network
 * is routed round this airfield's buildings after they exist, so reading it
 * back here would make the layout depend on whether the roads had been laid
 * yet — and the second world build would come out different from the first.
 */
function authoredRoads(map) {
  const w = map && map.waters;
  if (!w || w._generated || !Array.isArray(w.roads)) return [];
  const segs = [];
  for (const r of w.roads) {
    const hw = (r.halfWidth || (r.width ? r.width / 2 : 7)) + 2;
    const p = r.path || [];
    for (let i = 1; i < p.length; i++) segs.push({ ax: p[i - 1][0], az: p[i - 1][1], bx: p[i][0], bz: p[i][1], hw });
  }
  return segs;
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function classFor(L) {
  return L < 600 ? 'strip' : L < 1500 ? 'regional' : 'hub';
}

/**
 * The numbers each size starts from, before anything is checked.
 *
 * Regional is Kestrel exactly — see the header. The others are the same shape
 * scaled: a strip's taxiway sits 45 m out because its pad is only 130 m deep,
 * a hub's at 170 m because a jumbo's tail must clear the runway strip.
 */
function template(shape, L, hw) {
  if (shape === 'strip') {
    // Clear of the PAPI, which stands 15-33 m off the runway edge at the
    // touchdown point (see buildLighting); at hw + 33 its outer box sat on
    // the taxiway's inner edge.
    const wTx = hw + 40;
    return {
      shape,
      twy: { w: wTx, width: 12, half: L / 2 - 35 },
      connectors: [-(L / 2 - 45), 0, L / 2 - 45],
      apron: { u0: -Math.round(L * 0.34), u1: Math.round(L * 0.1), w0: wTx + 6, depth: 44 },
      terminal: { depth: 14, H: 8, name: 'clubhouse', minLen: 30, maxLen: 48 },
      tower: { size: 9, H: 17, kind: 'small', du: -20, dw: 14 },
      standPlan: ['light', 'light', 'light', 'light', 'light', 'light', 'medium'],
      bridges: false,
      // Both hangars east of the apron: west of it is the clubhouse's end,
      // and the taxiway there stops short of where a hangar's lead-in would
      // have to join it — measured, the west hangar was dropped on all twelve
      // 450 m strips.
      hangars: [
        { width: 34, depth: 28, H: 11, at: ['east', 20], front: ['apron', 8] },
        { width: 34, depth: 28, H: 11, at: ['east', 62], front: ['apron', 8] },
      ],
      fire: { width: 18, depth: 14, H: 7, bays: 1, at: ['east', 108], front: ['twy', 12] },
      carPark: { width: 36, depth: 22, at: ['west', -24], front: ['apron', 0] },
      fuel: { width: 22, depth: 16, tanks: 2, r: 2.6, H: 6, at: ['west', -72], front: ['apron', 6] },
      edgeStep: 24,
      holdDist: 20,
      floodH: 12,
      floodGap: 60,
    };
  }
  if (shape === 'compact') {
    const wTx = hw + 45;
    return {
      shape,
      twy: { w: wTx, width: 18, half: L / 2 - 80 },
      connectors: [-(L / 2 - 90), 0, L / 2 - 90],
      apron: { u0: -Math.round(L * 0.3), u1: Math.round(L * 0.08), w0: wTx + 9, depth: 50 },
      terminal: { depth: 18, H: 14, name: 'terminal', minLen: 90, maxLen: 220 },
      tower: { size: 12, H: 34, kind: 'tall', du: -40, dw: 12 },
      standPlan: ['medium', 'medium', 'medium', 'medium', 'medium'],
      bridges: true,
      hangars: [
        { width: 48, depth: 36, H: 14, at: ['west', -30], front: ['apron', 4] },
        { width: 34, depth: 28, H: 11, at: ['east', 220], front: ['apron', 4] },
      ],
      fire: { width: 30, depth: 18, H: 8, bays: 2, at: ['east', 150], front: ['twy', 14] },
      carPark: { width: 60, depth: 36, at: ['east', 300], front: ['apron', 0] },
      fuel: { width: 40, depth: 30, tanks: 3, r: 4.5, H: 9, at: ['east', 380], front: ['apron', 6] },
      edgeStep: 30,
      holdDist: 24,
      floodH: 20,
      floodGap: 70,
    };
  }
  if (shape === 'regional') {
    const k = Math.min(1, L / 1100);
    return {
      shape,
      twy: { w: 95, width: 24, half: L / 2 - 110 },
      connectors: [-(L / 2 - 120), 0, L / 2 - 120],
      apron: { u0: Math.round(-260 * k), u1: Math.round(100 * k), w0: 106, depth: 84 },
      terminal: { depth: 38, H: 24, name: 'terminal', minLen: 120, maxLen: 300 },
      // Kestrel's tower, (40, -206): 60 m in from the apron's east end, 16 m behind it.
      /*
       * 40 m to the gallery, 51 m to the top of the cab. It was 64 (75 m all
       * told): taller than the towers at most of the world's big airports,
       * on a field with an 1,100 m runway, and with the houses fixed (see
       * TOWN_SIZES in scenery.js) it stood seven times the town's roofs. A
       * regional field's tower is 25 to 50 m. Only the height: where it
       * stands, its footprint and everything laid out round it are as they
       * were, and the cab, the gallery and the solid box are drawn from H.
       */
      tower: { size: 16, H: 40, kind: 'tall', du: -60, dw: 16 },
      standPlan: ['heavy', 'medium', 'medium', 'medium', 'medium', 'medium', 'medium'],
      bridges: true,
      hangars: [
        { width: 64, depth: 56, H: 22, at: ['west', -58], front: ['abs', 170] },
        { width: 48, depth: 40, H: 16, at: ['east', 290], front: ['abs', 170] },
      ],
      fire: { width: 40, depth: 22, H: 9, bays: 3, at: ['east', 220], front: ['abs', 150] },
      carPark: { width: 96, depth: 56, at: ['east', 368], front: ['abs', 140] },
      fuel: { width: 60, depth: 44, tanks: 3, r: 7, H: 12, at: ['east', 470], front: ['abs', 176] },
      edgeStep: 30,
      holdDist: 27,
      floodH: 24,
      floodGap: 80,
    };
  }
  return {
    shape: 'hub',
    // Code F: 44 m of paving (CODE_F above); the apron starts at its edge, 7 m further out than it did;
    // the taxiway runs on 40 m past the end connectors (it stopped 10 m past their middle).
    twy: { w: 170, width: CODE_F.width, half: L / 2 - 120 },
    connectors: [-(L / 2 - 160), -L / 4, 0, L / 4, L / 2 - 160],
    apron: { u0: -700, u1: 500, w0: 170 + CODE_F.width / 2, depth: 121 },
    terminal: { depth: 56, H: 26, name: 'terminal', minLen: 400, maxLen: 1060 },
    // 62 m to the gallery, 76 m to the cab roof: a big airport's tower (most
    // are 50 to 90 m). It was 84 (98 m), with the regional one, above.
    tower: { size: 20, H: 62, kind: 'tall', du: -75, dw: 46 },
    standPlan: ['heavy', 'medium', 'medium', 'heavy', 'medium', 'medium', 'heavy', 'medium', 'medium', 'medium', 'heavy', 'medium', 'medium', 'medium', 'medium'],
    bridges: true,
    hangars: [
      { width: 110, depth: 90, H: 32, at: ['west', -81], front: ['apron', 10] },
      { width: 110, depth: 90, H: 32, at: ['west', -201], front: ['apron', 10] },
      { width: 70, depth: 60, H: 22, at: ['east', 295], front: ['apron', 10] },
    ],
    fire: { width: 60, depth: 26, H: 11, bays: 4, at: ['east', 120], front: ['twy', 12] },
    carPark: { width: 160, depth: 90, at: ['east', 410], front: ['apron', 20] },
    fuel: { width: 110, depth: 70, tanks: 4, r: 11, H: 16, at: ['east', 540], front: ['apron', 40] },
    edgeStep: 45,
    holdDist: 60,
    floodH: 30,
    floodGap: 110,
  };
}

/**
 * The smallest: a strip whose level ground is not deep enough for even the
 * strip's apron. The Stacks has 90 m of pad either side of its runway and
 * sea-stack rock straight after it; a 30 m apron fits, a 44 m one does not.
 */
function miniTemplate(L, hw) {
  const t = template('strip', L, hw);
  t.shape = 'strip';
  t.apron = { ...t.apron, depth: 30 };
  t.standPlan = ['light', 'light', 'light', 'light', 'light'];
  return t;
}

/** Which templates to try, biggest first, for a runway of this class. */
function ladder(cls) {
  if (cls === 'hub') return ['hub', 'regional', 'compact'];
  if (cls === 'regional') return ['regional', 'compact', 'strip', 'mini'];
  return ['strip', 'mini'];
}

/* ------------------------------------------------------------------ */
/* What sits on the stands before any traffic arrives                   */
/* ------------------------------------------------------------------ */

const hasType = (id) => AIRCRAFT.some((a) => a.id === id);

/**
 * Does this map's airfield get a car park? The per-site flag in world data
 * (maps.js `parking`). A map that does not say is not given one: car parks
 * are for commercial airports, and those are listed.
 */
export function hasParking(map) {
  return !!(map && map.parking === true);
}

/**
 * Drawn wingspan and length of a roster type.
 *
 * From the type's `plan` where it has one — the drawn aeroplane from above,
 * in metres: { nose, tail, span } (see ../aircraft/extra/index.js). Otherwise
 * worked out from the physics shape, which is only right for aeroplanes drawn
 * the way the original eight are: nose 2.6 x bodyLength ahead of the centre
 * of gravity. The airliners and the jets pin bodyLength to the tail-strike
 * point instead and say so, and from the shape alone an A320 came out 29 m
 * long (drawn: 37.6), a 747 49 m (70.7) and an F-22 13 m (18.8) — and the
 * A320 was parked on a 36 m stand, its tail over the taxiway.
 */
export function typeSize(id) {
  const t = AIRCRAFT.find((a) => a.id === id);
  if (!t || !t.shape) return null;
  const p = t.plan;
  if (p) return { span: p.span, length: p.tail - p.nose };
  const s = t.shape;
  const sc = s.scale || 1;
  const span = 2 * ((s.wingRootX || 0) + (s.halfSpan || 5)) * sc;
  const length = (2.6 + 3.95) * (s.bodyLength || 1) * sc * 1.12;
  return { span, length };
}

/**
 * The longest aeroplane a stand takes: its depth less a metre each end. The
 * same number parkingSlots() tells the traffic, and the one the airport's own
 * aeroplanes are held to — nose-in, with the nose NOSE_STOP (1.5 m) short of
 * the line, that leaves half a metre of box behind the tail.
 */
export function standMaxLength(st) {
  return st.depth - 2;
}

/** Does an aeroplane this wide and this long fit on this stand? */
export function standFits(st, span, length) {
  return span <= st.maxSpan && length <= standMaxLength(st);
}

/**
 * Which stands get an aeroplane of their own, and which.
 *
 * The rule is "busy but never full". Every map keeps free stands of every
 * size for the traffic to use, and on the regional template the two stands
 * either side of the taxi tutorial's start point (-80, -150) stay empty, so
 * the first thing a new pilot does is not taxi out between two wingtips.
 *
 * An aeroplane only goes where it fits, drawn size against the stand's own
 * numbers (standFits). A stand is cut shorter than its class where the apron
 * is shallow — a medium stand on a compact field is 36 m, not 44; the
 * regional heavy stand is 70, not 76 — so a class is a hint, not a promise:
 * the 747 (70.7 m) fits no regional heavy stand and the A320 (37.6 m) no
 * compact medium one. A heavy stand nothing heavy fits takes a medium
 * aeroplane instead, as a real one would.
 */
function dressStands(stands, shape, military) {
  const heavyPick = ['b747', 'a380'].filter(hasType);
  const medPick = ['a320', 'meridian'].filter(hasType);
  const lightPick = ['courier', 'skylark'].filter(hasType);
  const fits = (id, st) => {
    const sz = typeSize(id);
    return !!sz && standFits(st, sz.span, sz.length);
  };
  const pick = (list, st, i) => {
    for (let k = 0; k < list.length; k++) {
      const id = list[(i + k) % list.length];
      if (fits(id, st)) return id;
    }
    return null;
  };
  let n = 0;
  /*
   * The air base: fighters on one stand in four. It had twenty-seven empty
   * stands and nothing on them, which is a car park, not an air base. The
   * fighters team's jets when they exist; the Vanguard until then. Three in
   * four stay free for the traffic.
   */
  if (military) {
    const jets = ['f22', 'fa18', 'f35b', 'vanguard'].filter(hasType);
    stands.forEach((st, i) => {
      if (i % 4 !== 1) return;
      const id = pick(jets, st, n);
      if (!id) return;
      st.occupant = id;
      st.livery = n;
      n++;
    });
    return;
  }
  stands.forEach((st, i) => {
    let want = false;
    if (shape === 'regional') {
      // Kestrel: heavy, then S2 and S5 at the terminal, one light remote stand.
      want = st.size === 'heavy' || (st.bridge && (st.number === 2 || st.number === 5)) || (!st.bridge && i === stands.length - 1);
    } else if (shape === 'hub') {
      want = st.bridge ? [0, 2, 3, 6, 8, 11, 13].includes(i) : i === stands.length - 2;
    } else if (shape === 'compact') {
      want = st.bridge ? st.number === 2 || st.number === 4 : i === stands.length - 1;
    } else {
      want = i === 0 || i === 3;
    }
    if (!want) return;
    const list = st.size === 'heavy' ? heavyPick : st.size === 'medium' ? medPick : lightPick;
    const id = pick(list, st, n) || (st.size === 'heavy' ? pick(medPick, st, n) : null);
    if (!id) return;
    st.occupant = id;
    st.livery = n;
    n++;
  });
}

/* ------------------------------------------------------------------ */
/* The builder                                                         */
/* ------------------------------------------------------------------ */

let memo = null;
let memoKey = '';

function keyOf() {
  const a = AIRPORT;
  const r = a.runway;
  const r2 = a.runway2;
  return [
    MAP && MAP.id, a.elev, r.cx, r.cz, r.length, r.halfWidth,
    r2 ? `${r2.cx},${r2.cz},${r2.length},${r2.halfWidth},${r2.headingDeg}` : '-',
    AIRCRAFT.length,
  ].join('|');
}

/*
 * The same question without building a string. airportLayout() is asked from
 * the frame loop — standAt() every frame the aeroplane sits still anywhere,
 * onAirportPavement() per wheel if the physics is handed it — and keyOf()
 * made a twelve-part string each time to find out nothing had changed. These
 * are the numbers the key is made of, compared one by one.
 */
const seen = { map: null, airport: null, elev: NaN, cx: NaN, cz: NaN, len: NaN, hw: NaN, r2: null, r2cx: NaN, r2cz: NaN, n: -1 };
function unchanged() {
  const a = AIRPORT;
  const r = a.runway;
  const r2 = a.runway2 || null;
  return (
    seen.map === MAP && seen.airport === a && seen.elev === a.elev && seen.cx === r.cx && seen.cz === r.cz &&
    seen.len === r.length && seen.hw === r.halfWidth && seen.r2 === r2 &&
    (!r2 || (seen.r2cx === r2.cx && seen.r2cz === r2.cz)) && seen.n === AIRCRAFT.length
  );
}
function remember() {
  const a = AIRPORT;
  const r = a.runway;
  const r2 = a.runway2 || null;
  seen.map = MAP;
  seen.airport = a;
  seen.elev = a.elev;
  seen.cx = r.cx;
  seen.cz = r.cz;
  seen.len = r.length;
  seen.hw = r.halfWidth;
  seen.r2 = r2;
  seen.r2cx = r2 ? r2.cx : NaN;
  seen.r2cz = r2 ? r2.cz : NaN;
  seen.n = AIRCRAFT.length;
}

/** The car park's near edge, metres out from the terminal's landside wall. */
export const CARPARK_W = 27;

/** The kerb's edge, metres out from the landside wall, and the forecourt road's half-width. */
export const KERB_W = 8.6;
export const ROAD_HALF = 5;

/**
 * The forecourt road: a one-way loop along the kerb and back round behind the
 * car park, so the kerb and the car park are joined to each other, and to the
 * network where there is one. Pure numbers, in the terminal's frame (w from its
 * landside wall). Null where there is no terminal proper.
 *   { mid, L, nearW, farW, hw, inRing }  centre lines at nearW and farW, mid +- L
 */
export function landsideRing(lay) {
  const T = lay && lay.terminal;
  if (!T || !T.rect || lay.military || lay.shape === 'strip') return null;
  const mid = (T.u0 + T.u1) / 2;
  const W = T.u1 - T.u0;
  const c = lay.carPark;
  const inRing = !!(c && Math.abs(c.w0 - (T.back + CARPARK_W)) < 0.01);
  const nearW = KERB_W + ROAD_HALF;
  const farW = inRing ? CARPARK_W + c.depth + 9 + ROAD_HALF : nearW + 32;
  const L = Math.max(W * 0.35 + 18, inRing ? c.width / 2 + 16 : 0);
  return { mid, L, nearW, farW, hw: ROAD_HALF, inRing };
}

/**
 * The level ground that loop needs, for terrain.js setWorldFlat: at the field's
 * own height, skirted down or up to the land round it. Null on the World Map,
 * whose tiles come from a worker with its own flats (a field's level site is
 * in the map's data), and where there is no loop.
 */
export function landsideLevel(lay) {
  const R = landsideRing(lay);
  if (!R || (MAP && (MAP.worldPreview || MAP.streamTerrain))) return null;
  const F = lay.frame;
  const T = lay.terminal;
  const a = F.z(T.back - 2);
  const b = F.z(T.back + R.farW + 14);
  return { id: 'landside', name: 'Terminal forecourt', kind: 'landside', x0: F.x(R.mid - R.L - 14), x1: F.x(R.mid + R.L + 14), z0: Math.min(a, b), z1: Math.max(a, b), blend: 60, surface: 'grass', clear: true, elev: AIRPORT.elev };
}

/**
 * A terminal's massing along its length (owner, 2026-11-27: the hub's terminal
 * was "a km-long plain glass box"). A terminal under LONG metres is one
 * building. A longer one is a HEAD HOUSE in the middle at full height — the
 * departures hall, the part that can be walked into (features/terminal/plan.js
 * fits out HEAD_HALF - 6 m either side of the middle) — and a lower concourse
 * wing either side, the gates along it, as at any linear terminal (Kansai,
 * Munich 2). Pure: the home field (world/apron.js) and the World Map's other
 * fields (worldmap/field-look.js) both draw from it.
 *   [{ u0, u1, H, head }]  in order along u; `H` the eaves height.
 */
export const TERMINAL_LONG = 520;
export const HEAD_HALF = 198;
export function terminalParts(u0, u1, H) {
  if (u1 - u0 < TERMINAL_LONG) return [{ u0, u1, H, head: true }];
  const mid = (u0 + u1) / 2;
  const wing = Math.round(H * 0.58);
  return [
    { u0, u1: mid - HEAD_HALF, H: wing, head: false },
    { u0: mid - HEAD_HALF, u1: mid + HEAD_HALF, H, head: true },
    { u0: mid + HEAD_HALF, u1, H: wing, head: false },
  ];
}

/**
 * How often airportLayout() fell through to the slow path. For the node
 * check, which used to time 100,000 calls against 40 ms of wall clock and so
 * failed whenever the machine was busy (148 ms at load average 300, 3 ms idle).
 * Counting is the thing that matters: a call that neither keys nor builds
 * allocates nothing.
 */
export const layoutMemoStats = { keyed: 0, built: 0 };

/**
 * The layout for the map that is loaded. Memoised: the same object comes back
 * until the map (or the roster) changes.
 */
export function airportLayout() {
  if (memo && unchanged()) return memo;
  layoutMemoStats.keyed++;
  const k = keyOf();
  if (!memo || memoKey !== k) {
    layoutMemoStats.built++;
    memo = withoutWorldFlat(buildLayout);
    memoKey = k;
    /*
     * The runways this layout added, where the map's other readers look for
     * more runways than two (game/landing-zone.js, traffic/priority.js,
     * world/carrier-berth.js): AIRPORT.runways. Only on a field that has any,
     * so every other map's airport object is as its map wrote it.
     */
    if (memo.extraRunways.length) AIRPORT.runways = memo.extraRunways;
  }
  remember();
  return memo;
}

function buildLayout() {
  const A = AIRPORT;
  const R = A.runway;
  const elev = A.elev;
  const L = R.length;
  const hw = R.halfWidth;
  const cls = classFor(L);
  const military = !!(MAP && MAP.scenery && MAP.scenery.base);
  const dropped = [];

  const r2 = A.runway2 || null;
  const runways = [rect(R.cx - L / 2, R.cx + L / 2, R.cz - hw, R.cz + hw)];
  if (r2) {
    const alongX = Math.abs((((r2.headingDeg ?? 180) % 180) - 90)) < 45;
    runways.push(
      alongX
        ? rect(r2.cx - r2.length / 2, r2.cx + r2.length / 2, r2.cz - r2.halfWidth, r2.cz + r2.halfWidth)
        : rect(r2.cx - r2.halfWidth, r2.cx + r2.halfWidth, r2.cz - r2.length / 2, r2.cz + r2.length / 2)
    );
  }
  const avoid = keepOuts(MAP);
  const roads = authoredRoads(MAP);

  /* ---- ground tests ---- */
  /*
   * Up to two metres ABOVE field level is allowed for a building — its back
   * wall is cut into the rise, which is what a building on a slope looks
   * like. Less than a metre below, because the plinth under every building
   * goes down 1.5 m and anything deeper would show daylight under it.
   */
  const groundOk = (r, tolUp = 2.0, tolDown = 0.8, step = 0) => {
    const sx = step || Math.max(4, Math.min(25, (r.x1 - r.x0) / 3));
    const sz = step || Math.max(4, Math.min(25, (r.z1 - r.z0) / 3));
    for (let x = r.x0; x <= r.x1 + 0.01; x += sx) {
      for (let z = r.z0; z <= r.z1 + 0.01; z += sz) {
        const h = heightAt(x, z);
        if (!(h > 1.5)) return false;
        const d = h - elev;
        if (d > tolUp || d < -tolDown) return false;
      }
    }
    return true;
  };
  const keepOutHit = (r, withRoads) => {
    for (const k of avoid) {
      if (k.kind === 'circle') {
        const qx = Math.max(r.x0, Math.min(k.x, r.x1));
        const qz = Math.max(r.z0, Math.min(k.z, r.z1));
        if ((qx - k.x) ** 2 + (qz - k.z) ** 2 < k.r * k.r) return true;
      } else if (overlaps(r, k, k.pad || GAP)) return true;
    }
    if (withRoads) {
      const cxr = (r.x0 + r.x1) / 2;
      const czr = (r.z0 + r.z1) / 2;
      const rad = Math.hypot(r.x1 - r.x0, r.z1 - r.z0) / 2;
      for (const s of roads) {
        // Cheap reject on the circle round the rectangle, then sample it.
        if (segDist(cxr, czr, s.ax, s.az, s.bx, s.bz) > rad + s.hw + 2) continue;
        for (let i = 0; i <= 4; i++) {
          for (let j = 0; j <= 4; j++) {
            const x = r.x0 + ((r.x1 - r.x0) * i) / 4;
            const z = r.z0 + ((r.z1 - r.z0) * j) / 4;
            if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.hw + 3) return true;
          }
        }
      }
    }
    // A flat that is somebody else's (a quay, a causeway, a depot). The
    // airfield's own level ground (the World Map preview's sites, kind
    // 'airfield' and 'runway') is what this layout is laid out on.
    const fx = [r.x0, (r.x0 + r.x1) / 2, r.x1];
    const fz = [r.z0, (r.z0 + r.z1) / 2, r.z1];
    for (const x of fx) {
      for (const z of fz) {
        const f = flatAt(x, z);
        if (f && f.kind !== 'airfield' && f.kind !== 'runway') return true;
      }
    }
    return false;
  };
  const runwayHit = (r, margin) => runways.some((rw) => overlaps(r, rw, margin));

  /* ---- choose the side and the apron block ---- */
  /*
   * The apron, the terminal behind it and the tower beside it move as one
   * block, because a terminal that has slid 300 m away from its own jet
   * bridges is worse than no terminal. Try the template position, then slide
   * along the runway, then try the other side; the first place all three pass
   * wins.
   */
  const trySide = (T, side) => {
    const F = new Frame(R.cx, R.cz, side);
    const apW0 = T.apron.w0;
    const apW1 = T.apron.w0 + T.apron.depth;
    const tFront = apW1 + 3;
    const tBack = tFront + T.terminal.depth;
    const width = T.apron.u1 - T.apron.u0;
    const shifts = [0];
    for (let d = 20; d <= L / 2; d += 20) shifts.push(d, -d);
    // A shorter apron is better than none: 100%, then 75%, then 55%.
    for (const shrink of [1, 0.75, 0.55]) {
      const wAp = Math.round(width * shrink);
      const u0base = T.apron.u0 + (width - wAp) / 2;
      for (const du of shifts) {
        const u0 = u0base + du;
        const u1 = u0 + wAp;
        if (u0 < -L / 2 + 10 || u1 > L / 2 - 10) continue;
        const apron = F.rect(u0, u1, apW0, apW1);
        const towerU = u1 + T.tower.du;
        const towerW = apW1 + T.tower.dw;
        const ts = T.tower.size;
        const tower = F.rect(towerU - ts / 2, towerU + ts / 2, towerW - ts / 2, towerW + ts / 2);
        const termU0 = u0 + 5;
        const termU1 = T.shape === 'strip'
          ? termU0 + Math.min(T.terminal.maxLen, wAp * 0.4)
          : Math.min(towerU - ts / 2 - 10, termU0 + T.terminal.maxLen);
        if (termU1 - termU0 < T.terminal.minLen * (shrink < 1 ? 0.6 : 1)) continue;
        const terminal = F.rect(termU0, termU1, tFront, tBack);
        if (runwayHit(apron, 20) || runwayHit(terminal, 30) || runwayHit(tower, 30)) continue;
        if (keepOutHit(apron, false) || keepOutHit(terminal, true) || keepOutHit(tower, true)) continue;
        if (!groundOk(apron, PAVE_UP, PAVE_DOWN, 12)) continue;
        if (!groundOk(terminal) || !groundOk(tower)) continue;
        if (overlaps(terminal, tower, 2)) continue;
        return { F, side, apron, apU0: u0, apU1: u1, apW0, apW1, tFront, tBack, termU0, termU1, terminal, tower, towerU, towerW, shift: du, shrink };
      }
    }
    return null;
  };
  let block = null;
  let T = null;
  for (const shape of ladder(cls)) {
    const t = shape === 'mini' ? miniTemplate(L, hw) : template(shape, L, hw);
    /*
     * An air base has no passenger terminal, and the hub's one — 1,060 m of
     * 26 m office wall — stood along Ironhead's apron like a dam. Its
     * operations block is a squadron building: 240 m at most, 12 m high.
     */
    if (military) t.terminal = { ...t.terminal, name: 'operations', H: 12, minLen: 60, maxLen: 240 };
    block = trySide(t, -1) || trySide(t, 1);
    if (block) {
      T = t;
      break;
    }
  }
  if (!block) {
    // No room anywhere. The runway still works; the airfield is just grass.
    return emptyLayout(cls, military, elev, R, dropped.concat(['apron', 'terminal', 'tower']));
  }
  const F = block.F;
  const side = block.side;
  const shape = T.shape;

  /* ---- taxiways ---- */
  const pavement = [];
  const twyW = T.twy.w;
  const twyHalf = T.twy.width / 2;
  // Clip the parallel taxiway to ground it can actually lie on.
  let tu0 = -T.twy.half;
  let tu1 = T.twy.half;
  const twyOk = (ua, ub) => groundOk(F.rect(ua, ub, twyW - twyHalf, twyW + twyHalf), PAVE_UP, PAVE_DOWN, 10) && !keepOutHit(F.rect(ua, ub, twyW - twyHalf, twyW + twyHalf), false);
  // Always keep the stretch in front of the apron.
  tu0 = Math.min(tu0, block.apU0);
  tu1 = Math.max(tu1, block.apU1);
  while (tu0 < block.apU0 - 10 && !twyOk(tu0, tu0 + 20)) tu0 += 20;
  while (tu1 > block.apU1 + 10 && !twyOk(tu1 - 20, tu1)) tu1 -= 20;
  const taxiway = { id: 'A', rect: F.rect(tu0, tu1, twyW - twyHalf, twyW + twyHalf), u0: tu0, u1: tu1, w: twyW, width: T.twy.width };
  pavement.push({ kind: 'taxiway', ...taxiway.rect });

  /*
   * Connectors, from the runway edge to the parallel taxiway. On Kestrel the
   * two that always existed (x -430 and 0) come out where they were; the
   * third (x 430) is new.
   */
  const connectors = [];
  const kestrelShape = shape === 'regional' && L === 1100 && R.cx === 0 && R.cz === 0 && hw === 17 && side === -1 && block.shift === 0;
  let cn = 0;
  for (const cu of T.connectors) {
    if (cu < tu0 - 2 || cu > tu1 + 2) continue;
    // From just under the runway edge: the runway is drawn over the first
    // half-metre, so there is no crack and nothing is drawn on top of it.
    const r = F.rect(cu - twyHalf, cu + twyHalf, hw - 0.5, twyW - twyHalf);
    if (!groundOk(F.rect(cu - twyHalf, cu + twyHalf, hw + 2, twyW - twyHalf), PAVE_UP, PAVE_DOWN, 8)) continue;
    cn++;
    /*
     * A connector that lies on the crosswind runway (Nunatak's A5) is that
     * runway's own pavement between the two: kept, for anything that routes
     * by connector, but flagged, so nothing paints a taxiway on it.
     */
    const onRunway = runways.length > 1 && overlaps(F.rect(cu - 1, cu + 1, hw + 1, twyW - twyHalf - 1), runways[1], 0);
    connectors.push({ id: `A${cn}`, u: cu, rect: r, hold: { u: cu, w: hw + T.holdDist }, onRunway });
    pavement.push({ kind: 'connector', ...r });
  }

  /*
   * Code F turn pads (CODE_F): the last padLen metres of each end of the main
   * runway widened by padHalf each side, and 15 m past its end, where the
   * ground allows — so a big jet backtracking to the end can turn round on
   * paving. Laid as made ground beside the runway; the runway's own surface
   * and lights are untouched.
   */
  if (shape === 'hub') {
    for (const e of [-1, 1]) {
      // To the runway's end only: the piece past the end (below) is the pads' width too, and the two used to
      // overlap in a 15 m square at each corner, the same paving drawn twice at one height (it flickered).
      const ua = e < 0 ? -L / 2 + 0.5 : L / 2 - CODE_F.padLen;
      const ub = e < 0 ? -L / 2 + CODE_F.padLen : L / 2 - 0.5;
      for (const [w0, w1] of [[-(hw + CODE_F.padHalf), -hw + 0.5], [hw - 0.5, hw + CODE_F.padHalf]]) {
        const pr = F.rect(ua, ub, w0, w1);
        if (groundOk(pr, PAVE_UP, PAVE_DOWN, 10)) pavement.push({ kind: 'turnpad', ...pr });
      }
      // Past the end, the runway's width and the pads'.
      const over = F.rect(e < 0 ? -L / 2 - 15 : L / 2 - 0.5, e < 0 ? -L / 2 + 0.5 : L / 2 + 15, -(hw + CODE_F.padHalf), hw + CODE_F.padHalf);
      if (groundOk(over, PAVE_UP, PAVE_DOWN, 10)) pavement.push({ kind: 'turnpad', ...over });
    }
  }

  /*
   * Where the parallel taxiway crosses the crosswind runway. On 21 of the 31
   * maps it does, and nothing on the taxiway said so: no holding position,
   * no sign, the yellow centreline painted straight across the runway. Each
   * crossing is a runway entry like a connector's, from both sides: a hold
   * `holdDist` short of the runway's edge on each side, where it is still
   * taxiway.
   */
  const crossings = [];
  if (r2 && runways[1]) {
    const rw = runways[1];
    const alongX = Math.abs((((r2.headingDeg ?? 180) % 180) - 90)) < 45;
    if (!alongX && overlaps(rw, taxiway.rect, 0)) {
      const ru0 = rw.x0 - R.cx;
      const ru1 = rw.x1 - R.cx;
      const h2 = r2.headingDeg ?? 180;
      const n1 = Math.round((((h2 % 360) + 360) % 360) / 10) || 36;
      const n2 = Math.round(((((h2 + 180) % 360) + 360) % 360) / 10) || 36;
      const name = [n1, n2].sort((a, b) => a - b).map((n) => String(n).padStart(2, '0')).join('-');
      const holds = [];
      for (const [u, dir] of [[ru0 - T.holdDist, 1], [ru1 + T.holdDist, -1]]) {
        // dir: the way a pilot at this hold faces the runway, along +u or -u.
        if (u > tu0 + 4 && u < tu1 - 4) holds.push({ u, w: twyW, dir });
      }
      crossings.push({ id: 'R2', name, u0: ru0, u1: ru1, holds });
    }
  }

  /* ---- apron ---- */
  pavement.push({ kind: 'apron', ...block.apron });

  /* ---- stands ---- */
  const stands = [];
  const noseW = block.tFront - 15; // Kestrel: 193 - 15 = 178, where the stop bars always were
  const noseWStrip = block.apW1 - 4;
  let uCursor = block.termU0 + 1;
  const termEnd = block.termU1 - 1;
  const plan = T.standPlan.slice();
  const place = (size, bridge, uStart, uEnd) => {
    const S = STAND_SIZES[size];
    if (uStart + S.pitch > uEnd + 0.01) return false;
    const nW = shape === 'strip' ? noseWStrip : noseW;
    const depth = Math.min(S.depth, nW - block.apW0 - 2);
    const u = uStart + S.pitch / 2;
    const number = stands.length + 1;
    const noseX = F.x(u);
    const noseZ = F.z(nW);
    const cW = nW - depth / 2;
    stands.push({
      id: `stand-${number}`,
      number,
      size,
      bridge,
      u,
      noseW: nW,
      depth,
      pitch: S.pitch,
      maxSpan: S.span,
      x: F.x(u),
      z: F.z(cW),
      noseX,
      noseZ,
      headingDeg: F.awayDeg,
      box: F.rect(u - S.pitch / 2, u + S.pitch / 2, nW - depth, nW),
      occupant: null,
      livery: 0,
    });
    return true;
  };
  if (shape === 'strip') {
    // A strip has no terminal front to line up on: the stands run along the
    // back of the apron, and the clubhouse sits behind the first few.
    uCursor = block.apU0 + 2;
    for (const size of plan) {
      if (!place(size, false, uCursor, block.apU1 - 2)) break;
      uCursor += STAND_SIZES[size].pitch;
    }
  } else {
    // Contact stands along the terminal, with bridges...
    for (const size of plan) {
      if (military) break;
      if (!place(size, T.bridges, uCursor, termEnd)) {
        // A heavy that does not fit may leave room for a medium.
        if (size === 'heavy' && place('medium', T.bridges, uCursor, termEnd)) {
          uCursor += STAND_SIZES.medium.pitch;
          continue;
        }
        continue;
      }
      uCursor += STAND_SIZES[size].pitch;
    }
    // ...and remote stands in front of the tower, walked out to by stairs.
    const remoteSize = shape === 'hub' || military ? 'medium' : 'light';
    let ru = military ? block.apU0 + 2 : Math.max(uCursor, block.termU1) + 4;
    while (place(remoteSize, false, ru, block.apU1 - 2)) ru += STAND_SIZES[remoteSize].pitch;
  }
  dressStands(stands, shape, military);

  /* ---- buildings ---- */
  const buildings = [];
  const standRects = stands.map((s) => s.box);
  const clearOf = (r) => {
    if (runwayHit(r, shape === 'strip' ? 25 : 40)) return false;
    for (const p of pavement) if (overlaps(r, p, 3)) return false;
    for (const s of standRects) if (overlaps(r, s, 2)) return false;
    for (const b of buildings) if (overlaps(r, b.clear || b.rect, GAP)) return false;
    if (keepOutHit(r, true)) return false;
    return true;
  };
  buildings.push({ kind: 'terminal', rect: block.terminal });
  buildings.push({ kind: 'tower', rect: block.tower });

  /**
   * Find somewhere for a building of `wid` (along the runway) by `dep`, whose
   * FRONT (the edge nearest the runway) wants to be at `w0` and whose middle
   * wants to be at `uPref`. Searches outward from there, sliding along first
   * because the rows of an airfield run along its runway.
   */
  /*
   * Candidates are tried cheapest first, where sliding along the field costs
   * one per metre and stepping back from the runway costs three: a hangar
   * 40 m further along the row reads better than one pushed back into the
   * hillside, and far better than one on the wrong side of the tower.
   */
  const stepU = shape === 'hub' ? 20 : 10;
  const candidates = [];
  for (let du = -L * 0.7; du <= L * 0.7; du += stepU) {
    for (let dw = 0; dw <= 90; dw += 10) candidates.push({ du, dw, cost: Math.abs(du) + 3 * dw });
  }
  candidates.sort((a, b) => a.cost - b.cost);
  const site = (wid, dep, uPref, w0Pref, wMax, extraOk) => {
    let tries = 0;
    for (const c of candidates) {
      const w0 = w0Pref + c.dw;
      if (w0 + dep > wMax) continue;
      const u = uPref + c.du;
      if (Math.abs(u) + wid / 2 > L / 2 + 60) continue;
      const r = F.rect(u - wid / 2, u + wid / 2, w0, w0 + dep);
      if (!clearOf(r)) continue;
      if (++tries > 1500) return null;
      if (!groundOk(r)) continue;
      if (extraOk && !extraOk(r, u, w0)) continue;
      return { u, w0, rect: r };
    }
    return null;
  };
  // Deepest the flat ground goes on this side, measured, so nothing is placed
  // on the hillside behind the pad.
  const padDepth = (() => {
    let w = twyW;
    while (w < 1200) {
      const r = F.rect(block.apU0, block.apU1, w, w + 10);
      if (!groundOk(r, 1.0, 0.8, 20)) break;
      w += 10;
    }
    return w;
  })();
  const behindTwy = twyW + twyHalf + 3;
  // A Code F field keeps every building out of the big jets' wings along the taxiway.
  const codeF = shape === 'hub';
  const objMin = codeF ? twyW + CODE_F.objectClear : behindTwy;
  const eastOf = block.apU1;
  const westOf = block.apU0;
  // Where a template's `at` and `front` land on this field.
  const anchorU = (at, wid) => (at[0] === 'west' ? westOf + at[1] - wid / 2 : eastOf + at[1] + wid / 2);
  const anchorW = (front) =>
    front[0] === 'abs' ? front[1] : front[0] === 'twy' ? behindTwy + front[1] : block.apW0 + front[1];
  const wLimit = (w0, dep) => Math.max(padDepth + 30, w0 + dep);

  /* hangars, with a paved lead-in from the taxiway to the doors */
  const hangars = [];
  for (const h of T.hangars) {
    const uPref = anchorU(h.at, h.width);
    const w0Pref = Math.max(anchorW(h.front), behindTwy, objMin);
    // The door leaves slide out past the walls, a quarter of the width each
    // side, so the site has to be half as wide again as the building.
    const runoff = h.width * 1.5;
    const s = site(runoff, h.depth, uPref, w0Pref, wLimit(w0Pref, h.depth), (r, u, w0) => {
      // You can see the floor through the doors, so it is held to pavement's
      // tolerance, not a building's.
      if (!groundOk(F.rect(u - h.width / 2, u + h.width / 2, w0, w0 + h.depth), 0.08, 0.8, 6)) return false;
      // The lead-in has to be clear too.
      const lead = F.rect(u - h.width / 2, u + h.width / 2, twyW + twyHalf, w0);
      if (w0 - (twyW + twyHalf) < 1) return true;
      if (runwayHit(lead, 5) || keepOutHit(lead, false)) return false;
      for (const b of buildings) if (overlaps(lead, b.rect, 2)) return false;
      for (const st of standRects) if (overlaps(lead, st, 1)) return false;
      if (u - h.width / 2 < tu0 || u + h.width / 2 > tu1) return false;
      return groundOk(lead, PAVE_UP, PAVE_DOWN, 10);
    });
    if (!s) {
      dropped.push(`hangar ${h.width}x${h.depth}`);
      continue;
    }
    const n = hangars.length + 1;
    const real = F.rect(s.u - h.width / 2, s.u + h.width / 2, s.w0, s.w0 + h.depth);
    const hg = {
      id: `hangar-${n}`,
      number: n,
      u: s.u,
      w0: s.w0,
      width: h.width,
      depth: h.depth,
      H: h.H,
      rect: real,
      clearRect: s.rect,
      doorWidth: h.width - 2,
      slot: {
        id: `hangar-${n}`,
        kind: 'hangar',
        x: F.x(s.u),
        z: F.z(s.w0 + h.depth / 2),
        headingDeg: F.towardDeg,
        maxSpan: h.width - 6,
        maxLength: h.depth - 4,
      },
      occupant: null,
    };
    hangars.push(hg);
    buildings.push({ kind: 'hangar', rect: real, clear: s.rect });
    if (s.w0 > behindTwy - 3) {
      const lead = F.rect(s.u - h.width / 2, s.u + h.width / 2, twyW + twyHalf, s.w0);
      pavement.push({ kind: 'lead', ...lead });
    }
  }
  /*
   * One hangar is always busy: an aeroplane in for maintenance, doors open,
   * lights on. It is the first one — the others are the traffic's. A jet if
   * the hangar is a jet's size: a Courier alone in a 64 m hangar looked like
   * a toy somebody had left on the floor.
   */
  if (hangars.length && !military) {
    const h = hangars[0];
    const id = ['meridian', 'courier', 'skylark'].find((t) => {
      const sz = hasType(t) && typeSize(t);
      return sz && sz.span <= h.width - 8 && sz.length <= h.depth - 6;
    });
    if (id) h.occupant = id;
  }

  /* fire station: close to the runway's middle, with its own driveway */
  let fire = null;
  {
    const f = T.fire;
    const uPref = anchorU(f.at, f.width);
    const w0Pref = Math.max(anchorW(f.front), behindTwy, objMin);
    const s = site(f.width, f.depth, uPref, w0Pref, wLimit(w0Pref, f.depth));
    if (s) {
      fire = { ...f, u: s.u, w0: s.w0, rect: s.rect };
      buildings.push({ kind: 'fire', rect: s.rect });
      const drive = F.rect(s.u - f.width / 2 + 2, s.u + f.width / 2 - 2, twyW + twyHalf, s.w0);
      const driveOk = s.w0 - (twyW + twyHalf) > 2 && !runwayHit(drive, 2) && groundOk(drive, PAVE_UP, PAVE_DOWN, 8) && !keepOutHit(drive, false);
      if (driveOk) pavement.push({ kind: 'drive', ...drive });
    } else dropped.push('fire station');
  }

  /*
   * Car park. Only where the map says this is a commercial airport
   * (`parking: true` in maps.js, owner Oct 25): an air base, the Site, a
   * remote strip, a heliport or a seaplane bay has nobody driving in to catch
   * a flight, and a car park full of cars there read as a shopping centre.
   * Its size is the template's, so it is sized to the field.
   */
  const parking = hasParking(MAP);
  let carPark = null;
  if (parking) {
    const c = T.carPark;
    const uPref = anchorU(c.at, c.width);
    const w0Pref = Math.max(anchorW(c.front), behindTwy);
    // Tarmac, so tarmac's tolerance.
    /*
     * Behind the terminal, in the loop of its forecourt road (life/landside-plan.js),
     * where a car park belongs: it used to stand half a kilometre off along the
     * apron, across the crosswind runway from the building, joined to nothing.
     * The landside is levelled when the world is built, so the hill behind it
     * does not count; the sea does. The World Map's fields keep theirs: the road
     * from town is laid to it.
     */
    let s = null;
    if (!(MAP && MAP.worldPreview) && !military) {
      const u = (block.termU0 + block.termU1) / 2;
      const w0 = block.tBack + CARPARK_W;
      const r = F.rect(u - c.width / 2, u + c.width / 2, w0, w0 + c.depth);
      const land = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].every(([x, z]) => heightAt(x, z) > elev - 3);
      if (land && clearOf(r) && !keepOutHit(r, true) && !runwayHit(r, 30)) s = { u, w0, rect: r };
    }
    if (!s) s = site(c.width, c.depth, uPref, w0Pref, wLimit(w0Pref, c.depth), (r) => groundOk(r, PAVE_UP, PAVE_DOWN, 8));
    if (s) {
      carPark = { ...c, u: s.u, w0: s.w0, rect: s.rect };
      buildings.push({ kind: 'carpark', rect: s.rect });
    } else dropped.push('car park');
  }

  /* fuel farm: well away from the terminal */
  let fuel = null;
  {
    const f = T.fuel;
    const uPref = anchorU(f.at, f.width);
    const w0Pref = Math.max(anchorW(f.front), behindTwy, objMin);
    const s = site(f.width, f.depth, uPref, w0Pref, wLimit(w0Pref, f.depth));
    if (s) {
      fuel = { ...f, u: s.u, w0: s.w0, rect: s.rect };
      buildings.push({ kind: 'fuel', rect: s.rect });
    } else dropped.push('fuel farm');
  }

  /* ---- international: the parallel runway, taxiway B, the links, the rapid exits, the other aprons ---- */
  /*
   * See the header. Everything here is ADDED: the far side of the main runway
   * (w < 0) has nothing else on it but the turn pads at the two ends, and the
   * aprons go where no building, stand or pavement already is. `runways` (what
   * every building above was kept off) is not touched until the end.
   */
  const extraRunways = [];
  const taxiways = [taxiway];
  const links = [];
  const rapidExits = [];
  const holds = [];
  const aprons = [];
  // The aprons an international field would like and has no room for: not `dropped`, which is for what a field cannot do without.
  const omitted = [];
  let suffix = ['', ''];
  const intl = shape === 'hub' && !military && isInternational(MAP, L);
  // The crosswind runway where it lies across the field, in u.
  const r2Span = r2 && runways[1] && runways[1].z1 - runways[1].z0 > runways[1].x1 - runways[1].x0 ? [runways[1].x0 - R.cx, runways[1].x1 - R.cx] : null;
  const offR2 = (ua, ub, m) => !r2Span || ub < r2Span[0] - m || ua > r2Span[1] + m;
  const r2Reaches = (wa, wb) => !!r2Span && (() => {
    const a = (runways[1].z0 - R.cz) * side;
    const b = (runways[1].z1 - R.cz) * side;
    return Math.min(a, b) < wb && Math.max(a, b) > wa;
  })();
  if (intl) {
    const P = PARALLEL;
    const th = twyHalf;
    const hd = T.holdDist;
    /* the runway: full share first, then shorter, then slid along */
    let par = null;
    for (const share of [P.share, 0.7, 0.6]) {
      const Lp = Math.max(P.minLen, Math.round((L * share) / 100) * 100);
      for (const du of [0, 200, -200, 400, -400]) {
        if (par) break;
        const a = du - Lp / 2;
        const b = du + Lp / 2;
        if (a < -L / 2 || b > L / 2) continue;
        // The runway, its shoulders, and everything between it and the main runway.
        const strip = F.rect(a - 20, b + 20, -(P.sep + hw + P.shoulder), -(hw + 2));
        if (!groundOk(strip, PAVE_UP, PAVE_DOWN, 12) || keepOutHit(strip, true)) continue;
        if (buildings.some((bd) => overlaps(strip, bd.clear || bd.rect, 40))) continue;
        par = { u0: a, u1: b, len: Lp, du };
      }
      if (par) break;
    }
    if (!par) dropped.push('parallel runway');
    else {
      // Flying 090 the left-hand runway is the northern one: the main runway, where the apron is to the north.
      const mainL = side < 0 ? 'L' : 'R';
      const otherL = side < 0 ? 'R' : 'L';
      suffix = [mainL, otherL];
      const idents = [`09${otherL}`, `27${mainL}`];
      const pr = {
        id: 'p1', cx: F.x(par.du), cz: F.z(-P.sep), length: par.len, halfWidth: hw, headingDeg: 90, elev,
        idents, name: idents.join('/'), ident: idents.join('/'),
      };
      extraRunways.push(pr);

      /* taxiway B, between the two */
      const bRect = F.rect(par.u0, par.u1, -(P.twy + th), -(P.twy - th));
      const B = { id: 'B', rect: bRect, u0: par.u0, u1: par.u1, w: -P.twy, width: T.twy.width };
      taxiways.push(B);
      pavement.push({ kind: 'taxiway', id: 'B', ...bRect });
      // Where B crosses the crosswind runway: a hold each side, as on A.
      if (r2Span && r2Reaches(-(P.twy + th), -(P.twy - th)) && r2Span[1] > par.u0 && r2Span[0] < par.u1) {
        B.crossing = { id: 'R2', u0: r2Span[0], u1: r2Span[1] };
        for (const [u, dir] of [[r2Span[0] - hd, 1], [r2Span[1] + hd, -1]]) {
          if (u > par.u0 + 4 && u < par.u1 - 4) holds.push({ x: F.x(u), z: F.z(-P.twy), ax: 0, az: 1, nx: dir, nz: 0, half: th - 0.5, runway: 'r2', on: 'B', u, w: -P.twy });
        }
      }

      /* the links: B1.. main runway to B, in line with A's connectors; C1.. B to the parallel */
      const linkAt = (id, u, wa, wb, from, to, holdW, toward) => {
        const rct = F.rect(u - th, u + th, wa, wb);
        const lk = { id, u, rect: rct, from, to, hold: { u, w: holdW }, toward };
        links.push(lk);
        pavement.push({ kind: 'link', id, ...rct });
        // (nx, nz) points at the runway it guards: +w is F.side in z.
        holds.push({ x: F.x(u), z: F.z(holdW), ax: 1, az: 0, nx: 0, nz: toward === 'main' ? F.side : -F.side, half: th - 0.5, runway: toward, on: id, u, w: holdW });
      };
      const us = [];
      for (const c of connectors) {
        if (c.onRunway || c.u < par.u0 + th + 4 || c.u > par.u1 - th - 4) continue;
        if (!offR2(c.u - th, c.u + th, hd)) continue;
        us.push(c.u);
        linkAt(`B${c.id.replace(/\D/g, '')}`, c.u, -(P.twy - th), -(hw - 0.5), 'main', 'B', -(hw + hd), 'main');
      }
      // On to the parallel: at its two ends, so a departure has all of it, and straight on from each B link.
      const cs = [par.u0 + th + 8, ...us.filter((u) => u > par.u0 + 3 * th + 40 && u < par.u1 - 3 * th - 40), par.u1 - th - 8];
      let cn2 = 0;
      for (const u of cs) {
        if (!offR2(u - th, u + th, hd)) continue;
        linkAt(`C${++cn2}`, u, -(P.sep - hw + 0.5), -(P.twy + th), 'B', 'p1', -(P.sep - hw - hd), 'p1');
      }
    }

    /* rapid exits off the main runway to taxiway A */
    {
      const slope = 1 / Math.tan((P.exitDeg * Math.PI) / 180);
      const w0 = hw - 0.5;
      const w1 = twyW - th;
      const run = (w1 - w0) * slope;
      const halfU = P.exitWidth / 2 / Math.sin((P.exitDeg * Math.PI) / 180);
      const cu = connectors.filter((c) => !c.onRunway).map((c) => c.u).sort((a, b) => a - b);
      const made = [];
      const tryExit = (dir, ua) => {
        const ub = ua + dir * run;
        const lo = Math.min(ua, ub) - halfU;
        const hi = Math.max(ua, ub) + halfU;
        // Far enough down the runway to be an exit at all, clear of the connectors and of the crosswind runway.
        if ((dir > 0 ? ua + L / 2 : L / 2 - ua) < P.exitRoll) return false;
        if (cu.some((c) => c + th + 40 > lo && c - th - 40 < hi)) return false;
        if (lo < tu0 + 4 || hi > tu1 - 4 || !offR2(lo, hi, hd)) return false;
        if (made.some((e) => Math.min(e.ua, e.ub) - halfU - 40 < hi && Math.max(e.ua, e.ub) + halfU + 40 > lo)) return false;
        const box = F.rect(lo, hi, w0, w1);
        if (!groundOk(box, PAVE_UP, PAVE_DOWN, 10) || keepOutHit(box, false)) return false;
        if (pavement.some((p) => p.kind !== 'taxiway' && overlaps(box, p, 2))) return false;
        made.push({ dir, ua, ub, w0, w1, halfU });
        return true;
      };
      for (let i = 1; i < cu.length; i++) {
        const a = cu[i - 1];
        const b = cu[i];
        const east = tryExit(1, a + P.exitIn);
        const west = tryExit(-1, b - P.exitIn);
        // A bay too short for both keeps the one a landing reaches later.
        if (!east && !west && (a + b) / 2 < 0) tryExit(-1, b - P.exitIn);
      }
      made.sort((p, q) => p.ua - q.ua);
      made.forEach((e, i) => {
        const pts = [[e.ua - e.halfU, e.w0], [e.ua + e.halfU, e.w0], [e.ub + e.halfU, e.w1], [e.ub - e.halfU, e.w1]];
        // Its centreline, from the runway's edge to taxiway A's own.
        const line = [[e.ua + e.dir * slope * 1.5, e.w0 + 1.5], [e.ub + e.dir * slope * th, twyW]];
        rapidExits.push({ id: `E${i + 1}`, ...e, poly: pts.map(([u, w]) => [F.x(u), F.z(w)]), line: line.map(([u, w]) => [F.x(u), F.z(w)]) });
        // Its holding position, square across it, the runway's hold distance out.
        const hwv = hw + hd;
        const hu = e.ua + (e.ub - e.ua) * ((hwv - e.w0) / (e.w1 - e.w0));
        const len = Math.hypot(slope, 1);
        // Along the exit, away from the runway: (dir * slope, 1) in (u, w).
        const tx = (e.dir * slope) / len;
        const tzw = 1 / len;
        holds.push({ x: F.x(hu), z: F.z(hwv), ax: tzw, az: -tx * F.side, nx: -tx, nz: -tzw * F.side, half: P.exitWidth / 2 - 0.5, runway: 'main', on: `E${i + 1}`, u: hu, w: hwv });
      });
    }

    /* the other aprons: cargo, with its shed, and general aviation */
    {
      const place = (wid, dep, behind, uPref) => {
        for (let k = 0; k <= 80; k++) {
          for (const sgn of k ? [1, -1] : [1]) {
            const u = uPref + sgn * k * 20;
            if (u - wid / 2 < tu0 + 4 || u + wid / 2 > tu1 - 4) continue;
            const ap = F.rect(u - wid / 2, u + wid / 2, block.apW0, block.apW0 + dep);
            const all = F.rect(u - wid / 2 - GAP, u + wid / 2 + GAP, block.apW0, block.apW0 + dep + behind);
            if (runwayHit(all, 40) || keepOutHit(all, true)) continue;
            // Not opening off the taxiway at a hold short of the crosswind runway.
            if (!offR2(u - wid / 2, u + wid / 2, T.holdDist + 40)) continue;
            if (pavement.some((p) => p !== pavement[0] && overlaps(all, p, 3))) continue;
            if (buildings.some((b) => overlaps(all, b.clear || b.rect, GAP))) continue;
            if (rapidExits.length && connectors.some((c) => Math.abs(c.u - u) < wid / 2 + th + 30)) continue;
            if (!groundOk(ap, PAVE_UP, PAVE_DOWN, 10)) continue;
            if (behind && !groundOk(F.rect(u - wid / 2, u + wid / 2, block.apW0 + dep, block.apW0 + dep + behind))) continue;
            return { u, rect: ap };
          }
        }
        return null;
      };
      const standsOn = (id, u0, u1, size, noseW, n) => {
        const S = STAND_SIZES[size];
        const out = [];
        const depth = Math.min(S.depth, noseW - block.apW0 - 2);
        const room = u1 - u0;
        const count = Math.min(n, Math.floor(room / S.pitch));
        const start = u0 + (room - count * S.pitch) / 2;
        for (let i = 0; i < count; i++) {
          const u = start + (i + 0.5) * S.pitch;
          out.push({
            id: `${id}-${i + 1}`, number: i + 1, size, u, noseW, depth, pitch: S.pitch, maxSpan: S.span,
            x: F.x(u), z: F.z(noseW - depth / 2), noseX: F.x(u), noseZ: F.z(noseW), headingDeg: F.awayDeg,
            box: F.rect(u - S.pitch / 2, u + S.pitch / 2, noseW - depth, noseW),
          });
        }
        return out;
      };
      const dep = block.apW1 - block.apW0;
      // Cargo: west of the hangars (or of the apron), a shed behind it where the terminal's line is. Narrower if that is all there is room for.
      const westmost = hangars.reduce((m, h) => Math.min(m, h.u - h.width * 0.75), block.apU0);
      let cg = null;
      let cw = 0;
      for (const wid of [420, 300]) {
        if (cg) break;
        cw = wid;
        cg = place(wid, dep, 60, westmost - GAP - wid / 2 - 10);
      }
      if (cg) {
        const u0 = cg.u - cw / 2;
        const u1 = cg.u + cw / 2;
        const shed = { rect: F.rect(u0 + 40, u1 - 40, block.apW0 + dep + 4, block.apW0 + dep + 54), H: 16, u0: u0 + 40, u1: u1 - 40, w0: block.apW0 + dep + 4, depth: 50 };
        pavement.push({ kind: 'apron', id: 'cargo', ...cg.rect });
        buildings.push({ kind: 'cargo', rect: shed.rect });
        aprons.push({ id: 'cargo', name: 'Cargo apron', rect: cg.rect, u0, u1, w0: block.apW0, w1: block.apW0 + dep, stands: standsOn('cargo', u0 + 8, u1 - 8, 'heavy', block.apW0 + dep - 12, 4), shed });
      } else omitted.push('cargo apron');
      // General aviation: by the smallest hangar, a row of light stands.
      const small = hangars.reduce((m, h) => (!m || h.width < m.width ? h : m), null);
      let ga = null;
      let gw = 0;
      for (const wid of [130, 90]) {
        if (ga) break;
        gw = wid;
        ga = place(wid, 90, 0, small ? small.u + small.width * 0.75 + GAP + wid / 2 + 5 : block.apU1 + 400);
      }
      if (ga) {
        const u0 = ga.u - gw / 2;
        const u1 = ga.u + gw / 2;
        pavement.push({ kind: 'apron', id: 'ga', ...ga.rect });
        aprons.push({ id: 'ga', name: 'General aviation', rect: ga.rect, u0, u1, w0: block.apW0, w1: block.apW0 + 90, stands: standsOn('ga', u0 + 4, u1 - 4, 'light', block.apW0 + 84, 5), shed: null });
      } else omitted.push('GA apron');
    }
  }

  /* ---- floodlight masts along the back of the apron ---- */
  const floods = [];
  {
    const H = T.floodH;
    const back = block.apW1 - 2;
    const edges = [block.apU0 + 2];
    for (let i = 1; i < stands.length; i++) edges.push(stands[i].u - stands[i].pitch / 2);
    edges.push(block.apU1 - 2);
    let last = -1e9;
    const gap = T.floodGap;
    for (const u of edges) {
      if (u - last < gap) continue;
      last = u;
      floods.push({ x: F.x(u), z: F.z(back), H, facing: F.towardDeg });
    }
    // And one at each back corner of the other aprons.
    for (const a of aprons) for (const u of [a.u0 + 3, a.u1 - 3]) floods.push({ x: F.x(u), z: F.z(a.w1 - 2), H, facing: F.towardDeg });
  }

  /* ---- signs ---- */
  const signs = [];
  {
    // The main runway by its own name: 09L-27R where it has a parallel.
    const rwName = `09${suffix[0]}-27${suffix[1]}`;
    const small = shape === 'strip';
    // How far beside the paving a sign stands: 7 m, or on a Code F field out of every wing (CODE_F.signClear).
    const sOff = (d) => (codeF ? Math.max(d, CODE_F.signClear - twyHalf) : d);
    const iOff = (d) => (codeF ? Math.max(d, CODE_F.infoClear - twyHalf) : d);
    for (const c of connectors) {
      // Mandatory sign at the hold line, on the pilot's left as they face the
      // runway: heading south from a north apron, left is east (+u), so -side.
      const lx = F.x(c.u - side * (twyHalf + sOff(7)));
      if (c.onRunway) continue;
      // If the left is taken (a hillside, other pavement), the right; then closer in (never under a wing on Code F).
      const alts = [[side, 7], [-side, 4], [side, 4]].map(([e, d]) => ({ x: F.x(c.u - e * (twyHalf + sOff(d))), z: F.z(c.hold.w + 2) }));
      signs.push({ kind: 'mandatory', text: rwName, x: lx, z: F.z(c.hold.w + 2), facingDeg: F.towardDeg, small, entry: c.id, alts });
      // Location sign at the junction, on the left of a pilot leaving the runway.
      signs.push({ kind: 'location', text: c.id, x: F.x(c.u + side * (twyHalf + sOff(7))), z: F.z(twyW - twyHalf - iOff(8)), facingDeg: F.awayDeg, small });
    }
    /*
     * Junction arrays on the parallel taxiway, before each connector, for a
     * pilot coming either way: where you are (A, yellow on black) and which
     * way the exit is (A2 and an arrow, black on yellow), the location panel
     * on the side away from the turn — the board every real T has. On the
     * pilot's left, 22 m short of the junction.
     */
    for (const c of connectors) {
      for (const dir of [1, -1]) {
        const left = -dir * side;
        const u = c.u - dir * (twyHalf + 22);
        if (u < tu0 + 4 || u > tu1 - 4) continue;
        const arrow = left < 0 ? 'left' : 'right';
        const loc = { kind: 'location', text: taxiway.id };
        const go = { kind: 'direction', text: c.id, arrow };
        signs.push({ kind: 'array', segments: arrow === 'left' ? [go, loc] : [loc, go], text: `${taxiway.id} ${c.id}`, x: F.x(u), z: F.z(twyW + left * (twyHalf + iOff(7))), facingDeg: dir > 0 ? 90 : 270, small, junction: c.id });
      }
    }
    // At each crossing of the crosswind runway: its name in white on red,
    // both sides of the taxiway, at the hold — where a pilot stops.
    for (const x of crossings) {
      for (const h of x.holds) {
        for (const e of [-1, 1]) {
          signs.push({ kind: 'mandatory', text: x.name, x: F.x(h.u - h.dir * 2), z: F.z(twyW + e * (twyHalf + sOff(6))), facingDeg: h.dir > 0 ? 90 : 270, small, hold: x.id });
        }
      }
    }
    /*
     * The red signs of the international field's own holds: on the pilot's
     * left at each link's holding position, the runway it guards by name; and
     * both sides of B where it crosses the crosswind runway.
     */
    for (const h of holds) {
      if (h.on[0] === 'E') continue;
      if (h.runway === 'r2') {
        const x2 = crossings[0];
        for (const e of [-1, 1]) signs.push({ kind: 'mandatory', text: x2 ? x2.name : '18-36', x: F.x(h.u - h.nx * 2), z: F.z(h.w + e * (twyHalf + sOff(6))), facingDeg: h.nx > 0 ? 90 : 270, small, hold: 'B' });
        continue;
      }
      // +1: the pilot at this hold is heading +w (towards the main runway from the far side).
      const up = h.runway === 'main' ? 1 : -1;
      const text = h.runway === 'main' ? rwName : extraRunways[0].idents.join('-');
      const at = (e, d) => ({ x: F.x(h.u + e * up * side * (twyHalf + sOff(d))), z: F.z(h.w - up * 2) });
      signs.push({ kind: 'mandatory', text, ...at(1, 7), facingDeg: up > 0 ? F.awayDeg : F.towardDeg, small, entry: h.on, alts: [at(-1, 7), at(1, 4), at(-1, 4)] });
    }
    // Direction boards on the parallel taxiway at the apron's two corners.
    // `facingDeg` is the heading of the pilot who reads it.
    signs.push({ kind: 'direction', text: 'APRON', arrow: side < 0 ? 'left' : 'right', x: F.x(block.apU0 - 10), z: F.z(twyW - twyHalf - iOff(7)), facingDeg: 90, small });
    signs.push({ kind: 'location', text: 'A', x: F.x(block.apU1 + 10), z: F.z(twyW - twyHalf - iOff(7)), facingDeg: 270, small });
    /*
     * Code F: out of the wings' sweep. A big jet turning at a junction (from
     * the taxiway into a connector or out of it, either way, radius
     * CODE_F.turnR) sweeps its wing over everything within turnR + signClear
     * of the turn's centre — the inside corners on the runway side and the
     * apron side. A sign there slides along the taxiway away from the
     * junction until it is clear, or goes.
     */
    if (codeF) {
      const R = CODE_F.turnR;
      const keep = R + CODE_F.sweep;
      const centres = [];
      // The line-up's turn from a connector on to the runway centreline (traffic/field.js lineupDraft).
      const RL = Math.min(hw + 6, 22);
      for (const c of connectors) {
        for (const e of [-1, 1]) {
          centres.push({ u: c.u + e * R, w: twyW - R, keep });
          centres.push({ u: c.u + e * R, w: twyW + R, keep });
          centres.push({ u: c.u + e * RL, w: RL, keep: RL + CODE_F.sweep });
        }
      }
      // Where the taxiway crosses the crosswind runway: a line-up from the taxiway's hold turns on to it towards the main runway.
      for (const x of crossings) {
        for (const uc of [x.u0 + R, x.u1 - R]) centres.push({ u: uc, w: twyW - R, keep });
      }
      const swept = (x, z) => {
        const u = x - F.cx;
        const w = (z - F.cz) * side;
        return centres.some((q) => Math.hypot(u - q.u, w - q.w) < q.keep);
      };
      for (let i = signs.length - 1; i >= 0; i--) {
        const sg = signs[i];
        // A runway's red sign stays at its hold (the one a pilot must not miss), signClear out from the paving.
        if (sg.kind === 'mandatory') continue;
        if (!swept(sg.x, sg.z)) continue;
        // Along the taxiway, away from the nearest junction, in 10 m steps.
        const u0 = sg.x - F.cx;
        const near = connectors.reduce((a, c) => (Math.abs(c.u - u0) < Math.abs(a.u - u0) ? c : a), connectors[0] || { u: 0 });
        const away = u0 >= near.u ? 1 : -1;
        let moved = false;
        for (let k = 1; k <= 16 && !moved; k++) {
          const x = sg.x + away * 10 * k;
          if (!swept(x, sg.z) && x - F.cx > tu0 && x - F.cx < tu1) {
            sg.x = x;
            if (sg.alts) sg.alts = sg.alts.map((q) => ({ x: q.x + away * 10 * k, z: q.z }));
            moved = true;
          }
        }
        if (!moved) signs.splice(i, 1);
      }
      /*
       * A crossing's hold that falls inside a junction (the Air Base's 18-36
       * hold, 14 m from A4): its red signs stay at the hold — frangible, a
       * metre tall, under the engines — but a big jet turning at that
       * junction passes over them, and they say so (`inTurn`).
       */
      for (const sg of signs) {
        if (sg.kind !== 'mandatory' || !sg.hold) continue;
        const u = sg.x - F.cx;
        if (connectors.some((c) => Math.abs(c.u - u) < twyHalf + 40)) sg.inTurn = true;
      }
    }
    // Keep them off the pavement and off buildings.
    for (let i = signs.length - 1; i >= 0; i--) {
      const s = signs[i];
      // As wide as the board (a junction array is two panels), along x for
      // a sign read east or west, along z for one read north or south.
      const half = s.segments ? (s.small ? 1.9 : 2.7) * s.segments.length * 0.82 + 0.5 : 2;
      const ew = s.facingDeg === 90 || s.facingDeg === 270;
      const badAt = (x, z) => {
        const r = ew ? rect(x - 1, x + 1, z - half, z + half) : rect(x - half, x + half, z - 1, z + 1);
        if (rapidExits.some((e) => onRapidExit(e, F, x, z, half + 4))) return true;
        if (extraRunways.some((q) => Math.abs(z - q.cz) < q.halfWidth + 3 + half && Math.abs(x - q.cx) < q.length / 2 + 3 + half)) return true;
        return runwayHit(r, 3) || pavement.some((p) => overlaps(r, p, 0.5)) || buildings.some((b) => overlaps(r, b.rect, 1)) || !groundOk(r, 1.2, 1.2, 2);
      };
      if (!badAt(s.x, s.z)) {
        delete s.alts;
        continue;
      }
      // A sign that must be there (the runway's, at a hold) tries its other places.
      const alt = (s.alts || []).find((a) => !badAt(a.x, a.z));
      delete s.alts;
      if (alt) {
        s.x = alt.x;
        s.z = alt.z;
      } else signs.splice(i, 1);
    }
  }

  /* ---- the windsock ---- */
  /*
   * Kestrel's has always been at (-500, -60), where the approach to 09 can see
   * it. Elsewhere the same idea: 50 m in from the 09 threshold, between the
   * runway and the taxiway, moved along until it is off every piece of
   * pavement and clear of the PAPI.
   */
  let windsock = null;
  {
    const wPref = kestrelShape ? 60 : Math.round((hw + (twyW - twyHalf)) / 2);
    const touchU = -L / 2 + 200;
    for (let d = 0; d <= L / 2 && !windsock; d += 10) {
      const u = -L / 2 + 50 + d;
      const r = F.rect(u - 3, u + 3, wPref - 3, wPref + 3);
      if (Math.abs(u - touchU) < 12) continue;
      if (runwayHit(r, 2) || pavement.some((p) => overlaps(r, p, 3)) || keepOutHit(r, false)) continue;
      if (!groundOk(r, 1.5, 1.5, 3)) continue;
      windsock = { x: F.x(u), z: F.z(wPref) };
    }
  }

  /* ---- the exported slots ---- */
  const slots = [];
  for (const st of stands) if (!st.occupant) slots.push(standSlot(st, elev));
  for (const h of hangars) if (!h.occupant) slots.push({ ...h.slot, y: elev });

  /* ---- every runway by name ---- */
  const runwayList = [{ id: 'main', cx: R.cx, cz: R.cz, length: L, halfWidth: hw, headingDeg: 90, idents: [`09${suffix[0]}`, `27${suffix[1]}`], extra: false }];
  if (r2) {
    const h2 = r2.headingDeg ?? 180;
    runwayList.push({ id: 'r2', cx: r2.cx, cz: r2.cz, length: r2.length, halfWidth: r2.halfWidth, headingDeg: h2, idents: [designatorFor(h2), designatorFor(h2 + 180)], extra: false });
  }
  for (const q of extraRunways) {
    runwayList.push({ id: q.id, cx: q.cx, cz: q.cz, length: q.length, halfWidth: q.halfWidth, headingDeg: 90, idents: q.idents, extra: true });
    // As a rectangle among the layout's runways, named, after the map's own.
    runways.push({ ...rect(q.cx - q.length / 2, q.cx + q.length / 2, q.cz - q.halfWidth, q.cz + q.halfWidth), ident: q.name, headingDeg: 90 });
  }
  for (const q of runwayList) q.name = q.idents.join('/');
  if (extraRunways.length) runways[0].ident = runwayList[0].name;

  let paveBox = null;
  for (const p of pavement) {
    if (!paveBox) paveBox = { x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 };
    else {
      paveBox.x0 = Math.min(paveBox.x0, p.x0);
      paveBox.x1 = Math.max(paveBox.x1, p.x1);
      paveBox.z0 = Math.min(paveBox.z0, p.z0);
      paveBox.z1 = Math.max(paveBox.z1, p.z1);
    }
  }

  // The box pavedIn() rejects on takes in the added runways (their rectangles are not in `pavement`).
  for (const q of extraRunways) {
    paveBox.x0 = Math.min(paveBox.x0, q.cx - q.length / 2 - 2);
    paveBox.x1 = Math.max(paveBox.x1, q.cx + q.length / 2 + 2);
    paveBox.z0 = Math.min(paveBox.z0, q.cz - q.halfWidth - 2);
    paveBox.z1 = Math.max(paveBox.z1, q.cz + q.halfWidth + 2);
  }

  return {
    key: keyOf(),
    mapId: MAP && MAP.id,
    cls,
    shape,
    // Code F taxiways (CODE_F): the field that offers the big jets their gates.
    codeF,
    military,
    kestrelShape,
    paveBox,
    elev,
    side,
    frame: F,
    bridges: T.bridges && !military,
    holdDist: T.holdDist,
    runway: { cx: R.cx, cz: R.cz, length: L, halfWidth: hw },
    runways,
    // The international field's own (see the header): empty everywhere else.
    runwayList,
    suffix,
    extraRunways,
    taxiways,
    links,
    rapidExits,
    holds,
    aprons,
    omitted,
    taxiway,
    connectors,
    crossings,
    apron: { rect: block.apron, u0: block.apU0, u1: block.apU1, w0: block.apW0, w1: block.apW1 },
    pavement,
    terminal: {
      rect: block.terminal,
      u0: block.termU0,
      u1: block.termU1,
      front: block.tFront,
      back: block.tBack,
      H: T.terminal.H,
      name: T.terminal.name,
      depth: T.terminal.depth,
    },
    tower: {
      x: F.x(block.towerU),
      z: F.z(block.towerW),
      u: block.towerU,
      w: block.towerW,
      size: T.tower.size,
      H: T.tower.H,
      kind: T.tower.kind,
      rect: block.tower,
    },
    stands,
    hangars,
    fire,
    fuel,
    carPark,
    parking,
    floods,
    signs,
    windsock,
    edgeStep: T.edgeStep,
    buildings,
    slots,
    /*
     * Stands and hangars the airport meant to fill but the world did not
     * draw — the detail level caps how many parked aeroplanes a laptop is
     * asked for, and 'low' draws none. apron.js fills this in as it builds;
     * parkingSlots() hands them to the traffic as free.
     */
    undrawn: new Set(),
    padDepth,
    dropped,
    shift: block.shift,
    shrink: block.shrink,
  };
}

function emptyLayout(cls, military, elev, R, dropped) {
  return {
    key: keyOf(), mapId: MAP && MAP.id, cls, shape: 'none', military, kestrelShape: false, paveBox: null, elev, side: -1,
    bridges: false, holdDist: 20,
    frame: new Frame(R.cx, R.cz, -1),
    runway: { cx: R.cx, cz: R.cz, length: R.length, halfWidth: R.halfWidth },
    runways: [], runwayList: [{ id: 'main', cx: R.cx, cz: R.cz, length: R.length, halfWidth: R.halfWidth, headingDeg: 90, idents: ['09', '27'], name: '09/27', extra: false }],
    suffix: ['', ''], extraRunways: [], taxiways: [], links: [], rapidExits: [], holds: [], aprons: [], omitted: [],
    taxiway: null, connectors: [], crossings: [], apron: null, pavement: [], terminal: null, tower: null,
    stands: [], hangars: [], fire: null, fuel: null, carPark: null, parking: hasParking(MAP), floods: [], signs: [], windsock: null, edgeStep: 30,
    buildings: [], slots: [], undrawn: new Set(), padDepth: 0, dropped, shift: 0, shrink: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

/**
 * True if (x, z) is on this airfield's made ground (not counting runways).
 *
 * Cheap enough for a wheel contact: one box round all the pavement rejects
 * everything off the airfield before any rectangle is looked at.
 */
export function onAirportPavement(x, z) {
  return pavedIn(airportLayout(), x, z);
}

/**
 * A world has been built round this layout (airport.js, first thing): hand
 * the wheels its made ground, and the landing checks its extra runways.
 *
 * terrain.js isPaved() knows Kestrel's taxiway by its coordinates, so without
 * this the taxiways and aprons of every other map roll like grass. A closure
 * over the layout, so the wheel test never asks airportLayout() anything.
 * The extra runways go where another field's runways go on the World Map
 * (terrain.js setOtherRunways: isOnAnyRunway, the landing grade, the
 * centreline error); features/world-preview.js sets the list again with the
 * other fields' in it.
 */
export function fieldBuilt(lay) {
  setPavedExtra((x, z) => pavedIn(lay, x, z));
  setOtherRunways(lay.extraRunways);
}

/* ------------------------------------------------------------------ */
/* Runway names                                                        */
/* ------------------------------------------------------------------ */

/**
 * The main runway's name for a direction: dir +1 the end you land on flying
 * east ("09", or "09L" at a field with a parallel), -1 the other ("27R").
 * `spoken`: "zero nine left". With `z` (where the aeroplane is), the name of
 * the parallel instead when that is the runway it is nearer. Everything that
 * names the loaded field's runway asks this.
 */
export function runwayName(dir = 1, spoken = false, z = null, lay = airportLayout()) {
  const i = dir > 0 ? 0 : 1;
  let sfx = (lay && lay.suffix && lay.suffix[i]) || '';
  const q = sfx && lay.extraRunways[0];
  if (q && z != null && Math.abs(z - q.cz) < Math.abs(z - lay.runway.cz)) sfx = sfx === 'L' ? 'R' : 'L';
  if (!spoken) return (i ? '27' : '09') + sfx;
  return (i ? 'two seven' : 'zero nine') + (sfx === 'L' ? ' left' : sfx === 'R' ? ' right' : '');
}

/**
 * A runway somebody else has already put into words — a mission's radio
 * script says "zero nine" on every map — as this field calls it: with its
 * letter where the main runway has a parallel, untouched everywhere else.
 */
export function spokenRunway(words, z = null) {
  const w = String(words || '');
  const dir = /^zero nine$/i.test(w) ? 1 : /^two seven$/i.test(w) ? -1 : 0;
  return dir && airportLayout().suffix[0] ? runwayName(dir, true, z) : words;
}

/**
 * A line of text that names the main runway the way the whole game does —
 * "Take off from runway 09", "RWY 27" — as this field calls it: "runway 09L"
 * where the runway has a parallel, the same string everywhere else. For the
 * places that show a mission's, the tutorial's or the menu's words.
 */
export function runwayText(text) {
  const sfx = airportLayout().suffix;
  if (!sfx[0] || typeof text !== 'string') return text;
  return text.replace(/\b(runway|rwy)(\s?)(09|27)\b(?![LRC/-])/gi, (m, a, sp, n) => `${a}${sp}${n}${n === '09' ? sfx[0] : sfx[1]}`);
}

/**
 * The runway numbers on this map: one per runway end, where it is painted,
 * which way it is read, and how big it is.
 *
 *   [{ text, x, z, headingDeg, len, wid, letter? }]
 *
 * `headingDeg` is the heading of an aeroplane LANDING over that number, and
 * the top of the digits points that way — so they read the right way up from
 * the approach, the only place anybody reads them from. The digits are the
 * real size (18 m long, 6 m wide each, the ICAO/FAA marking), laid just past
 * the threshold bars, and smaller only on a strip too short to fit them in
 * front of its aiming blocks.
 *
 * A runway with a parallel carries its letter under its number, nearer the
 * threshold, as a quad of its own (`letter: true`, text 'L' or 'R'); the
 * number moves in to make room. The numbers come first in the list, in the
 * order they always did (the main runway's two, the crosswind's two), then
 * the extra runways' numbers, then every letter.
 */
export function runwayDesignators() {
  const out = [];
  const letters = [];
  const add = (cx, cz, length, halfWidth, headingDeg, sfx) => {
    const fx = Math.sin((headingDeg * Math.PI) / 180);
    const fz = -Math.cos((headingDeg * Math.PI) / 180);
    // The runway texture's threshold bars end 6.3% of the length in from each
    // end and its aiming blocks start at 11.5%.
    const len = Math.max(9, Math.min(18, 0.052 * length - 6));
    const wid = Math.min(len * 0.83, halfWidth * 2 * 0.6);
    [[1, headingDeg], [-1, (headingDeg + 180) % 360]].forEach(([dir, hdg], i) => {
      // From the threshold you land over, in along the runway.
      // The letter is a quad the size of the number's, so its one glyph comes out the size of a digit.
      const letter = sfx && sfx[i];
      const s0 = length / 2 - (0.063 * length + 4);
      const s = s0 - (letter ? len + 5 : 0) - len / 2;
      out.push({ text: designatorFor(hdg), x: cx - dir * fx * s, z: cz - dir * fz * s, headingDeg: hdg, len, wid });
      if (letter) letters.push({ text: letter, x: cx - dir * fx * (s0 - len / 2), z: cz - dir * fz * (s0 - len / 2), headingDeg: hdg, len, wid, letter: true });
    });
  };
  const lay = airportLayout();
  const sfx = lay.suffix[0] ? lay.suffix : null;
  const r = AIRPORT.runway;
  add(r.cx, r.cz, r.length, r.halfWidth, AIRPORT.headingDeg ?? 90, sfx);
  if (AIRPORT.runway2) {
    const r2 = AIRPORT.runway2;
    add(r2.cx, r2.cz, r2.length, r2.halfWidth, r2.headingDeg ?? 180, null);
  }
  for (const q of lay.extraRunways) add(q.cx, q.cz, q.length, q.halfWidth, 90, [q.idents[0].slice(2), q.idents[1].slice(2)]);
  return out.concat(letters);
}

/** The same, against a layout you already hold. */
export function pavedIn(lay, x, z) {
  const b = lay && lay.paveBox;
  if (!b || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
  const p = lay.pavement;
  for (let i = 0; i < p.length; i++) if (inside(p[i], x, z)) return true;
  const e = lay.rapidExits;
  for (let i = 0; i < e.length; i++) if (onRapidExit(e[i], lay.frame, x, z)) return true;
  // The runways this layout added are its made ground too (terrain.js isPaved knows only the map's own two).
  const q = lay.extraRunways;
  for (let i = 0; i < q.length; i++) if (Math.abs(z - q[i].cz) <= q[i].halfWidth + 2 && Math.abs(x - q[i].cx) <= q[i].length / 2 + 2) return true;
  return false;
}

/** A stand, in the shape parkingSlots() hands out. */
export function standSlot(st, elev) {
  return {
    id: st.id,
    kind: 'stand',
    x: st.x,
    y: elev,
    z: st.z,
    headingDeg: st.headingDeg,
    maxSpan: st.maxSpan,
    maxLength: standMaxLength(st),
    noseX: st.noseX,
    noseZ: st.noseZ,
    bridge: st.bridge,
    size: st.size,
  };
}

/**
 * Is there an aeroplane of the airport's own on this stand? Drawn, or meant
 * to be and not yet built. One the detail level left out is not there.
 */
export function standTaken(st) {
  if (!st) return false;
  if (st.parked) return true;
  return !!st.occupant && !(memo && memo.undrawn.has(st));
}

/** The stand whose box contains (x, z), or null. */
export function standAt(x, z, margin = 0) {
  const lay = airportLayout();
  for (const s of lay.stands) if (inside(s.box, x, z, margin)) return s;
  return null;
}

/**
 * Where the nose of a parked aeroplane stops: 1.5 m short of the stand's nose
 * line, which puts the nose wheel of everything on the roster on or just
 * behind the painted stop bar (3 m short of the line). The airport's own
 * aeroplanes are parked to this, and the docking board counts down to it.
 */
export const NOSE_STOP = 1.5;

/**
 * The stand an aeroplane is pulling onto, for the docking board.
 *
 * (noseX, noseZ) is the tip of its nose. It counts as on a stand's lead-in
 * when it is inside that stand's column of apron, between the taxi lane and
 * twelve metres past the stop, pointing into the stand within 40 degrees.
 * Twelve, because an aeroplane can roll well past and cannot back out: it
 * has to go on being on its stand, so it can be told so and pushed back.
 *
 * Returns { stand, toGo, lateral } — metres still to roll to the stop (goes
 * negative past it), and metres off the lead-in line, positive to the pilot's
 * right — or null. Writes into `out` so the frame loop allocates nothing.
 */
export function standApproach(noseX, noseZ, headingDeg, out = {}) {
  const lay = airportLayout();
  if (!lay.apron || !lay.stands.length) return null;
  const F = lay.frame;
  const u = noseX - F.cx;
  const w = (noseZ - F.cz) * F.side;
  if (w < lay.apron.w0 - 4 || w > lay.apron.w1 + 14) return null;
  for (let i = 0; i < lay.stands.length; i++) {
    const st = lay.stands[i];
    const du = u - st.u;
    if (Math.abs(du) > st.pitch / 2) continue;
    if (w > st.noseW + 12) continue;
    const dh = Math.abs((((headingDeg - st.headingDeg) % 360) + 540) % 360 - 180);
    if (dh > 40) continue;
    out.stand = st;
    out.toGo = st.noseW - NOSE_STOP - w;
    // Facing +w, the pilot's right is +u on a north apron (side -1) and -u
    // on a south one.
    out.lateral = -F.side * du;
    return out;
  }
  return null;
}

export { rect as layoutRect, overlaps as rectsOverlap, inside as rectContains };
