import { rupeesShort } from '@shared/money'
import { fmtMonth } from '@shared/time'
import type { Out } from '@/lib/api'
import type { Tone } from '@/ui/Lamp'
import type { Lights } from './buildings'

export type Portfolio = Out['org']['portfolio']
export type Society = Portfolio['societies'][number]
type Figures = Pick<Society, 'open' | 'late' | 'onTimePct' | 'firstVisitPct' | 'collectionPct' | 'billedPaise' | 'overduePaise' | 'nps' | 'gateAnsweredPct'>

export type MeasureId = 'complaints' | 'onTime' | 'firstVisit' | 'collected' | 'overdue' | 'score' | 'gate' | 'lived'

export interface Measure {
  id: MeasureId
  /** In the switch and at the head of a column. */
  label: string
  /** Null when there is nothing to measure yet. */
  of: (s: Figures) => number | null
  /** The same figure a month, or a quarter, ago. */
  was: (s: Society | Portfolio['totals']) => number | null
  say: (n: number) => string
  /** The size of a change, without its direction. */
  step: (n: number) => string
  /** True where more is better. */
  up: boolean
  /** The page inside a society that explains the figure. */
  page: string
  /** What to say where there is no figure. */
  none: string
}

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
const pct = (n: number) => `${n}%`
const points = (n: number) => String(Math.abs(n))
const share = { say: pct, step: points, up: true }

export const measures: Record<Exclude<MeasureId, 'lived'>, Measure> = {
  complaints: { id: 'complaints', label: 'Late complaints', of: (s) => s.late, was: (s) => s.before.late, say: String, step: points, up: false, page: 'complaints', none: 'None yet' },
  onTime: { id: 'onTime', label: 'Fixed on time', of: (s) => s.onTimePct, was: (s) => s.before.onTimePct, ...share, page: 'reports', none: 'Nothing fixed yet' },
  firstVisit: { id: 'firstVisit', label: 'Fixed at first visit', of: (s) => s.firstVisitPct, was: (s) => s.before.firstVisitPct, ...share, page: 'reports', none: 'Nothing fixed yet' },
  collected: { id: 'collected', label: 'Collected', of: (s) => s.collectionPct, was: (s) => s.before.collectionPct, ...share, page: 'money', none: 'No bills yet' },
  // A society that has never sent a bill is not the best at collecting them.
  overdue: { id: 'overdue', label: 'Overdue', of: (s) => (s.billedPaise || s.overduePaise ? s.overduePaise : null), was: (s) => s.before.overduePaise, say: (n) => (n ? rupeesShort(n) : '₹0'), step: (n) => rupeesShort(Math.abs(n)), up: false, page: 'dues', none: 'No bills yet' },
  score: { id: 'score', label: 'Resident score', of: (s) => s.nps, was: (s) => s.before.nps, say: signed, step: points, up: true, page: 'pulse', none: 'Not asked yet' },
  gate: { id: 'gate', label: 'Gate answers', of: (s) => s.gateAnsweredPct, was: (s) => s.before.gateAnsweredPct, ...share, page: 'gate-log', none: 'Nobody rung yet' },
}
/** In the order a head office asks about them. */
export const compared: Measure[] = ['complaints', 'onTime', 'firstVisit', 'collected', 'overdue', 'score', 'gate'].map((id) => measures[id as keyof typeof measures])

/** Better, worse or the same as before, whichever way round the measure runs. */
export function change(m: Measure, now: number | null, was: number | null): { by: number; text: string; good: boolean; same: boolean } | null {
  if (now === null || was === null) return null
  const by = now - was
  return { by, text: m.step(by), good: m.up ? by > 0 : by < 0, same: by === 0 }
}

/** The best and the worst of a column. Neither when everyone is level, or there is nobody to compare with. */
export function ends(m: Measure, list: readonly Society[]): { best: string[]; worst: string[] } {
  const known = list.map((s) => ({ id: s.id, n: m.of(s) })).filter((x): x is { id: string; n: number } => x.n !== null)
  const values = known.map((x) => x.n)
  const [lo, hi] = [Math.min(...values), Math.max(...values)]
  if (known.length < 2 || lo === hi) return { best: [], worst: [] }
  const at = (n: number) => {
    const ids = known.filter((x) => x.n === n).map((x) => x.id)
    // Three societies sharing first place is not news.
    return ids.length > 2 ? [] : ids
  }
  return { best: at(m.up ? hi : lo), worst: at(m.up ? lo : hi) }
}

// ── What the windows of the street can show ──────────────────────────
export interface View {
  id: MeasureId
  label: string
  lights: (s: Society) => Lights
  /** The figure under the building. */
  figure: (s: Society) => string
  tone: (s: Society) => Tone | null
  /** All societies together, for the corner of the picture. */
  total: (t: Portfolio['totals']) => { figure: string; words: string }
  /** What a lit window means, in a sentence. */
  key: (p: Portfolio) => string
}

const grade = (n: number | null, good: number, fair: number): Tone => (n === null ? 'off' : n >= good ? 'go' : n >= fair ? 'bay' : 'stop')
const part = (of: number | null, s: Society): Lights => ({ lit: ((of ?? 0) / 100) * s.towers.reduce((n, t) => n + t.floors * t.perFloor, 0) })
const or = (n: number | null, none: string) => (n === null ? none : `${n}%`)

export const views: View[] = [
  {
    id: 'complaints',
    label: 'Complaints',
    lights: (s) => ({ lit: s.open, red: s.late }),
    figure: (s) => (s.late ? `${s.late} of ${s.open} late` : s.open ? `${s.open} open` : 'None open'),
    tone: (s) => (!s.late ? 'go' : s.lateEmergencies || s.late > 5 ? 'stop' : 'bay'),
    total: (t) => ({ figure: `${t.late} late`, words: `of ${t.open} open complaints` }),
    key: () => 'Each lit window is one open complaint. The red ones are late.',
  },
  {
    id: 'onTime',
    label: 'Fixed on time',
    lights: (s) => part(s.onTimePct, s),
    figure: (s) => or(s.onTimePct, 'No fixes yet'),
    tone: (s) => grade(s.onTimePct, 80, 65),
    total: (t) => ({ figure: or(t.onTimePct, '0%'), words: 'of complaints fixed on time' }),
    key: () => 'The lit share is what was fixed before its deadline in the last 30 days.',
  },
  {
    id: 'collected',
    label: 'Collected',
    lights: (s) => part(s.collectionPct, s),
    figure: (s) => or(s.collectionPct, 'No bills yet'),
    tone: (s) => {
      const c = change(measures.collected, s.collectionPct, s.before.collectionPct)
      return s.collectionPct === null ? 'off' : !c || c.by > -4 ? 'go' : c.by > -10 ? 'bay' : 'stop'
    },
    total: (t) => ({ figure: or(t.collectionPct, '0%'), words: "of this month's bills paid" }),
    key: (p) => `The lit share is how much of ${fmtMonth(p.month).split(' ')[0]}'s bills has been paid.`,
  },
  {
    id: 'overdue',
    label: 'Overdue',
    lights: (s) => ({ lit: s.flatsOverdue, red: s.flatsOverdue }),
    figure: (s) => (s.overduePaise ? rupeesShort(s.overduePaise) : s.billedPaise ? 'Nothing' : 'No bills yet'),
    tone: (s) => {
      const c = change(measures.overdue, s.overduePaise, s.before.overduePaise)
      return !s.overduePaise ? (s.billedPaise ? 'go' : 'off') : s.flatsOverdue > s.flats * 0.2 ? 'stop' : c && c.by > 0 ? 'bay' : 'go'
    },
    total: (t) => ({ figure: rupeesShort(t.overduePaise), words: `overdue in ${t.flatsOverdue} flats` }),
    key: () => 'Each red window is a flat with a bill past its due date.',
  },
  {
    id: 'lived',
    label: 'Lived in',
    lights: (s) => ({ lit: s.towers.map((t) => t.occupied) }),
    figure: (s) => `${s.occupied} of ${s.flats}`,
    tone: () => null,
    total: (t) => ({ figure: or(t.occupiedPct, '0%'), words: 'of flats lived in' }),
    key: () => 'Each lit window is a flat that is lived in.',
  },
  {
    id: 'score',
    label: 'Resident score',
    lights: (s) => part(s.nps === null ? null : (s.nps + 100) / 2, s),
    figure: (s) => (s.nps === null ? 'Not asked yet' : signed(s.nps)),
    tone: (s) => grade(s.nps, 30, 0),
    total: (t) => ({ figure: t.nps === null ? 'None' : signed(t.nps), words: 'resident score' }),
    key: () => 'More light, happier residents. The score runs from −100 to +100.',
  },
  {
    id: 'gate',
    label: 'Gate answers',
    lights: (s) => part(s.gateAnsweredPct, s),
    figure: (s) => or(s.gateAnsweredPct, 'No calls yet'),
    tone: (s) => grade(s.gateAnsweredPct, 80, 70),
    total: (t) => ({ figure: or(t.gateAnsweredPct, '0%'), words: 'of gate calls answered' }),
    key: () => 'The lit share is how many calls from the gate the flat itself answered.',
  },
]
