import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { face, people } from '../data'
import { arrangeHome } from '../match'
import { Shelf } from '../stage/ice'
import { useStore } from '../store'
import { useGlass } from './glass'
import { calm, useScreen } from './Hello'
import { Follow, Lens, Prev } from './icons'

/** Where the bubbles lie, largest first: middle and radius on a page 390 wide. */
const TALL = [[118, 170, 94], [190, 452, 86], [284, 300, 82], [98, 566, 72], [298, 142, 68], [92, 334, 68], [226, 612, 66], [312, 436, 54], [322, 578, 44]]
const WIDE = [[458, 109, 94], [169, 86, 86], [646, 115, 82], [300, 194, 72], [561, 253, 68], [165, 256, 66], [419, 283, 66], [54, 185, 54], [312, 63, 48]]

/** Who do you already love? They float about, and are there to be caught. With nobody in mind, the game finds someone. */
export function Who() {
  const { following, sex, choose, turn, back, hello } = useStore(), me = hello === 'mewho'
  const [mine, setMine] = useState(following), [q, setQ] = useState<string | null>(null), [bye, setBye] = useState(false)
  const { w, h } = useScreen(), box = useRef<HTMLElement>(null), drag = useRef<{ x: number; y: number; t: number; far: number } | null>(null)
  const k = (q ?? '').trim().toLowerCase(), order = useRef(arrangeHome([], sex || 'both').order).current
  const found = order.map(i => people[i]).filter(p => !k || (p.name + ' ' + p.role).toLowerCase().includes(k))
  const spots = useMemo(() => {
    const wide = w > h, all = wide ? WIDE : TALL, X0 = wide ? 0 : 24, W = wide ? 728 : 342, Y0 = wide ? 0 : 74, H = wide ? 350 : 604, top = q === null ? 44 : 100
    const s = Math.min((w - 48) / W, (h - 124 - top) / H, 1.5), dx = (w - W * s) / 2, dy = top + (h - 124 - top - H * s) / 2
    return all.map(([x, y, r]) => ({ x: (x - X0) * s + dx, y: (y - Y0) * s + dy, r: r * s }))
  }, [w, h, q === null])
  const view = useGlass(box, () => { const v = new Shelf(true); v.told = (key, x, y, r) => { const e = box.current?.querySelector<HTMLElement>(`[data-key="${key}"]`); if (e) e.style.transform = `translate(${(x - r).toFixed(1)}px, ${(y - r).toFixed(1)}px)` }; return v },
    v => v.set(found.map((p, i) => ({ key: p.id, ball: true, url: face(p.id, 'f/'), x: spots[i].x, y: spots[i].y, s: spots[i].r * 2 * (bye && !mine.includes(p.id) ? .05 : 1) }))), [k, spots, bye])

  const flip = (id: string) => { const on = mine.includes(id); navigator.vibrate?.(on ? 6 : [10, 40, 14]); view.current?.tap(id); setMine(on ? mine.filter(x => x !== id) : [...mine, id]) }
  const go = () => {
    if (bye) return
    if (!mine.length && !me) return turn('game')
    navigator.vibrate?.([12, 40, 18]); setBye(true); setTimeout(() => choose(mine), calm.matches ? 0 : 380)
  }
  const down = (id: string) => (e: PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); view.current?.grab(id, e.clientX, e.clientY) }
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; d.far = Math.max(d.far, Math.hypot(e.clientX - d.x, e.clientY - d.y)); if (d.far > 6) view.current?.move(e.clientX, e.clientY, Math.max(.008, (e.timeStamp - d.t) / 1000)); d.t = e.timeStamp }
  const up = (id: string) => (e: PointerEvent) => { const d = drag.current; drag.current = null; view.current?.drop(); if (d && d.far <= 6 && e.type === 'pointerup') flip(id) }
  return (
    <section className="hello who" ref={box}>
      {found.map((p, i) => { const on = mine.includes(p.id); return (
        <button key={p.id} data-key={p.id} className="ball" aria-label={p.name} aria-pressed={on} style={{ width: spots[i].r * 2, height: spots[i].r * 2, transform: `translate(${spots[i].x - spots[i].r}px, ${spots[i].y - spots[i].r}px)` }}
          onPointerDown={down(p.id)} onPointerMove={move} onPointerUp={up(p.id)} onPointerCancel={up(p.id)} onClick={e => { if (!e.detail) flip(p.id) }}><span><Follow on /><b>{p.name}</b></span></button>
      ) })}
      {!found.length && <p>Not here yet</p>}
      {q !== null && <label className="find gl"><Lens /><input type="text" autoFocus aria-label="Who do you follow" placeholder="Name" value={q} maxLength={24} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>}
      <div className="ends">
        <button className="gl no" aria-label="Back" onClick={back}><Prev /></button>
        <button className="ok" onClick={go}>{mine.length ? `Follow ${mine.length}` : me ? 'Done' : 'Surprise me'}</button>
        <button className="gl no" aria-label="Search" aria-pressed={q !== null} onClick={() => setQ(q === null ? '' : null)}><Lens /></button>
      </div>
    </section>
  )
}
