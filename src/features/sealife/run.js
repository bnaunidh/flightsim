/**
 * Life in the open sea, run: which groups are near, what each animal is doing this frame
 * (./plan.js), and the numbers handed to the drawing (./draw.js). Fetched by ../sea-life.js the
 * first time a flight or a boat trip is under way; the models themselves (./models.js) only
 * when a group is within a few kilometres.
 *
 * Nothing here can be hit, and nothing here is told to the player: they are there to be found.
 */
import { groundHeightAt, swellAt, MAP, AIRPORT, otherRunwayList, harbourBerth, harbourMouth } from '../../world/terrain.js';
import { warmShadersAsync } from '../../render/shader-warm.js';
import { ambientBoats } from '../ambient.js';
import { LIFE, WHALE, DOLPHIN, cellGroups, groupAt, whaleAt, dolphinAt, memberAt, mustHide, bowPlace } from './plan.js';
import { loadSealife, sealifeReady } from './models.js';
import { LifeDraw, CAP } from './draw.js';

/** How far off a group is worked out at all, drawn, and drawn in full. */
export const REACH = { whale: { near: 9000, see: 3600, lod0: 420 }, dolphin: { near: 9000, see: 1900, lod0: 170 } };
/** The sea's swell is drawn only round the eye (world/sea-state.js GRID): past this the sea is flat. */
const SWELL_FADE = [280, 420];
const LOW_CAP = { whale: 3, dolphin: 8 };

const S = {
  sim: null,
  seed: 1,
  t: 0,
  env: null,
  cells: new Map(), // 'ix:iz' -> groups
  near: [], // the groups worked out this second
  nearT: 0,
  things: [],
  thingsT: 0,
  boat: { x: 0, z: 0, psi: 0, speed: 0, depth: 0, bow: 6, ship: true, agl: 0 },
  boatOn: false,
  draw: null,
  asked: { whale: false, dolphin: false },
  warmed: { whale: false, dolphin: false },
  wind: null,
  stats: { groups: 0, whales: 0, dolphins: 0, blows: 0, breaches: 0, flukes: 0, leaps: 0, riding: 0, hidden: 0 },
};
const _mid = { x: 0, z: 0, psi: 0 };
const _m = { x: 0, z: 0 };
const _p = {};
const _bow = {};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function envOf(sim = S.sim) {
  const runways = [];
  const A = AIRPORT || {};
  for (const r of [A.runway, A.runway2, ...(A.runways || [])]) if (r && !runways.includes(r)) runways.push(r);
  // The other fields' strips are stored along x (terrain.js otherRunwayAt).
  for (const r of otherRunwayList() || []) runways.push({ cx: r.cx, cz: r.cz, length: r.length, headingDeg: 90 });
  const harbours = [];
  for (const h of [harbourBerth(), harbourMouth()]) if (h) harbours.push({ x: h.x, z: h.z });
  const outer = MAP && MAP._outer;
  const ships = [];
  const cv = sim && sim.carrier && sim.carrier.group && sim.carrier.group.visible !== false ? sim.carrier.group.position : null;
  if (cv) ships.push({ x: cv.x, z: cv.z, r: LIFE.carrier.water });
  return {
    ships,
    seaFloor: MAP && Number.isFinite(MAP.seaFloor) ? MAP.seaFloor : -40,
    depthAt: (x, z) => -groundHeightAt(x, z),
    past: outer && outer.past ? (x, z) => outer.past(x, z) : null,
    runways,
    harbours,
  };
}

export function begin(sim) {
  S.sim = sim;
  const fixed = typeof window !== 'undefined' && Number.isFinite(window.__lifeSeed) ? window.__lifeSeed : null;
  S.seed = fixed !== null ? fixed >>> 0 : (Math.random() * 4294967296) >>> 0;
  S.t = 0;
  S.env = envOf();
  S.cells.clear();
  S.near.length = 0;
  S.nearT = 0;
  S.thingsT = 0;
  S.boatOn = false;
  for (const k of Object.keys(S.stats)) S.stats[k] = 0;
  if (S.draw) for (const k of Object.values(S.draw.kinds)) S.draw.end(S.draw.begin(k.kind, 0, 0), 1);
  if (S.draw) S.draw.live = 0;
}

export function end() {
  if (!S.draw) return;
  for (const k of Object.values(S.draw.kinds)) S.draw.end(S.draw.begin(k.kind, 0, 0), 1);
  S.draw.live = 0;
  S.draw.step(0, 0, 0);
}

/** The world was rebuilt (a new map, a new graphics tier): the place is asked again. */
export function rebuilt() {
  S.env = envOf();
  S.cells.clear();
  S.near.length = 0;
  S.nearT = 0;
}

function groupsOf(ix, iz) {
  const key = `${ix}:${iz}`;
  let g = S.cells.get(key);
  if (g) {
    // (last asked for, last to be forgotten: a square still in use keeps its pod where it has swum to)
    S.cells.delete(key);
    S.cells.set(key, g);
  } else {
    g = cellGroups(S.seed, ix, iz, S.env);
    for (const one of g) {
      one.sink = 0;
      one.underT = 0;
      one.pod = null;
    }
    S.cells.set(key, g);
    if (S.cells.size > 60) {
      // far squares are forgotten; they come back the same (the seed decides them)
      const first = S.cells.keys().next().value;
      S.cells.delete(first);
    }
  }
  return g;
}

function lookRound(ex, ez) {
  S.near.length = 0;
  const ix = Math.floor(ex / LIFE.cell);
  const iz = Math.floor(ez / LIFE.cell);
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (const g of groupsOf(ix + dx, iz + dz)) {
        const d = Math.hypot(g.cx - ex, g.cz - ez);
        if (d < REACH[g.kind].near) S.near.push(g);
      }
    }
  }
  S.stats.groups = S.near.length;
}

/** The boat you drive, as she is this frame: a pod at her bow keeps station on this (at 10 m/s, two readings a second had it stop and start). */
function boatNow(v) {
  const b = S.boat;
  const h = ((v.heading || 0) * Math.PI) / 180;
  b.x = v.pos.x;
  b.z = v.pos.z;
  b.psi = Math.atan2(-Math.cos(h), Math.sin(h));
  b.speed = Math.abs(v.speed || 0);
  b.depth = -groundHeightAt(b.x, b.z);
  b.bow = ((v.spec && v.spec.length) || 12) * 0.5;
}

function gather(sim) {
  const th = S.things;
  th.length = 0;
  const driving = sim.mode === 'drive';
  const v = driving ? sim.vehicle : null;
  const ac = driving ? null : sim.aircraft;
  S.boatOn = !!(v && v.isBoat && v.pos);
  if (ac && ac.pos) th.push({ x: ac.pos.x, z: ac.pos.z, agl: Math.max(0, ac.pos.y), ship: false });
  if (S.boatOn) {
    boatNow(v);
    th.push(S.boat);
  }
  let boats = null;
  try {
    boats = ambientBoats();
  } catch (e) {
    boats = null;
  }
  if (boats) for (const b of boats) if (!b.hidden) th.push({ x: b.px, z: b.pz, agl: 0, ship: true });
  const cv = sim.carrier && sim.carrier.group && sim.carrier.group.visible !== false ? sim.carrier.group.position : null;
  if (cv) th.push({ x: cv.x, z: cv.z, agl: 0, ship: true, clear: LIFE.carrier.near });
}

function ensureModels(sim) {
  const tier = (sim.settings && sim.settings.quality) || 'high';
  if (!S.draw) {
    S.draw = new LifeDraw();
    sim.scene.add(S.draw.group);
  } else if (S.draw.group.parent !== sim.scene) sim.scene.add(S.draw.group);
  for (const g of S.near) {
    const kind = g.kind;
    if (S.asked[kind]) continue;
    S.asked[kind] = true;
    loadSealife(kind, sim.renderer).then((model) => {
      if (!model || !S.draw) return;
      const k = S.draw.addKind(kind, model);
      // Its program is made now, in the background, while the animals are still kilometres off.
      k.geos[1].instanceCount = 1;
      warmShadersAsync(sim.renderer, S.draw.group, sim.camera, sim.scene, { show: [k.mesh, k.under, S.draw.spray, S.draw.group] }).then(() => {
        S.warmed[kind] = true;
      });
      k.geos[1].instanceCount = 0;
    });
  }
  return tier;
}

/** The sea's height where an animal is, as the sea is drawn from the eye. */
function seaAt(x, z, dEye) {
  const f = 1 - smooth(SWELL_FADE[0], SWELL_FADE[1], dEye);
  return f > 0 ? swellAt(x, z) * f : 0;
}

export function update(sim, dt) {
  const cam = sim.camera && sim.camera.position;
  if (!cam || !S.env) return;
  dt = Math.min(dt, 0.1);
  S.t += dt;
  const t = S.t;
  if ((S.nearT -= dt) <= 0) {
    S.nearT = 1;
    lookRound(cam.x, cam.z);
  }
  if (!S.near.length && !(S.draw && S.draw.live)) {
    if (S.draw) for (const k of Object.values(S.draw.kinds)) if (k.mesh.visible) S.draw.end(S.draw.begin(k.kind, 0, 0), 1);
    return;
  }
  if ((S.thingsT -= dt) <= 0) {
    S.thingsT = 0.4;
    gather(sim);
  } else if (S.boatOn && sim.mode === 'drive' && sim.vehicle && sim.vehicle.pos) boatNow(sim.vehicle);
  const tier = ensureModels(sim);
  const D = S.draw;
  const low = tier === 'low';
  const ox = Math.round(cam.x / 256) * 256;
  const oz = Math.round(cam.z / 256) * 256;
  const st = S.stats;
  st.whales = st.dolphins = st.riding = st.hidden = 0;

  const w = sim.weather;
  let windX = 0;
  let windZ = 0;
  if (w && w.windVector) {
    S.wind = w.windVector(S.wind || undefined, 3) || S.wind;
    if (S.wind) {
      windX = S.wind.x;
      windZ = S.wind.z;
    }
  }
  const day = w && w.timeInfo ? w.timeInfo.daylight : 1;
  const el = sim.renderer && sim.renderer.domElement;
  // a rough sea hides what is under it: by the wind that raises it (10 kt: none of it; 26 kt: most)
  const kts = w && Number.isFinite(w.windSpeedKts) ? w.windSpeedKts : 0;
  D.setLight(day, sim.camera, el ? el.height : 800, smooth(10, 26, kts));

  for (const kind of ['whale', 'dolphin']) {
    const k = D.begin(kind, ox, oz);
    const R = REACH[kind];
    const cap = low ? LOW_CAP[kind] : CAP[kind];
    let nearest = Infinity;
    for (const g of S.near) {
      if (g.kind !== kind) continue;
      groupAt(g, t, _mid);
      // the pod's own place: where the circuit has it, or at a boat's bow
      if (kind === 'dolphin') pod(g, _mid, dt);
      const dEye = Math.hypot(_mid.x - cam.x, _mid.z - cam.z);
      // under, while something is too near
      // (a boat they can ride does not frighten them: they come to it)
      const hide = mustHide(kind, _mid.x, _mid.z, S.things, g.pod && (g.pod.bowing || g.pod.keen > 0.3) ? S.boat : null);
      if (hide && !S.noHide) g.underT = LIFE.underFor[kind];
      else g.underT = Math.max(0, g.underT - dt);
      g.sink = clamp(g.sink + (g.underT > 0 ? dt / 3.5 : -dt / 6), 0, 1);
      if (g.sink > 0.5) st.hidden++;
      if (!k || dEye > R.see + 400) continue;
      const show = 1 - smooth(R.see * 0.72, R.see, dEye);
      if (show <= 0) continue;
      const keen = g.pod ? g.pod.keen : 0;
      for (const a of g.animals) {
        if (k.n >= cap) break;
        memberAt(a, _mid, t, _m, keen);
        const p = kind === 'whale' ? whaleAt(a, t, _p) : dolphinAt(a, t, _p, keen);
        const under = g.sink * (kind === 'whale' ? 12 : 3.5);
        const quiet = g.sink > 0.15;
        const d = Math.hypot(_m.x - cam.x, _m.z - cam.z);
        const sea = seaAt(_m.x, _m.z, d);
        let y = p.y;
        let pitch = p.pitch;
        let kappa = p.kappa;
        let roll = p.roll;
        if (quiet) {
          // gone under without a show: level, and down
          const q = smooth(0.15, 0.5, g.sink);
          y = (kind === 'whale' ? WHALE.cruise : DOLPHIN.cruise) * q + y * (1 - q) - under;
          pitch *= 1 - q;
          kappa *= 1 - q;
          roll *= 1 - q;
        }
        _m.sea = sea;
        events(kind, a, p, _m, _mid.psi, y + sea, pitch, quiet, d, R, windX, windZ, dt);
        if (y < (kind === 'whale' ? WHALE.unseen : -3)) continue;
        if (d < nearest) nearest = d;
        D.put(k, _m.x, y + sea, _m.z, _mid.psi, pitch, kappa, roll, sea, a.size, show);
        if (kind === 'whale') st.whales++;
        else st.dolphins++;
      }
    }
    if (k) D.end(k, !low && nearest < R.lod0 ? 0 : 1);
  }
  D.step(dt, windX, windZ);
}

/** A pod's place this frame: on its circuit, or gone to the bow of the boat you drive. Writes `mid`. */
function pod(g, mid, dt) {
  const p = g.pod || (g.pod = { x: mid.x, z: mid.z, psi: mid.psi, keen: 0 });
  const bow = S.boatOn && g.sink < 0.3 ? bowPlace(p, S.boat, _bow) : null;
  const tx = bow ? bow.x : mid.x;
  const tz = bow ? bow.z : mid.z;
  const dx = tx - p.x;
  const dz = tz - p.z;
  const dist = Math.hypot(dx, dz);
  // no faster than a dolphin swims, and no faster than the boat needs once they are there
  const most = (bow ? Math.max(DOLPHIN.swim, S.boat.speed + 2.5) : dist > 30 ? 6.5 : DOLPHIN.speed * 1.6) * dt;
  if (dist > 1e-3) {
    const step = Math.min(dist, most);
    p.x += (dx / dist) * step;
    p.z += (dz / dist) * step;
  }
  const want = bow && dist < 25 ? bow.psi : dist > 4 ? Math.atan2(dz, dx) : mid.psi;
  let turn = want - p.psi;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  p.psi += turn * Math.min(1, dt * 1.6);
  p.bowing = !!bow;
  // on the way home from a long ride the straight way may lie over a bar or a beach: they pass that deep, unseen
  if (!bow && dist > 30 && -groundHeightAt(p.x, p.z) < 4) g.underT = Math.max(g.underT, 1);
  p.keen = clamp(p.keen + (bow && dist < 40 ? dt / 4 : -dt / 6), 0, 1);
  if (p.keen > 0.3) S.stats.riding++;
  mid.x = p.x;
  mid.z = p.z;
  mid.psi = p.psi;
}

/** What an animal's moment puts in the air: a blow, a breach's water, a leap's re-entry. */
function events(kind, a, p, at, psi, y, pitch, quiet, d, R, windX, windZ, dt) {
  const D = S.draw;
  const st = S.stats;
  const seen = d < R.see && !quiet;
  if (kind === 'whale') {
    const L = WHALE.length * a.size;
    // the blow: a bushy column from the blowholes, for the first half second of it
    const blowing = p.blow >= 0 && p.blow < 0.55;
    if (blowing && !a._blowing) st.blows++;
    a._blowing = blowing;
    if (blowing && seen) {
      const f = 0.33 * L;
      const hx = at.x + Math.cos(psi) * f * Math.cos(pitch);
      const hz = at.z + Math.sin(psi) * f * Math.cos(pitch);
      const hy = y + f * Math.sin(pitch) + 0.75 - (p.kappa * f * f) / 2;
      if (hy > -0.8) {
        a._blowAcc = (a._blowAcc || 0) + 64 * dt;
        while (a._blowAcc >= 1) {
          a._blowAcc -= 1;
          const r1 = Math.random();
          const r2 = Math.random();
          D.drop(hx + (r1 - 0.5) * 0.6, Math.max(hy, 0.1), hz + (r2 - 0.5) * 0.6, windX * 0.3 + (r1 - 0.5) * 2.4, 2.8 + 2.6 * Math.random(), windZ * 0.3 + (r2 - 0.5) * 2.4, 0.9, 0.85, 3.0 + 1.2 * Math.random(), 0.2, 1.55);
        }
      }
    }
    // where the back breaks the surface: a little white water along each side of it
    const top = y - (at.sea || 0) + WHALE.radius * a.size;
    if (seen && d < 700 && top > 0.15 && top < 2.2 && Math.abs(pitch) < 0.5 && !p.act.startsWith('br')) {
      a._edgeAcc = (a._edgeAcc || 0) + 16 * dt;
      const R = WHALE.radius * a.size;
      const half = Math.sqrt(Math.max(0.04, R * R - (R - top) * (R - top)));
      while (a._edgeAcc >= 1) {
        a._edgeAcc -= 1;
        const u = (Math.random() - 0.35) * L * 0.42;
        const sd = Math.random() < 0.5 ? -1 : 1;
        const c = Math.cos(psi);
        const sn = Math.sin(psi);
        D.drop(at.x + c * u - sn * sd * half, (at.sea || 0) + 0.12, at.z + sn * u + c * sd * half, -c * WHALE.speed * 0.4 - sn * sd * 0.4, 0.25 * Math.random(), -sn * WHALE.speed * 0.4 + c * sd * 0.4, 0.5 + 0.5 * Math.random(), 0.5, 1 + 0.6 * Math.random(), 0.26, 2.6);
      }
    }
    const fl = p.act === 'fluke';
    if (fl && !a._fluke) st.flukes++;
    a._fluke = fl;
    const br = p.act === 'breach';
    if (br && !a._breach) st.breaches++;
    a._breach = br;
    // coming out: white water torn up where the body passes through the surface, and streaming off it
    const cut = br && p.splash < 0 && pitch > 0.25 ? -y / Math.sin(pitch) : 99;
    if (seen && Math.abs(cut) < L * 0.5) {
      const wx = at.x + Math.cos(psi) * Math.cos(pitch) * cut;
      const wz = at.z + Math.sin(psi) * Math.cos(pitch) * cut;
      // a sheet of it, ragged, carried up the body and thrown off
      a._outAcc = (a._outAcc || 0) + 280 * dt;
      while (a._outAcc >= 1) {
        a._outAcc -= 1;
        const ang = Math.random() * Math.PI * 2;
        const rr = 0.6 + 2.6 * Math.random();
        const out = 1.5 + 5.5 * Math.random();
        const big = Math.random();
        D.drop(wx + Math.cos(ang) * rr, 0.3 + 1.5 * Math.random(), wz + Math.sin(ang) * rr, Math.cos(ang) * out + Math.cos(psi) * 2, 3 + 8 * Math.random(), Math.sin(ang) * out + Math.sin(psi) * 2, 0.7 + 2.1 * big * big, 1.1, 1.2 + 1.1 * Math.random(), 0.5 - 0.25 * big, 0.45);
      }
    }
    const sp = p.splash >= 0;
    if (sp && !a._splash && seen) {
      // the splash: a wall of heavy water thrown out and up, and the froth it leaves
      // falling back: thirty tonnes of it. A wall thrown out and up all round, higher along the body's length,
      const c = Math.cos(psi);
      const sn = Math.sin(psi);
      for (let i = 0; i < 480; i++) {
        const ang = Math.random() * Math.PI * 2;
        const along = (Math.random() - 0.5) * L * 0.8;
        const rr = 3.5 * Math.random();
        const out = 2 + 9 * Math.random();
        const up = 3 + 9 * Math.random() * Math.random() + 3 * Math.random(); // (to ten or eleven metres at the most)
        const big = Math.random();
        D.drop(at.x + c * along + Math.cos(ang) * rr, 0.3, at.z + sn * along + Math.sin(ang) * rr, Math.cos(ang) * out, up, Math.sin(ang) * out, 0.7 + 2.6 * big * big, 1.3, 1.8 + 1.8 * Math.random(), 0.6 - 0.3 * big, 0.28);
      }
      // the mist that hangs over it,
      for (let i = 0; i < 50; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = 9 * Math.sqrt(Math.random());
        D.drop(at.x + Math.cos(ang) * rr, 1 + 3 * Math.random(), at.z + Math.sin(ang) * rr, Math.cos(ang) * 2 + windX * 0.3, 1.5 + 2.5 * Math.random(), Math.sin(ang) * 2 + windZ * 0.3, 5 + 4 * Math.random(), 1.6, 3 + 2.5 * Math.random(), 0.12, 1.4);
      }
      // and the foam it leaves, spreading and going
      for (let i = 0; i < 70; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = 13 * Math.sqrt(Math.random());
        const along = (Math.random() - 0.5) * L * 0.6;
        D.drop(at.x + c * along + Math.cos(ang) * rr, 0.25, at.z + sn * along + Math.sin(ang) * rr, Math.cos(ang) * 0.9, 0, Math.sin(ang) * 0.9, 4 + 4 * Math.random(), 0.7, 7 + 6 * Math.random(), 0.2, 3);
      }
    }
    a._splash = sp;
  } else {
    const lp = p.act === 'leap';
    if (lp && !a._leap) st.leaps++;
    a._leap = lp;
    const sp = p.splash >= 0;
    if (sp && !a._splash && seen && d < 900) {
      const f = 1.1;
      const sx = at.x + Math.cos(psi) * f;
      const sz = at.z + Math.sin(psi) * f;
      for (let i = 0; i < 4; i++) D.drop(sx, 0.1, sz, Math.cos(psi) * 2 + (Math.random() - 0.5) * 2.4, 1.4 + 1.8 * Math.random(), Math.sin(psi) * 2 + (Math.random() - 0.5) * 2.4, 0.28, 0.2, 0.5 + 0.3 * Math.random(), 0.6, 0.3);
      D.drop(sx, 0.15, sz, 0, 0.2, 0, 0.7, 0.9, 1.2, 0.3, 1.6);
    }
    a._splash = sp;
  }
}

/* ------------------------------------------------------------------ for the checks */

/** The nearest group of a kind to (x, z), looking out to `cells` squares: its place now, or null. */
export function findGroup(kind, x, z, cells = 8) {
  if (!S.env) return null;
  const ix = Math.floor(x / LIFE.cell);
  const iz = Math.floor(z / LIFE.cell);
  let best = null;
  let bd = Infinity;
  for (let dx = -cells; dx <= cells; dx++) {
    for (let dz = -cells; dz <= cells; dz++) {
      for (const g of cellGroups(S.seed, ix + dx, iz + dz, S.env)) {
        if (g.kind !== kind) continue;
        const d = Math.hypot(g.cx - x, g.cz - z);
        if (d < bd) {
          bd = d;
          best = g;
        }
      }
    }
  }
  if (!best) return null;
  const live = (S.cells.get(`${Math.floor(best.cx / LIFE.cell)}:${Math.floor(best.cz / LIFE.cell)}`) || []).find((g) => g.key === best.key) || best;
  const mid = groupAt(live, S.t, {});
  if (live.pod) {
    mid.x = live.pod.x;
    mid.z = live.pod.z;
    mid.psi = live.pod.psi;
  }
  return { group: live, x: mid.x, z: mid.z, psi: mid.psi, dist: bd };
}

export function lifeState() {
  const D = S.draw;
  return {
    seed: S.seed,
    t: S.t,
    near: S.near.length,
    stats: { ...S.stats },
    spray: D ? D.live : 0,
    models: { whale: !!sealifeReady('whale'), dolphin: !!sealifeReady('dolphin') },
    warmed: { ...S.warmed },
    drawn: D ? Object.fromEntries(Object.values(D.kinds).map((k) => [k.kind, { n: k.n, lod: k.lod, visible: k.mesh.visible }])) : {},
  };
}

/** Jump the animals' clock (the checks: to a blow, a fluke, a breach, without waiting minutes). */
export function setClock(t) {
  S.t = t;
}
export function setSeed(seed) {
  S.seed = seed >>> 0;
  S.cells.clear();
  S.near.length = 0;
  S.nearT = 0;
}
export const _S = S;
