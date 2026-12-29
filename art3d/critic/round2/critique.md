# Round 2 | Ranked by visual impact

1. **The players intersect.** In now-scene, fingers poke through the tweed elbow at (1085,578). In now-win, the pink player's head disappears behind two neighbors. Test shoulder, forearm and head capsules against adjacent seats before each lean. Blend back toward upright until clearance reaches 3 cm.

2. **The bar steals the shot.** The bottle display in now-scene (x220–930) is 19 times as bright as the target wall. Mask the bar in the room texture and reduce its decoded light by 4.2 stops before bloom.

3. **The dealer looks waxed.** In now-scene, the forehead above the brows measures 56% against 18% in target. The crown has one broad highlight. Reduce direct overhead light on heads by 1.1 stops, preserving side fill in the eye sockets.

4. **The felt looks like olive vinyl.** In now-scene, felt right of the flop is 3.8× too bright. Multiply the cloth's linear diffuse color by 0.26, leaving cards and chips untouched.

5. **The dealer stands like a mannequin.** In now-nine, both elbows flare equally above the tray while the dealer stares forward. Give the waiting pose a 12° forward spine tilt and drive the free wrist 16 cm toward the pot with arm IK.

6. **The foreground sleeve is hollow.** In now-scene, the sleeve ends in an open tube at (240,880). Extend the sleeve mesh 20 cm toward the camera so the opening stays below frame.

## Pixel measurements

Python and Pillow, mean linear Rec.709 luminance after sRGB decoding. Skin hex values are mean encoded RGB. Coordinates are upper-left x,y plus width×height.

| Sample | Target | Now-scene |
|---|---|---|
| Felt | 2.16% | 8.20% |
| Lit faces | 16.23% | 34.83% |
| Back wall behind dealer | 0.85% | 15.85% |
| Dealer forehead | #A0674A | #E4BF90 |
| Dealer shaded cheek | #6E422C | #792D19 |

- Felt 375,565 160×140 / 630,552 145×58
- Wall 605,55 95×40 in both
- Faces average three foreheads equally (dealer, left, right). Target 774,119 58×23 / 518,190 27×18 / 1164,164 35×25. Current 537,139 40×21 / 166,173 36×18 / 919,161 38×21.
- Cheek 757,173 11×17 / 520,184 10×16

## Plates and buttons

In now-win, “Nimbus wins 4,030” vanishes against the bar. Give it the subtitle's opaque backing. On phone, Mr Biscuit's folded plate covers a forehead. Reserve face bounds plus 6 CSS px. In now-nine, the minus button nearly disappears and the glowing 100 chip dwarfs the raise slider. Use a 16 px matte thumb and a 2 px ivory minus when enabled.

