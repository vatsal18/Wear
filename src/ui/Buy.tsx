import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import { money, shopUrl, type Piece } from '../data'
import { useStore } from '../store'
import { Out } from './icons'

/** Drag to pump the piece up; at full pressure it hands over to the retailer. */
export function Buy({ piece }: { piece: Piece }) {
  const track = useRef<HTMLDivElement>(null), link = useRef<HTMLAnchorElement>(null)
  const grab = useRef<{ x: number; span: number; moved: boolean } | null>(null)
  const pass = useRef(false)
  const [p, setP] = useState(0)
  const [held, setHeld] = useState(false)
  const [nudge, setNudge] = useState(false)

  const pump = (n: number) => { setP(n); useStore.setState({ pump: n }) }
  useEffect(() => { pump(0) }, [piece.id])

  const down = (e: PointerEvent) => {
    const t = track.current!.getBoundingClientRect(), h = link.current!.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { x: e.clientX, span: t.width - h.width - 12, moved: false }
    setHeld(true)
  }
  const move = (e: PointerEvent) => {
    const g = grab.current; if (!g) return
    const n = Math.min(1, Math.max(0, (e.clientX - g.x) / g.span))
    if (n > .02) g.moved = true
    if (Math.floor(n * 8) > Math.floor(p * 8)) navigator.vibrate?.(5)
    pump(n)
  }
  const up = () => {
    const g = grab.current; if (!g) return
    grab.current = null; setHeld(false)
    if (p > .92) {
      pump(1); navigator.vibrate?.([12, 40, 18])
      pass.current = true; link.current!.click()
      setTimeout(() => pump(0), 700)
    } else {
      if (!g.moved) { setNudge(true); setTimeout(() => setNudge(false), 500) }
      pump(0)
    }
  }
  const click = (e: MouseEvent) => {
    // a tap only nudges; a full drag or the keyboard goes through
    if (pass.current || e.detail === 0) { pass.current = false; return }
    e.preventDefault()
  }

  return (
    <div className="buy" data-glass="1" ref={track} data-held={held} data-nudge={nudge} style={{ '--p': p } as CSSProperties}>
      <span className="price">{money(piece.price)}</span>
      <a ref={link} className="puck" href={shopUrl(piece)} target="_blank" rel="noopener noreferrer" draggable={false}
        aria-label={`Buy ${piece.name}, ${money(piece.price)}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setHeld(false); pump(0) }}
        onClick={click}><Out /></a>
    </div>
  )
}
