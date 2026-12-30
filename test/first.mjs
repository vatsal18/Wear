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
  const clear = () => p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 20000 })
  await step('the name first, whole and inside the edges, then it makes way by itself', async () => {
    const seen = p.goto(base, { waitUntil: 'commit' }).then(() => p.waitForFunction(() => { const e = document.querySelector('.boot:not([data-out=true]) b'); if (!e || getComputedStyle(e).display !== 'flex' || !document.fonts.check('40px Basteleur')) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right } }, null, { polling: 30, timeout: 20000 }))
    const e = await (await seen).jsonValue(); assert.ok(e.l >= 20 && e.r >= 20, JSON.stringify(e)); await clear(); await t.title('Clothes for')
  })
  await step('whose clothes: a tap answers, the sizes follow it, and going back loses nothing', async () => {
    const waist = p.getByRole('slider', { name: 'Waist' }), shoe = p.getByRole('slider', { name: 'Shoe size, UK' }), v = l => l.getAttribute('aria-valuetext')
    for (const w of [390, 340, 300]) { await p.setViewportSize({ width: w, height: 640 }); await t.wait(400); const b = await p.evaluate(() => [...document.querySelectorAll('.for .pic, .for b, .for .no')].map(e => e.getBoundingClientRect()).map(r => Math.min(r.left, innerWidth - r.right, r.top, innerHeight - r.bottom))); assert.ok(Math.min(...b) >= 12, w + ' ' + Math.min(...b)) }
    await t.tap('Men'); await t.title('You'); assert.deepEqual([await v(waist), await v(shoe)], ['32', '8'])
    await p.getByLabel('Your name').fill('Zed'); await shoe.focus(); await p.keyboard.press('End'); assert.equal(await v(shoe), '12')
    await t.tap('Clothes for men'); await t.title('Clothes for'); assert.equal(await p.getByRole('button', { name: 'Men', exact: true }).getAttribute('aria-pressed'), 'true')
    await t.wait(500); await t.tap('Women'); await t.title('You'); assert.equal(await v(shoe), '8'); assert.equal(await p.getByLabel('Your name').inputValue(), 'Zed')
    await shoe.focus(); await p.keyboard.press('Home'); for (let i = 0; i < 2; i++) await p.keyboard.press('ArrowRight'); assert.equal(await v(shoe), '5')
  })
  await step('a name and three sizes, by thumb and by keyboard, clear of the edges', async () => {
    const at = l => p.getByRole('slider', { name: l }).getAttribute('aria-valuetext')
    for (const w of [390, 340, 300]) {
      await p.setViewportSize({ width: w, height: 640 }); await t.wait(700)
      const b = await p.evaluate(() => [...document.querySelectorAll('.you .pic, .you li span, .you button')].map(e => e.getBoundingClientRect()).map(r => Math.min(r.left, innerWidth - r.right, r.top, innerHeight - r.bottom))); assert.ok(Math.min(...b) >= 12, w + ' ' + Math.min(...b))
    }
    await p.getByLabel('Your name').fill('Aanya'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Enter')
    const r = await p.getByRole('slider', { name: 'Top size' }).boundingBox(); await t.flick(r.x + r.width * .42, r.y + r.height / 2, r.x + r.width * .97, r.y + r.height / 2); assert.equal(await at('Top size'), 'XXL')
    await p.mouse.click(r.x + r.width * .58, r.y + r.height - 20); assert.equal(await at('Top size'), 'L')
    await p.getByRole('slider', { name: 'Shoe size, UK' }).focus(); await p.keyboard.press('ArrowRight'); assert.equal(await at('Shoe size, UK'), '6')
    await t.tap('Done')
  })
  await step('a favourite who is not here is no dead end', async () => {
    await t.title('Who?'); await p.getByLabel('Who do you follow').fill('Nobody'); await p.getByText('Not here yet').waitFor(); await p.getByLabel('Who do you follow').fill('model'); assert.equal(await p.locator('.crowd button').count(), 1)
    await p.getByLabel('Who do you follow').fill(''); assert.equal(await p.locator('.crowd button').count(), 6); await t.tap('Surprise me')
  })
  await t.title('This or that?'); await t.wait(1500)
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
    await p.mouse.click(150, 150); await p.waitForFunction(() => document.querySelector('.word').textContent === "Riva's", null, { timeout: 3000 }); await picked(p, 1); await t.wait(700)
    await t.flick(150, 440, 190, 340); await picked(p, 2); await t.wait(700)
    await t.tap('Cargo trousers'); await picked(p, 3); await t.wait(700)
  })
  await step('the winners meet, and the one left is named, followed and dressed', async () => {
    await t.tap('Black headphones'); await picked(p, 4); await t.wait(700); await t.tap('Leopard shirt')
    await p.waitForSelector('.reveal'); assert.equal(await p.locator('.so b').textContent(), "Aanya's so"); assert.ok((await inked(p)).every(x => x >= 23.5), JSON.stringify(await inked(p)))
    await t.title('Juno'); await p.waitForFunction(() => !document.querySelector('.hello')); await t.wait(1500); assert.equal(await t.hash(), '')
    assert.deepEqual(await t.kept(), ['riva/suede-biker', 'juno/work-boots', 'juno/cargos', 'juno/black-headphones', 'riva/leopard-shirt'])
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage['wear.v2']).following), ['juno'])
    await p.mouse.click(80, 240); await t.title('Argyle knit')
    assert.match(await p.locator('.puck').getAttribute('href'), /Argyle%20knit%20women%20size%20L$/); assert.match(await p.locator('.price').textContent(), /L$/); await t.tap('Close'); await t.title('Juno')
  })
  await step('sizes can be changed later, and back keeps them as they were', async () => {
    const fits = () => p.evaluate(() => JSON.parse(localStorage['wear.v2']).fits)
    await p.getByRole('button', { name: /^Saved/ }).click(); await t.title('Saved'); await t.tap('You'); await t.title('Profile'); await t.wait(400); assert.equal(await t.hash(), '#you'); await t.tap('Sizes'); await t.title('You')
    await p.getByRole('slider', { name: 'Waist' }).focus(); await p.keyboard.press('End'); await p.goBack(); await t.title('Profile'); assert.deepEqual(await fits(), { top: 'L', bottom: '28', shoe: '6' })
    await t.wait(600); await t.tap('Sizes'); await p.getByRole('slider', { name: 'Waist' }).focus(); await p.keyboard.press('End'); await t.tap('Done'); await t.title('Profile'); assert.equal((await fits()).bottom, '36'); assert.equal((await t.kept()).length, 5)
  })
  await step('once only', async () => { await t.open('?again'); await t.title('Juno'); assert.equal(await p.locator('.hello').count(), 0) })
  await p.context().close()
}
const leave = async () => {
  const t = await fresh()
  await step('back leaves the first page', async () => {
    await t.open(); await t.title('Clothes for'); await t.wait(500)
    await t.p.goBack(); await t.title('Riva'); await t.wait(700); assert.equal(await t.hash(), '')
    await t.open('#wear'); await t.title('Clothes for'); await t.tap('Close'); await t.title('Riva')
    assert.equal(await t.p.evaluate(() => JSON.parse(localStorage['wear.v2']).fits), null)
  })
  await step('sizes that make no sense are asked again, not shown', async () => {
    await t.p.evaluate(() => { localStorage['wear.v2'] = JSON.stringify({ met: true, name: 7, fits: { top: '<b>', bottom: 3 } }) }); await t.p.goto('about:blank'); await t.open('#riva/suede-biker'); await t.title('Suede biker'); assert.match(await t.p.locator('.price').textContent(), /[0-9]$/)
  })
  await step('without motion it is the same five picks', async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }), q = await c.newPage(); await q.goto(base); await q.getByRole('button', { name: 'Women', exact: true }).click(); await q.getByLabel('Done').click(); await q.getByText('Surprise me').click(); await q.waitForSelector('.duel')
    for (let i = 0; i < 5; i++) { await q.locator('.duel button').first().click(); await q.waitForFunction(n => document.querySelector('.reveal') || document.querySelectorAll('.rail i[data-on=true]').length === n, i + 1) }
    await q.waitForFunction(() => document.querySelector('h1').textContent === 'Riva' && !document.querySelector('.hello')); await c.close()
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
const home = async () => {
  const t = await fresh(), { p } = t, down = async who => { await p.keyboard.press('ArrowDown'); await t.title(who); await t.wait(900) }
  const names = () => p.evaluate(() => [...document.querySelectorAll('.names [data-i]')].map(e => e.firstChild.textContent).join())
  await step('back goes one question at a time', async () => {
    await t.open(); await t.title('Clothes for'); await p.waitForFunction(() => !document.querySelector('.boot')); await t.tap('Men'); await t.title('You'); await t.tap('Done'); await t.title('Who?'); await t.tap('Surprise me'); await t.title('This or that?'); await t.wait(500)
    for (const h of ['Who?', 'You', 'Clothes for']) { await p.goBack(); await t.title(h); await t.wait(300) }
    await t.tap('Men'); await t.title('You'); await t.tap('Done'); await t.title('Who?')
  })
  await step('home is who you chose, in that order, whatever they wear; then everyone new, closest first', async () => {
    await t.tap('Tarini'); await t.tap('Kabir'); await t.tap('Dax'); await t.tap('Dax'); await t.tap('Done'); await t.title('Tarini'); await p.waitForFunction(() => !document.querySelector('.hello')); await t.wait(700); assert.equal(await t.hash(), '')
    await down('Kabir'); await down('Dax'); await t.tap('Follow Dax'); await down('Juno'); await p.keyboard.press('ArrowUp'); await t.title('Dax')
    await t.tap('Names'); await t.wait(600); assert.equal(await names(), 'Tarini,Kabir,Dax,Juno,Riva,Oona')
  })
  await step('someone new can be found from the names, and back returns there', async () => {
    await t.tap('Find someone new'); await t.title('This or that?'); await t.wait(800); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.duel button')].map(e => e.ariaLabel)), ['Suede biker', 'Tiger top'])
    await p.goBack(); await t.title('Dax'); await t.wait(500); assert.equal(await t.hash(), '#names')
  })
  await step('unfollowing the first, and asking all over again, keep it straight', async () => {
    await p.goto('about:blank'); await t.open(); await t.title('Tarini'); await t.tap('Follow Tarini'); await t.title('Tarini'); await p.reload(); await p.waitForSelector('footer'); await t.title('Kabir')
    await p.goto('about:blank'); await t.open('#wear'); await t.title('Clothes for'); await p.waitForFunction(() => !document.querySelector('.boot')); await t.tap('Women'); await t.title('You'); await t.tap('Done'); await t.title('Who?')
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.crowd [aria-pressed=true]')].map(e => e.ariaLabel)), ['Kabir', 'Dax'])
    await t.tap('Kabir'); await t.tap('Oona'); await t.tap('Done'); await t.title('Dax'); await t.wait(900); await down('Oona'); await down('Riva')
  })
  await step('following everyone leaves no empty place for someone new', async () => {
    await p.goto('about:blank'); await p.addInitScript(() => { if (location.protocol !== 'about:') localStorage['wear.v2'] = JSON.stringify({ met: true, sex: 'x', following: ['juno', 'riva', 'gone', 'dax', 'oona', 'tarini', 'kabir'] }) })
    await t.open(); await t.title('Juno'); await down('Riva'); await down('Dax'); await t.tap('Names'); await t.wait(500); assert.equal(await p.getByRole('button', { name: 'Find someone new' }).count(), 0)
  })
  await p.context().close()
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
// each half in its own process: node test/first.mjs first, home, leave or later
for (const [k, f] of Object.entries({ first, home, leave, later })) if (!process.argv[2] || process.argv[2] === k) await f()
 assert.deepEqual(errors, [])
await b.close()
