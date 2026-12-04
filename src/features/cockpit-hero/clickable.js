/**
 * CLICKABLE SWITCHES (the owner's long-standing request): in a hero cockpit,
 * the mouse over a switch lights it up and a click works it; on an iPad a tap
 * on it does the same. Each switch is a box in its part's frame (`frame`, an
 * Object3D: the panel, the pedestal, the overhead) with an action and a state
 * read from the sim, so what the switch shows is always what the aeroplane is
 * doing, however it was changed (a key, a touch sheet, the switch itself).
 *
 *   desktop  a ray from the camera through the pointer, once a frame, only
 *            while the pointer is free (mouse flying captures it on a click
 *            on the sky; a click ON a switch is the switch's and captures
 *            nothing). The cursor turns to a hand over a switch.
 *   touch    a finger down on a switch lights it; lifted within 14 px and
 *            0.7 s, it works it. That finger neither flies the floating stick
 *            nor looks round. A finger that drags off a switch is a look again
 *            from the next finger down; nothing was switched.
 *   keys     unchanged: every switch here is also a key or a button elsewhere.
 *   knobs    (round 2) a knob's box is split: the left and right thirds turn
 *            it (hold to keep turning), the middle pushes it, the upper middle
 *            (its window) or a shift-click pulls it. On an iPad the same
 *            zones are tap zones. The first time the pointer finds a knob it
 *            says so, once.
 *   in front (round 2) what stands between the eye and a switch (the pilot's
 *            hands and arms, a yoke, a stick, a lever) takes the click: the
 *            pick stops at the first thing in front, so a click on a hand
 *            over a switch works nothing.
 *
 * Only in the cockpit view, flying, unpaused, with the cockpit drawn. Nothing
 * is fetched for it: it comes with the hero cockpit (features/cockpit-hero),
 * the first time the player sits in one. Cost: one ray against a few dozen
 * boxes when the pointer moved; nothing otherwise.
 */
import * as THREE from '../../vendor/three.module.js';

export const CLICK = Object.freeze({
  /** A tap: this far (CSS px) and this long (s) at most. */
  tapPx: 14,
  tapS: 0.7,
  /** Touch boxes are grown to at least this (metres) a side, so a fingertip finds a 12 mm toggle. */
  touchMin: 0.03,
  /** Held on a knob's turning side: it starts turning on its own after this (s), a step every `repeatS`. */
  holdS: 0.42,
  repeatS: 0.11,
  /** Something nearer the eye than a switch's box by more than this (m) is in front of it. */
  frontBy: 0.004,
  /** The pilot's limbs as capsules round their bones: arm, forearm, leg (m), and the hand / boot as a ball. */
  limb: 0.05,
  hand: 0.055,
});

const _seg = new THREE.Vector3();
const _q = new THREE.Vector3();
const _s = new THREE.Sphere();
const _hits = [];
const _r2 = new THREE.Raycaster();

/** Distance along `ray` to where it first comes within `r` of segment a-b, or Infinity. Sampled: limbs are short. */
function capsuleHit(ray, a, b, r) {
  let best = Infinity;
  for (let i = 0; i <= 8; i++) {
    _seg.copy(a).lerp(b, i / 8);
    const t = _q.copy(_seg).sub(ray.origin).dot(ray.direction);
    if (t <= 0) continue;
    const d2 = ray.origin.clone().addScaledVector(ray.direction, t).distanceToSquared(_seg);
    if (d2 > r * r) continue;
    const back = Math.sqrt(r * r - d2);
    if (t - back < best) best = Math.max(0, t - back);
  }
  return best;
}

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _m = new THREE.Matrix4();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _box = new THREE.Box3();

export class Clickables {
  constructor(cp, sim) {
    this.cp = cp;
    this.sim = sim;
    /** [{ id, label, frame, box (Box3 in frame), act(sim, part) -> string|void, hot: bool }] */
    this.list = [];
    this.hover = null;
    this.held = null;
    this._ptr = null;
    this._dirty = false;
    this._on = false;
    this.presses = 0;
    this.last = null;
  }

  /** Register a switch. `box` is in `frame`'s own coordinates. `zones`: the box split in two (upper / lower half) for a two-way switch. */
  add(spec) {
    const s = { hot: false, zones: false, ...spec };
    this.list.push(s);
    return s;
  }

  /** May a pointer work a switch now? */
  live() {
    const sim = this.sim;
    if (!sim || !this.cp || !this.cp.visible || this.cp.parent == null) return false;
    if (sim.state !== 'flying' || !sim.rig || sim.rig.mode !== 'cockpit') return false;
    if (sim.cockpit !== this.cp) return false;
    if (typeof document !== 'undefined' && document.pointerLockElement) return false;
    return true;
  }

  /** The switch under client point (x, y), or null. `touch` grows the boxes. Returns { s, zone, dist }. */
  pick(x, y, touch = false) {
    const sim = this.sim;
    const cam = sim && sim.camera;
    const dom = sim && sim.renderer && sim.renderer.domElement;
    if (!cam || !dom) return null;
    const r = dom.getBoundingClientRect ? dom.getBoundingClientRect() : { left: 0, top: 0, width: dom.width, height: dom.height };
    if (!r.width || !r.height) return null;
    _ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    cam.updateMatrixWorld();
    _ray.setFromCamera(_ndc, cam);
    return this.pickRay(_ray.ray, touch);
  }

  /** The nearest switch a world-space ray meets, unless something stands in front of it. */
  pickRay(ray, touch = false, { through = false } = {}) {
    let best = null;
    for (const s of this.list) {
      if (!s.frame || (s.visible && !s.visible())) continue;
      s.frame.updateWorldMatrix(true, false);
      _m.copy(s.frame.matrixWorld).invert();
      _o.copy(ray.origin).applyMatrix4(_m);
      _d.copy(ray.direction).transformDirection(_m);
      // transformDirection normalises: distances below are in the frame's units, compared within one frame only roughly.
      _box.copy(s.box);
      if (touch) {
        const c = _box.getCenter(new THREE.Vector3());
        const sz = _box.getSize(new THREE.Vector3());
        _box.setFromCenterAndSize(c, sz.set(Math.max(sz.x, CLICK.touchMin), Math.max(sz.y, CLICK.touchMin), Math.max(sz.z, CLICK.touchMin * 0.5)));
      }
      const local = new THREE.Ray(_o, _d);
      if (!local.intersectBox(_box, _hit)) continue;
      // Back into the world, so switches on different frames compare fairly.
      const w = _hit.clone().applyMatrix4(s.frame.matrixWorld);
      const dist = w.distanceTo(ray.origin);
      // A fingertip's grown boxes overlap on a crowded panel (the FCU): there the switch whose middle is nearest the line wins.
      const off = touch ? local.distanceSqToPoint(s.box.getCenter(new THREE.Vector3())) : 0;
      if (best && (touch ? best.off <= off : best.dist <= dist)) continue;
      let zone = null;
      if (typeof s.zoneOf === 'function') {
        // Where on the switch, from the exact box (a grown touch box is clamped back onto it).
        const p = s.box.clampPoint(local.intersectBox(_box, new THREE.Vector3()) || _hit, new THREE.Vector3());
        zone = s.zoneOf(p, s.box);
      } else if (s.zones) {
        // A two-way switch: which half was hit, along `zoneAxis` (y up the panel; z for a lever that runs fore and aft).
        const ax = s.zoneAxis || 'y';
        const mid = (s.box.min[ax] + s.box.max[ax]) / 2;
        const hi = _hit[ax] >= mid;
        zone = (s.zoneFlip ? !hi : hi) ? 'up' : 'down';
      }
      best = { s, dist, off, zone };
    }
    if (best && !through) {
      const front = this.inFront(ray, best.dist - CLICK.frontBy);
      if (front) {
        this.blocked = { id: best.s.id, by: front };
        return null;
      }
    }
    return best;
  }

  /**
   * What stands between the eye and `far` metres along `ray`: the pilot's limbs
   * (capsules round the bones: cheap, and the skinned mesh's own ray test is
   * not), then every control that moves (the builders' yokes, sticks and levers,
   * found by the measuring copies they keep under their bones). Returns its
   * name, or null.
   */
  inFront(ray, far) {
    if (!(far > 0)) return null;
    const cp = this.cp;
    if (!cp) return null;
    if (!this._occ || this._occRoot !== cp || this._occN !== cp.children.length) this._occ = this.occluders();
    const O = this._occ;
    // The pilot (cockpit-plus pilot.js): its bones stand at the joints, posed in the room.
    const pl = cp.userData.plus && cp.userData.plus.pilot;
    if (pl && pl.mesh && pl.mesh.visible && pl.mesh.parent) {
      const at = (b) => b.getWorldPosition(new THREE.Vector3());
      for (const h of pl.hands || []) {
        const S = at(h.ua);
        const J = at(h.fa);
        const W = at(h.hb);
        if (capsuleHit(ray, S, J, CLICK.limb) < far || capsuleHit(ray, J, W, CLICK.limb * 0.9) < far) return 'pilot';
        // The hand round its grip: a ball from the wrist on along the forearm.
        if (capsuleHit(ray, W, W.clone().addScaledVector(W.clone().sub(J).normalize(), CLICK.hand * 0.7), CLICK.hand) < far) return 'pilot';
        if (h.rests && h.rest > 0.5 && capsuleHit(ray, at(h.hr), at(h.hr), CLICK.hand) < far) return 'pilot';
      }
      for (const l of pl.legs || []) {
        const H = at(l.th);
        const K = at(l.sh);
        const F = at(l.ft);
        if (capsuleHit(ray, H, K, CLICK.limb * 1.3) < far || capsuleHit(ray, K, F, CLICK.limb) < far) return 'pilot';
      }
    }
    _r2.ray.copy(ray);
    _r2.near = 0;
    _r2.far = far;
    for (const m of O.meshes) {
      if (!m.parent) continue;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      _s.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
      if (!ray.intersectsSphere(_s)) continue;
      if (_s.center.distanceTo(ray.origin) - _s.radius > far) continue;
      _hits.length = 0;
      m.raycast(_r2, _hits);
      for (const h of _hits) if (h.distance < far) return m.name || 'control';
    }
    return null;
  }

  /** The things that can stand in front of a switch, found once per room. */
  occluders() {
    const cp = this.cp;
    const meshes = [];
    const moving = (o) => {
      for (let p = o; p && p !== cp; p = p.parent) if (p.userData && (p.userData.dynamic || p.isBone)) return true;
      return false;
    };
    cp.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (o.userData.display || o.userData.hero || o === this._halo) return;
      const mat = o.material;
      if (!mat || Array.isArray(mat) || (mat.transparent && mat.opacity < 0.6)) return;
      if (moving(o)) meshes.push(o);
    });
    this._occRoot = cp;
    this._occN = cp.children.length;
    return { meshes };
  }

  /** Work switch `s` (zone for a two-way one). Returns what it said. */
  press(s, zone = null, mods = {}) {
    if (!s) return null;
    let said = null;
    try {
      said = s.act(this.sim, zone, mods) || null;
    } catch (e) {
      console.warn('[cockpit-hero] switch', s.id, e);
    }
    this.presses++;
    this.last = { id: s.id, zone, said, shift: !!mods.shift };
    s.pressedAt = typeof performance !== 'undefined' ? performance.now() : 0;
    try {
      const a = this.sim && this.sim.audio;
      if (a && a.available && a.alerts && a.alerts.uiClick) a.alerts.uiClick();
    } catch (e) {
      void e;
    }
    return said;
  }

  /**
   * A switch whose own part cannot be tinted (it is the builder's, batched with
   * the other movers) is lit by a HALO: a soft, steady box round it, one draw,
   * drawn only while something is under the pointer.
   */
  halo(s) {
    if (!s || !s.halo) {
      if (this._halo) this._halo.visible = false;
      return;
    }
    if (!this._halo) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
      mat.userData.night = false;
      this._halo = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      this._halo.name = 'switch halo';
      this._halo.renderOrder = 10;
      this._halo.frustumCulled = false;
    }
    const h = this._halo;
    if (h.parent !== s.frame) s.frame.add(h);
    s.box.getCenter(h.position);
    s.box.getSize(h.scale).addScalar(0.004);
    h.visible = true;
  }

  /** Which switch is lit: the held one, else the hovered one. */
  lit() {
    return this.held ? this.held.pick.s : this.hover ? this.hover.s : null;
  }

  attach() {
    if (this._on || typeof window === 'undefined') return;
    this._on = true;
    const dom = this.sim && this.sim.renderer && this.sim.renderer.domElement;
    this._dom = dom;
    const ours = (e) => {
      if (!dom) return false;
      if (e.target === dom) return true;
      // The touch layer's own surface is the canvas (main.js); a button or a card is never ours.
      return false;
    };
    this._move = (e) => {
      if (e.pointerType === 'touch') {
        const h = this.held;
        if (h && e.pointerId === h.id && Math.hypot(e.clientX - h.x, e.clientY - h.y) > CLICK.tapPx) this.held = null;
        return;
      }
      this._ptr = { x: e.clientX, y: e.clientY, over: ours(e) };
      this._dirty = true;
    };
    this._down = (e) => {
      if (!ours(e) || !this.live()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = this.pick(e.clientX, e.clientY, e.pointerType === 'touch');
      if (!p) return;
      // The switch has it: not the floating stick (which claimed it first, on the window), not the finger look.
      if (e.__flyClaimed && this.sim.touch && this.sim.touch.endDrag) this.sim.touch.endDrag();
      e.stopImmediatePropagation();
      this.held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), pick: p, type: e.pointerType, shift: !!e.shiftKey, repeated: 0 };
    };
    this._up = (e) => {
      const h = this.held;
      if (!h || e.pointerId !== h.id) return;
      this.held = null;
      const quick = (performance.now() - h.t) / 1000 <= CLICK.tapS || h.type !== 'touch';
      if (h.repeated) {
        // A held knob that has been turning: letting go is the end of it, not one more step.
        this._swallowClick = h.type !== 'touch';
      } else if (Math.hypot(e.clientX - h.x, e.clientY - h.y) <= CLICK.tapPx && quick && this.live()) {
        this.press(h.pick.s, h.pick.zone, { shift: h.shift });
        this._swallowClick = h.type !== 'touch';
      }
      e.stopImmediatePropagation();
    };
    // The click that follows a mouse press on a switch must not capture the pointer for mouse flying.
    this._click = (e) => {
      if (!this._swallowClick) return;
      this._swallowClick = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    this._cancel = (e) => {
      if (this.held && e.pointerId === this.held.id) this.held = null;
    };
    window.addEventListener('pointermove', this._move, { passive: true });
    window.addEventListener('pointerdown', this._down, { capture: true, passive: true });
    window.addEventListener('pointerup', this._up, { capture: true, passive: true });
    window.addEventListener('pointercancel', this._cancel, { passive: true });
    window.addEventListener('click', this._click, { capture: true });
  }

  detach() {
    if (!this._on || typeof window === 'undefined') return;
    this._on = false;
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerdown', this._down, { capture: true });
    window.removeEventListener('pointerup', this._up, { capture: true });
    window.removeEventListener('pointercancel', this._cancel);
    window.removeEventListener('click', this._click, { capture: true });
    this.setCursor(false);
    this.halo(null);
    this.hover = null;
    this.held = null;
  }

  setCursor(on) {
    const dom = this._dom;
    if (!dom || !dom.style) return;
    const want = on ? 'pointer' : '';
    if (dom.style.cursor !== want && (on || dom.style.cursor === 'pointer')) dom.style.cursor = want;
  }

  /** Once a frame: what the pointer is over (only when it moved, or the view did). */
  update() {
    this.repeat();
    if (!this.live()) {
      if (this.hover) this.hover = null;
      this.setCursor(false);
      this.halo(null);
      return;
    }
    const p = this._ptr;
    if (!p || !p.over) {
      this.hover = null;
      this.setCursor(false);
      this.halo(this.held ? this.held.pick.s : null);
      return;
    }
    // The head moves with the aeroplane, so the pick is re-made every frame the pointer is on the picture: one ray, a few dozen boxes.
    this.hover = this.pick(p.x, p.y, false);
    this.setCursor(!!this.hover);
    this.halo(this.lit());
    this.hint(this.hover && this.hover.s);
  }

  /** A knob held on its turning side keeps turning (a step every CLICK.repeatS after CLICK.holdS). */
  repeat() {
    const h = this.held;
    if (!h || !h.pick || !h.pick.s.repeat || !h.pick.s.repeat(h.pick.zone) || !this.live()) return 0;
    const now = performance.now();
    const due = Math.floor((now - h.t) / 1000 / CLICK.repeatS - CLICK.holdS / CLICK.repeatS);
    let n = 0;
    while (due >= h.repeated && n < 4) {
      this.press(h.pick.s, h.pick.zone, { shift: h.shift, repeat: true });
      h.repeated++;
      n++;
    }
    return n;
  }

  /** The first time the pointer finds a switch that has a hint (a knob), say it: once a kind, a session. */
  hint(s) {
    if (!s || !s.hint) return;
    const seen = (Clickables.hinted = Clickables.hinted || new Set());
    const key = s.hintKey || s.id;
    if (seen.has(key)) return;
    seen.add(key);
    try {
      if (this.sim && this.sim.hud) this.sim.hud.notify(s.hint, 'info', 4.5);
    } catch (e) {
      void e;
    }
  }
}
