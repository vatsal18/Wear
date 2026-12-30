import meta from './photos.json'
import cuts from './people.json'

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
  /** Where it is on the photograph of the person: parts of its width and height. */
  at?: [number, number]
}

/** Whose clothes: what was asked for, and what someone here wears. */
export type Sex = 'women' | 'men' | 'both'

/** The photograph of a person: its size, the face (middle, and how much of the height a bubble shows), and whether it ends where they do. */
export interface Cut { w: number; h: number; face: [number, number, number]; whole: boolean; /** Widest it gets, in screens; what part of it stands in the middle; and whether the name needs a line of its own. */ most: number; mid: number; low?: boolean }
export interface Person { id: string; name: string; role: string; wears: Sex; cut: Cut; pieces: Piece[] }

type Row = [name: string, model: Model, price: number, at?: [number, number]]

const person = (name: string, role: string, wears: Sex, how: Pick<Cut, 'most' | 'mid' | 'low'>, worn: Row[], rest: Row[]): Person => {
  const id = name.toLowerCase()
  return { id, name, role, wears, cut: { ...(cuts as unknown as Record<string, Omit<Cut, 'most' | 'mid'>>)[id], ...how }, pieces: [...worn, ...rest].map(([name, model, price, at]) => ({ id: `${id}/${model}`, name, model, price, at, worn: !!at })) }
}

/** What they have on in the photograph comes first, the main thing before the rest. */
export const people: Person[] = [
  person('Riva', 'Singer', 'women', { most: 1, mid: .44 }, [
    ['Red wrap coat', 'red-wrap', 78900, [.17, .46]], ['Roll neck', 'turtleneck', 18400, [.53, .32]], ['Cable skirt', 'cable-skirt', 26300, [.56, .66]], ['Knee boots', 'knee-boots', 52800, [.66, .93]], ['Square shades', 'square-shades', 21900, [.5, .14]],
  ], [
    ['Suede biker', 'suede-biker', 64500], ['Tartan trousers', 'tartan-trousers', 28900], ['Croc boots', 'croc-boots', 46800], ['Leopard shirt', 'leopard-shirt', 21600], ['Bow dress', 'bow-dress', 44700], ['Silver heels', 'silver-heels', 32700],
  ]),
  person('Kabir', 'Actor', 'men', { most: 1.3, mid: .42, low: true }, [
    ['Leather jacket', 'leather-jacket', 69900, [.6, .62]], ['Red cap', 'red-cap', 8900, [.42, .12]],
  ], [
    ['Check overcoat', 'check-coat', 78900], ['Pleated trousers', 'pleated-trousers', 19300], ['Chelsea boots', 'chelsea-boots', 34200], ['Camel knit', 'camel-knit', 23400], ['Tweed blazer', 'tweed-blazer', 52300], ['Tortoise shades', 'tortoise-shades', 21500],
  ]),
  person('Isa', 'Model', 'women', { most: 1.06, mid: .5 }, [
    ['Flame coat', 'red-coat', 84300, [.22, .5]], ['Black trousers', 'black-trousers', 24600, [.52, .8]], ['Wire shades', 'wire-shades', 18400, [.57, .62]],
  ], [
    ['Trench coat', 'trench', 61200], ['Camel coat', 'camel-coat', 92500], ['Leopard skirt', 'leopard-skirt', 26300], ['Block sandals', 'black-sandals', 38600], ['Knot bag', 'knot-bag', 72500], ['Python boots', 'python-boots', 48900], ['Saddle bag', 'saddle-bag', 56400],
  ]),
  person('Neo', 'Dancer', 'men', { most: .97, mid: .5 }, [
    ['Velvet zip', 'velvet-zip', 42600, [.88, .3]], ['White tee', 'white-tee', 7900, [.63, .27]], ['Velvet joggers', 'velvet-joggers', 27800, [.68, .66]], ['White sneakers', 'white-sneakers', 24900, [.23, .63]],
  ], [
    ['Argyle knit', 'argyle-knit', 19700], ['Cargo trousers', 'cargos', 21400], ['Black headphones', 'black-headphones', 38200], ['Grey jeans', 'grey-jeans', 17200],
  ]),
  person('Oona', 'Streamer', 'women', { most: 1.42, mid: .53 }, [
    ['Ivory jacket', 'ivory-jacket', 58400, [.68, .8]], ['Slim shades', 'slim-shades', 23700, [.57, .16]],
  ], [
    ['Tiger top', 'tiger-top', 24700], ['Stripe joggers', 'stripe-joggers', 17900], ['Rose runners', 'rose-runners', 27300], ['White headphones', 'white-headphones', 34900], ['Lilac hoodie', 'lilac-hoodie', 13900], ['Sunny knit', 'sunny-knit', 14800], ['Pink cap', 'pink-cap', 7200],
  ]),
  person('Rex', 'Rapper', 'men', { most: 1.2, mid: .59 }, [
    ['Leather bomber', 'leather-bomber', 73800, [.32, .7]], ['Washed cap', 'grey-cap', 9200, [.68, .11]], ['Black shades', 'black-shades', 19600, [.78, .195]],
  ], [
    ['Chore jacket', 'chore-jacket', 26900], ['Denim jacket', 'denim-jacket', 24600], ['Plum derbies', 'plum-derbies', 29800], ['Ribbed beanie', 'ribbed-beanie', 5900], ['Rust cardigan', 'rust-cardigan', 15900],
  ]),
  person('Dax', 'Racer', 'men', { most: 1.08, mid: .54 }, [
    ['Black biker', 'black-biker', 88600, [.75, .5]], ['Chambray shirt', 'chambray-shirt', 16800, [.57, .42]], ['Khaki trousers', 'khaki-trousers', 18200, [.68, .87]], ['Keyhole shades', 'keyhole-shades', 20400, [.61, .09]],
  ], [
    ['Flight jacket', 'flight-jacket', 73800], ['Dark jeans', 'dark-jeans', 18200], ['Hiker boots', 'hiker-boots', 31500], ['Black beanie', 'black-beanie', 6400], ['Tartan shirt', 'tartan-shirt', 11700], ['Aviators', 'aviators', 22800],
  ]),
  person('Blaze', 'DJ', 'women', { most: .96, mid: .5 }, [
    ['Field coat', 'field-coat', 47600, [.38, .74]], ['Chain bag', 'chain-bag', 41900, [.58, .68]], ['Cat shades', 'cat-shades', 22300, [.44, .145]],
  ], [
    ['Tweed biker', 'tweed-biker', 58200], ['Leopard knit', 'leopard-knit', 23800], ['Velvet skirt', 'velvet-skirt', 17600], ['Flared jeans', 'flared-jeans', 16200], ['Green trench', 'green-trench', 54100], ['Sand jacket', 'sand-jacket', 47600], ['Round shades', 'round-shades', 19900],
  ]),
  person('Ollie', 'Surfer', 'men', { most: 1.36, mid: .45 }, [
    ['Stripe shirt', 'stripe-shirt', 14700, [.74, .76]], ['Citrine shades', 'citrine-shades', 17900, [.37, .27]], ['Cotton tee', 'cotton-tee', 6900, [.41, .86]],
  ], [
    ['Cobalt knit', 'cobalt-knit', 15600], ['Wide jeans', 'wide-jeans', 16800], ['Striped knit', 'striped-knit', 12400], ['Work boots', 'work-boots', 28600], ['Straw hat', 'straw-hat', 6800],
  ]),
]

export const allPieces = people.flatMap(p => p.pieces)
export const pieceById = new Map(allPieces.map(p => [p.id, p]))
/** People and wardrobes change; what was saved, followed or sent before that still finds its garment. */
const renamed: Record<string, string> = { tarini: 'isa', juno: 'neo' }
export const nowCalled = (id: string) => pieceById.has(id) ? id : id.includes('/') ? allPieces.find(p => p.model === id.split('/')[1])?.id ?? id : renamed[id] ?? id
/** The photograph of a person: sharp, small, or the face alone. */
export const face = (id: string, size: '' | 's/' | 'f/' = '') => `${import.meta.env.BASE_URL}people/${size}${id}.webp?v=${__PHOTOS__}`

/** One of each at a time: a hat and headphones share the head. */
export const slot = (p: Piece) => { const k = photos[p.model].kind; return k === 'phones' ? 'hat' : k }

/** The photograph of a garment: sharp, or small enough to always be there. */
export const photo = (m: Model, small = false) => `${import.meta.env.BASE_URL}photos/${small ? 's/' : ''}${m}.webp?v=${__PHOTOS__}`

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
