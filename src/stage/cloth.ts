import * as THREE from 'three'

/** Per-piece motion. Everything is in metres on the worn garment. */
export interface Motion {
  uPoke: { value: THREE.Vector3 }
  uPokeN: { value: THREE.Vector3 }
  uDent: { value: number }
  uTwist: { value: number }
  uSag: { value: number }
  uTime: { value: number }
  uSoft: { value: number }
  uHang: { value: number }
  /** Nothing above this height is drawn: what a coat or trouser leg covers. */
  uClip: { value: number }
}

export const motion = (soft: boolean, top: number): Motion => ({
  uPoke: { value: new THREE.Vector3() }, uPokeN: { value: new THREE.Vector3(0, 0, 1) }, uDent: { value: 0 },
  uTwist: { value: 0 }, uSag: { value: 1 }, uTime: { value: 0 }, uSoft: { value: soft ? 1 : 0 }, uHang: { value: top }, uClip: { value: 9 },
})

/** 1 on black, where the outline of dark clothes needs a rim of light. */
export const lift = { value: 0 }

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]

function hang(s: Shader, m: Motion) {
  Object.assign(s.uniforms, m)
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      uniform vec3 uPoke, uPokeN; uniform float uDent, uTwist, uSag, uTime, uSoft, uHang; varying float vHigh;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vHigh = position.y;
        float drop = max(uHang - position.y, 0.);
        float r = distance(transformed, uPoke);
        transformed -= uPokeN * uDent * exp(-r * r / .011);
        // loose cloth moves more the further it is from where it hangs
        transformed.z += uSoft * drop * drop * .010 * sin(uTime * 1.1 + position.x * 5. + position.y * 3.);
        transformed.x += uSoft * drop * drop * .006 * sin(uTime * .8 + position.y * 4.);
        // with nobody in it, front meets back and it slides off the shoulder line
        float fold = .012 * sin(position.y * 31. + position.x * 9.) + .007 * sin(position.x * 47.);
        transformed.z = mix(transformed.z, transformed.z * .10 + fold, uSag * uSoft);
        transformed.y -= uSag * uSoft * (.05 + .16 * abs(position.x));
        float a = uTwist * drop, sa = sin(a), ca = cos(a);
        transformed.xz = mat2(ca, -sa, sa, ca) * transformed.xz;
      }`)
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uClip; varying float vHigh;')
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHigh > uClip) discard;')
}

/** Shadows move with the cloth. Its own material, because the renderer's shared one holds on to textures already let go. */
export function shadow(m: Motion) {
  const mat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  mat.onBeforeCompile = s => hang(s, m)
  mat.customProgramCacheKey = () => 'wear-shadow'
  return mat
}

/** Teaches a loaded material to hang, trail a turn, and fall empty. */
export function cloth(src: THREE.Material, m: Motion, soft: boolean, lined = false) {
  const mat = src.clone() as THREE.MeshStandardMaterial
  mat.side = THREE.DoubleSide
  if (soft) {
    // fabric exported as "blend" sorts badly against itself
    if (mat.transparent) { mat.transparent = false; mat.alphaTest = .4; mat.depthWrite = true }
  }
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = 8
  mat.onBeforeCompile = s => {
    s.uniforms.uLift = lift
    hang(s, m)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLift;')
      .replace('#include <opaque_fragment>', `
        { float e = 1. - saturate(abs(dot(normalize(vNormal), normalize(vViewPosition))));
          outgoingLight += uLift * diffuseColor.a * (e * e * e * ${lined ? '.03' : '.11'} + .012); }
        #include <opaque_fragment>`)
    if (soft && !lined) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb *= .45;`)
  }
  mat.customProgramCacheKey = () => 'wear' + soft + lined
  return mat
}

/** A daylight photo studio: big soft boxes, white bounce, one hard strip for leather and metal. */
export function studio(renderer: THREE.WebGLRenderer, dark: boolean) {
  const s = new THREE.Scene()
  s.background = new THREE.Color().setScalar(dark ? .3 : .55)
  const box = (w: number, h: number, x: number, y: number, z: number, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    m.material.color.setScalar(k); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  box(5, 7, -6, 3, 4, dark ? 3.6 : 3)
  box(8, 5, 0, 7, 1, dark ? 2.2 : 2)
  box(1.1, 8, 6.4, 1, 2, dark ? 7 : 4)
  box(10, 4, 0, -6, 1, dark ? .25 : .9)
  // from behind, to lift dark clothes off a dark room
  box(1.6, 9, -5, 1.5, -5, dark ? 10 : 3)
  box(1.6, 9, 5, 1.5, -5, dark ? 10 : 3)
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture
  p.dispose(); return t
}
