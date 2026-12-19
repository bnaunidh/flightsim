/**
 * The helicopters. Glass everywhere: a wrap-round windscreen, doors that are mostly window, chin bubbles at
 * the feet; the panel is a hood over a narrow console so it does not hide them. A cyclic between the knees,
 * a collective at the left hand that rises with power, anti-torque pedals.
 *
 * The room is cut from the machine's own hull (canopy.js interiorShell), as the seat has its glass
 * (seatGlazing below); the Black Hawk and the Chinook sit in a flat-panel deck of their own (deckGlazing).
 * Instruments: the six (gauges.js), dual tach, torque, turbine temperature, fuel, a moving map (displays.js).
 */

import * as THREE from '../../vendor/three.module.js';
import { clamp, lerp } from '../../core/noise.js';
import { leatherTexture } from '../../render/textures.js';
import { glazingOf, interiorShell, windscreenOf, lineAt } from './canopy.js';
import { GaugePanel } from './gauges.js';
import { label, roundRect, DIM, TEXT } from './paint.js';
import { TRAINER_EYE, warningLamps, cockpitEnv, rainMaterial, updateRain, ease } from './common.js';
import { Display, DisplayBus, readFlight, paintMap, paintPFD, paintND, paintEICAS } from './displays.js';
import { cockpitMaterials, roundedBox, tubeAlong, loft, part, bezel, crewSeat, switchPanelMaterial, mergeStatic, carveExterior, insideOnly } from './kit.js';
import { skyhookHull } from '../models/skyhook.js';
import { hull as loftHull } from '../models/civil-kit.js';

const HELI = {
  trim: { head: '#cfd2d4', wall: '#8f969d', low: '#4c535a', floor: '#2b2e32', frame: '#2b2f34' },
  palette: { panel: '#383d43', trim: '#5a6168', glare: '#16181b', seat: '#3b4148', frame: '#2b2f34', floor: '#26292c' },
};

/**
 * Per-type character (.claude/devtools/briefs/cockpit-refs.md):
 *   glass   two screens (PFD + map) in front of the pilot instead of the six round dials
 *   tandem  one seat a row: the Apache's pilot sits alone, high and aft, the gunner ahead and below
 *   deck    a flat-panel flight deck round the eye (deckGlazing)
 */
const HELIS = {
  harrier: { title: 'SKYHOOK H-3', glass: false, tandem: false },
  bell407: { title: 'BELL 407', glass: false, tandem: false },
  r44: { title: 'R44 RAVEN II', glass: false, tandem: false },
  h145: { title: 'H145', glass: true, tandem: false, sw: 0.165, three: true },
  aw139: { title: 'AW139', glass: true, tandem: false, sw: 0.165, three: true },
  uh60: { title: 'UH-60M', glass: true, tandem: false, deck: [1.12, 0.47, 1.2, 0.42, 0.62], frame: 0.034 },
  ch47: { title: 'CH-47F', glass: true, tandem: false, deck: [1.22, 0.46, 1.08, 0.5, 0], frame: 0.04 },
  ah64: { title: 'AH-64E', glass: true, tandem: true, frame: 0.045, canopy: true },
  vh3d: { title: 'VH-3D', glass: false, tandem: false },
};

/**
 * The glass as the seat has it (the owner's round 2: "an open tub: no roof, no posts"). The hulls'
 * windscreens are one bubble from the nose to behind the pilot's head. From the seat it ends at a header a
 * forearm ahead of the eyes, the roof runs back over the head and the door glass starts at the post behind.
 * A tandem canopy is flat panes in a heavy frame: roof panes, side panes down to a sill at the elbow.
 */
function seatGlazing(g, eyeM, k, C) {
  if (C.deck) return deckGlazing(eyeM, C.deck);
  if (C.canopy) return tandemGlazing(eyeM, 1 / k);
  const h = g.hull;
  const ws = windscreenOf(g);
  if (!ws) return g;
  const lines = { ...g.lines };
  const windows = [];
  if (C.tandem) {
    lines.rA = () => 0.42;
    lines.rB = () => 0.62;
    lines.sill = (z) => h.angleAt(z, Math.min(eyeM.y - 0.4 / k, h.topAt(z) - 0.5 / k));
    for (const w of g.windows) {
      const cut = eyeM.z > w.z0 && eyeM.z < w.z1 ? [w.z0, eyeM.z + 0.22 / k, eyeM.z + 0.3 / k, w.z1] : [w.z0, w.z1];
      for (let i = 0; i < cut.length; i += 2) windows.push({ ...w, z0: cut[i], z1: cut[i + 1], from: 'top', to: 'rA' }, { ...w, z0: cut[i], z1: cut[i + 1], from: 'rB', to: 'sill' });
    }
    return { ...g, lines, windows };
  }
  const zH = Math.min(ws.z1, eyeM.z - 0.34 / k);
  // (The R44's door glass ran up to a hand's width from the centreline: no roof over either head.)
  const edge = lines.roofEdge;
  if (edge) lines.roofEdge = (z) => Math.max(0.75, edge(z));
  const zD = zH + 0.08 / k;
  let door = false;
  for (const w of g.windows) {
    if (w === ws) windows.push({ ...w, z1: zH });
    else if (!door && w.z0 >= ws.z1 - 0.02 / k && w.z1 > zD + 0.2 / k) {
      door = true;
      windows.push({ ...w, z0: zD });
    } else windows.push(w);
  }
  return { ...g, lines, windows, ws: { ...ws, z1: zH } };
}

/**
 * A flat-panel flight deck round the eye, for the machines whose real skin has one (the Black Hawk, the
 * Chinook): [half-width, roof over the eye, windscreen foot and header ahead of it, overhead windows out to].
 * A sloping windscreen in a centre pane and two mains between posts, quarter lights, doors with windows,
 * chin windows at the feet, a roof with (the Black Hawk) a window over each pilot. Metres: these fly at 1:1.
 */
function deckGlazing(e, [w, roof, foot, head, brow]) {
  const st = (dz, f, top, nT) => ({ z: e.z + dz, w: w * f, top: e.y + top, bot: e.y - (dz < -foot ? 1 : 1.22), yc: e.y - 0.4, nT, nB: 3.6 });
  const h = loftHull({
    stations: [st(-foot - 0.8, 0.3, -0.7, 2.6), st(-foot - 0.35, 0.78, -0.42, 3), st(-foot, 0.92, -0.26, 4.5), st(-head, 1, roof - 0.04, 4.5), st(-head + 0.08, 1, roof, 4.5), st(2.4, 1, roof, 4.5)],
    radial: 6,
    maxStep: 1,
  });
  const atX = (x) => (z) => {
    const c = h.section(z);
    return Math.asin(Math.min(1, x / c.w) ** (c.nT / 2));
  };
  const atY = (y) => (z) => h.angleAt(z, e.y + y);
  const lines = { pA: atX(0.17), pB: atX(0.23), cA: () => 0.94, cB: () => 1.12, sill: atY(-0.44), oA: atX(0.3), oB: atX(brow), chT: () => 2.02, chB: () => 2.5 };
  const W = (z0, z1, from, to) => ({ z0: e.z + z0, z1: e.z + z1, from, to, side: 'both' });
  const windows = [W(0.04 - foot, -head - 0.03, 'top', 'pA'), W(0.04 - foot, -head - 0.03, 'pB', 'cA'), W(0.12 - foot, -head - 0.03, 'cB', 'sill'), W(0.05 - head, 0.42, 'cB', 'sill'), W(-foot - 0.2, -foot + 0.25, 'chT', 'chB')];
  if (brow) windows.push(W(0.14 - head, 0.04, 'oA', 'oB'), W(0.9, 1.6, 'cB', 'sill'));
  return { source: 'deck', hull: h, lines, windows, ws: W(0.04 - foot, -head, 'top', 'cA') };
}

/**
 * The Apache's back seat (round 2's sweep: the bubble's rails curved away overhead like horns, and
 * straight up was open sky). Its own canopy round the eye, as the real one is: flat panes in a heavy
 * frame, a narrow greenhouse a forearm wider than the shoulders, a glass roof between two roof rails a
 * hand over the helmet, side panes down to a sill at the elbow, the windscreen sloping down ahead over
 * the gunner's canopy. `u`: model units per metre.
 */
function tandemGlazing(e, u) {
  const st = (dz, w, top, nT) => ({ z: e.z + dz * u, w: w * u, top: e.y + top * u, bot: e.y - 1.1 * u, yc: e.y - 0.42 * u, nT, nB: 3.6 });
  const h = loftHull({
    stations: [st(-1.45, 0.34, -0.12, 2.8), st(-0.75, 0.42, 0.06, 3.4), st(-0.36, 0.47, 0.22, 4.2), st(-0.26, 0.48, 0.27, 4.6), st(0.55, 0.48, 0.27, 4.6), st(1.15, 0.42, 0.1, 3.6)],
    radial: 6,
    maxStep: 1,
  });
  const atX = (x) => (z) => {
    const c = h.section(z);
    return Math.asin(Math.min(1, (x * u) / c.w) ** (c.nT / 2));
  };
  const lines = { rT: atX(0.19), rA: atX(0.27), sill: (z) => h.angleAt(z, e.y - 0.4 * u) };
  const W = (z0, z1, from, to) => ({ z0: e.z + z0 * u, z1: e.z + z1 * u, from, to, side: 'both' });
  // The windscreen and its quarter lights, two side panes either side of the post at the shoulder, two roof panes.
  const windows = [W(-1.38, -0.4, 'top', 'rA'), W(-1.0, -0.4, 'rA', 'sill'), W(-0.32, 0.12, 'rA', 'sill'), W(0.18, 0.48, 'rA', 'sill'), W(-0.22, 0.1, 'top', 'rT'), W(0.16, 0.42, 'top', 'rT')];
  return { source: 'canopy', hull: h, lines, windows, ws: W(-1.38, -0.4, 'top', 'rA') };
}

export function buildHeliCockpit(ctx) {
  const { type, model, space } = ctx;
  const id = type && HELIS[type.id] ? type.id : 'harrier';
  const C = HELIS[id];
  const k = space.k;
  // The hull: the model's own, or (the Blender model has none) the same
  // table the civil model is lofted from.
  let glazing = glazingOf(type, model, space);
  if (glazing.source !== 'hull' && type && type.id === 'harrier') {
    const h = skyhookHull();
    glazing = { source: 'hull', hull: h, lines: h.glazing.lines, windows: h.glazing.windows };
  }
  const group = new THREE.Group();
  group.name = 'cockpit';
  const M = cockpitMaterials(HELI.palette);
  M.glare.color.multiplyScalar(0.55); // in full sun under all that glass the hood was a pale slab
  const E = new THREE.Vector3(...TRAINER_EYE);
  const eyeM = space.toModel(E);
  glazing = seatGlazing(glazing, eyeM, k, C);
  const L = (v) => space.toLocal(v, new THREE.Vector3());
  const cx = L([0, 0, 0]).x;
  const pilotX = E.x;
  const copilotX = 2 * cx - E.x;

  /* ================================================================ *
   * The room
   * ================================================================ */
  const ws = glazing.ws || windscreenOf(glazing);
  const wsZ0 = ws ? ws.z0 : eyeM.z - 1.0 / k;
  const lastGlass = Math.max(...glazing.windows.map((w) => w.z1));
  const zFront = Math.max(glazing.hull.zMin + 0.02, wsZ0 - 0.25 / k);
  const zBack = Math.min(lastGlass + 0.3 / k, glazing.hull.zMax - 0.2);
  // The service machines are trimmed dark: no pale headliner in a Black Hawk.
  const army = C.deck || C.tandem;
  const tc = { head: new THREE.Color(army ? '#62686c' : HELI.trim.head), wall: new THREE.Color(army ? '#51575c' : HELI.trim.wall), low: new THREE.Color(army ? '#3a3f44' : HELI.trim.low), floor: new THREE.Color(HELI.trim.floor) };
  const _c = new THREE.Color();
  const colourAt = (p) => {
    const y = (p.y - eyeM.y) * k;
    if (y > 0.14) return _c.copy(tc.wall).lerp(tc.head, clamp((y - 0.14) / 0.06, 0, 1)).clone();
    if (y > -0.45) return _c.copy(tc.low).lerp(tc.wall, clamp((y + 0.45) / 0.06, 0, 1)).clone();
    return _c.copy(tc.floor).lerp(tc.low, clamp((y + 0.75) / 0.08, 0, 1)).clone();
  };
  const fabric = leatherTexture('#9a978f');
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, map: fabric });
  const frameMat = new THREE.MeshStandardMaterial({ color: HELI.trim.frame, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  const capMat = new THREE.MeshStandardMaterial({ color: HELI.trim.low, roughness: 0.85, side: THREE.DoubleSide });
  const rainMat = rainMaterial({ depthTest: true });
  rainMat.side = THREE.DoubleSide;
  const shell = interiorShell(glazing, {
    z0: zFront,
    z1: zBack,
    inset: 0.035 / k,
    frame: (C.frame || 0.03) / k,
    frameZ: (C.frame || 0.03) / k,
    maxStep: 0.08 / k,
    radial: 30,
    colourAt,
    materials: { wall: wallMat, frame: frameMat, glass: rainMat, cap: capMat, back: capMat },
  });
  const ext = space.exteriorGroup();
  ext.add(shell.group);
  group.add(ext);
  shell.group.traverse((o) => {
    if (o.isMesh) {
      o.receiveShadow = true;
      o.castShadow = o.material !== rainMat;
    }
  });

  const halfW = (z, y) => {
    const m = space.toModel([cx, y, z]);
    return shell.halfWidthAt(m.z, m.y) * k;
  };

  /* ================================================================ *
   * The hood and the console
   * ================================================================ */
  // The hood is placed from the pilot, not from a sill: its top a hand's width under the eye line, its face
  // about 0.8 m ahead. (A tandem pilot's panel is under the divider between the canopies, closer and lower:
  // 0.8 m ahead is the gunner's cockpit.)
  const yHood = E.y - (C.tandem ? 0.28 : 0.21);
  const panelZ = E.z - (C.tandem ? 0.45 : 0.8);
  const hoodFront = panelZ - (C.tandem ? 0.12 : 0.3);
  // Wide enough to reach the pilot's seat: the Black Hawk's and the Chinook's
  // pilots sit 55 cm off the centreline under one panel across both seats.
  const hoodW = Math.max(0.3, Math.min(Math.max(0.44, Math.abs(pilotX - cx) + (C.deck ? 0.4 : 0.17)), halfW(panelZ - 0.1, yHood) - 0.04));
  {
    const nx = 18;
    const a = [];
    const b = [];
    for (let i = 0; i <= nx; i++) {
      const f = -1 + (2 * i) / nx;
      const dx = f * hoodW;
      a.push(new THREE.Vector3(cx + dx, yHood - 0.004, hoodFront + 0.08 * f * f));
      b.push(new THREE.Vector3(cx + dx, yHood - 0.01, panelZ + 0.03));
    }
    part(group, loft(a, b, false), M.glare, 0, 0, 0, 'glareshield');
    // Its front and sides, down into the nose, so it reads as a hood.
    const a2 = a.map((v) => new THREE.Vector3(v.x, v.y - 0.16, v.z + 0.02));
    part(group, loft(a, a2, false), M.glare, 0, 0, 0, 'glareshield');
    for (const end of [0, nx]) {
      const top0 = a[end];
      const top1 = b[end];
      part(group, loft([top0, top1], [new THREE.Vector3(top0.x, top0.y - 0.16, top0.z + 0.02), new THREE.Vector3(top1.x, top1.y - 0.2, top1.z)], false), M.glare);
    }
    const lip = part(group, new THREE.CylinderGeometry(0.025, 0.025, 2 * hoodW, 14), M.glare, cx, yHood - 0.03, panelZ + 0.03, 'glareshield lip');
    lip.rotation.z = Math.PI / 2;
  }
  // The panel: a wide band under the hood, then a narrow console to the floor.
  const yFloor = E.y - 1.08;
  const tilt = -0.2;
  const pTop = yHood - 0.04;
  const band = 0.2;
  const conHalf = 0.17;
  const pBot = yFloor + 0.25;
  const outline = [
    [-hoodW + 0.01, 0],
    [hoodW - 0.01, 0],
    [hoodW - 0.03, -band],
    [conHalf, -band - 0.04],
    [conHalf, -(pTop - pBot)],
    [-conHalf, -(pTop - pBot)],
    [-conHalf, -band - 0.04],
    [-hoodW + 0.03, -band],
  ];
  const pH = pTop - pBot;
  const pW = 2 * hoodW;
  const panel = new GaugePanel({ width: pW, height: pH, outline: outline.map(([u, v]) => [u, v + pH / 2]), colour: ctx.highContrast ? '#15181c' : HELI.palette.panel, highContrast: ctx.highContrast });
  panel.group.position.set(cx, pTop - pH / 2, panelZ);
  panel.group.rotation.x = tilt;
  group.add(panel.group);
  const vt = pH / 2;
  // The six in front of the pilot (the glass machines get two screens there instead, below).
  const R = 0.042;
  const sw = C.sw || 0.12; // a glass machine's screen
  // In front of the pilot — but on the panel: pulled inboard until the group fits inside the hood, with a
  // finger's width to spare (the GM's audit: "panel shifted right with a stray MFD").
  const reach = C.glass ? sw + 0.02 : 0.1 + R + 0.015;
  const px0 = clamp(pilotX - cx, -(hoodW - reach), hoodW - reach);
  const row1 = vt - R - 0.04; // clear of the hood's lip
  const row2 = row1 - 2 * R - 0.016;
  // Engine gauges: on the console's head beside the six; on a tandem deck
  // (nothing beside the pilot) in a row under the screens.
  const eng = C.tandem ? [[-0.09, row2 - 0.01], [0, row2 - 0.01], [0.09, row2 - 0.01]] : [[0.04, row1 + 0.002], [0.04, row2 + 0.004], [0.13, row2 + 0.004]];
  const lampX = C.tandem ? 0.2 : 0.11;
  const lampX2 = C.tandem ? 0.3 : 0.21;
  if (!C.glass) panel.asi({ u: px0 - 0.1, v: row1, R, min: 0, max: 160, white: [0, 0], green: [0, 120], yellow: [120, 140], red: 140, step: 10, majorStep: 20 });
  if (!C.glass) panel.ai({ u: px0, v: row1, R });
  if (!C.glass) panel.alt({ u: px0 + 0.1, v: row1, R });
  if (!C.glass) panel.round({ u: px0 - 0.1, v: row2, R: R * 0.9, min: 0, max: 120, start: -135, sweep: 270, step: 5, major: 20, arcs: [[90, 105, '#3ec96a'], [105, 120, '#e8402a']], labels: [[0, '0'], [40, '40'], [80, '80'], [120, '120']], labelSize: 13, title: 'NR / N2', sub: '%', value: (s, ac) => (ac.engineOn ? 100 : clamp((ac.propBlur ?? ac.rpm ?? 0) * 100, 0, 110)) });
  if (!C.glass) panel.hi({ u: px0, v: row2, R });
  if (!C.glass) panel.vsi({ u: px0 + 0.1, v: row2, R: R * 0.9 });
  // Engine: torque and turbine temperature on the console's head.
  if (!C.three) panel.round({ u: eng[0][0], v: eng[0][1], R: R * 0.82, min: 0, max: 120, start: -135, sweep: 270, step: 5, major: 20, arcs: [[0, 100, '#3ec96a'], [100, 120, '#e8402a']], labels: [[0, '0'], [40, '40'], [80, '80'], [120, '120']], labelSize: 13, title: 'TORQUE', sub: '%', value: (s, ac) => (ac.engineOn ? 12 + clamp(ac.controls ? ac.controls.throttle || 0 : 0, 0, 1) * 88 : 0) });
  if (!C.three) panel.round({ u: eng[1][0], v: eng[1][1], R: R * 0.82, min: 0, max: 10, start: -135, sweep: 270, step: 0.5, major: 2, arcs: [[3, 7.4, '#3ec96a'], [7.4, 10, '#e8402a']], labels: [[0, '0'], [2, '2'], [4, '4'], [6, '6'], [8, '8'], [10, '10']], labelSize: 13, title: 'TOT', sub: 'x100°C', value: (s, ac) => (ac.engineOn ? 4 + clamp(ac.controls ? ac.controls.throttle || 0 : 0, 0, 1) * 3 : 0.3) });
  if (!C.three) panel.round({ u: eng[2][0], v: eng[2][1], R: R * 0.7, min: 0, max: 1, start: -60, sweep: 120, step: 0.25, major: 0.5, arcs: [[0, 0.12, '#e8402a']], labels: [[0, 'E'], [0.5, '½'], [1, 'F']], labelSize: 18, title: 'FUEL', value: (s, ac) => (typeof ac.fuelFraction === 'function' ? ac.fuelFraction() : 0.5) });
  // The moving map at the top of the console, and the radios under it.
  const bus = new DisplayBus({ hz: 12, maxPerFrame: 1 });
  const map = new Display({ name: 'map', w: 512, h: 448, widthM: 0.14, heightM: 0.12, paint: (g, w, h, d) => paintMap(g, w, h, d, { title: 'MAP', rangeNm: 5 }) });
  const mapV = vt - band - 0.04 - 0.075; // the top of the console
  map.mesh.position.set(0, mapV, 0.0125);
  panel.group.add(map.mesh);
  const bz = bezel(M, 0.14, 0.12, { bw: 0.014, n: 4, sideButtons: false });
  bz.position.set(0, mapV, 0.012);
  panel.group.add(bz);
  bus.add(map);
  // The glass machines: a PFD and a map in front of the pilot, where the six were.
  const screens = [];
  if (C.glass) {
    const vS = row1 - 0.03;
    const mountS = (name, u, v, paint, hz) => {
      const d = new Display({ name, w: 512, h: 512, widthM: sw, heightM: sw, paint, hz: hz || 0 });
      d.mesh.position.set(u, v, 0.0125);
      d.mesh.receiveShadow = true;
      panel.group.add(d.mesh);
      const bz = bezel(M, sw, sw, { bw: 0.012, n: 4, sideButtons: false });
      bz.position.set(u, v, 0.012);
      panel.group.add(bz);
      bus.add(d);
      screens.push(d);
      if (C.deck) {
        // The other pilot's screens repeat these: the same picture, nothing more painted.
        const r = new THREE.Mesh(d.mesh.geometry, d.mesh.material);
        r.position.set(-u, v, 0.0125);
        r.userData.display = d;
        const b2 = bz.clone();
        b2.position.x = -u;
        panel.group.add(r, b2);
      }
      return d;
    };
    mountS('PFD', px0 - sw / 2 - 0.006, vS, (g, w, h, d) => paintPFD(g, w, h, d, { vs: 0, vmo: 165 }));
    mountS('ND', px0 + sw / 2 + 0.006, vS, (g, w, h, d) => paintND(g, w, h, d, { rangeNm: 10 }), 6);
    if (C.three) mountS('ENG', px0 + sw * 1.5 + 0.018, vS, (g, w, h, d) => paintEICAS(g, w, h, d), 6);
  }
  panel.paint((g, P) => {
    const y0 = mapV - 0.075;
    for (let i = 0; i < 3; i++) {
      const y = y0 - i * 0.045;
      g.fillStyle = '#16191d';
      roundRect(g, P.px(-conHalf + 0.012), P.py(y + 0.018), P.pr(2 * conHalf - 0.024), P.pr(0.036), P.pr(0.004));
      g.fill();
      g.fillStyle = '#05080a';
      g.fillRect(P.px(-0.06), P.py(y + 0.011), P.pr(0.12), P.pr(0.022));
      g.font = `700 ${Math.round(P.pr(0.012))}px "Titillium Web", Arial, sans-serif`;
      g.fillStyle = '#5df08a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(['123.45  121.90', '110.50  113.90', 'XPDR 1200 ALT'][i], P.px(0), P.py(y));
    }
    label(g, P.px(0), P.py(-vt + 0.02), C.title, Math.round(P.pr(0.009)), TEXT, 'center', 700);
  });
  const warn = warningLamps(panel.group, {
    size: [0.044, 0.017],
    masterSize: [0.06, 0.022],
    place: (m, i) => m.position.set(lampX + (i % 2) * 0.047, row1 + 0.03 - Math.floor(i / 2) * 0.021, 0.004),
    placeMaster: (m) => m.position.set(lampX2, row1 + 0.05 - 0.084, 0.004),
  });
  panel.lamp({ u: lampX2, v: row1 - 0.075, w: 0.04, h: 0.015, text: 'HOLD', colour: 0x3ec96a, on: (s, ac, env) => env.autopilot || !!ac.hoverAssist, size: 0.7 });
  panel.finish();

  /* ================================================================ *
   * Cyclic, collective, pedals, seats
   * ================================================================ */
  const metal = M.darkMetal;
  const cyclic = new THREE.Group();
  cyclic.name = 'cyclic';
  cyclic.userData.dynamic = true;
  {
    const top = new THREE.Vector3(0, E.y - 0.47 - (yFloor + 0.02), 0.2);
    part(cyclic, tubeAlong([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, top.y * 0.6, 0.04), top], 0.013, 12, 8), metal, 0, 0, 0, 'cyclic stick');
    const grip = part(cyclic, roundedBox(0.042, 0.12, 0.05, 0.016), M.rubber, top.x, top.y + 0.04, top.z, 'cyclic grip');
    grip.rotation.x = 0.35;
    part(cyclic, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), M.red, top.x, top.y + 0.1, top.z + 0.01);
    part(cyclic, new THREE.CylinderGeometry(0.06, 0.07, 0.04, 12), M.rubber, 0, 0.02, 0, 'cyclic boot');
  }
  cyclic.position.set(pilotX, yFloor + 0.02, E.z - (C.tandem ? 0.3 : 0.55));
  group.add(cyclic);
  // Collective: hinged by the seat, its grip forward at the left hand.
  // (Clear of the door: in the R44's narrow cabin the lever stood in the door card and the forearm went through it.)
  const colX = pilotX - clamp(halfW(E.z + 0.08, yFloor + 0.3) - Math.abs(pilotX - cx) - 0.12, 0.2, 0.27);
  const collective = new THREE.Group();
  collective.name = 'collective';
  collective.userData.dynamic = true;
  {
    const len = 0.5;
    part(collective, new THREE.BoxGeometry(0.03, 0.035, len), metal, 0, 0, -len / 2, 'collective lever');
    const grip = part(collective, new THREE.CylinderGeometry(0.02, 0.02, 0.13, 12), M.rubber, 0, 0, -len - 0.04, 'throttle twist grip');
    grip.rotation.x = Math.PI / 2;
    part(collective, roundedBox(0.05, 0.04, 0.05, 0.01), M.panel, 0, 0.025, -len + 0.03, 'collective switch box');
  }
  collective.position.set(colX, yFloor + 0.3, E.z + 0.08);
  group.add(collective);
  part(group, roundedBox(0.08, 0.3, 0.12, 0.02), M.trim, colX, yFloor + 0.15, E.z + 0.08, 'collective base');
  const seatsX = C.tandem ? [pilotX] : [pilotX, copilotX];
  const pedals = [];
  for (const x of seatsX) {
    for (const s of [-1, 1]) {
      const p = part(group, roundedBox(0.075, 0.13, 0.022, 0.008), M.darkMetal, x + s * (C.tandem ? 0.22 : 0.1), yFloor + 0.17, panelZ + 0.12, 'anti-torque pedal');
      p.rotation.x = -0.5;
      p.userData.dynamic = true;
      pedals.push({ mesh: p, side: s, z0: p.position.z });
    }
  }
  for (const x of seatsX) {
    const seat = crewSeat(M, { width: 0.46, headrest: x !== pilotX, back: x === pilotX ? 0.48 : 0.62 });
    seat.position.set(x, E.y - 0.92, E.z - 0.22);
    group.add(seat);
  }
  // The Chinook: the companionway door to the cabin, in the bulkhead behind the seats.
  if (C.deck && !C.deck[4]) {
    const zb = L([0, 0, zBack]).z - 0.03;
    part(group, roundedBox(0.62, 1.3, 0.03, 0.03), M.panel, cx, yFloor + 0.67, zb, 'cabin door');
    part(group, roundedBox(0.3, 0.2, 0.02, 0.02), M.glass, cx, yFloor + 1.02, zb - 0.012, 'cabin door window');
    part(group, roundedBox(0.03, 0.12, 0.03, 0.01), M.metal, cx + 0.24, yFloor + 0.7, zb - 0.025, 'cabin door handle');
  }
  // The rear bench against the bulkhead behind the doors.
  if (!C.tandem) part(group, roundedBox(Math.min(1.2, 2 * halfW(E.z + 0.9, E.y - 0.6) - 0.1), 0.12, 0.45, 0.04), M.seat, cx, yFloor + 0.4, E.z + 0.95, 'rear bench');
  // Overhead: a strip of breakers and the rotor brake handle (not the Apache's: glass over the head).
  if (!C.tandem) {
    const zO = (ws ? L(shell.insetPoint(ws.z1, 0)).z : E.z - 0.4) + 0.12;
    const yO = L(shell.insetPoint(space.toModel(new THREE.Vector3(cx, E.y, zO)).z, 0)).y - 0.05;
    part(group, new THREE.PlaneGeometry(0.28, 0.42), (group.userData.printed = { top: switchPanelMaterial({ w: 256, h: 384, rows: 6, cols: 4, seed: 61, colour: HELI.palette.panel, labels: ['GEN', 'BATT', 'FUEL VALVE', 'HYD', 'ROTOR BRK', 'START', 'NAV', 'LDG LT'] }) }).top, cx, yO, zO + 0.24, 'overhead console').rotation.x = Math.PI / 2;
    part(group, roundedBox(0.3, 0.04, 0.44, 0.015), M.panel, cx, yO + 0.022, zO + 0.24);
  }
  // A wet compass on the centre post.
  let compassCard = null;
  if (ws) {
    const top = L(shell.insetPoint(ws.z1 - 0.04 / k, 0));
    part(group, roundedBox(0.07, 0.05, 0.06, 0.01), M.darkMetal, cx, top.y - 0.045, top.z + 0.03, 'compass');
    // On a bracket up into the header (in the Apache's framed canopy it hung a hand under the bow, the sky between).
    part(group, new THREE.BoxGeometry(0.03, 0.07, 0.025), M.darkMetal, cx, top.y + 0.005, top.z + 0.02, 'compass bracket');
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#121417';
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#f0f0f0';
    g.font = '700 30px "Titillium Web", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 30) g.fillText(d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10), ((360 - d) / 360) * 512, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    compassCard = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 32, 1, true), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 }));
    compassCard.position.set(cx, top.y - 0.045, top.z + 0.064);
    compassCard.userData.dynamic = true;
    group.add(compassCard);
  }

  // The outside model's own cabin (seats, screens, trim): from inside, what is within the room is cut away.
  if (model) {
    const top = L(shell.insetPoint(space.toModel(new THREE.Vector3(cx, E.y, E.z)).z, 0)).y + 0.15;
    const half = halfW(E.z, E.y - 0.3) + 0.25;
    const lo = space.toModel(new THREE.Vector3(cx - half, yFloor - 0.3, L([0, 0, zFront]).z - 0.05));
    const hi = space.toModel(new THREE.Vector3(cx + half, top, L([0, 0, zBack]).z));
    const cut = carveExterior(model, new THREE.Box3(lo.clone().min(hi), lo.clone().max(hi)), (o) => /rotor|blade/i.test(o.name || ''));
    group.userData.carved = cut.carved;
    group.userData.viewing = insideOnly(cut.hidden.filter((o) => !/rotor|blade/i.test(o.name || '')));
  }
  mergeStatic(group, (o) => o === panel.face || o.parent === shell.group);

  /* ================================================================ *
   * Live
   * ================================================================ */
  const env = {};
  let t = 0;
  let lastAc = null;
  let lastSim = null;
  let painted = false;
  const read = (out) => readFlight(lastAc, lastSim, out, C.three ? 2 : 1);
  const glassMeshes = shell.meshes.glass ? [shell.meshes.glass] : [];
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
    for (const d of [map, ...screens]) d.material.emissiveIntensity = env.blackout ? 0 : (0.95 - env.panelLight * 0.35) * env.power;
    const c = ac.controls || {};
    cyclic.rotation.x = ease(cyclic.rotation.x, -(c.pitch || 0) * 0.22, 12, dt);
    cyclic.rotation.z = ease(cyclic.rotation.z, -(c.roll || 0) * 0.22, 12, dt);
    // The collective rises with the lever (on this machine, the throttle).
    collective.rotation.x = ease(collective.rotation.x, 0.05 + clamp(c.throttle || 0, 0, 1) * 0.32, 10, dt);
    for (const p of pedals) p.mesh.position.z = p.z0 + (c.yaw || 0) * p.side * 0.04;
    if (compassCard) {
      const want = (-(ac.heading || 0) * Math.PI) / 180;
      let d = want - compassCard.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      compassCard.rotation.y += d * clamp(dt * 2.5, 0, 1);
    }
    updateRain(rainMat, glassMeshes, t, ac, weather);
  };
  group.userData.panel = panel;
  group.userData.panelFace = panel.face;
  group.userData.warnings = warn.lamps;
  group.userData.displays = [map, ...screens];
  group.userData.bus = bus;
  group.userData.family = 'heli';
  group.userData.builder = `heli:${id}`;
  group.userData.character = { glass: C.glass, tandem: C.tandem };
  // The tandem pilot's panel is low under the divider: the view looks down to it.
  if (C.tandem) group.userData.viewPitchDeg = 20;
  group.userData.glazing = { source: glazing.source, windows: shell.openings.length };
  group.userData.shell = shell;
  group.userData.eye = E.clone();
  group.userData.controls = { cyclic, collective, pedals };
  // Where the door glass ends beside the pilot: the door card stops under it.
  const dw = shell.openings.find((w) => eyeM.z > w.z0 && eyeM.z < w.z1 && w.from !== 'top' && w.to !== 'oB');
  const doorTop = dw ? L(shell.insetPoint(eyeM.z, Math.max(lineAt(glazing, dw.from, eyeM.z), lineAt(glazing, dw.to, eyeM.z)))).y - 0.05 : E.y - 0.3;
  group.userData.layout = { E, cx, halfW, panelZ, yFloor, trim: HELI.trim, tandem: C.tandem, doorTop };
  return group;
}
