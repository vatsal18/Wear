import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { money, photo, photos } from '../data'
import { useStore } from '../store'
import { byColour, colour, find, KINDS, ownerOf } from '../taste'
import { Mark } from './App'
import { useScreen } from './Hello'
import { Lens } from './icons'
import { forget, lift, Page } from './Page'

/** What was asked for stays, so a piece can be opened and put back. */
const asked = { q: '', kind: '' }

/** Every garment there is, by colour. The threads at the side are those colours: run a thumb down them to get there. */
export function Wall() {
  const { saved, own } = useStore(), [q, setQ] = useState(asked.q), [kind, setKind] = useState(asked.kind)
  const { w, h } = useScreen(), box = useRef<HTMLDivElement>(null), threads = useRef<HTMLDivElement>(null)
  const list = useMemo(() => find(q, kind), [q, kind]), ids = list.map(p => p.id)
  const W = Math.min(w - 48, 1100) - 34, cols = W > 900 ? 6 : W > 560 ? 5 : 3, cell = (W - (cols - 1) * 16) / cols, tall = cell * 1.24
  const high = Math.max(120, h - 172 - 150)

  const ask = (nq: string, nk: string) => { asked.q = nq; asked.kind = nk; setQ(nq); setKind(nk); forget('wall'); box.current?.scrollTo(0, 0) }
  /** The threads near the clothes on screen stick out. */
  const comb = (e: HTMLElement) => {
    const t = threads.current; if (!t) return
    const from = e.scrollTop / Math.max(1, e.scrollHeight), to = (e.scrollTop + e.clientHeight) / Math.max(1, e.scrollHeight), n = t.children.length
    t.parentElement!.hidden = e.scrollHeight < e.clientHeight * 1.4
    for (let i = 0; i < n; i++) { const y = (i + .5) / n, d = Math.max(0, from - y, y - to); (t.children[i] as HTMLElement).style.scale = `${Math.max(.42, 1 - d * 6).toFixed(2)} 1` }
  }
  const pull = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId); else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = threads.current!.getBoundingClientRect(), b = box.current!, y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), was = b.scrollTop
    b.scrollTop = y * b.scrollHeight - b.clientHeight / 2
    if (Math.abs(b.scrollTop - was) > 60) navigator.vibrate?.(4)
  }
  return (
    <Page id="wall" className="wall" box={box} scrolled={comb} head={<>
      <label className="find" data-glass="2"><Lens /><input value={q} onChange={e => ask(e.target.value, kind)} placeholder="Black boots" aria-label="Search clothes" autoComplete="off" enterKeyHint="search" onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
      <div className="kinds" role="group" aria-label="Kind">{Object.entries(KINDS).map(([name, k]) => <button key={name} aria-pressed={kind === k} onClick={e => { ask(q, k); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }}>{name}</button>)}</div>
      <div className="threads" aria-hidden="true" style={{ height: high }} onPointerDown={pull} onPointerMove={pull}><div ref={threads}>{(list.length ? list : byColour).map(p => <i key={p.id} style={{ background: colour(p) }} />)}</div></div>
    </>}>
      <div className="cloths" style={{ width: W, gridTemplateColumns: `repeat(${cols}, ${cell}px)` }}>
        {list.map(p => { const m = photos[p.model], k = Math.min(cell / m.w, tall / m.h) * (m.kind === 'top' || m.kind === 'bottom' ? 1 : .92); return (
          <div key={p.id}>
            <button aria-label={`${p.name}, ${ownerOf(p.id).name}`} style={{ height: tall }} onClick={e => lift(p, e.currentTarget, ids)}><img src={photo(p.model, true)} alt="" draggable={false} style={{ width: m.w * k * (1 + 2 * m.pad), height: m.h * k * (1 + 2 * m.padY) }} /></button>
            <Mark id={p.id} name={p.name} on={saved.includes(p.id)} own={own.includes(p.id)}>{money(p.price)}</Mark>
          </div>
        ) })}
        {!list.length && <p>Nothing like that</p>}
      </div>
    </Page>
  )
}
