"""
The world's and the aircraft's HD detail textures (src/features/textures-hd.js),
made from CC0 PBR sets by ambientCG (https://ambientcg.com, CC0 1.0).
Re-runnable; run it from this folder:

    python3 make-textures.py <dir of 1K sets> <dir of 2K sets> <out: assets/textures/hd>

Each set is a folder <Asset>/img/<Asset>_{1K,2K}-JPG_{Color,NormalGL,Roughness,
AmbientOcclusion}.jpg, as the ambientCG zips unpack. The 1K folder needs every
set in SETS below; the 2K folder only the ones in TWO_K.

WHAT IS MADE. Not colour maps: DETAIL maps, as the interiors' are
(tools/interiors/make-textures.py). A set's colour is divided by its own
average, lit a little from its normal map and its ambient occlusion, and
HALVED, so the game doubles it and multiplies the surface it already draws.
The runway keeps its paint and its rubber, the island its greens, an airliner
its livery — and each gains the photograph's grain. A detail map's average is
exactly one half, so its far mipmaps are flat: from the air it changes
nothing and cannot shimmer, and where it is not loaded (Low, offline, a failed
fetch) the surface is exactly what it was.

Greyscale details are PACKED three to a file (one texture unit, a third of
the bytes), saved 4:4:4 so a channel does not bleed into its neighbours:

    ground-a       R asphalt (runway, roads)   G concrete (apron, taxiways)   B stains and slab lines (a 64 m sheet)
    ground-n       RG the asphalt's normal     B its roughness (halved round its average)
    terrain-grass  RGB grass (colour detail: the blades' own yellows and greens)
    terrain-mix    R sand    G rock    B snow
    built          R wall concrete   G roof   B weather stains
    skin           R paint blotch    G scratches    B sheen (cloudy roughness)

1k/ is Medium; 2k/ is High and Ultra (only the files a player stands on);
built, skin and ground-n are 1K for every tier.
"""
import sys, os, json
import numpy as np
from PIL import Image

SRC1, SRC2, OUT = sys.argv[1], sys.argv[2], sys.argv[3]

SETS = ['Asphalt031', 'Concrete049', 'Concrete031', 'Grass004', 'Ground054', 'Rock030', 'Snow006',
        'Concrete048', 'Concrete034', 'Metal027', 'PaintedMetal004', 'Asphalt010']
TWO_K = ['Asphalt031', 'Concrete049', 'Grass004', 'Ground054', 'Rock030', 'Snow006']


def lin(a):
    a = a.astype(np.float32) / 255.0
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def load(asset, kind, size, mode='RGB'):
    """The set's map at `size`: the 2K file when there is one and it is wanted, else the 1K."""
    for src, tag in ((SRC2, '2K'), (SRC1, '1K')):
        if tag == '2K' and (size <= 1024 or asset not in TWO_K):
            continue
        p = f'{src}/{asset}/img/{asset}_{tag}-JPG_{kind}.jpg'
        if os.path.exists(p):
            im = Image.open(p).convert(mode)
            if im.size != (size, size):
                im = im.resize((size, size), Image.LANCZOS)
            return np.asarray(im)
    return None


def shade(asset, size, k):
    """A light from the upper left over the set's normal map: relief without a normal map in the game."""
    n = load(asset, 'NormalGL', size)
    if n is None or not k:
        return 1.0
    n = n.astype(np.float32) / 127.5 - 1.0
    L = np.array([-0.45, 0.5, 0.74], np.float32)
    L /= np.linalg.norm(L)
    d = n[..., 0] * L[0] + n[..., 1] * L[1] + n[..., 2] * L[2]
    return 1.0 + k * (d - L[2])


def detail(asset, size, kind='Color', contrast=0.2, light=0.0, ao=0.0, colour=False, lo=None):
    """
    The set's map over its own average, halved (0.5 = no change). `colour`
    keeps the three channels (each over its own average); otherwise the
    luminance. `lo`: also take out everything coarser than this many texels
    (a cloudy sheet's big blotches would show as a repeat from the air).
    """
    c = lin(load(asset, kind, size))
    if not colour:
        c = (c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722)[..., None]
    r = c / c.reshape(-1, c.shape[-1]).mean(0)
    r = r * (np.asarray(shade(asset, size, light))[..., None] if light else 1.0)
    if ao:
        a = load(asset, 'AmbientOcclusion', size)
        if a is not None:
            a = lin(a).mean(-1, keepdims=True)
            r = r * (1 - ao + ao * a / a.mean())
    if lo:
        # A periodic Gaussian low-pass (the sets tile), divided out.
        n = r.shape[0]
        f = np.fft.fftfreq(n)
        g = np.exp(-2 * (np.pi * lo) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
        for ch in range(r.shape[-1]):
            b = np.real(np.fft.ifft2(np.fft.fft2(r[..., ch]) * g))
            r[..., ch] = r[..., ch] / np.maximum(b, 1e-3)
    r = r / r.reshape(-1, r.shape[-1]).mean(0)
    # `contrast` is the spread wanted: the standard deviation of the doubled detail round 1.
    r = 1 + (r - 1) * (contrast / max(float(r.std()), 1e-6))
    # Exactly one half on average AFTER the clip, so the far mipmaps are flat.
    for _ in range(3):
        h = np.clip(r * 0.5, 0, 1)
        r = r * (0.5 / h.reshape(-1, h.shape[-1]).mean(0))
    return np.clip(r * 0.5, 0, 1)


def save(name, chans, q, sub=0):
    a = np.concatenate([c if c.ndim == 3 else c[..., None] for c in chans], -1)
    assert a.shape[-1] == 3, name
    p = f'{OUT}/{name}'
    os.makedirs(os.path.dirname(p), exist_ok=True)
    Image.fromarray(np.round(a * 255).astype(np.uint8)).save(p, quality=q, subsampling=sub, optimize=True, progressive=True)
    m = a.reshape(-1, 3)
    print(f'{name:28s} {os.path.getsize(p):8d} B  mean {m.mean(0).round(3)}  sd {m.std(0).round(3)}')
    return os.path.getsize(p)


def normal_rough(asset, size, nk=1.0):
    n = load(asset, 'NormalGL', size).astype(np.float32) / 255.0
    xy = 0.5 + (n[..., :2] - 0.5) * nk
    xy = xy - xy.reshape(-1, 2).mean(0) + 0.5
    return np.clip(xy, 0, 1)


sizes = {}
for tier, size, q in (('1k', 1024, 76), ('2k', 2048, 68)):
    sizes[f'{tier}/ground-a.jpg'] = save(f'{tier}/ground-a.jpg', [
        detail('Asphalt031', size, contrast=0.26, light=0.9, ao=0.5),
        detail('Concrete049', size, contrast=0.22, light=0.6, ao=0.4),
        detail('Concrete031', size, contrast=0.14),
    ], q)
    sizes[f'{tier}/terrain-grass.jpg'] = save(f'{tier}/terrain-grass.jpg', [
        detail('Grass004', size, contrast=0.3, light=0.5, ao=0.6, colour=True),
    ], q, sub=1)
    sizes[f'{tier}/terrain-mix.jpg'] = save(f'{tier}/terrain-mix.jpg', [
        detail('Ground054', size, contrast=0.16, light=1.2, ao=0.6),
        detail('Rock030', size, contrast=0.4, light=0.9, ao=0.6),
        detail('Snow006', size, contrast=0.12, light=1.6, ao=0.5),
    ], q)

sizes['ground-n.jpg'] = save('ground-n.jpg', [
    normal_rough('Asphalt031', 1024),
    detail('Asphalt031', 1024, kind='Roughness', contrast=0.3),
], 80)
sizes['built.jpg'] = save('built.jpg', [
    detail('Concrete048', 1024, contrast=0.16, light=0.8, ao=0.4),
    detail('Concrete034', 1024, contrast=0.14, light=0.8),
    detail('Concrete031', 1024, contrast=0.16),
], 80)
sizes['skin.jpg'] = save('skin.jpg', [
    detail('Metal027', 1024, contrast=0.14, lo=48),
    detail('PaintedMetal004', 1024, kind='Roughness', contrast=0.3),
    detail('Asphalt010', 1024, kind='Roughness', contrast=0.3, lo=96),
], 80)

print('medium', sum(v for k, v in sizes.items() if not k.startswith('2k/')), 'B')
print('high  ', sum(v for k, v in sizes.items() if not k.startswith('1k/')), 'B')
