/**
 * A PANE'S SURROUND: the padded liner a window sits in.
 *
 * A window cut in a skin is a hole in a sheet. A real one sits in a surround
 * that stands in from the skin: black sealant at the glass, the liner's edge
 * coming in, a dark welt of piping on its shoulder, the pad, and either a run
 * down into the wall or a joint where the next pane's surround meets it on
 * the post between them. That section, swept round the pane's outline, is
 * what gives a window post its depth.
 *
 * The outline is a loop in the hull's own (z, s) (surface.js); each of its
 * edges carries its own width (none where two panes touch with no post).
 */
import * as THREE from '../../vendor/three.module.js';
import { colour, shade, metric, offsetPoly } from './surface.js';

const MIN = 0.016;

/**
 * loop      { pts: [[z, s], ...] (right side, in order round the pane), W: metres per edge,
 *             joined: per edge, true where the surround meets another on a post,
 *             K: optional, per edge, how much of its stand the pad keeps there (a header: less) }
 * eye       the pilot's eye, cockpit frame: a surround near it is thinned
 * look      { pad, trim, gasket (hex), proud (m), inset (m: the skin's own thickness) }
 * sides     [1, -1]: which sides of the aeroplane the pane is on
 * Returns how many runs of surround were made.
 */
export function loopLiner(room, S, loop, look, { low = false, sides = [1, -1], eye = null } = {}) {
  const { h, k } = S;
  const n = loop.pts.length;
  let zc = 0;
  let sc = 0;
  for (const [z, s] of loop.pts) {
    zc += z / n;
    sc += s / n;
  }
  const [ez0, es0] = metric(h, zc, sc);
  const ez = ez0 * k;
  const es = es0 * k;
  const G = loop.pts.map(([z, s]) => [z * ez, s * es]);
  const W = loop.W;
  const { inset, proud: p } = look;
  const cPad = colour(look.pad);
  const cTrim = colour(look.trim);
  const cGasket = colour(look.gasket);
  const cShade = shade(cPad, 0.72);
  const cPipe = shade(cTrim, 0.42);
  // The joint between two surrounds on a post: a shallow seam in the pad's own colour, darker, not a gap.
  const cSeam = shade(cPad, 0.55);
  // A ring of the section: how far out from the glass edge, and how far in from the outside skin: either a
  // fixed depth `t`, or `k` of the pad's own stand (which is less where the surround is thinned: see `scale`).
  const ring = (dOf, t, c, k = null) => ({ poly: offsetPoly(G, W.map((w) => (w < MIN ? 0 : dOf(w)))), t, c, k, dOf });
  // The wall of the opening, stood a few millimetres into it (in front of the builder's own reveal):
  // black sealant at the glass, then the liner's edge coming in to the pad.
  const lip = () => -0.004;
  // (`look.sealant`: how deep the black runs in from the glass; a light aeroplane's is a thin bead.)
  const seal = look.sealant ?? 0.014;
  const gasket = [ring(lip, -0.012, cGasket), ring(lip, seal, cGasket), ring(lip, seal + 0.002, cTrim), ring(lip, 0, cTrim, 0.5)];
  const pad = low
    ? [ring(lip, 0, cTrim, 0.5), ring((w) => Math.min(0.016, w * 0.4), 0, cPad, 1), ring((w) => Math.max(w - 0.016, w * 0.6), 0, cPad, 1), ring((w) => w, 0, cShade, 0)]
    : [
        ring(lip, 0, cTrim, 0.5),
        // The piping round the glass: a dark welt on the pad's shoulder, a crisp line round every pane.
        ring((w) => Math.min(0.004, w * 0.12), 0, cPipe, 0.9),
        ring((w) => Math.min(0.011, w * 0.3), 0.002, cPipe, 1),
        ring((w) => Math.min(0.013, w * 0.34), 0, cPad, 1),
        ring((w) => Math.max(w - 0.018, w * 0.6), 0, cPad, 1),
        ring((w) => Math.max(w - 0.007, w * 0.82), 0, cPad, 0.8),
        ring((w) => w, 0, cShade, 0),
      ];
  /*
   * How much of its stand the surround keeps at each point of the outline. A pad that stands 3 cm in
   * from the skin over the windscreen's head hides a degree or three of sky from an eye half a metre
   * under it, and one beside the pilot's ear is in the pilot's face: `loop.K` thins an edge by name
   * (a header), and anything within a hand of the eye is thinned by how near it is.
   */
  const scale = [];
  for (let v = 0; v < n; v++) {
    const prev = (v + n - 1) % n;
    const kE = Math.min(loop.K ? loop.K[v] ?? 1 : 1, loop.K ? loop.K[prev] ?? 1 : 1);
    scale.push(kE);
  }
  const nearEye = (side) =>
    eye
      ? loop.pts.map(([z, sv]) => THREE.MathUtils.clamp((S.at(z, side * sv, inset).distanceTo(eye) - 0.135) / 0.07, 0.12, 1))
      : null;
  // Runs: stretches of edges that carry a surround, broken at the outline's corners (a mitre there).
  const dir = (i) => {
    const a = G[i];
    const b = G[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const runs = [];
  let cur = null;
  for (let i = 0; i < n; i++) {
    if (W[i] < MIN) {
      cur = null;
      continue;
    }
    const prev = (i + n - 1) % n;
    const d0 = dir(prev);
    const d1 = dir(i);
    const corner = d0[0] * d1[0] + d0[1] * d1[1] < 0.8 || W[prev] < MIN || !!loop.joined[prev] !== !!loop.joined[i];
    if (!cur || corner) {
      cur = { edges: [] };
      runs.push(cur);
    }
    cur.edges.push(i);
  }
  /*
   * A run that ends where the next edge carries no surround ends SQUARE: its last section is the run's own,
   * straight out from the outline. (Mitred against an edge of no width it closed to a point over its last
   * stretch: a shard, standing in the glass where two panes lap.)
   */
  let gx = 0;
  let gy = 0;
  for (const g of G) {
    gx += g[0] / n;
    gy += g[1] / n;
  }
  const outOf = (e) => {
    const a = G[e];
    const b = G[(e + 1) % n];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    return (a[0] - gx) * nx + (a[1] - gy) * ny < 0 ? [-nx, -ny] : [nx, ny];
  };
  const at2 = (r, v, run, vi, count) => {
    const first = run.edges[0];
    const last = run.edges[run.edges.length - 1];
    const e = vi === 0 && W[(first + n - 1) % n] < MIN ? first : vi === count - 1 && W[(last + 1) % n] < MIN ? last : -1;
    if (e < 0) return r.poly[v];
    const o = outOf(e);
    const d = r.dOf(W[e]);
    return [G[v][0] + o[0] * d, G[v][1] + o[1] * d];
  };
  let made = 0;
  for (const side of sides) {
    const centre = S.at(zc, side * sc, inset);
    const ne = nearEye(side);
    for (const run of runs) {
      const verts = [...run.edges, (run.edges[run.edges.length - 1] + 1) % n];
      const e0 = run.edges[Math.floor(run.edges.length / 2)];
      const mid = [(G[e0][0] + G[(e0 + 1) % n][0]) / 2 / ez, (side * (G[e0][1] + G[(e0 + 1) % n][1])) / 2 / es];
      const joined = !!loop.joined[run.edges[0]];
      for (const [strip, isPad] of [[gasket, false], [pad, true]]) {
        const rows = verts.map((v, vi) => {
          const sv = scale[v] * (ne ? ne[v] : 1);
          return strip.map((r, ri) => {
            const q = at2(r, v, run, vi, verts.length);
            const last = isPad && ri === strip.length - 1;
            // Where two surrounds meet on a post the last ring stops at a joint, a shallow seam; elsewhere it runs into the skin.
            const t = last ? (joined ? inset + p * 0.72 * sv : inset - 0.004) : r.k != null ? inset + r.t + p * r.k * sv : r.t;
            return { p: S.at(q[0] / ez, (side * q[1]) / es, t), c: last && joined ? cSeam : r.c };
          });
        });
        // The gasket faces the glass's middle (it is the wall of the opening), the pad faces the room.
        // (Named apart: the pad is ON the wall; the reveal is the wall of the opening, with the glass beside it.)
        if (isPad) room.as('window surround').sheet(rows, S.inward(mid[0], mid[1]));
        else room.as('window reveal').sheet(rows, centre.clone().sub(S.at(mid[0], mid[1], inset)).normalize());
      }
      made++;
    }
  }
  return made;
}

/** A straight edge from `a` to `b` in (z, s), cut into `steps` (the end point left to the next edge). */
export function cut(a, b, steps) {
  const out = [];
  for (let i = 0; i < steps; i++) out.push([a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]);
  return out;
}

void THREE;
