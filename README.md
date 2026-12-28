# Wear

Follow people for their wardrobes. Spin a look, open a piece, buy it.

![Tarini, a coat, a wardrobe in light mode; Riva, a kilt, the index in dark](docs/screens.png)

There are no photos of anyone: each person is an invisible figure made only of their clothes. The clothes are real garments: photo scans and detailed models with their own fabric, stitching and hardware. The room is white in light mode and black in dark mode, following the device.

| Do | Get |
| --- | --- |
| Swipe up or down | Next person. Clothes fall empty as they leave and fill as they arrive |
| Drag sideways | Turn the figure |
| Tap a garment | Open it. Swipe for the next one |
| Drag the price handle | The piece turns once all the way round, then the retailer opens |
| Hanger | Save. The piece drops onto your rack |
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
- `src/stage/cloth.ts` how fabric hangs, twists and falls empty; studio lighting
- `src/ui` the interface
- `pipeline/pieces.json` every garment: source model, size on the body, fixes
- `pipeline/tailor.py` fits source models to one body (`pip install bpy`), `pipeline/press.mjs` trims them for phones and writes `src/models.json`

The app keeps only the current person and their neighbours in memory; a look is about 2 to 4 MB.

Follows and saves live in the browser's local storage. There is no backend yet.

Garments: CC BY and CC0 models by many artists, listed in [CREDITS.md](CREDITS.md) and in the app under Names. Keep the credits if you ship them. They are stand-ins: real products need their own scans.

Type: [Basteleur](https://velvetyne.fr/fonts/basteleur/) by Keussel, SIL OFL 1.1 (`src/fonts/OFL.txt`).
