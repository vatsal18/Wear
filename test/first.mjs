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

const inked = p => p.evaluate(() => [...document.querySelectorAll('.word, .so b, .reel > span > span:last-child')].map(e => { const a = document.createRange(); a.selectNodeContents(e); const r = a.getBoundingClientRect(); return Math.min(r.left, innerWidth - r.right) }))
const picked = (p, n) => p.waitForFunction(n => document.querySelectorAll('.rail i[data-on=true]').length === n, n, { timeout: 8000 })
const first = async () => {
  const t = await fresh(), { p } = t
  await t.open(); await t.title('This or that?'); await t.wait(1500)
  await step('someone new is asked this or that, and nothing touches a side', async () => {
    for (const w of [300, 340, 390]) {
      await p.setViewportSize({ width: w, height: 640 }); await t.wait(500)
      const b = await p.evaluate(() => { const r = [...document.querySelectorAll('.duel .pic')].map(e => e.getBoundingClientRect()), k = [...document.querySelectorAll('.rail i, .rail button')].map(e => e.getBoundingClientRect()); return { n: r.length, side: Math.min(...r.map(x => Math.min(x.left, innerWidth - x.right))), rail: Math.max(...k.map(x => x.right)) <= innerWidth && k.every((x, i) => !i || x.left >= k[i - 1].right - 1) } })
      assert.ok(b.n === 2 && b.side >= 12 && b.rail && (await inked(p)).every(x => x >= 23.5), w + JSON.stringify(b))
    }
    await p.setViewportSize({ width: 300, height: 640 }); await t.wait(500)
  })
  await step('a small pull lets go, a tap or a real pull picks', async () => {
    await t.flick(150, 150, 170, 165); await t.wait(900); await picked(p, 0)
    await p.mouse.click(150, 150); await p.waitForFunction(() => document.querySelector('.word').textContent === "Oona's", null, { timeout: 3000 }); await picked(p, 1); await t.wait(700)
    await t.flick(150, 440, 190, 340); await picked(p, 2); await t.wait(700)
    await t.tap('Leopard skirt'); await picked(p, 3); await t.wait(700)
  })
  await step('the winners meet, and the one left is named, followed and dressed', async () => {
    await t.tap('Aviators'); await picked(p, 4); await t.wait(700); await t.tap('Flame coat')
    await p.waitForSelector('.reveal'); assert.ok((await inked(p)).every(x => x >= 23.5), JSON.stringify(await inked(p)))
    await t.title('Tarini'); await p.waitForFunction(() => !document.querySelector('.hello')); await t.wait(1500); assert.equal(await t.hash(), '#tarini')
    assert.deepEqual(await t.kept(), ['oona/tiger-top', 'dax/hiker-boots', 'tarini/leopard-skirt', 'dax/aviators', 'tarini/red-coat'])
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage['wear.v2']).following), ['tarini'])
    await p.mouse.click(80, 240); await t.title('Flame coat'); await t.tap('Close')
  })
  await step('once only', async () => { await t.open('?again'); await t.title('Riva'); assert.equal(await p.locator('.hello').count(), 0) })
  await p.context().close()
}
const leave = async () => {
  const t = await fresh()
  await step('back leaves the first page', async () => {
    await t.open(); await t.title('This or that?'); await t.wait(500)
    await t.p.goBack(); await t.title('Riva'); await t.wait(700); assert.equal(await t.hash(), '')
    await t.open('#wear'); await t.title('This or that?'); await t.tap('Skip'); await t.title('Riva')
  })
  await step('without motion it is the same five picks', async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }), q = await c.newPage(); await q.goto(base); await q.waitForSelector('.duel')
    for (let i = 0; i < 5; i++) { await q.locator('.duel button').first().click(); await q.waitForFunction(n => document.querySelector('.reveal') || document.querySelectorAll('.rail i[data-on=true]').length === n, i + 1) }
    await q.waitForFunction(() => document.querySelector('h1').textContent === 'Oona' && !document.querySelector('.hello')); await c.close()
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
