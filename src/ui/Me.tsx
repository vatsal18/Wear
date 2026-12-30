import { useEffect, useState, type CSSProperties } from 'react'
import { cloth, money, people, pieceById } from '../data'
import { useStore } from '../store'
import { blend, today } from '../taste'
import { calm, Pic, useScreen, wide } from './Hello'
import { Follow } from './icons'
import { lift, Outfit, Page } from './Page'

/** The one holding the phone, written like the label in a garment: a name cut from their own clothes, what it is made of, what size. */
export function Me() {
  const { name, fits, own, saved, following, looks, order, mine, turn, openLook, person, go, reset } = useStore()
  const { w, h } = useScreen(), [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3200); return () => clearTimeout(t) }, [sure])
  const word = name || 'You', W = Math.min(w - 48, 860), size = Math.min(W / (wide(word) + .12), h * .24, 210)
  const cuts = [...new Set([...own, ...saved].map(id => cloth(pieceById.get(id)!.model)).filter(Boolean))]
  const parts = blend(own, saved, following), most = parts[0]?.part ?? 100
  const have = [...own, ...saved], daily = today(have, order, mine), base = people.flatMap(p => p.pieces).filter(p => daily.includes(p.id)).flatMap(p => people.find(o => o.pieces.includes(p))!.pieces.filter(x => x.worn).map(x => x.id))
  const lw = Math.min(W * .74, 330), lh = Math.min(lw * 1.42, h * .56), all = [{ fit: daily, tag: 'Today' }, ...looks.map(fit => ({ fit, tag: '' }))]
  const pw = Math.min(118, (W - 44) / 3)
  const sum = (l: string[]) => money(l.reduce((n, id) => n + pieceById.get(id)!.price, 0))

  return (
    <Page id="me" className="me">
      <button className="self" aria-label={`${word}, change name and sizes`} onClick={() => turn('me')} style={{ fontSize: size }}>
        {[...word].map((c, i) => c === ' ' ? ' ' : <b key={i} aria-hidden="true" style={cuts.length ? { '--cloth': `url(${new URL(cuts[i % cuts.length], document.baseURI)})`, '--i': i } as CSSProperties : undefined} data-cut={!!cuts.length}>{c}</b>)}
      </button>
      {!!parts.length && <ul className="made">{parts.map(p => <li key={p.at}><button aria-label={`${p.part}% ${people[p.at].name}`} style={{ fontSize: Math.min(W / 7.2, 76) * (.42 + .58 * p.part / most) }} onClick={() => { go('feed'); person(p.at) }}><span>{p.part}%</span> {people[p.at].name}</button></li>)}</ul>}
      <button className="fits" aria-label="Sizes" onClick={() => turn('me')}>{fits ? <><b>{fits.top}</b><b>{fits.bottom}</b><b>UK {fits.shoe}</b></> : <b>Sizes</b>}</button>

      <h2>Looks</h2>
      <div className="strip">{all.map(({ fit, tag }) => (
        <button key={tag || fit.join()} aria-label={`${tag || 'Look'}, ${sum(fit)}`} onClick={() => openLook(fit, tag, tag ? base : [])}><Outfit ids={fit} w={lw} h={lh} /><span><b>{tag}</b>{sum(fit)}</span></button>
      ))}</div>

      {!!own.length && <><h2>Yours<small>{sum(own)}</small></h2>
        <div className="strip">{own.map(id => { const p = pieceById.get(id)!; return <button key={id} aria-label={p.name} onClick={e => lift(p, e.currentTarget, own)}><span className="box" style={{ width: 150, height: 176 }}><Pic up piece={p} w={150} h={176} /></span></button> })}</div></>}

      <h2>People</h2>
      <div className="strip who">{following.map(id => people.find(p => p.id === id)!).map((p, i) => (
        <button key={p.id} onClick={() => { go('feed'); person(people.indexOf(p)) }}><span className="box" style={{ width: pw, height: 138 }}><Pic up piece={p.pieces[0]} w={pw - 10} h={128} lean={i % 2 ? 4 : -4} /></span><b>{p.name}</b></button>
      ))}<button aria-label="Choose people" onClick={() => turn('mewho')}><span className="box plus" style={{ width: pw, height: 138 }}><Follow on={false} /></span><b>{following.length ? 'More' : 'Choose'}</b></button></div>

      <button className="over" data-sure={sure} onClick={() => sure ? reset() : setSure(true)}>{sure ? 'Erase everything?' : 'Start over'}</button>
    </Page>
  )
}
