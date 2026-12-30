import * as THREE from 'three'
import { photo as src, photos, type Meta, type Model, type Piece } from '../data'

export const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp
export const ease = (t: number) => t * t * (3 - 2 * t)

/** Critically tunable spring; damping below 1 overshoots. */
export class Spring {
  v = 0
  constructor(public x = 0, public k = 120, public z = .8) {}
  to(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n, c = 2 * this.z * Math.sqrt(this.k)
    for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - c * this.v) * h; this.x += this.v * h }
    return this.x
  }
  set(x: number) { this.x = x; this.v = 0 }
}

export async function fetchMap(url: string) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(url, { cache: n ? 'reload' : 'default' }); if (!r.ok) throw new Error(`${url}: ${r.status}`)
      // decoded away from the page, so a swipe never waits for a picture
      const bitmap = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', imageOrientation: 'flipY' })
      const t = new THREE.Texture(bitmap); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true
      return t
    } catch (e) { if (n === 3) throw e; await new Promise(go => setTimeout(go, 300 * 2 ** n)) }
  }
}

/** Every garment twice: a small photograph that is always there, and a sharp one while it is on screen. */
export class Prints {
  private small = new Map<Model, Promise<THREE.Texture | null>>()
  private large = new Map<Model, Promise<THREE.Texture | null>>()
  /** Where cloth is and where it is not, for the finger. */
  readonly masks = new Map<Model, { w: number; h: number; a: Uint8ClampedArray }>()

  thumb(id: Model) {
    let p = this.small.get(id)
    if (!p) {
      p = fetchMap(src(id, true)).then(t => {
        const c = document.createElement('canvas'), i = t.image as ImageBitmap, k = 72 / Math.max(i.width, i.height); c.width = Math.ceil(i.width * k); c.height = Math.ceil(i.height * k)
        const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0, c.width, c.height)
        this.masks.set(id, { w: c.width, h: c.height, a: g.getImageData(0, 0, c.width, c.height).data })
        return t
      }).catch(() => { this.small.delete(id); return null })
      this.small.set(id, p)
    }
    return p
  }
  sharp(id: Model) {
    let p = this.large.get(id)
    if (!p) { p = fetchMap(src(id)).catch(() => { this.large.delete(id); return null }); this.large.set(id, p) }
    return p
  }
  /** Phones cannot hold the whole catalogue sharp: what is off screen goes back to its small print. */
  keep(ids: Set<Model>) {
    for (const [id, p] of this.large) if (!ids.has(id)) { this.large.delete(id); p.then(t => { t?.dispose(); (t?.image as ImageBitmap | undefined)?.close() }) }
  }
}

const material = () => new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: {
    map: { value: null }, uLod: { value: 0 }, uSwing: { value: 0 }, uWave: { value: 0 }, uTime: { value: 0 }, uRatio: { value: 1 },
    uPoke: { value: new THREE.Vector2(.5, .5) }, uDent: { value: 0 }, uPale: { value: 0 }, uLift: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv; varying float vShade;
    uniform float uSwing, uWave, uTime, uRatio, uDent; uniform vec2 uPoke;
    void main(){
      vUv = uv; vec2 p = position.xy; float t = 1. - uv.y;
      // held at the shoulders, free at the hem
      float w = sin(t * 6.5 - uTime * 5. + uv.x * 2.4) * uWave * t;
      p.x += uSwing * t * t + w * .05; p.y += abs(uSwing) * t * t * .22;
      // pressed: the cloth gathers under the finger
      vec2 d = (uv - uPoke) * vec2(1., uRatio); float near = exp(-dot(d, d) * 26.);
      p -= (uv - uPoke) * near * uDent;
      vShade = w * .22 + uSwing * (uv.x - .5) * t * .5 - near * uDent * .35;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0., 1.);
    }`,
  fragmentShader: `
    varying vec2 vUv; varying float vShade;
    uniform sampler2D map; uniform float uLod, uPale, uRatio, uLift;
    void main(){
      vec4 t = texture2D(map, vUv, -.6); t.rgb *= 1. + vShade;
      t.rgb = mix(t.rgb, vec3(1.), uPale);
      // light from the upper left: a tight shadow where the cloth lies, a wider one where it lifts
      float a = textureLod(map, vUv + vec2(-.005, .007 / uRatio) * uLift, uLod).a * .20 + textureLod(map, vUv + vec2(-.011, .017 / uRatio) * uLift, uLod + 1.6).a * .13;
      float s = a * (1. - t.a) * (1. - uPale);
      gl_FragColor = vec4(t.rgb * t.a, t.a + s);
    }`,
})
const sheet = new THREE.PlaneGeometry(1, 1, 10, 14)

/** One garment on the page: a photograph that hangs, sways and gives way under a finger. */
export class Item {
  readonly meta
  mesh = new THREE.Mesh(sheet, material())
  /** Centre in css px, y down; size in css px per unit of cloth; lean in radians. */
  x = new Spring(0, 150, .86); y = new Spring(0, 150, .86); s = new Spring(0, 150, .86); r = new Spring(0, 90, .6)
  swing = new Spring(0, 85, .24); dent = new Spring(0, 190, .3)
  pressed = false; pale = 0; z = 0
  ready = false
  private asked = false; private fine = false; private want = false
  /** Five numbers from -1 to 1 that are always the same for this piece. */
  way = [0, 0, 0, 0, 0]
  readonly soft: boolean

  constructor(readonly def: Piece, private prints: Prints) {
    this.meta = photos[def.model]
    const n = def.id.length * 7 + def.id.charCodeAt(def.id.length - 2) * 13 + def.id.charCodeAt(0)
    this.way = this.way.map((_, i) => ((n * (i + 3) * .618034) % 1) * 2 - 1)
    this.soft = this.meta.kind === 'top' || this.meta.kind === 'bottom'
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mat.uniforms.uRatio.value = this.meta.h / this.meta.w
  }
  private get mat() { return this.mesh.material as THREE.ShaderMaterial }
  get w() { return this.meta.w } get h() { return this.meta.h }

  private put(t: THREE.Texture) {
    this.mat.uniforms.map.value = t; this.mat.uniforms.uLod.value = Math.log2((t.image as ImageBitmap).width / 130); this.ready = true
  }
  async thumb() {
    if (this.asked) return; this.asked = true
    const t = await this.prints.thumb(this.def.model); if (!t) { this.asked = false; return }
    if (!this.fine) this.put(t)
  }
  async load(warm: (t: THREE.Texture) => void) {
    this.thumb(); if (this.want) return; this.want = true
    const t = await this.prints.sharp(this.def.model)
    if (!this.want) return; if (!t) { this.want = false; return }
    warm(t); this.fine = true; this.put(t)
  }
  async unload() {
    if (!this.want) return; this.want = this.fine = false
    const t = await this.prints.thumb(this.def.model); if (t && !this.want) this.put(t); else if (!this.want) this.ready = false
  }

  /** Whether there is cloth at this point, in the item's own space; or how far from its middle, in px. */
  under(px: number, py: number) {
    const k = this.s.x, c = Math.cos(this.r.x), s = Math.sin(this.r.x), dx = px - this.x.x, dy = py - this.y.x
    const pad = this.meta, W = this.w * k * (1 + 2 * pad.pad), H = this.h * k * (1 + 2 * pad.padY)
    const u = (dx * c + dy * s) / W + .5, v = (-dx * s + dy * c) / H + .5, m = this.prints.masks.get(this.def.model)
    const on = !!m && u > 0 && u < 1 && v > 0 && v < 1 && m.a[(Math.floor((1 - v) * m.h) * m.w + Math.floor(u * m.w)) * 4 + 3] > 90
    return { on, u, v: 1 - v, far: Math.hypot(dx, dy) }
  }
  poke(u: number, v: number) { this.mat.uniforms.uPoke.value.set(u, v); this.pressed = true }

  apply(dt: number, now: number, shown: boolean, wave: number) {
    const m = this.mesh, k = this.s.x, U = this.mat.uniforms
    const hem = this.h * k, to = this.soft && hem > 1 ? clamp(-this.x.v / hem * .06 - this.r.v * .05, -.22, .22) : 0
    U.uSwing.value = this.swing.to(to, dt)
    U.uWave.value = this.soft ? clamp(wave + Math.abs(this.y.v) / 2600 + Math.abs(this.x.v) / 3600, 0, 1.1) : 0; U.uTime.value = now
    U.uDent.value = this.dent.to(this.pressed ? (this.soft ? .2 : .07) : 0, dt); U.uPale.value = this.pale
    m.visible = this.ready && shown && k > .004
    m.position.set(this.x.x, -this.y.x, 0); m.rotation.z = -this.r.x; m.renderOrder = this.z
    m.scale.set(this.w * k * (1 + 2 * this.meta.pad), hem * (1 + 2 * this.meta.padY), 1)
  }
}

export interface Spot { x: number; y: number; s: number; r: number; z: number }
/** Lays an outfit out the way a stylist would: top at the upper left, what goes under it to the lower right, small things in the gaps. */
export function arrange<T extends { w: number; h: number; meta: Meta }>(on: T[], W: number, H: number): Map<T, Spot> {
  const of = (...k: string[]) => on.find(i => k.includes(i.meta.kind))
  const T = of('top'), B = of('bottom'), S = of('shoe'), h = of('hat', 'phones'), g = of('glasses'), b = of('bag'), out = new Map<T, Spot>()
  const long = !!T && T.h > 690, both = T && B
  const fit = Math.min(T ? W * (long ? .78 : both ? .84 : .94) / T.w : 9, T ? H * (long ? .88 : both ? .56 : .74) / T.h : 9, B ? W * (T ? .62 : .9) / B.w : 9, B ? H * (T ? .8 : .88) / B.h : 9, .9)
  const at = (i: T | undefined, x: number, y: number, s: number, r: number, z: number) => { if (i) out.set(i, { x: clamp(x, i.w * s / 2, W - i.w * s / 2), y, s, r, z }) }
  const small = Math.min(fit * 1.08, W * .4 / 300)
  if (T) at(T, both || long ? T.w * fit / 2 : W / 2, T.h * fit / 2, fit, long ? 0 : -.02, 2)
  // slim trousers beside a wide jacket are drawn a little larger, or they look like a child's
  const leg = B ? (T ? clamp(Math.min(W * .56 / B.w, H * .74 / B.h), fit, fit * 1.4) : fit) : 0
  const top = T ? T.h * fit : 0
  if (B) at(B, T ? W : W / 2, H - B.h * leg / 2, leg, T ? .03 : 0, 1)
  if (S) at(S, B && !long ? 0 : long && !B ? W : 0, H - S.h * small / 2, small, 0, 4)
  if (h) at(h, W, h.h * small * (T && T.w * fit > W * .7 ? .34 : .5), small, .1, 5)
  const shelf = S ? H - S.h * small : H
  if (b) at(b, long ? W : 0, long ? H * (B ? .36 : .6) : Math.min(top + b.h * small * .42, shelf - b.h * small * .36), small, -.05, 3)
  if (g) at(g, long || b ? W : W * .06, long ? H * (h ? .32 : .1) : b ? (h ? h.h * small * .84 : 0) + g.h * small * .6 : (top + shelf) / 2 + g.h * small * .1, small, long || b ? .12 : -.14, 6)
  return out
}
