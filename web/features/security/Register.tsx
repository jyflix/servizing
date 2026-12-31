import { CalendarBlank, Check, NotePencil, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { fmtDate, istDay } from '@shared/time'
import { LOG_KINDS, type LogKind } from '@shared/security'
import { useSociety } from '@/app/me'
import { placeHi } from '@/features/gate/placeWords'
import { useApi, useApiClient, usePages } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button, IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Chips } from '@/ui/Form'
import { Section } from '@/ui/Surface'
import { useOnce } from './once'
import { dated, first, logFace, logKinds, logLine, type LogEntry } from './words'

/** Where the red line of the register runs: hours to its left, words to its right. */
export const MARGIN = '5.25rem'
export const PAPER = `linear-gradient(90deg, transparent calc(${MARGIN} - 1px), color-mix(in srgb, var(--stop) 45%, transparent) calc(${MARGIN} - 1px) ${MARGIN}, transparent ${MARGIN} calc(${MARGIN} + 3px), color-mix(in srgb, var(--stop) 45%, transparent) calc(${MARGIN} + 3px) calc(${MARGIN} + 4px), transparent calc(${MARGIN} + 4px))`

type Pick = LogKind | 'all'

/** The register itself: a page for every day, newest first, with the hour in the margin and whoever wrote it in blue. */
export function Register() {
  const client = useApiClient()
  const { t, pick, day } = useWords()
  const [kind, setKind] = useState<Pick>('all')
  const [on, setOn] = useState<string | null>(null)
  const input = { ...(kind === 'all' ? {} : { kind }), ...(on ? { day: on } : {}) }
  const { query, items, more, loadMore, loadingMore } = usePages('security', 'log', input, (before) => client.security.log.query({ ...input, before }), (e) => e.createdAt)
  const days = [...new Set(items.map((e) => istDay(e.createdAt)))]
  return (
    <Section title={t('What has been written', 'अब तक क्या लिखा गया')} action={<DayButton value={on} onChange={setOn} />}>
      <Chips scroll className="mb-4" label={t('Show', 'दिखाएं')} value={kind} onChange={setKind} options={[{ value: 'all' as Pick, label: t('Everything', 'सब') }, ...logKinds.map((k) => ({ value: k as Pick, label: pick(LOG_KINDS[k]) }))]} />
      <Await
        query={query}
        skeleton={<Skeleton className="h-80 rounded-card" />}
        isEmpty={() => !items.length}
        empty={
          <div className="card">
            <Empty icon={NotePencil} title={on ? t('Nothing was written that day', 'उस दिन कुछ नहीं लिखा गया') : kind === 'all' ? t('The register is empty', 'रजिस्टर खाली है') : t('Nothing of this kind yet', 'इस तरह का कुछ नहीं')}>
              {on ? t('Choose another day.', 'कोई और दिन चुनें।') : t('What you write with the buttons above is kept here, day by day.', 'ऊपर के बटन से जो लिखेंगे, वह यहां दिन के हिसाब से रहेगा।')}
            </Empty>
          </div>
        }
      >
        {() => (
          <div className="space-y-5">
            {days.map((d) => (
              <section key={d} className="[content-visibility:auto] [contain-intrinsic-size:auto_30rem]">
                <h3 className="mb-2 flex items-baseline gap-2 px-1 text-lg font-[720]">
                  {day(d)}
                  <span className="t-label text-ink-3">{dated(fmtDate(d), t)}</span>
                </h3>
                <ol className="card ruled overflow-hidden" style={{ backgroundImage: PAPER }}>
                  <AnimatePresence initial={false}>
                    {items.filter((e) => istDay(e.createdAt) === d).map((e) => <Line key={e.id} entry={e} />)}
                  </AnimatePresence>
                </ol>
              </section>
            ))}
            {more && (
              <Button tone="slab" full busy={loadingMore} onClick={loadMore}>
                {t('Show older', 'और पुराने')}
              </Button>
            )}
          </div>
        )}
      </Await>
    </Section>
  )
}

function Line({ entry: e }: { entry: LogEntry }) {
  const api = useApi()
  const { t, day, time } = useWords()
  const sign = useOnce(api.security.ackHandover.mutationOptions(), { touch: ['security'], feel: 'yes', done: t('Signed', 'साइन हो गया') })
  const { gates } = useSociety()
  const Icon = logFace[e.kind]
  const { text, more } = logLine(e, t)
  return (
    <motion.li initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="grid py-3" style={{ gridTemplateColumns: `${MARGIN} minmax(0,1fr)` }}>
      <time dateTime={e.createdAt.toISOString()} className="pl-4 pt-0.5 t-label font-[640] text-ink-2 t-num">{time(e.createdAt)}</time>
      <div className="flex min-w-0 gap-2.5 pl-4 pr-4">
        <Icon size={20} weight="duotone" className="mt-0.5 shrink-0 text-ink-3" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-line font-[580] leading-snug [overflow-wrap:anywhere]">{text}</p>
          {more.map((m) => <p key={m} className="mt-0.5 t-label text-ink-2 [overflow-wrap:anywhere]">{m}</p>)}
          {e.kind === 'handover' && (
            <p className={`mt-1 flex items-center gap-1.5 t-label ${e.ackBy ? 'text-go-text' : 'text-bay-text'}`}>
              {e.ackBy && e.ackAt ? <><Check size={15} weight="bold" aria-hidden />{t(`Read by ${e.ackBy}, ${day(e.ackAt) === day(e.createdAt) ? '' : `${day(e.ackAt)}, `}${time(e.ackAt)}`, `${e.ackBy} ने पढ़ा, ${time(e.ackAt)}`)}</> : t('Nobody has read this yet', 'अभी किसी ने नहीं पढ़ा')}
            </p>
          )}
          {e.canAck && <Button size="s" tone="slab" className="my-2" busy={sign.busy} onClick={() => void sign.run({ entryId: e.id })}>{t('I have read it. Sign', 'पढ़ लिया। साइन करें')}</Button>}
          <p className="mt-1 t-small font-[600] text-enamel-text">{first(e.by)}{e.post !== gates[0] && <span className="ml-1.5 font-[500] text-ink-3">{t(e.post, placeHi(e.post))}</span>}</p>
        </div>
      </div>
    </motion.li>
  )
}

/** Opens the register at another day, with the phone's own calendar. */
function DayButton({ value, onChange }: { value: string | null; onChange: (day: string | null) => void }) {
  const { t, day } = useWords()
  const input = useRef<HTMLInputElement>(null)
  if (value)
    return (
      <button type="button" onClick={() => onChange(null)} className="flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-paper t-label">
        {day(value)}
        <X size={15} weight="bold" aria-label={t('Show every day', 'सभी दिन दिखाएं')} />
      </button>
    )
  return (
    <span className="relative">
      <IconButton icon={CalendarBlank} label={t('Open another day', 'कोई और दिन देखें')} tone="slab" onClick={() => input.current?.showPicker?.()} />
      <input ref={input} type="date" tabIndex={-1} aria-hidden max={istDay()} onChange={(e) => e.target.value && onChange(e.target.value)} className="pointer-events-none absolute inset-0 opacity-0" />
    </span>
  )
}
