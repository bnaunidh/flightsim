/**
 * One terminal's inside, standing in the world: built a step at a time on the
 * way to the doors (features/walk-in.js decides when), opened, closed, thrown
 * away. See plan.js for the building and look.js for the drawing.
 *
 * OPENING IT. Outside, the terminal is a solid box with a solid crash obstacle:
 * world/apron.js draws its hall and the bands under its glass as part of two
 * merged meshes. Open, those few triangles are folded away (apron.shellCut says
 * which) and bands with door holes stand in, the door lobbies lose their black
 * lining, the walker stops seeing the crash box and has this building's own
 * walls, and the floor is this building's (a second storey and stairs).
 * close() puts every bit of it back. A walker is the only thing that ever sees
 * it: an aeroplane still flies into the box.
 *
 * CHRISTMAS. While the game's holiday decorations are up (features/festive.js)
 * the building is dressed: ./festive.js, fetched only then, built a part a
 * frame with the rest (or at once if the setting is switched while somebody
 * is inside), two meshes and a Points draw in this building's own group, a few
 * solid things in its grid, and the greeting on the boards. Taken down and
 * freed when the decorations come down (setFestive).
 */
import * as THREE from '../../vendor/three.module.js';
import { AIRPORT, OBSTACLES, MAP } from '../../world/terrain.js';
import { MAPS } from '../../world/maps.js';
import { makeRandom } from '../../core/noise.js';
import { AIRLINE_LIVERIES, radioBrand } from '../../aircraft/liveries.js';
import { forgetObstacles, setFloorHook } from '../staff/walk.js';
import { onFoot } from '../onfoot.js';
import { Crowd } from '../life/people.js';
import { planInterior, fromWorld, floorIn, wingOf, spans, JET, UP, FLOOR, CEIL, CEIL_LOW } from './plan.js';
import { Atlas, floorTexture, ceilingTexture, boardCanvas, drawBoard, passengerAirlines } from './atlas.js';
import { buildRoom, outerBands } from './look.js';
import { kerbPalms } from './dress.js';
import { warmShadersAsync } from '../../render/shader-warm.js';
import { Activities } from './activities.js';
import { buildWings, Wings } from './wing.js';
import { festiveOn } from '../festive.js';

const CELL = 6;
const STRIDE = 3.9;
/** People by tier. */
/**
 * People by tier. One instanced crowd (life/people.js), so a person costs a
 * few hundred vertices and no draw call: the owner, "more people for sure".
 */
const PEOPLE = { low: 48, medium: 90, high: 140, ultra: 190 };
/**
 * How busy the building is, by the airport (owner, 2026-11-28: "when i say more
 * people i mean it... depending if its a int airport"): a regional terminal is
 * quiet, a hub is busy, an international airport (the one with a parallel
 * runway, `extraRunways`) is packed — longer queues, fuller gates, more at the glass.
 * `max` multiplies the tier's head count; `busy` (0..1) fills the places.
 */
export function busyness(lay) {
  const intl = !!(lay && lay.extraRunways && lay.extraRunways.length);
  if (intl) return { kind: 'international', max: 2.4, busy: 1 };
  if (lay && lay.shape === 'hub') return { kind: 'hub', max: 1.6, busy: 0.7 };
  return { kind: 'regional', max: 1, busy: 0.4 };
}
const BOARD_EVERY = 12;
/** Seconds between looks at the holiday setting (features/festive.js): the decorations go up and come down with it. */
const FESTIVE_EVERY = 0.5;
/** Metres down a wing from the core's end wall: past this, the head house's own crowd is not drawn. */
const HEAD_PEOPLE_M = 160;
/**
 * The building's light, multiplied into its unlit paint: warm and bright, as
 * a terminal at midday is (the owner: "less sad"). Was a cool grey (0xdcdcdc,
 * 0xcfcdc8, 0xe4e4e4) that read as an overcast afternoon. Steady: nothing here
 * changes from frame to frame (Reduce flashing).
 */
const LIT = { fit: 0xfaf3e6, floor: 0xece3d4, ceil: 0xfdf8ee };

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** A grid of world boxes { x0, x1, z0, z1, y0, y1, tag }, for what is near a point. */
export class BoxGrid {
  constructor() {
    this.cells = new Map();
    this.stamp = 0;
  }

  add(q) {
    q.mark = 0;
    const i0 = Math.floor(q.x0 / CELL);
    const i1 = Math.floor(q.x1 / CELL);
    const j0 = Math.floor(q.z0 / CELL);
    const j1 = Math.floor(q.z1 / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 100003 + j;
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(q);
      }
    }
  }

  /** Each box within r of (x, z), once. */
  near(x, z, r, fn) {
    this.stamp++;
    const i0 = Math.floor((x - r) / CELL);
    const i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((z - r) / CELL);
    const j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const l = this.cells.get(i * 100003 + j);
        if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const q = l[k];
          if (q.mark === this.stamp) continue;
          q.mark = this.stamp;
          fn(q);
        }
      }
    }
  }

  /** Is the point inside (or within r of) any box? */
  at(x, y, z, r) {
    const l = this.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!l) return false;
    for (let k = 0; k < l.length; k++) {
      const q = l[k];
      if (y < q.y0 || y > q.y1) continue;
      if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) return true;
    }
    return false;
  }
}

/** The World Map's other fields by name (its data is in memory whenever it is the map; fetched here only then). */
let WF = null;
function worldFieldNames() {
  if (WF && WF.names) return WF.names;
  if (!WF) {
    WF = {};
    import('../../world/worldmap/preview.js').then((m) => {
      const dep = m.departure ? m.departure() : null;
      // A passenger flight from here is a real leg, 40 km or more (features/passenger WORLD_LEG_MIN), to a field an airliner can use.
      WF.names = m.AIRPORTS.filter((a) => !dep || (a.id !== dep.id && Math.hypot(a.x - dep.x, a.z - dep.z) >= 40000 && a.length >= 1300)).map((a) => a.name);
    }).catch(() => {
      WF = null;
    });
  }
  return null;
}

/** The flights on the boards: what is really on the stands, then what is really moving. */
export function flightRows(sim, P, nowMin) {
  const ap = sim.apron;
  const rows = [];
  // Where the flights go: the other airports a passenger can fly to (features/passenger) — the civil island maps' fields,
  // or on the World Map its own fields — so a board's "to" is where a passenger on it lands.
  const here = MAP && MAP.id;
  const fields = here === 'world-preview' ? worldFieldNames() : null;
  const places = (fields || MAPS.filter((m) => (!m.game || m.game === 'flight') && !/airbase|nunatak/.test(m.id) && m.id !== here).map((m) => m.name))
    .filter((n) => n && !/preview|world map/i.test(n));
  const to = (i) => places[(i * 7 + 3) % places.length] || 'Kestrel Island';
  const clock = (m) => {
    const t = Math.floor(m) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  const parked = (ap && ap.parked) || [];
  const lines = passengerAirlines();
  let i = 0;
  for (const g of P.gates) {
    if (!g.stand || !g.stand.occupant) continue;
    // What is parked there, in its own paint; Low parks nothing, but the stand still has its flight.
    const p = parked.find((q) => q.stand === g.stand);
    const id = p ? String(p.key || '').split('|')[1] : '';
    const l = AIRLINE_LIVERIES.find((q) => q.id === id) || (p ? null : lines[g.number % lines.length]);
    if (!l) continue;
    const n = 100 + ((g.number * 37 + l.id.length * 11) % 800);
    const left = 12 + i * 14 - (nowMin % 60) * 0.2;
    rows.push({
      time: clock(nowMin + Math.max(4, left)),
      flight: `${radioBrand(l)} ${n}`,
      to: to(g.number + i),
      gate: g.number,
      // For the board's own picker (activities.js): which stand, so the flight can be boarded.
      stand: g.stand,
      status: left < 10 ? 'Final call' : left < 22 ? 'Boarding' : 'On time',
    });
    i++;
  }
  const tr = Array.isArray(sim.traffic) ? sim.traffic : [];
  for (const t of tr) {
    if (!t || !t.callsign || rows.length >= 10) continue;
    if (t.phase === 'parked' || t.phase === 'cruise') continue;
    rows.push({
      time: clock(nowMin + rows.length * 3),
      flight: t.callsign,
      to: to(rows.length + 5),
      gate: '-',
      status: t.onGround ? 'Taxiing' : 'Departed',
    });
  }
  return rows;
}

export class Interior {
  constructor(sim, lay) {
    this.sim = sim;
    this.lay = lay;
    this.P = planInterior(lay);
    this.e = AIRPORT.elev;
    this.tier = (sim.settings && sim.settings.quality) || 'high';
    this.low = this.tier === 'low';
    this.group = new THREE.Group();
    this.group.name = 'terminal:inside';
    this.group.visible = false;
    this.ready = false;
    this.open = false;
    this.failed = false;
    this.grid = new BoxGrid();
    this.textures = [];
    this.materials = [];
    this.people = [];
    this.crowd = null;
    this.saved = null;
    this.boardT = 0;
    this.gen = this.steps();
    this.stepsDone = 0;
    this.longestStep = 0;
    this.boardCanvas = null;
    this.boardTex = null;
    /**
     * The jet bridges (features/jetway, fetched when a walker is at a gate):
     * each gate door's leaves, and — while somebody is on a bridge — its floor
     * (x, z, feetY) -> height or null, and where the camera may be.
     */
    this.jets = [];
    /** The concourse wings (wing.js), where the building has them. */
    this.wings = null;
    this.jetFloor = null;
    this.jetCam = null;
    this.inJet = false;
    /**
     * Christmas (./festive.js, fetched only while the holiday decorations are up): `fest` what is built, `festOn`
     * whether it is up, `festSolids` its solid things in the grid (they stay there, moved under the ground when it
     * comes down: a grid has no way to take a box out).
     */
    this.fest = null;
    this.festOn = false;
    this.festT = 0;
    this.festSolids = null;
    this.festMod = null;
    this.hook = (x, z, y) => {
      const q = fromWorld(this.P, x, z);
      // Out past the glass, the only floor up there is a bridge's.
      if (q.b < JET.b0 && this.jetFloor) {
        const j = this.jetFloor(x, z, y);
        if (j !== null) return j;
      }
      const f = floorIn(this.P, q.u, q.b, y - this.e);
      return f === null ? null : f + this.e;
    };
  }

  /** Run steps for up to `ms` this frame; true when it is all done. */
  pump(ms = 3) {
    if (this.ready || this.failed) return this.ready;
    if (this.waiting) return false;
    const t0 = performance.now();
    do {
      const s0 = performance.now();
      let r;
      try {
        r = this.gen.next();
      } catch (e) {
        console.warn('[walk-in] the inside did not build; the terminal stays shut', e);
        this.failed = true;
        return false;
      }
      this.longestStep = Math.max(this.longestStep, performance.now() - s0);
      this.stepsDone++;
      if (r.done) {
        this.ready = true;
        return true;
      }
    } while (performance.now() - t0 < ms && !this.waiting);
    return false;
  }

  *steps() {
    const P = this.P;
    const e = this.e;
    const atlas = new Atlas(this.low, P.wings.length > 0);
    yield* atlas.cells(P);
    const sheet = atlas.texture();
    const floorT = floorTexture();
    yield;
    const ceilT = ceilingTexture();
    this.textures.push(sheet, floorT, ceilT);
    const basic = (o) => {
      const m = new THREE.MeshBasicMaterial({ fog: false, ...o });
      this.materials.push(m);
      return m;
    };
    const out = {};
    yield* buildRoom(P, atlas, e, out);
    // A hub's concourse wings (wing.js): into meshes of their own, a length at a time.
    if (P.wings.length) yield* buildWings(P, atlas, e, out);
    const add = (bake, mat, name) => {
      const m = bake.mesh(mat, name);
      if (m) this.group.add(m);
      return m;
    };
    const mats = {};
    this.fit = add(out.fit, (mats.fit = basic({ map: sheet, vertexColors: true, color: LIT.fit })), 'inside:fittings');
    // It does not rain in here: drawn before the rain, so the rain's own update cannot undo it.
    this.fit.onBeforeRender = () => {
      const rain = this.indoors && this.sim.rain;
      if (rain && rain.material) rain.material.uniforms.uOpacity.value = 0;
    };
    yield;
    add(out.floor, (mats.floor = basic({ map: floorT, vertexColors: true, color: LIT.floor })), 'inside:floors');
    add(out.ceil, (mats.ceil = basic({ map: ceilT, vertexColors: true, color: LIT.ceil })), 'inside:ceilings');
    const glass = add(out.glass, (mats.glass = basic({ vertexColors: true, transparent: true, opacity: 0.1, depthWrite: false })), 'inside:glass');
    if (glass) glass.renderOrder = 2;
    yield;
    this.boardCanvas = boardCanvas();
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    drawBoard(this.boardCanvas, 'Departures', flightRows(this.sim, P, nowMin), festiveOn());
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(this.boardTex);
    add(out.board, (mats.board = basic({ map: this.boardTex, vertexColors: true, toneMapped: false })), 'inside:boards');
    yield;
    if (out.wings && out.wings.length) {
      this.wings = new Wings(this, out.wings, mats);
      yield;
    }
    this.buildKerb(out, sheet);
    this.extraSolids = out.solids || [];
    this.buildGrid();
    yield;
    this.buildDoors();
    this.bands = outerBands(P, this.sim.apron, e);
    if (this.bands) {
      this.bands.visible = false;
      this.sim.apron.group.add(this.bands);
    }
    yield;
    this.buildPeople();
    yield;
    // Things to do in here (activities.js): sit down, watch the aeroplanes, a coffee, the boards.
    try {
      this.acts = new Activities(this, flightRows);
    } catch (e) {
      console.warn('[walk-in] nothing to do inside this time', e);
      this.acts = null;
    }
    yield;
    // Christmas, if the decorations are up: fetched and hung now, a part a frame, so it is there (and its programs
    // warm) when the doors open.
    if (festiveOn()) {
      this.waiting = true;
      let mod = null;
      const go = () => {
        this.waiting = false;
      };
      this.festModule().then((m) => {
        mod = m;
      }).then(go, go);
      yield;
      if (mod && festiveOn() && !this.fest) {
        const gen = mod.festiveSteps(P, e, this.festOpts());
        let r = gen.next();
        while (!r.done) {
          yield;
          r = gen.next();
        }
        this.festOn = true;
        this.hangFestive(r.value);
        yield;
      }
    }
    // Up to the GPU one a frame, and the programs linked off the main thread, before anybody looks.
    const r = this.sim.renderer;
    for (const t of this.textures) {
      if (r && r.initTexture) r.initTexture(t);
      yield;
    }
    if (r && this.sim.camera && this.sim.scene) {
      this.waiting = true;
      const done = () => {
        this.waiting = false;
      };
      warmShadersAsync(r, this.group, this.sim.camera, this.sim.scene, { show: [this.group] }).then(done, done);
      yield;
    }
  }

  buildGrid() {
    const P = this.P;
    const F = P.F;
    const fz = (b) => F.z(P.T.front + b);
    for (const s of [...P.solids, ...(this.extraSolids || [])]) {
      const xa = F.x(s.u0);
      const xb = F.x(s.u1);
      const za = fz(s.b0);
      const zb = fz(s.b1);
      this.grid.add({
        x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb),
        y0: this.e + s.y0, y1: this.e + s.y1, tag: s.tag,
      });
    }
  }

  /**
   * The holiday decorations, up or down (./festive.js: fetched the first time they go up, built once, freed when they
   * come down). Resolves true when what is there has changed.
   */
  setFestive(on) {
    on = !!on;
    if (on === this.festOn) return Promise.resolve(false);
    this.festOn = on;
    this.boardT = 0;
    if (!on) {
      this.dropFestive();
      return Promise.resolve(true);
    }
    return this.festModule().then((m) => {
      // (It may have come down again, or the building gone, while this was fetched.)
      if (!m || !this.festOn || this.fest || this.gone) return false;
      this.hangFestive(m.buildFestive(this.P, this.e, this.festOpts()));
      return true;
    });
  }

  /** ./festive.js, fetched once (null if it would not load: the building is whole without it). */
  festModule() {
    if (!this.festMod) {
      this.festMod = import('./festive.js').catch((e) => {
        console.warn('[walk-in] the decorations did not go up', e);
        this.festMod = null;
        return null;
      });
    }
    return this.festMod;
  }

  festOpts() {
    const r = this.sim.renderer;
    return { low: this.low, pixelRatio: r && r.getPixelRatio ? r.getPixelRatio() : 1 };
  }

  hangFestive(built) {
    this.fest = built;
    this.group.add(built.group);
    this.solidFestive(true);
    this.boardT = 0;
  }

  dropFestive() {
    this.solidFestive(false);
    if (this.fest) this.fest.dispose();
    this.fest = null;
  }

  /** The decorations' solid things (the tree, the shops' trees, a pot by the seats): in the walker's way while they are up. */
  solidFestive(on) {
    if (on && !this.festSolids && this.fest) {
      const F = this.P.F;
      const fz = (b) => F.z(this.P.T.front + b);
      this.festSolids = this.fest.plan.solids.map((s) => {
        const xa = F.x(s.u0);
        const xb = F.x(s.u1);
        const za = fz(s.b0);
        const zb = fz(s.b1);
        const q = { x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb), y0: this.e + s.y0, y1: this.e + s.y1, tag: s.tag, up: [this.e + s.y0, this.e + s.y1] };
        this.grid.add(q);
        return q;
      });
    }
    for (const q of this.festSolids || []) {
      q.y0 = on ? q.up[0] : -1e6;
      q.y1 = on ? q.up[1] : -1e6;
    }
  }

  /**
   * The kerb's planting and signs (dress.js): outside the building, so in the
   * sun's light and the night's, and out from the moment they are built, not
   * from the moment the doors open: trees do not appear at seventy metres.
   * Only ever on foot: back in the seat the first frame puts them away.
   */
  buildKerb(out, sheet) {
    const ap = this.sim.apron;
    const g = new THREE.Group();
    g.name = 'terminal:kerb';
    const lit = out.kerb && ap && ap.mats && ap.mats.vc ? out.kerb.mesh(ap.mats.vc, { name: 'kerb:planting', cast: !this.low }) : null;
    if (lit) g.add(lit);
    const palms = kerbPalms(out.palms, !this.low);
    if (palms) {
      this.materials.push(palms.material);
      g.add(palms);
    }
    const signs = out.kerbSigns && out.kerbSigns.mesh(new THREE.MeshBasicMaterial({ map: sheet, vertexColors: true, color: 0xdcdcdc }), 'kerb:signs');
    if (signs) {
      this.materials.push(signs.material);
      g.add(signs);
    }
    // Asked every frame it is out (never culled, so never skipped): is anybody still on foot?
    const last = g.children[g.children.length - 1];
    if (last) {
      last.frustumCulled = false;
      last.onBeforeRender = () => {
        if (!onFoot.active) g.visible = false;
      };
    }
    this.kerb = g;
    this.sim.apron.group.add(g);
  }

  /** A second pair of sliding doors at the wall inside each lobby: frosted, so the lobby is its own space. */
  buildDoors() {
    const P = this.P;
    const n = P.doors.length;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xb9ccd6, transparent: true, opacity: 0.72, fog: false });
    this.materials.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, n * 2);
    mesh.name = 'inside:doors';
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.doorGeo = geo;
    this.doorMesh = mesh;
    this.doors = P.doors.map((d) => ({ d, open: 0 }));
    this.doors.forEach((_, i) => this.poseDoor(i));
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
    this.buildGateDoors(geo);
  }

  /** The doors onto the jet bridges: two leaves each, shut until features/jetway says a bridge is there to walk onto. */
  buildGateDoors(geo) {
    this.jets = this.P.gates.filter((g) => g.jet).map((g) => ({ g, open: 0, want: false }));
    if (!this.jets.length) return;
    const mat = new THREE.MeshBasicMaterial({ color: 0x6f8494, fog: false });
    this.materials.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, this.jets.length * 2);
    mesh.name = 'inside:gate-doors';
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.gateMesh = mesh;
    this.jets.forEach((_, i) => this.poseGate(i));
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  poseGate(i) {
    const { g, open } = this.jets[i];
    const P = this.P;
    const z = P.F.z(P.T.front + (JET.b0 + JET.b1) / 2);
    const y = this.e + UP + FLOOR + JET.h / 2;
    const hw = JET.hw;
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      // Each leaf slides into the portal's side as it opens.
      _m.compose(_p.set(P.F.x(g.link + s * (hw / 2 + hw * 0.97 * open)), y, z), _q.identity(), _s.set(hw, JET.h, 0.06));
      this.gateMesh.setMatrixAt(i * 2 + k, _m);
    }
  }

  /** The gate doors that are shut (or not open enough to walk through), as solids near (x, z). */
  gateSolids(x, z, add) {
    const P = this.P;
    for (const j of this.jets) {
      if (j.open > 0.92) continue;
      const cx = P.F.x(j.g.link);
      const cz = P.F.z(P.T.front + 0.25);
      if (Math.abs(cx - x) > 6 || Math.abs(cz - z) > 6) continue;
      add(cx, cz, 0, 0.4, JET.hw + 0.05, this.e + UP - 0.2, this.e + UP + JET.top, 'the gate door');
    }
  }

  /**
   * A hole in the terminal's own glass at each gate door (world/apron.js draws
   * the apron wall as one pane, the first of 'terminal-glass'): the pane again,
   * less the doorways, while the building is open. Nobody sees the holes from
   * outside: the bridge's fixed link stands over each.
   */
  cutGlass() {
    const P = this.P;
    const ap = this.sim.apron;
    const mesh = ap && ap.group && ap.group.getObjectByName('terminal-glass');
    if (!mesh || !P.jets.length || this.glassWas) return;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    const nrm = g.attributes.normal;
    const names = Object.keys(g.attributes);
    if (g.index || !pos || !uv || !nrm || names.length !== 3 || pos.count < 6) return;
    /*
     * The front panes: six corners each in one upright plane along x, the
     * head's first and then one for each wing (apron.js draws the fronts
     * before any end or back). Each is drawn again less the doorways in it.
     */
    const z = pos.getZ(0);
    const n = [nrm.getX(0), nrm.getY(0), nrm.getZ(0)];
    const top = this.e + UP + JET.h + 0.04;
    const bot = this.e + UP;
    const holes = P.jets.map((u) => {
      const a = P.F.x(u - JET.hw);
      const c = P.F.x(u + JET.hw);
      return { a: Math.min(a, c), b: Math.max(a, c) };
    });
    const p = [];
    const t = [];
    let panes = 0;
    for (let o = 0; o + 6 <= pos.count; o += 6) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ua = 0, ub = 0, va = 0, vb = 0;
      let flat = true;
      for (let i = o; i < o + 6; i++) {
        if (Math.abs(pos.getZ(i) - z) > 1e-3) flat = false;
        const x = pos.getX(i);
        const y = pos.getY(i);
        if (x < x0) { x0 = x; ua = uv.getX(i); }
        if (x > x1) { x1 = x; ub = uv.getX(i); }
        if (y < y0) { y0 = y; va = uv.getY(i); }
        if (y > y1) { y1 = y; vb = uv.getY(i); }
      }
      if (!flat || !(x1 > x0) || !(y1 > y0)) break;
      panes++;
      // Which way round the pane was wound: keep it.
      const ax = pos.getX(o + 1) - pos.getX(o), ay = pos.getY(o + 1) - pos.getY(o);
      const bx = pos.getX(o + 2) - pos.getX(o), by = pos.getY(o + 2) - pos.getY(o);
      const ccw = ax * by - ay * bx > 0;
      const quad = (xa, xb, ya, yb) => {
        if (xb - xa < 1e-3 || yb - ya < 1e-3) return;
        const c = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]];
        const order = ccw ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const k of order) {
          p.push(c[k][0], c[k][1], z);
          t.push(ua + ((c[k][0] - x0) / (x1 - x0)) * (ub - ua), va + ((c[k][1] - y0) / (y1 - y0)) * (vb - va));
        }
      };
      const mine = holes.filter((h) => h.b > x0 && h.a < x1);
      for (const [a, c] of spans(x0, x1, mine)) quad(a, c, y0, y1);
      for (const h of mine) {
        quad(Math.max(x0, h.a), Math.min(x1, h.b), y0, Math.min(y1, Math.max(y0, bot)));
        quad(Math.max(x0, h.a), Math.min(x1, h.b), Math.max(y0, Math.min(y1, top)), y1);
      }
    }
    if (!panes) return;
    const front = p.length / 3;
    const rest = pos.count - panes * 6;
    const P3 = new Float32Array((front + rest) * 3);
    const N3 = new Float32Array((front + rest) * 3);
    const T2 = new Float32Array((front + rest) * 2);
    P3.set(p);
    T2.set(t);
    for (let i = 0; i < front; i++) N3.set(n, i * 3);
    P3.set(pos.array.subarray(panes * 18, pos.count * 3), front * 3);
    N3.set(nrm.array.subarray(panes * 18, pos.count * 3), front * 3);
    T2.set(uv.array.subarray(panes * 12, pos.count * 2), front * 2);
    const cut = new THREE.BufferGeometry();
    cut.setAttribute('position', new THREE.BufferAttribute(P3, 3));
    cut.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
    cut.setAttribute('uv', new THREE.BufferAttribute(T2, 2));
    cut.boundingSphere = g.boundingSphere;
    cut.boundingBox = g.boundingBox;
    this.glassWas = { mesh, whole: g, cut };
    mesh.geometry = cut;
  }

  mendGlass() {
    const w = this.glassWas;
    if (!w) return;
    this.glassWas = null;
    if (w.mesh.geometry === w.cut) w.mesh.geometry = w.whole;
    w.cut.boundingSphere = null;
    w.cut.boundingBox = null;
    w.cut.dispose();
  }

  poseDoor(i) {
    const { d, open } = this.doors[i];
    const P = this.P;
    const b = d.side === 'air' ? 0.16 : P.D - 0.16;
    const z = P.F.z(P.T.front + b);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      const x = d.x + s * (d.hw / 2 + d.hw * 0.96 * open);
      _m.compose(_p.set(x, this.e + d.h / 2, z), _q.identity(), _s.set(d.hw, d.h, 0.07));
      this.doorMesh.setMatrixAt(i * 2 + k, _m);
    }
  }

  buildPeople() {
    const P = this.P;
    const B = (this.busy = busyness(this.lay));
    const max = Math.round((PEOPLE[this.tier] || PEOPLE.high) * B.max);
    const busy = B.busy;
    const rnd = makeRandom(4021);
    const list = [];
    this.taken = new Set();
    const e = this.e;
    const add = (u, b, y, fu, fb, o = {}) => {
      if (list.length >= max) return null;
      const x = P.F.x(u);
      const z = P.F.z(P.T.front + b);
      const dx = P.F.x(u + fu) - x;
      const dz = P.F.z(P.T.front + b + fb) - z;
      const person = {
        x, y: e + y, z, yaw: Math.atan2(-dx, -dz), walk: rnd() * 6, moving: false, shift: rnd() * 6,
        outfit: 5, bag: rnd() < 0.45, hidden: false, look: Math.floor(rnd() * 997), sit: false, route: null, ...o,
      };
      list.push(person);
      return person;
    };
    // Queues and check-in staff first: they say what the hall is for. Two desks open on each island, a line at each.
    for (const isl of P.islands) {
      for (const f of [0.28, 0.72]) {
        const c = isl.u0 + (f + (rnd() - 0.5) * 0.12) * (isl.u1 - isl.u0);
        add(c, isl.b - 0.2, FLOOR, 0, 1, { outfit: 7, bag: false });
        const q = 1 + Math.floor(rnd() * 3) + Math.round(busy * 6);
        for (let i = 0; i < q; i++) add(c + (rnd() - 0.5) * 0.5, isl.b + 1.5 + i * 0.9, FLOOR, 0, -1, { bag: rnd() < 0.8 });
      }
    }
    // Security: a line at every lane, an officer at each scanner, one more past the frames.
    for (const l of P.sec.lanes) {
      const q = 1 + Math.floor(rnd() * 3) + Math.round(busy * 6);
      for (let i = 0; i < q; i++) add(l.u + 2 + (rnd() - 0.5) * 0.3, P.B + 0.6 + i * 0.85, FLOOR, 0, -1, { bag: rnd() < 0.7 });
      add(l.u - 1.05, P.B - 1.2, FLOOR, 1, 0, { outfit: 7, bag: false });
      if (l.id === 2) add(l.u + 2, P.B - 3.8, FLOOR, 0, 1, { outfit: 7, bag: false });
    }
    // The shops: somebody behind every counter; a queue at the coffee; people at the tables and the shelves.
    for (const s of P.shops) {
      // (A wing's people are the wing's own: wing.js.)
      if (s.wing) continue;
      const mu = (s.u0 + s.u1) / 2;
      const fitted = s.u1 - s.u0 - 3;
      if (s.kind === 'coffee' || s.kind === 'burger' || s.kind === 'pizza') {
        add(mu + (rnd() - 0.5) * 2, s.b1 - 1.6, UP + FLOOR, 0, -1, { outfit: 7, bag: false });
        const q = (s.kind === 'coffee' ? 2 + Math.floor(rnd() * 3) : Math.floor(rnd() * 3)) + Math.round(busy * 3);
        for (let i = 0; i < q; i++) add(mu + (rnd() - 0.5) * 0.6, s.b1 - 3.8 - i * 0.85, UP + FLOOR, 0, 1, { bag: rnd() < 0.5 });
        for (const k of [-1, 1]) {
          if (rnd() < 0.45 - busy * 0.4) continue;
          const tu = mu + k * fitted * 0.28;
          add(tu - 0.85, s.b0 + 1.9, UP + FLOOR, 1, 0, { bag: false });
          if (rnd() < 0.6) add(tu + 0.85, s.b0 + 1.9, UP + FLOOR, -1, 0, { bag: false });
        }
      } else {
        add(mu + (rnd() - 0.5) * fitted * 0.6, s.b0 + 1.2, UP + FLOOR, rnd() - 0.5, 1, { bag: rnd() < 0.6 });
        if (rnd() < 0.7) add(mu + (rnd() - 0.5) * fitted * 0.6, s.b1 - 1.5, UP + FLOOR, 0, -1, { outfit: 7, bag: false });
      }
    }
    // At the glass between the gates: somebody watching the aeroplanes.
    const headGates = P.gates.filter((g) => !g.wing);
    for (let i = 0; i < headGates.length - 1; i++) {
      if (rnd() < 0.55 - busy * 0.5) continue;
      const u = (headGates[i].u + headGates[i + 1].u) / 2 + (rnd() - 0.5) * 3;
      add(u, 0.95, UP + FLOOR, 0, -1, { bag: rnd() < 0.5 });
      if (rnd() < 0.3 + busy * 0.5) add(u + 0.7, 1.0, UP + FLOOR, 0, -1, { bag: false });
    }
    // The lounge: somebody at the desk, a few in the armchairs.
    const L = P.lounge;
    add(L.desk.u + 0.6, L.desk.b + 0.95, UP + FLOOR, 0, -1, { outfit: 7, bag: false });
    let guests = 0;
    L.sets.forEach((q, k) => {
      if (guests >= 4 + Math.round(busy * 8) || rnd() > 0.3 + busy * 0.4) return;
      const s = rnd() < 0.5 ? -1 : 1;
      if (add(q.u + s * 0.8, q.b + 0.02, UP + FLOOR, 0, 1, { sit: true, bag: false })) this.taken.add(`L${k}:${s}`);
      guests++;
    });
    // A few on the move, downstairs and up.
    const movers = Math.round(max * 0.28);
    for (let i = 0; i < movers; i++) {
      const r = P.routes[i % P.routes.length];
      const t = rnd();
      const a = r.pts[0];
      const c = r.pts[1];
      const p = add(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, r.y, 1, 0, { route: r, t, dir: rnd() < 0.5 ? 1 : -1, v: 1.05 + rnd() * 0.45, moving: true, outfit: i % 9 === 8 ? 6 : 5, bag: rnd() < 0.75 });
      if (p) p.len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    }
    // And the gates fill up. Which seats are taken is kept, for a walker who wants one (activities.js).
    P.seatBlocks.forEach((q, k) => {
      const n = Math.round((q.u1 - q.u0) / 0.62);
      const w = (q.u1 - q.u0) / n;
      for (let i = 0; i < n; i++) {
        if (rnd() > 0.25 + busy * 0.5) continue;
        const s = rnd() < 0.5 ? -1 : 1;
        if (add(q.u0 + (i + 0.5) * w, q.b + s * 0.42, UP + FLOOR, 0, s, { sit: true, bag: false })) this.taken.add(`${k}:${i}:${s}`);
      }
    });
    if (this.wings) this.wings.people(rnd, busy, this.taken);
    this.people = list;
    this.crowd = new Crowd(Math.max(1, list.length), { simple: this.low, rnd, indoor: true });
    this.crowd.mesh.frustumCulled = false;
    this.crowd.group.name = 'inside:people';
    this.group.add(this.crowd.group);
  }

  stepPeople(dt, cam) {
    const F = this.P.F;
    const front = this.P.T.front;
    for (const p of this.people) {
      const r = p.route;
      if (!r) continue;
      p.t += (p.dir * p.v * dt) / p.len;
      if (p.t > 1 || p.t < 0) {
        p.dir = -p.dir;
        p.t = Math.max(0, Math.min(1, p.t));
      }
      const a = r.pts[0];
      const c = r.pts[1];
      const u = a[0] + (c[0] - a[0]) * p.t;
      const b = a[1] + (c[1] - a[1]) * p.t;
      const x = F.x(u);
      const z = F.z(front + b);
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx || dz) p.yaw = Math.atan2(-dx, -dz);
      p.x = x;
      p.z = z;
      p.walk += p.v * dt * STRIDE;
    }
    if (this.crowd) this.crowd.draw(this.people, cam);
  }

  /** The parts of the apron's merged meshes this building replaces. */
  parts() {
    const ap = this.sim.apron;
    const g = ap && ap.group;
    if (!g || !ap.shellCut) return [];
    const out = [];
    const wall = g.getObjectByName('terminal-walls');
    const vc = g.getObjectByName('apron-structures');
    if (wall) out.push([wall, [ap.shellCut.wall]]);
    if (vc) out.push([vc, ap.shellCut.vc]);
    return out;
  }

  /** Into the world: see the note at the top. */
  show() {
    if (this.open || !this.ready) return false;
    if (this.acts) this.acts.on();
    const ap = this.sim.apron;
    this.saved = [];
    for (const [mesh, ranges] of this.parts()) {
      const pos = mesh.geometry.attributes.position;
      for (const [a, b] of ranges) {
        const span = pos.array.slice(a * 3, b * 3);
        this.saved.push({ pos, a, span });
        pos.array.fill(0, a * 3, b * 3);
        pos.addUpdateRange(a * 3, (b - a) * 3);
      }
      pos.needsUpdate = true;
    }
    this.lining = ap.group.getObjectByName('terminal-door-lining');
    if (this.lining) this.lining.visible = false;
    if (this.bands) this.bands.visible = true;
    this.marked = OBSTACLES.filter((o) => /the terminal$/.test(o.what || '') && o.y0 < this.e + 3);
    for (const o of this.marked) o.walkIn = true;
    forgetObstacles();
    setFloorHook(this.hook);
    try {
      this.cutGlass();
    } catch (e) {
      console.warn('[walk-in] the glass at the gate doors stays whole', e);
    }
    this.group.visible = true;
    if (this.kerb) this.kerb.visible = true;
    this.open = true;
    return true;
  }

  /** Out of the world: everything as it was. */
  hide() {
    if (!this.open) return;
    if (this.acts) this.acts.off();
    this.open = false;
    this.group.visible = false;
    if (this.wings) this.wings.hide();
    if (this.crowd) this.crowd.group.visible = true;
    setFloorHook(null);
    this.mendGlass();
    this.jetFloor = null;
    this.jetCam = null;
    this.inJet = false;
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      j.want = false;
      if (j.open) {
        j.open = 0;
        this.poseGate(i);
        this.gateMesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const o of this.marked || []) o.walkIn = false;
    this.marked = null;
    forgetObstacles();
    for (const s of this.saved || []) {
      s.pos.array.set(s.span, s.a * 3);
      s.pos.addUpdateRange(s.a * 3, s.span.length);
      s.pos.needsUpdate = true;
    }
    this.saved = null;
    if (this.lining) this.lining.visible = true;
    if (this.bands) this.bands.visible = false;
  }

  /** Is (x, z) under this roof? */
  under(x, z) {
    const q = fromWorld(this.P, x, z);
    if (q.b <= 0 || q.b >= this.P.D) return false;
    return (q.u > this.P.cu0 && q.u < this.P.cu1) || !!wingOf(this.P, q.u, q.b);
  }

  /** May the camera be here? Not in a wall, a floor or a ceiling. */
  camBlocked(x, y, z) {
    if (this.grid.at(x, y, z, 0.15)) return true;
    const q = fromWorld(this.P, x, z);
    const P = this.P;
    const wg = wingOf(P, q.u, q.b);
    // A wing: one floor, nothing under it, its own ceiling.
    if (wg && (q.u < P.cu0 || q.u > P.cu1)) return y - this.e > wg.ceil - 0.25 || y - this.e < UP + 0.3;
    if (q.u < P.cu0 || q.u > P.cu1 || q.b < 0 || q.b > P.D) return false;
    const Y = y - this.e;
    if (Y > CEIL - 0.25) return true;
    if (q.b < P.B && Y > CEIL_LOW - 0.1 && Y < UP + 0.3) {
      return !P.holes.some((h) => q.u > h.u0 && q.u < h.u1 && q.b > h.b0 && q.b < h.b1);
    }
    return false;
  }

  /** Every frame it is open. */
  update(dt, walker, cam) {
    const list = this.sim.apron && this.sim.apron.doors;
    let moved = false;
    for (let i = 0; i < this.doors.length; i++) {
      const D = this.doors[i];
      const q = D.d;
      const near = Math.hypot(q.x - walker.x, q.z - walker.z) < 5.5 && walker.y < this.e + 3;
      if (near && list && list[q.id] && this.sim.apron.wantDoor) this.sim.apron.wantDoor(q.id);
      const target = near ? 1 : 0;
      if (D.open !== target) {
        D.open = target > D.open ? Math.min(1, D.open + dt * 1.6) : Math.max(0, D.open - dt * 1.2);
        this.poseDoor(i);
        moved = true;
      }
    }
    if (moved) this.doorMesh.instanceMatrix.needsUpdate = true;
    moved = false;
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      const target = j.want ? 1 : 0;
      if (j.open === target) continue;
      j.open = target > j.open ? Math.min(1, j.open + dt * 1.5) : Math.max(0, j.open - dt * 1.2);
      this.poseGate(i);
      moved = true;
    }
    if (moved) this.gateMesh.instanceMatrix.needsUpdate = true;
    const wu = this.wings ? fromWorld(this.P, walker.x, walker.z).u : 0;
    // Well down a wing the head house's crowd is specks through the way in: not drawn, not stepped.
    const away = !!this.wings && (wu < this.P.cu0 - HEAD_PEOPLE_M || wu > this.P.cu1 + HEAD_PEOPLE_M);
    if (this.crowd && this.crowd.group.visible === away) this.crowd.group.visible = !away;
    if (!away) this.stepPeople(dt, cam);
    if (this.wings) this.wings.update(dt, wu, walker.y > this.e + 2.5, cam);
    if (this.acts) this.acts.update(dt, walker);
    this.festT -= dt;
    if (this.festT <= 0) {
      this.festT = FESTIVE_EVERY;
      this.setFestive(festiveOn());
    }
    this.boardT -= dt;
    if (this.boardT <= 0) {
      this.boardT = BOARD_EVERY;
      const now = new Date();
      drawBoard(this.boardCanvas, 'Departures', flightRows(this.sim, this.P, now.getHours() * 60 + now.getMinutes()), this.festOn);
      this.boardTex.needsUpdate = true;
    }
  }

  dispose() {
    this.hide();
    this.gone = true;
    this.festOn = false;
    this.dropFestive();
    if (this.acts) this.acts.dispose();
    this.acts = null;
    if (this.crowd) this.crowd.dispose();
    if (this.wings) this.wings.dispose();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.doorMesh) this.doorMesh.dispose();
    if (this.gateMesh) this.gateMesh.dispose();
    for (const t of this.textures) t.dispose();
    for (const m of this.materials) m.dispose();
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.bands) {
      this.bands.geometry.dispose();
      if (this.bands.parent) this.bands.parent.remove(this.bands);
    }
    if (this.kerb) {
      for (const o of this.kerb.children) {
        o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      }
      if (this.kerb.parent) this.kerb.parent.remove(this.kerb);
      this.kerb = null;
    }
    this.textures = [];
    this.materials = [];
    this.people = [];
  }
}

export function createInterior(sim, lay) {
  return new Interior(sim, lay);
}
