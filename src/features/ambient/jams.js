/**
 * Traffic jams: congestion that forms and clears by itself, round the rush hours.
 *
 * The owner, 2026-11-30: "I want HIGHWAYS, more buildings, more roads, traffic jams, etc."
 *
 * A jam is not drawn and not scripted. It is a BOTTLENECK: a stretch of one carriageway (both
 * its lanes) or of one side of a town road where the traffic can only crawl (a lane closed for
 * a breakdown, a merge, too many cars at once). Everything else is the cars' own driving
 * (./cars.js): each keeps its distance from the one in front and brakes for it, so the cars
 * that reach the slow stretch slow down, the ones behind them close up and stop, and a queue
 * grows back up the road as long as cars arrive faster than the bottleneck lets them through.
 * When the bottleneck lifts the front of the queue pulls away first and the rest follow,
 * one after another, as a real queue clears.
 *
 * WHEN. By the game clock (weather.hour): in the morning and evening rush (RUSH) a jam near
 * you is likely and long; off-peak one is rare and short; at night there are none. Never at
 * Low (its few cars make no queue worth the work).
 *
 * WHERE. Round the camera, never on top of it: the bottleneck is put 350 m to 1.1 km from the
 * camera on a highway carriageway (most often) or a town road, with 300 m of road behind it
 * for the queue. While it lasts, cars the follow system brings back into play (cars.js
 * `bring`, which already puts cars on the road out of the player's way) are fed onto the
 * road behind the queue's tail, FEED_OUT metres or more from the camera, driving at the speed
 * of the road: the queue is made by cars arriving at it, not by cars put in it.
 *
 * Nothing allocated per frame; a decision every TICK seconds.
 */
import { sampleLane } from './lanes.js';

/** Seconds between decisions. */
export const TICK = 2;
/** The rush hours (local time on the game clock) and how near the peak a moment is (0..1). */
export const RUSH = Object.freeze([
  { peak: 8.0, half: 1.4 },
  { peak: 17.5, half: 1.6 },
]);
/** Chance a minute that a jam starts, at the peak of the rush and off-peak (by day). */
const START_RUSH = 0.95;
const START_OFF = 0.07;
/** How long a bottleneck lasts (seconds): at the rush, off-peak. */
const LAST_RUSH = [110, 220];
const LAST_OFF = [45, 90];
/** The crawl through it (m/s): a little faster than walking. */
const CRAWL = [2.2, 4.5];
/** Metres from the camera the bottleneck is put, and the road it needs behind it. */
const NEAR = 350;
const FAR = 1100;
const BEHIND = 300;
/** Metres before the bottleneck a car starts to slow for it, and the m/s² it plans on (a driver easing off, not stamping on the brake). */
const APPROACH = 160;
const EASE = 2.6;
/** A car fed to the queue is put this far behind its tail, and never nearer the camera than FEED_OUT. */
const FEED_BACK = 220;
const FEED_OUT = 380;
/** At most this many cars fed to one jam (the rest of the traffic carries on elsewhere). */
const FEED_MAX = 22;

const S = { x: 0, y: 0, z: 0, i: 0, heading: 0 };

/** How near the rush hour `hour` is: 1 at a peak, falling to 0 `half` hours either side. Night (22-5) is 0. */
export function rushOf(hour) {
  if (!Number.isFinite(hour)) return 0;
  const h = ((hour % 24) + 24) % 24;
  let r = 0;
  for (const R of RUSH) {
    const d = Math.abs(h - R.peak);
    if (d < R.half) r = Math.max(r, 1 - d / R.half);
  }
  return r;
}

/** Whether a jam may be had at all at `hour` (none at night). */
export function jamHours(hour) {
  if (!Number.isFinite(hour)) return true;
  const h = ((hour % 24) + 24) % 24;
  return h >= 6 && h < 21.5;
}

export class Jams {
  constructor(net, rnd) {
    this.net = net;
    this.rnd = rnd;
    this.t = 0;
    this.next = TICK;
    this.list = []; // { lanes: [li...], s0, s1, v, left, fed, made, poly }
    this.byLane = new Map(); // lane -> jam
    this.started = 0;
    this.cleared = 0;
    this.forced = null; // the dev console's: { v, last } for the next start
  }

  /** The crawl a car on lane `li` at `s` is held to (and, coming up to it, the speed it can still brake from), or Infinity. */
  limit(li, s) {
    const j = this.byLane.get(li);
    if (!j || s > j.s1) return Infinity;
    if (s >= j.s0) return j.v;
    const ahead = j.s0 - s;
    return ahead > APPROACH ? Infinity : Math.sqrt(j.v * j.v + 2 * EASE * ahead);
  }

  /** Every TICK seconds: end what has run its time, and maybe start one round the camera. */
  tick(dt, cam, hour, cars) {
    this.t += dt;
    for (const j of this.list) j.left -= dt;
    if (this.t < this.next) return;
    this.next = this.t + TICK;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const j = this.list[k];
      // Done, or left far behind (the traffic round the player is what matters): lifted.
      const far = Math.hypot(j.x - cam.x, j.z - cam.z) > FAR * 2.5;
      if (j.left <= 0 || far) this.lift(k);
    }
    if (this.list.length) return;
    const rush = rushOf(hour);
    const forced = this.forced;
    if (!forced && !jamHours(hour)) return;
    const perMin = START_OFF + (START_RUSH - START_OFF) * rush;
    if (!forced && this.rnd() > 1 - Math.pow(1 - perMin, TICK / 60)) return;
    this.start(cam, rush, cars);
  }

  /** Lift jam k: the slow stretch is gone; the queue clears by itself. */
  lift(k) {
    const j = this.list[k];
    for (const li of j.lanes) if (this.byLane.get(li) === j) this.byLane.delete(li);
    this.list.splice(k, 1);
    this.cleared++;
  }

  /** Put a bottleneck round the camera. Returns the jam, or null if no road there will take one. */
  start(cam, rush = 1, cars = null) {
    const lanes = this.net.lanes;
    const forced = this.forced;
    this.forced = null;
    const pickHighway = this.rnd() < 0.7;
    let best = null;
    for (let tries = 0; tries < 40 && !best; tries++) {
      const li = Math.floor(this.rnd() * lanes.length);
      const L = lanes[li];
      if (!L || L.ring || L.len < BEHIND + 260) continue;
      const hw = !!(L.highway || L.flyover);
      if (tries < 30 && pickHighway !== hw) continue;
      if (L.kind !== 'road' && L.kind !== 'street') continue;
      // Near enough the camera, by its box, before walking it.
      if (cam.x < L.x0 - FAR || cam.x > L.x1 + FAR || cam.z < L.z0 - FAR || cam.z > L.z1 + FAR) continue;
      for (let s = BEHIND; s < L.len - 120; s += 60) {
        sampleLane(L, s, S, 0);
        const d = Math.hypot(S.x - cam.x, S.z - cam.z);
        if (d > NEAR && d < FAR) {
          best = { li, s, x: S.x, z: S.z, hw };
          break;
        }
      }
    }
    if (!best) return null;
    const L = lanes[best.li];
    // Both lanes of a carriageway (they run the same way); one side of a town road.
    const poly = this.net.polylines && this.net.polylines[L.poly];
    const same = poly && poly.lanes ? poly.lanes.filter((li) => lanes[li] && lanes[li].dir === L.dir && Math.abs(lanes[li].len - L.len) < 40) : [best.li];
    if (!same.includes(best.li)) same.push(best.li);
    const r = this.rnd();
    const span = best.hw ? 140 + r * 160 : 50 + r * 60;
    const last = forced && forced.last ? forced.last : rush > 0.25 ? LAST_RUSH[0] + r * (LAST_RUSH[1] - LAST_RUSH[0]) : LAST_OFF[0] + r * (LAST_OFF[1] - LAST_OFF[0]);
    const v = forced && forced.v != null ? forced.v : CRAWL[0] + this.rnd() * (CRAWL[1] - CRAWL[0]);
    const j = { lanes: same, s0: best.s, s1: Math.min(L.len - 5, best.s + span), v, left: last, last, fed: 0, x: best.x, z: best.z, hw: best.hw, poly: L.poly };
    // (A lane already in another jam keeps it.)
    j.lanes = j.lanes.filter((li) => !this.byLane.has(li));
    if (!j.lanes.length) return null;
    for (const li of j.lanes) this.byLane.set(li, j);
    this.list.push(j);
    this.started++;
    return j;
  }

  /**
   * Where a car the follow system is bringing back might go instead: on the road behind a jam's
   * queue, out of the player's way. Returns { li, s } or null (no jam wants one, or no room).
   * `tailOf(li)` is the s of the rearmost slow car on lane li (or the bottleneck's start).
   */
  feed(cam, tailOf) {
    for (const j of this.list) {
      if (j.fed >= FEED_MAX || j.left < 25) continue;
      const li = j.lanes[Math.floor(this.rnd() * j.lanes.length)];
      const L = this.net.lanes[li];
      const tail = tailOf(li, j);
      const s = tail - FEED_BACK - this.rnd() * 120;
      if (s < 20) continue;
      sampleLane(L, s, S, 0);
      if (Math.hypot(S.x - cam.x, S.z - cam.z) < FEED_OUT) continue;
      j.fed++;
      return { li, s };
    }
    return null;
  }

  /** Start one now (the dev console, the tests): crawl `v` m/s for `last` seconds. */
  force(cam, { v = 2.5, last = 150 } = {}) {
    this.forced = { v, last };
    for (let k = this.list.length - 1; k >= 0; k--) this.lift(k);
    return this.start(cam, 1, null);
  }
}
