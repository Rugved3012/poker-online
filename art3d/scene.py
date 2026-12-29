"""The master scene: card room, table, lamp, people, cards and chips. Everything else is made from this.

blender -b -P art3d/scene.py -- <asset folder> <out.png> <wide|phone> [width] [samples]
"""
import bpy, bmesh, sys, os, math, random
from mathutils import Vector, Matrix, Euler
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people import *

A, B = 1.30, 0.93          # outer edge of the rail, half sizes in metres
RAIL = 0.125               # width of the padded rail
TOP = 0.752                # height of the cloth
LAMP_Z = 1.92

def tex_mat(name, folder, base, scale=1.0, tint=None, rough=None, bump=1.0, coords="UV", sheen=0.0, coat=0.0, value=None, spec=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; b = t.nodes["Principled BSDF"]
    tc = t.nodes.new("ShaderNodeTexCoord"); mp = t.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale) if not isinstance(scale, tuple) else (*scale, 1)
    t.links.new(tc.outputs[coords], mp.inputs[0])
    def img(kind, data=False):
        p = f"{folder}/{base}_{kind}.jpg"
        if not os.path.exists(p): return None
        n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(p, check_existing=True)
        if coords != "UV": n.projection = "BOX"; n.projection_blend = 0.2
        if data: n.image.colorspace_settings.name = "Non-Color"
        t.links.new(mp.outputs[0], n.inputs[0]); return n
    d = img("diff"); col = d.outputs[0]
    if tint or value:
        hsv = t.nodes.new("ShaderNodeHueSaturation"); hsv.inputs["Value"].default_value = value or 1; t.links.new(col, hsv.inputs["Color"]); col = hsv.outputs[0]
    if tint:
        bw = t.nodes.new("ShaderNodeRGBToBW"); t.links.new(col, bw.inputs[0])
        mx = t.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs["Factor"].default_value = 1
        t.links.new(bw.outputs[0], mx.inputs["A"]); mx.inputs["B"].default_value = (*tint, 1); col = mx.outputs["Result"]
    t.links.new(col, b.inputs["Base Color"])
    r = img("rough", True)
    if r and rough is None: t.links.new(r.outputs[0], b.inputs["Roughness"])
    if rough is not None: b.inputs["Roughness"].default_value = rough
    n = img("nor", True)
    if n:
        nm = t.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = bump
        t.links.new(n.outputs[0], nm.inputs["Color"]); t.links.new(nm.outputs[0], b.inputs["Normal"])
    b.inputs["Sheen Weight"].default_value = sheen; b.inputs["Coat Weight"].default_value = coat
    if spec is not None: b.inputs["Specular IOR Level"].default_value = spec
    return m

def flat(name, col, rough=0.5, metal=0.0, emit=None, power=0, trans=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = power
    b.inputs["Transmission Weight"].default_value = trans
    return m

def link(o): bpy.context.scene.collection.objects.link(o); return o

def mesh(name, verts, faces, mat, uvs=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    if uvs:
        l = me.uv_layers.new(name="UVMap")
        for p in me.polygons:
            for li in p.loop_indices: l.data[li].uv = uvs[me.loops[li].vertex_index]
    for p in me.polygons: p.use_smooth = smooth
    me.materials.append(mat); me.update()
    return link(bpy.data.objects.new(name, me))

def box(name, size, loc, mat, bevel=0.0, rot=0, uv=1.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=(0, 0, rot)); o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3
    o.data.materials.append(mat); return o

def cyl(name, r, h, loc, mat, r2=None, n=96, caps="NGON"):
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=h, location=loc, end_fill_type=caps); o = bpy.context.object; o.name = name
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35)); o.data.materials.append(mat); return o

def oval(n=256):
    """Points round the rail's outer edge with outward direction and distance travelled. A slightly squared oval."""
    pts = []; e = 2.35
    for i in range(n):
        t = i / n * math.tau; c, s = math.cos(t), math.sin(t)
        pts.append((A * math.copysign(abs(c) ** (2 / e), c), B * math.copysign(abs(s) ** (2 / e), s)))
    out = []; d = 0
    for i in range(n):
        p, q, r = pts[i - 1], pts[i], pts[(i + 1) % n]
        tx, ty = r[0] - p[0], r[1] - p[1]; l = math.hypot(tx, ty) or 1
        out.append((q, (ty / l, -tx / l), d)); d += math.dist(q, r)
    return out, d

def sweep(name, profile, mat, tile=1.0, closed=False):
    ring, total = oval(); n, m = len(ring), len(profile)
    acc = [0.0]
    for j in range(1, m): acc.append(acc[-1] + math.dist(profile[j - 1], profile[j]))
    v, f, uv = [], [], []
    k = max(1, round(total * tile)) / total
    for i in range(n + 1):
        (x, y), (nx, ny), d = ring[i % n]; d = total if i == n else d
        for j, (o, z) in enumerate(profile): v.append((x + nx * o, y + ny * o, z)); uv.append((d * k, acc[j] * tile))
    for i in range(n):
        for j in range(m - 1): a = i * m + j; f.append((a, a + m, a + m + 1, a + 1))
    return mesh(name, v, f, mat, uv)

def table(P):
    leather = tex_mat("rail_leather", P + "/ph/tex", "brown_leather", 2.2, rough=None, bump=0.9, value=0.42, coat=0.12, spec=0.45)
    felt = tex_mat("cloth", P + "/ph/tex", "velour_velvet", 3.2, tint=(0.030, 0.105, 0.066), rough=0.95, bump=0.7, sheen=0.25, spec=0.12, value=2.2)
    walnut = tex_mat("table_wood", P + "/ph/tex", "dark_wood", 2.0, value=0.5, coat=0.4, bump=0.6)
    prof = []
    for k in range(29):
        a = math.pi * k / 28
        prof.append((-RAIL / 2 + (RAIL / 2) * math.copysign(abs(math.cos(a)) ** 0.75, math.cos(a)), TOP - 0.012 + 0.036 * math.sin(a) ** 0.55))
    prof = [(0.004, TOP - 0.075), (0.007, TOP - 0.04)] + prof + [(-RAIL - 0.002, TOP - 0.03)]
    rail = sweep("rail", prof, leather, 1.0)
    sweep("apron", [(-0.012, TOP - 0.07), (0.0, TOP - 0.078), (0.0, TOP - 0.17), (-0.03, TOP - 0.19), (-0.1, TOP - 0.19)], walnut, 1.0)
    ring, _ = oval()
    v = [(x - nx * RAIL, y - ny * RAIL, TOP) for (x, y), (nx, ny), _ in ring]
    c = mesh("cloth", v + [(0, 0, TOP)], [(i, (i + 1) % len(v), len(v)) for i in range(len(v))], felt, [(p[0], p[1]) for p in v] + [(0, 0)])
    # stitches along the crown of the rail
    thread = flat("thread", (0.32, 0.2, 0.1), 0.7); sv, sf = [], []; ring, total = oval(1400)
    for i in range(0, 1400, 5):
        (x, y), (nx, ny), _ = ring[i]; tx, ty = -ny, nx
        for off, z in ((-0.024, TOP + 0.0205), (-RAIL + 0.022, TOP + 0.0205)):
            p = Vector((x + nx * off, y + ny * off, z)); k = len(sv)
            for a, b2, h in ((-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0), (0, 0, 1)):
                sv.append((p.x + tx * a * 0.0042 + nx * b2 * 0.0011, p.y + ty * a * 0.0042 + ny * b2 * 0.0011, p.z + h * 0.0014 - 0.0004))
            sf += [(k, k + 1, k + 4), (k + 1, k + 2, k + 4), (k + 2, k + 3, k + 4), (k + 3, k, k + 4)]
    mesh("stitches", sv, sf, thread)
    cyl("leg", 0.22, 0.56, (0, 0, 0.28), walnut)
    return rail, c

def load_model(P, name, loc, rot=0, scale=1.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{P}/ph/models/{name}/{name}.gltf")
    new = [o for o in bpy.data.objects if o not in before]
    e = link(bpy.data.objects.new(name, None))
    for o in new:
        if o.parent is None: o.parent = e
    e.location = loc; e.rotation_euler = (0, 0, rot); e.scale = (scale,) * 3
    return e

def light(kind, name, loc, power, col, size=0.3, aim=None, **k):
    d = bpy.data.lights.new(name, kind); d.energy = power; d.color = col
    if kind == "AREA": d.size = size; d.shape = k.get("shape", "DISK")
    else: d.shadow_soft_size = size
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    if aim is not None: o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o

WARM = (1.0, 0.74, 0.46)

def small_lamp(loc, power=9):
    brass = bpy.data.materials.get("brass") or flat("brass", (0.62, 0.42, 0.18), 0.28, 1.0)
    shade = bpy.data.materials.get("shade_s") or flat("shade_s", (0.8, 0.62, 0.4), 0.9, emit=(1.0, 0.62, 0.3), power=2.6)
    x, y, z = loc
    cyl("lb", 0.085, 0.02, (x, y, z + 0.01), brass); cyl("ls", 0.018, 0.30, (x, y, z + 0.16), brass); cyl("lk", 0.045, 0.05, (x, y, z + 0.08), brass, 0.02)
    cyl("lh", 0.17, 0.2, (x, y, z + 0.42), shade, 0.105, caps="NOTHING")
    light("POINT", "lamp_s", (x, y, z + 0.42), power, WARM, 0.07)

def room(P):
    T = P + "/ph/tex"
    wood = tex_mat("panel", T, "dark_wood", 0.9, value=0.42, coat=0.25, coords="Object", bump=0.7)
    floor = tex_mat("floor", T, "herringbone_parquet", 1.6, value=0.30, coat=0.3, coords="Object")
    ceil = flat("ceiling", (0.05, 0.035, 0.025), 0.9)
    W, N, S, H = 3.7, 3.3, -3.4, 3.1
    box("floor", (2 * W, N - S, 0.05), (0, (N + S) / 2, -0.025), floor); box("ceil", (2 * W, N - S, 0.05), (0, (N + S) / 2, H), ceil)
    rug = tex_mat("rug", T, "quatrefoil_jacquard_fabric", 1.2, value=0.35, coords="Object", rough=0.95)
    box("rug", (4.6, 3.6, 0.012), (0, 0.1, 0.006), rug, 0.004)
    def wall(p0, p1, n):
        d = Vector(p1) - Vector(p0); L = d.length; u = d / L; rot = math.atan2(u.y, u.x); mid = (Vector(p0) + Vector(p1)) / 2
        box("wall", (L, 0.06, H), (mid.x - n[0] * 0.03, mid.y - n[1] * 0.03, H / 2), wood, rot=rot)
        for z, h, t in ((0.09, 0.18, 0.05), (1.02, 0.07, 0.055), (2.94, 0.12, 0.07)):
            box("mould", (L, t, h), (mid.x + n[0] * t / 2, mid.y + n[1] * t / 2, z), wood, 0.012, rot)
        k = max(2, round(L / 0.92)); w = L / k
        for i in range(k):
            c = Vector(p0) + u * (i + 0.5) * w
            for z, h in ((0.58, 0.62), (1.98, 1.6)):
                pw, ph = w - 0.2, h
                box("panel", (pw, 0.022, ph), (c.x + n[0] * 0.011, c.y + n[1] * 0.011, z), wood, 0.016, rot)
                box("panel2", (pw - 0.14, 0.03, ph - 0.14), (c.x + n[0] * 0.02, c.y + n[1] * 0.02, z), wood, 0.014, rot)
            q = Vector(p0) + u * i * w
            box("pilaster", (0.12, 0.045, H - 0.3), (q.x + n[0] * 0.0225, q.y + n[1] * 0.0225, H / 2), wood, 0.01, rot)
    wall((-W, N, 0), (W, N, 0), (0, -1)); wall((-W, S, 0), (-W, N, 0), (1, 0)); wall((W, N, 0), (W, S, 0), (-1, 0)); wall((W, S, 0), (-W, S, 0), (0, 1))
    load_model(P, "vintage_cabinet_01", (-0.25, N - 0.32, 0), 0)
    load_model(P, "vintage_grandfather_clock_01", (2.35, N - 0.28, 0), 0)
    for i, x in enumerate((-0.75, -0.55, 0.18, 0.32)): load_model(P, "wine_bottles_01", (x, N - 0.42, 0.93), i * 1.3)
    load_model(P, "side_table_01", (1.45, N - 0.4, 0), 0); small_lamp((1.45, N - 0.4, 0.56 if True else 0), 10)
    load_model(P, "side_table_01", (-1.95, N - 0.4, 0), 0); small_lamp((-1.95, N - 0.4, 0.56), 10)
    f = load_model(P, "fancy_picture_frame_01", (-1.95, N - 0.07, 1.62), 0, 1.25); load_model(P, "fancy_picture_frame_02", (1.45, N - 0.07, 1.62), 0, 1.15)
    load_model(P, "fancy_picture_frame_01", (-W + 0.07, 1.2, 1.75), math.pi / 2, 1.3); load_model(P, "fancy_picture_frame_02", (W - 0.07, 1.2, 1.75), -math.pi / 2, 1.2)
    for x in (-1.95, 1.45): light("AREA", "pic", (x, N - 0.35, 2.55), 5, WARM, 0.25, aim=(x, N, 1.7))
    for x, a in ((-W + 0.35, -W), (W - 0.35, W)): light("AREA", "pic", (x, 1.2, 2.6), 6, WARM, 0.25, aim=(a, 1.2, 1.7))
    load_model(P, "potted_plant_02", (3.15, 2.55, 0), 0.4, 1.3); load_model(P, "Sofa_01", (-3.0, 0.2, 0), math.pi / 2)
    light("AREA", "cove", (0, 1.8, 3.0), 14, WARM, 2.0, aim=(0, 2.2, 0))

def big_lamp():
    z = LAMP_Z; fabric = flat("shade", (0.85, 0.72, 0.52), 0.95, emit=(1.0, 0.70, 0.40), power=1.5); gold = flat("gold", (0.7, 0.48, 0.2), 0.3, 1.0)
    cyl("shade", 0.60, 0.30, (0, 0, z + 0.15), fabric, 0.60, 160, "NOTHING")
    for k in (0.0, 0.30):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.60, minor_radius=0.007, major_segments=160, location=(0, 0, z + k)); bpy.context.object.data.materials.append(gold)
    diff = flat("diffuser", (1, .9, .75), 0.9, emit=(1.0, 0.80, 0.55), power=2.2); cyl("diffuser", 0.575, 0.004, (0, 0, z + 0.05), diff)
    light("AREA", "table_lamp", (0, 0, z - 0.02), 62, (1.0, 0.79, 0.55), 1.1, aim=(0, 0, 0))

def seat(angle, back=0.12, turn=0.0):
    """Place for a person at the table edge, facing the middle. Angle 0 is the dealer's side, growing clockwise."""
    e = 2.35; t = math.radians(90 - angle); c, s = math.cos(t), math.sin(t)
    x, y = A * math.copysign(abs(c) ** (2 / e), c), B * math.copysign(abs(s) ** (2 / e), s)
    h = 1e-3; c2, s2 = math.cos(t + h), math.sin(t + h)
    x2, y2 = A * math.copysign(abs(c2) ** (2 / e), c2), B * math.copysign(abs(s2) ** (2 / e), s2)
    tx, ty = x2 - x, y2 - y; l = math.hypot(tx, ty); nx, ny = ty / l, -tx / l
    face = math.atan2(-ny, -nx)
    return Matrix.Translation((x + nx * back, y + ny * back, 0)) @ Matrix.Rotation(face + math.pi / 2 + turn, 4, "Z")

CAST = [  # name, motion, frame, angle from the dealer, distance from the edge
    ("Male_Adult_17", "m_sit_table_idle_relaxed_01", 700, -112),
    ("Male_Adult_03", "m_sit_table_gestic_thoughtful", 250, -74),
    ("Female_Adult_03", "f_sit_table_idle_relaxed_01", 500, -38),
    ("Business_Male_05", "m_sit_table_idle_neutral_02", 300, 38),
    ("Business_Female_01", "f_sit_table_gestic_thoughtful", 250, 74),
    ("Business_Male_03", "m_sit_table_idle_waiting_01", 500, 112),
]

def people(P, dealer_tex=None):
    cache = {}
    for name, mv, fr, ang in CAST:
        arm, _ = person(P + "/rb/raw", name)
        if mv not in cache: cache[mv] = Motion(f"{P}/rb/raw/anim/{mv}.max.fbx")
        pose_from(arm, cache[mv].sample(fr), seat(ang, 0.12 if name.startswith(("Male", "Business_Male")) else -0.02))
        arm.name = name
    arm, _ = person(P + "/rb/raw", "Business_Male_04", dealer_tex)
    m = Motion(f"{P}/rb/raw/anim/m_idle_neutral_01.max.fbx"); pose_from(arm, m.sample(60), seat(0, 0.16)); arm.name = "Dealer"
    for c in cache.values(): c.drop()
    m.drop()

def camera(kind):
    c = bpy.data.cameras.new("cam"); o = link(bpy.data.objects.new("cam", c)); bpy.context.scene.camera = o
    if kind == "wide": o.location = (0, -1.72, 1.50); aim = (0, 0.42, 0.93); c.angle = math.radians(66)
    else: o.location = (0, -1.95, 1.78); aim = (0, 0.28, 0.80); c.sensor_fit = "VERTICAL"; c.angle = math.radians(72)
    o.rotation_euler = (Vector(aim) - o.location).to_track_quat("-Z", "Y").to_euler()
    c.dof.use_dof = True; c.dof.focus_distance = 1.75; c.dof.aperture_fstop = 5.6
    return o

def engine(width, height, samples):
    s = bpy.context.scene; s.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 8
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.view_settings.exposure = 0.45
    s.render.resolution_x, s.render.resolution_y = width, height
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.01, .008, .006, 1)

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    P, out, kind = args[:3]; width = int(args[3]) if len(args) > 3 else 1200; samples = int(args[4]) if len(args) > 4 else 64
    clear(); room(P); table(P); big_lamp()
    dt = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dealer", "tex")
    people(P, dt if os.path.isdir(dt) else None)
    camera(kind); engine(width, round(width * (0.625 if kind == "wide" else 1.9)), samples)
    bpy.context.scene.render.filepath = out; bpy.ops.render.render(write_still=True)
