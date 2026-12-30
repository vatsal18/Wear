import * as THREE from 'three'
import { face, type Person } from '../data'
import { clamp, fetchMap } from './item'

/** One person on their page: a photograph without its background, standing on the bottom of the screen. */
export class Figure {
  mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { map: { value: null }, uShow: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform float uShow; void main(){ vec4 t = texture2D(map, vUv, -.5); gl_FragColor = vec4(t.rgb * t.a, t.a) * uShow; }`,
  }))
  /** Top left corner and size, css px, on a page that is not scrolled. */
  x = 0; y = 0; w = 1; h = 1
  ready = false; show = 1
  /** Where there is somebody, and where there is only the page. */
  private mask: { w: number; h: number; a: Uint8ClampedArray } | null = null
  private small: THREE.Texture | null = null; private large: THREE.Texture | null = null
  private asked: Promise<void> | null = null; private want = false; private busy = false
  readonly worn
  constructor(readonly person: Person) { this.mesh.visible = false; this.mesh.renderOrder = -3; this.worn = person.pieces.filter(p => p.at) }

  /** `foot` is where the dock begins; `top` where the name does. */
  place(vw: number, vh: number, top: number, foot: number) {
    const c = this.person.cut, wide = vw / vh > .8
    const y0 = top + (c.low && !wide ? 58 : -8), end = c.whole ? foot - 6 : vh + 1
    const k = Math.min((end - y0) / c.h, (wide ? Math.min(vw * .7, 900) : vw * c.most) / c.w)
    this.w = c.w * k; this.h = c.h * k; this.y = end - this.h
    this.x = vw * (wide ? .56 : .5) - this.w * c.mid
  }
  thumb() {
    return this.asked ??= fetchMap(face(this.person.id, 's/')).then(t => {
      const i = t.image as ImageBitmap, c = document.createElement('canvas'), k = 120 / i.height; c.width = Math.ceil(i.width * k); c.height = 120
      const g = c.getContext('2d', { willReadFrequently: true })!; g.translate(0, 120); g.scale(1, -1); g.drawImage(i, 0, 0, c.width, 120)
      this.mask = { w: c.width, h: 120, a: g.getImageData(0, 0, c.width, 120).data }
      this.small = t; if (!this.large) this.put(t)
    }).catch(() => { this.asked = null })
  }
  async load(ready?: (t: THREE.Texture) => void) {
    this.want = true; if (this.large || this.busy) return
    this.busy = true; const t = await fetchMap(face(this.person.id)).catch(() => null); this.busy = false
    if (!t) return
    if (!this.want) { t.dispose(); (t.image as ImageBitmap).close(); return }
    ready?.(t); this.large = t; this.put(t)
  }
  /** Off screen a person goes back to the small print. */
  unload() {
    this.want = false; if (!this.large || !this.small) return
    this.put(this.small); this.large.dispose(); (this.large.image as ImageBitmap).close(); this.large = null
  }
  private put(t: THREE.Texture) { (this.mesh.material as THREE.ShaderMaterial).uniforms.map.value = t; this.ready = true }

  /** Draws it, `off` px down the page. */
  apply(show: number) {
    this.show = show; this.mesh.visible = this.ready && show > .004; (this.mesh.material as THREE.ShaderMaterial).uniforms.uShow.value = clamp(show, 0, 1)
    this.mesh.scale.set(this.w, this.h, 1); this.mesh.position.set(this.x + this.w / 2, -(this.y + this.h / 2), 0)
  }
  on(x: number, y: number) {
    const m = this.mask, u = (x - this.x) / this.w, v = (y - this.y) / this.h
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return false
    return !m || m.a[(Math.floor(v * m.h) * m.w + Math.floor(u * m.w)) * 4 + 3] > 60
  }
  spot(i: number) { const [u, v] = this.worn[i].at!; return { x: this.x + u * this.w, y: this.y + v * this.h } }
  /** The garment nearest to a point: small ones have to be met more exactly. */
  near(x: number, y: number) {
    let best = 0, least = 1e9
    this.worn.forEach((_, i) => { const s = this.spot(i), d = Math.hypot(s.x - x, (s.y - y) * .8); if (d < least) { least = d; best = i } })
    return best
  }
}

