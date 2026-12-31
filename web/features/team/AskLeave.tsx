import { AirplaneTakeoff, Confetti, HouseLine, NotePencil, Thermometer, Train, type Icon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { plural } from '@shared/money'
import { addDays, addMonths, daysBetween, istDay } from '@shared/time'
import { useDraft } from '@/features/security/draft'
import { useOnce } from '@/features/security/once'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { arrowKeys, tabStop } from '@/lib/keys'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { MonthGrid, MonthNav } from '@/ui/Calendar'
import { Field, Input } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { SheetFoot } from './SheetFoot'
import { first, useBoss, useDays } from './words'

type Leave = Out['team']['myDay']['leaves'][number]

const reasons: { id: string; icon: Icon; en: string; hi: string }[] = [
  { id: 'unwell', icon: Thermometer, en: 'Not well', hi: 'तबीयत ठीक नहीं' },
  { id: 'family', icon: HouseLine, en: 'Work at home', hi: 'घर का काम' },
  { id: 'village', icon: Train, en: 'Going home', hi: 'गांव जाना है' },
  { id: 'function', icon: Confetti, en: 'Family function', hi: 'शादी या त्योहार' },
]

/** A reason picked from the list, in the reader's language. Anything typed stays as it was written. */
export const reasonIn = (text: string, lang: 'en' | 'hi'): string => reasons.find((r) => r.en === text || r.hi === text)?.[lang] ?? text

export const leaveFace = {
  pending: { tone: 'bay', en: 'Waiting', hi: 'जवाब बाकी' },
  approved: { tone: 'go', en: 'Approved', hi: 'मंज़ूर' },
  rejected: { tone: 'stop', en: 'Not approved', hi: 'मंज़ूर नहीं' },
} as const

/** Asking for days off, and the answers. */
export function MyLeave({ leaves }: { leaves: Leave[] }) {
  const { t } = useDays()
  const [ask, setAsk] = useState(false)
  const [all, setAll] = useState(false)
  const shown = all ? leaves : leaves.slice(0, 3)
  return (
    <Section title={t('Leave', 'छुट्टी')} action={leaves.length > 3 ? <Button size="s" tone="ghost" onClick={() => setAll(!all)}>{all ? t('Fewer', 'कम') : t('All', 'सभी')}</Button> : undefined}>
      <div className="card overflow-clip">
        <div className="p-3">
          <Button tone="slab" size="l" full icon={AirplaneTakeoff} onClick={() => setAsk(true)}>{t('Ask for leave', 'छुट्टी मांगें')}</Button>
        </div>
        {leaves.length ? (
          <ul className="ruled border-t border-line">{shown.map((l) => <LeaveLine key={l.id} leave={l} />)}</ul>
        ) : (
          <p className="px-4 pb-4 pt-1 text-center t-label text-ink-2">{t('You have not asked for any leave yet. The answer will show here.', 'आपने अभी छुट्टी नहीं मांगी। जवाब यहां दिखेगा।')}</p>
        )}
      </div>
      <Sheet open={ask} onClose={() => setAsk(false)} title={t('Ask for leave', 'छुट्टी मांगें')}>
        <AskForm leaves={leaves} onDone={() => setAsk(false)} />
      </Sheet>
    </Section>
  )
}

function LeaveLine({ leave: l }: { leave: Leave }) {
  const api = useApi()
  const { t, span, lang } = useDays()
  const [sure, setSure] = useState(false)
  const back = useOnce(api.team.cancelLeave.mutationOptions(), { touch: ['team'], done: t('Taken back', 'वापस ले लिया'), onDone: () => setSure(false) })
  const face = leaveFace[l.status]
  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-[660] leading-snug">{span(l.fromDay, l.toDay)}</p>
          <p className="mt-0.5 t-label text-ink-2 [overflow-wrap:anywhere]">{l.days > 1 && (lang === 'hi' ? `${l.days} दिन, ` : `${plural(l.days, 'day')}. `)}{reasonIn(l.reason, lang)}</p>
        </div>
        <Status tone={face.tone}>{t(face.en, face.hi)}</Status>
      </div>
      {l.decidedBy && (l.decisionNote || l.status === 'rejected') && (
        <p className={cx('mt-2.5 rounded-control px-3.5 py-2.5 t-label', l.status === 'approved' ? 'bg-go-soft text-go-text' : 'bg-slab text-ink-2')}>
          <span className="font-[680] text-ink">{first(l.decidedBy)}:</span> {l.decisionNote || t('Please talk to me about it.', 'इस बारे में मुझसे बात करें।')}
        </p>
      )}
      {l.status === 'pending' && <button type="button" onClick={() => setSure(true)} className="-mb-2.5 min-h-11 t-label font-[660] text-enamel-text">{t('Take it back', 'वापस लें')}</button>}
      <Confirm open={sure} onClose={() => setSure(false)} tone="enamel" title={t('Take this request back?', 'यह अर्ज़ी वापस लें?')} body={span(l.fromDay, l.toDay)} yes={t('Take it back', 'वापस लें')} busy={back.busy} onYes={() => void back.run({ leaveId: l.id })} />
    </li>
  )
}

/** Tomorrow is already picked, so the usual request is: open, tap why, send. */
function AskForm({ leaves, onDone }: { leaves: Leave[]; onDone: () => void }) {
  const api = useApi()
  const boss = useBoss('leave')
  const { t, span, date, lang } = useDays()
  const today = istDay()
  const [from, setFrom] = useState(addDays(today, 1))
  const [to, setTo] = useState(addDays(today, 1))
  /** True after the first tap, while the last day is still to be picked. */
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(from.slice(0, 7))
  const [{ why, text }, setReason, sent] = useDraft('leave', { why: '', text: '' })
  const own = useRef<HTMLDivElement>(null)
  const send = useOnce(api.team.askLeave.mutationOptions(), { touch: ['team'], feel: 'yes', done: t(`Sent. ${boss} will answer here.`, `भेज दिया। ${boss} यहीं जवाब देंगे।`), onDone: () => { sent(); onDone() } })
  const taken = (d: string) => leaves.some((l) => l.status !== 'rejected' && l.fromDay <= d && d <= l.toDay)
  const days = daysBetween(from, to) + 1
  const clash = Array.from({ length: Math.min(days, 90) }, (_, i) => addDays(from, i)).some(taken)
  const other = why === 'other'
  const picked = reasons.find((r) => r.id === why)
  const reason = other ? text.trim() : picked ? picked[lang] : ''

  const tap = (d: string) => {
    haptic('tap')
    if (open && d >= from) {
      setTo(d)
      setOpen(false)
    } else {
      setFrom(d)
      setTo(d)
      setOpen(true)
    }
  }
  const dayCell = (d: string) => {
    const on = from <= d && d <= to
    const gone = d < today
    const has = taken(d)
    return (
      <button type="button" disabled={gone || has} onClick={() => tap(d)} aria-pressed={on} aria-label={has ? t(`${date(d)}, already asked`, `${date(d)}, पहले से मांगी है`) : date(d)} className={cx('grid h-11 w-full place-items-center font-[600] t-num', on ? 'bg-enamel text-white' : has ? 'rounded-xl bg-slab text-ink-3 line-through' : gone ? 'text-ink-3 opacity-45' : 'rounded-xl active:bg-slab', on && d === from && 'rounded-l-xl', on && d === to && 'rounded-r-xl', d === today && !on && 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
        {Number(d.slice(8))}
      </button>
    )
  }
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (reason && !clash) void send.run({ fromDay: from, toDay: to, reason }) }}>
      <section aria-label={t('Which days', 'कौन से दिन')}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="t-heading">{span(from, to)}</p>
          <p className="shrink-0 t-label text-ink-2" aria-live="polite">{open ? t('Tap the last day', 'आखिरी दिन चुनें') : lang === 'hi' ? `${days} दिन` : plural(days, 'day')}</p>
        </div>
        <div className="card mt-2.5 p-3">
          <MonthNav month={month} onChange={setMonth} min={today.slice(0, 7)} max={addMonths(today.slice(0, 7), 11)} />
          <MonthGrid
            month={month}
            className="mt-1 gap-y-1 [column-gap:0]"
            cell={dayCell}
          />
        </div>
      </section>
      <section>
        <p className="mb-2 t-label">{t('Why', 'क्यों')}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Why', 'क्यों')} onKeyDown={arrowKeys}>
          {[...reasons, { id: 'other', icon: NotePencil, en: 'Something else', hi: 'कुछ और' }].map((r, i) => {
            const on = why === r.id
            return (
              <button key={r.id} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, why !== '')} onClick={() => { haptic('tap'); setReason({ why: r.id, text }) }} className={cx('flex min-h-14 items-center gap-2.5 rounded-control px-3.5 py-2 text-left font-[620] leading-tight transition-[transform,background-color] duration-100 last:col-span-2 active:scale-[0.98]', on ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
                <r.icon size={22} weight={on ? 'fill' : 'duotone'} className="shrink-0" aria-hidden />{t(r.en, r.hi)}
              </button>
            )
          })}
        </div>
        <AnimatePresence initial={false}>
          {other && (
            // It opens under the button at the foot, so it is brought up to where it can be seen.
            <motion.div ref={own} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.quick} onAnimationComplete={(to) => (to as { height?: unknown }).height === 'auto' && own.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })} className="overflow-hidden">
              <Field label={t('Write it in a few words', 'कुछ शब्दों में लिखें')} className="px-0.5 pb-0.5 pt-3"><Input value={text} onChange={(e) => setReason({ why, text: e.target.value })} maxLength={200} autoFocus /></Field>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
      <SheetFoot>
        <Button type="submit" size="xl" full busy={send.busy} disabled={!reason || clash}>
          {clash ? t('One of these days is already asked for', 'इनमें से एक दिन पहले से मांगा है') : reason ? t(`Ask for ${plural(days, 'day')} off`, `${days} दिन की छुट्टी मांगें`) : other ? t('Write why first', 'पहले कारण लिखें') : t('Choose why', 'कारण चुनें')}
        </Button>
      </SheetFoot>
    </form>
  )
}

