// node pipeline/stills.mjs : public/models/*.glb -> public/stills/*.webp. Run after press.mjs.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import sharp from 'sharp'
const { chromium } = createRequire(import.meta.url)('playwright')
const v = await createServer({ server: { port: 4180 }, logLevel: 'error' }); await v.listen()
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
mkdirSync('public/stills', { recursive: true })
const open = async () => { const p = await b.newPage(); p.on('pageerror', e => console.log(e.message)); await p.goto('http://localhost:4180/pipeline/stills.html'); await p.waitForFunction(() => window.up); return p }
const first = await open(), ids = await first.evaluate(() => window.ids); let n = 0, size = 0
await Promise.all([first, await open(), await open()].map(async p => {
  for (let id; (id = ids[n++]);) {
    const png = Buffer.from((await p.evaluate(i => window.shoot(i), id)).split(',')[1], 'base64')
    size += (await sharp(png).resize({ width: 448, height: 448, fit: 'inside' }).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(`public/stills/${id}.webp`)).size
  }
}))
console.log(ids.length, 'stills', Math.round(size / 1024), 'KB'); await b.close(); await v.close()
