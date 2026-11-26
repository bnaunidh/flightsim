"""
The real light aeroplanes: the Skylark 172 from a CC BY 4.0 Cessna 172, as a file the game wears
over its own civil-kit Skylark (src/aircraft/real-models.js dressLight). Credits: in-game Credits
screen and assets/models/LICENSES.md.

  python3 tools/real-models/lightplanes.py [id ...]            -> assets/models/real/<id>.glb
  python3 tools/real-models/lightplanes.py <id> --plain        (no Blender: no baked AO, not packed)
  python3 tools/real-models/lightplanes.py <id> --view /tmp/x_%.png

The download is one material and no glazing (why it was turned down twice: README). What this
does about that (gltfio.py reads model data only; the source has no images at all):

  1. ROLES BY SHAPE. The airframe is one closed shell; its triangles are sorted by where they are:
     fuselage left and right (`skin_l`, `skin_r`: they wear the game's own Skylark paint, stripes
     and all, mapped at run time as the game's hull maps it), `wing` (wings, tailplane, struts),
     `fin`.
  2. GLAZING. The shell is a thick-walled cabin with window openings and an inner hull. The inner
     hull and its bulkheads are taken out, which leaves each opening as an open edge loop at the
     back of its frame; every loop is closed with a pane (`glass`), set back in the frame as glass
     is. The cabin's furniture goes too: the game's glass is dark and opaque from outside.
  3. THE GAME KEEPS WHAT MOVES. The source's undercarriage (legs and spats, cut out of the shell;
     wheels) and its propeller are left out: the game's own gear (steering, oleos, turning wheels)
     and propeller (blades, blur disc) stay in view, the real airframe placed so the game's wheels
     stand where the real ones stood. The holes the legs leave are capped.
  4. CONTROL SURFACES. The source's ailerons, flaps, elevators and rudder are separate pieces: each
     is its own node, its hinge line (a point and an axis, from the piece's own shape) in the
     file's extras, and the game turns them with its own surfaces' angles.
  5. No lettering, no markings: there are none in the source, and none are added. The
     registration is the game's own decal, laid on two patches lifted off the real tail cone
     (`reg_l`, `reg_r`).
  6. Ambient occlusion baked from the shape in Blender (detail.py), packed KTX2 + meshopt.
"""
import os, sys
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from gltfio import flatten  # noqa: E402
from models import INBOX  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models', 'real')
SF = 'https://sketchfab.com/3d-models/'

# Boxes are in the SOURCE's metres after the turn to the game's axes (-Z forward, +Y up), before
# the scale and the move: (x0, y0, z0), (x1, y1, z1); a mirrored rule is given for +X.
PLANES = {
    'skylark': dict(
        src='cessna172/scene.gltf', flip=(-1, 1, -1),
        title='Cessna 172 (WIP)', author='Meee (@Meee)', url=SF + '731b2971c64d42fd9205bb8324f37dc3',
        credit='"Cessna 172 (WIP)" by Meee (@Meee), CC BY 4.0, ' + SF + '731b2971c64d42fd9205bb8324f37dc3',
        shell='Object_3', details='Object_2',
        # Scale 0.95: the wheelbase the game's Skylark stands on (1.57 m). Then moved so the real
        # wheels' places are the game's contact points (nose z -1.15, mains z 0.42, tyres on -1.44).
        scale=0.95, move=(0.0, -0.27, 0.41),
        # the cabin: where the inner hull is looked for
        cabin=((-0.62, -0.75, -1.4), (0.62, 0.8, 2.2)),
        firewall=((-0.5, -0.5, -1.36), (0.5, 0.31, -1.05)),
        # the main legs and their spats, part of the shell
        gear=((0.6, -1.2, -1.0), (1.5, -0.2, 1.0)),
        # pieces of the detail object that stay, by where they are: name -> box (+X side; mirrored)
        surfaces={
            'rudder': dict(box=((-0.05, -0.3, 4.4), (0.05, 1.45, 5.5)), mirror=False),
            'elevator': dict(box=((0.05, -0.05, 4.4), (1.55, 0.1, 5.0))),
            'flap': dict(box=((0.5, 0.5, 0.4), (2.6, 0.8, 0.9))),
            'aileron': dict(box=((2.5, 0.6, 0.2), (5.3, 0.9, 0.9))),
        },
        struts=((0.4, -0.65, -1.0), (2.65, 0.75, -0.4)),
        # roles of the shell
        wingY=0.56, finAt=(3.2, 0.41, 0.075, 0.2), tailplane=((0.16, -0.08, 3.9), (2.0, 0.12, 5.2)),
        # the game's registration: centre station and height above the origin (game frame), length
        reg=dict(z=3.05, w=1.0, h=0.25, lift=0.012),
        # The wings out to the flight model's wing-strike points (types.js pointsFor: tips at
        # x 6.14, y 0.95), so a tip that touches a tree or the ground is the tip you see: outboard
        # of the cabin's side the wing, its struts, flaps and ailerons are stretched along the span
        # (the fuselage, cabin and tail are a 172's own) and raised in proportion. `tipY` is where
        # the tip's underside ends up: 0.66, not the strike point's 0.95 -- all the way up was
        # 6.5 degrees of dihedral, a different aeroplane from the front; this is 3.7 (the built-in
        # Skylark's drawing has 2.4), and leaves the strike point 0.29 m above the drawn tip.
        wingFit=dict(fromX=0.56, tipX=6.14, tipY=0.66, aftZ=2.5),
        ao=dict(size=1024, samples=256, distance=1.0, floor=0.38, uvAngle=82, margin=0.008),
    ),
}


def weld(P, tol=1e-4):
    key = np.round(P / tol).astype(np.int64)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    W = np.zeros((len(u), 3))
    W[inv] = P
    return W, inv


def tri_components(J, n, mask=None):
    """Label per triangle: connected through shared (welded) vertices, among `mask` only."""
    par = np.arange(n)

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for t in (J if mask is None else J[mask]):
        a, b, c = find(t[0]), find(t[1]), find(t[2])
        par[b] = a
        par[c] = a
    return np.array([find(x) for x in J[:, 0]])


def boundary_loops(J):
    """Open edges chained into loops, each in its triangle's winding order."""
    ec = defaultdict(list)
    for a, b, c in J:
        for e in ((a, b), (b, c), (c, a)):
            ec[(min(e), max(e))].append(e)
    bd = [v[0] for v in ec.values() if len(v) == 1]
    nxt = defaultdict(list)
    for a, b in bd:
        nxt[a].append(b)
    used, out = set(), []
    for a, b in bd:
        if (a, b) in used:
            continue
        loop, cur = [a], b
        used.add((a, b))
        while cur != a and len(loop) < 5000:
            loop.append(cur)
            cand = [x for x in nxt[cur] if (cur, x) not in used]
            if not cand:
                break
            used.add((cur, cand[0]))
            cur = cand[0]
        out.append(loop)
    return out


def in_box(c, box, mirror=False):
    lo, hi = np.array(box[0]), np.array(box[1])
    q = np.abs(c) * np.array([1, 0, 0]) + c * np.array([0, 1, 1]) if mirror else c
    return np.all((q >= lo) & (q <= hi), axis=-1)


def face_normals(T):
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def fan(pts, flip_to=None):
    """A loop closed with a fan about its middle: (n,3,3). Wound as the loop runs, or to face `flip_to`."""
    c = pts.mean(0)
    T = np.stack([np.repeat(c[None], len(pts), 0), pts, np.roll(pts, -1, 0)], 1)
    if flip_to is not None and (face_normals(T).mean(0) @ flip_to) < 0:
        T = T[:, [0, 2, 1]]
    return T


def ruled(pts, flip_to):
    """A loop that is not flat (the windscreen, wrapped round the cabin): split at its two ends
    across the aeroplane into an upper and a lower edge, and ruled between them."""
    i0, i1 = int(np.argmin(pts[:, 0])), int(np.argmax(pts[:, 0]))
    a, b = min(i0, i1), max(i0, i1)
    c1 = pts[a:b + 1]
    c2 = np.concatenate([pts[b:], pts[:a + 1]])[::-1]

    def resample(c, n):
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
        t = np.linspace(0, d[-1], n)
        return np.stack([np.interp(t, d, c[:, k]) for k in range(3)], 1)
    n = max(len(c1), len(c2), 12)
    A, B = resample(c1, n), resample(c2, n)
    rows = 4
    G = np.stack([A + (B - A) * (r / rows) for r in range(rows + 1)])  # (rows+1, n, 3)
    T = []
    for r in range(rows):
        for k in range(n - 1):
            p, q, s, t = G[r, k], G[r, k + 1], G[r + 1, k + 1], G[r + 1, k]
            T += [[p, q, s], [p, s, t]]
    T = np.array(T)
    ok = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) > 1e-9
    T = T[ok]
    if (face_normals(T).mean(0) @ flip_to) < 0:
        T = T[:, [0, 2, 1]]
    return T


def smooth_normals(T, crease=40.0):
    """Per-corner normals: the faces round a (welded) corner within `crease` degrees of this one."""
    P = T.reshape(-1, 3)
    W, inv = weld(P, 1e-4)
    fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])  # area-weighted
    fu = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    J = inv.reshape(-1, 3)
    order = np.argsort(J.reshape(-1), kind='stable')
    vs = J.reshape(-1)[order]
    starts = np.flatnonzero(np.r_[True, vs[1:] != vs[:-1]])
    ends = np.r_[starts[1:], len(vs)]
    N = np.zeros((len(T), 3, 3))
    cosc = np.cos(np.radians(crease))
    for s, e in zip(starts, ends):
        corners = order[s:e]
        tris = corners // 3
        for cidx, t in zip(corners, tris):
            m = fu[tris] @ fu[t] >= cosc
            v = fn[tris[m]].sum(0)
            N[t, cidx % 3] = v / max(np.linalg.norm(v), 1e-12)
    return N


def split_by(T, N, sel, f):
    """The selected triangles cut along f(point) = 0, so a role's edge is a straight line and not
    the zigzag of whole triangles. -> T, N (corner normals carried along the cut)."""
    keepT, keepN = [T[~sel]], [N[~sel]]
    for t, n in zip(T[sel], N[sel]):
        d = np.array([f(p) for p in t])
        if (d >= 0).all() or (d <= 0).all():
            keepT.append(t[None]); keepN.append(n[None])
            continue
        pos = [(t[i], n[i]) for i in range(3) if d[i] >= 0]
        neg = [(t[i], n[i]) for i in range(3) if d[i] < 0]
        cut = []
        for i in range(3):
            j = (i + 1) % 3
            if (d[i] >= 0) != (d[j] >= 0):
                k = d[i] / (d[i] - d[j])
                nn = n[i] + (n[j] - n[i]) * k
                cut.append((i, t[i] + (t[j] - t[i]) * k, nn / max(np.linalg.norm(nn), 1e-12)))
        # walk the corners in order, putting each cut point where its edge is: two polygons
        ring = []
        for i in range(3):
            ring.append((d[i] >= 0, t[i], n[i]))
            for ci, cp, cn in cut:
                if ci == i:
                    ring.append((None, cp, cn))
        for side in (True, False):
            poly = [(p_, n_) for s_, p_, n_ in ring if s_ is None or s_ == side]
            for k in range(1, len(poly) - 1):
                keepT.append(np.array([poly[0][0], poly[k][0], poly[k + 1][0]])[None])
                keepN.append(np.array([poly[0][1], poly[k][1], poly[k + 1][1]])[None])
    T2, N2 = np.concatenate(keepT), np.concatenate(keepN)
    ok = np.linalg.norm(np.cross(T2[:, 1] - T2[:, 0], T2[:, 2] - T2[:, 0]), axis=1) > 1e-10
    return T2[ok], N2[ok]


def hinge_of(T):
    """A control surface's hinge: the line of its leading edge. -> (point, axis)."""
    P = T.reshape(-1, 3)
    c = P.mean(0)
    _, _, vt = np.linalg.svd(P - c, full_matrices=False)
    ax = vt[0]
    fwd = np.array([0.0, 0.0, -1.0])
    fwd = fwd - ax * (fwd @ ax)
    fwd /= np.linalg.norm(fwd)
    t = (P - c) @ ax
    d = (P - c) @ fwd
    # the leading vertex in each of eight stretches along it, and the line through those
    edges = np.linspace(t.min(), t.max() + 1e-9, 9)
    lead = []
    for a, b in zip(edges[:-1], edges[1:]):
        m = (t >= a) & (t < b)
        if m.any():
            lead.append(P[m][np.argmax(d[m])])
    lead = np.array(lead)
    # a horn balance or a cut-out corner leads the rest: the line most of the edge agrees on
    best = None
    for i in range(len(lead)):
        for k in range(i + 1, len(lead)):
            u = lead[k] - lead[i]
            u /= max(np.linalg.norm(u), 1e-9)
            r = (lead - lead[i]) - np.outer((lead - lead[i]) @ u, u)
            inl = np.linalg.norm(r, axis=1) < 0.015
            if best is None or inl.sum() > best.sum():
                best = inl
    if best is not None and best.sum() >= 3:
        lead = lead[best]
    lc = lead.mean(0)
    if len(lead) >= 2:
        _, _, v2 = np.linalg.svd(lead - lc, full_matrices=False)
        ax2 = v2[0] * (1 if v2[0] @ ax >= 0 else -1)
    else:
        ax2 = ax
    return lc, ax2


def ray_x(T, y, z, side):
    """Where the line through (y, z) along X meets the triangles, outermost on `side`: x or None."""
    a, b, c = T[:, 0], T[:, 1], T[:, 2]
    # 2-D point-in-triangle in (y, z)
    def cross2(p, q, r):
        return (q[:, 1] - p[:, 1]) * (r[2] - p[:, 2]) - (q[:, 2] - p[:, 2]) * (r[1] - p[:, 1])
    pt = np.array([0.0, y, z])
    d1, d2, d3 = cross2(a, b, pt), cross2(b, c, pt), cross2(c, a, pt)
    inside = ((d1 >= 0) & (d2 >= 0) & (d3 >= 0)) | ((d1 <= 0) & (d2 <= 0) & (d3 <= 0))
    if not inside.any():
        return None
    a, b, c = a[inside], b[inside], c[inside]
    n = np.cross(b - a, c - a)
    ok = np.abs(n[:, 0]) > 1e-9
    if not ok.any():
        return None
    a, n = a[ok], n[ok]
    x = a[:, 0] - (n[:, 1] * (y - a[:, 1]) + n[:, 2] * (z - a[:, 2])) / n[:, 0]
    return float(x.max() if side > 0 else x.min())


def build(mid, log=print):
    cfg = PLANES[mid]
    prims, j, bufs = flatten(os.path.join(INBOX, cfg['src']))
    assert not j.get('images'), 'the source was vetted as having no images'
    F = np.array(cfg['flip'], float)
    assert np.prod(F) > 0, 'a turn, not a mirror: the winding is kept'
    s, mv = cfg['scale'], np.array(cfg['move'], float)
    shell = [p for p in prims if p['node'] == cfg['shell']][0]
    det = [p for p in prims if p['node'] == cfg['details']][0]

    # ---- the shell -------------------------------------------------------------------------
    W, inv = weld(shell['pos'] * F)
    J = inv[shell['idx']]
    J = J[(J[:, 0] != J[:, 1]) & (J[:, 1] != J[:, 2]) & (J[:, 0] != J[:, 2])]
    T = W[J]
    c = T.mean(1)
    fn = face_normals(T)
    # (a) the inner hull: faces in the cabin that look in at its axis, the largest connected lot
    d = c - np.stack([np.zeros(len(c)), np.full(len(c), 0.05), c[:, 2]], 1)
    d[:, 2] = 0
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    inward = in_box(c, cfg['cabin']) & (np.sum(fn * d, 1) < -0.3)
    lab = tri_components(J, len(W), inward)
    ks, cnt = np.unique(lab[inward], return_counts=True)
    kill = inward & (lab == ks[np.argmax(cnt)])
    # ...its forward bulkhead (the firewall's cabin face looks aft, not at the axis)
    kill |= in_box(c, cfg['firewall']) & (fn[:, 2] > 0.5)
    # (b) the main legs and spats
    gear = in_box(c, cfg['gear'], mirror=True)
    kill |= gear
    J = J[~kill]
    # (c) what is left in loose pieces inside (the aft bulkhead): only the airframe itself stays
    lab = tri_components(J, len(W))
    ks, cnt = np.unique(lab, return_counts=True)
    J = J[lab == ks[np.argmax(cnt)]]
    log(f'    shell: {len(T)} tris, {int(kill.sum())} out (inner hull, firewall face, {int(gear.sum())} of gear), {len(T) - int(kill.sum()) - len(J)} loose')
    T = W[J]
    c = T.mean(1)

    # (d) the openings: panes for the windows, caps for the rest
    glass, caps = [], []
    cab_lo, cab_hi = np.array(cfg['cabin'][0]), np.array(cfg['cabin'][1])
    for loop in boundary_loops(J):
        pts = W[loop]
        if len(pts) < 3:
            continue
        cen = pts.mean(0)
        out = np.array([cen[0], cen[1] - 0.05, 0.0])
        _, sv, vt = np.linalg.svd(pts - cen, full_matrices=False)
        nrm = vt[-1]
        size = float(np.ptp(pts, axis=0).max())
        is_window = np.all(cen > cab_lo) & np.all(cen < cab_hi) & (cen[1] > 0.05) & (size > 0.25)
        if is_window:
            if abs(cen[0]) < 0.05:
                # on the centreline: the windscreen (looks forward and up) or the rear window (aft and up)
                look = np.array([0.0, 0.6, -0.8]) if cen[2] < 0 else np.array([0.0, 0.8, 0.6])
                pane = ruled(pts, look) if sv[-1] > 0.15 else fan(pts, look)
            else:
                pane = fan(pts, np.array([np.sign(cen[0]), 0.0, 0.0]))
            glass.append(pane)
            log(f'    pane: {len(pts)} edges, {size:.2f} m, at ({cen[0]:.2f}, {cen[1]:.2f}, {cen[2]:.2f}), {"ruled" if len(pane) > len(pts) else "flat"}')
        else:
            # a leg's root, the spinner's hole, a sliver: closed, facing away from the body's middle
            look = out if np.linalg.norm(out) > 0.05 else np.array([0.0, 0.0, -1.0])
            if cen[2] < -2.2:
                look = np.array([0.0, 0.0, -1.0])
            caps.append((fan(pts, look), cen))
            log(f'    cap: {len(pts)} edges, {size:.2f} m, at ({cen[0]:.2f}, {cen[1]:.2f}, {cen[2]:.2f})')

    # ---- roles of the shell ----------------------------------------------------------------
    N = smooth_normals(T, 42.0)
    # the fin: what stands above the line of the tail cone's top, cut along that line
    fz, fy, fk, fx = cfg['finAt']
    fin_line = lambda p: p[1] - (fy + fk * (p[2] - fz))
    near_fin = (T[:, :, 2].max(1) > fz) & (np.abs(c[:, 0]) < fx)
    T, N = split_by(T, N, near_fin, fin_line)
    c = T.mean(1)
    fin = (c[:, 2] > fz) & (c[:, 1] > fy + fk * (c[:, 2] - fz)) & (np.abs(c[:, 0]) < fx)
    wing = ((c[:, 1] > cfg['wingY']) & (c[:, 2] < 2.2) & ~fin) | (in_box(c, cfg['tailplane'], mirror=True) & ~fin)
    parts = defaultdict(lambda: dict(T=[], N=[]))

    def put(role, t, n=None):
        if len(t):
            parts[role]['T'].append(t)
            parts[role]['N'].append(np.repeat(face_normals(t)[:, None, :], 3, 1) if n is None else n)
    put('fin', T[fin], N[fin])
    put('wing', T[wing], N[wing])
    body = ~fin & ~wing
    put('skin_r', T[body & (c[:, 0] >= 0)], N[body & (c[:, 0] >= 0)])
    put('skin_l', T[body & (c[:, 0] < 0)], N[body & (c[:, 0] < 0)])
    for t, cen in caps:
        put('skin_r' if cen[0] >= 0 else 'skin_l', t)
    for t in glass:
        put('glass', t, smooth_normals(t, 60.0))

    # ---- the detail object: control surfaces and struts; the rest (cabin, wheels, propeller) out
    Wd, invd = weld(det['pos'] * F)
    Jd = invd[det['idx']]
    Jd = Jd[(Jd[:, 0] != Jd[:, 1]) & (Jd[:, 1] != Jd[:, 2]) & (Jd[:, 0] != Jd[:, 2])]
    labd = tri_components(Jd, len(Wd))
    hinges, kept = {}, 0
    wheels = []
    for k in np.unique(labd):
        m = labd == k
        t = Wd[Jd[m]]
        lo, hi = t.reshape(-1, 3).min(0), t.reshape(-1, 3).max(0)
        mid_ = (lo + hi) / 2
        name = None
        for sname, rule in cfg['surfaces'].items():
            mirror = rule.get('mirror', True)
            blo, bhi = np.array(rule['box'][0]), np.array(rule['box'][1])
            a_lo = np.array([min(abs(lo[0]), abs(hi[0])) if mirror else lo[0], lo[1], lo[2]])
            a_hi = np.array([max(abs(lo[0]), abs(hi[0])) if mirror else hi[0], hi[1], hi[2]])
            if np.all(a_lo >= blo) and np.all(a_hi <= bhi):
                name = sname if not mirror else f'{sname}_{"r" if mid_[0] > 0 else "l"}'
        if name:
            n = smooth_normals(t, 42.0)
            parts[name]['T'].append(t)
            parts[name]['N'].append(n)
            kept += len(t)
            continue
        slo, shi = np.array(cfg['struts'][0]), np.array(cfg['struts'][1])
        if min(abs(lo[0]), abs(hi[0])) >= slo[0] and max(abs(lo[0]), abs(hi[0])) <= shi[0] and np.all(lo[1:] >= slo[1:]) and np.all(hi[1:] <= shi[1:]) and (hi[0] - lo[0]) > 1.5:
            put('wing', t, smooth_normals(t, 42.0))
            kept += len(t)
            continue
        # a wheel: a short fat round thing below the belly (its place is what the fit is checked by)
        if hi[1] < -0.8 and (hi[1] - lo[1]) > 0.3 and (hi[0] - lo[0]) < 0.2:
            wheels.append((mid_, lo[1]))
    log(f'    details: {kept} of {len(Jd)} tris kept (control surfaces, struts); cabin, wheels and propeller out')

    # ---- to the game's frame ---------------------------------------------------------------
    out = {}
    for role, dd in parts.items():
        t = np.concatenate(dd['T']) * s + mv
        out[role] = dict(T=t, N=np.concatenate(dd['N']))
    wf = cfg.get('wingFit')
    if wf:
        grp = [r for r in out if r == 'wing' or r.startswith('flap') or r.startswith('aileron')]
        pts = np.concatenate([out[r]['T'].reshape(-1, 3) for r in grp])
        main = pts[pts[:, 2] < wf['aftZ']]
        tip0 = np.abs(main[:, 0]).max()
        low0 = main[np.abs(main[:, 0]) > tip0 - 0.15][:, 1].min()  # the tip's underside now
        kx = (wf['tipX'] - wf['fromX']) / (tip0 - wf['fromX'])
        rise = wf['tipY'] - low0
        for r in grp:
            t = out[r]['T']
            sel = (t[:, :, 2].max(1) < wf['aftZ'])  # not the tailplane
            ax = np.abs(t[sel][:, :, 0])
            f = np.clip((ax - wf['fromX']) / (tip0 - wf['fromX']), 0, None)
            t2 = t[sel].copy()
            t2[:, :, 0] = np.sign(t[sel][:, :, 0]) * np.where(ax > wf['fromX'], wf['fromX'] + (ax - wf['fromX']) * kx, ax)
            t2[:, :, 1] += f * rise
            t[sel] = t2
            out[r]['N'][sel] = smooth_normals(t2, 42.0)
        log(f'    wing fit: tips {tip0:.2f} -> {wf["tipX"]} m (x{kx:.3f} outboard of {wf["fromX"]}), raised {rise:.2f} m at the tip')
    for name in list(out):
        if name.split('_')[0] in cfg['surfaces']:
            p, ax = hinge_of(out[name]['T'])
            hinges[name] = dict(pivot=[round(float(x), 4) for x in p], axis=[round(float(x), 5) for x in ax])
    wheels = [((w * s + mv), float(y * s + mv[1])) for w, y in wheels]
    for w, y in wheels:
        log(f'    source wheel at x {w[0]:.2f} z {w[2]:.2f}, tyre on y {y:.2f}')

    # ---- the registration's patches, lifted off the real tail cone --------------------------
    rg = cfg['reg']
    body_T = np.concatenate([out['skin_l']['T'], out['skin_r']['T']])
    near = body_T[(np.abs(body_T[:, :, 2].mean(1) - rg['z']) < rg['w'])]
    # the cone's middle height at the label's station
    zc = np.abs(near[:, :, 2].mean(1) - rg['z']) < 0.15
    yc = float((near[zc][:, :, 1].max() + near[zc][:, :, 1].min()) / 2) + 0.03
    nu, nv = 6, 2
    for side, name in ((1, 'reg_r'), (-1, 'reg_l')):
        G = np.zeros((nv + 1, nu + 1, 3))
        for a in range(nv + 1):
            for b in range(nu + 1):
                z = rg['z'] - rg['w'] / 2 + rg['w'] * b / nu
                y = yc + rg['h'] / 2 - rg['h'] * a / nv
                x = ray_x(near, y, z, side)
                assert x is not None, 'the registration patch runs off the tail cone'
                G[a, b] = (x + side * rg['lift'], y, z)
        t = []
        for a in range(nv):
            for b in range(nu):
                p, q, r_, u = G[a, b], G[a, b + 1], G[a + 1, b + 1], G[a + 1, b]
                t += [[p, q, r_], [p, r_, u]]
        t = np.array(t)
        if (face_normals(t).mean(0)[0] * side) < 0:
            t = t[:, [0, 2, 1]]
        out[name] = dict(T=t, N=np.repeat(face_normals(t)[:, None, :], 3, 1))
    reg = dict(z0=round(rg['z'] - rg['w'] / 2, 4), z1=round(rg['z'] + rg['w'] / 2, 4), y0=round(yc - rg['h'] / 2, 4), y1=round(yc + rg['h'] / 2, 4))

    # ---- what the game needs to know (extras.light) ----------------------------------------
    allP = np.concatenate([d_['T'].reshape(-1, 3) for d_ in out.values()])
    skinP = body_T.reshape(-1, 3)
    wingP = out['wing']['T'].reshape(-1, 3)
    # the fuselage's middle line, for the paint: ONE straight line through the middles of its
    # sections (followed section by section, the stripes kinked wherever the cabin begins and ends)
    zs = np.arange(skinP[:, 2].min() + 0.3, skinP[:, 2].max() - 0.2, 0.25)
    mids = []
    for z in zs:
        m = np.abs(skinP[:, 2] - z) < 0.2
        if m.sum() >= 3:
            mids.append((z, (skinP[m, 1].max() + skinP[m, 1].min()) / 2))
    mids = np.array(mids)
    slope, y_at0 = np.polyfit(mids[:, 0], mids[:, 1], 1)
    tip = wingP[np.argmax(wingP[:, 0])]
    main_w = wingP[wingP[:, 2] < 2.5]
    tipz = main_w[main_w[:, 0] > main_w[:, 0].max() - 0.05]
    # the landing lamp: on the left wing's leading edge at the wing section nearest 2.3 m out
    lx = main_w[np.argmin(np.abs(main_w[:, 0] + 2.3)), 0]
    lead = main_w[np.abs(main_w[:, 0] - lx) < 0.05]
    finP = np.concatenate([out['fin']['T'].reshape(-1, 3), out['rudder']['T'].reshape(-1, 3)])
    hub_c = [cen for _, cen in caps if cen[2] < -2.2]
    hub = (hub_c[0] * s + mv) if hub_c else np.array([0, 0, allP[:, 2].min()])
    light = dict(
        hub=[0.0, round(float(hub[1]), 4), round(float(hub[2]), 4)],
        fus=dict(z0=round(float(skinP[:, 2].min()), 4), z1=round(float(skinP[:, 2].max()), 4), y=round(float(y_at0), 4), slope=round(float(slope), 5)),
        halfSpan=round(float(main_w[:, 0].max()), 4),
        lamps=dict(
            tip=[round(float(tipz[:, 0].max()), 4), round(float(tipz[:, 1].mean()), 4), round(float(tipz[:, 2].min() + 0.25), 4)],
            tail=[0.0, round(float(skinP[skinP[:, 2] > skinP[:, 2].max() - 0.05][:, 1].mean()), 4), round(float(skinP[:, 2].max()), 4)],
            beacon=[0.0, round(float(finP[:, 1].max()), 4), round(float(finP[finP[:, 1] > finP[:, 1].max() - 0.05][:, 2].mean()), 4)],
            landing=[round(float(lx), 4), round(float(lead[lead[:, 2] < lead[:, 2].min() + 0.05][:, 1].mean()), 4), round(float(lead[:, 2].min()), 4)],
        ),
        surfaces=hinges, reg=reg,
        wheels=[[round(float(w[0]), 3), round(float(y), 3), round(float(w[2]), 3)] for w, y in wheels],
    )
    return out, light, allP


ROLES = ('skin_l', 'skin_r', 'wing', 'fin', 'glass', 'reg_l', 'reg_r', 'rudder', 'elevator_l', 'elevator_r', 'flap_l', 'flap_r', 'aileron_l', 'aileron_r')
RULES = {'glass': dict(rough=0.08, metal=0.4)}


def index(d):
    """A part's triangles (T, per-corner N) as indexed vertices: P, N, I."""
    P = d['T'].reshape(-1, 3)
    N = d['N'].reshape(-1, 3)
    key = np.concatenate([np.round(P / 1e-4).astype(np.int64), np.clip(np.round(N * 127), -127, 127).astype(np.int64)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return P[first], N[first], inv.reshape(-1, 3)


def run(mid, view=None, plain=False):
    import detail as D
    from process import write_glb_detail
    cfg = PLANES[mid]
    print(f'{mid}:')
    parts, light, allP = build(mid)
    lo, hi = allP.min(0), allP.max(0)
    tris = {r: int(len(parts[r]['T'])) for r in ROLES if r in parts}
    assert set(parts) <= set(ROLES), set(parts) - set(ROLES)
    extras = {'realModel': 1, 'id': mid, 'credit': cfg['credit'], 'license': 'CC BY 4.0',
              'changes': 'fitted to the game\'s Skylark (scaled, moved onto its wheels); the cabin\'s inner walls and furniture, the undercarriage and the propeller removed (the game draws its own); window panes added; sorted into fuselage, wing, fin and control surfaces; no source image existed and none ships: the paint is the game\'s own',
              'length': round(float(hi[2] - lo[2]), 3), 'span': round(float(hi[0] - lo[0]), 3), 'triangles': int(sum(tris.values())), 'light': light}
    prims = []
    for role in ROLES:
        if role not in parts:
            continue
        P, N, I = index(parts[role])
        prims.append(dict(role=role, P=P, N=N, I=I, UV1=None, maps={}))
    images = []
    path = os.path.join(OUT, f'{mid}.glb')
    if plain:
        size = write_glb_detail(path, mid, prims, images, extras, prefix='rm_', rules=RULES)
    else:
        bo = cfg['ao']
        print(f'    baking AO ({bo["size"]} px, {bo["samples"]} samples) in Blender...')
        # (the registration's patches stand 12 mm off the skin: left out of the bake, or each cast
        # a grey box of shade on the tail cone under its own letters)
        labels = [p for p in prims if p['role'].startswith('reg_')]
        os.environ['IFS_UV_ANGLE'] = str(bo.get('uvAngle', 60))
        prims, raw_png, ao_png, _ = D.bake_ao([p for p in prims if not p['role'].startswith('reg_')], mid, bo, geo=False)
        images = [(f'{mid}_ao_baked', ao_png, 'image/png')]
        clamp = {'wrapS': 33071, 'wrapT': 33071}
        for p in prims:
            p['maps'] = {'occlusion': dict(img=0, texCoord=2, strength=1.0, sampler=clamp)}
        prims += labels
        extras = dict(extras, detail=['occlusion'], changes=extras['changes'] + '; ambient occlusion baked from the shape (detail.py)')
        raw = os.path.join(D.LOGDIR, f'{mid}-raw.glb')
        os.makedirs(D.LOGDIR, exist_ok=True)
        raw_size = write_glb_detail(raw, mid, prims, images, extras, prefix='rm_', rules=RULES)
        size = D.pack(raw, path, {'occlusion'})
        D.write_log(mid, {'id': mid, 'source': cfg['src'], 'kept': [], 'dropped': ['nothing: the source has no images'],
                          'baked': {'occlusion': f'{bo["size"]} px, from the airframe\'s shape only (Blender Cycles AO, {bo["samples"]} samples, {bo["distance"]} m)'},
                          'bytes': {'raw (PNG, float)': raw_size, 'packed (KTX2 + meshopt)': size}, 'triangles': extras['triangles']})
        D.contact_sheet(mid, [(f'{mid} baked AO', ao_png)], os.path.join(D.LOGDIR, f'{mid}-maps.png'))
    print(f'{mid}: {sum(tris.values())} tris {tris}, {size / 1024:.0f} KB, length {hi[2] - lo[2]:.2f}, span {hi[0] - lo[0]:.2f}, '
          f'x {lo[0]:.2f}..{hi[0]:.2f} y {lo[1]:.2f}..{hi[1]:.2f} z {lo[2]:.2f}..{hi[2]:.2f}')
    print(f'    hub {light["hub"]}, lamps {light["lamps"]}, reg {light["reg"]}')
    for k, h in light['surfaces'].items():
        print(f'    {k}: hinge at {h["pivot"]} along {h["axis"]}')
    if view:
        from view import sheet
        cols = {'skin_l': (0.55, 0.62, 0.95), 'skin_r': (0.93, 0.93, 0.5), 'wing': (0.85, 0.85, 0.88), 'fin': (0.9, 0.45, 0.85), 'glass': (0.12, 0.18, 0.25),
                'reg_l': (0.1, 0.1, 0.1), 'reg_r': (0.1, 0.1, 0.1)}
        ps = []
        for r, d in parts.items():
            ps.append(dict(pos=d['T'].reshape(-1, 3), idx=np.arange(len(d['T']) * 3).reshape(-1, 3), mat=r))
        sheet(ps, view, W=1800, label=mid, colours={r: cols.get(r, (0.95, 0.55, 0.3)) for r in parts})
    return parts, light


if __name__ == '__main__':
    args = sys.argv[1:]
    view = None
    plain = '--plain' in args
    args = [a for a in args if a != '--plain']
    if '--view' in args:
        k = args.index('--view')
        view = args[k + 1]
        args = args[:k] + args[k + 2:]
    for mid in (args or list(PLANES)):
        run(mid, view.replace('%', mid) if view else None, plain)
