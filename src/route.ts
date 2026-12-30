import { nowCalled, people, pieceById } from './data'
import { useStore } from './store'

type S = ReturnType<typeof useStore.getState>

/** How many steps back lead to the first page. */
const STEP = { '': 0, start: 1, for: 2, you: 3, who: 4, game: 5, me: 1, mewho: 1, find: 1 }
const depth = (s: S) => (s.screen === 'feed' ? 0 : s.screen === 'wall' ? 2 : 1) + Number(s.closet) + Number(s.look) + Number(!!s.piece) + STEP[s.hello]

/** The address of what is on screen: #riva, #riva/wardrobe, #riva/suede-biker, #look=riva/suede-biker,dax/dark-jeans */
export const address = (s: S) => {
  if (s.hello) return s.hello === 'mewho' ? '#you/people' : s.hello.startsWith('me') ? '#you/sizes' : s.hello === 'find' ? '#find' : '#wear'
  if (s.piece) return '#' + s.piece
  if (s.look) return '#look=' + s.fit.join()
  if (s.screen !== 'feed') return '#' + { index: 'names', saved: 'saved', wall: 'clothes', me: 'you' }[s.screen]
  return s.closet ? `#${people[s.at].id}/wardrobe` : s.at !== s.order[0] ? '#' + people[s.at].id : ''
}
const url = (s: S) => location.pathname + location.search + address(s)

function visit(hash: string) {
  const at0 = decodeURIComponent(hash.slice(1)), h = at0.startsWith('look=') ? at0 : at0.endsWith('/wardrobe') ? nowCalled(at0.slice(0, -9)) + '/wardrobe' : nowCalled(at0), at = people.findIndex(p => p.id === h.split('/')[0])
  const base = { at: at < 0 ? useStore.getState().order[0] : at, screen: 'feed', closet: false, look: false, from: null, among: null, tag: '', pool: [] as string[], hello: '', piece: null, pump: 0 } as const
  if (h.startsWith('look=')) {
    const [ids, by] = h.slice(5).split('&by='), fit = [...new Set(ids.split(',').map(nowCalled))].filter(id => pieceById.has(id)).slice(0, 8)
    useStore.setState(fit.length ? { ...base, screen: 'saved', look: true, fit, tag: by?.trim() ? `${by.trim().slice(0, 14)}'s look` : '' } : base)
  } else if (h === 'wear') { useStore.setState(base); useStore.getState().greet() }
  else if (h === 'you' || h.startsWith('you/')) useStore.setState({ ...base, screen: 'me', hello: h === 'you/sizes' ? 'me' : h === 'you/people' ? 'mewho' : '' })
  else if (h === 'clothes') useStore.setState({ ...base, screen: 'wall' })
  else if (h === 'find') useStore.setState({ ...base, hello: 'find' })
  else if (h === 'names') useStore.setState({ ...base, screen: 'index' })
  else if (h === 'saved') useStore.setState({ ...base, screen: 'saved' })
  else useStore.setState({ ...base, closet: at >= 0 && h.endsWith('/wardrobe'), piece: pieceById.has(h) ? h : null })
}

/** Keeps the address and the phone's back button in step with the app. */
export function route() {
  const get = useStore.getState
  let now = 0, going = 0, quiet = false
  const put = (d = now) => { try { history.replaceState({ d }, '', url(get())) } catch { /* too many in a row */ } }
  const settle = () => { clearTimeout(going); going = 0; put(); sync() }
  const sync = () => {
    if (quiet || going) return
    const s = get(), d = depth(s), was = now
    now = d
    if (d > was) for (let i = was + 1; i <= d; i++) history.pushState({ d: i }, '', url(s))
    else if (d < was) { going = window.setTimeout(settle, 400); history.go(d - was) }
    else if (location.hash !== address(s)) put()
  }
  const open = () => { quiet = true; visit(location.hash); quiet = false }
  open()
  // someone new, and not sent here to see something
  if (!location.hash && !get().met) get().greet()
  if (history.state?.d === depth(get())) now = depth(get())
  else { put(0); sync() }
  useStore.subscribe(sync)
  addEventListener('popstate', e => {
    if (going) return settle()
    if (e.state?.d === undefined) { open(); now = depth(get()); put(); return }   // a link pasted into this tab
    quiet = true; while (depth(get()) > e.state.d) get().back(); quiet = false
    now = e.state.d; sync()
  })
}

/** Hands the address of this page to the phone's share sheet, or copies it. */
export async function share(title: string, by = '', picture?: () => Promise<File | null>): Promise<'sent' | 'copied' | null> {
  const link = location.origin + location.pathname + address(useStore.getState()) + (by && '&by=' + encodeURIComponent(by))
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    // the picture has to be ready while the tap still counts
    const file = await Promise.race([picture?.().catch(() => null), new Promise<null>(no => setTimeout(no, 2500, null))]), all = file && { title, text: link, files: [file] }
    try { await navigator.share(all && navigator.canShare?.(all) ? all : { title, url: link }); return 'sent' } catch (e) { if ((e as Error).name === 'AbortError') return null }
  }
  try { await navigator.clipboard.writeText(link); return 'copied' } catch { return null }
}
