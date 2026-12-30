import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { clamp, lerp, Spring } from './item'

/**
 * Clear glass for the pages around the stage: letters that bend the photograph behind them, bubbles with somebody in
 * them, and clothes set in cubes. One small renderer goes from page to page. Colours stay as the photographs have them.
 */
export interface View { scene: THREE.Scene; cam: THREE.Camera; size(w: number, h: number, dpr: number): void; frame(dt: number, t: number): void; before?(r: THREE.WebGLRenderer): void; end(): void }

const calm = matchMedia('(prefers-reduced-motion: reduce)')
let renderer: THREE.WebGLRenderer | null = null, now: { host: HTMLElement; view: View } | null = null, raf = 0, last = 0, dpr = Math.min(devicePixelRatio || 1, 2), slow = 0
const fit = () => {
  if (!now || !renderer) return
  const w = now.host.clientWidth, h = now.host.clientHeight; if (w < 2 || h < 2) return
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); now.view.size(w, h, dpr)
}
const loop = (t: number) => {
  if (!now || !renderer) return
  raf = requestAnimationFrame(loop)
  const raw = (t - last) / 1000, dt = Math.min(raw, .05); last = t
  // fewer pixels when a phone cannot keep up
  slow = raw < .25 ? lerp(slow, raw, .06) : slow; if (slow > .024 && dpr > 1.1) { dpr = Math.max(1, dpr * .8); slow = .012; fit() }
  now.view.frame(dt, calm.matches ? 0 : t / 1000); now.view.before?.(renderer); renderer.render(now.view.scene, now.view.cam)
}
/** Puts the glass into a page; call what comes back when the page goes. */
export function pour(host: HTMLElement, view: View) {
  try {
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setClearColor('#fff', 0); const c = renderer.domElement
      c.className = 'ice'; c.setAttribute('aria-hidden', 'true')
      c.addEventListener('webglcontextlost', e => e.preventDefault()); c.addEventListener('webglcontextrestored', fit)
    }
  } catch { return () => view.end() }
  const me = { host, view }; now = me; host.prepend(renderer.domElement); last = performance.now(); fit()
  const seen = new ResizeObserver(() => { if (now === me) { fit(); if (renderer) { view.frame(0, 0); view.before?.(renderer); renderer.render(view.scene, view.cam) } } }); seen.observe(host)
  cancelAnimationFrame(raf); raf = requestAnimationFrame(loop)
  return () => { seen.disconnect(); view.end(); if (now === me) { now = null; cancelAnimationFrame(raf); renderer?.domElement.remove() } }
}

const kept = new Map<string, Promise<THREE.Texture | null>>()
const picture = (url: string) => {
  let p = kept.get(url)
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then(t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t }).catch(() => { kept.delete(url); return null }); kept.set(url, p)
  }
  return p
}
const flat = (cam: THREE.OrthographicCamera, w: number, h: number) => { cam.left = 0; cam.right = w; cam.top = 0; cam.bottom = -h; cam.near = -10; cam.far = 10; cam.updateProjectionMatrix() }
const quad = new THREE.PlaneGeometry(1, 1)
const LIGHT = `
  // one soft window up on the left, its answer low on the right
  vec3 lit(vec3 c, vec3 n){
    float a = smoothstep(.90, .985, dot(n, normalize(vec3(-.46, .64, .62)))), b = smoothstep(.93, 1., dot(n, normalize(vec3(.52, -.66, .54))));
    return mix(c, vec3(1.), clamp(a * .92 + b * .5, 0., 1.));
  }`

// ------------------------------------------------------------ letters

/** Distance to the nearest zero, squared, along one line (Felzenszwalb and Huttenlocher). */
function line(f: Float32Array, at: number, step: number, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  const g = (i: number) => f[at + i * step]; let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20
  for (let q = 1; q < n; q++) {
    let s = (g(q) + q * q - g(v[k]) - v[k] * v[k]) / (2 * q - 2 * v[k])
    while (s <= z[k]) { k--; s = (g(q) + q * q - g(v[k]) - v[k] * v[k]) / (2 * q - 2 * v[k]) }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20
  }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + g(v[k]) }
  for (let q = 0; q < n; q++) f[at + q * step] = d[q]
}
/** A word swollen into glass: which way its surface leans at every point, and where it is at all. */
function swell(text: string) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; g.font = '100px Chubbo'
  const F = Math.min(text.length > 1 ? 300 : 380, (text.length > 1 ? 100000 : 210000) / Math.max(1, g.measureText(text).width)); g.font = `${F}px Chubbo`
  const m = g.measureText(text), pad = Math.ceil(F * .05), W = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + pad * 2, H = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + pad * 2
  c.width = W; c.height = H; g.font = `${F}px Chubbo`; g.fillText(text, pad + m.actualBoundingBoxLeft, pad + m.actualBoundingBoxAscent)
  const px = g.getImageData(0, 0, W, H).data, n = W * H, f = new Float32Array(n)
  for (let i = 0; i < n; i++) f[i] = px[i * 4 + 3] > 127 ? 1e9 : 0
  const N = Math.max(W, H), d = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1)
  for (let x = 0; x < W; x++) line(f, x, W, H, d, v, z)
  for (let y = 0; y < H; y++) line(f, y * W, 1, W, d, v, z)
  const R = F * .055; for (let i = 0; i < n; i++) f[i] = Math.sqrt(f[i])
  const nx = new Float32Array(n), ny = new Float32Array(n)
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!f[i] || f[i] >= R) continue
    const gx = (f[i + 1] - f[i - 1]) / 2, gy = (f[i + W] - f[i - W]) / 2, k = 1 - f[i] / R; nx[i] = -gx * k; ny[i] = -gy * k
  }
  // no creases where two sides meet
  const b = Math.max(1, Math.round(F * .007)), soft = (a: Float32Array) => {
    for (let turn = 0; turn < 2; turn++) for (const [s, len, count, next] of [[1, W, H, W], [W, H, W, 1]]) {
      const o = new Float32Array(len)
      for (let l = 0; l < count; l++) { const at = l * next; let sum = 0; for (let q = -b; q < len; q++) { if (q + b < len) sum += a[at + (q + b) * s]; if (q - b - 1 >= 0) sum -= a[at + (q - b - 1) * s]; if (q >= 0) o[q] = sum / (2 * b + 1) } for (let q = 0; q < len; q++) a[at + q * s] = o[q] }
    }
    return a
  }
  soft(nx); soft(ny); soft(f)
  const out = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, o = ((H - 1 - y) * W + x) * 4; out[o] = half(nx[i]); out[o + 1] = half(-ny[i]); out[o + 2] = half(Math.min(1, f[i] / R)); out[o + 3] = half(px[i * 4 + 3] / 255) }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true
  return { t, W, H, pad }
}

/** Glass letters: centre and width in css px, lean in degrees. */
export interface Word { text: string; x: number; y: number; w: number; lean?: number; /** Stays exactly where the caret expects it. */ still?: boolean }
/** A photograph behind them. */
export interface Shot { url: string; x: number; y: number; w: number; h: number; lean?: number }
interface Body { word: Word; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; ratio: number; k: number; x: Spring; y: Spring; r: Spring; s: Spring }

export class Letters implements View {
  scene = new THREE.Scene(); cam = new THREE.OrthographicCamera()
  private back = new THREE.Scene(); private rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); private stale = true
  private bodies: Body[] = []; private shots = new Map<string, { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; shot: Shot }>()
  private res = { value: new THREE.Vector2() }; private dpr = { value: 1 }; private held: { b: Body; x: number; y: number; far: number } | null = null; private alive = true
  constructor() {
    this.back.background = new THREE.Color(1, 1, 1); this.rt.texture.generateMipmaps = false
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { map: { value: this.rt.texture } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D map; void main(){ gl_FragColor = vec4(texture2D(map, v).rgb, 1.); }' }))
    m.frustumCulled = false; m.renderOrder = -1; this.scene.add(m)
  }
  size(w: number, h: number, dpr: number) { flat(this.cam, w, h); this.rt.setSize(Math.floor(w * dpr), Math.floor(h * dpr)); this.res.value.set(Math.floor(w * dpr), Math.floor(h * dpr)); this.dpr.value = dpr; this.stale = true }

  set(words: Word[], shots: Shot[]) {
    const urls = new Set(shots.map(s => s.url)); for (const [u, s] of this.shots) if (!urls.has(u)) { this.back.remove(s.mesh); s.mesh.material.dispose(); this.shots.delete(u) }
    for (const shot of shots) {
      let s = this.shots.get(shot.url)
      if (!s) {
        const mesh = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false })); mesh.visible = false; s = { mesh, shot }; this.shots.set(shot.url, s); this.back.add(mesh)
        picture(shot.url).then(t => { if (!t || !this.alive) return; mesh.material.map = t; mesh.material.needsUpdate = true; mesh.visible = true; this.stale = true })
      }
      s.shot = shot; s.mesh.scale.set(shot.w, shot.h, 1); s.mesh.position.set(shot.x, -shot.y, 0); s.mesh.rotation.z = -(shot.lean ?? 0) * Math.PI / 180
    }
    this.stale = true
    words.forEach((word, i) => {
      let b = this.bodies[i]
      if (!b || b.word.text !== word.text) {
        const { t, W, H, pad } = swell(word.text), ratio = H / W, k = W / (W - pad * 2)
        if (!b) {
          const mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
            transparent: true, depthTest: false, depthWrite: false,
            uniforms: { map: { value: t }, uBack: { value: this.rt.texture }, uRes: this.res, uDpr: this.dpr, uTurn: { value: new THREE.Vector2(1, 0) }, uDeep: { value: 20 }, uMilk: { value: 0 } },
            vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
            fragmentShader: `varying vec2 v; uniform sampler2D map, uBack; uniform vec2 uRes, uTurn; uniform float uDpr, uDeep, uMilk; ${LIGHT}
              void main(){
                vec4 t = texture2D(map, v); if (t.a < .01) discard;
                vec2 n = vec2(t.x * uTurn.x - t.y * uTurn.y, t.x * uTurn.y + t.y * uTurn.x); float s = min(length(n), 1.), up = n.y;
                vec2 at = gl_FragCoord.xy / uRes, o = (vec2(.42, .50) - n * (.35 + 1.1 * s)) * uDeep * uDpr / uRes; float d = t.z;
                vec3 c = vec3(texture2D(uBack, at + o * .93).r, texture2D(uBack, at + o).g, texture2D(uBack, at + o * 1.07).b);
                c = mix(c, vec3(1.), .07 + uMilk + .10 * max(up, 0.));
                // a thin dark lip, and inside it a thin bright one where the light comes from
                float lamp = smoothstep(-.5, .7, n.y - n.x * .6);
                c *= 1. - .30 * smoothstep(.62, .10, d) * (1. - .55 * lamp);
                c = mix(c, vec3(1.), (.25 + .60 * lamp) * smoothstep(.12, .34, d) * smoothstep(.72, .40, d));
                c *= 1. - .34 * smoothstep(.22, .0, d);
                c = mix(c, lit(c, vec3(n, sqrt(max(0., 1. - s * s)))), .7);
                gl_FragColor = vec4(c, t.a);
              }`,
          })); mesh.renderOrder = i; this.scene.add(mesh)
          b = { word, mesh, ratio, k, x: new Spring(0, 110, .34), y: new Spring(0, 110, .34), r: new Spring(0, 80, .3), s: new Spring(calm.matches ? 1 : .7, 150, .42) }; this.bodies[i] = b
        } else { (b.mesh.material.uniforms.map.value as THREE.Texture).dispose(); b.mesh.material.uniforms.map.value = t; b.ratio = ratio; b.k = k; if (!calm.matches) { b.s.v += 1.4; b.r.v += word.text.length % 2 ? .5 : -.5 } }
      }
      b.word = word
    })
    for (const b of this.bodies.splice(words.length)) { this.scene.remove(b.mesh); (b.mesh.material.uniforms.map.value as THREE.Texture).dispose(); b.mesh.material.dispose() }
  }
  /** Knocks them, as from below. */
  shake() { this.bodies.forEach((b, i) => { b.y.v -= 260 + i * 50; b.r.v += i % 2 ? 1.4 : -1.4 }) }
  frame(dt: number, t: number) {
    this.bodies.forEach((b, i) => {
      const h = this.held?.b === b
      if (!h) { b.x.to(0, dt); b.y.to(0, dt) }
      b.r.to(h ? clamp(b.x.v * .0004, -.3, .3) : 0, dt); b.s.to(h ? 1.05 : 1, dt)
      const w = b.word.w * b.k * b.s.x, r = -(b.word.lean ?? 0) * Math.PI / 180 - b.r.x + (t && !b.word.still ? Math.sin(t * .9 + i * 1.9) * .022 : 0), u = b.mesh.material.uniforms
      b.mesh.scale.set(w, w * b.ratio, 1); b.mesh.rotation.z = r; b.mesh.position.set(b.word.x + b.x.x, -(b.word.y + b.y.x + (t && !b.word.still ? Math.sin(t * 1.1 + i * 1.3) * 2.2 : 0)), 0)
      ;(u.uTurn.value as THREE.Vector2).set(Math.cos(r), Math.sin(r)); u.uMilk.value = b.word.still ? .42 : 0; u.uDeep.value = Math.min(40, w * b.ratio * .17)
    })
  }
  before(r: THREE.WebGLRenderer) { if (!this.stale) return; this.stale = false; r.setRenderTarget(this.rt); r.render(this.back, this.cam); r.setRenderTarget(null) }
  /** Letters can be taken by hand. True when one was. */
  grab(x: number, y: number) {
    const b = [...this.bodies].reverse().find(b => Math.abs(x - b.word.x) < b.word.w * .55 && Math.abs(y - b.word.y) < b.word.w * b.ratio * .55); if (!b) return false
    this.held = { b, x: x - b.x.x, y: y - b.y.x, far: 0 }; return true
  }
  move(x: number, y: number, dt: number) { const h = this.held; if (!h) return; const nx = (x - h.x) * .8, ny = (y - h.y) * .8; h.far = Math.max(h.far, Math.hypot(nx, ny)); h.b.x.v = clamp((nx - h.b.x.x) / dt, -2400, 2400); h.b.y.v = clamp((ny - h.b.y.x) / dt, -2400, 2400); h.b.x.x = nx; h.b.y.x = ny }
  /** Lets go; how far it was pulled. */
  drop() { const f = this.held?.far ?? 0; this.held = null; return f }
  end() { this.alive = false; this.set([], []); this.rt.dispose() }
}

// ------------------------------------------------------------ bubbles and cubes

const ball = () => new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, uniforms: { map: { value: null }, uFine: { value: .01 }, uShow: { value: 0 } },
  vertexShader: 'varying vec2 p; void main(){ p = position.xy * 2.04; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 p; uniform sampler2D map; uniform float uFine, uShow; ${LIGHT}
    vec4 of(vec2 q){ vec2 u = .5 + q * .4; vec4 t = texture2D(map, u); return t * step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.); }
    void main(){
      float l = length(p), a = clamp((1. - l) / uFine + .5, 0., 1.); if (a <= 0.) discard;
      float z = sqrt(max(0., 1. - l * l)), k = mix(.84, 1.16, pow(l, 3.)), d = .035 * pow(l, 4.);
      vec4 r = of(p * (k - d)), g = of(p * k), b = of(p * (k + d));
      vec3 bg = vec3(.985 - .05 * pow(l, 4.) + .02 * p.y), c = vec3(mix(bg.r, r.r, r.a * uShow), mix(bg.g, g.g, g.a * uShow), mix(bg.b, b.b, b.a * uShow));
      float f = pow(l, 6.);
      c = mix(c, vec3(1.), .30 * smoothstep(.5, .95, l) * smoothstep(-.1, .9, p.y)); c *= 1. - f * (.26 - .16 * p.y);
      c = lit(c, vec3(p, z)); gl_FragColor = vec4(c, a);
    }`,
})
const cube = () => new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, uCard: { value: new THREE.Vector2(1, 1) }, uEye: { value: new THREE.Vector3() }, uShow: { value: 0 }, uTilt: { value: new THREE.Vector2(1, 0) } },
  vertexShader: 'varying vec3 vP, vN, vW; void main(){ vP = position; vN = normal; vW = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 vP, vN, vW; uniform sampler2D map; uniform vec2 uCard, uTilt; uniform vec3 uEye; uniform float uShow; ${LIGHT}
    // the ray goes on inside, to the garment standing just behind the front
    vec4 seen(vec3 d, vec3 n, float ior){
      vec3 r = refract(d, n, 1. / ior); if (r.z > -.05) return vec4(0.);
      vec2 q = vP.xy + r.xy * ((.2 - vP.z) / r.z); q = vec2(q.x * uTilt.x + q.y * uTilt.y, q.y * uTilt.x - q.x * uTilt.y); vec2 u = q / uCard + .5;
      return texture2D(map, u) * step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.);
    }
    void main(){
      vec3 n = normalize(vN), w = normalize(vW), d = normalize(vP - uEye); float f = 1. - max(0., dot(-d, n));
      // a white room: bright above, soft grey to the sides, darker under
      vec3 c = vec3(.988 - .10 * smoothstep(.15, .95, abs(w.x)) * (1. - .4 * w.y) - .16 * smoothstep(.1, 1., -w.y) - .03 * smoothstep(.3, 1., w.y));
      c -= vec3(.020, .010, .0) * smoothstep(.2, .9, abs(w.x));
      float side = (vP.z > .2 ? 1. : 0.) * smoothstep(.30, .72, n.z); vec3 m = normalize(mix(vec3(0., 0., 1.), n, .4)); // whole through the front, gone before the edges could smear it
      vec4 r = seen(d, m, 1.24), g = seen(d, m, 1.27), b = seen(d, m, 1.30);
      c = vec3(mix(c.r, r.r, r.a * uShow * side), mix(c.g, g.g, g.a * uShow * side), mix(c.b, b.b, b.a * uShow * side));
      // rounded edges catch the light on one side and hold shade on the other
      float e = 1. - max(max(abs(n.x), abs(n.y)), abs(n.z)); float edge = smoothstep(.015, .30, e);
      c = mix(c, vec3(1.), edge * .55 * smoothstep(-.1, .7, w.y - w.x * .4)); c *= 1. - edge * .13 * smoothstep(.0, .8, -w.y + w.x * .3) - .22 * pow(f, 4.);
      c = mix(c, lit(c, w), .8); gl_FragColor = vec4(c, 1.);
    }`,
})
const box = new RoundedBoxGeometry(1, 1, 1, 7, .17)

/** Something in glass: a face in a bubble, or a garment in a cube. Centre and size in css px, down the page. */
export interface Thing { key: string; ball: boolean; url?: string; ratio?: number; draw?: HTMLCanvasElement; x: number; y: number; s: number; lean?: number }
interface Piece { it: Thing; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; x: Spring; y: Spring; s: Spring; r: Spring; show: Spring; got: boolean }

export class Shelf implements View {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 1, 10, 9000)
  private all = new Map<string, Piece>(); private w = 1; private h = 1; private far = 1000; private px = 1; private alive = true
  private held: { p: Piece; dx: number; dy: number } | null = null
  /** How far the page is scrolled; called with where each thing is, when somebody wants to know. */
  scroll = () => 0; told: ((key: string, x: number, y: number, r: number) => void) | null = null
  /** Bubbles that push each other aside. */
  constructor(private loose = false) {}
  size(w: number, h: number, dpr: number) { this.w = w; this.h = h; this.px = dpr; this.far = h / 2 / Math.tan(this.cam.fov * Math.PI / 360); this.cam.aspect = w / h; this.cam.position.z = this.far; this.cam.far = this.far * 3; this.cam.updateProjectionMatrix() }
  set(things: Thing[]) {
    const keys = new Set(things.map(t => t.key)); for (const [k, p] of this.all) if (!keys.has(k)) { this.scene.remove(p.mesh); p.mesh.material.dispose(); this.all.delete(k) }
    things.forEach((it, i) => {
      let p = this.all.get(it.key)
      if (!p) {
        const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(it.ball ? quad : box, it.ball ? ball() : cube()); mesh.renderOrder = it.ball ? i : 0
        const q: Piece = p = { it, mesh, x: new Spring(it.x, 60, .5), y: new Spring(it.y, 60, .5), s: new Spring(calm.matches ? it.s : it.s * .55, 130, .5), r: new Spring(calm.matches ? 0 : i % 2 ? -.9 : .9, 60, .5), show: new Spring(0, 90, 1), got: false }
        const use = (t: THREE.Texture | null) => { if (t && this.alive) { mesh.material.uniforms.map.value = t; q.got = true } }
        if (it.url) picture(it.url).then(use); else if (it.draw) { const t = new THREE.CanvasTexture(it.draw); t.colorSpace = THREE.NoColorSpace; use(t) }
        this.scene.add(mesh); this.all.set(it.key, p)
      }
      p.it = it
    })
  }
  frame(dt: number, t: number) {
    const top = this.scroll(), ps = [...this.all.values()]
    if (this.loose && !calm.matches) for (let n = 0; n < 2; n++) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j], dx = b.x.x - a.x.x, dy = b.y.x - a.y.x, d = Math.hypot(dx, dy) || 1, over = (a.s.x + b.s.x) / 2 - 1 - d
      if (over <= 0) continue
      const ha = this.held?.p === a, hb = this.held?.p === b, k = b.s.x ** 2 / (a.s.x ** 2 + b.s.x ** 2), ka = ha ? 0 : hb ? 1 : k, kb = 1 - ka, m = Math.min(over, 14) * .5
      a.x.x -= dx / d * m * ka; a.y.x -= dy / d * m * ka; b.x.x += dx / d * m * kb; b.y.x += dy / d * m * kb
      const v = ((b.x.v - a.x.v) * dx + (b.y.v - a.y.v) * dy) / d; if (v < 0) { a.x.v += v * dx / d * ka; a.y.v += v * dy / d * ka; b.x.v -= v * dx / d * kb; b.y.v -= v * dy / d * kb }
    }
    ps.forEach((p, i) => {
      const { it } = p, bob = t && it.ball ? 3 : 0
      if (this.held?.p !== p) { p.x.to(it.x + Math.sin(t * .7 + i * 2.1) * bob, dt); p.y.to(it.y + Math.cos(t * .8 + i * 1.7) * bob, dt) }
      if (this.loose) { const r = p.s.x / 2; p.x.x = clamp(p.x.x, r + 24, this.w - r - 24); p.y.x = clamp(p.y.x, r + 24, this.h - r - 112) }
      p.s.to(it.s, dt); p.r.to(0, dt); p.show.to(p.got ? 1 : 0, dt); const y = p.y.x - top, u = p.mesh.material.uniforms
      p.mesh.visible = y > -it.s && y < this.h + it.s; if (!p.mesh.visible) return
      const X = p.x.x - this.w / 2, Y = this.h / 2 - y; p.mesh.position.set(X, Y, 0); u.uShow.value = clamp(p.show.x, 0, 1)
      if (it.ball) { p.mesh.scale.set(p.s.x * 1.02, p.s.x * 1.02, 1); u.uFine.value = 2 / (p.s.x * this.px) }
      else {
        // they turn a little as they pass, so the glass is seen to be deep
        const way = (it.lean ?? 1) * .34 + clamp(Y / this.h, -1, 1) * .5 + (t ? Math.sin(t * .6 + i * 1.4) * .05 : 0)
        p.mesh.scale.setScalar(p.s.x); p.mesh.rotation.set(.24 + Y / this.h * .16, way + p.r.x, 0); p.mesh.updateMatrixWorld()
        ;(u.uEye.value as THREE.Vector3).copy(this.cam.position); p.mesh.worldToLocal(u.uEye.value as THREE.Vector3)
        const a = it.ratio ?? 1, m = .78; (u.uCard.value as THREE.Vector2).set(a > 1 ? m : m * a, a > 1 ? m / a : m); (u.uTilt.value as THREE.Vector2).set(Math.cos(.05), Math.sin((it.lean ?? 1) * .05))
      }
      this.told?.(it.key, p.x.x, y, p.s.x / 2)
    })
  }
  /** A tap goes through the glass: it gives, and the ones beside it feel it. */
  tap(key: string) { const p = this.all.get(key); if (!p) return; p.s.v -= p.it.s * 2.4; p.r.v += 5; if (this.loose) for (const o of this.all.values()) if (o !== p) { const dx = o.x.x - p.x.x, dy = o.y.x - p.y.x, d = Math.hypot(dx, dy) || 1, k = 26000 / (d + 40); o.x.v += dx / d * k; o.y.v += dy / d * k } }
  grab(key: string, x: number, y: number) { const p = this.all.get(key); if (p) this.held = { p, dx: x - p.x.x, dy: y - p.y.x } }
  move(x: number, y: number, dt: number) { const h = this.held; if (!h) return; const nx = x - h.dx, ny = y - h.dy; h.p.x.v = clamp((nx - h.p.x.x) / dt, -2600, 2600); h.p.y.v = clamp((ny - h.p.y.x) / dt, -2600, 2600); h.p.x.x = nx; h.p.y.x = ny }
  drop() { this.held = null }
  end() { this.alive = false; this.set([]) }
}
