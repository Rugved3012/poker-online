"""Prepares the people's textures for pack3d.mjs: hair and glasses with their see-through parts, and
roughness maps made from the shine maps that came with each person.
python art3d/skins.py
"""
import glob, os
import numpy as np
from PIL import Image
RAW, OUT = "art3d/assets.local/rb/raw", "art3d/assets.local/skin"
os.makedirs(OUT, exist_ok=True)
for folder in sorted(glob.glob(RAW + "/*_[0-9][0-9]")):
    who = os.path.basename(folder)
    for f in glob.glob(folder + "/*.tga"):
        base = os.path.basename(f)[:-4].split("_", 1)[1]
        im = Image.open(f)
        if base in ("opacity_color", "glasses_opacity_color"):
            im = im.convert("RGBA"); a = np.asarray(im).astype(float)
            # Spread the hair colour into the empty parts, so no dark edge shows round the strands.
            solid = a[..., 3] > 60
            mean = a[solid][:, :3].mean(0) if solid.any() else np.array([40, 30, 25])
            k = np.clip(a[..., 3:4] / 90, 0, 1)
            a[..., :3] = a[..., :3] * k + mean * (1 - k)
            Image.fromarray(a.astype("uint8")).save(f"{OUT}/{who}-{'glasses' if 'glasses' in base else 'opacity'}-color.png")
        elif base in ("head_specular", "body_specular"):
            part = base[:4]
            s = np.asarray(im.convert("L").resize((512, 512), Image.LANCZOS)).astype(float) / 255
            lo, hi = np.percentile(s, 5), np.percentile(s, 98)
            s = np.clip((s - lo) / max(.05, hi - lo), 0, 1)
            rough = .78 - .40 * s if part == "head" else .94 - .36 * s
            z = np.zeros_like(rough)
            Image.fromarray((np.dstack([z + 1, rough, z]) * 255).astype("uint8")).save(f"{OUT}/{who}-{part}-rough.png")
print(len(os.listdir(OUT)), "textures")
