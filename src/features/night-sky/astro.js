/**
 * The night sky's arithmetic, with nothing of three.js in it (so node can
 * check it against the real sky: tests/features/night-sky.mjs).
 *
 * The game's world: +X east, +Y up, -Z north (weather.sunDirection). The
 * catalogue's: right ascension and declination, J2000. Between them, a
 * latitude and a local sidereal time, and the sidereal time comes from what
 * the weather already has: a day of the year and a local solar hour.
 */

export const DEG = Math.PI / 180;
const OBLIQUITY = 23.44 * DEG;

/** Bytes per star in assets/textures/sky/stars.bin (tools/sky/make-sky.py). */
export const STAR_BYTES = 6;

/**
 * The sun's right ascension (radians) on a day of the year, on the same
 * year as the game's solar declination (atmos.js: 23.44° · sin(2π(284 + day)/365)),
 * so the sun stands among the stars where the weather's sun stands in the sky.
 */
export function sunRightAscension(day) {
  const L = ((day - 81) / 365) * 2 * Math.PI; // the sun's ecliptic longitude: 0 at the March equinox
  return Math.atan2(Math.cos(OBLIQUITY) * Math.sin(L), Math.cos(L));
}

/** Local sidereal time (radians) for a day of the year and a local solar hour (0..24, 12 = the sun due south). */
export function siderealTime(day, hour) {
  return sunRightAscension(day) + (hour - 12) * 15 * DEG;
}

/**
 * The rotation from the catalogue's frame (x to RA 0h, y to RA 6h, z to the
 * north celestial pole) to the world's, as nine numbers ROW by row
 * (THREE.Matrix3.set takes them in this order).
 */
export function skyMatrix(latDeg, lst, out = new Array(9)) {
  const sp = Math.sin(latDeg * DEG);
  const cp = Math.cos(latDeg * DEG);
  const st = Math.sin(lst);
  const ct = Math.cos(lst);
  // east
  out[0] = -st;
  out[1] = ct;
  out[2] = 0;
  // up
  out[3] = cp * ct;
  out[4] = cp * st;
  out[5] = sp;
  // south (+Z)
  out[6] = sp * ct;
  out[7] = sp * st;
  out[8] = -cp;
  return out;
}

/** A unit vector in the catalogue's frame for a right ascension and a declination in degrees. */
export function equatorial(raDeg, decDeg, out = [0, 0, 0]) {
  const cd = Math.cos(decDeg * DEG);
  out[0] = cd * Math.cos(raDeg * DEG);
  out[1] = cd * Math.sin(raDeg * DEG);
  out[2] = Math.sin(decDeg * DEG);
  return out;
}

/** A catalogue vector turned into the world's: [east, up, south]. */
export function toWorld(m, e, out = [0, 0, 0]) {
  const x = m[0] * e[0] + m[1] * e[1] + m[2] * e[2];
  const y = m[3] * e[0] + m[4] * e[1] + m[5] * e[2];
  const z = m[6] * e[0] + m[7] * e[1] + m[8] * e[2];
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

/** { altDeg, azDeg (compass, clockwise from north) } of a world direction. */
export function altAz(w) {
  const az = Math.atan2(w[0], -w[2]) / DEG;
  return { altDeg: Math.asin(Math.max(-1, Math.min(1, w[1]))) / DEG, azDeg: (az + 360) % 360 };
}

/**
 * stars.bin as arrays: the catalogue's unit vectors, magnitudes and B-V
 * colours, brightest first. Six bytes a star (tools/sky/make-sky.py).
 */
export function decodeStars(buffer) {
  const n = Math.floor(buffer.byteLength / STAR_BYTES);
  const dv = new DataView(buffer);
  const pos = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  const bv = new Float32Array(n);
  const ra = new Float32Array(n);
  const dec = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * STAR_BYTES;
    ra[i] = (dv.getUint16(o, true) / 65536) * 360;
    dec[i] = (dv.getInt16(o + 2, true) / 32767) * 90;
    mag[i] = dv.getUint8(o + 4) / 25 - 2;
    bv[i] = dv.getUint8(o + 5) / 100 - 0.5;
    const cd = Math.cos(dec[i] * DEG);
    pos[i * 3] = cd * Math.cos(ra[i] * DEG);
    pos[i * 3 + 1] = cd * Math.sin(ra[i] * DEG);
    pos[i * 3 + 2] = Math.sin(dec[i] * DEG);
  }
  return { n, pos, mag, bv, ra, dec };
}

/**
 * A star's colour from its B-V index: its temperature (Ballesteros 2012),
 * then a black body's colour at that temperature, brightest channel 1. Held
 * halfway to white: the eye sees little colour in a point of light, but it
 * does see Betelgeuse orange and Rigel blue-white.
 */
export function starColour(bv, out = [1, 1, 1]) {
  const b = Math.max(-0.4, Math.min(2, bv));
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  const t = Math.max(1000, Math.min(40000, T)) / 100;
  let r;
  let g;
  let bl;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    bl = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    bl = 255;
  }
  const c = [r, g, bl].map((v) => Math.max(0, Math.min(255, v)) / 255);
  const mx = Math.max(c[0], c[1], c[2]) || 1;
  for (let i = 0; i < 3; i++) out[i] = 0.5 + 0.5 * (c[i] / mx);
  return out;
}

/** The Milky Way picture's u, v (v from the TOP) for a right ascension and declination: its centre is RA 0h, RA grows to the left. */
export function milkyWayUV(raDeg, decDeg) {
  let u = 0.5 - raDeg / 360;
  u -= Math.floor(u);
  return [u, 0.5 - decDeg / 180];
}

/**
 * How faint a star the sky shows (the limiting magnitude) and how bright the
 * stars are drawn (0..1), from what the sky already works out:
 *   night  the dome's own moon/star visibility: darkness × clear of cloud × out of cloud (0..1)
 *   phase  the moon's lit fraction, 0 new .. 1 full
 *   haze   the weather's haze and mist, 0..1
 * A moonless clear night shows the catalogue to magnitude 6.5; a full moon
 * leaves about 4; the first stars at dusk are the brightest ones.
 */
export function visibility(night, phase, haze = 0, out = {}) {
  const n = Math.max(0, Math.min(1, night));
  const dark = 6.6 - 2.5 * Math.pow(Math.max(0, Math.min(1, phase)), 1.3) - 2.2 * Math.max(0, Math.min(1, haze));
  out.limit = -2.5 + (dark + 2.5) * Math.pow(n, 0.6);
  out.gain = Math.min(1, n * 3) * (0.62 + 0.38 * (1 - phase));
  // The Milky Way is the first thing moonlight, dusk and haze take away.
  out.milky = Math.pow(n, 3) * Math.pow(1 - phase, 1.5) * Math.pow(1 - Math.min(1, haze), 2);
  return out;
}
