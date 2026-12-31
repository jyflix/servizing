import { createContext, use, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { fmtAgo, fmtDayName, fmtDuration, fmtTime, HOUR, MINUTE } from '@shared/time'
import { now } from './clock'

export type Lang = 'en' | 'hi'

interface Words {
  lang: Lang
  /** Both languages side by side where they are used: `t('Let them in', 'अंदर आने दें')`. */
  t: (en: string, hi: string) => string
  /** For catalogue entries that already carry both. */
  pick: (entry: { en: string; hi: string }) => string
  time: (at: Date | number) => string
  day: (at: Date | number | string) => string
  ago: (at: Date | number, now?: number) => string
  length: (ms: number) => string
}

const DATE_HI: Record<string, string> = {
  Today: 'आज', Yesterday: 'कल', Tomorrow: 'कल',
  Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि',
  Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर',
}
/** Dates are made in English by `shared/time`. This says their days and months in Hindi. For dates alone: it would change names too. */
export const dateHi = (text: string): string => text.replace(/\b(Today|Yesterday|Tomorrow|Sun|Mon|Tue|Wed|Thu|Fri|Sat|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*/g, (_, w: string) => DATE_HI[w]!)
const lengthHi = (ms: number) => fmtDuration(ms).replace(/sec/, 'सेकंड').replace(/min/, 'मिनट').replace(/\b1 h\b/g, '1 घंटा').replace(/\bh\b/g, 'घंटे').replace(/days?/, 'दिन')

const make = (lang: Lang): Words =>
  lang === 'en'
    ? { lang, t: (en) => en, pick: (e) => e.en, time: fmtTime, day: (a) => fmtDayName(a), ago: (a, n) => fmtAgo(a, n), length: fmtDuration }
    : {
        lang,
        t: (_en, hi) => hi,
        pick: (e) => e.hi,
        time: fmtTime,
        day: (a) => dateHi(fmtDayName(a)),
        ago: (a, n = now()) => {
          const ms = n - new Date(a).getTime()
          if (ms < 45_000) return 'अभी'
          if (ms < HOUR) return `${Math.round(ms / MINUTE)} मिनट पहले`
          if (ms < 12 * HOUR) return `${Math.round(ms / HOUR)} घंटे पहले`
          return dateHi(fmtAgo(a, n))
        },
        length: lengthHi,
      }

/**
 * The language of the pages before anybody has signed in: what was tapped there, or what the last person on this device used, or
 * what the device is set to. `tapped` waits until somebody signs in, so that their account can take it over.
 */
const KEY = 'lang'
interface Door {
  lang: Lang
  tapped: boolean
}
const listeners = new Set<() => void>()
let door: Door = (() => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Door | null
    if (kept?.lang === 'en' || kept?.lang === 'hi') return kept
  } catch {
    /* storage is blocked */
  }
  return { lang: /^hi\b/i.test(navigator.language) ? 'hi' : 'en', tapped: false }
})()
function keep(next: Door): void {
  if (next.lang === door.lang && next.tapped === door.tapped) return
  door = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage is blocked */
  }
  listeners.forEach((l) => l())
}
const watch = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useDoorLang = (): Door => useSyncExternalStore(watch, () => door)
export const tapLang = (lang: Lang): void => keep({ lang, tapped: true })
/** The account has taken over what was tapped at the door. */
export const settleLang = (): void => keep({ ...door, tapped: false })

const LangContext = createContext<Words>(make(door.lang))

export function LangProvider({ lang, own, children }: { lang: Lang; /** Somebody's own choice, which this device remembers for its sign-in page. */ own?: boolean; children: ReactNode }) {
  const words = useMemo(() => make(lang), [lang])
  useEffect(() => {
    document.documentElement.lang = lang
    if (own && !door.tapped) keep({ lang, tapped: false })
  }, [lang, own])
  return <LangContext value={words}>{children}</LangContext>
}
export const useWords = (): Words => use(LangContext)
