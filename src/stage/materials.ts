import * as THREE from 'three'
import type { Fabric } from '../data'

/** Per-piece motion: a fingertip dent and a twist that trails the turn. */
export interface Motion {
  uPoke: { value: THREE.Vector3 }
  uPokeN: { value: THREE.Vector3 }
  uDent: { value: number }
  uTwist: { value: number }
  uBreath: { value: number }
}

export const motion = (): Motion => ({
  uPoke: { value: new THREE.Vector3() }, uPokeN: { value: new THREE.Vector3(0, 0, 1) },
  uDent: { value: 0 }, uTwist: { value: 0 }, uBreath: { value: 0 },
})

function weave(size: number, draw: (x: number, y: number) => number) {
  const c = document.createElement('canvas'); c.width = c.height = size
  const g = c.getContext('2d')!, img = g.createImageData(size, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.max(0, Math.min(255, draw(x, y) * 255)), i = (y * size + x) * 4
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8
  return t
}

let cache: Record<string, THREE.Texture> | null = null
function textures() {
  if (cache) return cache
  const S = 128
  const twill = weave(S, (x, y) => {
    const d = ((x + y) % 8) / 8
    return .35 + .5 * Math.abs(d - .5) * 2 * (.75 + .25 * Math.sin(x * 2.1)) + Math.random() * .12
  })
  const rib = weave(S, (x, y) => {
    const u = (x % 16) / 16, v = ((y + Math.abs(u - .5) * 14) % 8) / 8
    return .15 + .55 * Math.sin(u * Math.PI) + .3 * Math.sin(v * Math.PI)
  })
  // tileable cellular grain
  const N = 150, P = Array.from({ length: N }, () => [Math.random() * S, Math.random() * S])
  const grain = weave(S, (x, y) => {
    let a = 1e9, b = 1e9
    for (const [px, py] of P) {
      let dx = Math.abs(px - x), dy = Math.abs(py - y)
      if (dx > S / 2) dx = S - dx; if (dy > S / 2) dy = S - dy
      const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d } else if (d < b) b = d
    }
    return Math.min(1, (b - a) / 5)
  })
  const rip = weave(S, (x, y) => (x % 32 < 2 || y % 32 < 2 ? 1 : .45) + Math.random() * .08)
  twill.repeat.setScalar(16); rib.repeat.setScalar(10); grain.repeat.setScalar(9); rip.repeat.setScalar(12)
  return cache = { twill, rib, grain, rip }
}

export function fabric(kind: Fabric, color: string, m: Motion): THREE.MeshPhysicalMaterial {
  const t = textures(), c = new THREE.Color(color)
  const mat = new THREE.MeshPhysicalMaterial({ color: c, side: THREE.DoubleSide, vertexColors: true })
  switch (kind) {
    case 'patent': mat.setValues({ roughness: .3, clearcoat: 1, clearcoatRoughness: .06 }); break
    case 'chrome': mat.setValues({ metalness: 1, roughness: .13 }); break
    case 'satin': mat.setValues({ roughness: .36, sheen: .6, sheenRoughness: .35, sheenColor: c.clone().lerp(new THREE.Color('#fff'), .5) }); break
    case 'leather': mat.setValues({ roughness: .42, clearcoat: .25, clearcoatRoughness: .35, bumpMap: t.grain, bumpScale: .5 }); break
    case 'denim': mat.setValues({ roughness: .85, bumpMap: t.twill, bumpScale: 1.1 }); break
    case 'knit': mat.setValues({ roughness: .92, sheen: .5, sheenRoughness: .6, sheenColor: c.clone().lerp(new THREE.Color('#fff'), .3), bumpMap: t.rib, bumpScale: 2 }); break
    case 'nylon': mat.setValues({ roughness: .4, clearcoat: .35, clearcoatRoughness: .3, bumpMap: t.rip, bumpScale: .25 }); break
    case 'lens': mat.setValues({ roughness: .06, metalness: .35, clearcoat: 1, clearcoatRoughness: .02 }); break
    case 'rubber': mat.setValues({ roughness: .55 }); break
  }
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, m)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uPoke, uPokeN; uniform float uDent, uTwist, uBreath;`)
      .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
        {
          float r = distance(transformed, uPoke);
          transformed += uPokeN * uDent * (-exp(-r * r / .006) + .32 * exp(-pow(r - .15, 2.) / .0035));
          transformed += objectNormal * uBreath;
          float a = uTwist * (1.15 - transformed.y); float sa = sin(a), ca = cos(a);
          transformed.xz = mat2(ca, -sa, sa, ca) * transformed.xz;
        }`)
    // The inside of a garment is the figure's body: let it fall into shade.
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb *= .22;`)
  }
  mat.customProgramCacheKey = () => 'wear'
  return mat
}

/** A photo studio in the dark: strip boxes and an overhead, for long clean reflections. */
export function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color(.05, .05, .05)
  const box = (w: number, h: number, x: number, y: number, z: number, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    m.material.color.setScalar(k); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  box(2.2, 9, -6, 2, 3.2, 7)
  box(1, 9, 6.4, 1, 1.5, 9)
  box(7, 3.4, 0, 7, 1.5, 4.2)
  box(2.6, 2.6, 2.6, 2.6, 7, 2.6)
  box(9, 3, 0, -6, 2, .5)
  box(1.2, 8, -4, 1, -6, 6)
  box(1.2, 8, 5, 1, -5, 6)
  const p = new THREE.PMREMGenerator(renderer)
  const t = p.fromScene(s, .012).texture
  p.dispose()
  return t
}
