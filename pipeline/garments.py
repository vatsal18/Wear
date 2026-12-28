"""
Cuts flat patterns, sews front to back, inflates them with a cloth solver and
exports one GLB per piece. The un-inflated pattern is kept as the morph target
"flat", which is what lets the app deflate a garment.

    pip install bpy shapely scipy
    python pipeline/garments.py            # everything
    python pipeline/garments.py puffer tee # just these

World is in metres, Z up, the figure faces -Y and stands on z = 0.
"""
import math, os, sys
import bpy, bmesh
import numpy as np
from scipy.spatial import Delaunay
from shapely.geometry import Polygon, Point
from shapely import contains_xy

OUT = os.environ.get("OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------- pattern

def smooth(pts, n=24):
    """Catmull-Rom through pts, ends included."""
    p = np.array(pts, float)
    if len(p) == 2:
        return p
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    out.append(p[-2])
    return np.array(out)


def resample(line, h):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    n = max(1, int(round(d[-1] / h)))
    t = np.linspace(0, d[-1], n + 1)
    return np.c_[np.interp(t, d, line[:, 0]), np.interp(t, d, line[:, 1])]


def mirror(segs):
    """Right half (top centre to bottom centre) -> closed outline."""
    return segs + [(k, [(-x, z) for x, z in reversed(p)]) for k, p in reversed(segs)]


def panel(segs, h, holes=()):
    """Triangulate one panel. Returns pts, tris, sewn flags."""
    ring, sewn = [], []
    for kind, pts in segs:
        r = resample(smooth(pts), h)
        for i, q in enumerate(r[:-1]):
            ring.append(q); sewn.append(kind == "sew")
        # the corner where a sewn edge meets an open one still has to be sewn
    n = len(ring)
    start = 0
    for kind, pts in segs:
        m = len(resample(smooth(pts), h)) - 1
        if kind == "sew":
            sewn[(start + m) % n] = True
        start += m
    ring = np.array(ring)
    hole_rings = [resample(np.array(o + [o[0]]), h)[:-1] for o in holes]
    poly = Polygon(ring, [r for r in hole_rings])
    x0, z0, x1, z1 = poly.bounds
    dy = h * math.sqrt(3) / 2
    grid = []
    cx = (x0 + x1) / 2
    k = int((x1 - x0) / h / 2) + 2
    for j, z in enumerate(np.arange(z0, z1, dy)):
        for i in range(-k, k + 1):
            grid.append((cx + (i + .5 * (j % 2)) * h, z))
    grid = np.array(grid)
    inner = poly.buffer(-.55 * h)
    grid = grid[contains_xy(inner, grid[:, 0], grid[:, 1])]
    pts = np.vstack([ring] + hole_rings + [grid])
    tri = Delaunay(pts).simplices
    c = pts[tri].mean(1)
    tri = tri[contains_xy(poly, c[:, 0], c[:, 1])]
    a, b, d = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    area = (b[:, 0] - a[:, 0]) * (d[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (d[:, 0] - a[:, 0])
    tri = tri[np.abs(area) > 1e-9]; area = area[np.abs(area) > 1e-9]
    tri[area < 0] = tri[area < 0][:, ::-1]
    flags = np.zeros(len(pts), bool); flags[:n] = sewn
    return pts, tri, flags


def sew(front, back, h, holes=()):
    fp, ft, fs = panel(front, h, holes)
    bp, bt, bs = panel(back, h)
    key = {tuple(np.round(p, 5)): i for i, p in enumerate(fp) if fs[i]}
    remap, extra = [], []
    for i, p in enumerate(bp):
        j = key.get(tuple(np.round(p, 5))) if bs[i] else None
        if j is None:
            j = len(fp) + len(extra); extra.append(p)
        remap.append(j)
    remap = np.array(remap)
    pts = np.vstack([fp, extra])
    side = np.r_[np.where(fs, 0, -1), np.ones(len(extra))]      # -1 front, +1 back, 0 seam
    # front faces -Y: (x,z) counter-clockwise already gives normal -Y
    tris = np.vstack([ft, remap[bt][:, ::-1]])
    return pts, tris, side


# ---------------------------------------------------------------- solver

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.gravity = (0, 0, 0)
    return s


def mesh(name, v, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, t)) for t in f])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def inflate(v, f, pressure, frames, shrink=0., pin=None, pin_k=1., tension=15, bend=.4, press_w=None, damp=5):
    s = fresh()
    ob = mesh("c", v, f)
    m = ob.modifiers.new("cloth", "CLOTH")
    c = m.settings
    c.quality = 8
    c.mass = .3
    c.tension_stiffness = c.compression_stiffness = tension
    c.shear_stiffness = tension * .4
    c.bending_stiffness = bend
    c.tension_damping = c.compression_damping = c.shear_damping = damp
    c.air_damping = 4
    c.use_pressure = True
    c.uniform_pressure_force = pressure
    c.shrink_min = shrink
    m.collision_settings.use_collision = False
    if pin is not None:
        g = ob.vertex_groups.new(name="pin")
        for i in np.nonzero(pin)[0]:
            g.add([int(i)], float(pin[i]), "REPLACE")
        c.vertex_group_mass = "pin"
        c.pin_stiffness = pin_k
    if press_w is not None:
        g = ob.vertex_groups.new(name="press")
        for i, w in enumerate(press_w):
            g.add([int(i)], float(w), "REPLACE")
        c.vertex_group_pressure = "press"
    m.point_cache.frame_end = frames + 1
    s.frame_end = frames + 1
    for fr in range(1, frames + 2):
        s.frame_set(fr)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = np.empty(len(v) * 3); ev.data.vertices.foreach_get("co", out)
    out = out.reshape(-1, 3)
    if not np.isfinite(out).all():
        raise RuntimeError("solver blew up")
    return out


# ---------------------------------------------------------------- export

def ao_and_export(name, v, f, flat, uv, thickness=0.004, keep_parts=None):
    """parts: list of (mat index per face) so trims get their own material."""
    s = fresh()
    ob = mesh(name, v, f)
    me = ob.data
    fm = keep_parts if keep_parts is not None else np.zeros(len(f), int)
    for i in range(int(fm.max()) + 1):
        me.materials.append(bpy.data.materials.new(["main", "trim", "lens"][i]))
    me.polygons.foreach_set("material_index", fm.astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    lay = me.uv_layers.new(name="UVMap")
    idx = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", idx)
    lay.data.foreach_set("uv", uv[idx].astype(np.float32).ravel())

    col = me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = col
    s.render.engine = "CYCLES"; s.cycles.samples = 48; s.cycles.device = "CPU"
    w = bpy.data.worlds.new("w"); s.world = w; w.light_settings.distance = .25
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    for m in me.materials: m.use_nodes = True
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")

    ob.shape_key_add(name="Basis")
    k = ob.shape_key_add(name="flat"); k.value = 0
    k.data.foreach_set("co", flat.astype(np.float32).ravel())
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB",
        use_selection=True, export_morph=True, export_morph_normal=False, export_animations=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True)
    print("==", name, len(v), "verts", len(f), "tris", np.round(v.min(0), 2), np.round(v.max(0), 2), flush=True)


def garment(name, front, back=None, h=.0105, holes=(), p1=1.2, f1=22, p2=2.2, f2=16, grow=-.08,
            seams=None, seam_pin=1., cuffs=None, tension=15, bend=.4, post=None, depth=1.):
    """seams(x, z) -> True on a stitched line; cuffs(x, z) -> 0..1 rib that resists growth."""
    back = back or front
    pts, tris, side = sew(front, back, h, holes)
    x, z = pts[:, 0], pts[:, 1]
    flat = np.c_[x, side * .004, z]
    start = np.c_[x, side * .012, z]
    v = inflate(start, tris, p1, f1, tension=tension, bend=bend)
    if f2:
        pin = np.zeros(len(pts))
        if seams is not None:
            pin[np.array([bool(seams(a, b)) for a, b in pts])] = seam_pin
        if cuffs is not None:
            pin = np.maximum(pin, [cuffs(a, b) for a, b in pts])
        v = inflate(v, tris, p2, f2, shrink=grow, pin=pin if pin.any() else None, tension=tension, bend=bend)
    v[:, 1] *= depth
    if post: v, flat = post(v, flat)
    parts = np.zeros(len(tris), int)
    if cuffs is not None:
        c = np.array([cuffs(a, b) for a, b in pts])
        parts = (c[tris].min(1) > .3).astype(int)
    ao_and_export(name, v, tris, flat, pts * 2.0, keep_parts=parts)


# ---------------------------------------------------------------- blocks

def arm_t(x, z):
    """0 at the shoulder, 1 at the wrist, along the sleeve axis."""
    a, b = np.array([.22, 1.40]), np.array([.455, .80])
    p = np.array([abs(x), z]); d = b - a
    return float(np.dot(p - a, d) / np.dot(d, d))


def in_sleeve(x, z):
    # line from armpit up to shoulder tip splits body and sleeve
    return abs(x) > .245 + max(0, (z - 1.22)) * -.06


def top(neck_f, neck_b, hem_z=.86, hem_w=.27, sleeve=1., wide=0., neck_w=.095, collar=0.):
    sh = (.235 + wide * .3, 1.455)
    wo = (.235 + .275 * sleeve + wide * .6, 1.455 - .665 * sleeve)
    wi = (wo[0] - .115 - wide * .6, wo[1] - .035)
    if sleeve < .6: wo, wi = (.435, 1.185), (.335, 1.125)
    pit = (.262 + wide * .3, 1.20 - wide * .3)
    def side(neck):
        s = []
        if collar:
            s += [("open", [(0, neck + collar), (neck_w - .01, 1.515 + collar)])]
            s += [("sew", [(neck_w - .01, 1.515 + collar), (neck_w + .012, 1.512), sh])]
        else:
            s += [("open", [(0, neck), (neck_w * .62, neck + (1.512 - neck) * .3), (neck_w, 1.512)])]
            s += [("sew", [(neck_w, 1.512), sh])]
        m = (sh[0] + (wo[0] - sh[0]) * .45 + .022, sh[1] + (wo[1] - sh[1]) * .45)
        n = ((pit[0] + wi[0]) / 2 + .004, (pit[1] + wi[1]) / 2)
        s += [("sew", [sh, m, wo]), ("open", [wo, wi]), ("sew", [wi, n, pit]),
              ("sew", [pit, (hem_w + .004, (pit[1] + hem_z) / 2), (hem_w, hem_z)]),
              ("open", [(hem_w, hem_z), (0, hem_z - .006)])]
        return mirror(s)
    return side(neck_f), side(neck_b)


def tee():
    f, b = top(1.425, 1.49, hem_z=.84, hem_w=.285, sleeve=.46, wide=.03)
    garment("tee", f, b, p1=2.0, f1=28, p2=2.0, grow=-.07)


def puffer():
    f, b = top(1.50, 1.50, hem_z=.93, hem_w=.27, wide=.06, neck_w=.10, collar=.085)
    step = .112
    def seams(x, z):
        if in_sleeve(x, z) and z < 1.36:
            t = arm_t(x, z) * .644
            return abs((t + .03) % step - step / 2) < .0068
        return abs((z - .93) % step - step / 2) < .0066 or (z < .945) or (abs(x) < .0068 and False)
    garment("puffer", f, b, h=.0098, p1=4.0, f1=30, p2=16, f2=18, grow=-.20, seams=seams, bend=1.2, tension=22)


def hoodie():
    top_f, top_b = top(1.50, 1.50, hem_z=.88, hem_w=.255, wide=.05)
    hood = [("sew", [(0, 1.875), (.085, 1.855), (.148, 1.76), (.150, 1.62), (.112, 1.53), (.150, 1.492)])]
    body = [s for s in top_f[:len(top_f) // 2] if True][2:]
    body = [("sew", [(.150, 1.492), top_f[1][1][1]])] + body
    out = mirror(hood + body)
    face = [(.094 * math.sin(a) * (1 - .12 * math.cos(a)), 1.672 + .132 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 60, endpoint=False)]
    def cuffs(x, z):
        if in_sleeve(x, z) and z < 1.2: return .9 if arm_t(x, z) > .9 else 0
        return .9 if z < .935 else 0
    garment("hoodie", out, out, holes=[face], p1=2.4, f1=28, p2=3, grow=-.13, cuffs=cuffs)


def coat():
    f, b = top(1.50, 1.50, hem_z=.30, hem_w=.35, wide=.05, neck_w=.10, collar=.075)
    def seams(x, z): return abs(z - 1.02) < .02 and not in_sleeve(x, z)
    garment("coat", f, b, h=.0122, p1=1.9, f1=28, p2=2.4, grow=-.11, seams=seams, seam_pin=1.)


def trousers(name, hem_out, hem_in, hem_z, knee=0., grow=-.09, seams=None, cuffs=None, waist=.185, **k):
    s = [("open", [(0, 1.025), (waist, 1.03)]),
         ("sew", [(waist, 1.03), (.222, .90), (.232 + knee + (hem_out - .232) * .4, .55), (hem_out, hem_z)]),
         ("open", [(hem_out, hem_z), (hem_in, hem_z - .004)]),
         ("sew", [(hem_in, hem_z - .004), (hem_in * .7 + .004, .45), (.018, .74), (0, .79)])]
    garment(name, mirror(s), grow=grow, seams=seams, cuffs=cuffs, **{'p1': 2.2, 'f1': 26, 'p2': 2.6, **k})


def wide(): trousers("wide", .288, .062, .185, grow=-.10, seams=lambda x, z: z > 1.01)
def jogger():
    trousers("jogger", .222, .088, .12, knee=.045, grow=-.15,
             cuffs=lambda x, z: .9 if z < .165 or z > .995 else 0)
def puffpant():
    trousers("puffpant", .235, .07, .13, knee=.03, grow=-.19, bend=1.2, tension=22, p1=3.5, p2=14,
             seams=lambda x, z: abs((z - .13) % .124 - .062) < .0068 or z < .143 or z > 1.0)


def shorts():
    s = [("open", [(0, 1.025), (.185, 1.03)]),
         ("sew", [(.185, 1.03), (.228, .90), (.285, .53)]),
         ("open", [(.285, .53), (.045, .52)]),
         ("sew", [(.045, .52), (.016, .74), (0, .79)])]
    garment("shorts", mirror(s), p1=2.0, f1=26, p2=2.2, grow=-.09, seams=lambda x, z: z > 1.005)


def skirt():
    s = [("open", [(0, 1.045), (.165, 1.05)]),
         ("sew", [(.165, 1.05), (.235, .86), (.30, .5), (.35, .225)]),
         ("open", [(.35, .225), (0, .205)])]
    garment("skirt", mirror(s), h=.0118, p1=1.0, p2=1.8, grow=-.12, seams=lambda x, z: z > 1.03)


def corset():
    # sleeveless, high neck, cropped: reads as a moulded shell
    s = [("open", [(0, 1.565), (.078, 1.57)]),
         ("sew", [(.078, 1.57), (.098, 1.51), (.185, 1.452)]),
         ("open", [(.185, 1.452), (.160, 1.36), (.215, 1.24)]),
         ("sew", [(.215, 1.24), (.185, 1.10), (.205, .99)]),
         ("open", [(.205, .99), (0, .93)])]
    garment("corset", mirror(s), h=.0105, p1=1.3, p2=2.0, grow=-.05)


def beanie():
    s = [("sew", [(0, 1.905), (.055, 1.895), (.105, 1.845), (.122, 1.755), (.120, 1.70)]),
         ("open", [(.120, 1.70), (0, 1.692)])]
    garment("beanie", mirror(s), h=.0075, p1=2.5, p2=3, grow=-.09, cuffs=lambda x, z: .85 if z < 1.745 else 0)


def balaclava():
    s = [("sew", [(0, 1.865), (.06, 1.852), (.110, 1.78), (.116, 1.66), (.092, 1.555), (.084, 1.50), (.084, 1.45)]),
         ("open", [(.084, 1.45), (0, 1.445)])]
    slot = [(.078 * np.sign(math.cos(a)) * abs(math.cos(a)) ** .7, 1.715 + .030 * np.sign(math.sin(a)) * abs(math.sin(a)) ** .8)
            for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)]
    garment("balaclava", mirror(s), h=.0078, holes=[slot], p1=2.2, p2=2.5, grow=-.07)


def bag():
    s = [("sew", [(0, .128), (.12, .135), (.175, .10), (.185, 0), (.15, -.075), (0, -.09)])]
    pts_seams = lambda x, z: abs(x) < .006 and z > .0
    def post(v, flat):
        strap = []
        path = np.array([(math.sin(a) * .115, 0, .10 + .175 * math.cos(a) ** 1) for a in np.linspace(-1.5, 1.5, 40)])
        return v, flat
    garment("bag", mirror(s), h=.0085, p1=5, f1=26, p2=5, grow=-.10, seams=pts_seams)


# ---------------------------------------------------------------- hard parts

class Solid:
    """Collects triangles from simple swept surfaces."""
    def __init__(s): s.v, s.f, s.m, s.uv, s.n = [], [], [], [], 0
    def grid(s, P, mat=0, closed_u=False, closed_v=False, flip=False, cap=False):
        U, V = P.shape[:2]
        s.v.append(P.reshape(-1, 3))
        uu, vv = np.meshgrid(np.linspace(0, 1, U), np.linspace(0, 1, V), indexing="ij")
        s.uv.append(np.c_[uu.ravel(), vv.ravel()])
        for i in range(U - (0 if closed_u else 1)):
            for j in range(V - (0 if closed_v else 1)):
                a, b = s.n + i * V + j, s.n + ((i + 1) % U) * V + j
                c, d = s.n + ((i + 1) % U) * V + (j + 1) % V, s.n + i * V + (j + 1) % V
                q = [(a, b, c), (a, c, d)]
                if flip: q = [t[::-1] for t in q]
                s.f += q; s.m += [mat, mat]
        s.n += U * V
    def tube(s, path, r, mat=0, sides=12, closed=False, oval=1., up=(0, 0, 1)):
        p = np.array(path, float); n = len(p)
        t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        if not closed: t[0], t[-1] = p[1] - p[0], p[-1] - p[-2]
        t /= np.linalg.norm(t, axis=1)[:, None]
        up = np.array(up, float); rr = np.broadcast_to(r, (n,)).copy()
        P = np.empty((n, sides, 3))
        for i in range(n):
            a = np.cross(t[i], up); a /= np.linalg.norm(a) + 1e-9; b = np.cross(a, t[i])
            for j in range(sides):
                th = 2 * math.pi * j / sides
                P[i, j] = p[i] + rr[i] * (a * math.cos(th) + b * oval * math.sin(th))
        first = s.n
        s.grid(P, mat, closed_u=closed, closed_v=True)
        if not closed:
            s._cap(first, sides, p[0] - t[0] * rr[0] * .6, mat, True)
            s._cap(first + (n - 1) * sides, sides, p[-1] + t[-1] * rr[-1] * .6, mat, False)
    def _cap(s, base, sides, q, mat, rev):
        s.v.append(np.array([q])); s.uv.append(np.zeros((1, 2))); c = s.n; s.n += 1
        for j in range(sides):
            a, b = base + j, base + (j + 1) % sides
            s.f.append((c, a, b) if rev else (c, b, a)); s.m.append(mat)
    def add(s, v, f, uv, mat=0):
        s.v.append(v); s.uv.append(uv); s.f += [tuple(t + s.n) for t in f]
        s.m += [mat] * len(f) if np.isscalar(mat) else list(mat); s.n += len(v)
    def done(s): return np.vstack(s.v), np.array(s.f), np.vstack(s.uv), np.array(s.m)


def fix_normals(v, f):
    ob = None; fresh(); ob = mesh("n", v, f)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.ensure_lookup_table()
    out = np.array([[x.index for x in fc.verts] for fc in bm.faces]); bm.free(); return out


def solid_out(name, S, squash=1):
    v, f, uv, m = S.done()
    f = fix_normals(v, f)
    flat = v.copy(); mid = (v[:, squash].min() + v[:, squash].max()) / 2
    flat[:, squash] = mid + (v[:, squash] - mid) * .06
    ao_and_export(name, v, f, flat, uv, keep_parts=m)


def foot_outline(L=.30, W=.118, n=72):
    """Top view of a sole: toe at -Y. Returns (x, y)."""
    out = []
    for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
        y = -math.cos(a); x = math.sin(a)
        w = W / 2 * (1.0 if y < 0 else .84) * (1 - .10 * math.exp(-((y - .15) / .3) ** 2))
        x = np.sign(x) * abs(x) ** .72 * w
        out.append((x, y * L / 2 - .035))
    return np.array(out)


def sole(S, z0, z1, mat=1, ridges=0, L=.30, W=.118, rocker=.012):
    o = foot_outline(L, W); c = o.mean(0); H = z1 - z0
    prof = [(.0, 0), (.80, 0), (.95, .06), (1.0, .2)]
    if ridges:
        for i in range(ridges):
            a = .2 + .62 * i / ridges; b = .62 / ridges
            prof += [(1.0, a + b * .1), (1.02, a + b * .35), (1.02, a + b * .65), (.985, a + b * .9)]
    prof += [(1.0, .86), (.965, .97), (.85, 1.0), (0, 1.0)]
    P = np.empty((len(o), len(prof), 3))
    for i, q in enumerate(o):
        ky = (q[1] - c[1]) / (L / 2)
        lift = rocker * max(0, -ky - .35) ** 2 * 4
        for j, (r, zz) in enumerate(prof):
            P[i, j] = (*(c + (q - c) * r), z0 + zz * H + lift)
    S.grid(P, mat, closed_u=True)


def shoe(name, side_pts, seams, opening, z_sole, grow, laces=None, ridges=3, L=.30, W=.12, p2=8, h=.0072, squeeze=.92):
    """Upper is a side-view pattern (y, z) inflated sideways, then sat on a sole."""
    segs = [("sew", side_pts[0]), ("open", opening), ("sew", side_pts[1])]
    pts, tris, side = sew(segs, segs, h)
    st = np.c_[pts[:, 0], side * .012, pts[:, 1]]
    v = inflate(st, tris, 5, 22, bend=.3)
    pin = np.array([float(bool(seams(a, b))) for a, b in pts])
    v = inflate(v, tris, p2, 14, shrink=grow, pin=pin if pin.any() else None, bend=.15)
    # keep the base as wide as the sole so nothing floats
    zz = np.clip((v[:, 2] - z_sole) / .07, 0, 1)
    half = np.abs(v[:, 1]).max()
    v[:, 1] *= (W / 2 * squeeze) / half
    v = np.c_[-v[:, 1], v[:, 0], v[:, 2]]; 
    v[:, 2] = np.maximum(v[:, 2], z_sole - .012)
    S = Solid(); S.add(v, tris, pts * 4)
    sole(S, 0, z_sole + .004, ridges=ridges, L=L, W=W)
    if laces: laces(S, v)
    solid_out(name, S, squash=0)


def sneaker():
    z = .040
    top_l = [(-.182, z), (-.178, .075), (-.135, .098), (-.075, .122), (-.028, .168)]
    back = [(.052, .165), (.066, .13), (.092, .11), (.104, .07), (.100, z), (-.04, z - .004), (-.182, z)]
    def laces(S, v):
        for i, t in enumerate(np.linspace(.0, 1, 5)):
            y = -.098 + .062 * t; zt = .117 + .045 * t
            near = v[(abs(v[:, 1] - y) < .008)]
            ztop = near[:, 2].max() if len(near) else zt
            w = .026 + .006 * t
            S.tube([(w * a, y + .004 * abs(a), ztop + .003 - .012 * a * a) for a in np.linspace(-1, 1, 14)], .0048, mat=1, sides=8, oval=.7)
    shoe("sneaker", (list(top_l), list(back)), lambda a, b: b < z + .004, [(-.028, .168), (.012, .158), (.052, .165)], z, -.10, laces, ridges=2)


def boot():
    z = .055
    front = [(-.180, z), (-.180, .095), (-.135, .125), (-.082, .155), (-.062, .23), (-.066, .33), (-.070, .40)]
    back = [(.088, .405), (.082, .30), (.080, .20), (.100, .12), (.102, z), (-.04, z - .004), (-.180, z)]
    def seams(y, zz):
        if zz < z + .004 or zz > .392: return True
        return zz > .15 and abs((zz - .15) % .083 - .0415) < .0045
    shoe("boot", (front, back), seams, [(-.070, .40), (.088, .405)], z, -.20, ridges=4, W=.135, p2=16, squeeze=1.02)


def shield():
    """Wraparound visor: a bent lens, a brow bar and two arms."""
    S = Solid(); R = .098; zc = 1.715
    U, V = 64, 17
    P = np.empty((U, V, 3)); Q = P.copy()
    for i, t in enumerate(np.linspace(-1, 1, U)):
        a = t * 1.28; e = abs(t)
        hi = .024 * (1 - e ** 5 * .75) + .003 * e; lo = -.030 * (1 - e ** 3 * .82) + .010 * math.exp(-(t / .10) ** 2)
        for j, s_ in enumerate(np.linspace(0, 1, V)):
            z = lo + (hi - lo) * s_
            bulge = .006 * (1 - (2 * s_ - 1) ** 2)
            for B, r in ((P, R + bulge), (Q, R + bulge - .003)):
                B[i, j] = (r * math.sin(a) * .93, -r * math.cos(a) * .92 - .002, zc + z)
    S.grid(P, 0); S.grid(Q, 0, flip=True)
    rim = np.vstack([P[:, -1], P[::-1, 0]]); S.tube(rim, .0024, mat=1, sides=8, closed=True)
    for sx in (-1, 1):
        S.tube([(sx * R * math.sin(1.28) * .93 , -R * math.cos(1.28) * .92, zc + .004), (sx * .093, .01, zc + .004), (sx * .092, .05, zc + .001), (sx * .089, .078, zc - .018)], [.0055, .005, .0045, .004], mat=1, oval=1.5)
    solid_out("shield", S)


def oval():
    """Small oval wire frames."""
    S = Solid(); zc = 1.70
    for sx in (-1, 1):
        cx = sx * .036
        def at(a, r, d=0): 
            x = cx + math.cos(a) * .0275 * r; z = zc + math.sin(a) * .0185 * r
            return (x, -.098 + 2.2 * x * x + d, z)
        A = np.linspace(0, 2 * math.pi, 48, endpoint=False)
        S.tube([at(a, 1) for a in A], .0026, mat=1, sides=10, closed=True)
        for d, fl in ((-.0012, False), (.0012, True)):
            P = np.array([[at(a, r, d - .003 * (1 - r * r)) for r in np.linspace(.001, .99, 8)] for a in A]); S.grid(P, 0, closed_u=True, flip=fl)
        x = sx * .0635; y = -.098 + 2.2 * x * x
        S.tube([(x, y, zc + .003), (sx * .078, y + .004, zc + .004), (sx * .088, -.04, zc + .004), (sx * .088, .045, zc + .002), (sx * .085, .072, zc - .018)], .002, mat=1, sides=8)
    S.tube([(t * .0095, -.100 - .003 * (1 - t * t), zc + .004 + .003 * (1 - t * t)) for t in np.linspace(-1, 1, 9)], .0022, mat=1, sides=8)
    solid_out("oval", S)


def headphones():
    S = Solid(); zc = 1.69
    band = [(.112 * math.sin(a), .012, zc + .035 + .165 * math.cos(a) ** 1) for a in np.linspace(-1.75, 1.75, 56)]
    S.tube(band, .0085, mat=1, sides=14, oval=1., up=(0, 1, 0))
    S.tube([(.107 * math.sin(a), .012, zc + .03 + .16 * math.cos(a)) for a in np.linspace(-.8, .8, 32)], .016, mat=0, sides=16, up=(0, 1, 0))
    for sx in (-1, 1):
        def ring(prof, mat):
            P = np.empty((40, len(prof), 3))
            for i, a in enumerate(np.linspace(0, 2 * math.pi, 40, endpoint=False)):
                for j, (r, d) in enumerate(prof):
                    P[i, j] = (sx * (.098 + d), .012 + math.cos(a) * r * .036, zc + math.sin(a) * r * .046)
            S.grid(P, mat, closed_u=True, flip=sx < 0)
        ring([(.45, .0), (.6, -.012), (.85, -.017), (1.02, -.010), (1.05, .0), (.98, .008), (.8, .010)], 0)
        ring([(.9, .006), (.98, .012), (.98, .022), (.90, .029), (.75, .031), (.70, .028), (.35, .028), (.001, .028)], 1)
    solid_out("headphones", S)


def strap():
    """Bag handle, exported on its own so the bag body can stay soft."""
    S = Solid()
    S.tube([(math.sin(a) * .125, 0, .085 + .19 * math.cos(a)) for a in np.linspace(-1.62, 1.62, 60)], .0095, mat=0, sides=14, up=(0, 1, 0))
    for sx in (-1, 1):
        S.tube([(sx * .125 + math.cos(a) * .017, 0, .078 + math.sin(a) * .017) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)], .0042, mat=1, sides=10, closed=True, up=(0, 1, 0))
    solid_out("strap", S)


ALL = [tee, puffer, hoodie, coat, wide, jogger, puffpant, shorts, skirt, corset, beanie, balaclava, bag,
       sneaker, boot, shield, oval, headphones, strap]

if __name__ == "__main__":
    want = [a for a in sys.argv[1:] if not a.startswith("-")]
    for fn in ALL:
        if want and fn.__name__ not in want: continue
        try: fn()
        except Exception as e:
            import traceback; traceback.print_exc(); print("!!", fn.__name__, e, flush=True)
