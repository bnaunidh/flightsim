/**
 * Sky dome, sun, stars and scene lighting.
 *
 * The dome is a single inward-facing sphere with a custom shader: a physically
 * plausible-looking gradient, a sun disc with glow, a horizon haze band and a
 * procedural star field that fades in at night. Cheap (one draw call) and it
 * reacts instantly to weather changes.
 */

import * as THREE from '../vendor/three.module.js';
import { dim, CAPS, FLASH } from '../render/flash-safety.js';
import { HEIGHT_FOG, heightFogDepth, AERIAL_FOG, AERIAL_K } from '../render/height-fog.js';
import { fogThinning } from './atmos.js';
import { cloudWhiteout } from '../render/surfaces.js';

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec3 vDir;

  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uStars;
  uniform float uOvercast;
  uniform float uFlash;
  // Light scattering toward a low sun (all tiers, see update()): the horizon
  // turns from the warm side to a cooler dusk on the far side, and a wide
  // forward-scatter lobe in the same colour the fog takes when you look
  // that way, so distant land and sky meet without a seam.
  uniform vec3 uHorizonAway;
  uniform vec3 uHaze;
  uniform float uHazeK;
  // The dome's own tight halo round the sun; turned down where bloom adds one.
  uniform float uGlow;
  // The moon: how visible (night, cloud), how full (0 new .. 1 full), and
  // which side is lit (+1 waxing, -1 waning).
  uniform float uMoon;
  uniform float uMoonPhase;
  uniform float uMoonWax;
  // The moon's real face (features/night-sky.js): one grey texel and 0 until its picture has come.
  uniform sampler2D uMoonMap;
  uniform float uMoonFace;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -1.0, 1.0);

    // The horizon's colour by azimuth. uHorizonAway equals uHorizon unless
    // the sun is low, so at midday and at night this is the old gradient.
    vec3 sunH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(1e-5, 0.0, 0.0));
    vec3 dirH = normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-5, 0.0, 0.0));
    float toward = pow(max(0.0, 0.5 + 0.5 * dot(dirH, sunH)), 1.5);
    vec3 horizon = mix(uHorizonAway, uHorizon, toward);

    // Base gradient: strong compression near the horizon like real haze.
    float t = pow(clamp(h, 0.0, 1.0), 0.42);
    vec3 col = mix(horizon, uTop, t);

    // Below the horizon fade to a slightly darker haze (seen over the ocean).
    if (h < 0.0) {
      col = mix(horizon, horizon * 0.72, clamp(-h * 2.2, 0.0, 1.0));
    }

    // Horizon haze: a bright band just above the skyline, like real aerial
    // perspective. This is most of what makes a sky read as "outdoors".
    float haze = exp(-abs(h) * 9.0);
    col = mix(col, horizon * 1.12, haze * 0.55);

    // Sun disc, bloom and a wide forward-scatter glow.
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    float glow = pow(sd, 4.0) * 0.22 + (pow(sd, 32.0) * 0.5 + pow(sd, 400.0) * 1.6) * uGlow;
    float disc = smoothstep(0.9986, 0.9995, sd);
    col += uSunColor * glow * (1.0 - uOvercast * 0.8);
    col += uSunColor * disc * 6.0 * (1.0 - uOvercast);

    // Mie scattering toward a low sun: wide, hugging the horizon. Zero when
    // the sun is high or down (uHaze is black then).
    col += uHaze * pow(sd, uHazeK) * exp(-abs(h) * 3.0);

    /*
     * The moon, opposite the sun at night — so that when the sun is under the
     * horizon the moon is up above it.
     *
     * This direction used to be -uSunDir * vec3(1.0, -1.0, 1.0). Negating
     * the sun direction already mirrors its elevation, which is the whole
     * point of putting the moon opposite; flipping y a second time put the y
     * component straight back where it started, so the moon sat at exactly
     * the sun's own height. At night that is below the horizon, and the moon
     * was drawn down in the dark water where nobody ever saw it.
     */
    /*
     * And its phase. Today's real phase (Weather.moonPhase): the lit part is
     * bounded by the terminator, an ellipse across the disc, so a crescent
     * is a crescent; the dark part keeps a trace of earthshine; and the glow
     * round it grows with how full it is. A full moon also washes the
     * fainter stars out (uStars, update()).
     */
    float moonHide = 0.0;
    if (uMoon > 0.001) {
      vec3 mDir = normalize(-uSunDir);
      float md = max(dot(dir, mDir), 0.0);
      vec3 mRight = normalize(cross(mDir, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0));
      vec3 mUp = cross(mRight, mDir);
      vec2 q = vec2(dot(dir, mRight), dot(dir, mUp)) / 0.036;
      // Its face, north up: looked up out here, where every pixel of the night sky takes this path, so the lookup has its mip level.
      // (Exposed with a shoulder: the seas about 0.3, the highlands 0.5, the brightest rays short of white.)
      vec3 face = mix(vec3(0.9), 1.0 - exp(-1.6 * texture2D(uMoonMap, q * 0.49 + 0.5).rgb), uMoonFace);
      // Its glow is the lit part's light in the air: none at new moon. It lies over the unlit part too (that is sky).
      col += vec3(0.5, 0.55, 0.7) * pow(md, 300.0) * 0.5 * uMoon * uMoonPhase;
      // (The edge's width in pixels is worked out here, outside the branch: a derivative taken inside one is anything at its border.)
      float r = length(q);
      float aa = clamp(fwidth(r), 0.002, 0.08);
      if (md > 0.99) {
        float discM = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
        float edge = (1.0 - 2.0 * uMoonPhase) * sqrt(max(0.0, 1.0 - q.y * q.y));
        float lit = smoothstep(edge - 0.07, edge + 0.07, q.x * uMoonWax) * smoothstep(0.0, 0.04, uMoonPhase);
        // The unlit part is the sky that is there plus a hint of earthshine (most at new moon): never darker than the sky round it.
        vec3 dark = col + vec3(0.5, 0.56, 0.72) * mix(vec3(0.6), face, 0.3) * 0.04 * (1.0 - uMoonPhase);
        // The lit part is the moon's own face, not added to the glow: the seas and the rays keep their greys.
        col = mix(col, mix(dark, vec3(0.8, 0.82, 0.86) * face, lit), discM * uMoon);
        moonHide = discM;
      }
    }

    // Star field: quantise the direction into cells and light a few of them.
    if (uStars > 0.001) {
      vec3 q = dir * 260.0;
      vec3 cell = floor(q);
      float r = hash(cell);
      if (r > 0.9925) {
        vec3 f = fract(q) - 0.5;
        float d = length(f);
        float star = smoothstep(0.34, 0.0, d);
        float twinkle = 0.65 + 0.35 * sin(r * 90.0);
        col += vec3(0.85, 0.9, 1.0) * star * twinkle * uStars *
               smoothstep(-0.02, 0.25, h) * 1.6 * (1.0 - moonHide);
      }
    }

    // Lightning: momentarily wash the whole dome.
    col += vec3(0.75, 0.8, 0.95) * uFlash * 0.85;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/*
 * Light scattering toward a low sun (update()): the colour the horizon goes
 * on the side away from the sun at dusk, and scratch vectors for the
 * camera's heading. Module-level so update() allocates nothing.
 */
const DUSK_AWAY = new THREE.Color(0x8f86ad);
/** Metres each side of the pilot's eye the sun's shadow depth covers from the seat (setShadowReach). */
export const SEAT_DEPTH = 60;
const _fwd = new THREE.Vector3();
const _awayFog = new THREE.Color();
const _hazeFog = new THREE.Color();
const _sunHaze = new THREE.Color();
const _wo = new THREE.Color();

/** One grey texel: the moon's face until the real one arrives (features/night-sky.js). */
const GREY = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
GREY.needsUpdate = true;

function smooth(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class SkyDome {
  constructor(scene, { shadows = true, shadowMapSize = 2048, camera = null, glow = 1, renderer = null } = {}) {
    this.scene = scene;
    // The renderer whose tone-mapping exposure follows the daylight (update(); world/atmos.js exposureFor).
    this.renderer = renderer;
    // The view the fog colour follows (light scattering, update()). Without
    // one the fog is the preset's, as it always was.
    this.camera = camera;

    this.uniforms = {
      uTop: { value: new THREE.Color(0x2f6fd0) },
      uHorizon: { value: new THREE.Color(0xbcd7f2) },
      uSunColor: { value: new THREE.Color(0xfff4e0) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
      uStars: { value: 0 },
      uOvercast: { value: 0 },
      uFlash: { value: 0 },
      uHorizonAway: { value: new THREE.Color(0xbcd7f2) },
      uHaze: { value: new THREE.Color(0x000000) },
      uHazeK: { value: 5 },
      uGlow: { value: glow },
      uMoon: { value: 0 },
      uMoonPhase: { value: 1 },
      uMoonWax: { value: 1 },
      uMoonMap: { value: GREY },
      uMoonFace: { value: 0 },
    };

    const geo = new THREE.SphereGeometry(1, 40, 24);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.scale.setScalar(30000);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);

    // Sun / moon light.
    this.sun = new THREE.DirectionalLight(0xfff4e0, 3);
    this.sun.castShadow = shadows;
    if (shadows) {
      this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      // A tighter frustum over the same map size means much crisper shadows
      // around the aeroplane, which is the only place you can see them.
      const d = 150;
      this.sun.shadow.camera.left = -d;
      this.sun.shadow.camera.right = d;
      this.sun.shadow.camera.top = d;
      this.sun.shadow.camera.bottom = -d;
      this.sun.shadow.camera.near = 1;
      this.sun.shadow.camera.far = 1400;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.6;
    }
    scene.add(this.sun);
    this.shadowsEnabled = shadows;
    this.sunTarget = new THREE.Object3D();
    scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;

    // Sky/ground bounce light.
    this.hemi = new THREE.HemisphereLight(0x9fb8d8, 0x5a6b52, 1.0);
    scene.add(this.hemi);

    // A touch of flat fill so shadowed sides never go pure black.
    this.fill = new THREE.AmbientLight(0xffffff, 0.16);
    scene.add(this.fill);

    scene.fog = new THREE.FogExp2(0xbcd7f2, 0.000018);

    this._sunDir = new THREE.Vector3();
    this._envSignature = '';
    this.viewFog = { color: new THREE.Color(0xbcd7f2), density: 0.000018 };
  }

  /**
   * Image-based lighting. A miniature copy of the sky dome is rendered into a
   * pre-filtered environment map, which gives the aeroplane's paint and the sea
   * real sky reflections instead of a flat colour. Regenerated only when the
   * weather actually changes — it is far too expensive per frame.
   */
  buildEnvironment(renderer, scene) {
    this.renderer = renderer;
    this.targetScene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();

    // Same shader, same uniforms, tiny radius — so it tracks the weather.
    const geo = new THREE.SphereGeometry(8, 24, 16);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: this.mesh.material.vertexShader,
      fragmentShader: this.mesh.material.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(geo, mat));
    this.refreshEnvironment(true);
  }

  refreshEnvironment(force = false) {
    if (!this.pmrem) return;
    const u = this.uniforms;
    // Quantised deliberately coarsely. A sunset moves the sun a hair every
    // frame; rebuilding the environment for a change nobody can see is pure
    // cost, and each rebuild allocates a fresh render target.
    const q = (n, step) => Math.round(n / step) * step;
    const sig = [
      u.uTop.value.getHexString(),
      u.uHorizon.value.getHexString(),
      q(u.uStars.value, 0.15).toFixed(2),
      q(u.uOvercast.value, 0.15).toFixed(2),
      q(u.uSunDir.value.y, 0.08).toFixed(2),
    ].join('|');
    if (!force && sig === this._envSignature) return;
    this._envSignature = sig;
    try {
      const rt = this.pmrem.fromScene(this.envScene, 0, 1, 40);
      // Dispose the whole previous render target, not just its texture.
      // PMREMGenerator.fromScene() allocates a new WebGLRenderTarget every
      // call; releasing only the texture leaks the framebuffer and, worse,
      // leaves the driver juggling ever more live attachments. Left unchecked
      // this eventually starves the GPU and the most environment-dependent
      // surface in the scene — the sea — starts rendering as blank blocks.
      const old = this.envRT;
      this.envRT = rt;
      this.envMap = rt.texture;
      this.targetScene.environment = this.envMap;
      if (old) old.dispose();
      /*
       * Image-based lighting is live from here on.
       *
       * The note that used to sit here said this dialled the fill light back
       * down, which is not what happens: `fill` is the flat AmbientLight and
       * its intensity is decided by time of day alone, down at the bottom of
       * update(). What this flag actually does is tell update() to take the
       * HEMISPHERE light to 0.62 of its normal strength, because the sky is
       * now lighting the scene through the environment map as well and
       * without that everything washes out.
       */
      this.envReady = true;
    } catch (err) {
      console.warn('Environment map unavailable:', err);
      this.pmrem = null;
    }
  }

  /** Free everything this sky owns. Called when the world is rebuilt. */
  dispose() {
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
      this.envMap = null;
    }
    if (this.pmrem) {
      this.pmrem.dispose();
      this.pmrem = null;
    }
    if (this.envScene) {
      this.envScene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      this.envScene = null;
    }
    if (this.sun && this.sun.shadow && this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.scene.remove(this.sun, this.sunTarget, this.hemi, this.fill, this.mesh);
  }

  setShadowsEnabled(on, mapSize) {
    this.sun.castShadow = on;
    if (on && mapSize && this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }

  /**
   * How far round its centre the sun's shadow map reaches (metres, each way).
   *
   * 150 everywhere but the cockpit. From the seat, the shadows that matter
   * are the canopy bow across the panel, the window posts on the glareshield,
   * the glareshield's own edge over the screens — centimetres across, and at
   * 150 m a texel of the shadow map is 30 cm (medium) or 15 (high), so the
   * cockpit was either all in shadow or all in sun. Pulled in to 16 m round
   * the pilot's eye, a texel is 1.6 to 3 cm. The normal bias is in world
   * units, so it scales with it, or every thin part would cast nothing.
   */
  setShadowReach(d) {
    if (!this.sun.shadow || this._reach === d) return;
    this._reach = d;
    const cam = this.sun.shadow.camera;
    cam.left = -d;
    cam.right = d;
    cam.top = d;
    cam.bottom = -d;
    /*
     * And the depth with it. The depth bias is a fraction of near..far:
     * -0.0006 of 1,399 m is 84 cm, so whatever stood less than that over a
     * surface (a window post over the glareshield, the glareshield over the
     * screens, the roof over a head) threw no shadow on it, and the cockpit
     * was all in sun whatever the map's reach. From the seat the depth is
     * drawn in to SEAT_DEPTH each side of the eye (the light stands 800 m
     * off, followTarget), where a bias of 3 cm can be asked for.
     */
    const seated = d < 150;
    cam.near = seated ? 800 - SEAT_DEPTH : 1;
    cam.far = seated ? 800 + SEAT_DEPTH : 1400;
    this.sun.shadow.bias = seated ? -0.03 / (2 * SEAT_DEPTH) : -0.0006;
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = d >= 150 ? 0.6 : Math.max(0.025, 0.6 * (d / 150) * 0.6);
  }

  /** Keep the shadow frustum centred on the aircraft. */
  followTarget(pos) {
    this.sunTarget.position.copy(pos);
    this.sun.position.copy(pos).addScaledVector(this._sunDir, 800);
    this.mesh.position.set(pos.x, 0, pos.z);
  }

  update(weather) {
    const p = weather.palette();
    /*
     * Two directions: the dome draws the sun where it is (uSunDir); the
     * scene's one directional light shines from the sun while it is up and
     * from the moon once it is down (weather.lightDirection), so the shadows
     * follow the sun round the day and never come from under the ground.
     */
    weather.sunDirection(this._domeSunDir || (this._domeSunDir = new THREE.Vector3()));
    if (typeof weather.lightDirection === 'function') weather.lightDirection(this._sunDir);
    else this._sunDir.copy(this._domeSunDir);

    this.uniforms.uTop.value.copy(p.top);
    this.uniforms.uHorizon.value.copy(p.horizon);
    /*
     * Inside a fog bank (render/height-fog.js) the sky is the fog: veiled by
     * the layer's depth along the horizon and 30° up from where the eye is.
     * Climb out of the top and the blue comes back.
     */
    this.veil = 0;
    if (HEIGHT_FOG.x > 0) {
      const eye = this.camera ? this.camera.position.y : HEIGHT_FOG.z;
      const vH = 1 - Math.exp(-heightFogDepth(HEIGHT_FOG.x, HEIGHT_FOG.y, eye, 0, 20000));
      const vU = 1 - Math.exp(-heightFogDepth(HEIGHT_FOG.x, HEIGHT_FOG.y, eye, 0.5, 20000));
      this.uniforms.uHorizon.value.lerp(p.fogColor, vH);
      this.uniforms.uTop.value.lerp(p.fogColor, vU);
      this.veil = vU;
    }
    /*
     * Inside the cloud layer the sky is the white-out (main.js gives the fog
     * the same colour, so nothing shows where the dome meets the ground).
     */
    const inCloud = weather.immersion || 0;
    if (inCloud > 0.005) {
      _wo.copy(p.fogColor).lerp(cloudWhiteout(p.daylight), 0.85);
      this.uniforms.uHorizon.value.lerp(_wo, inCloud);
      this.uniforms.uTop.value.lerp(_wo, inCloud);
    }
    this.uniforms.uSunColor.value.copy(p.sun);
    this.uniforms.uSunDir.value.copy(this._domeSunDir);
    // The moon is as visible as it always was; the stars now also answer to
    // its phase — a full moon leaves about a third of them, a new moon all.
    // Both come out through twilight as the daylight goes (p.daylight), not in one step.
    const dark = typeof p.daylight === 'number' ? 1 - p.daylight : weather.isNight ? 1 : 0;
    const over = p.overcast != null ? p.overcast : weather.cond.cloud;
    const moonUp = dark * (1 - over * 0.95) * (1 - inCloud);
    const phase = typeof weather.moonPhase === 'number' ? weather.moonPhase : 1;
    this.uniforms.uMoon.value = moonUp;
    this.uniforms.uMoonPhase.value = phase;
    this.uniforms.uMoonWax.value = weather.moonWaxing === false ? -1 : 1;
    // The drawn star field steps aside as the real stars come in (features/night-sky.js sets realStars, 0..1).
    this.uniforms.uStars.value = moonUp * (0.35 + 0.65 * (1 - phase)) * (1 - (this.realStars || 0));
    this.uniforms.uOvercast.value = Math.max(over, this.veil || 0, inCloud);
    // Lightning washes the whole sky and the sunlight: the biggest flash in
    // the game, so with Reduce flashing on it is a fraction of the strength.
    const flash = dim(weather.lightningFlash, CAPS.lightning);
    // The dome is most of the frame, and on a dark storm sky even the dimmed
    // wash swung 31% of the screen past WCAG's 0.10; half of it is 1.5%.
    this.uniforms.uFlash.value = FLASH.reduce ? flash * 0.5 : flash;

    this.sun.color.copy(p.sun);
    // Dimmer through a fog bank, by its veil overhead.
    this.sun.intensity = p.sunIntensity * (1 - 0.6 * (this.veil || 0)) + flash * 2.5;
    this.hemi.color.copy(p.ambient);
    this.hemi.groundColor.copy(p.ground);
    this.hemi.intensity = p.ambIntensity;
    this.fill.intensity = 0.06 + 0.1 * (1 - dark);
    // Exposure follows the daylight (L5): a smooth function of the sun, never a measurement of the frame.
    if (this.renderer && typeof p.exposure === 'number' && this.renderer.toneMappingExposure !== p.exposure) {
      this.renderer.toneMappingExposure = p.exposure;
    }

    this.scene.fog.color.copy(p.fogColor);
    /*
     * Aerial perspective's CPU half (world/atmos.js fogThinning): the even
     * fog thins with the eye's height — from 10,000 ft the horizon is
     * clearer than from the runway, because there is less haze at your
     * level. The weather's own density holds up to 700 m.
     */
    const eyeY = this.camera ? this.camera.position.y : 0;
    const fogDensity = p.fogDensity * fogThinning(eyeY);
    this.fogThin = fogDensity / Math.max(1e-12, p.fogDensity);
    this.scene.fog.density = fogDensity;
    // Aerial perspective's other half (render/height-fog.js AERIAL_FOG): the clear air's haze, thinning the same way.
    AERIAL_FOG.x = AERIAL_K * this.fogThin;

    /*
     * Light scattering toward a low sun, at no shader cost.
     *
     * With the sun a few degrees up, the air toward it glows: the sun's
     * colour, scattered forward. Away from it the horizon goes a cooler dusk.
     * The dome draws both per pixel (uHorizonAway, uHaze); the fog can only
     * be one colour per frame, so it takes the dome's horizon colour at the
     * camera's own heading, and thickens a little toward the sun, so distant
     * hills and the sea go hazy-gold that way and stay clear the other.
     * Weighted down by cloud: an overcast sunset has no low sun to see.
     */
    const el = typeof p.sunElev === 'number' ? p.sunElev : weather.timeInfo.sunElev;
    const low = smooth(-6, 0, el) * (1 - smooth(8, 25, el)) * (1 - over * 0.85);
    const u = this.uniforms;
    u.uHorizonAway.value.copy(p.horizon).lerp(DUSK_AWAY, 0.5 * low);
    u.uHaze.value.copy(p.sun).multiplyScalar(0.5 * low);
    u.uHazeK.value = 5;
    /*
     * Sun haze by day (the random sky's haze and mist, world/wx.js): the same
     * forward-scatter lobe, wider and softer, round a sun that is well up —
     * a hazy day's bright, milky glow round the sun and along the horizon
     * under it. Zero on a clean day and on every fixed sky.
     */
    const hazy = weather.wx && !weather.isNight ? Math.min(1, (weather.cond.haze || 0) + (weather.cond.mist || 0) * 0.4) * (1 - weather.cond.cloud * 0.6) : 0;
    if (hazy > 0.01 && low < 0.5) {
      u.uHaze.value.add(_sunHaze.copy(p.sun).multiplyScalar(0.32 * hazy));
      u.uHazeK.value = 5 - 2.5 * hazy;
    }
    if (low > 0.001 && this.camera) {
      this.camera.getWorldDirection(_fwd);
      const fx = _fwd.x;
      const fz = _fwd.z;
      const fl = Math.hypot(fx, fz) || 1;
      const sx = this._sunDir.x;
      const sz = this._sunDir.z;
      const sl = Math.hypot(sx, sz) || 1;
      const toward = Math.pow(Math.max(0, 0.5 + 0.5 * ((fx * sx + fz * sz) / (fl * sl))), 1.5);
      // The lobe at the horizon straight ahead: dot(heading, sun direction).
      const sd = Math.max(0, (fx * sx + fz * sz) / fl);
      const lobe = Math.pow(sd, u.uHazeK.value);
      _awayFog.copy(p.fogColor).lerp(DUSK_AWAY, 0.5 * low);
      _hazeFog.copy(p.sun).multiplyScalar(0.5 * low * lobe);
      this.scene.fog.color.copy(_awayFog).lerp(p.fogColor, toward).add(_hazeFog);
      this.scene.fog.density = fogDensity * (1 + 2.4 * low * lobe);
    }
    // What the clouds fade into (clouds.js viewFog): this, before anything
    // later in the frame (the in-cloud whiteout) takes the fog over.
    this.viewFog.color.copy(this.scene.fog.color);
    this.viewFog.density = this.scene.fog.density;

    // Environment lighting follows the sky, but only rebuilds when the sky
    // itself has meaningfully changed — and never more than once every couple
    // of seconds. Rebuilding is a full render plus a filter chain; doing it on
    // a lightning flash or every frame of a sunset is what used to leave the
    // sea flickering.
    if (this.pmrem) {
      this._envTimer = (this._envTimer || 0) + 1;
      if (this._envTimer > 140) {
        this._envTimer = 0;
        this.refreshEnvironment(false);
      }
    }
    if (this.envReady) this.hemi.intensity = p.ambIntensity * 0.62;
  }
}
