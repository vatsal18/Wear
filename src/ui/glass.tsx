import { useLayoutEffect, useRef, type RefObject } from 'react'
import { pour, type View } from '../stage/ice'

/** Keeps a piece of glass in a page: made once, told again whenever `on` changes. */
export function useGlass<V extends View>(host: RefObject<HTMLElement | null>, make: () => V, tell: (v: V) => void, on: unknown[]) {
  const view = useRef<V | null>(null), say = useRef(tell); say.current = tell
  useLayoutEffect(() => {
    // the letters are drawn from the typeface, so it has to be here
    let stop = () => {}, live = true
    const start = () => { if (!live || !host.current) return; const v = view.current = make(); say.current(v); stop = pour(host.current, v) }
    if (document.fonts.check('40px Chubbo')) start(); else document.fonts.load('40px Chubbo').then(start, start)
    return () => { live = false; view.current = null; stop() }
  }, [])
  useLayoutEffect(() => { if (view.current) say.current(view.current) }, on)
  return view
}
