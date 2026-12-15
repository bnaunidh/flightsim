/**
 * Rain — and snow.
 *
 * A block of streaks that follows the camera. The streaks fall with gravity,
 * lean with the wind and are stretched along their velocity, which makes them
 * read correctly whether you are parked on the apron or cruising at 100 knots.
 *
 * SNOW (Nunatak Reach, `precip: 'snow'` on the map): the same block, but the
 * drops are round white flakes that fall at two metres a second, drift with
 * the wind and barely stretch, and they fall out of ANY cloud — a cloudy
 * sky there is a snowy one, a rainy or stormy one a blizzard — so the map's
 * default weather snows without having to be 'rainy', which would also have
 * wet the runway and played rain on the speakers. Snow is quiet.
 */

import * as THREE from '../vendor/three.module.js';
import { rainStreakTexture, snowflakeTexture } from '../render/textures.js';
import { makeRandom, clamp } from '../core/noise.js';
import { DECK_TOP_M } from './wx.js';
import { MAP } from './terrain.js';
import { SNOW_SEASON } from '../render/surfaces.js';

/** How hard it is snowing on a snow map: cloud past half is light snow, rain is heavy. */
export function snowIntensity(weather, map = MAP) {
  if (!weather || !weather.cond) return 0;
  const c = weather.cond;
  // Random weather's own snow (world/wx.js): it only rolls snow where it is cold.
  let rolled = Math.min(1, c.snow || 0);
  // The season's own gentle fall (features/festive/snow.js), under a sky that is not raining.
  if (SNOW_SEASON.fall > rolled && !((c.rain || 0) > 0.05)) rolled = SNOW_SEASON.fall;
  if (!map || map.precip !== 'snow') return rolled;
  return Math.min(1, Math.max(rolled, c.rain || 0, ((c.cloud || 0) - 0.45) * 1.4));
}

const vert = /* glsl */ `
  attribute vec3 iPos;
  attribute float iLen;
  varying vec2 vUv;
  uniform vec3 uVel;      // world-space streak direction * speed
  uniform float uWidth;
  void main() {
    vUv = uv;
    // modelViewMatrix: on the World Map the floating origin (render/render-origin.js) moves the
    // scene and the camera together for the draw; with viewMatrix alone the drops were left
    // kilometres away from the camera there, and it never visibly rained.
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    // Direction of travel in view space defines the streak's long axis.
    vec3 dirView = normalize((viewMatrix * vec4(uVel, 0.0)).xyz);
    vec2 along = normalize(dirView.xy + vec2(0.0001, 0.0001));
    vec2 side = vec2(-along.y, along.x);
    mv.xy += along * position.y * iLen + side * position.x * uWidth;
    gl_Position = projectionMatrix * mv;
  }
`;

const frag = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uLighten;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    gl_FragColor = vec4(t.rgb, t.a * uOpacity);
    if (gl_FragColor.a < 0.01) discard;
    // (Lighten-only, the season's flakes: see update.)
    gl_FragColor.rgb *= mix(1.0, gl_FragColor.a, uLighten);
  }
`;

const BOX = 90;

export class Rain {
  constructor(scene, quality = 'high') {
    this.count = quality === 'low' ? 900 : quality === 'medium' ? 1800 : quality === 'ultra' ? 5600 : 3200;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    geo.instanceCount = this.count;

    this.positions = new Float32Array(this.count * 3);
    this.lengths = new Float32Array(this.count);
    const rnd = makeRandom(909);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = (rnd() - 0.5) * BOX * 2;
      this.positions[i * 3 + 1] = rnd() * BOX;
      this.positions[i * 3 + 2] = (rnd() - 0.5) * BOX * 2;
      this.lengths[i] = 0.9 + rnd() * 1.6;
    }
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.positions, 3));
    geo.setAttribute('iLen', new THREE.InstancedBufferAttribute(this.lengths, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: rainStreakTexture() },
        uVel: { value: new THREE.Vector3(0, -18, 0) },
        uOpacity: { value: 0 },
        uWidth: { value: 0.055 },
        uLighten: { value: 0 },
      },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.geo = geo;
    this._vel = new THREE.Vector3();
    /** 'rain' or 'snow' — which texture the material holds right now. */
    this.kind = 'rain';
    this._lighten = false;
    this._box = BOX;
  }

  /** Swap the drops for flakes (or back). Once per change, not per frame. */
  setKind(kind) {
    if (kind === this.kind) return;
    this.kind = kind;
    this.material.uniforms.uMap.value = kind === 'snow' ? snowflakeTexture() : rainStreakTexture();
  }

  update(dt, weather, camPos, aircraftVel) {
    const snow = snowIntensity(weather);
    // It rains under the cloud layer, not over its tops (10,000 ft, cloud-deck.js).
    const below = clamp((DECK_TOP_M + 50 - camPos.y) / 300, 0, 1);
    const intensity = (snow > 0 ? snow : weather.cond.rain) * below;
    this.mesh.visible = intensity > 0.02;
    if (!this.mesh.visible) return;
    this.setKind(snow > 0 ? 'snow' : 'rain');

    // Rain velocity relative to the viewer: gravity + wind - own motion.
    // Snow: a slow fall, and the wind carries it rather than leaning it.
    const wind = weather.windVector();
    if (snow > 0) this._vel.set(wind.x * 0.7, -2.2 - snow * 1.3, wind.z * 0.7);
    else this._vel.set(wind.x, -16 - intensity * 9, wind.z);
    if (aircraftVel) this._vel.sub(aircraftVel);
    const speed = Math.max(4, this._vel.length());

    this.material.uniforms.uVel.value.copy(this._vel).normalize();
    // (The season's fall, when it is all there is: half the flakes, thinning out with height and speed.)
    const seasonal = snow > 0 && SNOW_SEASON.fall >= snow;
    /*
     * ...and they only ever LIGHTEN what is behind them (a max blend): the picture is exposed for the sunlit ground,
     * and over lying snow in the sun a flake of plain white is DARKER than the snow — a sky full of black specks.
     * So a flake shows against the dark things (tarmac, a hull, trees, the night) and is lost against the white.
     */
    if (seasonal !== this._lighten) {
      this._lighten = seasonal;
      this.material.blending = seasonal ? THREE.CustomBlending : THREE.NormalBlending;
      this.material.blendEquation = seasonal ? THREE.MaxEquation : THREE.AddEquation;
      this.material.uniforms.uLighten.value = seasonal ? 1 : 0;
    }
    this.geo.instanceCount = seasonal ? Math.max(1, Math.round(this.count * SNOW_SEASON.share)) : this.count;
    this.material.uniforms.uOpacity.value = (snow > 0 ? 0.45 + snow * 0.4 : 0.25 + intensity * 0.55) * below * (seasonal ? SNOW_SEASON.fade : 1);
    // Faster relative motion → longer streaks. A flake is a dot, and only
    // a fast aeroplane draws it out.
    this.material.uniforms.uWidth.value = snow > 0 ? 0.11 : 0.05;

    // The season's fall is a small block close round the camera (SNOW_SEASON.box): few flakes, but near enough to be seen.
    const B = seasonal ? SNOW_SEASON.box : BOX;
    const fold = B !== this._box;
    this._box = B;
    const stretch = snow > 0 ? Math.min(2.2, 0.16 + speed * 0.02) : Math.min(9, 0.7 + speed * 0.055);
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      this.positions[o] += this._vel.x * dt;
      this.positions[o + 1] += this._vel.y * dt;
      this.positions[o + 2] += this._vel.z * dt;
      // Wrap inside a box centred on the camera.
      let dx = this.positions[o] - camPos.x;
      let dy = this.positions[o + 1] - camPos.y;
      let dz = this.positions[o + 2] - camPos.z;
      if (dx > B) this.positions[o] -= B * 2;
      else if (dx < -B) this.positions[o] += B * 2;
      if (dy > B * 0.6) this.positions[o + 1] -= B * 1.2;
      else if (dy < -B * 0.6) this.positions[o + 1] += B * 1.2;
      if (dz > B) this.positions[o + 2] -= B * 2;
      else if (dz < -B) this.positions[o + 2] += B * 2;
      // (The box has just shrunk round the camera, or the camera has jumped: fold the far ones in.)
      if (fold) {
        dx = this.positions[o] - camPos.x;
        dy = this.positions[o + 1] - camPos.y;
        dz = this.positions[o + 2] - camPos.z;
        if (dx > B || dx < -B) this.positions[o] = camPos.x + ((((dx + B) % (B * 2)) + B * 2) % (B * 2)) - B;
        if (dy > B * 0.6 || dy < -B * 0.6) this.positions[o + 1] = camPos.y + ((((dy + B * 0.6) % (B * 1.2)) + B * 1.2) % (B * 1.2)) - B * 0.6;
        if (dz > B || dz < -B) this.positions[o + 2] = camPos.z + ((((dz + B) % (B * 2)) + B * 2) % (B * 2)) - B;
      }
      this.lengths[i] = (0.9 + (i % 7) * 0.12) * stretch;
    }
    this.geo.attributes.iPos.needsUpdate = true;
    this.geo.attributes.iLen.needsUpdate = true;
  }
}
