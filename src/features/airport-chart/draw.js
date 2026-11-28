/**
 * The airport chart, drawn: a model (model.js) and a view onto a 2D canvas,
 * as a printed aerodrome chart — paper, ink, north at the top, to scale.
 *
 * Redrawn whole whenever the view changes, at the device's pixel ratio, so it
 * is sharp at every zoom. Lettering stays the same size on the screen and is
 * placed so no two labels overlap: zoomed out a row of stands is dots and
 * "STANDS 6–8", closer in each one has its number. Nothing moves by itself
 * and nothing blinks.
 *
 *   drawChart(g, model, view, { W, H, me, reserved, fonts })
 *     view      { s: pixels per metre, cx, cz: the world point in the middle }
 *     me        { x, z, hdg } | null — "you are here"
 *     reserved  [[x0, y0, x1, y1]...] pixels the panel's buttons cover
 *   returns { labels, stands: numbered stands, hidden: labels that did not fit }
 */

import { scaleBar, sizeWords, hdgWords } from './model.js';

export const INK = '#17202b';
export const PAPER = '#f4f1e7';
const INK_2 = '#4a5764';
const PAVE = '#d3d6d6';
const PAVE_EDGE = '#77818b';
const RUNWAY = '#2c333b';
const GRASS = '#c5d6ae';
const GRAVEL = '#d9cfb6';
const HOLD = '#a35400';
const YOU = '#a8128f';
const FILL = { terminal: '#8ea2b6', clubhouse: '#8ea2b6', operations: '#8ea2b6', hangar: '#a8aeb5', fire: '#c79389', fuel: '#bdb596', carpark: '#e7e3d6', tower: INK, other: '#b9bdc0' };

class Placer {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    this.boxes = [];
  }
  free(x0, y0, x1, y1, margin = 2) {
    if (x0 < 2 || y0 < 2 || x1 > this.W - 2 || y1 > this.H - 2) return false;
    for (const b of this.boxes) if (x0 < b[2] + margin && x1 > b[0] - margin && y0 < b[3] + margin && y1 > b[1] - margin) return false;
    return true;
  }
  take(x0, y0, x1, y1) {
    this.boxes.push([x0, y0, x1, y1]);
  }
}

function rr(g, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + q, y);
  g.arcTo(x + w, y, x + w, y + h, q);
  g.arcTo(x + w, y + h, x, y + h, q);
  g.arcTo(x, y + h, x, y, q);
  g.arcTo(x, y, x + w, y, q);
  g.closePath();
}

export function drawChart(g, m, v, o) {
  const { W, H } = o;
  const sans = (o.fonts && o.fonts.sans) || 'Arial, sans-serif';
  const mono = (o.fonts && o.fonts.mono) || '"Arial Narrow", Arial, sans-serif';
  const s = v.s;
  const X = (x) => W / 2 + (x - v.cx) * s;
  const Y = (z) => H / 2 + (z - v.cz) * s;
  const out = { labels: [], stands: 0, hidden: 0 };
  const P = new Placer(W, H);
  for (const r of o.reserved || []) P.take(r[0], r[1], r[2], r[3]);

  g.save();
  g.clearRect(0, 0, W, H);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.lineJoin = 'miter';
  g.lineCap = 'butt';

  /* ---- a faint graticule, a round number of metres apart ---- */
  {
    let step = 5000;
    for (const k of [50, 100, 200, 500, 1000, 2000, 5000]) {
      if (k * s >= 70) {
        step = k;
        break;
      }
    }
    g.strokeStyle = 'rgba(23, 32, 43, 0.07)';
    g.lineWidth = 1;
    g.beginPath();
    const x0 = Math.ceil((v.cx - W / 2 / s - m.origin.x) / step) * step + m.origin.x;
    for (let x = x0; X(x) < W; x += step) {
      const px = Math.round(X(x)) + 0.5;
      g.moveTo(px, 0);
      g.lineTo(px, H);
    }
    const z0 = Math.ceil((v.cz - H / 2 / s - m.origin.z) / step) * step + m.origin.z;
    for (let z = z0; Y(z) < H; z += step) {
      const py = Math.round(Y(z)) + 0.5;
      g.moveTo(0, py);
      g.lineTo(W, py);
    }
    g.stroke();
  }

  const box = (r) => [X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s];

  /* ---- paving: every rectangle's outline first, then every fill, so only the outer edge is inked ---- */
  const paved = m.pavement.filter((p) => p.kind !== 'carpark');
  g.strokeStyle = PAVE_EDGE;
  g.lineWidth = 2.4;
  for (const p of paved) g.strokeRect(...box(p));
  const poly = (q) => {
    g.beginPath();
    q.pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))));
    g.closePath();
  };
  for (const q of m.polys) {
    poly(q);
    g.stroke();
  }
  g.fillStyle = PAVE;
  for (const p of paved) {
    const b = box(p);
    g.fillRect(b[0] - 0.3, b[1] - 0.3, b[2] + 0.6, b[3] + 0.6);
  }
  for (const q of m.polys) {
    poly(q);
    g.fill();
  }

  /* ---- runways ---- */
  for (const r of m.runways) {
    const b = box(r);
    const soft = r.surface === 'grass' || r.surface === 'gravel';
    if (soft) {
      g.fillStyle = r.surface === 'grass' ? GRASS : GRAVEL;
      g.fillRect(...b);
      g.strokeStyle = INK_2;
      g.lineWidth = 1.2;
      g.setLineDash([7, 4]);
      g.strokeRect(...b);
      g.setLineDash([]);
      continue;
    }
    g.fillStyle = RUNWAY;
    g.fillRect(b[0], b[1], Math.max(b[2], 2), Math.max(b[3], 2));
  }
  // The paint, over every runway (so a crossing shows both centrelines).
  for (const r of m.runways) {
    if (r.surface === 'grass' || r.surface === 'gravel') continue;
    const wpx = r.width * s;
    if (wpx < 5) continue;
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    g.strokeStyle = 'rgba(255,255,255,0.86)';
    g.lineWidth = Math.max(1, Math.min(2, wpx * 0.06));
    g.setLineDash([Math.max(6, 30 * s), Math.max(5, 20 * s)]);
    g.beginPath();
    const inset = Math.min(r.length * 0.09, 80);
    if (alongX) {
      g.moveTo(X(r.x0 + inset), Y(r.cz));
      g.lineTo(X(r.x1 - inset), Y(r.cz));
    } else {
      g.moveTo(X(r.cx), Y(r.z0 + inset));
      g.lineTo(X(r.cx), Y(r.z1 - inset));
    }
    g.stroke();
    g.setLineDash([]);
    if (wpx >= 9) {
      // The threshold bars at each end.
      g.fillStyle = 'rgba(255,255,255,0.86)';
      const n = Math.max(4, Math.min(12, Math.round(r.width / 4)));
      const len = Math.min(r.length * 0.035, 30) * s;
      const cell = wpx / (n * 2 + 1);
      for (const e of r.ends) {
        for (let i = 0; i < n; i++) {
          const off = -wpx / 2 + cell * (1 + i * 2);
          if (alongX) g.fillRect(X(e.x) - (e.ox > 0 ? len + 4 * s : -4 * s), Y(r.cz) + off, len, cell);
          else g.fillRect(X(r.cx) + off, Y(e.z) - (e.oz > 0 ? len + 4 * s : -4 * s), cell, len);
        }
      }
    }
  }

  /* ---- holding points: a line across the paving ---- */
  for (const h of m.holds) {
    for (const [col, w] of [[PAPER, 5], [HOLD, 2.6]]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(X(h.x0), Y(h.z0));
      g.lineTo(X(h.x1), Y(h.z1));
      g.stroke();
    }
  }

  /* ---- buildings ---- */
  g.lineWidth = 1;
  for (const b of m.buildings) {
    if (b.kind === 'tower') continue;
    g.fillStyle = FILL[b.kind] || FILL.other;
    g.strokeStyle = INK;
    if (b.kind === 'carpark') g.setLineDash([4, 3]);
    for (const part of b.parts && b.parts.length ? b.parts : [b]) {
      const q = box(part);
      g.fillRect(...q);
      g.strokeRect(q[0] + 0.5, q[1] + 0.5, Math.max(1, q[2] - 1), Math.max(1, q[3] - 1));
    }
    g.setLineDash([]);
  }
  for (const t of m.tanks) {
    g.fillStyle = FILL.fuel;
    g.strokeStyle = INK;
    g.beginPath();
    g.arc(X(t.x), Y(t.z), Math.max(2, t.r * s), 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  /* ---- stands: the lead-in line and stop bar, then a marker (filled: a gate; open: a remote stand) ---- */
  const lone = [];
  for (const st of m.stands) {
    const h = (st.hdg * Math.PI) / 180;
    const dx = Math.sin(h);
    const dz = -Math.cos(h);
    const alongZ = Math.abs(dz) >= Math.abs(dx);
    const depth = alongZ ? st.z1 - st.z0 : st.x1 - st.x0;
    const wide = alongZ ? st.x1 - st.x0 : st.z1 - st.z0;
    const wpx = wide * s;
    if (wpx >= 9) {
      g.strokeStyle = INK_2;
      g.lineWidth = 1;
      g.beginPath();
      const nx = st.x + dx * depth * 0.46;
      const nz = st.z + dz * depth * 0.46;
      g.moveTo(X(st.x - dx * depth * 0.5), Y(st.z - dz * depth * 0.5));
      g.lineTo(X(nx), Y(nz));
      const bar = Math.min(wide * 0.16, 5);
      g.moveTo(X(nx - dz * bar), Y(nz + dx * bar));
      g.lineTo(X(nx + dz * bar), Y(nz - dx * bar));
      g.stroke();
    }
    const r = Math.max(2.6, Math.min(9.5, wpx * 0.4));
    const px = X(st.x);
    const py = Y(st.z);
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fillStyle = st.gate ? INK : PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = st.gate ? 1 : 1.4;
    g.stroke();
    if (r >= 6.2 && px > -20 && px < W + 20 && py > -20 && py < H + 20) {
      const text = String(st.label || st.n);
      g.font = `700 ${text.length > 2 || r < 7.4 ? 10 : r >= 9 ? 12 : 11}px ${mono}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = st.gate ? '#ffffff' : INK;
      g.fillText(text, px, py + 0.5);
      out.stands++;
    } else lone.push(st);
    P.take(px - r, py - r, px + r, py + r);
  }

  /* ---- helipads ---- */
  for (const p of m.helipads) {
    const r = Math.max(8, p.r * s);
    const px = X(p.x);
    const py = Y(p.z);
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fillStyle = PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
    g.font = `700 ${Math.round(Math.min(18, r * 1.25))}px ${sans}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = INK;
    g.fillText('H', px, py + 0.5);
    P.take(px - r, py - r, px + r, py + r);
  }

  /* ---- the tower: a square in a ring ---- */
  const tower = m.buildings.find((b) => b.kind === 'tower');
  if (tower) {
    const px = X((tower.x0 + tower.x1) / 2);
    const py = Y((tower.z0 + tower.z1) / 2);
    const half = Math.max(3, ((tower.x1 - tower.x0) * s) / 2);
    g.fillStyle = INK;
    g.fillRect(px - half, py - half, half * 2, half * 2);
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(px, py, half * 1.42 + 3, 0, Math.PI * 2);
    g.stroke();
    const r = half * 1.42 + 4;
    P.take(px - r, py - r, px + r, py + r);
  }

  /* ---- the windsock ---- */
  if (m.windsock) {
    const px = X(m.windsock.x);
    const py = Y(m.windsock.z);
    g.fillStyle = '#c4601c';
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(px, py - 4);
    g.lineTo(px + 13, py - 2);
    g.lineTo(px + 13, py + 2);
    g.lineTo(px, py + 4);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(px, py, 2.2, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    P.take(px - 4, py - 6, px + 15, py + 6);
  }

  /* ---- the lettering ---- */
  const measure = (text, font) => {
    g.font = font;
    return g.measureText(text).width;
  };
  /** Text centred at (x, y), on a paper halo; `plate` gives it a paper plate instead. */
  const write = (text, x, y, font, { color = INK, plate = false, rot = 0, w = null, ph = 8 } = {}) => {
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (plate) {
      const tw = w || g.measureText(text).width;
      g.fillStyle = 'rgba(250, 248, 240, 0.94)';
      rr(g, -tw / 2 - 3.5, -ph, tw + 7, ph * 2, 3);
      g.fill();
      g.strokeStyle = 'rgba(23, 32, 43, 0.45)';
      g.lineWidth = 1;
      g.stroke();
    } else {
      g.strokeStyle = PAPER;
      g.lineWidth = 3.5;
      g.lineJoin = 'round';
      g.strokeText(text, 0, 0.5);
    }
    g.fillStyle = color;
    g.fillText(text, 0, 0.5);
    g.restore();
  };
  /** The first of `spots` ([x, y]) where a w x h label is clear: written there, and true. */
  const put = (kind, text, spots, font, opts = {}) => {
    const tw = measure(text, font);
    const w = (opts.rot ? (opts.h || 14) : tw) + (opts.plate ? 8 : 2);
    const h = (opts.rot ? tw : opts.h || 14) + (opts.plate ? 3 : 0);
    for (const [x, y] of spots) {
      if (!P.free(x - w / 2, y - h / 2, x + w / 2, y + h / 2, opts.margin == null ? 2 : opts.margin)) continue;
      write(text, x, y, font, { ...opts, w: tw });
      P.take(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
      out.labels.push({ kind, text, x, y, w, h });
      return true;
    }
    out.hidden++;
    return false;
  };

  /** Places for a label of width `tw` round a box (x0, y0, x1, y1): above and below, beside, then a little further and off to each side. */
  const around = (x0, y0, x1, y1, tw) => {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const dx = tw / 2 + 5;
    const out2 = [[cx, y0 - 9], [cx, y1 + 9], [x1 + dx, cy], [x0 - dx, cy]];
    for (const k of [0.6, 1.1]) out2.push([cx - tw * k, y0 - 9], [cx + tw * k, y0 - 9], [cx - tw * k, y1 + 9], [cx + tw * k, y1 + 9]);
    out2.push([cx, y0 - 23], [cx, y1 + 23], [x1 + dx, y0 - 9], [x0 - dx, y0 - 9], [x1 + dx, y1 + 9], [x0 - dx, y1 + 9]);
    return out2;
  };

  // No label is written across a runway.
  for (const r of m.runways) {
    const q = box(r);
    const x0 = Math.max(0, q[0]);
    const y0 = Math.max(0, q[1]);
    const x1 = Math.min(W, q[0] + q[2]);
    const y1 = Math.min(H, q[1] + q[3]);
    if (x1 > x0 && y1 > y0) P.take(x0, y0, x1, y1);
  }
  // The scale bar and the north arrow are part of the sheet: they keep their corners.
  const pad = o.pad || { l: 14, r: 14, t: 14, b: 14 };
  const sb = scaleBar(s, Math.min(170, W * 0.3));
  const sbX = pad.l;
  const sbY = H - pad.b - 12;
  P.take(sbX - 4, sbY - 30, sbX + Math.max(sb.px, sb.ftPx) + 44, sbY + 26);
  const naX = W - pad.r - 20;
  const naY = pad.t + 36;
  P.take(naX - 18, naY - 36, naX + 18, naY + 30);

  // Runway idents, beyond each end, with the heading you fly to land on it.
  for (const r of m.runways) {
    for (const e of r.ends) {
      const big = `700 ${s * r.length > 520 ? 19 : 16}px ${mono}`;
      const small = `600 11px ${mono}`;
      const hw = hdgWords(e.hdg);
      const tw = Math.max(measure(e.ident, big), measure(hw, small));
      const ex = X(e.x);
      const ey = Y(e.z);
      const horiz = Math.abs(e.ox) >= Math.abs(e.oz);
      let placed = false;
      for (const gap of [0, 24, 50]) {
        const cx = horiz ? ex + e.ox * (10 + gap + tw / 2) : ex;
        const cy = horiz ? ey : ey + e.oz * (21 + gap);
        if (!P.free(cx - tw / 2, cy - 16, cx + tw / 2, cy + 16, 1)) continue;
        write(e.ident, cx, cy - 6, big);
        write(hw, cx, cy + 10, small, { color: INK_2 });
        P.take(cx - tw / 2, cy - 16, cx + tw / 2, cy + 16);
        out.labels.push({ kind: 'ident', text: e.ident, x: cx, y: cy, w: tw, h: 32 });
        placed = true;
        break;
      }
      if (!placed) out.hidden++;
    }
  }

  // Taxiway letters on plates: the connectors first (each has one place), then the parallel's.
  const tfont = `700 12px ${mono}`;
  for (const l of m.taxiLabels.filter((q) => !q.main)) {
    // Beside the connector, clear of its holding point, when there is room; on it when there is not.
    // A short connector on a small-scale sheet gets a smaller plate, so it still fits between the runway and the taxiway.
    const tight = l.w && l.h && Math.max(l.w, l.h) * s < 24;
    const font = tight ? `700 10px ${mono}` : tfont;
    const tw = measure(l.text, font);
    const dx = ((l.w || 0) * s) / 2 + tw / 2 + 8;
    const dy = ((l.h || 0) * s) / 2 + 12;
    const spots = l.w && l.h ? (l.h >= l.w ? [[X(l.x) + dx, Y(l.z)], [X(l.x) - dx, Y(l.z)]] : [[X(l.x), Y(l.z) - dy], [X(l.x), Y(l.z) + dy]]) : [];
    put('taxi', l.text, [...spots, [X(l.x), Y(l.z)]], font, { plate: true, margin: 1, h: tight ? 10 : 14, ph: tight ? 6 : 8 });
  }
  for (const l of m.taxiLabels.filter((q) => q.main)) put('taxi', l.text, [[X(l.x), Y(l.z)]], tfont, { plate: true, margin: 1 });

  // Each runway's size, along it, on the side away from the buildings.
  const sideOf = (r) => {
    let sum = 0;
    let n = 0;
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    for (const p of m.pavement) {
      sum += alongX ? (p.z0 + p.z1) / 2 - r.cz : (p.x0 + p.x1) / 2 - r.cx;
      n++;
    }
    return n && sum / n < 0 ? 1 : -1;
  };
  for (const r of m.runways) {
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    const font = `600 12px ${sans}`;
    const text = `${r.name}  ·  ${sizeWords(r)}`;
    const side = m.pavement.length ? sideOf(r) : 1;
    const off = (r.width * s) / 2 + 13;
    const spots = [];
    for (const sd of [side, -side]) {
      for (const f of [0.5, 0.38, 0.62, 0.3, 0.7, 0.24, 0.76, 0.18, 0.82, 0.12, 0.88]) {
        if (alongX) spots.push([X(r.x0 + (r.x1 - r.x0) * f), Y(r.cz) + sd * off]);
        else spots.push([X(r.cx) + sd * off, Y(r.z0 + (r.z1 - r.z0) * f)]);
      }
    }
    // (Where it will not go — between two parallels and their links — it is left off rather than written across a taxiway: the table under the chart has every runway's size.)
    put('runway', text, spots, font, alongX ? {} : { rot: -Math.PI / 2 });
  }

  // Buildings: the name inside when it fits, a short one when that does, else beside it.
  const bfont = `600 11px ${sans}`;
  if (tower) {
    const px = X((tower.x0 + tower.x1) / 2);
    const py = Y((tower.z0 + tower.z1) / 2);
    const r = Math.max(3, ((tower.x1 - tower.x0) * s) / 2) * 1.42 + 4;
    const tw = measure('TWR', `700 11px ${sans}`);
    put('building', 'TWR', [[px + r + tw / 2 + 3, py], [px, py - r - 8], [px - r - tw / 2 - 3, py], [px, py + r + 8]], `700 11px ${sans}`);
  }
  const outside = [];
  for (const b of m.buildings) {
    if (b.kind === 'tower') continue;
    const q = box(b);
    const cx = q[0] + q[2] / 2;
    const cy = q[1] + q[3] / 2;
    let done = false;
    for (const text of [b.label, b.short]) {
      if (!text) continue;
      const tw = measure(text, bfont);
      if (tw + 6 <= q[2] && q[3] >= 13) {
        const dark = b.kind !== 'carpark';
        g.font = bfont;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = dark ? '#0d141c' : INK;
        g.fillText(text, cx, cy + 0.5);
        P.take(cx - tw / 2, cy - 7, cx + tw / 2, cy + 7);
        out.labels.push({ kind: 'building', text, x: cx, y: cy, w: tw, h: 14, inside: true });
        done = true;
        break;
      }
    }
    if (!done && !(b.kind === 'other' && q[2] < 26 && s < 1.2)) outside.push([b, q, cx, cy]);
  }
  for (const b of m.buildings) {
    if (b.kind === 'tower') continue;
    const q = box(b);
    if (q[0] + q[2] > 0 && q[0] < W && q[1] + q[3] > 0 && q[1] < H) P.take(Math.max(0, q[0]), Math.max(0, q[1]), Math.min(W, q[0] + q[2]), Math.min(H, q[1] + q[3]));
  }
  for (const [b, q, cx, cy] of outside) {
    const text = q[2] < 40 ? b.short || b.label : b.label;
    if (!text) continue;
    const tw = measure(text, bfont);
    put('building', text, around(q[0], q[1], q[0] + q[2], q[1] + q[3], tw), bfont);
  }

  // Rows of stands too small to number: "GATES 1–5", "STANDS 6–8".
  if (lone.length) {
    const runs = [];
    const grp = (q) => q.group || 'main';
    for (const st of lone.slice().sort((a, b) => (grp(a) === grp(b) ? a.n - b.n : grp(a) < grp(b) ? -1 : 1))) {
      const last = runs[runs.length - 1];
      if (last && last.group === grp(st) && last.gate === st.gate && st.n === last.to + 1) {
        last.to = st.n;
        last.items.push(st);
      } else runs.push({ group: grp(st), gate: st.gate, from: st.n, to: st.n, items: [st] });
    }
    for (const run of runs) {
      const many = run.items.length > 1;
      const word = run.group !== 'main' ? run.group.toUpperCase() : run.gate ? (many ? 'GATES' : 'GATE') : many ? 'STANDS' : 'STAND';
      const text = run.from === run.to ? `${word} ${run.from}` : `${word} ${run.from}–${run.to}`;
      const cx = X(run.items.reduce((a, q) => a + q.x, 0) / run.items.length);
      const top = Y(Math.min(...run.items.map((q) => q.z0)));
      const bot = Y(Math.max(...run.items.map((q) => q.z1)));
      const cy = Y(run.items.reduce((a, q) => a + q.z, 0) / run.items.length);
      const font = `600 11px ${sans}`;
      const tw = measure(text, font);
      const left = X(Math.min(...run.items.map((q) => q.x0)));
      const right = X(Math.max(...run.items.map((q) => q.x1)));
      put('stands', text, [[cx, cy + 15], [cx, cy - 15], ...around(left, Math.min(top, cy - 6), right, Math.max(bot, cy + 6), tw)], font);
    }
  }

  // The apron's name, where there is room on it.
  for (const p of m.pavement) {
    if (p.kind !== 'apron') continue;
    const q = box(p);
    const font = `600 10.5px ${sans}`;
    const name = p.name || 'APRON';
    const tw = measure(name, font);
    if (q[2] < tw + 30 || q[3] < 30) continue;
    const spots = [];
    for (const fy of [0.86, 0.14, 0.5]) for (const fx of [0.5, 0.25, 0.75, 0.9, 0.1]) spots.push([q[0] + q[2] * fx, q[1] + q[3] * fy]);
    put('apron', name, spots, font, { color: INK_2 });
  }

  // A pad's name, close in.
  if (s >= 1.1) {
    for (const p of m.helipads) {
      const r = Math.max(8, p.r * s);
      put('pad', String(p.name).toUpperCase(), [[X(p.x), Y(p.z) + r + 10], [X(p.x), Y(p.z) - r - 10]], `600 10.5px ${sans}`, { color: INK_2 });
    }
  }

  /* ---- you are here ---- */
  if (o.me) {
    const px = X(o.me.x);
    const py = Y(o.me.z);
    if (px > -30 && px < W + 30 && py > -30 && py < H + 30) {
      g.save();
      g.translate(px, py);
      g.strokeStyle = YOU;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, 15, 0, Math.PI * 2);
      g.stroke();
      g.rotate(((o.me.hdg || 0) * Math.PI) / 180);
      g.fillStyle = YOU;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, -10);
      g.lineTo(6.5, 8);
      g.lineTo(0, 4.5);
      g.lineTo(-6.5, 8);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
      const font = `700 10.5px ${sans}`;
      const tw = measure('YOU', font);
      const spots = [[px, py - 24], [px, py + 25], [px + 20 + tw / 2, py], [px - 20 - tw / 2, py], [px + 22 + tw / 2, py - 16], [px - 22 - tw / 2, py + 16]];
      let done = false;
      for (const margin of [1, -100]) {
        for (const [x, y] of spots) {
          if (done || !P.free(x - tw / 2, y - 7, x + tw / 2, y + 7, margin)) continue;
          write('YOU', x, y, font, { color: YOU });
          done = true;
        }
      }
      out.me = { x: px, y: py };
    }
  }

  /* ---- the scale bar: metres over feet ---- */
  {
    g.font = `600 11px ${mono}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    const y = sbY;
    g.fillStyle = 'rgba(244, 241, 231, 0.9)';
    g.fillRect(sbX - 4, y - 30, Math.max(sb.px, sb.ftPx) + 46, 56);
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(sbX + 0.5, y - 6);
    g.lineTo(sbX + 0.5, y + 6);
    g.moveTo(sbX, y);
    g.lineTo(sbX + Math.max(sb.px, sb.ftPx), y);
    g.moveTo(sbX + sb.px, y - 6);
    g.lineTo(sbX + sb.px, y);
    g.moveTo(sbX + sb.ftPx, y);
    g.lineTo(sbX + sb.ftPx, y + 6);
    // Halfway ticks.
    g.moveTo(sbX + sb.px / 2, y - 3.5);
    g.lineTo(sbX + sb.px / 2, y);
    g.moveTo(sbX + sb.ftPx / 2, y);
    g.lineTo(sbX + sb.ftPx / 2, y + 3.5);
    g.stroke();
    g.fillText(`${sb.m.toLocaleString('en-GB')} m`, sbX + sb.px + 5, y - 9);
    g.fillText(`${sb.ft.toLocaleString('en-GB')} ft`, sbX + sb.ftPx + 5, y + 10);
    g.fillStyle = INK_2;
    g.fillText('0', sbX + 4, y - 16);
    out.scale = sb;
  }

  /* ---- north ---- */
  {
    g.save();
    g.translate(naX, naY);
    g.fillStyle = 'rgba(244, 241, 231, 0.9)';
    g.fillRect(-18, -36, 36, 66);
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(7, 12);
    g.lineTo(0, 6);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(-7, 12);
    g.lineTo(0, 6);
    g.closePath();
    g.stroke();
    g.font = `700 13px ${sans}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', 0, -25);
    g.restore();
  }
  g.restore();
  return out;
}
