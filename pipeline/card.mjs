// npm run build && npm run preview, then node pipeline/card.mjs : public/card.jpg and public/icon.png, the picture shown when a link is sent to someone. It is the first screen.
import { createRequire } from 'node:module'
import sharp from 'sharp'
const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const shot = async (width, height, deviceScaleFactor, clip) => {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce' }); await p.goto(process.env.URL ?? 'http://localhost:4173/'); await p.waitForSelector('.start .ice'); await p.addStyleTag({ content: '.start button { visibility: hidden }' }); await p.waitForTimeout(3500)
  const s = sharp(await p.screenshot({ clip })); await p.close(); return s
}
await (await shot(1200, 780, 1, { x: 0, y: 14, width: 1200, height: 630 })).jpeg({ quality: 86 }).toFile('public/card.jpg')
await (await shot(390, 844, 3, { x: 27, y: 306, width: 189, height: 189 })).resize(512).png({ palette: true, quality: 90 }).toFile('public/icon.png') // the icon: the w, on her coat
await b.close()
