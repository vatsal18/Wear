import { create } from 'zustand'
import { type Fits, fitsFor, people, type Piece, pieceById, type Sex, sizes, slot } from './data'
import { arrangeHome } from './match'

export type Screen = 'feed' | 'index' | 'saved'

interface State {
  ready: boolean
  screen: Screen
  /** Index into people. */
  at: number
  closet: boolean
  piece: string | null
  following: string[]
  /** Home, as indexes into people: the ones followed, then the new ones. Set when a page is opened, so nothing moves under a thumb. */
  order: number[]
  /** How many of those were followed. */
  mine: number
  saved: string[]
  /** Saved pieces put together on one figure, one per slot. */
  look: boolean
  fit: string[]
  /** The way in, step by step: whose clothes, who are you, who do you love, and with nobody in mind, a game. 'me' changes the first two later, 'find' is the game alone. */
  hello: '' | 'for' | 'you' | 'who' | 'game' | 'me' | 'mefor' | 'find'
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
  open(id: string): void
  back(): void
  openCloset(): void
  openLook(): void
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
const load = (): Pick<State, 'following' | 'saved' | 'fit' | 'met' | 'name' | 'fits' | 'sex'> => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}'), sex: Sex | '' = d.sex in sizes ? d.sex : '', f = d.fits, has = (k: keyof Fits) => sizes.both[k].includes(f?.[k])
    return {
      name: typeof d.name === 'string' ? d.name.slice(0, 14) : '',
      sex, fits: has('top') && has('bottom') && has('shoe') ? fitsFor(sex || 'both', f) : null,
      met: !!(d.met || d.saved?.length || d.following?.length),
      following: (d.following ?? []).filter((x: string) => people.some(p => p.id === x)),
      saved: (d.saved ?? []).filter((x: string) => pieceById.has(x)),
      fit: (d.fit ?? []).filter((x: string) => pieceById.has(x)),
    }
  } catch { return { following: [], saved: [], fit: [], met: false, name: '', fits: null, sex: '' } }
}

const inSlot = (ids: string[], k: string) => ids.filter(id => slot(pieceById.get(id)!) === k)
const slots = ['top', 'bottom', 'shoe', 'hat', 'glasses', 'bag']
/** What was worn last time where it is still saved, the newest saved piece everywhere else. */
const together = (saved: string[], fit: string[]) =>
  slots.flatMap(k => { const all = inSlot(saved, k); return all.find(id => fit.includes(id)) ?? all.at(-1) ?? [] })

const home = (s: Pick<State, 'following' | 'sex'>) => arrangeHome(s.following, s.sex || 'both')
/** What the way back is from each step; from the others it is out. */
const kept = load(), BACK: Partial<Record<State['hello'], State['hello']>> = { you: 'for', who: 'you', game: 'who', mefor: 'me' }

const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id]
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export const useStore = create<State>((set, get) => ({
  ready: false, screen: 'feed', at: home(kept).order[0], ...home(kept), closet: false, piece: null, look: false, hello: '', pump: 0, ...kept,

  go: screen => set(s => ({ ...home(s), screen, piece: null, closet: false, look: false, hello: '', pump: 0 })),
  person: i => set({ at: clamp(i, 0, people.length - 1) }),
  open: piece => set({ piece, pump: 0 }),
  openCloset: () => set({ closet: true }),
  openLook: () => set(s => ({ look: true, fit: together(s.saved, s.fit) })),
  shuffle: () => {
    const { saved, fit } = get(), from = [...new Set([...saved, ...fit])]
    let next = fit
    // never the same look twice in a row, if there is another
    for (let n = 0; n < 12 && next.join() === fit.join(); n++) next = slots.flatMap(k => { const all = inSlot(from, k); return all.length ? all[Math.floor(Math.random() * all.length)] : [] })
    set({ fit: next })
  },
  wear: id => set(s => { const k = slot(pieceById.get(id)!); return { fit: slots.flatMap(x => x === k ? id : inSlot(s.fit, x)) } }),
  turn: hello => set({ hello }),
  tell: me => set(s => ({ ...me, ...s.hello === 'me' ? { hello: '', ...home({ ...s, ...me }) } : { hello: 'who' } })),
  choose: ids => set(s => { const h = home({ ...s, following: ids }); return { ...h, following: ids, hello: '', met: true, at: h.order[0] } }),
  leave: () => set(s => { const h = home(s); return { ...h, hello: '', met: true, ...!s.hello.startsWith('me') && s.hello !== 'find' && { at: h.order[0] } } }),
  greet: () => set({ hello: 'for', screen: 'feed', piece: null, closet: false, look: false, pump: 0 }),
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
      set({ piece: null, pump: 0, ...s.look && { fit: slots.flatMap(x => x === k ? s.piece! : inSlot(s.fit, x)) } })
    } else if (s.look) set({ look: false, screen: s.saved.length ? 'saved' : 'feed' })   // a look someone sent, with nothing saved here
    else if (s.closet) set({ closet: false })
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
  if (s.following === p.following && s.saved === p.saved && s.fit === p.fit && s.met === p.met && s.name === p.name && s.fits === p.fits && s.sex === p.sex) return
  try { localStorage.setItem(KEY, JSON.stringify({ following: s.following, saved: s.saved, fit: s.fit, met: s.met, name: s.name, fits: s.fits, sex: s.sex })) } catch { /* private mode */ }
})

/** What a swipe steps through while a piece is open. */
export function visiblePieces(s: Pick<State, 'screen' | 'closet' | 'at' | 'saved' | 'piece' | 'look' | 'fit'>): Piece[] {
  if (s.look && s.piece) return inSlot([...new Set([...s.saved, ...s.fit, s.piece])], slot(pieceById.get(s.piece)!)).map(id => pieceById.get(id)!)
  if (s.screen === 'saved') {
    const list = s.saved.map(id => pieceById.get(id)!)
    const open = s.piece && pieceById.get(s.piece)
    return open && !list.includes(open) ? [...list, open] : list
  }
  const all = people[s.at].pieces
  return s.closet || (s.piece && !pieceById.get(s.piece)!.worn) ? all : all.filter(p => p.worn)
}
