/**
 * The dust, spray and grass the aircraft's air throws off the ground: what is
 * drawn (./model.js says how much and of what; ../ground-wash.js and ./run.js
 * decide where).
 *
 * Two draw calls and nothing allocated per frame:
 *
 *   PUFFS   one instanced quad per puff, turned to the camera in the vertex
 *           shader (crashes/fx.js and ditching/water-fx.js draw Points;
 *           a dust cloud right under the camera is bigger than a point may
 *           be, and a point vanishes whole when its centre leaves the
 *           screen — a pop at the edge). A fixed pool by graphics tier
 *           (model.js TIER), the live ones packed at the front, only they
 *           uploaded. A full pool makes no new puff; nothing alive is ever
 *           cut short, so nothing pops.
 *   GROUND  one disc under a rotor, laid on the ground's own shape: the
 *           grass pressed flat and catching the light, sand and snow
 *           streaming outwards, the ripple ring on water.
 *
 * FLASH-SAFE (WCAG 2.3.1, Reduce flashing on by default): no puff switches
 * on or off — each fades in over its first fifth and out over the rest —
 * the whole effect eases in and out over most of a second, the ground's
 * ripple rings pass any one spot about once a second (never near three
 * times), at a contrast of a few per cent, and nothing here is brighter than
 * the ground it is lifted from (snow over snow, spray at most a pale grey).
 * Measured by tests/features/ground-wash.browser.js with tests/flicker-probe.js.
 */
import * as THREE from '../../vendor/three.module.js';
import { heightAt } from '../../world/terrain.js';

const QUAD_POS = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
const QUAD_UV = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
const QUAD_IDX = [0, 1, 2, 0, 2, 3];
/** Atlas frames: a lumpy billow (dust), a smooth one (spray, powder), a streak (blown sand, mist), a scatter of bits (grass, grit, droplets). */
export const FRAME = Object.freeze({ BILLOW: 0, SMOOTH: 1, STREAK: 2, BITS: 3 });
/** The disc's rings and spokes, and how far round the hub it reaches as a multiple of its radius. */
const DISC_RINGS = 6;
const DISC_SEGS = 28;
/** Ripple rings on the ground: metres apart, metres a second outwards. 3.0 / 2.6 = 1.15 passes a second. */
export const RIPPLE = Object.freeze({ spacing: 2.6, speed: 3.0 });
/** The brightest the ground pattern gets (its opacity), land and water. */
export const DISC_MAX = Object.freeze({ land: 0.4, water: 0.2 });
/** How much of that the travelling rings swing (the rest is still): land, water. */
export const DISC_SWING = Object.freeze({ land: 0.15, water: 0.5 });

/** sRGB 0..1 to the linear the shaders work in. */
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

function atlas() {
  const S = 128;
  const T = S / 2;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 9173;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.clearRect(0, 0, S, S);
  const blob = (x, y, r, a) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${a})`);
    grd.addColorStop(0.5, `rgba(255,255,255,${a * 0.55})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const tile = (i, draw) => {
    const ox = (i % 2) * T;
    const oy = Math.floor(i / 2) * T;
    g.save();
    g.beginPath();
    g.rect(ox + 1, oy + 1, T - 2, T - 2);
    g.clip();
    draw(ox + T / 2, oy + T / 2);
    // Lit from above: the lower part of a cloud is in its own shade (the colour channel; alpha is the shape).
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, oy, 0, oy + T);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(1, 'rgba(150,150,150,0.55)');
    g.fillStyle = sh;
    g.fillRect(ox, oy, T, T);
    g.restore();
  };
  // A billow: a soft body with lumps in it, so a pile of them reads as a cloud and not as a stack of discs.
  tile(0, (cx, cy) => {
    blob(cx, cy, T * 0.47, 0.8);
    for (let k = 0; k < 16; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * T * 0.22;
      blob(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, T * (0.12 + rnd() * 0.12), 0.35 + rnd() * 0.3);
    }
  });
  // A smooth one: spray and powder, which are pale over dark or the sky, so no lumps to sparkle as they stream past.
  tile(1, (cx, cy) => {
    blob(cx, cy, T * 0.47, 0.75);
    for (let k = 0; k < 5; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * T * 0.12;
      blob(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, T * (0.26 + rnd() * 0.08), 0.18);
    }
  });
  // A streak: blown sand along the ground, a sheet of mist.
  tile(2, (cx, cy) => {
    for (let k = 0; k < 10; k++) {
      const x = cx + (rnd() - 0.5) * T * 0.45;
      const y = cy + (rnd() - 0.5) * T * 0.25;
      g.save();
      g.translate(x, y);
      g.scale(2.4, 0.7);
      blob(0, 0, T * (0.1 + rnd() * 0.06), 0.3);
      g.restore();
    }
  });
  // Bits: grass, grit, droplets — small, thrown low and falling back.
  tile(3, (cx, cy) => {
    for (let k = 0; k < 9; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * T * 0.34;
      blob(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.6 + rnd() * 2, 0.95);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const PUFF_VS = /* glsl */ `
  attribute vec4 iP;
  attribute vec4 iC;
  attribute vec3 iR;
  uniform vec3 uLight;
  varying vec2 vUv;
  varying vec4 vC;
  varying float vH;
  varying float vSoft;
  #include <fog_pars_vertex>
  void main() {
    // Turned to the camera in world space (the camera's own right and up), so each corner's height over the
    // ground is known: the fragment shader fades the puff out where it meets the ground, instead of the
    // ground cutting a hard straight line through it (no depth texture needed).
    vec3 c = (modelMatrix * vec4(iP.xyz, 1.0)).xyz;
    vec3 toCam = cameraPosition - c;
    float d = length(toCam);
    c += (toCam / max(d, 0.001)) * min(iP.w * 0.3, max(0.0, d - 1.5) * 0.5);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float cr = cos(iR.x);
    float sr = sin(iR.x);
    vec2 q = vec2(cr * position.x - sr * position.y, sr * position.x + cr * position.y) * iP.w;
    vec3 w = c + right * q.x + up * q.y;
    vH = w.y - (modelMatrix[3].y + iR.z);
    vSoft = max(0.3, iP.w * 0.22);
    vUv = (uv * 0.96 + 0.02 + vec2(mod(iR.y, 2.0), floor(iR.y * 0.5))) * 0.5;
    // A puff the camera is inside thins away rather than filling the lens.
    float near = smoothstep(0.6 + iP.w * 0.25, 2.5 + iP.w * 0.9, d);
    vC = vec4(iC.rgb * uLight, iC.a * near);
    vec4 mvPosition = viewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const PUFF_FS = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vC;
  varying float vH;
  varying float vSoft;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(uMap, vUv);
    float a = t.a * vC.a * smoothstep(0.0, vSoft, vH);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vC.rgb * (0.62 + 0.38 * t.r), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const DISC_VS = /* glsl */ `
  varying vec2 vXZ;
  #include <fog_pars_vertex>
  void main() {
    // Metres from the middle of the ring (the grid is laid relative to it).
    vXZ = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const DISC_FS = /* glsl */ `
  uniform float uTime;
  uniform float uR;
  uniform float uLevel;
  uniform float uWater;
  uniform float uMax;
  uniform vec3 uColor;
  uniform float uSpacing;
  uniform float uSpeed;
  varying vec2 vXZ;
  #include <fog_pars_fragment>
  void main() {
    // Polar from the fragment itself (an interpolated angle would wrap round backwards across one wedge).
    float r = length(vXZ) / uR;
    float th = atan(vXZ.y, vXZ.x);
    // A ring: the wall jet starts a little inside the tips and spends itself by the edge.
    float env = smoothstep(0.04, 0.32, r) * (1.0 - smoothstep(0.62, 1.0, r));
    // Spokes: the air streaming out flattens the grass (and roughens the water) in rays, wandering slowly.
    float sa = 0.5 + 0.5 * sin(th * 9.0 + sin(th * 3.0 + uTime * 0.05) * 2.5 + r * 4.0);
    float sb = 0.5 + 0.5 * sin(th * 14.0 - sin(th * 5.0 + 1.3) * 1.7 - r * 5.0);
    float spoke = mix(0.6, 1.0, sa * sb);
    // Rings travelling outwards, about one a second past any spot (RIPPLE). Where the ground is seen so edge-on
    // that rings would be finer than a few pixels they are flattened to their mean: rings thinner than a pixel
    // alias, and an aliased ring strobes however slowly it moves (measured: 3% of the screen over the sea).
    float cyc = r * uR / uSpacing;
    float aa = 1.0 - smoothstep(0.12, 0.35, fwidth(cyc));
    float w = 0.5 + 0.5 * sin(6.2831853 * (cyc - uTime * uSpeed / uSpacing)) * aa;
    // Land: mostly the still pattern of pressed grass, the rings only a light shimmer on it (DISC_SWING.land).
    float land = env * spoke * (0.85 + 0.15 * w);
    // Water: the rings are the thing (DISC_SWING.water of it), on a steady sheen.
    float sea = env * (0.5 + 0.5 * w * w) * mix(0.75, 1.0, spoke);
    float a = uLevel * uMax * mix(land, sea, uWater);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export class GroundFx {
  /**
   * `scene` to draw in, `tier` = model.js TIER entry.
   */
  constructor(scene, tier) {
    this.scene = scene;
    this.tier = tier;
    const N = (this.cap = tier.cap);
    this.n = 0;
    // Simulation state, one slot per puff.
    this.p = new Float64Array(N * 3); // world metres (float64: the World Map is 200 km across)
    this.v = new Float32Array(N * 3);
    this.age = new Float32Array(N);
    this.life = new Float32Array(N);
    this.s0 = new Float32Array(N);
    this.s1 = new Float32Array(N);
    this.a0 = new Float32Array(N);
    this.col = new Float32Array(N * 3);
    this.rot = new Float32Array(N);
    this.spin = new Float32Array(N);
    this.frame = new Uint8Array(N);
    this.drag = new Float32Array(N);
    this.lift = new Float32Array(N); // + rises (warm dust), - falls (bits, droplets)
    this.gy = new Float32Array(N); // the ground under it when it was made
    this.spawned = 0;

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(QUAD_POS, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(QUAD_UV, 2));
    geo.setIndex(QUAD_IDX);
    this.iP = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iC = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iR = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iP', this.iP);
    geo.setAttribute('iC', this.iC);
    geo.setAttribute('iR', this.iR);
    geo.instanceCount = 0;
    this.light = new THREE.Vector3(1, 1, 1);
    this.map = atlas();
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uLight: { value: new THREE.Vector3(1, 1, 1) } }]),
      vertexShader: PUFF_VS,
      fragmentShader: PUFF_FS,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.mat.uniforms.uMap.value = this.map;
    this.mat.uniforms.uLight.value = this.light;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'ground-wash';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;

    // The ground pattern under a rotor: a polar grid laid on the terrain.
    const nv = DISC_RINGS * DISC_SEGS + 1;
    const pos = new Float32Array(nv * 3);
    const idx = [];
    for (let i = 0; i < DISC_RINGS; i++) {
      for (let j = 0; j < DISC_SEGS; j++) {
        const k = 1 + i * DISC_SEGS + j;
        const j1 = (j + 1) % DISC_SEGS;
        const a = 1 + i * DISC_SEGS + j;
        const b = 1 + i * DISC_SEGS + j1;
        if (i === 0) idx.push(0, b, a);
        else idx.push(a - DISC_SEGS, b - DISC_SEGS, b, a - DISC_SEGS, b, a);
      }
    }
    const dg = new THREE.BufferGeometry();
    this.discPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('position', this.discPos);
    dg.setIndex(idx);
    this.discMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 }, uR: { value: 10 }, uLevel: { value: 0 }, uWater: { value: 0 }, uMax: { value: DISC_MAX.land },
          uColor: { value: new THREE.Color(1, 1, 1) }, uSpacing: { value: RIPPLE.spacing }, uSpeed: { value: RIPPLE.speed },
        },
      ]),
      vertexShader: DISC_VS,
      fragmentShader: DISC_FS,
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.disc = new THREE.Mesh(dg, this.discMat);
    this.disc.name = 'ground-wash-disc';
    this.disc.frustumCulled = false;
    this.disc.renderOrder = 3;
    this.disc.visible = false;
    this.discAt = { x: NaN, z: NaN, r: 0, water: -1, t: 0 };
    this.discLevel = 0;

    this.group = new THREE.Group();
    this.group.name = 'ground-wash-fx';
    this.group.add(this.disc, this.mesh);
    scene.add(this.group);
  }

  /** How many puffs are alive. */
  get alive() {
    return this.n;
  }

  /**
   * One puff. `col` sRGB [3]; `frame` an atlas FRAME; `lift` m/s² upward
   * (negative falls); `drag` 1/s toward the wind. False when the pool is full.
   */
  spawn(x, y, z, vx, vy, vz, size0, size1, life, alpha, col, frame, lift, drag, groundY) {
    if (this.n >= this.cap) return false;
    const i = this.n++;
    const j = i * 3;
    this.p[j] = x;
    this.p[j + 1] = y;
    this.p[j + 2] = z;
    this.v[j] = vx;
    this.v[j + 1] = vy;
    this.v[j + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    const k = this.tier.size || 1;
    this.s0[i] = size0 * k;
    this.s1[i] = size1 * k;
    this.a0[i] = alpha;
    this.col[j] = lin(col[0]);
    this.col[j + 1] = lin(col[1]);
    this.col[j + 2] = lin(col[2]);
    this.rot[i] = frame === FRAME.STREAK ? 0 : (Math.random() - 0.5) * 0.8;
    this.spin[i] = frame === FRAME.BITS ? (Math.random() - 0.5) * 2 : (Math.random() - 0.5) * 0.25;
    this.frame[i] = frame;
    this.lift[i] = lift;
    this.drag[i] = drag;
    this.gy[i] = groundY;
    this.spawned++;
    return true;
  }

  /** Move slot b into slot a (the dead one), keeping the live puffs packed at the front. */
  _move(a, b) {
    const ja = a * 3;
    const jb = b * 3;
    for (let k = 0; k < 3; k++) {
      this.p[ja + k] = this.p[jb + k];
      this.v[ja + k] = this.v[jb + k];
      this.col[ja + k] = this.col[jb + k];
    }
    this.age[a] = this.age[b];
    this.life[a] = this.life[b];
    this.s0[a] = this.s0[b];
    this.s1[a] = this.s1[b];
    this.a0[a] = this.a0[b];
    this.rot[a] = this.rot[b];
    this.spin[a] = this.spin[b];
    this.frame[a] = this.frame[b];
    this.lift[a] = this.lift[b];
    this.drag[a] = this.drag[b];
    this.gy[a] = this.gy[b];
  }

  /**
   * Step every puff and write what is drawn. `wind` {x, z} m/s; `push` an
   * outwash field round a rotor { x, z, r, v, on } (the puffs under it keep
   * being blown outwards while it hovers), or null.
   */
  update(dt, wind, push) {
    const wx = wind ? wind.x : 0;
    const wz = wind ? wind.z : 0;
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        n--;
        if (i < n) this._move(i, n);
        i--;
        continue;
      }
      const j = i * 3;
      const k = 1 - Math.exp(-this.drag[i] * dt);
      let ax = 0;
      let az = 0;
      if (push && push.on) {
        const dx = this.p[j] - push.x;
        const dz = this.p[j + 2] - push.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < push.r * push.r && d2 > 0.01) {
          const d = Math.sqrt(d2);
          // The wall jet: outwards along the ground, strongest just outside the tips.
          const f = push.v * (1 - d / push.r);
          ax = (dx / d) * f;
          az = (dz / d) * f;
        }
      }
      this.v[j] += (wx - this.v[j]) * k + ax * dt;
      this.v[j + 2] += (wz - this.v[j + 2]) * k + az * dt;
      this.v[j + 1] += this.lift[i] * dt - this.v[j + 1] * k * 0.5;
      this.p[j] += this.v[j] * dt;
      this.p[j + 1] += this.v[j + 1] * dt;
      this.p[j + 2] += this.v[j + 2] * dt;
      // A puff's middle stays a little off the ground as it grows; its lower edge fades out where it meets it (PUFF_FS).
      const t = this.age[i] / this.life[i];
      const floor = this.gy[i] + (this.frame[i] === FRAME.BITS ? 0.05 : 0.22 * (this.s0[i] + (this.s1[i] - this.s0[i]) * (1 - (1 - t) * (1 - t))));
      if (this.p[j + 1] < floor) {
        this.p[j + 1] = floor;
        if (this.v[j + 1] < 0) this.v[j + 1] = this.frame[i] === FRAME.BITS ? 0 : -this.v[j + 1] * 0.2;
        if (this.frame[i] === FRAME.BITS) {
          // Bits that land lie still and fade.
          this.v[j] *= 0.5;
          this.v[j + 2] *= 0.5;
        }
      }
      this.rot[i] += this.spin[i] * dt;
    }
    this.n = n;
    this.draw();
  }

  /** Write the live puffs into the instance buffers, relative to an anchor near them (float32 on the GPU). */
  draw() {
    const n = this.n;
    const geo = this.mesh.geometry;
    if (!n) {
      this.mesh.visible = false;
      geo.instanceCount = 0;
      return;
    }
    // The anchor: the first puff, rounded, so the GPU's float32 only ever sees metres near it.
    const axp = Math.round(this.p[0] / 64) * 64;
    const ayp = Math.round(this.p[1] / 64) * 64;
    const azp = Math.round(this.p[2] / 64) * 64;
    this.mesh.position.set(axp, ayp, azp);
    this.mesh.updateMatrix();
    const P = this.iP.array;
    const C = this.iC.array;
    const R = this.iR.array;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const t = this.age[i] / this.life[i];
      // Grows fast then slowly (a cloud spreading), fades in over its first fifth, out over the rest.
      const g = 1 - (1 - t) * (1 - t);
      const fin = t < 0.2 ? t / 0.2 : 1;
      const fout = 1 - smooth01((t - 0.2) / 0.8);
      const o4 = i * 4;
      P[o4] = this.p[j] - axp;
      P[o4 + 1] = this.p[j + 1] - ayp;
      P[o4 + 2] = this.p[j + 2] - azp;
      P[o4 + 3] = this.s0[i] + (this.s1[i] - this.s0[i]) * g;
      C[o4] = this.col[j];
      C[o4 + 1] = this.col[j + 1];
      C[o4 + 2] = this.col[j + 2];
      C[o4 + 3] = this.a0[i] * fin * fout;
      R[i * 3] = this.rot[i];
      R[i * 3 + 1] = this.frame[i];
      R[i * 3 + 2] = this.gy[i] - ayp;
    }
    upload(this.iP, n);
    upload(this.iC, n);
    upload(this.iR, n);
    geo.instanceCount = n;
    this.mesh.visible = true;
  }

  /** Daylight 0..1 (weather.timeInfo.daylight): a dust cloud is lit, it does not glow. */
  setLight(day) {
    const k = 0.1 + 0.9 * Math.max(0, Math.min(1, day));
    this.light.set(k, k, k * (0.92 + 0.08 * k));
  }

  /**
   * The ground pattern under a rotor at (x, z), `r` metres across the ring,
   * `level` 0..1, `water` true over the sea, `col` sRGB [3], `time` seconds.
   * Laid on the terrain again whenever it has moved half a metre (or the
   * surface changed), so it follows a slope instead of floating over it.
   */
  setDisc(x, y, z, r, level, water, col, time) {
    const u = this.discMat.uniforms;
    this.discLevel = level;
    if (!(level > 0.004)) {
      this.disc.visible = false;
      return;
    }
    const D = this.discAt;
    const w = water ? 1 : 0;
    if (!(Math.abs(D.x - x) < 0.5 && Math.abs(D.z - z) < 0.5 && Math.abs(D.r - r) < 0.4 && D.water === w)) {
      D.x = x;
      D.z = z;
      D.r = r;
      D.water = w;
      const P = this.discPos.array;
      const lift = water ? 0.06 : 0.14;
      const cy = water ? 0 : heightAt(x, z);
      P[0] = 0;
      P[1] = lift;
      P[2] = 0;
      for (let i = 0; i < DISC_RINGS; i++) {
        const rr = ((i + 1) / DISC_RINGS) * r;
        for (let j = 0; j < DISC_SEGS; j++) {
          const th = (j / DISC_SEGS) * Math.PI * 2;
          const k = (1 + i * DISC_SEGS + j) * 3;
          const px = Math.cos(th) * rr;
          const pz = Math.sin(th) * rr;
          P[k] = px;
          P[k + 1] = (water ? 0 : heightAt(x + px, z + pz) - cy) + lift;
          P[k + 2] = pz;
        }
      }
      this.discPos.needsUpdate = true;
      this.disc.position.set(x, cy, z);
      this.disc.updateMatrix();
    }
    u.uTime.value = time;
    u.uR.value = r;
    u.uLevel.value = level;
    u.uWater.value = w;
    u.uMax.value = water ? DISC_MAX.water : DISC_MAX.land;
    const L = this.light.x;
    u.uColor.value.setRGB(lin(col[0]) * L, lin(col[1]) * L, lin(col[2]) * L);
    this.disc.visible = true;
  }

  /** Everything off; the pool stays for next time. */
  clear() {
    this.n = 0;
    this.mesh.visible = false;
    this.mesh.geometry.instanceCount = 0;
    this.disc.visible = false;
    this.discLevel = 0;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.map.dispose();
    this.disc.geometry.dispose();
    this.discMat.dispose();
  }
}

/** Upload only the first n instances of an attribute. */
function upload(a, n) {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}

function smooth01(x) {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}
