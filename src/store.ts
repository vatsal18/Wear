import { create } from 'zustand'
import { type Fits, fitsFor, nowCalled, people, type Piece, pieceById, type Sex, sizes, slot } from './data'
import { arrangeHome } from './match'
import { clash } from './taste'

/** 'wall' is every garment there is, 'me' is the one holding the phone. */
export type Screen = 'feed' | 'index' | 'saved' | 'wall' | 'me'

interface State {
  ready: boolean
  screen: Screen
  /** Index into people. */
  at: number
  closet: boolean
  piece: string | null
  /** The garment under the lens, on the person at home. */
  spot: string
  following: string[]
  /** Home, as indexes into people: the ones followed, then the new ones. Set when a page is opened, so nothing moves under a thumb. */
  order: number[]
  /** How many of those were followed. */
  mine: number
  saved: string[]
  /** Saved pieces put together on one figure, one per slot. */
  look: boolean
  fit: string[]
  /** What the look is called when it is not their own, what else it can be mixed from, and where it was opened. */
  tag: string
  pool: string[]
  from: { screen: Screen; closet: boolean } | null
  /** Looks that were kept, newest first. */
  looks: string[][]
  /** Clothes they really have. */
  own: string[]
  /** What a swipe goes through, when a piece was opened from a list of its own. */
  among: string[] | null
  /** The way in, step by step: the door, whose clothes, who are you, who do you love, and with nobody in mind, a game. 'me' changes the first two later, 'mewho' the third, 'find' is the game alone. */
  hello: '' | 'start' | 'for' | 'you' | 'who' | 'game' | 'me' | 'mewho' | 'find'
  /** Whose clothes to show first and size for; empty until asked. */
  sex: Sex | ''
  /** What to call them, and what fits. Stays on this device. */
  name: string
  fits: Fits | null
  /** Has been through it once, or went past it. */
  met: boolean
  /** 0..1 while the buy handle is dragged. */
  pump: number
  go(s: Screen): void
  person(i: number): void
  open(id: string, among?: string[]): void
  /** The same page, with something else on it. */
  swap(id: string): void
  back(): void
  openCloset(): void
  openLook(fit?: string[], tag?: string, pool?: string[]): void
  /** Keeps the look on screen, or lets it go. */
  keep(): void
  /** It came home: theirs now, and no longer wished for. Or not theirs after all. */
  got(id: string): void
  /** Forgets everything, and asks again. */
  reset(): void
  shuffle(): void
  wear(id: string): void
  greet(): void
  /** To another step of the way in. */
  turn(to: State['hello']): void
  tell(me: Pick<State, 'name' | 'fits' | 'sex'>): void
  /** Follows exactly these, and goes home to the first. */
  choose(ids: string[]): void
  /** Out of the way in, from any step. What was answered stays. */
  leave(): void
  /** Goes home with one of them: followed, with everything picked on the way saved. */
  pick(i: number, saved: string[]): void
  step(d: number): void
  follow(id: string): void
  save(id: string): void
}

const KEY = 'wear.v2'
const load = (): Pick<State, 'following' | 'saved' | 'fit' | 'met' | 'name' | 'fits' | 'sex' | 'own' | 'looks'> => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}'), sex: Sex | '' = d.sex in sizes ? d.sex : '', f = d.fits, has = (k: keyof Fits) => sizes.both[k].includes(f?.[k])
    const known = (l: unknown): string[] => Array.isArray(l) ? [...new Set(l.filter(x => typeof x === 'string').map(nowCalled))].filter(x => pieceById.has(x)) : []
    return {
      own: known(d.own), looks: (Array.isArray(d.looks) ? d.looks : []).map(known).filter((l: string[]) => l.length).slice(0, 60),
      name: typeof d.name === 'string' ? d.name.slice(0, 14) : '',
      sex, fits: has('top') && has('bottom') && has('shoe') ? fitsFor(sex || 'both', f) : null,
      met: !!(d.met || d.saved?.length || d.following?.length),
      following: [...new Set<string>((Array.isArray(d.following) ? d.following : []).filter((x: unknown) => typeof x === 'string').map(nowCalled))].filter(x => people.some(p => p.id === x)),
      saved: known(d.saved),
      fit: known(d.fit),
    }
  } catch { return { following: [], saved: [], fit: [], met: false, name: '', fits: null, sex: '', own: [], looks: [] } }
}

const inSlot = (ids: string[], k: string) => ids.filter(id => slot(pieceById.get(id)!) === k)
const slots = ['top', 'bottom', 'shoe', 'hat', 'glasses', 'bag']
/** What was worn last time where it is still saved, the newest saved piece everywhere else. */
const together = (saved: string[], fit: string[]) =>
  slots.flatMap(k => { const all = inSlot(saved, k); return all.find(id => fit.includes(id)) ?? all.at(-1) ?? [] })

/** Everything a look can be made of. */
export const mixable = (s: Pick<State, 'saved' | 'own' | 'pool' | 'fit'>) => [...new Set([...s.saved, ...s.own, ...s.pool, ...s.fit])]
/** These pages lie on the rack, not on a person. */
export const racked = (s: Pick<State, 'screen'>) => s.screen === 'saved' || s.screen === 'wall' || s.screen === 'me'
export const sameLook = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

const home = (s: Pick<State, 'following' | 'sex'>) => arrangeHome(s.following, s.sex || 'both')
/** What the way back is from each step; from the others it is out. */
const kept = load(), BACK: Partial<Record<State['hello'], State['hello']>> = { for: 'start', you: 'for', who: 'you', game: 'who' }

const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id]
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export const useStore = create<State>((set, get) => ({
  ready: false, screen: 'feed', at: home(kept).order[0], ...home(kept), closet: false, piece: null, spot: '', look: false, hello: '', pump: 0, tag: '', pool: [], from: null, among: null, ...kept,

  go: screen => set(s => ({ ...home(s), screen, piece: null, closet: false, look: false, from: null, among: null, hello: '', pump: 0 })),
  person: i => set({ at: clamp(i, 0, people.length - 1) }),
  open: (piece, among) => set({ piece, among: among ?? null, pump: 0 }),
  swap: piece => set(s => ({ piece, among: null, pump: 0, ...!racked(s) && { at: people.findIndex(p => p.pieces.some(x => x.id === piece)) } })),
  openCloset: () => set({ closet: true }),
  openLook: (fit, tag = '', pool = []) => set(s => ({ look: true, tag, pool, from: { screen: s.screen, closet: s.closet }, screen: 'saved', closet: false, fit: fit ?? together([...new Set([...s.own, ...s.saved])], s.fit) })),
  keep: () => set(s => ({ looks: s.looks.some(l => sameLook(l, s.fit)) ? s.looks.filter(l => !sameLook(l, s.fit)) : [s.fit, ...s.looks] })),
  got: id => set(s => s.own.includes(id) ? { own: s.own.filter(x => x !== id) } : { own: [id, ...s.own], saved: s.saved.filter(x => x !== id) }),
  reset: () => {
    set({ following: [], saved: [], fit: [], own: [], looks: [], name: '', fits: null, sex: '', met: false, ...home({ following: [], sex: '' }) })
    set({ at: get().order[0] }); get().greet()
  },
  shuffle: () => {
    const s = get(), from = mixable(s)
    let next = s.fit, least = 1e9
    // never the same look twice in a row, if there is another; of a few, the one that gets along best
    for (let n = 0, seen = 0; n < 16 && seen < 4; n++) {
      const l = slots.flatMap(k => { const all = inSlot(from, k); return all.length ? all[Math.floor(Math.random() * all.length)] : [] })
      if (sameLook(l, s.fit)) continue
      seen++; const c = clash(l); if (c < least) { least = c; next = l }
    }
    // what was on stays within reach
    set({ fit: next, tag: '', pool: [...new Set([...s.pool, ...s.fit])] })
  },
  wear: id => set(s => { const k = slot(pieceById.get(id)!); return { tag: '', pool: [...new Set([...s.pool, ...s.fit])], fit: slots.flatMap(x => x === k ? id : inSlot(s.fit, x)) } }),
  turn: hello => set({ hello }),
  tell: me => set(s => ({ ...me, ...s.hello === 'me' ? { hello: '', ...home({ ...s, ...me }) } : { hello: 'who' } })),
  choose: ids => set(s => { const h = home({ ...s, following: ids }); return { ...h, following: ids, hello: '', met: true, ...!s.hello.startsWith('me') && { at: h.order[0] } } }),
  leave: () => set(s => { const h = home(s); return { ...h, hello: '', met: true, ...!s.hello.startsWith('me') && s.hello !== 'find' && { at: h.order[0] } } }),
  greet: () => set({ hello: 'start', screen: 'feed', from: null, among: null, piece: null, closet: false, look: false, pump: 0 }),
  pick: (at, ids) => set(s => {
    // whoever was just found comes first
    const following = [...new Set([people[at].id, ...s.following])]
    return { ...home({ ...s, following }), hello: '', screen: 'feed', met: true, at, following, saved: [...new Set([...s.saved, ...ids])] }
  }),
  back: () => {
    const s = get()
    if (s.hello) BACK[s.hello] ? set({ hello: BACK[s.hello] }) : s.leave()
    else if (s.piece) {
      // in a look, the piece left open is the one put on
      const k = slot(pieceById.get(s.piece)!)
      set({ piece: null, among: null, pump: 0, ...s.look && s.piece && !s.fit.includes(s.piece) && { tag: '', pool: [...new Set([...s.pool, ...s.fit])], fit: slots.flatMap(x => x === k ? s.piece! : inSlot(s.fit, x)) } })
    } else if (s.look && s.from) set({ look: false, ...s.from, from: null })
    else if (s.look) set({ look: false, screen: s.saved.length ? 'saved' : 'feed' })   // a look someone sent, with nothing saved here
    else if (s.closet) set({ closet: false })
    else if (s.screen === 'wall') set({ screen: 'index' })
    else if (s.screen !== 'feed') set({ screen: 'feed' })
  },
  step: d => {
    const s = get()
    if (!s.piece) return s.person(s.order[clamp(s.order.indexOf(s.at) + d, 0, s.order.length - 1)])
    const list = visiblePieces(s)
    const i = list.findIndex(p => p.id === s.piece)
    set({ piece: list[(i + d + list.length) % list.length].id, pump: 0 })
  },
  follow: id => set(s => ({ following: toggle(s.following, id) })),
  save: id => set(s => ({ saved: toggle(s.saved, id) })),
}))

useStore.subscribe((s, p) => {
  if (s.following === p.following && s.saved === p.saved && s.fit === p.fit && s.met === p.met && s.name === p.name && s.fits === p.fits && s.sex === p.sex && s.own === p.own && s.looks === p.looks) return
  try { localStorage.setItem(KEY, JSON.stringify({ following: s.following, saved: s.saved, fit: s.fit, met: s.met, name: s.name, fits: s.fits, sex: s.sex, own: s.own, looks: s.looks })) } catch { /* private mode */ }
})

/** What a swipe steps through while a piece is open. */
export function visiblePieces(s: Pick<State, 'screen' | 'closet' | 'at' | 'saved' | 'piece' | 'look' | 'fit' | 'own' | 'pool' | 'among'>): Piece[] {
  if (s.look && s.piece) return inSlot([...new Set([...mixable(s), s.piece])], slot(pieceById.get(s.piece)!)).map(id => pieceById.get(id)!)
  if (racked(s) || s.among) {
    const list = (s.among ?? (s.screen === 'saved' ? s.saved : [])).map(id => pieceById.get(id)!)
    const open = s.piece && pieceById.get(s.piece)
    return open && !list.includes(open) ? [...list, open] : list
  }
  const all = people[s.at].pieces
  return s.closet || (s.piece && !pieceById.get(s.piece)!.worn) ? all : all.filter(p => p.worn)
}
