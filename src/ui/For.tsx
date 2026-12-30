import { useRef } from 'react'
import { pieceById, type Sex } from '../data'
import { calm, Pic, wide } from './Hello'
import { Back } from './icons'

export const SEXES: { sex: Sex; name: string; wears: string[] }[] = [
  { sex: 'women', name: 'Women', wears: ['riva/bow-dress'] }, { sex: 'men', name: 'Men', wears: ['kabir/check-coat'] }, { sex: 'both', name: 'Both', wears: ['riva/silver-heels', 'kabir/chelsea-boots'] },
]

/** Whose clothes: it decides the sizes, what comes up in the game, and who is met first. */
export function For({ was, w, h, pick, leave }: { was: Sex | ''; w: number; h: number; pick(s: Sex): void; leave(): void }) {
  const box = useRef<HTMLDivElement>(null), going = useRef(false)
  const W = Math.min(w - 48, 620), H = (h - 24 - 84) / 3, size = Math.min(W * .5 / wide('Women'), H * .5)
  const go = (i: number) => {
    if (going.current) return
    going.current = true; navigator.vibrate?.([10, 40, 16])
    if (calm.matches) return pick(SEXES[i].sex)
    ;[...box.current!.children].forEach((e, n) => e.animate(n === i ? [{ scale: 1 }, { scale: 1.07 }] : [{ translate: '0 0' }, { translate: `${n % 2 ? -120 : 120}vw 0`, rotate: `${n % 2 ? -14 : 14}deg` }],
      { duration: 400, easing: n === i ? 'cubic-bezier(.3, 1.9, .5, 1)' : 'cubic-bezier(.5, -.3, .9, .6)', fill: 'forwards' }))
    setTimeout(() => pick(SEXES[i].sex), 430)
  }
  return (
    <section className="hello for">
      <div ref={box} role="group" aria-label="Clothes for">
        {SEXES.map((s, i) => (
          <button key={s.sex} aria-label={s.name} aria-pressed={was === s.sex} data-dim={!!was && was !== s.sex} style={{ width: W, height: H, fontSize: size }} onClick={() => go(i)}>
            <b>{s.name}</b>
            <span className="wears">{s.wears.map((id, n) => <Pic up key={id} piece={pieceById.get(id)!} w={W * (s.wears.length > 1 ? .33 : .46)} h={H - 16} lean={s.wears.length > 1 ? (n ? 6 : -8) : i ? -5 : 5} />)}</span>
          </button>
        ))}
      </div>
      <div className="ends"><button className="no" aria-label="Close" onClick={leave}><Back /></button></div>
    </section>
  )
}
