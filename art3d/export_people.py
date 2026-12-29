"""Writes one GLB per person and one file with all movements.

blender -b -P art3d/export_people.py -- <asset folder> <out folder>
"""
import bpy, sys, os, glob, json, struct
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people import *
import numpy as np

P, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
CAST = ["Business_Male_04", "Business_Female_04", "Business_Male_03", "Business_Male_05", "Male_Adult_03", "Male_Adult_07", "Male_Adult_17", "Male_Adult_12",
        "Female_Adult_03", "Female_Adult_11", "Female_Adult_14", "Business_Female_01", "Business_Female_02", "Female_Adult_05"]
FACE = ["eyeBlinkLeft", "eyeBlinkRight", "jawOpen", "mouthSmileLeft", "mouthSmileRight", "browInnerUp", "browDownLeft", "browDownRight", "mouthPressLeft", "mouthPressRight", "mouthFunnel", "eyeSquintLeft", "eyeSquintRight", "mouthFrownLeft", "mouthFrownRight"]
only = os.environ.get("ONLY")

for name in CAST:
    if only == "motion" or (only and only != name): continue
    clear()
    arm, meshes = person(P + "/rb/raw", name, os.path.join(HERE, "dealer", "tex") if name == "Business_Male_04" else None)
    for o in meshes:
        keys = o.data.shape_keys
        if not keys: continue
        names = [k.name for k in keys.key_blocks]
        if name == CAST[0]: print("KEYS", names[:70])
        keep = {}
        for f in FACE:
            hit = [n for n in names if n.lower().endswith(f.lower())]
            if hit: keep[hit[0]] = f
        o.active_shape_key_index = 0
        for n in names[1:]:
            if n not in keep: o.shape_key_remove(keys.key_blocks[n])
        for n, f in keep.items(): keys.key_blocks[n].name = f
        print("FACE", name, len(keep), "of", len(FACE))
    for o in list(bpy.data.objects):
        if o != arm and o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_format="GLB", export_animations=False, export_morph=True, export_morph_normal=True, export_skins=True, export_image_format="AUTO", use_selection=True, export_yup=True, export_influence_nb=4)
    print("PERSON", name, os.path.getsize(f"{OUT}/{name}.glb") // 1000, "KB")

if not only or only == "motion":
    clips = {"m": {}, "f": {}}
    want = [("neutral", "sit_table_idle_neutral_01", 600), ("neutral2", "sit_table_idle_neutral_02", 600), ("relaxed", "sit_table_idle_relaxed_01", 830), ("think", "sit_table_gestic_thoughtful", 450),
            ("look", "sit_table_idle_look_around", 999), ("face", "sit_table_idle_touch_face", 999), ("hair", "sit_table_idle_touch_hair", 999), ("scratch", "sit_table_idle_scratch_head", 999),
            ("wait", "sit_table_idle_waiting_01", 760), ("shrug", "sit_table_gestic_shrug_02", 999), ("roll", "sit_table_idle_roll_head", 999), ("dust", "sit_table_idle_dust", 999)]
    data, index = bytearray(), {"fps": 15, "joints": None, "clips": []}
    clear(); arm, _ = person(P + "/rb/raw", "Business_Male_04")
    home = arm.matrix_world.copy()
    joints = [b.name for b in arm.data.bones if not any(k in b.name for k in ("Eye", "Jaw", "Lip", "Mouth", "Tongue", "Masseter", "Caninus", "Cheek", "brow", "Nose"))]
    index["joints"] = joints
    jobs = [(g, k, f"{P}/rb/raw/anim/{g}_{f}.max.fbx", n) for g in "mf" for k, f, n in want] + [("m", "stand", f"{P}/rb/raw/anim/m_idle_neutral_01.max.fbx", 700), ("m", "breathe", f"{P}/rb/raw/anim/m_idle_breathe_01.max.fbx", 700)]
    yup = Matrix.Rotation(math.radians(-90), 4, "X")
    for g, key, path, limit in jobs:
        if not os.path.exists(path): print("MISSING", path); continue
        mo = Motion(path); fr = list(range(mo.start, min(mo.end, mo.start + limit) + 1, 2))
        q = np.zeros((len(fr), len(joints), 4), np.float32); root = np.zeros((len(fr), 3), np.float32)
        for i, f in enumerate(fr):
            rq, rt, pose = mo.sample(f)
            world = Matrix.LocRotScale(rt, rq, home.to_scale())
            for j, n in enumerate(joints):
                r, l = pose[n]
                if j == 0:  # the hips carry the movement of the whole body
                    m = yup @ home.inverted() @ world @ Matrix.LocRotScale(l, r, None)
                    r, l = m.to_quaternion(), m.to_translation(); root[i] = l[:]
                q[i, j] = (r.x, r.y, r.z, r.w)
            for j in range(len(joints)):
                if i and np.dot(q[i, j], q[i - 1, j]) < 0: q[i, j] *= -1
        index["clips"].append({"name": f"{g}_{key}", "frames": len(fr), "at": len(data)})
        data += (np.clip(q, -1, 1) * 32767).astype("<i2").tobytes()
        while len(data) % 4: data += b"\0"
        data += root.astype("<f4").tobytes()
        print("CLIP", g, key, len(fr)); mo.drop()
    head = json.dumps(index).encode(); head += b" " * (-len(head) % 4)
    open(f"{OUT}/motion.bin", "wb").write(struct.pack("<I", len(head)) + head + data)
    print("MOTION", (len(data) + len(head)) // 1000, "KB")
