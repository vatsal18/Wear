// Trims fitted garments for phones: seam-aware mesh reduction, WebP textures, quantised and packed vertices.
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { dedup, prune, quantize, reorder, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { mkdirSync, readFileSync, statSync } from 'node:fs'

const at = p => new URL(p, import.meta.url).pathname
const spec = JSON.parse(readFileSync(at('pieces.json')))
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
mkdirSync(at('../public/models'), { recursive: true })
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready])

const tris = d => d.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)

/** Smooth normals shared across texture seams. */
function shade(doc) {
  for (const p of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) {
    const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), a = P.getArray(), key = new Map(), of = new Uint32Array(P.getCount())
    for (let i = 0; i < of.length; i++) {
      const s = [0, 1, 2].map(j => Math.round(a[i * 3 + j] * 2e4)).join()
      if (!key.has(s)) key.set(s, key.size); of[i] = key.get(s)
    }
    const N = new Float64Array(key.size * 3)
    for (let t = 0; t < I.length; t += 3) {
      const [i, j, k] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]
      const u = [0, 1, 2].map(c => a[j + c] - a[i + c]), v = [0, 1, 2].map(c => a[k + c] - a[i + c])
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      for (const q of [I[t], I[t + 1], I[t + 2]]) for (let c = 0; c < 3; c++) N[of[q] * 3 + c] += n[c]
    }
    const out = new Float32Array(a.length)
    for (let i = 0; i < of.length; i++) { const o = of[i] * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; for (let c = 0; c < 3; c++) out[i * 3 + c] = N[o + c] / l }
    p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(doc.getRoot().listBuffers()[0]))
  }
}

for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(spec)) {
  try {
    const k = spec[id], doc = (await io.read(at(`fitted/${id}.glb`))).setLogger(new Logger(Logger.Verbosity.ERROR)), n = tris(doc), want = k.tris ?? 26000
    const prims = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
    if (k.smooth) for (const p of prims) p.setAttribute('NORMAL', null)   // faceted sources: weld fully, then shade afresh
    await doc.transform(dedup(), prune(), weld())
    if (n > want * 1.1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / n, error: k.error ?? .004, lockBorder: false }))
    if (k.smooth) shade(doc)
    const webp = (slots, size, quality) => textureCompress({ encoder: sharp, targetFormat: 'webp', slots, resize: [size, size], quality })
    await doc.transform(
      webp(/^(baseColor|emissive|diffuse)/, k.tex ?? 1024, 78),
      webp(/^normal/, Math.min(768, k.tex ?? 768), 78),
      webp(/^(metallicRoughness|occlusion|specular|clearcoat|sheen|transmission|thickness)/, 512, 80),
      quantize({ quantizePosition: 13, quantizeNormal: 8 }),
      reorder({ encoder: MeshoptEncoder, target: 'size' }),
    )
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })   // lossless
    const out = at(`../public/models/${id}.glb`)
    await io.write(out, doc)
    console.log('==', id, n, '->', tris(doc), (statSync(out).size / 1e6).toFixed(2) + ' MB', doc.getRoot().listExtensionsUsed().map(e => e.extensionName.replace('KHR_', '')).join(' '))
  } catch (e) { console.log('!!', id, e.message.slice(0, 200)) }
}

// what the app needs to know before a model has loaded
import { getBounds } from '@gltf-transform/functions'
import { existsSync, writeFileSync } from 'node:fs'
if (process.argv.length < 3 || process.env.INDEX) {
  const meta = {}, r = n => Math.round(n * 1e3) / 1e3
  for (const [id, k] of Object.entries(spec)) {
    const f = at(`../public/models/${id}.glb`); if (!existsSync(f)) continue
    const b = getBounds((await io.read(f)).getRoot().listScenes()[0])
    const leg = at(`fitted/${id}.json`)
    meta[id] = { kind: k.kind, over: k.over, lined: k.lined, ankle: k.kind === 'bottom' && existsSync(leg) ? JSON.parse(readFileSync(leg)) : undefined, min: b.min.map(r), max: b.max.map(r) }
  }
  writeFileSync(at('../src/models.json'), JSON.stringify(meta, null, 1).replace(/\[\s+([^\]]+?)\s+\]/g, (_, x) => `[${x.replace(/\s+/g, ' ')}]`) + '\n')
}
