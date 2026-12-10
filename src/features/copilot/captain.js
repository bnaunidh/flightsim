/**
 * The captain's hands (features/copilot): a whole short trip, flown through
 * the same controls the player has.
 *
 *   start-up    the engines (aircraft-power.js quickStart, or the starter)
 *   pushback    the airport's own tug (airport-services.js), off a stand
 *   taxi        along the airfield's real taxiways (traffic/field.js: the
 *               taxiway, its connectors, the holding point and the line-up the
 *               AI traffic uses), at a walking-pace taxi — moved along the
 *               route as the tug moves you (simple, and it never runs onto
 *               the grass)
 *   take-off    the flight model: brakes on, thrust up for the clearance, the
 *               roll, rotate, climb out (tests/features/circuit-pilot.js's
 *               control law)
 *   climb, cruise, descent   the game's own Autopilot ("level" with NAV over
 *               a route of waypoints), its own instance
 *   approach    the Autopilot's approach mode to the destination runway
 *               (its approachTo: positions, intercepts, the glide path)
 *   landing     where the approach hands back: the centreline, three degrees,
 *               the flare, spoilers, reverse, brakes
 *   taxi in     off at a connector and on to a stand (or the apron, at a
 *               World Map field the world was not built round)
 *
 * Every control goes out through sim.override (main.js applies it after the
 * player's input), so nothing here touches the flight model's state except
 * the taxi, which writes the pose as the tug does. `phase` says what it is
 * doing; `resume()` picks the plan up from wherever the aeroplane is now (the
 * player handing back, a recovery done).
 */
import * as THREE from '../../vendor/three.module.js';
import { Autopilot, apSpeedLimits } from '../../flight/autopilot.js';
import { SPEC } from '../../aircraft/physics.js';
import { performanceFor } from '../../aircraft/types.js';
import { AIRPORT, ISLANDS, heightAt, isOnAnyRunway } from '../../world/terrain.js';
import { thresholdOf } from '../../world/navfield.js';
import { airportLayout, standTaken, standFits, typeSize, NOSE_STOP } from '../../world/airport-layout.js';
import { Draft } from '../traffic/path.js';
import { buildField, lineupDraft, holdPoint, runwayFor, uTurn, uTurnWidth } from '../traffic/field.js';
import { perfFor } from '../traffic/planner.js';
import { __airportServices as SVC, holdBridgeBack } from '../airport-services.js';

const KT = 0.514444;
const D2R = Math.PI / 180;
const FT = 3.28084;
const TAN3 = Math.tan(3 * D2R);
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _f = new THREE.Vector3();
const S_flare = (cap) => !!(cap.fin && cap.fin.flare);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (d) => ((((d + 540) % 360) + 360) % 360) - 180;

/** The aeroplane's true heading now, from its attitude (degrees). */
export function headingNow(ac) {
  _f.set(0, 0, -1).applyQuaternion(ac.quat);
  return ((Math.atan2(_f.x, -_f.z) / D2R) + 360) % 360;
}

/** Put the aeroplane at (x, z) facing `hdg`, rolling at `v` m/s — as the tug's push does (airport-services.js stepPush). */
export function placeOnGround(ac, x, z, hdg, v) {
  ac.pos.x = x;
  ac.pos.z = z;
  const h = hdg * D2R;
  ac.vel.x = Math.sin(h) * v;
  ac.vel.z = -Math.cos(h) * v;
  if (ac.omega) ac.omega.set(0, 0, 0);
  const dh = wrap(hdg - headingNow(ac));
  if (Math.abs(dh) > 1e-4) {
    _q.setFromAxisAngle(UP, -dh * D2R);
    ac.quat.premultiply(_q).normalize();
  }
  // The ground assist holds the heading the pilot last chose (physics.js): this one.
  if ('_rollHeading' in ac) ac._rollHeading = hdg;
}

/**
 * A ground route followed at taxi speed: slower in the turns, stopping at its
 * end. Pure numbers; `pose(out)` is where it is.
 */
export class GroundRoute {
  constructor(path, { v0 = 0, vmax = 7, accel = 0.7, decel = 0.9, lat = 1.1, yaw = Infinity } = {}) {
    this.p = path;
    this.s = 0;
    this.v = v0;
    this.vmax = vmax;
    this.accel = accel;
    this.decel = decel;
    this.lat = lat;
    // How fast she may swing her nose round on the wheels (rad/s; perfFor's taxiYaw):
    // the captain steers like a pilot, crawling round a tight corner.
    this.yaw = yaw;
    this.i = 0;
    this.done = path.length < 0.5;
  }

  get left() {
    return this.p.length - this.s;
  }

  /** One step; `cap` caps the speed (0: hold where you are, for the traffic). */
  step(dt, cap = Infinity) {
    if (this.done) return true;
    const P = this.p;
    // The tightest turn in the next stretch, and the stop at the end.
    let k = 0;
    const look = 8 + (this.v * this.v) / (2 * this.decel);
    for (let j = this.i; j < P.n && P.s[j] < this.s + look; j++) k = Math.max(k, Math.abs(P.kappa[j]));
    let want = this.vmax;
    if (k > 1e-4) want = Math.min(want, Math.sqrt(this.lat / k), this.yaw / k);
    want = Math.min(want, Math.sqrt(2 * this.decel * Math.max(0, this.left - 0.3)));
    want = Math.max(want, Math.min(0.8, this.left));
    want = Math.min(want, cap);
    this.v = this.v < want ? Math.min(want, this.v + this.accel * dt) : Math.max(want, this.v - this.decel * 1.6 * dt);
    this.s = Math.min(P.length, this.s + this.v * dt);
    this.i = P.seek(this.s, this.i);
    if (this.left < 0.25) {
      this.s = P.length;
      this.v = 0;
      this.done = true;
    }
    return this.done;
  }

  pose(out = {}) {
    const P = this.p;
    const i = Math.min(this.i, P.n - 2);
    if (P.n < 2) {
      out.x = P.x[0];
      out.z = P.z[0];
      out.h = 0;
      return out;
    }
    const ds = P.s[i + 1] - P.s[i] || 1;
    const t = clamp((this.s - P.s[i]) / ds, 0, 1);
    out.x = P.x[i] + (P.x[i + 1] - P.x[i]) * t;
    out.z = P.z[i] + (P.z[i + 1] - P.z[i]) * t;
    const h0 = P.hdg[i] / D2R;
    const h1 = P.hdg[i + 1] / D2R;
    out.h = (h0 + wrap(h1 - h0) * t + 360) % 360;
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* The airfield on the ground                                          */
/* ------------------------------------------------------------------ */

/**
 * The ground geometry of a field the route planner can use: the loaded
 * airport's (traffic/field.js buildField), or a World Map field's own
 * pavement (its layout, in its own frame), turned into the same shape.
 */
export function groundField(dest) {
  if (!dest || dest.loaded) {
    const f = buildField();
    if (f && f.ok) {
      f.loaded = true;
      return f;
    }
    return null;
  }
  const L = dest.layout;
  if (!L || !Array.isArray(L.pavement)) return null;
  const tw = L.pavement.find((p) => p.kind === 'taxiway');
  const cons = L.pavement.filter((p) => p.kind === 'connector');
  if (!tw || !cons.length) return null;
  const twZl = (tw.z0 + tw.z1) / 2;
  const side = Math.sign(twZl) || -1;
  const hw = dest.halfWidth;
  const holdW = hw + Math.max(8, (Math.abs(twZl) - hw) * 0.45);
  const apron = L.pavement.find((p) => p.kind === 'apron');
  const half = dest.length / 2;
  return {
    ok: true,
    loaded: false,
    cx: dest.x,
    cz: dest.z,
    length: dest.length,
    halfWidth: hw,
    west: dest.x - half,
    east: dest.x + half,
    side,
    twZ: dest.z + twZl,
    holdZ: dest.z + side * holdW,
    twX0: dest.x + tw.x0,
    twX1: dest.x + tw.x1,
    connectors: cons.map((c) => dest.x + (c.x0 + c.x1) / 2).filter((x) => Math.abs(x - dest.x) < half - 30).sort((a, b) => a - b),
    r2: null,
    apron: apron ? { x: dest.x + (apron.x0 + apron.x1) / 2, z: dest.z + (apron.z0 + apron.z1) / 2 } : null,
    awayDeg: side < 0 ? 0 : 180,
  };
}

/** A free stand this type fits on (the one it came from first), or null. */
export function pickStand(typeId, prefer = null) {
  let lay;
  try {
    lay = airportLayout();
  } catch (e) {
    return null;
  }
  if (!lay || !Array.isArray(lay.stands) || !lay.stands.length) return null;
  const sz = typeSize(typeId) || {};
  const fits = (st) => {
    try {
      return !standTaken(st) && (!sz.span || standFits(st, sz.span, sz.length));
    } catch (e) {
      return !standTaken(st);
    }
  };
  if (prefer && lay.stands.includes(prefer) && fits(prefer)) return prefer;
  return lay.stands.find(fits) || null;
}

/* ------------------------------------------------------------------ */
/* The captain                                                         */
/* ------------------------------------------------------------------ */

export class Captain {
  /**
   * `C` is the session (features/copilot/index.js): say(key, slots, opts),
   * ask(taskId), isDone(taskId), radio(text). `trip`: { dir, F (the
   * destination's approach field), dest (null on an island map: back here),
   * route [{ x, z, name }], cruiseFt, standFrom }.
   */
  constructor(sim, C, trip) {
    this.sim = sim;
    this.C = C;
    this.trip = trip;
    this.phase = 'ready';
    this.t = 0;
    this.pt = 0; // seconds in this phase
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 1 };
    this.ap = new Autopilot();
    const ap = this.ap;
    ap.planFor = (ac) => (ap.mode === 'approach' ? ap.approachTo(ac, this.trip.F) : Autopilot.prototype.planFor.call(ap, ac));
    this.wp = 0;
    this.departed = false;
    this.landed = false;
    this.ground = null;
    this.flags = {};
    this.fin = null;
    this.log = [];
    const type = sim.aircraftType;
    this.typeId = type.id;
    this.perf = performanceFor(type.id);
    this.tperf = perfFor(type);
    this.vRot = this.perf.stallLanding * KT * 1.25;
    this.vApp = Math.max(30, this.perf.stallLanding * KT * 1.3);
    const L = apSpeedLimits(SPEC);
    this.vClimbK = clamp(Math.round(this.perf.stallClean * 1.55 / 5) * 5, L.lo, Math.min(L.hi, 230));
    this.vCruiseK = clamp(250, L.lo, Math.min(L.hi, 260));
  }

  note(s) {
    this.log.push(`${this.t.toFixed(0)}s ${this.phase}: ${s}`);
    if (this.log.length > 80) this.log.shift();
  }

  go(phase) {
    if (this.phase === phase) return;
    this.note(`→ ${phase}`);
    this.phase = phase;
    this.pt = 0;
  }

  get ac() {
    return this.sim.aircraft;
  }

  /* ---------------- geometry ---------------- */

  /** The departure field's approach-field record (the loaded airport), landing `dir`. */
  departureF() {
    const r = AIRPORT.runway;
    return { cx: r.cx, cz: r.cz, elev: AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir: this.trip.dir };
  }

  /* ---------------- the controls ---------------- */

  /** Every frame (after the physics). */
  update(dt) {
    const ac = this.ac;
    if (!ac || ac.crashed) return;
    this.t += dt;
    this.pt += dt;
    if (!ac.onGround) this.departed = true;
    const fn = this[`_${this.phase.replace(/-(\w)/g, (m, c) => c.toUpperCase())}`];
    if (typeof fn === 'function') fn.call(this, dt, ac);
  }

  hold(brakes = 1) {
    const o = this.out;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    o.throttle = 0;
    o.brakes = brakes;
  }

  /* ---------------- on the ground before departure ---------------- */

  _ready(dt, ac) {
    this.hold(1);
    if (this.pt > 1.5) this.go('checklist');
  }

  _checklist(dt, ac) {
    this.hold(1);
    if (this.pt < 0.2) this.C.ask('checklist');
    if (this.C.isClosed('checklist') || this.pt > 40) this.go('start');
  }

  _start(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) {
      if (ac.engineOn && !(ac.starting > 0)) {
        this.go('started');
        return;
      }
      this.C.say('start');
      this.C.startEngines();
    }
    if (ac.engineOn && !(ac.starting > 0) && this.pt > 2) this.go('started');
    else if (this.pt > 30 && !ac.engineOn) {
      // Start again: a realistic start may want its switches (aircraft-power.js); quick start puts them all on.
      this.C.startEngines();
      this.pt = 0.1;
    }
  }

  _started(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) this.C.say('started');
    if (this.pt > 3) {
      const st = SVC.standUnder ? SVC.standUnder(this.sim) : null;
      this.go(st && this.trip.field && this.trip.field.loaded ? 'push' : 'taxi-out');
    }
  }

  _push(dt, ac) {
    this.hold(0);
    const S = SVC.S;
    const f = this.flags;
    if (this.pt < dt * 1.5) {
      const st = SVC.standUnder(this.sim);
      f.pushTry = 0;
      this.C.radio('pushReq', { stand: st ? st.number : '' });
      ac.parkingBrake = false;
    }
    if (this.pt < 2.5) return;
    if (S.state === 'onStand' || S.state === 'idle') {
      if (!(f.pushTry > 0)) {
        f.pushTry = 1;
        if (!SVC.callCrew(this.sim)) {
          this.note('no ground crew here: taxiing straight out');
          this.go('taxi-out');
          return;
        }
      }
    }
    if (S.state === 'calling') SVC.crewNow(this.sim);
    if (S.state === 'serviced') {
      f.pushT = (f.pushT || 0) - dt;
      if (f.pushT <= 0) {
        f.pushT = 1.5;
        try {
          holdBridgeBack(this.sim, true);
        } catch (e) {
          /* the bridge comes away with the push anyway */
        }
        SVC.startPush(this.sim);
      }
    }
    if (S.state === 'pushed' || (this.pt > 90 && S.state !== 'pushback')) {
      ac.parkingBrake = false;
      this.C.say('pushDone');
      this.go('taxi-out');
    }
  }

  /** The route from here to the holding point of the departure runway. */
  planTaxiOut() {
    const ac = this.ac;
    const field = this.trip.field;
    const h = headingNow(ac);
    const x = ac.pos.x;
    const z = ac.pos.z;
    const perf = this.tperf;
    if (!field) return this.planStraightToRunway();
    const rw = runwayFor(field, this.trip.dir);
    const cx = rw.depConnector;
    const hp = holdPoint(field, cx, perf);
    const r = perf.taxiR || (perf.length >= 44 ? 24 : 14);
    const pts = [{ x, z, r: 0 }];
    // A little straight ahead first, on the way she points, so the route starts as she faces.
    const fx = Math.sin(h * D2R);
    const fz = -Math.cos(h * D2R);
    const onTw = Math.abs(z - field.twZ) < 6;
    const ahead = onTw ? 12 : 22;
    pts.push({ x: x + fx * ahead, z: z + fz * ahead, r: onTw ? r : 10 });
    if (!onTw) pts.push({ x: x + fx * ahead, z: field.twZ, r });
    if (hp.onTaxiway) pts.push({ x: hp.x, z: field.twZ, r: 0 });
    else {
      pts.push({ x: cx, z: field.twZ, r });
      pts.push({ x: cx, z: field.holdZ, r: 0 });
    }
    this.depConnector = cx;
    return new Draft().fillet(pts, 3, 6).finish();
  }

  /** No taxiway the planner knows: straight across to the runway's centreline at the departure end. */
  planStraightToRunway() {
    const ac = this.ac;
    const F = this.departureF();
    const thr = thresholdOf(F);
    if (this.backtrack && this.trip.field) {
      // Back down the runway to its start, turned round there (traffic/field.js uTurn, as the AI traffic backtracks).
      this.backtrack = false;
      const field = this.trip.field;
      const w = uTurnWidth(field);
      const d = new Draft(ac.pos.x, ac.pos.z);
      uTurn(d, F.dir, field.cz, w, -(field.side || -1));
      const turnAt = thr.x + F.dir * (40 + w + 12);
      d.line(turnAt, field.cz, 3);
      uTurn(d, -F.dir, field.cz, w, -(field.side || -1));
      d.line(turnAt + F.dir * 15, field.cz, 3);
      return d.finish();
    }
    const x1 = thr.x + F.dir * 60;
    const pts = [{ x: ac.pos.x, z: ac.pos.z, r: 0 }, { x: x1, z: F.cz, r: 20 }, { x: x1 + F.dir * 40, z: F.cz, r: 0 }];
    this.straightLineup = true;
    return new Draft().fillet(pts, 3, 6).finish();
  }

  _taxiOut(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      ac.parkingBrake = false;
      this.ground = new GroundRoute(this.planTaxiOut(), { vmax: this.tperf.taxi || 7, yaw: this.tperf.taxiYaw });
      this.C.say('taxi');
      if (ac.flapStep() < 1) this.C.ask('flapsTakeoff');
    }
    o.throttle = 0.22;
    o.brakes = 0;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go(this.straightLineup ? 'stabilise' : 'hold-short');
    }
  }

  followGround(dt) {
    const g = this.ground;
    const cap = this.trafficCap(g, dt);
    const done = g.step(dt, cap);
    const p = g.pose(this._pose || (this._pose = {}));
    placeOnGround(this.ac, p.x, p.z, p.h, g.v);
    return done;
  }

  /**
   * The AI traffic on the ground (features/traffic.js publishes sim.traffic):
   * anything on the route ahead within stopping distance and a wing's width
   * holds her where she is — they keep the same rule for us. Held a minute
   * nose to nose (each waiting for the other), she creeps on under the
   * collision check's ground creep (features/sky.js GROUND_MIN_CLOSING), as a
   * marshaller would wave her past.
   */
  trafficCap(g, dt) {
    const list = this.sim.traffic;
    const f = this.flags;
    if (!Array.isArray(list) || !list.length) {
      f.trafficT = 0;
      return Infinity;
    }
    const P = g.p;
    const half = this.halfSpan || (this.halfSpan = Math.max(8, ((typeSize(this.typeId) || {}).span || 30) / 2));
    const look = 25 + (g.v * g.v) / (2 * g.decel) + (this.tperf.length || 30) * 0.5;
    const ax = this.ac.pos.x;
    const az = this.ac.pos.z;
    // The nearest point of the route ahead with somebody on it (metres along it from her).
    let near = Infinity;
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (!e || !e.pos || !e.onGround) continue;
      if (Math.abs(e.pos.x - ax) > look + 80 || Math.abs(e.pos.z - az) > look + 80) continue;
      const clear = half + 16;
      for (let j = g.i; j < P.n && P.s[j] < g.s + look; j++) {
        if (P.s[j] < g.s + 2) continue;
        if (Math.hypot(e.pos.x - P.x[j], e.pos.z - P.z[j]) < clear) {
          near = Math.min(near, P.s[j] - g.s);
          break;
        }
      }
    }
    if (near === Infinity) {
      f.trafficT = 0;
      return Infinity;
    }
    // Follow, slowing to a stop a length short of it — not stop-start behind one taxiing ahead.
    const gap = Math.max(0, near - (this.tperf.length || 30) * 0.5 - 12);
    const cap = Math.sqrt(2 * g.decel * gap) * 0.8;
    if (cap > 0.5) {
      f.trafficT = 0;
      return cap;
    }
    if (!(f.trafficT > 0)) this.trafficHolds = (this.trafficHolds || 0) + 1;
    f.trafficT = (f.trafficT || 0) + dt;
    if (f.trafficT > 0.5 && !f.trafficSaid) {
      f.trafficSaid = true;
      this.C.say('trafficHold');
    }
    return f.trafficT > 60 ? 1 : 0;
  }

  _holdShort(dt, ac) {
    this.hold(1);
    if (this.pt < dt * 1.5) this.C.radio('holdShort');
    if (this.pt > 4 && (this.C.isClosed('flapsTakeoff') || this.pt > 20)) this.go('lineup');
  }

  _lineup(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      const field = this.trip.field;
      const rw = runwayFor(field, this.trip.dir);
      const lu = lineupDraft(field, rw, this.tperf, this.depConnector != null ? this.depConnector : rw.depConnector);
      // From where she is (the holding point), then the planner's line-up.
      const d = new Draft(ac.pos.x, ac.pos.z);
      for (let i = 0; i < lu.draft.n; i++) d.push(lu.draft.xs[i], lu.draft.zs[i]);
      this.ground = new GroundRoute(d.finish(), { vmax: Math.min(6, this.tperf.taxi || 6), yaw: this.tperf.taxiYaw });
      this.C.say('lineup');
    }
    o.throttle = 0.2;
    o.brakes = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go('stabilise');
    }
  }

  _stabilise(dt, ac) {
    // Brakes on, thrust up: the tower's clearance (atc-director.js: lined up, real power) comes now.
    const o = this.out;
    this.hold(1);
    ac.parkingBrake = true;
    o.throttle = 0.66;
    if (this.pt < dt * 1.5) {
      this.C.say('stabilise');
      if (ac.flapStep() < 1) ac.setFlaps(1);
      // The runway's line, whichever way the line-up left her.
      const F = this.departureF();
      this.rollHdg = F.dir > 0 ? 90 : 270;
      this.rollZ = F.cz;
    }
    // Nobody on the runway ahead or about to land on it: the clearance means nothing otherwise.
    if (this.runwayBusy()) {
      o.throttle = 0.25;
      this.flags.rwyHeld = (this.flags.rwyHeld || 0) + dt;
      if (!this.flags.rwySaid) {
        this.flags.rwySaid = true;
        this.C.say('runwayBusy');
      }
      this.pt = Math.min(this.pt, 1);
      return;
    }
    const cleared = !!(this.sim.atc && this.sim.atc.said && this.sim.atc.said.clearance);
    if ((cleared && this.pt > 3) || this.pt > 9) {
      ac.parkingBrake = false;
      this.C.say('roll');
      this.go('takeoff');
    }
  }

  _takeoff(dt, ac) {
    const o = this.out;
    const F = this.departureF();
    const cross = (ac.pos.z - this.rollZ) * (F.dir > 0 ? -1 : 1); // + left of the centreline
    const hdg = ac.heading;
    o.throttle = 1;
    o.brakes = 0;
    // Somebody on the runway ahead before rotation: stop, and wait for it (then the rest of the runway, or back round).
    if (ac.onGround && ac.ias < this.vRot * 0.85 && this.runwayBusy(Math.max(400, (ac.groundSpeed * ac.groundSpeed) / 3 + 250))) {
      this.flags.rejected = true;
      this.rejects = (this.rejects || 0) + 1;
      this.C.say('reject', null, { urgent: true });
      this.go('reject');
      return;
    }
    if (ac.onGround) {
      const want = this.rollHdg + clamp(cross * 0.6, -15, 15);
      o.yaw = clamp(wrap(want - hdg) * 0.08, -1, 1);
      o.roll = clamp(-ac.bankAngleDeg() * 0.05, -0.5, 0.5);
      o.pitch = ac.ias > this.vRot ? 0.45 : 0;
      if (!this.flags.eighty && ac.ias > 80 * KT * Math.min(1, this.vRot / (100 * KT))) {
        this.flags.eighty = true;
        this.C.say('eighty');
      }
      if (!this.flags.rotate && ac.ias > this.vRot) {
        this.flags.rotate = true;
        this.C.say('rotate');
      }
      return;
    }
    // In the air: ten degrees up, wings level on the runway's heading.
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    const want = this.rollHdg + clamp(cross * 0.05, -20, 20);
    this.bankTo(clamp(wrap(want - hdg) * 0.8, -15, 15));
    o.pitch = clamp((10 - ac.pitchAngleDeg()) * 0.05 - ac.omega.x * 0.3, -0.5, 0.6);
    if (!this.flags.positive && ac.vs > 1.5 && ac.agl > 8) {
      this.flags.positive = true;
      this.C.say('positive');
      this.C.ask('gearUp');
    }
    if (ac.agl > 120) this.go('climb');
  }

  /** Stopping on the runway for traffic in the way of the take-off, then on when it has gone. */
  _reject(dt, ac) {
    const o = this.out;
    o.throttle = 0;
    o.brakes = 1;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (ac.groundSpeed > 0.5) return;
    if (this.runwayBusy(1500)) {
      this.pt = 0;
      return;
    }
    if (this.pt < 3) return;
    // Enough runway left for this aeroplane? Roll from here; otherwise back round to the start of it.
    const F = this.departureF();
    const left = (F.cx + F.dir * (F.length / 2) - ac.pos.x) * F.dir;
    if (left > (this.tperf.toraNeed || 1500)) this.go('stabilise');
    else {
      this.straightLineup = true;
      this.backtrack = true;
      this.go('taxi-out');
    }
  }

  /**
   * Is the departure runway in use by the AI traffic: on it, ahead of her
   * within `ahead` metres (all of it by default), or low on final to it?
   */
  runwayBusy(ahead = Infinity, groundOnly = false) {
    const list = this.sim.traffic;
    if (!Array.isArray(list) || !list.length) return false;
    const F = this.departureF();
    const ac = this.ac;
    const me = (ac.pos.x - F.cx) * F.dir;
    const half = F.length / 2;
    /*
     * How far off the centreline still counts as "on final to it": 400 m — but
     * at an international field the arrivals come down the PARALLEL runway,
     * 240 m away, and one of those is not about to be on hers. Measured at
     * Haven with the traffic there: 2 take-offs in 16 rejected, and one never
     * begun in 15 minutes, each for an arrival 240 m off on the other final.
     */
    let lat = 400;
    const more = AIRPORT.runways;
    if (Array.isArray(more)) {
      for (const p of more) {
        if (!p || !Number.isFinite(p.cz) || Math.abs(((p.headingDeg ?? 90) % 180) - 90) > 1) continue;
        const sep = Math.abs(p.cz - F.cz);
        if (sep > 60) lat = Math.min(lat, sep / 2);
      }
    }
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (!e || !e.pos) continue;
      const a = (e.pos.x - F.cx) * F.dir;
      const off = Math.abs(e.pos.z - F.cz);
      if (e.onGround) {
        if (off < F.halfWidth + 22 && a > me - 40 && a < Math.min(half + 60, me + ahead)) return true;
      } else if (!groundOnly) {
        const agl = e.pos.y - F.elev;
        // On final to either end, low and close: about to be on it.
        if (off < lat && agl < 250 && Math.abs(a) < half + 3000) return true;
      }
    }
    return false;
  }

  bankTo(wantBank) {
    const ac = this.ac;
    const bank = ac.bankAngleDeg();
    this.out.roll = clamp((wantBank - bank) * 0.055 - ac.omega.z * 0.55, -0.7, 0.7);
  }

  /* ---------------- in the air: the Autopilot ---------------- */

  engage(mode, altFt, vsFpm = 1500) {
    const ap = this.ap;
    const ac = this.ac;
    ap.nav = this.routeNav();
    ap.setMode(mode);
    if (altFt != null) ap.selectedAltFt = clamp(Math.round(altFt), 500, 12000);
    ap.selectedVsFpm = vsFpm;
    if (mode === 'level') ap.targetAltFt = ap.selectedAltFt;
    if (!ap.engaged) ap.setEngaged(true, ac);
    if (mode === 'level') {
      ap.targetAltFt = ap.selectedAltFt;
      ap.levelOff = false;
    }
  }

  /** NAV over the trip's route (autopilot.js `nav`): the next waypoint, or null at its end. */
  routeNav() {
    const self = this;
    return {
      steer(ac) {
        const R = self.trip.route;
        while (self.wp < R.length) {
          const p = R[self.wp];
          const d = Math.hypot(p.x - ac.pos.x, p.z - ac.pos.z);
          const radius = (ac.groundSpeed * ac.groundSpeed) / (9.81 * Math.tan(25 * D2R));
          if (d > Math.max(900, radius * 1.3)) break;
          if (p.name && !p.quiet) self.C.say('waypoint', { via: p.name });
          self.wp++;
        }
        return self.wp < R.length ? R[self.wp] : null;
      },
      label() {
        const p = self.trip.route[self.wp];
        return p ? (p.code || 'WPT') : 'END';
      },
      onHeadingSelected() {},
    };
  }

  flyAp(dt) {
    const ac = this.ac;
    const c = this.ap.update(dt, ac, null);
    const o = this.out;
    o.pitch = c.pitch;
    o.roll = c.roll;
    o.yaw = c.yaw;
    o.throttle = c.throttle;
    o.brakes = 0;
  }

  _climb(dt, ac) {
    if (this.pt < dt * 1.5) {
      this.engage('level', this.trip.cruiseFt, 1500);
      this.ap.targetSpeedKts = this.vClimbK;
      this.C.say('apOn', { alt: `${Math.round(this.trip.cruiseFt).toLocaleString('en-GB')} feet` });
    }
    if (ac.agl > 250 && ac.gearDown === false && !this.flags.flapsUpAsked) {
      this.flags.flapsUpAsked = true;
      this.C.ask('flapsUp');
    }
    if (this.ap.levelOff || ac.readouts().altFt > this.trip.cruiseFt - 150) {
      this.ap.targetSpeedKts = this.vCruiseK;
      this.go('cruise');
    }
    this.navEnd(dt);
  }

  _cruise(dt, ac) {
    if (this.pt < dt * 1.5) {
      this.C.say('cruise', { alt: `${Math.round(this.trip.cruiseFt).toLocaleString('en-GB')} feet`, via: this.trip.viaName });
      this.C.ask('radio', 25);
    }
    // A long leg: down to the approach's height in good time (25 km out).
    const D = this.trip.F;
    const toField = Math.hypot(ac.pos.x - D.cx, ac.pos.z - D.cz);
    if (this.trip.dest && toField < 26000 && !this.flags.descending) {
      this.flags.descending = true;
      this.C.say('descent');
      this.ap.setSelectedAlt((D.elev + 760) * FT);
    }
    this.navEnd(dt);
  }

  navEnd(dt) {
    const R = this.trip.route;
    // On the way to the base point: down to the approach's platform, 1,500 ft over the field.
    const B = R[this.wp];
    if (!this.flags.platform && B && B.base && Math.hypot(B.x - this.ac.pos.x, B.z - this.ac.pos.z) < 10000) {
      this.flags.platform = true;
      if (!this.flags.descending) this.C.say('descent');
      this.flags.descending = true;
      this.ap.setMode('level');
      this.ap.setSelectedAlt((this.trip.F.elev + 460) * FT);
      this.ap.targetAltFt = this.ap.selectedAltFt;
      this.ap.selectedVsFpm = 1200;
    }
    this.flyAp(dt);
    if (this.wp >= R.length) this.go('approach');
  }

  /** Round again: the base point and the fix from wherever she is, at the platform height. */
  _reposition(dt, ac) {
    if (this.pt < dt * 1.5) {
      const F = this.trip.F;
      const side = Math.sign(ac.pos.z - F.cz) || 1;
      this.trip.route = approachLegs(F, side);
      this.wp = 0;
      this.flags.platform = false;
      this.fin = null;
      this.engage('level', (F.elev + 460) * FT, 1200);
      this.ap.targetSpeedKts = Math.max(this.vApp / KT + 45, apSpeedLimits(SPEC).lo);
      this.repositions = (this.repositions || 0) + 1;
      this.note('round again via the base point');
    }
    this.navEnd(dt);
  }

  _approach(dt, ac) {
    const ap = this.ap;
    if (this.pt < dt * 1.5) {
      ap.nav = null;
      ap.setMode('approach');
      ap.handedBack = null;
      ap.targetSpeedKts = Math.max(this.vApp / KT + 45, apSpeedLimits(SPEC).lo);
      if (!this.flags.approachSaid) this.C.say('approach', { rw: this.C.slots().rw });
      this.flags.approachSaid = true;
      this.C.ask('approachChecklist');
      this.flags.flaps1 = this.flags.gear = this.flags.flaps2 = this.flags.flaps3 = false;
    }
    this.flyAp(dt);
    const out = ap.approachOut != null ? ap.approachOut : 99999;
    const f = this.flags;
    if (!f.flaps1 && out < 10000) {
      f.flaps1 = true;
      this.C.ask('flaps1');
    }
    const gearOk = ac.airspeed < (SPEC.maxGearSpeed || 99) * 0.95;
    if (!f.gear && out < 7500 && gearOk) {
      f.gear = true;
      this.C.ask('gearDown');
    }
    // Asked and missed, or refused while too fast: down as soon as the speed allows.
    if (f.gear && !ac.gearDown && gearOk && this.C.isClosed('gearDown')) ac.toggleGear();
    // The approach mode's own go-round is a straight line back at the runway: ours is the base point and the fix.
    this.flags.repoT = ap._repositioning ? (this.flags.repoT || 0) + dt : 0;
    if (this.flags.repoT > 1) {
      this.go('reposition');
      return;
    }
    if (!f.flaps2 && out < 4500 && ac.gearDown) {
      f.flaps2 = true;
      if (ac.flapStep() < 2) {
        ac.setFlaps(2);
        this.C.say('flapsMore');
      }
    }
    // The speed comes back with the configuration.
    const vA = this.vApp / KT;
    ap.targetSpeedKts = ac.flapStep() >= 2 ? vA + 8 : ac.flapStep() >= 1 ? vA + 22 : vA + 45;
    if (ap.handedBack) {
      const why = ap.handedBack;
      ap.handedBack = null;
      this.note(why);
      ap.setEngaged(false, ac);
      this.go('final');
    }
  }

  /** The landing runway's frame. */
  landFrame() {
    const F = this.trip.F;
    const thr = thresholdOf(F);
    const h = (F.dir > 0 ? 90 : 270) * D2R;
    const f = [Math.sin(h), -Math.cos(h)];
    const l = [-Math.cos(h), -Math.sin(h)];
    const giant = (this.tperf.length || 0) > 60;
    const tdIn = giant ? 320 : 200;
    return { F, thr, hdg: F.dir > 0 ? 90 : 270, f, l, td: { x: thr.x + f[0] * tdIn, z: F.cz + f[1] * tdIn } };
  }

  _final(dt, ac) {
    const o = this.out;
    const R = this.landFrame();
    const F = R.F;
    if (!this.fin) {
      this.fin = { I: 0, Is: 0, Ix: 0, flare: false, td: false };
      // Pick the integrators up where the Autopilot left the controls: no step in the pitch or the power.
      this.fin.I = o.pitch;
      this.fin.Is = o.throttle - 0.45;
      this.C.say('established');
      if (!ac.gearDown) ac.toggleGear();
    }
    const S = this.fin;
    const dx = ac.pos.x - R.thr.x;
    const dz = ac.pos.z - F.cz;
    const along = dx * R.f[0] + dz * R.f[1];
    const cross = dx * R.l[0] + dz * R.l[1];
    const toGo = (R.td.x - ac.pos.x) * R.f[0] + (R.td.z - ac.pos.z) * R.f[1];
    if (!ac.gearDown && !ac.onGround) ac.toggleGear();
    if (toGo < 3000 && ac.flapStep() < 3 && !ac.onGround) {
      ac.setFlaps(3);
      if (!this.flags.flaps3) {
        this.flags.flaps3 = true;
        this.C.say('flapsFull');
      }
    }
    // Not stable near the runway, or somebody on it (back here, where the traffic is ours to see): round again.
    const hgt = ac.pos.y - F.elev;
    if (!this.trip.dest && !S_flare(this) && toGo < 2500 && toGo > 150 && this.runwayBusy(Infinity, true)) {
      this.C.say('runwayBusy');
      this.go('go-around');
      return;
    }
    if (!S.flare && !ac.onGround && (Math.abs(cross) > 45 || hgt - Math.max(0, toGo) * TAN3 > 70) && toGo < 1200 && toGo > -200) {
      this.go('go-around');
      return;
    }
    S.Ix = clamp(S.Ix + cross * dt * 0.004, -8, 8);
    const wantHdg = R.hdg + clamp(cross * (toGo < 3000 ? 0.12 : 0.05) + S.Ix, -30, 30);
    const wantY = F.elev + Math.max(0, toGo) * TAN3;
    const ffVs = -ac.groundSpeed * TAN3;
    const vApp = this.vApp;
    if (!S.flare && !ac.onGround && hgt < Math.max(10, -ac.vs * 3)) {
      S.flare = true;
      this.C.say('flare');
    }
    if (!this.flags.minimums && hgt < 70) {
      this.flags.minimums = true;
      this.C.say('minimums');
    }
    if (ac.onGround && (S.flare || hgt < 3)) {
      S.td = true;
      this.landed = true;
      this.touchAlong = along;
      this.go('rollout');
      return;
    }
    const err = wrap(wantHdg - ac.heading);
    const lim = ac.agl < 150 ? 15 : 25;
    const lim2 = S.flare ? 6 : lim;
    this.bankTo(ac.onGround ? 0 : clamp(err * 0.8, -lim2, lim2));
    let wantVs = clamp((wantY - ac.pos.y) * 0.08 + ffVs, -8, 7);
    if (hgt < 40) wantVs = Math.max(wantVs, -3.5);
    if (S.flare) wantVs = hgt > 2.5 ? -1.4 : -0.7;
    S.I = clamp(S.I + (wantVs - ac.vs) * dt * 0.03, -0.4, 0.5);
    const bank = ac.bankAngleDeg();
    o.pitch = clamp(S.I + (wantVs - ac.vs) * 0.12 - ac.omega.x * 0.6 + (Math.abs(bank) / 25) * 0.06, -0.6, 0.75);
    S.Is = clamp(S.Is + (vApp - ac.ias) * dt * 0.01, -0.4, 0.5);
    o.throttle = S.flare ? (ac.agl < 8 ? 0 : 0.2) : clamp(0.45 + (vApp - ac.ias) * 0.05 + S.Is + wantVs * 0.02, 0, 1);
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    o.brakes = 0;
  }

  _goAround(dt, ac) {
    const o = this.out;
    if (this.pt < dt * 1.5) {
      this.C.say('goAround', null, { urgent: true });
      this.fin = null;
      if (ac.flapStep() > 1) ac.setFlaps(1);
      this.flags.minimums = false;
      this.goArounds = (this.goArounds || 0) + 1;
    }
    o.throttle = 1;
    o.brakes = 0;
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    this.bankTo(0);
    o.pitch = clamp((10 - ac.pitchAngleDeg()) * 0.05 - ac.omega.x * 0.3, -0.5, 0.6);
    if (ac.vs > 2 && ac.gearDown && ac.agl > 30) ac.toggleGear();
    if (ac.agl > 200 || this.pt > 25) {
      this.ap.setEngaged(false, ac);
      this.go('reposition');
    }
  }

  /* ---------------- down ---------------- */

  _rollout(dt, ac) {
    const o = this.out;
    const R = this.landFrame();
    if (this.pt < dt * 1.5) {
      this.C.say('touchdown');
      if (SPEC.spoilers) ac.speedbrake = 1;
      if (SPEC.reversers) ac.reverse = 1;
    }
    const cross = (ac.pos.x - R.thr.x) * R.l[0] + (ac.pos.z - R.F.cz) * R.l[1];
    const want = R.hdg + clamp(cross * 0.6, -15, 15);
    o.yaw = clamp(wrap(want - ac.heading) * 0.08, -1, 1);
    o.pitch = 0;
    o.roll = 0;
    o.throttle = 0;
    o.brakes = this.pt > 1 ? 1 : 0.3;
    if (!this.flags.seventy && ac.groundSpeed < 70 * KT) {
      this.flags.seventy = true;
      this.C.say('seventy');
      ac.reverse = 0;
    }
    if (ac.groundSpeed < 11) {
      ac.reverse = 0;
      ac.speedbrake = 0;
      if (ac.flapStep() > 0) ac.setFlaps(0);
      this.go('taxi-in');
    }
  }

  /** From here on the runway (or anywhere on the ground) to a stand, or the apron. */
  planTaxiIn() {
    const ac = this.ac;
    const F = this.trip.F;
    const dir = F.dir;
    const field = this.trip.destField;
    const x = ac.pos.x;
    const z = ac.pos.z;
    const h = headingNow(ac);
    const r = this.tperf.taxiR || ((this.tperf.length || 30) >= 44 ? 24 : 14);
    if (!field) {
      // Nowhere known to taxi: off the runway to its side, and stop.
      const side = 1;
      const pts = [{ x, z, r: 0 }, { x: x + dir * 60, z: F.cz, r: 20 }, { x: x + dir * 90, z: F.cz + side * (F.halfWidth + 30), r: 0 }];
      return { path: new Draft().fillet(pts, 3, 6).finish(), stand: null };
    }
    const onRunway = Math.abs(z - field.cz) < field.halfWidth + 6;
    const d = new Draft(x, z);
    let cx;
    if (onRunway) {
      // The first connector ahead with room to slow for it; or, past the last, turn round for the one behind.
      const ahead = field.connectors.filter((c) => (c - x) * dir > 45).sort((a, b) => (a - b) * dir);
      if (ahead.length) {
        cx = ahead[0];
      } else {
        const behind = field.connectors.slice().sort((a, b) => (b - a) * dir);
        cx = behind[0];
        const w = uTurnWidth(field);
        d.line(x + dir * 15, field.cz, 3);
        uTurn(d, dir, field.cz, w, -(field.side || -1));
      }
      const rr = Math.min(field.halfWidth + 6, 22);
      d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: cx, z: field.cz, r: rr }, { x: cx, z: field.twZ, r }], 3, 6);
    } else {
      const fx = Math.sin(h * D2R);
      const fz = -Math.cos(h * D2R);
      d.fillet([{ x, z, r: 0 }, { x: x + fx * 15, z: z + fz * 15, r: 10 }, { x: x + fx * 15, z: field.twZ, r }], 3, 6);
    }
    let stand = null;
    let end = null;
    if (field.loaded) {
      stand = pickStand(this.typeId, this.trip.standFrom);
      if (stand) end = this.standPose(stand);
    }
    if (!end && field.apron) end = { x: field.apron.x, z: field.apron.z, entryX: field.apron.x };
    if (!end) {
      // A taxiway and nothing to park on: along it a little way, and stop.
      const ex = d.lastX + (field.cx - d.lastX > 0 ? 60 : -60);
      d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: ex, z: field.twZ, r }], 3, 6);
      return { path: d.finish(), stand: null };
    }
    d.fillet([{ x: d.lastX, z: d.lastZ, r: 0 }, { x: end.entryX, z: field.twZ, r }, { x: end.x, z: end.z, r: 0 }], 3, 6);
    return { path: d.finish(), stand };
  }

  /** Where her middle stops on a stand: nose 1.5 m short of its stop line (airport-layout.js NOSE_STOP). */
  standPose(st) {
    let noseLen = (this.tperf.length || 30) / 2;
    try {
      const info = SVC.playerInfo(this.sim);
      if (info && Number.isFinite(info.noseZ)) noseLen = Math.max(2, -info.noseZ);
    } catch (e) {
      /* half the length it is */
    }
    const h = st.headingDeg * D2R;
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    const nx = st.noseX - fx * NOSE_STOP;
    const nz = st.noseZ - fz * NOSE_STOP;
    return { x: nx - fx * noseLen, z: nz - fz * noseLen, entryX: nx - fx * noseLen };
  }

  _taxiIn(dt, ac) {
    const o = this.out;
    if (!this.ground) {
      const plan = this.planTaxiIn();
      this.parkStand = plan.stand;
      this.ground = new GroundRoute(plan.path, { v0: Math.min(ac.groundSpeed, 11), vmax: this.tperf.taxi || 7, yaw: this.tperf.taxiYaw });
      this.C.say('vacate');
      this.flags.taxiInSaid = false;
    }
    if (!this.flags.taxiInSaid && this.pt > 12) {
      this.flags.taxiInSaid = true;
      this.C.say('taxiIn');
    }
    o.throttle = 0.2;
    o.brakes = 0;
    o.pitch = 0;
    o.roll = 0;
    o.yaw = 0;
    if (this.followGround(dt)) {
      this.ground = null;
      this.go('park');
    }
  }

  _park(dt, ac) {
    this.hold(1);
    ac.vel.x = 0;
    ac.vel.z = 0;
    if (this.pt < dt * 1.5) this.C.ask('parkBrake');
    if ((this.C.isClosed('parkBrake') && this.pt > 1.5) || this.pt > 30) this.go('shutdown');
  }

  _shutdown(dt, ac) {
    this.hold(1);
    ac.parkingBrake = true;
    if (this.pt < dt * 1.5) {
      this.C.say('shutdown');
      if (ac.engineOn) ac.stopEngine('shutdown');
    }
    if (this.pt > 3) this.go('done');
  }

  _done() {
    this.hold(1);
  }

  /* ---------------- taking it back ---------------- */

  /** A recovery from whatever the player left her in: wings level, nose up a little, full power. */
  _recover(dt, ac) {
    const o = this.out;
    o.brakes = 0;
    o.throttle = ac.ias < this.vApp * 1.25 ? 1 : ac.ias > (SPEC.vne || 200) * 0.85 ? 0.1 : 0.85;
    o.yaw = clamp((ac.beta || 0) * 1.6, -0.5, 0.5);
    this.bankTo(0);
    const bank = Math.abs(ac.bankAngleDeg());
    const wantPitch = bank > 45 ? 0 : 8;
    o.pitch = clamp((wantPitch - ac.pitchAngleDeg()) * 0.06 - ac.omega.x * 0.4, -0.6, 0.75);
    if (ac.onGround) {
      this.resume();
      return;
    }
    const steady = bank < 10 && ac.vs > -1 && ac.agl > 150;
    this.flags.steadyT = steady ? (this.flags.steadyT || 0) + dt : 0;
    if (this.flags.steadyT > 2) {
      this.C.say('recovered');
      this.resume();
    }
  }

  /** Back to the plan from wherever she is now. */
  resume() {
    const ac = this.ac;
    this.ground = null;
    this.fin = null;
    this.flags.steadyT = 0;
    if (ac.onGround) {
      if (!this.departed) {
        const onRw = isOnAnyRunway(ac.pos.x, ac.pos.z, 6);
        if (onRw && ac.groundSpeed > 15) {
          this.F0 = this.departureF();
          this.rollHdg = this.trip.dir > 0 ? 90 : 270;
          this.rollZ = this.departureF().cz;
          this.go('takeoff');
        } else if (onRw) {
          this.straightLineup = true;
          this.go('taxi-out');
        } else if (['ready', 'checklist', 'start', 'started', 'push'].includes(this.phase) || !ac.engineOn) this.go(ac.engineOn ? 'taxi-out' : 'start');
        else this.go('taxi-out');
        if (this.phase === 'taxi-out') this.straightLineup = !!onRw || this.straightLineup;
      } else if (ac.groundSpeed > 12) this.go('rollout');
      else this.go(['park', 'shutdown', 'done'].includes(this.phase) ? this.phase : 'taxi-in');
      return;
    }
    // In the air.
    this.ap.setEngaged(false, ac);
    if (ac.gearDown && this.wp < this.trip.route.length && ac.agl > 150) {
      ac.toggleGear();
    }
    if (this.wp >= this.trip.route.length || this.landed || (this.trip.route[this.wp] && this.trip.route[this.wp].base)) {
      this.go('reposition');
    } else {
      this.engage('level', this.trip.cruiseFt, 1500);
      this.ap.targetSpeedKts = this.vClimbK;
      this.go(ac.readouts().altFt > this.trip.cruiseFt - 200 ? 'cruise' : 'climb');
      this.pt = 1; // engaged already
    }
  }

  /** The words for the card: what she is doing now. */
  doing() {
    const ac = this.ac;
    const alt = ac ? `${Math.round(ac.readouts().altFt / 100) * 100} ft` : '';
    switch (this.phase) {
      case 'ready':
      case 'checklist': return 'Before start';
      case 'start':
      case 'started': return 'Starting the engines';
      case 'push': return 'Pushing back';
      case 'taxi-out': return 'Taxiing to the runway';
      case 'hold-short': return 'Holding short';
      case 'lineup': return 'Lining up';
      case 'stabilise': return 'Waiting for take-off clearance';
      case 'takeoff': return 'Take-off';
      case 'climb': return `Climbing · ${alt}`;
      case 'cruise': return `Cruise · ${alt}`;
      case 'approach': return `Approach · ${alt}`;
      case 'final': return 'Landing';
      case 'go-around': return 'Going around';
      case 'reject': return 'Stopped for traffic on the runway';
      case 'reposition': return `Positioning for the approach · ${alt}`;
      case 'rollout': return 'Slowing down';
      case 'taxi-in': return 'Taxiing to the stand';
      case 'park':
      case 'shutdown': return 'Parking';
      case 'done': return 'Flight complete';
      case 'recover': return 'Recovering';
      default: return '';
    }
  }
}

/* ------------------------------------------------------------------ */
/* The trip                                                            */
/* ------------------------------------------------------------------ */

/**
 * An island map's trip: off the runway, out over a neighbouring island (the
 * farthest named one within 15 km, or a box if there is none), round the
 * back and down the approach to the same runway. `F` is the field.
 */
export function islandRoute(F) {
  const dir = F.dir;
  const thr = thresholdOf(F);
  const at = (a, c) => ({ x: F.cx + a * dir, z: F.cz + c });
  const out = F.length / 2 + 4500;
  let via = null;
  let best = 0;
  for (const isl of ISLANDS || []) {
    if (!isl || !isl.name) continue;
    const d = Math.hypot(isl.cx - F.cx, isl.cz - F.cz);
    if (d < 2500 || d > 15000) continue;
    if (Math.hypot(isl.cx - F.cx, isl.cz - F.cz) <= (isl.radius || 0)) continue;
    if (d > best) {
      best = d;
      via = isl;
    }
  }
  const pts = [{ ...at(out, 0), code: 'OUT', quiet: true }];
  let c = 5000;
  if (via) {
    pts.push({ x: via.cx, z: via.cz, name: via.name, code: via.name.slice(0, 5).toUpperCase() });
    c = clamp(via.cz - F.cz, -8000, 8000);
    if (Math.abs(c) < 3000) c = (c < 0 ? -1 : 1) * 3000;
  } else {
    pts.push({ ...at(out, c), code: 'TURN', quiet: true });
  }
  pts.push(...approachLegs(F, c < 0 ? -1 : 1));
  void thr;
  return { route: pts, viaName: via ? via.name : 'the coast' };
}

/**
 * The way in to a runway: a base point off to one side (`side` +1 is +z) 13
 * km out, then a fix on the centreline 9 km out — so the approach starts
 * lined up, as an approach is flown, and the Autopilot's approach mode only
 * has the glide path to fly.
 */
export function approachLegs(F, side = 1) {
  const thr = thresholdOf(F);
  return [
    { x: thr.x - F.dir * 13000, z: F.cz + side * 4000, code: 'BASE', quiet: true, base: true },
    { x: thr.x - F.dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true },
  ];
}

/** A World Map trip: climb out, then to a gate 12 km out on the destination's approach. */
export function worldRoute(depF, F) {
  const thr = thresholdOf(F);
  const out = depF.length / 2 + 4000;
  const side = Math.sign(depF.cz - F.cz) || 1;
  void thr;
  return {
    route: [{ x: depF.cx + out * depF.dir, z: depF.cz, code: 'OUT', quiet: true }, ...approachLegs(F, side)],
    viaName: F.name || 'the sea',
  };
}

/** The highest ground (m) under a list of points and the legs between them. */
export function routeTop(pts) {
  let m = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1] || a;
    for (let k = 0; k <= 10; k++) m = Math.max(m, heightAt(a.x + ((b.x - a.x) * k) / 10, a.z + ((b.z - a.z) * k) / 10));
  }
  return m;
}
