Use your image generation tool to paint the picture cards and the back for a premium casino deck, and save the finished PNG files in this folder. They are used as textures in a realistic 3D poker game, so they must look like scans of real printed casino cards.

A) Twelve court panels: king, queen and jack of spades, hearts, diamonds and clubs.
File names: K-s.png Q-s.png J-s.png K-h.png Q-h.png J-h.png K-d.png Q-d.png J-d.png K-c.png Q-c.png J-c.png
- Classic English-pattern court figures in the traditional woodcut style: fine even black outlines, flat printed inks only (deep red, golden yellow, dark blue, black, a little skin white), rich patterned robes. Original drawings, in the spirit of an antique deck; do not copy any brand's deck and put no brand names, letters, numbers or signatures anywhere.
- Double-headed: the lower half is the upper half turned by 180 degrees.
- Only the rectangular picture panel, seen perfectly flat and straight on, filling the whole image edge to edge on a clean warm-white paper colour (#fbf8f1). No card outline, no rounded corners, no corner letters, no suit symbol in the corners, no shadow, no background.
- All twelve must clearly belong to the same deck: same line weight, same inks, same head size, same level of detail. Traditional attributes: kings with swords and beards (king of hearts without a moustache), queens with a flower, jacks with a halberd or leaf; keep the traditional facing directions varied.
- Portrait shape, width to height 0.62 : 1. Final size 744 x 1200.

B) back.png: a classic casino card back, burgundy red (#7a1f2b) ink on warm white, dense symmetrical engraved lattice and scrollwork with a central medallion, with an even white margin of about 5 percent on every side, looks the same upside down. Straight on, flat, no shadow, no rounded corners, no text. Final size 1000 x 1400.

After generating, finish them with a small Python script (Pillow, numpy), saved as finish.py:
1. trim any border, straighten if needed, resize to the exact final size;
2. for the courts, make them truly double-headed: take the better upper half and build the lower half as its exact 180-degree rotation, blended so that no visible seam runs through the middle (a diagonal or patterned band across the middle is traditional and hides it well);
3. for the back, enforce exact 180-degree rotational symmetry in the same way;
4. make a contact sheet sheet.jpg with all 13 at small size.
Look at the contact sheet yourself. Redo any picture whose style, line weight or colours do not match the others, or that has deformed faces or hands. Then write notes.md in two or three sentences.

Do only this. Do not touch files outside this folder.
