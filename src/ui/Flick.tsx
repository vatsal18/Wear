import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { Spring } from '../stage/item'
import { calm } from './Hello'

export interface Spot { x: number; s?: number }
const kept: Record<string, number> = {}

/** Things in a row that a thumb flicks through: the one in the middle is in front, the rest tuck in behind it, and all of them swing. */
export function Flick({ id, first, n, w, h, step, rows }: { id: string; first?: number; n: number; w: number; h: number; step: number
  /** Each row has its own things; `at` says where one goes that is `d` places from the middle. */
  rows: { key: string; items: { key: string; node: ReactNode }[]; at(d: number): Spot; hang?: boolean; style?: CSSProperties }[] }) {
  const box = useRef<HTMLDivElement>(null), draw = useRef(() => {}), live = useRef(rows); live.current = rows
  useLayoutEffect(() => {
    const el = box.current!, swing = new Spring(0, 60, .22); let last = el.scrollLeft, raf = 0, t0 = 0, idle = 0
    const put = () => {
      const p = n > 1 ? el.scrollLeft / step : 0; kept[id] = p
      live.current.forEach((row, r) => {
        const on = el.querySelectorAll<HTMLElement>(`[data-row="${r}"]`), q = n > 1 ? p * Math.max(0, on.length - 1) / (n - 1) : 0
        on.forEach((e, i) => {
          const d = i - q, { x, s = 1 } = row.at(d)
          e.style.transform = `translateX(${(w / 2 + x).toFixed(1)}px) translateX(-50%) rotate(${row.hang ? (swing.x * (.7 + .3 * ((i * 53) % 10) / 5)).toFixed(2) : 0}deg) scale(${s.toFixed(3)})`
          e.style.setProperty('--off', Math.min(1, Math.abs(d) * 1.6).toFixed(2)); e.style.zIndex = String(100 - Math.round(Math.abs(d) * 10))
        })
      })
    }
    const tick = (t: number) => {
      const dt = Math.min(.04, (t - (t0 || t - 16)) / 1000); t0 = t
      const v = (el.scrollLeft - last) / Math.max(dt, .008); last = el.scrollLeft
      swing.to(calm.matches ? 0 : Math.max(-13, Math.min(13, v / 95)), dt); put()
      idle = Math.abs(swing.x) + Math.abs(swing.v) < .04 && !v ? idle + 1 : 0
      raf = idle < 6 ? requestAnimationFrame(tick) : 0
    }
    const wake = () => { idle = 0; if (!raf) { t0 = 0; raf = requestAnimationFrame(tick) } }
    draw.current = put
    el.scrollLeft = Math.min(n - 1, kept[id] ?? first ?? Math.floor((n - 1) / 2)) * step; last = el.scrollLeft; put()
    // someone just opened the doors
    if (!calm.matches) { swing.x = 5; wake() }
    const wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); el.scrollLeft += e.deltaY } }
    // a mouse has no thumb: let it pull too
    let from: { x: number; s: number } | null = null, moved = false
    const down = (e: PointerEvent) => { moved = false; if (e.pointerType === 'mouse') from = { x: e.clientX, s: el.scrollLeft } }
    const move = (e: PointerEvent) => { if (!from) return; if (Math.abs(e.clientX - from.x) > 6) { moved = true; el.style.scrollSnapType = 'none' } if (moved) el.scrollLeft = from.s - (e.clientX - from.x) }
    const up = () => { if (from && moved) el.scrollTo({ left: Math.round(el.scrollLeft / step) * step, behavior: 'smooth' }); from = null; setTimeout(() => { el.style.scrollSnapType = '' }, 450) }
    const click = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false } }
    el.addEventListener('scroll', wake, { passive: true }); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); el.addEventListener('click', click, true)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('scroll', wake); el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); el.removeEventListener('click', click, true) }
  }, [id, n, w, step])
  useLayoutEffect(() => draw.current())
  return (
    <div className="flick" ref={box} style={{ height: h }}>
      <div className="hold" style={{ width: w }}>{rows.map((row, r) => row.items.map((it, i) => (
        <div key={row.key + it.key} data-row={r} className="on" style={row.style} onFocus={e => { if (e.target.matches(':focus-visible')) box.current!.scrollLeft = (row.items.length > 1 ? i * (n - 1) / (row.items.length - 1) : 0) * step }}>{it.node}</div>
      )))}</div>
      <div className="stops" style={{ width: w + (n - 1) * step }}>{Array.from({ length: n }, (_, i) => <i key={i} style={{ left: i * step, width: w }} />)}</div>
    </div>
  )
}
