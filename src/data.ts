import meta from './photos.json'
import cut from './swatches.json'

/** Sample catalogue. People and prices are fictional; swap this file for an API response. */
export type Model = keyof typeof meta

/** Size of the cloth in one shared unit, so pieces keep their proportions; `pad` is the clear rim of the photograph. */
export interface Meta { kind: 'top' | 'bottom' | 'shoe' | 'glasses' | 'hat' | 'phones' | 'bag'; w: number; h: number; pad: number; padY: number }
export const photos = meta as unknown as Record<Model, Meta>

export interface Piece {
  id: string
  name: string
  model: Model
  price: number
  /** Retailer page. Without one, buying opens a shopping search for the piece. */
  url?: string
  worn: boolean
}

/** Whose clothes: what was asked for, and what someone here wears. */
export type Sex = 'women' | 'men' | 'both'

export interface Person { id: string; name: string; role: string; wears: Sex; pieces: Piece[] }

type Row = [name: string, model: Model, price: number]

const person = (name: string, role: string, wears: Sex, worn: Row[], rest: Row[]): Person => {
  const id = name.toLowerCase()
  return { id, name, role, wears, pieces: [...worn, ...rest].map(([name, model, price], i) => ({ id: `${id}/${model}`, name, model, price, worn: i < worn.length })) }
}

export const people: Person[] = [
  person('Riva', 'Singer', 'women', [
    ['Suede biker', 'suede-biker', 64500], ['Tartan trousers', 'tartan-trousers', 28900], ['Croc boots', 'croc-boots', 46800], ['Chain bag', 'chain-bag', 41900],
  ], [
    ['Leopard shirt', 'leopard-shirt', 21600], ['Tweed biker', 'tweed-biker', 58200], ['Bow dress', 'bow-dress', 44700],
    ['Silver heels', 'silver-heels', 32700], ['Wire shades', 'wire-shades', 18400],
  ]),
  person('Kabir', 'Actor', 'men', [
    ['Check overcoat', 'check-coat', 78900], ['Pleated trousers', 'pleated-trousers', 19300], ['Chelsea boots', 'chelsea-boots', 34200], ['Tortoise shades', 'tortoise-shades', 21500], ['Ribbed beanie', 'ribbed-beanie', 5900],
  ], [
    ['Camel knit', 'camel-knit', 23400], ['Tweed blazer', 'tweed-blazer', 52300], ['Chore jacket', 'chore-jacket', 26900], ['Plum derbies', 'plum-derbies', 29800],
  ]),
  person('Oona', 'Streamer', 'women', [
    ['Tiger top', 'tiger-top', 24700], ['Stripe joggers', 'stripe-joggers', 17900], ['Rose runners', 'rose-runners', 27300], ['White headphones', 'white-headphones', 34900],
  ], [
    ['Lilac hoodie', 'lilac-hoodie', 13900], ['Sunny knit', 'sunny-knit', 14800], ['Cobalt knit', 'cobalt-knit', 15600], ['Wide jeans', 'wide-jeans', 16800], ['Pink cap', 'pink-cap', 7200],
  ]),
  person('Dax', 'Racer', 'men', [
    ['Flight jacket', 'flight-jacket', 73800], ['Dark jeans', 'dark-jeans', 18200], ['Hiker boots', 'hiker-boots', 31500], ['Black beanie', 'black-beanie', 6400],
  ], [
    ['Leather jacket', 'leather-jacket', 69900], ['Tartan shirt', 'tartan-shirt', 11700], ['Denim jacket', 'denim-jacket', 24600], ['Aviators', 'aviators', 22800],
  ]),
  person('Tarini', 'Model', 'women', [
    ['Flame coat', 'red-coat', 84300], ['Leopard skirt', 'leopard-skirt', 26300], ['Block sandals', 'black-sandals', 38600], ['Knot bag', 'knot-bag', 72500], ['Round shades', 'round-shades', 19900],
  ], [
    ['Trench coat', 'trench', 61200], ['Camel coat', 'camel-coat', 92500], ['Leopard knit', 'leopard-knit', 23800], ['Velvet skirt', 'velvet-skirt', 17600],
    ['Flared jeans', 'flared-jeans', 16200], ['Python boots', 'python-boots', 48900], ['Saddle bag', 'saddle-bag', 56400],
  ]),
  person('Juno', 'Producer', 'both', [
    ['Argyle knit', 'argyle-knit', 19700], ['Cargo trousers', 'cargos', 21400], ['Work boots', 'work-boots', 28600], ['Black headphones', 'black-headphones', 38200],
  ], [
    ['Rust cardigan', 'rust-cardigan', 15900], ['Striped knit', 'striped-knit', 12400], ['Grey jeans', 'grey-jeans', 17200], ['Sand jacket', 'sand-jacket', 47600],
    ['Green trench', 'green-trench', 54100], ['Straw hat', 'straw-hat', 6800],
  ]),
]

export const allPieces = people.flatMap(p => p.pieces)
export const pieceById = new Map(allPieces.map(p => [p.id, p]))

/** One of each at a time: a hat and headphones share the head. */
export const slot = (p: Piece) => { const k = photos[p.model].kind; return k === 'phones' ? 'hat' : k }

/** The photograph of a garment: sharp, or small enough to always be there. */
export const photo = (m: Model, small = false) => `${import.meta.env.BASE_URL}photos/${small ? 's/' : ''}${m}.webp?v=${__PHOTOS__}`
/** A square of its cloth, edge to edge. Only tops and bottoms dark enough to be read have one. */
export const cloth = (m: Model) => (cut as string[]).includes(m) ? `${import.meta.env.BASE_URL}photos/c/${m}.webp?v=${__PHOTOS__}` : ''

export const money = (n: number) => '₹' + n.toLocaleString('en-IN')

/** What fits the person holding the phone. Waists in inches, shoes in UK sizes. */
export interface Fits { top: string; bottom: string; shoe: string }
const count = (a: number, b: number, by = 1) => Array.from({ length: (b - a) / by + 1 }, (_, i) => String(a + i * by)), tops = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
export const sizes: Record<Sex, Record<keyof Fits, string[]>> = {
  women: { top: tops, bottom: count(24, 36, 2), shoe: count(3, 8) }, men: { top: tops, bottom: count(28, 40, 2), shoe: count(6, 12) }, both: { top: tops, bottom: count(24, 40, 2), shoe: count(3, 12) },
}
const usual: Record<Sex, Fits> = { women: { top: 'M', bottom: '28', shoe: '5' }, men: { top: 'M', bottom: '32', shoe: '8' }, both: { top: 'M', bottom: '30', shoe: '7' } }
/** Sizes that exist for these clothes: the ones given, or the closest there is; the usual one where none was. */
export function fitsFor(sex: Sex, had: Partial<Fits>): Fits {
  const to = (k: 'bottom' | 'shoe') => +(had[k] ?? usual[sex][k])
  const near = (k: 'bottom' | 'shoe') => sizes[sex][k].reduce((a, b) => Math.abs(+b - to(k)) < Math.abs(+a - to(k)) ? b : a)
  return { top: had.top ?? usual[sex].top, bottom: near('bottom'), shoe: near('shoe') }
}
/** Their size in this piece, as a shop writes it. Bags, hats and glasses have none. */
export const sizeOf = (p: Piece, fits: Fits | null) => { const k = slot(p) as keyof Fits; return fits?.[k] ? (k === 'shoe' ? 'UK ' : '') + fits[k] : '' }

export const shopUrl = (p: Piece, size = '', sex: Sex | '' = '') => {
  // a dress says who it is for by itself
  const who = sex && sex !== 'both' && !/dress|skirt|heels/i.test(p.name) ? ' ' + sex : ''
  return p.url ?? `https://www.google.com/search?udm=28&q=${encodeURIComponent(p.name + who + (size && ' size ' + size))}`
}
