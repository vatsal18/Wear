# Wear

Follow people for their wardrobes. Take an outfit apart, open a piece, buy it.

![Your closet, every garment by colour, one piece, a look of your own, a wardrobe](docs/screens.png)

Everything important sits in glass: the name on the first screen, people in bubbles, the closet in cubes, and a lens that lies on one garment and says what it costs. People and clothes are photographs.

The first visit shows the name, which turns to glass and can be pulled about, then asks whose clothes (women, men, both), your name and sizes, and who you already love. Pick people and home opens on them. With nobody in mind, a game asks one thing five times: this, or that? Whoever is picked most is followed, and the picks are saved.

Home is the people you follow, in the order you chose them, then everyone new, closest first. The first answer sets sizes, the game and that order; it never hides anyone. Your size is on every price and goes along in the shop search; change it from You. `#wear` starts over, `#find` is the game alone.

| Do | Get |
| --- | --- |
| Swipe up or down | Next person |
| Drag the lens | It names whatever it lies on. Tap a garment and it glides there |
| Swipe sideways | The lens goes to the next garment |
| Tap the lens | Open the piece. Swipe for the next one |
| Drag the price handle | The piece leans towards the shop, then the retailer opens |
| Hanger, or hold a garment | Save |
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
- `src/stage/figure.ts` one person: where the photograph stands, and what is worn where
- `src/stage/ice.ts` glass with a body: letters, bubbles and cubes, in one small renderer the pages share
- `src/stage/item.ts` one garment: its photograph, sway and creases, and how an outfit is laid out
- `src/ui` the interface
- `pipeline/photos.json` every garment and the photograph it comes from
- `pipeline/people.py` turns photographs of people into cut-outs and faces
- `pipeline/photos.py` turns photographs into garments: balance, cut out, sharpen, and `src/photos.json`

Every garment is kept as a small print that is always in memory, and a sharp one only while it is on screen.

Follows, saves, the name and the sizes live in the browser's local storage. There is no backend yet.

Photographs of clothes are CC BY 4.0, of people from Pexels, listed in [CREDITS.md](CREDITS.md). Keep the credits if you ship them. They are stand-ins: real products and real people need their own photographs, and their permission. Some still show brand marks, which have to go before a launch.

Type: Chubbo and Switzer by Indian Type Foundry, from [Fontshare](https://www.fontshare.com), under its free font licence.

## Pages

- **People** (`#riva`): one photograph each, with every piece in it for sale. The wardrobe behind it can be worn whole, then mixed with your own things.
- **Names** (`#names`) and **Clothes** (`#clothes`): everyone, and every garment by colour. Search takes words like "black boots"; the threads at the side run through the colours.
- **Saved** (`#saved`): what you want. After the shop it asks once whether you got it, and moves the piece to yours.
- **You** (`#you`): your closet. What you saved or own stands in glass cubes, yours with a tick. Next to it a look for today, the looks you kept, and who you follow. All of it stays on the device.
- **Look** (`#look=a,b&by=Zara`): keep it, shuffle it, or send it as a picture with a link.

`pipeline/colours.py` reads each garment's colour. `test/pages.mjs you|wall|looks|shop` covers these pages.
