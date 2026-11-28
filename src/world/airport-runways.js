/**
 * What an international airport has that no other field does, drawn: the
 * parallel runway with its shoulders, lights and PAPI, taxiway B's
 * and the links' paint and lights, the rapid exits, the holding positions
 * and their stop bars, and the cargo and general-aviation aprons' stands and
 * the cargo shed.
 *
 * WHERE THINGS GO is airport-layout.js's (the INTERNATIONAL part of its
 * header): `extraRunways`, `taxiways`, `links`, `rapidExits`, `holds`,
 * `aprons`. The rectangles of paving (taxiway B, the links, the aprons) are
 * in the layout's `pavement`, so airport.js has already laid them with the
 * rest, lit their edges blue and put up the red signs; the runway numbers
 * and letters are in its one runway-numbers mesh. This file draws what is
 * left, and is fetched only at a field that has any of it (airport.js, the
 * end of its constructor) — never at first load, never on Kestrel.
 *
 * WHAT IT COSTS: eight draw calls at most. The runway (the main runway's own
 * material), one mesh of shoulder, one of slanted paving, one of paint, one
 * of structures; the light fixtures as one InstancedMesh and their halos as
 * up to three Points, all hung under the airport's own lights so they come
 * on and go off with them. Every light is STEADY: nothing here flashes.
 */

import * as THREE from '../vendor/three.module.js';
import { addObstacleAt } from './terrain.js';
import { Batch, glowPoints, settle, trs } from './airport-kit.js';
import { papiFor } from './navfield.js';

const PAVE_TILE = 20;
const YELLOW = 0xd9c02a;
const GREEN = 0x35e06a;
const AMBER = 0xffb347;
const WHITE = 0xfff4de;

/** Points every `step` metres along a polyline of [x, z], starting `offset` in. */
function along(pts, step, offset = 0) {
  const out = [];
  let d = offset;
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    while (d <= run + L) {
      const t = (d - run) / L;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      d += step;
    }
    run += L;
  }
  return out;
}

/** [a, b] with the gaps cut out of it. */
function cut(a, b, gaps) {
  let segs = [[a, b]];
  for (const [g0, g1] of gaps) {
    const next = [];
    for (const [s0, s1] of segs) {
      if (g1 <= s0 || g0 >= s1) next.push([s0, s1]);
      else {
        if (g0 > s0) next.push([s0, g0]);
        if (g1 < s1) next.push([g1, s1]);
      }
    }
    segs = next;
  }
  return segs.filter(([s0, s1]) => s1 - s0 > 1);
}

/**
 * The paint and the lights, as numbers: pure, so the node check reads what
 * is drawn.
 *   { lines: [{ kind, pts, w }], holds, lights: [{ x, z, hex, r, inset?, y? }] }
 * `holds` are the layout's own. A light with `r` >= 0.4 is a runway light.
 */
export function extrasPlan(lay) {
  const out = { lines: [], holds: lay.holds || [], lights: [] };
  const F = lay.frame;
  if (!F) return out;
  const light = (x, z, hex, r = 0.16, inset = true, y = 0.12) => out.lights.push({ x, z, hex, r, inset, y });
  const W = 0.45;
  const main = lay.runway;
  const hw = main.halfWidth;

  /* ---- the parallel runway's lights: as the main runway's own ---- */
  for (const q of lay.extraRunways) {
    for (let d = -q.length / 2; d <= q.length / 2 + 1; d += 60) {
      for (const e of [-q.halfWidth - 1.5, q.halfWidth + 1.5]) light(q.cx + d, q.cz + e, d > q.length / 2 - 300 ? AMBER : WHITE, 0.42, false, 0.45);
    }
    for (let i = -2; i <= 2; i++) {
      light(q.cx - q.length / 2 - 2, q.cz + i * 7, 0x2bff6a, 0.42, false, 0.45);
      light(q.cx + q.length / 2 + 2, q.cz + i * 7, 0xff3b30, 0.42, false, 0.45);
    }
    // The lead-in, short of the 09 end.
    for (let i = 1; i <= 8; i++) light(q.cx - q.length / 2 - i * 60, q.cz, 0xffffff, 0.42, false, 0.6);
  }

  /* ---- taxiway B: centreline and edges, off the crosswind runway and open at the links ---- */
  for (const t of lay.taxiways) {
    if (t === lay.taxiway) continue;
    const th = t.width / 2;
    const x = t.crossing;
    const rw = x ? [[x.u0 - 1.5, x.u1 + 1.5]] : [];
    for (const [a, b] of cut(t.u0 + 2, t.u1 - 2, rw)) {
      const pts = [[F.x(a), F.z(t.w)], [F.x(b), F.z(t.w)]];
      out.lines.push({ kind: 'centre', pts, w: W, on: t.id });
      for (const [px, pz] of along(pts, 15, 4)) light(px, pz, GREEN);
    }
    for (const e of [-1, 1]) {
      // The edge nearer the main runway (e +1) opens at the links from it; the other at the links on to the parallel.
      const gaps = rw.concat(lay.links.filter((l) => (e > 0 ? l.from === 'main' : l.from !== 'main')).map((l) => [l.u - th - 0.5, l.u + th + 0.5]));
      for (const [a, b] of cut(t.u0 + 0.6, t.u1 - 0.6, gaps)) {
        for (const d of [-0.2, 0.2]) {
          const w = t.w + e * (th - 0.6) + d;
          out.lines.push({ kind: 'edge', pts: [[F.x(a), F.z(w)], [F.x(b), F.z(w)]], w: 0.15, on: t.id });
        }
      }
    }
  }

  /* ---- the links: a straight centreline from runway edge to taxiway centre, and their edges ---- */
  const B = lay.taxiways.find((t) => t !== lay.taxiway);
  for (const l of lay.links) {
    if (!B) break;
    const th = B.width / 2;
    const q = lay.extraRunways[0];
    // From the edge of the runway it meets to B's centreline.
    const wRun = l.from === 'main' ? -hw : -(Math.abs(q.cz - main.cz) - q.halfWidth);
    const pts = [[F.x(l.u), F.z(wRun)], [F.x(l.u), F.z(B.w)]];
    out.lines.push({ kind: 'centre', pts, w: W, on: l.id });
    let k = 0;
    for (const [px, pz] of along(pts, 7.5, 2)) light(px, pz, k++ % 2 ? 0xffd23a : GREEN);
    const wEdge = B.w + (l.from === 'main' ? th : -th);
    const wIn = wRun + (l.from === 'main' ? -3 : 3);
    for (const e of [-1, 1]) {
      for (const d of [0, 0.4]) {
        const u = l.u + e * (th - 0.6 - d);
        out.lines.push({ kind: 'edge', pts: [[F.x(u), F.z(wIn)], [F.x(u), F.z(wEdge)]], w: 0.15, on: l.id });
      }
    }
  }

  /* ---- the rapid exits: the centreline, lit green and yellow by turns (an exit) ---- */
  for (const e of lay.rapidExits) {
    out.lines.push({ kind: 'centre', pts: e.line, w: W, on: e.id });
    let k = 0;
    for (const [px, pz] of along(e.line, 7.5, 2)) light(px, pz, k++ % 2 ? 0xffd23a : GREEN);
    // Its two edges, a single line each.
    const p = e.poly;
    out.lines.push({ kind: 'edge', pts: [p[0], p[3]], w: 0.15, on: e.id });
    out.lines.push({ kind: 'edge', pts: [p[1], p[2]], w: 0.15, on: e.id });
  }

  /* ---- stop bars: a row of red across every holding position, on the taxiway side of it ---- */
  for (const h of out.holds) {
    for (let d = -h.half + 0.5; d <= h.half - 0.49; d += 3) light(h.x + h.ax * d - h.nx * 2.2, h.z + h.az * d - h.nz * 2.2, 0xff2a1a, 0.22, false, 0.3);
  }

  /* ---- the other aprons' stands: a lead-in line and a stop bar each ---- */
  for (const a of lay.aprons) {
    for (const s of a.stands) {
      const back = F.z(a.w0 + 6);
      out.lines.push({ kind: 'stand', pts: [[s.noseX, back], [s.noseX, s.noseZ]], w: 0.3, on: s.id });
      out.lines.push({ kind: 'stop', pts: [[s.noseX - 3, F.z(s.noseW - 3)], [s.noseX + 3, F.z(s.noseW - 3)]], w: 0.5, on: s.id });
    }
    // The taxi lane along the front of the apron.
    out.lines.push({ kind: 'lane', pts: [[F.x(a.u0 + 4), F.z(a.w0 + 6)], [F.x(a.u1 - 4), F.z(a.w0 + 6)]], w: 0.3, on: a.id });
  }
  return out;
}

/** World-metre UVs, so the asphalt reads the same size as the rest of the field's. */
function worldUv(mesh) {
  const uv = mesh.geometry.attributes.uv;
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / PAVE_TILE, p.getZ(i) / PAVE_TILE);
  mesh.geometry.deleteAttribute('color');
  return mesh;
}

/**
 * Draw it, into the airport's own group. `airport` is airport.js's Airport,
 * already built. Returns the group (null if the world has moved on, or this
 * field has nothing of the kind).
 */
export function build(airport) {
  const lay = airport.layout;
  if (!airport.group || !airport.group.parent || !lay || !lay.frame) return null;
  const F = lay.frame;
  const E = lay.elev;
  const g = new THREE.Group();
  g.name = 'airport-runways';
  const plan = extrasPlan(lay);

  /* ---- the parallel runway: the main runway's material, shoulders under it ---- */
  const shoulders = new Batch();
  for (const q of lay.extraRunways) {
    const geo = new THREE.PlaneGeometry(q.halfWidth * 2, q.length);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, airport.runwayMat);
    m.rotation.y = Math.PI / 2;
    m.position.set(q.cx, E + 0.06, q.cz);
    m.receiveShadow = true;
    m.name = `runway-${q.id}`;
    g.add(m);
    shoulders.flat(q.length + 40, q.halfWidth * 2 + 28, q.cx, E + 0.02, q.cz, 0xffffff);
  }
  const sh = shoulders.mesh(airport.shoulderMat, { cast: false, name: 'shoulders-more' });
  if (sh) g.add(worldUv(sh));

  /* ---- the rapid exits: slanted paving, in the taxiways' own material ---- */
  const pave = airport.group.getObjectByName('pavement');
  if (pave && lay.rapidExits.length) {
    const b = new Batch();
    for (const e of lay.rapidExits) {
      const [p0, p1, p2, p3] = e.poly.map(([x, z]) => [x, E + 0.05, z]);
      // Wound to face up whichever side of the runway the field is on.
      const up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]) > 0;
      if (up) b.quad(p0, p1, p2, p3, [0, 0, 1, 1], 0xffffff);
      else b.quad(p3, p2, p1, p0, [0, 0, 1, 1], 0xffffff);
    }
    const m = b.mesh(pave.material, { cast: false, name: 'rapid-exits' });
    if (m) g.add(worldUv(m));
  }

  /* ---- paint ---- */
  const paint = new Batch();
  const Y = E + 0.075;
  for (const ln of plan.lines) paint.strip(ln.pts, ln.w, Y, ln.kind === 'stop' ? 0xf2f2ee : YELLOW);
  // The holding positions: two solid lines on the taxiway side, two dashed on the runway's (as airport.js paints the connectors').
  for (const h of plan.holds) {
    const L = (o, a0, a1) => paint.strip([[h.x + h.ax * a0 + h.nx * o, h.z + h.az * a0 + h.nz * o], [h.x + h.ax * a1 + h.nx * o, h.z + h.az * a1 + h.nz * o]], 0.3, Y + 0.001, YELLOW);
    for (const k of [0, 1]) L(-(0.8 + k * 0.9), -h.half, h.half);
    for (const k of [0, 1]) for (let d = -h.half; d < h.half - 0.6; d += 2.0) L(0.8 + k * 0.9, d, d + 1.1);
  }
  const pm = paint.mesh(airport.mats.paint, { cast: false, name: 'paint-more' });
  if (pm) g.add(pm);

  /* ---- the cargo shed, and the parallel runway's PAPI boxes ---- */
  const vc = new Batch();
  for (const a of lay.aprons) {
    const s = a.shed;
    if (!s) continue;
    const r = s.rect;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    vc.box(w, s.H, d, cx, E + s.H / 2, cz, 0xc9ced2);
    vc.box(w + 1.6, 0.6, d + 1.6, cx, E + s.H + 0.3, cz, 0x7d858c);
    vc.box(w, 1.5, d, cx, E - 0.74, cz, 0xb4b6b0);
    // The loading doors along the apron side, and a canopy over them.
    const front = F.z(s.w0);
    const out = Math.sign(front - cz) || -1;
    for (let u = r.x0 + 14; u < r.x1 - 10; u += 22) vc.box(12, 7, 0.4, u, E + 3.5, front + out * 0.1, 0x47525c);
    vc.box(w - 8, 0.4, 6, cx, E + 8.2, front + out * 3, 0x8b949c);
    addObstacleAt(cx, cz, w + 1, d + 1, E, s.H + 1.5, 'You flew into the cargo shed');
  }
  const papis = [];
  for (const q of lay.extraRunways) {
    // Abreast the aiming point, on the grass on the side away from the main runway.
    const away = Math.sign(q.cz - lay.runway.cz) || 1;
    const px = q.cx - q.length / 2 + 200;
    const f = { cx: q.cx, cz: q.cz, elev: E, length: q.length, halfWidth: q.halfWidth, dir: 1 };
    const lights = [];
    for (let i = 0; i < 4; i++) {
      const pz = q.cz + away * (q.halfWidth + 15 + i * 6);
      vc.box(2.4, 1.5, 1.6, px, E + 0.75, pz, 0x2a2d33);
      lights.push([px - 1.3, E + 0.85, pz]);
    }
    papis.push({ f, lights });
  }
  const vm = vc.mesh(airport.mats.vc, { name: 'structures-more' });
  if (vm) g.add(vm);

  /* ---- lights: under the airport's own, so they are lit when it is ---- */
  const fix = plan.lights;
  if (fix.length && airport.runwayLights && airport.glowGroup) {
    const inst = new THREE.InstancedMesh(airport.runwayLights.geometry, airport.runwayLights.material, fix.length);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    const sets = { big: [[], []], small: [[], []], tiny: [[], []] };
    fix.forEach((p, i) => {
      trs(p.x, E + p.y, p.z, 0, p.r, p.r, p.r, m4);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, col.set(p.hex));
      const s = p.inset ? sets.tiny : p.r < 0.4 ? sets.small : sets.big;
      s[0].push(p.x, E + p.y, p.z);
      s[1].push(col.r, col.g, col.b);
    });
    settle(inst);
    inst.name = 'lights-more';
    airport.runwayLights.add(inst);
    for (const [k, size, opacity] of [['big', 7, 0.85], ['small', 2.6, 0.9], ['tiny', 1.1, 0.95]]) {
      if (!sets[k][0].length) continue;
      const pts = glowPoints(sets[k][0], sets[k][1], size, { opacity, name: `glow-more-${k}` });
      pts.frustumCulled = true;
      airport.glowGroup.add(pts);
    }
  }

  /* ---- the parallel runway's PAPI: lit for whoever is on its approach ---- */
  if (papis.length) {
    const n = papis.length * 4;
    const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.62, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    lens.frustumCulled = false;
    lens.name = 'papi-more';
    const pos = [];
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color(0xff2d20);
    papis.forEach((p, k) => p.lights.forEach(([x, y, z], i) => {
      trs(x, y, z, -Math.PI / 2, 1, 1, 1, m4);
      lens.setMatrixAt(k * 4 + i, m4);
      lens.setColorAt(k * 4 + i, c);
      pos.push(x, y, z);
    }));
    g.add(settle(lens));
    const glows = glowPoints(pos, new Array(n * 3).fill(1), 6, { opacity: 0.5, name: 'papi-more-glow' });
    glows.frustumCulled = true;
    g.add(glows);
    /*
     * airport.updatePapi() is asked once a frame for the main runway's lights
     * and the HUD's hint (main.js). Asked the same question here: these four
     * are set from the same glide angle (navfield.js papiFor, the main
     * runway's own numbers), and the hint is this runway's when it is the one
     * the aeroplane is lined up with.
     */
    const own = airport.updatePapi.bind(airport);
    const last = papis.map(() => -1);
    airport.updatePapi = (pos3) => {
      let hint = own(pos3);
      const gc = glows.geometry.attributes.color;
      papis.forEach((p, k) => {
        const r = papiFor(p.f, pos3);
        const mine = Math.abs(pos3.z - p.f.cz) < Math.abs(pos3.z - lay.runway.cz);
        if (mine && r.approaching) hint = r.hint;
        if (r.whites === last[k]) return;
        last[k] = r.whites;
        for (let i = 0; i < 4; i++) {
          c.setHex(i < r.whites ? 0xffffff : 0xff2d20);
          lens.setColorAt(k * 4 + i, c);
          gc.setXYZ(k * 4 + i, c.r, c.g, c.b);
        }
        lens.instanceColor.needsUpdate = true;
        gc.needsUpdate = true;
      });
      glows.material.opacity = airport.lightsOn ? 0.9 : 0.5;
      return hint;
    };
  }

  g.traverse((o) => {
    if (o.isMesh || o.isPoints) {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    }
  });
  airport.group.add(g);
  airport.runwaysMore = g;
  return g;
}
