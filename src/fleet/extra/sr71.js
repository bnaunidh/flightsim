/**
 * The Lockheed SR-71A Blackbird, drawn at full size (the type is
 * ../../aircraft/extra/strategic.js; the owner, 2026-11-27: "add a sr71").
 *
 * Built with the fleet core like ./javelin.js: the core's round body is
 * dropped and a CHINED hull lofted in its place from HULL below, split into
 * the core's nose / fuselage / tail sections so damage and breakup still
 * work. Metres, -Z forward, +Y up, origin at the centre of gravity; the gear
 * points are the roster entry's.
 *
 * WHAT MAKES IT ITSELF, against the published SR-71A figures (32.74 m long
 * with the nose boom, 16.94 m span, 5.64 m tall, wheelbase 11.5 m, main
 * track 4.8 m):
 *
 *   - the long fuselage with CHINES: a knife edge from the nose tip that
 *     widens back to the nacelles, so seen from above the forebody is a
 *     flat dart and from the side a thin slab with the fuselage on it;
 *   - between the fuselage and the nacelles the chine IS the inboard wing,
 *     one blended surface out to the nacelles' inner faces;
 *   - two J58 nacelles at mid-span, each with its conical inlet SPIKE out
 *     ahead of the lip, running back to the ejector nozzles;
 *   - the outer wing, a 56-degree delta panel with a rounded tip, from the
 *     nacelle's outer face; the trailing edge swept slightly forward;
 *   - two all-moving fins on top of the nacelles, canted 15 degrees INWARD;
 *   - a narrow tandem canopy (pilot and RSO) faired into the spine;
 *   - "iron ball" paint: a black with a little blue in it, matte, with the
 *     chordwise corrugations of the wing skin catching the light.
 *
 * No unit or service markings, only a generic serial and the white
 * NO STEP-style stencil lines a black jet needs to be read at all.
 *
 * Clean-room: drawn from the published dimensions and general-arrangement
 * drawings in public references; nothing taken from any other game.
 */
import * as THREE from '../../vendor/three.module.js';
import { paintTexture } from '../common.js';
import { fighterPlate as plate, face, mirror, driveFlames, cantFins, flame, hotMaterial, petals } from './fighters.js';

const lerp = (a, b, t) => a + (b - a) * t;

/*
 * The hull, station by station: z, chine half-width w, fuselage half-width
 * r, crown y, keel y. The chine line is y = 0 (the wing plane). Where w > r
 * the chine skirt runs out from the fuselage to a sharp edge; from z -5.2 to
 * 7.6 it reaches the nacelles' inner faces (x 2.45) and is the inboard wing.
 */
export const HULL = [
  [-19.7, 0.03, 0.03, 0.03, -0.03],
  [-18.9, 0.24, 0.16, 0.17, -0.12],
  [-17.7, 0.5, 0.29, 0.33, -0.23],
  [-16.2, 0.8, 0.41, 0.48, -0.33],
  [-14.7, 1.06, 0.5, 0.6, -0.41],
  [-12.7, 1.38, 0.6, 0.72, -0.48],
  [-10.2, 1.74, 0.68, 0.8, -0.54],
  [-7.7, 2.08, 0.74, 0.86, -0.58],
  [-5.2, 2.44, 0.78, 0.9, -0.6],
  [-2.7, 2.5, 0.8, 0.91, -0.6],
  [2.3, 2.5, 0.8, 0.9, -0.58],
  [6.3, 2.5, 0.76, 0.86, -0.54],
  [7.6, 2.46, 0.73, 0.83, -0.51],
  [8.2, 0.84, 0.7, 0.8, -0.48],
  [9.8, 0.64, 0.6, 0.7, -0.4],
  [11.2, 0.4, 0.38, 0.52, -0.25],
  [11.8, 0.18, 0.16, 0.36, -0.12],
];
const NOSE_END = 6; // z -10.2
const TAIL_START = 11; // z 6.3
/** Points across the blade (chine skirt) and round the fuselage, each side. */
const BLADE = 4;
const TUBE = 6;

/** Nacelles: centreline x, y; [z, r] along the outer skin from the inlet lip to the ejector exit. */
export const NACELLE = {
  x: 3.3, y: 0.0,
  // Round 3: a barrel, not a pipe -- the cowl swells from the lip to its widest over the compressor and the burner
  // can, then draws in to the ejector (it was one radius from 2 m behind the lip to 6.5 m: a drainpipe).
  skin: [[-5.15, 0.7], [-4.75, 0.765], [-4.0, 0.815], [-2.6, 0.86], [-0.5, 0.885], [3.0, 0.9], [5.6, 0.895], [7.4, 0.87], [8.6, 0.84], [9.2, 0.815], [10.9, 0.765]],
  spikeTip: -7.25,
};

/**
 * A ring of `n` thin dark panels standing just off a round cowl between z0 and z1 (one mesh, two triangles each);
 * those level with the wing plane (the inboard wing, the outboard chine) are left out.
 */
function louvres(ctx, { x, y, z0, z1, r, n, mat, name }) {
  const pos = [];
  const w = ((Math.PI * 2) / n) * 0.42;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.4) continue; // where the wing and the nacelle chine meet the cowl
    const p = (ang, z) => [x + Math.cos(ang) * r, y + Math.sin(ang) * r, z];
    const A = p(a - w / 2, z0), B = p(a + w / 2, z0), C = p(a + w / 2, z1), D = p(a - w / 2, z1);
    pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(ctx.model.userData.ownGeometry(g), mat);
  mesh.name = name;
  mat.side = THREE.DoubleSide;
  return mesh;
}

function hullAt(z) {
  let i = 0;
  while (i < HULL.length - 2 && HULL[i + 1][0] < z) i++;
  const a = HULL[i], b = HULL[i + 1];
  const t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return a.map((v, k) => lerp(v, b[k], t));
}

/**
 * One side's x samples, outside in: the blade from the edge to the fuselage
 * side, then round the fuselage to the centreline.
 */
function xsOf(w, r) {
  const out = [];
  for (let i = 0; i < BLADE; i++) out.push(lerp(w, r, i / BLADE));
  for (let k = 0; k <= TUBE; k++) out.push(r * Math.cos((k / TUBE) * (Math.PI / 2)));
  return out;
}

/** The section's surface height at |x|: upper (sign 1) or lower (-1). */
function heightAt([, w, r, top, bot], x, sign) {
  const skirt = Math.max(0, w - r);
  const t0 = Math.min(0.13, 0.11 * skirt + 0.012); // the blade's half-thickness at the fuselage side
  const b0 = sign > 0 ? t0 : t0 * 0.55;
  const ax = Math.abs(x);
  if (ax >= r - 1e-6 && skirt > 0.01) {
    const u = Math.min(1, (ax - r) / skirt);
    return sign * Math.max(0.006, b0 * Math.pow(1 - u, 0.8));
  }
  const peak = sign > 0 ? top : -bot;
  const e = Math.max(0, 1 - (ax / Math.max(r, 1e-3)) ** 2);
  const base = skirt > 0.01 ? b0 : 0;
  return sign * (base + (peak - base) * Math.pow(e, sign > 0 ? 0.62 : 0.72));
}

/** A ring across the section: port edge to starboard edge, over the top (sign 1) or under (-1). */
function ring(st, sign) {
  const half = xsOf(st[1], st[2]);
  const xs = [...half.map((x) => -x), ...half.slice(0, -1).reverse()];
  return xs.map((x) => [x, heightAt(st, x, sign), st[0]]);
}

function mesh(ctx, name, geo, mat, parent) {
  ctx.model.userData.ownGeometry(geo);
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = !mat.transparent;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * A smooth surface lofted between rings of equal length, wound to face away
 * from y = insideY on the centreline. `pad` rings at each end shape the
 * normals only, so the sections shade as one skin across the joins.
 */
function loft(ctx, name, rings, mat, parent, { insideY = 0, pad = [0, 0] } = {}) {
  const n = rings[0].length;
  const pos = [];
  const uv = [];
  const idx = [];
  for (const rg of rings) {
    for (let i = 0; i < n; i++) {
      pos.push(...rg[i]);
      // u across the span in metres, v along it: the paint is a tiling panel texture.
      uv.push(rg[i][0] * 0.25 + 0.5, rg[i][2] * 0.25);
    }
  }
  const a0 = rings[0][Math.floor(n / 2)];
  const b0 = rings[1][Math.floor(n / 2)];
  const c0 = rings[0][Math.floor(n / 2) + 1];
  const ux = b0[0] - a0[0], uy = b0[1] - a0[1], uz = b0[2] - a0[2];
  const vx = c0[0] - a0[0], vy = c0[1] - a0[1], vz = c0[2] - a0[2];
  const ny = uz * vx - ux * vz;
  const flip = ny * (a0[1] - insideY) < 0;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n - 1; i++) {
      const a = r * n + i, b = a + 1, c = a + n, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const [pa, pb] = pad;
  if (pa || pb) {
    const per = (n - 1) * 6;
    g.setIndex(idx.slice(pa * per, idx.length - pb * per));
  }
  return mesh(ctx, name, g, mat, parent);
}

function hullSection(ctx, label, i0, i1, mat, parent) {
  const a = i0 > 0 ? 1 : 0, b = i1 < HULL.length - 1 ? 1 : 0;
  const rows = HULL.slice(i0 - a, i1 + 1 + b);
  loft(ctx, `${label} hull`, rows.map((s) => ring(s, 1)), mat, parent, { insideY: -0.3, pad: [a, b] });
  loft(ctx, `${label} underside`, rows.map((s) => ring(s, -1)), mat, parent, { insideY: 0.3, pad: [a, b] });
}

/* ------------------------------------------------------------------ *
 * Paint: "iron ball"
 * ------------------------------------------------------------------ */

/**
 * Black with a little blue, matte: panel lines a shade darker, a few
 * replaced panels a shade lighter, faint streaks of fuel along the length
 * (it leaked on the ground; it was meant to), and the chordwise
 * corrugations of the wing skin as soft light-dark bands.
 */
function ironBall(paint, corrugated) {
  return paintTexture(`SR71_${corrugated ? 'wing' : 'hull'}_${paint}`, 512, 512, (g, w, h) => {
    const base = new THREE.Color(paint);
    g.fillStyle = `#${base.getHexString()}`;
    g.fillRect(0, 0, w, h);
    let seed = 71;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    // Panels: 4 across, 4 along the tile (one tile = 4 m x 4 m).
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const k = 0.92 + rnd() * 0.16;
        const c = base.clone().multiplyScalar(k);
        g.fillStyle = `#${c.getHexString()}`;
        g.fillRect((i * w) / 4 + 1, (j * h) / 4 + 1, w / 4 - 2, h / 4 - 2);
      }
    }
    if (corrugated) {
      // Chordwise ripples: the skin's beads run fore and aft, so the bands run along v.
      for (let x = 0; x < w; x += 8) {
        const grad = g.createLinearGradient(x, 0, x + 8, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0.035)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0.12)');
        grad.addColorStop(1, 'rgba(255,255,255,0.035)');
        g.fillStyle = grad;
        g.fillRect(x, 0, 8, h);
      }
    }
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (let i = 0; i <= 4; i++) g.fillRect((i * w) / 4 - 1, 0, 2, h);
    for (let j = 0; j <= 4; j++) g.fillRect(0, (j * h) / 4 - 1, w, 2);
    // Fasteners along the lines, barely there.
    g.fillStyle = 'rgba(120,130,150,0.12)';
    for (let i = 0; i <= 4; i++) for (let y = 4; y < h; y += 12) g.fillRect((i * w) / 4 + 3, y, 1.5, 1.5);
    // Fuel streaks and heat staining along the length.
    for (let k = 0; k < 10; k++) {
      const x = rnd() * w, y = rnd() * h, len = 60 + rnd() * 160;
      const grad = g.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, 'rgba(70,75,90,0.12)');
      grad.addColorStop(1, 'rgba(70,75,90,0)');
      g.fillStyle = grad;
      g.fillRect(x, y, 3 + rnd() * 5, len);
    }
  }, { repeat: [1, 1] });
}

function tiled(tex) {
  if (tex.wrapS !== THREE.RepeatWrapping) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
  }
  return tex;
}

/* ------------------------------------------------------------------ *
 * The definition
 * ------------------------------------------------------------------ */

const W = {
  rootX: 3.6, span: 4.87, rootZ: -3.9, rootY: 0.0, rootChord: 11.7, tipChord: 1.9, sweep: 7.2,
  dihedral: 0, thickness: 0.26, tipThickness: 0.06, flaps: false, struts: false, chordSegments: 6,
};

export const DEFINITION = {
  id: 'sr71', name: 'SR-71 Blackbird', kind: 'fighter', massKg: 16000,
  paint: '#252930', accent: '#2c3036', registration: 'AF 71-07', bodySegments: 10,
  matte: true, minimalLivery: true,
  body: HULL.map(([z, w, , top, bot]) => [z, w, (top - bot) / 2, (top + bot) / 2]),
  wing: W,
  tail: null,
  fin: { x: NACELLE.x, rootZ: 4.6, rootY: 0.78, height: 2.35, rootChord: 5.2, tipChord: 1.7, sweep: 2.7, mirror: true, thickness: 0.12, chordSegments: 5 },
  canopy: { kind: 'bubble', z0: -15.3, z1: -10.5, width: 0.4, height: 0.5, baseY: 0.62 },
  gear: {
    nose: [0, -2.27, -10.2], main: [2.4, -2.18, 1.3], noseRadius: 0.33, mainRadius: 0.42,
    noseAttach: [0, -0.5, -10.1], mainAttach: [2.3, -0.2, 1.2], retractable: true, dualMain: false, tripleMain: true, dualNose: true, doors: true,
  },
  engines: [
    { id: 'leftEngine', kind: 'jet', buried: true, x: -NACELLE.x, y: NACELLE.y, z: 9.4, radius: 0.76, length: 3.0, afterburner: true, dependsOn: 'leftWing' },
    { id: 'rightEngine', kind: 'jet', buried: true, x: NACELLE.x, y: NACELLE.y, z: 9.4, radius: 0.76, length: 3.0, afterburner: true, dependsOn: 'rightWing' },
  ],
  eye: [0, 0.98, -13.5], hook: false,
  decorate(ctx) {
    const { parts, materials: m, config } = ctx;
    const own = (mat) => ctx.model.userData.ownMaterial(mat);
    const drop = (g, names) => { for (const c of [...g.children]) if (names.includes(c.name)) c.removeFromParent(); };
    drop(parts.nose, ['Tapered nose']);
    drop(parts.fuselage, ['Shaped cabin fuselage']);
    drop(parts.tail, ['Tapered aft fuselage', 'Airframe registration']);

    const hull = own(new THREE.MeshStandardMaterial({ name: 'SR71_iron_ball', map: tiled(ironBall(config.paint, false)), roughness: 0.56, metalness: 0.3, envMapIntensity: 0.9 }));
    // (Round 3: a satin sheen, as the photographs show it -- at 0.78 / 0.12 it was a flat black cut-out in the sun,
    // its chines, nacelles and spikes lost in it.)
    const wingSkin = own(new THREE.MeshStandardMaterial({ name: 'SR71_wing_skin', map: tiled(ironBall(config.paint, true)), roughness: 0.58, metalness: 0.28, envMapIntensity: 0.9 }));
    const black = own(new THREE.MeshStandardMaterial({ name: 'SR71_spike', color: 0x1d2024, roughness: 0.42, metalness: 0.45 }));
    const ejector = own(new THREE.MeshStandardMaterial({ name: 'SR71_ejector', color: 0x4a4038, roughness: 0.48, metalness: 0.7 }));
    const red = own(new THREE.MeshStandardMaterial({ name: 'SR71_stencil_red', color: 0x9b2a24, roughness: 0.7 }));
    // The core's wing, fins and their moving surfaces wear the corrugated skin.
    for (const id of ['leftWing', 'rightWing', 'verticalFin']) {
      parts[id]?.traverse((o) => {
        if (o.isMesh && (o.material === m.wing || o.material === m.tail || o.material === m.fin || o.material === m.skin)) o.material = wingSkin;
      });
    }
    for (const id of Object.keys(parts)) {
      if (!/Aileron|Elevon|Rudder|aileron|elevon|rudder/.test(id)) continue;
      parts[id]?.traverse((o) => { if (o.isMesh && (o.material === m.wing || o.material === m.tail)) o.material = wingSkin; });
    }

    hullSection(ctx, 'forward', 0, NOSE_END, hull, parts.nose);
    hullSection(ctx, 'centre', NOSE_END, TAIL_START, hull, parts.fuselage);
    hullSection(ctx, 'aft', TAIL_START, HULL.length - 1, hull, parts.tail);
    // The tail's end: closed off by a dark cap (the drag chute's bay is on the top just ahead of it).
    {
      const last = HULL[HULL.length - 1];
      const up = ring(last, 1);
      const lo = ring(last, -1).reverse();
      const pts = [...up, ...lo.slice(1, -1)];
      const c = [0, (last[3] + last[4]) / 2, last[0] + 0.01];
      const pos = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        pos.push(...c, ...b, ...a);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.computeVertexNormals();
      const cap = mesh(ctx, 'tail cone end', g, m.dark, parts.tail);
      cap.material.side = THREE.DoubleSide;
      cap.castShadow = false;
    }
    // The drag chute's doors on the spine, ahead of the tail.
    ctx.box('drag chute doors', [0.5, 0.03, 1.1], [0, hullAt(9.0)[3] + 0.005, 9.0], m.dark, parts.tail);
    // The nose boom (pitot), out ahead of the tip.
    ctx.tube('nose boom', [0, 0, -19.65], [0, 0, -21.0], 0.035, m.metal, parts.nose, 6);
    ctx.tube('nose boom tip', [0, 0, -20.7], [0, 0, -21.02], 0.018, m.metal, parts.nose, 4);

    // The spine behind the canopy: the canopy's top faired back into the crown.
    {
      const rows = [[-10.6, 0.36, 1.1], [-9.4, 0.32, 1.02], [-8.0, 0.24, 0.95], [-6.6, 0.12, 0.9]];
      const rings = rows.map(([z, w, peak]) => {
        const yb = hullAt(z)[3] - 0.05;
        const pts = [];
        for (let k = -4; k <= 4; k++) {
          const a = (k / 4) * (Math.PI / 2);
          pts.push([Math.sin(a) * w, yb + Math.max(0, peak - yb) * Math.pow(Math.cos(a), 0.7), z]);
        }
        return pts;
      });
      loft(ctx, 'canopy spine fairing', rings, hull, parts.fuselage, { insideY: 0.4 });
    }
    // The canopy's frames: the windscreen arch, the bar between the two cockpits, and the RSO's small side panes.
    {
      const q = config.canopy;
      const arch = (z, name) => {
        const mid = (q.z0 + q.z1) / 2, half = (q.z1 - q.z0) / 2;
        const e = Math.sqrt(Math.max(0, 1 - ((z - mid) / half) ** 2));
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const a = -Math.PI / 2 + (Math.PI * i) / 10;
          pts.push(new THREE.Vector3(q.width * e * Math.sin(a) * 1.02, q.baseY + q.height * e * Math.cos(a) * 1.02, z));
        }
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.028, 5, false);
        mesh(ctx, name, g, m.dark, parts.fuselage).castShadow = false;
      };
      arch(-14.25, 'windscreen arch');
      arch(-12.25, 'pilot canopy aft frame');
      arch(-11.75, 'RSO canopy front frame');
      // The RSO sits in the dark: his hatch is metal but for two small panes each side.
      for (const s of [-1, 1]) {
        plate(ctx, `${s < 0 ? 'port' : 'starboard'} RSO hatch`, mirror([
          [0.05, q.baseY + q.height * 0.98, -11.7], [0.05, q.baseY + q.height * 0.86, -10.7],
          [q.width * 0.62, q.baseY + q.height * 0.42, -10.8], [q.width * 0.72, q.baseY + q.height * 0.62, -11.7],
        ], s), 0.03, hull, parts.fuselage, 1);
      }
      // A second seat's headrest under the RSO's hatch: the outline of the man behind the pilot.
      ctx.box('RSO seat headrest', [0.36, 0.42, 0.18], [0, 0.95, -11.0], m.dark, parts.fuselage);
      ctx.box('pilot seat headrest', [0.36, 0.42, 0.18], [0, 0.97, -12.75], m.dark, parts.fuselage);
    }

    // Nacelles: the cowl, the inlet with its spike, the ejector with its petals, the burner's flame.
    const hot = hotMaterial(ctx);
    const flames = [];
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'left' : 'right';
      const e = config.engines[s < 0 ? 0 : 1];
      const eg = parts[e.id];
      drop(eg, ['Single recessed exhaust', 'Exhaust dark throat', 'Hot exhaust core', 'Engine support pylon']);
      const x = s * NACELLE.x, y = NACELLE.y;
      const cowl = ctx.skin(NACELLE.skin.map(([z, r]) => [z, r, r, y]), hull, eg, 20);
      cowl.name = `${side} nacelle`;
      cowl.position.x = x;
      // The ejector: the last 1.9 m, bare titanium gone bronze with the heat.
      const ej = ctx.skin(NACELLE.skin.filter(([z]) => z >= 9.2).map(([z, r]) => [z, r + 0.006, r + 0.006, y]), ejector, eg, 20);
      ej.name = `${side} ejector`;
      ej.position.x = x;
      // The inlet lip, a little lighter where the air has worn it; the mouth dark behind it.
      const lip = new THREE.Mesh(ctx.model.userData.ownGeometry(new THREE.TorusGeometry(0.69, 0.035, 6, 24)), m.metal);
      lip.name = `${side} inlet lip`;
      lip.position.set(x, y, -5.14);
      eg.add(lip);
      const mouth = new THREE.Mesh(ctx.model.userData.ownGeometry(new THREE.CircleGeometry(0.68, 24)), m.dark);
      mouth.name = `${side} inlet mouth`;
      mouth.rotation.y = Math.PI;
      mouth.position.set(x, y, -4.95);
      eg.add(mouth);
      // The spike: a cone 2.1 m out ahead of the lip, a slim cylinder behind its widest point. Canted the way the
      // real inlets are (a few degrees in and down, to meet the air under the chine), about the lip's centre.
      const spike = ctx.skin([[NACELLE.spikeTip, 0.005, 0.005, y], [-6.9, 0.1, 0.1, y], [-6.6, 0.15, 0.15, y], [-5.9, 0.29, 0.29, y], [-5.1, 0.42, 0.42, y], [-4.8, 0.44, 0.44, y], [-4.6, 0.38, 0.38, y]], black, eg, 18);
      spike.name = `${side} inlet spike`;
      spike.geometry.translate(0, 0, 5.14);
      spike.position.set(x, 0, -5.14);
      spike.rotation.set(-0.055, s * 0.04, 0);
      // The spike's porous bleed band, a dull ring round its shoulder, and the translating cone's seam.
      const band = ctx.skin([[-5.55, 0.375, 0.375, y], [-5.05, 0.428, 0.428, y]], m.dark, eg, 18);
      band.name = `${side} spike bleed band`;
      band.geometry.translate(0, 0, 5.14);
      band.position.set(x, 0, -5.14);
      band.rotation.copy(spike.rotation);
      band.scale.setScalar(1.006);
      // The shock-trap and bypass doors: a ring of dark louvres round the forward cowl behind the lip.
      eg.add(louvres(ctx, { x, y, z0: -4.35, z1: -3.85, r: 0.832, n: 16, mat: m.dark, name: `${side} bypass louvres` }));
      // The aft cowl's ring frame where the burner section joins the ejector.
      const frame = new THREE.Mesh(ctx.model.userData.ownGeometry(new THREE.TorusGeometry(0.842, 0.012, 5, 28)), m.dark);
      frame.name = `${side} nacelle frame`;
      frame.position.set(x, y, 8.6);
      eg.add(frame);
      // The ejector: petals round the exit, the hot nozzle inside, the flame.
      petals(ctx, { x, y, z0: 10.5, outerR: 0.76, innerR: 0.66, length: 0.38, count: 14, parent: eg });
      const throat = new THREE.Mesh(ctx.model.userData.ownGeometry(new THREE.CircleGeometry(0.62, 20)), hot);
      throat.name = `${side} exhaust nozzle`;
      throat.position.set(x, y, 10.4);
      throat.castShadow = false;
      eg.add(throat);
      flames.push(flame(ctx, `${side} afterburner`, eg, { x, y, z: 10.45, r: 0.5, length: 5.4, color: '#ffb36b' }));
      // The outboard nacelle chine: a knife edge along the cowl's outer side from the lip to the wing.
      plate(ctx, `${side} nacelle chine`, mirror([
        [NACELLE.x + 0.7, 0.0, -5.1], [NACELLE.x + 1.05, 0.0, -3.9], [NACELLE.x + 0.84, 0.0, -3.4], [NACELLE.x + 0.66, 0.0, -4.7],
      ], s), 0.03, hull, eg);
    }
    // The burners burn steady: the shared drive's flicker (6.5 Hz) over two flames this size was 0.95% of the
    // chase view flickering, past the flash rule's 0.5% (tests/features/flicker.browser.js). The J58's flame is steady.
    driveFlames(ctx, [], hot);
    ctx.registerAnimation((dt, state) => {
      const k = Math.min(1, Math.max(0, ((state.rpm || 0) - 0.86) / 0.12));
      for (const f of flames) {
        const on = k > 0.01;
        f.outer.visible = on;
        f.inner.visible = on;
        if (!on) continue;
        f.mat.opacity = 0.42 * k;
        f.outer.scale.z = 0.55 + 0.45 * k;
        f.inner.scale.z = 0.4 + 0.3 * k;
      }
    });

    // Stencils: a red rescue arrow on the nose.
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'port' : 'starboard';
      // (No white walkway lines: thin bright lines on the black alias and shimmered in the chase view, 0.6% of
      // the screen flickering at 27,000 ft against the flash rule's 0.5% — tests/features/flicker.browser.js.)
      // The red rescue marking on the nose, ahead of the windscreen (beside the cockpit it showed from the seat).
      const on = (x, z) => [x, heightAt(hullAt(z), x, 1) + 0.006, z];
      plate(ctx, `${side} rescue arrow`, mirror([on(0.24, -17.0), on(0.34, -16.75), on(0.34, -16.5), on(0.24, -16.5)], s), 0.008, red, parts.nose);
    }
    // The fins cant in, together with their rudders (the core's hinges go with them).
    cantFins(ctx, -15);
  },
  description: 'The SR-71A: a long chined fuselage that blends into a delta wing, two J58 nacelles at mid-span with conical inlet spikes, two all-moving fins on the nacelles canted inward, a narrow tandem canopy, matte "iron ball" black.',
  inspiration: 'Drawn to the SR-71A\'s published dimensions and general arrangement; procedurally built, not a licensed replica. No service markings.',
};

export const DEFINITIONS = [DEFINITION];
export const DRAWS = ['sr71'];
