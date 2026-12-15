/**
 * WALK THE CABIN (the owner: "real cabins, walkable … cockpit-to-cabin
 * continuity"): the pilot of a 747 or an A380, stopped on the ground, leaves
 * the left seat and walks the aeroplane — out of the flight deck's door,
 * through first, business and economy, up and down the stairs, both decks —
 * first person. Fetched by ./hook.js on the first walk, never before.
 *
 * THE AEROPLANE is parked while you are out of the seat (brakes on, throttle
 * closed, held through sim.override, as onfoot.js parks one); what was in
 * sim.override is put back when you sit down again.
 * THE INTERIOR is ./build.js's (the same one a passenger rides in), put where
 * the aeroplane is every frame; the aeroplane's own model is clipped away
 * inside it (the way passenger/index.js does it) so nothing of the skin or
 * the wing box shows in the cabin.
 * THE WALKING is the on-foot mode's, seen through your own eyes (the same as
 * the President's cabin, game/roles/afo-president.js): W A S D relative to
 * where you look, Shift a brisker pace, the arrows or a dragged mouse to look
 * round; on a touch screen the on-foot thumb-stick and look pad, and a "Back
 * to your seat" button. THE STAIRS need no key and no button: walk onto one
 * and you go up or down it (./plan.js stepWalk: a stair is a ramp of floor).
 * Walls, seats, suites, galleys and the rails round a stairwell are solid.
 * BACK IN THE SEAT: the on-foot Get out / get in key (O), the button, or
 * anything that starts another flight.
 */
import * as THREE from '../../vendor/three.module.js';
import { registerExtension, extLayer } from '../../game/extensions.js';
import { isKey, heldKey, keyName } from '../../flight/input.js';
import { doorsFor } from '../../aircraft/extra/airliners.js';
import { onFoot } from '../onfoot.js';
import * as FUI from '../staff/ui.js';
import { cabinWalkWhy } from './hook.js';
import { Interior } from './build.js';

const D2R = Math.PI / 180;
/**
 * Metres a second: a walk (the passenger's own aisle pace), and Shift's brisker one. Nobody runs in a cabin, and rows
 * of seats going by are a flicker by the game's own measure (tests/flicker-probe.js) that grows with the pace.
 */
export const PACE = Object.freeze({ walk: 1.1, brisk: 1.8, accel: 10 });
const PARK = { throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: 0 };
const VK = ['walkForward', 'walkBack', 'walkLeft', 'walkRight', 'run', 'footLookLeft', 'footLookRight', 'footLookUp', 'footLookDown'];
const PASS_THROUGH = ['pause', 'help', 'mute', 'hideUi', 'minimap', 'minimapRange', 'worldMap'];
const BUTTONS = [{ id: 'seat', label: 'Back to your seat' }];
const PLACE = { cockpit: 'Flight deck', main: 'Main deck', upper: 'Upper deck', stair: 'On the stairs' };

const S = {
  sim: null,
  active: false,
  cabin: null,
  yaw: 180,
  pitch: -4,
  vx: 0,
  vz: 0,
  lookIdle: 0,
  drag: null,
  prevOverride: null,
  prevExitRule: null,
  exitRule: null,
  touchHidden: false,
  fovWas: null,
  nearWas: null,
  place: '',
  chip: null,
  frames: 0,
  walked: 0,
  listening: false,
};
const KEYS = Object.create(null);

const isTouch = (sim) => !!(sim && sim.touch);

/* ---- the model, clipped inside the interior (as passenger/index.js clips it for the generic cabin) ---- */

const CLIP = { planes: null, mats: new Set(), model: null, wasLocal: null, scan: 0 };
const _cn = new THREE.Vector3();
const _cp = new THREE.Vector3();

function clipModel(sim, c) {
  const model = sim.model;
  const r = sim.renderer;
  if (!CLIP.planes) CLIP.planes = [0, 1, 2, 3, 4, 5].map(() => new THREE.Plane());
  if (r && CLIP.wasLocal == null) {
    CLIP.wasLocal = !!r.localClippingEnabled;
    r.localClippingEnabled = true;
  }
  CLIP.scan++;
  if (model && (CLIP.model !== model || CLIP.scan % 90 === 0)) {
    CLIP.model = model;
    model.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || CLIP.mats.has(m)) continue;
        m.clippingPlanes = CLIP.planes;
        m.clipIntersection = true;
        m.needsUpdate = true;
        CLIP.mats.add(m);
      }
    });
  }
  const K = c.clip;
  const q = model ? model.quaternion : sim.aircraft.quat;
  const o = model ? model.position : sim.aircraft.pos;
  const box = [
    [1, 0, 0, K.x, 0, 0], [-1, 0, 0, -K.x, 0, 0],
    [0, 1, 0, 0, K.y1, 0], [0, -1, 0, 0, K.y0, 0],
    [0, 0, 1, 0, 0, K.zr], [0, 0, -1, 0, 0, K.zf],
  ];
  box.forEach((b, i) => {
    _cn.set(b[0], b[1], b[2]).applyQuaternion(q);
    _cp.set(b[3], b[4], b[5]).applyQuaternion(q).add(o);
    CLIP.planes[i].setFromNormalAndCoplanarPoint(_cn, _cp);
  });
}

function unclipModel(sim) {
  for (const m of CLIP.mats) {
    m.clippingPlanes = null;
    m.clipIntersection = false;
    m.needsUpdate = true;
  }
  CLIP.mats.clear();
  CLIP.model = null;
  if (sim.renderer && CLIP.wasLocal != null) sim.renderer.localClippingEnabled = CLIP.wasLocal;
  CLIP.wasLocal = null;
}

/* ---- the words on screen: where you are, and the way back ---- */

function chip(text) {
  if (typeof document === 'undefined') return;
  if (!S.chip) {
    const el = document.createElement('div');
    el.className = 'cabin-walk-chip';
    Object.assign(el.style, {
      position: 'absolute', left: '50%', top: 'calc(env(safe-area-inset-top, 0px) + 112px)', transform: 'translateX(-50%)',
      padding: '6px 14px', borderRadius: '999px', background: 'rgba(10, 16, 26, 0.82)', color: '#eaf1fb',
      font: '600 13px/1.3 "Titillium Web", system-ui, sans-serif', letterSpacing: '0.03em', pointerEvents: 'none', whiteSpace: 'nowrap',
    });
    extLayer().appendChild(el);
    S.chip = el;
  }
  if (S.chip.textContent !== text) S.chip.textContent = text;
  S.chip.style.display = text ? 'block' : 'none';
}

function words(sim) {
  const here = PLACE[String(S.place).split(':')[0]] || 'On board';
  if (isTouch(sim)) return `${here} · walk with the stick, drag to look`;
  let o = 'O';
  try {
    o = keyName('getOut', sim) || 'O';
  } catch (e) {
    o = 'O';
  }
  return `${here} · W A S D to walk, drag or the arrows to look · ${o} back to your seat`;
}

/* ---- in and out ---- */

/** Out of the seat. Resolves true when you are standing on the flight deck. */
export async function start(sim) {
  if (S.active) return true;
  const why = cabinWalkWhy(sim) || (onFoot.active ? 'get back in first' : '');
  if (why) {
    if (sim && sim.hud && sim.hud.notify) sim.hud.notify(`Walk the cabin: ${why}`, 'info', 3);
    return false;
  }
  S.sim = sim;
  install(sim);
  const type = sim.aircraftType;
  const md = sim.model && sim.model.userData && sim.model.userData.doors;
  const doors = md && Array.isArray(md.list) && md.list.length ? md.list : doorsFor(type.id) || [];
  const low = (sim.qualityBuilt || (sim.settings && sim.settings.quality)) === 'low';
  try {
    S.cabin = new Interior(type, doors, { rowFrac: 0.5, col: 0 }, 2412, { low, noCaptain: true });
  } catch (e) {
    console.warn('[interiors] the interior could not be built', e);
    S.cabin = null;
    if (sim.hud && sim.hud.notify) sim.hud.notify('The cabin could not be opened', 'warn', 3);
    return false;
  }
  const c = S.cabin;
  sim.scene.add(c.root);
  c.setBoarding(null);
  c.setSigns(true, true);
  const ck = c.plan.cockpit;
  // Standing behind the seats, facing the door back into the cabin.
  c.standAt({ x: 0, z: Math.min(ck.z1 - 0.45, ck.seatZ + 1.15), y: ck.y });
  S.yaw = 180;
  S.pitch = -4;
  S.vx = 0;
  S.vz = 0;
  S.lookIdle = 0;
  S.place = c.place();
  S.frames = 0;
  S.walked = 0;
  S.active = true;
  S.prevOverride = sim.override;
  sim.override = PARK;
  if (sim.input) {
    sim.input.throttleTarget = 0;
    if (sim.input.out) sim.input.out.throttle = 0;
  }
  // The aeroplane's own "get out" (onfoot.js) is the way back to the seat while you are up: no door to the apron from here.
  S.prevExitRule = onFoot.exitRule;
  S.exitRule = {
    decide: () => {
      end(sim, 'seat');
      return { why: 'Back in your seat on the flight deck' };
    },
  };
  onFoot.setExitRule(S.exitRule);
  sim.riding = sim.aircraft;
  FUI.setHudWalking(sim.hud, true);
  FUI.setHudRiding(sim.hud, true);
  if (isTouch(sim) && sim.touch && sim.touch.setVisible) {
    sim.touch.setVisible(false);
    S.touchHidden = true;
  }
  if (sim.rig && sim.rig.setMode && sim.rig.mode === 'cockpit') {
    S.rigWas = 'cockpit';
    sim.rig.setMode('chase');
  } else S.rigWas = null;
  sim.cabinWalk = { active: true, end: (w) => end(sim, w), state };
  if (sim.hud && sim.hud.notify) sim.hud.notify('You are out of your seat: the aeroplane is parked. Walk back through the door into the cabin.', 'info', 4.5);
  return true;
}

/** Back in the seat. */
export function end(sim, why = 'seat') {
  if (!S.active) return false;
  S.active = false;
  sim = sim || S.sim;
  if (sim.override === PARK) sim.override = S.prevOverride || null;
  S.prevOverride = null;
  if (S.exitRule && onFoot.exitRule === S.exitRule) onFoot.setExitRule(S.prevExitRule);
  S.exitRule = null;
  S.prevExitRule = null;
  if (sim.riding === sim.aircraft) sim.riding = null;
  unclipModel(sim);
  if (S.cabin) S.cabin.dispose();
  S.cabin = null;
  FUI.setHudWalking(sim.hud, false);
  FUI.setHudRiding(sim.hud, false);
  FUI.setTouch(false);
  if (S.touchHidden && sim.touch && sim.touch.setVisible && !onFoot.active) sim.touch.setVisible(true);
  S.touchHidden = false;
  S.drag = null;
  for (const k of Object.keys(KEYS)) delete KEYS[k];
  chip('');
  const cam = sim.camera;
  if (cam && S.fovWas != null) {
    cam.fov = S.fovWas;
    cam.near = S.nearWas != null ? S.nearWas : cam.near;
    cam.updateProjectionMatrix();
  }
  S.fovWas = null;
  S.nearWas = null;
  if (sim.rig) {
    if (S.rigWas && sim.rig.setMode) sim.rig.setMode(S.rigWas);
    sim.rig.initialised = false;
  }
  sim.cabinWalk = { active: false, ended: why, state };
  return true;
}

/* ---- every frame ---- */

const _look = { x: 0, y: 0 };

function step(sim, dt) {
  const c = S.cabin;
  // Look: the arrows, the dragged mouse, the touch look pad.
  let looked = false;
  const turn = (heldKey(sim, 'footLookRight', KEYS) ? 1 : 0) - (heldKey(sim, 'footLookLeft', KEYS) ? 1 : 0);
  const tilt = (heldKey(sim, 'footLookUp', KEYS) ? 1 : 0) - (heldKey(sim, 'footLookDown', KEYS) ? 1 : 0);
  if (turn) {
    S.yaw += turn * 110 * dt;
    looked = true;
  }
  if (tilt) {
    S.pitch += tilt * 60 * dt;
    looked = true;
  }
  FUI.takeLook(_look);
  if (_look.x || _look.y) {
    S.yaw += _look.x * 0.3;
    S.pitch -= _look.y * 0.22;
    looked = true;
  }
  if (S.drag && (S.drag.dx || S.drag.dy)) {
    S.yaw += S.drag.dx * 0.25;
    S.pitch -= S.drag.dy * 0.2;
    S.drag.dx = 0;
    S.drag.dy = 0;
    looked = true;
  }
  S.pitch = Math.max(-60, Math.min(45, S.pitch));
  S.lookIdle = looked ? 0 : S.lookIdle + dt;

  const T = FUI.touch;
  const kf = heldKey(sim, 'walkForward', KEYS);
  const kb = heldKey(sim, 'walkBack', KEYS);
  const kl = heldKey(sim, 'walkLeft', KEYS);
  const kr = heldKey(sim, 'walkRight', KEYS);
  let ix = (kr ? 1 : 0) - (kl ? 1 : 0) + (T.x || 0);
  let iy = (kf ? 1 : 0) - (kb ? 1 : 0) + (T.y || 0);
  const len = Math.hypot(ix, iy);
  if (len > 1) {
    ix /= len;
    iy /= len;
  }
  // The keys: a walk, or Shift's brisker one. A thumb-stick is a throttle, as on foot.
  let speed = heldKey(sim, 'run', KEYS) || T.run ? PACE.brisk : PACE.walk;
  const tm = Math.hypot(T.x || 0, T.y || 0);
  if (!(kf || kb || kl || kr) && tm > 0.02) speed = (tm <= 0.6 ? (tm / 0.6) * PACE.walk : PACE.walk + Math.min(1, (tm - 0.6) / 0.35) * (PACE.brisk - PACE.walk)) / Math.max(tm, 0.001);
  const yaw = S.yaw * D2R;
  const wantVx = (Math.sin(yaw) * iy + Math.cos(yaw) * ix) * speed;
  const wantVz = (-Math.cos(yaw) * iy + Math.sin(yaw) * ix) * speed;
  const k = Math.min(1, dt * PACE.accel);
  S.vx += (wantVx - S.vx) * k;
  S.vz += (wantVz - S.vz) * k;
  if (Math.abs(S.vx) + Math.abs(S.vz) > 1e-3) {
    const moved = c.walk(S.vx * dt, S.vz * dt);
    S.walked += moved;
    // Against a wall: the legs stop, they do not wind up.
    if (moved < Math.hypot(S.vx, S.vz) * dt * 0.2) {
      S.vx *= 0.5;
      S.vz *= 0.5;
    }
  }
  // No mouse? Walking forwards while stepping sideways eases the view round, as on foot.
  if (iy > 0.2 && Math.abs(ix) > 0.2 && S.lookIdle > 0.8) S.yaw += (Math.atan2(ix, iy) / D2R) * Math.min(1, dt * 1.3 * iy);
  S.yaw = ((S.yaw % 360) + 360) % 360;
  S.place = c.place() || S.place;
}

function update(sim, dt) {
  if (!S.active) return;
  const ac = sim.aircraft;
  const c = S.cabin;
  // The aeroplane moved, flew, broke or changed under you: back in the seat.
  if (!ac || !c || !sim.aircraftType || sim.aircraftType.id !== c.typeId || ac.crashed || !ac.onGround || (ac.groundSpeed || 0) > 3) {
    end(sim, 'moved');
    return;
  }
  if (sim.override !== PARK) sim.override = PARK;
  step(sim, dt);
  c.poseCrew(dt, false);
  c.setNight(!!(sim.weather && sim.weather.isNight));
  const sky = sim.weather && sim.weather.timeInfo;
  if (sky) c.setSky(sky.daylight, sky.sunElev);
  if (c.setOutside) c.setOutside(sim, dt);
  c.setFocus(c.walker.z);
  chip(words(sim));
  if (isTouch(sim)) FUI.setTouch(true, BUTTONS, onButton);
}

/** The thumb controls' buttons (staff/ui.js setTouch): the one way back to the seat on a touch screen. */
function onButton(id) {
  if (id === 'seat' && S.active) end(S.sim, 'seat');
}

const _pos = new THREE.Vector3();
const _look3 = new THREE.Vector3();
const _eye = new THREE.Vector3();

function camera(sim, dt, cam) {
  if (!S.active || !S.cabin || !cam || sim.state !== 'flying') return false;
  const c = S.cabin;
  clipModel(sim, c);
  const model = sim.model;
  const ac = sim.aircraft;
  const pos = model ? model.position : ac.pos;
  const q = model ? model.quaternion : ac.quat;
  c.root.position.copy(pos);
  c.root.quaternion.copy(q);
  c.root.visible = true;
  c.walkEye(_eye);
  const yaw = S.yaw * D2R;
  const pitch = S.pitch * D2R;
  _pos.copy(_eye).applyQuaternion(q).add(pos);
  _look3.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(q).add(_pos);
  cam.position.copy(_pos);
  cam.up.set(0, 1, 0).applyQuaternion(q);
  cam.lookAt(_look3);
  cam.up.set(0, 1, 0);
  if (S.fovWas == null) {
    S.fovWas = cam.fov;
    S.nearWas = cam.near;
  }
  if (Math.abs(cam.fov - 70) > 0.01 || cam.near !== 0.05) {
    cam.fov = 70;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
  }
  cam.updateMatrixWorld();
  S.frames++;
  return true;
}

function key(sim, code, down) {
  if (!S.active) return false;
  if (VK.some((a) => isKey(sim, a, code))) {
    KEYS[code] = down;
    return true;
  }
  if (PASS_THROUGH.some((id) => isKey(sim, id, code))) return false;
  // Every flying key is taken while you are out of the seat: nothing here moves the aeroplane.
  return true;
}

let installed = false;
function install(sim) {
  if (installed) return;
  installed = true;
  registerExtension({
    id: 'cabin-walk',
    update,
    camera,
    key,
    keyContext() {
      return S.active ? 'foot' : null;
    },
    startMode(s) {
      if (S.active) end(s, 'new flight');
    },
    stop(s) {
      if (S.active) end(s, 'menu');
    },
    touchState() {
      return { cabinWalk: S.active };
    },
  });
  const canvas = sim.renderer && sim.renderer.domElement;
  if (canvas && canvas.addEventListener && typeof window !== 'undefined' && !S.listening) {
    S.listening = true;
    // Drag with the mouse to look round, as on foot.
    canvas.addEventListener('pointerdown', (ev) => {
      if (!S.active || ev.pointerType === 'touch') return;
      S.drag = { id: ev.pointerId, dx: 0, dy: 0 };
    });
    window.addEventListener('pointermove', (ev) => {
      if (!S.active || !S.drag || ev.pointerId !== S.drag.id) return;
      S.drag.dx += ev.movementX || 0;
      S.drag.dy += ev.movementY || 0;
    });
    const up = (ev) => {
      if (S.drag && (!ev || ev.pointerId === S.drag.id)) S.drag = null;
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => {
      for (const k of Object.keys(KEYS)) KEYS[k] = false;
      S.drag = null;
    });
    // A key let go while paused must still be let go (onfoot.js has the same).
    window.addEventListener('keyup', (ev) => {
      if (KEYS[ev.code]) KEYS[ev.code] = false;
    }, true);
  }
}

/** For the tests and the console. */
export function state() {
  const c = S.cabin;
  return {
    active: S.active,
    place: S.place,
    yaw: S.yaw,
    pitch: S.pitch,
    walker: c ? { ...c.walker } : null,
    walked: S.walked,
    frames: S.frames,
    cabin: c ? c.stats() : null,
    chip: S.chip ? S.chip.textContent : '',
    parked: !!(S.sim && S.sim.override === PARK),
  };
}

export const __walk = { S, KEYS, step, update, PARK, BUTTONS, onButton };
