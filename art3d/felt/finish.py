"""Rebuild the felt mask from the original engraving."""
from pathlib import Path
import numpy as np
from PIL import Image

folder = Path(__file__).resolve().parent
source = Image.open(folder / "emblem-source.png").convert("L")
# Reflect a single quarter to avoid doubling fine lines that differ across axes.
quarter = source.crop((887, 0, 1774, 443))
quarter = quarter.resize((1000, 500), Image.Resampling.LANCZOS)
ink = np.asarray(quarter, dtype=np.float32)
ink = np.clip((ink - 24) * (255 / 206), 0, 255).round().astype(np.uint8)
right = np.pad(ink, ((12, 0), (0, 24)))
top = np.hstack((right[:, ::-1], right))
Image.fromarray(np.vstack((top, top[::-1]))).save(folder / "emblem.png")
