/**
 * Things to do inside the terminal (the owner: "you should be able to sit down
 * and stuff aswell in the airport like a really cool video game").
 *
 *   SIT DOWN     any free seat at a gate, or an armchair in the lounge: the
 *                walker sits, the camera settles behind, E (or Stand up, or a
 *                step) stands you up again where you were
 *   THE WINDOWS  upstairs at the glass: stand and watch the apron, through
 *                your own eyes, with what is out there on the prompt
 *   A COFFEE     at the coffee bar's counter (a burger or a slice at the
 *                others): bought, and carried in your hand for a while
 *   DEPARTURES   at any board: the flights on the stands, and Fly as pilot,
 *                Fly as co-pilot or Fly as passenger (the boarding pass, then
 *                a seat: features/passenger) on any of them, by the jet bridge
 *                door's own way in (jetway/board.js)
 *   THE DOORS    an "Enter the terminal" prompt at each real door, kerb and
 *                apron, and "Go outside" just inside it: these are doors
 *
 * All of it is a features/interact.js source (one prompt, one key, E or a tap
 * on the prompt or the Use button), and a sitting or watching walker is held
 * by onFoot.setControl, whose own thumb button stands them up. Fetched with
 * the rest of terminal/ when a walker comes near (walk-in.js): the seat pays
 * nothing for it. Nothing here flashes or blinks (Reduce flashing).
 */
import * as THREE from '../../vendor/three.module.js';
import { onFoot } from '../onfoot.js';
import { addInteractSource, removeInteractSource } from '../interact.js';
import { isKey, keyName } from '../../flight/input.js';
import { getAircraft } from '../../aircraft/types.js';
import { toWorld, fromWorld, wingOf, UP } from './plan.js';
import { DOOR } from '../life/doors.js';
import { extLayer } from '../../game/extensions.js';

const R2D = 180 / Math.PI;
/** Metres: how close a seat's aisle must be to be offered. */
const SEAT_REACH = 1.5;
/** How far a sitting body goes down, and how far back onto the seat from the aisle. */
const SIT_DROP = 0.44;
/** Seconds a coffee is carried. */
const CUP_S = 90;
const FLIGHTS = 4;

const PARODY = {
  coffee: ['a flat white from Bean There', 'an iced latte from Bean There', 'a hot chocolate from Bean There'],
  burger: ['a cheeseburger from Wing & Bun', 'a veggie burger from Wing & Bun'],
  pizza: ['a slice of margherita from Gate Slice', 'a slice of pepperoni from Gate Slice'],
};

export class Activities {
  constructor(I, rowsFn) {
    this.I = I;
    this.sim = I.sim;
    this.P = I.P;
    this.rowsFn = rowsFn;
    this.e = I.e;
    this.mode = null;
    this.seat = null;
    this.cup = null;
    this.cupT = 0;
    this.bought = 0;
    this.menu = null;
    this.menuRows = [];
    this.watchT = 0;
    this.stats = { sat: 0, watched: 0, bought: 0, boards: 0, entered: 0 };
    const P = this.P;
    const W = (u, b) => toWorld(P, u, b);
    this.W = W;
    /** Compass heading of the frame direction (du, db), as onFoot measures it. */
    this.head = (u, b, du, db) => {
      const a = W(u, b);
      const c = W(u + du, b + db);
      return Math.atan2(c.x - a.x, -(c.z - a.z)) * R2D;
    };
    this.seats = this.listSeats();
    this.src = { id: 'terminal-inside', list: (sim, w, add) => this.list(sim, w, add) };
  }

  /** Every seat: where it is, where its aisle is, which way it faces, and whose it is. */
  listSeats() {
    const P = this.P;
    const out = [];
    const taken = this.I.taken || new Set();
    P.seatBlocks.forEach((q, k) => {
      const n = Math.round((q.u1 - q.u0) / 0.62);
      const w = (q.u1 - q.u0) / n;
      for (let i = 0; i < n; i++) {
        for (const s of [-1, 1]) {
          if (taken.has(`${k}:${i}:${s}`)) continue;
          const u = q.u0 + (i + 0.5) * w;
          out.push({ u, b: q.b + s * 0.42, au: u, ab: q.b + s * 1.15, face: this.head(u, q.b, 0, s), up: true, gate: q.gate });
        }
      }
    });
    // A wing's seats are its own (wing.js people()), keyed by the wing.
    for (const wg of P.wings || []) {
      wg.seatBlocks.forEach((q, k) => {
        const n = Math.round((q.u1 - q.u0) / 0.62);
        const w = (q.u1 - q.u0) / n;
        for (let i = 0; i < n; i++) {
          for (const s of [-1, 1]) {
            if (taken.has(`${wg.id}:${k}:${i}:${s}`)) continue;
            const u = q.u0 + (i + 0.5) * w;
            out.push({ u, b: q.b + s * 0.42, au: u, ab: q.b + s * 1.15, face: this.head(u, q.b, 0, s), up: true, gate: q.gate, wing: wg.id });
          }
        }
      });
    }
    (P.lounge.sets || []).forEach((q, k) => {
      for (const s of [-1, 1]) {
        if (taken.has(`L${k}:${s}`)) continue;
        out.push({ u: q.u + s * 0.8, b: q.b + 0.02, au: q.u + s * 0.8, ab: q.b + 1.3, face: this.head(q.u, q.b, 0, 1), up: true, lounge: true });
      }
    });
    for (const s of out) {
      const a = this.W(s.au, s.ab);
      const c = this.W(s.u, s.b);
      s.x = a.x;
      s.z = a.z;
      s.sx = c.x;
      s.sz = c.z;
    }
    return out;
  }

  on() {
    addInteractSource(this.src);
  }

  off() {
    removeInteractSource(this.src.id);
    this.release();
    this.closeMenu();
  }

  dispose() {
    this.off();
    this.dropCup();
  }

  /* ---------------------------------------------------------------- */
  /* What is in reach: features/interact.js asks every walking frame   */
  /* ---------------------------------------------------------------- */

  list(sim, w, add) {
    if (this.mode || this.menu) return;
    const P = this.P;
    const q = fromWorld(P, w.x, w.z);
    const Y = w.y - this.e;
    const upstairs = Y > UP * 0.6;
    // In the fitted-out part: the core, or upstairs down a wing.
    const inCore = (q.u > P.cu0 + 0.5 && q.u < P.cu1 - 0.5) || (upstairs && !!wingOf(P, q.u, q.b));

    // The doors: kerb and apron, from either side.
    if (!upstairs && q.u > P.u0 && q.u < P.u1) {
      for (const d of P.doors) {
        if (Math.abs(q.u - d.u) > DOOR[d.side].wide + 1.2) continue;
        const land = d.side === 'land';
        const out = land ? q.b - P.D : -q.b;
        if (out > -3.2 && out < 4.5) {
          const outside = out > 0;
          const at = this.W(d.u, land ? P.D : 0);
          add({
            id: `terminal:door-${d.side}-${Math.round(d.u)}`, label: outside ? 'Enter the terminal' : land ? 'Go out to the kerb' : 'Go out onto the apron',
            short: outside ? 'Enter' : 'Out', x: at.x, z: at.z, reach: 4.6, look: 110,
            run: () => this.throughDoor(d, outside),
          });
        }
      }
    }
    if (!inCore) return;

    // A seat.
    if (upstairs) {
      let best = null;
      let bd = SEAT_REACH;
      for (const s of this.seats) {
        const dd = Math.hypot(s.x - w.x, s.z - w.z);
        if (dd < bd) {
          bd = dd;
          best = s;
        }
      }
      if (best) add({ id: 'terminal:sit', label: best.lounge ? 'Sit in the armchair' : 'Sit down', short: 'Sit', x: best.sx, z: best.sz, reach: SEAT_REACH + 0.8, look: 100, run: () => this.sit(best) });
    }

    // The glass, upstairs: watch the aeroplanes.
    if (upstairs && q.b < 1.7 && q.b > 0.2 && !P.jets.some((u) => Math.abs(q.u - u) < 2.2)) {
      const at = this.W(q.u, 0.3);
      add({ id: 'terminal:window', label: 'Watch the aeroplanes', short: 'Watch', x: at.x, z: at.z, reach: 2, look: 75, run: () => this.watch(q.u) });
    }

    // A counter: coffee, a burger, a slice.
    if (upstairs) {
      for (const s of P.shops) {
        if (!PARODY[s.kind] || q.u < s.u0 + 0.4 || q.u > s.u1 - 0.4 || q.b < s.b0 - 1 || q.b > s.b1 - 3.1) continue;
        const mu = (s.u0 + s.u1) / 2;
        const at = this.W(q.u, s.b1 - 3.2);
        if (Math.abs(q.u - mu) > (s.u1 - s.u0) / 2) continue;
        const what = s.kind === 'coffee' ? 'Buy a coffee' : s.kind === 'burger' ? 'Buy a burger' : 'Buy a slice of pizza';
        add({ id: `terminal:buy-${s.id}`, label: what, short: 'Buy', x: at.x, z: at.z, reach: 3, look: 90, run: () => this.buy(s) });
      }
    }

    // A departures board.
    for (const b of this.boards()) {
      if (upstairs !== b.up) continue;
      const du = Math.abs(q.u - b.u);
      const db = (q.b - b.b) * b.side;
      if (du > b.w || db < 0.5 || db > b.far) continue;
      const at = this.W(b.u, b.b);
      add({ id: 'terminal:board', label: 'Departures: choose a flight', short: 'Flights', x: at.x, z: at.z, reach: b.far + 2, look: 85, run: () => this.openMenu() });
      break;
    }
  }

  /** Where the boards hang (look.js boards()): which side they face, how far off they can be read. */
  boards() {
    if (this._boards) return this._boards;
    const P = this.P;
    const c0 = (P.secGap.a + P.secGap.b) / 2;
    const e = P.stairs[0];
    const out = [
      { u: c0, b: P.B + 0.2, side: 1, w: 9, far: 16, up: false },
      { u: e.u1 + 4.5, b: P.B - 0.3, side: -1, w: 6, far: 15, up: true },
    ];
    for (const g of P.gates) {
      if (Math.abs(g.u - e.u1) < 18) continue;
      out.push({ u: g.u + 3, b: P.walkB0 - 0.2, side: -1, w: 3.5, far: 7, up: true });
    }
    this._boards = out;
    return out;
  }

  /* ---------------------------------------------------------------- */
  /* Doing it                                                          */
  /* ---------------------------------------------------------------- */

  throughDoor(d, inward) {
    const P = this.P;
    const land = d.side === 'land';
    const b = land ? (inward ? P.D - 2.6 : P.D + 3.2) : inward ? 1.8 : -3.4;
    const at = this.W(d.u, b);
    const face = this.head(d.u, b, 0, land === inward ? -1 : 1);
    onFoot.place(at.x, at.z, face);
    onFoot.setCamera(face, -6);
    this.stats.entered++;
    return '';
  }

  /** The walker to (x, z), on the floor they are on: onFoot.place alone finds the lowest (the hall, under the gates). */
  put(x, z, face) {
    const w = onFoot.walker;
    const y = w ? w.y : null;
    onFoot.place(x, z, face);
    if (w && y !== null) w.y = y;
  }

  /** The walker held still by onFoot (a seat, the glass). */
  hold(kind, face, prompt, standLabel) {
    const sim = this.sim;
    const stand = () => this.release();
    this.mode = kind;
    onFoot.setControl({
      locked: true,
      face,
      camYaw: face,
      prompt,
      promptAction: stand,
      buttons: [{ id: 'stand', label: standLabel }],
      onButton: stand,
      onO: stand,
      key: (s, code, down) => {
        if (!down) return false;
        if (isKey(sim, 'interact', code)) {
          stand();
          return true;
        }
        // A step stands you up and the step is taken.
        if (['walkForward', 'walkBack', 'walkLeft', 'walkRight', 'jump'].some((a) => isKey(sim, a, code))) stand();
        return false;
      },
    });
  }

  release() {
    if (!this.mode) return;
    const kind = this.mode;
    this.mode = null;
    const ctl = onFoot.control;
    if (ctl && ctl.buttons && ctl.buttons[0] && ctl.buttons[0].id === 'stand') onFoot.setControl(null);
    if (kind === 'sit') {
      const m = onFoot.model;
      if (m) m.position.y = onFoot.walker ? onFoot.walker.y : m.position.y;
      this.seat = null;
    }
    if (kind === 'watch' && this.prevView) {
      onFoot.setView(this.prevView);
      this.prevView = null;
    }
  }

  sit(s) {
    const sim = this.sim;
    this.put(s.x, s.z, s.face);
    onFoot.setCamera(s.face, -12);
    this.seat = s;
    const k = sim.touch ? '' : keyName('interact', sim);
    this.prompt = `Sitting down${k ? ` · <kbd>${k}</kbd> stand up` : ' · tap to stand up'}`;
    this.hold('sit', s.face, this.prompt, 'Stand up');
    this.stats.sat++;
    return '';
  }

  watch(u) {
    const sim = this.sim;
    const face = this.head(u, 1, 0, -1);
    const at = this.W(u, 0.95);
    this.put(at.x, at.z, face);
    this.prevView = onFoot.view;
    onFoot.setView('eyes');
    onFoot.setCamera(face, -5);
    const k = sim.touch ? '' : keyName('interact', sim);
    this.prompt = `${this.outThere()}${k ? ` · <kbd>${k}</kbd> step back` : ''}`;
    this.hold('watch', face, this.prompt, 'Step back');
    this.watchT = 4;
    this.stats.watched++;
    return '';
  }

  /** What is out of the window: the aeroplanes on the stands, and what is moving. */
  outThere() {
    const sim = this.sim;
    const P = this.P;
    const parked = P.gates.filter((g) => g.stand && g.stand.parked).length;
    const tr = (Array.isArray(sim.traffic) ? sim.traffic : []).filter((t) => t && t.callsign && t.phase !== 'parked');
    const moving = tr.find((t) => t.onGround) || tr[0];
    const bits = [];
    bits.push(parked ? `${parked} at the gates` : 'The gates are quiet');
    if (moving) bits.push(`${moving.callsign} ${moving.onGround ? 'taxiing' : 'in the circuit'}`);
    return bits.join(' · ');
  }

  buy(s) {
    const list = PARODY[s.kind];
    const what = list[this.bought % list.length];
    this.bought++;
    this.stats.bought++;
    if (s.kind === 'coffee') this.giveCup();
    return `You buy ${what}. Enjoy!`;
  }

  giveCup() {
    const m = onFoot.model;
    const rig = m && m.userData && m.userData.rig;
    const arm = rig && rig.arms && (rig.arms.find((a) => a.side > 0) || rig.arms[0]);
    if (!arm || !arm.elbow) return;
    this.dropCup();
    const g = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.12, 10), new THREE.MeshBasicMaterial({ color: 0xf3efe6 }));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 10), new THREE.MeshBasicMaterial({ color: 0x5a3b28 }));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.04, 10), new THREE.MeshBasicMaterial({ color: 0x2f7a4f }));
    lid.position.y = 0.065;
    band.position.y = -0.005;
    g.add(cup, lid, band);
    g.position.set(0, -0.31, -0.05);
    g.name = 'terminal:cup';
    arm.elbow.add(g);
    this.cup = g;
    this.cupT = CUP_S;
  }

  dropCup() {
    const g = this.cup;
    if (!g) return;
    if (g.parent) g.parent.remove(g);
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.cup = null;
  }

  /* ---------------------------------------------------------------- */
  /* The departures menu                                               */
  /* ---------------------------------------------------------------- */

  rows() {
    const now = new Date();
    const all = this.rowsFn(this.sim, this.P, now.getHours() * 60 + now.getMinutes()) || [];
    return all.filter((r) => r.stand).slice(0, FLIGHTS);
  }

  async openMenu() {
    if (this.menu || typeof document === 'undefined') return '';
    const sim = this.sim;
    let BD;
    let CP;
    let PX;
    try {
      [BD, CP, PX] = await Promise.all([import('../jetway/board.js'), import('../copilot/hook.js'), import('../passenger/hook.js')]);
    } catch (e) {
      console.warn('[walk-in] the departures menu did not load', e);
      return '';
    }
    if (!onFoot.active || this.menu) return '';
    BD.addMenuCss();
    const rows = this.rows();
    this.menuRows = rows;
    const el = document.createElement('div');
    el.className = 'jw-menu on tm-dep';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Departures');
    const k = sim.touch ? '' : keyName('interact', sim);
    let html = '<h4>Departures · choose a flight</h4>';
    if (!rows.length) html += '<p class="tm-none">No aeroplane is at a gate just now. Try again in a while, or on a higher detail setting.</p>';
    rows.forEach((r, i) => {
      const tg = r.stand.parked;
      const t = tg && tg.info ? getAircraft(tg.info.typeId) : null;
      const no = !tg ? 'not at the gate' : sim.mode !== 'free' ? 'Free Flight only' : CP.seatWhy(sim, t);
      const why = !tg ? 'not at the gate' : sim.mode !== 'free' ? 'Free Flight only' : '';
      const pno = why || PX.paxWhy(sim, t);
      const name = t ? t.name : 'aircraft';
      html += `<div class="row tm-row"><div class="tm-what"><b>${r.time} ${r.flight}</b><small>to ${r.to} · gate ${r.gate} · ${name} · ${r.status}</small></div>`
        + `<button type="button" data-i="${i}" data-seat="pilot"${why ? ' disabled' : ''}>Fly as pilot${!why && !sim.touch ? `<kbd>${i + 1}</kbd>` : ''}${why ? `<small>${why}</small>` : ''}</button>`
        + `<button type="button" data-i="${i}" data-seat="copilot"${no ? ' disabled' : ''}>Fly as co-pilot<small>${no || 'the captain flies, you help'}</small></button>`
        + `<button type="button" data-i="${i}" data-seat="passenger"${pno ? ' disabled' : ''}>Fly as passenger<small>${pno || 'boarding pass, seat'}</small></button></div>`;
    });
    html += `<div class="row"><button type="button" data-close="1">Close${k ? `<kbd>${k}</kbd>` : ''}</button></div>`;
    el.innerHTML = html;
    if (!document.getElementById('tm-dep-css')) {
      const st = document.createElement('style');
      st.id = 'tm-dep-css';
      // Layout only, inside the door menu's own card (jetway/board.js .jw-menu): rows of a flight and its two seats.
      st.textContent = '.jw-menu.tm-dep { bottom: 140px; max-height: calc(100% - 190px); overflow-y: auto; max-width: min(720px, 94vw); }'
        + '.tm-dep .tm-row { align-items: center; margin-bottom: 8px; flex-wrap: nowrap; }'
        + '.tm-dep .tm-row button { min-width: 104px; }'
        + '.tm-dep .tm-what { flex: 1; min-width: 0; text-align: left; }'
        + '@media (max-width: 560px) { .tm-dep .tm-row { flex-wrap: wrap; } }'
        + '.tm-dep .tm-what small { display: block; font-weight: 600; font-size: 11px; opacity: 0.8; }'
        + '@media (max-width: 760px) { .tm-dep .tm-row { flex-wrap: wrap; } .tm-dep .tm-what { flex-basis: 100%; } }'
        + '.tm-dep .tm-none { margin: 4px 0 10px; font-weight: 600; opacity: 0.85; }';
      document.head.appendChild(st);
    }
    el.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!btn || btn.disabled) return;
      ev.preventDefault();
      if (btn.dataset.close) this.closeMenu();
      else if (btn.dataset.i != null) this.boardRow(Number(btn.dataset.i), btn.dataset.seat, BD);
    });
    const root = document.querySelector('.of-root') || extLayer();
    root.appendChild(el);
    this.menu = el;
    this.menuBD = BD;
    this.stats.boards++;
    const close = () => this.closeMenu();
    onFoot.setControl({
      locked: true,
      prompt: rows.length ? `Choose a flight${sim.touch ? '' : ' · 1 to ' + rows.length + ' to fly it'}` : 'No flights to board just now',
      promptAction: close,
      buttons: [{ id: 'close', label: 'Close' }],
      onButton: close,
      onO: close,
      key: (s, code, down) => {
        if (!down) return true;
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
        if (m && Number(m[1]) <= rows.length) {
          this.boardRow(Number(m[1]) - 1, 'pilot', BD);
          return true;
        }
        if (isKey(sim, 'interact', code)) {
          close();
          return true;
        }
        return false;
      },
    });
    return '';
  }

  closeMenu() {
    if (!this.menu) return;
    if (this.menu.parentNode) this.menu.parentNode.removeChild(this.menu);
    this.menu = null;
    const ctl = onFoot.control;
    if (ctl && ctl.buttons && ctl.buttons[0] && ctl.buttons[0].id === 'close') onFoot.setControl(null);
  }

  /** Onto that flight, by the jet bridge door's own way in: a new Free Flight at that stand. */
  boardRow(i, seat, BD) {
    const r = this.menuRows[i];
    const sim = this.sim;
    if (!r || !r.stand || !r.stand.parked) return;
    const st = r.stand;
    const A = { who: 'parked', b: (sim.apron && (sim.apron.bridges || []).find((q) => q.st === st)) || { st } };
    this.closeMenu();
    const say = BD.board(sim, A, seat === 'copilot' || seat === 'passenger' ? seat : 'pilot', { flight: r.flight, to: r.to });
    if (say && sim.hud && sim.hud.notify) sim.hud.notify(say, 'info', 2.8);
  }

  /* ---------------------------------------------------------------- */
  /* Every frame the building is open, after onFoot has posed the walker */
  /* ---------------------------------------------------------------- */

  update(dt, w) {
    if (this.cup) {
      this.cupT -= dt;
      if (this.cupT <= 0 || !onFoot.active || !this.cup.parent) this.dropCup();
    }
    if (!this.mode && !this.menu) return;
    if (!onFoot.active) {
      this.release();
      this.closeMenu();
      return;
    }
    // Somebody else has the walker now (a hand-back, a ride): let go.
    const ctl = onFoot.control;
    if (this.mode && !(ctl && ctl.buttons && ctl.buttons[0] && ctl.buttons[0].id === 'stand')) {
      this.mode = null;
      this.seat = null;
    }
    if (this.mode === 'sit' && this.seat) this.poseSitting(this.seat, w);
    if (this.mode === 'watch') {
      this.watchT -= dt;
      if (this.watchT <= 0 && ctl) {
        this.watchT = 4;
        const k = this.sim.touch ? '' : keyName('interact', this.sim);
        ctl.prompt = this.prompt = `${this.outThere()}${k ? ` · <kbd>${k}</kbd> step back` : ''}`;
      }
    }
  }

  /** On the seat: the body back onto it and down, hips and knees bent; the camera the same step over. */
  poseSitting(s, w) {
    const m = onFoot.model;
    if (!m) return;
    const dx = s.sx - w.x;
    const dz = s.sz - w.z;
    m.position.set(s.sx, w.y - SIT_DROP, s.sz);
    const rig = m.userData && m.userData.rig;
    if (rig) {
      for (const L of rig.legs || []) {
        if (L.leg) L.leg.rotation.x = 1.45;
        if (L.knee) L.knee.rotation.x = -1.45;
      }
      for (const a of rig.arms || []) {
        if (a.arm) a.arm.rotation.x = 0.35;
        if (a.elbow) a.elbow.rotation.x = 0.9;
      }
    }
    const cam = this.sim.camera;
    if (cam && onFoot.view !== 'eyes') {
      cam.position.x += dx;
      cam.position.z += dz;
      cam.position.y -= SIT_DROP * 0.5;
    } else if (cam) {
      cam.position.set(cam.position.x + dx, cam.position.y - SIT_DROP - 0.1, cam.position.z + dz);
    }
  }

  state() {
    return { mode: this.mode, menu: !!this.menu, rows: this.menu ? this.menuRows.length : 0, cup: !!this.cup, seats: this.seats.length, ...this.stats };
  }
}
