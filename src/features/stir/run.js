/**
 * Marks on the water, run and drawn: one pool of flat cards on the surface, one draw call.
 * Fetched by ../stir.js. Whatever moves the water leaves them; they die away in a few seconds;
 * water nothing has touched stays as it was. (./plan.js has where and when.)
 */
import * as THREE from '../../vendor/three.module.js';
import { groundHeightAt, swellAt, MAP } from '../../world/terrain.js';
import { SPEC } from '../../aircraft/physics.js';
import { warmShadersAsync } from '../../render/shader-warm.js';
import { STIR, here, dark, inZone, bySpeed, byRotor } from './plan.js';

const N = STIR.pool;

const VERT = /* glsl */ `
attribute vec4 aA; // x, y, z, born (s)
attribute vec4 aB; // size (m), strength, life (s), seed
attribute vec4 aC; // lies along (x, z), stretch, -
uniform float uTime;
varying vec2 vUv;
varying vec2 vXZ;
varying float vEnv;
varying float vK;
varying float vSeed;
varying float vFar;
void main() {
  float age = uTime - aA.w;
  float life = aB.z;
  float up = smoothstep(0.0, ${STIR.rise.toFixed(2)}, age);
  float down = exp(-max(0.0, age - ${(STIR.rise * 0.5).toFixed(2)}) * 3.2 / life);
  float gone = 1.0 - smoothstep(life * 0.8, life, age);
  vEnv = age > 0.0 && age < life ? up * down * gone : 0.0;
  vK = aB.y;
  vSeed = aB.w;
  vUv = position.xy;
  vec2 along = aC.xy;
  vec2 across = vec2(-along.y, along.x);
  // it spreads a little as it dies
  float size = aB.x * (0.75 + 0.5 * clamp(age / life, 0.0, 1.0));
  vec2 xz = aA.xz + (along * position.x * aC.z + across * position.y) * size;
  vXZ = xz;
  vec4 mv = modelViewMatrix * vec4(xz.x, aA.y, xz.y, 1.0);
  vFar = 1.0 - smoothstep(700.0, 1300.0, -mv.z);
  gl_Position = vEnv > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColour;
uniform vec3 uOld;
uniform float uAmount;
varying vec2 vUv;
varying vec2 vXZ;
varying float vEnv;
varying float vK;
varying float vSeed;
varying float vFar;
float h21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
// grains: fixed to the water, each with its own share of the light and its own time to lose it
float grains(vec2 p, float env, out float mean) {
  vec2 cell = floor(p);
  float h = h21(cell + 17.0);
  float h2 = h21(cell * 1.7 + 11.0);
  vec2 q = fract(p) - 0.5 - (vec2(h21(cell + 3.0), h21(cell + 29.0)) - 0.5) * 0.8;
  float lit = step(0.66, h);
  mean = 0.34 * 0.1 * 0.7 * env;
  return lit * smoothstep(0.2, 0.03, length(q)) * (0.35 + 0.65 * h2) * pow(env, 0.55 + 1.9 * h2);
}
void main() {
  float r = length(vUv) * 2.0;
  if (r >= 1.0) discard;
  // not a disc: eaten away from its edge inwards, in shreds, as turned water is
  float patchy = vn(vXZ * 1.3 + vSeed) * 0.5 + vn(vXZ * 3.7 - vSeed) * 0.32 + vn(vXZ * 9.1 + vSeed) * 0.18;
  float body = smoothstep(0.0, 0.75, (1.0 - r) - (1.0 - patchy) * 0.62) * mix(0.35, 1.3, patchy);
  float m1;
  float m2;
  // two sizes of grain, the second set askew to the first, so no rows show
  vec2 p1 = vXZ * 11.0;
  vec2 p2 = mat2(0.7986, -0.6018, 0.6018, 0.7986) * vXZ * 23.0;
  float g = grains(p1, vEnv, m1) + 0.7 * grains(p2, vEnv, m2);
  // too far to tell one grain from the next: their sum instead (so nothing shimmers as the eye moves)
  float fw = clamp((fwidth(p2.x) + fwidth(p2.y)) * 0.7, 0.0, 1.0);
  float fine = mix(g, m1 + 0.7 * m2, fw);
  // the grains reach further out than the body of the light: its edge is grain
  float reach = pow(1.0 - r, 0.6);
  float k = vK * uAmount * vFar;
  // (many of these lie over one another in a wake: each is faint, or their sum is a lamp and not water)
  float soft = 0.085 * vEnv * body * k;
  float points = 1.9 * fine * reach * (0.35 + patchy) * k;
  float light = soft + points;
  if (light < 0.0015) discard;
  // newest and strongest: a little towards green, and lighter; as it dies, the deep blue
  float fresh = clamp(vEnv * vEnv * 1.3 * vK + points * 0.6, 0.0, 1.0);
  vec3 col = mix(uOld, uColour, fresh);
  gl_FragColor = vec4(col * light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const S = {
  sim: null,
  t: 0,
  on: false,
  amount: 0,
  mesh: null,
  A: null,
  B: null,
  C: null,
  next: 0,
  until: 0,
  made: 0,
  warmed: false,
  acc: { hull: 0, wake: 0, rotor: 0, shore: 0, fish: 0, plane: 0 },
  shore: null,
  shoreAt: 0,
  stats: { hull: 0, plane: 0, rotor: 0, shore: 0, fish: 0 },
};
export const _S = S;
const _rot = {};

function build() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  S.A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  S.B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  S.C = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  for (const a of [S.A, S.B, S.C]) a.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < N; i++) {
    S.A.array[i * 4 + 3] = -1e6;
    S.B.array[i * 4 + 2] = 1;
    S.C.array[i * 4] = 1;
    S.C.array[i * 4 + 2] = 1;
  }
  g.setAttribute('aA', S.A);
  g.setAttribute('aB', S.B);
  g.setAttribute('aC', S.C);
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    name: 'stir',
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uColour: { value: new THREE.Color(STIR.fresh[0], STIR.fresh[1], STIR.fresh[2]) }, uOld: { value: new THREE.Color(STIR.colour[0], STIR.colour[1], STIR.colour[2]).multiplyScalar(0.8) } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'stir';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  return mesh;
}

/** One mark. `k` 0..1 how strongly; along (ax, az), `stretch` times as long as it is wide. */
function mark(x, z, size, k, life, ax = 1, az = 0, stretch = 1) {
  k *= inZone(x, z);
  if (k <= 0.004) return;
  if (groundHeightAt(x, z) > -0.05) return;
  const i = S.next * 4;
  S.next = (S.next + 1) % N;
  const A = S.A.array;
  const B = S.B.array;
  const C = S.C.array;
  A[i] = x;
  A[i + 1] = swellAt(x, z) + 0.14;
  A[i + 2] = z;
  A[i + 3] = S.t;
  B[i] = size;
  B[i + 1] = k;
  B[i + 2] = life;
  B[i + 3] = Math.random() * 40;
  C[i] = ax;
  C[i + 1] = az;
  C[i + 2] = stretch;
  S.until = Math.max(S.until, S.t + life);
  S.made++;
  S.A.needsUpdate = S.B.needsUpdate = S.C.needsUpdate = true;
}

/** The water's edge round the middle, found once: where the small waves break. */
function findShore() {
  const pts = [];
  for (let k = 0; k < 96 && pts.length < 72; k++) {
    const a = (k / 96) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let was = groundHeightAt(STIR.x, STIR.z) < 0;
    for (let r = 20; r <= STIR.r1; r += 10) {
      const x = STIR.x + c * r;
      const z = STIR.z + s * r;
      const wet = groundHeightAt(x, z) < 0;
      if (wet !== was) {
        // a step back onto the water, and the way the edge runs there (across the ray, near enough)
        const back = was ? r - 12 : r + 12;
        pts.push(STIR.x + c * back, STIR.z + s * back, -s, c);
        was = wet;
      }
    }
  }
  return pts;
}

export function begin(sim) {
  S.sim = sim;
  S.t = 0;
  S.until = 0;
  S.on = !!MAP && here(MAP.id);
  S.shore = null;
  if (S.mesh) {
    for (let i = 0; i < N; i++) S.A.array[i * 4 + 3] = -1e6;
    S.A.needsUpdate = true;
    S.mesh.visible = false;
    if (S.mesh.parent !== sim.scene) sim.scene.add(S.mesh);
  }
}

export function end() {
  if (S.mesh) S.mesh.visible = false;
}

export function rebuilt() {
  S.on = !!MAP && here(MAP.id);
  S.shore = null;
}

export function update(sim, dt) {
  if (!S.on) return;
  const w = sim.weather;
  const info = w && w.timeInfo;
  const amount = info ? dark(info.sunElev, Number.isFinite(w.moonPhase) ? w.moonPhase : 1, w.cond ? w.cond.deck || 0 : 0) : 0;
  S.amount = amount;
  dt = Math.min(dt, 0.1);
  S.t += dt;
  if (amount <= 0) {
    if (S.mesh && S.mesh.visible) S.mesh.visible = false;
    return;
  }
  if (!S.mesh) {
    S.mesh = build();
    sim.scene.add(S.mesh);
    warmShadersAsync(sim.renderer, S.mesh, sim.camera, sim.scene, { show: [S.mesh] }).then(() => {
      S.warmed = true;
    });
  }
  const driving = sim.mode === 'drive';
  const v = driving ? sim.vehicle : null;
  const ac = driving ? null : sim.aircraft;
  const me = v && v.pos ? v.pos : ac && ac.pos ? ac.pos : null;
  const near = me && Math.hypot(me.x - STIR.x, me.z - STIR.z) < STIR.reach;
  const acc = S.acc;
  if (near) {
    if (v && v.isBoat) {
      // a hull: the water it parts at the bow, thrown out to each side, and what it leaves astern
      const sp = Math.abs(v.speed || 0);
      const k = bySpeed(sp);
      if (k > 0.01) {
        const h = ((v.heading || 0) * Math.PI) / 180;
        const fx = Math.sin(h) * Math.sign(v.speed || 1);
        const fz = -Math.cos(h) * Math.sign(v.speed || 1);
        const len = (v.spec && v.spec.length) || 9;
        const beam = (v.spec && v.spec.beam) || len * 0.3;
        acc.hull += sp * dt;
        let n = 0;
        while (acc.hull > 0.55 && n++ < 8) {
          acc.hull -= 0.55;
          for (const side of [-1, 1]) {
            const out = 0.3 + Math.random() * (0.6 + beam * 0.5);
            const aft = Math.random() * len * 0.35;
            mark(v.pos.x + fx * (len * 0.5 - aft) - fz * side * out, v.pos.z + fz * (len * 0.5 - aft) + fx * side * out, 2 + 2 * Math.random(), k * (0.6 + 0.3 * Math.random()), 2 + 1.2 * Math.random(), fx * 0.8 - fz * side * 0.6, fz * 0.8 + fx * side * 0.6, 1.6);
          }
          S.stats.hull++;
        }
        acc.wake += sp * dt;
        n = 0;
        while (acc.wake > 1.4 && n++ < 4) {
          acc.wake -= 1.4;
          mark(v.pos.x - fx * (len * 0.5 + Math.random()) + (Math.random() - 0.5) * beam * 0.5, v.pos.z - fz * (len * 0.5 + Math.random()) + (Math.random() - 0.5) * beam * 0.5, beam * (1.5 + 0.7 * Math.random()), k * 0.7, 3 + Math.random(), fx, fz, 1.7);
        }
      }
    } else if (ac && ac.pos) {
      const wet = groundHeightAt(ac.pos.x, ac.pos.z) < 0;
      const agl = Number.isFinite(ac.agl) ? ac.agl : ac.pos.y;
      const gs = Math.hypot(ac.vel.x, ac.vel.z);
      if (wet && (ac.onWater || ac.ditched || agl < 0.8) && gs > 0.5) {
        // floats, or a hull that was never meant to be one: the track it cuts
        const k = Math.min(1, gs / 22);
        const fx = ac.vel.x / gs;
        const fz = ac.vel.z / gs;
        acc.plane += gs * dt;
        let n = 0;
        while (acc.plane > 1.1 && n++ < 8) {
          acc.plane -= 1.1;
          for (const side of [-1, 1]) {
            const out = 1.3 + Math.random() * 1.2;
            mark(ac.pos.x - fx * Math.random() * 2 - fz * side * out, ac.pos.z - fz * Math.random() * 2 + fx * side * out, 1.6 + 1.6 * Math.random(), k * (0.7 + 0.3 * Math.random()), 2.2 + 1.5 * Math.random(), fx, fz, 1.8);
          }
          S.stats.plane++;
        }
      }
      if (wet && SPEC.rotor && agl < 28 && agl > 0.5) {
        // a rotor's wash: a ring pressed into the water under it, wider the higher it hangs
        byRotor(agl, SPEC.rotorRadius || 5, _rot);
        acc.rotor += (24 + 46 * _rot.k) * dt;
        let n = 0;
        while (acc.rotor > 1 && n++ < 8) {
          acc.rotor -= 1;
          const a = Math.random() * Math.PI * 2;
          const r = _rot.ring * (0.82 + 0.4 * Math.random());
          mark(ac.pos.x + Math.cos(a) * r, ac.pos.z + Math.sin(a) * r, 3.5 + 3 * Math.random(), _rot.k * (1 + 0.6 * Math.random()), 2 + 1.4 * Math.random(), -Math.sin(a), Math.cos(a), 1.8);
          S.stats.rotor++;
        }
      }
    }
    // anything alive that swims through
    const life = sim.seaLife && sim.seaLife._S && sim.seaLife._S.draw && sim.seaLife._S.draw.kinds.dolphin;
    if (life && life.n > 0) {
      acc.fish += dt;
      if (acc.fish > 0.12) {
        acc.fish = 0;
        const arr = life.A.array;
        for (let i = 0; i < life.n; i++) {
          const x = arr[i * 4] + life.mesh.position.x;
          const z = arr[i * 4 + 2] + life.mesh.position.z;
          if (inZone(x, z) > 0) {
            mark(x, z, 1.6 + Math.random(), 0.6, 2 + Math.random());
            S.stats.fish++;
          }
        }
      }
    }
    // the small waves at the edge, one here, one there: barely
    if (!S.shore) S.shore = findShore();
    const P = S.shore;
    if (P.length) {
      acc.shore += dt;
      while (acc.shore > 0.16) {
        acc.shore -= 0.16;
        const i = ((Math.random() * (P.length / 4)) | 0) * 4;
        mark(P[i] + (Math.random() - 0.5) * 6, P[i + 1] + (Math.random() - 0.5) * 6, 2.2 + 2 * Math.random(), 0.2 + 0.2 * Math.random(), 3 + Math.random(), P[i + 2], P[i + 3], 2.6);
        S.stats.shore++;
      }
    }
  }
  const live = S.t < S.until + 0.1;
  S.mesh.visible = live;
  if (live) {
    S.mesh.material.uniforms.uTime.value = S.t;
    S.mesh.material.uniforms.uAmount.value = amount;
  }
}

/** How many marks are alight now, and the brightest (for the tests). */
export function stirState() {
  let live = 0;
  if (S.A) for (let i = 0; i < N; i++) if (S.t - S.A.array[i * 4 + 3] < S.B.array[i * 4 + 2]) live++;
  return { on: S.on, amount: S.amount, live, made: S.made, visible: !!(S.mesh && S.mesh.visible), warmed: S.warmed, shore: S.shore ? S.shore.length / 4 : 0, stats: S.stats };
}
