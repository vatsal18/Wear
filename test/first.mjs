// The first page, the carousel, and the gestures that need no button. Same setup as smoke.mjs; the two can run side by side
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const base = process.env.URL ?? 'http://localhost:4173/', errors = []
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const fresh = async (saved, width = 300) => {
  const ctx = await b.newContext({ viewport: { width, height: 640 } }), p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  if (saved) await p.addInitScript(d => { if (location.protocol !== 'about:') localStorage['wear.v2'] ??= JSON.stringify(d) }, { following: [], saved, met: true })
  return {
    p, open: async (h = '') => { await p.goto(base + h); await p.waitForFunction(() => document.querySelector('footer, .hello') && document.querySelector('h1'), null, { timeout: 60000 }) },
    title: t => p.waitForFunction(t => document.querySelector('h1')?.textContent === t, t, { timeout: 8000 }),
    tap: l => p.getByRole('button', { name: l, exact: true }).click(),
    kept: () => p.evaluate(() => JSON.parse(localStorage['wear.v2'] ?? '{}').saved ?? []),
    hash: () => p.evaluate(() => location.hash), wait: t => p.waitForTimeout(t),
    flick: async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); await p.waitForTimeout(60) } await p.mouse.up() },
  }
}
const step = async (name, f) => { await f(); console.log('ok', name) }

const opened = p => p.evaluate(() => [...document.querySelectorAll('.bolts button')].findIndex(b => b.dataset.open === 'true'))
const first = async () => {
  const t = await fresh(), { p } = t
  await t.open(); await t.title('Wear who?'); await t.wait(2500)
  await step('someone new is met by cloth from edge to edge, and nothing written touches a side', async () => {
    for (const w of [300, 340, 390]) {
      await p.setViewportSize({ width: w, height: 640 }); await t.wait(900)
      const b = await p.evaluate(() => { const r = [...document.querySelectorAll('.bolts button')].map(e => e.getBoundingClientRect()), a = document.createRange(); a.selectNodeContents(document.querySelector('.hello > b')); const h = a.getBoundingClientRect(), n = [...document.querySelectorAll('.bolts span')].map(e => e.getBoundingClientRect()); return { full: r.every(x => x.left <= 0 && x.right >= innerWidth), low: Math.min(...r.map(x => x.height)), end: Math.abs(r.at(-1).bottom - innerHeight), l: h.left, r: innerWidth - h.right, nr: Math.min(...n.map(x => innerWidth - x.right)), nl: Math.min(...n.map(x => x.left)) } })
      assert.ok(b.full && b.low >= 44 && b.end < 1 && b.l >= 23.5 && b.r >= 23.5 && b.nr >= 23.5 && b.nl >= 23.5, w + JSON.stringify(b))
    }
    await p.setViewportSize({ width: 300, height: 640 }); await t.wait(800)
  })
  await step('a thumb drawn over the cloth spreads it and chooses nothing', async () => {
    await t.flick(150, 600, 150, 200); await t.wait(700); await t.title('Wear who?'); assert.ok(await opened(p) >= 0 && await opened(p) < 3)
    const n = await opened(p); await t.wait(2500); assert.equal(await opened(p), n)
  })
  await step('a tap steps back to the garment, and the outfit is that person', async () => {
    const b = await p.getByRole('button', { name: 'Dax', exact: true }).boundingBox(); await p.mouse.click(150, b.y + b.height / 2)
    await t.title('Dax'); await t.wait(3000); assert.equal(await p.locator('.hello').count(), 0); assert.equal(await t.hash(), '#dax')
    await p.mouse.click(120, 260); await t.title('Flight jacket'); await t.tap('Close')
  })
  await step('once only', async () => { await t.open('?again'); await t.title('Riva'); assert.equal(await p.locator('.hello').count(), 0) })
  await p.context().close()
}
const leave = async () => {
  const t = await fresh()
  await step('back leaves the first page', async () => {
    await t.open(); await t.title('Wear who?'); await t.wait(500)
    await t.p.goBack(); await t.title('Riva'); await t.wait(700); assert.equal(await t.hash(), '')
  })
  await step('a link someone sent opens what they sent', async () => {
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto('about:blank'); await t.open('#dax'); await t.title('Dax'); assert.equal(await t.p.locator('.hello').count(), 0)
  })
  await step('the wardrobe turns: a flick brings the next piece forward, a tap on a side piece too', async () => {
    const front = () => t.p.evaluate(() => [...document.querySelectorAll('[data-pin]')].filter(e => e.style.visibility === 'visible').map(e => e.getAttribute('aria-label')).join())
    await t.p.goto('about:blank'); await t.open('#riva/wardrobe'); await t.wait(6000); assert.equal(await front(), 'Save Suede biker')
    await t.flick(200, 400, 90, 400); await t.wait(4000); const a = await front(); assert.ok(a && a !== 'Save Suede biker', a)
    await t.p.mouse.click(265, 300); await t.wait(4000); const c = await front(); assert.ok(c && c !== a, c); await t.title('Riva')
    await t.p.keyboard.press('ArrowLeft'); await t.wait(3500); assert.equal(await front(), a)
    await t.p.mouse.click(150, 420); await t.title(a.slice(5))
  })
  await t.p.context().close()
}
const later = async () => {
  const t = await fresh(['riva/suede-biker', 'oona/lilac-hoodie', 'dax/dark-jeans'])
  await step('a garment held is saved, held again it comes off', async () => {
    await t.open(); await t.title('Riva'); await t.wait(4500)
    const press = async () => { await t.p.mouse.move(150, 380); await t.p.mouse.down(); await t.wait(900); await t.p.mouse.up(); await t.wait(500) }
    await press(); await t.title('Riva'); assert.equal((await t.kept()).length, 4); assert.ok((await t.kept()).includes('riva/tartan-trousers'))
    await press(); assert.equal((await t.kept()).length, 3)
  })
  await step('in a look a flick changes one garment, and only that one', async () => {
    await t.p.goto('about:blank'); await t.open('#look=riva/suede-biker,dax/dark-jeans'); await t.title('Look'); await t.wait(4500)
    await t.flick(130, 260, 260, 260); await t.p.waitForFunction(() => location.hash === '#look=oona/lilac-hoodie,dax/dark-jeans', null, { timeout: 5000 })
    await t.wait(2500); await t.flick(170, 260, 40, 260); await t.p.waitForFunction(() => location.hash === '#look=riva/suede-biker,dax/dark-jeans', null, { timeout: 5000 })
    await t.wait(2500); await t.flick(130, 440, 260, 440); await t.wait(500); assert.equal(await t.hash(), '#look=riva/suede-biker,dax/dark-jeans')
  })
  await t.p.context().close()
}
// each half in its own process: node test/storm.mjs first, leave or later
for (const [k, f] of Object.entries({ first, leave, later })) if (!process.argv[2] || process.argv[2] === k) await f()
 assert.deepEqual(errors, [])
await b.close()
