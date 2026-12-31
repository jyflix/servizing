import { Bank, Barbell, Barricade, Basketball, Bed, Books, Buildings, Car, Confetti, CookingPot, Drop, Elevator, FilmSlate, FlowerLotus, Garage, Park, PingPong, Racquet, Steps, SwimmingPool, TennisBall, Tree, type Icon } from '@phosphor-icons/react'
import { CATEGORIES, type Category } from '@shared/catalog'

export interface Place {
  /** As it is written on the complaint, in the words the whole office uses. */
  name: string
  /** As it reads under its heading. */
  en: string
  hi: string
  icon: Icon
  /** What usually goes wrong here, first. One entry on its own is chosen for you. */
  first: string[]
}

const inTower = (tower: string): Place[] => [
  { name: `Tower ${tower} lift`, en: 'Lift', hi: 'लिफ्ट', icon: Elevator, first: ['lift'] },
  { name: `Tower ${tower} lobby`, en: 'Lobby', hi: 'लॉबी', icon: Buildings, first: ['cleaning', 'common_power', 'security'] },
  { name: `Tower ${tower} stairs`, en: 'Stairs', hi: 'सीढ़ी', icon: Steps, first: ['cleaning', 'common_power', 'civil'] },
  { name: `Tower ${tower} terrace`, en: 'Terrace', hi: 'छत', icon: Drop, first: ['water', 'civil', 'pest'] },
]
const around: Place[] = [
  { name: 'Basement parking', en: 'Basement parking', hi: 'बेसमेंट पार्किंग', icon: Garage, first: ['cleaning', 'common_power', 'security'] },
  { name: 'Visitor parking', en: 'Visitor parking', hi: 'विज़िटर पार्किंग', icon: Car, first: ['security', 'common_power', 'garden'] },
  { name: 'Main garden', en: 'Main garden', hi: 'बगीचा', icon: Tree, first: ['garden', 'common_power', 'pest'] },
  { name: "Children's play area", en: 'Play area', hi: 'बच्चों का खेल क्षेत्र', icon: Park, first: ['garden', 'common_power', 'civil'] },
  { name: 'Clubhouse', en: 'Clubhouse', hi: 'क्लब हाउस', icon: Bank, first: ['electrical', 'cleaning', 'plumbing'] },
]

const HI: [RegExp, string][] = [
  [/children's play area/gi, 'बच्चों का खेल क्षेत्र'], [/basement parking/gi, 'बेसमेंट पार्किंग'], [/visitor parking/gi, 'विज़िटर पार्किंग'], [/swimming pool/gi, 'स्विमिंग पूल'], [/main garden/gi, 'बगीचा'], [/main gate/gi, 'मेन गेट'], [/service gate/gi, 'सर्विस गेट'], [/pump room/gi, 'पंप रूम'], [/clubhouse/gi, 'क्लब हाउस'], [/badminton court/gi, 'बैडमिंटन कोर्ट'], [/tennis court/gi, 'टेनिस कोर्ट'], [/squash court/gi, 'स्क्वॉश कोर्ट'], [/basketball court/gi, 'बास्केटबॉल कोर्ट'], [/table tennis/gi, 'टेबल टेनिस'], [/party hall/gi, 'पार्टी हॉल'], [/guest room/gi, 'गेस्ट रूम'], [/yoga deck/gi, 'योग डेक'], [/library/gi, 'लाइब्रेरी'], [/\bgym\b/gi, 'जिम'], [/\blawn\b/gi, 'लॉन'], [/\bhall\b/gi, 'हॉल'],
  [/\btower\b/gi, 'टावर'], [/\blift\b/gi, 'लिफ्ट'], [/\blobby\b/gi, 'लॉबी'], [/\bstairs\b/gi, 'सीढ़ी'], [/\bterrace\b/gi, 'छत'], [/\bfloor\b/gi, 'मंज़िल'], [/\bbasement\b/gi, 'बेसमेंट'], [/\bparking\b/gi, 'पार्किंग'], [/\bgarden\b/gi, 'बगीचा'], [/\bgate\b/gi, 'गेट'],
]
/** `Tower A stairs, floor 2` for people who read Hindi. Words it does not know stay as they were written. */
export const placeHi = (name: string): string => HI.reduce((s, [en, hi]) => s.replace(en, hi), name)

const sights: Record<string, Icon> = { pool: SwimmingPool, gym: Barbell, badminton: Racquet, tennis: TennisBall, squash: Racquet, table_tennis: PingPong, basketball: Basketball, clubhouse: Bank, hall: Confetti, guest_room: Bed, theatre: FilmSlate, yoga: FlowerLotus, bbq: CookingPot, library: Books }

/** The places people point at: their own tower first, then the grounds, the gates, and whatever else the society has. */
export function placesFor(towers: string[], gates: string[], amenities: { name: string; kind: string }[]): { title: string; hi: string; list: Place[] }[] {
  const known = new Set(around.map((p) => p.name))
  const more = amenities.filter((a) => !known.has(a.name)).map((a): Place => ({ name: a.name, en: a.name, hi: placeHi(a.name), icon: sights[a.kind] ?? Bank, first: a.kind === 'pool' ? ['water', 'civil', 'cleaning'] : ['electrical', 'cleaning', 'civil'] }))
  const clubToo = more.some((m) => m.icon === Bank)
  return [
    ...towers.map((x) => ({ title: `Tower ${x}`, hi: `टावर ${x}`, list: inTower(x) })),
    { title: 'Around the society', hi: 'सोसाइटी में', list: [...around.filter((p) => !(clubToo && p.name === 'Clubhouse')), ...gates.map((g): Place => ({ name: g, en: g, hi: placeHi(g), icon: Barricade, first: ['security', 'common_power', 'civil'] })), ...more] },
  ]
}

const everywhere = [...inTower('?'), ...around]
/** What usually goes wrong at a place, for one that came in from a link or was typed by hand. */
const usualAt = (place: string): string[] => {
  const p = place.toLowerCase()
  return everywhere.find((x) => p.includes(x.name.replace('Tower ? ', '').toLowerCase()))?.first ?? (/gate|barrier/.test(p) ? ['security'] : /pump|tank/.test(p) ? ['water'] : [])
}

/** The categories that make sense there, the likeliest first. */
export function categoriesFor(place: string | null): Category[] {
  if (place === null) return CATEGORIES.filter((c) => c.where !== 'common')
  const first = usualAt(place)
  const rank = (c: Category) => (first.includes(c.id) ? first.indexOf(c.id) : first.length)
  return CATEGORIES.filter((c) => c.where !== 'home').sort((a, b) => rank(a) - rank(b))
}
export const onlyOneAt = (place: string): string | null => {
  const first = usualAt(place)
  return first.length === 1 ? first[0]! : null
}

const plainPlace = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** 2 for the same spot, 1 when it may well be, 0 when it is clearly somewhere else. */
export function nearness(a: string, b: string): number {
  const x = plainPlace(a)
  const y = plainPlace(b)
  if (x === y) return 2
  const tower = (s: string) => /\btower (\w+)/.exec(s)?.[1]
  const [ta, tb] = [tower(x), tower(y)]
  if (ta && tb && ta !== tb) return 0
  const words = (s: string) => new Set(s.split(' ').filter((w) => w.length > 3 && w !== 'tower'))
  const other = words(y)
  return [...words(x)].some((w) => other.has(w)) ? 2 : ta && ta === tb ? 1 : 0
}
