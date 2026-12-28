import * as THREE from 'three'

/**
 * Liquid glass. The interface marks elements with data-glass; every frame their
 * boxes are handed to this pass, which bends the rendered scene through them.
 * Shapes in the same group flow together when they come close.
 */
export const MAX = 8

export const passMaterial = () => new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: {
    uScene: { value: null }, uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 },
    uCount: { value: 0 },
    uBox: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },     // centre, half size (css px)
    uArg: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },     // radius, group, strength, press
    uInk: { value: new THREE.Color() },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uScene; uniform vec2 uRes; uniform float uDpr, uTime; uniform int uCount;
    uniform vec4 uBox[${MAX}], uArg[${MAX}]; uniform vec3 uInk;

    float box(vec2 p, vec4 b, float r){ vec2 q = abs(p - b.xy) - b.zw + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }

    // distance, strength, press
    vec3 field(vec2 p){
      float d = 1e4, k = 18.; vec2 arg = vec2(0.); float best = 1e4, prev = -1.;
      for (int i = 0; i < ${MAX}; i++) {
        if (i >= uCount) break;
        float e = box(p, uBox[i], uArg[i].x);
        if (e < best) { best = e; arg = uArg[i].zw; }
        if (uArg[i].y == prev) { float h = max(k - abs(d - e), 0.) / k; d = min(d, e) - h * h * k * .25; }
        else d = min(d, e);
        prev = uArg[i].y;
      }
      return vec3(d, arg);
    }

    // Khronos PBR Neutral: keeps the grounds at the colour they were picked at.
    vec3 tone(vec3 c){
      float x = min(c.r, min(c.g, c.b)); c -= .5 * (x < .08 ? x - 6.25 * x * x : .04);
      float s = .8, p = max(c.r, max(c.g, c.b)); if (p < s) return c;
      float d = 1. - s, n = 1. - d * d / (p + d - s); c *= n / p;
      return mix(vec3(n), c, 1. / (.15 * (p - n) + 1.));
    }
    vec3 srgb(vec3 c){ return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

    vec3 frost(vec2 uv, float lod){
      vec2 o = exp2(lod) * .6 / uRes;
      return (textureLod(uScene, uv + o * vec2(1., .4), lod).rgb + textureLod(uScene, uv + o * vec2(-.4, 1.), lod).rgb
            + textureLod(uScene, uv + o * vec2(-1., -.4), lod).rgb + textureLod(uScene, uv + o * vec2(.4, -1.), lod).rgb) * .25;
    }

    void main(){
      vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes / uDpr;
      vec3 c = textureLod(uScene, vUv, 0.).rgb;
      vec3 f = field(px);
      float cover = clamp(.5 - f.x * uDpr, 0., 1.) * f.y;
      if (cover > 0.) {
        const vec2 e = vec2(1., 0.);
        vec2 g = vec2(field(px + e.xy).x - field(px - e.xy).x, field(px + e.yx).x - field(px - e.yx).x);
        g /= max(length(g), 1e-3);
        float t = clamp(-f.x / 17., 0., 1.);
        float slope = pow(1. - t, 2.4);
        vec2 bend = -g * slope * (30. + 14. * f.z);
        vec2 toUv = vec2(1., -1.) * uDpr / uRes;
        float lod = mix(3.1, 1.2, slope) + log2(uDpr) - 1.;
        vec3 r = vec3(frost(vUv + bend * .86 * toUv, lod).r, frost(vUv + bend * toUv, lod).g, frost(vUv + bend * 1.14 * toUv, lod).b);
        // a little body so type stays readable over a busy fold
        float lum = dot(uInk, vec3(.3, .6, .1));
        r = mix(r, lum > .45 ? r * .55 : r * 1.12 + .12, .8);
        float rim = smoothstep(1.7, .0, abs(f.x + 1.));
        float l = dot(g, normalize(vec2(-.55, -.83)));
        float spec = rim * (.10 + .95 * pow(max(l, 0.), 3.) + .5 * pow(max(-l, 0.), 4.));
        float sheen = slope * .16 * max(l, 0.);
        r += spec * .8 + sheen + f.z * .05;
        c = mix(c, r, cover);
      }
      c = srgb(tone(c));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .022;
      gl_FragColor = vec4(c, 1.);
    }`,
})
