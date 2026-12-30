import * as THREE from 'three'
import { people, pieceById, slot } from '../data'

/** Pages between the last one followed and the first new one: room for a word to pass by. */
const GAP = .62
const where = (i: number) => { const s = useStore.getState(), n = s.order.indexOf(i); return n + (s.mine && n >= s.mine ? GAP : 0) }
const last = () => where(useStore.getState().order.at(-1)!)
import { mixable, racked, useStore } from '../store'
import { arrange, clamp, ease, Item, lerp, Prints, Spring, type Spot } from './item'
import { MAX, passMaterial } from './glass'
import { Figure } from './figure'

/** What the strip of similar pieces takes above the dock. */
const LIKE = 78
/** Clear space at the sides of the screen, css px. Matches --edge. */
const EDGE = 24
/** A press longer than this is not a tap, ms. */
const HOLD = 460
const TURN = 6.28318

type Sign = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
/** Everything on one page: a person's clothes, or what is saved. */
class Actor {
  group = new THREE.Group()
  items: Item[] = []
  /** Where the page sits; its clothes are placed inside it. */
  x = 0; y = 0; k = 1; rail = 0; swing = new Spring(0, 70, .32)
  key = ''; spots = new Map<Item, Spot>()
  add(it: Item) { this.items.push(it); this.group.add(it.mesh) }
}

/** One flat page, measured in css px with y down. Clothes are photographs; glass bends whatever is under it. */
export class Stage {
  /** The one on screen: the first page asks it where a garment will come to rest. */
  static now: Stage | null = null
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10)
  private rt: THREE.WebGLRenderTarget
  private pass = passMaterial()
  private passScene = new THREE.Scene()
  private flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private prints = new Prints()
  private stocked = ''
  private lift = 0; private lifted = 0
  private dir = 1
  /** The wardrobe carousel: which piece is at the front, and where it is heading. */
  private wheel = new Spring(0, 95, .82); private front = 0
  /** A garment in a look pulled sideways, and the one that takes its place. */
  private swap: { out: Item; x: number; dir: number } | null = null
  private hold = 0; private held = false; private down = 0; private keep: (() => void) | null = null
  /** Gestures already found, so nobody is shown twice; and when to show one next. */
  private knows = new Set<string>(); private show = 0; private shown = 0
  private gone: string | null = null
  private tapped = 0
  private grow = new Spring(1, 130, .78)
  /** Clothes pulled sideways come along, the top ones most, and swing back. */
  private tug = new Spring(0, 110, .42); private pulled = 0
  /** A breath of air through the page, now and then. */
  private air = 0
  /** The first page is still carrying the name. */
  aloft = false; private landed = false
  private actors: Actor[] = []
  private rack = new Actor()
  private names: Sign[] = []
  private figures: Figure[] = []
  /** Someone who is followed gives a little jump. */
  private hop = new Spring(0, 190, .42)
  /** The lens over the person at home: where it is, how large, and the garment it is for. It is dragged, or sent to what is tapped. */
  private eye = { x: new Spring(0, 120, .74), y: new Spring(0, 120, .74), r: new Spring(0, 160, .62), i: 0, at: -1, held: null as null | { dx: number; dy: number }, wait: 0 }
  private tag = { x: new Spring(0, 130, .8), y: new Spring(0, 130, .8), o: new Spring(0, 120, 1) }
  private title: { id: string; mesh: Sign } | null = null
  private titleIn = new Spring(0, 140, .92)
  private pages = new Spring(0, 125, .92)
  private rackIn = new Spring(0, 140, 1)
  private shift = new Spring(0, 120, .92)
  private list = 0; private listV = 0; private listMax = 0
  private drag: null | { id: number; x: number; y: number; t: number; dx: number; dy: number; axis: '' | 'x' | 'y'; hit: Item | null; v: number; page: number; list: number } = null
  private pageDrag: number | null = null
  private last = 0; private slow = 0; private frames = 0
  private dpr = Math.min(devicePixelRatio || 1, 2.5)
  private vw = 1; private vh = 1; private bar = 64; private inner = 300
  /** Bottom of the name and total above a grid, css px. */
  private head = 110
  private edge = [new Spring(0, 90, 1), new Spring(0, 90, 1)]
  private mark: HTMLElement | null = null
  private pins = new Map<string, [number, number, number?]>()
  private press = new WeakMap<Element, Spring>()
  private glassOn = new WeakMap<Element, Spring>()
  private idle = 0
  private leaving: { it: Item; t: number } | null = null
  private wheelLock = 0
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private raf = 0
  private alive = true
  private off: (() => void)[] = []

  /** `lost` is called when the device takes the graphics memory back; the caller starts a new stage. */
  constructor(private canvas: HTMLCanvasElement, lost: () => void, lite = false) {
    if (lite) this.dpr = Math.min(this.dpr, 1.75)
    // start where this device ran well last time, and a notch above in case it was only busy
    try { const d = Number(localStorage.getItem('wear.dpr')); if (d) this.dpr = Math.min(this.dpr, d + .15) } catch { /* private mode */ }
    const gone = () => { if (this.alive) lost() }
    canvas.addEventListener('webglcontextlost', gone); this.off.push(() => canvas.removeEventListener('webglcontextlost', gone))
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.sortObjects = true
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.pass.uniforms.uScene.value = this.rt.texture
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pass); quad.frustumCulled = false
    this.passScene.add(quad)
    this.renderer.setClearColor('#fff', 1)
    this.scene.add(this.rack.group)
    this.pages.set(where(useStore.getState().at))
    this.bind()
    this.resize()
    // whatever still did not arrive is asked for again, at once when the connection returns
    const again = () => { if (!document.hidden) { this.stocked = ''; if (this.actors.length) this.supply(); this.figures.forEach(f => f.thumb()); for (const a of [...this.actors, this.rack]) for (const i of a.items) i.thumb() } }
    const timer = setInterval(again, 6000)
    addEventListener('online', again); document.addEventListener('visibilitychange', again)
    this.off.push(() => { clearInterval(timer); removeEventListener('online', again); document.removeEventListener('visibilitychange', again) })
  }

  /** Opens with the first look, reporting 0..1. The rest arrives as it is needed. */
  async load(progress: (n: number) => void) {
    await document.fonts.load('80px Chubbo', 'Wear')
    for (const p of people) {
      const a = new Actor(), f = new Figure(p); this.figures.push(f); a.group.add(f.mesh)
      for (const d of p.pieces) a.add(new Item(d, this.prints))
      this.actors.push(a); this.scene.add(a.group)
      const name = this.sign(p.name); this.names.push(name); this.scene.add(name)
    }
    this.fresh = this.sign('New'); this.scene.add(this.fresh); this.resize()
    const start = useStore.getState(), first = this.actors[start.at].items.filter(i => i.def.worn), who = this.figures[start.at]
    let done = 0
    await Promise.all([who.thumb(), ...first.map(i => i.thumb())].map(p => p.then(() => progress(++done / (first.length + 1)))))
    for (let n = 0; !who.ready; n++) {
      if (n > 240 || !this.alive) throw new Error('no clothes')
      await new Promise(go => setTimeout(go, 250)); who.thumb()
    }
    if (!this.alive) return
    this.supply()
    // then a small print of everything, so no page is ever empty
    const rest = this.actors.flatMap(a => a.items).sort((a, b) => Number(b.def.worn) - Number(a.def.worn))
    this.figures.forEach(f => f.thumb())
    ;(async () => { for (let n = 0; n < rest.length && this.alive; n += 6) await Promise.all(rest.slice(n, n + 6).map(i => i.thumb())) })()
    this.resize()
    Stage.now = this
    this.last = performance.now()
    const loop = (t: number) => {
      if (!this.alive) return
      this.raf = requestAnimationFrame(loop)
      this.frame(t)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    this.alive = false; if (Stage.now === this) Stage.now = null
    cancelAnimationFrame(this.raf); this.off.forEach(f => f())
    this.rt.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss()
  }

  /** Sharp prints for what this page and its neighbours show; small ones for the rest. */
  private supply() {
    const s = useStore.getState(), key = [s.at, s.screen, s.closet, racked(s) ? s.piece : !!s.piece, s.saved.length, s.look, s.look && s.pool, s.look && s.fit, s.hello].join()
    if (key === this.stocked) return
    this.stocked = key
    for (const id of new Set([...s.saved, ...s.look ? mixable(s) : [], ...racked(s) && s.piece ? [s.piece] : []])) if (!this.rack.items.some(i => i.def.id === id)) { const it = new Item(pieceById.get(id)!, this.prints); it.thumb(); this.rack.add(it) }
    const need: Item[] = []
    const near = s.closet || racked(s) ? [s.at] : [s.at, s.order[s.order.indexOf(s.at) + 1], s.order[s.order.indexOf(s.at) - 1]]
    // the first page brings its own pictures, and they come first
    this.figures.forEach((f, i) => { if (!s.hello && (s.screen === 'feed' || s.screen === 'index') && !s.closet && near.includes(i)) f.load(t => this.renderer.initTexture(t)); else if (!near.includes(i)) f.unload() })
    if (!s.hello) for (const i of near) for (const it of this.actors[i]?.items ?? []) if (i === s.at && (it.def.worn || s.closet || s.piece)) need.push(it)
    if (racked(s)) need.push(...this.rack.items.filter(i => (s.screen === 'saved' && s.saved.includes(i.def.id)) || i.def.id === s.piece || (s.look && s.fit.includes(i.def.id))))
    const ids = new Set(need.map(i => i.def.model))
    for (const it of [...this.actors.flatMap(a => a.items), ...this.rack.items]) if (!ids.has(it.def.model)) it.unload()
    this.prints.keep(ids)
    need.forEach(i => i.load(t => this.renderer.initTexture(t)))
  }

  /** Sharp prints of someone who is about to be on screen. */
  fetch(at: number) { this.figures[at].load(t => this.renderer.initTexture(t)); this.actors[at].items.forEach(i => { if (i.def.worn) i.load(t => this.renderer.initTexture(t)) }) }

  /** Where a name stands on its page, letters only, for the first page to set it down there. */
  place(at: number) {
    const d = this.names[at].userData
    return { w: d.w * d.ink, x: EDGE + d.w * d.ink / 2, y: this.top + d.w * d.ratio / 2 }
  }

  private sign(text: string, oneLine = false) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, pad = 8
    // balance the words over at most two lines
    const words = text.split(' ')
    let lines = [text]
    if (words.length > 1 && !oneLine) {
      let best = 1e9
      for (let i = 1; i < words.length; i++) {
        const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], n = Math.max(l[0].length, l[1].length)
        if (n < best) { best = n; lines = l }
      }
    }
    const px = lines.length > 1 ? 400 : 620
    g.font = `${px}px Chubbo`
    const m = lines.map(l => g.measureText(l)), wide = m.map(k => k.actualBoundingBoxLeft + k.actualBoundingBoxRight)
    // tails of the first line never touch the second
    const lead = Math.max(px * .99, ...m.slice(1).map((k, i) => m[i].actualBoundingBoxDescent + k.actualBoundingBoxAscent + px * .07))
    c.width = Math.ceil(Math.max(...wide)) + pad * 2
    c.height = Math.ceil(m[0].actualBoundingBoxAscent + lead * (lines.length - 1) + m[m.length - 1].actualBoundingBoxDescent) + pad * 2
    g.font = `${px}px Chubbo`; g.fillStyle = '#fff'
    lines.forEach((l, i) => g.fillText(l, (c.width - wide[i]) / 2 + m[i].actualBoundingBoxLeft, pad + m[0].actualBoundingBoxAscent + lead * i))
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, c.height / c.width),
      new THREE.MeshBasicMaterial({ map: t, color: '#000', transparent: true, depthWrite: false }))
    mesh.renderOrder = -5; mesh.userData.ratio = c.height / c.width; mesh.userData.ink = 1 - pad * 2 / c.width; mesh.userData.per = c.width / px
    return mesh
  }

  // ------------------------------------------------------------ layout

  private fresh: Sign | null = null
  private resize = () => {
    if (innerWidth < 2 || innerHeight < 2) return   // a page opened in the background has no size yet
    this.vw = innerWidth; this.vh = innerHeight
    this.inner = this.vw - EDGE * 2; this.bar = clamp(this.vw * .16, 48, 64)
    this.cam.right = this.vw; this.cam.bottom = -this.vh; this.cam.updateProjectionMatrix()
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.vw, this.vh, false)
    const w = Math.floor(this.vw * this.dpr), h = Math.floor(this.vh * this.dpr)
    this.rt.setSize(w, h)
    this.pass.uniforms.uRes.value.set(w, h); this.pass.uniforms.uDpr.value = this.dpr
    if (this.fresh) this.fresh.userData.w = Math.min(this.inner, 760, this.vh * .23 / this.fresh.userData.ratio)
    // a name is as large as the room above the person allows, and leaves the corner to the tick
    this.names.forEach((n, i) => {
      const f = this.figures[i], d = n.userData; f.place(this.vw, this.vh, this.top, this.foot)
      d.w = this.wide ? Math.min(this.vw * .34, 560) : clamp((f.y - this.top - 6) / d.ratio, 46 * d.per, Math.min(this.inner - 84, this.vh * .2 / d.ratio))
    })
  }
  private get wide() { return this.vw / this.vh > .8 }
  private get top() { return Math.max(30, this.vh * .045) }
  private get foot() { return this.vh - EDGE - this.bar }

  /** The part of the page clothes are laid out on. */
  private table() {
    const s = useStore.getState(), y = s.look ? this.head + 20 : this.top + (this.names[s.at]?.userData.w ?? 0) * (this.names[s.at]?.userData.ratio ?? 0) - 6
    const h = this.foot - 22 - y, w = Math.min(this.inner, h * .8)
    return { x: (this.vw - w) / 2, y, w, h }
  }
  private lay(a: Actor, on: Item[], w: number, h: number) {
    const key = on.map(i => i.def.id).join() + Math.round(w) + '/' + Math.round(h)
    if (a.key !== key) { a.key = key; a.spots = arrange(on, w, h) }
    return a.spots
  }

  // ------------------------------------------------------------ input

  private hit(x: number, y: number) {
    const a = this.active(), px = (x - a.x) / a.k, py = (y - a.y) / a.k
    let got: { item: Item; u: number; v: number } | null = null
    for (const i of a.items) { if (!i.mesh.visible || i.pale > .5) continue; const h = i.under(px, py); if (h.on && (!got || i.z > got.item.z)) got = { item: i, u: h.u, v: h.v } }
    if (got) return got
    // small and thin things still take a thumb that lands beside them
    let best = 34
    for (const i of a.items) { if (!i.mesh.visible || i.pale > .5 || (i.soft && !this.wheeling())) continue; const h = i.under(px, py), far = h.far - Math.max(i.w, i.h) * i.s.x * .3; if (far < best) { best = far; got = { item: i, u: .5, v: .5 } } }
    return got
  }

  private active() { const s = useStore.getState(); return racked(s) ? this.rack : this.actors[s.at] }
  /** A piece that is opened from the page around the stage is taken over from right where it lay. */
  private taken: { id: string; x: number; y: number; h: number } | null = null
  take(id: string, e: Element) { const r = e.getBoundingClientRect(); this.taken = { id, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height } }

  private bind() {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o))
    }
    on(window, 'resize', this.resize)
    on(this.canvas, 'pointerdown', e => {
      if (!this.actors.length || this.drag) return
      this.canvas.setPointerCapture(e.pointerId)
      this.mark = this.pin(e.clientX, e.clientY); this.mark?.setAttribute('data-down', '')
      const home = this.atHome(), eye = this.eye, inLens = home && Math.hypot(e.clientX - eye.x.x, e.clientY - eye.y.x) < eye.r.x + 6
      if (inLens) { eye.held = { dx: e.clientX - eye.x.x, dy: e.clientY - eye.y.x }; eye.wait = 0; eye.x.v = eye.y.v = 0; navigator.vibrate?.(6) }
      const got = this.mark || home ? null : this.hit(e.clientX, e.clientY)
      if (got) got.item.poke(got.u, got.v)
      if (got) navigator.vibrate?.(6)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, axis: '', hit: got?.item ?? null, v: 0, page: this.pages.x, list: this.list }
      this.listV = 0; this.idle = 0; this.show = 0; this.held = false
      const s = useStore.getState(), it = got?.item
      this.front = Math.round(this.wheel.x)
      if (home && (inLens || this.figures[s.at].on(e.clientX, e.clientY))) this.keep = () => { this.held = true; this.keep = null; const s = useStore.getState(), on = !s.saved.includes(s.spot); s.save(s.spot); navigator.vibrate?.(on ? [10, 50, 14] : 6) }
      else this.keep = it && !s.piece && !this.wheeling() ? () => {
        // held, not tapped: on to the rack with it, or off
        this.held = true; this.keep = null; const s = useStore.getState(); it.pressed = false; const on = !s.saved.includes(it.def.id); s.save(it.def.id); navigator.vibrate?.(on ? [10, 50, 14] : 6)
      } : null
      this.down = e.timeStamp; this.hold = window.setTimeout(() => this.keep?.(), HOLD)
    })
    on(this.canvas, 'contextmenu', e => e.preventDefault())
    on(this.canvas, 'pointermove', e => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) {
        if (!d && e.pointerType === 'mouse' && this.actors.length) this.canvas.style.cursor = this.pin(e.clientX, e.clientY) || (this.atHome() ? this.figures[useStore.getState().at].on(e.clientX, e.clientY) : this.hit(e.clientX, e.clientY)) ? 'pointer' : 'grab'
        return
      }
      const now = performance.now(), dx = e.clientX - d.x, dy = e.clientY - d.y, step = Math.max(8, now - d.t)
      if (!d.axis && Math.hypot(dx, dy) > 7) {
        d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; clearTimeout(this.hold); this.keep = null
        if (d.hit) d.hit.pressed = false
        this.mark?.removeAttribute('data-down'); this.mark = null
      }
      if (this.held) return
      if (this.eye.held && d.axis) {
        // the lens goes with the thumb, and names whatever it passes over
        const eye = this.eye, h = eye.held!, R = this.lensR, k = clamp(16 / step, .3, 1)
        eye.x.x = clamp(e.clientX - h.dx, EDGE + R * .5, this.vw - EDGE - R * .5); eye.y.x = clamp(e.clientY - h.dy, this.top + R * .5, this.foot - R * .6)
        eye.x.v = lerp(eye.x.v, (dx - d.dx) / step * 1000, k); eye.y.v = lerp(eye.y.v, (dy - d.dy) / step * 1000, k)
        const i = this.figures[useStore.getState().at].near(eye.x.x, eye.y.x); if (i !== eye.i) { eye.i = i; navigator.vibrate?.(8) }
      } else if (d.axis && this.wheeling()) {
        // along or up, whichever way the thumb goes
        const k = d.axis === 'x' ? -(dx - d.dx) / (this.vw * .4) : -(dy - d.dy) / (this.vh * .22), was = Math.round(this.wheel.x)
        this.wheel.x += k; this.wheel.v = lerp(this.wheel.v, k / step * 1000, .5)
        if (Math.round(this.wheel.x) !== was) navigator.vibrate?.(5)
      } else if (d.axis === 'x' && d.hit && this.others(d.hit).length) {
        d.v = lerp(d.v, (dx - d.dx) / step * 1000, .5)
        this.swap = { out: d.hit, x: dx, dir: Math.sign(dx) }
      } else if (d.axis === 'x') {
        this.pulled = dx
      } else if (d.axis === 'y') {
        d.v = lerp(d.v, (dy - d.dy) / step * 1000, .5)
        const s = useStore.getState()
        if (this.listing()) {
          this.list = d.list - dy
          if (this.list < 0) this.list *= .35
          else if (this.list > this.listMax) this.list = this.listMax + (this.list - this.listMax) * .35
        } else if (s.screen === 'feed' && !s.piece) {
          let p = d.page - dy / this.vh * 1.15
          const end = last()
          if (p < 0) p *= .3; else if (p > end) p = end + (p - end) * .3
          this.pageDrag = p
        } else if (s.piece) this.lift = dy * .6
      }
      d.dx = dx; d.dy = dy; d.t = now
    })
    const up = (e: PointerEvent) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      this.drag = null; this.pulled = 0
      if (d.hit) d.hit.pressed = false
      const mark = this.mark; this.mark = null; mark?.removeAttribute('data-down')
      const s = useStore.getState()
      clearTimeout(this.hold); const lens = !!this.eye.held; this.eye.held = null
      // a busy phone may deliver the whole press at once
      if (e.type === 'pointerup' && !d.axis && e.timeStamp - this.down > HOLD) this.keep?.()
      this.keep = null
      if (e.type === 'pointercancel') { this.front = Math.round(this.wheel.x); this.swap = null; this.pageDrag = null; this.lift = 0; return }
      if (this.held) { this.held = false; this.pageDrag = null; return }
      if (lens) { if (!d.axis && e.type === 'pointerup') s.open(s.spot); return }
      if (d.axis && this.wheeling()) { this.front = Math.round(this.wheel.x + clamp(this.wheel.v * .16, -2.4, 2.4)); return }
      if (d.axis === 'x' && this.swap) {
        const far = Math.abs(d.dx) > this.vw * .24 || Math.abs(d.v) > 520, w = this.swap
        if (far) { this.knows.add('swap'); const all = this.others(w.out); s.wear(all[w.dir > 0 ? 0 : all.length - 1]); navigator.vibrate?.(8) }
        else this.swap = null
        return
      }
      if (!d.axis && mark) { mark.click(); return }
      if (this.atHome() && !d.axis) {
        // what is tapped goes under the lens; tapped again, it opens
        const f = this.figures[s.at], i = f.near(d.x, d.y)
        if (f.on(d.x, d.y)) { if (i === this.eye.i && !this.eye.wait) s.open(f.worn[i].id); else this.look(i) }
        return
      }
      if (this.atHome() && d.axis === 'x') { if (Math.abs(d.dx) > 36) this.look(this.eye.i - Math.sign(d.dx)); return }
      if (!d.axis) {
        // on the carousel a piece comes to the front first
        if (d.hit && this.wheeling() && Math.abs(this.near(d.hit)) > .5) { this.front = Math.round(this.wheel.x + this.near(d.hit)); navigator.vibrate?.(6) }
        else if (d.hit && !s.piece) s.open(d.hit.def.id)
        else if (d.hit) {
          // two taps on the open piece save it
          const now = performance.now()
          if (now - this.tapped < 320) document.querySelector<HTMLElement>('.toggle[aria-label=Save][aria-pressed=false]')?.click()
          this.tapped = now
        }
        return
      }
      if (d.axis === 'y') {
        if (this.listing()) this.listV = -d.v
        else {
          const dir = Math.abs(d.dy) > this.vh * .16 || Math.abs(d.v) > 420 ? -Math.sign(d.dy) : 0
          if (this.pageDrag !== null) { this.pages.x = this.pageDrag; this.pages.v = -d.v / this.vh; this.pageDrag = null }
          if (dir && (s.piece || s.screen === 'feed')) { this.step(dir); navigator.vibrate?.(8) }
          this.lift = 0
        }
      }
    }
    on(this.canvas, 'pointerup', up); on(this.canvas, 'pointercancel', up)
    on(this.canvas, 'wheel', e => {
      e.preventDefault()
      const s = useStore.getState()
      if (this.wheeling()) {
        const now = performance.now(), k = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
        if (now > this.wheelLock && Math.abs(k) > 8) { this.wheelLock = now + 160; this.front += Math.sign(k) }
        return
      }
      if (this.atHome() && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const now = performance.now(); if (now > this.wheelLock && Math.abs(e.deltaX) > 12) { this.wheelLock = now + 420; this.look(this.eye.i + Math.sign(e.deltaX)) } return }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.tug.v -= e.deltaX * 6; return }
      if (this.listing()) { this.list = clamp(this.list + e.deltaY, 0, this.listMax); return }
      const now = performance.now()
      if (now < this.wheelLock || Math.abs(e.deltaY) < 12) return
      this.wheelLock = now + 650
      if (s.piece || s.screen === 'feed') this.step(Math.sign(e.deltaY))
    }, { passive: false })
    on(window, 'keydown', e => {
      const s = useStore.getState()
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'Escape') s.back()
      else if (s.hello) return
      else if (this.wheeling() && e.key.startsWith('Arrow')) { e.preventDefault(); this.front += e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1 }
      else if (this.atHome() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) this.look(this.eye.i + (e.key === 'ArrowRight' ? 1 : -1))
      else if (this.atHome() && e.key === 'Enter' && document.activeElement === document.body) s.open(s.spot)
      else if (e.key === 'ArrowLeft') this.tug.v -= 700
      else if (e.key === 'ArrowRight') this.tug.v += 700
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (s.piece || !racked(s))) { e.preventDefault(); this.step(e.key === 'ArrowDown' ? 1 : -1) }
    })
    this.off.push(useStore.subscribe((s, p) => {
      if (this.stocked) this.supply()
      if (s.closet !== p.closet || s.screen !== p.screen || s.look !== p.look) { this.list = 0; this.listV = 0 }
      if (s.closet && !p.closet) { this.wheel.set(-2.2); this.front = 0 }
      if (p.hello && !s.hello) { this.pages.set(where(s.at)); this.eye.at = -1 }
      // the others trade places around the one on screen
      else if (s.order !== p.order) this.pages.set(where(s.at))
      const swapped = this.swap && s.look && s.fit !== p.fit && this.rack.items.find(i => s.fit.includes(i.def.id) && !p.fit.includes(i.def.id))
      if (swapped) {
        const was = this.swap!.out
        swapped.x.set(was.x.x - this.swap!.dir * this.vw * 1.1); swapped.y.set(was.y.x); swapped.s.set(was.s.x); swapped.r.set(0)
      } else if (s.look && p.look && !s.piece && !p.piece && s.fit !== p.fit) {
        // shuffled: what changed drops in from above, and air goes through the rest
        const fresh = this.rack.items.filter(i => s.fit.includes(i.def.id) && !p.fit.includes(i.def.id)); this.air = 1
        fresh.forEach((it, n) => { it.x.set(this.vw / 2 + it.way[0] * 90); it.y.set(-this.vh * (.2 + n * .12)); it.s.set(.35); it.r.set(it.way[3] * .6) })
      }
      if (s.piece !== p.piece) {
        this.gone = s.piece ? p.piece : null
        // the next piece comes in from where the thumb is pulling it
        const it = p.piece && s.piece ? this.active().items.find(i => i.def.id === s.piece) : null
        if (it) { it.x.set(this.vw / 2); it.y.set(this.vh * (.5 + this.dir * .8)) }
      }
      const took = s.piece && !p.piece && this.taken?.id === s.piece && this.rack.items.find(i => i.def.id === s.piece), T = this.taken!
      if (took) { took.x.set(T.x); took.y.set(T.y); took.s.set(T.h / (took.h * (1 + 2 * took.meta.padY))); took.r.set(0) }
      if (s.closet !== p.closet && !s.piece) {
        // the name itself moves between the page and the heading, so it swaps in one frame
        const n = this.names[s.at]; if (n) n.material.opacity = s.closet || s.screen !== 'feed' ? 0 : 1
        if (!s.closet) this.grow.set(0)
      }
      if (s.saved.length > p.saved.length && s.piece) {
        const it = this.active().items.find(i => i.def.id === s.piece)
        if (it && s.screen !== 'saved') this.leaving = { it, t: 0 }
      }
      if (s.saved !== p.saved && !(s.piece && s.saved.length > p.saved.length)) {
        // a piece on the grid twirls onto the rack; one that is taken off shivers
        const on = s.saved.length > p.saved.length, id = on ? s.saved.find(x => !p.saved.includes(x)) : p.saved.find(x => !s.saved.includes(x))
        if (this.atHome()) this.eye.r.v += on ? 620 : -260
        const it = this.atHome() ? null : this.active().items.find(i => i.def.id === id)
        if (it) { it.r.v += on ? 3.4 : 1.6; it.s.v += on ? it.s.x * 2.6 : 0; it.y.v += on ? -260 : 60 }
      }
      if (s.at !== p.at && s.screen === 'feed') this.knows.add('page')
      if (s.following.length > p.following.length) {
        this.hop.v -= 330; this.eye.r.v += 260
      }
    }))
  }

  /** The rack mark under a finger, if any. */
  private pin(x: number, y: number) {
    if (!this.listing()) return null
    return [...document.querySelectorAll<HTMLElement>('[data-pin]')].find(el => {
      if (el.style.visibility === 'hidden') return false
      // the hanger and what is written beside it, with room for a thumb
      const b = el.firstElementChild!.getBoundingClientRect(), r = el.lastElementChild!.getBoundingClientRect().right; return x > b.left - 12 && x < r + 12 && y > b.top - 12 && y < b.bottom + 12
    }) ?? null
  }

  /** What else is saved for the same part of the body as this piece of a look. */
  private others(it: Item) {
    const s = useStore.getState(); if (!s.look || s.piece) return []
    const all = mixable(s).filter(id => slot(pieceById.get(id)!) === slot(it.def)), at = all.indexOf(it.def.id)
    return [...all.slice(at + 1), ...all.slice(0, at)]
  }

  /** A person's wardrobe goes round; what is saved lies in rows. */
  private wheeling() { const s = useStore.getState(); return s.closet && !s.piece && s.screen === 'feed' }
  /** How many places a piece is from the front, the short way round. */
  private near(it: Item) {
    const all = this.active().items, n = all.length, d = all.indexOf(it) - this.wheel.x
    return d - Math.round(d / n) * n
  }

  /** Left alone, the page shows what a thumb could do here: once or twice, until it has been done. */
  private hint(dt: number, mode: string) {
    const s = useStore.getState()
    if (this.drag || this.calm || document.hidden || mode !== 'figure' || s.hello || s.screen === 'index' || this.shown > 2) { this.show = 0; return }
    if ((this.show += dt) < 3.4) return
    this.show = -5
    const it = s.look && !this.knows.has('swap') ? this.rack.items.find(i => s.fit.includes(i.def.id) && this.others(i).length) : null
    if (it) { it.x.v += 620; this.shown++ }
    else if (s.screen === 'feed' && !this.knows.has('page')) { this.pages.v += s.at !== s.order.at(-1) ? 2.2 : -2.2; this.shown++ }
  }

  /** Next or previous, and which way things travel. */
  private step(d: number) { this.dir = d; useStore.getState().step(d) }

  private listing() { const s = useStore.getState(); return !s.piece && !s.look && (s.closet || s.screen === 'saved') }

  /** A person's own page, with nothing open on it. */
  private atHome() { const s = useStore.getState(); return s.screen === 'feed' && !s.piece && !s.closet && !s.hello }
  private get lensR() { return clamp(Math.min(this.vw * .235, this.vh * .125), 62, 112) }
  /** Sends the lens to a garment. */
  look(i: number) {
    const f = this.figures[useStore.getState().at]; if (!f) return
    this.eye.wait = 0; this.eye.i = (i + f.worn.length) % f.worn.length; navigator.vibrate?.(6)
  }
  /** Where the lens rests for a garment: over it, clear of the edges and of the dock. */
  private rest(f: Figure, i: number) {
    const p = f.spot(i), R = this.lensR
    return { x: clamp(p.x, EDGE + R, this.vw - EDGE - R), y: clamp(p.y, this.top + R * .7, this.foot - 52 - R) }
  }
  /** The lens and the name of what is under it. */
  private peer(dt: number, page: number) {
    const s = useStore.getState(), e = this.eye, f = this.figures[s.at], home = this.atHome(), off = where(s.at) - page, R = this.lensR
    if (!f) return
    if (e.at !== s.at) {
      // someone new: it comes in over the second thing they wear and settles on the first
      e.at = s.at; e.held = null; e.i = f.worn.length > 1 && !this.calm ? 1 : 0; e.wait = e.i ? 1 : 0; e.r.set(0)
      const p = this.rest(f, e.i); e.x.set(p.x); e.y.set(p.y); this.tag.o.set(0)
    }
    const here = home && Math.abs(off) < .12 && f.ready && !this.aloft && this.pageDrag === null
    if (here && e.wait && (e.wait += dt) > 1.8) { e.wait = 0; e.i = 0 }
    const p = this.rest(f, e.i), id = f.worn[e.i].id
    if (s.spot !== id) useStore.setState({ spot: id })
    if (!e.held) { e.x.to(p.x, dt); e.y.to(p.y, dt) }
    e.r.to(here ? R * (e.held ? 1.1 : 1) : 0, dt)
    const r = Math.max(0, e.r.x)
    ;(this.pass.uniforms.uLens.value as THREE.Vector4).set(e.x.x, e.y.x + off * this.vh, Math.max(r, 1), r > 3 ? 1 : 0)
    const el = document.querySelector<HTMLElement>('[data-tag]'); if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight, side = e.x.x < this.vw / 2 ? 1 : -1
    const t = this.tag, x = clamp(e.x.x + side * R * .95, EDGE + w / 2, this.vw - EDGE - w / 2), y = Math.min(e.y.x + R + h / 2 - 14, this.foot - 12 - h / 2)
    if (t.o.x < .02) { t.x.set(x); t.y.set(y) }
    t.x.to(x, dt); t.y.to(y, dt); const o = clamp(t.o.to(here ? 1 : 0, dt), 0, 1)
    el.style.transform = `translate(${(t.x.x - w / 2).toFixed(1)}px, ${(t.y.x - h / 2).toFixed(1)}px) scale(${(.7 + .3 * o).toFixed(3)})`
    el.style.opacity = o.toFixed(2); el.style.visibility = o < .03 ? 'hidden' : 'visible'
  }

  // ------------------------------------------------------------ frame

  private frame(t: number) {
    const raw = (t - this.last) / 1000; this.last = t
    const dt = Math.min(raw, .05), now = t / 1000
    this.pace(raw)
    const s = useStore.getState(), saved = racked(s)
    const mode: 'figure' | 'closet' | 'piece' = s.piece ? 'piece' : this.listing() ? 'closet' : 'figure'

    if (!this.drag) {
      if (this.listV) { this.list += this.listV * dt; this.listV *= Math.exp(-dt * 3.2); if (Math.abs(this.listV) < 4) this.listV = 0 }
      const c = clamp(this.list, 0, this.listMax)
      if (c !== this.list) { this.list += (c - this.list) * (1 - Math.exp(-dt * 10)); this.listV *= .8 }
    }
    if (this.pulled) { const to = Math.sign(this.pulled) * 90 * (1 - Math.exp(-Math.abs(this.pulled) / 160)); this.tug.v = (to - this.tug.x) / Math.max(dt, .008) * .25; this.tug.x += (to - this.tug.x) * .4 } else this.tug.to(0, dt)

    if (this.pageDrag !== null) { this.pages.v = (this.pageDrag - this.pages.x) / Math.max(dt, .008) * .3; this.pages.x = this.pageDrag }
    else this.pages.to(where(s.at), dt)
    const page = this.pages.x, rack = this.rackIn.to(saved ? 1 : 0, dt), shift = this.shift.to(s.screen === 'index' ? 1 : 0, dt)

    // a breath of air now and then, so the cloth is never quite still
    this.idle += dt; this.air *= Math.exp(-dt * 1.1)
    if (mode === 'figure' && this.idle > 4.6 && !this.drag && !this.calm) { this.idle = 0; this.air = .55 }

    this.hint(dt, mode)
    if (!(this.drag?.axis && this.wheeling())) this.wheel.to(this.front, dt)
    this.grow.to(1, dt)
    if (s.look || saved) this.head = document.querySelector('.head')?.getBoundingClientRect().bottom ?? this.head
    const hop = this.hop.to(0, dt)
    this.actors.forEach((a, i) => {
      const off = where(i) - page, here = i === s.at && !saved, name = this.names[i], nd = name.userData
      a.group.visible = Math.abs(off) < .995 && rack < .98 && !(s.hello)
      // beside the list of names the person steps back into the lower corner
      const f = this.figures[i], small = this.wide ? .86 : .7
      a.k = 1 - shift * (1 - small)
      a.x = shift * (this.vw * (this.wide ? .72 : .73) - small * (f.x + f.w * f.person.cut.mid)) + (here ? this.tug.x * .35 : 0); a.y = off * this.vh - rack * this.vh * 1.2 + shift * this.vh * (1 - small)
      name.visible = a.group.visible
      if (!a.group.visible) return
      a.group.scale.setScalar(a.k); a.group.position.set(a.x, -a.y, 0)
      const seen = !here || mode === 'figure' ? 1 : 0
      f.apply(this.calm ? seen : f.show + (seen - f.show) * (1 - Math.exp(-dt * (seen ? 9 : 15)))); if (here) f.mesh.position.y -= hop
      this.pose(a, here ? mode : 'figure', dt, now, off)
      const m = name.material; m.opacity += ((s.screen === 'feed' && mode === 'figure' ? 1 : 0) - m.opacity) * (1 - Math.exp(-dt * 9))
      if (this.aloft) m.opacity = 0; else if (this.landed && i === s.at) m.opacity = 1
      const size = nd.w * (i === s.at ? lerp(.44, 1, this.grow.x) : 1), high = size * nd.ratio
      name.scale.setScalar(size); name.position.set(this.wide ? EDGE + this.vw * .02 + size / 2 : EDGE - 4 + size / 2, -(this.top + high / 2 + off * this.vh), 0)
    })

    // between the ones followed and the ones not met yet
    if (this.fresh) {
      const n = this.fresh, off = s.mine - .5 + GAP / 2 - page + .5, size = n.userData.w
      n.visible = !!s.mine && s.mine < people.length && !s.hello && mode === 'figure' && s.screen === 'feed' && Math.abs(off - .5) < 1
      n.material.opacity = 1; n.scale.setScalar(size); n.position.set(this.vw / 2, -off * this.vh, 0)
    }

    // saved pieces are a page of their own, so they can leave their owners
    this.rack.group.visible = rack > .02
    if (this.rack.group.visible) {
      this.rack.y = (1 - rack) * this.vh; this.rack.group.position.set(0, -this.rack.y, 0)
      this.pose(this.rack, mode, dt, now, 0)
    }

    this.peer(dt, page)
    this.landed = this.aloft; this.lifted = this.lift
    this.caption(dt)
    this.panes(dt)
    this.edges(dt, mode, page)
    this.pass.uniforms.uTime.value = this.calm ? 0 : now
    this.renderer.setRenderTarget(this.rt); this.renderer.render(this.scene, this.cam)
    this.renderer.setRenderTarget(null); this.renderer.render(this.passScene, this.flatCam)
  }

  /** A garment on a person is in their photograph: it waits under the lens, and grows out of it when it is opened. */
  private pose(a: Actor, mode: 'figure' | 'closet' | 'piece', dt: number, now: number, off: number) {
    const s = useStore.getState(), figure = mode === 'figure', rack = a === this.rack
    const worn = a.items.filter(i => rack ? s.look && s.fit.includes(i.def.id) : i.def.worn)
    const list = rack ? s.saved.map(id => a.items.find(i => i.def.id === id)!).filter(Boolean) : a.items
    const b = this.table(), spots = rack && (figure || s.look) ? this.lay(a, worn, b.w, b.h) : a.spots

    const cols = this.wide ? 4 : 2, gap = 28, cw = (Math.min(this.inner, this.wide ? 1000 : 640) + gap) / cols, cell = cw - gap
    // each row: the piece, its mark, then air
    const tall = cell * 1.06, ch = tall + 78, topPad = this.head + EDGE, botPad = EDGE * 1.5 + this.bar
    if (mode === 'closet') this.listMax = Math.max(0, Math.ceil(list.length / cols) * ch + topPad + botPad - this.vh)
    // the rows are fixed to the finger; the clothes swing from them like things on a rail
    const slid = mode === 'closet' ? this.list - a.rail : 0, pull = mode === 'piece' ? this.lift - this.lifted : 0
    a.rail = this.list
    const swing = this.calm ? 0 : a.swing.to(clamp((slid - pull) / Math.max(dt, .008) * .00016, -.12, .12), dt)

    a.items.forEach((it, n) => {
      const i = list.indexOf(it), on = worn.includes(it), w = it.way, p = spots.get(it)
      if (i >= 0 && slid) it.y.x -= slid
      let x = it.x.x, y = it.y.x, k = 0, r = 0, pale = 0, z = p?.z ?? 1
      if (figure && !rack) { x = this.eye.x.x; y = this.eye.y.x; if (it.s.x < .02) { it.x.set(x); it.y.set(y) } }
      else if (figure) {
        if (on && p) {
          x = b.x + p.x; y = b.y + p.y; k = p.s; r = p.r
          // things on top travel further, so the outfit has depth
          x += this.tug.x * (.35 + p.z * .16); r += this.tug.x * .0009 * (p.z - 2)
          const c = this.swap
          if (c?.out === it) { x += c.x; r += c.x * .0007; z = 7 }
        } else {
          const c = this.swap, T = this.taken
          if (T?.id === it.def.id) { x = T.x; y = T.y }
          if (c?.out === it) { if (Math.abs(it.x.x - this.vw / 2) < this.vw * 1.05) { x = this.vw / 2 + c.dir * this.vw * 1.3; k = Math.max(it.s.x, .1) } else this.swap = null }
        }
      } else if (mode === 'closet' && !rack) {
        // the carousel: one piece at the front, the rest going round behind and above it
        const t = this.near(it) * TURN / list.length, c = Math.cos(t), sn = Math.sin(t), f = (1 + c) / 2
        const top = this.head + 30, low = this.foot - 74, most = (low - top) * .72
        const big = lerp(.4, 1, f ** 5)
        k = Math.min((this.wide ? 460 : this.inner * .84) * big / it.w, most * big / it.h, 1.5 * big) * (it.soft ? 1 : .84)
        x = this.vw / 2 + sn * (this.wide ? Math.min(this.vw * .34, 460) : this.vw * .43); y = lerp(top + most * .16, low - most / 2, f ** 2.6)
        r = sn * .1 + clamp(this.wheel.v * .035, -.24, .24); z = 10 + Math.round(f * 60)
        this.pins.set(it.def.id, [this.vw / 2, this.foot - 40, clamp((c - .86) * 9, 0, 1)])
      } else if (mode === 'closet') {
        if (i >= 0) {
          const top = topPad + Math.floor(i / cols) * ch - this.list
          x = this.vw / 2 + (i % cols - (cols - 1) / 2) * cw; y = top + tall / 2
          k = Math.min(cell / it.w, tall / it.h) * (it.soft ? 1 : .86); r = swing * (.7 + .6 * ((n * 53) % 10) / 10); z = 2
          this.pins.set(it.def.id, [x, top + tall + 26])
        }
      } else if (it.def.id === s.piece) {
        const T = this.title?.mesh, top = this.top + (T ? T.scale.x * T.userData.ratio * (this.wide ? .6 : 1) - 10 : 90), room = this.foot - (s.look ? 26 : 26 + LIKE) - top
        k = Math.min(Math.min(this.inner, 620) * (it.soft ? 1 : .86) / it.w, room / it.h, 1.7); z = 20
        if (pull) it.y.x += pull
        x = this.vw / 2 + this.tug.x; y = top + room / 2 + this.lift; r = swing + this.tug.x * .0014
        // dragging the price takes it by the sleeve, towards the shop
        x += s.pump * this.vw * .07; r += s.pump * .09; k *= 1 + s.pump * .05
        if (this.leaving?.it === it) {
          // slips down on to the rack, and comes back
          const L = this.leaving; L.t += dt
          if (L.t < .36) { const m = document.querySelector('.toggle')?.getBoundingClientRect(); x = m ? m.left + m.width / 2 : this.vw - 60; y = m ? m.top + m.height / 2 : this.vh - 50; k = .04; r = .5 }
          else { this.leaving = null; it.x.set(this.vw / 2); it.y.set(top + room / 2 - 30); it.s.set(k * .7) }
        }
      } else if (it.def.id === this.gone) {
        z = 19; k = it.s.x; y = this.vh * (.5 - this.dir * 1.1); if (it.y.x < -this.vh * .45 || it.y.x > this.vh * 1.45) k = 0
      }
      const lag = figure ? 1 : .9 + .3 * ((n * 37) % 10) / 10
      it.z = z; it.pale += (pale - it.pale) * (1 - Math.exp(-dt * 14))
      it.x.to(x, dt * lag); it.y.to(y, dt * lag); it.s.to(it.ready ? k : 0, dt * lag); it.r.to(r, dt)
      const reach = Math.max(it.w, it.h) * it.s.x
      it.apply(dt, this.calm ? 0 : now + n, a.y + (it.y.x + reach) * a.k > 0 && a.y + (it.y.x - reach) * a.k < this.vh, this.calm ? 0 : this.air * (.5 + .5 * Math.abs(w[2])))
    })
  }

  /** The open piece's name, set as large as the page allows, behind it. */
  private caption(dt: number) {
    const id = useStore.getState().piece
    if (id && this.title?.id !== id) {
      if (this.title) { this.scene.remove(this.title.mesh); this.title.mesh.material.map?.dispose(); this.title.mesh.geometry.dispose(); this.title.mesh.material.dispose() }
      const mesh = this.sign(pieceById.get(id)!.name, this.wide)
      mesh.material.opacity = 0
      this.title = { id, mesh }; this.titleIn.set(0); this.scene.add(mesh)
    }
    const t = this.title; if (!t) return
    const k = this.titleIn.to(id ? 1 : 0, dt), ratio = t.mesh.userData.ratio, w = Math.min(this.inner, 1100, this.vh * (this.wide ? .2 : .32) / ratio)
    t.mesh.visible = k > .01; t.mesh.material.opacity = clamp(k, 0, 1); t.mesh.scale.setScalar(w)
    t.mesh.position.set(this.vw / 2, -(this.top + w * ratio / 2 + (1 - k) * 90), 0)
  }

  /** Blur towards an edge only while there is more beyond it, and carry the rack marks along. */
  private edges(dt: number, mode: string, page: number) {
    const e = this.pass.uniforms.uEdge.value as THREE.Vector4, list = mode === 'closet'
    const moving = mode === 'figure' ? clamp(Math.min(...useStore.getState().order.map(i => Math.abs(page - where(i)))) * 7, 0, 1) : 0
    const top = this.edge[0].to(list ? clamp(this.list / 34, 0, 1) : moving, dt), bot = this.edge[1].to(list ? clamp((this.listMax - this.list) / 34, 0, 1) : moving, dt)
    if (list) this.head = document.querySelector('.head')?.getBoundingClientRect().bottom ?? this.head
    const head = list ? this.head + 62 : 104, foot = EDGE + this.bar + 76
    this.pass.uniforms.uRamp.value = list ? 84 : 104
    e.set(clamp(top, 0, 1), clamp(bot, 0, 1), head, foot)
    if (!list) return
    document.querySelectorAll<HTMLElement>('[data-pin]').forEach(el => {
      const p = this.pins.get(el.dataset.pin!); if (!p) return
      // gone before it would cross the total or the dock
      const o = Math.min(clamp((p[1] - this.head - 10) / 40, 0, 1), clamp((this.foot - 16 - p[1]) / 16, 0, 1), p[2] ?? 1)
      const at = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`
      if (el.dataset.at === at + o) return
      el.dataset.at = at + o; el.style.transform = at
      el.style.opacity = o.toFixed(2); el.style.visibility = o < .05 ? 'hidden' : 'visible'
      el.style.filter = o < .98 ? `blur(${((1 - o) * 5).toFixed(1)}px)` : ''
    })
  }

  /** Hand the interface's boxes to the glass pass. */
  private panes(dt: number) {
    const els = document.querySelectorAll<HTMLElement>('[data-glass]')
    const { uBox, uArg, uCount } = this.pass.uniforms
    let n = 0
    els.forEach(el => {
      if (n >= MAX) return
      const b = el.getBoundingClientRect()
      if (!b.width) return
      let p = this.press.get(el); if (!p) this.press.set(el, p = new Spring(0, 320, .42))
      let on = this.glassOn.get(el); if (!on) this.glassOn.set(el, on = new Spring(0, 90, 1))
      const press = p.to(el.matches(':active') || el.querySelector(':active') ? 1 : 0, dt), o = clamp(on.to(1, dt), 0, 1)
      const grow = press * 4
      const r = parseFloat(el.dataset.radius ?? '999')
      const hw = b.width / 2 + grow, hh = b.height / 2 + grow
      uBox.value[n].set(b.left + b.width / 2, b.top + b.height / 2, hw, hh)
      uArg.value[n].set(Math.min(r + grow, hw, hh), Number(el.dataset.glass || n + 100), o, clamp(press, 0, 1.2))
      n++
    })
    uCount.value = n
    // the rest of the page skips the glass maths: one band in the upper half, one in the lower
    const z = this.pass.uniforms.uZone.value.set(1, 0, 1, 0)
    for (let i = 0; i < n; i++) {
      const b = uBox.value[i], a = b.y - b.w - 24, c = b.y + b.w + 24
      if (b.y < this.vh / 2) { z.x = z.y ? Math.min(z.x, a) : a; z.y = Math.max(z.y, c) } else { z.z = z.w ? Math.min(z.z, a) : a; z.w = Math.max(z.w, c) }
    }
  }

  /** Trade resolution for smoothness on slower phones, within the first second of trouble. */
  private pace(raw: number) {
    if (raw > .25 || this.settled || !this.actors.length) { this.frames = this.slow = 0; return }
    this.frames++; this.slow += raw
    if (this.frames < 40) return
    const mean = this.slow / this.frames; this.frames = this.slow = 0
    if (this.before && mean > this.before.mean * .94) {
      // fewer pixels did not help, so pixels are not what holds it back: take them back
      this.dpr = this.before.dpr; this.before = null; this.settled = true; this.resize(); return
    }
    this.before = null
    if (mean < .0195 || this.dpr <= 1) return
    this.before = { dpr: this.dpr, mean }
    this.dpr = Math.max(1, this.dpr * clamp(Math.sqrt(.0167 / mean), .7, .9)); this.resize()
    try { localStorage.setItem('wear.dpr', this.dpr.toFixed(2)) } catch { /* private mode */ }
  }
  private settled = false
  private before: { dpr: number; mean: number } | null = null
}
