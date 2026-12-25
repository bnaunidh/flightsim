"""
The sea animals' models, from the downloads to the files the game reads.

    Blender -b -P tools/sealife/build_models.py -- <kind> <download.glb> <work dir>

Run by tools/sealife/build.sh, which then packs the result (meshopt + KTX2).
Nothing in the download is executed: it is read as a model, once.

What is done to a download (said again in assets/models/LICENSES.md):
  - the rig and its animation are left out (the game bends the body itself, in the vertex shader);
  - turned nose to +X, up +Y, the middle of its length at the origin, scaled to the animal's real length;
  - welded and subdivided (the sources are low-polygon: 447 and 406 triangles), shaded smooth;
  - unwrapped, and its colour map PAINTED HERE from the animal's real colouring: both sources are
    coloured by flat swatches (two materials; a 32 x 32 palette), so there is no picture of theirs to keep;
  - two levels of detail, `<kind>` and `<kind>_lod1`.
"""
import bpy
import bmesh
import sys
import os
import math
import numpy as np
from mathutils import Matrix, Vector

kind, src, work = sys.argv[sys.argv.index('--') + 1:][:3]
LENGTH = {'whale': 13.5, 'dolphin': 2.25}[kind]
LEVELS = {'whale': (2, 1), 'dolphin': (2, 1)}[kind]
TEX = {'whale': 512, 'dolphin': 256}[kind]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert objs, 'no mesh in the download'
for o in objs:
    for m in list(o.modifiers):
        o.modifiers.remove(m)
bpy.ops.object.select_all(action='DESELECT')
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
if len(objs) > 1:
    bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
mw = ob.matrix_world.copy()
ob.parent = None
ob.matrix_world = mw
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data

# --- the animal's own frame: long axis -> X (nose +X), up Z (Blender), lateral Y
V = np.array([v.co[:] for v in me.vertices])
ext = V.max(0) - V.min(0)
long_ax = int(np.argmax(ext))
up_ax = 2
lat_ax = [a for a in (0, 1, 2) if a not in (long_ax, up_ax)][0]
P = np.stack([V[:, long_ax], V[:, lat_ax], V[:, up_ax]], 1)
P[:, 0] -= (P[:, 0].max() + P[:, 0].min()) / 2
L0 = P[:, 0].max() - P[:, 0].min()
# the flukes are the wide end
def width(sel):
    return P[sel, 1].max() - P[sel, 1].min()
front = P[:, 0] > 0.42 * L0
back = P[:, 0] < -0.42 * L0
if width(front) > width(back):
    P[:, 0] *= -1
    P[:, 1] *= -1
P *= LENGTH / L0
P[:, 1] -= (P[:, 1].max() + P[:, 1].min()) / 2
# the origin on the body's own middle line: a section clear of the fins and the flippers
sec = {'whale': (0.05, 0.15, 0.05), 'dolphin': (0.2, 0.3, 0.03)}[kind]
core = (P[:, 0] > sec[0] * LENGTH) & (P[:, 0] < sec[1] * LENGTH) & (np.abs(P[:, 1]) < sec[2] * LENGTH)
P[:, 2] -= (P[core, 2].max() + P[core, 2].min()) / 2
for v, p in zip(me.vertices, P):
    v.co = p
me.update()
# a mirrored axis flips the winding: let Blender put the normals outside again
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=LENGTH * 2e-4)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me)
bm.free()
while me.materials:
    me.materials.pop()
for uv in list(me.uv_layers):
    me.uv_layers.remove(uv)


def level(n, name):
    o = ob.copy()
    o.data = ob.data.copy()
    o.name = name
    bpy.context.scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if n > 0:
        m = o.modifiers.new('sub', 'SUBSURF')
        m.levels = n
        m.render_levels = n
        bpy.ops.object.modifier_apply(modifier='sub')
    # subdivision shrinks a coarse cage: back to the real length
    W = np.array([v.co[:] for v in o.data.vertices])
    s = LENGTH / (W[:, 0].max() - W[:, 0].min())
    c = (W[:, 0].max() + W[:, 0].min()) / 2
    for v in o.data.vertices:
        v.co.x = (v.co.x - c) * s
        v.co.y *= s
        v.co.z *= s
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
    return o


lod0 = level(LEVELS[0], kind)
lod1 = level(LEVELS[1], kind + '_lod1')
bpy.data.objects.remove(ob)

# ------------------------------------------------------------------ the colour map
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hash3(p, s=1.0):
    q = np.sin(p[:, 0] * 12.9898 * s + p[:, 1] * 78.233 * s + p[:, 2] * 37.719 * s) * 43758.5453
    return q - np.floor(q)


def vnoise(p, f):
    """Smooth value noise in 3D, 0..1."""
    q = p * f
    i = np.floor(q)
    t = q - i
    t = t * t * (3 - 2 * t)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                out = out + w * hash3(i + np.array([dx, dy, dz]), 0.31)
    return out


def fbm(p, f):
    return (vnoise(p, f) + 0.5 * vnoise(p + 7.3, f * 2.1) + 0.25 * vnoise(p - 3.1, f * 4.3)) / 1.75


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def paint_whale(p, n):
    """A North Atlantic humpback: slate-black above, pleated pale throat, long white flippers, flukes white beneath with a black edge. Linear RGB."""
    L = LENGTH
    x, y, z = p[:, 0] / L, np.abs(p[:, 1]) / L, p[:, 2] / L
    dark = np.array([0.020, 0.023, 0.028])
    white = np.array([0.78, 0.79, 0.76])
    grey = np.array([0.16, 0.17, 0.18])
    m = fbm(p, 1.6)
    fine = fbm(p, 9.0)
    col = dark[None, :] * (0.75 + 0.6 * m[:, None]) + 0.012 * fine[:, None]
    # the belly: pale from the chin to the navel, only what faces down, its edge broken up as on a real animal
    under = smooth(0.42, 0.8, -n[:, 2] + 0.25 * (m - 0.5)) * smooth(-0.3, -0.12, x) * smooth(0.02, 0.07, -z)
    pale = white[None, :] * (0.55 + 0.35 * fine[:, None])
    # throat pleats: grooves running fore and aft
    ang = np.arctan2(p[:, 1], -p[:, 2])
    groove = 0.5 + 0.5 * np.cos(ang * 26.0)
    pleat = smooth(-0.05, 0.3, x)
    pale = pale * (1 - 0.45 * pleat[:, None] * smooth(0.55, 0.95, groove)[:, None])
    col = col * (1 - under[:, None]) + pale * under[:, None]
    # the flippers: white, both sides, a little dark at the root on top
    off = np.maximum(smooth(0.085, 0.105, y), smooth(0.105, 0.125, -z))
    flip = off * smooth(-0.08, -0.03, x) * (1 - smooth(0.31, 0.36, x))
    root = (1 - smooth(0.1, 0.16, y)) * smooth(0.0, 0.5, n[:, 2])
    fl = white[None, :] * (0.8 + 0.25 * m[:, None]) * (1 - 0.5 * root[:, None])
    col = col * (1 - flip[:, None]) + fl * flip[:, None]
    # the flukes: black above; beneath, white lobes inside a black trailing edge and a dark middle
    beneath = smooth(0.0, 0.4, -n[:, 2])
    lobe = smooth(0.012, 0.035, y) * smooth(-0.497, -0.468, x) * (1 - smooth(-0.42, -0.40, x)) * (0.6 + 0.6 * m)
    lobe = np.clip(lobe, 0, 1) * beneath
    col = col * (1 - lobe[:, None]) + white[None, :] * 0.9 * lobe[:, None]
    # scars and rake marks: a few pale scratches on the back and flanks
    sc = smooth(0.93, 0.97, vnoise(p * np.array([0.35, 2.4, 2.4]), 1.3)) * (1 - under) * (1 - flip)
    col = col * (1 - 0.35 * sc[:, None]) + grey[None, :] * 0.35 * sc[:, None]
    return col


def paint_dolphin(p, n):
    """A short-beaked common dolphin: dark cape dipping to a V under the fin, ochre flank ahead of it, pale grey behind, white belly."""
    L = LENGTH
    x, z = p[:, 0] / L, p[:, 2] / L
    y = np.abs(p[:, 1]) / L
    cape = np.array([0.040, 0.045, 0.055])
    ochre = np.array([0.42, 0.33, 0.17])
    grey = np.array([0.30, 0.33, 0.36])
    white = np.array([0.78, 0.79, 0.78])
    m = fbm(p, 6.0)
    xd = -0.03  # under the dorsal fin, where the cape's V comes lowest
    # how far round the body the cape reaches, read from which way the skin faces: the top only, and low on the flank at the V
    reach = 0.42 - 0.75 * np.exp(-((x - xd) / 0.11) ** 2) + 0.25 * smooth(0.3, 0.45, x)
    c_cape = smooth(-0.07, 0.07, n[:, 2] - reach)
    c_belly = smooth(0.38, 0.55, -n[:, 2]) * (1 - smooth(-0.42, -0.36, -x) * 0)
    blend = smooth(-0.04, 0.04, x - xd)[:, None]
    flank = grey[None, :] * (1 - blend) + ochre[None, :] * blend
    col = flank * (0.9 + 0.2 * m[:, None])
    col = col * (1 - c_belly[:, None]) + white[None, :] * c_belly[:, None]
    col = col * (1 - c_cape[:, None]) + cape[None, :] * c_cape[:, None]
    # dark fins, flukes, beak tip, and the stripe from the eye to the flipper
    dark = np.maximum.reduce([
        1 - smooth(-0.44, -0.39, x),                                           # the flukes
        smooth(0.095, 0.11, y) * smooth(-0.02, 0.02, x) * (1 - smooth(0.32, 0.36, x)),  # the flippers, off the body's side
        smooth(0.10, 0.115, -z) * smooth(0.0, 0.04, x) * (1 - smooth(0.32, 0.36, x)),   # ... and below it
        smooth(0.095, 0.11, z) * (1 - smooth(0.12, 0.16, x)),                  # the dorsal fin above the back
        smooth(0.455, 0.49, x) * 0.6,                                          # beak tip
    ])
    stripe = np.exp(-((z + 0.02 + 0.2 * (x - 0.36)) / 0.009) ** 2) * smooth(0.2, 0.25, x) * (1 - smooth(0.37, 0.41, x))
    dark = np.clip(np.maximum(dark, stripe * 0.8), 0, 1)
    col = col * (1 - dark[:, None]) + cape[None, :] * dark[:, None]
    return col


PAINT = {'whale': paint_whale, 'dolphin': paint_dolphin}[kind]


def bake(o, size):
    me = o.data
    me.calc_loop_triangles()
    uv = np.array([l.uv[:] for l in me.uv_layers.active.data])
    co = np.array([v.co[:] for v in me.vertices])
    no = np.array([v.normal[:] for v in me.vertices])
    img = np.zeros((size, size, 3), np.float32)
    hit = np.zeros((size, size), bool)
    for t in me.loop_triangles:
        U = uv[list(t.loops)] * size
        Pv = co[list(t.vertices)]
        Nv = no[list(t.vertices)]
        x0, y0 = np.floor(U.min(0) - 1).astype(int)
        x1, y1 = np.ceil(U.max(0) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (U[1, 1] - U[2, 1]) * (U[0, 0] - U[2, 0]) + (U[2, 0] - U[1, 0]) * (U[0, 1] - U[2, 1])
        if abs(d) < 1e-12:
            continue
        a = ((U[1, 1] - U[2, 1]) * (gx - U[2, 0]) + (U[2, 0] - U[1, 0]) * (gy - U[2, 1])) / d
        b = ((U[2, 1] - U[0, 1]) * (gx - U[2, 0]) + (U[0, 0] - U[2, 0]) * (gy - U[2, 1])) / d
        c = 1 - a - b
        e = -0.6 / max(1.0, math.sqrt(abs(d)))  # a texel's worth of bleed over the edge
        inside = (a >= e) & (b >= e) & (c >= e)
        if not inside.any():
            continue
        w = np.stack([a[inside], b[inside], c[inside]], 1)
        w = np.clip(w, 0, 1)
        w /= w.sum(1, keepdims=True)
        pp = w @ Pv
        nn = w @ Nv
        nn /= np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
        ys, xs = np.nonzero(inside)
        img[ys + y0, xs + x0] = PAINT(pp, nn)
        hit[ys + y0, xs + x0] = True
    # push the colours out past the islands' edges, so no mip level reads the empty ground
    for _ in range(24):
        if hit.all():
            break
        acc = np.zeros_like(img)
        cnt = np.zeros(hit.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s = np.roll(hit, (dy, dx), (0, 1))
            acc += np.roll(img, (dy, dx), (0, 1)) * s[:, :, None]
            cnt += s
        new = (~hit) & (cnt > 0)
        img[new] = acc[new] / cnt[new][:, None]
        hit = hit | new
    img[~hit] = img[hit].mean(0)
    return img


img0 = bake(lod0, TEX)
png = os.path.join(work, kind + '.png')
bimg = bpy.data.images.new(kind, TEX, TEX, alpha=False)
rgba = np.ones((TEX, TEX, 4), np.float32)
rgba[:, :, :3] = srgb(img0)
bimg.pixels.foreach_set(rgba.ravel())
bimg.filepath_raw = png
bimg.file_format = 'PNG'
bimg.save()

mat = bpy.data.materials.new(kind)
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = bpy.data.images.load(png)
mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.32
bsdf.inputs['Metallic'].default_value = 0.0

# LOD 1 wears LOD 0's picture: its own unwrap is painted over the same picture only if it lands on the
# same islands, which a different mesh's does not, so its UVs are taken from the nearest LOD 0 surface.
def copy_uv(dst, src_o):
    from mathutils.bvhtree import BVHTree
    sm = src_o.data
    sm.calc_loop_triangles()
    tris = [tuple(t.vertices) for t in sm.loop_triangles]
    bvh = BVHTree.FromPolygons([v.co[:] for v in sm.vertices], tris)
    suv = sm.uv_layers.active.data
    dm = dst.data
    duv = dm.uv_layers.active.data
    for poly in dm.polygons:
        cen = poly.center
        _, _, fi, _ = bvh.find_nearest(cen)
        t = sm.loop_triangles[fi]
        A, B, C = (sm.vertices[i].co for i in t.vertices)
        for li in poly.loop_indices:
            q = dm.vertices[dm.loops[li].vertex_index].co
            # barycentric in the source triangle's plane
            v0, v1, v2 = B - A, C - A, q - A
            d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
            den = d00 * d11 - d01 * d01 or 1e-12
            b = (d11 * d20 - d01 * d21) / den
            c = (d00 * d21 - d01 * d20) / den
            a = 1 - b - c
            ua, ub, uc = (Vector(suv[l].uv) for l in t.loops)
            duv[li].uv = ua * a + ub * b + uc * c


copy_uv(lod1, lod0)
for o in (lod0, lod1):
    o.data.materials.append(mat)
    # glTF is Y up: the exporter turns Blender's Z up for us (nose stays +X)

for o in list(bpy.context.scene.objects):
    if o not in (lod0, lod1):
        bpy.data.objects.remove(o)
root = bpy.data.objects.new('sealife-' + kind, None)
bpy.context.scene.collection.objects.link(root)
for o in (lod0, lod1):
    o.parent = root
CREDIT = {
    'whale': {'license': 'CC0 1.0', 'credit': '"Whale" by Quaternius', 'source': 'https://poly.pizza/m/JGFwp6xWgk'},
    'dolphin': {'license': 'CC BY 3.0', 'credit': '"Dolphin" by Poly by Google', 'source': 'https://poly.pizza/m/6hMLIu8wZP8'},
}[kind]
for k, v in CREDIT.items():
    root[k] = v
root['changes'] = 'rig and animation left out; turned, centred and scaled to the real length; welded, subdivided and shaded smooth; unwrapped and its colour map painted for this game (the source is coloured by flat swatches); a simpler copy added (LOD 1); packed (meshopt, KTX2)'
root['length'] = LENGTH
bpy.ops.object.select_all(action='SELECT')
out = os.path.join(work, kind + '-raw.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_animations=False, export_skins=False, export_morph=False, export_image_format='AUTO',
                          export_tangents=False, export_materials='EXPORT', export_extras=True)
for o in (lod0, lod1):
    print('BUILT', o.name, len(o.data.loop_triangles) if o.data.loop_triangles else len(o.data.polygons), 'tris', len(o.data.vertices), 'verts')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, kind + '.blend'))

# --- look at it: three plain views, lit, for the eye
if '--views' in sys.argv:
    sc = bpy.context.scene
    lod1.hide_render = True
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 900, 420
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.65, 0.75, 1)
    sc.world = w
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3
    sun.rotation_euler = (math.radians(40), math.radians(20), math.radians(30))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = LENGTH * 1.15
    sc.collection.objects.link(cam)
    sc.camera = cam
    D = LENGTH * 3
    for name, loc, rot in (('side', (0, -D, 0), (90, 0, 0)), ('top', (0, 0, D), (0, 0, 0)), ('below', (0, 0, -D), (180, 0, 180)), ('quarter', (D * 0.6, -D * 0.6, D * 0.45), (62, 0, 45))):
        cam.location = loc
        cam.rotation_euler = tuple(math.radians(a) for a in rot)
        sc.render.filepath = os.path.join(work, f'view-{kind}-{name}.png')
        bpy.ops.render.render(write_still=True)
