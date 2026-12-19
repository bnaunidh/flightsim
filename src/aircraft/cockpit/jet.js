/**
 * Fast jets: the Vanguard, the Osprey, the F-22, the F-35B, the Hornet, Air
 * Massimo (the racer) and the Nightjar's two-seat flight deck.
 *
 * From the seat of a fighter what you see is the canopy: the bubble round you, its sill rails at your
 * shoulders, a bow overhead where the type has one, the HUD's glass on the glareshield, the screens under
 * it. The room is built from the exterior's own canopy (the pack's `config.canopy`: an ellipsoid over
 * z0..z1, `width`, `height`, `baseY`), so the sill is where the glass meets the fuselage outside. The pack's
 * tinted canopy and its stand-in seat are hidden from a camera inside it (kit.js seeThrough).
 *
 * Live: the HUD (its horizon IS the horizon), the screens (displays.js, about 12 Hz, never all on one
 * frame), stick, throttle and pedals, warning lamps and master caution (common.js), blackout, night lights.
 *
 * Layouts per type (what the real ones are like, built our own way):
 *   hornet    two colour DDIs either side of the UFC, the map below (F/A-18, Osprey)
 *   viper     two MFDs low, the ICP and DED under the HUD, standby gauges (Vanguard)
 *   raptor    a big primary screen, two up-front displays, three more (F-22)
 *   pano      one panoramic screen across the panel, symbology in the helmet (F-35B)
 *   racer     a big speed screen and two small ones (Air Massimo)
 *   bomber    the Nightjar: two seats side by side, four screens, a centre throttle quadrant
 */

import * as THREE from '../../vendor/three.module.js';
import { clamp, lerp } from '../../core/noise.js';
import { GaugePanel } from './gauges.js';
import { label, roundRect, DIM, TEXT } from './paint.js';
import { TRAINER_EYE, warningLamps, cockpitEnv, ease } from './common.js';
import {
  Display,
  DisplayBus,
  readFlight,
  paintAdiHsi,
  paintMap,
  paintJetSystems,
  paintUFC,
  paintHUD,
  paintRacer,
  paintPFD,
  paintND,
  paintEICAS,
  missilesLeft,
} from './displays.js';
import {
  cockpitMaterials,
  roundedBox,
  tubeAlong,
  loft,
  polygon,
  part,
  bezel,
  ejectionSeat,
  centreStick,
  sideStick,
  throttleGrip,
  thrustLever,
  switchPanelMaterial,
  mergeStatic,
  seeThrough,
  carveExterior,
  insideOnly,
} from './kit.js';

/* ------------------------------------------------------------------ *
 * Per-type character
 * ------------------------------------------------------------------ */

const JET = {
  vanguard: { layout: 'viper', bow: null, rearArch: true, stick: 'centre', engines: 1, palette: { panel: '#30353b', trim: '#3d434a', frame: '#3a3f45' }, glassTint: 0xa8c4d6, title: 'VANGUARD F-1' },
  osprey: { layout: 'hornet', bow: 0.36, rearArch: true, stick: 'centre', engines: 2, palette: { panel: '#2e3339', trim: '#3a4047', frame: '#4b535c' }, glassTint: 0xa8c4d6, title: 'OSPREY CV' },
  f22: { layout: 'raptor', bow: null, rearArch: true, stick: 'side', engines: 2, palette: { panel: '#26292d', trim: '#2f3337', frame: '#2c3034' }, glassTint: 0xd9b871, glassOpacity: 0.1, title: 'F-22' },
  f35b: { layout: 'pano', bow: 0.3, rearArch: true, stick: 'side', engines: 1, hmd: true, palette: { panel: '#25282c', trim: '#2e3236', frame: '#33373c' }, glassTint: 0xb8c6cf, title: 'F-35B' },
  fa18: { layout: 'hornet', bow: 0.36, rearArch: true, stick: 'centre', engines: 2, palette: { panel: '#2c3136', trim: '#394047', frame: '#3f464e' }, glassTint: 0xa8c4d6, title: 'F/A-18' },
  // `rail`: the sill rails and their flanges run along the lower edge of the
  // view, and in Massimo's narrow canopy they cut into it; in the racing red
  // of its frame they were two bright red bars across the bottom of the
  // picture (the GM's audit). Dark trim there; the rear arch keeps the red.
  massimo: { layout: 'racer', bow: null, rearArch: true, stick: 'centre', engines: 2, racer: true, palette: { panel: '#1e2125', trim: '#2b2e33', frame: '#c4262b', glare: '#0d0e10', seat: '#8f1c1f' }, rail: 0x2a2d31, glassTint: 0xc8d8e2, title: 'AIR MASSIMO' },
  nightjar: { layout: 'bomber', engines: 4, palette: { panel: '#2a2e33', trim: '#3a3f45', frame: '#25292d' }, title: 'NIGHTJAR B-2' },
  // The A-10C: a Hornet-style pair of MFCDs flanking the up-front keypad
  // under a conventional HUD, a centre stick, two throttles on the left
  // console, grey-green panels; a windscreen in its own heavy arch ahead of the canopy.
  // SR-71A: the 1960s tandem deck in black, a centre stick, two throttles; the RSO behind is not drawn.
  // Round 3: steam, as the real deck is (a big attitude ball over the HSI, the speeds left, the heights right,
  // the J58s' RPM / EGT / fuel flow in pairs); and NO head-up display -- the SR-71 never had one. It wore the
  // Hornet's glass screens and HUD.
  sr71: { layout: 'steam', noHud: true, bow: 0.4, rearArch: true, stick: 'centre', engines: 2, palette: { panel: '#1d1f22', trim: '#2a2d31', frame: '#25282c' }, glassTint: 0xb4c2cc, title: 'SR-71A' },
  a10: { layout: 'hornet', bow: 0.4, rearArch: true, stick: 'centre', engines: 2, palette: { panel: '#2f3431', trim: '#3a403c', frame: '#3b403d' }, glassTint: 0xa8c4d6, title: 'A-10C' },
};

/**
 * An up-front keypad painted into the panel's canvas: function keys down the
 * left, the 3 x 4 number pad, the option windows down the right. (u, top)
 * in panel metres; static art, drawn once.
 */
function paintKeypad(panel, { u, top, w, h }) {
  panel.paint((g, P) => {
    const x0 = P.px(u - w / 2);
    const y0 = P.py(top);
    const W = P.pr(w);
    const H = P.pr(h);
    const r = (n) => P.pr(n);
    // The housing: a raised plate with a darker well round it.
    g.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(g, x0 - r(0.004), y0 - r(0.004), W + r(0.008), H + r(0.008), r(0.008));
    g.fill();
    g.fillStyle = '#1b1f24';
    roundRect(g, x0, y0, W, H, r(0.006));
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = Math.max(1, r(0.0012));
    g.stroke();
    const key = (cx, cy, kw, kh, text, size = 0.0072, colour = TEXT) => {
      g.fillStyle = '#0d0f12';
      roundRect(g, P.px(cx - kw / 2) - r(0.0012), P.py(cy + kh / 2) - r(0.0012), r(kw) + r(0.0024), r(kh) + r(0.0024), r(0.002));
      g.fill();
      const grd = g.createLinearGradient(0, P.py(cy + kh / 2), 0, P.py(cy - kh / 2));
      grd.addColorStop(0, '#3a4048');
      grd.addColorStop(1, '#262a30');
      g.fillStyle = grd;
      roundRect(g, P.px(cx - kw / 2), P.py(cy + kh / 2), r(kw), r(kh), r(0.0016));
      g.fill();
      if (text) label(g, P.px(cx), P.py(cy), text, Math.max(6, Math.round(r(size))), colour, 'center', 700);
    };
    const left = u - w / 2;
    // Function keys, left column.
    const fx = left + 0.022;
    ['A/P', 'IFF', 'TCN', 'D/L'].forEach((t, i) => key(fx, top - 0.018 - i * 0.022, 0.028, 0.015, t, 0.0062));
    // The number pad.
    const pads = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'ENT'];
    pads.forEach((t, i) => {
      const cx = u - 0.016 + (i % 3) * 0.024;
      const cy = top - 0.02 - Math.floor(i / 3) * 0.022;
      key(cx, cy, 0.019, 0.016, t, t.length > 1 ? 0.0055 : 0.0085);
    });
    // Option windows, right column: dark glass with a colon cueing each.
    const ox = u + w / 2 - 0.02;
    for (let i = 0; i < 5; i++) {
      const cy = top - 0.016 - i * 0.02;
      g.fillStyle = '#05080a';
      roundRect(g, P.px(ox - 0.014), P.py(cy + 0.0065), r(0.028), r(0.013), r(0.0014));
      g.fill();
      g.strokeStyle = 'rgba(120,140,150,0.35)';
      g.lineWidth = Math.max(1, r(0.0008));
      g.stroke();
      label(g, P.px(ox - 0.01), P.py(cy), ':', Math.max(6, Math.round(r(0.007))), '#2f8f55', 'center', 700);
    }
  });
}

/** A surface through rows of points (each row the same length), smooth-shaded. */
function gridSurface(rows) {
  const n = rows.length;
  const m = rows[0].length;
  const pos = [];
  const idx = [];
  for (const r of rows) for (const v of r) pos.push(v.x, v.y, v.z);
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const p = i * m + j;
      idx.push(p, p + 1, p + m, p + 1, p + m + 1, p + m);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Where the HUD's eye is in the realistic cockpit view (flight/camera.js REALISTIC_OFFSET). */
const REALISTIC = new THREE.Vector3(0, -0.02, 0.16);

/* ------------------------------------------------------------------ *
 * The builder
 * ------------------------------------------------------------------ */

export function buildJetCockpit(ctx) {
  const { type, model, space } = ctx;
  const id = type && JET[type.id] ? type.id : ctx.family === 'racer' ? 'massimo' : 'vanguard';
  const C = type && !JET[type.id] ? { ...JET[id], title: String(type.name).toUpperCase() } : JET[id];
  if (C.layout === 'bomber') return buildBomber(ctx, C, id);

  const group = new THREE.Group();
  group.name = 'cockpit';
  const M = cockpitMaterials(C.palette);
  // Under a bubble canopy the coaming is in full sun: the flight decks' mid-grey leather was a pale slab there.
  M.glare.color.multiplyScalar(C.racer ? 0.4 : 0.6);
  const E = new THREE.Vector3(...TRAINER_EYE);
  const eyeM = space.toModel(E);
  const L = (x, y, z) => space.toLocal([x, y, z], new THREE.Vector3());
  const cx = L(0, 0, 0).x;
  const k = space.k;

  /* ---- The canopy, in model units, then in cockpit metres ---- */
  const cfg = model && model.userData && model.userData.config;
  const q0 = cfg && cfg.canopy && typeof cfg.canopy.z0 === 'number' ? cfg.canopy : null;
  const q = q0 || { z0: eyeM.z - 1.4 / k, z1: eyeM.z + 1.7 / k, width: 0.55 / k, height: 0.6 / k, baseY: eyeM.y - 0.42 / k };
  const mid = (q.z0 + q.z1) / 2;
  const half = (q.z1 - q.z0) / 2;
  const zl = (zm) => L(0, 0, zm).z;
  const zm = (z) => space.toModel([cx, E.y, z]).z;
  const eAt = (z) => Math.sqrt(Math.max(0, 1 - ((zm(z) - mid) / half) ** 2));
  const W = q.width * k; // metres
  const Hc = q.height * k;
  const ySill = L(0, q.baseY, 0).y;
  const rim = (z) => W * eAt(z);
  /** The canopy's inner surface at local z, angle a from the top (+ right). */
  const canopyAt = (z, a, inset = 0.012) => {
    const e = eAt(z);
    const r = 1 - inset / Math.max(0.05, Math.min(W, Hc) * Math.max(e, 0.2));
    return new THREE.Vector3(cx + W * e * Math.sin(a) * r, ySill + Hc * e * Math.cos(a) * r, z);
  };
  /** Half-width of the canopy glass at local (z, y); 0 above it, rim below the sill. */
  const glassHalf = (z, y) => {
    const e = eAt(z);
    if (e <= 0) return 0;
    const t = (y - ySill) / (Hc * e);
    if (t <= 0) return W * e;
    if (t >= 1) return 0;
    return W * e * Math.sqrt(1 - t * t);
  };
  const zFront = zl(q.z0);
  const zBack = zl(q.z1);

  /* ---- Reference heights and depths (cockpit metres) ---- */
  // The racer's coaming sits low (a hand under the sill-to-eye line, 25 cm under the eye): the owner's shot had
  // it a dark slab across half the picture.
  const yGlare = E.y - (C.racer ? 0.25 : 0.2);
  const zPanel = E.z - (C.racer ? 0.66 : 0.72);
  const zLip = zPanel + 0.035;
  const yPanelTop = yGlare - 0.03;
  const yFloor = E.y - 1.12;
  const yConsole = Math.min(ySill - 0.05, E.y - 0.5);
  const rimMin = Math.min(rim(zPanel), rim(E.z + 0.35));
  const xOut = Math.max(0.3, Math.min(rimMin - 0.012, 0.5));
  const xIn = Math.max(0.2, xOut - 0.16);
  const zTubBack = E.z + 0.55;
  // Where the glareshield's top meets the glass, centre line.
  let zMeet = zPanel;
  for (let z = zPanel; z > zFront; z -= 0.01) {
    if (glassHalf(z, yGlare) < 0.04) break;
    zMeet = z;
  }
  // The racer's canopy runs 1.5 m ahead of the panel to a point: a coaming built out to where it met the
  // glass was a grey slab the length of a table, its sill rails two poles meeting through the HUD (the
  // owner: "what in the-"). It ends a forearm ahead of the panel, under a windscreen arch, and the nose shows.
  if (C.racer) zMeet = Math.max(zMeet, zPanel - 0.24);

  /* ================================================================ *
   * Canopy: sill rails, the bow and the rear arch
   *
   * No glass of its own (a transparent shell round the camera is a full-screen blend every frame): the
   * canopy reads from its frames, and the exterior's tinted glass is hidden from inside (below).
   * ================================================================ */
  // Sill rails, along the rim each side.
  const railZ0 = Math.max(zFront + 0.05, zMeet - 0.1);
  const railZ1 = zBack - 0.05;
  const railMat = C.rail != null ? new THREE.MeshStandardMaterial({ color: C.rail, roughness: 0.6, metalness: 0.3 }) : M.frame;
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const z = lerp(railZ0, railZ1, i / 20);
      pts.push(new THREE.Vector3(cx + s * (rim(z) - 0.022), ySill + 0.012, z));
    }
    part(group, tubeAlong(pts, C.racer ? 0.013 : 0.022, 40, 8), railMat, 0, 0, 0, 'canopy sill rail');
    // A flange under it, so the rail sits on something.
    const inner = pts.map((v) => new THREE.Vector3(v.x - s * 0.05, ySill - 0.01, v.z));
    const outer = pts.map((v) => new THREE.Vector3(v.x + s * 0.012, ySill - 0.004, v.z));
    part(group, loft(s > 0 ? inner : outer, s > 0 ? outer : inner, false), railMat, 0, 0, 0, 'canopy sill');
  }
  /** An arch inside the glass across the canopy at local z: the bow. */
  const arch = (z, r = 0.026, flange = 0.06, name = 'canopy bow') => {
    const pts = [];
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / n;
      pts.push(canopyAt(z, a, 0.03));
    }
    part(group, tubeAlong(pts, r, 48, 10), M.frame, 0, 0, 0, name);
    // The flange: a strip just inside the glass, fore and aft of the tube.
    const a1 = [];
    const b1 = [];
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / n;
      a1.push(canopyAt(z - flange / 2, a, 0.02));
      b1.push(canopyAt(z + flange / 2, a, 0.02));
    }
    part(group, loft(a1, b1, true), M.frame, 0, 0, 0, `${name} flange`).material = M.frame;
    return pts;
  };
  if (C.bow) {
    const zb = E.z - C.bow;
    const top = arch(zb, 0.018, 0.045);
    // Three mirrors on the bow, angled back at the pilot.
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xcfd8df, roughness: 0.05, metalness: 1, envMapIntensity: 1.4 });
    for (const a of [-0.28, 0, 0.28]) {
      const pt = canopyAt(zb, a, 0.05);
      const mm = part(group, roundedBox(0.09, 0.03, 0.01, 0.005), M.darkMetal, pt.x, pt.y, pt.z + 0.02, 'mirror');
      mm.rotation.set(0.35, 0, -a * 0.9);
      const glassM = part(group, new THREE.PlaneGeometry(0.082, 0.023), mirrorMat, 0, 0, 0.0055, 'mirror glass');
      mm.add(glassM);
    }
    group.userData.bow = top;
  }
  if (C.rearArch) arch(E.z + 0.42, 0.03, 0.08, 'canopy rear arch');
  // (The racer's windscreen arch is gone: a one-piece canopy has no frame ahead, and where the glass tapers to
  // its point that arch was a little red hoop on the nose, under the HUD — the owner's "red canopy-rim arc".)

  /* ================================================================ *
   * The tub: sill walls, consoles, floor, front and back
   * ================================================================ */
  const zT0 = zPanel + 0.02;
  const zT1 = zTubBack;
  const tubN = 16;
  for (const s of [-1, 1]) {
    const top = [];
    const con = [];
    for (let i = 0; i <= tubN; i++) {
      const z = lerp(zT0, zT1, i / tubN);
      top.push(new THREE.Vector3(cx + s * (rim(z) - 0.01), ySill - 0.008, z));
      con.push(new THREE.Vector3(cx + s * xOut, yConsole, z));
    }
    // The sill wall: from under the rail down to the console.
    part(group, loft(s > 0 ? con : top, s > 0 ? top : con, false), M.trim, 0, 0, 0, 'sill wall');
    // The console: a switch panel on top, a padded side down to the floor.
    const conMat = switchPanelMaterial({ w: 256, h: 512, rows: 8, cols: 3, seed: s > 0 ? 11 : 5, colour: C.palette.panel, labels: s > 0 ? ['ECS', 'O2', 'LIGHTS', 'INS', 'IFF', 'RADAR', 'NAV', 'PROBE'] : ['FUEL', 'ENG', 'APU', 'COMM', 'GEN', 'FLAPS', 'HOOK', 'JETT'] });
    const ct = part(group, new THREE.PlaneGeometry(xOut - xIn, zT1 - zT0), conMat, cx + s * (xOut + xIn) / 2, yConsole, (zT0 + zT1) / 2, 'console top');
    ct.rotation.x = -Math.PI / 2;
    const side = part(group, new THREE.PlaneGeometry(zT1 - zT0, yConsole - yFloor), M.trim, cx + s * xIn, (yConsole + yFloor) / 2, (zT0 + zT1) / 2, 'console side');
    side.rotation.y = -s * Math.PI / 2;
    // A rolled edge along the console's inner top corner.
    const edge = part(group, new THREE.CylinderGeometry(0.012, 0.012, zT1 - zT0, 8), M.darkMetal, cx + s * xIn, yConsole + 0.002, (zT0 + zT1) / 2);
    edge.rotation.x = Math.PI / 2;
  }
  // Floor.
  const floor = part(group, new THREE.PlaneGeometry(2 * xIn, zT1 - zT0), M.floor, cx, yFloor, (zT0 + zT1) / 2, 'floor');
  floor.rotation.x = -Math.PI / 2;
  // Knee well: the front, under the panel.
  part(group, new THREE.PlaneGeometry(2 * xOut, yConsole - yFloor + 0.3), M.trim, cx, (yConsole + yFloor) / 2 - 0.1, zT0 - 0.01, 'knee well');
  // Back: a bulkhead behind the seat up to the sill, then the turtle deck back
  // under the canopy to its end.
  part(group, new THREE.PlaneGeometry(2 * xOut, ySill - yFloor), M.trim, cx, (ySill + yFloor) / 2, zT1, 'aft bulkhead').rotation.y = Math.PI;
  {
    const a = [];
    const b = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const z = lerp(zT1, zBack, i / n);
      const r = Math.max(0.02, rim(z) - 0.012);
      a.push(new THREE.Vector3(cx - r, ySill + 0.01, z));
      b.push(new THREE.Vector3(cx + r, ySill + 0.01, z));
    }
    part(group, loft(a, b, true), M.trim, 0, 0, 0, 'turtle deck');
    // Avionics boxes and an oxygen bottle on the deck behind the seat (not the racer's: bare).
    if (!C.racer) part(group, roundedBox(0.34, 0.12, 0.26, 0.02), M.darkMetal, cx - 0.04, ySill + 0.07, zT1 + 0.32);
    if (!C.racer) part(group, roundedBox(0.2, 0.09, 0.2, 0.02), M.panel, cx + 0.17, ySill + 0.055, zT1 + 0.5);
    if (!C.racer) part(group, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), M.white, cx + 0.12, ySill + 0.07, zT1 + 0.16).rotation.x = Math.PI / 2;
  }

  /* ================================================================ *
   * Glareshield and coaming
   * ================================================================ */
  /**
   * The racer's coaming: a low, crowned hood the width of the panel, rolling down at its sides to the sill and
   * at its front into the nose, with a slim rolled lip over the screens. Not the canopy's full section at the
   * glareshield's height (a flat table the width of the glass).
   */
  function racerCoaming() {
    const n = 14;
    const m = 12;
    const crown = 0.022;
    const rows = [];
    const zEnd = zLip - 0.012;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const z = lerp(zMeet, zEnd, t);
      // Narrower than the glass (the hood rolls off to the sill), lower at the front (it falls into the nose).
      const hw = Math.max(0.05, Math.min(glassHalf(z, yGlare) - 0.01, 0.24 + 0.06 * t));
      const drop = 0.035 * (1 - t) ** 1.6;
      const row = [];
      for (let j = 0; j <= m; j++) {
        const u = -1 + (2 * j) / m;
        row.push(new THREE.Vector3(cx + u * hw, yGlare - drop + crown * (1 - u * u) - 0.012 * u * u * u * u, z));
      }
      rows.push(row);
    }
    part(group, gridSurface(rows), M.glare, 0, 0, 0, 'glareshield');
    // The shoulders: from each edge of the hood down to the sill along the glass.
    for (const s of [-1, 1]) {
      const top = rows.map((r) => r[s > 0 ? m : 0]);
      const bot = top.map((v) => new THREE.Vector3(cx + s * Math.max(0.05, rim(v.z) - 0.012), ySill - 0.01, v.z));
      part(group, loft(s > 0 ? bot : top, s > 0 ? top : bot, true), M.glare, 0, 0, 0, 'coaming side');
    }
    // The front: the hood's leading edge turned down into the nose (no open edge with the ground under it).
    {
      const top = rows[0];
      const bot = top.map((v) => new THREE.Vector3(cx + (v.x - cx) * 1.12, ySill - 0.01, zMeet - 0.05));
      part(group, loft(top, bot, true), M.glare, 0, 0, 0, 'coaming nose');
    }
    // A slim rolled lip over the screens, on the hood's own crown.
    const lipPts = rows[n].map((v) => new THREE.Vector3(v.x, v.y - 0.01, v.z + 0.004));
    part(group, tubeAlong(lipPts, 0.012, 24, 8), M.glare, 0, 0, 0, 'glareshield lip');
    const hwL = Math.abs(rows[n][m].x - cx);
    const under = part(group, new THREE.PlaneGeometry(2 * hwL, 0.04), M.rubber, cx, yGlare - 0.03, zLip - 0.02);
    under.rotation.x = Math.PI / 2;
    group.userData.racerHood = (x) => {
      const u = clamp((x - cx) / hwL, -1, 1);
      return yGlare + crown * (1 - u * u);
    };
  }

  /**
   * The racer's head-up display: a tall frameless combiner, wide-angle style (only a hairline where its glass
   * edge catches the light), standing in a slim mount on a low tapered projector that grows out of the hood.
   * The symbology keeps its place at the eye; the clear glass runs on down to the mount, so nothing solid stands
   * between the hood and the picture. Not a black picture frame on a box (the owner's shot).
   */
  function racerHud(x0, top, symBase, zH, wc, hc) {
    const base = Math.min(symBase, yGlare + 0.05);
    const gh = top - base;
    const glass = part(group, new THREE.PlaneGeometry(wc, gh), M.glass, x0, (top + base) / 2, zH, 'HUD combiner');
    glass.material = M.glass.clone();
    glass.material.color.set(0x9fe0b8);
    glass.material.opacity = 0.08;
    glass.castShadow = false;
    glass.renderOrder = 35;
    // The glass's own edge: a pale hairline, see-through.
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x8fa79c, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.4, depthWrite: false });
    const hw = wc / 2;
    const edge = [
      new THREE.Vector3(x0 - hw, base + 0.004, zH),
      new THREE.Vector3(x0 - hw, top - 0.012, zH),
      new THREE.Vector3(x0 - hw + 0.012, top, zH),
      new THREE.Vector3(x0 + hw - 0.012, top, zH),
      new THREE.Vector3(x0 + hw, top - 0.012, zH),
      new THREE.Vector3(x0 + hw, base + 0.004, zH),
    ];
    const e = part(group, tubeAlong(edge, 0.0018, 30, 5), edgeMat, 0, 0, 0, 'HUD combiner edge');
    e.castShadow = false;
    e.renderOrder = 36;
    // The mount the glass stands in: one slim rail along its foot.
    part(group, roundedBox(wc + 0.008, 0.009, 0.018, 0.003), M.darkMetal, x0, base - 0.0015, zH, 'HUD frame');
    // The projector: rounded sections tapering from the hood up to the mount, its aft face under the glass.
    const satin = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.72, metalness: 0.15, side: THREE.DoubleSide });
    const yFoot = yGlare - 0.004;
    const yTop = base - 0.006;
    const rings = [];
    const K = 5;
    const N = 28;
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      const y = lerp(yFoot, yTop, t);
      const ax = lerp(0.1, 0.07, Math.sqrt(t));
      const az = lerp(0.1, 0.05, Math.sqrt(t));
      const zc = lerp(zH - 0.07, zH - 0.04, t);
      const ring = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        // A superellipse (n = 4): flat faces, rounded corners.
        ring.push(new THREE.Vector3(x0 + ax * Math.sign(c) * Math.abs(c) ** 0.5, y, zc + az * Math.sign(s) * Math.abs(s) ** 0.5));
      }
      rings.push(ring);
    }
    part(group, gridSurface(rings), satin, 0, 0, 0, 'HUD body');
    const last = rings[K];
    const lid = [new THREE.Vector3(x0, yTop, zH - 0.04), ...last];
    const lidGeo = new THREE.BufferGeometry().setFromPoints(lid);
    const idx = [];
    for (let i = 1; i < lid.length - 1; i++) idx.push(0, i + 1, i);
    lidGeo.setIndex(idx);
    lidGeo.computeVertexNormals();
    part(group, lidGeo, satin, 0, 0, 0, 'HUD body');
    // Its exit window: dark glass in the lid, under the combiner.
    const lens = part(group, new THREE.PlaneGeometry(0.11, 0.06), new THREE.MeshStandardMaterial({ color: 0x08110d, roughness: 0.08, metalness: 0.3 }), x0, yTop + 0.0012, zH - 0.045, 'HUD lens');
    lens.rotation.x = -Math.PI / 2;
  }

  if (C.racer) racerCoaming();
  else {
    // The coaming top: the canopy's horizontal section at the glareshield's
    // height, from where it meets the glass back to the lip.
    const n = 18;
    const a = [];
    const b = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(zMeet, zLip - 0.02, i / n);
      const hw = Math.max(0.02, glassHalf(z, yGlare) - 0.006);
      a.push(new THREE.Vector3(cx - hw, yGlare, z));
      b.push(new THREE.Vector3(cx + hw, yGlare, z));
    }
    part(group, loft(a, b, true), M.glare, 0, 0, 0, 'glareshield');
    // The padded lip, a rolled edge across the panel's top.
    const hwL = Math.max(0.1, glassHalf(zLip, yGlare) - 0.01);
    const lip = part(group, new THREE.CylinderGeometry(0.028, 0.028, 2 * hwL, 14), M.glare, cx, yGlare - 0.022, zLip - 0.004, 'glareshield lip');
    lip.rotation.z = Math.PI / 2;
    // Its shadowed underside, back to the panel.
    const under = part(group, new THREE.PlaneGeometry(2 * hwL, 0.05), M.rubber, cx, yGlare - 0.045, zLip - 0.03);
    under.rotation.x = Math.PI / 2;
    // The sides: from the coaming down to the sill, along the glass.
    for (const s of [-1, 1]) {
      const top = [];
      const bot = [];
      for (let i = 0; i <= n; i++) {
        const z = lerp(zMeet, zPanel + 0.02, i / n);
        top.push(new THREE.Vector3(cx + s * Math.max(0.02, glassHalf(z, yGlare) - 0.006), yGlare, z));
        bot.push(new THREE.Vector3(cx + s * Math.max(0.03, rim(z) - 0.01), ySill - 0.01, z));
      }
      part(group, loft(s > 0 ? bot : top, s > 0 ? top : bot, true), M.glare, 0, 0, 0, 'coaming side');
    }
  }

  /* ================================================================ *
   * The instrument panel
   * ================================================================ */
  const tilt = -0.2;
  const yBot = E.y - 0.7;
  const pMid = (yPanelTop + yBot) / 2;
  // Outline, in the panel's own (u, v): the full width under the lip, then
  // down each side following the glass to the sill, the console, the knees.
  const vOf = (y) => (y - pMid) / Math.cos(tilt);
  const zAtV = (v) => zPanel - Math.sin(-tilt) * v;
  const outline = [];
  const right = [];
  const vTop = vOf(yPanelTop);
  const vSill = vOf(ySill);
  const vCon = vOf(yConsole);
  const vBot = vOf(yBot);
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const v = lerp(vTop, vSill, i / steps);
    const y = pMid + v * Math.cos(tilt);
    let hx = glassHalf(zAtV(v), y) - 0.01;
    // Under the racer's narrower hood the panel stops at its shoulders (its corners stood out beside them).
    if (C.racer) hx = Math.min(hx, lerp(Math.min(0.3, glassHalf(zLip, yGlare) - 0.01), rim(zPanel) - 0.014, clamp((yGlare - y) / Math.max(0.05, yGlare - ySill), 0, 1)) - 0.004);
    right.push([Math.max(0.12, hx), v]);
  }
  right.push([Math.max(0.12, rim(zPanel) - 0.012), vCon]);
  right.push([xIn, vCon]);
  right.push([xIn, vBot]);
  // Up the left side, across the top, down the right: one loop.
  outline.push(...right.map(([u, v]) => [-u, v]).reverse(), ...right);
  // GaugePanel wants (u, v) about its own centre; its width spans the widest.
  const uMax = Math.max(...right.map((r) => r[0]));
  const pW = 2 * uMax + 0.004;
  const pH = vTop - vBot + 0.004;
  const vShift = (vTop + vBot) / 2;
  const panel = new GaugePanel({
    width: pW,
    height: pH,
    outline: outline.map(([u, v]) => [u, v - vShift]),
    colour: ctx.highContrast ? '#15181c' : C.palette.panel,
    highContrast: ctx.highContrast,
  });
  panel.group.position.set(cx, pMid + vShift * Math.cos(tilt), zPanel - Math.sin(-tilt) * vShift);
  panel.group.rotation.x = tilt;
  group.add(panel.group);
  const V = (y) => vOf(y) - vShift; // a height in cockpit metres -> panel v
  const vt = vTop - vShift;
  const vb = vBot - vShift;

  const bus = new DisplayBus({ hz: 10, maxPerFrame: 2 });
  const displays = [];
  /** Mount a screen on the panel at (u, v): its bezel in 3D, its recess painted. */
  const mount = (name, u, v, w, h, paint, opts = {}) => {
    const px = Math.round(512 * Math.min(1, w / h));
    const py = Math.round(512 * Math.min(1, h / w));
    const d = new Display({ name, w: px, h: py, widthM: w, heightM: h, paint, hz: opts.hz || 0 });
    d.mesh.position.set(u, v, 0.0125); // the glass, in front of the bezel's dark back (bezel at 0.012)
    d.mesh.receiveShadow = true;
    panel.group.add(d.mesh);
    const bz = bezel(M, w, h, { bw: opts.bw ?? 0.02, n: opts.buttons ?? 5, sideButtons: opts.side !== false, topButtons: opts.top !== false });
    bz.position.set(u, v, 0.012);
    panel.group.add(bz);
    panel.paint((g, P) => {
      g.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(g, P.px(u - w / 2 - 0.03), P.py(v + h / 2 + 0.03), P.pr(w + 0.06), P.pr(h + 0.06), P.pr(0.008));
      g.fill();
    });
    bus.add(d);
    displays.push(d);
    return d;
  };
  const stores = missilesLeft;
  const ufcRows = (d) => [
    [`${C.title}`, d.ap ? 'A/P' : ''],
    [`HDG ${String(Math.round(d.hdg) % 360).padStart(3, '0')}`, `ALT ${Math.round(d.alt)}`],
    [`SPD ${Math.round(d.ias)}`, `FUEL ${Math.round(d.fuel * 100)}%`],
  ];

  const lay = C.layout;
  let ufcV = vt - 0.06;
  if (lay === 'hornet') {
    // Two DDIs high either side of the HUD's foot (their tops clear of the
    // glareshield's overhang), the map display low in the middle; the UFC is
    // on the HUD's own face (below).
    const s = 0.165;
    const vU = vt - s / 2 - 0.05;
    mount('left DDI', -0.205, vU, s, s, (g, w, h, d) => paintAdiHsi(g, w, h, d, { title: 'ADI' }));
    mount('right DDI', 0.205, vU, s, s, (g, w, h, d) => paintJetSystems(g, w, h, d, { title: 'ENG', stores: C.racer ? null : stores }), { hz: 6 });
    mount('AMPCD', 0, vU - s / 2 - 0.035 - s / 2 + 0.035, s, s, (g, w, h, d) => paintMap(g, w, h, d, { title: 'MAP', rangeNm: 10 }), { hz: 6 });
    ufcV = vt - 0.06;
    // Between the DDIs, under the HUD: the up-front keypad. Painted once into
    // the panel (no draw of its own); left bare it read as a dead screen.
    paintKeypad(panel, { u: 0, top: vt - 0.08, w: 0.172, h: 0.108 });
  } else if (lay === 'viper') {
    // Two MFDs either side, the standby flight instruments between them
    // the steam way, the DED on the HUD's face above.
    const s = 0.145;
    const vM = vt - s / 2 - 0.13;
    mount('left MFD', -0.205, vM, s, s, (g, w, h, d) => paintMap(g, w, h, d, { title: 'HSD', rangeNm: 8 }), { hz: 6 });
    mount('right MFD', 0.205, vM, s, s, (g, w, h, d) => paintJetSystems(g, w, h, d, { title: 'SMS', stores }), { hz: 6 });
    const R = 0.04;
    panel.ai({ u: 0, v: vM + 0.035, R });
    panel.asi({ u: -0.07, v: vM - 0.06, R: R * 0.8, min: 0, max: 800, white: [120, 200], green: [150, 600], yellow: [600, 700], red: 700, step: 25, majorStep: 100 });
    panel.alt({ u: 0.07, v: vM - 0.06, R: R * 0.8 });
    ufcV = vt - 0.06;
  } else if (lay === 'raptor') {
    mount('primary MFD', 0, vt - 0.2, 0.2, 0.2, (g, w, h, d) => paintMap(g, w, h, d, { title: 'SA', rangeNm: 20 }), { hz: 6 });
    mount('UFD left', -0.15, vt - 0.05, 0.1, 0.06, (g, w, h, d) => paintUFC(g, w, h, d, { rows: (dd) => [[`SPD ${Math.round(dd.ias)}`, ''], [`M ${dd.mach.toFixed(2)}`, ''], [`G ${dd.g.toFixed(1)}`, '']] }), { buttons: 0, side: false, top: false, bw: 0.01 });
    mount('UFD right', 0.15, vt - 0.05, 0.1, 0.06, (g, w, h, d) => paintUFC(g, w, h, d, { rows: (dd) => [[`ALT ${Math.round(dd.alt)}`, ''], [`HDG ${String(Math.round(dd.hdg) % 360).padStart(3, '0')}`, ''], [`FUEL ${Math.round(dd.fuel * 100)}%`, '']] }), { buttons: 0, side: false, top: false, bw: 0.01 });
    mount('left MFD', -0.215, vt - 0.235, 0.13, 0.13, (g, w, h, d) => paintAdiHsi(g, w, h, d, { title: 'ATT' }));
    mount('right MFD', 0.215, vt - 0.235, 0.13, 0.13, (g, w, h, d) => paintJetSystems(g, w, h, d, { title: 'ENG', stores }), { hz: 6 });
    ufcV = vt - 0.05;
  } else if (lay === 'pano') {
    const w = 0.25;
    const h = 0.19;
    const v = vt - h / 2 - 0.04;
    mount('portal left', -w / 2 - 0.004, v, w, h, (g, ww, hh, d) => paintMap(g, ww, hh, d, { title: 'TSD', rangeNm: 15 }), { hz: 6, buttons: 0, side: false, top: false, bw: 0.012 });
    mount('portal right', w / 2 + 0.004, v, w, h, (g, ww, hh, d) => paintAdiHsi(g, ww, hh, d, { title: 'PFD' }), { buttons: 0, side: false, top: false, bw: 0.012 });
    mount('ICAW', 0, v - h / 2 - 0.05, 0.12, 0.05, (g, ww, hh, d) => paintJetSystems(g, ww, hh, d, { title: 'ENG', stores }), { hz: 6, buttons: 0, side: false, top: false, bw: 0.01 });
    ufcV = v + h / 2;
  } else if (lay === 'steam') {
    const R = 0.05;
    const v1 = vt - 0.085;
    const v2 = v1 - 0.125;
    panel.ai({ u: 0, v: v1, R: R * 1.12 });
    panel.hi({ u: 0, v: v2, R: R * 0.95 });
    // Three columns inside the gear handle (left) and the caution lamps (right); the engines in a row under them.
    const cu = 0.12;
    panel.asi({ u: -cu, v: v1, R: R * 0.86, min: 0, max: 500, white: [140, 220], green: [180, 420], yellow: [420, 450], red: 450, step: 10, majorStep: 50 });
    panel.round({ u: -cu, v: v2, R: R * 0.82, min: 0, max: 3.6, start: -135, sweep: 270, step: 0.1, major: 0.5, arcs: [[3.2, 3.6, '#e8402a']], labels: [[0, '0'], [1, '1'], [2, '2'], [3, '3']], labelSize: 13, title: 'MACH', value: (s, ac) => (ac.vel ? ac.vel.length() / 340 : 0) });
    panel.alt({ u: cu, v: v1, R: R * 0.86 });
    panel.vsi({ u: cu, v: v2, R: R * 0.82 });
    const rpm = (ac) => clamp(ac.rpm || 0, 0, 1.1);
    const v3 = v2 - 0.105;
    const twins = [
      { title: 'RPM', l: (ac) => rpm(ac) * 100, max: 110, arcs: [[95, 104, '#3ec96a'], [104, 110, '#e8402a']], labels: [[0, '0'], [50, '5'], [100, '10']] },
      { title: 'EGT', l: (ac) => (ac.engineOn ? 300 + rpm(ac) * 520 : 40), max: 900, arcs: [[700, 820, '#3ec96a'], [820, 900, '#e8402a']], labels: [[0, '0'], [400, '4'], [800, '8']] },
      { title: 'FUEL FLOW', l: (ac) => (ac.engineOn ? 3 + rpm(ac) * 37 : 0), max: 45, arcs: [], labels: [[0, '0'], [20, '20'], [40, '40']] },
    ];
    twins.forEach((t, i) => {
      panel.twin({
        u: (i - 1) * cu,
        v: v3,
        R: R * 0.68,
        title: t.title,
        left: { min: 0, max: t.max, arcs: t.arcs, labels: t.labels, title: 'L' },
        right: { min: 0, max: t.max, arcs: t.arcs, labels: t.labels, title: 'R' },
        values: (s, ac, env, out) => {
          out[0] = t.l(ac);
          out[1] = t.l(ac);
        },
      });
    });
    ufcV = vt - 0.06;
  } else if (lay === 'racer') {
    mount('race screen', 0, vt - 0.11, 0.21, 0.15, (g, w, h, d) => paintRacer(g, w, h, d), { buttons: 0, side: false, top: false, bw: 0.016 });
    mount('left MFD', -0.2, vt - 0.14, 0.11, 0.11, (g, w, h, d) => paintAdiHsi(g, w, h, d, { title: 'ATT' }), { buttons: 4 });
    mount('right MFD', 0.2, vt - 0.14, 0.11, 0.11, (g, w, h, d) => paintMap(g, w, h, d, { title: 'NAV', rangeNm: 25 }), { hz: 6, buttons: 4 });
  }

  /* ---- Lamps: the warning panel, right; master caution under the glareshield ---- */
  const lampU = Math.min(uMax - 0.07, 0.33);
  const warn = warningLamps(panel.group, {
    size: [0.05, 0.02],
    masterSize: [0.07, 0.026],
    place: (m, i) => m.position.set(lampU + (i % 2) * 0.054 - 0.027, vt - 0.11 - Math.floor(i / 2) * 0.024, 0.004),
    placeMaster: (m) => m.position.set(-Math.min(uMax - 0.08, 0.32), vt - 0.04, 0.004),
  });
  // Gear handle and its three greens, left; the AP lamp beside the UFC.
  const gu = -Math.min(uMax - 0.08, 0.33);
  const gv = vt - 0.14;
  panel.paint((g, P) => {
    g.fillStyle = '#0c0e11';
    roundRect(g, P.px(gu - 0.03), P.py(gv + 0.07), P.pr(0.06), P.pr(0.15), P.pr(0.006));
    g.fill();
    label(g, P.px(gu), P.py(gv + 0.08), 'LDG GEAR', Math.round(P.pr(0.006)), DIM);
    label(g, P.px(lampU), P.py(vt - 0.085), 'CAUTION', Math.round(P.pr(0.006)), DIM);
    label(g, P.px(0), P.py(vb + 0.02), C.title, Math.round(P.pr(0.009)), TEXT, 'center', 700);
  });
  for (const du of [-0.016, 0, 0.016]) {
    panel.lamp({ u: gu + du, v: gv - 0.06, w: 0.011, h: 0.011, round: true, colour: 0x3ec96a, on: (s, ac) => (ac.gearPos ?? 0) > 0.98 });
  }
  panel.lamp({ u: gu, v: gv - 0.08, w: 0.04, h: 0.013, text: 'UNSAFE', colour: 0xff3b25, on: (s, ac) => (ac.gearPos ?? 0) > 0.02 && (ac.gearPos ?? 0) < 0.98, size: 0.7 });
  panel.lamp({ u: 0.09, v: ufcV, w: 0.03, h: 0.014, text: 'A/P', colour: 0x3ec96a, on: (s, ac, env) => env.autopilot, size: 0.7 });
  const gearHandle = new THREE.Group();
  gearHandle.name = 'gear handle';
  gearHandle.userData.dynamic = true;
  part(gearHandle, new THREE.CylinderGeometry(0.004, 0.004, 0.06, 8), M.metal, 0, 0, 0.03).rotation.x = Math.PI / 2;
  part(gearHandle, new THREE.CylinderGeometry(0.012, 0.012, 0.014, 14), M.rubber, 0, 0, 0.06).rotation.z = Math.PI / 2; // a wheel-shaped knob
  gearHandle.position.set(gu, gv, 0.002);
  gearHandle.userData.v0 = gv;
  panel.group.add(gearHandle);
  panel.finish();

  /* ================================================================ *
   * The HUD (or the helmet's symbology)
   * ================================================================ */
  let hud = null;
  // (None at all in the SR-71: C.noHud.)
  if (!C.noHud) {
    const hmd = !!C.hmd;
    const dist = hmd ? 0.95 : C.racer ? 0.6 : 0.56;
    const wc = hmd ? 0.42 : C.racer ? 0.17 : 0.19;
    const hc = hmd ? 0.34 : C.racer ? 0.15 : 0.17;
    const zH = E.z - dist;
    const top = E.y + hc * (hmd ? 0.4 : 0.32);
    const base = top - hc;
    const geom = { boreY: (top - E.y) / hc, ppd: 1 };
    const hudDisplay = new Display({
      name: hmd ? 'helmet symbology' : 'HUD',
      w: 512,
      h: Math.round((512 * hc) / wc),
      widthM: wc,
      heightM: hc,
      hud: true,
      hz: 12,
      colour: new THREE.Color(0x9dffb4).multiplyScalar(hmd ? 0.75 : 0.95),
      paint: (g, w, h, d) => {
        // The eye this frame: the realistic view sits back and a little lower.
        const real = !!d.realistic;
        const D = dist + (real ? REALISTIC.z : 0);
        const eyeY = E.y + (real ? REALISTIC.y : 0);
        geom.ppd = (w / wc) * D * Math.tan(Math.PI / 180);
        geom.boreY = (top - eyeY) / hc;
        paintHUD(g, w, h, d, { pxPerDeg: () => geom.ppd, boreY: geom.boreY });
      },
    });
    hudDisplay.mesh.position.set(cx, (top + base) / 2, zH + 0.002);
    hudDisplay.mesh.renderOrder = 40;
    // The helmet draws its symbology over everything, the coaming included.
    if (hmd) hudDisplay.material.depthTest = false;
    hudDisplay.userData = geom;
    group.add(hudDisplay.mesh);
    bus.add(hudDisplay);
    displays.push(hudDisplay);
    hud = hudDisplay;
    if (!hmd && C.racer) racerHud(cx, top, base, zH, wc, hc);
    else if (!hmd) {
      // The combiner glass, its frame posts and the projector under it.
      const glass = part(group, new THREE.PlaneGeometry(wc, hc), M.glass, cx, (top + base) / 2, zH, 'HUD combiner');
      glass.material = M.glass.clone();
      glass.material.color.set(0x9fe0b8);
      glass.material.opacity = 0.08;
      glass.castShadow = false;
      glass.renderOrder = 35;
      for (const s of [-1, 1]) {
        part(group, roundedBox(0.012, hc + 0.012, 0.016, 0.004), M.darkMetal, cx + s * (wc / 2 + 0.006), (top + base) / 2, zH, 'HUD frame');
      }
      part(group, roundedBox(wc + 0.024, 0.01, 0.016, 0.004), M.darkMetal, cx, top + 0.006, zH, 'HUD frame');
      // The projector under the combiner, forward of it; its face carries the up-front control: a little
      // screen over a row of keys (the Hornet's UFC, the F-16's ICP and DED).
      const bodyH = Math.max(0.03, base - yGlare);
      const face = zH + 0.016;
      // The racer's: a low fairing the glass stands in, not a box of keys on the coaming.
      part(group, C.racer ? roundedBox(0.2, 0.026, 0.12, 0.012) : roundedBox(0.17, bodyH, 0.19, 0.012), M.darkMetal, cx, yGlare + (C.racer ? 0.013 : bodyH / 2), face - (C.racer ? 0.05 : 0.095), 'HUD body');
      if (C.racer) for (const sd of [-1, 1]) part(group, roundedBox(0.012, bodyH, 0.016, 0.004), M.darkMetal, cx + sd * (wc / 2 + 0.006), yGlare + bodyH / 2, zH, 'HUD frame');
      const keysH = Math.min(0.04, bodyH * 0.45);
      if (!C.racer) part(group, new THREE.PlaneGeometry(0.15, keysH), switchPanelMaterial({ w: 256, h: 80, rows: 1, cols: 5, seed: 3, colour: '#1f2226', labels: ['TACAN', 'ILS', 'IFF', 'D/L', 'BCN'] }), cx, yGlare + 0.006 + keysH / 2, face + 0.001, 'UFC keys');
      if (lay === 'hornet' || lay === 'viper') {
        const uh = Math.max(0.02, bodyH - keysH - 0.016);
        const ufc = new Display({ name: lay === 'viper' ? 'DED' : 'UFC', hz: 4, kind: 'text', w: 512, h: Math.round((512 * uh) / 0.13), widthM: 0.13, heightM: uh, paint: (g, w, h, d) => paintUFC(g, w, h, d, { rows: ufcRows, colour: lay === 'viper' ? '#ffcf5a' : '#3cf27a' }) });
        ufc.mesh.position.set(cx, yGlare + bodyH - 0.006 - uh / 2, face + 0.002);
        group.add(ufc.mesh);
        bus.add(ufc);
        displays.push(ufc);
      }
    }
  }

  /* ================================================================ *
   * What you hold, and the seat
   * ================================================================ */
  const seat = ejectionSeat(M, { width: Math.min(0.5, 2 * xIn - 0.06) });
  seat.position.set(cx, E.y - 0.86, E.z - 0.32);
  group.add(seat);
  let stick;
  if (C.stick === 'side') {
    stick = sideStick(M);
    stick.position.set(cx + xIn + 0.07, yConsole + 0.005, E.z - 0.16);
    // The arm rest it is used from.
    part(group, roundedBox(0.09, 0.05, 0.26, 0.02), M.seat, cx + xIn + 0.07, yConsole + 0.03, E.z + 0.06, 'arm rest');
  } else {
    stick = centreStick(M);
    stick.position.set(cx, yFloor + 0.32, E.z - 0.43);
  }
  stick.userData.dynamic = true;
  group.add(stick);
  const throttle = throttleGrip(M, { twin: C.engines > 1 });
  throttle.position.set(cx - xIn - 0.065, yConsole + 0.004, E.z - 0.12);
  throttle.userData.dynamic = true;
  group.add(throttle);
  // Its slot.
  part(group, new THREE.BoxGeometry(0.02, 0.004, 0.24), M.rubber, cx - xIn - 0.065, yConsole + 0.002, E.z - 0.12);
  // Rudder pedals.
  const pedals = [];
  for (const s of [-1, 1]) {
    const p = part(group, roundedBox(0.09, 0.15, 0.025, 0.01), M.darkMetal, cx + s * 0.13, yFloor + 0.13, zPanel + 0.14, 'rudder pedal');
    p.rotation.x = -0.4;
    p.userData.dynamic = true;
    pedals.push({ mesh: p, side: s, z0: p.position.z });
  }

  /* ================================================================ *
   * The exterior from inside
   * ================================================================ */
  if (model && q0) {
    const inside = (p) => {
      const t = ((p.x) / q.width) ** 2 + ((p.y - q.baseY) / q.height) ** 2 + ((p.z - mid) / half) ** 2;
      return t < 1.15 && p.y > q.baseY - 0.9 / k;
    };
    model.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const glassy = mats.some((m) => m && m.transparent && m.opacity < 0.9 && /glaz|glass/i.test(m.name || ''));
      if (glassy) {
        // Glass casts no shadow: the sun comes in through the canopy.
        o.castShadow = false;
        seeThrough(o, model, inside);
      } else if (/seat/i.test(o.name || '')) seeThrough(o, model, inside);
    });
    // The fuselage runs on under the canopy and bulges up through the tub:
    // from inside, everything of the exterior within the cockpit's box is
    // cut away (the spine behind it, the nose ahead of it, stay).
    const box = new THREE.Box3(
      new THREE.Vector3(-q.width - 0.02 / k, eyeM.y - 1.3 / k, zm(zMeet) - 0.02 / k),
      new THREE.Vector3(q.width + 0.02 / k, q.baseY + q.height + 0.05 / k, q.z1 + 0.05 / k)
    );
    const cut = carveExterior(model, box);
    // A band of paint round the fuselage at the cockpit is cut by the box to a sliver each side of the
    // sill: a thin black line standing in mid-air (the Vanguard). From the seat it is not drawn at all.
    const inv = model.matrixWorld.clone().invert();
    model.traverse((o) => {
      if (!o.isMesh || !/accent/i.test((o.material && o.material.name) || '') || cut.hidden.includes(o)) return;
      const bb = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
      if (bb.intersectsBox(box) && bb.max.z - bb.min.z < 0.5 / k) cut.hidden.push(o);
    });
    group.userData.carved = cut.carved;
    group.userData.viewing = insideOnly(cut.hidden);
  }

  /* ---- Merge what never moves ---- */
  mergeStatic(group, (o) => o === panel.face);

  /* ================================================================ *
   * Live
   * ================================================================ */
  const env = {};
  let t = 0;
  const engines = C.engines;
  const read = (out) => {
    readFlight(lastAc, lastSim, out, engines);
    out.realistic = !!(lastSim && lastSim.settings && lastSim.settings.realisticCockpit);
  };
  let lastAc = null;
  let lastSim = null;
  let painted = false;
  group.userData.update = (dt, ac, weather, sim) => {
    t += dt;
    lastAc = ac;
    lastSim = sim || null;
    cockpitEnv(weather, sim, env);
    warn.update(t, ac, env);
    panel.update(dt, ac, env);
    // The first frame paints every screen, so none is ever seen blank.
    if (!painted) {
      painted = true;
      bus.paintAll(read, env);
    } else bus.update(dt, read, env);
    const light = env.blackout ? 0 : env.power;
    for (const d of displays) if (!d.hud) d.material.emissiveIntensity = light * (0.95 - env.panelLight * 0.35);
    const c = ac.controls || {};
    // Stick: forward and back for pitch, side to side for roll.
    stick.rotation.x = ease(stick.rotation.x, -(c.pitch || 0) * 0.28, 12, dt);
    stick.rotation.z = ease(stick.rotation.z, -(c.roll || 0) * 0.28, 12, dt);
    const thr = clamp(c.throttle || 0, 0, 1);
    throttle.userData.lever.position.z = ease(throttle.userData.lever.position.z, 0.08 - thr * 0.17, 8, dt);
    for (const p of pedals) p.mesh.position.z = p.z0 + (c.yaw || 0) * p.side * 0.04;
    gearHandle.position.y = ease(gearHandle.position.y, gearHandle.userData.v0 + (ac.gearDown ? -0.03 : 0.03), 6, dt);
  };
  group.userData.panel = panel;
  group.userData.panelFace = panel.face;
  group.userData.warnings = warn.lamps;
  group.userData.displays = displays;
  group.userData.bus = bus;
  group.userData.hud = hud;
  group.userData.family = ctx.family === 'racer' ? 'racer' : 'jet';
  group.userData.builder = `jet:${id}`;
  group.userData.canopy = { z0: q.z0, z1: q.z1, width: q.width, height: q.height, baseY: q.baseY, source: q0 ? 'pack' : 'default', rail: railMat.color.getHex(), frame: M.frame.color.getHex() };
  group.userData.eye = E.clone();
  group.userData.controls = { stick, throttle, pedals };
  // The canopy as built, for what is moulded onto it later (features/cockpit-rooms).
  group.userData.canopyRoom = { cx, ySill, yGlare, zPanel, zLip, zMeet, zFront, zBack, railZ0, railZ1, railR: C.racer ? 0.013 : 0.022, rim, glassHalf, canopyAt, bowZ: C.bow ? E.z - C.bow : null };
  return group;
}

/* ------------------------------------------------------------------ *
 * The Nightjar: a two-seat flight deck under four flat panes
 * ------------------------------------------------------------------ */

/** The pack's flight-deck glass, by name, as model-space polygons. */
const NIGHTJAR_GLASS = {
  'windshield left': [[-0.76, 0.4, -5.37], [0, 0.44, -5.56], [0, 0.79, -4.67], [-0.91, 0.64, -4.55]],
  'windshield right': [[0, 0.44, -5.56], [0.76, 0.4, -5.37], [0.91, 0.64, -4.55], [0, 0.79, -4.67]],
  'left side glass': [[-0.76, 0.4, -5.37], [-0.91, 0.64, -4.55], [-0.82, 0.62, -3.96], [-0.86, 0.43, -4.26]],
  'right side glass': [[0.76, 0.4, -5.37], [0.86, 0.43, -4.26], [0.82, 0.62, -3.96], [0.91, 0.64, -4.55]],
};

function buildBomber(ctx, C, id) {
  const { model, space } = ctx;
  const group = new THREE.Group();
  group.name = 'cockpit';
  const M = cockpitMaterials(C.palette);
  M.glare.color.multiplyScalar(0.6);
  const E = new THREE.Vector3(...TRAINER_EYE);
  const L = (p) => space.toLocal(p, new THREE.Vector3());
  const cx = L([0, 0, 0]).x;
  const panes = {};
  for (const [n, pts] of Object.entries(NIGHTJAR_GLASS)) panes[n] = pts.map(L);
  const wl = panes['windshield left'];
  const wr = panes['windshield right'];
  const sl = panes['left side glass'];
  const sr = panes['right side glass'];
  // Key points.
  const ctrBot = wl[1]; // centre post, bottom
  const ctrTop = wl[2];
  const cornerBotL = wl[0];
  const cornerTopL = wl[3];
  const yFloor = E.y - 1.1;
  const zBackWall = Math.max(sl[2].z, sr[2].z) + 0.35;
  const halfIn = Math.abs(sl[3].x - cx) - 0.02;
  const mirror = (v) => new THREE.Vector3(2 * cx - v.x, v.y, v.z);

  /* ---- Frames along every pane edge ---- */
  const frameEdges = [
    [wl[0], wl[1]], [wr[0], wr[1]], [wl[1], wl[2]], [wl[2], wl[3]], [wr[2], wr[3]], [wl[3], wl[0]], [wr[3], wr[1]],
    [sl[0], sl[3]], [sl[3], sl[2]], [sl[2], sl[1]], [sr[0], sr[1]], [sr[1], sr[2]], [sr[2], sr[3]],
  ];
  const inward = (v, amt = 0.02) => new THREE.Vector3(lerp(v.x, cx, amt / Math.max(0.2, Math.abs(v.x - cx) + 0.2)), v.y - amt * 0.6, v.z + amt * 0.4);
  for (const [a, b] of frameEdges) {
    part(group, tubeAlong([inward(a), inward(b)], 0.018, 2, 8), M.frame, 0, 0, 0, 'window frame');
  }
  /* ---- The ceiling: from the windscreen's top frame up to a flat 16 cm over the eye (never closer than the
   * camera's near plane can take), back to the bulkhead. */
  const yRoof = Math.max(E.y + 0.16, ctrTop.y - 0.05);
  const front = [];
  const midL = [];
  const rear = [];
  const nRoof = 8;
  const zMidRoof = E.z - 0.05;
  for (let i = 0; i <= nRoof; i++) {
    const f = i / nRoof; // left corner -> centre -> right corner
    const a = f <= 0.5 ? cornerTopL.clone().lerp(ctrTop, f * 2) : ctrTop.clone().lerp(mirror(cornerTopL), (f - 0.5) * 2);
    a.y -= 0.025;
    front.push(a);
    midL.push(new THREE.Vector3(a.x, yRoof, Math.max(a.z + 0.05, zMidRoof)));
    rear.push(new THREE.Vector3(a.x, yRoof, zBackWall));
  }
  part(group, loft(front, midL, false), M.trim, 0, 0, 0, 'ceiling');
  part(group, loft(midL, rear, false), M.trim, 0, 0, 0, 'ceiling');
  /* The brow. The panes rake back to a top edge a hand's width over the eyes and nearly above them, so the
   * deck read as open-topped: two posts and sky (the owner's sweep). The headliner comes forward inside the
   * glass, deepest at the centre post and none at the corners, to a padded edge: a roof ahead of the head. */
  {
    const brow = front.map((a, i) => {
      const f = i / nRoof;
      const bot = f <= 0.5 ? cornerBotL.clone().lerp(ctrBot, f * 2) : ctrBot.clone().lerp(mirror(cornerBotL), (f - 0.5) * 2);
      const v = a.clone().lerp(bot, 0.2 * Math.sqrt(Math.max(0, 1 - Math.abs(2 * f - 1))));
      v.y -= 0.012;
      v.z += 0.01;
      return v;
    });
    part(group, loft(brow, front, false), M.trim, 0, 0, 0, 'brow').material = M.trim;
    part(group, tubeAlong(brow, 0.016, 16, 8), M.frame, 0, 0, 0, 'brow edge');
  }
  const rearTop = new THREE.Vector3(cx, yRoof, zBackWall);
  /* ---- Walls under the side glass, down to the floor, and over it to the ceiling ---- */
  for (const s of [-1, 1]) {
    const side = s < 0 ? sl : [sr[0], sr[3], sr[2], sr[1]];
    const xw = cx + s * (halfIn + 0.02);
    const fb = side[0]; // front-bottom of the side glass
    const rb = side[3]; // rear-bottom
    const rt = side[2]; // rear-top
    const ft = side[1]; // front-top
    const wall = [
      new THREE.Vector3(xw, yFloor, fb.z - 0.2),
      new THREE.Vector3(xw, yFloor, zBackWall),
      new THREE.Vector3(xw, yRoof + 0.01, zBackWall),
      new THREE.Vector3(xw, yRoof + 0.01, rt.z),
      new THREE.Vector3(xw, rt.y, rt.z),
      new THREE.Vector3(xw, rb.y - 0.01, rb.z),
      new THREE.Vector3(xw, fb.y - 0.01, fb.z),
    ];
    part(group, polygon(wall, s < 0), M.trim, 0, 0, 0, 'side wall');
    // Over the side glass, up to the ceiling.
    const ftw = new THREE.Vector3(ft.x, ft.y + 0.005, ft.z);
    const rtw = new THREE.Vector3(rt.x, rt.y + 0.005, rt.z);
    part(group, loft([ftw, rtw], [new THREE.Vector3(ft.x, yRoof + 0.01, ft.z), new THREE.Vector3(xw, yRoof + 0.01, rt.z)], false), M.trim, 0, 0, 0, 'side wall');
    // A console along the wall.
    part(group, roundedBox(0.27, 0.06, 0.9, 0.015), M.panel, xw - s * 0.145, E.y - 0.55, E.z - 0.05, 'side console');
  }
  part(group, new THREE.PlaneGeometry(2 * halfIn + 0.06, zBackWall - (ctrBot.z - 0.3)), M.floor, cx, yFloor, (zBackWall + ctrBot.z - 0.3) / 2, 'floor').rotation.x = -Math.PI / 2;
  part(group, new THREE.PlaneGeometry(2 * halfIn + 0.06, rearTop.y - yFloor), M.trim, cx, (rearTop.y + yFloor) / 2, zBackWall, 'rear wall').rotation.y = Math.PI;
  // A door in the rear wall, to the crew's bunk.
  part(group, roundedBox(0.5, 0.95, 0.03, 0.02), M.panel, cx, yFloor + 0.5, zBackWall - 0.02, 'crew door');

  /* ---- Glareshield along the windscreen's sill, and the panel under it ---- */
  const yG = Math.max(cornerBotL.y, ctrBot.y) - 0.015;
  const glareA = [mirror(cornerBotL), ctrBot, cornerBotL].map((v) => new THREE.Vector3(v.x, yG, v.z + 0.01));
  const zPanel = Math.max(ctrBot.z, cornerBotL.z) + 0.34;
  const glareB = glareA.map((v) => new THREE.Vector3(v.x, yG, zPanel));
  part(group, loft(glareA.reverse(), glareB.reverse(), false), M.glare, 0, 0, 0, 'glareshield');
  const lip = part(group, new THREE.CylinderGeometry(0.03, 0.03, 2 * halfIn, 14), M.glare, cx, yG - 0.025, zPanel + 0.005, 'glareshield lip');
  lip.rotation.z = Math.PI / 2;
  const tilt = -0.18;
  const pTop = yG - 0.035;
  const pBot = E.y - 0.72;
  const pH = (pTop - pBot) / Math.cos(tilt);
  const pW = 2 * halfIn;
  const panel = new GaugePanel({ width: pW, height: pH, colour: C.palette.panel, highContrast: ctx.highContrast });
  panel.group.position.set(cx, (pTop + pBot) / 2, zPanel + 0.03);
  panel.group.rotation.x = tilt;
  group.add(panel.group);
  const bus = new DisplayBus({ hz: 10, maxPerFrame: 2 });
  const displays = [];
  const mount = (name, u, v, w, h, paint, opts = {}) => {
    const d = new Display({ name, w: 512, h: Math.round((512 * h) / w), widthM: w, heightM: h, paint, hz: opts.hz || 0 });
    d.mesh.position.set(u, v, 0.0125); // the glass, in front of the bezel's dark back (bezel at 0.012)
    panel.group.add(d.mesh);
    const bz = bezel(M, w, h, { bw: 0.018, n: 5 });
    bz.position.set(u, v, 0.012);
    panel.group.add(bz);
    bus.add(d);
    displays.push(d);
  };
  // Each seat: an attitude screen in front, a map beside it; engines between.
  const pilotU = E.x - cx;
  const s = 0.17;
  const vS = pH / 2 - s / 2 - 0.05;
  for (const side of [-1, 1]) {
    const u = side * Math.abs(pilotU);
    mount(side < 0 ? 'pilot PFD' : 'copilot PFD', u, vS, s, s, (g, w, h, d) => paintPFD(g, w, h, d, { vs: 120, vmo: 480 }));
    mount(side < 0 ? 'pilot map' : 'copilot map', u - side * 0.2, vS, s * 0.9, s * 0.9, (g, w, h, d) => paintND(g, w, h, d, { rangeNm: 20 }), { hz: 6 });
    // Outboard of each pilot: the systems page (fuel and brakes), if the
    // panel reaches that far.
    const uo = u + side * 0.2;
    if (Math.abs(uo) + s * 0.45 < pW / 2 - 0.02) mount(side < 0 ? 'pilot systems' : 'copilot systems', uo, vS, s * 0.9, s * 0.9, (g, w, h, d) => paintJetSystems(g, w, h, d, { title: 'FUEL' }), { hz: 6 });
  }
  mount('engines', 0, vS - s / 2 - 0.02 - 0.06, 0.14, 0.12, (g, w, h, d) => paintEICAS(g, w, h, d), { hz: 6 });
  const warn = warningLamps(panel.group, {
    size: [0.05, 0.02],
    masterSize: [0.07, 0.026],
    place: (m, i) => m.position.set(-0.11 + (i % 4) * 0.073, -pH / 2 + 0.06 + Math.floor(i / 4) * 0.026, 0.004),
    placeMaster: (m) => m.position.set(0, pH / 2 - 0.03, 0.004),
  });
  panel.lamp({ u: 0.12, v: pH / 2 - 0.03, w: 0.03, h: 0.014, text: 'A/P', colour: 0x3ec96a, on: (ss, ac, env) => env.autopilot, size: 0.7 });
  panel.finish();

  /* ---- Seats, sticks, the throttle quadrant between them ---- */
  const sticks = [];
  for (const side of [-1, 1]) {
    const x = cx + side * Math.abs(E.x - cx);
    const seat = ejectionSeat(M, { width: 0.48 });
    seat.position.set(x, E.y - 0.86, E.z - 0.32);
    group.add(seat);
    const st = centreStick(M);
    // (Between the knees: 0.43 ahead it stood against the panel, the hand at the panel's edge.)
    st.position.set(x, yFloor + 0.32, E.z - 0.3);
    st.userData.dynamic = true;
    group.add(st);
    sticks.push(st);
  }
  part(group, roundedBox(0.24, E.y - 0.5 - yFloor, 0.7, 0.03), M.panel, cx, (E.y - 0.5 + yFloor) / 2, E.z - 0.15, 'centre console');
  const levers = [];
  // Flown like a fighter: the stick in the right hand, the four throttles at the left — on the left console
  // for the left seat, on the centre console for the right (they were only in the middle, so the pilot
  // flew left-handed with the right hand across on the levers).
  for (let i = 0; i < 8; i++) {
    const lv = thrustLever(M, { colour: 0x1d2024 });
    lv.position.set((i < 4 ? cx - halfIn + 0.05 : cx - 0.075) + (i % 4) * 0.05, i < 4 ? E.y - 0.52 : E.y - 0.5, E.z - 0.2);
    lv.userData.dynamic = true;
    group.add(lv);
    levers.push(lv);
  }

  /* ---- The pack's glass, seen from inside ---- */
  if (model) {
    const lo = space.toModel(new THREE.Vector3(cx - halfIn - 0.2, yFloor, ctrBot.z - 0.4));
    const hi = space.toModel(new THREE.Vector3(cx + halfIn + 0.2, ctrTop.y + 0.2, zBackWall + 0.2));
    const inside = (p) => p.x > lo.x && p.x < hi.x && p.y > lo.y && p.y < hi.y && p.z > lo.z && p.z < hi.z;
    model.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && m.transparent && m.opacity < 0.9 && /glaz|glass/i.test(m.name || ''))) {
        o.castShadow = false;
        seeThrough(o, model, inside);
      }
    });
    const cut = carveExterior(model, new THREE.Box3(lo, hi));
    group.userData.carved = cut.carved;
    group.userData.viewing = insideOnly(cut.hidden);
  }
  mergeStatic(group, (o) => o === panel.face);

  const env = {};
  let t = 0;
  let lastAc = null;
  let lastSim = null;
  const read = (out) => readFlight(lastAc, lastSim, out, 4);
  let painted = false;
  group.userData.update = (dt, ac, weather, sim) => {
    t += dt;
    lastAc = ac;
    lastSim = sim || null;
    cockpitEnv(weather, sim, env);
    warn.update(t, ac, env);
    panel.update(dt, ac, env);
    if (!painted) {
      painted = true;
      bus.paintAll(read, env);
    } else bus.update(dt, read, env);
    for (const d of displays) d.material.emissiveIntensity = env.blackout ? 0 : (0.95 - env.panelLight * 0.35) * env.power;
    const c = ac.controls || {};
    for (const st of sticks) {
      st.rotation.x = ease(st.rotation.x, -(c.pitch || 0) * 0.28, 12, dt);
      st.rotation.z = ease(st.rotation.z, -(c.roll || 0) * 0.28, 12, dt);
    }
    const thr = clamp(c.throttle || 0, 0, 1);
    for (const lv of levers) lv.rotation.x = ease(lv.rotation.x, 0.45 - thr * 0.9, 8, dt);
  };
  group.userData.panel = panel;
  group.userData.panelFace = panel.face;
  group.userData.warnings = warn.lamps;
  group.userData.displays = displays;
  group.userData.bus = bus;
  group.userData.family = 'jet';
  group.userData.builder = `jet:${id}`;
  group.userData.eye = E.clone();
  group.userData.controls = { sticks, levers };
  group.userData.stickHand = 'right';
  return group;
}
