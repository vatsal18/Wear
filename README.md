# Wear

Follow people for their wardrobes. Take an outfit apart, open a piece, buy it.

![The name, yours, this or that, an outfit, a wardrobe](docs/screens.png)

There are no photos of anyone: each person is their clothes, laid out the way a stylist would. The clothes are photographs of real garments. They sway, crease under a finger and come apart in the air between people.

The first visit shows the name, cut from real cloth, then asks yours and what fits by letting you slide a garment along the sizes. Your size is on every price and goes along in the shop search; change it from Saved. Then it asks one thing five times: this, or that? Whoever's clothes win go on to meet each other. The one left is followed, their outfit opens, and the five picks are saved. `#wear` plays it again.

| Do | Get |
| --- | --- |
| Swipe up or down | Next person. The outfit comes apart as it leaves, the next one gathers |
| Drag sideways | Tug the outfit, and let it swing back |
| Tap a garment | Open it. Swipe for the next one |
| Drag the price handle | The piece leans towards the shop, then the retailer opens |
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
- `src/stage/item.ts` one garment: its photograph, sway and creases, and how an outfit is laid out
- `src/ui` the interface
- `pipeline/photos.json` every garment and the photograph it comes from
- `pipeline/photos.py` turns photographs into garments: balance, cut out, sharpen, and `src/photos.json`

Every garment is kept as a small print that is always in memory, and a sharp one only while it is on screen.

Follows, saves, the name and the sizes live in the browser's local storage. There is no backend yet.

Photographs: CC BY 4.0, listed in [CREDITS.md](CREDITS.md). Keep the credits if you ship them. They are stand-ins: real products need their own photographs.

Type: [Basteleur](https://velvetyne.fr/fonts/basteleur/) by Keussel, SIL OFL 1.1 (`src/fonts/OFL.txt`).
