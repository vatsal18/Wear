import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import { money, shopUrl, sizeOf, type Piece } from '../data'
import { useStore } from '../store'
import { Back, Follow, Out } from './icons'

let hinted = false

/** Drag to pump the piece up; at full pressure it hands over to the retailer. */
export function Buy({ piece }: { piece: Piece }) {
  const track = useRef<HTMLDivElement>(null), link = useRef<HTMLAnchorElement>(null)
  const grab = useRef<{ x: number; span: number; moved: boolean } | null>(null)
  const pass = useRef(false)
  const [p, setP] = useState(0), size = sizeOf(piece, useStore(s => s.fits)), sex = useStore(s => s.sex)
  const [held, setHeld] = useState(false)
  const [done, setDone] = useState(false), [ask, setAsk] = useState(false)
  const { got, own } = useStore(), yours = own.includes(piece.id)

  // where the thumb is now, not where it was last drawn: a quick swipe ends before the next frame
  const now = useRef(0)
  const pump = (n: number) => { now.current = n; setP(n); useStore.setState({ pump: n }) }
  /** The handle leans out and back, turning the piece with it: this slides. */
  const lean = () => { if (grab.current) return; pump(.17); setTimeout(() => { if (!grab.current) pump(0) }, 300) }
  useEffect(() => { pump(0); setDone(false); setAsk(false) }, [piece.id])
  useEffect(() => {
    if (hinted) return
    const t = setTimeout(() => { hinted = true; lean() }, 1100); return () => clearTimeout(t)
  }, [])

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
    if (Math.floor(n * 8) > Math.floor(now.current * 8)) navigator.vibrate?.(5)
    pump(n)
  }
  const up = (e: PointerEvent) => {
    const g = grab.current; if (!g) return
    move(e); grab.current = null; setHeld(false)
    if (now.current > .92) {
      pump(1); navigator.vibrate?.([12, 40, 18])
      pass.current = true; link.current!.click()
      setDone(true)
      // the shop covers this page: the tick waits to be seen on the way back
      const rest = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', rest); setTimeout(() => { setDone(false); pump(0); if (!useStore.getState().own.includes(piece.id)) setAsk(true) }, 900) }
      document.addEventListener('visibilitychange', rest); setTimeout(rest, 400)
    } else {
      pump(0); if (!g.moved) lean()
    }
  }
  const click = (e: MouseEvent) => {
    // a tap only nudges; a full drag or the keyboard goes through
    if (pass.current || e.detail === 0) { pass.current = false; return }
    e.preventDefault()
  }

  // back from the shop: did it come home?
  if (ask) return (
    <div className="buy ask" data-glass="1" role="group" aria-label="Got it?">
      <button className="puck" aria-label="Yes, got it" onClick={() => { navigator.vibrate?.([12, 40, 18]); got(piece.id); setAsk(false) }}><Follow on /></button>
      <span className="price">Got it?</span>
      <button className="nope" aria-label="Not yet" onClick={() => setAsk(false)}><Back /></button>
    </div>
  )
  return (
    <div className="buy" data-glass="1" ref={track} data-held={held} style={{ '--p': p } as CSSProperties}>
      <span className="price">{money(piece.price)}{yours ? <small>Yours</small> : size && <small>{size}</small>}</span>
      <a ref={link} className="puck" href={shopUrl(piece, size, sex)} target="_blank" rel="noopener noreferrer" draggable={false}
        aria-label={`Buy ${piece.name}, ${money(piece.price)}${size && `, size ${size}`}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setHeld(false); pump(0) }}
        onClick={click}>{done ? <Follow on /> : <Out />}</a>
    </div>
  )
}
