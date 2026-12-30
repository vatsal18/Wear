import { people, photos, type Piece, type Sex } from './data'

/** Clothes that someone who asked for these would wear. Only for the game and the order of things: nobody is ever hidden. */
const suits = (i: number, sex: Sex) => sex === 'both' || people[i].wears === 'both' || people[i].wears === sex
const all = people.map((_, i) => i)
const known = (following: string[]) => following.map(id => people.findIndex(p => p.id === id)).filter(i => i >= 0)

/** Home: the ones followed, as they were chosen, then everyone new, starting with whose clothes suit. */
export function arrangeHome(following: string[], sex: Sex) {
  const mine = known(following), rest = all.filter(i => !mine.includes(i))
  const near = (i: number) => sex !== 'both' && people[i].wears === sex ? 0 : suits(i, sex) ? 1 : 2
  return { order: [...mine, ...rest.sort((a, b) => near(a) - near(b) || a - b)], mine: mine.length }
}

/** Who can come up in the game: new faces whose clothes suit; with too few of those, whoever there is. */
export function pool(following: string[], sex: Sex) {
  const mine = known(following), fresh = all.filter(i => !mine.includes(i)), enough = (l: number[]) => l.length > 1 && l
  return enough(fresh.filter(i => suits(i, sex))) || enough(fresh) || enough(all.filter(i => suits(i, sex))) || all
}

export const ROUNDS = 5
export interface Duel { pair: [number, number]; pieces: [Piece, Piece] }
export interface Past extends Duel { won: 0 | 1 }

const kind = (p: Piece) => { const k = photos[p.model].kind; return k === 'top' || k === 'shoe' || k === 'bottom' ? k : 'extra' }
const KINDS = ['top', 'shoe', 'bottom', 'extra', 'top'] as const
const score = (i: number, past: Past[]) => past.filter(d => d.pair[d.won] === i).length

/** The next two: whoever has not been up yet, then the ones picked most. Like against like, and nothing twice. */
export function duel(from: number[], past: Past[]): Duel {
  const seen = new Set(past.flatMap(d => d.pair)), last: number[] = past.at(-1)?.pair ?? [], n = past.length
  const best = from.filter(i => seen.has(i)).sort((a, b) => score(b, past) - score(a, past))
  const fresh = n < ROUNDS - 1 ? from.filter(i => !seen.has(i)) : []
  const a = fresh.length > 1 ? fresh[0] : best[0], left = best.filter(i => i !== a)
  // two who just met meet again only to settle it
  const b = fresh.length > 1 ? fresh[1] : fresh[0] ?? left.find(i => (n < ROUNDS - 1 || score(i, past) === score(left[0], past)) && !(last.includes(a) && last.includes(i))) ?? left[0]
  const used = new Set(past.flatMap(d => d.pieces)), free = (i: number, k?: string) => people[i].pieces.find(p => !used.has(p) && (!k || kind(p) === k))
  const k = [...KINDS.slice(n), ...KINDS].find(k => free(a, k) && free(b, k)), pick = (i: number) => free(i, k) ?? free(i) ?? people[i].pieces[0]
  return { pair: [a, b], pieces: [pick(a), pick(b)] }
}
/** Whoever was picked most; if two were, the one who won the last. */
export function match(past: Past[]) {
  const top = Math.max(...past.flatMap(d => d.pair).map(i => score(i, past))), end = past.at(-1)!, i = end.pair[end.won]
  return score(i, past) === top ? i : past.flatMap(d => d.pair).find(j => score(j, past) === top)!
}
