import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store'

const calm = matchMedia('(prefers-reduced-motion: reduce)')

/**
 * The name in ink, where the glass one stands on the first page. Someone new sees it turn to glass; for everyone else
 * the letters drop away as soon as there is something to see.
 */
export function Splash({ done, loaded, failed }: { done: boolean; loaded: number; failed: boolean }) {
  const greet = useRef(!!useStore.getState().hello && useStore.getState().hello !== 'me')
  const [seen, setSeen] = useState(!greet.current), [gone, setGone] = useState(false), word = useRef<HTMLElement>(null)
  const out = done && seen
  // counted from when the page opened: it has been on screen since before this code arrived
  useEffect(() => { const t = setTimeout(() => setSeen(true), Math.max(300, 1300 - performance.now())); return () => clearTimeout(t) }, [])
  useLayoutEffect(() => {
    if (!out) return
    if (calm.matches) { setGone(true); return }
    if (greet.current) { word.current!.parentElement!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' }); const t = setTimeout(() => setGone(true), 540); return () => clearTimeout(t) }
    // the letters are thrown off, each its own way
    ;[...word.current!.children].forEach((e, i) => e.animate(
      [{ translate: '0 0', scale: '1' }, { translate: '0 14px', scale: '1.06 .88', offset: .25, easing: 'cubic-bezier(.5, 0, .9, .5)' }, { translate: `${i % 2 ? 70 : -70}vw ${i > 1 ? 80 : -80}vh`, rotate: `${i % 2 ? 50 : -50}deg` }],
      { duration: 520, delay: i * 30, easing: 'ease-out', fill: 'forwards' }))
    const t = setTimeout(() => setGone(true), 620); return () => clearTimeout(t)
  }, [out])
  if (gone) return null
  return (
    <div className="boot" data-out={out} role="status" aria-label={failed ? 'Wear could not start' : 'Wear'} onPointerDown={() => setSeen(true)}>
      <b ref={word} aria-hidden="true">{[...'wear'].map((l, i) => <i key={i} data-on={greet.current || loaded >= (i + 1) / 5}>{l}</i>)}</b>
      {failed && <p>This needs WebGL 2 and a connection. <button onClick={() => location.reload()}>Try again</button></p>}
    </div>
  )
}
