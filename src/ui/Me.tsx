import { useRef, useState, type CSSProperties } from 'react'
import { face, money, people, photo, photos, pieceById } from '../data'
import { Shelf, type Thing } from '../stage/ice'
import { useStore } from '../store'
import { ownerOf, today } from '../taste'
import { Flick } from './Flick'
import { useGlass } from './glass'
import { useScreen, wide } from './Hello'
import { Follow } from './icons'
import { lift, Outfit, Page } from './Page'

const VIEWS = ['Closet', 'Looks', 'Following'] as const
let open: typeof VIEWS[number] = 'Closet'

/** The one holding the phone: their clothes, set in glass. */
export function Me() {
  const s = useStore(), { name, turn } = s, { w, h } = useScreen(), [view, setView] = useState(open)
  const word = name || 'You', size = Math.min((w - 48 - 84) / (wide(word) + .1), h * .11, 84), top = 24 + 72, foot = 24 + Math.min(64, Math.max(48, w * .16))
  return (
    <section className="me">
      <button className="self" aria-label={`${word}, change name and sizes`} onClick={() => turn('me')} style={{ fontSize: size }}>{word}</button>
      <button className="round mine corner" data-glass="1" aria-label="Sizes" onClick={() => turn('me')}><b>{s.fits?.top ?? '?'}</b></button>
      <div className="views" role="group" aria-label="Show">{VIEWS.map(v => <button key={v} aria-pressed={v === view} onClick={() => { open = v; setView(v); navigator.vibrate?.(6) }}>{v}</button>)}</div>
      {view === 'Closet' ? <Closet key="c" w={w} from={top + 48} /> : view === 'Looks' ? <Looks w={w} h={h - top - 48 - foot} /> : <Crowd key="f" w={w} from={top + 48} />}
    </section>
  )
}

interface Set { thing: Omit<Thing, 'x' | 'y' | 's'>; label: string; name?: string; plus?: boolean; mine?: boolean; tap(e: Element): void }
/** Glass on a page that scrolls: the things themselves are drawn behind it, the page holds what is pressed. */
function Case({ id, sets, w, from, step, part }: { id: string; sets: Set[]; w: number; from: number; step: number; part: number }) {
  const W = Math.min(w - 48, 1000), cols = W > 820 ? 5 : W > 560 ? 4 : 2, gap = 14, cell = (W - gap * (cols - 1)) / cols, tall = cell * step, top = from + 16
  const host = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null)
  const view = useGlass(host, () => { const v = new Shelf(); v.scroll = () => box.current?.scrollTop ?? 0; return v }, v => v.set(sets.map((s, i) => ({ ...s.thing, x: (w - W) / 2 + (i % cols) * (cell + gap) + cell / 2, y: top + Math.floor(i / cols) * tall + cell / 2, s: cell * part }))), [sets.map(s => s.thing.key).join(), w])
  return (
    <Page id={id} box={box} style={{ '--from': `${from}px` } as CSSProperties} className="case" back={<div className="glassy" ref={host} />}>
      <div style={{ paddingTop: top - 24, width: W, margin: '0 auto', display: 'grid', gridTemplateColumns: `repeat(${cols}, ${cell}px)`, columnGap: gap, gridAutoRows: tall }}>
        {sets.map(s => <button key={s.thing.key} aria-label={s.label} onClick={e => { view.current?.tap(s.thing.key); s.tap(e.currentTarget) }}><span className="cell" style={{ height: cell }}>{s.plus && <Follow on={false} />}{s.mine && <i><Follow on /></i>}</span>{s.name && <b>{s.name}</b>}</button>)}
      </div>
    </Page>
  )
}
const Closet = ({ w, from }: { w: number; from: number }) => {
  const { own, saved, go } = useStore(), all = [...own, ...saved.filter(id => !own.includes(id))].map(id => pieceById.get(id)!), ids = all.map(p => p.id)
  const sets: Set[] = all.map((p, i) => { const m = photos[p.model]; return { label: own.includes(p.id) ? `${p.name}, yours` : p.name, mine: own.includes(p.id), tap: e => lift(p, e.querySelector('.cell')!, ids), thing: { key: p.id, ball: false, url: photo(p.model, true), ratio: m.w * (1 + 2 * m.pad) / (m.h * (1 + 2 * m.padY)), lean: [1, -1, -1, 1][i % 4] } } })
  if (sets.length < 2) sets.push({ label: 'Find something to hang', plus: true, tap: () => go('wall'), thing: { key: '+', ball: false, lean: sets.length ? -1 : 1 } })
  return <Case id="closet" sets={sets} w={w} from={from} step={1.06} part={.82} />
}
/** Everyone they follow. */
const Crowd = ({ w, from }: { w: number; from: number }) => {
  const { following, go, person, turn } = useStore()
  return <Case id="people" w={w} from={from} step={1.32} part={.92} sets={[...following.map(id => people.find(p => p.id === id)!).map(p => ({ label: p.name, name: p.name, tap: () => { go('feed'); person(people.indexOf(p)) }, thing: { key: p.id, ball: true, url: face(p.id, 'f/') } })), { label: 'Choose people', plus: true, tap: () => turn('mewho'), thing: { key: '+', ball: true } }]} />
}

/** Today's look and the ones that were kept, one at a time. */
function Looks({ w, h }: { w: number; h: number }) {
  const { own, saved, order, mine, looks, openLook } = useStore(), daily = today([...own, ...saved], order, mine)
  const base = [...new Set(daily.map(ownerOf))].flatMap(p => p.pieces.filter(x => x.worn).map(x => x.id))
  const all = [{ fit: daily, tag: 'Today' }, ...looks.map(fit => ({ fit, tag: '' }))], H = h - 78, W = Math.min(w * .74, H * .74)
  return <Flick id="looks" first={0} n={all.length} w={w} h={h} step={Math.min(W, 260)} rows={[{ key: 'l', at: d => ({ x: d * W * 1.02 - Math.sign(d) * Math.min(1, Math.abs(d)) * W * .07, s: 1 - Math.min(1, Math.abs(d)) * .22 }), style: { top: 18, transformOrigin: '50% 45%' }, items: all.map(({ fit, tag }) => ({ key: tag || fit.join(), node: (
    <button className="worn" aria-label={`${tag || 'Look'}, ${money(fit.reduce((n, id) => n + pieceById.get(id)!.price, 0))}`} onClick={() => openLook(fit, tag, tag ? base : [])}><Outfit ids={fit} w={W} h={H} />{tag ? <b>{tag}</b> : <span>{money(fit.reduce((n, id) => n + pieceById.get(id)!.price, 0))}</span>}</button>
  ) })) }]} />
}
