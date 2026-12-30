import { useRef, useState } from 'react'
import { face, people, type Sex } from '../data'
import { useStore } from '../store'
import { calm, useScreen } from './Hello'
import { Follow, Prev } from './icons'

export const SEXES: { sex: Sex; name: string }[] = [{ sex: 'women', name: 'Women' }, { sex: 'men', name: 'Men' }, { sex: 'both', name: 'Both' }]

/** Whose clothes: it decides the sizes, what comes up in the game, and who is met first. */
export function For() {
  const { sex: was, turn, back } = useStore(), { w, h } = useScreen(), [now, setNow] = useState<Sex | ''>(''), going = useRef(false)
  const wide = w > h, H = Math.min(h * (wide ? .84 : .76), wide ? 9999 : w * 1.62), mid = Math.min(w, H * 1.1)
  const pick = (sex: Sex) => {
    if (going.current) return
    going.current = true; navigator.vibrate?.([10, 40, 16]); setNow(sex)
    setTimeout(() => { useStore.setState({ sex }); turn('you') }, calm.matches ? 0 : 420)
  }
  const on = now || was
  return (
    <section className="hello duo" data-now={now || undefined}>
      <h2>Clothes for</h2>
      {SEXES.slice(0, 2).map((s, i) => { const p = people.find(p => p.id === (i ? 'dax' : 'riva'))!, k = i ? .8 : 1; return (
        <button key={s.sex} data-sex={s.sex} aria-label={s.name} aria-pressed={on === s.sex} data-dim={!!now && now !== s.sex && now !== 'both'} style={{ left: w / 2 + (i ? 0 : -mid / 2), width: mid / 2, height: H * .8, bottom: 0 }} onClick={() => pick(s.sex)}>
          <img src={face(p.id)} alt="" draggable={false} style={{ height: H * k, width: H * k * p.cut.w / p.cut.h, marginLeft: -H * k * p.cut.w / p.cut.h * p.cut.mid }} />
          <span className="gl">{on === s.sex && <Follow on />}{s.name}</span>
        </button>
      ) })}
      <div className="ends"><button className="gl no" aria-label="Back" onClick={back}><Prev /></button><button className="ok" aria-label="Both" aria-pressed={on === 'both'} onClick={() => pick('both')}>{on === 'both' && <Follow on />}Both</button></div>
    </section>
  )
}
