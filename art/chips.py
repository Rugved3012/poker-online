"""Renders one picture per chip and one for the dealer button.

blender -b -P art/chips.py -- <texture folder> <out folder> [pixels] [samples]
"""
import bpy, math, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
TEX, OUT = args[0], args[1]
PX = int(args[2]) if len(args) > 2 else 192
SAMPLES = int(args[3]) if len(args) > 3 else 96
TILT = math.radians(42)
THICK = 0.25

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, path, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    img = t.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(path)
    t.links.new(img.outputs["Color"], b.inputs["Base Color"])
    noise = t.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 60
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.10
    bump.inputs["Distance"].default_value = 0.01
    t.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = 0.12
    return m

def chip(i, h):
    n = 128
    # Up the side, over a soft edge, across a shallow step to the printed centre.
    side = [(0.965, 0.0), (0.99, 0.012), (1.0, 0.04), (1.0, h - 0.045)]
    top = [(1.0, h - 0.045), (0.988, h - 0.014), (0.96, h), (0.70, h), (0.68, h - 0.014), (0.64, h - 0.014), (0.0, h - 0.014)]
    objs = []
    for part, prof, mat in (("side", side, material(f"e{i}", f"{TEX}/edge{i}.png", 0.45)), ("top", top, material(f"f{i}", f"{TEX}/face{i}.png", 0.42))):
        v, f, uv = [], [], []
        for k in range(n + 1):
            a = k / n * math.tau
            for j, (r, z) in enumerate(prof):
                v.append((r * math.cos(a), r * math.sin(a), z))
                # The face picture has its top at the back of the chip.
                uv.append((0.5 + r * math.cos(a) / 2, 0.5 + r * math.sin(a) / 2) if part == "top" else (1 - k / n, j / (len(prof) - 1)))
        m = len(prof)
        for k in range(n):
            for j in range(m - 1):
                f.append((k * m + j, (k + 1) * m + j, (k + 1) * m + j + 1, k * m + j + 1))
        me = bpy.data.meshes.new(part)
        me.from_pydata(v, [], f)
        layer = me.uv_layers.new()
        for p in me.polygons:
            p.use_smooth = True
            for li in p.loop_indices:
                layer.data[li].uv = uv[me.loops[li].vertex_index]
        o = bpy.data.objects.new(part, me)
        o.data.materials.append(mat)
        scene.collection.objects.link(o)
        objs.append(o)
    return objs

def area(loc, size, power, colour):
    d = bpy.data.lights.new("l", "AREA")
    d.size, d.energy, d.color = size, power, colour
    o = bpy.data.objects.new("l", d)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)

area((-1.2, 1.4, 5.0), 2.2, 235, (1.0, 0.90, 0.76))
area((2.5, -4.0, 2.2), 2.0, 62, (0.86, 0.90, 1.0))
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.78, 0.76, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.30
scene.world = w

cam = bpy.data.cameras.new("c")
cam.type = "ORTHO"
co = bpy.data.objects.new("c", cam)
co.rotation_euler = (TILT, 0, 0)
scene.collection.objects.link(co)
scene.camera = co
cam.ortho_scale = 2.04

scene.render.resolution_x = PX
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True

for i in range(10):
    h = THICK if i < 9 else 0.34
    objs = chip(i, h)
    tall = 2 * math.cos(TILT) + h * math.sin(TILT) + 0.04
    scene.render.resolution_y = round(PX * tall / 2.04)
    centre = Vector((0, 0, h / 2))
    co.location = centre + Vector((0, -math.sin(TILT), math.cos(TILT))) * 8
    # Turned copies go under the top chip, so a stack looks put together by hand.
    for turn, deg in enumerate((0, 22, 41) if i < 9 else (0,)):
        for o in objs:
            o.rotation_euler.z = math.radians(deg)
        scene.render.filepath = f"{OUT}/chip{i}-{turn}.png"
        bpy.ops.render.render(write_still=True)
    print("GEOM chip", i, PX, scene.render.resolution_y, "step per chip", round(h * math.sin(TILT) / 2.04, 4))
    for o in objs:
        bpy.data.objects.remove(o)
