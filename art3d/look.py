import bpy, sys, math, os
sys.path.append(os.path.dirname(__file__))
from people import *
raw, out = sys.argv[sys.argv.index("--") + 1:][:2]
clear()
arm, meshes = person(raw, "Business_Male_04")
act = motion(raw + "/anim/m_idle_neutral_01.max.fbx")
print("ARM", arm.name, arm.scale[:], arm.dimensions[:], "bones", len(arm.data.bones))
print("BONES", [b.name for b in arm.data.bones][:200])
for m in meshes: print("MESH", m.name, len(m.data.polygons), [s.material.name for s in m.material_slots], "shapekeys", len(m.data.shape_keys.key_blocks) if m.data.shape_keys else 0)
play(arm, act); print("ACTION", act.name, act.frame_range[:], [fc.data_path for fc in act.fcurves][:3])
arm2, _ = person(raw, "Male_Adult_17")
act2 = motion(raw + "/anim/m_sit_table_idle_relaxed_01.max.fbx")
play(arm2, act2); print("ACTION2", act2.frame_range[:])
arm2.location.x += 1.0
s = bpy.context.scene
s.frame_set(60)
bpy.context.view_layer.update()
for a in (arm, arm2):
    h = a.matrix_world @ a.pose.bones[[b.name for b in a.data.bones if b.name.endswith("Head")][0]].head
    p = a.matrix_world @ a.pose.bones[[b.name for b in a.data.bones if b.name.endswith("Pelvis")][0]].head
    print("HEAD", h[:], "PELVIS", p[:])
def area(loc, aim, size, power, col):
    d = bpy.data.lights.new("a", "AREA"); d.size = size; d.energy = power; d.color = col
    o = bpy.data.objects.new("a", d); o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); s.collection.objects.link(o)
area((0.4, -1.2, 2.3), (0.5, 0, 1.2), 1.0, 45, (1, .82, .62)); area((-2, 1.5, 2), (0.4, 0, 1.4), 1, 30, (1, .7, .45)); area((3, -2, 1.5), (0.5, 0, 1.2), 2, 12, (.7, .8, 1))
w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.02, .017, .015, 1)
c = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", c); s.collection.objects.link(co); s.camera = co; c.lens = 40
co.location = (0.5, -2.6, 1.45); co.rotation_euler = (Vector((0.5, 0, 1.15)) - co.location).to_track_quat("-Z", "Y").to_euler()
s.render.engine = "CYCLES"
p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.get_devices()
for d in p.devices: d.use = d.type == "OPTIX"
s.cycles.device = "GPU"; s.cycles.samples = 96; s.cycles.use_denoising = True
s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
s.render.resolution_x, s.render.resolution_y = 1400, 1000
s.render.filepath = out; bpy.ops.render.render(write_still=True)
