# Style guide: The Cell

The site looks like a bright robot cell. One realistic robot does the talking, and everything around it stays plain.

## Colors
| Name | Hex | Used for |
|---|---|---|
| Ink | `#15181c` | Text, dark sections, buttons |
| Floor | `#f4f6f5` | Page background |
| Steel | `#cfd4d1` | Second background, lines |
| Safety yellow | `#f5c400` | The robot, one highlight per screen, the contact section |
| Signal blue | `#0057b8` | Links, box labels, button hover |

Yellow never carries small text. Text is ink on floor, steel or yellow, or white on ink or blue.

## Type
- **Archivo** (variable weight and width; set width with `font-variation-settings: "wdth"`, because the build breaks `font-stretch` percentages) for the name, headings and numbers. Headings are weight 800 to 900 and slightly wide, with tight letter spacing.
- **Instrument Sans** for everything you read: 18 px, line height 1.5.
- Real size contrast: the name fills the first screen, body text stays small.

## Layout
- Full-width sections with square corners. No rounded cards, no drop shadows on panels.
- Text sits on one side and the robot or a photo takes the other. On phones the text sits under the picture.
- Spacing comes from one side gutter, `--g`, and multiples of 4 px.

## Motion
- The robot is the one moving thing. It follows the pointer, lifts what you click and changes job as you scroll.
- On the first screen the fingertips stay right under the cursor, and wait with open jaws above anything you can pick. Programmed moves ramp up and down smoothly, all axes together, and round the corners between moves. The math is in `src/scripts/motion.js`, with a test beside it.
- Everything else only changes color on hover.
- Every motion has a still version for people who turn motion off, and a Pause button.

## Signature element per page
- Home: the FANUC M-20D/25 cell, with the palletizing program and the light curtain you can break.
- Training: the class program you can run line by line, and the "Can one robot keep up?" calculator, using the math from guide MT-01 (`src/scripts/rate.js`).
- Inner pages: a black title block, then plain sections. Real photos and whiteboards, never stock art.

## Rules
- Facts come from the resume. Never show customer names or drawings.
- Strip location data from every new photo before adding it.
- Guide PDFs live in `public/downloads` under names without a revision, so links keep working when a guide is revised.
- Each page needs a title, a description, alt text on every picture and labels on every form field.
