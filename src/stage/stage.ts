import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { people, pieceById, type Model, type Piece } from '../data'
import { mood, useStore, visiblePieces } from '../store'
import { fabric, motion, studio, type Motion } from './materials'
import { MAX, passMaterial } from './glass'

const FILES = ['tee', 'puffer', 'hoodie', 'coat', 'corset', 'wide', 'jogger', 'puffpant', 'shorts', 'skirt', 'beanie',
  'balaclava', 'shield', 'oval', 'headphones', 'sneaker', 'boot', 'bag', 'strap'] as const

type Sub = { geometry: THREE.BufferGeometry; trim: boolean }
type Kit = Record<string, Sub[]>

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp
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
function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false)
  const g = mesh.geometry, out = new THREE.BufferGeometry(), v = new THREE.Vector3()
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3)
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), lin = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld)
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3)
    v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, i * 3)
  }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  if (g.attributes.uv) out.setAttribute('uv', g.attributes.uv)
  const col = g.attributes.color, C = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) C.fill(col ? lerp(.25, 1, Math.pow(col.getX(i), .8)) : 1, i * 3, i * 3 + 3)
  out.setAttribute('color', new THREE.BufferAttribute(C, 3))
  const m = g.morphAttributes.position?.[0]
  if (m) {
    const M = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) v.fromBufferAttribute(m, i).applyMatrix3(lin).toArray(M, i * 3)
    out.morphAttributes.position = [new THREE.BufferAttribute(M, 3)]
    out.morphTargetsRelative = true
  }
  out.setIndex(g.index)
  out.computeBoundingBox(); out.computeBoundingSphere()
  return out
}

/** One wardrobe piece on stage. `flat` 1 is the paper pattern, 0 is full, below 0 is overfilled. */
class Item {
  holder = new THREE.Group()
  meshes: THREE.Mesh[] = []
  centre = new THREE.Vector3()
  size = new THREE.Vector3()
  m: Motion = motion()
  x = new Spring(0, 90, .82); y = new Spring(0, 90, .82); z = new Spring(0, 90, .9)
  s = new Spring(1, 110, .72); r = new Spring(0, 60, .8); flat = new Spring(1, 46, .52)
  dent = new Spring(0, 260, .16); pressed = false
  /** Shoes stand apart when worn and close up when shown alone. */
  private pair: { o: THREE.Object3D; side: number; dx: number }[] = []
  together = new Spring(0, 70, .8)
  solo = new THREE.Vector3()
  face = 0

  constructor(public def: Piece, kit: Kit) {
    const body = fabric(def.fabric, def.color, this.m)
    const trim = fabric(def.trimFabric ?? (def.model === 'sneaker' || def.model === 'boot' ? 'rubber' : def.fabric), def.trim, this.m)
    const inner = new THREE.Group()
    const put = (model: Model | 'strap', place?: (o: THREE.Object3D) => void) => {
      const g = new THREE.Group()
      for (const sub of kit[model]) {
        const mesh = new THREE.Mesh(sub.geometry, sub.trim ? trim : body)
        mesh.morphTargetInfluences = [1]
        mesh.castShadow = mesh.receiveShadow = true
        mesh.frustumCulled = false
        mesh.userData.item = this
        this.meshes.push(mesh); g.add(mesh)
      }
      place?.(g); inner.add(g)
    }
    if (def.model === 'sneaker' || def.model === 'boot') {
      const dx = def.model === 'boot' ? .125 : .168
      put(def.model, o => { this.pair.push({ o, side: 1, dx }) })
      put(def.model, o => { o.scale.x = -1; this.pair.push({ o, side: -1, dx }) })
      this.stand()
      this.face = -.75
    } else if (def.model === 'bag') {
      const place = (o: THREE.Object3D) => { o.position.set(.325, .60, .20); o.rotation.y = -.3 }
      put('bag', place); put('strap', place)
    } else put(def.model)
    inner.updateWorldMatrix(true, true)
    const b = new THREE.Box3()
    for (const mesh of this.meshes) b.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld))
    b.getCenter(this.centre); b.getSize(this.size)
    this.solo.copy(this.size)
    if (this.pair.length) this.solo.x = .34
    inner.position.copy(this.centre).negate()
    this.holder.add(inner)
    this.x.set(this.centre.x); this.y.set(this.centre.y); this.z.set(this.centre.z)
  }

  private stand() {
    const t = this.together.x
    for (const { o, side, dx } of this.pair) { o.position.x = side * lerp(dx, .078, t); o.position.z = side * .035 * t; o.rotation.y = side * lerp(.16, .05, t) }
  }

  poke(hit: THREE.Intersection) {
    this.m.uPoke.value.copy(hit.object.worldToLocal(hit.point.clone()))
    const n = hit.face!.normal.clone()
    // always press away from the finger, whichever way the face winds
    const eye = hit.object.worldToLocal(new THREE.Vector3(0, 1, 8)).sub(this.m.uPoke.value)
    if (n.dot(eye) < 0) n.negate()
    this.m.uPokeN.value.copy(n); this.pressed = true
  }

  apply(dt: number, twist: number, breath: number) {
    this.holder.position.set(this.x.x, this.y.x, this.z.x)
    this.holder.scale.setScalar(Math.max(.0001, this.s.x))
    this.holder.rotation.y = this.r.x
    this.holder.visible = this.s.x > .02
    if (this.pair.length) this.stand()
    for (const mesh of this.meshes) mesh.morphTargetInfluences![0] = Math.min(1, this.flat.x) // past 1 it would turn inside out
    this.m.uDent.value = this.dent.to(this.pressed ? .062 : 0, dt)
    this.m.uTwist.value = twist; this.m.uBreath.value = breath
  }
}

class Actor {
  group = new THREE.Group()
  turn = new THREE.Group()
  items: Item[] = []
  yaw = new Spring(0, 60, .85)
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
  private wall: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private hemi = new THREE.HemisphereLight('#fff', '#888', .55)
  private key = new THREE.DirectionalLight('#fff', 1.5)
  private kit: Kit = {}
  private actors: Actor[] = []
  private rack = new Actor()
  private names: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  private blobs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  private ray = new THREE.Raycaster()
  private title: { id: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> } | null = null
  private titleIn = new Spring(0, 90, .9)
  private pages = new Spring(0, 70, .86)
  private rackIn = new Spring(0, 80, 1)
  private shift = new Spring(0, 70, .9)
  private yaw = 0; private yawV = 0; private rest = 0
  private list = 0; private listV = 0; private listMax = 0
  private drag: null | { id: number; x: number; y: number; t: number; dx: number; dy: number; axis: '' | 'x' | 'y'; hit: Item | null; v: number; page: number; list: number } = null
  private pageDrag: number | null = null
  private last = 0; private slow = 0; private frames = 0
  private dpr = Math.min(devicePixelRatio || 1, 2)
  private vw = 1; private vh = 1; private viewH = 2.5; private viewW = 1.2; private baseY = 1
  private press = new WeakMap<Element, Spring>()
  private glassOn = new WeakMap<Element, Spring>()
  private idle = 0
  private leaving: { it: Item; t: number } | null = null
  private wheelLock = 0
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private raf = 0
  private alive = true
  private off: (() => void)[] = []

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.pass.uniforms.uScene.value = this.rt.texture
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pass); quad.frustumCulled = false
    this.passScene.add(quad)

    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() },
        uEdge: { value: 0 }, uV: { value: 0 }, uTime: { value: 0 }, uRack: { value: 0 }, uAspect: { value: 1 }, uHoriz: { value: .2 },
      },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: `
        varying vec2 u; uniform vec3 uA, uB, uC; uniform float uEdge, uV, uTime, uRack, uAspect, uHoriz;
        vec3 room(vec3 c, float y){
          // a seamless cove: light pools on the floor and climbs the wall from the left
          float floorLit = smoothstep(uHoriz + .10, uHoriz - .16, y);
          float wall = .60 + .62 * smoothstep(1.15, .1, distance(vec2(u.x * .8, y), vec2(.12, .74)));
          return c * mix(wall, 1.02 - .22 * abs(u.x - .45), floorLit);
        }
        void main(){
          // the next person's colour rises behind them with a liquid lip
          float lip = uEdge + uV * (sin(u.x * 3.14159) * .9 - .45) + uV * .12 * sin(u.x * 9. + uTime * 2.);
          float k = smoothstep(-.0012, .0012, lip - u.y);
          vec3 c = mix(room(uA, u.y - uEdge), room(uB, u.y - uEdge + 1.), k);
          gl_FragColor = vec4(mix(c, uC * (.72 + .36 * smoothstep(1.3, .0, distance(u, vec2(.2, .85)))), uRack), 1.);
        }`,
    }))
    this.wall.frustumCulled = false; this.wall.renderOrder = -10
    this.scene.add(this.wall, this.hemi, this.key, this.key.target, this.rack.group)
    this.key.position.set(-2.4, 4.6, 4.2); this.key.target.position.set(0, .9, 0)
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.radius = 5
    this.key.shadow.bias = -.0006; this.key.shadow.normalBias = .012
    Object.assign(this.key.shadow.camera, { left: -1.5, right: 1.5, top: 1.7, bottom: -1.7, near: 1, far: 12 })
    this.scene.environment = studio(this.renderer)
    this.scene.environmentIntensity = .9

    this.bind()
    this.resize()
  }

  /** Loads everything, reporting 0..1. */
  async load(progress: (n: number) => void) {
    const loader = new GLTFLoader()
    let done = 0
    await Promise.all([
      document.fonts.load('80px Basteleur', 'Wear'),
      ...FILES.map(async f => {
        const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${f}.glb`)
        this.kit[f] = []
        g.scene.traverse(o => {
          const mesh = o as THREE.Mesh
          if (mesh.isMesh) this.kit[f].push({ geometry: unpack(mesh), trim: (mesh.material as THREE.Material).name.startsWith('trim') })
        })
        progress(++done / FILES.length)
      }),
    ])
    if (!this.alive) return
    for (const p of people) {
      const a = new Actor()
      for (const d of p.pieces) a.add(new Item(d, this.kit))
      for (const it of a.items) if (!it.def.worn) it.s.set(0)
      this.actors.push(a); this.scene.add(a.group)
      const name = this.sign(p.name, p.ink); this.names.push(name); a.group.add(name)
      const blob = this.shade(p.ground); this.blobs.push(blob); a.group.add(blob)
    }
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
    this.rt.dispose(); this.renderer.dispose()
  }

  private sign(text: string, ink: string, oneLine = false) {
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
    const px = lines.length > 1 ? 400 : 620, lead = px * .9
    g.font = `${px}px Basteleur`
    const m = lines.map(l => g.measureText(l)), wide = m.map(k => k.actualBoundingBoxLeft + k.actualBoundingBoxRight)
    c.width = Math.ceil(Math.max(...wide)) + pad * 2
    c.height = Math.ceil(m[0].actualBoundingBoxAscent + lead * (lines.length - 1) + m[m.length - 1].actualBoundingBoxDescent) + pad * 2
    g.font = `${px}px Basteleur`; g.fillStyle = '#fff'
    lines.forEach((l, i) => g.fillText(l, (c.width - wide[i]) / 2 + m[i].actualBoundingBoxLeft, pad + m[0].actualBoundingBoxAscent + lead * i))
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, c.height / c.width),
      new THREE.MeshBasicMaterial({ map: t, color: ink, transparent: true, depthWrite: false }))
    mesh.renderOrder = -5; mesh.userData.ratio = c.height / c.width
    return mesh
  }

  private shade(ground: string) {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${(.5 + .5 * Math.cos(Math.PI * i / 10)) ** 1.5})`)
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.25, .75), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), color: new THREE.Color(ground).multiplyScalar(.12), transparent: true, depthWrite: false,
    }))
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -4; mesh.position.set(0, 0, .02)
    return mesh
  }

  // ------------------------------------------------------------ layout

  private resize = () => {
    this.vw = innerWidth; this.vh = innerHeight
    const a = this.vw / this.vh
    this.viewH = Math.max(2.5, 1.2 / a); this.viewW = this.viewH * a
    const d = this.viewH / 2 / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))
    this.baseY = this.viewH * (.5 - Math.max(.125, 106 / this.vh))
    this.cam.aspect = a; this.cam.position.set(0, this.baseY + .32, d); this.cam.lookAt(0, this.baseY, 0)
    this.cam.updateProjectionMatrix()
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.vw, this.vh, false)
    const w = Math.floor(this.vw * this.dpr), h = Math.floor(this.vh * this.dpr)
    this.rt.setSize(w, h)
    this.pass.uniforms.uRes.value.set(w, h); this.pass.uniforms.uDpr.value = this.dpr
    this.wall.material.uniforms.uHoriz.value = .15
    for (const n of this.names) {
      const z = -.75, k = (d - z) / d
      const w = Math.min(this.viewW * .92, 2.5) * k
      const width = Math.min(w, this.viewH * .34 / n.userData.ratio * k)
      n.scale.setScalar(width)
      const top = this.baseY + this.viewH * (this.vw < 700 ? .445 : .46) * k
      n.userData.y = top - width * n.userData.ratio / 2
      n.position.set(0, n.userData.y, z)
    }
  }

  // ------------------------------------------------------------ input

  private hit(x: number, y: number) {
    const a = this.active()
    this.ray.setFromCamera(new THREE.Vector2(x / this.vw * 2 - 1, 1 - y / this.vh * 2), this.cam)
    const meshes = a.items.filter(i => i.holder.visible && i.flat.x < .6).flatMap(i => i.meshes)
    const h = this.ray.intersectObjects(meshes, false)[0]
    return h ? { h, item: h.object.userData.item as Item } : null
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
      const got = this.hit(e.clientX, e.clientY)
      got?.item.poke(got.h)
      if (got) navigator.vibrate?.(6)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, axis: '', hit: got?.item ?? null, v: 0, page: this.pages.x, list: this.list }
      this.yawV = 0; this.listV = 0; this.idle = 0
    })
    on(this.canvas, 'pointermove', e => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) {
        if (!d && e.pointerType === 'mouse' && this.actors.length) this.canvas.style.cursor = this.hit(e.clientX, e.clientY) ? 'pointer' : 'grab'
        return
      }
      const now = performance.now(), dx = e.clientX - d.x, dy = e.clientY - d.y, step = Math.max(8, now - d.t)
      if (!d.axis && Math.hypot(dx, dy) > 9) {
        d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        if (d.hit) d.hit.pressed = false
      }
      if (d.axis === 'x') {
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
        }
      }
      d.dx = dx; d.dy = dy; d.t = now
    })
    const up = (e: PointerEvent) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      this.drag = null
      if (d.hit) d.hit.pressed = false
      const s = useStore.getState()
      if (e.type === 'pointercancel') { this.pageDrag = null; return }
      if (!d.axis) { if (d.hit && !s.piece) s.open(d.hit.def.id); return }
      if (d.axis === 'y') {
        if (this.listing()) this.listV = -d.v / this.vh * this.viewH
        else {
          const dir = Math.abs(d.dy) > this.vh * .16 || Math.abs(d.v) > 420 ? -Math.sign(d.dy) : 0
          if (this.pageDrag !== null) { this.pages.x = this.pageDrag; this.pages.v = -d.v / this.vh; this.pageDrag = null }
          if (dir && (s.piece || s.screen === 'feed')) { s.step(dir); navigator.vibrate?.(8) }
        }
      }
    }
    on(this.canvas, 'pointerup', up); on(this.canvas, 'pointercancel', up)
    on(this.canvas, 'wheel', e => {
      e.preventDefault()
      const s = useStore.getState()
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.yaw -= e.deltaX * .004; this.rest = 0; return }
      if (this.listing()) { this.list = clamp(this.list + e.deltaY * .0022, 0, this.listMax); return }
      const now = performance.now()
      if (now < this.wheelLock || Math.abs(e.deltaY) < 12) return
      this.wheelLock = now + 650
      if (s.piece || s.screen === 'feed') s.step(Math.sign(e.deltaY))
    }, { passive: false })
    on(window, 'keydown', e => {
      const s = useStore.getState()
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'Escape') s.back()
      else if (e.key === 'ArrowLeft') { this.yawV = -5; this.rest = 0 }
      else if (e.key === 'ArrowRight') { this.yawV = 5; this.rest = 0 }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (s.piece || s.screen !== 'saved')) { e.preventDefault(); s.step(e.key === 'ArrowDown' ? 1 : -1) }
    })
    this.off.push(useStore.subscribe((s, p) => {
      if (s.piece !== p.piece || s.closet !== p.closet || s.screen !== p.screen) {
        this.yaw = 0; this.yawV = 0
        if (s.closet !== p.closet || s.screen !== p.screen) { this.list = 0; this.listV = 0 }
      }
      if (s.saved.length > p.saved.length && s.piece) {
        const it = this.active().items.find(i => i.def.id === s.piece)
        if (it && s.screen !== 'saved') this.leaving = { it, t: 0 }
      }
      if (s.following.length > p.following.length) {
        for (const it of this.actors[s.at]?.items ?? []) if (it.def.worn) { it.flat.v -= 5; it.y.v += .9 }
      }
    }))
  }

  private listing() { const s = useStore.getState(); return !s.piece && (s.closet || s.screen === 'saved') }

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
      const worn = this.actors[s.at].items.filter(i => i.def.worn), it = worn[Math.floor(Math.random() * worn.length)]
      it.m.uPoke.value.copy(it.centre).add(new THREE.Vector3((Math.random() - .5) * it.size.x * .4, (Math.random() - .5) * it.size.y * .4, it.size.z / 2))
      it.m.uPokeN.value.set(0, 0, 1); it.dent.v += 1.1
    }

    this.actors.forEach((a, i) => {
      const off = i - page
      a.group.visible = Math.abs(off) < 1.02 && rack < .98
      if (!a.group.visible) { for (const it of a.items) { it.flat.set(1) } return }
      // beside the list of names the figure steps back; on a phone it goes half size
      const small = 1 - shift * (wide ? .06 : .5)
      a.group.scale.setScalar(small)
      a.group.position.y = -off * this.viewH - rack * this.viewH * 1.2 + shift * (wide ? .05 : this.baseY - .47)
      a.group.position.x = shift * this.viewW * (wide ? .2 : .29)
      const here = i === s.at && !saved
      this.pose(a, here ? mode : 'figure', dt, now, off, here ? sway : 0)
      const name = this.names[i].material
      name.opacity += ((here && s.screen === 'feed' && mode === 'figure' ? 1 : s.screen === 'feed' && mode === 'figure' ? 1 : 0) - name.opacity) * (1 - Math.exp(-dt * 9))
      // further back means slower on screen: make up the difference so pages stay sealed
      this.names[i].position.y = this.names[i].userData.y - off * this.viewH * .118
      this.names[i].position.x = -Math.sin(a.turn.rotation.y) * .05
      const blob = this.blobs[i].material
      blob.opacity += ((here && mode !== 'figure' ? 0 : 1) - blob.opacity) * (1 - Math.exp(-dt * 8))
    })

    // saved pieces hang on their own actor so they can leave their owners
    this.rack.group.visible = rack > .02
    if (this.rack.group.visible || saved) {
      for (const id of s.saved) if (!this.rack.items.some(i => i.def.id === id)) {
        const it = new Item(pieceById.get(id)!, this.kit); it.s.set(0); this.rack.add(it)
      }
      this.rack.group.position.y = (1 - rack) * -this.viewH
      this.pose(this.rack, mode === 'piece' ? 'piece' : 'closet', dt, now, 0, sway)
    }

    const u = this.wall.material.uniforms, i0 = clamp(Math.floor(page), 0, people.length - 1), i1 = clamp(i0 + 1, 0, people.length - 1)
    u.uA.value.set(people[i0].ground); u.uB.value.set(people[i1].ground)
    u.uEdge.value = clamp(page - i0, 0, 1); u.uV.value = this.calm ? 0 : clamp(this.pages.v * .035, -.13, .13) * Math.min(1, u.uEdge.value * 8)
    if (page < 0) { u.uB.value.copy(u.uA.value) }
    u.uTime.value = now; u.uRack.value = ease(clamp(rack, 0, 1))
    u.uC.value.lerp(new THREE.Color(mood({ ...s, screen: 'saved' }).ground), rack < .05 ? 1 : 1 - Math.exp(-dt * 6))
    const m = mood(s)
    this.hemi.groundColor.lerp(new THREE.Color(m.ground), 1 - Math.exp(-dt * 6))

    this.caption(dt)
    this.panes(dt, m.ink)
    this.pass.uniforms.uTime.value = this.calm ? 0 : now

    this.renderer.setRenderTarget(this.rt); this.renderer.render(this.scene, this.cam)
    this.renderer.setRenderTarget(null); this.renderer.render(this.passScene, this.flatCam)
  }

  private pose(a: Actor, mode: 'figure' | 'closet' | 'piece', dt: number, now: number, off: number, sway: number) {
    const s = useStore.getState()
    const figure = mode === 'figure'
    const turn = a.yaw.to(figure ? this.yaw * (Math.abs(off) < .5 ? 1 : 0) + sway : 0, dt)
    a.turn.rotation.y = turn
    const twist = this.calm ? 0 : clamp(a.yaw.v * .055, -.55, .55)
    const list = a === this.rack ? s.saved.map(id => a.items.find(i => i.def.id === id)!).filter(Boolean) : a.items

    // grid metrics, in world units
    const wide = this.vw / this.vh > .8
    const cols = wide ? 4 : 2, W = Math.min(this.viewW, wide ? 3.1 : 2) * .94, cw = W / cols, ch = cw * (wide ? 1.12 : 1.14)
    const topPad = this.viewH * (a === this.rack ? .2 : .115), botPad = this.viewH * .15
    if (mode === 'closet') this.listMax = Math.max(0, Math.ceil(list.length / cols) * ch + topPad + botPad - this.viewH)
    const topY = this.baseY + this.viewH / 2 - topPad

    a.items.forEach((it, n) => {
      const i = list.indexOf(it)
      let x = it.centre.x, y = it.centre.y, z = it.centre.z, k = it.def.worn ? 1 : 0, r = 0, flat = 0
      if (figure) {
        // empties as it leaves the page, fills as it arrives, feet first
        const lag = clamp((it.centre.y) * .12, 0, .22)
        flat = ease(clamp((Math.abs(off) - .06 - lag * .5) / .55, 0, 1))
        if (!it.def.worn) { flat = 1; y = it.centre.y }
      } else if (mode === 'closet') {
        if (i < 0) { k = 0; flat = 1 } else {
          const c = i % cols, row = Math.floor(i / cols), inRow = Math.min(cols, wide ? cols : cols)
          x = (c - (inRow - 1) / 2) * cw
          y = topY - (row + .5) * ch + this.list
          z = 0; k = Math.min(cw * .92 / it.solo.x, ch * .9 / it.solo.y, 3.6)
          r = this.yaw + it.face + (this.calm ? 0 : Math.sin(now * .7 + n * 1.3) * .32)
        }
      } else if (it.def.id === s.piece) {
        const room = this.viewH * (this.vh < 620 ? .54 : .62)
        k = Math.min(Math.min(this.viewW, 2.3) * (it.def.model === 'shield' || it.def.model === 'oval' ? .86 : 1.02) / it.solo.x, room / it.solo.y, 7.5)
        x = 0; y = this.restY(); z = .1; r = this.yaw + it.face + sway * 1.6
        flat = -.42 * s.pump
        k *= 1 + s.pump * .05
        if (this.leaving?.it === it) {
          // let the air out, slip down to the rack, refill
          const L = this.leaving; L.t += dt
          if (L.t < .34) flat = 1
          else if (L.t < .62) { flat = 1; y = this.baseY - this.viewH * .46; k = .06 }
          else { this.leaving = null; it.x.set(0); it.y.set(this.restY()); it.s.set(0); it.flat.set(1) }
        }
      } else {
        // everyone else exhales and drops out of the way
        k = it.def.worn && !s.closet && a !== this.rack ? .9 : 0; flat = 1; y = it.y.x - this.viewH * .35
        if (it.y.x < this.baseY - this.viewH) { y = it.y.x; k = 0 }
      }
      // arriving from off stage: come back from below rather than from nowhere
      if (figure && it.def.worn && it.y.x < this.baseY - this.viewH * .8) it.y.set(this.baseY - this.viewH * .8)
      const lagK = figure ? 1 : .8 + .45 * ((n * 37) % 10) / 10
      it.x.to(x, dt * lagK); it.y.to(y, dt * lagK); it.z.to(z, dt); it.s.to(k, dt * lagK); it.r.to(r, dt)
      it.flat.to(flat, dt); it.together.to(figure ? 0 : 1, dt)
      const breath = this.calm || it.flat.x > .5 ? 0 : Math.sin(now * 1.5 + n) * .0011
      const own = mode === 'figure' ? twist : clamp(it.r.v * .05, -.5, .5)
      it.apply(dt, own, breath)
    })
  }

  private restY() { return this.baseY + this.viewH * (this.vw / this.vh > .8 ? -.02 : .035) }

  /** The open piece's name, set as large as the page allows, behind it. */
  private caption(dt: number) {
    const id = useStore.getState().piece
    if (id && this.title?.id !== id) {
      if (this.title) { this.scene.remove(this.title.mesh); this.title.mesh.material.map?.dispose(); this.title.mesh.geometry.dispose(); this.title.mesh.material.dispose() }
      const mesh = this.sign(pieceById.get(id)!.name, mood(useStore.getState()).ink, this.vw / this.vh > .8)
      mesh.material.opacity = 0
      this.title = { id, mesh }; this.titleIn.set(0); this.scene.add(mesh)
    }
    const t = this.title; if (!t) return
    const k = this.titleIn.to(id ? 1 : 0, dt), z = -.9, d = this.cam.position.z, f = (d - z) / d, ratio = t.mesh.userData.ratio
    const w = Math.min(this.viewW * .9 * f, this.viewH * (this.vw / this.vh > .8 ? .24 : .4) * f / ratio)
    t.mesh.visible = k > .01
    t.mesh.material.opacity = clamp(k, 0, 1)
    t.mesh.scale.setScalar(w)
    t.mesh.position.set(0, this.baseY + this.viewH * .445 * f - w * ratio / 2 - (1 - k) * .35, z)
  }

  /** Hand the interface's boxes to the glass pass. */
  private panes(dt: number, ink: string) {
    const els = document.querySelectorAll<HTMLElement>('[data-glass]')
    const { uBox, uArg, uCount, uInk } = this.pass.uniforms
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
    uCount.value = n; uInk.value.set(ink)
  }

  /** Trade resolution for smoothness on slower phones. */
  private pace(raw: number) {
    if (raw > .25) return
    this.frames++; if (raw > .0225) this.slow++
    if (this.frames < 90) return
    if (this.slow > 60 && this.dpr > 1) { this.dpr = Math.max(1, this.dpr - .25); this.resize() }
    this.frames = this.slow = 0
  }
}
