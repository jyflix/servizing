import { CaretDown, CaretRight, Check, Prohibit, Warning, X } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { statusWords } from '@/features/tickets/face'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Lamp } from '@/ui/Lamp'
import { faultOf, storyOf, type Happening } from './history'
import { first, useUpkeepWords, type Detail, type Work } from './words'

const FIRST = 8

/** Everything that was done to it and everything that broke, on one line of time. Clean checks fold together, so trouble stands out. */
export function Story({ work, faults, about, more }: { work: Work[]; faults: Detail['tickets']['items']; about: string; /** There is more than the server sent. */ more?: ReactNode }) {
  const { t } = useUpkeepWords()
  const story = useMemo(() => storyOf(work, faults), [work, faults])
  const [shown, setShown] = useState(FIRST)
  if (!story.length) return <p className="card px-4 py-6 text-center text-ink-2">{t('Nothing has been done or reported yet.', 'अभी तक कुछ दर्ज नहीं हुआ।')}</p>
  return (
    <div className="card overflow-clip py-2">
      <ol>
        {story.slice(0, shown).map((h, i, list) => <Entry key={h.id} h={h} about={about} last={i === list.length - 1 && shown >= story.length} />)}
      </ol>
      {story.length > shown && <Button tone="ghost" full onClick={() => setShown(shown + 20)}>{t('Earlier', 'इससे पहले')}</Button>}
      {story.length <= shown && more}
    </div>
  )
}

function Entry({ h, about, last }: { h: Happening; about: string; last: boolean }) {
  const words = useUpkeepWords()
  const { t, say, date } = words
  const base = useBase()
  const [open, setOpen] = useState(false)
  if (h.kind === 'fine') {
    const [to, from] = [h.list[0]!, h.list.at(-1)!]
    const people = [...new Set(h.list.map((w) => w.assignee).filter((x): x is string => Boolean(x)))].map(first)
    return (
      <Line last={last} mark={<Dot tone="go"><Check size={13} weight="bold" /></Dot>}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 rounded-xl px-2 py-1 text-left hover:bg-slab/50">
          <span className="min-w-0 flex-1">
            <span className="block font-[640] leading-snug">{t(`${h.list.length} checks, all well`, `${h.list.length} जांच, सब ठीक`)}</span>
            <span className="block text-ink-2 t-label">{t(`${date(istDay(from.doneAt!))} to ${date(istDay(to.doneAt!))}`, `${date(istDay(from.doneAt!))} से ${date(istDay(to.doneAt!))}`)}{people.length > 0 && `, ${people.length > 3 ? t(`${people.length} people`, `${people.length} लोग`) : people.join(', ')}`}</span>
            <span className="mt-1.5 flex flex-wrap gap-1" aria-hidden>{h.list.slice(0, 40).map((w) => <span key={w.id} className="size-1.5 rounded-full bg-go/70" />)}</span>
          </span>
          <CaretDown size={16} weight="bold" className={cx('mt-1 shrink-0 text-ink-3 transition-transform duration-150', open && 'rotate-180')} aria-hidden />
        </button>
        {open && (
          <ul className="mb-1 mt-1">
            {h.list.map((w) => (
              <li key={w.id}>
                <Link to={`${base}/upkeep/${w.id}`} viewTransition onClick={() => goto('push')} className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 t-label hover:bg-slab/50">
                  <span className="min-w-0 truncate">{date(istDay(w.doneAt!))}</span>
                  <span className="shrink-0 text-ink-2">{w.assignee && first(w.assignee)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Line>
    )
  }
  if (h.kind === 'fault') {
    const s = statusWords[h.fault.status]
    return (
      <Line last={last} mark={<Dot tone={h.fault.open ? 'stop' : 'bay'}><Warning size={13} weight="fill" /></Dot>} at={date(istDay(h.at))}>
        <Link to={`${base}/complaints/${h.fault.id}`} viewTransition onClick={() => goto('push')} className="-mx-2 flex min-h-11 items-start gap-2 rounded-xl px-2 py-1 hover:bg-slab/50">
          <span className="min-w-0 flex-1">
            <span className="block font-[680] leading-snug [overflow-wrap:anywhere]">{words.problem(faultOf(h.fault.title, about))}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-ink-2 t-label"><Lamp tone={s.tone} live={s.live} />{t(s.en, s.hi)}<span className="text-ink-3 t-num">#{h.fault.number}</span></span>
          </span>
          <CaretRight size={16} weight="bold" className="mt-1 shrink-0 text-ink-3" aria-hidden />
        </Link>
      </Line>
    )
  }
  const { work: w, raised } = h
  const skipped = w.status === 'skipped'
  const wrong = w.problems.length > 0
  return (
    <Line last={last} mark={<Dot tone={skipped ? 'off' : wrong ? 'stop' : 'go'}>{skipped ? <Prohibit size={13} weight="bold" /> : wrong ? <X size={13} weight="bold" /> : <Check size={13} weight="bold" />}</Dot>} at={date(istDay(h.at))}>
      <Link to={`${base}/upkeep/${w.id}`} viewTransition onClick={() => goto('push')} className="-mx-2 flex min-h-11 items-start gap-2 rounded-xl px-2 py-1 hover:bg-slab/50">
        <span className="min-w-0 flex-1">
          <span className="block font-[640] leading-snug">{say(w.title)}{skipped && `, ${t('left out', 'छोड़ी गई')}`}</span>
          {wrong && w.problems.map((p) => <span key={p} className="block font-[600] text-stop-text t-label">{words.problem(p)}</span>)}
          {w.note && <span className="block text-ink-2 t-label [overflow-wrap:anywhere]">{say(w.note)}</span>}
          {w.assignee && !skipped && <span className="block text-ink-3 t-small">{first(w.assignee)}{!wrong && !w.note && `, ${t('all was well', 'सब ठीक')}`}</span>}
        </span>
        <CaretRight size={16} weight="bold" className="mt-1 shrink-0 text-ink-3" aria-hidden />
      </Link>
      {raised && (
        <Link to={`${base}/complaints/${raised.id}`} viewTransition onClick={() => goto('push')} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-enamel-text t-label hover:bg-slab/50">
          <Lamp tone={statusWords[raised.status].tone} live={statusWords[raised.status].live} />
          {t(`Complaint #${raised.number}, ${statusWords[raised.status].en.toLowerCase()}`, `शिकायत #${raised.number}, ${statusWords[raised.status].hi}`)}
        </Link>
      )}
    </Line>
  )
}

const tones = { go: 'bg-go', stop: 'bg-stop', bay: 'bg-bay !text-bay-ink', off: 'bg-ink-3' }
const Dot = ({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) => <span className={cx('grid size-6 place-items-center rounded-full text-white ring-4 ring-card', tones[tone])} aria-hidden>{children}</span>

function Line({ mark, at, last, children }: { mark: ReactNode; at?: string; last: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3.5 px-4 py-2">
      {!last && <span className="absolute bottom-0 left-[1.6875rem] top-6 w-[2.5px] bg-slab-2" aria-hidden />}
      <span className="relative mt-1 shrink-0">{mark}</span>
      <div className="min-w-0 flex-1">
        {at && <p className="px-0 text-ink-3 t-small">{at}</p>}
        {children}
      </div>
    </li>
  )
}
