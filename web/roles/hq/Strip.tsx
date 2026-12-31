import { motion } from 'motion/react'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { change, type Measure, type Society } from './measures'

const rankOf = (m: Measure, s: Society, all: readonly Society[]) => {
  const n = m.of(s)
  if (n === null) return null
  const known = all.map((x) => m.of(x)).filter((x): x is number => x !== null)
  return { place: 1 + known.filter((x) => (m.up ? x > n : x < n)).length, of: known.length }
}
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/**
 * One measure as a line with everybody on it: small dots for the other societies, the big one for this, and a ring where it stood
 * a month ago. Better is always to the right, whichever way the numbers run.
 */
export function Strip({ measure: m, society: s, all, on, onPick }: { measure: Measure; society: Society; all: readonly Society[]; on: boolean; onPick?: () => void }) {
  const n = m.of(s)
  const was = m.was(s)
  const known = all.map((x) => ({ id: x.id, n: m.of(x) })).filter((x): x is { id: string; n: number } => x.n !== null)
  const range = [...known.map((x) => x.n), ...(n !== null && was !== null ? [was] : [])]
  const [lo, hi] = [Math.min(...range), Math.max(...range)]
  const at = (v: number) => 3 + 94 * (hi === lo ? 0.5 : m.up ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo))
  const c = change(m, n, was)
  const rank = rankOf(m, s, all)
  const words = n === null ? m.none : `${m.say(n)}${rank && rank.of > 1 ? `, ${ordinal(rank.place)} of ${rank.of}` : ''}${c && !c.same ? `, ${c.good ? 'better' : 'worse'} than the ${m.say(was!)} before` : ''}`
  const inner = (
    <>
      <span className="col-start-1 row-start-1 truncate text-left t-label text-ink-2">{m.label}</span>
      <span aria-hidden className="relative col-span-3 row-start-2 h-5 overflow-clip sm:col-span-1 sm:col-start-2 sm:row-start-1">
        <span className="absolute inset-x-0 top-1/2 h-px bg-slab-2" />
        {known.filter((x) => x.id !== s.id).map((x) => <span key={x.id} className="absolute top-1/2 -ml-[3.5px] -mt-[3.5px] size-[7px] rounded-full bg-ink-3/45" style={{ left: `${at(x.n)}%` }} />)}
        {n !== null && was !== null && was !== n && (
          <>
            <span className={cx('absolute top-1/2 -mt-px h-0.5 origin-left', c?.good ? 'bg-go' : 'bg-stop')} style={{ left: `${Math.min(at(n), at(was))}%`, width: `${Math.abs(at(n) - at(was))}%` }} />
            <span className="absolute top-1/2 -ml-1 -mt-1 size-2 rounded-full bg-card shadow-[inset_0_0_0_1.5px_var(--ink-2)]" style={{ left: `${at(was)}%` }} />
          </>
        )}
        {n !== null && (
          // Slides to its new place when another society steps forward, so the eye can follow it.
          <motion.span className="absolute inset-x-0 top-1/2" initial={false} animate={{ x: `${at(n)}%` }} transition={spring.calm}>
            <span className="absolute left-0 top-0 -ml-[6.5px] -mt-[6.5px] size-[13px] rounded-full bg-ink shadow-[0_0_0_2px_var(--card)]" />
          </motion.span>
        )}
      </span>
      <span className={cx('col-start-2 row-start-1 text-right t-num sm:col-start-3', n === null ? 'whitespace-nowrap t-small text-ink-3' : 'font-[720]')}>{n === null ? m.none : m.say(n)}</span>
      <span className="col-start-3 row-start-1 text-right t-small text-ink-2 t-num sm:col-start-4">
        {c && (c.same ? 'same' : <><span className={cx('mr-1 text-[0.625rem]', c.good ? 'text-go-text' : 'text-stop-text')}>{c.by > 0 ? '▲' : '▼'}</span>{c.text}</>)}
      </span>
    </>
  )
  const base = 'grid grid-cols-[minmax(0,1fr)_auto_3.75rem] items-center gap-x-3 rounded-lg py-1.5 sm:grid-cols-[8.5rem_minmax(0,1fr)_3.5rem_3.75rem] sm:min-h-[2.125rem] sm:py-0'
  return (
    <li>
      {onPick ? (
        <button type="button" aria-pressed={on} aria-label={`${m.label}: ${words}. Show it on the street`} title="Show it on the street" onClick={onPick} className={cx(base, '-mx-2 w-[calc(100%+1rem)] px-2 transition-colors duration-100 hover:bg-slab/60', on && 'bg-slab/70')}>
          {inner}
        </button>
      ) : (
        <p className={cx(base, 'w-full')}>
          <span className="sr-only">{m.label}: {words}</span>
          <span aria-hidden className="contents">{inner}</span>
        </p>
      )}
    </li>
  )
}
