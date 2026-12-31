import { CaretRight, CheckCircle, ClockCountdown, Eye, WarningOctagon, type Icon } from '@phosphor-icons/react'
import { memo, useState } from 'react'
import { Link } from 'react-router'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import type { Portfolio } from './measures'

export type Flag = Portfolio['attention'][number]

const levels: Record<Flag['level'], { icon: Icon; ink: string; title: string; said: string }> = {
  urgent: { icon: WarningOctagon, ink: 'text-stop-text', title: 'Today', said: 'Urgent' },
  soon: { icon: ClockCountdown, ink: 'text-bay-text', title: 'This week', said: 'This week' },
  watch: { icon: Eye, ink: 'text-ink-3', title: 'Keep an eye on', said: 'To watch' },
}

/** The server's own sentence, with the society's name made easy to find in it. */
function Say({ flag: f }: { flag: Flag }) {
  const at = f.text.indexOf(f.society)
  if (at < 0) return <>{f.text}</>
  return <>{f.text.slice(0, at)}<b className="font-[720]">{f.society}</b>{f.text.slice(at + f.society.length)}</>
}

/** One thing that is wrong, and the way to the page where it is put right. */
export function FlagLine({ flag: f, plain = true, onOver }: { flag: Flag; plain?: boolean; onOver?: (id: string | null) => void }) {
  const l = levels[f.level]
  return (
    <li>
      <Link
        to={f.link}
        viewTransition
        onClick={() => goto('push')}
        onPointerEnter={() => onOver?.(f.societyId)}
        onPointerLeave={() => onOver?.(null)}
        onFocus={() => onOver?.(f.societyId)}
        onBlur={() => onOver?.(null)}
        className={cx('group flex min-h-12 items-start gap-3 py-3 transition-colors duration-100', plain ? '' : 'px-4 hover:bg-slab/50 active:bg-slab')}
      >
        <l.icon size={21} weight="fill" className={cx('mt-px shrink-0', l.ink)} aria-label={`${l.said}:`} />
        <span className={cx('min-w-0 flex-1 leading-snug', plain && 'underline-offset-4 group-hover:underline group-hover:decoration-slab-2')}>{plain ? f.text : <Say flag={f} />}</span>
        <CaretRight size={16} weight="bold" className="mt-1 shrink-0 text-ink-3" aria-hidden />
      </Link>
    </li>
  )
}


/** What needs somebody at head office, across every society, the most serious first. */
export const Decisions = memo(function Decisions({ portfolio: p, onOver }: { portfolio: Portfolio; onOver: (id: string | null) => void }) {
  const [all, setAll] = useState(false)
  const first = useWide() ? 9 : 6
  const total = p.attention.length + p.attentionMore
  // One line more is shorter than a button that says so.
  const shown = all || p.attention.length <= first + 1 ? p.attention : p.attention.slice(0, first)
  if (!total)
    return (
      <section className="card flex items-center gap-4 p-5">
        <CheckCircle size={38} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
        <div>
          <h2 className="t-heading">Nothing needs a decision</h2>
          <p className="t-label text-ink-2">Late complaints, licences, dues and unanswered calls show here as they come up.</p>
        </div>
      </section>
    )
  return (
    <section aria-label="Needs a decision" className="card overflow-clip">
      <h2 className="px-4 pt-4 t-heading">
        Needs a decision <span className="ml-1 font-[500] text-ink-3 t-num">{total}</span>
      </h2>
      {(['urgent', 'soon', 'watch'] as const).map((level) => {
        const list = shown.filter((f) => f.level === level)
        return (
          list.length > 0 && (
            <div key={level} className="mt-2 border-t border-line pt-2.5 first-of-type:mt-1.5 first-of-type:border-0 first-of-type:pt-0">
              <h3 className="px-4 t-small font-[640] text-ink-2">{levels[level].title}</h3>
              <ul className="ruled">{list.map((f) => <FlagLine key={f.id} flag={f} plain={false} onOver={onOver} />)}</ul>
            </div>
          )
        )
      })}
      {shown.length < p.attention.length ? (
        <button type="button" onClick={() => setAll(true)} className="min-h-12 w-full border-t border-line px-4 text-left font-[640] text-enamel-text hover:bg-slab/50">
          Show all {p.attention.length}
        </button>
      ) : (
        p.attentionMore > 0 && <p className="border-t border-line px-4 py-3 t-small text-ink-2">And {p.attentionMore} smaller ones, listed inside each society.</p>
      )}
    </section>
  )
})
