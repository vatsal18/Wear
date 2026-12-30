import { useRef, useState } from 'react'
import { people } from '../data'
import { arrangeHome } from '../match'
import { useStore } from '../store'
import { calm, Pic, useScreen } from './Hello'
import { Back, Follow } from './icons'

/** Who do you already love? Pick any number; with nobody in mind, or nobody found, the game finds someone. */
export function Who() {
  const { following, sex, choose, turn, leave, hello } = useStore(), me = hello === 'mewho'
  const [mine, setMine] = useState(following), [q, setQ] = useState('')
  const { w, h } = useScreen(), list = useRef<HTMLDivElement>(null), going = useRef(false)
  const k = q.trim().toLowerCase(), order = useRef(arrangeHome([], sex || 'both').order).current
  const found = order.map(i => people[i]).filter(p => !k || (p.name + ' ' + p.role).toLowerCase().includes(k))
  const line = Math.min(w * .3, h * .15, 144), W = Math.min(w - 48, 900), cols = W > 640 ? 3 : 2, H = Math.max(112, (h - 24 - line - 104 - 16) / Math.ceil(people.length / cols))

  const go = () => {
    if (going.current) return
    if (!mine.length && !me) return turn('game')
    going.current = true; navigator.vibrate?.([12, 40, 18])
    if (calm.matches) return choose(mine)
    // the ones not picked drop out, the ones picked go up to their pages
    list.current!.querySelectorAll('button').forEach((e, i) => { const on = e.getAttribute('aria-pressed') === 'true'; e.animate([{ translate: '0 0' }, { translate: on ? '0 -110vh' : '0 110vh', rotate: `${(i % 2 ? 1 : -1) * 12}deg` }], { duration: 400, delay: on ? 120 : 0, easing: 'cubic-bezier(.5, -.3, .9, .6)', fill: 'forwards' }) })
    setTimeout(() => choose(mine), 520)
  }
  return (
    <section className="hello you who">
      <input type="text" aria-label="Who do you follow" placeholder="Who?" value={q} maxLength={24} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
        style={{ height: line, fontSize: Math.min((w - 52) / Math.max(3.2, q.length * .66), h * .13, 120) }} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <div className="crowd" ref={list} style={{ gridTemplateColumns: `repeat(${cols}, ${W / cols}px)`, gridAutoRows: H, fontSize: Math.min(24, W / cols / 6.2) }}>
        {found.map((p, i) => { const on = mine.includes(p.id); return (
          <button key={p.id} aria-label={p.name} aria-pressed={on} onClick={() => { navigator.vibrate?.(on ? 6 : [10, 40, 14]); setMine(on ? mine.filter(x => x !== p.id) : [...mine, p.id]) }}>
            <span className="look"><Pic up piece={p.pieces[0]} w={W / cols - 24} h={H - 60} lean={i % 2 ? 4 : -4} /></span>
            <span className="tag"><i><Follow on={on} /></i><b>{p.name}</b></span>
          </button>
        ) })}
        {!found.length && <p>Not here yet</p>}
      </div>
      <div className="ends">
        <button className="ok" aria-label={mine.length || me ? 'Done' : undefined} data-wide={!mine.length && !me} onClick={go}>{mine.length || me ? <Follow on /> : 'Surprise me'}</button>
        <button className="no" aria-label="Close" onClick={leave}><Back /></button>
      </div>
    </section>
  )
}
