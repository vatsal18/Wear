import { useRef, type PointerEvent } from 'react'
import { face, people } from '../data'
import { Letters } from '../stage/ice'
import { useStore } from '../store'
import { useScreen } from './Hello'
import { useGlass } from './glass'

const WORD = [['w', 124, 410, 190, 3.4], ['e', 281, 414, 150, -4.6], ['a', 118, 566, 158, -4], ['r', 274, 566, 132, 5.2]] as const
/** The first picture there is. */
export const door = new Promise<void>(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = i.onerror = () => ok(); if (useStore.getState().hello === 'start') i.src = face('riva'); else ok(); setTimeout(ok, 5000) })

/** The door: somebody, and the name in glass over what they wear. The letters can be pulled about. */
export function Start() {
  const turn = useStore(s => s.turn), { w, h } = useScreen(), box = useRef<HTMLElement>(null), last = useRef(0)
  const view = useGlass(box, () => new Letters(), v => {
    const u = Math.min(w / 390, h / 844), x = (n: number) => w / 2 + (n - 195) * u, c = people[0].cut, H = Math.max(800 * u, h - 32 * u)
    v.set(WORD.map(([text, X, Y, W, lean]) => ({ text, x: x(X), y: Y * u + (h - 844 * u) / 2, w: W * u, lean })), [{ url: face('riva'), x: x(197), y: h - H / 2 + 4, w: H * c.w / c.h, h: H }])
  }, [w, h])
  const move = (e: PointerEvent) => { const t = e.timeStamp; view.current?.move(e.clientX, e.clientY, Math.max(.008, (t - last.current) / 1000)); last.current = t }
  return (
    <section className="hello start" ref={box} onPointerMove={move}
      onPointerDown={e => { if ((e.target as Element).closest('button')) return; last.current = e.timeStamp; if (view.current?.grab(e.clientX, e.clientY)) { e.currentTarget.setPointerCapture(e.pointerId); navigator.vibrate?.(6) } }}
      onPointerUp={() => { const v = view.current; if (v && v.drop() < 6) v.shake() }} onPointerCancel={() => view.current?.drop()}>
      <div className="ends"><button className="ok" onClick={() => { navigator.vibrate?.(10); turn('for') }}>Start</button></div>
    </section>
  )
}
