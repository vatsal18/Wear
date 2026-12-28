/** Sample catalogue. People are fictional; swap this file for an API response. */
export type Model =
  | 'tee' | 'puffer' | 'hoodie' | 'coat' | 'corset'
  | 'wide' | 'jogger' | 'puffpant' | 'shorts' | 'skirt'
  | 'beanie' | 'balaclava' | 'shield' | 'oval' | 'headphones'
  | 'sneaker' | 'boot' | 'bag'

export type Fabric = 'patent' | 'chrome' | 'satin' | 'leather' | 'denim' | 'knit' | 'nylon' | 'lens' | 'rubber'

export interface Piece {
  id: string
  name: string
  model: Model
  fabric: Fabric
  color: string
  /** Soles, cuffs, frames, hardware. */
  trim: string
  trimFabric?: Fabric
  price: number
  /** Retailer page. Without one, buying opens a shopping search for the piece. */
  url?: string
  worn: boolean
}

export interface Person {
  id: string
  name: string
  role: string
  ground: string
  ink: string
  pieces: Piece[]
}

type Row = [name: string, model: Model, fabric: Fabric, color: string, trim: string, price: number, trimFabric?: Fabric]

const wardrobe = (who: string, worn: Row[], rest: Row[]): Piece[] =>
  [...worn, ...rest].map(([name, model, fabric, color, trim, price, trimFabric], i) => ({
    id: `${who}-${i}`, name, model, fabric, color, trim, trimFabric, price, worn: i < worn.length,
  }))

export const people: Person[] = [
  {
    id: 'riva', name: 'Riva', role: 'Singer', ground: '#7c0d17', ink: '#ffc4bb',
    pieces: wardrobe('riva', [
      ['Mirror puffer', 'puffer', 'chrome', '#e9eaee', '#c9cacd', 84500],
      ['Patent flares', 'wide', 'patent', '#0b0a0b', '#0b0a0b', 38900],
      ['Black visor', 'shield', 'lens', '#0a0909', '#d9dade', 29500, 'chrome'],
      ['Mirror sneakers', 'sneaker', 'chrome', '#dfe0e4', '#121112', 36200],
    ], [
      ['Quilted moon boots', 'boot', 'chrome', '#dfe0e4', '#121112', 46200],
      ['Vinyl shell top', 'corset', 'patent', '#c2121f', '#c2121f', 21900],
      ['Column skirt', 'skirt', 'satin', '#1a1416', '#1a1416', 33400],
      ['Knot clutch', 'bag', 'chrome', '#e9eaee', '#d9dade', 57800, 'chrome'],
      ['Studio cans', 'headphones', 'leather', '#8f111b', '#dcdde0', 42900, 'chrome'],
    ]),
  },
  {
    id: 'kabir', name: 'Kabir', role: 'Actor', ground: '#17382a', ink: '#efe08a',
    pieces: wardrobe('kabir', [
      ['Butter leather coat', 'coat', 'leather', '#e6cf6b', '#e6cf6b', 126000],
      ['Pleated trousers', 'wide', 'satin', '#3a2015', '#3a2015', 31800],
      ['Wire ovals', 'oval', 'lens', '#2a1a0c', '#d8b56a', 18400, 'chrome'],
      ['Ribbed beanie', 'beanie', 'knit', '#5a2f1b', '#4c2715', 6900, 'knit'],
      ['Court sneakers', 'sneaker', 'leather', '#f0ead9', '#2b1a12', 27600],
    ], [
      ['Heavy hoodie', 'hoodie', 'knit', '#8b9b5a', '#74824a', 19800, 'knit'],
      ['Selvedge shorts', 'shorts', 'denim', '#2c3f63', '#2c3f63', 15200],
      ['Weekend pillow bag', 'bag', 'leather', '#5b2d18', '#d8b56a', 64500, 'chrome'],
    ]),
  },
  {
    id: 'oona', name: 'Oona', role: 'Streamer', ground: '#a9c9d6', ink: '#74060f',
    pieces: wardrobe('oona', [
      ['Gloss hoodie', 'hoodie', 'patent', '#d10f1e', '#a80a16', 36700, 'knit'],
      ['Quilted trousers', 'puffpant', 'patent', '#d10f1e', '#d10f1e', 41200],
      ['Mirror visor', 'shield', 'chrome', '#eef0f3', '#d10f1e', 29500],
      ['Stack sneakers', 'sneaker', 'patent', '#d10f1e', '#f4f4f2', 32900],
    ], [
      ['Cloud tee', 'tee', 'satin', '#f6f7f7', '#f6f7f7', 9800],
      ['Cherry cans', 'headphones', 'patent', '#d10f1e', '#f4f4f2', 38500, 'patent'],
      ['Ice joggers', 'jogger', 'nylon', '#d7e6ec', '#c2d5dd', 17400, 'knit'],
      ['Candy pillow bag', 'bag', 'patent', '#d10f1e', '#eef0f3', 48900, 'chrome'],
    ]),
  },
  {
    id: 'dax', name: 'Dax', role: 'Racer', ground: '#e2520f', ink: '#2b0a02',
    pieces: wardrobe('dax', [
      ['Podium puffer', 'puffer', 'nylon', '#f3f1ec', '#f3f1ec', 58900],
      ['Pit joggers', 'jogger', 'patent', '#121112', '#1d1c1d', 26400, 'knit'],
      ['Knit balaclava', 'balaclava', 'knit', '#151415', '#151415', 8900],
      ['Flare visor', 'shield', 'lens', '#ff7a1c', '#f3f1ec', 24600],
      ['Grid sneakers', 'sneaker', 'leather', '#f3f1ec', '#121112', 28700],
    ], [
      ['Paddock tee', 'tee', 'knit', '#e2520f', '#e2520f', 7400],
      ['Team hoodie', 'hoodie', 'nylon', '#1a191a', '#e2520f', 18900, 'knit'],
      ['Track shorts', 'shorts', 'nylon', '#f3f1ec', '#f3f1ec', 11200],
      ['Garage boots', 'boot', 'patent', '#141314', '#e2520f', 39800],
    ]),
  },
  {
    id: 'tarini', name: 'Tarini', role: 'Model', ground: '#c8c53d', ink: '#3b170b',
    pieces: wardrobe('tarini', [
      ['Moulded shell', 'corset', 'patent', '#3b1509', '#3b1509', 34800],
      ['Pearl satin skirt', 'skirt', 'satin', '#f4ead6', '#f4ead6', 42300],
      ['Amber ovals', 'oval', 'lens', '#7a2f08', '#3b1509', 21900],
      ['Cocoa boots', 'boot', 'leather', '#4a1d0e', '#241009', 47500],
      ['Knot pillow bag', 'bag', 'patent', '#e4572e', '#d8b56a', 72400, 'chrome'],
    ], [
      ['Espresso trench', 'coat', 'patent', '#3b1509', '#3b1509', 98700],
      ['Pool trousers', 'wide', 'satin', '#e4572e', '#e4572e', 28600],
      ['Cream cans', 'headphones', 'leather', '#f4ead6', '#3b1509', 44100, 'patent'],
    ]),
  },
  {
    id: 'juno', name: 'Juno', role: 'Producer', ground: '#1a1312', ink: '#f7b3ad',
    pieces: wardrobe('juno', [
      ['Blush boxy tee', 'tee', 'satin', '#f3a49d', '#f3a49d', 14200],
      ['Raw wide denim', 'wide', 'denim', '#8d99a8', '#8d99a8', 23900],
      ['Rose cans', 'headphones', 'leather', '#f3a49d', '#e8e6e4', 52600, 'chrome'],
      ['Wire ovals', 'oval', 'lens', '#5a0d12', '#e8e6e4', 17800, 'chrome'],
      ['Rose sneakers', 'sneaker', 'satin', '#f3a49d', '#f5efec', 25400],
    ], [
      ['Oxblood puffer', 'puffer', 'patent', '#64080f', '#64080f', 67300],
      ['Quilted trousers', 'puffpant', 'satin', '#f3a49d', '#f3a49d', 36800],
      ['Night beanie', 'beanie', 'knit', '#64080f', '#530409', 5900, 'knit'],
    ]),
  },
]

export const allPieces = people.flatMap(p => p.pieces)
export const pieceById = new Map(allPieces.map(p => [p.id, p]))
export const ownerOf = (id: string) => people.find(p => p.pieces.some(x => x.id === id))!

export const money = (n: number) => '₹' + n.toLocaleString('en-IN')

export const shopUrl = (p: Piece) =>
  p.url ?? `https://www.google.com/search?udm=28&q=${encodeURIComponent(p.name)}`
