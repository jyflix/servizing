/** `B-904`, `b 904` and `B904` are one flat to whoever is typing. */
export const plainLabel = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** What people write around the number and is no part of it. */
const AROUND = /\b(?:flat|tower|block|wing|apartment|apt|unit|house|number|no)\b|फ़्लैट|फ्लैट|टावर|मकान|नंबर/gi
/** `904 B`, the number first. */
const TURNED = /^(\d+)([A-Z]{1,3}\d?)$/

/**
 * Finds the flats somebody may mean, however they write it: `B-904`, `b 904`, `904 B`, `Flat no. 904, Tower B`, or `904` alone where only
 * one flat has that number. One means that one; none or several are for the caller to put into words.
 */
export function flatFinder<F extends { label: string }>(flats: readonly F[]): (written: string) => F[] {
  const exact = new Map(flats.map((u) => [u.label.toUpperCase(), u]))
  const by = (...keys: ((label: string) => string)[]) => {
    const map = new Map<string, F[]>()
    for (const u of flats) for (const key of new Set(keys.map((k) => k(u.label)))) map.set(key, [...(map.get(key) ?? []), u])
    return map
  }
  const loose = by(plainLabel, (label) => plainLabel(label.replace(AROUND, ' ')))
  /** T1-204 by its own number, 204, and by all the digits it ends in, 1204. */
  const numbers = by((label) => plainLabel(label.slice(label.lastIndexOf('-') + 1)))
  const endings = by((label) => /\d*$/.exec(plainLabel(label))![0])
  return (written) => {
    const same = exact.get(written.trim().toUpperCase())
    if (same) return [same]
    const words = written.replace(AROUND, ' ')
    const bare = plainLabel(words)
    if (!bare) return []
    if (/\D/.test(bare)) return loose.get(plainLabel(written)) ?? loose.get(bare) ?? loose.get(bare.replace(TURNED, '$2$1')) ?? []
    // Nothing but digits. `1204` alone may be the 1204 of any tower, or T1-204 run together: where there are both, only they can say.
    const digits = words.match(/\d+/g)!
    const number = digits.at(-1)!
    const own = numbers.get(number) ?? []
    const run = endings.get(bare) ?? []
    if (digits.length === 1) return [...new Set([...own, ...run])]
    // `1-204` is 204 in a tower that ends in 1. `1-1204` is so too where that tower has no 1204: some write the tower into the number as well.
    const there = own.filter((u) => run.includes(u))
    return there.length || !number.startsWith(digits.slice(0, -1).join('')) ? there : (endings.get(number) ?? [])
  }
}

/** `A-301, B-301 or C-301`, and never more than four of them. */
export const orList = (labels: readonly string[], lang: 'en' | 'hi' = 'en'): string => {
  const some = labels.length > 4 ? [...labels.slice(0, 3), lang === 'hi' ? 'कोई और' : 'another'] : labels
  return some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} ${lang === 'hi' ? 'या' : 'or'} ${some.at(-1)}`
}
