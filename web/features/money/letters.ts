/** The fonts inside every PDF reader know Latin letters and no rupee sign. A sum keeps its `Rs.` with it at the end of a line. */
export const RS = 'Rs.\xa0'

/** With plain signs for the ones those fonts lack, on one line, and without the invisible marks that come along when something is copied. */
export const tidy = (s: string): string =>
  s
    .replace(/₹\s?/g, RS)
    .replace(/[−–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[\u200b\u200e\u200f\u2060\ufeff]/g, '')
    .replace(/\p{Cc}+/gu, ' ')
    .trim()

/** Whether those fonts can write all of it. A name in Hindi, or in any other script, has to be drawn instead. */
export const isLatin = (s: string): boolean => /^[\x20-\x7e\xa0-\xff]*$/.test(tidy(s))

/** What a reader takes for one letter. In Hindi that is a consonant with all its signs, and a break inside it would leave rubbish. */
const lettersOf = (s: string): string[] => ('Segmenter' in Intl ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : [...s])

/** Breaks a text at its spaces into lines no wider than `max`, and a word that is wider than that between two letters. */
export function wrap(text: string, max: number, widthOf: (s: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (widthOf(longer) <= max) {
      line = longer
      continue
    }
    if (line) lines.push(line)
    line = word
    while (widthOf(line) > max) {
      const letters = lettersOf(line)
      if (letters.length < 2) break
      let n = letters.length - 1
      while (n > 1 && widthOf(letters.slice(0, n).join('')) > max) n--
      lines.push(letters.slice(0, n).join(''))
      line = letters.slice(n).join('')
    }
  }
  return [...lines, line]
}
