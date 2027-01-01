const set = (list: string) => new Set(list.normalize('NFC').split(' '))
/** What people write around the number and is no part of it. */
const FLAT = set('FLAT FLATS APARTMENT APT UNIT HOUSE MAKAN फ़्लैट फ्लैट मकान')
const NUMBERED = set('NO NUMBER नंबर')
const AROUND = new Set([...FLAT, ...NUMBERED, ...set('TOWER BLOCK WING टावर ब्लॉक विंग में का की के')])
/** The letters towers are called by, as they are said in Hindi. Without के, जी, आई and ओ, which are words of their own: `शर्मा जी 904`. */
const LETTERS: Record<string, string> = { ए: 'A', बी: 'B', सी: 'C', डी: 'D', ई: 'E', एफ: 'F', एच: 'H', जे: 'J', एल: 'L', एम: 'M', एन: 'N', आर: 'R', एस: 'S', टी: 'T', वी: 'V' }
/** `904 B`, the number first. */
const TURNED = /^(\d+)([A-Z]{1,3}\d?)$/

interface Word {
  text: string
  from: number
  to: number
}
/** Word by word and number by number, in capitals and with Latin digits: `Flat B904` is `FLAT`, `B`, `904`, and so is `फ्लैट बी ९०४` but for its first word. */
const wordsOf = (text: string): Word[] =>
  [...text.matchAll(/[\p{L}\p{M}]+|[0-9०-९]+/gu)].map((m) => {
    const word = m[0].normalize('NFC').toUpperCase()
    return { text: LETTERS[word] ?? word.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))), from: m.index, to: m.index + m[0].length }
  })
const joined = (words: readonly Word[]): string => words.map((w) => w.text).join('')
const isNumber = (w: Word): boolean => /^\d/.test(w.text)

/** `B-904`, `b 904` and `B904` are one flat to whoever is typing. Letters of every script count: `B-904 के बाहर` is somewhere else. */
export const plainLabel = (text: string): string => joined(wordsOf(text))

/** What to look for among the flats when this is typed into a search box: 904 for `flat 904`, B904 too for `904 B`. `लिफ्ट 2` is no flat with a 2 in it. */
export function labelParts(text: string): string[] {
  const words = wordsOf(text)
  const rest = words.filter((w) => !FLAT.has(w.text) && !NUMBERED.has(w.text))
  const part = joined(rest.length ? rest : words)
  return part ? [...new Set([part, part.replace(TURNED, '$2$1')])] : []
}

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
  const bareOf = (text: string) => wordsOf(text).filter((w) => !AROUND.has(w.text))
  const loose = by(plainLabel, (label) => joined(bareOf(label)))
  /** T1-204 by its own number, 204, and by all the digits it ends in, 1204. */
  const numbers = by((label) => plainLabel(label.slice(label.lastIndexOf('-') + 1)))
  const endings = by((label) => /\d*$/.exec(plainLabel(label))![0])
  return (written) => {
    const same = exact.get(written.trim().toUpperCase())
    if (same) return [same]
    const words = bareOf(written)
    const bare = joined(words)
    if (!bare) return []
    if (!words.every(isNumber)) return loose.get(plainLabel(written)) ?? loose.get(bare) ?? loose.get(bare.replace(TURNED, '$2$1')) ?? []
    // Nothing but digits. `1204` alone may be the 1204 of any tower, or T1-204 run together: where there are both, only they can say.
    const number = words.at(-1)!.text
    const own = numbers.get(number) ?? []
    const run = endings.get(bare) ?? []
    if (words.length === 1) return [...new Set([...own, ...run])]
    // `1-204` is 204 in a tower that ends in 1. `1-1204` is so too where that tower has no 1204: some write the tower into the number as well.
    const there = own.filter((u) => run.includes(u))
    return there.length || !number.startsWith(joined(words.slice(0, -1))) ? there : (endings.get(number) ?? [])
  }
}

/** Words that say it is not inside the flat that is named beside them. Many write Hindi in Latin letters. */
const ELSEWHERE =
  /\b(?:OUTSIDE|NEAR|OPP|OPPOSITE|FRONT|BEHIND|BESIDE|NEXT|ABOVE|BELOW|BETWEEN|CORRIDOR|PASSAGE|LANDING|LOBBY|STAIR\w*|LIFT|DUCT|SHAFT|TERRACE|ROOF\w*|PARKING|BASEMENT|GATE|BAA?HAR|SAA?MNE|PAA?S|PEECHE|PICHE|BAGAL|BAJU|UPAR|NEECHE|NICHE)\b|बाहर|सामने|पास|पीछे|बगल|ऊपर|नीचे|बीच|गलियार|सीढ़|लिफ्ट|लिफ़्ट|लॉबी|छत|पार्किंग|बेसमेंट|गेट/u
const MOST_WORDS = 4

/**
 * The flats whose inside somebody means with the place they write, with or without the room or the name: `B 904 bathroom`, `Mrs Sharma,
 * B-904`, `Flat 904`. None for `Gate 2`, `Tower B, floor 9` and `Outside B-904`. Several where only they can say which.
 */
export function flatsNamed<F extends { label: string }>(flats: readonly F[]): (written: string) => F[] {
  const find = flatFinder(flats)
  return (written) => {
    const all = wordsOf(written)
    if (!all.some(isNumber) || ELSEWHERE.test(all.map((w) => w.text).join(' '))) return []
    // A word runs on where nothing stands between it and the next: the 9 of `9th` is no number of a flat, the 904 of `Flat904` is one.
    const words = all.flatMap((w, i) => {
      const [before, after] = [all[i - 1], all[i + 1]]
      return AROUND.has(w.text) ? [] : [{ ...w, starts: before?.to !== w.from || AROUND.has(before.text), ends: after?.from !== w.to || AROUND.has(after.text) }]
    })
    const named = new Set<F>()
    for (let i = 0; i < words.length; ) {
      let used = 1
      for (let n = Math.min(MOST_WORDS, words.length - i); n > 1 && words[i]!.starts; n--) {
        const part = words.slice(i, i + n)
        const found = part.at(-1)!.ends ? find(part.map((w) => w.text).join(' ')) : []
        if (!found.length) continue
        for (const u of found) named.add(u)
        used = n
        break
      }
      i += used
    }
    if (named.size) return [...named]
    // A number alone is a flat where it is called one, or where nothing else is written.
    const called = all.some((w) => FLAT.has(w.text)) || all.every((w) => isNumber(w) || NUMBERED.has(w.text))
    return called ? [...new Set(words.filter((w) => isNumber(w) && w.starts && w.ends).flatMap((w) => find(w.text)))] : []
  }
}

/** `A-301, B-301 or C-301`, and never more than four of them. */
export const orList = (labels: readonly string[], lang: 'en' | 'hi' = 'en'): string => {
  const some = labels.length > 4 ? [...labels.slice(0, 3), lang === 'hi' ? 'कोई और' : 'another'] : labels
  return some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} ${lang === 'hi' ? 'या' : 'or'} ${some.at(-1)}`
}
