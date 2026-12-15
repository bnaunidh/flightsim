/**
 * The holiday UI's three drawings (styles/festive.css), as SVG data URIs.
 *
 *   node tools/festive-art.mjs            prints the three `url("data:…")` values
 *   node tools/festive-art.mjs --check    exits 1 if styles/festive.css does not hold exactly these
 *   node tools/festive-art.mjs --write    puts them into styles/festive.css (the --fest-art-* lines)
 *
 * Drawn here, not downloaded: a wreath (a ring of fir with berries and a bow),
 * a string of bulbs (one tile, repeated along an edge) and a sprig of holly.
 * Nothing in them moves; the bulbs are steady, like the ones in the world.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const f = (n) => String(Math.round(n * 10) / 10);

// A fixed little generator: the same wreath every time.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function wreathSvg() {
  const R = rng(1225);
  const c = 48;
  const layers = [
    { col: '#16402a', n: 46, r: 35.5, len: 8.5, w: 2.6, tilt: 0.9 },
    { col: '#1f5a3c', n: 44, r: 36.5, len: 7.5, w: 2.1, tilt: -0.85 },
    { col: '#2c7a50', n: 40, r: 35.5, len: 6.5, w: 1.6, tilt: 0.6 },
    { col: '#49a070', n: 26, r: 36.5, len: 4.5, w: 1.1, tilt: -0.5 },
  ];
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="36" fill="none" stroke="#0f2e1e" stroke-width="11"/>`;
  for (const L of layers) {
    let d = '';
    for (let i = 0; i < L.n; i++) {
      const a = (i / L.n) * Math.PI * 2 + R() * 0.12;
      const r = L.r + (R() - 0.5) * 7;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      // Along the ring (the tangent), leaning in or out: fir lies around a wreath, it does not stick out of it.
      const t = a + Math.PI / 2 + L.tilt * (0.6 + R() * 0.6);
      const l = L.len * (0.75 + R() * 0.5);
      d += `M${f(x - Math.cos(t) * l * 0.5)} ${f(y - Math.sin(t) * l * 0.5)}L${f(x + Math.cos(t) * l * 0.5)} ${f(y + Math.sin(t) * l * 0.5)}`;
    }
    out += `<path d="${d}" stroke="${L.col}" stroke-width="${L.w}" stroke-linecap="round" fill="none"/>`;
  }
  // Berries in threes, away from the bow.
  let berries = '';
  for (const deg of [205, 262, 318, 20, 148]) {
    const a = (deg * Math.PI) / 180;
    const x = c + Math.cos(a) * 36;
    const y = c + Math.sin(a) * 36;
    berries += `<circle cx="${f(x - 2)}" cy="${f(y + 1)}" r="2.1"/><circle cx="${f(x + 1.8)}" cy="${f(y + 1.4)}" r="1.9"/><circle cx="${f(x)}" cy="${f(y - 2)}" r="2"/>`;
  }
  out += `<g fill="#c22a35">${berries}</g>`;
  // The bow, at the foot: two loops, two tails, a knot.
  out += `<g fill="#b3202e" stroke="#7d1420" stroke-width="0.8" stroke-linejoin="round">`
    + `<path d="M46 83L36 96L41.5 94.5L43.5 96L49 85Z"/><path d="M50 83L60 96L54.5 94.5L52.5 96L47 85Z"/>`
    + `<path d="M48 84C42 76 32 75 30.5 80.500C29 86 38 90 48 84Z"/><path d="M48 84C54 76 64 75 65.500 80.500C67 86 58 90 48 84Z"/>`
    + `<rect x="45" y="80.500" width="6" height="7" rx="2"/></g></svg>`;
  return out.replace(/\.500/g, '.5');
}

export function bulbsSvg() {
  // One tile, 120 wide: the flex sags between pins 60 apart, a bulb each 30.
  const cols = ['#fff1d6', '#ff4a3d', '#ffc94a', '#3fd06a']; // the world's own bulbs (features/festive.js)
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 22"><path d="M0 2Q30 10 60 2Q90 10 120 2" fill="none" stroke="#6f6243" stroke-width="1.2"/>`;
  [15, 45, 75, 105].forEach((x, i) => {
    const y = 5.5;
    out += `<rect x="${x - 1.6}" y="${y - 0.6}" width="3.2" height="3.4" rx="0.8" fill="#2c332e"/>`
      + `<ellipse cx="${x}" cy="${y + 7.2}" rx="5.6" ry="6.6" fill="${cols[i]}" opacity="0.16"/>`
      + `<ellipse cx="${x}" cy="${y + 7}" rx="3" ry="4.3" fill="${cols[i]}"/>`
      + `<ellipse cx="${x - 0.9}" cy="${y + 5.6}" rx="0.8" ry="1.3" fill="#fff" opacity="0.55"/>`;
  });
  return out + '</svg>';
}

export function hollySvg() {
  const leaf = 'M0 0C2-2.600 3.500-5.200 6-4.200C6.400-6.600 9-7.200 11-5C12.200-7.600 15-7 16-4.400C18.200-5.400 20.500-3 23 0C20.500 3 18.200 5.400 16 4.400C15 7 12.200 7.600 11 5C9 7.200 6.400 6.600 6 4.200C3.500 5.200 2 2.600 0 0Z'.replace(/\.(\d)00/g, '.$1');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 30">`
    + `<g transform="translate(21 19) rotate(-152)"><path d="${leaf}" fill="#1f5a3c"/><path d="M1 0H21" stroke="#49a070" stroke-width="0.9" fill="none"/></g>`
    + `<g transform="translate(23 19) rotate(-28)"><path d="${leaf}" fill="#2c7a50"/><path d="M1 0H21" stroke="#6bbd8d" stroke-width="0.9" fill="none"/></g>`
    + `<g fill="#c22a35"><circle cx="19.500" cy="21" r="3.300"/><circle cx="25" cy="21.500" r="3.100"/><circle cx="22.200" cy="25.500" r="3.200"/></g>`.replace(/\.(\d)00/g, '.$1')
    + `<g fill="#fff" opacity="0.5"><circle cx="18.600" cy="20" r="0.9"/><circle cx="24.200" cy="20.500" r="0.8"/><circle cx="21.400" cy="24.500" r="0.8"/></g>`.replace(/\.(\d)00/g, '.$1')
    + `</svg>`;
}

/** A data URI a stylesheet can hold inside double quotes. */
export function dataUri(svg) {
  return 'url("data:image/svg+xml,' + svg.replace(/"/g, "'").replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E') + '")';
}

export const ART = { wreath: wreathSvg, bulbs: bulbsSvg, holly: hollySvg };

function lines() {
  return Object.entries(ART).map(([k, fn]) => `  --fest-art-${k}: ${dataUri(fn())};`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = new URL('../styles/festive.css', import.meta.url);
  const mode = process.argv[2];
  if (!mode) console.log(lines().join('\n'));
  else {
    let css = readFileSync(file, 'utf8');
    let ok = true;
    for (const line of lines()) {
      const name = line.trim().split(':')[0];
      const re = new RegExp(`^  ${name}: .*$`, 'm');
      if (!re.test(css)) { console.error(`festive-art: ${name} is not in styles/festive.css`); ok = false; continue; }
      if (css.match(re)[0] !== line) {
        if (mode === '--write') css = css.replace(re, () => line);
        else { console.error(`festive-art: ${name} in styles/festive.css is not what this file draws (run --write)`); ok = false; }
      }
    }
    if (mode === '--write') writeFileSync(file, css);
    console.log(ok ? 'festive-art: ok' : 'festive-art: FAILED');
    process.exit(ok ? 0 : 1);
  }
}
