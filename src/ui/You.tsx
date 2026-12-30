import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { fitsFor, photos, pieceById, type Sex, sizes, type Fits } from '../data'
import { useStore } from '../store'
import { For, SEXES } from './For'
import { calm, Pic, useScreen, wide } from './Hello'
import { Back, Follow } from './icons'

const TRY: { of: keyof Fits; on: Record<Sex, string>; label: string; tall: number; unit?: string }[] = [
  { of: 'top', on: { women: 'riva/leopard-shirt', men: 'kabir/camel-knit', both: 'oona/sunny-knit' }, label: 'Top size', tall: .31 },
  { of: 'bottom', on: { women: 'tarini/flared-jeans', men: 'dax/dark-jeans', both: 'oona/wide-jeans' }, label: 'Waist', tall: .43 },
  { of: 'shoe', on: { women: 'oona/rose-runners', men: 'kabir/chelsea-boots', both: 'juno/work-boots' }, label: 'Shoe size, UK', tall: .26, unit: 'UK' },
]

/** Who are you: a name in the letters everyone here gets, and a real garment to slide along the sizes until it fits. */
export function You() {
  const { name: was, fits: had, sex: asked, tell, hello, turn, back, leave, reset } = useStore(), me = hello.startsWith('me')
  const [name, setName] = useState(was), [sex, setSex] = useState<Sex | ''>(asked), on = sex || 'both'
  // sizes nobody touched are only a guess, and a guess follows the clothes
  const [mine, setMine] = useState<Partial<Fits>>(had ?? {}), fits = fitsFor(on, mine)
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3200); return () => clearTimeout(t) }, [sure])
  const { w, h } = useScreen(), page = useRef<HTMLElement>(null), going = useRef(false)
  const size = Math.min((w - 52) / Math.max(3.6, wide(name || 'Name') + .1), h * .13, 120), line = Math.min(w * .3, h * .15, 144)
  // three rows share what is left; on a wide screen they stay in reach of one hand
  const W = Math.min(w - 48, 560), room = h - 24 - line - 104 - 3 * 52 - (me ? 44 : 0)

  const go = (keep: boolean) => {
    if (going.current) return
    going.current = true; navigator.vibrate?.(keep ? [10, 40, 16] : 6)
    const end = () => keep ? tell({ name: name.trim(), fits, sex }) : me ? back() : leave()
    if (calm.matches || !keep) return end()
    // everything tried on is thrown up and out
    page.current!.querySelectorAll('.on').forEach((e, i) => e.animate([{ translate: '0 0' }, { translate: '0 12px', offset: .3, easing: 'cubic-bezier(.5, 0, .9, .5)' }, { translate: '0 -110vh', rotate: `${[-20, 14, -30][i]}deg` }], { duration: 380, delay: i * 40, easing: 'ease-out', fill: 'forwards' }))
    setTimeout(end, 440)
  }

  if (hello.endsWith('for')) return <For was={sex} w={w} h={h} leave={me ? back : leave} pick={s => { setSex(s); if (!me) useStore.setState({ sex: s }); turn(me ? 'me' : 'you') }} />
  return (
    <section className="hello you" ref={page}>
      <input type="text" aria-label="Your name" placeholder="Name" value={name} maxLength={14} autoComplete="given-name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done"
        style={{ fontSize: size, height: line }} onChange={e => setName(e.target.value)} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      {TRY.map(t => {
        const all = sizes[on][t.of], i = all.indexOf(fits[t.of]), lead = t.unit ? 1 : 0, step = W / (all.length + lead), H = Math.max(24, room * t.tall), piece = pieceById.get(t.on[on])!, m = photos[piece.model]
        // as large as its row allows at the last size, two thirds of that at the first
        const k = Math.min(W * .46 / m.w, H / m.h), half = m.w * k / 2, by = .62 + .38 * i / (all.length - 1)
        const x = Math.min(W - half * by, Math.max(half * by, step * (lead + i + .5)))
        return (
          <div className="try" key={t.of} style={{ width: W, height: H + 52, '--step': `${step}px`, '--type': `${Math.min(26, W / 12.5)}px` } as CSSProperties}>
            <span className="on" style={{ transform: `translateX(${x}px) translateX(-50%)` }}><span style={{ display: 'block', transform: `scale(${by})`, transformOrigin: '50% 100%', transition: 'transform .5s cubic-bezier(.3, 1.8, .5, 1)' }}><Pic up piece={piece} w={W * .46} h={H} /></span></span>
            <ol aria-hidden="true">{t.unit && <li><span>{t.unit}</span></li>}{all.map((s, n) => <li key={s} data-on={n === i}><span>{s}</span></li>)}</ol>
            <input type="range" aria-label={t.label} aria-valuetext={fits[t.of]} min={0} max={all.length - 1} step={1} value={i} style={{ width: W - lead * step }}
              onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()}
              onChange={e => { navigator.vibrate?.(6); setMine({ ...mine, [t.of]: all[+e.target.value] }) }} />
          </div>
        )
      })}
      {me && <button className="again" data-sure={sure} onClick={() => sure ? reset() : setSure(true)}>{sure ? 'Erase everything?' : 'Start over'}</button>}
      <div className="ends">
        <button className="whose" aria-label={`Clothes for ${on}`} onClick={() => me ? turn('mefor') : back()}>{SEXES.find(s => s.sex === on)!.name}</button>
        <button className="ok" aria-label="Done" onClick={() => go(true)}><Follow on /></button>
        <button className="no" aria-label="Close" onClick={() => go(false)}><Back /></button>
      </div>
    </section>
  )
}
