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
  /** How far a waistband comes forward over what is tucked into it. */
  uTuck: { value: number }
}

export const motion = (soft: boolean, top: number): Motion => ({
  uPoke: { value: new THREE.Vector3() }, uPokeN: { value: new THREE.Vector3(0, 0, 1) }, uDent: { value: 0 },
  uTwist: { value: 0 }, uSag: { value: 1 }, uTime: { value: 0 }, uSoft: { value: soft ? 1 : 0 }, uHang: { value: top }, uClip: { value: 9 }, uTuck: { value: 0 },
})

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]

function hang(s: Shader, m: Motion) {
  Object.assign(s.uniforms, m)
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      uniform vec3 uPoke, uPokeN; uniform float uDent, uTwist, uSag, uTime, uSoft, uHang, uTuck; varying float vHigh;`)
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
  // only its depth moves: it wins over the shirt without changing size
  s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      if (uTuck > 0.) { vec4 nearer = projectionMatrix * (mvPosition + vec4(0., 0., uTuck, 0.)); gl_Position.z = nearer.z / nearer.w * gl_Position.w; }`)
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

export type Fabric = 'leather' | 'twill' | 'jersey' | 'knit' | 'wool'

/**
 * Threads, stitches and grain are worked out on the phone, so they cost no download. `f` is the surface in metres;
 * each returns a height in millimetres. Whatever is finer than a pixel fades out instead of shimmering.
 */
const surface: Record<Fabric, { height: string; pitch: number; rough: number; fuzz: number; mottle: number }> = {
  twill: { height: `.5 + .5 * sin((f.x * .8 + f.y) * 3000.) * (.75 + .25 * sin(f.x * 4200.))`, pitch: .0021, rough: 0, fuzz: .05, mottle: .10 },
  jersey: { height: `.5 + .5 * sin(f.y * 2300. + abs(fract(f.x * 400.) - .5) * 5. + lint(f * 90.) * 3.) * (.25 + .45 * lint(f * vec2(500., 260.)))`, pitch: .0026, rough: .08, fuzz: .10, mottle: .07 },
  knit: { height: `(.6 + .4 * sin(f.y * 1350. + abs(fract(f.x * 190.) - .5) * 8. + lint(f * 70.) * 1.6)) * (.3 + .7 * sqrt(1. - pow(abs(fract(f.x * 190.) * 2. - 1.), 3.))) * (.35 + .6 * lint(f * vec2(330., 210.)))`, pitch: .0047, rough: .2, fuzz: .22, mottle: .10 },
  wool: { height: `lint(f * vec2(900., 420.)) * .7 + lint(f * vec2(380., 1000.) + 7.) * .7`, pitch: .003, rough: .06, fuzz: .16, mottle: .14 },
  leather: { height: `(1. - abs(lint(f * 520.) * 2. - 1.)) * .5 + (1. - abs(lint(f * 1150. + 3.) * 2. - 1.)) * .25`, pitch: .0032, rough: 0, fuzz: 0, mottle: .08 },
}

function weave(s: Shader, kind: Fabric | undefined) {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float _ao; varying float vSky; varying vec3 vRest, vRestN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSky = _ao; vRest = position; vRestN = objectNormal;')
  let f = s.fragmentShader.replace('#include <common>', `#include <common>
    varying float vSky; varying vec3 vRest, vRestN;
    float speck(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float lint(vec2 p){ vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u);
      return mix(mix(speck(i), speck(i + vec2(1., 0.)), u.x), mix(speck(i + vec2(0., 1.)), speck(i + 1.), u.x), u.y); }`)
    // light that reaches into folds arrives second-hand, tinted by the cloth
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      {
        float sky = pow(vSky, 1.25);
        vec3 dye = material.diffuseColor;
        vec3 deep = max(vec3(sky), ((sky * (2.0404 * dye - .3324) + (-4.7951 * dye + .6417)) * sky + (2.7552 * dye + .6903)) * sky);
        reflectedLight.indirectDiffuse *= deep;
        reflectedLight.directDiffuse *= mix(1., sky, .45);
        reflectedLight.indirectSpecular *= sky * sky; reflectedLight.directSpecular *= sky;
      }`)
  // the deepest black dye still returns a few percent of the light
  f = f.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.rgb = diffuseColor.rgb * .975 + .017;')
  if (kind) {
    const k = surface[kind]
    f = f.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 side = abs(normalize(vRestN));
        vec2 f = side.x > side.z && side.x > side.y ? vRest.zy : side.y > .8 ? vRest.xz : vRest.xy;
        float near = 1. - smoothstep(.22, .62, max(length(dFdx(f)), length(dFdy(f))) / ${k.pitch.toFixed(4)});
        float height = near > 0. ? ${k.height} : .5;
        // no bolt of cloth is one flat colour
        float worn = lint(f * 38.) * .5 + lint(f * 95. + 5.) * .3 + lint(f * 240. + 9.) * .2;
        diffuseColor.rgb *= (1. + (worn - .5) * ${(k.mottle * 2).toFixed(2)}) * mix(1., .74 + .42 * height, near * ${kind === 'leather' ? '.2' : '.6'});`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + ${k.rough.toFixed(2)} + (worn - .5) * .22 - (height - .5) * near * ${kind === 'leather' ? '.03' : '.1'}, .06, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (near > 0. && metalnessFactor < .6) {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, normal), b = cross(normal, px);
          float d = dot(px, a) * faceDirection, h = height * .00042 * near;
          vec3 tilt = sign(d) * (dFdx(h) * a + dFdy(h) * b);
          normal = normalize(abs(d) * normal - tilt * ${kind === 'leather' ? '.26' : '.9'});
        }`)
    // loose fibres catch the light where the cloth turns away
    if (k.fuzz) f = f.replace('#include <aomap_fragment>', `{
        float turn = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        vec3 lit = mix(material.diffuseColor, vec3(dot(material.diffuseColor, vec3(.33))), .3);
        reflectedLight.indirectDiffuse += (sqrt(lit) * .55 + .015) * turn * turn * turn * ${k.fuzz.toFixed(2)} * (.7 + .6 * worn);
      }\n#include <aomap_fragment>`)
  }
  s.fragmentShader = f
}

/** Teaches a loaded material to hang, trail a turn, and fall empty. */
export function cloth(src: THREE.Material, m: Motion, soft: boolean, lined = false, fabric?: Fabric) {
  const mat = src.clone() as THREE.MeshStandardMaterial
  mat.side = THREE.DoubleSide
  if (soft) {
    // fabric exported as "blend" sorts badly against itself
    if (mat.transparent) { mat.transparent = false; mat.alphaTest = .4; mat.depthWrite = true }
  }
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = 8
  mat.onBeforeCompile = s => {
    hang(s, m); weave(s, mat.metalness > .9 && !mat.metalnessMap ? undefined : fabric)
    if (soft && !lined) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb *= .45;`)
  }
  mat.customProgramCacheKey = () => 'wear' + soft + lined + fabric + (mat.metalness > .9 && !mat.metalnessMap)
  return mat
}

/** A daylight photo studio: big soft boxes, white bounce, one hard strip for leather and metal. */
export function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color().setScalar(.36)
  const box = (w: number, h: number, x: number, y: number, z: number, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    m.material.color.setScalar(k); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  box(5, 7, -6, 3, 4, 4.6)
  box(8, 5, 0, 7, 1, 3)
  box(1.1, 8, 6.4, 1, 2, 6)
  box(10, 4, 0, -6, 1, .8)
  // a window in front, off to one side: what glass and polished toes pick up
  box(3.6, 5, -2.6, 2.6, 7, 2.2)
  // from behind, along the edges
  box(1.6, 9, -5, 1.5, -5, 3)
  box(1.6, 9, 5, 1.5, -5, 3)
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture
  p.dispose(); return t
}
