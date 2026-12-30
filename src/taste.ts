import colours from './colours.json'
import { allPieces, people, photos, type Model, type Piece, pieceById, slot } from './data'

const lab = colours as unknown as Record<Model, [number, number, number]>
const chroma = (m: Model) => Math.hypot(lab[m][1], lab[m][2])
const hue = (m: Model) => (Math.atan2(lab[m][2], lab[m][1]) * 180 / Math.PI + 360) % 360
const apart = (a: number, b: number) => Math.abs((a - b + 540) % 360 - 180)

/** The colour a garment is remembered by, for CSS. */
export const colour = (p: Piece) => `lab(${lab[p.model].join(' ')})`
/** Round the wheel from red to blue, then from light to dark. */
const place = (m: Model) => chroma(m) < 13 ? 1000 - lab[m][0] : (hue(m) + 350) % 360
export const byColour = [...allPieces].sort((a, b) => place(a.model) - place(b.model))

const named = (m: Model) => {
  const [L] = lab[m], c = chroma(m), h = hue(m)
  if (c < 13) return L > 72 ? 'white cream' : L < 34 ? 'black' : 'grey gray'
  if (h > 340 || h < 38) return L < 26 ? 'red burgundy' : 'red'
  if (h < 88) return c < 34 && L > 55 ? 'beige camel brown' : c > 65 && h < 62 ? 'orange' : 'brown camel'
  return h < 115 ? 'yellow' : h < 200 ? 'green' : h < 300 ? 'blue' : h < 325 ? 'purple lilac' : 'pink'
}
export const KINDS = { All: '', Tops: 'top', Bottoms: 'bottom', Shoes: 'shoe', Bags: 'bag', Hats: 'hat phones', Shades: 'glasses' } as const
const owner = new Map(people.flatMap(p => p.pieces.map(x => [x.id, p] as const)))
export const ownerOf = (id: string) => owner.get(id)!
const words = new Map(allPieces.map(p => [p.id, `${p.name} ${ownerOf(p.id).name} ${named(p.model)}`.toLowerCase()]))
/** Clothes by colour, cut down to one kind and to every word asked for. */
export const find = (q: string, kind: string) => byColour.filter(p => (!kind || kind.split(' ').includes(photos[p.model].kind)) && q.toLowerCase().split(/\s+/).every(w => (' ' + words.get(p.id)!).includes(' ' + (w.length > 3 ? w.replace(/s$/, '') : w))))

/** The nearest in colour among the same kind of thing. */
export function like(p: Piece, n = 3): Piece[] {
  const far = (o: Piece) => Math.hypot(...lab[o.model].map((v, i) => (v - lab[p.model][i]) * (i ? 1 : .6)))
  return allPieces.filter(o => o !== p && slot(o) === slot(p)).sort((a, b) => far(a) - far(b)).slice(0, n)
}

const PRINT = /tartan|leopard|argyle|tiger|check|striped|sunny|python|tweed|bow/
/** How much an outfit fights with itself: loud colours that do not get along, and more than one print. */
export function clash(ids: string[]) {
  const ms = ids.map(id => pieceById.get(id)!.model), loud = ms.filter(m => chroma(m) > 34)
  let n = Math.max(0, ms.filter(m => PRINT.test(m)).length - 1)
  loud.forEach((a, i) => loud.slice(i + 1).forEach(b => { const d = apart(hue(a), hue(b)); if (d > 32 && d < 150) n++ }))
  return n
}

/** What someone's taste is made of, like the label in a garment. Adds up to 100. */
export function blend(own: string[], saved: string[], following: string[]): { at: number; part: number }[] {
  const n = people.map(p => p.pieces.reduce((s, x) => s + (own.includes(x.id) ? 3 : saved.includes(x.id) ? 2 : 0), 0) + (following.includes(p.id) ? 1 : 0))
  const top = n.map((v, at) => ({ at, v })).filter(x => x.v).sort((a, b) => b.v - a.v || a.at - b.at).slice(0, 4), all = top.reduce((s, x) => s + x.v, 0)
  const out = top.map(x => ({ at: x.at, part: Math.floor(x.v / all * 100), left: x.v / all * 100 % 1 }))
  let rest = 100 - out.reduce((s, x) => s + x.part, 0)
  for (const x of [...out].sort((a, b) => b.left - a.left)) if (rest-- > 0) x.part++
  return out.map(({ at, part }) => ({ at, part }))
}

const day = () => { const d = new Date(); return d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate() }
/** One look a day: what someone they follow has on, with their own things in it where those get along. */
export function today(mine: string[], order: number[], followed: number, n = day()): string[] {
  const who = people[order[n % (followed || Math.min(3, order.length))]], base = who.pieces.filter(p => p.worn).map(p => p.id)
  let best = base, least = 1e9
  const options = mine.map(id => { const k = slot(pieceById.get(id)!); return [id, ...base.filter(x => slot(pieceById.get(x)!) !== k)] })
  options.forEach((fit, i) => { const c = clash(fit) + ((i * 7 + n * 13) % 11) / 20; if (c < least) { least = c; best = fit } })
  // a dress is worn on its own
  return best.some(id => /dress/.test(id)) ? best.filter(id => slot(pieceById.get(id)!) !== 'bottom') : best
}
