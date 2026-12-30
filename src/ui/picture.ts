import { photo, photos, pieceById } from '../data'
import { arrange } from '../stage/item'

const image = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

/** A look as a picture to send: its name, the clothes, and where it is from. */
export async function picture(ids: string[], title: string): Promise<File | null> {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, W = 1080, H = 1350, edge = 84
  c.width = W; c.height = H; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  g.font = '100px Basteleur'; const px = Math.min(168, (W - edge * 2) / g.measureText(title).width * 100); g.font = `${px}px Basteleur`; g.fillText(title, W / 2, edge + px * .74)
  const on = ids.map(id => { const p = pieceById.get(id)!, meta = photos[p.model]; return { p, meta, w: meta.w, h: meta.h } })
  const top = edge + px + 40, h = H - top - 150, w = Math.min(W - edge * 2, h * .84), x = (W - w) / 2, spots = arrange(on, w, h)
  const all = await Promise.all(on.map(async i => ({ i, s: spots.get(i), img: await image(photo(i.p.model)) })))
  for (const { i, s, img } of all.filter(a => a.s).sort((a, b) => a.s!.z - b.s!.z)) {
    const iw = i.w * s!.s * (1 + 2 * i.meta.pad), ih = i.h * s!.s * (1 + 2 * i.meta.padY)
    g.save(); g.translate(x + s!.x, top + s!.y); g.rotate(s!.r); g.drawImage(img, -iw / 2, -ih / 2, iw, ih); g.restore()
  }
  g.font = '52px Basteleur'; g.fillText('Wear', W / 2, H - 62)
  const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', .9))
  return blob && new File([blob], 'look.jpg', { type: 'image/jpeg' })
}
