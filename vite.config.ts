import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// garments keep their names, so their addresses carry a version: a cached app never meets files it cannot read
const hash = createHash('sha1')
for (const d of ['public/photos/', 'public/photos/s/', 'public/people/', 'public/people/s/', 'public/people/f/']) for (const f of readdirSync(d).filter(f => f.endsWith('.webp')).sort()) hash.update(readFileSync(d + f))
const v = hash.digest('hex').slice(0, 8)

export default defineConfig({
  base: './', build: { chunkSizeWarningLimit: 1200 }, define: { __PHOTOS__: JSON.stringify(v) },
  plugins: [react(), { name: 'garment-version', transformIndexHtml: html => html.replaceAll('.webp"', `.webp?v=${v}"`) }],
})
