"""Stores the room render as a picture: square root of the light, where 1 stands for four times white.
Step 1 runs in Blender (it can read EXR), step 2 in ordinary Python:
blender -b -P art3d/code_room.py   then   python art3d/code_room.py
"""
import numpy as np
A = "art3d/assets.local/out/"
try:
    import bpy
    im = bpy.data.images.load(bpy.path.abspath("//") + A + "room.exr" if False else __import__("os").path.abspath(A + "room.exr")); w, h = im.size
    c = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(c); c = c.reshape(h, w, 4)[::-1, :, :3]
    print(c.shape, "mean", c.mean().round(4), "p50", np.percentile(c, 50).round(4), "p99", np.percentile(c, 99).round(3), "max", c.max().round(1))
    v = np.sqrt(np.clip(c, 0, 4) / 4) * 255 + np.random.default_rng(1).uniform(-.5, .5, c.shape)  # a trace of noise hides steps in the dark
    np.save(A + "room.npy", np.clip(np.round(v), 0, 255).astype(np.uint8))
except ImportError:
    from PIL import Image
    v = np.load(A + "room.npy"); Image.fromarray(v).save(A + "room-coded.png")
    c = (v[::3, ::3].astype(np.float32) / 255) ** 2 * 4; t = np.clip(c / (c + .35) * 1.25, 0, 1) ** (1 / 2.2)
    Image.fromarray((t * 255).astype(np.uint8)).save("art3d/assets.local/look/room-view.jpg", quality=88)
