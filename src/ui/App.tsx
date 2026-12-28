import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { money, people, pieceById } from '../data'
import { Stage } from '../stage/stage'
import { useStore, type Screen } from '../store'
import { Buy } from './Buy'
import { Back, Closet, Fit, Follow, Hanger, Lens, Names } from './icons'

export function App() {
  const s = useStore()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stage: Stage | undefined
    try {
      stage = new Stage(canvas.current!)
      stage.load(setLoaded).then(() => useStore.setState({ ready: true })).catch(e => { console.error(e); setFailed(true) })
    } catch (e) { console.error(e); setFailed(true) }
    return () => stage?.dispose()
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', s.dark)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', s.dark ? '#000' : '#fff')
  }, [s.dark])

  const person = people[s.at]
  const piece = s.piece ? pieceById.get(s.piece)! : null
  const figure = s.ready && s.screen === 'feed' && !piece && !s.closet

  return (
    <main>
      <canvas ref={canvas} aria-hidden="true" />
      {!s.ready && (
        <div className="boot" role="status" aria-label={failed ? 'Wear could not start' : 'Loading Wear'}>
          <b style={{ '--l': loaded } as CSSProperties} data-t="Wear">Wear</b>
          {failed && <p>This needs WebGL 2 and a connection. <button onClick={() => location.reload()}>Try again</button></p>}
        </div>
      )}

      {s.ready && <>
        <h1 className="sr" aria-live="polite">{piece ? piece.name : s.screen === 'saved' ? 'Saved' : person.name}</h1>
        {figure && <div className="sr">{person.pieces.filter(p => p.worn).map(p => <button key={p.id} onClick={() => s.open(p.id)}>{p.name}</button>)}</div>}
        {s.screen === 'index' && <Index />}
        {s.screen === 'saved' && !piece && <Total />}
        {(s.closet || s.screen === 'saved') && !piece && <Grid />}

        <footer>
          {piece ? (
            <div className="row">
              <button className="round" data-glass="1" aria-label="Close" onClick={s.back}><Back /></button>
              <Buy piece={piece} />
              <button className="round" data-glass="1" aria-label="Save" aria-pressed={s.saved.includes(piece.id)} onClick={() => { s.save(piece.id); navigator.vibrate?.(10) }}><Hanger /></button>
            </div>
          ) : (
            <div className="row">
              {s.screen === 'feed' && (
                <button className="round" data-glass="1" aria-label={`Follow ${person.name}`} aria-pressed={s.following.includes(person.id)}
                  onClick={() => { s.follow(person.id); navigator.vibrate?.(10) }}><Follow on={s.following.includes(person.id)} /></button>
              )}
              <nav className="dock" data-glass="1">
                <Tab to="feed" label="People" now={s.screen}><Fit /></Tab>
                <Tab to="index" label="Names" now={s.screen}><Names /></Tab>
                <Tab to="saved" label="Saved" now={s.screen}><Hanger /></Tab>
              </nav>
              {s.screen === 'feed' && (s.closet
                ? <button className="round" data-glass="1" aria-label="Close wardrobe" onClick={s.back}><Back /></button>
                : <button className="round" data-glass="1" aria-label={`${person.name}'s wardrobe`} onClick={s.openCloset}><Closet /></button>)}
            </div>
          )}
        </footer>
      </>}
    </main>
  )
}

function Tab({ to, label, now, children }: { to: Screen; label: string; now: Screen; children: React.ReactNode }) {
  const go = useStore(s => s.go), saved = useStore(s => s.saved.length)
  return (
    <button aria-label={to === 'saved' && saved ? `${label}, ${saved}` : label} aria-current={to === now ? 'page' : undefined}
      key={to === 'saved' ? saved : to} className={to === 'saved' && saved ? 'landed' : undefined} onClick={() => go(to)}>{children}</button>
  )
}

/** Every name, set large. Scrolling the list turns the page behind it. */
function Index() {
  const { at, person, go, following } = useStore()
  const [q, setQ] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const found = useMemo(() => {
    const k = q.trim().toLowerCase()
    return people.map((p, i) => ({ p, i })).filter(({ p }) => !k || (p.name + ' ' + p.role).toLowerCase().includes(k))
  }, [q])

  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)
    if (el && list.current) list.current.scrollTop = el.offsetTop - list.current.clientHeight / 2 + el.offsetHeight / 2
  }, [])
  useEffect(() => { if (q && found[0]) person(found[0].i) }, [q])

  const scrolled = () => {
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
        <a href="./credits.html" target="_blank" rel="noopener">Garment credits</a>
      </div>
    </section>
  )
}

/** Names for the things in the 3D grid, for keyboards and screen readers. */
function Grid() {
  const { screen, at, saved, open } = useStore()
  const list = screen === 'saved' ? saved.map(id => pieceById.get(id)!) : people[at].pieces
  return <div className="sr">{list.map(p => <button key={p.id} onClick={() => open(p.id)}>{p.name}, {money(p.price)}</button>)}</div>
}

function Total() {
  const saved = useStore(s => s.saved)
  const sum = saved.reduce((n, id) => n + pieceById.get(id)!.price, 0)
  const [n, setN] = useState(sum)
  const from = useRef(0)
  useEffect(() => {
    const a = from.current, t0 = performance.now(); let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 900), v = Math.round(a + (sum - a) * (1 - (1 - k) ** 4))
      from.current = v; setN(v); if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf)
  }, [sum])
  return <header className="total">{saved.length ? money(n) : 'Nothing saved'}</header>
}
