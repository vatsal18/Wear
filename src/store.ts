import { create } from 'zustand'
import { people, type Piece, pieceById } from './data'

export type Screen = 'feed' | 'index' | 'saved'

interface State {
  ready: boolean
  dark: boolean
  screen: Screen
  /** Index into people. */
  at: number
  closet: boolean
  piece: string | null
  following: string[]
  saved: string[]
  /** 0..1 while the buy handle is dragged. */
  pump: number
  go(s: Screen): void
  person(i: number): void
  open(id: string): void
  back(): void
  openCloset(): void
  step(d: number): void
  follow(id: string): void
  save(id: string): void
}

const KEY = 'wear.v2'
const load = (): Pick<State, 'following' | 'saved'> => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      following: (d.following ?? []).filter((x: string) => people.some(p => p.id === x)),
      saved: (d.saved ?? []).filter((x: string) => pieceById.has(x)),
    }
  } catch { return { following: [], saved: [] } }
}

const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id]
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export const useStore = create<State>((set, get) => ({
  ready: false, dark: false, screen: 'feed', at: 0, closet: false, piece: null, pump: 0, ...load(),

  go: screen => set({ screen, piece: null, closet: false, pump: 0 }),
  person: i => set({ at: clamp(i, 0, people.length - 1) }),
  open: piece => set({ piece, pump: 0 }),
  openCloset: () => set({ closet: true }),
  back: () => {
    const s = get()
    if (s.piece) set({ piece: null, pump: 0 })
    else if (s.closet) set({ closet: false })
    else if (s.screen !== 'feed') set({ screen: 'feed' })
  },
  step: d => {
    const s = get()
    if (!s.piece) return s.person(s.at + d)
    const list = visiblePieces(s)
    const i = list.findIndex(p => p.id === s.piece)
    set({ piece: list[(i + d + list.length) % list.length].id, pump: 0 })
  },
  follow: id => set(s => ({ following: toggle(s.following, id) })),
  save: id => set(s => ({ saved: toggle(s.saved, id) })),
}))

useStore.subscribe((s, p) => {
  if (s.following === p.following && s.saved === p.saved) return
  try { localStorage.setItem(KEY, JSON.stringify({ following: s.following, saved: s.saved })) } catch { /* private mode */ }
})

/** What a swipe steps through while a piece is open. */
export function visiblePieces(s: Pick<State, 'screen' | 'closet' | 'at' | 'saved' | 'piece'>): Piece[] {
  if (s.screen === 'saved') {
    const list = s.saved.map(id => pieceById.get(id)!)
    const open = s.piece && pieceById.get(s.piece)
    return open && !list.includes(open) ? [...list, open] : list
  }
  const all = people[s.at].pieces
  return s.closet || (s.piece && !pieceById.get(s.piece)!.worn) ? all : all.filter(p => p.worn)
}

/** Black or white, as the device asks. A host page can force it with data-theme on the root. */
const media = matchMedia('(prefers-color-scheme: dark)')
export const isDark = () => {
  const forced = document.documentElement.dataset.theme
  return forced === 'dark' || (forced !== 'light' && media.matches)
}
const retheme = () => { if (useStore.getState().dark !== isDark()) useStore.setState({ dark: isDark() }) }
media.addEventListener('change', retheme)
new MutationObserver(retheme).observe(document.documentElement, { attributeFilter: ['data-theme'] })
useStore.setState({ dark: isDark() })
