/**
 * SIGNAL ZERO — CHAPTER 5: THE BRIDGE
 * Gateway International · 14:00 · gusty over the strait · Skyhook H-3 · about 7 min
 *
 * The flight case and the fragments are due at Gateway's cargo terminal, for
 * the police and for Priya's paper. A Thornefield truck carrying "custody
 * papers" has signed them out ten minutes before Lark lands; Priya, in the
 * left seat, says the papers are fake. The truck is on Airport Way. The police
 * need eyes: keep it in sight, call it at each marked junction, beat it to the
 * right end of the tunnel under the runway, and hold over Gateway Bridge while
 * the units box it in. The driver climbs down with his hands up. It is Cole.
 *
 * BUILT ON (story-bible.md §6, chapter 5):
 *   - the Gateway map as it is: the field, the island's flat farmland and
 *     Gateway Bridge (world/features.js buildBridge: the deck at 56 m, the
 *     towers, the ramps, the obstacles that make it solid);
 *   - the game's own road look: world/roads.js roadRibbon lays this chapter's
 *     roads on the drawn ground with the asphalt texture, the verges, the
 *     lines and the junction pads every map's network has, then conforms them
 *     to the terrain mesh exactly as a car job does;
 *   - the police car and its soft light bars (features/events/vehicles.js
 *     createPoliceCar / flashPolice, which obey Reduce flashing), and the light
 *     column over a junction (createPillar);
 *   - the people (staff/person.js walkers: Cole on the deck, hands up);
 *   - the Thornefield mark (story/brands.js), the letterbox, cards and
 *     dialogue (story/cinema.js).
 *
 * NEW HERE:
 *   - the CHASE ROUTE: a route of rounded waypoints (roads drawn from it, the
 *     truck driven along it), with a tunnel under runway 09/27 that has two
 *     ends — north for the bridge, west for the ferry;
 *   - the SIGHT METER: fills while the truck is in sight, drains while it is
 *     not; empty, the police have lost it (the one fail);
 *   - the CALL: SPACE, or the CALL button on a touch screen, at each marked
 *     junction while the truck is in sight;
 *   - the box-in on the bridge: two units behind it, two from Harbour City.
 *
 * One beat, one flight. Checkpoints (the bible's): lift-off · first sighting ·
 * the interchange · the tunnel · out of the tunnel · the bridge · boxed in,
 * and every long step rolls a save every 30 s — never more than about a
 * minute apart.
 */

import * as THREE from '../vendor/three.module.js';
import { heightAt } from '../world/terrain.js';
import { roadRibbon } from '../world/roads.js';
import { asphaltTexture, asphaltNormal } from '../render/textures.js';
import { createPoliceCar, flashPolice, createPillar } from '../features/events/vehicles.js';
import { createPerson, posePerson, disposePerson } from '../features/staff/person.js';
import { skip as skipCinema, cinemaState } from './cinema.js';
import { isKey, playerClaimed, keyName } from '../flight/input.js';
import { extLayer } from '../game/extensions.js';
import { LINES } from './script.js';
import { decalTexture, THORNEFIELD, paintThornefield } from './brands.js';

/* ====================================================================== */
/* the place                                                               */
/* ====================================================================== */

/*
 * Measured on Gateway's height field (2026-11-28): the island is a flat plain
 * 32-43 m up from z −3250 to 2000; runway 09/27 lies along z 0 from x −1900 to
 * 1900; Gateway Bridge runs north along x 100 from its south ramp at z −3250
 * (on land), level at 56 m over the strait between z −3460 and −4720. Every
 * leg of the route below was walked at 10 m for obstacles and water.
 */
export const PLACE = {
  /** Gateway Field Pad, north of the runway: where Lark lands with Priya, and lifts off. */
  pad: { x: -520, z: -150 },
  /** The cargo gatehouse at the east end of Airport Way (File 05). */
  gate: { x: 1850, z: 668 },
  /** The tunnel under the runway's west end: in from the south, out north (the bridge) or west (the ferry). */
  portalS: { x: -1750, z: 320 },
  portalN: { x: -1750, z: -320 },
  portalW: { x: -2300, z: -260 },
  /** Between the two ends, north of the runway: the arrow while the truck is under it. */
  tunnelMid: { x: -2020, z: -330 },
  /** Gateway Bridge (world/features.js reports the same numbers; these are the fall-back). */
  bridge: { x: 100, south: -3250, north: -4950, deckY: 56, rampSouth: -3460, rampNorth: -4720, towers: [-4450, -3730], halfW: 13 },
  /** Where the box-in stops it: mid-deck, short of the north tower. */
  stopZ: -4010,
  /** The lane it drives in (northbound keeps right: +x). */
  laneX: 104,
};

/** Airport Way: the cargo gate, west past the terminal road (junction one), to the tunnel's south end. */
export const ROUTE_A = [[1850, 640], [1000, 650], [300, 650], [-600, 640], [-1300, 620], [-1650, 520], [-1750, 380], [-1750, 320]];
/** The bridge road: out of the tunnel's north end, north-east across the farmland to the bridge (junction three). */
export const ROUTE_B = [[-1750, -320], [-1750, -650], [-1480, -1290], [-900, -2000], [-300, -2600], [60, -2950], [100, -3150], [104, -3250]];
/** The ferry road: out of the west end, round to join the bridge road (the wrong guess). */
export const ROUTE_C = [[-2300, -260], [-2450, -700], [-2100, -1200], [-1560, -1250]];
/** The terminal road: north from junction one (only to make it a junction). */
export const ROUTE_T = [[300, 650], [300, 380]];
/** On the deck: from the south ramp to the stop. */
const ROUTE_D = [[104, -3250], [104, -3600], [104, PLACE.stopZ - 60]];

export const JUNCTIONS = [
  { id: 'j1', name: 'Junction one', x: 300, z: 650 },
  { id: 'j2', name: 'the tunnel', x: PLACE.portalS.x, z: PLACE.portalS.z + 40 },
  { id: 'j3', name: 'the bridge approach', x: 60, z: -2950 },
];

/** What each difficulty changes (story-bible.md §7). Tuned with the robot pilot (story-ch05.browser.js). */
export const DIFF = {
  story: { speed: 19, sight: 700, drain: 34, fill: 4, window: 150, hold: 6 },
  pilot: { speed: 22, sight: 560, drain: 24, fill: 5, window: 110, hold: 8 },
  ace: { speed: 25, sight: 440, drain: 16, fill: 6, window: 80, hold: 10 },
};
/** Seconds the truck waits at the gate if you never lift (it is already signed out; it is not waiting long). */
const WAIT_MAX = 20;
const TUNNEL_SLOW = 0.72;
const DECEL = 2.4;
const PRIYA_KG = 70;
/** Silver: never out of sight for more than this, all told. */
export const SILVER_UNSEEN = 8;
/** Within this of an exit when the truck comes out: you guessed it. */
export const EXIT_REACH = 320;

/* ====================================================================== */
/* the route as geometry                                                   */
/* ====================================================================== */

/** The corners rounded off (a quadratic fillet of radius r at each), sampled every `step` metres. */
export function roundRoute(pts, r = 110, step = 8) {
  if (pts.length < 3) return densify(pts, step);
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const [cx, cz] = pts[i + 1];
    const lab = Math.hypot(ax - bx, az - bz);
    const lbc = Math.hypot(cx - bx, cz - bz);
    const k1 = Math.min(r, lab * 0.45) / (lab || 1);
    const k2 = Math.min(r, lbc * 0.45) / (lbc || 1);
    const p1 = [bx + (ax - bx) * k1, bz + (az - bz) * k1];
    const p2 = [bx + (cx - bx) * k2, bz + (cz - bz) * k2];
    out.push(p1);
    for (let t = 0.125; t < 1; t += 0.125) {
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * bx + t * t * p2[0], u * u * p1[1] + 2 * u * t * bz + t * t * p2[1]]);
    }
    out.push(p2);
  }
  out.push(pts[pts.length - 1]);
  return densify(out, step);
}

function densify(pts, step) {
  const out = [pts[0].slice()];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.5);
}

/** A path: points, running lengths, and a point-and-heading at any distance along it. */
export function makePath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[cum.length - 1];
  let hint = 0;
  return {
    pts,
    cum,
    len,
    /** {x, z, hdg} at s metres along (clamped). */
    at(s, out = { x: 0, z: 0, hdg: 0 }) {
      const d = Math.max(0, Math.min(len, s));
      if (hint >= cum.length - 1 || cum[hint] > d) hint = 0;
      while (hint < cum.length - 2 && cum[hint + 1] < d) hint++;
      const i = hint;
      const seg = cum[i + 1] - cum[i] || 1;
      const t = (d - cum[i]) / seg;
      const a = pts[i];
      const b = pts[i + 1] || a;
      out.x = a[0] + (b[0] - a[0]) * t;
      out.z = a[1] + (b[1] - a[1]) * t;
      out.hdg = ((Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI + 360) % 360;
      return out;
    },
    /** Metres along the path of the nearest point to (x, z). */
    nearestS(x, z) {
      let best = Infinity;
      let bs = 0;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1];
        const [bx, bz] = pts[i];
        const ex = bx - ax;
        const ez = bz - az;
        const l2 = ex * ex + ez * ez || 1;
        let t = ((x - ax) * ex + (z - az) * ez) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + ex * t - x, az + ez * t - z);
        if (d < best) {
          best = d;
          bs = cum[i - 1] + t * (cum[i] - cum[i - 1]);
        }
      }
      return bs;
    },
  };
}

/*
 * The truck's whole drive: Airport Way, the tunnel (straight, portal to
 * portal, and hidden), the bridge road, and onto the deck. Built once.
 */
const A_PTS = roundRoute(ROUTE_A);
const B_PTS = roundRoute(ROUTE_B);
const TUN_PTS = densify([ROUTE_A[ROUTE_A.length - 1], ROUTE_B[0]], 8);
const D_PTS = densify(ROUTE_D, 8);
export const DRIVE = makePath([...A_PTS, ...TUN_PTS.slice(1), ...B_PTS.slice(1), ...D_PTS.slice(1)]);
const A_LEN = makePath(A_PTS).len;
const TUN_LEN = makePath(TUN_PTS).len;
const B_LEN = makePath(B_PTS).len;
/** Metres along the drive where the tunnel begins and ends, and where the box-in stops it. */
export const S_TUNNEL_IN = A_LEN;
export const S_TUNNEL_OUT = A_LEN + TUN_LEN;
export const S_DECK = A_LEN + TUN_LEN + B_LEN;
export const S_STOP = DRIVE.nearestS(PLACE.laneX, PLACE.stopZ);
/** Each junction's distance along the drive. */
export const S_JUNCTION = JUNCTIONS.map((j) => DRIVE.nearestS(j.x, j.z));

/** The deck's height at z (the level span, the ramps), or null off the bridge. */
export function deckY(x, z, b = PLACE.bridge) {
  if (Math.abs(x - b.x) > b.halfW || z > b.south || z < b.north) return null;
  const g = Math.max(0, safeHeight(x, z));
  const lerp = (a, c, t) => a + (c - a) * t;
  const sm = (e0, e1, v) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  let y = b.deckY;
  if (z > b.rampSouth) y = lerp(b.deckY, g + 0.6, sm(b.rampSouth, b.south, z));
  else if (z < b.rampNorth) y = lerp(g + 0.6, b.deckY, sm(b.north, b.rampNorth, z));
  return Math.max(y, g + 0.6);
}

function safeHeight(x, z) {
  const h = heightAt(x, z);
  return Number.isFinite(h) ? h : 0;
}

/** Where a wheel stands: the bridge deck, or the road on the ground. */
export function surfaceY(x, z) {
  const d = deckY(x, z);
  return d != null ? d : Math.max(0, safeHeight(x, z)) + 0.28;
}

/* ====================================================================== */
/* the chapter's live state                                                */
/* ====================================================================== */

const K = {
  api: null,
  diff: DIFF.pilot,
  t: 0,
  timeline: [],
  said: {},
  props: null,
  truck: null, // { group, s, v, doors }
  police: [], // { group, kind: 'tail' | 'block', s | z, on }
  cole: null,
  sighted: false,
  sightedAt: null,
  meter: 1,
  unseenT: 0,
  seen: false,
  calls: [false, false, false],
  callMissed: [false, false, false],
  exitGuess: null, // 'north' | 'west' | null
  rightExit: false,
  emergedAt: null,
  bridgeRun: false,
  underDeck: false,
  fileFound: false,
  stopped: false,
  holdT: 0,
  blockOn: false,
  tailOn: false,
  waitT: 0,
  moving: false,
  tapBtn: null,
  trackT: 0,
  sceneOn: false,
  lastSeenT: 0,
  v: new THREE.Vector3(),
  q: { x: 0, z: 0, hdg: 0 },
};

const dist2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function later(at, what) {
  K.timeline.push({ at, what, done: false });
}

function runTimeline() {
  for (const e of K.timeline) {
    if (e.done || K.t < e.at) continue;
    e.done = true;
    if (typeof e.what === 'function') e.what();
    else sayOnce(e.what);
  }
}

function sayOnce(id) {
  if (K.said[id]) return;
  K.said[id] = true;
  K.api.say(id);
}

/** Metres of air under the skids (the heli's own radar reading). */
function skids(ac) {
  const R = ac.rotor;
  if (R && Number.isFinite(R.heightAbove)) return R.heightAbove;
  return ac.pos.y - Math.max(0, safeHeight(ac.pos.x, ac.pos.z)) - 1.69;
}

/** "press SPACE" at a keyboard, "tap CALL" on a touch screen. */
function callWord(sim) {
  return sim && sim.touch ? 'tap CALL' : `press ${keyName('storyPhoto') || 'SPACE'}`;
}

/* ====================================================================== */
/* the props: roads, portals, the gatehouse, junction columns               */
/* ====================================================================== */

function road(name, pts) {
  return { name, halfWidth: 9, blend: 0, path: pts.map((p) => [p[0], p[1]]) };
}

function addProps(sim) {
  clearProps();
  const scene = sim.scene;
  const group = new THREE.Group();
  group.name = 'story:ch05-set';
  scene.add(group);
  const own = []; // geometries and materials this set made (never the shared textures)
  let ribbon = null;
  try {
    ribbon = roadRibbon(THREE, [road('Airport Way', A_PTS), road('Bridge Road', B_PTS), road('Ferry Road', roundRoute(ROUTE_C)), road('Terminal Road', densify(ROUTE_T, 8))], { tex: asphaltTexture(), nrm: asphaltNormal(), lift: 0.25 });
    if (ribbon) {
      ribbon.name = 'story:ch05-roads';
      if (ribbon.userData.conform && sim.terrain) ribbon.userData.conform(sim.terrain);
      group.add(ribbon);
    }
  } catch (e) {
    console.warn('[story] the chase roads could not be laid; the truck drives the plain', e);
  }
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a59b, roughness: 0.95 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x07090c });
  const box = new THREE.BoxGeometry(1, 1, 1);
  own.push(concrete, dark, box);
  // A portal: a concrete headwall across the road with a dark mouth, and wing walls.
  const portal = (p, facingDeg) => {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(box, concrete);
    wall.scale.set(22, 8.5, 2.2);
    wall.position.y = 4.25;
    const mouth = new THREE.Mesh(box, dark);
    mouth.scale.set(12, 6.2, 2.4);
    mouth.position.set(0, 3.1, -0.15);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(box, concrete);
      w.scale.set(1.4, 4.5, 16);
      w.position.set(side * 10.3, 2.25, 8);
      g.add(w);
    }
    g.add(wall, mouth);
    g.position.set(p.x, Math.max(0, safeHeight(p.x, p.z)), p.z);
    g.rotation.y = (-facingDeg * Math.PI) / 180;
    group.add(g);
    return g;
  };
  // Facing out along the road away from the tunnel: the south end faces south, the north north, the west west.
  portal(PLACE.portalS, 180);
  portal(PLACE.portalN, 0);
  portal(PLACE.portalW, 290);
  // The cargo gatehouse: a booth and a striped barrier beside the start of Airport Way.
  const gate = new THREE.Group();
  const booth = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.8 }));
  booth.scale.set(3, 2.8, 3);
  booth.position.y = 1.4;
  const roof = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x2f4a63, roughness: 0.7 }));
  roof.scale.set(3.6, 0.3, 3.6);
  roof.position.y = 2.95;
  const bar = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xd8342a, roughness: 0.6 }));
  bar.scale.set(0.25, 0.25, 7.5);
  bar.position.set(-2, 1.1, -4.2);
  own.push(booth.material, roof.material, bar.material);
  gate.add(booth, roof, bar);
  gate.position.set(PLACE.gate.x, Math.max(0, safeHeight(PLACE.gate.x, PLACE.gate.z)), PLACE.gate.z);
  group.add(gate);
  // A column of light over each marked junction (the same soft column the taxi guidance uses).
  const columns = JUNCTIONS.map((j) => {
    const c = createPillar();
    c.position.set(j.x, Math.max(0, safeHeight(j.x, j.z)) + 55, j.z);
    c.scale.set(0.7, 1, 0.7);
    group.add(c);
    return c;
  });
  // The exits, while the truck is under the runway.
  const exits = [PLACE.portalN, PLACE.portalW].map((p) => {
    const c = createPillar();
    c.position.set(p.x, Math.max(0, safeHeight(p.x, p.z)) + 55, p.z);
    c.scale.set(0.7, 1, 0.7);
    c.visible = false;
    group.add(c);
    return c;
  });
  K.props = {
    group,
    columns,
    exits,
    dispose() {
      if (group.parent) group.parent.remove(group);
      if (ribbon) {
        ribbon.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of mats) m.dispose(); // the materials are the ribbon's own; the textures are shared and stay
        });
      }
      for (const x of own) x.dispose();
    },
  };
  return K.props;
}

function clearProps() {
  if (K.props) {
    try {
      K.props.dispose();
    } catch (e) {
      /* gone */
    }
  }
  K.props = null;
  disposeTruck();
  disposePolice();
  disposeCole();
}

/* ====================================================================== */
/* the truck                                                               */
/* ====================================================================== */

/** A blue box truck, nose along -Z, with the Thornefield mark on both sides of the box and two rear doors that open. */
function buildTruck() {
  const g = new THREE.Group();
  g.name = 'story:thornefield-truck';
  const mats = [];
  const geos = [];
  const M = (o) => {
    const m = new THREE.MeshStandardMaterial(o);
    mats.push(m);
    return m;
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const wheel = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 14);
  wheel.rotateZ(Math.PI / 2);
  geos.push(box, wheel);
  const blue = M({ color: 0x2c5f9e, roughness: 0.55, metalness: 0.2 });
  const glass = M({ color: 0x1b2430, roughness: 0.2, metalness: 0.5 });
  const tyre = M({ color: 0x18191b, roughness: 0.9 });
  const steel = M({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.4 });
  const tex = decalTexture(512, 192, (c, W, H) => {
    c.fillStyle = '#2c5f9e';
    c.fillRect(0, 0, W, H);
    c.fillStyle = THORNEFIELD.teal;
    c.fillRect(0, H * 0.8, W, H * 0.08);
    paintThornefield(c, W * 0.12, H * 0.42, H * 0.2, { ink: '#f4f6f8' });
  });
  const marked = M({ color: 0xffffff, map: tex, roughness: 0.6, metalness: 0.15 });
  const part = (geo, mat, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  // The cab at the front, the box behind.
  part(box, blue, 2.4, 2.2, 2.2, 0, 1.75, -3.4);
  part(box, glass, 2.2, 0.9, 0.06, 0, 2.3, -4.52);
  part(box, steel, 2.45, 0.35, 0.3, 0, 0.75, -4.55);
  // The box: +x, -x faces carry the mark; the rest plain blue.
  const body = new THREE.Mesh(box, [marked, marked, blue, blue, blue, blue]);
  body.scale.set(2.55, 3.0, 6.6);
  body.position.set(0, 2.25, 0.85);
  body.castShadow = true;
  g.add(body);
  part(box, steel, 2.5, 0.25, 7.8, 0, 0.62, 0.2);
  for (const [x, z] of [[-1.05, -3.3], [1.05, -3.3], [-1.05, 2.4], [1.05, 2.4], [-1.05, 3.4], [1.05, 3.4]]) part(wheel, tyre, 1, 1, 1, x, 0.52, z);
  // The rear doors, hinged at each side of the box's back.
  const doors = [];
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * 1.27, 2.25, 4.16);
    const d = new THREE.Mesh(box, blue);
    d.scale.set(1.26, 2.9, 0.06);
    d.position.set(-side * 0.63, 0, 0);
    hinge.add(d);
    g.add(hinge);
    doors.push({ hinge, side });
  }
  // Inside: the flight case (grey, the teal band) and three dark fragments.
  const caseTex = decalTexture(256, 128, (c, W, H) => {
    c.fillStyle = THORNEFIELD.grey;
    c.fillRect(0, 0, W, H);
    c.fillStyle = THORNEFIELD.teal;
    c.fillRect(0, H * 0.78, W, H * 0.1);
  });
  const caseMat = M({ color: 0xffffff, map: caseTex, roughness: 0.6, metalness: 0.25 });
  part(box, caseMat, 1.4, 0.6, 0.8, 0.3, 1.1, 3.2);
  const scorched = M({ color: 0x2a2624, roughness: 0.95 });
  part(box, scorched, 0.9, 0.5, 1.6, -0.6, 1.05, 2.6);
  part(box, scorched, 0.5, 0.35, 0.7, -0.5, 1.45, 3.4);
  part(box, M({ color: 0xff7a1a, roughness: 0.7 }), 0.7, 0.08, 0.5, -0.55, 1.33, 2.4); // a scrap of Kittiwake orange
  return {
    group: g,
    doors,
    dispose() {
      if (g.parent) g.parent.remove(g);
      for (const m of mats) m.dispose();
      for (const x of geos) x.dispose();
      if (tex) tex.dispose();
      if (caseTex) caseTex.dispose();
    },
  };
}

function spawnTruck(sim, s = 0) {
  disposeTruck();
  try {
    const t = buildTruck();
    sim.scene.add(t.group);
    K.truck = { ...t, s, v: 0 };
    placeTruck();
  } catch (e) {
    console.warn('[story] the truck could not be built', e);
    K.truck = null;
  }
}

function disposeTruck() {
  if (K.truck) {
    try {
      K.truck.dispose();
    } catch (e) {
      /* gone */
    }
  }
  K.truck = null;
}

/** Put a vehicle on the drive at s, nose along it, sat on the road or the deck and pitched with it. */
function placeOn(group, s, xOff = 0) {
  const q = DRIVE.at(s, K.q);
  const h = (q.hdg * Math.PI) / 180;
  const x = q.x + Math.cos(h) * xOff;
  const z = q.z + Math.sin(h) * xOff;
  const yF = surfaceY(x + Math.sin(h) * 3, z - Math.cos(h) * 3);
  const yB = surfaceY(x - Math.sin(h) * 3, z + Math.cos(h) * 3);
  group.position.set(x, (yF + yB) / 2, z);
  group.rotation.set(0, 0, 0);
  group.rotation.order = 'YXZ';
  group.rotation.y = -h;
  group.rotation.x = Math.atan2(yF - yB, 6);
}

function placeTruck() {
  const T = K.truck;
  if (!T) return;
  placeOn(T.group, T.s);
  T.group.visible = !inTunnel(T.s);
}

export function inTunnel(s) {
  return s > S_TUNNEL_IN + 2 && s < S_TUNNEL_OUT - 2;
}

/** The truck's speed for this stretch: the difficulty's pace, slower under the runway, braking to the box-in. */
export function truckWant(s, diff = DIFF.pilot) {
  let want = diff.speed;
  if (s > S_TUNNEL_IN - 30 && s < S_TUNNEL_OUT + 20) want *= TUNNEL_SLOW;
  const toStop = S_STOP - s;
  if (toStop < 400) want = Math.min(want, Math.sqrt(Math.max(0, 2 * DECEL * toStop)));
  return want;
}

function tickTruck(dt) {
  const T = K.truck;
  if (!T || K.stopped) return;
  if (!K.moving) {
    K.waitT += dt;
    const ac = K.api.sim.aircraft;
    // Already signed out and on its way: it pulls away as you lift, or after a short wait anyway.
    if ((ac && !ac.onGround && skids(ac) > 4) || K.waitT > WAIT_MAX) K.moving = true;
    else return;
  }
  const want = truckWant(T.s, K.diff);
  T.v += Math.max(-DECEL * 1.5 * dt, Math.min(2.2 * dt, want - T.v));
  T.s += Math.max(0, T.v) * dt;
  if (T.s >= S_STOP - 0.4) {
    T.s = S_STOP;
    T.v = 0;
    K.stopped = true;
  }
  placeTruck();
}

/* ====================================================================== */
/* the police                                                              */
/* ====================================================================== */

function makePolice(sim) {
  try {
    const g = createPoliceCar();
    g.name = 'story:police';
    sim.scene.add(g);
    return g;
  } catch (e) {
    return null;
  }
}

function disposePolice() {
  for (const p of K.police) if (p.group && p.group.parent) p.group.parent.remove(p.group); // shared geometry and materials: not disposed
  K.police = [];
  K.tailOn = false;
  K.blockOn = false;
}

/** Two units pull out at junction one and follow it in. */
function startTail(sim, atS = S_JUNCTION[0]) {
  if (K.tailOn) return;
  K.tailOn = true;
  [55, 95].forEach((gap, i) => {
    const g = makePolice(sim);
    if (g) K.police.push({ group: g, kind: 'tail', gap, s: Math.max(0, atS - i * 14), v: 0 });
  });
}

/** Two units come south off the Harbour City end and stop across the deck in front of it. */
function startBlock(sim) {
  if (K.blockOn) return;
  K.blockOn = true;
  [[96, PLACE.stopZ - 16, 30], [106, PLACE.stopZ - 24, -35]].forEach(([x, stopAt, turn], i) => {
    const g = makePolice(sim);
    if (g) K.police.push({ group: g, kind: 'block', x, z: PLACE.bridge.north + 120 + i * 30, stopAt, turn, v: 0 });
  });
}

function tickPolice(dt) {
  if (!K.police.length) return;
  flashPolice(K.t);
  const T = K.truck;
  for (const p of K.police) {
    if (p.kind === 'tail' && T) {
      const want = T.s - p.gap;
      const v = Math.max(0, Math.min(K.diff.speed * 1.35, (want - p.s) * 0.6 + T.v));
      p.v += (v - p.v) * Math.min(1, dt * 2);
      p.s = Math.min(want, p.s + p.v * dt);
      placeOn(p.group, Math.max(0, p.s), p.gap > 70 ? -3 : 3);
      p.group.visible = !inTunnel(p.s);
    } else if (p.kind === 'block') {
      const left = p.z - p.stopAt;
      const want = left > 0 ? Math.min(20, Math.sqrt(2 * 3 * Math.max(0, left))) : 0;
      p.v += (want - p.v) * Math.min(1, dt * 2);
      p.z = Math.max(p.stopAt, p.z - p.v * dt);
      const y = surfaceY(p.x, p.z);
      p.group.position.set(p.x, y, p.z);
      // Facing south down the deck, turning across it as it stops.
      const k = left < 25 ? 1 - Math.max(0, left) / 25 : 0;
      p.group.rotation.set(0, Math.PI + (p.turn * k * Math.PI) / 180, 0);
    }
  }
}

/* ====================================================================== */
/* the touch button                                                        */
/* ====================================================================== */

function tapButton() {
  if (K.tapBtn) return K.tapBtn;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sz-tapphoto';
  b.textContent = 'CALL';
  Object.assign(b.style, {
    position: 'fixed', right: '18px', bottom: '34%', zIndex: 31, pointerEvents: 'auto', display: 'none',
    padding: '14px 18px', borderRadius: '999px', border: '2px solid #ffbf47', background: 'rgba(6,10,18,0.8)', color: '#ffd98a',
    font: '800 14px/1 var(--font, sans-serif)', letterSpacing: '0.16em', cursor: 'pointer',
  });
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    call(K.api.sim);
  });
  extLayer().appendChild(b);
  K.tapBtn = b;
  return b;
}

/* ====================================================================== */
/* the rules                                                               */
/* ====================================================================== */

/** Is the truck in sight from the helicopter? (Not under the runway, and close enough to see.) */
export function inSight(ac, truck, range = DIFF.pilot.sight) {
  if (!ac || !truck || inTunnel(truck.s)) return false;
  const p = truck.group.position;
  return Math.hypot(ac.pos.x - p.x, ac.pos.y - p.y, ac.pos.z - p.z) <= range;
}

/** The sight meter: fills while seen, drains while not (never during the tunnel, never before the first sighting). */
export function meterStep(meter, { seen, counting, dt }, diff = DIFF.pilot) {
  if (seen) return Math.min(1, meter + dt / diff.fill);
  if (!counting) return meter;
  return Math.max(0, meter - dt / diff.drain);
}

/** Which junction's call window is open for a truck at s (index, or -1). */
export function callWindow(s, calls = [false, false, false], diff = DIFF.pilot) {
  for (let i = 0; i < S_JUNCTION.length; i++) {
    if (calls[i]) continue;
    if (s > S_JUNCTION[i] - diff.window && s < S_JUNCTION[i] + diff.window) return i;
  }
  return -1;
}

function call(sim) {
  const T = K.truck;
  if (!T || K.sceneOn) return false;
  const r = sim.runner;
  if (!r || !r.step || !['junction1', 'to-tunnel', 'tunnel', 'bridge'].includes(r.step.id)) return false;
  const i = callWindow(T.s, K.calls, K.diff);
  if (i < 0) {
    K.api.notify('No junction to call yet — the next one has a column of light over it.', 'info', 2.2);
    return true;
  }
  if (!K.seen && !(i === 1 && inTunnel(T.s))) {
    K.api.notify('You cannot see it — get it in sight first, then call it.', 'warn', 2.2);
    return true;
  }
  K.calls[i] = true;
  K.api.lowerThird(`CALLED · ${JUNCTIONS[i].name.toUpperCase()}`, 2.4);
  if (i === 0) {
    sayOnce('c5-lark-call1');
    later(K.t + 3, 'c5-police-2');
  } else if (i === 1) sayOnce('c5-lark-call2');
  else {
    sayOnce('c5-lark-call3');
    later(K.t + 3, 'c5-police-4');
  }
  if (K.props && K.props.columns[i]) K.props.columns[i].visible = false;
  return true;
}

/* ====================================================================== */
/* the beat                                                                */
/* ====================================================================== */

const PAD_SPAWN = {
  get pos() {
    return new THREE.Vector3(PLACE.pad.x, 0, PLACE.pad.z);
  },
  headingDeg: 150,
};

const _tgt = new THREE.Vector3();
function truckTarget() {
  const T = K.truck;
  if (!T) return _tgt.set(PLACE.gate.x, 60, PLACE.gate.z);
  if (inTunnel(T.s)) return _tgt.set(PLACE.tunnelMid.x, safeHeight(PLACE.tunnelMid.x, PLACE.tunnelMid.z) + 60, PLACE.tunnelMid.z);
  const p = T.group.position;
  return _tgt.set(p.x, p.y + 25, p.z);
}

export const CHASE = {
  id: 'story-ch05-chase',
  name: 'The Bridge',
  short: 'Chapter 5 — the chase',
  game: 'story',
  hidden: true,
  difficulty: 'Medium',
  icon: '🚚',
  category: 'story',
  map: 'gateway',
  aircraft: 'harrier',
  blurb: 'Signal Zero, chapter 5.',
  weather: { time: 'day', condition: 'clear', windSpeedKts: 16, windDirDeg: 250 },
  spawn: PAD_SPAWN,
  startLabel: 'Lift-off',
  onStart(ctx) {
    enterChase(ctx);
  },
  tick(ctx, dt) {
    tickChase(ctx, dt);
  },
  failIf() {
    if (K.sighted && K.meter <= 0 && !K.stopped) return LINES['c5-fail-lost'].text;
    return null;
  },
  steps: [
    {
      id: 'find',
      text: 'Lift off and find the blue Thornefield truck on Airport Way. The arrow points at it.',
      get hint() {
        return `Hold ${keyName('heliUp')} to lift, then ${keyName('heliForward')} to fly at the arrow.`;
      },
      hintEvery: 30,
      rolling: true,
      checkpoint: 'First sighting',
      targetLabel: 'The truck',
      target: () => truckTarget(),
      check: () => K.sighted,
    },
    {
      id: 'junction1',
      get text() {
        return `Keep it in sight. Call its position at junction one — ${callWord(K.api && K.api.sim)} under the column of light.`;
      },
      hint: 'Stay behind it and a little high. The meter on the right drains while you cannot see it.',
      hintEvery: 30,
      rolling: true,
      checkpoint: 'The interchange',
      targetLabel: 'The truck',
      target: () => truckTarget(),
      check: () => !!K.truck && K.truck.s > S_JUNCTION[0] + K.diff.window,
    },
    {
      id: 'to-tunnel',
      get text() {
        return `Keep it in sight to the tunnel under the runway, and call it there — ${callWord(K.api && K.api.sim)}.`;
      },
      hint: 'It is heading west along Airport Way.',
      hintEvery: 30,
      rolling: true,
      checkpoint: 'The tunnel',
      targetLabel: 'The truck',
      target: () => truckTarget(),
      check: () => !!K.truck && K.truck.s > S_TUNNEL_IN + 4,
    },
    {
      id: 'tunnel',
      text: 'It has gone into the tunnel under the runway. Two ways out — beat it to the right one.',
      hint: 'The exits have columns of light: north for the bridge, west for the ferry. Where are the papers going?',
      hintEvery: 25,
      rolling: true,
      checkpoint: 'Out of the tunnel',
      targetLabel: 'The tunnel exits',
      target: () => truckTarget(),
      enter() {
        if (K.props) for (const c of K.props.exits) c.visible = true;
        if (!K.api.isResume) {
          later(K.t + 3, 'c5-priya-4');
          later(K.t + 8, 'c5-priya-5');
          later(K.t + 13, 'c5-police-3');
        }
      },
      check: () => !!K.truck && K.truck.s > S_TUNNEL_OUT && (K.seen || K.t - (K.emergedAt ?? K.t) > 8),
      onDone() {
        if (K.props) for (const c of K.props.exits) c.visible = false;
      },
    },
    {
      id: 'bridge',
      get text() {
        return `Keep it in sight to Gateway Bridge. Call it at the bridge approach — ${callWord(K.api && K.api.sim)}.`;
      },
      hint: 'North-east over the farmland. The bridge is the red one.',
      hintEvery: 30,
      rolling: true,
      checkpoint: 'The bridge',
      targetLabel: 'The truck',
      target: () => truckTarget(),
      enter() {
        if (!K.api.isResume) {
          later(K.t + 22, 'c5-range-1');
          later(K.t + 27, 'c5-priya-7');
          later(K.t + 31, 'c5-lark-3');
        }
      },
      check: () => !!K.truck && K.truck.s > S_DECK + 150,
    },
    {
      id: 'box',
      text: 'Hold over the bridge while the units box it in.',
      hint: 'Stay near it, over the deck — or under it, between the towers, if you are feeling brave.',
      hintEvery: 25,
      rolling: true,
      checkpoint: 'Boxed in',
      targetLabel: 'The truck',
      target: () => truckTarget(),
      check: (ctx, dt) => {
        const T = K.truck;
        if (!T || !K.stopped) return false;
        if (dist2D(ctx.ac.pos, T.group.position) < 320) K.holdT += dt || 1 / 30;
        if (K.holdT > 1.5) sayOnce('c5-police-5');
        return K.holdT >= K.diff.hold;
      },
    },
  ],
  onComplete() {
    /* the director plays the bridge and goes to the debrief */
  },
  score: () => Math.round(40 + 60 * K.meter),
  save() {
    return {
      t: K.t,
      s: K.truck ? Math.round(K.truck.s * 10) / 10 : 0,
      v: K.truck ? K.truck.v : 0,
      moving: K.moving,
      sighted: K.sighted,
      meter: K.meter,
      unseenT: K.unseenT,
      calls: K.calls.slice(),
      exitGuess: K.exitGuess,
      rightExit: K.rightExit,
      emergedAt: K.emergedAt,
      bridgeRun: K.bridgeRun,
      fileFound: K.fileFound,
      stopped: K.stopped,
      holdT: K.holdT,
      tail: K.tailOn ? K.police.filter((p) => p.kind === 'tail').map((p) => Math.round(p.s)) : null,
      block: K.blockOn ? K.police.filter((p) => p.kind === 'block').map((p) => Math.round(p.z)) : null,
      said: Object.keys(K.said),
    };
  },
  resume(state, ctx) {
    if (!state) return;
    K.t = state.t || 0;
    K.moving = !!state.moving;
    K.sighted = !!state.sighted;
    K.meter = Number.isFinite(state.meter) ? Math.max(0.35, state.meter) : 1;
    K.unseenT = state.unseenT || 0;
    K.calls = Array.isArray(state.calls) ? [0, 1, 2].map((i) => !!state.calls[i]) : [false, false, false];
    K.exitGuess = state.exitGuess || null;
    K.rightExit = !!state.rightExit;
    K.emergedAt = state.emergedAt ?? null;
    K.bridgeRun = !!state.bridgeRun || K.bridgeRun;
    K.fileFound = !!state.fileFound || K.fileFound;
    K.stopped = !!state.stopped;
    K.holdT = state.holdT || 0;
    for (const id of state.said || []) K.said[id] = true;
    spawnTruck(ctx.sim, Number.isFinite(state.s) ? state.s : 0);
    if (K.truck) K.truck.v = Number.isFinite(state.v) ? state.v : 0;
    disposePolice();
    if (Array.isArray(state.tail)) {
      startTail(ctx.sim);
      K.police.filter((p) => p.kind === 'tail').forEach((p, i) => (p.s = state.tail[i] ?? p.s));
    }
    if (Array.isArray(state.block)) {
      startBlock(ctx.sim);
      K.police.filter((p) => p.kind === 'block').forEach((p, i) => (p.z = state.block[i] ?? p.z));
    }
    if (K.props) K.calls.forEach((c, i) => K.props.columns[i] && (K.props.columns[i].visible = !c));
    const step = ctx.runner.step ? ctx.runner.step.id : null;
    if (K.props) for (const c of K.props.exits) c.visible = step === 'tunnel';
    tickPolice(0);
  },
};

function enterChase(ctx) {
  const sim = ctx.sim;
  K.t = 0;
  K.timeline = [];
  K.said = {};
  K.sighted = false;
  K.sightedAt = null;
  K.meter = 1;
  K.unseenT = 0;
  K.seen = false;
  K.calls = [false, false, false];
  K.callMissed = [false, false, false];
  K.exitGuess = null;
  K.rightExit = false;
  K.emergedAt = null;
  K.underDeck = false;
  K.stopped = false;
  K.holdT = 0;
  K.waitT = 0;
  K.moving = false;
  ctx.ac.extraMass = PRIYA_KG;
  addProps(sim);
  spawnTruck(sim, 0);
  tapButton();
  if (!K.api.isResume) {
    later(1.0, 'c5-mara-1');
    later(3.0, () => K.api.titleCard({ over: 'Chapter 5', main: 'THE BRIDGE', sub: 'GATEWAY INTERNATIONAL · 14:00', dur: 4, bars: 'thin' }));
    later(5.5, 'c5-priya-1');
    later(10.0, 'c5-priya-2');
    later(14.5, 'c5-lark-1');
    later(18.5, 'c5-police-1');
  }
}

function tickChase(ctx, dt) {
  const sim = ctx.sim;
  const ac = ctx.ac;
  // Continue's recap and READY card: the controls are frozen, so the truck and the meter are too.
  const card = cinemaState().cardKind;
  if (card === 'recap' || card === 'ready') return;
  K.t += dt;
  runTimeline();
  tickTruck(dt);
  const T = K.truck;
  if (!T) return;
  const s = T.s;
  // Sight and the meter.
  K.seen = inSight(ac, T, K.diff.sight);
  if (K.seen) K.lastSeenT = K.t;
  if (K.seen && !K.sighted) {
    K.sighted = true;
    K.sightedAt = K.t;
    sayOnce('c5-priya-3');
  }
  const counting = K.sighted && !inTunnel(s) && !K.stopped;
  if (counting && !K.seen) K.unseenT += dt;
  K.meter = meterStep(K.meter, { seen: K.seen, counting, dt }, K.diff);
  // The police come in behind it at junction one, and off the far end of the bridge as it reaches the approach.
  if (!K.tailOn && s > S_JUNCTION[0] + 60) startTail(sim);
  if (!K.blockOn && s > S_JUNCTION[2] - 200) startBlock(sim);
  tickPolice(dt);
  // Into the tunnel: where are you?
  if (inTunnel(s) && K.exitGuess == null && s > S_TUNNEL_OUT - 60) {
    // a few seconds before it comes out: where the helicopter is decides the guess
    const dN = dist2D(ac.pos, PLACE.portalN);
    const dW = dist2D(ac.pos, PLACE.portalW);
    K.exitGuess = dN <= EXIT_REACH && dN <= dW ? 'north' : dW <= EXIT_REACH ? 'west' : 'none';
  }
  if (s >= S_TUNNEL_OUT && K.emergedAt == null) {
    K.emergedAt = K.t;
    if (K.exitGuess == null) K.exitGuess = dist2D(ac.pos, PLACE.portalN) <= EXIT_REACH ? 'north' : 'none';
    K.rightExit = K.exitGuess === 'north';
    if (K.rightExit) {
      sayOnce('c5-lark-2');
      K.api.style('right-exit', 'Right exit');
    } else sayOnce('c5-priya-6');
  }
  // A call missed: past its window without one.
  for (let i = 0; i < 3; i++) {
    if (!K.calls[i] && !K.callMissed[i] && s > S_JUNCTION[i] + K.diff.window) {
      K.callMissed[i] = true;
      if (K.props && K.props.columns[i]) K.props.columns[i].visible = false;
      K.api.notify(`Missed the call at ${JUNCTIONS[i].name}.`, 'warn', 2.5);
    }
  }
  // Bridge Run: under the deck, between the towers, while it is still yours to track.
  const B = bridgeInfo(sim);
  const under = Math.abs(ac.pos.x - B.x) < B.halfW + 1 && ac.pos.z < B.towers[1] && ac.pos.z > B.towers[0] && ac.pos.y < B.deckY - 4 && ac.pos.y > 1;
  if (under && !K.underDeck && !K.bridgeRun && K.sighted) {
    K.bridgeRun = true;
    K.api.style('bridge-run', 'Bridge Run');
    sayOnce('c5-priya-8');
  }
  K.underDeck = under;
  checkFile(ac);
  // The touch button: on through the chase, green while a call is open and the truck in sight.
  if (K.tapBtn) {
    const r = sim.runner;
    const want = !!(sim.touch && !K.sceneOn && r && r.step && ['junction1', 'to-tunnel', 'tunnel', 'bridge'].includes(r.step.id));
    K.tapBtn.style.display = want ? 'block' : 'none';
    if (want) K.tapBtn.style.borderColor = callWindow(s, K.calls, K.diff) >= 0 && (K.seen || inTunnel(s)) ? '#7ee8b2' : '#ffbf47';
  }
}

function bridgeInfo(sim) {
  const b = sim && sim.features && sim.features.bridge;
  if (!b || !Number.isFinite(b.deckY)) return PLACE.bridge;
  return { ...PLACE.bridge, x: b.x, deckY: b.deckY, towers: [Math.min(...b.towers), Math.max(...b.towers)], rampNorth: Math.min(...b.anchorages), rampSouth: Math.max(...b.anchorages) };
}

/** File 05: hover low by the cargo gatehouse. */
function checkFile(ac) {
  if (K.fileFound) return;
  if (dist2D(ac.pos, PLACE.gate) < 40 && skids(ac) < 22) {
    K.fileFound = true;
    K.api.foundFile('f05');
    sayOnce('c5-file-1');
  }
}

/* ====================================================================== */
/* cutscenes: the bridge, and the news                                     */
/* ====================================================================== */

function spawnCole(sim) {
  disposeCole();
  const T = K.truck;
  if (!T) return;
  const p = createPerson({ outfit: 'passenger', seed: 61, shirt: 0x7a2d26, trousers: 0x3a3430, skin: 0xb98662, hair: 0x2b2118 });
  const at = T.group.position;
  // Down from the cab on the driver's side, three metres out on the deck.
  const x = at.x - 3.2;
  const z = at.z - 2.6;
  p.position.set(x, surfaceY(x, z) + 0.05, z);
  p.rotation.y = Math.PI; // facing south, towards the units behind
  sim.scene.add(p);
  K.cole = { p };
}

function disposeCole() {
  if (K.cole) {
    try {
      disposePerson(K.cole.p);
    } catch (e) {
      /* gone */
    }
  }
  K.cole = null;
}

/*
 * The bridge (16 s), on two LOCKED-OFF cameras (chapter 2's lesson: a camera
 * that dollies slides thin railings and foliage across the pixels, and the
 * flicker probe counts every one). Shot 1: low on the deck behind the units,
 * the truck stopped, Cole down from the cab with his hands up. Shot 2 is a
 * cut: behind the truck, the doors open on the case and the fragments.
 */
function bridgeScene(api) {
  const T = K.truck;
  const at = T ? T.group.position.clone() : new THREE.Vector3(PLACE.laneX, 56, PLACE.stopZ);
  const c1 = at.clone().add(new THREE.Vector3(-9, 2.6, 26));
  const look1 = at.clone().add(new THREE.Vector3(-2.4, 1.6, -2));
  const c2 = at.clone().add(new THREE.Vector3(2.2, 2.4, 13.5));
  const look2 = at.clone().add(new THREE.Vector3(0, 1.4, 3));
  return api.playCutscene({
    id: 'ch05-bridge',
    dur: 16,
    bars: 'big',
    hideHud: true,
    hold: true,
    caption: 'Gateway Bridge. The truck is boxed in, and the driver climbs down with his hands up. It is Cole.',
    camera: (t01, cam, s, tSec) => {
      const t = tSec || t01 * 16;
      if (t < 8.5) {
        cam.position.copy(c1);
        cam.lookAt(look1);
      } else {
        cam.position.copy(c2);
        cam.lookAt(look2);
      }
    },
    beats: [
      { at: 0, fn: (s) => spawnCole(s) },
      { at: 0.1, fn: () => (K.sceneOn = true) },
      { at: 0.8, line: 'c5-s-cole-1' },
      { at: 3.6, line: 'c5-s-cole-2' },
      { at: 7.2, line: 'c5-s-lark-1' },
      { at: 8.4, fn: () => (K.doorsOpen = true) },
      { at: 9.6, line: 'c5-s-cole-3' },
      { at: 12.8, line: 'c5-s-cole-4' },
    ],
  });
}

/* The news sting (8 s): one still, wide shot of the bridge from the south shore, the paper's strap, Teague on air. */
function newsScene(api) {
  const at = K.truck ? K.truck.group.position.clone() : new THREE.Vector3(PLACE.laneX, 56, PLACE.stopZ);
  const cam0 = new THREE.Vector3(at.x + 260, at.y + 38, at.z + 520);
  const look = at.clone().add(new THREE.Vector3(0, 8, 0));
  return api.playCutscene({
    id: 'ch05-news',
    dur: 8,
    bars: 'big',
    hideHud: true,
    hold: true,
    caption: 'On the news, Thornefield’s chief executive calls it a paperwork error. Priya reads the papers: Cape Vessel.',
    camera: (t01, cam) => {
      cam.position.copy(cam0);
      cam.lookAt(look);
    },
    beats: [
      { at: 0.2, fn: () => api.lowerThird('THE ISLANDER · LIVE · GATEWAY BRIDGE', 3.5) },
      { at: 0.6, line: 'c5-s-teague-1' },
      { at: 4.0, line: 'c5-s-priya-1' },
    ],
  });
}

function tickScene(dt) {
  if (!K.sceneOn) return;
  if (K.cole) {
    try {
      posePerson(K.cole.p, dt, { speed: 0, wave: 'stop' });
    } catch (e) {
      /* standing is fine */
    }
  }
  if (K.doorsOpen && K.truck) {
    for (const d of K.truck.doors) {
      const want = d.side * 1.9;
      d.hinge.rotation.y += (want - d.hinge.rotation.y) * Math.min(1, dt * 2.5);
    }
  }
  tickPolice(dt);
}

/** For the tests and the skip key: end the scene now. */
export function skipScene() {
  if (K.sceneOn) skipCinema();
}

/* ====================================================================== */
/* medals                                                                  */
/* ====================================================================== */

/**
 * The bible's table, for a chapter whose pace the truck sets: bronze, boxed
 * in; silver, out of sight under 8 s all told (the tunnel aside) and every
 * call made; gold, that and the right tunnel exit and the Bridge Run.
 */
export function verdict(k) {
  const calls = (k.calls || []).filter(Boolean).length;
  const unseen = Math.max(0, k.unseenT || 0);
  const right = !!k.rightExit;
  const run = !!k.bridgeRun;
  const score = Math.round(Math.max(0, Math.min(100, 30 + 10 * calls + Math.max(0, 25 - unseen * 1.5) + (right ? 10 : 0) + (run ? 5 : 0))));
  let medal = 'bronze';
  if (unseen <= SILVER_UNSEEN && calls === 3) medal = 'silver';
  if (medal === 'silver' && right && run) medal = 'gold';
  return {
    medal,
    score,
    breakdown: [
      { label: 'Out of sight', value: `${unseen.toFixed(1)} s all told (silver ≤ ${SILVER_UNSEEN} s)` },
      { label: 'Calls', value: `${calls} of 3 junctions (silver: all three)` },
      { label: 'Tunnel', value: right ? 'the right exit, waiting for it' : k.exitGuess === 'west' ? 'the west exit — it came out north' : 'caught it after it came out' },
      { label: 'Bridge Run', value: run ? 'under the deck, between the towers' : '—' },
    ],
    note: medal === 'gold'
      ? 'Eyes on it the whole way, and under the bridge for good measure.'
      : medal === 'silver'
        ? 'Textbook. For gold, wait at the right end of the tunnel and fly under the bridge.'
        : 'Boxed in. Replay to keep it in sight and make every call.',
  };
}

/* ====================================================================== */
/* the chapter                                                             */
/* ====================================================================== */

export const CHAPTER_5 = {
  id: 'ch05-the-bridge',
  beats: [CHASE],
  objectives: [
    'Lift off and find the blue Thornefield truck',
    'Keep it in sight',
    'Call its position at each marked junction',
    'It goes into the tunnel: beat it to the right exit',
    'Hold over the bridge while the units box it in',
  ],
  briefing: {
    line: 'Gateway International · 14:00 · gusty over the strait · Skyhook H-3, Priya in the left seat · about 7 minutes',
    bullets: [
      'A Thornefield truck has taken the case and the fragments on fake papers. It is on Airport Way.',
      'Keep it in sight for the police. Call it at each junction — a column of light marks them.',
      'It will go under the runway. Be at the right end of the tunnel when it comes out.',
    ],
    route: [
      [PLACE.pad.x, PLACE.pad.z, 'Gateway Field Pad'],
      [JUNCTIONS[0].x, JUNCTIONS[0].z, 'junction one'],
      [PLACE.portalS.x, PLACE.portalS.z, 'the tunnel'],
      [PLACE.bridge.x, PLACE.stopZ, 'Gateway Bridge'],
    ],
  },
  enterChapter(api) {
    K.api = api;
    K.diff = DIFF[api.difficulty] || DIFF.pilot;
    K.t = 0;
    K.timeline = [];
    K.said = {};
    K.calls = [false, false, false];
    K.unseenT = 0;
    K.meter = 1;
    K.rightExit = false;
    K.exitGuess = null;
    K.bridgeRun = false;
    K.fileFound = !!(api.data && api.data.flags.files.includes('f05'));
    K.trackT = 0;
    K.doorsOpen = false;
    K.sceneOn = false;
    api.tracker(trackerItems(api), 'Chapter 5 · The Bridge');
  },
  leaveChapter(api) {
    clearProps();
    if (K.tapBtn) K.tapBtn.style.display = 'none';
    const sim = api.sim;
    if (sim && sim.aircraft) sim.aircraft.extraMass = 0;
    K.sceneOn = false;
  },
  onBeatDone() {
    /* one beat; its numbers stay in K */
  },
  async finale(api) {
    await bridgeScene(api);
    K.sceneOn = true;
    await newsScene(api);
    K.sceneOn = false;
  },
  medal() {
    return verdict(K);
  },
  onFail(api, f) {
    if (/crash|flew into|came down|hit the/i.test(f.reason || '')) api.say('c5-fail-crash');
  },
  update(api, dt) {
    K.trackT += dt;
    if (K.trackT >= 0.25) {
      K.trackT = 0;
      api.tracker(trackerItems(api));
    }
    tickScene(dt);
  },
  /** SPACE calls the truck's position; otherwise the key is the game's. */
  key(api, code, down, e) {
    const sim = api.sim;
    if (!down || !K.truck || K.sceneOn) return false;
    const r = sim.runner;
    if (!r || !r.step || !['junction1', 'to-tunnel', 'tunnel', 'bridge'].includes(r.step.id)) return false;
    if (!isKey(sim, 'storyPhoto', code) || playerClaimed(sim, code, 'storyPhoto')) return false;
    if (e && e.repeat) return true;
    call(sim);
    return true;
  },
  /** For the tests. */
  _state: K,
  _call: (sim) => call(sim),
};

function trackerItems(api) {
  const sim = api.sim;
  const r = sim.runner;
  const step = r && r.step && r.def && r.def.id === CHASE.id ? r.step.id : null;
  const order = ['find', 'junction1', 'to-tunnel', 'tunnel', 'bridge', 'box'];
  const i = order.indexOf(step);
  const ac = sim.aircraft;
  const T = K.truck;
  const item = (text, state, extra = {}) => ({ text, state, ...extra });
  const calls = K.calls.filter(Boolean).length;
  const d = ac && T ? Math.round(dist2D(ac.pos, T.group.position)) : null;
  return [
    item(CHAPTER_5.objectives[0], K.sighted ? 'done' : i === 0 ? 'active' : 'todo', i === 0 && d != null ? { note: `${(d / 1000).toFixed(1)} km to the truck` } : {}),
    item(CHAPTER_5.objectives[1], K.stopped ? 'done' : K.sighted ? 'active' : 'todo', K.sighted && !K.stopped ? { meter: K.meter, note: T && inTunnel(T.s) ? 'under the runway — nobody can see it' : `${K.seen ? 'in sight' : 'OUT OF SIGHT'} · ${d} m` } : {}),
    item(CHAPTER_5.objectives[2], calls === 3 ? 'done' : i >= 1 && i <= 4 ? 'active' : i > 4 ? 'done' : 'todo', i >= 1 ? { note: `${calls} of 3 called` } : {}),
    item(CHAPTER_5.objectives[3], i > 3 ? 'done' : i === 3 ? 'active' : 'todo', i === 3 ? { note: 'north for the bridge · west for the ferry' } : K.emergedAt != null ? { note: K.rightExit ? 'right exit' : 'it came out north' } : {}),
    item(CHAPTER_5.objectives[4], i === 5 ? 'active' : 'todo', i === 5 ? { note: K.stopped ? `holding · ${Math.max(0, Math.ceil(K.diff.hold - K.holdT))} s` : 'the units are closing' } : {}),
  ];
}
