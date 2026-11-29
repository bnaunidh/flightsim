/**
 * Believable surfaces for a hero room: what was one flat colour reads as the
 * stuff it is made of.
 *
 *   cabin trim   the inner skin carried a fabric map and no texture
 *                coordinates, so every texel it drew was the same one: one
 *                flat colour per height band. It gets coordinates (projected
 *                on the axis each face looks along, metres to the repeat) and
 *                a pebbled-vinyl relief (normal map), so the sun slides over a
 *                grain and the walls stop reading as card
 *   glareshield  the same relief, finer, on its leather
 *   panel face   a crinkle-paint relief under the canvas, and a little less
 *                rough, so the light rakes across it
 *
 * Off Low only (a normal map is a dearer shader on the biggest surfaces in the
 * picture); the coordinates are given on every tier. Shared cached textures,
 * cloned for their own repeat: no new canvas.
 */
import * as THREE from '../../vendor/three.module.js';
import { panelNormal } from '../../render/textures.js';

export const SURF = Object.freeze({
  /** Metres to one repeat of the fabric and its relief. */
  trimRepeat: 0.32,
  trimRelief: 0.42,
  glareRelief: 0.5,
  panelRelief: 0.22,
  /** The coaming's padded roll, linear colour. */
  roll: 0x1e1e20,
});

/** Texture coordinates by box projection, in the cockpit's metres. */
export function boxUV(mesh, cp, metres = SURF.trimRepeat) {
  const g = mesh.geometry;
  const P = g.attributes.position;
  const N = g.attributes.normal;
  if (!P || !N) return false;
  cp.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(cp.matrixWorld).invert().multiply(mesh.matrixWorld);
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const uv = new Float32Array(P.count * 2);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i).applyMatrix4(m);
    n.fromBufferAttribute(N, i).applyMatrix3(nm);
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    let u;
    let v;
    if (ax >= ay && ax >= az) {
      u = p.z;
      v = p.y;
    } else if (ay >= az) {
      u = p.x;
      v = p.z;
    } else {
      u = p.x;
      v = p.y;
    }
    uv[i * 2] = u / metres;
    uv[i * 2 + 1] = v / metres;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return true;
}

function relief(repeat) {
  const t = panelNormal().clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.needsUpdate = true;
  return t;
}

/** Dress the Skylark's surfaces. Returns what it changed (the checks read it). */
export function dressSurfaces(cp, { low = false } = {}) {
  const done = { trim: false, glare: false, panel: false, coaming: 0 };
  const find = (name) => {
    let hit = null;
    cp.traverse((o) => {
      if (!hit && o.isMesh && o.name === name && o.layers.mask & 1) hit = o;
    });
    return hit;
  };
  const trim = find('cabin trim');
  if (trim && !trim.geometry.attributes.uv && boxUV(trim, cp)) {
    done.trim = true;
    if (!low) {
      trim.material.normalMap = relief([1, 1]);
      trim.material.normalScale = new THREE.Vector2(SURF.trimRelief, SURF.trimRelief);
      trim.material.needsUpdate = true;
    }
  }
  const glare = find('glareshield');
  if (glare && !low && glare.geometry.attributes.uv) {
    glare.material.normalMap = relief([2, 2]);
    glare.material.normalScale = new THREE.Vector2(SURF.glareRelief, SURF.glareRelief);
    glare.material.needsUpdate = true;
    done.glare = true;
  }
  // The padded roll along the coaming's lip (cockpit-deep/decks.js) was tan; a trainer's glareshield is black
  // vinyl, roll and all: from the seat the tan roll was the brightest band in the picture, right over the panel.
  const fit = find('cockpit fittings');
  const ranges = fit && fit.userData.ranges;
  const C = fit && fit.geometry.attributes.color;
  if (fit && fit.material) {
    // With the room moulded, cockpit-deep fits no pane seals, so the fittings mesh is mostly what is ahead
    // and below the glareshield. night.js then votes it under the flood, and a flood is one emissive colour
    // for the whole material: the black wheel grips, headset and coaming roll all glowed beige at night.
    // The fittings keep the night they had before the room was moulded.
    fit.material.userData.noFlood = true;
  }
  if (ranges && C) {
    const roll = new THREE.Color(SURF.roll);
    for (const r of ranges) {
      if (r.name !== 'coaming') continue;
      for (let i = r.start; i < r.start + r.count; i++) {
        // The piping (the lighter of the two) stays a shade lighter than the roll.
        const piping = C.getX(i) > 0.12;
        C.setXYZ(i, roll.r * (piping ? 1.6 : 1), roll.g * (piping ? 1.6 : 1), roll.b * (piping ? 1.6 : 1));
      }
      done.coaming = r.count;
    }
    C.needsUpdate = true;
  }
  const panel = cp.userData.panel;
  if (panel && panel.faceMat && !low) {
    panel.faceMat.normalMap = relief([10, 6]);
    panel.faceMat.normalScale = new THREE.Vector2(SURF.panelRelief, SURF.panelRelief);
    panel.faceMat.roughness = 0.56;
    panel.faceMat.needsUpdate = true;
    done.panel = true;
  }
  return done;
}
