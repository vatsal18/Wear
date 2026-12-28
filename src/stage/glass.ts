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
    uEdge: { value: new THREE.Vector4(0, 0, 1, 1) },   // blur at top, bottom (0..1); where each band ends (css px)
    uZone: { value: new THREE.Vector4(1, 0, 1, 0) },   // the two bands of the page that hold glass
    uRamp: { value: 104 },   // how far the top band takes to clear
    uBox: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },     // centre, half size (css px)
    uArg: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },     // radius, group, strength, press
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uScene; uniform vec2 uRes; uniform float uDpr, uTime; uniform int uCount;
    uniform vec4 uBox[${MAX}], uArg[${MAX}], uEdge; uniform float uRamp; uniform vec4 uZone;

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

    // the backdrop is written with alpha 0 so that white stays #fff
    vec3 seen(vec2 uv, float lod){ vec4 t = textureLod(uScene, uv, lod); return mix(t.rgb, tone(t.rgb), t.a); }
    vec3 frost(vec2 uv, float lod){
      vec2 o = exp2(lod) * .6 / uRes;
      return (seen(uv + o * vec2(1., .4), lod) + seen(uv + o * vec2(-.4, 1.), lod)
            + seen(uv + o * vec2(-1., -.4), lod) + seen(uv + o * vec2(.4, -1.), lod)) * .25;
    }

    // wide, even blur: a sunflower of taps, turned per pixel, each from a level that matches its spacing
    vec3 soft(vec2 uv, float r){
      float a = hash(gl_FragCoord.xy) * 6.283, lod = max(0., log2(r * .55)); vec3 s = vec3(0.);
      for (int i = 0; i < 14; i++) {
        float k = (float(i) + .5) / 14.; a += 2.39996;
        s += seen(uv + vec2(cos(a), sin(a)) * sqrt(k) * r / uRes, lod);
      }
      return s / 14.;
    }

    void main(){
      vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes / uDpr;
      // progressive blur: nothing at the inner end of the band, full at the edge of the screen
      vec2 e2 = clamp(vec2((uEdge.z - px.y) / uRamp, 1. - (uRes.y / uDpr - px.y) / uEdge.w), 0., 1.);
      e2 = e2 * e2 * (3. - 2. * e2) * uEdge.xy;
      float edge = max(e2.x, e2.y), blur = edge * edge * 26. * uDpr;
      vec3 c = blur > .6 ? soft(vUv, blur) : seen(vUv, 0.);
      // the name and total sit on the top band: clear the page behind it
      c = mix(c, vec3(1.), max(edge * edge * .5, smoothstep(.15, .72, e2.x) * .9));
      bool near = (px.y > uZone.x && px.y < uZone.y) || (px.y > uZone.z && px.y < uZone.w);
      vec3 f = near ? field(px) : vec3(1e4, 0., 0.);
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
        r = mix(r, vec3(1.), .55);
        float l = dot(g, normalize(vec2(-.55, -.83)));
        float rim = smoothstep(1.6, .0, abs(f.x + 1.));
        // on white the edge holds shade
        float shade = rim * (.16 + .30 * pow(max(-l, 0.), 2.) + .12 * max(l, 0.)) + slope * (.10 + .16 * max(-l, 0.)) + .035 + f.z * .05;
        r = r * (1. - shade);
        c = mix(c, r, cover);
      }
      c = srgb(c);
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .008;
      gl_FragColor = vec4(c, 1.);
    }`,
})
