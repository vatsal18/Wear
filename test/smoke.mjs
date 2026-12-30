// Drives the built app with a real pointer. npm run build && npm run preview, then npm test
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ viewport: { width: 300, height: 640 } })
await ctx.route('https://www.google.com/**', r => r.fulfill({ body: 'shop' }))
const p = await ctx.newPage(), errors = []
p.on('pageerror', e => errors.push(e.message))
p.on('console', m => m.type() === 'error' && errors.push(m.text()))
const open = async () => { await p.goto(process.env.URL ?? 'http://localhost:4173/'); await p.waitForFunction(() => document.querySelector('footer, .hello') && document.querySelector('h1'), null, { timeout: 60000 }) }
const title = t => p.waitForFunction(t => document.querySelector('h1')?.textContent === t, t, { timeout: 8000 })
const tap = l => p.getByRole('button', { name: l, exact: true }).click()
const swipe = async (x0, y0, x1, y1) => {
  await p.mouse.move(x0, y0); await p.mouse.down()
  for (let i = 1; i <= 6; i++) await p.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6)
  await p.mouse.up()
}
const step = async (name, f) => { await f(); console.log('ok', name) }

await open(); await p.waitForTimeout(400); await p.goBack(); await title('Riva')
await p.waitForTimeout(3000)
await step('tap a garment opens it', async () => { await tap('Open Red wrap coat'); await title('Red wrap coat') })
await step('swipe moves to the next piece', async () => { await swipe(150, 400, 150, 150); await title('Roll neck') })
await step('save persists', async () => {
  await tap('Save')
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage['wear.v2']).saved), ['riva/turtleneck'])
})
await step('a tap on the buy handle does not leave', async () => {
  const pop = p.waitForEvent('popup', { timeout: 1200 }).then(() => true, () => false)
  await p.locator('.puck').click(); assert.equal(await pop, false)
})
await step('a full drag opens the retailer', async () => {
  await p.waitForTimeout(700)
  const t = await p.locator('.buy').boundingBox(), y = t.y + t.height / 2
  const pop = p.waitForEvent('popup', { timeout: 20000 })
  await swipe(t.x + 30, y, t.x + t.width - 8, y)
  assert.match((await pop).url(), /Roll%20neck/)
})
await step('close', async () => { await tap('Close'); await title('Riva') })
await step('swipe up turns to the next person', async () => { await swipe(20, 560, 20, 250); await title('Kabir') })
await step('follow', async () => { await tap('Follow Kabir'); assert.equal(await p.getByRole('button', { name: 'Follow Kabir' }).getAttribute('aria-pressed'), 'true'); await tap('Follow Kabir') })
await step('wardrobe opens, the piece at the front opens', async () => {
  await tap("Kabir's wardrobe"); await p.waitForTimeout(4500)
  assert.match(await p.locator('.total').textContent(), /^₹[1-9]/); assert.equal(await p.locator('.head b').textContent(), 'Kabir')
  // the rack mark under a piece saves it, shows it, and a second tap takes it off
  const mark = p.locator('[data-pin]').first(), b = await mark.boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2]
  await p.mouse.click(...at); assert.equal(await mark.getAttribute('aria-pressed'), 'true')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['wear.v2']).saved.length), 2)
  await p.mouse.click(...at); assert.equal(await mark.getAttribute('aria-pressed'), 'false')
  await p.mouse.click(150, 400); await title('Leather jacket')
  await tap('Close'); await tap('Close wardrobe')
})
await step('everything keeps clear of the edges', async () => {
  for (const w of [300, 340, 390]) {
    await p.setViewportSize({ width: w, height: 640 })
    const bad = await p.evaluate(() => [...document.querySelectorAll('footer .row > *')].map(e => e.getBoundingClientRect()).filter(r => r.left < 23.5 || r.right > innerWidth - 23.5 || r.width < 40).length)
    assert.equal(bad, 0, 'width ' + w)
  }
  await p.setViewportSize({ width: 300, height: 640 })
})
await step('names: search and enter', async () => {
  await tap('Names'); await p.fill('#find', 'racer'); await p.press('#find', 'Enter'); await title('Dax')
})
await step('saved shows the total', async () => {
  await tap('Saved, 1'); await p.waitForFunction(() => document.querySelector('.total')?.textContent === '₹18,400', null, { timeout: 8000 })
  assert.equal(await p.locator('.head b').textContent(), 'Saved'); assert.equal(await p.locator('.marks small').textContent(), 'Riva')
})
await step('state survives a reload', async () => { await open(); assert.equal(await p.getByRole('button', { name: 'Saved, 1' }).count(), 1) })
await step('stays white whatever the device prefers', async () => {
  const { default: sharp } = await import('sharp')
  for (const [mode, want] of [['dark', 255], ['light', 255]]) {
    await p.emulateMedia({ colorScheme: mode }); await p.waitForTimeout(900)
    const px = await sharp(await p.screenshot({ clip: { x: 2, y: 300, width: 8, height: 8 } })).removeAlpha().raw().toBuffer()
    assert.ok([...px].every(v => Math.abs(v - want) <= 1), `${mode}: ${[...px.slice(0, 3)]}`)
  }
})
assert.deepEqual(errors, [])

/** How much of the middle of the page is not white. */
const inked = async () => {
  const { default: sharp } = await import('sharp')
  const px = await sharp(await p.screenshot({ clip: { x: 40, y: 200, width: 220, height: 300 } })).greyscale().raw().toBuffer()
  return [...px].filter(v => v < 200).length / px.length
}
await step('racing through people leaves no one undressed', async () => {
  await open(); await p.waitForTimeout(1500)
  for (const k of ['Down', 'Down', 'Up', 'Down', 'Down', 'Down', 'Up', 'Up', 'Down', 'Down', 'Up', 'Up', 'Up', 'Up']) { await p.keyboard.press('Arrow' + k); await p.waitForTimeout(140) }
  await p.waitForTimeout(6000)
  const n = await inked(); assert.ok(n > .1, 'inked ' + n)
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(5000)
  const m = await inked(); assert.ok(m > .1, 'inked ' + m)
  assert.deepEqual(errors, [])
})
await step('two taps save, a thumb pulls the piece and lets it settle back', async () => {
  await open(); await p.waitForTimeout(3000)
  await tap(`Open ${await p.locator('.tag b').textContent()}`); await p.goto('about:blank'); await p.goto((process.env.URL ?? 'http://localhost:4173/') + '#riva/suede-biker'); await title('Suede biker'); await p.waitForTimeout(3500)
  const has = () => p.evaluate(() => JSON.parse(localStorage['wear.v2']).saved.includes('riva/suede-biker'))
  const save = p.getByRole('button', { name: 'Save', exact: true }); if (await save.getAttribute('aria-pressed') === 'true') await save.click()
  assert.equal(await has(), false)
  await p.mouse.dblclick(150, 330); assert.equal(await has(), true)
  await p.mouse.dblclick(150, 330); assert.equal(await has(), true)
  await swipe(150, 330, 150, 318); await p.waitForTimeout(800); await title('Suede biker')
  await swipe(150, 200, 150, 420); await p.waitForTimeout(500); assert.notEqual(await p.locator('h1').textContent(), 'Suede biker')
  await tap('Close'); await title('Riva')
})
await step('a shared look opens, shuffles, and back goes one step at a time', async () => {
  const at = () => p.evaluate(() => location.hash), base = (process.env.URL ?? 'http://localhost:4173/')
  await p.evaluate(() => { localStorage['wear.v2'] = JSON.stringify({ following: [], saved: ['riva/suede-biker', 'oona/lilac-hoodie', 'dax/flight-jacket', 'dax/dark-jeans'] }) })
  await p.goto('about:blank'); await p.goto(base + '#look=riva/suede-biker,dax/dark-jeans,nobody/nothing'); await p.waitForSelector('footer', { timeout: 60000 }); await title('Look')
  assert.equal(await at(), '#look=riva/suede-biker,dax/dark-jeans')
  await p.waitForFunction(() => document.querySelector('.total').textContent === '₹82,700', null, { timeout: 8000 })
  await tap('Shuffle'); assert.notEqual(await at(), '#look=riva/suede-biker,dax/dark-jeans')
  await p.waitForTimeout(3500); await p.mouse.click(150, 270); await p.waitForFunction(() => document.querySelector('h1').textContent !== 'Look')
  await p.goBack(); await title('Look'); await p.goBack(); await title('Saved'); await p.goBack(); await title('Riva')
  assert.equal(await at(), '')
  await tap("Riva's wardrobe"); await p.waitForTimeout(300); assert.equal(await at(), '#riva/wardrobe')
  await tap('Close wardrobe'); await p.waitForTimeout(900); assert.equal(await at(), '')
  assert.deepEqual(errors, [])
})
await step('clothes come back after the device takes the graphics memory', async () => {
  await p.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await p.waitForTimeout(1500); await p.waitForSelector('footer', { timeout: 30000 }); await tap('People'); await p.waitForTimeout(4000)
  const n = await inked(); assert.ok(n > .1, 'inked ' + n)
})
await step('no page is empty even when no garment ever arrives', async () => {
  await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k) })
  await ctx.route('**/{photos,people}/*', () => {})
  await open(); await p.waitForTimeout(2500); assert.ok(await inked() > .1)
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(3000); assert.ok(await inked() > .1)
  await tap("Kabir's wardrobe"); await p.waitForTimeout(3000); assert.ok(await inked() > .05)
  await ctx.unroute('**/{photos,people}/*')
})
await step('clothes arrive over a connection that keeps dropping', async () => {
  const seen = new Set()
  await ctx.route('**/{photos,people}/*', r => seen.has(r.request().url()) ? r.continue() : (seen.add(r.request().url()), r.abort()))
  await open(); await p.waitForTimeout(5000)
  const n = await inked(); assert.ok(n > .1 && seen.size > 3, `inked ${n}, files ${seen.size}`)
})
await b.close()
