import { useState, type CSSProperties } from 'react'
import { money, people, photos, pieceById } from '../data'
import { useStore } from '../store'
import { ownerOf, today } from '../taste'
import { Flick } from './Flick'
import { Pic, useScreen, wide } from './Hello'
import necks from '../necks.json'
import { Follow } from './icons'
import { lift, Outfit, Page } from './Page'

const VIEWS = ['Closet', 'Looks', 'Following'] as const
let open: typeof VIEWS[number] = 'Closet'

/** The one holding the phone: their own closet, doors open. */
export function Me() {
  const s = useStore(), { name, turn } = s, { w, h } = useScreen(), [view, setView] = useState(open)
  const word = name || 'You', size = Math.min((w - 48) / (wide(word) + .1), h * .15, 150), top = 24 + size * 1.08, foot = 24 + Math.min(64, Math.max(48, w * .16))
  const room = h - top - 48 - foot
  return (
    <section className="me">
      <button className="self" aria-label={`${word}, change name and sizes`} onClick={() => turn('me')} style={{ fontSize: size, height: size * 1.08 }}>{word}</button>
      <div className="views" role="group" aria-label="Show">{VIEWS.map(v => <button key={v} aria-pressed={v === view} onClick={() => { open = v; setView(v); navigator.vibrate?.(6) }}>{v}</button>)}</div>
      {view === 'Closet' ? <Rail w={w} h={room} /> : view === 'Looks' ? <Looks w={w} h={room} /> : <Crowd w={w} from={top + 48} />}
    </section>
  )
}

/** What hangs, on the rail; what stands, on the floor below it. */
function Rail({ w, h }: { w: number; h: number }) {
  const { own, saved, go } = useStore(), all = [...own, ...saved.filter(id => !own.includes(id))].map(id => pieceById.get(id)!)
  const hangs = all.filter(p => ['top', 'bottom'].includes(photos[p.model].kind)), stands = all.filter(p => !hangs.includes(p)), ids = [...hangs, ...stands].map(p => p.id)
  const hook = 40, low = stands.length ? Math.min(118, h * .23) : 0, tall = h - 18 - hook - low - 20
  // one scale for everything, so a coat stays longer than a jacket; a short closet hangs larger
  const k = Math.min(tall / Math.max(560, ...hangs.map(p => photos[p.model].h)), w * (w > h ? .3 : .68) / Math.max(420, ...hangs.map(p => photos[p.model].w)))
  const lw = Math.min(150, w * .36), near = 470 * k * .62, next = 470 * k * .27
  const back = (d: number) => Math.sign(d) * (Math.min(1, Math.abs(d)) * near + Math.max(0, Math.abs(d) - 1) * next)
  return (
    <div className="rail-room" style={{ height: h }}>
      <i className="pole" aria-hidden="true" />
      {!all.length && <button className="bare" aria-label="Find something to hang" onClick={() => go('wall')} style={{ height: h }}><Wire w={Math.min(w * .62, h * .7)} /><Follow on={false} /></button>}
      {!!all.length && <Flick id="closet" n={Math.max(hangs.length, stands.length, 1)} w={w} h={h} step={Math.min(120, w * .3)} rows={[
        { key: 'h', hang: true, at: d => ({ x: back(d) }), style: { top: 0, transformOrigin: '50% 12px' }, items: hangs.map(p => {
          // by the neck or the waistband, wherever that is in the photograph
          const m = photos[p.model], [mid, half, top] = (necks as unknown as Record<string, [number, number, number]>)[p.model], W = m.w * k * (1 + 2 * m.pad), H = m.h * k * (1 + 2 * m.padY)
          return { key: p.id, node: (
            <button aria-label={p.name} onClick={e => lift(p, e.currentTarget, ids)} style={{ paddingTop: hook - top * H, translate: `${(.5 - mid) * W}px 0` } as CSSProperties}>
              <Hook legs={m.kind === 'bottom'} half={half * W} at={mid * W} /><Pic up piece={p} w={W / (1 + 2 * m.pad) + .1} h={m.h * k + .1} />
            </button>) }
        }) },
        { key: 's', at: d => ({ x: d * (lw + 14) }), style: { bottom: 16, transformOrigin: '50% 100%' }, items: stands.map(p => ({ key: p.id, node: <button aria-label={p.name} onClick={e => lift(p, e.currentTarget, ids)}><Pic up piece={p} w={lw} h={low} /></button> })) },
      ]} />}
    </div>
  )
}
/** A wire hanger inside the shoulders; trousers are held by two clips. */
const Hook = ({ half, at, legs }: { half: number; at: number; legs: boolean }) => { const r = half * .72; return (
  <svg className="hook" width="2" height="60" viewBox="0 0 2 60" style={{ left: at }} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={`M-7 14C-7 4 7 3 7 12.500 7 19 0 19 0 26v${legs ? 3 : 12}`} />
    {legs ? <><path d={`M${-r} 29H${r}`} /><path d={`M${-r} 32v14M${r} 32v14`} strokeWidth="7" /></> : <path d={`M${-half * .8} 46 0 36 ${half * .8} 46`} />}
  </svg>
) }
/** One with nothing on it. */
const Wire = ({ w }: { w: number }) => (
  <svg width={w} height={w * .52} viewBox="-100 0 200 104" fill="none" stroke="currentColor" strokeWidth="3.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M-8 14C-8 3 8 2 8 12.500 8 21 0 20 0 30v6L-92 84c-9 5-6 14 4 14H88c10 0 13-9 4-14L0 36" /></svg>
)

/** Today's look and the ones that were kept, one at a time. */
function Looks({ w, h }: { w: number; h: number }) {
  const { own, saved, order, mine, looks, openLook } = useStore(), daily = today([...own, ...saved], order, mine)
  const base = [...new Set(daily.map(ownerOf))].flatMap(p => p.pieces.filter(x => x.worn).map(x => x.id))
  const all = [{ fit: daily, tag: 'Today' }, ...looks.map(fit => ({ fit, tag: '' }))], H = h - 78, W = Math.min(w * .74, H * .74)
  return <Flick id="looks" first={0} n={all.length} w={w} h={h} step={Math.min(W, 260)} rows={[{ key: 'l', at: d => ({ x: d * W * 1.02 - Math.sign(d) * Math.min(1, Math.abs(d)) * W * .07, s: 1 - Math.min(1, Math.abs(d)) * .22 }), style: { top: 18, transformOrigin: '50% 45%' }, items: all.map(({ fit, tag }) => ({ key: tag || fit.join(), node: (
    <button className="worn" aria-label={`${tag || 'Look'}, ${money(fit.reduce((n, id) => n + pieceById.get(id)!.price, 0))}`} onClick={() => openLook(fit, tag, tag ? base : [])}><Outfit ids={fit} w={W} h={H} />{tag ? <b>{tag}</b> : <span>{money(fit.reduce((n, id) => n + pieceById.get(id)!.price, 0))}</span>}</button>
  ) })) }]} />
}

/** Everyone they follow, in what they are wearing. */
function Crowd({ w, from }: { w: number; from: number }) {
  const { following, go, person, turn } = useStore(), W = Math.min(w - 48, 860), cols = W > 640 ? Math.min(4, following.length + 1) : 2, cw = Math.min(200, (W - (cols - 1) * 22) / cols), ch = cw * 1.36
  return (
    <Page id="people" className="ours" style={{ '--from': `${from}px` } as CSSProperties}>
      <div className="lot" style={{ width: W, gridTemplateColumns: `repeat(${cols}, ${cw}px)` }}>
        {following.map(id => people.find(p => p.id === id)!).map(p => <button key={p.id} onClick={() => { go('feed'); person(people.indexOf(p)) }}><Outfit ids={p.pieces.filter(x => x.worn).map(x => x.id)} w={cw} h={ch} /><b>{p.name}</b></button>)}
        <button aria-label="Choose people" onClick={() => turn('mewho')}><span className="box plus" style={{ width: cw, height: ch }}><Follow on={false} /></span></button>
      </div>
    </Page>
  )
}
