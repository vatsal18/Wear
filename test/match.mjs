// Plays every possible game, for every answer and every set of people followed. node test/match.mjs
import { createServer } from 'vite'
const root = new URL('..', import.meta.url).pathname
const v = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' })
const { duel, match, pool, arrangeHome } = await v.ssrLoadModule('/src/match.ts'), { people, fitsFor, sizes, photos } = await v.ssrLoadModule('/src/data.ts')
let games = 0, low = 9, bad = [], unlike = 0
const kind = p => { const k = photos[p.model].kind; return ['top', 'shoe', 'bottom'].includes(k) ? k : 'x' }
for (const sex of ['women', 'men', 'both']) for (let m = 0; m < 512; m++) {
  const f = people.filter((_, i) => m >> i & 1).map(p => p.id), from = pool(f, sex), h = arrangeHome(f, sex)
  if (new Set(h.order).size !== people.length || h.mine !== f.length || from.length < 2) bad.push(['home', sex, m])
  for (let g = 0; g < 32; g++) {
    const past = []
    for (let r = 0; r < 5; r++) { const d = duel(from, past); if (d.pair[0] === d.pair[1] || !d.pieces[0] || !d.pieces[1] || d.pair.some(i => i === undefined)) bad.push(['pair', sex, m, g, r]); if (kind(d.pieces[0]) !== kind(d.pieces[1])) unlike++; past.push({ ...d, won: g >> r & 1 }) }
    const shown = past.flatMap(d => d.pieces); if (new Set(shown).size !== 10) bad.push(['twice', sex, m, g])
    const w = match(past), n = past.filter(d => d.pair[d.won] === w).length; low = Math.min(low, n); if (!from.includes(w)) bad.push(['winner']); games++
  }
}
for (const a in sizes) for (const b in sizes) for (const bottom of sizes[a].bottom) for (const shoe of sizes[a].shoe) { const x = fitsFor(b, { top: 'M', bottom, shoe }); if (!sizes[b].bottom.includes(x.bottom) || !sizes[b].shoe.includes(x.shoe)) bad.push(['fit', a, b]) }
console.log({ games, fewestPicksOfWinner: low, unlikePairs: unlike, bad: bad.length, eg: bad.slice(0, 4), orders: ['women', 'men', 'both'].map(s => arrangeHome([], s).order.map(i => people[i].name).join()) })
await v.close()
if (bad.length || unlike || low < 2) process.exit(1)
