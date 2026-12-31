import { CATEGORIES } from '@shared/catalog'
import { placeHi } from '@/features/gate/placeWords'
import { itemHi, unitHi } from '@/features/upkeep/hindi'

/**
 * What a charge is for. The server writes it once, in English, when the work is done: `Geyser thermostat, 1 pc × ₹340, complaint #104`.
 * It has to read the same on the complaint, on the next bill and on the bill itself, and in Hindi for whoever reads Hindi.
 */
type Say = (en: string, hi: string) => string

const subHi = new Map(CATEGORIES.flatMap((c) => c.subs.map((s) => [s.en, s.hi] as const)))
const DAYS: Record<string, string> = { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' }
const MONTHS: Record<string, string> = { Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर' }

/** A part from the store and how many of it: `Fan capacitor, 1 pc`. */
export const partHi = (text: string): string => text.replace(/^(.+), ([\d.]+) (\S+)/, (_, name: string, qty: string, unit: string) => `${itemHi(name)}, ${qty} ${unitHi(unit)}`)

function inHindi(what: string): string {
  const labour = /^Labour for "(.+)"$/.exec(what)
  if (labour) return `मज़दूरी, ${subHi.get(labour[1]!) ?? labour[1]}`
  const cheque = /^Bank charge for returned cheque (.+)$/.exec(what)
  if (cheque) return `लौटे चेक ${cheque[1]} पर बैंक का शुल्क`
  if (what === 'From before you moved in') return 'आपके आने से पहले का'
  if (/, [\d.]+ \S+ × ₹/.test(what)) return partHi(what)
  // A booking: the place, the day and the hours.
  const booked = /^(.+?), (Sun|Mon|Tue|Wed|Thu|Fri|Sat),? (\d+) ([A-Z][a-z]{2})(.*)$/.exec(what)
  if (booked) return `${placeHi(booked[1]!)}, ${DAYS[booked[2]!]}, ${booked[3]} ${MONTHS[booked[4]!] ?? booked[4]}${booked[5]!.replace(' to ', ' से ')}`
  return what
}

/** The line in the reader's language. `alone` leaves the complaint's number out, for where the complaint itself is on the page. */
export function lineName(label: string, t: Say, alone = false): string {
  const number = /,? complaint (#\d+)$/.exec(label)
  const what = number ? label.slice(0, number.index) : label
  const tail = number && !alone ? t(`, complaint ${number[1]}`, `, शिकायत ${number[1]}`) : ''
  return t(what.replace(' × ', ' at '), inHindi(what)) + tail
}
