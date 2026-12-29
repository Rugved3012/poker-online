"""Room picture seen from the player's chair, captured light, and the table, chair and lamp shapes.

blender -b -P art3d/export_room.py -- <asset folder> <out folder> [samples]
"""
import bpy, sys, os, math
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from scene import *

P, OUT = sys.argv[sys.argv.index("--") + 1:][:2]; SAMPLES = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 256
EYE = (0, -1.9, 1.6)

def pano(path, at, w, h, lon, lat, fmt, samples, exposure=0.0):
    c = bpy.data.cameras.new("p"); o = link(bpy.data.objects.new("p", c)); s = bpy.context.scene; s.camera = o
    o.location = at; o.rotation_euler = (math.radians(90), 0, 0)
    c.type = "PANO"
    t = c if hasattr(c, "panorama_type") else c.cycles
    t.panorama_type = "EQUIRECTANGULAR"
    t.longitude_min, t.longitude_max = math.radians(lon[0]), math.radians(lon[1]); t.latitude_min, t.latitude_max = math.radians(lat[0]), math.radians(lat[1])
    engine(w, h, samples); s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"; s.view_settings.exposure = exposure
    s.render.image_settings.file_format = fmt
    if fmt == "HDR": s.render.image_settings.color_mode = "RGB"
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

clear(); room(P); before = set(bpy.data.objects)
rail, cloth = table(P); big_lamp(); new = [o for o in bpy.data.objects if o not in before]
lamp = [o for o in new if o.name.startswith(("shade", "Torus", "diffuser"))]
furniture = [o for o in new if o.type == "MESH" and o not in lamp]
which = os.environ.get("ONLY", "all")
if which in ("all", "light"):
    pano(OUT + "/light.hdr", (0, 0.1, 1.12), 512, 256, (-180, 180), (-90, 90), "HDR", 512)
if which in ("all", "room"):
    # The table and the lamp are real 3D in the game, so the picture shows the room without them. They still give light.
    for o in lamp + furniture: o.visible_camera = False
    pano(OUT + "/room.png", EYE, 5200, 2600, (-100, 100), (-45, 55), "PNG", SAMPLES, 0.6)
if which in ("all", "shapes"):
    def out(name, objs):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_format="GLB", use_selection=True, export_apply=True, export_animations=False, export_materials="PLACEHOLDER", export_yup=True)
        print("SHAPE", name, os.path.getsize(f"{OUT}/{name}.glb") // 1000, "KB")
    out("table", [o for o in furniture if not o.name.startswith("Cone") ])
    for o in lamp: o.visible_camera = True
    out("lamp", lamp)
    e = load_model(P, "dining_chair_02", (0, 0, 0)); kids = [o for o in bpy.data.objects if o.parent == e or (o.parent and o.parent.parent == e)]
    bpy.ops.object.select_all(action="DESELECT")
    for o in kids: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/chair.glb", export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
