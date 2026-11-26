/**
 * Modelled parts that MOVE with the controls, as one draw.
 *
 * The builders (aircraft/cockpit/*.js) own the controls: each yoke, wheel,
 * stick and lever is a Group they turn and slide every frame from the sim's
 * inputs. A deck kit (decks.js) re-models what hangs on those groups — a real
 * control wheel in place of two horns, reverser levers on the thrust levers —
 * without touching how they are driven: every piece added here is bound to
 * the builder's own group as its bone, in ONE skinned mesh, so it goes
 * wherever the builder moves that group (the same trick as kit.js
 * batchMovers, whose batch the builder's own pieces are already in).
 *
 * For whoever measures the controls (cockpit-plus's pilot finds each grip
 * from the meshes under a control; the checks read them too) each piece is
 * also left under its group as a plain mesh on the layer no camera draws.
 */
import * as THREE from '../../vendor/three.module.js';

/** kit.js BATCHED_LAYER: no camera, no shadow, no ray. */
const HIDDEN_LAYER = 31;
const _c = new THREE.Color();
const _m = new THREE.Matrix4();

function rel(root, o, out = new THREE.Matrix4()) {
  out.identity();
  for (let p = o; p && p !== root; p = p.parent) {
    p.updateMatrix();
    out.premultiply(p.matrix);
  }
  return out;
}

export class Movers {
  constructor(cp) {
    this.cp = cp;
    this.items = [];
    this.made = {};
    this.proxy = new THREE.MeshBasicMaterial({ visible: false });
  }

  note(name, n = 1) {
    this.made[name] = (this.made[name] || 0) + n;
    return this;
  }

  /** `geo` (consumed), colour `hex`, placed by `m` in `bone`'s own frame, moving with `bone`. */
  add(bone, geo, hex, m = null) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    this.items.push({ bone, g, hex });
    return this;
  }

  /**
   * Take the builder's own pieces under `bone` out of the picture (they are
   * being re-modelled): their vertices in the builder's batch are folded to
   * a point; one that was not batched is hidden. The meshes stay in the graph.
   * `deep`: also the pieces of the moving parts inside it.
   */
  retire(bone, { deep = false, pick = () => true } = {}) {
    let n = 0;
    const visit = (o) => {
      for (const c of o.children) {
        if (c.userData.deepProxy) continue;
        if (c.isMesh && pick(c)) {
          const sk = c.userData.batchedIn;
          const part = sk && sk.userData.parts && sk.userData.parts.find((p) => p.mesh === c);
          if (part) {
            const P = sk.geometry.attributes.position;
            const x = P.getX(part.start);
            const y = P.getY(part.start);
            const z = P.getZ(part.start);
            for (let i = part.start; i < part.start + part.count; i++) P.setXYZ(i, x, y, z);
            P.needsUpdate = true;
            n++;
          } else if (!c.isSkinnedMesh) {
            c.visible = false;
            n++;
          }
        }
        if (!c.userData.dynamic || deep) visit(c);
      }
    };
    visit(bone);
    return n;
  }

  get triangles() {
    return this.items.reduce((k, it) => k + it.g.attributes.position.count / 3, 0);
  }

  /** The skinned mesh (added to the cockpit), or null if nothing moves. */
  build(material, name = 'cockpit fittings (moving)') {
    if (!this.items.length) return null;
    const cp = this.cp;
    cp.updateMatrixWorld(true);
    const bones = [...new Set(this.items.map((it) => it.bone))];
    const n = this.items.reduce((k, it) => k + it.g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const idx = new Uint16Array(n * 4);
    const w = new Float32Array(n * 4);
    let at = 0;
    const nm = new THREE.Matrix3();
    const v = new THREE.Vector3();
    for (const it of this.items) {
      // The measuring copy, under its control, drawn by no camera.
      const proxy = new THREE.Mesh(it.g, this.proxy);
      proxy.layers.set(HIDDEN_LAYER);
      proxy.userData.deepProxy = true;
      proxy.castShadow = false;
      it.bone.add(proxy);
      rel(cp, it.bone, _m);
      nm.getNormalMatrix(_m);
      const P = it.g.attributes.position;
      const N = it.g.attributes.normal;
      _c.set(it.hex);
      const bi = bones.indexOf(it.bone);
      for (let i = 0; i < P.count; i++, at++) {
        v.fromBufferAttribute(P, i).applyMatrix4(_m);
        pos.set([v.x, v.y, v.z], at * 3);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor.set([v.x, v.y, v.z], at * 3);
        col.set([_c.r, _c.g, _c.b], at * 3);
        idx[at * 4] = bi;
        w[at * 4] = 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.userData.movers = bones;
    mesh.userData.made = this.made;
    cp.add(mesh);
    cp.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    mesh.bind(skeleton, mesh.matrixWorld);
    skeleton.update();
    geo.addEventListener('dispose', () => skeleton.dispose());
    // Fixed bounds, the pose it was built in with room to travel (as kit.js fixSkinnedBounds, and for its reasons).
    geo.computeBoundingBox();
    const box = geo.boundingBox.clone().expandByScalar(0.25);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    mesh.computeBoundingBox = function computeBoundingBox() {
      this.boundingBox = (this.boundingBox || new THREE.Box3()).copy(box);
    };
    mesh.computeBoundingSphere = function computeBoundingSphere() {
      this.boundingSphere = (this.boundingSphere || new THREE.Sphere()).copy(sphere);
    };
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.raycast = () => {};
    return mesh;
  }
}
