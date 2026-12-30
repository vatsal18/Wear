// The profile, the wall of clothes, looks, and what happens after the shop. node test/pages.mjs you|wall|looks|shop
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const base = process.env.URL ?? 'http://localhost:4173/', errors = []
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const start = async (d = {}, size = { width: 340, height: 700 }) => {
  const ctx = await b.newContext({ viewport: size }), p = await ctx.newPage()
  await ctx.route('https://www.google.com/**', r => r.fulfill({ body: 'shop' }))
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await p.addInitScript(d => { if (location.protocol !== 'about:') localStorage['wear.v2'] ??= JSON.stringify(d) }, { met: true, name: 'Zara', sex: 'women', fits: { top: 'M', bottom: '28', shoe: '6' }, following: ['riva', 'oona'], saved: ['riva/suede-biker', 'dax/dark-jeans', 'riva/croc-boots'], ...d })
  return {
    p, open: async (h = '') => { await p.goto('about:blank'); await p.goto(base + h); await p.waitForSelector('footer', { timeout: 30000 }); await p.waitForFunction(() => !document.querySelector('.boot')) },
    title: t => p.waitForFunction(t => document.querySelector('h1')?.textContent === t, t, { timeout: 8000 }),
    tap: l => p.getByRole('button', { name: l, exact: true }).first().click(),
    on: l => p.getByRole('button', { name: l, exact: true }).first().getAttribute('aria-pressed'),
    kept: k => p.evaluate(k => JSON.parse(localStorage['wear.v2'])[k], k), hash: () => p.evaluate(() => location.hash), wait: t => p.waitForTimeout(t),
  }
}
const step = async (name, f) => { await f(); console.log('ok', name) }
const you = async () => {
  const t = await start({ own: ['dax/flight-jacket'] }), { p } = t
  await step('the profile is a closet: everything they picked hangs or stands in it', async () => {
    await t.open(); await t.title('Riva'); await t.tap('You'); await t.title('Profile'); assert.equal(await t.hash(), '#you'); assert.equal(await p.locator('.self').textContent(), 'Zara')
    assert.deepEqual(await p.evaluate(() => ['0', '1'].map(r => document.querySelectorAll(`[data-row="${r}"]`).length)), [3, 1])
  })
  await step('hangers sit in the clothes and on the rail, and nothing written touches a side, at any size', async () => {
    for (const [width, height] of [[300, 568], [340, 700], [390, 844], [768, 1024], [1280, 800]]) {
      await p.setViewportSize({ width, height }); await t.wait(1800)
      const r = await p.evaluate(() => {
        const box = e => e.getBoundingClientRect(), pole = box(document.querySelector('.pole')), dock = box(document.querySelector('footer .row')).top
        return { side: Math.min(...[...document.querySelectorAll('.self, .views button, footer button')].map(e => Math.min(box(e).left, innerWidth - box(e).right))),
          hooks: [...document.querySelectorAll('[data-row="0"]')].every(e => { const h = box(e.querySelector('.hook path')), c = box(e.querySelector('.pic')); return h.top < pole.top && Math.max(...[...e.querySelectorAll('.hook path')].map(x => box(x).bottom)) > c.top + c.height * .04 && (h.left + h.right) / 2 > c.left && (h.left + h.right) / 2 < c.right }),
          clear: Math.min(...[...document.querySelectorAll('[data-row] .pic')].map(e => dock - box(e).bottom)), apart: Math.min(...[...document.querySelectorAll('[data-row="1"] .pic')].map(e => box(e).top)) - Math.max(...[...document.querySelectorAll('[data-row="0"] .pic')].map(e => box(e).bottom)) }
      }); assert.ok(r.side >= 23.5 && r.hooks && r.clear >= 0 && r.apart > -8, width + ' ' + JSON.stringify(r))
    }
    await p.setViewportSize({ width: 340, height: 700 }); await t.wait(500)
  })
  await step('a flick goes along the rail, the clothes swing, then hang still', async () => {
    const lean = () => p.evaluate(() => Math.max(...[...document.querySelectorAll('[data-row="0"]')].map(e => Math.abs(parseFloat(e.style.transform.match(/rotate\((.+?)deg/)[1]))))), front = () => p.evaluate(() => [...document.querySelectorAll('[data-row="0"]')].sort((a, b) => b.style.zIndex - a.style.zIndex)[0].querySelector('button').ariaLabel)
    const a = await front(); let most = 0; await p.mouse.move(250, 330); await p.mouse.down(); for (let i = 1; i < 12; i++) { await p.mouse.move(250 - i * 14, 330); await t.wait(20); most = Math.max(most, await lean()) } await p.mouse.up()
    await t.wait(3500); assert.ok(most > 1.5, 'lean ' + most); assert.ok(await lean() < .4); assert.notEqual(await front(), a); await t.title('Profile')
  })
  await step('a piece they have opens, and can be handed back', async () => {
    await p.locator('[data-row="0"] button[aria-label="Flight jacket"]').click({ position: { x: 60, y: 120 } }); await t.title('Flight jacket'); assert.match(await p.locator('.price').textContent(), /Yours/); await t.tap('Yours'); assert.deepEqual(await t.kept('own'), []); await t.tap('Close'); await t.title('Profile')
  })
  await step('following: choosing stays on the profile, and home follows', async () => {
    await t.wait(500); await t.tap('Following'); await t.tap('Choose people'); await t.title('Who?'); await p.goBack(); await t.title('Profile'); await t.wait(500); await t.tap('Choose people'); await t.title('Who?')
    await t.tap('Riva'); await t.tap('Oona'); await t.tap('Dax'); await t.tap('Done'); await t.title('Profile'); assert.deepEqual(await t.kept('following'), ['dax'])
    await t.tap('Dax'); await t.title('Dax'); await t.tap('You'); await t.tap('Closet')
  })
  await step('starting over asks once, then forgets everything', async () => {
    await t.wait(500); await t.tap('Sizes'); await t.title('You'); await t.tap('Start over'); assert.equal((await t.kept('saved')).length, 3); await t.tap('Erase everything?'); await t.title('Clothes for'); assert.deepEqual([await t.kept('saved'), await t.kept('name'), await t.kept('following')], [[], '', []])
  })
  await p.context().close()
  const e = await start({ name: '', fits: null, sex: '', following: [], saved: [] })
  await step('with nothing yet it is still a page, with a look for today', async () => {
    await e.open('#you'); await e.title('Profile'); assert.equal(await e.p.locator('.self').textContent(), 'You'); await e.tap('Find something to hang'); await e.title('Clothes'); await e.tap('You'); await e.tap('Looks')
    assert.ok(await e.p.locator('.outfit .pic').count() > 2); await e.wait(1500); await e.p.locator('.worn').first().click(); await e.title('Look'); assert.equal(await e.p.locator('.head b').textContent(), 'Today'); await e.p.goBack(); await e.title('Profile')
  })
  await e.p.context().close()
}
const wall = async () => {
  const t = await start(), { p } = t, n = () => p.locator('.cloths > div').count()
  await step('every garment is on the wall, by kind and by word', async () => {
    await t.open('#names'); await t.tap('All clothes'); await t.title('Clothes'); assert.equal(await t.hash(), '#clothes'); assert.equal(await n(), 57)
    await t.tap('Shoes'); assert.equal(await n(), 9); await p.getByLabel('Search clothes').fill('black boots'); assert.equal(await n(), 2)
    await p.getByLabel('Search clothes').fill('kabir zebra'); await p.getByText('Nothing like that').waitFor(); await t.tap('All'); await p.getByLabel('Search clothes').fill('red'); assert.ok(!(await p.locator('.cloths').innerHTML()).includes('Flared')); await p.getByLabel('Search clothes').fill('')
  })
  await step('the threads run through the colours', async () => {
    const r = await p.locator('.threads').boundingBox(), top = () => p.evaluate(() => document.querySelector('.scroll').scrollTop)
    await p.mouse.move(r.x + 24, r.y + 10); await p.mouse.down(); await p.mouse.move(r.x + 24, r.y + r.height * .6, { steps: 5 }); await p.mouse.up(); assert.ok(await top() > 800, String(await top()))
  })
  await step('a piece opens from where it lay, a swipe goes on by colour, back finds the same place', async () => {
    const at = await p.evaluate(() => document.querySelector('.scroll').scrollTop), i = await p.evaluate(() => [...document.querySelectorAll('.cloths > div')].findIndex(e => e.getBoundingClientRect().top > 170))
    const c = p.locator('.cloths > div').nth(i).locator('button').first(), l = (await c.getAttribute('aria-label')).split(',')[0], next = (await p.locator('.cloths > div').nth(i + 1).locator('button').first().getAttribute('aria-label')).split(',')[0]
    await c.click(); await t.title(l); await p.keyboard.press('ArrowDown'); await t.title(next); await p.goBack(); await t.title('Clothes'); await t.wait(400)
    assert.ok(Math.abs(await p.evaluate(() => document.querySelector('.scroll').scrollTop) - at) < 3); await p.goBack(); await t.wait(400); assert.equal(await t.hash(), '#names')
  })
  await step('saving from the wall shows at once', async () => {
    await t.tap('All clothes'); await t.wait(500); await p.evaluate(() => { document.querySelector('.scroll').scrollTop = 0 }); await t.tap('Save Bow dress'); assert.equal(await t.on('Save Bow dress'), 'true'); assert.ok((await t.kept('saved')).includes('riva/bow-dress')); await p.getByRole('button', { name: 'Saved, 4' }).waitFor()
  })
  await step('like this: one tap goes to the nearest thing someone else has', async () => {
    await t.open('#riva/suede-biker'); await t.title('Suede biker'); const near = p.locator('.like button').first(), l = (await near.getAttribute('aria-label')).split(', '); assert.equal(await p.locator('.like button').count(), 3)
    await near.click(); await t.title(l[0]); await t.wait(500); await p.goBack(); await t.title(l[1])
  })
  await p.context().close()
}
const looks = async () => {
  const t = await start(), { p } = t
  await step('wear it: their outfit, by name, then back to the wardrobe', async () => {
    await t.open('#riva/wardrobe'); await t.tap('Wear it'); await t.title('Look'); assert.equal(await p.locator('.head b').textContent(), "Riva's look"); await t.wait(500); await p.goBack(); await t.title('Riva'); await t.wait(500); assert.equal(await t.hash(), '#riva/wardrobe'); await t.tap('Wear it'); await t.title('Look')
  })
  await step('kept once however often, listed on the profile, and let go again', async () => {
    assert.equal(await t.on('Keep'), 'false'); await t.tap('Keep'); assert.equal(await t.on('Kept'), 'true')
    for (const width of [300, 340, 390]) { await p.setViewportSize({ width, height: 700 }); await t.wait(300); assert.ok(await p.evaluate(() => { const b = document.querySelector('.keep span').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(document.querySelector('.keep span')); const t = r.getBoundingClientRect(); return Math.min(t.left - b.left, b.right - t.right) }) >= 7, 'kept at ' + width) } await p.setViewportSize({ width: 340, height: 700 }); await t.tap('Shuffle'); assert.equal(await t.on('Keep'), 'false'); await t.tap('Keep'); assert.equal((await t.kept('looks')).length, 2)
    await p.reload(); await p.waitForSelector('footer'); assert.equal(await t.on('Kept'), 'true'); await t.open('#you'); await t.tap('Looks'); assert.equal(await p.locator('.worn').count(), 3); await p.locator('.flick').evaluate(e => { e.scrollLeft = 260 }); await t.wait(1500)
    await p.locator('.worn').nth(1).click(); await t.title('Look'); await t.tap('Kept'); assert.equal((await t.kept('looks')).length, 1); await t.tap('Close look'); await t.title('Profile')
  })
  await step('a look goes out as a picture, with a link that opens it under their name', async () => {
    await p.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: () => true }); Object.defineProperty(navigator, 'share', { value: async d => { window.sent = { text: d.text, size: d.files[0].size, type: d.files[0].type, url: await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(d.files[0]) }) } } }); const m = matchMedia.bind(window); window.matchMedia = q => q.includes('coarse') ? { matches: true } : m(q) })
    await t.open('#saved'); await t.tap('Wear together'); await t.title('Look'); assert.equal(await p.locator('.head b').textContent(), "Zara's look"); await t.tap('Share'); await p.waitForFunction(() => window.sent, null, { timeout: 8000 })
    const s = await p.evaluate(() => window.sent); assert.equal(s.type, 'image/jpeg'); assert.ok(s.size > 40000); assert.match(s.text, /#look=.+&by=Zara$/); if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, Buffer.from(s.url.split(',')[1], 'base64'))
    const f = await start({ name: 'Ana', following: [], saved: [] }); await f.open(s.text.slice(s.text.indexOf('#'))); await f.title('Look'); assert.equal(await f.p.locator('.head b').textContent(), "Zara's look"); await f.p.context().close()
  })
  await p.context().close()
}
const shop = async () => {
  const t = await start(), { p } = t
  /** The least space between a text and what stands on either side of it. */
  const room = (...q) => p.evaluate(([a, l, r]) => { const g = document.createRange(); g.selectNodeContents(document.querySelector(a)); const t = g.getBoundingClientRect(); return Math.min(t.left - document.querySelector(l).getBoundingClientRect().right, document.querySelector(r).getBoundingClientRect().left - t.right) }, q)
  const buy = async () => { await t.wait(1700); const r = await p.locator('.buy').boundingBox(), y = r.y + r.height / 2, pop = p.waitForEvent('popup', { timeout: 20000 }); await p.mouse.move(r.x + 30, y); await p.mouse.down(); await p.mouse.move(r.x + r.width - 8, y, { steps: 6 }); await p.mouse.up(); await (await pop).close(); await p.bringToFront() }
  await step('back from the shop it asks once; not yet changes nothing', async () => {
    await t.open('#riva/suede-biker'); await buy(); await p.getByText('Got it?').waitFor({ timeout: 8000 })
    for (const width of [300, 340, 390]) { await p.setViewportSize({ width, height: 700 }); await t.wait(300); assert.ok(await room('.ask .price', '.ask .puck', '.nope svg') >= 4, 'got it at ' + width) } await p.setViewportSize({ width: 340, height: 700 }); await t.tap('Not yet'); assert.equal((await t.kept('saved')).length, 3); assert.match(await p.locator('.price').textContent(), /₹64,500M/)
  })
  await step('got it: from wished for to theirs', async () => {
    await buy(); await t.tap('Yes, got it'); assert.deepEqual(await t.kept('own'), ['riva/suede-biker']); assert.ok(!(await t.kept('saved')).includes('riva/suede-biker')); assert.equal(await t.on('Yours'), 'true'); assert.match(await p.locator('.price').textContent(), /Yours/)
    await t.open('#you'); assert.equal(await p.locator('[data-row="0"] button').first().getAttribute('aria-label'), 'Suede biker'); await t.open('#saved'); await t.tap('Wear together'); await t.title('Look'); assert.ok(decodeURIComponent(await t.hash()).includes('riva/suede-biker'))
  })
  await step('nonsense in storage is dropped, not shown', async () => {
    const j = await start({ own: 'x', looks: [['nobody/x'], 4, ['riva/bow-dress', 'gone/y']], name: '<b>' }); await j.open('#you'); await j.title('Profile'); await j.tap('Looks'); assert.equal(await j.p.locator('.worn').count(), 2); await j.p.context().close()
  })
  await p.context().close()
}
await ({ you, wall, looks, shop })[process.argv[2]]()
assert.deepEqual(errors, []); await b.close()
