// The storm, the carousel, and the gestures that need no button. Same setup as smoke.mjs; the two can run side by side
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
    p, open: async (h = '') => { await p.goto(base + h); await p.waitForSelector('footer', { timeout: 60000 }) },
    title: t => p.waitForFunction(t => document.querySelector('h1')?.textContent === t, t, { timeout: 8000 }),
    tap: l => p.getByRole('button', { name: l, exact: true }).click(),
    kept: () => p.evaluate(() => JSON.parse(localStorage['wear.v2'] ?? '{}').saved ?? []),
    hash: () => p.evaluate(() => location.hash), wait: t => p.waitForTimeout(t),
    flick: async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); await p.waitForTimeout(60) } await p.mouse.up() },
  }
}
const step = async (name, f) => { await f(); console.log('ok', name) }

const air = p => p.evaluate(() => JSON.parse(localStorage['wear.v2'] ?? '{}').fit ?? [])
const first = async () => {
  const t = await fresh(), { p } = t
  await t.open(); await t.title('Wear what?'); await t.wait(5000)
  await step('someone new stands in the storm; everything keeps clear of the edges', async () => {
    for (const w of [300, 340, 390]) {
      await p.setViewportSize({ width: w, height: 640 })
      const bad = await p.evaluate(() => [...document.querySelectorAll('.row > *')].map(e => e.getBoundingClientRect()).filter(r => r.left < 23.5 || r.right > innerWidth - 23.5 || r.height < 44).length)
      assert.equal(bad, 0, 'width ' + w)
    }
    await p.setViewportSize({ width: 300, height: 640 }); await t.wait(800)
  })
  await step('pulling the storm puts nothing on, a tap on a garment does', async () => {
    await t.flick(60, 300, 240, 340); await t.wait(600); assert.deepEqual(await air(p), [])
    // taps where garments pass, until one is caught
    for (const [x, y] of [[80, 130], [220, 140], [90, 500], [210, 480], [150, 110], [150, 520]]) { if ((await air(p)).length) break; await p.mouse.click(x, y); await t.wait(500) }
    assert.equal((await air(p)).length, 1); assert.equal(await p.getByRole('button', { name: /^Wear this/ }).count(), 1)
  })
  await step('a spin dresses from head to toe', async () => {
    await t.tap('Spin'); await t.wait(1200); const f = await air(p); assert.ok(f.length >= 3, f.join())
  })
  await step('walking out keeps the look, saved', async () => {
    const f = await air(p); await p.locator('.walk').click(); await t.title('Look')
    assert.equal(await t.hash(), '#look=' + f.join()); assert.deepEqual([...await t.kept()].sort(), [...f].sort())
    await p.goBack(); await t.title('Saved'); await p.goBack(); await t.wait(900); assert.equal((await t.hash()).includes('/'), false)
  })
  await step('once only', async () => { await t.open(); assert.equal(await p.locator('.walk').count(), 0) })
  await p.context().close()
}
const leave = async () => {
  const t = await fresh()
  await step('skip and back both leave the storm', async () => {
    await t.open(); await t.tap('Skip'); await t.title('Riva'); await t.wait(900); assert.equal(await t.hash(), '')
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto('about:blank'); await t.open(); await t.title('Wear what?'); await t.wait(500)
    await t.p.goBack(); await t.title('Riva'); await t.wait(700); assert.equal(await t.hash(), '')
  })
  await step('a link someone sent opens what they sent', async () => {
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto('about:blank'); await t.open('#dax'); await t.title('Dax'); assert.equal(await t.p.locator('.walk').count(), 0)
  })
  await step('the wardrobe turns: a flick brings the next piece forward, a tap on a side piece too', async () => {
    const front = () => t.p.evaluate(() => [...document.querySelectorAll('[data-pin]')].filter(e => e.style.visibility === 'visible').map(e => e.getAttribute('aria-label')).join())
    await t.p.goto('about:blank'); await t.open('#riva/wardrobe'); await t.wait(6000); assert.equal(await front(), 'Save Leather biker')
    await t.flick(200, 400, 90, 400); await t.wait(4000); const a = await front(); assert.ok(a && a !== 'Save Leather biker', a)
    await t.p.mouse.click(265, 300); await t.wait(4000); const c = await front(); assert.ok(c && c !== a, c); await t.title('Riva')
    await t.p.keyboard.press('ArrowLeft'); await t.wait(3500); assert.equal(await front(), a)
    await t.p.mouse.click(150, 420); await t.title(a.slice(5))
  })
  await t.p.context().close()
}
const later = async () => {
  const t = await fresh(['riva/biker', 'oona/drape-hoodie', 'dax/black-jeans'])
  await step('a garment held is saved, held again it comes off', async () => {
    await t.open(); await t.title('Riva'); await t.wait(4500)
    const press = async () => { await t.p.mouse.move(150, 380); await t.p.mouse.down(); await t.wait(900); await t.p.mouse.up(); await t.wait(500) }
    await press(); await t.title('Riva'); assert.equal((await t.kept()).length, 4); assert.ok((await t.kept()).includes('riva/kilt'))
    await press(); assert.equal((await t.kept()).length, 3)
  })
  await step('in a look a flick changes one garment, and only that one', async () => {
    await t.p.goto('about:blank'); await t.open('#look=riva/biker,dax/black-jeans'); await t.title('Look'); await t.wait(4500)
    await t.flick(130, 260, 260, 260); await t.p.waitForFunction(() => location.hash === '#look=oona/drape-hoodie,dax/black-jeans', null, { timeout: 5000 })
    await t.wait(2500); await t.flick(170, 260, 40, 260); await t.p.waitForFunction(() => location.hash === '#look=riva/biker,dax/black-jeans', null, { timeout: 5000 })
    await t.wait(2500); await t.flick(130, 440, 260, 440); await t.wait(500); assert.equal(await t.hash(), '#look=riva/biker,dax/black-jeans')
  })
  await step('dressing up again starts from the look, and back leaves everything as it was', async () => {
    await t.tap('Close look'); await t.title('Saved'); await t.tap('Dress up'); await t.title('Wear what?'); assert.ok((await air(t.p)).length >= 2)
    await t.wait(700); await t.p.goBack(); await t.title('Saved'); assert.equal((await t.kept()).length, 3)
  })
  await t.p.context().close()
}
// each half in its own process: node test/storm.mjs first, leave or later
for (const [k, f] of Object.entries({ first, leave, later })) if (!process.argv[2] || process.argv[2] === k) await f()
 assert.deepEqual(errors, [])
await b.close()
