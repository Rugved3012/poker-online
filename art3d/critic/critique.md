# Card room art review

## Ten fixes, worst first

1. **The camera puts us above the game.** Both desktop shots show the entire far cabinet and almost the whole oval. Lower the camera until the near rail fills the bottom 10%. Start at 38° vertical FOV. Push in until the nearest shoulders break frame and the board spans 40% of screen width, up from 31%.

2. **Arms pass through solid objects.** In now-2, both brown jacket cuffs end inside the felt left of the dealer. In now-1, the denim sleeve crosses the right player’s arm. Give each seat separate wrist targets. Solve two-bone IK after torso animation, with palm pads resting on the felt and forearm capsules clearing the rail and neighbors.

3. **The lamp bleaches skin.** In now-1 the dealer’s crown and the suited player’s forehead compete with white cards. Start by cutting direct light 60%, keeping environment fill steady. Use a 3400 K key and widen the shadow filter to soften the hard stripe beneath the dealer’s sleeve.

4. **The felt reads as olive paint.** Even the near edge stays bright. After relighting, halve linear diffuse reflectance, bias toward pine green and add 6% multiscale fiber variation. Target 1.94% average luminance. Fade the betting line to 4% opacity.

5. **The dealer disappears into the lineup.** In now-1 his bowed face is smaller than the adjacent players’ and his fingertips reach the pot label. Move his chest forward 20 cm, raise his gaze 10° and land two fingers on the sliding card. Frame his head at 19% of image height.

6. **Nobody reacts to winning or losing.** In now-2 the dealer stares ahead and the losing player in red sits bolt upright. On reveal, turn her eyes toward the winning cards, follow with a 12° head turn after 150 ms, then drop her shoulders 3 cm.

7. **The chip stacks look miniature.** In now-2 the nearest green stack is barely half a card wide and mostly white markings. Move it toward camera until its diameter reaches 80% of a hole card’s width. Stack 10–14 chips and limit ivory inserts to 20% of the rim.

8. **The room competes with faces.** Both desktop lamps burn white behind heads. The cabinet bottles outline the dealer’s skull. Regrade the projected room separately, cap shades at #E5B675, blur bottles 4 px at 1440 width and crop a broad pendant rim into the top 4%.

9. **The player’s cards float upright.** In now-1 both bottom edges are visible above the rail. Enlarge them 45%, fan them −6°/+14° and crop the bottom third. Keep both indices clear.

10. **The phone table hangs over a black void.** Nearly 250 image pixels separate the wooden apron from the controls. Reframe portrait independently, bringing the near rail down to 79% of screen height. Extend the room projection behind it.

## Measured reference

Python/Pillow patch means, linearized sRGB with Rec.709 weights, relative to white. Each image uses four 72×72 clear felt patches, one 20×20 forehead patch per person and four 36×36 unlit wall patches. Face averages include differences in casting.

| Image | Felt | Faces | Wall |
|---|---:|---:|---:|
| target.png | 1.94% | 14.34% | 0.77% |
| now-1.jpg | 12.21% | 38.52% | 1.15% |

Mean 10×10 sRGB swatches from the rendered images.

| Surface | Target | Now |
|---|---|---|
| Lit felt | #232A20 | #5A644B |
| Felt under arm | #181610 | #252816 |
| Dealer, lit forehead | #9E6548 | #E4A984 |
| Dealer, shaded face | #4B2F1E | #753819 |
| Wall wood | #1C110B | #331104 |

## Interface

Replace stacked name, balance and action pills with one smoked walnut plate per seat. Use tabular ivory numerals and a single brass turn indicator. On phone, stagger left plates clear of foreheads. Anchor the pot amount beside its chips.

Merge the action panel into the lower rail. Replace “Decide ahead” and matching glossy rectangles with two engraved segments, a hairline divider and a brass checkmark for the queued action. Keep 48 CSS px touch targets.
