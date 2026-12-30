import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store'

const calm = matchMedia('(prefers-reduced-motion: reduce)')

/**
 * The name, each letter cut from another cloth. Someone new gets to see it; everyone else only for as long as
 * there is something to load, with the letters turning from ink to cloth as it comes in.
 */
export function Splash({ done, loaded, failed }: { done: boolean; loaded: number; failed: boolean }) {
  const greet = useRef(!!useStore.getState().hello && useStore.getState().hello !== 'me')
  const [seen, setSeen] = useState(!greet.current), [gone, setGone] = useState(false), word = useRef<HTMLElement>(null)
  const out = done && seen
  // counted from when the page opened: it has been on screen since before this code arrived
  useEffect(() => { const t = setTimeout(() => setSeen(true), Math.max(600, 2300 - performance.now())); return () => clearTimeout(t) }, [])
  useLayoutEffect(() => {
    if (!out) return
    if (calm.matches) { setGone(true); return }
    // the letters are thrown off, each its own way
    ;[...word.current!.children].forEach((e, i) => e.animate(
      [{ transform: 'none' }, { transform: `translate(${(1.5 - i) * 8}px, 14px) scale(1.06, .88)`, offset: .25, easing: 'cubic-bezier(.5, 0, .9, .5)' }, { transform: `translate(${(i - 1.5) * 44}vw, ${i % 2 ? 90 : -90}vh) rotate(${(i - 1.5) * 50}deg)` }],
      { duration: 520, delay: i * 30, easing: 'ease-out', fill: 'forwards' }))
    const t = setTimeout(() => setGone(true), 620); return () => clearTimeout(t)
  }, [out])
  if (gone) return null
  return (
    <div className="boot" data-out={out} role="status" aria-label={failed ? 'Wear could not start' : 'Wear'} onPointerDown={() => setSeen(true)}>
      <b ref={word} aria-hidden="true">{[...'Wear'].map((l, i) => <i key={i} data-on={greet.current || loaded >= (i + 1) / 5}>{l}</i>)}</b>
      {failed && <p>This needs WebGL 2 and a connection. <button onClick={() => location.reload()}>Try again</button></p>}
    </div>
  )
}
