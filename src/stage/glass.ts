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
    uDark: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uScene; uniform vec2 uRes; uniform float uDpr, uTime; uniform int uCount;
    uniform vec4 uBox[${MAX}], uArg[${MAX}]; uniform float uDark;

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

    // the backdrop is written with alpha 0 so that white stays #fff and black #000
    vec3 seen(vec2 uv, float lod){ vec4 t = textureLod(uScene, uv, lod); return mix(t.rgb, tone(t.rgb), t.a); }
    vec3 frost(vec2 uv, float lod){
      vec2 o = exp2(lod) * .6 / uRes;
      return (seen(uv + o * vec2(1., .4), lod) + seen(uv + o * vec2(-.4, 1.), lod)
            + seen(uv + o * vec2(-1., -.4), lod) + seen(uv + o * vec2(.4, -1.), lod)) * .25;
    }

    void main(){
      vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes / uDpr;
      vec3 c = seen(vUv, 0.);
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
        // a little body so marks stay readable over a busy fold
        r = mix(mix(r, vec3(1.), .55), mix(r, vec3(.035), .5), uDark);
        float l = dot(g, normalize(vec2(-.55, -.83)));
        float rim = smoothstep(1.6, .0, abs(f.x + 1.));
        // on black the edge catches light; on white it holds shade
        float lit = rim * (.10 + .8 * pow(max(l, 0.), 3.) + .4 * pow(max(-l, 0.), 4.)) + slope * .10 * max(l, 0.) + .018 + f.z * .05;
        float shade = rim * (.16 + .30 * pow(max(-l, 0.), 2.) + .12 * max(l, 0.)) + slope * (.10 + .16 * max(-l, 0.)) + .035 + f.z * .05;
        r = mix(r * (1. - shade), r + lit * .8, uDark);
        c = mix(c, r, cover);
      }
      c = srgb(c);
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .008;
      gl_FragColor = vec4(c, 1.);
    }`,
})
