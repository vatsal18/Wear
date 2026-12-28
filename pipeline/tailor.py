"""
Turns openly licensed garment models into app-ready ones: faces them forward,
lowers fitting-pose arms and fits everything to one 1.8 m body. press.mjs then
trims meshes and textures for phones. Sources come from Objaverse (CC-BY / CC0 only).

    pip install bpy scipy
    python pipeline/tailor.py <folder of source .glb> [id ...]
    node pipeline/press.mjs [id ...]

World is metres, Z up, the figure faces -Y and stands on z = 0.
"""
import json, math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "fitted")
os.makedirs(OUT, exist_ok=True)
SPEC = json.load(open(os.path.join(HERE, "pieces.json")))


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    s = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in [o for o in s.objects if o.type == "MESH" and o.visible_get()]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0: me.flip_normals()
        n = bpy.data.objects.new(o.name, me); out.append(n)
    for o in list(s.objects): bpy.data.objects.remove(o)
    for o in out: s.collection.objects.link(o)
    return out


def join(obs, drop):
    keep = [o for o in obs if not any(d.lower() in (o.name + " " + " ".join(m.name for m in o.data.materials if m)).lower() for d in drop)]
    for o in obs:
        if o not in keep: bpy.data.objects.remove(o)
    # one shared UV name, or joining leaves half the pieces untextured
    for o in keep:
        old = [l.name for l in o.data.uv_layers]
        for m in o.data.materials:
            for n in (m.node_tree.nodes if m and m.node_tree else ()):
                if n.type in ("UVMAP", "NORMAL_MAP") and n.uv_map in old: n.uv_map = "UV%d" % old.index(n.uv_map)
        for i, l in enumerate(o.data.uv_layers): l.name = "tmp%d" % i
        for i, l in enumerate(o.data.uv_layers): l.name = "UV%d" % i
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    if len(keep) > 1: bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def get(me):
    a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", a); return a.reshape(-1, 3)
def put(me, v): me.vertices.foreach_set("co", v.astype(np.float32).ravel()); me.update()


def surface(me, n=300000):
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("vertices", t)
    p = get(me)[t.reshape(-1, 3)]
    ar = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    r = np.random.default_rng(1); i = r.choice(len(p), n, p=ar / ar.sum())
    u, v = r.random((2, n)); f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]
    return p[i, 0] + u[:, None] * (p[i, 1] - p[i, 0]) + v[:, None] * (p[i, 2] - p[i, 0])


def armpit(S):
    """Highest row where a gap opens between body and sleeve. Returns x, z of the right armpit."""
    H = S[:, 2].max() - S[:, 2].min(); c = H / 130
    x = np.abs(S[:, 0]); z0 = S[:, 2].min()
    occ = np.zeros((131, 260), bool)
    occ[((S[:, 2] - z0) / c).astype(int).clip(0, 130), (x / c).astype(int).clip(0, 259)] = True
    for r in range(118, 15, -1):
        row = occ[r]; on = np.nonzero(row)[0]
        if len(on) < 6: continue
        gap = np.nonzero(np.diff(on) > 2)[0]
        gap = [g for g in gap if on[g] * c > .09 * H and on[-1] - on[g + 1] >= 2]
        if gap: return on[gap[0]] * c, z0 + r * c
    return None


def lower_arms(me, want):
    S = surface(me); a = armpit(S)
    if a is None: print("   no armpit found"); return
    ax, az = a
    out = S[(np.abs(S[:, 0]) > ax * 1.12) & (S[:, 2] < az + .1)]
    tip = out[np.argsort(-np.abs(out[:, 0]))[:len(out) // 12]]
    tx, tz = np.abs(tip[:, 0]).mean(), tip[:, 2].mean()
    H = S[:, 2].max() - S[:, 2].min()
    # joint: just inside the armpit, halfway up to the shoulder seam
    col = S[np.abs(np.abs(S[:, 0]) - ax) < H * .02]; top = np.percentile(col[:, 2], 99)
    jx, jz = ax * .96, (az + top) / 2 + (top - az) * .12
    cur = math.degrees(math.atan2(tx - jx, jz - tz)); th = math.radians(cur - want)
    print("   arms", round(cur), "->", want)
    if th <= .03: return
    v = get(me); sg = np.sign(v[:, 0]); x, z = np.abs(v[:, 0]), v[:, 2]
    # boundary: up through the shoulder, and from the armpit out along the bisector
    half = math.radians(cur) * .5; soft = (top - az) * .42
    d_up = x - (ax + (z - az) * -.10)
    d_dn = (x - ax) * math.cos(half) - (az - z) * math.sin(half)
    d = np.where(z > az, d_up, np.minimum(d_dn, d_dn))
    w = np.clip((d + soft * np.clip((z - az) / (top - az), .06, 1)) / (soft * 2 * np.clip((z - az) / (top - az), .06, 1)), 0, 1)
    w = w * w * (3 - 2 * w); t = th * w
    dx, dz = x - jx, z - jz
    v[:, 0] = sg * (jx + dx * np.cos(t) + dz * np.sin(t))
    v[:, 2] = jz - dx * np.sin(t) + dz * np.cos(t)
    put(me, v)


def fit(me, k):
    kind = k["kind"]; v = get(me)
    a = math.radians(k.get("rot", 0))
    v = v @ np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])
    b = math.radians(k.get("pitch", 0))
    v = v @ np.array([[1, 0, 0], [0, math.cos(b), math.sin(b)], [0, -math.sin(b), math.cos(b)]])
    lo, hi = np.percentile(v, .02, 0), np.percentile(v, 99.98, 0)
    v[:, :2] -= ((lo + hi) / 2)[:2]; v[:, 2] -= lo[2]; size = hi - lo
    put(me, v)
    if kind == "top":
        if "arms" in k: lower_arms(me, k["arms"])
        v = get(me); s = k["height"] / size[2]; v *= s
        v[:, 1] *= k.get("depth", 1)   # scans taken on a hanger are flatter than a body
        v[:, 2] += k["top"] - np.percentile(v[:, 2], 99.9)
        # sit the shoulders over the hips, not over a bulky front
        v[:, 1] -= np.median(v[v[:, 2] > k["top"] - .35][:, 1])
    elif kind == "bottom":
        v *= k["height"] / size[2]; v[:, 2] += k["top"] - k["height"]
        w = v[v[:, 2] > k["top"] - .06]; v[:, 1] -= (w[:, 1].min() + w[:, 1].max()) / 2
    elif kind == "shoe":
        v *= k.get("length", .29) / size[1]
        # origin sits under the ankle, so the stage can plant it below a trouser leg
        up = v[v[:, 2] > v[:, 2].max() * .85]; v[:, 1] -= (up[:, 1].min() + up[:, 1].max()) / 2
    elif kind == "glasses":
        v *= .15 / size[0]; v[:, 2] += 1.70 - v[:, 2].max() * .55; v[:, 1] -= v[:, 1].min() + .105
    elif kind == "hat":
        v *= k["width"] / size[0]; v[:, 2] += k["base"]; v[:, 1] += k.get("back", 0)
    elif kind == "phones":
        v *= k.get("width", .205) / size[0]; v[:, 2] += 1.625
    elif kind == "bag":
        v *= k["height"] / size[2]
    elif kind == "watch":
        v *= .085 / size.max()
    put(me, v)


def trim(me, k):
    """Removes hangers and mannequin parts, and keeps one shoe of a pair (the app mirrors it)."""
    v = get(me); gone = np.zeros(len(v), bool)
    for a, b, c, d, e, f in k.get("cut", []):
        gone |= (v[:, 0] > a) & (v[:, 0] < b) & (v[:, 1] > c) & (v[:, 1] < d) & (v[:, 2] > e) & (v[:, 2] < f)
    if k.get("split"): gone |= v[:, 0] < (v[:, 0].min() + v[:, 0].max()) / 2
    if not gone.any(): return
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(gone)[0]], context="VERTS")
    bm.to_mesh(me); bm.free()
    if k.get("split"):
        v = get(me); v[:, 0] -= (v[:, 0].min() + v[:, 0].max()) / 2; put(me, v)


def peel(me, box):
    """Cuts a grey mannequin out of a warm-coloured scan along the colour edge, inside a box."""
    im = colour_map(me); W, H = im.size; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    lo, hi = np.array(box[0::2]), np.array(box[1::2])
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); uv = bm.loops.layers.uv.active
    inside = lambda f: all(lo[i] < f.calc_center_median()[i] < hi[i] for i in range(3))
    for _ in range(3):
        bmesh.ops.subdivide_edges(bm, edges=list({e for f in bm.faces if inside(f) for e in f.edges}), cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table(); score = {}
    for f in bm.faces:
        if not inside(f): continue
        u = sum(l[uv].uv.x for l in f.loops) / 3 % 1; v = sum(l[uv].uv.y for l in f.loops) / 3 % 1
        x, y = int(u * (W - 1)), int(v * (H - 1)); r, g, b = px[max(0, y - 3):y + 4, max(0, x - 3):x + 4, :3].reshape(-1, 3).mean(0)
        score[f] = float(b > r * .97 + .004)
    near = {f: [n for v in f.verts for n in v.link_faces if n in score] for f in score}
    for _ in range(12): score = {f: sum(score[n] for n in near[f]) / len(near[f]) for f in score}
    # only the patch joined to the middle of the neck
    seed = min(score, key=lambda f: (f.calc_center_median().xz - Vector((0, 1.43))).length + (0 if score[f] > .7 else 9))
    take, todo = {seed}, [seed]
    while todo:
        for n in near[todo.pop()]:
            if n not in take and score[n] > .3: take.add(n); todo.append(n)
    # pale details enclosed by the patch go with it
    rest = set(score) - take
    while rest:
        part, todo = set(), [rest.pop()]
        while todo:
            f = todo.pop(); part.add(f)
            for n in near[f]:
                if n in rest: rest.discard(n); todo.append(n)
        if len(part) < len(take) * .4 and any(n in take for f in part for n in near[f]): take |= part
    print("   peeled", len(take))
    bmesh.ops.delete(bm, geom=list(take), context="FACES"); bm.to_mesh(me); bm.free()


def colour_map(me):
    return next(n.image for m in me.materials for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs[0].links))


def paint(me, jobs):
    """Paints labels and hangers over with plain lining. Each job: x0 x1 y0 y1 z0 z1 [r g b]; works per texel, front faces only."""
    im = colour_map(me); W, H = im.size; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    P = get(me); uv = me.uv_layers.active.data; me.calc_loop_triangles(); hit = 0
    for *box, rgb in jobs:
        lo, hi = np.array(box[0::2]), np.array(box[1::2])
        for t in me.loop_triangles:
            p = P[list(t.vertices)]
            if t.normal.y > .2 or (p.max(0) < lo).any() or (p.min(0) > hi).any(): continue
            q = np.array([uv[l].uv for l in t.loops]) % 1 * (W, H)
            a, b = np.floor(q.min(0) - 1).astype(int).clip(0), np.ceil(q.max(0) + 1).astype(int).clip(0, (W, H))
            X, Y = np.meshgrid(np.arange(a[0], b[0]) + .5, np.arange(a[1], b[1]) + .5)
            d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
            if abs(d) < 1e-9: continue
            u = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / d
            v = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / d
            w = 1 - u - v; e = -.3
            at = u[..., None] * p[0] + v[..., None] * p[1] + w[..., None] * p[2]
            ok = (u > e) & (v > e) & (w > e) & (at > lo).all(-1) & (at < hi).all(-1)
            grain = np.random.default_rng(3).normal(1, .06, ok.shape)[..., None]
            tile = px[a[1]:b[1], a[0]:b[0], :3]; tile[ok] = (np.array(rgb) * grain)[ok]; hit += int(ok.sum())
    im.pixels.foreach_set(px.ravel()); im.update(); im.pack(); print("   painted", hit)


def ankle(me):
    """Where a trouser leg ends: [x, y, z], right leg."""
    v = get(me); z0 = v[:, 2].min(); w = v[(v[:, 2] < z0 + .07) & (v[:, 0] > 0)]
    return [round(float(q), 3) for q in (*((w[:, i].min() + w[:, i].max()) / 2 for i in (0, 1)), z0)]


def run(src, name):
    k = SPEC[name]
    ob = join(load(os.path.join(src, k["src"] + ".glb")), k.get("drop", []))
    if k.get("split"):
        a = math.radians(k.pop("rot", 0)); ob.data.transform(Matrix.Rotation(a, 4, "Z")); trim(ob.data, k)
        fit(ob.data, k)
    else: fit(ob.data, k); trim(ob.data, k)
    if k.get("peel"): peel(ob.data, k["peel"])
    if k.get("paint"): paint(ob.data, k["paint"])
    if k["kind"] == "bottom": json.dump(ankle(ob.data), open(os.path.join(OUT, name + ".json"), "w"))
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    p = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=p, export_format="GLB", use_selection=True, export_image_format="AUTO",
        export_animations=False, export_skins=False, export_morph=False, export_yup=True, export_vertex_color="NONE", export_tangents=False)
    v = get(ob.data)
    print("==", name, "mats", len(ob.data.materials), round(os.path.getsize(p) / 1e6, 2), "MB", np.round(v.min(0), 2), np.round(v.max(0), 2), flush=True)


if __name__ == "__main__":
    src, *want = sys.argv[1:]
    for name in want or SPEC:
        try: run(src, name)
        except Exception as e:
            import traceback; traceback.print_exc(); print("!!", name, e, flush=True)
