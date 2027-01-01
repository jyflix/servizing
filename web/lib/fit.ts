/**
 * How much room the longest word takes, in small letters. A capital is wider than those, and so is a letter of Hindi, whose vowel signs
 * stand above and below it and take no room of their own.
 */
const longest = (text: string): number =>
  Math.max(1, ...text.split(/\s+/).map((word) => [...word.replace(/\p{M}/gu, '')].reduce((sum, c) => sum + (/[A-Zmw]/.test(c) ? 1.3 : /\p{Script=Devanagari}/u.test(c) ? 1.2 : 1), 0)))

/**
 * A word that is too long for its line gets smaller letters, and is not broken in two: "Venkatasubrama / nian" is nobody's name. It is
 * measured against the box around it, which has to be a container (`@container`). `letters` is how many of them fill a line whose
 * letters are as high as the line is long, and depends on how wide the type is.
 */
export const fit = (text: string, rem: number, letters = 1.5): { fontSize: string } => ({ fontSize: `min(${rem}rem, ${Math.round((1000 * letters) / longest(text)) / 10}cqi)` })
