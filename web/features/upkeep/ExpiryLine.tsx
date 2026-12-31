import { motion } from 'motion/react'
import { addDays, addMonths, daysBetween } from '@shared/time'
import { spring } from '@/motion/tokens'
import { useUpkeepWords, type Licence } from './words'

export interface Scale {
  from: string
  days: number
}
/** From a little before today, or the oldest one that is over, to a little after the last one shown. More than a year is off the end. */
function scaleOf(list: Pick<Licence, 'daysLeft'>[], today: string): Scale {
  const back = Math.min(-24, Math.max(-150, Math.min(0, ...list.map((l) => l.daysLeft)) - 14))
  const ahead = Math.min(420, Math.max(120, ...list.map((l) => l.daysLeft + 24)))
  return { from: addDays(today, back), days: ahead - back }
}
export const ink: Record<Licence['state'], string> = { expired: 'var(--stop)', soon: 'var(--bay)', ok: 'var(--go)' }

const Y = 40
/**
 * The line every licence runs towards. Left of today is over, the amber stretch is the next sixty days, and each paper below is tied
 * to its own day by a thread, so the shortest thread to the red is the one to renew.
 */
export function ExpiryLine({ list, today, width, slots, height, todayWord }: { list: Licence[]; today: string; width: number; /** Where the papers hang, or none to show only the pins. */ slots: number[] | null; height: number; todayWord: string }) {
  const { month, hi } = useUpkeepWords()
  const s = scaleOf(list, today)
  const inset = 14
  const x = (days: number) => inset + (Math.min(s.days, Math.max(0, days + daysBetween(s.from, today))) / s.days) * (width - inset * 2)
  const months: { at: number; name: string }[] = []
  for (let m = addMonths(s.from.slice(0, 7), 1); daysBetween(s.from, `${m}-01`) < s.days; m = addMonths(m, 1)) months.push({ at: x(daysBetween(today, `${m}-01`)), name: month(m) })
  const now = x(0)
  // On a phone a year of names does not fit side by side, and in Hindi they are longer.
  const every = Math.max(1, Math.ceil((hi ? 56 : 40) / ((width - inset * 2) / (s.days / 30.4))))
  return (
    <svg width={width} height={height} className="block" aria-hidden>
      <rect x={inset} width={Math.max(0, now - inset)} y={Y - 5} height={10} rx={5} fill="var(--stop)" opacity={0.75} />
      <rect x={now} width={Math.max(0, x(60) - now)} y={Y - 5} height={10} fill="var(--bay)" />
      <rect x={x(60)} width={Math.max(0, width - inset - x(60))} y={Y - 5} height={10} rx={5} fill="var(--slab-2)" />
      {months.map((m, i) => (
        <g key={m.at}>
          <path d={`M${m.at} ${Y - 11}v-5`} stroke="var(--ink-3)" strokeWidth={1.5} />
          {i % every === 0 && Math.abs(m.at - now) > 38 && m.at < width - 26 && <text x={m.at} y={Y - 21} textAnchor="middle" className="fill-ink-2 text-[0.8125rem]">{m.name}</text>}
        </g>
      ))}
      <path d={`M${now} ${Y - 17}V${Y + 11}`} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
      <text x={Math.max(20, now)} y={Y - 22} textAnchor="middle" className="fill-ink text-[0.875rem] font-[740]">{todayWord}</text>
      {list.map((l, i) => {
        const at = x(l.daysLeft)
        const to = slots?.[i]
        return (
          <g key={l.id}>
            {to !== undefined && <motion.path initial={false} animate={{ d: `M${at} ${Y}C${at} ${Y + (height - Y) * 0.62} ${to} ${Y + (height - Y) * 0.34} ${to} ${height}` }} transition={spring.calm} fill="none" stroke={ink[l.state]} strokeWidth={2.5} />}
            <motion.circle initial={false} animate={{ cx: at }} transition={spring.calm} cy={Y} r={8} fill={ink[l.state]} stroke="var(--card)" strokeWidth={3} />
          </g>
        )
      })}
    </svg>
  )
}
