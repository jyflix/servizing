import { CaretLeft, CaretRight, PaperPlaneTilt } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { animate, useMotionValue, useMotionValueEvent, type MotionValue } from 'motion/react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { TreeId } from '@shared/catalog'
import { count, plural, rupees } from '@shared/money'
import { addMonths, fmtDate, fmtMonth, istMonth } from '@shared/time'
import { seedOf, steady } from '@/art/light'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { Await, Skeleton, SkeletonRows, Trouble } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Confirm } from '@/ui/Sheet'
import { Facade } from './Facade'
import { IssueTable } from './IssueTable'
import { BASE_LINES, type Preview } from './oddities'

/** Send a month's bills. Everything is on the table first; then one button, and the society lights up as its bills go out. */
export function IssueBills() {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const now = istMonth()
  const [asked, setAsked] = useParam('month')
  const month = asked && /^\d{4}-\d{2}$/.test(asked) ? asked : now
  const allowed = me.can('bill.manage')
  const q = useQuery(api.billing.preview.queryOptions({ month }, { enabled: allowed }))
  // While the windows light up one by one, the list below stays as it was. The server is done long before the picture is.
  const [held, setHeld] = useState<Preview | null>(null)
  const move = (n: number) => setAsked(addMonths(month, n) === now ? null : addMonths(month, n))
  return (
    <Page title="Send bills" back={`${base}/bills`} wide>
      {allowed ? (
        <>
          <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-[21rem] rounded-card" /><SkeletonRows rows={8} /></div>}>
            {(fresh) => {
              const plan = held?.month === fresh.month ? held : fresh
              return (
                <>
                  <Evening
                    key={plan.month}
                    plan={plan}
                    onSending={(on) => setHeld(on ? plan : null)}
                    months={
                      <div className="-ml-2 flex items-center gap-1">
                        <IconButton icon={CaretLeft} label="Month before" disabled={month <= addMonths(now, -12)} onClick={() => move(-1)} />
                        <h2 className="min-w-[10.5rem] text-center text-xl font-[740]" aria-live="polite">{fmtMonth(month)}</h2>
                        <IconButton icon={CaretRight} label="Next month" disabled={month >= addMonths(now, 1)} onClick={() => move(1)} />
                      </div>
                    }
                  />
                  <WhatIsNew plan={plan} />
                  <IssueTable plan={plan} />
                </>
              )
            }}
          </Await>
        </>
      ) : (
        <Trouble error={new Error('Only accounts and the society admin send bills.')} />
      )}
    </Page>
  )
}

interface Run {
  /** The flats being billed, in the order their windows light. */
  flats: string[]
  before: ReadonlySet<string>
  state: 'running' | 'done'
  result?: Out['billing']['issue']
}

/** Lights come on from the ground up, all over the place at once, the way they do on a real evening. */
function lightingOrder(ids: readonly string[], floorOf: (id: string) => number): string[] {
  const when = new Map(ids.map((id, i) => [id, floorOf(id) + steady(seedOf(id) + i) * 6]))
  return [...ids].sort((a, b) => when.get(a)! - when.get(b)!)
}

function Evening({ plan, months, onSending }: { plan: Preview; months: ReactNode; onSending: (on: boolean) => void }) {
  const api = useApi()
  const base = useBase()
  const society = useSociety()
  const calm = useCalm()
  const towers = useQuery(api.gate.flats.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const [ask, setAsk] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const progress = useMotionValue(0)
  const playing = useRef<ReturnType<typeof animate> | null>(null)
  const issue = useAct(api.billing.issue.mutationOptions(), {
    touch: ['billing', 'society'], feel: 'yes',
    // They may carry on while it runs, and then the windows light up for nobody.
    done: (r, _, here) => (here ? null : `${count(r.created)} ${r.created === 1 ? 'bill is' : 'bills are'} out.`),
  })
  const { totals: n } = plan

  const sent = useMemo(() => new Set(plan.flats.filter((f) => !f.isNew).map((f) => f.unitId)), [plan])
  const floors = useMemo(() => new Map(towers.data?.flatMap((t) => t.flats.map((f) => [f.id, f.floor] as const))), [towers.data])
  const lit = run ? run.before : sent
  const next = run?.flats

  const send = async () => {
    sound.unlock()
    const flats = lightingOrder(plan.flats.filter((f) => f.isNew).map((f) => f.unitId), (id) => floors.get(id) ?? 0)
    setAsk(false)
    onSending(true)
    setRun({ flats, before: sent, state: 'running' })
    progress.set(0)
    // About three seconds for a whole society. It waits near the end if the server is still writing, and goes dark again if it fails.
    const seconds = calm ? 0 : Math.min(3.4, 0.9 + flats.length * 0.014)
    playing.current = animate(progress, flats.length * 0.86, { duration: seconds, ease: 'linear', delay: calm ? 0 : 0.25 })
    const began = Date.now()
    const result = await issue.run({ month: plan.month })
    if (!result) {
      playing.current.stop()
      onSending(false)
      animate(progress, 0, { duration: calm ? 0 : 0.5, ease: 'linear', onComplete: () => setRun(null) })
      return
    }
    const wait = Math.max(0, seconds * 1000 + 250 - (Date.now() - began))
    await new Promise((r) => setTimeout(r, wait))
    playing.current.stop()
    playing.current = animate(progress, flats.length, { duration: calm ? 0 : Math.min(0.6, flats.length * 0.03), ease: 'linear', onComplete: () => { if (!issue.left()) sound.yes(); onSending(false); setRun({ flats, before: sent, state: 'done', result }) } })
  }

  return (
    <Facade towers={towers.data ?? []} tree={society.tree as TreeId} lit={lit} next={next} progress={progress} className="rounded-card">
      <div className="max-w-[27rem] p-5 min-[900px]:p-7">
        {!run && months}
        {run ? (
          <div role="status" aria-live="polite">
            <h2 className="text-xl font-[740]">{plan.title}</h2>
            <p className="mt-3 text-[3.25rem] t-figure t-num"><Counter progress={progress} /> <span className="text-2xl font-[620] text-white/85">of {count(run.flats.length)}</span></p>
            {run.state === 'running' ? (
              <p className="mt-2 max-w-[34ch] font-[560] text-white/90">{run.flats.length === 1 ? 'bill' : 'bills'} sent. You can stay and watch, or carry on: it finishes by itself.</p>
            ) : (
              <>
                <p className="mt-2 max-w-[36ch] font-[560] text-white/95">{run.result!.created === 1 ? 'bill is out' : run.result!.created === run.flats.length ? 'bills are out' : `${count(run.result!.created)} bills went out`}, {rupees(run.result!.totalPaise)}{run.result!.created === 1 ? '' : ' in all'}, to be paid by {fmtDate(run.result!.dueOn)}. {run.result!.created === 1 ? 'The flat' : 'Every flat'} has a message.{run.result!.fromAdvancePaise > 0 && ` ${rupees(run.result!.fromAdvancePaise)} came out of advances.`}</p>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <ButtonLink to={`${base}/bills?month=${plan.month}`}>See the bills</ButtonLink>
                  <Button tone="slab" onClick={() => setRun(null)}>Done</Button>
                </div>
              </>
            )}
          </div>
        ) : n.newBills > 0 ? (
          <>
            <p className="mt-3 text-[clamp(2.5rem,9vw,3.5rem)] t-figure t-num">{rupees(n.newPaise)}</p>
            <p className="mt-2.5 max-w-[36ch] font-[560] text-white/90">
              {n.alreadyIssued > 0
                ? `${plural(n.newBills, 'flat')} ${n.newBills === 1 ? 'has' : 'have'} no bill for this month. The other ${count(n.alreadyIssued)} keep theirs: sending again only adds what is missing.`
                : `${plural(n.newBills, 'bill')}, to be paid by ${fmtDate(plan.dueOn)}. Nothing has been sent yet.`}
            </p>
            {plan.blocked ? (
              <p className="mt-4 rounded-control bg-bay-soft p-3.5 font-[600] text-bay-text">{plan.blocked}</p>
            ) : (
              <Button size="l" icon={PaperPlaneTilt} className="mt-5" onClick={() => setAsk(true)}>Send {plural(n.newBills, 'bill')}</Button>
            )}
          </>
        ) : (
          <>
            <p className="mt-3 max-w-[18ch] text-[1.75rem] font-[760] leading-[1.12]">{n.alreadyIssued ? 'Every flat has its bill' : 'There is nothing to bill'}</p>
            <p className="mt-2 max-w-[36ch] font-[560] text-white/90">{n.alreadyIssued ? `${plural(n.alreadyIssued, 'bill')}, ${rupees(n.alreadyPaise)} in all. Sending again would change nothing.` : 'No flat has an amount to pay for this month. Check the rates and the flat areas.'}</p>
            <ButtonLink to={`${base}/bills?month=${plan.month}`} tone="slab" className="mt-5">See the bills</ButtonLink>
          </>
        )}
      </div>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        tone="enamel"
        title={`Send ${plural(n.newBills, 'bill')} for ${plan.title}?`}
        yes={`Send ${plural(n.newBills, 'bill')}`}
        busy={issue.busy}
        onYes={() => void send()}
        body={`${rupees(n.newPaise)} in all, to be paid by ${fmtDate(plan.dueOn, { year: true })}. Each flat gets a message now. A bill that has gone out cannot be changed, only cancelled one at a time.`}
      >
        {n.fromAdvancePaise > 0 && <p className="mt-3 text-ink-2">{rupees(n.fromAdvancePaise)} of it comes out of advances people have already paid.</p>}
      </Confirm>
    </Facade>
  )
}

function Counter({ progress }: { progress: MotionValue<number> }) {
  const ref = useRef<HTMLSpanElement>(null)
  useMotionValueEvent(progress, 'change', (v) => {
    if (ref.current) ref.current.textContent = count(Math.round(v))
  })
  return <span ref={ref}>{count(Math.round(progress.get()))}</span>
}

/** Why this month comes to a different sum from the last one, in the three numbers that explain it. */
function WhatIsNew({ plan }: { plan: Preview }) {
  const { totals: n } = plan
  const before = fmtMonth(addMonths(plan.month, -1)).split(' ')[0]!
  const total = n.newPaise + n.alreadyPaise
  const change = total - n.lastMonthPaise
  const rate = plan.perSqftPaise - plan.lastPerSqftPaise
  // Over every flat and not only those still to be sent, or both would read as nothing the moment the bills are out.
  const extra = plan.flats.flatMap((f) => f.lines.filter((l) => !BASE_LINES.includes(l.key)))
  const gst = plan.flats.reduce((sum, f) => sum + f.gstPaise, 0)
  const facts: [string, string][] = [
    ...(n.lastMonthPaise ? [[`Against ${before}`, change === 0 ? 'The same' : `${rupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'}`] as [string, string]] : []),
    ['Upkeep rate', rate === 0 ? `${rupees(plan.perSqftPaise, { always2: true })} a sq ft${n.lastMonthPaise ? ', no change' : ''}` : `${rupees(plan.lastPerSqftPaise, { always2: true })} becomes ${rupees(plan.perSqftPaise, { always2: true })} a sq ft`],
    ...(plan.more ? [] : [['Extra charges', extra.length ? `${rupees(extra.reduce((sum, l) => sum + l.amountPaise, 0))} on ${plural(extra.length, 'line')}` : 'None'] as [string, string], ['GST in it', rupees(gst)] as [string, string]]),
  ]
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-4 px-1 min-[900px]:flex min-[900px]:flex-wrap min-[900px]:gap-x-14">
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="t-small text-ink-3">{k}</dt>
          <dd className={cx('m-0 mt-0.5 font-[660] t-num [overflow-wrap:anywhere]')}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
