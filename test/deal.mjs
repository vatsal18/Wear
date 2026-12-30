// The first deal, and the gestures that need no button. Same setup as smoke.mjs; the two can run side by side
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

const first = async () => {
  const t = await fresh(), { p } = t
  await t.open(); await t.title('Leather biker'); await t.wait(4000)
  await step('someone new is dealt pieces; a short pull lets go, up and down does nothing', async () => {
    for (const w of [300, 340, 390]) {
      await p.setViewportSize({ width: w, height: 640 })
      const bad = await p.evaluate(() => [...document.querySelectorAll('.ask > *, .row > *')].map(e => e.getBoundingClientRect()).filter(r => r.left < 23.5 || r.right > innerWidth - 23.5).length)
      assert.equal(bad, 0, 'width ' + w)
    }
    await p.setViewportSize({ width: 300, height: 640 })
    await p.mouse.move(140, 330); await p.mouse.down(); for (const x of [150, 160, 165, 166, 166, 166]) { await p.mouse.move(x, 330); await t.wait(90) } await p.mouse.up()
    await t.flick(150, 400, 150, 150); await t.wait(400); await t.title('Leather biker'); assert.deepEqual(await t.kept(), [])
  })
  await step('a flick right keeps, left passes, buttons and keys do the same', async () => {
    await t.flick(120, 330, 260, 330); await t.title('Black jeans'); assert.deepEqual(await t.kept(), ['riva/biker'])
    await t.flick(180, 330, 40, 330); await t.title('Round shades'); assert.equal((await t.kept()).length, 1)
    await t.tap('Pass'); await t.title('Lug boots'); await t.tap('Keep'); await t.title('Leopard coat')
    await p.keyboard.press('ArrowLeft'); await t.title('Cargo trousers'); await p.keyboard.press('ArrowRight'); await t.title('Gathered bag')
    assert.equal(await p.locator('[data-peg] img').count(), 3)
    assert.ok(await p.locator('[data-peg] img').evaluateAll(l => l.every(i => i.naturalWidth > 0)))
  })
  await step('the last card turns what was kept into a look', async () => {
    await t.tap('Keep'); await t.title('Look')
    assert.equal(await t.hash(), '#look=riva/biker,juno/cargo,oona/lug-boots,riva/burgundy-bag')
    await p.goBack(); await t.title('Saved'); await p.goBack(); await t.title('Riva')
  })
  await step('dealt once only', async () => { await t.open(); await t.title('Riva'); assert.equal(await p.locator('.deal').count(), 0) })
  await p.context().close()
}
const leave = async () => {
  const t = await fresh()
  await step('skip and back both leave the deal', async () => {
    await t.open(); await t.tap('Skip'); await t.title('Riva'); await t.wait(900); assert.equal(await t.hash(), '')
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto('about:blank'); await t.open(); await t.title('Leather biker'); await t.wait(500)
    await t.p.goBack(); await t.title('Riva'); await t.wait(700); assert.equal(await t.hash(), '')
  })
  await step('a link someone sent opens what they sent', async () => {
    await t.p.evaluate(() => localStorage.clear()); await t.p.goto('about:blank'); await t.open('#dax'); await t.title('Dax'); assert.equal(await t.p.locator('.deal').count(), 0)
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
  await step('more are dealt from Saved, never what is saved already', async () => {
    await t.tap('Close look'); await t.title('Saved'); await t.tap('Deal more'); const names = []
    for (let i = 0; i < 7; i++) { names.push(await t.p.locator('h1').textContent()); if (i < 6) { await t.tap('Pass'); await t.p.waitForFunction(n => document.querySelector('h1').textContent !== n, names.at(-1)) } }
    assert.equal(new Set(names).size, 7); for (const n of ['Leather biker', 'Draped hoodie', 'Black jeans']) assert.ok(!names.includes(n))
    await t.tap('Done'); await t.title('Saved'); assert.equal((await t.kept()).length, 3)
  })
  await t.p.context().close()
}
// each half in its own process: node test/deal.mjs first, leave or later
for (const [k, f] of Object.entries({ first, leave, later })) if (!process.argv[2] || process.argv[2] === k) await f()
 assert.deepEqual(errors, [])
await b.close()
