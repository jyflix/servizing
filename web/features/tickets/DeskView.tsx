import { ArrowCounterClockwise, CheckCircle, Hourglass, Pause, Phone, Play, Trash, UserSwitch, WarningDiamond } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { categoryOf } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { roleInfo, type Role } from '@shared/roles'
import { isOpen } from '@shared/tickets'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { rise, spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Switch } from '@/ui/Form'
import { Section } from '@/ui/Surface'
import { useKeep, useStep } from './acts'
import { Candidates } from './Candidates'
import { CancelIt, NotFixed } from './Confirming'
import { Costs } from './Costs'
import { CloseSheet, PrioritySheet } from './DeskSheets'
import { priorityWords } from './face'
import { Finish } from './Finish'
import { followWords } from './Follow'
import { HoldSheet } from './HoldSheet'
import { stopTimes, Track } from './Journey'
import { Later, useArrive } from './Later'
import { NextStep } from './NextStep'
import { PartsSheet } from './PartsSheet'
import { Outcome } from './Outcome'
import { Proof, Shown } from './Photos'
import { PromiseClock } from './PromiseClock'
import { Rated } from './Rating'
import { Printed, Slip } from './Slip'
import { Composer, Story } from './Story'
import { asWritten } from './jobWords'
import { crewWords, firstOf, inWords, onWhen, saysNow, type Detail } from './words'

type Open = 'priority' | 'hold' | 'close' | 'cancel' | 'reopen' | 'finish' | 'parts' | null

/**
 * The office's view: the same slip and the same journey the resident sees, and around them everything needed to move it along.
 * `panel` lays it out in one column for the side of the board.
 */
export function DeskView({ ticket: x, here, panel, early, fresh, onPrinted, onLeave }: { ticket: Detail; here: string; panel?: boolean; early: boolean; fresh: boolean; onPrinted?: () => void; onLeave: () => void }) {
  const me = useMe()
  const words = useWords()
  const { t } = words
  const wide = useWide() && !panel
  const [sheet, setSheet] = useState<Open>(null)
  const [moving, setMoving] = useState(false)
  const [printing] = useState(fresh)
  const [ready, setReady] = useState(!fresh)
  const [was, setWas] = useState(x.status)
  const [landed, setLanded] = useState(false)
  if (was !== x.status) {
    setWas(x.status)
    setLanded(x.status === 'closed')
    setMoving(false)
  }
  const step = useStep(x.id)
  const triage = me.can('ticket.triage')
  const open = isOpen(x.status)
  const can = (a: (typeof x.can)[number]) => x.can.includes(a)
  const close = () => setSheet(null)
  const crew = crewWords[categoryOf(x.category).skill]
  const told = open ? x.events.findLast((e) => e.kind === 'escalated') : undefined

  const slip = <Slip ticket={x} land={landed} small={panel} to={ready ? here : undefined} />
  const head = printing ? (
    <Printed say={t(`Complaint number ${x.number}`, `शिकायत नंबर ${x.number}`)} onDone={() => { setReady(true); onPrinted?.() }}>{slip}</Printed>
  ) : slip

  const progress = !['closed', 'cancelled'].includes(x.status) && (
    <section className="card p-4" aria-label={t('Progress', 'काम कहां तक पहुंचा')}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 t-heading [overflow-wrap:anywhere]" aria-live="polite">{saysNow(x, t)}</h2>
        {x.priority !== 'normal' && <span className={cx('shrink-0 t-label', x.priority === 'emergency' ? 'text-stop-text' : x.priority === 'high' ? 'text-bay-text' : 'text-ink-3')}>{t(priorityWords[x.priority].en, priorityWords[x.priority].hi)}</span>}
      </div>
      <div className="mt-4"><Track ticket={x} times={stopTimes(x)} /></div>
      <PromiseClock ticket={x} size={60} className="mt-4 border-t border-line pt-3.5" />
      {told && <p className="mt-3 flex items-start gap-2 t-label text-stop-text"><WarningDiamond size={18} weight="fill" className="mt-px shrink-0" aria-hidden />{t(`${roleInfo[told.data?.tell as Role]?.label ?? 'The office'} was told ${inWords(told.createdAt, words)}`, `${roleInfo[told.data?.tell as Role]?.labelHi ?? 'ऑफिस'} को बताया गया, ${inWords(told.createdAt, words)}`)}</p>}
    </section>
  )

  const giving = triage && can('assign') && (x.status === 'new' || moving)
  const people = ((x.assignee && x.status !== 'closed') || giving) && (
    <Section title={giving ? t('Who should go?', 'कौन जाए?') : x.status === 'resolved' ? t('Who did it', 'किसने किया') : t('Who has it', 'किसके पास है')} action={giving ? x.assignee && <Button size="s" tone="ghost" onClick={() => setMoving(false)}>{t('Leave it', 'रहने दें')}</Button> : triage && can('assign') && <Button size="s" tone="ghost" icon={UserSwitch} onClick={() => setMoving(true)}>{t('Change', 'बदलें')}</Button>}>
      <AnimatePresence mode="wait" initial={false}>
        {giving ? (
          <motion.div key="choose" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.base}><Candidates ticketId={x.id} /></motion.div>
        ) : (
          x.assignee && (
            <motion.div key={x.assignee.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.base} className="card flex items-center gap-3 p-3.5">
              <Avatar name={x.assignee.name} size={46} />
              <div className="min-w-0 flex-1">
                <p className="font-[660] leading-snug [overflow-wrap:anywhere]">{x.assignee.name}</p>
                <p className="t-small text-ink-2 t-num">{fmtPhone(x.assignee.phone)}</p>
              </div>
              <CallButton phone={x.assignee.phone} name={x.assignee.name} />
            </motion.div>
          )
        )}
      </AnimatePresence>
    </Section>
  )

  const answer: ReactNode = early && !open ? <Later className="h-[26rem]" /> : x.status === 'resolved' && can('close') && (
    <section className="card p-4 shadow-[inset_0_0_0_2px_var(--go)]">
      <p className="t-heading">{x.unitId ? t('Waiting for the resident to confirm', 'निवासी की पुष्टि बाकी है') : t('Waiting for you to check it', 'आपकी जांच बाकी है')}</p>
      {x.fixNote && <p className="mt-1.5 leading-snug [overflow-wrap:anywhere]">{x.assignee ? `${firstOf(x.assignee.name)}: ` : ''}{x.fixNote}</p>}
      <Proof ticket={x} className="mt-3" />
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <Button tone="slab" onClick={() => setSheet('reopen')}>{t('Not fixed', 'ठीक नहीं है')}</Button>
        <Button tone="go" icon={CheckCircle} onClick={() => setSheet('close')}>{x.unitId ? t('Close it', 'बंद करें') : t('Checked, close', 'जांचा, बंद करें')}</Button>
      </div>
      {x.closesItselfAt && <p className="mt-2.5 t-small text-ink-2">{t(`With no answer it closes by itself ${onWhen(x.closesItselfAt, words)}.`, `जवाब न मिलने पर ${onWhen(x.closesItselfAt, words)} को अपने आप बंद होगी।`)}</p>}
    </section>
  )

  const more = [
    can('hold') && { label: t('Put on hold', 'रोकें'), icon: Pause, run: () => setSheet('hold') },
    can('resolve') && !x.you.worker && { label: t('Finish it for them', 'उनकी ओर से पूरा करें'), icon: CheckCircle, run: () => setSheet('finish') },
    can('reopen') && x.status !== 'resolved' && { label: t('Open it again', 'दोबारा खोलें'), icon: ArrowCounterClockwise, run: () => setSheet('reopen') },
    can('cancel') && { label: t('Cancel it', 'रद्द करें'), icon: Trash, run: () => setSheet('cancel') },
  ].filter((m) => m !== false)
  const controls = triage && (open || more.length > 0) && (
    <section className="card px-4 py-1.5" aria-label={t('Change this complaint', 'इस शिकायत को बदलें')}>
      <div className="ruled">
        {open && (
          <button type="button" onClick={() => setSheet('priority')} className="flex min-h-14 w-full items-center gap-3 text-left">
            <span className="flex-1 font-[600]">{t('Priority', 'प्राथमिकता')}</span>
            <span className={cx('font-[660]', x.priority === 'emergency' ? 'text-stop-text' : x.priority === 'high' ? 'text-bay-text' : 'text-ink-2')}>{t(priorityWords[x.priority].en, priorityWords[x.priority].hi)}</span>
            <span className="t-label text-enamel-text">{t('Change', 'बदलें')}</span>
          </button>
        )}
        <DefectSwitch ticket={x} />
        {more.length > 0 && <div className="flex flex-wrap gap-2 py-3">{more.map((m) => <Button key={m.label} size="s" tone="slab" icon={m.icon} onClick={m.run}>{m.label}</Button>)}</div>}
      </div>
    </section>
  )

  const problem = early ? <Later className="h-72" /> : (
    <Section title={t('The problem', 'दिक्कत')}>
      <div className="card space-y-3.5 p-4">
        {x.detail ? <p className="whitespace-pre-line leading-snug [overflow-wrap:anywhere]">{asWritten(x.detail, t)}</p> : <p className="text-ink-3">{t('Nothing more was written', 'और कुछ नहीं लिखा')}</p>}
        <Shown ticket={x} />
        {x.contact && (
          <div className="flex items-center gap-3 border-t border-line pt-3">
            <Phone size={22} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
            <p className="min-w-0 flex-1 leading-snug"><span className="block font-[620] [overflow-wrap:anywhere]">{x.contact.name || t('Someone at the flat', 'फ्लैट में कोई')}</span><span className="t-small text-ink-2 t-num">{fmtPhone(x.contact.phone)}</span></p>
            <CallButton phone={x.contact.phone} name={x.contact.name || t('the flat', 'फ्लैट')} />
          </div>
        )}
        {x.slotFrom && x.slotTo && <p className="border-t border-line pt-3 t-label"><span className="text-ink-2">{t('Asked for', 'समय मांगा')}: </span>{onWhen(x.slotFrom, words)} {t('to', 'से')} {words.time(x.slotTo)}</p>}
        {!x.unitId && x.followers > 0 && <p className="border-t border-line pt-3 t-label text-ink-2">{followWords(x.followers, t)}</p>}
      </div>
    </Section>
  )

  const talk = early ? <Later className="h-72" says /> : (
    <Section title={t('What has happened', 'अब तक क्या हुआ')}>
      <div className="card p-4"><Story ticket={x} /><Composer ticket={x} /></div>
    </Section>
  )
  const doing = x.you.worker && open && <NextStep ticket={x} docked={false} onParts={() => setSheet('parts')} onLeave={onLeave} />
  const held = x.status === 'on_hold' && !x.you.worker && can('resume') && (
    <section className="card flex items-center gap-3 bg-bay-soft p-4 text-bay-text">
      <Hourglass size={24} weight="fill" className="shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 font-[620] leading-snug">{x.holdUntil ? t(`On hold until ${inWords(x.holdUntil, words)}`, `${inWords(x.holdUntil, words)} तक रुका है`) : t('On hold, with no date yet', 'रुका है, तारीख तय नहीं')}</p>
      <Button size="s" tone="bay" icon={Play} busy={step.busy} onClick={() => void step.run('resume')}>{t('Start again', 'फिर शुरू')}</Button>
    </section>
  )
  const rated = x.status === 'closed' && !early && <div className="space-y-4"><Outcome ticket={x} /><Rated ticket={x} /></div>
  const costs = !early && <Costs ticket={x} />
  // Beside the board there is one column, so what is wrong comes before what can be changed about it.
  const left = panel ? [answer, doing, held, people, problem, progress, rated, costs, controls, talk] : [answer, doing, held, people, progress, rated, controls]
  const right = panel ? [] : [problem, costs, talk]
  const enter = useArrive({ printing, early })
  // What was waited for is a new thing on the page, and comes in as one.
  const stack = (nodes: ReactNode[], from = 0) => nodes.map((n, i) => n && <motion.div key={`${i}${early && (n === problem || n === talk || n === answer) ? ' later' : ''}`} {...enter(from + i)}>{n}</motion.div>)
  return (
    <div className={cx('grid gap-5', wide && 'grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start gap-x-6')}>
      <div className="min-w-0 space-y-5">
        {head}
        {printing && ready && <motion.p {...rise(0)} className="rounded-card bg-enamel-soft p-4 leading-snug text-enamel-text"><span className="block t-small">{t('Tell them', 'उन्हें बताएं')}</span><span className="font-[640]">{t(`Your complaint number is ${x.number}. ${crew.en} will fix it by ${inWords(x.dueAt, words)}.`, `आपका शिकायत नंबर ${x.number} है। ${crew.hi} ${inWords(x.dueAt, words)} तक ठीक करेंगे।`)}</span></motion.p>}
        {ready && stack(left)}
      </div>
      {ready && right.length > 0 && <div className="min-w-0 space-y-5">{stack(right, 3)}</div>}
      <PrioritySheet ticket={x} open={sheet === 'priority'} onClose={close} />
      <HoldSheet ticket={x} open={sheet === 'hold'} onClose={close} />
      <CloseSheet ticket={x} open={sheet === 'close'} onClose={close} />
      <CancelIt ticket={x} open={sheet === 'cancel'} onClose={close} />
      <NotFixed ticket={x} open={sheet === 'reopen'} onClose={close} />
      <Finish ticket={x} open={sheet === 'finish'} onClose={close} onNext={close} />
      <PartsSheet ticket={x} open={sheet === 'parts'} onClose={close} />
    </div>
  )
}

/** Five years from possession, a fault in the building is the builder's to pay for. */
function DefectSwitch({ ticket: x }: { ticket: Detail }) {
  const api = useApi()
  const { t } = useWords()
  const keep = useKeep()
  const set = useAct(api.tickets.setDefect.mutationOptions(), { touch: ['tickets', 'billing'], always: keep, done: (now) => (now.defect ? t('The builder pays for this one', 'इसका खर्च बिल्डर देगा') : t('Ordinary maintenance again', 'फिर से सामान्य मेंटेनेंस')) })
  return <Switch checked={x.defect} disabled={set.busy} onChange={(defect) => void set.run({ ticketId: x.id, defect })} label={t('Construction defect', 'निर्माण की खराबी')} sub={t('The builder pays, not the flat', 'खर्च बिल्डर का, फ्लैट का नहीं')} />
}
