import { Headset, PaperPlaneRight, Phone } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { flatFinder, flatsNamed } from '@shared/flats'
import { rupees } from '@shared/money'
import { PRIORITIES, type Priority } from '@shared/tickets'
import { forget, useAsLeft } from '@/app/asLeft'
import { useBase } from '@/app/base'
import { useApi } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { PhotoPicker } from '@/ui/Photo'
import { Segmented } from '@/ui/Segmented'
import { Section } from '@/ui/Surface'
import { Chosen, FindCaller, FindProblem, type Caller } from './DeskPickers'
import { DraftSlip } from './DraftSlip'
import { priorityWords } from './face'
import { promiseFor, sayPromise, useRules } from './promise'
import { titleFrom, useMadePage, useRaise, type Problem } from './raise'
import { blankDraft, canPickTime, slotFor, VisitTime, type Draft } from './RaiseDetails'

type Source = 'phone' | 'walkin'
/** A supervisor is shown only the ends of a number. That is for reading: written down here it would be refused. The server knows the whole one. */
const whole = (phone: string | null | undefined): string => (phone && /^[5-9]\d{9}$/.test(phone) ? phone : '')

/**
 * For somebody with a phone at one ear. Everything is on one page and can be typed: the flat or the name, then the problem in the
 * caller's own words. The slip fills in beside it, and says what to tell them before they hang up.
 */
export function DeskRaise() {
  const words = useWords()
  const { t } = words
  const base = useBase()
  const wide = useWide()
  const navigate = useNavigate()
  const now = useNow(60_000)
  const rules = useRules()
  const page = useMadePage()
  const [caller, setCaller] = useState<Caller | null>(null)
  // Whoever looks at one of the flat's other complaints first, and comes back, finds the form as they left it. The flat is in the address.
  const [problem, setProblem] = useAsLeft<Problem | null>('raise problem', null)
  const [source, setSource] = useAsLeft<Source>('raise source', 'phone')
  // From a round or an incident nobody rang and nobody stands at the desk.
  const { key, search } = useLocation()
  const [found] = useAsLeft('raise found', new URLSearchParams(search).has('words'))
  const [worse, setWorse] = useAsLeft<Priority | null>('raise worse', null)
  const [draft, setDraft] = useAsLeft<Draft>('raise draft', blankDraft)
  /** What to look for, where the page already knows something about it. */
  const [near, setNear] = useState('')
  usePreset(setCaller, setDraft, setNear)
  const [, setParams] = useSearchParams()
  const choose = (c: Caller | null, who?: { name: string; phone: string | null }) => {
    setCaller(c)
    setDraft((d) => ({ ...d, name: who?.name ?? '', phone: whole(who?.phone) }))
    setParams(c ? (c.unitId ? { unit: c.unitId } : { place: c.place }) : {}, { replace: true, preventScrollReset: true })
  }
  /** The caller is in a flat, and what they ring about is not: the lift of their tower. The place is still to be chosen. */
  const outside = (p: Problem) => {
    setProblem(p)
    setWorse(null)
    setNear(`Tower ${caller!.unit!.slice(0, caller!.unit!.lastIndexOf('-'))}`)
    choose(null)
  }
  const raise = useRaise((made) => { goto('push'); void navigate(page(made), { replace: true, viewTransition: true }) }, () => forget(key))

  const priority = problem ? (worse && PRIORITIES.indexOf(worse) > PRIORITIES.indexOf(problem.sub.priority) ? worse : problem.sub.priority) : 'normal'
  const picksTime = caller && problem && canPickTime(caller, problem) && priority !== 'emergency' && priority !== 'high'
  const slot = picksTime ? slotFor(draft, now) : null
  const promise = problem ? promiseFor(problem.category.id, priority, new Date(now), rules, slot) : null
  const mustSay = problem?.sub.id === 'other' && draft.words.trim().length < 4
  const ready = caller && problem && !mustSay
  const send = () => {
    if (!caller || !problem || mustSay) return
    void raise.run({
      category: problem.category.id, sub: problem.sub.id, unitId: caller.unitId, place: caller.unitId ? '' : caller.place, photoIds: draft.photos, ...titleFrom(problem.sub, draft.words), priority, source: found ? undefined : source,
      slot: picksTime ? (slotFor(draft, clock()) ?? undefined) : undefined,
      contact: draft.name || draft.phone ? { name: draft.name, phone: draft.phone || undefined } : undefined,
    })
  }
  const latest = useRef(send)
  latest.current = send
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) latest.current()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const urgent = priority === 'emergency'
  const button = <Button size="xl" full tone={urgent ? 'stop' : 'enamel'} icon={PaperPlaneRight} busy={raise.busy} disabled={!ready} onClick={send}>{!caller ? (problem?.category.where === 'common' ? t('Choose the place first', 'पहले जगह चुनें') : t('Choose the flat first', 'पहले फ्लैट चुनें')) : !problem ? t('Choose the problem', 'दिक्कत चुनें') : mustSay ? t('Say what it is', 'बताएं क्या है') : urgent ? t('Send help now', 'अभी मदद भेजें') : t('Send the complaint', 'शिकायत भेजें')}</Button>

  return (
    <Page wide={72} title={t('New complaint', 'नई शिकायत')} back={`${base}/complaints`}>
      <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_17.5rem] items-start gap-6 min-[1180px]:grid-cols-[minmax(0,1fr)_23rem] min-[1180px]:gap-10' : 'space-y-6'}>
        <div className="min-w-0 space-y-7">
          <Section title={!caller && problem?.category.where === 'common' ? t('Where is it?', 'कहां है?') : t('Who is it for?', 'किसके लिए?')} action={!found && <Segmented<Source> className="w-60 max-[420px]:w-[12.5rem] max-[420px]:[&_svg]:hidden" label={t('How it came', 'कैसे आई')} value={source} onChange={setSource} options={[{ value: 'phone', label: <span className="flex items-center gap-1.5"><Phone size={16} weight="bold" aria-hidden />{t('Phone', 'फ़ोन')}</span> }, { value: 'walkin', label: <span className="flex items-center gap-1.5"><Headset size={16} weight="bold" aria-hidden />{t('At the desk', 'डेस्क पर')}</span> }]} />}>
            {caller ? <Chosen caller={caller} draft={draft} onDraft={setDraft} onClear={() => choose(null)} /> : <FindCaller key={near} start={near} onPick={choose} />}
          </Section>
          {caller && <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.base} className="space-y-7">
            <FindProblem home={Boolean(caller.unitId)} value={problem} onPick={(p) => { setProblem(p); setWorse(null) }} onOutside={outside} />
            {problem && (
              <div className="space-y-6">
                <Field label={problem.sub.id === 'other' ? t('What is the problem?', 'क्या दिक्कत है?') : t('What they said', 'उन्होंने क्या बताया')} optional={problem.sub.id !== 'other'} hint={caller.unitId ? undefined : t('A shared area: every resident can read this.', 'साझा जगह की बात है: इसे हर निवासी पढ़ सकता है।')}>
                  <Textarea value={draft.words} onChange={(e) => setDraft((d) => ({ ...d, words: e.target.value }))} maxLength={1000} rows={2} autoFocus={wide || problem.sub.id === 'other'} />
                </Field>
                <Field label={t('How urgent', 'कितना ज़रूरी')} hint={t('You can raise it, not lower it.', 'बढ़ा सकते हैं, घटा नहीं सकते।')}>
                  <Chips<Priority> label={t('How urgent', 'कितना ज़रूरी')} value={priority} onChange={(p) => setWorse(p)} options={PRIORITIES.filter((p) => PRIORITIES.indexOf(p) >= PRIORITIES.indexOf(problem.sub.priority)).map((p) => ({ value: p, label: t(priorityWords[p].en, priorityWords[p].hi) }))} />
                </Field>
                {picksTime && <VisitTime value={draft.visit} onChange={(visit) => setDraft((d) => ({ ...d, visit }))} />}
                <PhotoPicker ids={draft.photos} onChange={(photos) => setDraft((d) => ({ ...d, photos }))} kind="ticket" max={4} prompt={t('Add a photo, if they have one', 'फ़ोटो हो तो जोड़ें')} />
              </div>
            )}
          </motion.div>}
        </div>
        <aside className={cx('space-y-4', wide && 'sticky top-[calc(4.5rem+var(--strip,0px))]')}>
          {wide && <DraftSlip spot={caller} problem={problem} promise={promise} />}
          <AnimatePresence initial={false}>
            {promise && problem && (
              <motion.div key="say" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.base} className={cx('rounded-card p-4', urgent ? 'bg-stop-soft text-stop-text' : 'bg-enamel-soft text-enamel-text')}>
                <p className="t-small">{t('Say this', 'यह कहें')}</p>
                <p className="mt-0.5 font-[640] leading-snug" aria-live="polite">
                  {sayPromise(promise, slot, words)}
                  {caller?.unitId && problem.sub.labourPaise ? ` ${t(`Labour is usually ${rupees(problem.sub.labourPaise)}, plus parts.`, `मज़दूरी आमतौर पर ${rupees(problem.sub.labourPaise)}, पुर्ज़े अलग से।`)}` : ''}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
          {button}
          {wide && <p className="text-center t-small text-ink-3">{t('Ctrl and Enter sends it', 'Ctrl और Enter से भेजें')}</p>}
        </aside>
      </div>
    </Page>
  )
}

/**
 * A flat's own page links here with the flat already chosen, a round or an incident with the place and what was found there. Where that
 * place may be one of several flats, only a person can say which: they are looked up, and none is taken.
 */
function usePreset(setCaller: (c: Caller) => void, setDraft: Dispatch<SetStateAction<Draft>>, setNear: (text: string) => void) {
  const api = useApi()
  const [params] = useSearchParams()
  // Only what the page was opened with. Later on the address follows what is chosen here.
  const [{ unitId, place, words }] = useState({ unitId: params.get('unit') ?? params.get('unitId'), place: params.get('place'), words: params.get('words') })
  // Who reports an incident writes "the place or the flat". What is raised for a flat stays between that family and the staff; what is raised for a place, every resident can read.
  const flats = useQuery(api.gate.flats.queryOptions(undefined, { enabled: !unitId && Boolean(place), staleTime: 5 * 60_000 }))
  const named = !unitId && place && flats.data ? flatsNamed(flats.data.flatMap((tower) => tower.flats))(place) : []
  const home = unitId ?? (named.length === 1 ? named[0]!.id : null)
  const several = named.length > 1
  const flat = useQuery(api.people.flat.queryOptions({ unitId: home ?? '' }, { enabled: Boolean(home) }))
  const [used, setUsed] = useState(false)
  useEffect(() => {
    if (used) return
    /** With a flat chosen, the place as it was written has nowhere else to stand: "B-904 bathroom" says more than the flat. */
    let lost = ''
    if (flat.data) {
      const main = flat.data.people.find((p) => p.primary && p.livesHere) ?? flat.data.people.find((p) => p.livesHere && !p.child)
      const { id, label, homePhone } = flat.data
      setCaller({ unitId: id, unit: label, place: '' })
      setDraft((d) => (d.name || d.phone ? d : { ...d, name: main?.name ?? '', phone: whole(main?.phone ?? homePhone) }))
      if (place && !flatFinder([{ label }])(place).length) lost = place
    } else if (several) {
      setNear(place!)
      lost = place!
    } else if (place && !home && !flats.isPending) setCaller({ place })
    else return
    const said = [lost, words].filter(Boolean).join(': ')
    if (said) setDraft((d) => (d.words ? d : { ...d, words: said.slice(0, 1000) }))
    setUsed(true)
  }, [used, place, words, home, several, flats.isPending, flat.data, setCaller, setDraft, setNear])
}
