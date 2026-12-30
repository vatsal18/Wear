import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { money, people, pieceById } from '../data'
import { Stage } from '../stage/stage'
import { Hello } from './Hello'
import { Splash } from './Splash'
import { share } from '../route'
import { useStore, type Screen } from '../store'
import { Buy } from './Buy'
import { Back, Closet, Fit, Follow, Form, Hanger, Lens, Names, Send, Shuffle } from './icons'

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** The mark answers a toggle: it swings when something goes on, shrugs when it comes off. */
const kick = (el: Element | null, on: boolean) => {
  if (!el || calm.matches) return
  el.animate(on
    ? [{ transform: 'none' }, { transform: 'translateY(3px) scale(1.22,.74)', offset: .18 }, { transform: 'rotate(-20deg) scale(.94,1.1)', offset: .4 }, { transform: 'rotate(13deg)', offset: .62 }, { transform: 'rotate(-6deg)', offset: .82 }, { transform: 'none' }]
    : [{ transform: 'none' }, { transform: 'translateX(-4px) rotate(-6deg)' }, { transform: 'translateX(4px) rotate(6deg)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }],
  { duration: on ? 760 : 340, easing: 'ease-out' })
}

export function App() {
  const s = useStore()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)
  const [run, setRun] = useState(0)

  useEffect(() => {
    let stage: Stage | undefined, live = true, wait = () => {}
    // Phones take graphics memory back from pages. Start afresh, lighter, once the page is in view.
    const lost = () => {
      wait = () => { if (live && !document.hidden) { live = false; useStore.setState({ ready: false }); setLoaded(0); setRun(n => n + 1) } }
      document.addEventListener('visibilitychange', wait); setTimeout(wait, 300)
    }
    try {
      stage = new Stage(canvas.current!, lost, run > 0 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4)
      stage.load(setLoaded).then(() => { if (live) useStore.setState({ ready: true }) }).catch(e => { if (live) { console.error(e); setFailed(true) } })
    } catch (e) { console.error(e); setFailed(true) }
    return () => { live = false; document.removeEventListener('visibilitychange', wait); stage?.dispose() }
  }, [run])

  const person = people[s.at]
  const piece = s.piece ? pieceById.get(s.piece)! : null
  const figure = s.ready && !s.hello && s.screen === 'feed' && !piece && !s.closet

  return (
    <main>
      <canvas key={run} ref={canvas} aria-hidden="true" />
      <Hello />
      <Splash key={`s${run}`} done={s.ready || !!s.hello} loaded={s.hello ? 1 : loaded} failed={failed && !s.hello} />

      {s.ready && <>
        <h1 className="sr" aria-live="polite">{piece ? piece.name : s.hello === 'game' || s.hello === 'find' ? 'This or that?' : s.hello.endsWith('for') ? 'Clothes for' : s.hello === 'who' ? 'Who?' : s.hello ? 'You' : s.look ? 'Look' : s.screen === 'saved' ? 'Saved' : person.name}</h1>
        {figure && <div className="sr">{person.pieces.filter(p => p.worn).map(p => <button key={p.id} onClick={() => s.open(p.id)}>{p.name}</button>)}</div>}
        {s.screen === 'index' && <Index />}
        {s.look && !piece && <div className="sr">{s.fit.map(id => <button key={id} onClick={() => s.open(id)}>{pieceById.get(id)!.name}</button>)}</div>}
        {(s.closet || s.screen === 'saved') && !piece && <><Total key={s.screen + s.look} />{!s.look && <Grid />}</>}

        {!s.hello && <footer>
          {piece ? (
            <div className="row">
              <button className="round" data-glass="1" aria-label="Close" onClick={s.back}><Back /></button>
              <Buy piece={piece} />
              <Toggle label="Save" on={s.saved.includes(piece.id)} flip={() => s.save(piece.id)}><Hanger on={s.saved.includes(piece.id)} /></Toggle>
            </div>
          ) : s.look ? (
            <div className="row">
              <button className="round" data-glass="1" aria-label="Close look" onClick={s.back}><Back /></button>
              <SendLook />
              <Mix />
            </div>
          ) : (
            <div className="row">
              {s.closet && <SendPage name={person.name} />}
              {s.screen === 'feed' && !s.closet && (
                <Toggle key={person.id} label={`Follow ${person.name}`} on={s.following.includes(person.id)} flip={() => s.follow(person.id)}><Follow on={s.following.includes(person.id)} /></Toggle>
              )}
              {s.screen === 'saved' && <button className="round mine" data-glass="1" aria-label="You" onClick={() => s.turn('me')}><b data-long={s.fits?.top === 'XXL'}>{s.fits?.top ?? '?'}</b></button>}
              <Dock />
              {s.screen === 'saved' && s.saved.length > 1 && <button className="round" data-glass="1" aria-label="Wear together" onClick={s.openLook}><Form /></button>}
              {s.screen === 'index' && people.length - s.following.length > 1 && <button className="round mine" data-glass="1" aria-label="Find someone new" onClick={() => s.turn('find')}><b>or</b></button>}
              {s.screen === 'feed' && (s.closet
                ? <button className="round" data-glass="1" aria-label="Close wardrobe" onClick={s.back}><Back /></button>
                : <button className="round" data-glass="1" aria-label={`${person.name}'s wardrobe`} onClick={s.openCloset}><Closet /></button>)}
            </div>
          )}
        </footer>}
      </>}
    </main>
  )
}

/** A round control with a state: ink floods the glass when it is on. */
function Toggle({ label, on, flip, children }: { label: string; on: boolean; flip(): void; children: ReactNode }) {
  const mark = useRef<HTMLSpanElement>(null)
  return (
    <button className="round toggle" data-glass="1" aria-label={label} aria-pressed={on}
      onClick={() => { flip(); kick(mark.current, !on); navigator.vibrate?.(on ? 6 : [10, 50, 14]) }}><span ref={mark}>{children}</span></button>
  )
}

/** Sends this page to someone; a tick when it is on its way. */
function useSend(title: string) {
  const [done, setDone] = useState<'sent' | 'copied' | null>(null)
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(null), 1600); return () => clearTimeout(t) }, [done])
  return { done, send: () => { navigator.vibrate?.(8); share(title).then(setDone) } }
}
function SendPage({ name }: { name: string }) {
  const { done, send } = useSend(`${name} on Wear`)
  return <button className="round" data-glass="1" aria-label="Share" onClick={send}>{done ? <Follow on /> : <Send />}</button>
}
function SendLook() {
  const { done, send } = useSend('A look on Wear')
  return <button className="send" data-glass="1" onClick={send}><span>{done ? <Follow on /> : <Send />}{done === 'copied' ? 'Copied' : done ? 'Sent' : 'Share'}</span></button>
}
/** Deals another look from what is saved. */
function Mix() {
  const shuffle = useStore(s => s.shuffle), mark = useRef<HTMLSpanElement>(null)
  return (
    <button className="round" data-glass="1" aria-label="Shuffle" onClick={() => {
      shuffle(); navigator.vibrate?.([8, 40, 8, 40, 14])
      if (!calm.matches) mark.current!.animate([{ transform: 'none' }, { transform: 'scaleY(-1.15)', offset: .5 }, { transform: 'scaleY(1)' }], { duration: 420, easing: 'cubic-bezier(.3, 1.3, .5, 1)' })
    }}><span ref={mark} style={{ transformOrigin: '50% 50%' }}><Shuffle /></span></button>
  )
}

const tabs: { to: Screen; label: string }[] = [{ to: 'index', label: 'Names' }, { to: 'feed', label: 'People' }, { to: 'saved', label: 'Saved' }]

/** The ink drop runs to the open tab, its leading edge first. */
function Dock() {
  const { screen, go, saved } = useStore()
  const at = tabs.findIndex(t => t.to === screen), was = useRef(at), way = useRef('right')
  if (was.current !== at) { way.current = at > was.current ? 'right' : 'left'; was.current = at }
  const rack = useRef<HTMLSpanElement>(null), n = useRef(saved.length)
  useEffect(() => { if (n.current !== saved.length) { kick(rack.current, saved.length > n.current); n.current = saved.length } }, [saved.length])
  return (
    <nav className="dock" data-glass="1">
      <i className="drop" data-way={way.current} style={{ '--at': at } as CSSProperties} />
      {tabs.map(({ to, label }) => (
        <button key={to} aria-label={to === 'saved' && saved.length ? `${label}, ${saved.length}` : label} aria-current={to === screen ? 'page' : undefined} onClick={() => go(to)}>
          {to === 'index' ? <Names /> : to === 'feed' ? <Fit /> : <span ref={rack}><Hanger on={saved.length > 0} /></span>}
        </button>
      ))}
    </nav>
  )
}

/** Every name, set large. Scrolling the list turns the page behind it. */
function Index() {
  const { at, person, go, following, order } = useStore()
  const [q, setQ] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const found = useMemo(() => {
    const k = q.trim().toLowerCase()
    return order.map(i => ({ p: people[i], i })).filter(({ p }) => !k || (p.name + ' ' + p.role).toLowerCase().includes(k))
  }, [q])

  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)
    if (el && list.current) list.current.scrollTop = el.offsetTop - list.current.clientHeight / 2 + el.offsetHeight / 2
  }, [])
  useEffect(() => { if (q && found[0]) person(found[0].i) }, [q])

  /** Names soften line by line as they near the search field and the dock. */
  const soften = () => {
    const box = list.current; if (!box) return
    box.querySelectorAll<HTMLElement>('[data-i]').forEach(el => {
      const y = el.offsetTop + el.offsetHeight * .4 - box.scrollTop
      const k = Math.max(0, 1 - Math.max(0, Math.min(y - 90, box.clientHeight - 110 - y)) / 110)
      const f = k > .1 ? `blur(${Math.round(k * k * 18) / 2}px)` : ''
      if (el.style.filter !== f) el.style.filter = f
    })
  }
  useEffect(() => { soften(); addEventListener('resize', soften); return () => removeEventListener('resize', soften) }, [found])

  const scrolled = () => {
    soften()
    const box = list.current!, mid = box.scrollTop + box.clientHeight / 2
    let best = at, d = 1e9
    box.querySelectorAll<HTMLElement>('[data-i]').forEach(el => {
      const e = Math.abs(el.offsetTop + el.offsetHeight / 2 - mid)
      if (e < d) { d = e; best = Number(el.dataset.i) }
    })
    if (best !== useStore.getState().at) person(best)
  }

  return (
    <section className="index">
      <label className="find" data-glass="2"><Lens />
        <input id="find" value={q} onChange={e => setQ(e.target.value)} placeholder="Search" aria-label="Search people" autoComplete="off" enterKeyHint="search"
          onKeyDown={e => { if (e.key === 'Enter' && found[0]) { person(found[0].i); go('feed') } }} /></label>
      <div className="names" ref={list} onScroll={scrolled}>
        {found.map(({ p, i }) => (
          <button key={p.id} data-i={i} aria-current={i === at} onClick={() => { person(i); go('feed') }}>
            {p.name}<small>{following.includes(p.id) ? 'Following' : p.role}</small>
          </button>
        ))}
        {!found.length && <p>No one yet</p>}
      </div>
    </section>
  )
}

/**
 * The rack marks under the pieces. The stage places them each frame and passes taps on,
 * so a scroll can start anywhere. The open buttons are for keyboards and screen readers.
 */
function Grid() {
  const { screen, at, saved, open } = useStore()
  const list = screen === 'saved' ? saved.map(id => pieceById.get(id)!) : people[at].pieces
  return <>
    <div className="sr">{list.map(p => <button key={p.id} onClick={() => open(p.id)}>{p.name}, {money(p.price)}</button>)}</div>
    <div className="marks">{list.map(p => <Pin key={p.id} id={p.id} name={p.name} on={saved.includes(p.id)}
      price={p.price}
      from={screen === 'saved' ? people.find(o => o.pieces.includes(p))?.name : undefined} />)}</div>
  </>
}

function Pin({ id, name, on, price, from }: { id: string; name: string; on: boolean; price: number; from?: string }) {
  const save = useStore(s => s.save), mark = useRef<HTMLSpanElement>(null)
  return (
    <button data-pin={id} aria-label={`Save ${name}`} aria-pressed={on}
      onClick={() => { save(id); kick(mark.current, !on); navigator.vibrate?.(on ? 6 : [10, 50, 14]) }}><span ref={mark}><Hanger on={on} /></span>{from ? <small>{from}</small> : <small className="cost">{money(price)}</small>}</button>
  )
}

/** A sum that runs to where it is going. */
function useCount(sum: number, ms: number) {
  const [n, setN] = useState(sum), from = useRef(0)
  useEffect(() => {
    const a = from.current, t0 = performance.now(); let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), v = Math.round(a + (sum - a) * (1 - (1 - k) ** 4))
      from.current = v; setN(v); if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf)
  }, [sum])
  return n
}

/** Whose clothes these are, and what they come to: a whole wardrobe, or what is saved. */
function Total() {
  const { screen, at, saved, look, fit, name } = useStore()
  const list = screen === 'saved' ? (look ? fit : saved).map(id => pieceById.get(id)!) : people[at].pieces
  const sum = list.reduce((n, p) => n + p.price, 0)
  const n = useCount(sum, 900)
  // their own, unless someone sent it
  const heading = look ? (name && fit.every(id => saved.includes(id)) ? `${name}'s look` : 'Look') : screen === 'saved' ? 'Saved' : people[at].name
  // the big name on the page shrinks into this heading
  const title = useRef<HTMLElement>(null), go = useStore(s => s.go)
  useLayoutEffect(() => {
    const el = title.current!; if (screen === 'saved' || calm.matches) return
    const from = Math.min(innerWidth - 48, innerHeight * (innerWidth < 700 ? .906 : 1)) / el.offsetWidth
    el.animate([{ transform: `scale(${from})` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.25, 1.2, .4, 1)' })
  }, [])
  return (
    <header className="head">
      <b ref={title} data-saved={screen === 'saved'} aria-hidden="true" style={{ '--n': Math.max(6.35, heading.length * .66) } as CSSProperties}>{heading}</b>
      <p className="total">{list.length ? money(n) : 'Nothing yet'}</p>
      {!list.length && !look && <button className="empty" aria-label="Find something to save" onClick={() => go('feed')}><Hanger /></button>}
    </header>
  )
}
