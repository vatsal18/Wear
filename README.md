# Wear

Follow people for their wardrobes. Spin a look, open a piece, buy it.

![Riva, Oona, a piece, the index](docs/screens.png)

There are no photos of anyone: each person is an invisible figure made only of their clothes. Every garment is a flat pattern that was sewn and inflated in a cloth solver, so the app can fill it, dent it and let the air out.

| Do | Get |
| --- | --- |
| Swipe up or down | Next person. Clothes deflate as they leave and fill as they arrive |
| Drag sideways | Turn the figure |
| Tap a garment | Open it. Swipe for the next one |
| Drag the price handle | The piece pumps up, then the retailer opens |
| Hanger | Save. The piece deflates into your rack |
| Doors | The whole wardrobe |

Keyboard: arrows, Tab, Enter and Escape cover everything above.

## Run

```sh
npm install
npm run dev
npm run build && npm run preview   # then: npm test (needs Playwright)
```

## Layout

- `src/data.ts` people, pieces and prices. **Sample data, fictional people.** Set `url` on a piece to send buyers to a real product page; without it, buying opens a shopping search.
- `src/stage/stage.ts` scene, springs, gestures
- `src/stage/glass.ts` liquid glass: a shader pass that refracts the live scene through any element marked `data-glass`
- `src/stage/materials.ts` fabrics, finger dents, studio lighting
- `src/ui` the interface
- `pipeline/garments.py` patterns and cloth simulation (`pip install bpy shapely scipy`, then `sh pipeline/run.sh`)

Follows and saves live in the browser's local storage. There is no backend yet.

Type: [Basteleur](https://velvetyne.fr/fonts/basteleur/) by Keussel, SIL OFL 1.1 (`src/fonts/OFL.txt`).
