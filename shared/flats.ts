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
  const loose = new Map<string, F[]>()
  for (const u of flats) loose.set(plainLabel(u.label), [...(loose.get(plainLabel(u.label)) ?? []), u])
  return (written) => {
    const same = exact.get(written.trim().toUpperCase())
    if (same) return [same]
    const asWritten = loose.get(plainLabel(written))
    if (asWritten) return asWritten
    const bare = plainLabel(written.replace(AROUND, ' '))
    if (!bare) return []
    const turned = bare.replace(TURNED, '$2$1')
    const close = loose.get(bare) ?? loose.get(turned)
    if (close) return close
    return /^\d+$/.test(bare) ? flats.filter((u) => new RegExp(`(?:^|\\D)${bare}$`).test(plainLabel(u.label))) : []
  }
}

/** `A-301, B-301 or C-301`, and never more than four of them. */
export const orList = (labels: readonly string[], lang: 'en' | 'hi' = 'en'): string => {
  const some = labels.length > 4 ? [...labels.slice(0, 3), lang === 'hi' ? 'कोई और' : 'another'] : labels
  return some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} ${lang === 'hi' ? 'या' : 'or'} ${some.at(-1)}`
}
