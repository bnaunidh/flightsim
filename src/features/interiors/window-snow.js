/**
 * Snow going by the windows of the 747 and the A380 (the owner, 2026-12-14:
 * "add snow and stuff"; the cabins' part of it).
 *
 * The world's own snow (world/precip.js) is a 180 m block of flakes round the
 * camera: from a seat there is one flake in a window in a while, and now and
 * then one in the cabin. So when it is snowing outside, the cabin has its own
 * to look out at: flakes in a band of air along each side of the fuselage at
 * each deck's windows (a few metres out, a little above and below the glass),
 * falling slowly and carried back by the
 * aeroplane's own speed. Only close to the ground and slow: by the time it is
 * flying the flakes have faded out (at speed they would be streaks going by
 * the glass many times a second).
 *
 *   snowOutside(sim)   0..1: how hard it is snowing where the aeroplane is —
 *                      the weather's own snow (precip.js snowIntensity: the
 *                      snow maps, and random weather where it is cold), or
 *                      the SEASON's (features/festive/snow.js, Settings →
 *                      Graphics → Holiday decorations → Snow): while that
 *                      has the ground white (render/surfaces.js SNOW_SEASON
 *                      .floor) it is snowing at the windows, SNOW.season
 *                      hard. (Its own flakes are a small block round the
 *                      camera near the ground and stop for the pilot's cabin
 *                      walk; the windows do not wait on them.) A number in
 *                      sim.seasonSnow stands in for the season's (the tests).
 *                      ?cabinsnow=1 in the address makes it snow for a test,
 *                      ?cabinsnow=0 never.
 *   WINDOW_SNOW        the one switch: false and there is none of this.
 *
 * GENTLE: a flake is a soft dot a few pixels across (nine at most), a slow
 * fall, fading in and out at the ends of it; nothing blinks. The flakes are one
 * Points draw, moved in the vertex shader (no buffer is touched per frame);
 * built the first time it snows, hidden when it stops. Not on Low.
 */
import * as THREE from '../../vendor/three.module.js';
import { snowIntensity } from '../../world/precip.js';
import { SNOW_SEASON } from '../../render/surfaces.js';
import { seeded } from '../passengers/layout.js';

/** The one switch. */
export const WINDOW_SNOW = true;
/**
 * Flakes in each band (a deck's side); metres out from the wall a band starts and ends, and how tall it is about the
 * windows' own height; m/s a flake falls; m/s over the ground the flakes fade out between; how hard the season's snow is.
 */
export const SNOW = Object.freeze({ flakes: 1400, near: 0.35, far: 3.8, tall: 3.2, fall: 1.1, fadeFrom: 12, fadeTo: 40, opacity: 0.8, season: 0.5 });

function flag() {
  try {
    const m = /[?&]cabinsnow=([01])\b/.exec(String(location.search || ''));
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/** How hard it is snowing outside, 0..1 (see the note at the top). */
export function snowOutside(sim, search = flag()) {
  if (!WINDOW_SNOW || search === '0') return 0;
  if (search === '1') return 1;
  if (!sim) return 0;
  let s = 0;
  try {
    if (sim.weather && sim.weather.cond) s = snowIntensity(sim.weather) || 0;
  } catch {
    s = 0;
  }
  // (The weather's figure has the season's own fall in it while that is on: that part is the season's, below.)
  if (SNOW_SEASON.fall > 0 && s <= SNOW_SEASON.fall + 1e-9) s = 0;
  const season = typeof sim.seasonSnow === 'number' ? sim.seasonSnow : SNOW_SEASON.floor > 0 ? SNOW.season : 0;
  s = Math.max(s, season);
  return Math.max(0, Math.min(1, s));
}

/** How much of it is left at this speed over the ground (m/s): all of it taxiing, none by the time it flies. */
export function snowAtSpeed(v) {
  const t = Math.max(0, Math.min(1, (Math.abs(v || 0) - SNOW.fadeFrom) / (SNOW.fadeTo - SNOW.fadeFrom)));
  return 1 - t * t * (3 - 2 * t);
}

const VERT = `
  attribute vec3 seed;
  attribute float band;
  uniform float uFall;
  uniform float uBack;
  uniform vec3 uBox0;
  uniform vec3 uBox;
  uniform float uPx;
  varying float vA;
  void main() {
    vec3 p = position;
    // Down, and back along the fuselage; a slow sway of its own. Each wraps round its slab.
    p.y = band + mod(p.y - uFall * (0.75 + seed.x * 0.5), uBox.y);
    p.z = uBox0.z + mod(p.z - uBox0.z + uBack, uBox.z);
    p.x += sin(uFall * 0.7 + seed.y * 6.2832) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(0.6, -mv.z);
    gl_PointSize = clamp(uPx * (0.6 + seed.z * 0.8) / d, 2.0, 9.0);
    // Fading in at the top of its fall and out at the foot, so no flake pops.
    float f = (p.y - band) / uBox.y;
    vA = smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.88, 1.0, f));
  }
`;
const FRAG = `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vA;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a = (1.0 - smoothstep(0.12, 0.5, length(c))) * uOpacity * vA;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

/** The flakes of one interior (build.js Interior): { points, set(amount, speed, dt, dark), stats(), dispose() }. */
export class WindowSnow {
  constructor(I) {
    const plan = I.plan;
    const decks = Object.values(plan.decks);
    const z0 = Math.min(...decks.map((d) => d.zf));
    const z1 = Math.max(...decks.map((d) => d.zr));
    const rnd = seeded(1225);
    const n = SNOW.flakes * 2 * decks.length;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n * 3);
    const band = new Float32Array(n);
    let i = 0;
    let W = 0;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const d of decks) {
      // A deck's windows are at its cabin's own height (cab.windowY); the band is about them.
      const wy = d.cab && typeof d.cab.windowY === 'number' ? d.cab.windowY : d.y + 1.05;
      const lo = wy - SNOW.tall * 0.45;
      W = Math.max(W, d.W);
      y0 = Math.min(y0, lo);
      y1 = Math.max(y1, lo + SNOW.tall);
      for (const s of [-1, 1]) {
        for (let k = 0; k < SNOW.flakes; k++, i++) {
          pos[i * 3] = s * (d.W + SNOW.near + rnd() * (SNOW.far - SNOW.near));
          // (Its height in the band, not in the aeroplane: the shader wraps it there.)
          pos[i * 3 + 1] = rnd() * SNOW.tall;
          pos[i * 3 + 2] = z0 + rnd() * (z1 - z0);
          band[i] = lo;
          seed[i * 3] = rnd();
          seed[i * 3 + 1] = rnd();
          seed[i * 3 + 2] = rnd();
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('band', new THREE.BufferAttribute(band, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(W + SNOW.far, y1 - y0, z1 - z0));
    this.uniforms = {
      uFall: { value: 0 },
      uBack: { value: 0 },
      uBox0: { value: new THREE.Vector3(0, y0, z0) },
      uBox: { value: new THREE.Vector3(1, SNOW.tall, z1 - z0) },
      uPx: { value: 60 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xf4f8ff) },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = 'interior: snow at the windows';
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 1;
    // Flakes are not a surface: no ray meets them (the walk's and the camera's rays ask what is round the eye).
    this.points.raycast = () => {};
    this.amount = 0;
    this.count = n;
  }

  /** This frame: how hard it snows (0..1), the aeroplane's speed over the ground (m/s), the step, how dark it is (0..1). */
  set(amount, speed, dt, dark = 0) {
    const a = Math.max(0, Math.min(1, amount || 0)) * snowAtSpeed(speed);
    this.amount = a;
    this.points.visible = a > 0.02;
    if (!this.points.visible) return false;
    const u = this.uniforms;
    u.uFall.value += SNOW.fall * (dt || 0);
    u.uBack.value += Math.max(0, speed || 0) * (dt || 0);
    // At night a flake is what the cabin's own light catches of it: dimmer, never gone.
    u.uOpacity.value = SNOW.opacity * (0.45 + 0.55 * a) * (1 - 0.55 * Math.max(0, Math.min(1, dark)));
    return true;
  }

  stats() {
    return { flakes: this.count, shown: this.points.visible, amount: this.amount, opacity: this.uniforms.uOpacity.value };
  }

  dispose() {
    if (this.points.parent) this.points.parent.remove(this.points);
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
