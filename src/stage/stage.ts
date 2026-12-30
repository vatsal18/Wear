import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { allPieces, models, people, pieceById, slot, still, type Model, type Piece } from '../data'
import { useStore } from '../store'
import { cloth, motion, shadow, studio, type Motion } from './cloth'
import { MAX, passMaterial } from './glass'

type Sub = { geometry: THREE.BufferGeometry; material: THREE.Material }

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp
/** Clear space at the sides of the screen, css px. Matches --edge. */
const EDGE = 24
/** A press longer than this is not a tap, ms. */
const HOLD = 460
const ease = (t: number) => t * t * (3 - 2 * t)

/** Critically tunable spring; damping below 1 overshoots. */
class Spring {
  v = 0
  constructor(public x = 0, public k = 120, public z = .8) {}
  to(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n, c = 2 * this.z * Math.sqrt(this.k)
    for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - c * this.v) * h; this.x += this.v * h }
    return this.x
  }
  set(x: number) { this.x = x; this.v = 0 }
}

/** Quantised GLB -> plain metre-space floats, so shader offsets can be written in metres. */
export function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false)
  const g = mesh.geometry, out = new THREE.BufferGeometry(), v = new THREE.Vector3()
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3)
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, i * 3)
  }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  for (const k of ['uv', 'uv1', 'uv2', '_ao']) if (g.attributes[k]) out.setAttribute(k, g.attributes[k])
  if (!g.attributes._ao) out.setAttribute('_ao', new THREE.BufferAttribute(new Uint8Array(n).fill(255), 1, true))
  out.setIndex(g.index)
  if (!nor) out.computeVertexNormals()
  out.computeBoundingBox(); out.computeBoundingSphere()
  return out
}

/** Garments already downloaded, kept on the device between visits. Older versions are cleared out. */
const shelf: Promise<Cache | null> = (async () => {
  try {
    const name = 'wear-' + __MODELS__
    for (const k of await caches.keys()) if (k.startsWith('wear-') && k !== name) await caches.delete(k)
    return await caches.open(name)
  } catch { return null }
})()

/** A small photograph of each garment, shown until the real one has arrived. */
const photos = new Map<Model, Promise<THREE.Texture | null>>()
function photo(id: Model) {
  let p = photos.get(id)
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(still(id)).then(t => {
      t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4; return t
    }, () => { photos.delete(id); return null })
    photos.set(id, p)
  }
  return p
}

/** Models in memory. Phones cannot hold the whole catalogue, so what is off screen is let go. */
class Stock {
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  private held = new Map<Model, Promise<Sub[]>>()
  /** Who goes first; anything not listed is no longer wanted. Below `front` is on screen now. */
  private rank = new Map<Model, number>()
  private front = 0
  private line: { id: Model; go(): void; drop(e: Error): void }[] = []
  private live = new Map<Model, AbortController>()

  /** The page changed: what it shows jumps the queue, what it left behind stops downloading. */
  want(ids: Model[], front: number) {
    this.rank = new Map(ids.map((id, i) => [id, i])); this.front = front
    this.line = this.line.filter(l => this.rank.has(l.id) || l.drop(new Error('not needed')))
    for (const [id, c] of this.live) if (!this.rank.has(id)) c.abort()
    this.pump()
  }

  private pump() {
    const at = (id: Model) => this.rank.get(id) ?? 99
    while (this.live.size < 4 && this.line.length) {
      const next = this.line.reduce((a, b) => at(b.id) < at(a.id) ? b : a)
      // neighbours wait until everything on screen is here
      if (at(next.id) >= this.front && [...this.live.keys()].some(id => at(id) < this.front)) return
      this.line.splice(this.line.indexOf(next), 1)
      this.live.set(next.id, new AbortController()); next.go()
    }
  }

  private async fetch(id: Model) {
    await new Promise<void>((go, drop) => { this.line.push({ id, go, drop }); this.pump() })
    const stop = this.live.get(id)!.signal
    try {
      for (let n = 0; ; n++) {
        try { return await this.loader.parseAsync(await this.bytes(id, stop, n), '') }
        catch (e) {
          if (n === 3 || stop.aborted) throw e
          await new Promise(go => setTimeout(go, 400 * 2 ** n))
        }
      }
    } finally { this.live.delete(id); this.pump() }
  }

  /** From the phone if it was ever here before. Slow is fine; only a download that stops moving is given up. */
  private async bytes(id: Model, stop: AbortSignal, n: number) {
    const url = `${import.meta.env.BASE_URL}models/${id}.glb?v=${__MODELS__}`, box = await shelf
    const had = n ? undefined : await box?.match(url).catch(() => undefined)
    if (had) return had.arrayBuffer()
    const c = new AbortController(), end = () => c.abort(); stop.addEventListener('abort', end)
    let t = setTimeout(end, 15000)
    try {
      const r = await fetch(url, { signal: c.signal, cache: n ? 'reload' : 'default' })
      if (!r.ok) throw new Error(`${id}: ${r.status}`)
      const parts: BlobPart[] = [], from = r.body!.getReader()
      for (;;) {
        const { done, value } = await from.read(); if (done) break
        parts.push(value); clearTimeout(t); t = setTimeout(end, 15000)
      }
      const all = new Blob(parts)
      box?.put(url, new Response(all)).catch(() => {})
      return await all.arrayBuffer()
    } finally { clearTimeout(t); stop.removeEventListener('abort', end) }
  }

  get(id: Model) {
    let p = this.held.get(id)
    if (!p) {
      p = this.fetch(id).then(g => {
        const subs: Sub[] = []
        g.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) subs.push({ geometry: unpack(m), material: m.material as THREE.Material }) })
        return subs
      })
      const mine = p; p.catch(() => { if (this.held.get(id) === mine) this.held.delete(id) })
      this.held.set(id, p)
    }
    return p
  }
  keep(ids: Set<Model>) {
    for (const [id, p] of this.held) if (!ids.has(id)) {
      this.held.delete(id)
      p.then(subs => subs.forEach(({ geometry, material }) => {
        geometry.dispose()
        for (const t of Object.values(material)) if (t instanceof THREE.Texture) { t.dispose(); (t.source.data as ImageBitmap | undefined)?.close?.() }
        material.dispose()
      }), () => {})
    }
  }
}

/** One wardrobe piece on stage. `sag` 0 is worn, 1 is empty cloth. */
class Item {
  holder = new THREE.Group()
  inner = new THREE.Group()
  meshes: THREE.Mesh[] = []
  centre = new THREE.Vector3()
  size = new THREE.Vector3()
  /** Size when shown alone; a pair of shoes closes up. */
  solo = new THREE.Vector3()
  m: Motion
  x = new Spring(0, 150, .9); y = new Spring(0, 150, .9); z = new Spring(0, 150, .95)
  s = new Spring(1, 160, .86); r = new Spring(0, 80, .85); sag = new Spring(1, 70, .8)
  dent = new Spring(0, 170, .3); together = new Spring(0, 120, .9); pressed = false
  face = 0
  ready = false
  /** Textures and shaders are on the graphics chip, so showing it will not stall a frame. */
  warm = false
  /** Outside the screen this frame. */
  away = false
  tilt = 0
  lean = 0
  /** Which way its photograph faces when it is in the air; null while it is worn. */
  loose: number | null = null
  /** Far away in the storm things pale into the page. */
  fade = 1
  /** How it flies: five numbers from -1 to 1 that are always the same for this piece. */
  way = [0, 0, 0, 0, 0]
  readonly soft: boolean
  private meta
  private pair: { o: THREE.Object3D; side: number }[] = []
  private ticket = 0
  private shade?: THREE.MeshDepthMaterial
  private want = false
  private flat: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  private get rank() { const k = this.meta.kind; return k === 'shoe' ? 1 : k === 'bottom' ? 2 : k === 'top' ? 3 : 4 }
  private flats: { o: THREE.Object3D; side: number }[] = []
  private asked = false
  /** Photographs keep facing the camera while the piece around them turns. */
  private easel = new THREE.Group()
  /** Where the outfit's trouser legs end; shoes stand under them. */
  stance = [.1, 0]
  /** Height above which another worn piece hides this one. */
  under = 9

  constructor(public def: Piece, private stock: Stock) {
    const k = this.meta = models[def.model]
    const n = def.id.length * 7 + def.id.charCodeAt(def.id.length - 2) * 13 + def.id.charCodeAt(0)
    this.way = this.way.map((_, i) => ((n * (i + 3) * .618034) % 1) * 2 - 1)
    this.soft = k.kind === 'top' || k.kind === 'bottom'
    this.m = motion(this.soft, k.max[1])
    const min = new THREE.Vector3(...k.min), max = new THREE.Vector3(...k.max)
    this.size.subVectors(max, min); this.centre.addVectors(max, min).multiplyScalar(.5); this.solo.copy(this.size)
    if (k.kind === 'shoe') {
      this.size.x += .24; this.solo.x = .33
      this.face = -.6
    }
    if (k.kind === 'bag') { this.face = -.35; this.inner.userData.bag = true }
    if (k.kind === 'watch') this.face = .5
    this.inner.position.copy(this.centre).negate()
    if (k.kind === 'bag') this.centre.set(.32, .83 - this.size.y / 2, .12)
    if (k.kind === 'watch') this.centre.set(-.3, .82, .16)   // by the wrist
    this.holder.add(this.inner, this.easel)
    this.x.set(this.centre.x); this.y.set(this.centre.y); this.z.set(this.centre.z)
  }

  /** Something of it can be seen: the photograph, or the thing itself. */
  get here() { return this.warm || this.flat.length > 0 }
  get touch(): THREE.Mesh[] { return this.warm ? this.meshes : this.flat }

  async picture() {
    if (this.asked) return
    this.asked = true
    const map = await photo(this.def.model); if (!map) { this.asked = false; return }
    const { min, max, kind } = this.meta
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, opacity: this.warm ? 0 : 1 })
    for (const side of kind === 'shoe' ? [1, -1] : [0]) {
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(max[0] - min[0], max[1] - min[1]), mat)
      m.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, max[2]); m.userData.item = this
      if (side) { this.flats.push({ o: g, side }); if (side < 0) g.scale.x = -1 }
      g.add(m); this.flat.push(m)
      const back = new THREE.Group(); back.position.copy(this.inner.position); back.add(g); this.easel.add(back)
    }
    this.stand()
  }

  async load() {
    this.picture()
    if (this.want) return
    this.want = true
    const ticket = ++this.ticket
    const subs = await this.stock.get(this.def.model).catch(() => null)
    if (ticket !== this.ticket) return
    if (!subs) { this.want = false; return }
    const mats = subs.map(s => cloth(s.material, this.m, this.soft, this.meta.lined, this.meta.fabric))
    this.shade ??= shadow(this.m)
    const put = (side: number) => {
      const g = new THREE.Group()
      subs.forEach(({ geometry }, i) => {
        const mesh = new THREE.Mesh(geometry, mats[i])
        mesh.customDepthMaterial = this.shade; mesh.castShadow = !mats[i].transparent; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.item = this
        this.meshes.push(mesh); g.add(mesh)
      })
      if (side) { this.pair.push({ o: g, side }); if (side < 0) g.scale.x = -1 }
      this.inner.add(g)
    }
    if (this.meta.kind === 'shoe') { put(1); put(-1); this.stand() } else put(0)
    this.ready = true
  }

  unload() {
    this.want = this.ready = this.warm = false; this.ticket++
    // its shaders may still be compiling: let that finish before letting go
    const old = this.meshes.map(m => m.material as THREE.Material); setTimeout(() => old.forEach(m => m.dispose()), 3000)
    this.meshes.forEach(m => m.parent?.removeFromParent()); this.meshes = []; this.pair = []; this.sag.set(1)
    if (this.flat[0]) { this.flat[0].material.opacity = 1; this.flat[0].material.map!.dispose() }
  }

  private stand() {
    const t = this.together.x
    for (const { o, side } of [...this.pair, ...this.flats]) { o.position.x = side * lerp(this.stance[0], .078, t); o.position.z = lerp(this.stance[1], side * .03, t); o.rotation.y = side * lerp(.14, .03, t) }
  }

  poke(hit: THREE.Intersection) {
    this.m.uPoke.value.copy(hit.object.worldToLocal(hit.point.clone()))
    const n = hit.face!.normal.clone()
    // always press away from the finger, whichever way the face winds
    const eye = hit.object.worldToLocal(new THREE.Vector3(0, 1, 8)).sub(this.m.uPoke.value)
    if (n.dot(eye) < 0) n.negate()
    this.m.uPokeN.value.copy(n); this.pressed = true
  }

  apply(dt: number, twist: number, now: number) {
    this.holder.position.set(this.x.x, this.y.x, this.z.x)
    this.holder.scale.setScalar(Math.max(.0001, this.s.x))
    this.holder.rotation.set(this.tilt, this.r.x, this.lean); this.easel.rotation.y = -this.r.x + (this.loose ?? 0)
    this.holder.visible = this.here && !this.away && this.s.x > .02
    if (this.pair.length || this.flats.length) this.stand()
    const f = this.flat[0]?.material
    if (f) { f.opacity = this.warm ? f.opacity * Math.exp(-dt * 11) : this.loose === null ? 1 : this.fade; for (const m of this.flat) { m.visible = f.opacity > .02; if (this.loose !== null) m.renderOrder = this.z.x < 0 ? -3 + this.z.x * .3 : 5 + this.z.x; else m.renderOrder = this.rank; if (this.loose === null && this.meta.kind === 'shoe') m.renderOrder = this.under > 8 ? 2.5 : 1 } }
    for (const m of this.meshes) m.visible = this.warm
    this.m.uTuck.value = this.meta.belt ? .05 * (1 - clamp(this.together.x, 0, 1)) : 0
    this.m.uClip.value = this.under > 8 ? 9 : lerp(this.under, this.meta.max[1] + .1, clamp(this.together.x, 0, 1))
    this.m.uSag.value = clamp(this.sag.x, -.15, 1)
    this.m.uDent.value = this.dent.to(this.pressed ? (this.soft ? .03 : 0) : 0, dt)
    this.m.uTwist.value = this.soft ? twist : 0; this.m.uTime.value = now
  }
}

class Actor {
  group = new THREE.Group()
  turn = new THREE.Group()
  items: Item[] = []
  yaw = new Spring(0, 60, .85)
  /** How far the clothes swing on their rail, radians. */
  swing = new Spring(0, 70, .32)
  rail = 0
  constructor() { this.group.add(this.turn) }
  add(it: Item) { this.items.push(it); this.turn.add(it.holder) }
}

export class Stage {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(22, 1, .5, 60)
  private rt: THREE.WebGLRenderTarget
  private pass = passMaterial()
  private passScene = new THREE.Scene()
  private flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private key = new THREE.DirectionalLight('#fff', 1.7)
  private stock = new Stock()
  private stocked = ''
  /** The open piece held by a thumb, world units; and where it was last frame. */
  private lift = 0; private lifted = 0
  private dir = 1
  /** The storm: how far it has turned and risen (one is once round), how fast, and seconds since it broke up. */
  private air = { x: 0, y: 0, vx: .5, vy: .1, gone: 9 }
  /** It parts around whoever is being dressed, and around the words. */
  private part = new Spring(0, 60, .9); private said = new Spring(0, 70, .8); private asked = new Spring(0, 260, 1)
  private words: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  /** The wardrobe carousel: which piece is at the front, and where it is heading. */
  private wheel = new Spring(0, 95, .82); private front = 0
  /** A garment in a look pulled sideways, and the one that takes its place. */
  private swap: { out: Item; x: number; dir: number } | null = null
  /** A garment held long enough to be saved. */
  private hold = 0; private held = false; private down = 0; private keep: (() => void) | null = null
  /** Gestures already found, so nobody is shown twice; and when to show one next. */
  private knows = new Set<string>(); private show = 0; private shown = 0
  private gone: string | null = null
  private tapped = 0
  /** 0 while the name is a small heading over the wardrobe, 1 full size. */
  private grow = new Spring(1, 130, .78)
  /** Under a look put together from saved pieces. */
  private room = new Spring(1, 140, 1)
  private blob!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private floor!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private need: Item[] = []
  private heating = false
  private sent = new WeakSet<THREE.Texture>()
  private tick = 0
  private actors: Actor[] = []
  private rack = new Actor()
  private names: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  private blobs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  private ray = new THREE.Raycaster()
  private title: { id: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> } | null = null
  private titleIn = new Spring(0, 140, .92)
  private pages = new Spring(0, 125, .92)
  private rackIn = new Spring(0, 140, 1)
  private shift = new Spring(0, 120, .92)
  private yaw = 0; private yawV = 0; private rest = 0
  private list = 0; private listV = 0; private listMax = 0
  private drag: null | { id: number; x: number; y: number; t: number; dx: number; dy: number; axis: '' | 'x' | 'y'; hit: Item | null; v: number; page: number; list: number } = null
  private pageDrag: number | null = null
  private last = 0; private slow = 0; private frames = 0
  private dpr = Math.min(devicePixelRatio || 1, 2)
  private vw = 1; private vh = 1; private viewH = 2.5; private viewW = 1.2; private baseY = 1
  private bar = 64
  /** World units per css pixel, on the plane the clothes stand on. */
  private u = .003
  private inner = 1.1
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
  constructor(private canvas: HTMLCanvasElement, lost: () => void, private lite = false) {
    if (lite) this.dpr = Math.min(this.dpr, 1.5)
    // start where this device ran well last time, and a notch above in case it was only busy
    try { const d = Number(localStorage.getItem('wear.dpr')); if (d) this.dpr = Math.min(this.dpr, d + .15) } catch { /* private mode */ }
    const small = lite || matchMedia('(pointer: coarse)').matches
    if (small) this.dpr = Math.min(this.dpr, 1.75)
    const gone = () => { if (this.alive) lost() }
    canvas.addEventListener('webglcontextlost', gone); this.off.push(() => canvas.removeEventListener('webglcontextlost', gone))
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.pass.uniforms.uScene.value = this.rt.texture
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pass); quad.frustumCulled = false
    this.passScene.add(quad)

    // white with alpha 0: the glass pass leaves it untouched, so the page stays exactly #fff
    this.renderer.setClearColor('#fff', 0)
    this.scene.add(this.key, this.key.target, this.rack.group)
    this.key.position.set(-2.4, 4.6, 4.2); this.key.target.position.set(0, .9, 0)
    this.key.castShadow = true; this.key.shadow.mapSize.setScalar(small ? 1024 : 2048); this.key.shadow.radius = small ? 2.2 : 4
    this.key.shadow.bias = -.0006; this.key.shadow.normalBias = .012
    Object.assign(this.key.shadow.camera, { left: -1.5, right: 1.5, top: 1.7, bottom: -1.7, near: 1, far: 12 })
    this.scene.environment = studio(this.renderer); this.scene.environmentIntensity = .95

    this.pages.set(useStore.getState().at)
    this.bind()
    this.resize()
    // whatever still did not arrive is asked for again, at once when the connection returns
    const again = () => { if (!document.hidden) this.need.forEach(i => i.load()) }
    const timer = setInterval(again, 6000)
    addEventListener('online', again); document.addEventListener('visibilitychange', again)
    this.off.push(() => { clearInterval(timer); removeEventListener('online', again); document.removeEventListener('visibilitychange', again) })
  }

  /** Loads the first look, reporting 0..1. The rest arrives as it is needed. */
  async load(progress: (n: number) => void) {
    await document.fonts.load('80px Basteleur', 'Wear')
    for (const p of people) {
      const a = new Actor()
      for (const d of p.pieces) { const it = new Item(d, this.stock); if (!d.worn) it.s.set(0); a.add(it) }
      this.dress(a.items.filter(i => i.def.worn))
      this.actors.push(a); this.scene.add(a.group)
      const name = this.sign(p.name); this.names.push(name); a.group.add(name)
      const blob = this.shade(); this.blobs.push(blob); a.group.add(blob)
    }
    this.blob = this.shade(); this.blob.material.opacity = 0; this.rack.group.add(this.blob)
    this.words = [this.sign('Wear what?'), this.sign('Wear this', true)]
    for (const w of this.words) { w.material.opacity = 0; w.visible = false; this.scene.add(w) }
    this.floor = this.shade(); this.floor.material.opacity = 0; this.scene.add(this.floor)
    // open as soon as the first look can be seen: its photographs, or the garments if those win
    let done = 0
    this.supply()
    const { storm, at } = useStore.getState()
    const first = storm ? this.rack.items.slice(0, 8) : this.actors[at].items.filter(i => i.def.worn)
    if (storm) { this.rackIn.set(1); this.asked.set(1) }
    await Promise.all(first.map(i => photo(i.def.model).then(() => i.picture()).then(() => progress(++done / first.length))))
    for (let n = 0; !first.some(i => i.here || i.ready); n++) {
      if (n > 240 || !this.alive) throw new Error('no clothes')
      await new Promise(go => setTimeout(go, 250))
    }
    if (!this.alive) return
    // then everyone's, so no page is ever empty
    const rest = [...this.rack.items, ...this.actors.flatMap(a => a.items)].sort((a, b) => Number(b.def.worn) - Number(a.def.worn))
    ;(async () => { for (let n = 0; n < rest.length && this.alive; n += 6) await Promise.all(rest.slice(n, n + 6).map(i => i.picture())) })()
    this.resize()
    this.last = performance.now()
    const loop = (t: number) => {
      if (!this.alive) return
      this.raf = requestAnimationFrame(loop)
      this.frame(t)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    this.alive = false; cancelAnimationFrame(this.raf); this.off.forEach(f => f())
    this.rt.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss()
  }

  /** How pieces worn together meet: shoes stand under the legs, coats hide the waist, wide trousers fall over boots. */
  private dress(on: Item[]) {
    const all = on.map(i => models[i.def.model]), slip = on.some(i => i.def.model === 'leopard-coat') ? 1.32 : 1, coat = all.find(m => m.kind === 'top'), legs = all.find(m => m.ankle)?.ankle, wide = all.find(m => m.over)
    for (const it of on) {
      const k = models[it.def.model].kind, hem = coat ? coat.min[1] * slip : 9   // a slip hangs below this coat: trousers go over it

      if (k === 'watch') it.centre.x = coat ? coat.min[0] + .035 : -.3   // where the sleeve ends
      it.stance = legs && legs[2] < .3 ? [legs[0] - .01, -legs[1]] : [.1, 0]
      it.under = k === 'bottom' && hem < .75 ? hem + .06 : k === 'shoe' && wide ? wide.min[1] + .07
        : k === 'shoe' && legs && legs[2] < .11 && models[it.def.model].max[1] > .3 ? legs[2] + .06 : 9   // tall boots go inside trousers
    }
  }

  /** Bring in what the current screen can reach, let go of the rest. */
  private supply() {
    const s = useStore.getState(), key = [s.at, s.screen, s.closet, !!s.piece, s.saved.length, s.look, s.look && s.fit, s.storm].join()
    if (key === this.stocked) return
    this.stocked = key
    for (const id of new Set([...s.saved, ...s.look ? s.fit : [], ...s.look && s.piece ? [s.piece] : [], ...s.storm ? allPieces.map(p => p.id) : []])) if (!this.rack.items.some(i => i.def.id === id)) { const it = new Item(pieceById.get(id)!, this.stock); it.s.set(0); this.rack.add(it) }
    const need: Item[] = []
    // a grid needs the room: neighbours come back when it closes
    const near = s.closet || s.screen === 'saved' ? [s.at] : [s.at, s.at + 1, s.at - 1]
    for (const i of near) for (const it of this.actors[i]?.items ?? []) if (it.def.worn || (i === s.at && (s.closet || s.piece))) need.push(it)
    // in the storm only what is worn is the real thing, the rest are photographs
    if (s.screen === 'saved') need.push(...this.rack.items.filter(i => (!s.storm && s.saved.includes(i.def.id)) || i.def.id === s.piece || (s.look && s.fit.includes(i.def.id))))
    if (s.look) this.dress(this.rack.items.filter(i => s.fit.includes(i.def.id)))
    const ids = new Set(need.map(i => i.def.model))
    for (const it of [...this.actors.flatMap(a => a.items), ...this.rack.items]) if (!ids.has(it.def.model)) it.unload()
    this.stock.keep(ids)
    this.stock.want([...ids], new Set(need.filter(i => this.actors[s.at].items.includes(i) || this.rack.items.includes(i)).map(i => i.def.model)).size)
    need.forEach(i => i.load())
    this.need = need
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
    g.font = `${px}px Basteleur`
    const m = lines.map(l => g.measureText(l)), wide = m.map(k => k.actualBoundingBoxLeft + k.actualBoundingBoxRight)
    // tails of the first line never touch the second
    const lead = Math.max(px * .99, ...m.slice(1).map((k, i) => m[i].actualBoundingBoxDescent + k.actualBoundingBoxAscent + px * .07))
    c.width = Math.ceil(Math.max(...wide)) + pad * 2
    c.height = Math.ceil(m[0].actualBoundingBoxAscent + lead * (lines.length - 1) + m[m.length - 1].actualBoundingBoxDescent) + pad * 2
    g.font = `${px}px Basteleur`; g.fillStyle = '#fff'
    lines.forEach((l, i) => g.fillText(l, (c.width - wide[i]) / 2 + m[i].actualBoundingBoxLeft, pad + m[0].actualBoundingBoxAscent + lead * i))
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, c.height / c.width),
      new THREE.MeshBasicMaterial({ map: t, color: '#000', transparent: true, depthWrite: false }))
    mesh.renderOrder = -5; mesh.userData.ratio = c.height / c.width
    return mesh
  }

  private shade() {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${(.5 + .5 * Math.cos(Math.PI * i / 10)) ** 1.5})`)
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, .62), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), color: '#000', opacity: .5, transparent: true, depthWrite: false,
    }))
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -4; mesh.position.set(0, 0, .02)
    return mesh
  }

  // ------------------------------------------------------------ layout

  private resize = () => {
    if (innerWidth < 2 || innerHeight < 2) return   // a page opened in the background has no size yet
    this.vw = innerWidth; this.vh = innerHeight
    const a = this.vw / this.vh
    this.viewH = Math.max(this.vw < 700 ? 2.76 : 2.5, 1.2 / a); this.viewW = this.viewH * a
    this.u = this.viewH / this.vh; this.inner = this.viewW - EDGE * 2 * this.u; this.bar = clamp(this.vw * .16, 48, 64)
    const d = this.viewH / 2 / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))
    this.baseY = this.viewH * (.5 - Math.max(.125, 106 / this.vh))
    this.cam.aspect = a; this.cam.position.set(0, this.baseY + .32, d); this.cam.lookAt(0, this.baseY, 0)
    this.cam.updateProjectionMatrix()
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.vw, this.vh, false)
    const w = Math.floor(this.vw * this.dpr), h = Math.floor(this.vh * this.dpr)
    this.rt.setSize(w, h)
    this.pass.uniforms.uRes.value.set(w, h); this.pass.uniforms.uDpr.value = this.dpr
    for (const n of this.names) {
      const z = -.75, k = (d - z) / d
      const w = Math.min(this.inner, 2.5) * k
      const width = Math.min(w, this.viewH * .34 / n.userData.ratio * k)
      n.scale.setScalar(width)
      const top = this.baseY + this.viewH * (this.vw < 700 ? .445 : .46) * k
      n.userData.y = top - width * n.userData.ratio / 2
      n.userData.w = width; n.userData.top = top
      n.position.set(0, n.userData.y, z)
    }
  }

  // ------------------------------------------------------------ input

  private hit(x: number, y: number) {
    const a = this.active()
    this.ray.setFromCamera(new THREE.Vector2(x / this.vw * 2 - 1, 1 - y / this.vh * 2), this.cam)
    const meshes = a.items.filter(i => i.holder.visible && i.sag.x < .6).flatMap(i => i.touch)
    const h = this.ray.intersectObjects(meshes, false)[0]
    if (h) return { h, item: h.object.userData.item as Item }
    if (!useStore.getState().storm && !this.wheeling()) return null
    // things in the air move and shrink: a tap beside one still takes it
    const p = new THREE.Vector3(); let best = 46, got: Item | null = null
    for (const i of a.items) {
      if (!i.holder.visible || i.loose === null) continue
      i.holder.getWorldPosition(p).project(this.cam)
      const d = Math.hypot((p.x + 1) / 2 * this.vw - x, (1 - p.y) / 2 * this.vh - y); if (d < best) { best = d; got = i }
    }
    return got ? { h: null, item: got } : null
  }

  private active() { const s = useStore.getState(); return s.screen === 'saved' ? this.rack : this.actors[s.at] }

  private bind() {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o))
    }
    on(window, 'resize', this.resize)
    on(this.canvas, 'pointerdown', e => {
      if (!this.actors.length || this.drag) return
      this.canvas.setPointerCapture(e.pointerId)
      this.mark = this.pin(e.clientX, e.clientY); this.mark?.setAttribute('data-down', '')
      const got = this.mark ? null : this.hit(e.clientX, e.clientY)
      if (got?.h) got.item.poke(got.h)
      if (got) navigator.vibrate?.(6)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, axis: '', hit: got?.item ?? null, v: 0, page: this.pages.x, list: this.list }
      this.yawV = 0; this.listV = 0; this.idle = 0; this.show = 0; this.held = false
      const s = useStore.getState(), it = got?.item
      this.front = Math.round(this.wheel.x)
      this.keep = it && !s.piece && !s.storm && !this.wheeling() ? () => {
        // held, not tapped: on to the rack with it, or off
        this.held = true; this.keep = null; const s = useStore.getState(); it.pressed = false; const on = !s.saved.includes(it.def.id); s.save(it.def.id); navigator.vibrate?.(on ? [10, 50, 14] : 6)
      } : null
      this.down = e.timeStamp; this.hold = window.setTimeout(() => this.keep?.(), HOLD)
    })
    on(this.canvas, 'contextmenu', e => e.preventDefault())
    on(this.canvas, 'pointermove', e => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) {
        if (!d && e.pointerType === 'mouse' && this.actors.length) this.canvas.style.cursor = this.pin(e.clientX, e.clientY) || this.hit(e.clientX, e.clientY) ? 'pointer' : 'grab'
        return
      }
      const now = performance.now(), dx = e.clientX - d.x, dy = e.clientY - d.y, step = Math.max(8, now - d.t)
      if (!d.axis && Math.hypot(dx, dy) > 7) {
        d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; clearTimeout(this.hold); this.keep = null
        if (d.hit) d.hit.pressed = false
        this.mark?.removeAttribute('data-down'); this.mark = null
      }
      if (this.held) return
      if (d.axis && useStore.getState().storm) {
        const ax = (dx - d.dx) / this.vw * .95, ay = (dy - d.dy) / this.vh * .8, A = this.air
        A.x += ax; A.y += ay; A.vx = lerp(A.vx, ax / step * 1000, .5); A.vy = lerp(A.vy, ay / step * 1000, .5)
      } else if (d.axis && this.wheeling()) {
        // along or up, whichever way the thumb goes
        const k = d.axis === 'x' ? -(dx - d.dx) / (this.vw * .4) : -(dy - d.dy) / (this.vh * .22), was = Math.round(this.wheel.x)
        this.wheel.x += k; this.wheel.v = lerp(this.wheel.v, k / step * 1000, .5)
        if (Math.round(this.wheel.x) !== was) navigator.vibrate?.(5)
      } else if (d.axis === 'x' && d.hit && this.others(d.hit).length) {
        d.v = lerp(d.v, (dx - d.dx) / step * 1000, .5)
        // the figure may be showing its back
        const way = Math.sign(Math.cos(this.rack.turn.rotation.y)) || 1
        this.swap = { out: d.hit, x: dx * this.u * way, dir: Math.sign(dx) * way }
      } else if (d.axis === 'x') {
        const k = (dx - d.dx) * .0095
        this.yaw += k; this.yawV = lerp(this.yawV, k / step * 1000, .5); this.rest = 0
      } else if (d.axis === 'y') {
        d.v = lerp(d.v, (dy - d.dy) / step * 1000, .5)
        const s = useStore.getState()
        if (this.listing()) {
          this.list = d.list - dy / this.vh * this.viewH
          if (this.list < 0) this.list *= .35
          else if (this.list > this.listMax) this.list = this.listMax + (this.list - this.listMax) * .35
        } else if (s.screen === 'feed' && !s.piece) {
          let p = d.page - dy / this.vh * 1.15
          const end = people.length - 1
          if (p < 0) p *= .3; else if (p > end) p = end + (p - end) * .3
          this.pageDrag = p
        } else if (s.piece) this.lift = -dy / this.vh * this.viewH * .6
      }
      d.dx = dx; d.dy = dy; d.t = now
    })
    const up = (e: PointerEvent) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      this.drag = null
      if (d.hit) d.hit.pressed = false
      const mark = this.mark; this.mark = null; mark?.removeAttribute('data-down')
      const s = useStore.getState()
      clearTimeout(this.hold)
      // a busy phone may deliver the whole press at once
      if (e.type === 'pointerup' && !d.axis && e.timeStamp - this.down > HOLD) this.keep?.()
      this.keep = null
      if (e.type === 'pointercancel') { this.front = Math.round(this.wheel.x); this.swap = null; this.pageDrag = null; this.lift = 0; return }
      if (this.held) { this.held = false; this.pageDrag = null; return }
      if (s.storm) { if (!d.axis && d.hit) this.toss(d.hit.def.id); return }
      if (d.axis && this.wheeling()) { this.front = Math.round(this.wheel.x + clamp(this.wheel.v * .16, -2.4, 2.4)); return }
      if (d.axis === 'x' && this.swap) {
        const far = Math.abs(d.dx) > this.vw * .24 || Math.abs(d.v) > 520, w = this.swap
        if (far) { this.knows.add('swap'); const all = this.others(w.out); s.wear(all[w.dir > 0 ? 0 : all.length - 1]); navigator.vibrate?.(8) }
        else this.swap = null
        return
      }
      if (!d.axis && mark) { mark.click(); return }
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
        if (this.listing()) this.listV = -d.v / this.vh * this.viewH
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
      if (s.storm) { this.air.vx += e.deltaX * .0012; this.air.vy += e.deltaY * .0012; return }
      if (this.wheeling()) {
        const now = performance.now(), k = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
        if (now > this.wheelLock && Math.abs(k) > 8) { this.wheelLock = now + 160; this.front += Math.sign(k) }
        return
      }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.yaw -= e.deltaX * .004; this.rest = 0; return }
      if (this.listing()) { this.list = clamp(this.list + e.deltaY * .0022, 0, this.listMax); return }
      const now = performance.now()
      if (now < this.wheelLock || Math.abs(e.deltaY) < 12) return
      this.wheelLock = now + 650
      if (s.piece || s.screen === 'feed') this.step(Math.sign(e.deltaY))
    }, { passive: false })
    on(window, 'keydown', e => {
      const s = useStore.getState()
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'Escape') s.back()
      else if (s.storm) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.air.vx += e.key === 'ArrowRight' ? .5 : -.5 }
      else if (this.wheeling() && e.key.startsWith('Arrow')) { e.preventDefault(); this.front += e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1 }
      else if (e.key === 'ArrowLeft') { this.yawV = -5; this.rest = 0 }
      else if (e.key === 'ArrowRight') { this.yawV = 5; this.rest = 0 }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (s.piece || s.screen !== 'saved')) { e.preventDefault(); this.step(e.key === 'ArrowDown' ? 1 : -1) }
    })
    this.off.push(useStore.subscribe((s, p) => {
      if (this.stocked) this.supply()
      if (s.piece !== p.piece || s.closet !== p.closet || s.screen !== p.screen || s.look !== p.look) {
        this.yaw = 0; this.yawV = 0
        if (s.closet !== p.closet || s.screen !== p.screen || s.look !== p.look) { this.list = 0; this.listV = 0 }
      }
      if (s.storm && !p.storm) { this.air = { x: this.air.x, y: 0, vx: .9, vy: .2, gone: 9 }; this.part.set(0) }
      if (!s.storm && p.storm) this.air.gone = 0
      if (s.closet && !p.closet) { this.wheel.set(-2.2); this.front = 0 }
      if (s.storm && p.storm && s.fit !== p.fit) {
        const on = s.fit.filter(id => !p.fit.includes(id))
        if (!this.calm) { this.air.vx += on.length > 1 ? 2.6 : on.length ? .22 : 0; this.air.vy += on.length > 1 ? .5 : 0 }
        // what is already on takes the knock
        for (const it of this.rack.items) if (on.length && p.fit.includes(it.def.id)) it.dent.v += .5
      }
      const swapped = this.swap && s.look && s.fit !== p.fit && this.rack.items.find(i => s.fit.includes(i.def.id) && !p.fit.includes(i.def.id))
      if (swapped) {
        const c = swapped.centre
        swapped.x.set(c.x - this.swap!.dir * this.viewW * .9); swapped.y.set(c.y); swapped.z.set(c.z); swapped.s.set(1); swapped.r.set(0); swapped.sag.set(.4); swapped.together.set(0)
      } else if (s.look && p.look && !s.storm && !p.storm && !s.piece && !p.piece && s.fit !== p.fit) {
        // shuffled: what changed drops in from above, the whole figure takes a turn
        const fresh = this.rack.items.filter(i => s.fit.includes(i.def.id) && !p.fit.includes(i.def.id))
        fresh.forEach((it, n) => { it.x.set(it.centre.x); it.z.set(it.centre.z); it.y.set(it.centre.y + this.viewH * (.35 + n * .08)); it.s.set(.7); it.r.set(0); it.sag.set(.9); it.together.set(0) })
        if (!this.calm) this.rack.yaw.v += 11
      }
      if (s.piece !== p.piece) {
        this.gone = s.piece ? p.piece : null
        // the next piece comes in from where the thumb is pulling it
        const it = p.piece && s.piece ? this.active().items.find(i => i.def.id === s.piece) : null
        if (it) { it.x.set(0); it.y.set(this.restY() - this.dir * this.viewH * .7); it.sag.set(.8) }
      }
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
        const it = this.active().items.find(i => i.def.id === id)
        if (it) { it.r.v += on ? 17 : 6; it.s.v += on ? it.s.x * 2.6 : 0; it.y.v += on ? .9 : -.25 }
      }
      if (s.at !== p.at && s.screen === 'feed') this.knows.add('page')
      if (s.following.length > p.following.length) {
        for (const it of this.actors[s.at]?.items ?? []) if (it.def.worn) it.y.v += .5
        this.actors[s.at].yaw.v += 9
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

  /** One texture a frame, then the shaders in the background: new clothes never freeze a swipe. */
  private heat() {
    const it = this.need.find(i => i.ready && !i.warm); if (!it || this.heating) return
    const maps = new Set(it.meshes.flatMap(m => Object.values(m.material as THREE.Material).filter((t): t is THREE.Texture => t instanceof THREE.Texture)))
    for (const t of maps) if (!this.sent.has(t)) { this.sent.add(t); this.renderer.initTexture(t); return }
    this.heating = true
    this.renderer.setRenderTarget(this.rt)
    const built = this.renderer.compileAsync(it.holder, this.cam, this.scene).catch(() => {})
    Promise.race([built, new Promise(go => setTimeout(go, 1500))]).then(() => { this.heating = false; if (it.ready) it.warm = true })
  }

  /** What else is saved for the same part of the body as this piece of a look. */
  private others(it: Item) {
    const s = useStore.getState(); if (!s.look || s.piece) return []
    const all = [...new Set([...s.saved, ...s.fit])].filter(id => slot(pieceById.get(id)!) === slot(it.def)), at = all.indexOf(it.def.id)
    return [...all.slice(at + 1), ...all.slice(0, at)]
  }

  private toss(id: string) { const s = useStore.getState(); navigator.vibrate?.(s.fit.includes(id) ? 6 : [10, 50, 14]); s.toss(id) }

  /** A person's wardrobe turns; what is saved lies flat. */
  private wheeling() { const s = useStore.getState(); return s.closet && !s.piece && s.screen === 'feed' }
  /** How many places a piece is from the front, the short way round. */
  private near(it: Item) {
    const all = this.active().items, n = all.length, d = all.indexOf(it) - this.wheel.x
    return d - Math.round(d / n) * n
  }

  /** Left alone, the page shows what a thumb could do here: once or twice, until it has been done. */
  private hint(dt: number, mode: string) {
    const s = useStore.getState()
    if (this.drag || this.calm || document.hidden || mode !== 'figure' || s.storm || s.screen === 'index' || this.shown > 2) { this.show = 0; return }
    if ((this.show += dt) < 3.4) return
    this.show = -5
    const it = s.look && !this.knows.has('swap') ? this.rack.items.find(i => s.fit.includes(i.def.id) && this.others(i).length) : null
    if (it) { it.x.v += 3.2; it.r.v += 1.5; this.shown++ }
    else if (s.screen === 'feed' && !this.knows.has('page')) { this.pages.v += s.at < people.length - 1 ? 2.6 : -2.6; this.shown++ }
  }

  /** Next or previous, and which way things travel. */
  private step(d: number) { this.dir = d; useStore.getState().step(d) }

  private listing() { const s = useStore.getState(); return !s.piece && !s.look && (s.closet || s.screen === 'saved') }

  // ------------------------------------------------------------ frame

  private frame(t: number) {
    const raw = (t - this.last) / 1000; this.last = t
    const dt = Math.min(raw, .05), now = t / 1000
    this.pace(raw)
    const s = useStore.getState()
    const saved = s.screen === 'saved'
    const mode: 'figure' | 'closet' | 'piece' = s.piece ? 'piece' : this.listing() ? 'closet' : 'figure'

    // turning: free spin, then settle back to the nearest front
    if (!this.drag) {
      this.yaw += this.yawV * dt; this.yawV *= Math.exp(-dt * 2.6); this.rest += dt
      if (this.rest > 1.6 && mode !== 'piece') this.yaw += (Math.round(this.yaw / 6.28318) * 6.28318 - this.yaw) * (1 - Math.exp(-dt * 2.2))
      if (this.listV) {
        this.list += this.listV * dt; this.listV *= Math.exp(-dt * 3.2)
        if (Math.abs(this.listV) < .01) this.listV = 0
      }
      const c = clamp(this.list, 0, this.listMax)
      if (c !== this.list) { this.list += (c - this.list) * (1 - Math.exp(-dt * 10)); this.listV *= .8 }
    }
    const sway = this.calm ? 0 : Math.sin(now * .55) * .2

    if (this.pageDrag !== null) { this.pages.v = (this.pageDrag - this.pages.x) / Math.max(dt, .008) * .3; this.pages.x = this.pageDrag }
    else this.pages.to(s.at, dt)
    const page = this.pages.x
    const rack = this.rackIn.to(saved ? 1 : 0, dt)
    const wide = this.vw / this.vh > .8
    const shift = this.shift.to(s.screen === 'index' ? 1 : 0, dt)

    // a small dent now and then shows that the clothes answer to touch
    this.idle += dt
    if (mode === 'figure' && this.idle > 4.2 && !this.drag && !this.calm) {
      this.idle = 0
      const worn = this.active().items.filter(i => s.look ? s.fit.includes(i.def.id) : i.def.worn), it = worn[Math.floor(Math.random() * worn.length)]
      if (it) { it.m.uPoke.value.copy(it.centre).add(new THREE.Vector3((Math.random() - .5) * it.size.x * .4, (Math.random() - .5) * it.size.y * .4, it.size.z / 2))
      it.m.uPokeN.value.set(0, 0, 1); it.dent.v += .55 }
    }

    this.hint(dt, mode)
    this.blow(dt)
    if (!(this.drag?.axis && this.wheeling())) this.wheel.to(this.front, dt)
    this.grow.to(1, dt)
    this.actors.forEach((a, i) => {
      const off = i - page
      a.group.visible = Math.abs(off) < .995 && rack < .98
      if (!a.group.visible) { for (const it of a.items) { it.sag.set(1) } return }
      // beside the list of names the figure steps back; on a phone it goes half size
      const small = 1 - shift * (wide ? .06 : .54)
      a.group.scale.setScalar(small)
      a.group.position.y = -off * this.viewH - rack * this.viewH * 1.2 + shift * (wide ? .05 : this.baseY - .47)
      a.group.position.x = shift * this.viewW * (wide ? .2 : .25)
      const here = i === s.at && !saved
      this.pose(a, here ? mode : 'figure', dt, now, off, here ? sway : 0)
      const name = this.names[i].material
      name.opacity += ((here && s.screen === 'feed' && mode === 'figure' ? 1 : s.screen === 'feed' && mode === 'figure' ? 1 : 0) - name.opacity) * (1 - Math.exp(-dt * 9))
      // further back means slower on screen: make up the difference so pages stay sealed
      const nd = this.names[i].userData, size = i === s.at ? lerp(.44, 1, this.grow.x) : 1
      this.names[i].scale.setScalar(nd.w * size)
      this.names[i].position.y = nd.top - nd.w * nd.ratio * size / 2 - off * this.viewH * .118
      this.names[i].position.x = -Math.sin(a.turn.rotation.y) * .05
      const blob = this.blobs[i].material
      blob.opacity += ((here && mode !== 'figure' ? 0 : .5) - blob.opacity) * (1 - Math.exp(-dt * 8))
    })

    // saved pieces hang on their own actor so they can leave their owners
    this.rack.group.visible = rack > .02
    if (this.rack.group.visible || saved) {
      this.rack.group.position.y = (1 - rack) * -this.viewH
      // a hat needs room under the total
      this.rack.group.scale.setScalar(this.room.to(s.look && mode === 'figure' ? (wide ? .95 : .9) : 1, dt))
      this.pose(this.rack, mode, dt, now, 0, sway)
      const m = this.blob.material; m.opacity += ((s.look && s.fit.length && mode === 'figure' ? .5 : 0) - m.opacity) * (1 - Math.exp(-dt * 8))
    }

    this.lifted = this.lift
    this.ground(dt)
    this.caption(dt)
    this.panes(dt)
    this.edges(dt, mode, page)
    this.pass.uniforms.uTime.value = this.calm ? 0 : now

    this.heat()
    // light moves slowly enough for the shadows to be redrawn every other frame
    this.renderer.shadowMap.needsUpdate = this.tick++ % 2 === 0
    this.renderer.setRenderTarget(this.rt); this.renderer.render(this.scene, this.cam)
    this.renderer.setRenderTarget(null); this.renderer.render(this.passScene, this.flatCam)
  }

  private pose(a: Actor, mode: 'figure' | 'closet' | 'piece', dt: number, now: number, off: number, sway: number) {
    const s = useStore.getState()
    const figure = mode === 'figure'
    const turn = a.yaw.to(figure ? this.yaw * (Math.abs(off) < .5 ? 1 : 0) + sway : 0, dt)
    a.turn.rotation.y = turn
    const twist = this.calm ? 0 : clamp(a.yaw.v * .045, -.4, .4)
    const list = a === this.rack ? s.saved.map(id => a.items.find(i => i.def.id === id)!).filter(Boolean) : a.items

    // grid metrics, in world units
    const wide = this.vw / this.vh > .8
    const cols = wide ? 4 : 2, gap = 28 * this.u, cw = (Math.min(this.inner, wide ? 3.1 : 2) + gap) / cols, cell = cw - gap
    // each row: the piece, its mark, then air
    const tall = cell * 1.06, ch = tall + 78 * this.u
    const topPad = (this.head + EDGE) * this.u, botPad = (EDGE * 1.5 + this.bar) * this.u
    if (mode === 'closet') this.listMax = Math.max(0, Math.ceil(list.length / cols) * ch + topPad + botPad - this.viewH)
    const topY = this.baseY + this.viewH / 2 - topPad
    // the grid is fixed to the finger; the clothes swing from it like things on a rail
    const slid = mode === 'closet' ? this.list - a.rail : 0, pull = mode === 'piece' ? this.lift - this.lifted : 0
    a.rail = this.list
    const swing = this.calm ? 0 : a.swing.to(clamp((slid + pull) / Math.max(dt, .008) * -.13, -.5, .5), dt)

    const flying = a === this.rack && figure && (s.storm || this.air.gone < .9)
    a.items.forEach((it, n) => {
      it.loose = null
      const i = list.indexOf(it), on = a === this.rack ? s.look && s.fit.includes(it.def.id) : it.def.worn
      if (i >= 0) it.y.x += slid
      it.tilt = figure ? 0 : swing * (.7 + .6 * ((n * 53) % 10) / 10)
      let x = it.centre.x, y = it.centre.y, z = it.centre.z, k = on ? 1 : 0, r = 0, sag = 0, lean = 0
      if (figure) {
        // empties as it leaves the page, fills as it arrives, feet first
        const lag = clamp((it.centre.y) * .12, 0, .22)
        sag = ease(clamp((Math.abs(off) - .06 - lag * .5) / .55, 0, 1))
        if (!on) { sag = 1; y = it.centre.y }
        if (a !== this.rack && on) {
          // turning the page takes the outfit apart in mid-air, and puts the next one together
          const e = this.calm ? 0 : ease(clamp(Math.abs(off) * 1.3, 0, 1)), w = it.way
          x += (w[0] + Math.sign(w[0]) * .5) * this.viewW * .4 * e; y += (w[1] * .4 + off * .6) * this.viewH * e; z += (w[2] + .6) * 1.5 * e
          r = w[3] * 3.4 * e; lean = w[4] * 1.3 * e; sag *= .5
        }
        if (flying && !on) {
          const T = this.fly(it, n, now)
          x = T.x; y = T.y; z = T.z; k = T.k; lean = T.lean; sag = 0; it.loose = T.face; it.fade += (T.fade - it.fade) * (1 - Math.exp(-dt * 6))
          if (!it.here) { it.x.set(0); it.y.set(this.baseY); it.z.set(-2.5); it.s.set(0) }
          // round the back, out of sight
          if (Math.abs(x - it.x.x) > this.viewW * .95) it.x.set(x)
          if (Math.abs(y - it.y.x) > this.viewH * .85) it.y.set(y)
        }
        const w = a === this.rack ? this.swap : null
        if (w?.out === it) {
          if (on) { x += w.x; it.x.x = lerp(it.x.x, x, .5); r = w.x * .5 }
          else if (Math.abs(it.x.x - it.centre.x) < this.viewW * .8) { x += w.dir * this.viewW * 1.1; k = 1; sag = .5 }
          else this.swap = null
        }
      } else if (mode === 'closet' && a !== this.rack) {
        // the carousel: one piece at the front, the rest going round behind and above it
        const t = this.near(it) * 6.28318 / list.length, c = Math.cos(t), sn = Math.sin(t), f = (1 + c) / 2
        const top = topY + 8 * this.u, low = this.baseY - this.viewH / 2 + (EDGE + this.bar + 66) * this.u, tallest = (top - low) * .6
        x = sn * (wide ? Math.min(this.viewW * .36, 1.5) : this.viewW * .47); z = (c - 1) * .8
        const big = lerp(.36, 1, f ** 7)
        k = Math.min((wide ? 1.1 : this.inner * .74) * big / Math.max(it.solo.x, Math.hypot(it.solo.x, it.solo.z) * .9), tallest * big / it.solo.y, 7) * (it.soft ? 1 : .88)
        y = lerp(top - tallest * .24, low + tallest / 2, f ** 2.6); r = it.face + sn * .8 + clamp(this.wheel.v * .12, -.7, .7) + (this.calm ? 0 : Math.sin(now * .7 + n) * .12)
        lean = clamp(this.wheel.v * -.035, -.3, .3); it.loose = 0
        this.pins.set(it.def.id, [this.vw / 2, this.vh - EDGE - this.bar - 40, clamp((c - .86) * 9, 0, 1)])
      } else if (mode === 'closet') {
        if (i < 0) { k = 0; sag = 1 } else {
          x = (i % cols - (cols - 1) / 2) * cw
          const top = topY - Math.floor(i / cols) * ch + this.list
          y = top - tall / 2
          this.pins.set(it.def.id, [this.vw / 2 + x / this.u, (this.baseY + this.viewH / 2 - top + tall) / this.u + 26])
          z = 0; k = Math.min(cell * .97 / Math.max(it.solo.x, Math.hypot(it.solo.x, it.solo.z) * .94), tall / it.solo.y, it.size.y < .1 && it.size.x < .1 ? 6 : 3.2) * (it.soft ? 1 : .86)
          r = this.yaw + it.face + (this.calm ? 0 : Math.sin(now * .7 + n * 1.3) * .32)
        }
      } else if (it.def.id === s.piece) {
        const room = this.viewH * (this.vh < 620 ? .54 : .62)
        k = Math.min(Math.min(this.inner, 2.1) * (it.soft ? 1 : .9) / Math.max(it.solo.x, Math.hypot(it.solo.x, it.solo.z) * .82), room / it.solo.y, 7.5)
        it.y.x += pull; x = 0; y = this.restY() + this.lift; z = .1; r = this.yaw + it.face + sway * 1.6
        // dragging the price turns it all the way round, one last look
        r += s.pump * 6.28318
        k *= 1 + s.pump * .04
        if (this.leaving?.it === it) {
          // let the air out, slip down to the rack, refill
          const L = this.leaving; L.t += dt
          if (L.t < .34) sag = 1
          else if (L.t < .62) { sag = 1; x = Math.min(this.viewW / 2 - (EDGE + this.bar / 2) * this.u, (210 - this.bar / 2) * this.u); y = this.baseY - this.viewH / 2 + (EDGE + this.bar / 2) * this.u; k = .05 }
          else { this.leaving = null; it.x.set(0); it.y.set(this.restY()); it.s.set(0); it.sag.set(1) }
        }
      } else {
        // everyone else exhales and drops out of the way
        k = on && !s.closet ? .9 : 0; sag = 1
        const way = it.def.id === this.gone ? this.dir : -1
        if (it.def.id === this.gone) k = it.s.x > .02 ? it.s.x : 0
        y = it.y.x + way * this.viewH * .35
        if (Math.abs(it.y.x - this.baseY) > this.viewH) { y = it.y.x; k = 0 }
      }
      // arriving from off stage: come back from below rather than from nowhere
      if (figure && on && it.y.x < this.baseY - this.viewH * .8) it.y.set(this.baseY - this.viewH * .8)
      const lagK = figure ? 1 : .9 + .3 * ((n * 37) % 10) / 10
      it.x.to(x, dt * lagK); it.y.to(y, dt * lagK); it.z.to(z, dt); it.s.to(it.here ? k : 0, dt * lagK); it.r.to(r, dt)
      it.lean += (lean - it.lean) * (1 - Math.exp(-dt * 12))
      it.sag.to(it.here ? sag : 1, dt); it.together.to(figure ? 0 : 1, dt)
      const reach = figure ? 0 : it.size.length() * .55 * it.s.x
      it.away = !figure && Math.abs(it.y.x + a.group.position.y - this.baseY) - reach > this.viewH * .53
      const own = mode === 'figure' ? twist : clamp(it.r.v * .04, -.35, .35)
      it.apply(dt, own, this.calm ? 0 : now + n)
    })
  }

  /** Turns the storm, and moves the words that hang in it. */
  private blow(dt: number) {
    const s = useStore.getState(), A = this.air, on = s.storm && s.fit.length > 0; A.gone += dt
    if (!s.storm && A.gone > 1.5 && this.asked.x < .01) { for (const w of this.words) w.visible = false; return }
    if (!(this.drag?.axis && s.storm)) {
      A.x += A.vx * dt; A.y += A.vy * dt
      const k = 1 - Math.exp(-dt * 1.5), rest = this.calm ? 0 : .045 * (Math.sign(A.vx) || 1)
      A.vx += (rest - A.vx) * k; A.vy += ((this.calm ? 0 : .018) - A.vy) * k
    }
    if (s.storm) { this.part.to(on ? 1 : 0, dt); this.said.to(on ? 1 : 0, dt) }
    this.asked.to(s.storm ? 1 : 0, dt)
    // left alone, a garment leans out of the storm to be taken
    if (s.storm && !on && !this.calm && !this.drag) {
      if ((this.show += dt) > 2.6) { this.show = 0; const all = this.rack.items.filter(i => i.here && Math.abs(i.x.x) < this.viewW * .34 && Math.abs(i.y.x - this.baseY) < this.viewH * .4), it = all[Math.floor(Math.random() * all.length)]; if (it) { it.z.v += 9; it.s.v += it.s.x * 7; it.x.v -= it.x.x * 3 } }
    }
    const z = -.75, d = this.cam.position.z, f = (d - z) / d, k = clamp(this.said.x, -.1, 1.1)
    this.words.forEach((w, i) => {
      const near = i ? k : 1 - k, width = this.inner * f * (this.vw / this.vh > .8 ? (i ? .3 : .5) : 1) * lerp(i ? .7 : .55, 1, near), tall = width * w.userData.ratio
      w.material.opacity = clamp(near * 1.6 - .3, 0, 1) * clamp(this.asked.x, 0, 1); w.visible = w.material.opacity > .01
      w.scale.setScalar(width)
      const top = this.baseY + this.viewH * .445 * f - tall / 2
      w.position.set(0, lerp(this.baseY + .04, top, k), z)
    })
  }

  /** Where a garment is in the storm: on the inside of a drum with the page in the middle of it. */
  private fly(it: Item, n: number, now: number) {
    const A = this.air, N = this.rack.items.length, wrap = (v: number) => ((v % 1) + 1) % 1
    const size = clamp(Math.sqrt(this.viewW * this.viewH / N) * .98, .2, .46), k = size / Math.max(it.solo.x, it.solo.y * .86)
    if (A.gone < 9 && !useStore.getState().storm) {
      // it breaks up past the camera
      const side = Math.sign(it.x.x) || 1
      return { fade: 1, x: it.x.x + side * this.viewW * .9, y: it.y.x + it.way[1] * this.viewH * .3, z: 4.5, k: A.gone < .55 ? k * 1.6 : 0, lean: it.way[4] * 1.6, face: 0 }
    }
    // near ones are large and quick, far ones small, pale and slow
    const near = ((n * .549700 + .2) % 1) ** 1.4, q = .5 + near * 1.1
    const t = (wrap(n * .819173 + A.x * .5 * q) * 2 - 1) * 1.5, R = this.viewW * .62
    let x = R * Math.sin(t), y = this.baseY + (wrap(n * .671044 + A.y * .5 * q) - .5) * (this.viewH + size * 3)
    const said = clamp(this.said.x, 0, 1), wide = this.vw / this.vh > .8, w = this.words[said > .5 ? 1 : 0]
    // it parts around the words, and around whoever is standing there
    const wy = lerp(this.baseY + .04, this.baseY + this.viewH * .42, said), half = (w ? w.scale.x * w.userData.ratio / 2 : .2) + size * .42
    const aside = wide ? clamp((this.inner * (said > .5 ? .2 : .3) + size - Math.abs(x)) / .3, 0, 1) : 1
    y += half * Math.tanh((y - wy) / .1) * aside
    x += (.27 + size * .42) * clamp(this.part.x, 0, 1.1) * Math.tanh(x / .1)
    const bob = this.calm ? 0 : Math.sin(now * .9 + n * 2.1)
    return { x, y: y + bob * .012, fade: clamp(.45 + near * 1.5, 0, 1), z: -1.1 + near * 1.1 + (1 - Math.cos(t)) * 1.3, k: k * lerp(.62, 1.65, near), lean: it.way[4] * .22 + bob * .05 + clamp(A.vx * -.25, -.7, .7), face: -t * .55 }
  }

  private restY() { return this.baseY + this.viewH * (this.vw / this.vh > .8 ? -.02 : .035) }

  /** A soft shadow under the open piece, so it hangs in a room and not on a page. */
  private ground(dt: number) {
    const s = useStore.getState(), it = s.piece ? this.active().items.find(i => i.def.id === s.piece) : null, m = this.floor.material
    const on = it?.here && this.leaving?.it !== it ? .26 * clamp(1 - Math.abs(it.y.x - this.restY()) * 1.6, 0, 1) : 0
    m.opacity += (on - m.opacity) * (1 - Math.exp(-dt * 9)); this.floor.visible = m.opacity > .01
    if (!it) return
    this.floor.position.set(it.x.x, Math.max(this.baseY - this.viewH / 2 + (EDGE + this.bar + 22) * this.u, this.restY() - it.solo.y * it.s.x / 2 - .07), .05)
    this.floor.scale.set(it.solo.x * it.s.x * 1.25, 1, 1)
  }

  /** The open piece's name, set as large as the page allows, behind it. */
  private caption(dt: number) {
    const id = useStore.getState().piece
    if (id && this.title?.id !== id) {
      if (this.title) { this.scene.remove(this.title.mesh); this.title.mesh.material.map?.dispose(); this.title.mesh.geometry.dispose(); this.title.mesh.material.dispose() }
      const mesh = this.sign(pieceById.get(id)!.name, this.vw / this.vh > .8)
      mesh.material.opacity = 0
      this.title = { id, mesh }; this.titleIn.set(0); this.scene.add(mesh)
    }
    const t = this.title; if (!t) return
    const k = this.titleIn.to(id ? 1 : 0, dt), z = -.9, d = this.cam.position.z, f = (d - z) / d, ratio = t.mesh.userData.ratio
    const w = Math.min(this.inner * f, this.viewH * (this.vw / this.vh > .8 ? .24 : .4) * f / ratio)
    t.mesh.visible = k > .01
    t.mesh.material.opacity = clamp(k, 0, 1)
    t.mesh.scale.setScalar(w)
    t.mesh.position.set(0, this.baseY + this.viewH * .445 * f - w * ratio / 2 - (1 - k) * .35, z)
  }

  /** Blur towards an edge only while there is more beyond it, and carry the rack marks along. */
  private edges(dt: number, mode: string, page: number) {
    const e = this.pass.uniforms.uEdge.value as THREE.Vector4, list = mode === 'closet'
    const moving = mode === 'figure' ? clamp(Math.abs(page - Math.round(page)) * 7, 0, 1) : 0
    const top = this.edge[0].to(list ? clamp(this.list / (34 * this.u), 0, 1) : moving, dt), bot = this.edge[1].to(list ? clamp((this.listMax - this.list) / (34 * this.u), 0, 1) : moving, dt)
    if (list) this.head = document.querySelector('.head')?.getBoundingClientRect().bottom ?? this.head
    const head = list ? this.head + 62 : 104, foot = EDGE + this.bar + 76
    this.pass.uniforms.uRamp.value = list ? 84 : 104
    e.set(clamp(top, 0, 1), clamp(bot, 0, 1), head, foot)
    if (!list) return
    document.querySelectorAll<HTMLElement>('[data-pin]').forEach(el => {
      const p = this.pins.get(el.dataset.pin!); if (!p) return
      // gone before it would cross the total or the dock
      const o = Math.min(clamp((p[1] - this.head - 10) / 40, 0, 1), clamp((this.vh - EDGE - this.bar - 16 - p[1]) / 16, 0, 1), p[2] ?? 1)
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
    if (raw > .25 || this.settled || this.need.some(i => i.ready && !i.warm)) { this.frames = this.slow = 0; return }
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
