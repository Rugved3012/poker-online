"""Shared Blender helpers: brings in a Rocketbox person with materials, and motion for the same skeleton."""
import bpy, os, glob, math
from mathutils import Vector, Matrix

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def _import(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, use_anim=True)
    return [o for o in bpy.data.objects if o not in before]

def person(raw, name, textures=None):
    """Returns (armature, [meshes]). `textures` may hold replacement pictures named like the originals."""
    folder = os.path.join(raw, name)
    objs = _import(glob.glob(folder + "/*_facial.fbx")[0])
    arm = next(o for o in objs if o.type == "ARMATURE")
    meshes = [o for o in objs if o.type == "MESH"]
    # The files carry a one-frame pose of their own, which would win over ours.
    for o in objs:
        o.animation_data_clear()
    def find(part, kind):
        for base in filter(None, [textures, folder]):
            hits = [f for f in glob.glob(base + "/*") if part in os.path.basename(f).lower() and kind in os.path.basename(f).lower()]
            if hits:
                return hits[0]
    for m in {s.material for o in meshes for s in o.material_slots if s.material}:
        low = m.name.lower()
        part = "head" if "head" in low else "opacity" if "opacity" in low or "hair" in low else "body"
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        out = t.nodes.new("ShaderNodeOutputMaterial")
        b = t.nodes.new("ShaderNodeBsdfPrincipled")
        t.links.new(b.outputs[0], out.inputs[0])
        col = find(part, "color")
        if col:
            n = t.nodes.new("ShaderNodeTexImage")
            n.image = bpy.data.images.load(col, check_existing=True)
            t.links.new(n.outputs["Color"], b.inputs["Base Color"])
            if part == "opacity":
                t.links.new(n.outputs["Alpha"], b.inputs["Alpha"])
        nor = find(part, "normal")
        if nor:
            n = t.nodes.new("ShaderNodeTexImage")
            n.image = bpy.data.images.load(nor, check_existing=True)
            n.image.colorspace_settings.name = "Non-Color"
            nm = t.nodes.new("ShaderNodeNormalMap")
            t.links.new(n.outputs["Color"], nm.inputs["Color"])
            t.links.new(nm.outputs[0], b.inputs["Normal"])
        b.inputs["Roughness"].default_value = 0.5 if part == "head" else 0.8
        b.inputs["Specular IOR Level"].default_value = 0.4 if part == "head" else 0.25
        if part == "opacity":
            b.inputs["Roughness"].default_value = 0.62
            b.inputs["Specular IOR Level"].default_value = 0.18
            m.surface_render_method = "DITHERED"
        if part == "head":
            b.inputs["Subsurface Weight"].default_value = 0.12
            b.inputs["Subsurface Radius"].default_value = (0.012, 0.004, 0.002)
            b.inputs["Subsurface Scale"].default_value = 1.0
    return arm, meshes

def motion(path):
    """Loads a motion file and returns its action, throwing the rest away."""
    objs = _import(path)
    arm = next((o for o in objs if o.type == "ARMATURE"), None)
    act = arm.animation_data.action if arm and arm.animation_data else None
    if act:
        act.use_fake_user = True
        act.name = os.path.basename(path).split(".")[0]
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return act

def play(arm, action):
    arm.animation_data_create()
    arm.animation_data.action = action
    if hasattr(arm.animation_data, "action_slot") and action.slots:
        arm.animation_data.action_slot = action.slots[0]

class Motion:
    """A recorded movement. Joint rotations are stored relative to the parent joint, so any person can play it."""
    def __init__(self, path):
        objs = _import(path)
        arm = next(o for o in objs if o.type == "ARMATURE")
        sc = bpy.context.scene
        act = arm.animation_data.action
        self.start, self.end = int(act.frame_range[0]), int(act.frame_range[1])
        self.frames = {}
        self._arm, self._objs = arm, objs
        self.name = os.path.basename(path).split(".")[0]
    def sample(self, frame):
        if frame not in self.frames:
            bpy.context.scene.frame_set(frame)
            a = self._arm
            pose = {}
            for b in a.pose.bones:
                loc = b.parent.matrix.inverted() @ b.matrix if b.parent else b.matrix.copy()
                pose[b.name] = (loc.to_quaternion(), loc.to_translation())
            r = a.matrix_world.copy()
            self.frames[frame] = (r.to_quaternion(), r.to_translation(), pose)
        return self.frames[frame]
    def drop(self):
        for o in self._objs:
            bpy.data.objects.remove(o, do_unlink=True)

def pose_from(arm, sample, place=None):
    """Puts a person into one moment of a movement. `place` moves the whole person."""
    q, t, pose = sample
    root = Matrix.LocRotScale(t, q, arm.scale)
    arm.rotation_mode = "QUATERNION"
    arm.matrix_world = (place or Matrix()) @ root
    done = {}
    for b in arm.pose.bones:
        rest = b.parent.bone.matrix_local.inverted() @ b.bone.matrix_local if b.parent else b.bone.matrix_local.copy()
        rot, loc = pose.get(b.name, (rest.to_quaternion(), None))
        keep = loc if b.parent is None and loc is not None else rest.to_translation()
        m = Matrix.LocRotScale(keep, rot, None)
        b.rotation_mode = "QUATERNION"
        b.matrix_basis = rest.inverted() @ m
        done[b.name] = m
