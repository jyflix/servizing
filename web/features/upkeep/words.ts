import { Barricade, Drop, Elevator, Engine, Fan, FireExtinguisher, Gauge, GearSix, Lightning, Recycle, SecurityCamera, SolarPanel, SwimmingPool, Waves, type Icon } from '@phosphor-icons/react'
import { SKILLS, type Skill } from '@shared/catalog'
import { placeHi } from '@shared/placeWords'
import type { CheckItem } from '@shared/settings'
import { itemHi, unitHi } from '@shared/storeWords'
import { fmtDate, fmtMonth, istDay } from '@shared/time'
import { ASSET_KINDS, rangeText, type AssetKind } from '@shared/upkeep'
import { nameHi, phraseHi, problemHi, raisedHi } from '@shared/upkeepWords'
import type { Out } from '@/lib/api'
import { dateHi, useWords } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'

export type Machine = Out['assets']['list']['items'][number]
export type Detail = Out['assets']['get']
export type Work = Out['assets']['work']['items'][number]
export type Order = Out['assets']['workOrder']
export type Outcome = Out['assets']['finishWork']
export type Plan = Out['assets']['plans']['items'][number]
export type Vendor = Out['assets']['vendors']['items'][number]
export type Licence = Out['assets']['licences']['items'][number]
export type Reading = Out['assets']['readings']['kinds'][number]
export type State = Machine['status']
export type Say = (en: string, hi: string) => string

export const STATES: readonly State[] = ['running', 'attention', 'down']
export const stateFace: Record<State, { tone: Tone; en: string; hi: string }> = {
  running: { tone: 'go', en: 'Running', hi: 'चल रही है' },
  attention: { tone: 'bay', en: 'Needs attention', hi: 'ध्यान देना है' },
  down: { tone: 'stop', en: 'Not working', hi: 'बंद है' },
}

/** Before a check the lamp is dark, unless somebody has already said that the machine is in trouble. */
export const lampOf = (state: State | null | undefined): Tone => (state && state !== 'running' ? stateFace[state].tone : 'off')

export const kindIcon: Record<AssetKind, Icon> = {
  lift: Elevator, dg: Engine, pump: Drop, stp: Recycle, wtp: Waves, transformer: Lightning, panel: Gauge, fire: FireExtinguisher, pool: SwimmingPool, cctv: SecurityCamera, gate: Barricade, solar: SolarPanel, hvac: Fan, other: GearSix,
}
export const KINDS = Object.keys(ASSET_KINDS) as AssetKind[]
export const SKILL_LIST = Object.keys(SKILLS) as Skill[]

/** How often, in the words people use for it. Anything in between is counted in days. */
export const RHYTHMS: readonly { days: number; en: string; hi: string }[] = [
  { days: 1, en: 'Every day', hi: 'रोज़' },
  { days: 2, en: 'Every other day', hi: 'एक दिन छोड़कर' },
  { days: 7, en: 'Every week', hi: 'हर हफ़्ते' },
  { days: 14, en: 'Every 2 weeks', hi: 'हर 2 हफ़्ते' },
  { days: 30, en: 'Every month', hi: 'हर महीने' },
  { days: 90, en: 'Every 3 months', hi: 'हर 3 महीने' },
  { days: 180, en: 'Every 6 months', hi: 'हर 6 महीने' },
  { days: 365, en: 'Every year', hi: 'हर साल' },
]
export const often = (days: number, t: Say): string => {
  const r = RHYTHMS.find((x) => x.days === days)
  return r ? t(r.en, r.hi) : t(`Every ${days} days`, `हर ${days} दिन`)
}

/** Whether a check is still asked of the person who is looking: no colleague who is here has it, and nobody has said that it cannot be done. */
export const isAsked = (x: Pick<Work, 'mine' | 'assigneeId' | 'away' | 'back'>): boolean => !x.back && (x.mine || !x.assigneeId || x.away)

/** `Ramesh Kumar` to `Ramesh`, and `Md. Imran Khan` to `Md. Imran`. */
export const first = (name: string): string => /^((md|mohd|dr|smt|shri|mr|mrs|ms)\.?\s+)?\S+/i.exec(name)?.[0] ?? name

/** Everything about machines and checks in the reader's language, on top of the usual words. */
export function useUpkeepWords() {
  const words = useWords()
  const { t, lang, day } = words
  const hi = lang === 'hi'
  const inWords = (made: string) => (hi ? dateHi(made) : made)
  return {
    ...words,
    hi,
    /** The name of a machine, the text of a check, a place, and a problem as the server words it. */
    name: (s: string) => (hi ? nameHi(s) : s),
    say: (s: string) => (hi ? phraseHi(s) : s),
    place: (s: string) => (hi ? placeHi(s) : s),
    problem: (s: string) => (hi ? problemHi(s) : s),
    /** The title of a complaint, which may have come out of a check. */
    raised: (s: string) => (hi ? raisedHi(s) : s),
    /** What is on a shelf, and how it is counted. */
    item: (s: string) => (hi ? itemHi(s) : s),
    counted: (unit: string) => (hi ? unitHi(unit) : unit),
    kind: (k: AssetKind) => ASSET_KINDS[k][lang],
    skill: (s: string) => SKILLS[(s in SKILLS ? s : 'multi_skill') as Skill][lang],
    range: (c: CheckItem) => rangeText(c, lang),
    /** `Sat, 7 Jan`, with the year when it is another one. Never "Tomorrow". */
    date: (d: string) => inWords(fmtDate(d, { weekday: true })),
    /** `7 Jan 2027`: for papers and contracts, where the year is half of it. */
    dated: (d: string, year = true) => inWords(fmtDate(d, { year })),
    /** `Jan`, of a day or a month. In Hindi months are not cut short, so they need twice the room. */
    month: (d: string) => inWords(fmtMonth(d.slice(0, 7), false).slice(0, 3)),
    /** `today`, `tomorrow`, `in 6 days`, `2 days late`. */
    due: (daysLeft: number) =>
      daysLeft < 0 ? t(`${-daysLeft} ${daysLeft === -1 ? 'day' : 'days'} late`, `${-daysLeft} दिन की देरी`) : daysLeft === 0 ? t('today', 'आज') : daysLeft === 1 ? t('tomorrow', 'कल') : t(`in ${daysLeft} days`, `${daysLeft} दिन में`),
    /** Whose day it was: `today`, `yesterday`, or the date. */
    on: (at: Date | string) => {
      const d = typeof at === 'string' ? at : istDay(at)
      const s = day(d)
      return hi ? s : s.replace(/^(Today|Yesterday|Tomorrow)$/, (w) => w.toLowerCase())
    },
  }
}
export type UpkeepWords = ReturnType<typeof useUpkeepWords>

/** Something the server sent as text: a value with its unit. */
export const withUnit = (value: number, unit?: string): string => `${value}${unit ? (unit === '%' ? '%' : ` ${unit}`) : ''}`

/** `Pump room`, or for a round without a machine, where it leads. */
export const whereOf = (w: { place: string | null }, words: Pick<UpkeepWords, 'place' | 't'>): string => (w.place ? words.place(w.place) : words.t('Around the society', 'पूरी सोसाइटी में'))

/** What a check is called: the machine first, because that is what people look for. */
export const nameOf = (w: { asset: string | null; title: string }, words: Pick<UpkeepWords, 'name' | 'say'>): string => (w.asset ? words.name(w.asset) : words.say(w.title))
