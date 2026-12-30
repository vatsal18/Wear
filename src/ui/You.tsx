import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { fitsFor, photo, photos, pieceById, type Fits, type Sex, sizes } from '../data'
import { Letters } from '../stage/ice'
import { useStore } from '../store'
import { SEXES } from './For'
import { useGlass } from './glass'
import { Pic, useScreen, wide } from './Hello'
import { Prev } from './icons'

const TRY: { of: keyof Fits; on: Record<Sex, string>; label: string }[] = [
  { of: 'top', on: { women: 'isa/trench', men: 'kabir/camel-knit', both: 'oona/sunny-knit' }, label: 'Top size' },
  { of: 'bottom', on: { women: 'blaze/flared-jeans', men: 'dax/dark-jeans', both: 'ollie/wide-jeans' }, label: 'Waist' },
  { of: 'shoe', on: { women: 'oona/rose-runners', men: 'kabir/chelsea-boots', both: 'ollie/work-boots' }, label: 'Shoe size, UK' },
]
/** What lies behind their name. */
const CLOTH: Record<Sex, string> = { women: 'riva/red-wrap', men: 'dax/chambray-shirt', both: 'oona/sunny-knit' }

/** One of a row, under a small lens that is pushed along it. */
function Scale({ all, at, label, text, set, children }: { all: readonly string[]; at: number; label: string; text: string; set(i: number): void; children?: React.ReactNode }) {
  return (
    <div className="scale" data-bare={!children}>
      {children && <span className="what">{children}</span>}
      <div style={{ '--n': all.length, '--at': at } as CSSProperties}>
        <ol aria-hidden="true">{all.map((s, n) => <li key={s} data-on={n === at} data-by={all.length < 7 ? undefined : n === at - 1 ? 'l' : n === at + 1 ? 'r' : undefined}>{s}</li>)}</ol>
        <i className="gl loupe" aria-hidden="true"><b data-long={all[at].length > 2}>{all[at]}</b></i>
        <input type="range" aria-label={label} aria-valuetext={text} min={0} max={all.length - 1} step={1} value={at}
          onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()} onChange={e => { navigator.vibrate?.(6); set(+e.target.value) }} />
      </div>
    </div>
  )
}

/** Who are you: a name that turns to glass as it is typed, and three sizes. */
export function You() {
  const { name: was, fits: had, sex: asked, tell, hello, back, reset } = useStore(), me = hello === 'me'
  const [name, setName] = useState(was), [sex, setSex] = useState<Sex | ''>(asked), on = sex || 'both'
  // sizes nobody touched are only a guess, and a guess follows the clothes
  const [mine, setMine] = useState<Partial<Fits>>(had ?? {}), fits = fitsFor(on, mine)
  const [sure, setSure] = useState(false), { w, h } = useScreen(), box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3200); return () => clearTimeout(t) }, [sure])
  const rows = 3 * 72 + (me ? 72 + 44 : 0), tall = Math.max(150, Math.min(h - rows - 24 - 112 - 24, h * .56)), word = name.trimEnd(), size = Math.min((w - 72) / Math.max(1.9, wide(word || 'Name') + .1), tall * .5, 190)
  const cloth = pieceById.get(CLOTH[on])!, m = photos[cloth.model], url = photo(cloth.model)
  useGlass(box, () => new Letters(), v => {
    const k = Math.min((tall - 20) / m.h, Math.min(w - 48, 620) / m.w), W = m.w * k * (1 + 2 * m.pad), H = m.h * k * (1 + 2 * m.padY)
    v.set(word ? [{ text: word, x: w / 2, y: tall * .53, w: size * wide(word), still: true }] : [], [{ url, x: w / 2, y: tall / 2 + 6, w: W, h: H, lean: -5 }])
  }, [word, w, h, on, size])
  return (
    <section className="hello you">
      <div className="sign" ref={box} style={{ height: tall }}>
        <input type="text" aria-label="Your name" placeholder="Name" value={name} maxLength={14} autoComplete="given-name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done"
          style={{ fontSize: size, height: size * 1.4, top: tall * .53 - size * .7 }} onChange={e => setName(e.target.value)} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </div>
      <div className="scales">
        {me && <Scale label="Clothes for" all={SEXES.map(s => s.name)} at={SEXES.findIndex(s => s.sex === on)} text={on} set={i => setSex(SEXES[i].sex)} />}
        {TRY.map(t => { const all = sizes[on][t.of], i = all.indexOf(fits[t.of]); return (
          <Scale key={t.of} label={t.label} all={all} at={i} text={fits[t.of]} set={n => setMine({ ...mine, [t.of]: all[n] })}><Pic up piece={pieceById.get(t.on[on])!} w={52} h={60} /></Scale>
        ) })}
      </div>
      {me && <button className="again" data-sure={sure} onClick={() => sure ? reset() : setSure(true)}>{sure ? 'Erase everything?' : 'Start over'}</button>}
      <div className="ends">
        <button className="gl no" aria-label="Back" onClick={back}><Prev /></button>
        <button className="ok" onClick={() => { navigator.vibrate?.([10, 40, 16]); tell({ name: name.trim(), fits, sex }) }}>{me ? 'Done' : 'Next'}</button>
      </div>
    </section>
  )
}
