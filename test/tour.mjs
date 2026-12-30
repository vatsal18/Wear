// node test/tour.mjs dir WxH step... ; steps: click:<aria-label> | key:<Key> | wait:<ms> | hold:<0..1 of the buy track> | drag:<x,y0,y1> | tap:<x,y> | shot:<name>
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [dir, size, ...steps] = process.argv.slice(2), [w, h] = size.split('x').map(Number)
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: process.env.DARK ? 'dark' : 'light' /* the app must look the same in both */ })
p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && console.log(m.type(), m.text().slice(0, 900)))
p.on('pageerror', e => console.log('PAGEERROR', e.message))
await p.goto(process.env.URL ?? 'http://localhost:4173/')
await p.waitForFunction(() => document.querySelector('footer, .hello') && document.querySelector('h1'), null, { timeout: 20000 })
for (const s of steps) {
  const i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1)
  if (k === 'click') await p.evaluate(l => { const e = document.querySelector(`[aria-label="${l}"]`) ?? [...document.querySelectorAll('button')].find(x => x.textContent.startsWith(l)); if (!e) throw Error('no ' + l); e.click() }, v)
  if (k === 'key') await p.keyboard.press(v)
  if (k === 'hold') { const t = await p.locator('.buy').boundingBox(), y = t.y + 32; await p.mouse.move(t.x + 32, y); await p.mouse.down(); await p.mouse.move(t.x + 32 + (t.width - 64) * +v, y, { steps: 4 }) }
  if (k === 'drag') { const [x, a, z] = v.split(',').map(Number); await p.mouse.move(x, a); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x, a + (z - a) * i / 8); await p.waitForTimeout(30) } await p.waitForTimeout(250); await p.mouse.up() }
  if (k === 'tap') await p.mouse.click(...v.split(',').map(Number))
  if (k === 'wait') await p.waitForTimeout(+v)
  if (k === 'shot') await p.screenshot({ path: `${dir}/${v}.png` })
}
await b.close()
