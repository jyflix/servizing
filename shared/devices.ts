/** The kinds of device somebody can be signed in on, as far as a browser says what it runs on. */
export type Device = 'android' | 'iphone' | 'ipad' | 'windows' | 'mac' | 'computer' | 'other'

export const deviceOf = (userAgent: string): Device => {
  const is = (words: RegExp) => words.test(userAgent)
  return is(/iPad/) ? 'ipad' : is(/iPhone|iPod/) ? 'iphone' : is(/Android/) ? 'android' : is(/Windows/) ? 'windows' : is(/Macintosh|Mac OS X/) ? 'mac' : is(/Linux|CrOS|X11/) ? 'computer' : 'other'
}

/** Said in the middle of a sentence. */
export const deviceWords: Record<Device, readonly [en: string, hi: string]> = {
  android: ['Android phone', 'Android फ़ोन'],
  iphone: ['iPhone', 'iPhone'],
  ipad: ['iPad', 'iPad'],
  windows: ['Windows computer', 'Windows कंप्यूटर'],
  mac: ['Mac', 'Mac'],
  computer: ['Computer', 'कंप्यूटर'],
  other: ['Another device', 'कोई और डिवाइस'],
}
