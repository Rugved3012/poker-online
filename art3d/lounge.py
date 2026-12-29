"""The card room with a backlit bar, seen from the player's chair.

blender -b -P art3d/lounge.py -- <asset folder> <out folder> <look|room|light> [samples] [width]
"""
import bpy, sys, os, math, random
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from scene import *

W, N, S, H = 3.7, 3.3, -3.4, 3.1
EYE = (0, -1.9, 1.6)
LON, LAT = (-80, 80), (-45, 40)
R = random.Random(11)

def glass(name, col, rough=0.03, ior=1.45, thick=False):
    m = flat(name, col, rough, trans=1.0); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["IOR"].default_value = ior; return m

def lathe(name, pts, mat, loc, n=40):
    """Turns an outline (radius, height) round the upright axis."""
    v, f = [], []
    for i in range(n):
        a = i / n * math.tau
        for r, z in pts: v.append((r * math.cos(a), r * math.sin(a), z))
    k = len(pts)
    for i in range(n):
        for j in range(k - 1):
            a, b = i * k + j, ((i + 1) % n) * k + j
            f.append((a, b, b + 1, a + 1))
    o = mesh(name, v, f, mat); o.location = loc; return o

SHAPES = [  # outline of the body and neck: (radius, height)
    ("whisky", [(.0, 0), (.040, 0), (.043, .008), (.043, .165), (.038, .188), (.017, .206), (.0155, .262), (.018, .266), (.018, .285), (0, .285)], .30),
    ("square", [(.0, 0), (.046, 0), (.048, .006), (.048, .14), (.044, .155), (.020, .166), (.018, .20), (.022, .204), (.022, .228), (0, .228)], .24),
    ("wine", [(.0, .012), (.034, 0), (.037, .008), (.037, .185), (.030, .215), (.015, .238), (.0145, .295), (0, .295)], .31),
    ("round", [(.0, 0), (.030, 0), (.056, .020), (.062, .058), (.050, .10), (.020, .128), (.016, .185), (.020, .19), (.020, .215), (0, .215)], .22),
    ("tall", [(.0, 0), (.032, 0), (.034, .006), (.031, .235), (.013, .262), (.0125, .325), (.016, .328), (.016, .345), (0, .345)], .35),
    ("cognac", [(.0, 0), (.044, 0), (.058, .015), (.060, .045), (.043, .105), (.018, .16), (.0145, .225), (.019, .23), (.019, .262), (0, .262)], .27),
]

def bottles(shelves, half):
    amber = [glass("spirit%d" % i, c) for i, c in enumerate([(.86, .36, .07), (.72, .22, .03), (.93, .55, .16), (.55, .13, .02), (.95, .70, .32)])]
    clear = [glass("clear%d" % i, c) for i, c in enumerate([(.93, .97, .95), (.62, .86, .93), (.75, .93, .78)])]
    dark = [glass("dark%d" % i, c, .05) for i, c in enumerate([(.05, .13, .05), (.10, .04, .02), (.02, .05, .08)])]
    papers = [flat("paper%d" % i, c, .6) for i, c in enumerate([(.80, .72, .56), (.05, .045, .04), (.45, .06, .05), (.75, .60, .30), (.10, .18, .13)])]
    caps = [flat("cap0", (.62, .42, .16), .3, 1.0), flat("cap1", (.03, .03, .03), .4), flat("cap2", (.28, .15, .07), .7), flat("cap3", (.7, .7, .72), .25, 1.0)]
    gold = bpy.data.materials["gold"]
    for z in shelves:
        x = -half + .07
        while x < half - .07:
            name, pts, h = R.choice(SHAPES); wide = max(p[0] for p in pts)
            for rep in range(R.choice((1, 1, 2, 3))):
                if x + wide > half - .05: break
                y = N - .15 + R.uniform(-.015, .02); s = R.uniform(.96, 1.1)
                mat = R.choice(amber * 3 + clear + dark)
                body = [p for p in pts]; o = lathe(name, body, mat, (x + wide, y, z)); o.scale = (s, s, s); o.rotation_euler = (0, 0, R.random() * 6)
                top = pts[-3]; c = cyl("cap", top[0] * 1.12 * s, .024 * s, (x + wide, y, z + (pts[-2][1] + .004) * s), R.choice(caps), n=24)
                z0, z1 = h * .16, h * .46
                rr = max(p[0] for p in pts if p[1] < h * .5) + .0006
                if name not in ("round", "cognac"):
                    cyl("label", rr * s, (z1 - z0) * s, (x + wide, y, z + (z0 + z1) / 2 * s), R.choice(papers), n=40, caps="NOTHING")
                    cyl("band", (rr + .0004) * s, .003, (x + wide, y, z + z1 * s), gold, n=40, caps="NOTHING")
                x += wide * 2 * s + R.uniform(.006, .02)
            x += R.uniform(.01, .05)

def tumblers(z, xs):
    g = glass("crystal", (.98, .98, .98), .01, 1.5)
    for x in xs: lathe("tumbler", [(0, .002), (.034, 0), (.036, .004), (.040, .092), (.0375, .092), (.033, .014), (0, .012)], g, (x, N - .30 + R.uniform(-.05, .05), z), 32)

def onyx():
    m = bpy.data.materials.new("onyx"); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]
    tc = t.nodes.new("ShaderNodeTexCoord"); mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.1, 1, 2.4); mp.inputs["Rotation"].default_value = (0, .35, 0)
    n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 1.7; n.inputs["Detail"].default_value = 9; n.inputs["Distortion"].default_value = 2.2
    r = t.nodes.new("ShaderNodeValToRGB"); e = r.color_ramp.elements
    e[0].position, e[0].color = .30, (.20, .045, .006, 1); e[1].position, e[1].color = .72, (1, .62, .24, 1)
    for p, c in ((.44, (.62, .20, .03, 1)), (.53, (.95, .42, .10, 1)), (.58, (.45, .13, .02, 1))): k = e.new(p); k.color = c
    t.links.new(tc.outputs["Object"], mp.inputs[0]); t.links.new(mp.outputs[0], n.inputs["Vector"]); t.links.new(n.outputs[0], r.inputs[0])
    t.links.new(r.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 0.42; b.inputs["Base Color"].default_value = (.1, .04, .01, 1); b.inputs["Roughness"].default_value = .15
    return m

def bar(P):
    wood = bpy.data.materials["panel"]; gold = bpy.data.materials.get("gold") or flat("gold", (.72, .50, .22), .25, 1.0)
    marble = flat("marble", (.018, .015, .014), .08); strip = flat("led", (1, .8, .5), .5, emit=(1.0, .62, .28), power=6.0); shelf = glass("shelf", (.80, .95, .90), .02, 1.5)
    half, z0, z1 = 1.42, 1.02, 2.62
    box("onyx", (2 * half, .02, z1 - z0), (0, N - .012, (z0 + z1) / 2), onyx())
    # counter with panelled doors and brass pulls
    box("counter", (2 * half + .30, .50, .96), (0, N - .25, .48), wood, .006); box("top", (2 * half + .38, .56, .045), (0, N - .27, .985), marble, .008)
    for i in range(6):
        x = -half + (i + .5) * (2 * half / 6)
        box("door", (2 * half / 6 - .035, .02, .78), (x, N - .505, .49), wood, .008); box("inset", (2 * half / 6 - .15, .012, .62), (x, N - .518, .49), wood, .014)
        box("pull", (.012, .022, .16), (x + (.15 if i % 2 == 0 else -.15), N - .53, .62), gold, .004)
    # brass frame, glass shelves and hidden light under each of them
    for x in (-half - .02, -half / 3, half / 3, half + .02): box("post", (.022, .27, z1 - z0), (x, N - .14, (z0 + z1) / 2), gold, .003)
    levels = [z0 + .012, z0 + .43, z0 + .84, z0 + 1.23]
    for z in levels[1:]:
        box("shelf", (2 * half, .25, .012), (0, N - .14, z - .006), shelf, .002); box("edge", (2 * half, .006, .014), (0, N - .267, z - .006), gold); box("led", (2 * half - .06, .012, .006), (0, N - .035, z - .018), strip)
    box("led", (2 * half - .06, .012, .006), (0, N - .035, z1 - .02), strip)
    box("crown", (2 * half + .34, .34, .14), (0, N - .17, z1 + .07), wood, .02); box("crownline", (2 * half + .36, .35, .014), (0, N - .17, z1 + .006), gold, .003)
    for x in (-half - .10, half + .10): box("side", (.15, .32, z1 - z0), (x, N - .16, (z0 + z1) / 2), wood, .012)
    bottles([z + .0005 for z in levels[1:]], half); tumblers(1.0085, [-1.25, -1.15, -1.04, -.94, .92, 1.03, 1.14, 1.26])
    # things on the counter
    brass = bpy.data.materials["gold"]; cyl("tray", .17, .012, (-.55, N - .30, 1.015), brass)
    d = glass("decanter", (.98, .97, .95), .01, 1.52); whisky = glass("whisky", (.80, .30, .05), .0, 1.36)
    for x, s in ((-.60, 1.0), (-.47, .85)): lathe("decanter", [(0, 0), (.055 * s, 0), (.062 * s, .02), (.058 * s, .10), (.022 * s, .15), (.018 * s, .20), (.030 * s, .212), (0, .212)], d, (x, N - .30, 1.022)); lathe("fill", [(0, .008), (.050 * s, .008), (.055 * s, .02), (.053 * s, .085), (0, .085)], whisky, (x, N - .30, 1.022)); lathe("stop", [(0, .212), (.012 * s, .212), (.022 * s, .235), (.012 * s, .262), (0, .262)], d, (x, N - .30, 1.022))
    load_model(P, "mantel_clock_01", (.45, N - .28, 1.008), 0, 1.0)
    light("AREA", "barwash", (0, N - .75, 2.85), 5, WARM, 1.6, aim=(0, N - .2, 1.0))

def lounge(P):
    T = P + "/ph/tex"
    wood = tex_mat("panel", T, "dark_wood", .9, value=.40, coat=.35, coords="Object", bump=.7); flat("gold", (.72, .50, .22), .25, 1.0)
    floor = tex_mat("floor", T, "herringbone_parquet", 1.6, value=.30, coat=.45, coords="Object")
    box("floor", (2 * W, N - S, .05), (0, (N + S) / 2, -.025), floor); box("ceil", (2 * W, N - S, .05), (0, (N + S) / 2, H), flat("ceiling", (.035, .024, .018), .9))
    rug = tex_mat("rug", T, "quatrefoil_jacquard_fabric", 1.2, value=.30, coords="Object", rough=.95); box("rug", (4.6, 3.6, .012), (0, .1, .006), rug, .004)
    def wall(p0, p1, n, skip=None):
        d = Vector(p1) - Vector(p0); L = d.length; u = d / L; rot = math.atan2(u.y, u.x); mid = (Vector(p0) + Vector(p1)) / 2
        box("wall", (L, .06, H), (mid.x - n[0] * .03, mid.y - n[1] * .03, H / 2), wood, rot=rot)
        for z, h, t in ((.09, .18, .05), (1.02, .07, .055), (2.94, .14, .08)): box("mould", (L, t, h), (mid.x + n[0] * t / 2, mid.y + n[1] * t / 2, z), wood, .012, rot)
        k = max(2, round(L / 1.0)); w = L / k
        for i in range(k):
            c = Vector(p0) + u * (i + .5) * w
            if skip and abs(c.x) < skip: continue
            for z, h in ((.58, .62), (1.98, 1.6)):
                pw, ph = w - .2, h
                box("panel", (pw, .022, ph), (c.x + n[0] * .011, c.y + n[1] * .011, z), wood, .016, rot); box("panel2", (pw - .14, .03, ph - .14), (c.x + n[0] * .02, c.y + n[1] * .02, z), wood, .014, rot)
    wall((-W, N, 0), (W, N, 0), (0, -1), 1.5); wall((-W, S, 0), (-W, N, 0), (1, 0)); wall((W, N, 0), (W, S, 0), (-1, 0)); wall((W, S, 0), (-W, S, 0), (0, 1))
    bar(P)
    for x, f, s in ((-2.45, "fancy_picture_frame_01", 1.25), (2.45, "fancy_picture_frame_02", 1.12)):
        load_model(P, f, (x, N - .07, 1.78), 0, s); light("AREA", "pic", (x, N - .42, 2.62), 3.2, WARM, .22, aim=(x, N, 1.75))
        load_model(P, "side_table_01", (x, N - .38, 0), 0); small_lamp((x, N - .38, .56), 3.2)
    for sx, f in ((-1, "fancy_picture_frame_01"), (1, "fancy_picture_frame_02")):
        load_model(P, f, (sx * (W - .07), 1.0, 1.75), -sx * math.pi / 2, 1.3); light("AREA", "pic", (sx * (W - .42), 1.0, 2.6), 4, WARM, .22, aim=(sx * W, 1.0, 1.7))
    load_model(P, "potted_plant_02", (3.15, 2.5, 0), .4, 1.3); load_model(P, "ArmChair_01", (-3.0, 2.2, 0), math.radians(50)); load_model(P, "Sofa_01", (-3.0, -.4, 0), math.pi / 2)

def flatrender(s, exposure=0.0):
    s.view_settings.view_transform = "Raw" if False else "Standard"; s.view_settings.look = "None"; s.view_settings.exposure = exposure

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]; P, OUT, what = args[:3]; samples = int(args[3]) if len(args) > 3 else 64; width = int(args[4]) if len(args) > 4 else 1600
    clear(); lounge(P); sh = bpy.data.materials['shade_s'].node_tree.nodes['Principled BSDF']; sh.inputs['Emission Color'].default_value = (1.0, .50, .20, 1); sh.inputs['Emission Strength'].default_value = 1.5; before = set(bpy.data.objects); table(P); big_lamp(); new = [o for o in bpy.data.objects if o not in before]
    bpy.data.objects["table_lamp"].data.energy = 40
    s = bpy.context.scene
    c = bpy.data.cameras.new("p"); o = link(bpy.data.objects.new("p", c)); s.camera = o
    if what == "look":
        o.location = (0, -1.6, 1.66); o.rotation_euler = (Vector((0, .36, .94)) - o.location).to_track_quat("-Z", "Y").to_euler(); c.angle = math.radians(76); engine(width, round(width * .5625), samples); s.view_settings.exposure = .3
    else:
        o.rotation_euler = (math.radians(90), 0, 0); c.type = "PANO"; t = c if hasattr(c, "panorama_type") else c.cycles; t.panorama_type = "EQUIRECTANGULAR"
        room = what == "room"; o.location = EYE if room else (0, .1, 1.12)
        lon, lat = (LON, LAT) if room else ((-180, 180), (-90, 90))
        t.longitude_min, t.longitude_max = map(math.radians, lon); t.latitude_min, t.latitude_max = map(math.radians, lat)
        if room: engine(width, round(width * (LAT[1] - LAT[0]) / (LON[1] - LON[0])), samples)
        else: engine(512, 256, samples)
        flatrender(s)
        if room:
            for x in new:
                if x.type == "MESH": x.visible_camera = False
        s.render.image_settings.file_format = "OPEN_EXR" if room else "HDR"; s.render.image_settings.color_mode = "RGB"
        if room: s.render.image_settings.color_depth = "16"; s.render.image_settings.exr_codec = "DWAA"
    s.cycles.max_bounces = 14; s.cycles.transmission_bounces = 12; s.cycles.glossy_bounces = 5; s.cycles.caustics_refractive = False; s.cycles.caustics_reflective = False; s.cycles.sample_clamp_indirect = 6
    s.render.filepath = {"look": OUT + "/lounge-look.png", "room": OUT + "/room.exr", "light": OUT + "/light.hdr"}[what]; bpy.ops.render.render(write_still=True)
