import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { people, photo, photos, pieceById, type Piece } from '../data'
import { Stage } from '../stage/stage'
import { useStore } from '../store'
import { Back, Hanger } from './icons'
import { You } from './You'

/** A knockout: three pairs, then the winners meet. Like meets like: tops, shoes, legs, something small, and coats to finish. */
const RACKS: [person: string, first: string, second: string, last: string][] = [
  ['oona', 'tiger-top', 'white-headphones', 'lilac-hoodie'], ['juno', 'argyle-knit', 'straw-hat', 'green-trench'],
  ['riva', 'silver-heels', 'chain-bag', 'suede-biker'], ['dax', 'hiker-boots', 'aviators', 'flight-jacket'],
  ['tarini', 'leopard-skirt', 'knot-bag', 'red-coat'], ['kabir', 'pleated-trousers', 'ribbed-beanie', 'check-coat'],
]
const ROUNDS = 5
const bring = (rack: number, round: number) => pieceById.get(`${RACKS[rack][0]}/${RACKS[rack][Math.max(1, round - 1)]}`)!
/** Who meets in a round, given who won the ones before. */
const meet = (round: number, won: number[]): [number, number] => round < 3 ? [round * 2, round * 2 + 1] : round === 3 ? [won[0], won[1]] : [won[3], won[2]]
const owner = (rack: number) => people.findIndex(p => p.id === RACKS[rack][0])
export const calm = matchMedia('(prefers-reduced-motion: reduce)')
const middle = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } }

export function useScreen() {
  const [s, set] = useState({ w: innerWidth, h: innerHeight })
  // a keyboard over the page is not a smaller page
  useEffect(() => { const f = () => { if (innerWidth > 1 && document.activeElement?.tagName !== 'INPUT') set({ w: innerWidth, h: innerHeight }) }; addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  return s
}

/** How wide a word is in the big letters, for every px of their size. */
export const wide = (t: string) => { const g = document.createElement('canvas').getContext('2d')!; g.font = '100px Basteleur, serif'; return g.measureText(t).width / 100 }

/** A garment as large as its place allows; long ones lie down where the place is wide. */
export function Pic({ piece, w, h, lean = 0 }: { piece: Piece; w: number; h: number; lean?: number }) {
  const m = photos[piece.model], lying = m.h > m.w * 1.6 && w > h * .95, r = lying ? (lean < 0 ? -78 : 78) : lean
  const c = Math.abs(Math.cos(r * Math.PI / 180)), s = Math.abs(Math.sin(r * Math.PI / 180))
  const k = Math.min(w / (m.w * c + m.h * s), h / (m.w * s + m.h * c)), W = m.w * k * (1 + 2 * m.pad), H = m.h * k * (1 + 2 * m.padY)
  return <span className="pic" style={{ width: W, height: H, rotate: `${r}deg` }}>
    <img src={photo(piece.model, true)} alt="" draggable={false} /><img src={photo(piece.model)} alt="" draggable={false} fetchPriority="high" />
  </span>
}

/**
 * Who are you, then a game. It asks one thing five times: this, or that? Whoever's clothes win go on to meet each other,
 * so the one left is picked more than anyone, or beat them face to face. They are followed, and what was picked is saved.
 */
export function Hello() {
  const hello = useStore(s => s.hello), [run, setRun] = useState(0), [leaving, setLeaving] = useState(false)
  useEffect(() => { if (hello === 'game') { setRun(n => n + 1); setLeaving(false) } }, [hello])
  if (hello === 'you' || hello === 'me') return <You key={hello} />
  if (!hello && !leaving) return null
  return <Game key={run} leave={setLeaving} />
}

function Game({ leave }: { leave(on: boolean): void }) {
  const { w, h } = useScreen(), wide = w > h
  const [wins, setWins] = useState<number[]>([]), round = Math.min(wins.length, ROUNDS - 1), pair = meet(round, wins), picks = wins.map(bring)
  const [won, setWon] = useState<0 | 1 | null>(null), match = wins.length === ROUNDS ? wins[ROUNDS - 1] : null
  const lifts = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)], rail = useRef<HTMLDivElement>(null)
  const drag = useRef<{ side: 0 | 1; x: number; y: number; far: number } | null>(null), busy = useRef(false), timers = useRef<number[]>([])
  const later = (f: () => void, ms: number) => { timers.current.push(window.setTimeout(f, ms)) }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // whatever could come next is fetched while this one is being decided
  useEffect(() => { const n = round + 1; if (n < ROUNDS) for (const r of n < 3 ? meet(n, []) : n === 3 ? [wins[0], ...meet(1, []), ...pair] : [...pair, wins[2]]) if (r !== undefined) new Image().src = photo(bring(r, n).model) }, [round])

  const choose = (side: 0 | 1) => {
    if (busy.current) return
    busy.current = true; navigator.vibrate?.([10, 40, 16]); setWon(side)
    const rack = pair[side], next = () => { busy.current = false; setWon(null); setWins([...wins, rack]) }
    if (round + 1 === ROUNDS) Stage.now?.fetch(owner(rack))
    const a = lifts[side].current!, b = lifts[1 - side].current!, slot = rail.current?.children[round]
    if (calm.matches || !slot) { later(next, 700); return }
    const at = getComputedStyle(a).translate, me = middle(a), to = middle(slot), away = side ? -1 : 1
    a.style.translate = b.style.translate = ''
    const from = at === 'none' ? '0px 0px' : at
    b.animate([{ translate: '0px 0px', rotate: '0deg' }, { translate: wide ? `${-away * -70}vw 20vh` : `${away * 115}vw ${away * 12}vh`, rotate: `${away * 40}deg` }], { duration: 420, easing: 'cubic-bezier(.5, -.3, .9, .6)', fill: 'forwards' })
    a.animate([{ translate: from, scale: 1 }, { translate: '0px 0px', scale: 1.09 }], { duration: 420, easing: 'cubic-bezier(.3, 1.9, .5, 1)', fill: 'forwards' })
    later(() => {
      const x = to.x - me.x + (parseFloat(from) || 0), y = to.y - me.y + (parseFloat(from.split(' ')[1]) || 0)
      a.animate([{ translate: '0px 0px', scale: 1.09, rotate: '0deg' }, { translate: `${x * .3}px ${y * .2 - 30}px`, scale: .8, rotate: '-6deg', offset: .35 }, { translate: `${x}px ${y}px`, scale: .1, rotate: '0deg' }], { duration: 400, easing: 'cubic-bezier(.5, 0, .7, .6)', fill: 'forwards' })
      later(next, 380)
    }, 660)
  }

  const down = (side: 0 | 1) => (e: PointerEvent) => { if (!busy.current) { drag.current = { side, x: e.clientX, y: e.clientY, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId) } }
  const move = (e: PointerEvent) => {
    const d = drag.current; if (!d || busy.current) return
    const x = e.clientX - d.x, y = e.clientY - d.y; d.far = Math.hypot(x, y)
    // the one held comes along; the other backs away from it
    lifts[d.side].current!.style.translate = `${x * .8}px ${y * .8}px`; lifts[1 - d.side].current!.style.translate = `${-x * .18}px ${-y * .18}px`
  }
  const up = (e: PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d || busy.current) return
    if (e.type === 'pointerup' && (d.far < 9 || d.far > 60)) return choose(d.side)
    for (const l of lifts) { const s = l.current!, was = s.style.translate; s.style.translate = ''; if (was) s.animate([{ translate: was }, { translate: '0px 0px' }], { duration: 500, easing: 'cubic-bezier(.3, 1.7, .5, 1)' }) }
  }

  if (match !== null) return <Reveal rack={match} picks={picks} w={w} h={h} leave={leave} />
  // two places, the word between them, and the rail below
  const band = wide ? w * .24 : Math.min(w * .25, h * .15), foot = 84, W = wide ? (w - 48 - band) / 2 : Math.min(w - 48, 620), H = wide ? h - foot - 60 : (h - foot - 24 - band) / 2
  return (
    <section className="hello" data-wide={wide}>
      <div className="duel">
        {([0, 1] as const).map(side => (
          <Side key={`${round}${side}`} side={side} lift={lifts[side]} wide={wide}>
            <button aria-label={bring(pair[side], round).name} onPointerDown={down(side)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              onClick={e => { if (!e.detail) choose(side) }}>
              <span className="lift" ref={lifts[side]}><span className="rock" data-side={side}><Pic piece={bring(pair[side], round)} w={W} h={H} lean={side ? 4 : -4} /></span></span>
            </button>
          </Side>
        ))}
        <b className="word" key={won === null ? round : 'won'} data-won={won !== null} aria-live="polite" style={{ height: wide ? undefined : band, width: wide ? band : undefined }}>
          {won === null ? 'or' : `${people[owner(pair[won])].name}'s`}
        </b>
      </div>
      <div className="rail">
        <div ref={rail} role="img" aria-label={`${picks.length} of ${ROUNDS}`}>
          {Array.from({ length: ROUNDS }, (_, i) => <i key={i} data-on={!!picks[i]}>{picks[i] ? <Pic piece={picks[i]} w={44} h={44} /> : <Hanger />}</i>)}
        </div>
        <button aria-label="Skip" onClick={() => useStore.getState().back()}><Back /></button>
      </div>
    </section>
  )
}

/** Comes in from its own side and bumps into the other. */
function Side({ side, lift, wide, children }: { side: 0 | 1; lift: RefObject<HTMLSpanElement | null>; wide: boolean; children: ReactNode }) {
  useLayoutEffect(() => {
    if (calm.matches) return
    const d = side ? 1 : -1, off = wide ? `${d * 60}vw 0px` : `${d * 110}vw ${d * 14}vh`
    lift.current?.animate([{ translate: off, rotate: `${d * 34}deg` }, { translate: wide ? `${-d * 16}px 0px` : `0px ${-d * 16}px`, rotate: `${-d * 3}deg`, offset: .62, easing: 'cubic-bezier(.4, 0, .3, 1)' }, { translate: '0px 0px', rotate: '0deg' }], { duration: 640, easing: 'cubic-bezier(.2, .7, .3, 1)' })
  }, [])
  return children
}

/** Where the five picks lie around the name, in parts of the screen. */
const AROUND = [[.26, .17, -7], [.5, .87, 0], [.17, .74, -9], [.83, .74, 8], [.75, .16, 6]]

/** The names run past and stop at the one whose taste it is; then the page is theirs. */
function Reveal({ rack, picks, w, h, leave }: { rack: number; picks: Piece[]; w: number; h: number; leave(on: boolean): void }) {
  const at = owner(rack), name = people[at].name, me = useStore(s => s.name), so = me ? `${me}'s so` : "You're so", person = people[at].id, reel = useRef<HTMLSpanElement>(null), box = useRef<HTMLElement>(null)
  const [out, setOut] = useState(false), size = Math.min((w - 48) / 3.75, h * .2, 220), line = size * 1.24
  // what is theirs lies at the top
  const mine = picks.filter(p => p.id.startsWith(person + '/')), rest = picks.filter(p => !mine.includes(p)), lie = [mine[0], ...rest.slice(0, 1), ...mine.slice(2), ...rest.slice(1), mine[1]]
  // names in passing, each once more, and theirs last
  const run = useRef([...people, ...people].map(p => p.name).filter((n, i) => i < people.length || n !== name).concat(name)).current

  useLayoutEffect(() => {
    if (!calm.matches) {
      reel.current!.animate([{ transform: 'translateY(0px)' }, { transform: `translateY(${-line * (run.length - 1) - line * .09}px)`, offset: .9, easing: 'ease-in-out' }, { transform: `translateY(${-line * (run.length - 1)}px)` }], { duration: 1900, easing: 'cubic-bezier(.25, .35, .12, 1)' })
      box.current!.querySelectorAll('.around').forEach((e, i) => {
        const m = middle(e), x = 24 + 22 + i * Math.min(54, (w - 48 - 60) / ROUNDS)
        e.animate([{ translate: `${x - m.x}px ${h - 46 - m.y}px`, scale: .16, rotate: '0deg' }, { translate: '0px 0px', scale: 1 }], { duration: 760, delay: i * 60, easing: 'cubic-bezier(.3, 1.35, .45, 1)', fill: 'backwards' })
      })
    }
    const go = () => {
      const stage = Stage.now; leave(true); setOut(true); if (stage && !calm.matches) stage.aloft = true
      useStore.getState().pick(at, picks.map(p => p.id)); navigator.vibrate?.([12, 40, 18])
      const end = () => { if (stage) stage.aloft = false; leave(false) }
      if (!stage || calm.matches) { end(); return }
      requestAnimationFrame(() => {
        // the name goes up to where it stands on the page
        const g = document.createElement('canvas').getContext('2d')!; g.font = `${size}px Basteleur`
        const m = g.measureText(name), r = reel.current!.parentElement!.getBoundingClientRect(), t = stage.place(at)
        const base = r.top + (line - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
        const y = base + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2, k = t.w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)
        const n = reel.current!.parentElement!; n.style.transformOrigin = `50% ${y - r.top}px`; n.style.overflow = 'visible'
        n.animate([{ transform: 'none' }, { transform: `translateY(${t.y - y}px) scale(${k})` }], { duration: 620, easing: 'cubic-bezier(.6, 0, .2, 1)', fill: 'forwards' })
        // and the picks go where they are kept
        const to = document.querySelector('nav [aria-label^="Saved"]'), d = to ? middle(to) : { x: w * .6, y: h - 56 }
        box.current!.querySelectorAll('.around').forEach((e, i) => { const c = middle(e); e.animate([{ translate: '0px 0px', scale: 1 }, { translate: `${d.x - c.x}px ${d.y - c.y}px`, scale: .05, rotate: '20deg' }], { duration: 460, delay: i * 50, easing: 'cubic-bezier(.6, 0, .8, .5)', fill: 'forwards' }) })
      })
      b = window.setTimeout(end, 660)
    }
    let b = 0; const a = window.setTimeout(go, calm.matches ? 1600 : 2750)
    return () => { clearTimeout(a); clearTimeout(b); if (Stage.now) Stage.now.aloft = false }
  }, [])

  return (
    <section className="hello reveal" data-out={out} ref={box} aria-live="polite">
      {lie.map((p, i) => <span className="around" key={i} style={{ left: `${AROUND[i][0] * 100}%`, top: `${AROUND[i][1] * 100}%` }}><Pic piece={p} w={Math.min(w * (i === 1 ? .34 : i > 1 && i < 4 ? .3 : .42), 330)} h={h * (i === 1 ? .16 : .26)} lean={AROUND[i][2]} /></span>)}
      <div className="so">
        <b style={{ fontSize: Math.min((w - 48) / Math.max(5.2, wide(so)), h * .1, 110) }}>{so}</b>
        <span className="reel" style={{ height: line, fontSize: size, lineHeight: `${line}px` }} aria-label={name}>
          <span ref={reel} style={{ transform: `translateY(${-line * (run.length - 1)}px)` }} aria-hidden="true">{run.map((n, i) => <span key={i} style={{ visibility: out && i < run.length - 1 ? 'hidden' : undefined }}>{n}</span>)}</span>
        </span>
      </div>
    </section>
  )
}
