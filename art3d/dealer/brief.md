m015_body_color.png is the unwrapped clothing texture (UV map, 2048x2048) of a 3D man: waistcoat front and back, shirt sleeves, trousers, hands, shoes.

Use your image editing tool on that file to turn the outfit into a professional casino croupier's uniform, and save the result as m015_body_color_dealer.png in this folder:
- the waistcoat becomes deep black fine wool with a subtle satin sheen and black buttons;
- the shirt (collar, shirt front in the V of the waistcoat, and both long sleeves with cuffs) becomes crisp white cotton, keeping every existing fold and shadow;
- a neat black silk bow tie at the closed collar;
- trousers and shoes black;
- hands, skin and fingernails stay exactly as they are.

This is a texture, so the layout is sacred: every island, seam, outline, button and fold must stay in exactly the same place, same size, same rotation, same background colour. Do not crop, move, scale, or add anything outside the existing islands. Output must be 2048x2048 (resize back if the tool returns another size).

After saving, compare with the original by overlaying the edges in a small Python script. If the alignment is off by more than about 3 pixels anywhere, correct it (for example: keep the original texture's shading and fold detail as a luminance layer and only take the new colours, done with Pillow and numpy). The final file must line up exactly. Write what you did in dealer-notes.md. Touch nothing outside this folder.
