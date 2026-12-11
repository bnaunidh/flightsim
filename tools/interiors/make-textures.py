"""
The interiors' textures (features/interiors/materials.js), made from CC0 PBR
sets by ambientCG (https://ambientcg.com, CC0 1.0) and from patterns drawn
here. Run it from this folder with the extracted 1K-JPG maps beside each other:

    python3 make-textures.py <dir with <Asset>/img/<Asset>_1K-JPG_Color.jpg ...> <out dir>

DETAIL maps (wood, leather, metal, panel, stone): the colour map divided by
its own average, times a light baked from the normal map and the ambient
occlusion map, HALVED — so the game multiplies it by two and by each vertex's
own colour: the surface keeps the colour the furniture gives it (and falls
back to exactly that colour where the texture is not loaded: Low quality),
and gains the material's grain. COLOUR maps (the carpets, the galley floor):
drawn here, the carpets over the pile of a real carpet.

Everything is kept LOW in contrast: a grain or a pattern that goes
light-dark-light more than three times a second past a pixel as you walk is a
flicker by the game's own measure (tests/flicker-probe.js: a twentieth of the
display's range), and a cabin's walls and floor are most of the screen. The
first cut of these (twice the contrast) measured 10 to 14 points of the screen
more than the untextured cabin, walking. These measure within a point of it in
business and the lounge, and four points over it in first class (the walnut's
grain on the suites' walls, a hand from your shoulder), where the walk as a
whole measures what the first build's did.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

def lin(a):
    a = a.astype(np.float32) / 255.0
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)

def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)

def load(asset, kind, size=None, crop=None, rot=0):
    p = f'{SRC}/{asset}/img/{asset}_1K-JPG_{kind}.jpg'
    if not os.path.exists(p):
        return None
    im = Image.open(p).convert('RGB')
    if rot:
        im = im.rotate(rot, expand=True)
    if crop:
        im = im.crop((0, 0, crop, crop))
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im)

def tileable(a, m=24):
    """Cross-fade the edges so a crop repeats without a seam."""
    h, w = a.shape[:2]
    out = a.copy()
    for i in range(m):
        t = 0.5 + 0.5 * i / m
        out[i] = a[i] * t + a[h - 1 - i] * (1 - t)
        out[h - 1 - i] = a[h - 1 - i] * t + a[i] * (1 - t)
    b = out.copy()
    for i in range(m):
        t = 0.5 + 0.5 * i / m
        out[:, i] = b[:, i] * t + b[:, w - 1 - i] * (1 - t)
        out[:, w - 1 - i] = b[:, w - 1 - i] * t + b[:, i] * (1 - t)
    return out

def shade(asset, size, crop, rot, k):
    n = load(asset, 'NormalGL', size, crop, rot)
    if n is None:
        return 1.0
    n = n.astype(np.float32) / 127.5 - 1.0
    L = np.array([-0.45, 0.5, 0.74], np.float32)
    L /= np.linalg.norm(L)
    d = n[..., 0] * L[0] + n[..., 1] * L[1] + n[..., 2] * L[2]
    return (1.0 + k * (d - L[2]))[..., None]

def detail(name, asset, size=512, crop=None, rot=0, contrast=1.0, light=1.0, ao=0.6, grey=0.0, q=82):
    c = lin(load(asset, 'Color', size, crop, rot))
    mean = c.reshape(-1, 3).mean(0)
    r = c / mean
    if grey:
        g = r.mean(-1, keepdims=True)
        r = r * (1 - grey) + g * grey
    r = 1 + (r - 1) * contrast
    r = r * shade(asset, size, crop, rot, light)
    a = load(asset, 'AmbientOcclusion', size, crop, rot)
    if a is not None and ao:
        a = lin(a).mean(-1, keepdims=True)
        r = r * (1 - ao + ao * a / a.mean())
    r = r / r.reshape(-1, 3).mean(0)
    if crop:
        r = tileable(r)
    out = srgb(np.clip(0.5 * r, 0, 1))
    Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.jpg', quality=q, optimize=True, progressive=True)
    luma = (out * 255) @ np.array([0.2126, 0.7152, 0.0722])
    print(f'{name}: {os.path.getsize(f"{OUT}/{name}.jpg")} B, mean colour {np.round(mean, 3)}, luma sd {luma.std():.1f}/255')

detail('wood', 'Wood049', 512, rot=0, contrast=0.5, light=0.25, q=84)
detail('leather', 'Leather035D', 512, crop=512, contrast=0.5, light=0.6, ao=0.35, grey=0.6)
detail('metal', 'Metal009', 512, contrast=0.7, light=0.25, grey=0.8)
detail('panel', 'Fabric082A', 512, crop=512, contrast=0.4, light=0.35, ao=0.25, grey=0.8)
detail('stone', 'Marble016', 512, contrast=0.4, light=0.2, grey=0.3)

# ---- the carpets: a pattern of our own over the pile of a real carpet ----
def pile(size):
    c = lin(load('Carpet012', 'Color', size))
    r = c.mean(-1, keepdims=True)
    r = r / r.mean()
    r = r * shade('Carpet012', size, None, 0, 0.9)
    a = lin(load('Carpet012', 'AmbientOcclusion', size)).mean(-1, keepdims=True)
    r = r * (0.5 + 0.5 * a / a.mean())
    return r / r.mean()

def carpet(name, size, draw, soft=0.8, pilek=0.18, q=84):
    S = 4
    im = Image.new('RGB', (size * S, size * S))
    draw(ImageDraw.Draw(im), size * S)
    im = im.resize((size, size), Image.LANCZOS).filter(ImageFilter.GaussianBlur(soft))
    c = lin(np.asarray(im)) * (1 + (pile(size) - 1) * pilek)
    out = srgb(c)
    Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.jpg', quality=q, optimize=True, progressive=True)
    luma = (out * 255) @ np.array([0.2126, 0.7152, 0.0722])
    print(f'{name}: {os.path.getsize(f"{OUT}/{name}.jpg")} B, luma sd {luma.std():.1f}/255, mean {np.round(out.reshape(-1, 3).mean(0) * 255)}')

def first(d, n):
    # FIRST: deep burgundy in broad bands a shade apart, a fine gold pinstripe down the middle of every other band.
    # LENGTHWISE on purpose (the image's vertical is the cabin's length): a pattern that repeats ALONG the cabin goes
    # light-dark past every pixel of the floor as you walk the aisle. The first cut of this was a lattice of lozenges
    # with gold knots: measured with the flash gate's probe, the whole floor flickered at a walk. Stripes down the
    # cabin do not change as you walk along them. One tile is 1.2 m: four bands across.
    d.rectangle([0, 0, n, n], fill=(74, 30, 40))
    q = n // 4
    for i in range(4):
        x = i * q
        d.rectangle([x + q // 4, 0, x + 3 * q // 4, n], fill=(84, 35, 46))
        if i % 2 == 0:
            d.rectangle([x + q // 2 - n // 160, 0, x + q // 2 + n // 160, n], fill=(150, 112, 62))

def business(d, n):
    # BUSINESS: slate blue in narrower bands a shade apart, a pale line between every third pair. Lengthwise, as above.
    d.rectangle([0, 0, n, n], fill=(40, 52, 76))
    q = n // 8
    for i in range(8):
        x = i * q
        if i % 2:
            d.rectangle([x, 0, x + q, n], fill=(47, 60, 86))
        if i % 4 == 0:
            d.rectangle([x - n // 240, 0, x + n // 240, n], fill=(92, 106, 132))

def runner(d, n):
    # The aisle runner of the premium cabins: plain deep red, a gold line a hand in from each edge (u across the runner).
    d.rectangle([0, 0, n, n], fill=(96, 34, 44))
    for x in (0.1, 0.9):
        d.line([(int(x * n), 0), (int(x * n), n)], fill=(176, 138, 78), width=n // 64)

carpet('carpet-first', 512, first)
carpet('carpet-business', 512, business)

# ---- the galley floor: a non-slip vinyl, drawn (no source image) ----
rng = np.random.default_rng(7)
n = 256
base = np.ones((n, n, 3), np.float32) * np.array([0.35, 0.37, 0.39], np.float32)
speck = rng.normal(0, 1, (n, n)).astype(np.float32)
speck = np.asarray(Image.fromarray(((speck * 40) + 128).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 128 - 1
v = base * (1 + 0.05 * speck[..., None])
yy, xx = np.mgrid[0:n, 0:n]
# Raised studs on a 32 px grid (8 to a 0.5 m tile): a soft highlight above, a soft shade below each.
cx = (xx % 32) - 16
cy = (yy % 32) - 16
rr = np.sqrt(cx * cx + cy * cy)
stud = np.clip(1 - rr / 7.0, 0, 1)
v = v * (1 + 0.05 * stud[..., None] * np.where(cy < 0, 1.0, -0.6)[..., None])
out = np.clip(v, 0, 1)
Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/vinyl.jpg', quality=80, optimize=True, progressive=True)
print('vinyl:', os.path.getsize(f'{OUT}/vinyl.jpg'), 'B')
tot = sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT) if f.endswith('.jpg'))
print('TOTAL', tot, 'B')
