// npm run build && node pipeline/card.mjs : public/card.jpg, the picture shown when a link is sent to someone.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const { chromium } = createRequire(import.meta.url)('playwright')
const data = (f, t) => `data:${t};base64,${readFileSync(f).toString('base64')}`, still = n => data(`public/stills/${n}.webp`, 'image/webp')
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } })
// each garment where it sits on the body: metres from the floor, M pixels to the metre
const meta = JSON.parse(readFileSync('src/models.json')), M = 372, F = 640
const img = (n, x) => { const { min, max } = meta[n]; return `<img src="${still(n)}" style="left:${x}px;top:${F + 70 - max[1] * M}px;height:${(max[1] - min[1]) * M}px">` }
const look = (x, ...l) => l.map(n => img(n, x)).join('')
await p.setContent(`<style>body{margin:0;background:#fff;height:630px;position:relative;overflow:hidden}img{position:absolute;translate:-50% 0}</style>
${look(230, 'track-pants', 'drape-hoodie')}${look(600, 'kilt', 'biker', 'slim-shades')}${look(970, 'leopard-coat', 'cat-eyes')}`)
await p.waitForTimeout(300)
await sharp(await p.screenshot()).jpeg({ quality: 86 }).toFile('public/card.jpg'); await b.close()
