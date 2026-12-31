import type { CheckItem } from './settings'

/** What a society keeps running, by the names people use. */
export const ASSET_KINDS = {
  lift: { en: 'Lift', hi: 'लिफ्ट' },
  dg: { en: 'Generator', hi: 'जनरेटर' },
  pump: { en: 'Pump', hi: 'पंप' },
  stp: { en: 'Sewage plant', hi: 'सीवेज प्लांट' },
  wtp: { en: 'Water treatment', hi: 'पानी साफ़ करने का प्लांट' },
  transformer: { en: 'Transformer', hi: 'ट्रांसफ़ॉर्मर' },
  panel: { en: 'Electrical panel', hi: 'बिजली का पैनल' },
  fire: { en: 'Fire safety', hi: 'आग से सुरक्षा' },
  pool: { en: 'Swimming pool', hi: 'स्विमिंग पूल' },
  cctv: { en: 'Cameras', hi: 'कैमरे' },
  gate: { en: 'Gate or barrier', hi: 'गेट या बैरियर' },
  solar: { en: 'Solar', hi: 'सोलर' },
  hvac: { en: 'Air conditioning', hi: 'एसी' },
  other: { en: 'Other', hi: 'अन्य' },
} as const
export type AssetKind = keyof typeof ASSET_KINDS

/** The plant-room log book: one whole number a day for each. */
export const READING_KINDS = {
  grid_kwh: { en: 'Grid power', hi: 'ग्रिड बिजली', unit: 'units', unitHi: 'यूनिट' },
  dg_hours: { en: 'Generator run time', hi: 'जनरेटर कितना चला', unit: 'hours', unitHi: 'घंटे' },
  diesel_l: { en: 'Diesel used', hi: 'डीज़ल खर्च', unit: 'litres', unitHi: 'लीटर' },
  water_kl: { en: 'Water used', hi: 'पानी खर्च', unit: 'KL', unitHi: 'केएल' },
  tankers: { en: 'Water tankers', hi: 'पानी के टैंकर', unit: 'tankers', unitHi: 'टैंकर' },
  stp_kl: { en: 'Sewage treated', hi: 'सीवेज साफ़ हुआ', unit: 'KL', unitHi: 'केएल' },
  solar_kwh: { en: 'Solar power', hi: 'सोलर बिजली', unit: 'units', unitHi: 'यूनिट' },
} as const
export type ReadingKind = keyof typeof READING_KINDS

interface Answer {
  ok?: boolean
  value?: number
}

export const isAnswered = (item: CheckItem, a: Answer | undefined): boolean => (item.kind === 'number' ? a?.value : a?.ok) !== undefined

/** A tick is what the crew says it is. A number is judged by its range, whatever anyone says. */
export function isFine(item: CheckItem, a: Answer): boolean {
  if (item.kind === 'tick') return a.ok === true
  return a.value !== undefined && a.value >= (item.min ?? -Infinity) && a.value <= (item.max ?? Infinity)
}

/** `2 to 5 bar`, `at least 2 bar`, `at most 5 bar`, or nothing when any number will do. */
export function rangeText({ min, max, unit }: CheckItem, lang: 'en' | 'hi' = 'en'): string {
  const u = unit ? ` ${unit}` : ''
  if (min !== undefined && max !== undefined) return `${min} ${lang === 'hi' ? 'से' : 'to'} ${max}${u}`
  if (min !== undefined) return `${lang === 'hi' ? 'कम से कम' : 'at least'} ${min}${u}`
  if (max !== undefined) return `${lang === 'hi' ? 'ज़्यादा से ज़्यादा' : 'at most'} ${max}${u}`
  return ''
}

/** One failed check in words: `Oil pressure: 1.2 bar, should be 2 to 5 bar`. */
export const problemText = (c: CheckItem & { value?: number | null }): string =>
  c.kind === 'tick' ? `${c.label}: not OK` : `${c.label}: ${c.value}${c.unit ? ` ${c.unit}` : ''}, should be ${rangeText(c)}`
