# Wear

Follow people for their wardrobes. Take an outfit apart, open a piece, buy it.

![Your closet, every garment by colour, one piece, a look of your own, a wardrobe](docs/screens.png)

There are no photos of anyone: each person is their clothes, laid out the way a stylist would. The clothes are photographs of real garments. They sway, crease under a finger and come apart in the air between people.

The first visit shows the name, cut from real cloth, then asks whose clothes (women, men, both), your name and sizes, and who you already love. Pick people and home opens on them. With nobody in mind, a game asks one thing five times: this, or that? Whoever is picked most is followed, and the picks are saved.

Home is the people you follow, in the order you chose them, then everyone new, closest first. The first answer sets sizes, the game and that order; it never hides anyone. Your size is on every price and goes along in the shop search; change it from Saved. `#wear` starts over, `#find` is the game alone.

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

## Pages

- **People** (`#riva`): one outfit each. The wardrobe behind it can be worn whole, then mixed with your own things.
- **Names** (`#names`) and **Clothes** (`#clothes`): everyone, and every garment by colour. Search takes words like "black boots"; the threads at the side run through the colours.
- **Saved** (`#saved`): what you want. After the shop it asks once whether you got it, and moves the piece to yours.
- **You** (`#you`): your closet. What you saved or own hangs on a rail that swings as you flick through it, shoes and bags stand below. Next to it a look for today, the looks you kept, and who you follow. All of it stays on the device.
- **Look** (`#look=a,b&by=Zara`): keep it, shuffle it, or send it as a picture with a link.

`pipeline/colours.py` and `pipeline/necks.py` read each garment's colour, and where a hanger holds it. `test/pages.mjs you|wall|looks|shop` covers these pages.
