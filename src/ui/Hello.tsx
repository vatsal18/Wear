import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { cloths, people, photo, photos, pieceById, weave } from '../data'
import { Stage } from '../stage/stage'
import { useStore } from '../store'

const calm = matchMedia('(prefers-reduced-motion: reduce)')
interface Leave { i: number; top: number; height: number; to: { x: number; y: number; w: number; r: number } }

/**
 * The first page: six bolts of cloth, close enough to touch, one for each person. A thumb spreads them;
 * a tap steps back from the cloth until it is a garment, and the rest of the outfit comes to it.
 */
export function Hello() {
  const { hello, pick } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(0), [leave, setLeave] = useState<Leave | null>(null)
  const touched = useRef(false), from = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  // left alone, the bolts take turns
  useEffect(() => {
    if (!hello) return
    touched.current = false; setOpen(0)
    if (calm.matches) return
    const t = setInterval(() => { if (!touched.current && !document.hidden) setOpen(i => (i + 1) % cloths.length) }, 1700)
    return () => clearInterval(t)
  }, [hello])

  const over = (y: number) => [...box.current!.querySelectorAll('button')].findIndex(b => { const r = b.getBoundingClientRect(); return y >= r.top && y < r.bottom })
  const spread = (i: number) => { touched.current = true; if (i >= 0 && i !== open) { setOpen(i); navigator.vibrate?.(5) } }
  const down = (e: PointerEvent) => { from.current = { x: e.clientX, y: e.clientY, moved: false } }
  const move = (e: PointerEvent) => {
    const f = from.current
    if (f && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 9) f.moved = true
    if (f?.moved || (!f && e.pointerType === 'mouse')) spread(over(e.clientY))
  }
  const choose = (i: number) => {
    // a thumb that travelled was only looking
    if (from.current?.moved) { from.current = null; return }
    touched.current = true; navigator.vibrate?.([12, 40, 18])
    const id = cloths[i].id, stage = Stage.now
    if (!stage || calm.matches) { pick(i, id); return }
    const r = box.current!.querySelectorAll('button')[i].getBoundingClientRect()
    setOpen(i); setLeave({ i, top: r.top, height: r.height, to: stage.rest(i, id) }); pick(i, id)
  }

  if (!hello && !leave) return null
  return (
    <section className="hello" data-leave={!!leave} ref={box}>
      <b aria-hidden="true">Wear who?</b>
      <div className="bolts" onPointerDown={down} onPointerMove={move} onPointerCancel={() => { from.current = null }}>
        {cloths.map(({ id }, i) => (
          <button key={id} aria-label={people[i].name} data-open={i === open} style={{ '--i': i, '--way': i % 2 ? 1 : -1 } as CSSProperties}
            onFocus={e => { if (e.currentTarget.matches(':focus-visible')) spread(i) }} onClick={() => choose(i)}>
            {leave?.i !== i && <img src={weave(pieceById.get(id)!.model)} alt="" draggable={false} fetchPriority="high" />}
            <span>{people[i].name}</span>
          </button>
        ))}
      </div>
      {leave && <Fly {...leave} done={() => setLeave(null)} />}
    </section>
  )
}

/** Steps back from the cloth to the garment it is part of, down to where that garment lies on the page. */
function Fly({ i, top, height, to, done }: Leave & { done(): void }) {
  const win = useRef<HTMLDivElement>(null), piece = useRef<HTMLDivElement>(null), close = useRef<HTMLImageElement>(null)
  const { id, x, y, w } = cloths[i], model = pieceById.get(id)!.model, m = photos[model]
  const ratio = m.h * (1 + 2 * m.padY) / (m.w * (1 + 2 * m.pad))
  useLayoutEffect(() => {
    const k = innerWidth / w / to.w, time = 980, easing = 'cubic-bezier(.62, 0, .16, 1)'
    // the same thread stays under the eye: the part shown on the bolt starts exactly where it was
    const dx = innerWidth / 2 - (x - .5) * to.w * k - to.x, dy = top + height / 2 - (y - .5) * to.w * ratio * k - to.y
    piece.current!.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: `rotate(${to.r}rad)` }], { duration: time, easing, fill: 'both' })
    close.current!.animate([{ opacity: 1 }, { opacity: 1, offset: .16 }, { opacity: 0, offset: .4 }, { opacity: 0 }], { duration: time, fill: 'both' })
    win.current!.animate([{ clipPath: `inset(${top}px 0 ${innerHeight - top - height}px)` }, { clipPath: 'inset(0 0 0)' }], { duration: time * .5, easing: 'cubic-bezier(.5, 0, .2, 1)', fill: 'both' })
    win.current!.animate([{ opacity: 1 }, { opacity: 0 }], { delay: time, duration: 160, fill: 'forwards' })
    const land = () => { if (Stage.now?.aloft === id) Stage.now.aloft = null }
    if (Stage.now) Stage.now.aloft = id
    const a = setTimeout(land, time - 40), t = setTimeout(done, time + 170); return () => { land(); clearTimeout(a); clearTimeout(t) }
  }, [])
  return (
    <div className="fly" ref={win}>
      <div ref={piece} style={{ left: to.x - to.w / 2, top: to.y - to.w * ratio / 2, width: to.w, height: to.w * ratio }}>
        <img src={photo(model, true)} alt="" />
        <img src={photo(model)} alt="" />
        <img ref={close} src={weave(model)} alt="" style={{ width: `${w * 100}%`, left: `${(x - w / 2) * 100}%`, top: `${y * 100}%`, translate: '0 -50%' }} />
      </div>
    </div>
  )
}
