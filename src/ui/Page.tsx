import { useCallback, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { photo, photos, pieceById, type Piece } from '../data'
import { arrange } from '../stage/item'
import { Stage } from '../stage/stage'
import { useStore } from '../store'

const kept: Record<string, number> = {}

/** A page that scrolls. It goes out of focus towards an edge only while there is more beyond it, and is where it was left on the way back. */
export function Page({ id, className = '', head, back, children, scrolled, box, style }: { id: string; style?: CSSProperties; className?: string; head?: ReactNode; back?: ReactNode; children: ReactNode; scrolled?(e: HTMLElement): void; box?: RefObject<HTMLDivElement | null> }) {
  const look = (e: HTMLElement) => {
    kept[id] = e.scrollTop
    const shell = e.parentElement!
    shell.dataset.up = String(e.scrollTop > 6); shell.dataset.down = String(e.scrollTop < e.scrollHeight - e.clientHeight - 6)
    scrolled?.(e)
  }
  const put = useCallback((e: HTMLDivElement | null) => {
    if (box) box.current = e
    if (!e) return
    e.scrollTop = kept[id] ?? 0; look(e)
    const seen = new ResizeObserver(() => look(e)); seen.observe(e); if (e.firstElementChild) seen.observe(e.firstElementChild)
    return () => seen.disconnect()
  }, [])
  return (
    <section className={'page ' + className} style={style}>
      {back}
      <div className="scroll" ref={put} onScroll={e => look(e.currentTarget)}><div>{children}</div></div>
      <div className="haze" data-at="top" aria-hidden="true"><i /><i /><i /></div><div className="haze" data-at="foot" aria-hidden="true"><i /><i /><i /></div>
      {head}
    </section>
  )
}
export const forget = (id: string) => { delete kept[id] }

/** Opens a piece out of the picture that was touched. */
export function lift(piece: Piece, e: Element, among?: string[]) {
  navigator.vibrate?.(8)
  Stage.now?.take(piece.id, e.querySelector('.pic, img') ?? e); useStore.getState().open(piece.id, among)
}

/** A whole outfit in a box, laid out like the ones on the stage. */
export function Outfit({ ids, w, h }: { ids: string[]; w: number; h: number }) {
  const on = ids.map(id => { const p = pieceById.get(id)!, meta = photos[p.model]; return { p, meta, w: meta.w, h: meta.h } }), spots = arrange(on, w, h)
  return (
    <span className="outfit" style={{ width: w, height: h }}>
      {on.map(i => {
        const s = spots.get(i); if (!s) return null
        const W = i.w * s.s * (1 + 2 * i.meta.pad), H = i.h * s.s * (1 + 2 * i.meta.padY)
        return <span key={i.p.id} className="pic" style={{ width: W, height: H, left: s.x - W / 2, top: s.y - H / 2, rotate: `${s.r}rad`, zIndex: s.z, '--z': s.z } as CSSProperties}>
          <img src={photo(i.p.model, true)} alt="" draggable={false} /><img src={photo(i.p.model)} alt="" draggable={false} loading="lazy" />
        </span>
      })}
    </span>
  )
}
