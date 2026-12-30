import { create } from 'zustand'
import { allPieces, people, type Piece, pieceById, slot } from './data'

export type Screen = 'feed' | 'index' | 'saved'

interface State {
  ready: boolean
  screen: Screen
  /** Index into people. */
  at: number
  closet: boolean
  piece: string | null
  following: string[]
  saved: string[]
  /** Saved pieces put together on one figure, one per slot. */
  look: boolean
  fit: string[]
  /** Pieces dealt one at a time, to keep or to pass. The open piece is the card on top. */
  deck: string[] | null
  /** Has played the first deal, or skipped it. */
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
  deal(): void
  decide(keep: boolean): void
  step(d: number): void
  follow(id: string): void
  save(id: string): void
}

const KEY = 'wear.v2'
const load = (): Pick<State, 'following' | 'saved' | 'fit' | 'met'> => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      met: !!(d.met || d.saved?.length || d.following?.length),
      following: (d.following ?? []).filter((x: string) => people.some(p => p.id === x)),
      saved: (d.saved ?? []).filter((x: string) => pieceById.has(x)),
      fit: (d.fit ?? []).filter((x: string) => pieceById.has(x)),
    }
  } catch { return { following: [], saved: [], fit: [], met: false } }
}

const inSlot = (ids: string[], k: string) => ids.filter(id => slot(pieceById.get(id)!) === k)
const slots = ['top', 'bottom', 'shoe', 'hat', 'glasses', 'bag', 'watch']
/** What was worn last time where it is still saved, the newest saved piece everywhere else. */
const together = (saved: string[], fit: string[]) =>
  slots.flatMap(k => { const all = inSlot(saved, k); return all.find(id => fit.includes(id)) ?? all.at(-1) ?? [] })

/** The first deal: one from everyone, and enough for a look. */
const opening = ['riva/biker', 'dax/black-jeans', 'kabir/round-shades', 'oona/lug-boots', 'tarini/leopard-coat', 'juno/cargo', 'riva/burgundy-bag']
export const HAND = opening.length
const mixed = <T,>(list: T[]) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/** What a deal leaves with: the look it made, or back where it started. */
const dealt = (s: State): Partial<State> => {
  const kept = s.deck!.filter(id => s.saved.includes(id)), end = { deck: null, piece: null, pump: 0, met: true }
  const owner = (id: string) => people.findIndex(p => p.pieces.some(x => x.id === id)), score = people.map((_, i) => kept.filter(id => owner(id) === i).length)
  const at = s.met || !kept.length ? s.at : score.indexOf(Math.max(...score))   // the first time, start with whoever they dress like
  if (kept.length > 1) return { ...end, at, screen: 'saved', look: true, fit: together(kept, []) }
  return { ...end, at, screen: s.met && s.saved.length ? 'saved' : 'feed' }
}

const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id]
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export const useStore = create<State>((set, get) => ({
  ready: false, screen: 'feed', at: 0, closet: false, piece: null, look: false, deck: null, pump: 0, ...load(),

  go: screen => set({ screen, piece: null, closet: false, look: false, deck: null, pump: 0 }),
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
  deal: () => {
    const { met, saved } = get(), rest = allPieces.map(p => p.id).filter(id => !saved.includes(id))
    const deck = met ? mixed(rest).slice(0, HAND) : opening.filter(id => rest.includes(id))
    if (deck.length) set({ deck, piece: deck[0], screen: 'saved', closet: false, look: false, pump: 0 })
  },
  decide: keep => {
    const s = get(); if (!s.deck || !s.piece) return
    const saved = keep && !s.saved.includes(s.piece) ? [...s.saved, s.piece] : s.saved, next = s.deck[s.deck.indexOf(s.piece) + 1]
    set(next ? { saved, piece: next } : { saved, ...dealt({ ...s, saved }) })
  },
  back: () => {
    const s = get()
    if (s.deck) set({ deck: null, piece: null, met: true, screen: s.met && s.saved.length ? 'saved' : 'feed' })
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
    if (s.deck) return
    if (!s.piece) return s.person(s.at + d)
    const list = visiblePieces(s)
    const i = list.findIndex(p => p.id === s.piece)
    set({ piece: list[(i + d + list.length) % list.length].id, pump: 0 })
  },
  follow: id => set(s => ({ following: toggle(s.following, id) })),
  save: id => set(s => ({ saved: toggle(s.saved, id) })),
}))

useStore.subscribe((s, p) => {
  if (s.following === p.following && s.saved === p.saved && s.fit === p.fit && s.met === p.met) return
  try { localStorage.setItem(KEY, JSON.stringify({ following: s.following, saved: s.saved, fit: s.fit, met: s.met })) } catch { /* private mode */ }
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
