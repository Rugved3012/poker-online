"""Renders the poker table with Blender (Cycles).

blender -b -P art/table.py -- <long|wide|snug|mid|tall> <felt name> <out.png> [width in pixels] [samples]
"""
import bpy, math, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
SHAPE, FELT, OUT = args[0], args[1], args[2]
WIDTH = int(args[3]) if len(args) > 3 else 1000
SAMPLES = int(args[4]) if len(args) > 4 else 64

FELTS = {"spruce": "#0b4034", "midnight": "#15304f", "plum": "#431a33"}
TILT = math.radians(24)

def srgb(h, a=1.0):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (a,)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- shape ----------
# Playing surface half sizes. The outer edge of the rail is 0.245 further out.
AX, AY = {"wide": (0.98, 0.475), "long": (1.26, 0.475), "tall": (0.475, 0.94), "mid": (0.475, 0.63), "snug": (0.57, 0.475)}[SHAPE]
FLAT = AX > AY
R = min(AX, AY)

def path(n_arc=72, n_line=60):
    """Points and outward normals round a stadium, anticlockwise."""
    pts = []
    sx, sy = AX - R, AY - R
    if FLAT:
        legs = [((sx, 0), -90), ((-sx, 0), 90)]
    else:
        legs = [((0, sy), 0), ((0, -sy), 180)]
    for i, ((cx, cy), start) in enumerate(legs):
        for k in range(n_arc + 1):
            a = math.radians(start + 180 * k / n_arc)
            pts.append(((cx + R * math.cos(a), cy + R * math.sin(a)), (math.cos(a), math.sin(a))))
        nx, _ = legs[(i + 1) % 2]
        a = math.radians(start + 180)
        p0 = (cx + R * math.cos(a), cy + R * math.sin(a))
        p1 = (nx[0] + R * math.cos(a), nx[1] + R * math.sin(a))
        for k in range(1, n_line):
            t = k / n_line
            pts.append(((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t), (math.cos(a), math.sin(a))))
    return pts

PATH = path()
LEN = [0.0]
for i in range(1, len(PATH) + 1):
    a, b = PATH[i - 1][0], PATH[i % len(PATH)][0]
    LEN.append(LEN[-1] + math.dist(a, b))

def sweep(name, profile, mat, closed=False, smooth=True):
    """Pulls a profile [(outward, height), ...] round the table edge."""
    verts, faces, uvs = [], [], []
    n, m = len(PATH), len(profile)
    acc = [0.0]
    for j in range(1, m):
        acc.append(acc[-1] + math.dist(profile[j - 1], profile[j]))
    for i in range(n + 1):
        (x, y), (nx, ny) = PATH[i % n]
        for j, (d, z) in enumerate(profile):
            verts.append((x + nx * d, y + ny * d, z))
            uvs.append((LEN[i], acc[j]))
    for i in range(n):
        for j in range(m - 1 + (1 if closed else 0)):
            a, b = i * m + j, i * m + (j + 1) % m
            faces.append((a, a + m, b + m, b))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        poly.use_smooth = smooth
        for li in poly.loop_indices:
            uv.data[li].uv = uvs[me.loops[li].vertex_index]
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    scene.collection.objects.link(ob)
    me.update()
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)
    return ob

# ---------- materials ----------
class Mat:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = self.t.nodes["Principled BSDF"]
    def n(self, kind, **kw):
        node = self.t.nodes.new(kind)
        for k, v in kw.items():
            if k.startswith("_"):
                setattr(node, k[1:], v)
            else:
                node.inputs[k.replace("__", " ")].default_value = v
        return node
    def link(self, a, b):
        self.t.links.new(a, b)

def felt():
    M = Mat("felt")
    c = srgb(FELTS[FELT])
    tc = M.n("ShaderNodeTexCoord")
    fine = M.n("ShaderNodeTexNoise", Scale=330.0, Detail=4.0, Roughness=0.75)
    cloud = M.n("ShaderNodeTexNoise", Scale=7.0, Detail=5.0, Roughness=0.6)
    for x in (fine, cloud):
        M.link(tc.outputs["Object"], x.inputs["Vector"])
    ramp = M.n("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.28, 0.75
    ramp.color_ramp.elements[0].color = tuple(v * 0.55 for v in c[:3]) + (1,)
    ramp.color_ramp.elements[1].color = tuple(min(1, v * 1.5) for v in c[:3]) + (1,)
    mix = M.n("ShaderNodeMath", _operation="MULTIPLY_ADD")
    mix.inputs[1].default_value = 0.35
    M.link(cloud.outputs["Fac"], mix.inputs[0])
    half = M.n("ShaderNodeMath", _operation="MULTIPLY")
    half.inputs[1].default_value = 0.65
    M.link(fine.outputs["Fac"], half.inputs[0])
    M.link(half.outputs[0], mix.inputs[2])
    M.link(mix.outputs[0], ramp.inputs["Fac"])
    M.link(ramp.outputs["Color"], M.b.inputs["Base Color"])
    bump = M.n("ShaderNodeBump", Strength=0.6, Distance=0.002)
    M.link(fine.outputs["Fac"], bump.inputs["Height"])
    M.link(bump.outputs["Normal"], M.b.inputs["Normal"])
    M.b.inputs["Roughness"].default_value = 0.95
    M.b.inputs["Specular IOR Level"].default_value = 0.15
    M.b.inputs["Sheen Weight"].default_value = 0.35
    M.b.inputs["Sheen Roughness"].default_value = 0.45
    return M.m

def leather():
    M = Mat("leather")
    tc = M.n("ShaderNodeTexCoord")
    grain = M.n("ShaderNodeTexVoronoi", Scale=210.0, _feature="DISTANCE_TO_EDGE")
    M.link(tc.outputs["Object"], grain.inputs["Vector"])
    cloud = M.n("ShaderNodeTexNoise", Scale=9.0, Detail=6.0, Roughness=0.62)
    M.link(tc.outputs["Object"], cloud.inputs["Vector"])
    ramp = M.n("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.72
    ramp.color_ramp.elements[0].color = srgb("#2e130b")
    ramp.color_ramp.elements[1].color = srgb("#6b3319")
    M.link(cloud.outputs["Fac"], ramp.inputs["Fac"])
    M.link(ramp.outputs["Color"], M.b.inputs["Base Color"])
    cr = M.n("ShaderNodeMapRange")
    cr.inputs["From Max"].default_value = 0.12
    M.link(grain.outputs["Distance"], cr.inputs["Value"])
    bump = M.n("ShaderNodeBump", Strength=0.32, Distance=0.0011)
    M.link(cr.outputs[0], bump.inputs["Height"])
    M.link(bump.outputs["Normal"], M.b.inputs["Normal"])
    M.b.inputs["Roughness"].default_value = 0.46
    M.b.inputs["Specular IOR Level"].default_value = 0.36
    M.b.inputs["Coat Weight"].default_value = 0.10
    M.b.inputs["Coat Roughness"].default_value = 0.2
    return M.m

def walnut():
    M = Mat("walnut")
    uv = M.n("ShaderNodeUVMap")
    mp = M.n("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (3.2, 95.0, 1.0)
    M.link(uv.outputs["UV"], mp.inputs["Vector"])
    nz = M.n("ShaderNodeTexNoise", Scale=1.0, Detail=8.0, Roughness=0.62, Distortion=0.6)
    M.link(mp.outputs["Vector"], nz.inputs["Vector"])
    ramp = M.n("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.33, 0.7
    ramp.color_ramp.elements[0].color = srgb("#1d0f08")
    ramp.color_ramp.elements[1].color = srgb("#5b3219")
    M.link(nz.outputs["Fac"], ramp.inputs["Fac"])
    M.link(ramp.outputs["Color"], M.b.inputs["Base Color"])
    M.b.inputs["Roughness"].default_value = 0.32
    M.b.inputs["Coat Weight"].default_value = 0.7
    M.b.inputs["Coat Roughness"].default_value = 0.08
    return M.m

def plain(name, colour, rough, metal=0.0, alpha=1.0):
    M = Mat(name)
    M.b.inputs["Base Color"].default_value = srgb(colour)
    M.b.inputs["Roughness"].default_value = rough
    M.b.inputs["Metallic"].default_value = metal
    M.b.inputs["Alpha"].default_value = alpha
    return M.m

# ---------- table ----------
ring = [p[0] for p in PATH]
me = bpy.data.meshes.new("cloth")
me.from_pydata([(x, y, 0) for x, y in ring], [], [tuple(range(len(ring)))])
cloth = bpy.data.objects.new("cloth", me)
cloth.data.materials.append(felt())
scene.collection.objects.link(cloth)

LINE = plain("print", "#e9dcb8", 0.9, alpha=0.30)
sweep("line", [(-0.1765, 0.0006), (-0.1735, 0.0006)], LINE, smooth=False)

sweep("trim", [(-0.004, 0.0), (0.0, 0.006), (0.004, 0.0085), (0.040, 0.0085), (0.046, 0.006), (0.048, 0.0)], walnut())
brass = plain("brass", "#c79a4b", 0.24, 1.0)
sweep("bead", [(-0.006 + 0.0032 * math.cos(a), 0.0025 + 0.0032 * math.sin(a)) for a in [k * math.tau / 10 for k in range(10)]], brass, closed=True)

hide = leather()
W, H = 0.155, 0.07
def pad(t):
    """Cross section of the padded rail: soft on top, tucked in at both sides."""
    a = math.pi * t
    d = 0.046 + W / 2 - (W / 2) * math.copysign(abs(math.cos(a)) ** 0.82, math.cos(a))
    return (d, 0.004 + H * abs(math.sin(a)) ** 0.62)
sweep("rail", [pad(k / 40) for k in range(41)], hide)
sweep("skirt", [(0.046 + W - 0.004, 0.01), (0.046 + W + 0.006, -0.02), (0.046 + W + 0.004, -0.13), (0.046 + W - 0.03, -0.15)], plain("skirt", "#1b0d07", 0.55))

# Stitches: two rows of short threads that follow the padding.
thread = plain("thread", "#d9b98a", 0.75)
verts, faces = [], []
for t in (0.245, 0.755):
    d, z = pad(t)
    d2, z2 = pad(t + 0.01)
    total, step, s = LEN[-1], 0.0165, 0.0
    i = 0
    while s < total - step * 0.3:
        while LEN[i + 1] < s:
            i += 1
        (x, y), (nx, ny) = PATH[i % len(PATH)]
        (x1, y1), _ = PATH[(i + 1) % len(PATH)]
        f = (s - LEN[i]) / max(1e-9, LEN[i + 1] - LEN[i])
        px, py = x + (x1 - x) * f + nx * d, y + (y1 - y) * f + ny * d
        tx, ty = -ny, nx
        up = Vector((nx * (d2 - d), ny * (d2 - d), z2 - z)).normalized()
        side = Vector((tx, ty, 0))
        nrm = side.cross(up)
        if nrm.z < 0:
            nrm.negate()
        base = Vector((px, py, z))
        k = len(verts)
        for u, v, w in [(-1, -1, 0.0), (1, -1, 0.0), (1, 1, 0.0), (-1, 1, 0.0), (-0.7, -0.5, 1), (0.7, -0.5, 1), (0.7, 0.5, 1), (-0.7, 0.5, 1)]:
            verts.append(tuple(base + side * (u * 0.0052) + up * (v * 0.0016) + nrm * (w * 0.0017 - 0.0002)))
        faces += [(k + 4, k + 5, k + 6, k + 7), (k, k + 1, k + 5, k + 4), (k + 1, k + 2, k + 6, k + 5), (k + 2, k + 3, k + 7, k + 6), (k + 3, k, k + 4, k + 7)]
        s += step
me = bpy.data.meshes.new("stitches")
me.from_pydata(verts, [], faces)
st = bpy.data.objects.new("stitches", me)
st.data.materials.append(thread)
scene.collection.objects.link(st)

# ---------- floor that only receives the shadow ----------
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, -0.24))
bpy.context.object.is_shadow_catcher = True

# ---------- light: one warm lamp over the middle, a little cool light from the room ----------
def area(name, loc, size, size_y, power, colour, aim=(0, 0, 0)):
    d = bpy.data.lights.new(name, "AREA")
    d.shape, d.size, d.size_y, d.energy, d.color = "RECTANGLE", size, size_y, power, colour
    o = bpy.data.objects.new(name, d)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)

long = FLAT
area("lamp", (0, 0.1, 0.95), AX - 0.03 if long else 0.4, 0.4 if long else AY, 34, (1.0, 0.80, 0.57))
area("back", (0, 2.6, 1.7), 2.6, 0.5, 11, (0.78, 0.84, 1.0))
area("front", (-1.6, -2.4, 1.9), 1.4, 0.5, 9, (1.0, 0.86, 0.72))
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.4, 0.55, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.22
scene.world = w

# ---------- camera: straight projection, leaning back a little ----------
cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
ob = bpy.data.objects.new("cam", cam)
ob.rotation_euler = (TILT, 0, 0)
ob.location = Vector((0, -math.sin(TILT), math.cos(TILT))) * 6
scene.collection.objects.link(ob)
scene.camera = ob

OUTER = 0.21
view_w = 2 * (AX + OUTER) + 0.16
view_h = 2 * (AY + OUTER) * math.cos(TILT) + 0.30
cam.ortho_scale = max(view_w, view_h)
# Look slightly low so the shadow under the near edge is inside the picture.
cam.shift_y = -0.05 / cam.ortho_scale

scene.render.resolution_x = WIDTH
scene.render.resolution_y = round(WIDTH * view_h / view_w)
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.35

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = dev.type == kind
        if any(d.use for d in prefs.devices):
            scene.cycles.device = "GPU"
            print("using", kind)
            break
    except TypeError:
        pass
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
# Where the playing surface sits inside the picture, for the layout code.
print("GEOM", SHAPE, scene.render.resolution_x, scene.render.resolution_y, "px_per_unit", WIDTH / view_w, "surface", AX, AY)
