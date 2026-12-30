import meta from './models.json'

/** Sample catalogue. People and prices are fictional; swap this file for an API response. */
export type Model = keyof typeof meta

export interface Meta { kind: 'top' | 'bottom' | 'shoe' | 'glasses' | 'hat' | 'phones' | 'bag' | 'watch'; belt?: boolean; fabric?: 'leather' | 'twill' | 'jersey' | 'knit' | 'wool'; min: number[]; max: number[]; ankle?: number[]; /** Trousers wide enough to fall over a boot. */ over?: boolean; /** Has its own inner layer. */ lined?: boolean }
export const models = meta as unknown as Record<Model, Meta>

export interface Piece {
  id: string
  name: string
  model: Model
  price: number
  /** Retailer page. Without one, buying opens a shopping search for the piece. */
  url?: string
  worn: boolean
}

export interface Person { id: string; name: string; role: string; pieces: Piece[] }

type Row = [name: string, model: Model, price: number]

const person = (name: string, role: string, worn: Row[], rest: Row[]): Person => {
  const id = name.toLowerCase()
  return { id, name, role, pieces: [...worn, ...rest].map(([name, model, price], i) => ({ id: `${id}/${model}`, name, model, price, worn: i < worn.length })) }
}

export const people: Person[] = [
  person('Riva', 'Singer', [
    ['Leather biker', 'biker', 64500], ['Strapped kilt', 'kilt', 28900], ['Slim shades', 'slim-shades', 18400], ['Laced heels', 'laced-heels', 32700],
  ], [
    ['Cropped biker', 'cropped-biker', 58200], ['Gathered bag', 'burgundy-bag', 41900], ['Rib dress', 'rib-dress', 21600],
    ['Red stilettos', 'stilettos', 46800], ['Hooded leather', 'hooded-leather', 52300],
  ]),
  person('Kabir', 'Actor', [
    ['Wool overcoat', 'wool-coat', 78900], ['Straight jeans', 'blue-jeans', 16800], ['Round shades', 'round-shades', 21500], ['Ribbed beanie', 'grey-beanie', 5900], ['Leather loafers', 'loafers', 34200],
  ], [
    ['Rust roll neck', 'rust-roll-neck', 23400], ['Leather satchel', 'satchel', 49600], ['Frock coat', 'frock-coat', 92500],
    ['Steel watch', 'steel-watch', 118000], ['Field boots', 'scan-boots', 29800],
  ]),
  person('Oona', 'Streamer', [
    ['Draped hoodie', 'drape-hoodie', 24700], ['Panel joggers', 'track-pants', 17900], ['Lug boots', 'lug-boots', 27300],
  ], [
    ['White headphones', 'white-cans', 34900], ['Square shades', 'square-shades', 15600], ['Rugby polo', 'rugby', 12400], ['Lilac knit', 'lilac-knit', 14800],
    ['Black bucket', 'bucket', 7200], ['Zip hoodie', 'knit-hoodie', 13900],
  ]),
  person('Dax', 'Racer', [
    ['Suede bomber', 'bomber', 47600], ['Black jeans', 'black-jeans', 18200], ['Fisherman beanie', 'rib-beanie', 6400], ['Worn boots', 'worn-boots', 31500],
  ], [
    ['Washed denim', 'denim-jacket', 26900], ['Check flannel', 'flannel', 11700], ['Weekend duffel', 'duffel', 56400], ['Tapered trousers', 'tapered', 19300],
  ]),
  person('Tarini', 'Model', [
    ['Leopard coat', 'leopard-coat', 84300], ['Cat eyes', 'cat-eyes', 22800], ['Riding boots', 'riding-boots', 48900], ['Cream tote', 'cream-tote', 72500],
  ], [
    ['Trench dress', 'trench-dress', 44700], ['Pleated maxi', 'pleated-maxi', 26300], ['Belted coat', 'belted-coat', 61200], ['Red maxi', 'red-maxi', 23800],
    ['Chalk platforms', 'platforms', 38600], ['Tie trousers', 'tie-pants', 17600], ['Rust boots', 'red-boots', 33400],
  ]),
  person('Juno', 'Producer', [
    ['Marled roll neck', 'roll-neck', 19700], ['Cargo trousers', 'cargo', 21400], ['Studio headphones', 'studio-cans', 38200], ['Combat boots', 'combat-boots', 28600],
  ], [
    ['Shearling trucker', 'shearling', 73800], ['Sky bucket', 'blue-bucket', 6800], ['Oat shirt', 'cream-shirt', 15900],
    ['Slate sweats', 'sweatpants', 11200], ['Patched trousers', 'field-pants', 24100],
  ]),
]

export const allPieces = people.flatMap(p => p.pieces)
export const pieceById = new Map(allPieces.map(p => [p.id, p]))

/** One of each at a time: a hat and headphones share the head. */
export const slot = (p: Piece) => { const k = models[p.model].kind; return k === 'phones' ? 'hat' : k }

/** The photograph of a garment. */
export const still = (m: Model) => `${import.meta.env.BASE_URL}stills/${m}.webp?v=${__MODELS__}`

export const money = (n: number) => '₹' + n.toLocaleString('en-IN')

export const shopUrl = (p: Piece) =>
  p.url ?? `https://www.google.com/search?udm=28&q=${encodeURIComponent(p.name)}`
