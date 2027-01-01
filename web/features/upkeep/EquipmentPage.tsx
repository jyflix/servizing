import { Archive, ArrowCounterClockwise, ArrowRight, CalendarPlus, CaretRight, PencilSimple, Printer, Warning } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { addDays, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { goto, useGo, useMorph } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { Confirm } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { CheckReadings } from './CheckReadings'
import { BackLine } from './HandedBack'
import { useListed } from './known'
import { MachineForm } from './MachineForm'
import { Papers } from './Papers'
import { PlanSheet, type PlanAsk } from './PlanSheet'
import { PlatesSheet } from './Plates'
import { Room } from './Room'
import { StateSwitch } from './StateSwitch'
import { faultOf } from './history'
import { Story } from './Story'
import { first, often, stateFace, useUpkeepWords, type Detail, type Machine, type Work } from './words'

/** One machine: how it is, what is due on it, everything that was ever done to it, and who to ring. */
export function EquipmentPage() {
  const { id = '' } = useParams()
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const { name, kind, place } = useUpkeepWords()
  const q = useQuery(api.assets.get.queryOptions({ assetId: id }))
  const listed = useListed(id)
  const m = q.data ?? listed
  const here = `${base}/equipment/${id}`
  const crew = me.active.role === 'technician'
  const back = crew ? `${base}/upkeep` : `${base}/equipment`
  return (
    <Page wide={!crew && 78} className={crew ? '!max-w-[78rem]' : undefined} back={back} title={m ? name(m.name) : ' '} sub={m && [kind(m.kind), place(m.place)].filter((x) => x && x !== name(m.name)).join(', ')} actions={q.data && <Actions machine={q.data} />}>
      {listed && q.isPending ? (
        <Coming machine={listed} here={here} />
      ) : (
        <Await query={q} skeleton={<Waiting />}>
          {(x) => <OneMachine key={x.id} machine={x} here={here} />}
        </Await>
      )}
    </Page>
  )
}

/** The machine in its room, with what somebody last wrote about it. */
function Stand({ machine: m, here }: { machine: Pick<Machine, 'kind' | 'status' | 'code' | 'note'> & { archivedAt?: Date | null }; here: string }) {
  const wide = useWide()
  const morph = useMorph(here)
  return (
    <section style={morph} className="card overflow-clip">
      <Room kind={m.kind} height={wide ? 270 : 208} lamp={{ tone: m.archivedAt ? 'off' : stateFace[m.status].tone }} code={m.code} />
      {m.note && (
        <div className="p-4">
          <p className={cx('border-l-[3px] pl-3.5 text-[1.0625rem] font-[580] leading-snug [overflow-wrap:anywhere]', m.status === 'down' ? 'border-stop' : m.status === 'attention' ? 'border-bay' : 'border-slab-2')}>{m.note}</p>
        </div>
      )}
    </section>
  )
}

/** The machine and what was done to it beside one another, where there is room for both: on a small desk with large letters there is not. */
function Halves({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <div className="@container" aria-busy={busy}>
      <div className="grid grid-cols-1 gap-6 min-[900px]:@min-[34rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] min-[900px]:@min-[34rem]:items-start min-[900px]:@min-[34rem]:gap-8">{children}</div>
    </div>
  )
}

/** What the list already knew, while everything that was ever done to it is on its way. */
function Coming({ machine, here }: { machine: Machine; here: string }) {
  return (
    <Halves busy>
      <div className="min-w-0 space-y-3"><Stand machine={machine} here={here} /><Skeleton className="h-24 rounded-card" /></div>
      <div className="min-w-0 space-y-4 pt-10"><Skeleton className="h-40 rounded-card" /><Skeleton className="h-40 rounded-card" /></div>
    </Halves>
  )
}

function OneMachine({ machine: m, here }: { machine: Detail; here: string }) {
  const { t } = useUpkeepWords()
  const api = useApi()
  const me = useMe()
  const wide = useWide()
  const [plan, setPlan] = useState<PlanAsk | null>(null)
  const runs = me.can('asset.manage')
  // The page itself carries the last twenty checks. A machine that is looked at every day has more to tell.
  const year = useQuery(api.assets.work.queryOptions({ assetId: m.id, status: 'closed', from: addDays(istDay(), -365) }, { enabled: m.history.more }))
  const done = m.history.more && year.data ? year.data.items.toSorted((a, b) => (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0)) : m.history.items
  const faults = m.tickets.items

  const head = (
    <div className="space-y-3">
      <Stand machine={m} here={here} />
      {m.archivedAt ? <OutOfUse machine={m} /> : <StateSwitch machine={m} />}
    </div>
  )
  const open = faults.filter((f) => f.open)
  const next = (
    <>
      {open.map((f) => <OpenFault key={f.id} fault={f} about={m.name} />)}
      {!m.archivedAt && <Due machine={m} onPlan={runs ? () => setPlan({ plan: null, assetId: m.id }) : undefined} onOpen={runs ? (planId) => { const p = m.plans.find((x) => x.id === planId); if (p) setPlan({ plan: p }) } : undefined} />}
    </>
  )
  const past = (
    <>
      <CheckReadings history={m.history.items} wide={wide} />
      <Section title={t('History', 'अब तक का रिकॉर्ड')}><Story work={done} faults={faults} about={m.name} more={m.tickets.more && <p className="px-4 pb-3 pt-1 text-ink-3 t-small">{t('Older complaints are on the complaints page.', 'पुरानी शिकायतें शिकायत वाले पेज पर हैं।')}</p>} /></Section>
    </>
  )
  return (
    <>
      <Halves>
        <div className="min-w-0 space-y-6">
          {head}
          {next}
          {wide && <Papers machine={m} />}
        </div>
        <div className="min-w-0 space-y-6">
          {past}
          {!wide && <Papers machine={m} />}
        </div>
      </Halves>
      {runs && <PlanSheet ask={plan} onClose={() => setPlan(null)} />}
    </>
  )
}

function OpenFault({ fault: f, about }: { fault: Detail['tickets']['items'][number]; about: string }) {
  const { t, problem } = useUpkeepWords()
  const base = useBase()
  return (
    <Link to={`${base}/complaints/${f.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-16 items-center gap-3.5 rounded-card bg-stop-soft px-4 py-3 text-stop-text transition-transform duration-100 active:scale-[0.985]">
      <Warning size={26} weight="fill" className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-[680] leading-snug [overflow-wrap:anywhere]">{problem(faultOf(f.title, about))}</span>
        <span className="block t-label">{t(`Complaint #${f.number} is open`, `शिकायत #${f.number} खुली है`)}</span>
      </span>
      <CaretRight size={18} weight="bold" className="shrink-0" aria-hidden />
    </Link>
  )
}

/** What is due now, with the button to do it, and then what comes next. */
function Due({ machine: m, onPlan, onOpen }: { machine: Detail; onPlan?: () => void; onOpen?: (planId: string) => void }) {
  const words = useUpkeepWords()
  const { t, say, date, due } = words
  const now = m.openWork.filter((w) => w.daysLeft <= 0 || w.status === 'in_progress')
  const plans = m.plans.filter((p) => p.active && !now.some((w) => w.planId === p.id))
  if (!now.length && !plans.length)
    return (
      <div className="card">
        <Empty compact title={t('No checks are planned for it', 'इसकी कोई जांच तय नहीं है')} action={onPlan && <Button icon={CalendarPlus} onClick={onPlan}>{t('Plan a check', 'जांच तय करें')}</Button>}>
          {t('A machine that nobody looks at breaks without a warning.', 'जिस मशीन को कोई नहीं देखता, वह बिना बताए खराब होती है।')}
        </Empty>
      </div>
    )
  return (
    <Section title={t('Checks', 'जांच')} action={onPlan && <Button size="s" tone="ghost" icon={CalendarPlus} onClick={onPlan}>{t('Plan another', 'एक और')}</Button>}>
      <div className="space-y-3">
        {now.map((w) => <DueNow key={w.id} work={w} />)}
        {plans.length > 0 && (
          <ul className="card ruled overflow-clip">
            {plans.map((p) => {
              const inner = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block font-[640] leading-snug">{say(p.title)}</span>
                    <span className="block text-ink-2 t-label">{often(p.everyDays, t)}{p.assignee && `, ${first(p.assignee)}`}</span>
                  </span>
                  <span className="shrink-0 text-right leading-tight">
                    <span className="block font-[680]">{date(p.nextOn).replace(/ \d{4}$/, '')}</span>
                    <span className="mt-0.5 block text-ink-2 t-small">{due(p.daysLeft)}</span>
                  </span>
                </>
              )
              const look = 'flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left'
              return <li key={p.id}>{onOpen ? <button type="button" onClick={() => onOpen(p.id)} className={cx(look, 'hover:bg-slab/50 active:bg-slab')}>{inner}<CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden /></button> : <div className={look}>{inner}</div>}</li>
            })}
          </ul>
        )}
      </div>
    </Section>
  )
}

function DueNow({ work: w }: { work: Work }) {
  const words = useUpkeepWords()
  const { t, say, due } = words
  const base = useBase()
  const go = useGo()
  const other = w.status === 'in_progress' && !w.mine && w.assignee
  return (
    <div className={cx('rounded-card bg-card p-4', w.late ? 'shadow-[inset_0_0_0_3px_var(--stop)]' : 'shadow-[inset_0_0_0_3px_var(--ink)]')}>
      <Link to={`${base}/upkeep/${w.id}`} viewTransition onClick={() => goto('push')} className="block">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0 text-xl font-[720] leading-snug">{say(w.title)}</span>
          <span className={cx('shrink-0 pt-0.5 font-[680]', w.late ? 'text-stop-text' : 'text-bay-text')}>{due(w.daysLeft)}</span>
        </span>
        <span className="mt-0.5 block text-ink-2">{t(`${w.checkCount} things to look at`, `${w.checkCount} चीज़ें देखनी हैं`)}{w.assignee && !w.back && `, ${other ? t(`${first(w.assignee)} is on it`, `${first(w.assignee)} कर रहे हैं`) : first(w.assignee)}`}</span>
        {w.back && <BackLine reason={w.back.reason} className="mt-2" />}
      </Link>
      {w.canDo && !other && !w.back && <Button size="xl" tone="go" full after={ArrowRight} className="mt-3.5" onClick={() => go(`${base}/upkeep/${w.id}?start=1`)}>{w.status === 'in_progress' ? t('Carry on', 'जारी रखें') : t('Start', 'शुरू करें')}</Button>}
    </div>
  )
}

function OutOfUse({ machine: m }: { machine: Detail }) {
  const { t, date } = useUpkeepWords()
  const me = useMe()
  const api = useApi()
  const back = useAct(api.assets.archive.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: t('Back in use. Its checks have to be started again.', 'फिर चालू सूची में। जांच दोबारा शुरू करनी होगी।') })
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card bg-slab p-4">
      <p className="min-w-0 flex-1 font-[620]"><Archive size={22} weight="duotone" className="mr-2 inline-block align-[-0.3em] text-ink-2" aria-hidden />{t(`Taken out of use on ${date(istDay(m.archivedAt!))}`, `${date(istDay(m.archivedAt!))} को हटाई गई`)}</p>
      {me.can('asset.manage') && <Button size="s" tone="line" icon={ArrowCounterClockwise} busy={back.busy} onClick={() => void back.run({ what: 'asset', id: m.id, archived: false })}>{t('Bring it back', 'वापस लाएं')}</Button>}
    </div>
  )
}

/** Changing it, printing its plate, and taking it out of use. */
function Actions({ machine: m }: { machine: Detail }) {
  const { t, name } = useUpkeepWords()
  const me = useMe()
  const api = useApi()
  const wide = useWide()
  const [edit, setEdit] = useState(false)
  const [plate, setPlate] = useState(false)
  const [out, setOut] = useState(false)
  const archive = useAct(api.assets.archive.mutationOptions(), { touch: ['assets', 'society'], feel: 'light', done: t('Taken out of use. Its history is kept.', 'सूची से हटा दी। पुराना रिकॉर्ड सुरक्षित है।'), onDone: () => setOut(false) })
  if (!me.can('asset.manage')) return null
  return (
    <>
      {wide && <Button size="s" tone="line" icon={Printer} onClick={() => setPlate(true)}>{t('Print its plate', 'प्लेट छापें')}</Button>}
      {wide && <Button size="s" tone="line" icon={PencilSimple} onClick={() => setEdit(true)}>{t('Change', 'बदलें')}</Button>}
      <Menu
        items={[
          { label: t('Change the details', 'जानकारी बदलें'), icon: PencilSimple, onClick: () => setEdit(true), hidden: wide },
          { label: t('Print its plate', 'प्लेट छापें'), icon: Printer, onClick: () => setPlate(true), hidden: wide },
          { label: t('Take out of use', 'काम से हटाएं'), icon: Archive, tone: 'stop', onClick: () => setOut(true), hidden: Boolean(m.archivedAt) },
        ]}
      />
      <MachineForm open={edit} machine={m} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />
      <PlatesSheet machines={plate ? [m] : null} onClose={() => setPlate(false)} />
      <Confirm open={out} onClose={() => setOut(false)} title={t(`Take ${m.name} out of use?`, `${name(m.name)} को काम से हटाएं?`)} body={t('It leaves the lists and its checks stop. Everything that was done to it stays on record, and you can bring it back.', 'यह सूची से हट जाएगी और इसकी जांच रुक जाएगी। पुराना रिकॉर्ड रहेगा और इसे वापस ला सकते हैं।')} yes={t('Take it out', 'हटाएं')} busy={archive.busy} onYes={() => void archive.run({ what: 'asset', id: m.id })} />
    </>
  )
}

const Waiting = () => (
  <div className="grid gap-6 min-[900px]:grid-cols-2">
    <div className="space-y-4"><Skeleton className="h-72 rounded-card" /><Skeleton className="h-24 rounded-card" /><Skeleton className="h-24 rounded-card" /></div>
    <div className="space-y-4"><Skeleton className="h-40 rounded-card" /><Skeleton className="h-80 rounded-card" /></div>
  </div>
)
