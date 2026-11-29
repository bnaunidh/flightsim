/**
 * DEMO — the spectator camera ("give me a demo of spectator camera").
 *
 * A planespotter's day at an airport: your aeroplane is parked out of the
 * way, the HUD goes, and the camera is yours — the tower cab, the runway end,
 * the gate, a free orbit of the field, or one AI aeroplane followed (chase or
 * flyby) from its gate to the take-off, or from the landing to its gate. The
 * traffic is the game's own (features/traffic.js: sim.traffic is its list);
 * the zoom-with-distance from the tower is the crash replay's idea
 * (features/breakup/crash-view.js).
 *
 * Keys: C or 1-5 the camera, N / B the next / previous aeroplane, V chase or
 * flyby, arrows orbit, + / - zoom, L leave. Every key has a button on the card.
 * The card only rewrites text that changed, so nothing on it blinks.
 */
import { THREE, flightCard, setText, setHtml, esc, icon, DEG } from './kit.js';
import { RUNWAY } from '../../src/world/airport.js';
import { airportLayout } from '../../src/world/airport-layout.js';
import { heightAt } from '../../src/world/terrain.js';
import { PHASE_TEXT } from '../../src/features/traffic.js';

export const CAMS = [
  { id: 'tower', label: 'TOWER', key: 'Digit1' },
  { id: 'runway', label: 'RUNWAY', key: 'Digit2' },
  { id: 'gate', label: 'GATE', key: 'Digit3' },
  { id: 'orbit', label: 'ORBIT', key: 'Digit4' },
  { id: 'follow', label: 'FOLLOW', key: 'Digit5' },
];

const V = () => new THREE.Vector3();
const GROUND_WORDS = new Set(['parked', 'startup', 'pushback', 'taxi-out', 'taxi-wait', 'holding', 'taxi-in', 'push-in', 'shutdown']);

/**
 * @param sim the game
 * @param opts { title, sub, extra: html for the card's foot, onLeave }
 */
export function createSpectator(sim, opts = {}) {
  const S = {
    cam: 'tower',
    style: 'chase',
    pick: -1, // index into the traffic list for FOLLOW; -1 = the most interesting one
    orbit: { az: 210, el: 22, dist: 1400 },
    look: V(),
    pos: V(),
    init: false,
    flyby: null,
    lastId: null,
    keys: new Set(),
    drag: null,
    dead: false,
  };
  const want = V();
  const lookWant = V();

  /* ---- the field ---- */
  const R = () => ({ cx: RUNWAY.cx ?? 0, cz: RUNWAY.cz ?? 0, len: RUNWAY.length || 1200, h: (RUNWAY.headingDeg ?? 90) * DEG, elev: RUNWAY.elev || 0 });
  let lay = null;
  try { lay = airportLayout(); } catch (e) { lay = null; }
  const ground = (x, z) => Math.max(heightAt(x, z), 0);

  /** Which way they land: into the wind. +1 = on 09 (from the west threshold), -1 = on 27. */
  function landingSense() {
    const w = sim.weather;
    const from = (w && w.windDirDeg) || 0;
    return Math.cos((from - (RUNWAY.headingDeg ?? 90)) * DEG) >= 0 ? 1 : -1;
  }

  /* ---- the traffic ---- */
  const list = () => (Array.isArray(sim.traffic) ? sim.traffic.filter((c) => c && c.pos) : []);
  /** Worth watching from the field: on or near the runway first, then taxiing, then the circuit; the far sky and the parked last. */
  const WEIGHT = { takeoff: 100, landing: 100, rollout: 95, lineup: 90, approach: 75, 'go-around': 75, climb: 70, holding: 60, 'taxi-out': 55, 'taxi-in': 50, vacate: 60, pushback: 45, startup: 30, orbit: 25, route: 15, 'push-in': 20, shutdown: 10, parked: 0 };
  function interesting(from = null) {
    const L = list();
    if (!L.length) return null;
    const r = R();
    let best = null;
    let bestS = -Infinity;
    for (const c of L) {
      const d = Math.hypot(c.pos.x - r.cx, c.pos.z - r.cz);
      let s = (WEIGHT[c.phase] ?? 20) - d / 150;
      if (from) s -= c.pos.distanceTo(from) / 300;
      // Keep the one being watched unless another is clearly better (no flicking between two).
      if (S.lastId === c.id) s += 12;
      if (s > bestS) {
        bestS = s;
        best = c;
      }
    }
    return best;
  }
  function target() {
    const L = list();
    if (!L.length) return null;
    if (S.cam === 'follow' && S.pick >= 0) {
      if (S.pick >= L.length) S.pick = 0;
      return L[S.pick];
    }
    return interesting();
  }

  /* ---- the card ---- */
  const camBtns = CAMS.map((c, i) => `<button class="dm-btn" type="button" data-cam="${c.id}">${c.label}<small>${i + 1}${i === 0 ? ' / C' : ''}</small></button>`).join('');
  const el = flightCard(`
    <div class="dm-head"><span>${icon('camera', 14)} ${esc(opts.title || 'SPECTATOR')}</span><b>DEMO</b></div>
    <p class="dm-label" data-label>Looking for traffic…</p>
    <div class="dm-grid">${camBtns}<button class="dm-btn" type="button" data-style>CHASE<small>V: flyby</small></button></div>
    <div class="dm-grid">
      <button class="dm-btn" type="button" data-prev>◀ PLANE<small>B</small></button>
      <button class="dm-btn" type="button" data-next>PLANE ▶<small>N</small></button>
      <button class="dm-btn" type="button" data-leave>LEAVE<small>L</small></button>
    </div>
    <div class="dm-grid" data-orbit-row>
      <button class="dm-btn" type="button" data-orb="left">⟲ TURN<small>←</small></button>
      <button class="dm-btn" type="button" data-orb="right">TURN ⟳<small>→</small></button>
      <button class="dm-btn" type="button" data-orb="in">ZOOM +<small>+</small></button>
      <button class="dm-btn" type="button" data-orb="up">UP<small>↑</small></button>
      <button class="dm-btn" type="button" data-orb="down">DOWN<small>↓</small></button>
      <button class="dm-btn" type="button" data-orb="out">ZOOM −<small>−</small></button>
    </div>
    ${opts.extra || ''}
    <div class="dm-note" data-note>Not released — a demo to try.</div>`);
  const label = el.querySelector('[data-label]');
  const styleBtn = el.querySelector('[data-style]');
  const orbitRow = el.querySelector('[data-orbit-row]');
  const camEls = Object.fromEntries(CAMS.map((c) => [c.id, el.querySelector(`[data-cam="${c.id}"]`)]));
  const held = new Set();
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    if (b.dataset.cam) setCam(b.dataset.cam);
    else if (b.hasAttribute('data-style')) toggleStyle();
    else if (b.hasAttribute('data-next')) step(1);
    else if (b.hasAttribute('data-prev')) step(-1);
    else if (b.hasAttribute('data-leave')) leave();
  });
  // The orbit buttons work while held (a finger on TURN keeps turning).
  for (const b of el.querySelectorAll('[data-orb]')) {
    const on = (e) => { e.preventDefault(); held.add(b.dataset.orb); if (S.cam !== 'orbit') setCam('orbit'); };
    const off = () => held.delete(b.dataset.orb);
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointerleave', off);
    b.addEventListener('pointercancel', off);
  }
  syncButtons();

  /* A finger or the mouse dragged on the picture turns the orbit (the canvas). */
  const canvas = sim.renderer && sim.renderer.domElement;
  const onDown = (e) => { if (S.cam === 'orbit') S.drag = { x: e.clientX, y: e.clientY }; };
  const onMove = (e) => {
    if (!S.drag) return;
    S.orbit.az -= (e.clientX - S.drag.x) * 0.3;
    S.orbit.el = Math.max(4, Math.min(80, S.orbit.el + (e.clientY - S.drag.y) * 0.2));
    S.drag = { x: e.clientX, y: e.clientY };
  };
  const onUp = () => { S.drag = null; };
  const onWheel = (e) => { if (S.cam === 'orbit') S.orbit.dist = Math.max(150, Math.min(6000, S.orbit.dist * (e.deltaY > 0 ? 1.1 : 0.9))); };
  if (canvas) {
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: true });
  }

  document.documentElement.classList.add('dm-spectating');
  hideHud();

  function hideHud() {
    if (sim.hud && !sim.hud.hidden) sim.hud.setHidden(true);
  }

  function setCam(id) {
    if (!CAMS.some((c) => c.id === id)) return;
    S.cam = id;
    S.init = false;
    S.flyby = null;
    if (id === 'follow' && S.pick < 0) {
      const t = interesting();
      S.pick = t ? list().indexOf(t) : 0;
    }
    syncButtons();
  }
  function toggleStyle() {
    S.style = S.style === 'chase' ? 'flyby' : 'chase';
    S.flyby = null;
    if (S.cam !== 'follow') setCam('follow');
    syncButtons();
  }
  function step(d) {
    const L = list();
    if (!L.length) return;
    const cur = S.pick >= 0 ? S.pick : Math.max(0, L.indexOf(interesting()));
    S.pick = (cur + d + L.length) % L.length;
    S.flyby = null;
    if (S.cam !== 'follow') setCam('follow');
    else S.init = false;
  }
  function syncButtons() {
    for (const c of CAMS) camEls[c.id].classList.toggle('is-on', S.cam === c.id);
    styleBtn.innerHTML = S.style === 'chase' ? 'CHASE<small>V: flyby</small>' : 'FLYBY<small>V: chase</small>';
    styleBtn.classList.toggle('is-on', S.cam === 'follow');
    orbitRow.hidden = S.cam !== 'orbit';
  }
  function leave() {
    if (opts.onLeave) opts.onLeave();
    else sim.quitToMenu('demos');
  }

  function labelFor(c) {
    if (!c) return 'No traffic right now<small>The aeroplanes start up every minute or two</small>';
    const ph = PHASE_TEXT[c.phase] || c.phase || '';
    const cam = CAMS.find((k) => k.id === S.cam);
    const how = S.cam === 'follow' ? (S.style === 'chase' ? 'Following' : 'Flyby') : `${cam.label[0]}${cam.label.slice(1).toLowerCase()} view`;
    return `${esc(c.callsign || 'Traffic')} · ${esc(c.name || '')}<small>${esc(how)} · ${esc(ph)}${c.onGround ? '' : ` · ${Math.round((c.agl || 0) * 3.28084).toLocaleString()} ft`}</small>`;
  }

  /* ---- the camera, each frame ---- */
  function place(camera, dt, pos, look, fov = 55, snap = false) {
    const k = snap || !S.init ? 1 : Math.min(1, dt * 2.5);
    S.pos.lerp(pos, k);
    S.look.lerp(look, snap || !S.init ? 1 : Math.min(1, dt * 4));
    S.init = true;
    camera.position.copy(S.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(S.look);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
      camera.updateProjectionMatrix();
    }
  }
  /** A long lens from far away, wide up close (the crash replay's tower). */
  const zoomFov = (d) => Math.max(10, Math.min(60, 60 - d / 70));

  function cameraFrame(dt, camera) {
    if (S.dead) return false;
    const r = R();
    const fx = Math.sin(r.h);
    const fz = -Math.cos(r.h);
    // Perpendicular, to the apron's side when there is one.
    const side = lay && lay.side ? lay.side : -1;
    const sx = -fz * side;
    const sz = fx * side;
    const t = target();
    // The aeroplane this view is looking at: the label names it.
    let focus = S.cam === 'follow' ? t : null;

    if (S.cam === 'tower') {
      const tw = lay && lay.tower;
      // Just outside the cab's glass, on the runway side: the frame and the roof are behind the lens.
      const off = tw ? (tw.size || 12) / 2 + 5 : 0;
      if (tw) want.set(tw.x - sx * off, ground(tw.x, tw.z) + (tw.H || 30) - 1, tw.z - sz * off);
      else want.set(r.cx + sx * 320, r.elev + 40, r.cz + sz * 320);
      const f = interesting(want);
      const lk = f ? new THREE.Vector3(f.pos.x, f.pos.y + 2, f.pos.z) : new THREE.Vector3(r.cx, r.elev, r.cz);
      focus = f;
      place(camera, dt, want, lk, zoomFov(want.distanceTo(lk)));
    } else if (S.cam === 'runway') {
      const sense = landingSense();
      // Beside the end they land over, a little short of it and off to the side.
      const ex = r.cx - fx * sense * (r.len / 2 + 140);
      const ez = r.cz - fz * sense * (r.len / 2 + 140);
      want.set(ex - sx * 70, ground(ex - sx * 70, ez - sz * 70) + 6, ez - sz * 70);
      const f = interesting(want);
      // Somebody near the runway, else down the runway itself.
      const close = f && f.pos.distanceTo(want) < 3500 ? f : null;
      const near = close ? new THREE.Vector3(close.pos.x, close.pos.y + 2, close.pos.z) : new THREE.Vector3(r.cx + fx * sense * r.len * 0.2, r.elev + 3, r.cz + fz * sense * r.len * 0.2);
      focus = close;
      place(camera, dt, want, near, close ? zoomFov(want.distanceTo(near)) * 0.9 : 40);
    } else if (S.cam === 'gate') {
      const ap = lay && lay.apron && lay.apron.rect;
      let gx = r.cx + sx * 160;
      let gz = r.cz + sz * 160;
      if (ap) {
        gx = (ap.x0 + ap.x1) / 2;
        gz = (ap.z0 + ap.z1) / 2;
      }
      want.set(gx + sx * 30, ground(gx, gz) + 14, gz + sz * 30);
      // The nearest aeroplane on the ground, else the apron.
      let lk = null;
      let d = Infinity;
      for (const c of list()) {
        if (!GROUND_WORDS.has(c.phase)) continue;
        const dd = Math.hypot(c.pos.x - gx, c.pos.z - gz);
        if (dd < d) {
          d = dd;
          lk = c;
        }
      }
      const look = lk ? new THREE.Vector3(lk.pos.x, lk.pos.y + 2, lk.pos.z) : new THREE.Vector3(gx - sx * 60, r.elev, gz - sz * 60);
      focus = lk;
      place(camera, dt, want, look, Math.max(30, zoomFov(want.distanceTo(look))));
    } else if (S.cam === 'orbit') {
      focus = interesting();
      const o = S.orbit;
      const spd = dt * 60;
      if (held.has('left') || S.keys.has('ArrowLeft')) o.az += spd;
      if (held.has('right') || S.keys.has('ArrowRight')) o.az -= spd;
      if (held.has('up') || S.keys.has('ArrowUp')) o.el = Math.min(80, o.el + spd * 0.6);
      if (held.has('down') || S.keys.has('ArrowDown')) o.el = Math.max(4, o.el - spd * 0.6);
      if (held.has('in') || S.keys.has('Equal') || S.keys.has('NumpadAdd')) o.dist = Math.max(150, o.dist * (1 - dt * 0.9));
      if (held.has('out') || S.keys.has('Minus') || S.keys.has('NumpadSubtract')) o.dist = Math.min(6000, o.dist * (1 + dt * 0.9));
      const az = o.az * DEG;
      const el = o.el * DEG;
      const cx = r.cx;
      const cz = r.cz;
      want.set(cx + Math.sin(az) * Math.cos(el) * o.dist, r.elev + Math.sin(el) * o.dist, cz + Math.cos(az) * Math.cos(el) * o.dist);
      want.y = Math.max(want.y, ground(want.x, want.z) + 10);
      place(camera, dt, want, new THREE.Vector3(cx, r.elev, cz), 55, true);
    } else if (S.cam === 'follow' && t) {
      const hd = (t.heading || 0) * DEG;
      const len = 30;
      if (S.style === 'chase') {
        const back = len * 1.6 + 18 + Math.min(60, (t.speed || 0) * 0.3);
        want.set(t.pos.x - Math.sin(hd) * back, t.pos.y + len * 0.35 + 6, t.pos.z + Math.cos(hd) * back);
        want.y = Math.max(want.y, ground(want.x, want.z) + 2);
        if (S.lastId !== t.id) S.init = false;
        place(camera, dt, want, lookWant.copy(t.pos).setY(t.pos.y + 1.5), 55);
      } else {
        // Flyby: stand ahead of it, beside its path, and let it pass; then go ahead again.
        const fwd = new THREE.Vector3(Math.sin(hd), 0, -Math.cos(hd));
        const rel = S.flyby ? new THREE.Vector3().subVectors(t.pos, S.flyby) : null;
        if (!S.flyby || S.lastId !== t.id || rel.dot(fwd) > 260 || rel.length() > 2500) {
          const ahead = 140 + Math.min(900, (t.speed || 0) * 5);
          const p = t.pos.clone().addScaledVector(fwd, ahead).add(new THREE.Vector3(-fwd.z * 45, 0, fwd.x * 45));
          p.y = Math.max(t.onGround ? 0 : t.pos.y - 10, ground(p.x, p.z) + 4);
          S.flyby = p;
          S.init = false;
        }
        place(camera, dt, S.flyby, lookWant.copy(t.pos).setY(t.pos.y + 1.5), zoomFov(S.flyby.distanceTo(t.pos)), true);
      }
      S.lastId = t.id;
    } else {
      // FOLLOW with nobody about: the orbit's view meanwhile.
      const o = S.orbit;
      want.set(r.cx + Math.sin(o.az * DEG) * o.dist, r.elev + 400, r.cz + Math.cos(o.az * DEG) * o.dist);
      place(camera, dt, want, new THREE.Vector3(r.cx, r.elev, r.cz), 55);
    }
    if (focus) S.lastId = focus.id;
    // The label: the aeroplane being watched (text only when it changes — no blinking).
    setHtml(label, labelFor(focus));
    return true;
  }

  function onKey(code, down) {
    if (S.dead) return false;
    if (/^Arrow|^Equal$|^Minus$|^Numpad(Add|Subtract)$/.test(code)) {
      if (down) {
        S.keys.add(code);
        if (S.cam !== 'orbit') setCam('orbit');
      } else S.keys.delete(code);
      return true;
    }
    if (!down) return /^(Key[CNBVL]|Digit[1-5])$/.test(code);
    const n = CAMS.findIndex((c) => c.key === code);
    if (n >= 0) setCam(CAMS[n].id);
    else if (code === 'KeyC') setCam(CAMS[(CAMS.findIndex((c) => c.id === S.cam) + 1) % CAMS.length].id);
    else if (code === 'KeyN') step(1);
    else if (code === 'KeyB') step(-1);
    else if (code === 'KeyV') toggleStyle();
    else if (code === 'KeyL') leave();
    else return false;
    return true;
  }

  function destroy() {
    if (S.dead) return;
    S.dead = true;
    el.remove();
    document.documentElement.classList.remove('dm-spectating');
    if (canvas) {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('wheel', onWheel);
    }
    // The view's own rig eases the lens back (flight/camera.js).
    if (sim.hud && sim.hud.hidden) sim.hud.setHidden(false);
  }

  return {
    el,
    state: S,
    camera: cameraFrame,
    key: onKey,
    update() { if (!S.dead) hideHud(); },
    setCam,
    step,
    toggleStyle,
    target,
    destroy,
  };
}

/* ---- the spectator demo: which airport ---------------------------------- */

export const SPOT_FIELDS = [
  { map: 'gateway', name: 'Gateway International', sub: 'The big hub: airliners at the gates', icon: '✈' },
  { map: 'northwatch', name: 'Northwatch Air Station', sub: 'Cold coast, long runway, mixed traffic', icon: '❄' },
  { map: 'kestrel', name: 'Kestrel Island', sub: 'The home field: light aeroplanes and a regional jet', icon: '◎' },
];

/** The hidden mission a spectator visit is: the field, its traffic, and you parked out of the way. */
export function spotDef(field, { traffic = 6, hour = 12, condition = 'clear', kind = 'spectator', name } = {}) {
  return {
    id: `demo-${kind}-${field.map}`,
    name: name || `Planespotting — ${field.name}`,
    demoKind: kind,
    demoField: field,
    map: field.map,
    aircraft: 'skylark',
    traffic,
    failOnCrash: false,
    weather: { time: hour >= 8 && hour < 17.5 ? 'day' : hour >= 5.5 && hour < 20 ? 'sunset' : 'night', condition, windSpeedKts: 7, windDirDeg: 250 },
    // On dry grass beside the runway, on the side away from the apron, engine off: out of every taxi route, nobody's stand.
    spawn: {
      get pos() {
        const r = (RUNWAY.headingDeg ?? 90) * DEG;
        const fx = Math.sin(r);
        const fz = -Math.cos(r);
        let lay = null;
        try { lay = airportLayout(); } catch (e) { lay = null; }
        const side = -(lay && lay.side ? lay.side : -1);
        const half = (RUNWAY.length || 1200) / 2;
        const cx = RUNWAY.cx ?? 0;
        const cz = RUNWAY.cz ?? 0;
        // The first of these that is land: beside the middle, beside an end, then the other side.
        for (const [along, off] of [[0, 230], [half * 0.6, 230], [-half * 0.6, 230], [0, 320], [0, -400], [half + 300, 0]]) {
          const x = cx + fx * along - fz * side * off;
          const z = cz + fz * along + fx * side * off;
          const y = heightAt(x, z);
          if (y > 0.5) return new THREE.Vector3(x, y, z);
        }
        return new THREE.Vector3(cx - fz * side * 230, Math.max(0, RUNWAY.elev || 0), cz + fx * side * 230);
      },
      get headingDeg() {
        return RUNWAY.headingDeg ?? 90;
      },
      engineOn: false,
    },
    steps: [{ id: 'watch', text: 'Planespotting', hint: 'Change the camera on the card', check: () => false }],
  };
}
