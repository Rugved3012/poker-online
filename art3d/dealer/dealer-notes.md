# Dealer uniform

The finished texture is m015_body_color_dealer.png, a 2048 x 2048 RGB PNG. The source is unchanged.

The image editor returned a 1254 x 1254 draft. After resizing it to 2048 square, 2,961 source edge pixels had no draft edge within three pixels. I used the draft as a colour reference and extracted its silk bow tie. I remapped the original shading in place for the white cotton shirt, black wool waistcoat, dark buttons, trousers and shoes. The bow covers the upper fastening. No source islands were resampled or moved.

Run python dealer.py with Pillow and NumPy to repeat the checks. The script overlays source and output edges in memory using green-channel differences of at least 7 and 2 levels respectively to accommodate reduced contrast in black cloth. It excludes the bow and its shadow from the edge test. Of 713,281 source edge pixels, 713,267 matched at the same coordinates and all matched within three pixels. The full black background mask matched exactly, as did all 288,238 hand and nail pixels in the skin mask. The 69 new pure-black pixels inside the bow were lifted to near-black before the final check.

Checked on the flat atlas only. Bow placement has not been previewed on the mesh.
