// node pipeline/card.mjs : public/card.jpg, the picture shown when a link is sent to someone.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const { chromium } = createRequire(import.meta.url)('playwright')
const data = (f, t) => `data:${t};base64,${readFileSync(f).toString('base64')}`, meta = JSON.parse(readFileSync('src/photos.json'))
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } })
// name, centre, width on the card, lean
const img = ([n, x, y, w, r = 0]) => `<img src="${data(`public/photos/${n}.webp`, 'image/webp')}" style="left:${x}px;top:${y}px;width:${w * (1 + 2 * meta[n].pad)}px;rotate:${r}deg">`
await p.setContent(`<style>@font-face{font-family:B;src:url(${data('src/fonts/basteleur-bold.woff2', 'font/woff2')})}
body{margin:0;background:#fff;height:630px;position:relative;overflow:hidden}img{position:absolute;translate:-50% -50%}b{position:absolute;inset:0;text-align:center;font:400 260px/330px B}</style>
<b>Wear</b>${[['tiger-top', 185, 200, 285, -5], ['tartan-trousers', 1040, 325, 240, 4], ['croc-boots', 245, 500, 225], ['suede-biker', 765, 455, 300, 3], ['knot-bag', 485, 475, 170, -4]].map(img).join('')}`)
await p.waitForTimeout(400)
await sharp(await p.screenshot()).jpeg({ quality: 86 }).toFile('public/card.jpg'); await b.close()
