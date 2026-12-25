#!/usr/bin/env python3
"""
The real night sky's three small files (src/features/night-sky.js), made from
three public sources. Nothing downloaded is run; this only reads them.

  python3 tools/sky/make-sky.py <inbox> [<out = assets/textures/sky>]

<inbox> is ~/Desktop/flightsim-models-inbox, holding (each with a SOURCE.txt):
  sky-bsc5/heasarc_bsc5p.tdat.gz               Yale Bright Star Catalogue 5 (Hoffleit & Warren), NASA HEASARC's copy
  sky-milkyway-svs4851/milkyway_2020_4k.exr    NASA/Goddard SVS "Deep Star Maps 2020", the Milky Way layer (no catalogue stars in it)
  sky-moon-svs4720/lroc_color_2k.jpg           NASA SVS "CGI Moon Kit", the LROC WAC colour map

It writes:
  stars.bin     every catalogue star with a place and a magnitude, brightest first, 6 bytes each:
                  u16 RA   (0..65535 = 0..360 deg, J2000)        little-endian
                  i16 Dec  (-32767..32767 = -90..+90 deg)
                  u8  V    ((V + 2) * 25: -2.0 .. 8.2 mag in steps of 0.04)
                  u8  B-V  ((B-V + 0.5) * 100: -0.5 .. 2.05)
  milkyway.jpg  2048x1024, plate carree in CELESTIAL coordinates as the source has it: the picture's centre is
                RA 0h and RA grows to the LEFT (u = 0.5 - RA/360), Dec +90 at the top. Square root of the light
                (the shader squares it), the sky's own even glow taken off so the dark of it is black.
  moon.jpg      512x512, the near side as it is seen (north up, Mare Crisium to the right), greys averaging one
                half over the disc: the shader doubles it, so a full moon is as bright as the plain disc it replaces.

Needs python3 with numpy and Pillow, and ffmpeg (to read the EXR).
"""
import gzip
import os
import struct
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image


def stars(inbox, out):
    path = os.path.join(inbox, 'sky-bsc5', 'heasarc_bsc5p.tdat.gz')
    fields, rows, data = None, [], False
    with gzip.open(path, 'rt', encoding='latin-1') as f:
        for line in f:
            line = line.rstrip('\n')
            if line.startswith('line[1] ='):
                fields = line.split('=', 1)[1].split()
            elif line == '<DATA>':
                data = True
            elif line == '<END>':
                data = False
            elif data:
                rows.append(line.split('|'))
    ix = {k: fields.index(k) for k in ('ra', 'dec', 'vmag', 'bv_color')}
    recs = []
    for r in rows:
        try:
            ra, dec, v = float(r[ix['ra']]), float(r[ix['dec']]), float(r[ix['vmag']])
        except ValueError:
            continue  # the catalogue's fourteen entries that are not stars (novae, clusters) have no place
        try:
            bv = float(r[ix['bv_color']])
        except ValueError:
            bv = 0.6  # no colour measured: a sun-like white
        recs.append((v, ra, dec, bv))
    recs.sort()
    buf = bytearray()
    for v, ra, dec, bv in recs:
        buf += struct.pack(
            '<HhBB',
            int(round(ra / 360 * 65536)) % 65536,
            max(-32767, min(32767, int(round(dec / 90 * 32767)))),
            max(0, min(255, int(round((v + 2) * 25)))),
            max(0, min(255, int(round((bv + 0.5) * 100)))),
        )
    with open(os.path.join(out, 'stars.bin'), 'wb') as f:
        f.write(buf)
    print(f'stars.bin: {len(recs)} stars of {len(rows)} entries, {len(buf)} B; brightest V {recs[0][0]}, faintest {recs[-1][0]}')


def milkyway(inbox, out, w=2048, quality=86):
    src = os.path.join(inbox, 'sky-milkyway-svs4851', 'milkyway_2020_4k.exr')
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'mw.raw')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', raw], check=True)
        a = np.fromfile(raw, dtype='<f4').reshape(3, 2048, 4096)
    rgb = np.stack([a[2], a[0], a[1]], axis=-1)  # planes are G, B, R
    k = 4096 // w
    rgb = rgb.reshape(2048 // k, k, w, k, 3).mean(axis=(1, 3))
    # The even glow of the whole sky (the darkest tenth, away from the band) comes off: where there is no Milky Way, nothing is added.
    lum = rgb.mean(axis=-1)
    floor = np.percentile(lum, 12)
    rgb = np.clip(rgb - floor * 1.15, 0, None)
    # Smoothed (a bell 2 px wide, round the sky in x): the source is grainy with stars too faint to be stars here, and
    # that grain, squared up by the JPEG's blocks, showed as a mottle in the dark between the real stars.
    ker = np.exp(-0.5 * (np.arange(-6, 7) / 2.0) ** 2)
    ker /= ker.sum()
    sm = np.zeros_like(rgb)
    for i, kv in enumerate(ker):
        sm += kv * np.roll(rgb, i - 6, axis=1)
    pad = np.pad(sm, ((6, 6), (0, 0), (0, 0)), mode='edge')
    rgb = np.zeros_like(sm)
    for i, kv in enumerate(ker):
        rgb += kv * pad[i:i + sm.shape[0]]
    # Gain: the bright clouds of Sagittarius just under full scale; square-rooted for the 8 bits.
    gain = 1.0 / np.percentile(rgb.max(axis=-1), 99.9)
    enc = np.sqrt(np.clip(rgb * gain, 0, 1))
    Image.fromarray((enc * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'milkyway.jpg'), quality=quality, optimize=True, progressive=True, subsampling=2)
    print(f'milkyway.jpg: {w}x{w // 2}, floor {floor:.4f}, gain {gain:.3f}, {os.path.getsize(os.path.join(out, "milkyway.jpg"))} B')


def moon(inbox, out, n=512, quality=80):
    src = Image.open(os.path.join(inbox, 'sky-moon-svs4720', 'lroc_color_2k.jpg')).convert('RGB')
    m = np.asarray(src, dtype=np.float32) / 255.0
    H, W, _ = m.shape
    # 3x3 supersampled orthographic view of the near side: x to the right (east, +longitude), y up (north).
    s = 3
    c = (np.arange(n * s) + 0.5) / (n * s) * 2 - 1
    x, y = np.meshgrid(c, -c)
    r2 = x * x + y * y
    inside = r2 < 1
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    lat = np.arcsin(np.clip(y, -1, 1))
    lon = np.arctan2(x, z)
    u = (lon / (2 * np.pi) + 0.5) * W - 0.5
    v = (0.5 - lat / np.pi) * H - 0.5
    u0, v0 = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = (u - u0)[..., None], (v - v0)[..., None]
    def px(uu, vv):
        return m[np.clip(vv, 0, H - 1), uu % W]
    img = (px(u0, v0) * (1 - fu) + px(u0 + 1, v0) * fu) * (1 - fv) + (px(u0, v0 + 1) * (1 - fu) + px(u0 + 1, v0 + 1) * fu) * fv
    lin = img ** 2.2  # the map is display-encoded; the averaging and the brightness are in light
    lin[~inside] = 0
    mean = lin[inside].mean()
    # The limb's own grey outside the disc, so the shader's soft edge and the texture filter never pull black in.
    edge = lin[(r2 > 0.92) & inside].mean(axis=0)
    lin[~inside] = edge
    lin = lin.reshape(n, s, n, s, 3).mean(axis=(1, 3))
    lin = lin * (0.5 / mean)
    enc = np.clip(lin, 0, 1) ** (1 / 2.2)
    Image.fromarray((enc * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'moon.jpg'), quality=quality, optimize=True, progressive=True)
    print(f'moon.jpg: {n}x{n}, disc mean {mean:.4f} -> 0.5, clipped {(lin > 1).mean() * 100:.2f}% , {os.path.getsize(os.path.join(out, "moon.jpg"))} B')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    inbox = os.path.expanduser(sys.argv[1])
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'textures', 'sky')
    os.makedirs(out, exist_ok=True)
    stars(inbox, out)
    milkyway(inbox, out)
    moon(inbox, out)
