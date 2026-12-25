"""
The geese's picture: eight moments of a wingbeat, cut from one real photograph.

  python3 tools/geese/build_atlas.py <canada-geese-6701322403.jpg> assets/models/real/geese/geese.webp

Source: "Canada geese", U.S. Fish and Wildlife Service Headquarters, public domain,
https://commons.wikimedia.org/wiki/File:Canada_geese_(6701322403).jpg
(sha256 710c03db53048807cad278aa424b6da01c00b29c298726337ee4dfa54e559a59).
The birds are cut from the sky (the sky is fitted and taken out of their edges), turned to one
size with the bill at one place, and laid out in the order of a beat: wings up, down, up again.
Nothing is painted.
"""
import sys, numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
pil = Image.open(src).convert('RGB')
im = np.asarray(pil).astype(np.float32) / 255
def blur(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
def dilate(m, k): return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(k))) > 127
sky0 = np.median(im.reshape(-1, 3), axis=0)
mask0 = dilate(np.linalg.norm(im - sky0, axis=2) > 0.12, 15)
w = (~mask0).astype(np.float32)
bw = np.maximum(blur(w, 40), 1e-3)
sky = np.stack([blur(im[..., c] * w, 40) / bw for c in range(3)], axis=2)
d = np.linalg.norm(im - sky, axis=2)
alpha = np.clip((d - 0.035) / 0.10, 0, 1)
# label at quarter size
q = 4
small = np.asarray(Image.fromarray(((alpha > 0.5) * 255).astype(np.uint8)).resize((im.shape[1] // q, im.shape[0] // q), Image.BOX)) > 40
small = dilate(small, 3)
lab = np.zeros(small.shape, np.int32); n = 0; boxes = []
H, W = small.shape
for y in range(H):
    for x in range(W):
        if small[y, x] and not lab[y, x]:
            n += 1; st = [(y, x)]; lab[y, x] = n; y0 = y1 = y; x0 = x1 = x; cnt = 0
            while st:
                a, b = st.pop(); cnt += 1
                y0 = min(y0, a); y1 = max(y1, a); x0 = min(x0, b); x1 = max(x1, b)
                for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    aa, bb = a + da, b + db
                    if 0 <= aa < H and 0 <= bb < W and small[aa, bb] and not lab[aa, bb]:
                        lab[aa, bb] = n; st.append((aa, bb))
            if cnt > 150: boxes.append((x0, n, y0, y1, x1))
boxes.sort()
big = np.asarray(Image.fromarray(lab.astype(np.uint8)).resize((W * q, H * q), Image.NEAREST))

# One beat, by eye: up, coming down, level, lower, down; then the upstroke: lower, level, upper.
ORDER = [8, 3, 6, 2, 10, 5, 0, 1]
CELL = 128
BODY = 112   # bill tip to tail tip, in a cell
BILL = (122, 64)
atlas = np.zeros((CELL * 2, CELL * 4, 4), np.float32)
mean = np.zeros(3); wsum = 0
for n, k in enumerate(ORDER):
    x0, idx, y0, y1, x1 = boxes[k]
    pad = 10
    Y0, Y1 = max(0, y0 * q - pad), min(im.shape[0], (y1 + 1) * q + pad)
    X0, X1 = max(0, x0 * q - pad), min(im.shape[1], (x1 + 1) * q + pad)
    own = dilate((big[Y0:Y1, X0:X1] == idx).astype(np.float32), 9)
    a = alpha[Y0:Y1, X0:X1] * own
    # the bird's own colour at its edge: take the sky back out
    rgb = (im[Y0:Y1, X0:X1] - (1 - a[..., None]) * sky[Y0:Y1, X0:X1]) / np.maximum(a[..., None], 0.2)
    rgb = np.clip(rgb, 0, 1)
    cols = np.where(a.max(axis=0) > 0.5)[0]
    xl, xr = cols.min(), cols.max()
    rows = np.where(a[:, xr - 3:xr + 1].max(axis=1) > 0.5)[0]
    yb = int(rows.mean())
    s = BODY / float(xr - xl)
    cell = Image.fromarray((np.dstack([rgb * a[..., None], a]) * 255).astype(np.uint8), 'RGBA')  # premultiplied, to scale cleanly
    w2, h2 = max(1, round(cell.width * s)), max(1, round(cell.height * s))
    cell = np.asarray(cell.resize((w2, h2), Image.LANCZOS)).astype(np.float32) / 255
    ox = BILL[0] - round(xr * s); oy = BILL[1] - round(yb * s)
    cx, cy = (n % 4) * CELL, (n // 4) * CELL
    for yy in range(h2):
        ty = oy + yy
        if ty < 1 or ty >= CELL - 1: continue
        xa, xb = max(1, ox), min(CELL - 1, ox + w2)
        if xb > xa: atlas[cy + ty, cx + xa:cx + xb] = cell[yy, xa - ox:xb - ox]
    m = cell[..., 3] > 0.9
    mean += (cell[..., :3][m] / cell[..., 3:][m]).sum(axis=0); wsum += m.sum()
    print(n, 'bird', k, 'scale %.3f' % s)
mean /= wsum
a = atlas[..., 3:]
rgb = np.where(a > 0.02, atlas[..., :3] / np.maximum(a, 0.02), mean)   # straight colour; the bird's own mean where there is none
out_im = Image.fromarray((np.clip(np.dstack([rgb, a]), 0, 1) * 255).astype(np.uint8), 'RGBA')
out_im.save(out, 'WEBP', quality=92, method=6, exact=True)
print('wrote', out, out_im.size)
