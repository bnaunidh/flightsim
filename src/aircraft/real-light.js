/**
 * REAL MODELS, the light aeroplanes (the Skylark 172): a downloaded airframe
 * worn over the civil builder's own (models/skylark.js), as real-models.js
 * wears the airliners over the fleet's and the helicopters over models/helis.js.
 * Loaded only when such a file arrives (real-models.js loadRealModel), so none
 * of this is in the first load.
 *
 * The file (tools/real-models/lightplanes.py) is the bare airframe in the
 * game's frame and metres, sorted into roles, with no paint and no pictures:
 *
 *   skin_l, skin_r   the fuselage: the game's OWN Skylark paint (the body
 *                    material off the built-in hull, stripes and all), mapped
 *                    here as civil-kit.js hull() maps it: u along the body,
 *                    v round it from the roof (1) to the keel (0)
 *   wing, fin        the same paint on its plain band (no stripe), as the
 *                    built-in wings and tail wear it
 *   glass            the built-in hull's own glass
 *   reg_l, reg_r     patches on the tail cone for the game's own registration
 *   aileron_l/r, flap_l/r, elevator_l/r, rudder
 *                    turned about their own hinge lines (extras.light.surfaces)
 *                    by the angles the built-in surfaces are at
 *
 * What stays the game's own, in view and moving: the propeller (moved to the
 * real nose), the undercarriage (the real airframe was placed on it) and the
 * lamps (moved to the real wing tips, tail and fin).
 */
import * as THREE from '../vendor/three.module.js';

/** The built-in parts that stay in view under the skin. */
const KEEP = /^(propeller|main gear|nose gear)$/;
const SURFACES = ['aileron_l', 'aileron_r', 'flap_l', 'flap_r', 'elevator_l', 'elevator_r', 'rudder'];
const X = new THREE.Vector3(1, 0, 0);

const roleOf = (o, top) => (o.parent && o.parent !== top && o.parent.name ? o.parent.name : o.name);

/** civil-kit.js hull(): where a fuselage vertex is on the airframe texture. */
export function skinUv(x, y, z, side, fus) {
  const yc = fus.y + fus.slope * z; // the body's middle line (one straight line: lightplanes.py)
  const tl = (z - fus.z0) / (fus.z1 - fus.z0 || 1);
  const th = Math.atan2(Math.abs(x), y - yc); // 0 over the roof, pi under the keel
  return [side > 0 ? 1 - tl : -0.7 + tl, 1 - th / Math.PI];
}

/** Every mesh of the template gets its `uv` (once per file; clones share the geometry). */
export function lightUvs(root, L) {
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const role = roleOf(o, root);
    const pos = o.geometry.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      let p;
      if (role === 'skin_l' || role === 'skin_r') p = skinUv(v.x, v.y, v.z, role === 'skin_r' ? 1 : -1, L.fus);
      else if (role === 'reg_l' || role === 'reg_r') {
        const u = (v.z - L.reg.z0) / (L.reg.z1 - L.reg.z0);
        p = [role === 'reg_r' ? 1 - u : u, (v.y - L.reg.y0) / (L.reg.y1 - L.reg.y0)];
      } else {
        // the plain band of the airframe texture (civil-kit.js wing(): v 0.64..0.98), a panel line every 40 cm of chord
        p = [v.z * 0.25, 0.66 + 0.3 * Math.min(1, Math.abs(role === 'fin' || role === 'rudder' ? v.y : v.x) / (L.halfSpan || 5))];
      }
      uv[i * 2] = p[0];
      uv[i * 2 + 1] = p[1];
    }
    o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
}

/**
 * Put the skin on. `api`: real-models.js's own hooks (hookDamage, hookUpdate,
 * setSkin) and `detail(material, geometry)` for the baked maps.
 */
export function dressLight(model, id, tpl, api) {
  const ud = model.userData;
  if (ud.realSkin) return false;
  const L = tpl.extras && tpl.extras.light;
  const hull = model.getObjectByName('fuselage');
  if (!L || !hull || !Array.isArray(hull.material) || hull.material.length < 2) return false;
  const parts = ud.parts || {};
  const surfaces = parts.surfaces || [];
  if (!tpl.uv) {
    lightUvs(tpl.root, L);
    tpl.uv = true;
  }
  // The civil root is built in shape units and scaled by shape.scale; the file is in metres.
  const k = 1 / (model.scale.x || 1);
  const skin = tpl.root.clone();
  skin.name = 'Real model';
  skin.userData = { realModel: id };
  skin.scale.setScalar(k);

  // The game's own materials, off its own parts: whatever scheme this aeroplane was built in.
  const matOf = (kind) => {
    const s = surfaces.find((q) => q.kind === kind);
    const m = s && s.obj.children.find((c) => c.isMesh);
    return (m && m.material) || null;
  };
  const body = hull.material[0];
  const glass = hull.material[1];
  const matte = matOf('aileronL') || matOf('flap') || body;
  const tail = matOf('rudder') || matte;
  const reg = model.getObjectByName('Airframe registration');
  const drop = [];
  skin.traverse((o) => {
    if (!o.isMesh) return;
    const role = roleOf(o, skin);
    o.receiveShadow = true;
    o.castShadow = true;
    if (role === 'reg_l' || role === 'reg_r') {
      if (!reg) return drop.push(o);
      o.material = reg.material;
      o.castShadow = o.receiveShadow = false;
      o.renderOrder = 1;
      return;
    }
    const base = role === 'glass' ? glass : role === 'fin' || role === 'rudder' ? tail : role === 'skin_l' || role === 'skin_r' || role === 'wing' ? body : matte;
    o.material = role === 'glass' ? base : api.detail(base, o.geometry);
  });
  for (const o of drop) o.removeFromParent();

  // Each control surface on a pivot at its hinge, turned by the built-in surface's own angle.
  const turns = [];
  for (const name of SURFACES) {
    const node = skin.getObjectByName(name);
    const h = L.surfaces && L.surfaces[name];
    if (!node || !h) continue;
    const kind = name === 'rudder' ? 'rudder' : name.startsWith('aileron') ? (name.endsWith('_l') ? 'aileronL' : 'aileronR') : name.split('_')[0];
    const left = name.endsWith('_l');
    const src = surfaces.find((q) => q.kind === kind && (kind === 'rudder' || kind.startsWith('aileron') || q.obj.position.x < 0 === left));
    if (!src) continue;
    const axis = new THREE.Vector3(h.axis[0], h.axis[1], h.axis[2]).normalize();
    if (axis.dot(X.clone().applyQuaternion(src.q0)) < 0) axis.negate();
    const pivot = new THREE.Group();
    pivot.name = `${name} hinge`;
    pivot.position.set(h.pivot[0], h.pivot[1], h.pivot[2]);
    node.parent.add(pivot);
    pivot.add(node);
    node.position.set(-h.pivot[0], -h.pivot[1], -h.pivot[2]);
    turns.push({ pivot, axis, src: src.obj });
  }

  // What goes under it: everything the civil builder drew but its propeller and undercarriage.
  // (again, for what plane-depth.js hangs on the built-in model after the skin is on: rm.rescan,
  // called with the skin stood aside, so every layer mask read here is the part's own)
  const hidden = [];
  const seen = new Set();
  const scan = (o) => {
    if (o === skin || KEEP.test(o.name || '')) return;
    if ((o.isMesh || o.isInstancedMesh) && !o.isSprite && !seen.has(o)) {
      seen.add(o);
      hidden.push([o, o.layers.mask]);
    }
    for (const c of o.children) scan(c);
  };
  for (const c of model.children) scan(c);

  // The propeller onto the real nose, the lamps onto the real tips, tail and fin.
  const moves = [];
  const at = (v) => new THREE.Vector3(v[0], v[1], v[2]).multiplyScalar(k);
  const prop = parts.props && parts.props[0] && parts.props[0].spin;
  if (prop && L.hub) {
    let top = prop;
    while (top.parent && top.parent !== model) top = top.parent;
    model.updateMatrixWorld(true);
    const hubNow = model.worldToLocal(prop.getWorldPosition(new THREE.Vector3()));
    moves.push([top, top.position.clone(), top.position.clone().add(at(L.hub).sub(hubNow))]);
  }
  const lamps = parts.lamps || {};
  const lampAt = { navL: -1, navR: 1, strobeL: -1, strobeR: 1 };
  for (const [name, s] of Object.entries(lamps)) {
    if (!s || !s.position || !L.lamps) continue;
    let to = null;
    if (name in lampAt && L.lamps.tip) to = at([lampAt[name] * L.lamps.tip[0], L.lamps.tip[1], L.lamps.tip[2]]);
    else if (name === 'tail' && L.lamps.tail) to = at(L.lamps.tail);
    else if (/^beacon/.test(name) && L.lamps.beacon) to = at(L.lamps.beacon);
    else if (name === 'landing' && L.lamps.landing) to = at(L.lamps.landing);
    if (to) moves.push([s, s.position.clone(), to]);
  }

  model.add(skin);
  const rm = { id, state: 'on', skin, hidden, flaps: [], flapsOut: false, on: false, struck: false, inside: false, dead: false, shifts: [], moves, turns, light: true };
  rm.rescan = () => {
    for (const c of model.children) scan(c);
  };
  ud.realModel = rm;
  ud.realSkin = skin;
  api.hookDamage(model, rm);
  api.hookUpdate(model, rm);
  const inner = ud.update;
  const q = new THREE.Quaternion();
  ud.update = function (dt, ac, weather) {
    const out = inner.call(this, dt, ac, weather);
    if (rm.on) for (const t of turns) t.pivot.quaternion.copy(q.setFromAxisAngle(t.axis, t.src.userData.angle || 0));
    return out;
  };
  api.setSkin(rm, true);
  if (typeof ud.onRealSkin === 'function') {
    try {
      ud.onRealSkin(skin);
    } catch (e) {
      /* the skin is on either way */
    }
  }
  return true;
}
