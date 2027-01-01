import { SealCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { messages } from '@shared/messages'
import { rupees, type Paise } from '@shared/money'
import { addMonths, fmtMonth, istMonth } from '@shared/time'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useDraft } from '@/lib/draft'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Meter } from '@/ui/charts'
import { Field, Input, Select, Textarea } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { useRound } from './hooks'
import { PhoneNote } from './PhoneNote'
import { monthlyFor, newestRate, rateAt, riseOver, type RatesData } from './rates'

export type Flat = Out['people']['flats'][number]
const perFoot = (p: Paise) => rupees(p, { always2: true })

interface ChangeProps {
  open: boolean
  onClose: () => void
  rates: RatesData
  flats: readonly Flat[]
}

/** `3.25`, in paise. Null for what is no rate yet. */
export const toPaise = (text: string): Paise | null => (/^\d+(\.\d{0,2})?$/.test(text) && Number(text) > 0 ? Math.round(Number(text) * 100) : null)

export function RateInput({ value, onChange, now }: { value: string; onChange: (v: string) => void; now: Paise }) {
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 pt-[0.1em] text-lg font-[700] text-ink-3">₹</span>
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 6))} placeholder={(now / 100).toFixed(2)} autoFocus autoComplete="off" className="pl-9 text-lg font-[700] t-num" />
    </span>
  )
}

/** A new upkeep rate. How far it may go, what each size of flat will pay and what every resident will read are all here before it is sent. */
export const ChangeRate = (props: ChangeProps) => <Change key={useRound(props.open)} {...props} />

function Change({ open, onClose, rates: r, flats }: ChangeProps) {
  const api = useApi()
  const now = istMonth()
  const newest = newestRate(r)
  // A month whose bills are out keeps its rate, so it is not offered. Only this month and the next can have been sent.
  const sentNow = useQuery(api.billing.invoices.queryOptions({ month: now }, { enabled: open }))
  const sentNext = useQuery(api.billing.invoices.queryOptions({ month: addMonths(now, 1) }, { enabled: open }))
  // Changes are agreed one after the other, so a new one cannot start before the last.
  const last = r.history[0]?.effectiveOn.slice(0, 7) ?? ''
  const months = Array.from({ length: 13 }, (_, i) => addMonths(now, i)).filter((m) => m >= last && !(m === now && sentNow.data?.count) && !(m === addMonths(now, 1) && sentNext.data?.count))
  const [d, set, clear] = useDraft('rate', { text: '', picked: '', reason: '', consent: '' })
  const { text, picked, reason, consent } = d
  const month = months.includes(picked) ? picked : (months.find((m) => m > now) ?? months[0]!)
  const [sure, setSure] = useState(false)
  const after = toPaise(text)
  const from = `${month}-01`
  const rise = after ? riseOver(r, after, from) : null
  const change = useAct(api.billing.changeRates.mutationOptions(), { touch: ['billing'], feel: 'yes', done: (x) => `Agreed. The ${x.firstBill} bill is the first at the new rate.`, always: () => clear(d), onDone: () => { setSure(false); onClose() } })
  const same = after === newest
  const ready = Boolean(after) && !same && reason.trim().length > 0 && (!rise?.needsConsent || consent.trim().length > 0)
  const yearAgo = riseOver(r, newest, from).yearAgo
  const most = Math.floor((yearAgo * (100 + r.capPct)) / 100)

  return (
    <>
      <Sheet
        open={open && !sure}
        onClose={onClose}
        kind="side"
        width={540}
        title="Change the upkeep rate"
        sub={`It is ${perFoot(newest)} a square foot ${r.next ? `from ${fmtMonth(last)}` : 'now'}.`}
        footer={<Button size="l" full disabled={!ready} onClick={() => setSure(true)}>{after && !same ? `Change it to ${perFoot(after)}` : 'Change it'}</Button>}
      >
        <div className="space-y-6 pb-3">
          <div className="grid gap-4 min-[520px]:grid-cols-2">
            <Field label="New rate, for each square foot" error={same ? 'That is the rate already.' : null}>
              <RateInput value={text} onChange={(v) => set({ text: v })} now={newest} />
            </Field>
            <Field label="From which month's bill"><Select value={month} onChange={(e) => set({ picked: e.target.value })}>{months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}</Select></Field>
          </div>

          <div className={cx('rounded-card p-4 transition-colors duration-150', rise?.needsConsent ? 'bg-bay-soft' : 'bg-slab/70')}>
            <p className="font-[640] leading-snug" aria-live="polite">
              {!rise ? `Up to ${perFoot(most)} the office can decide. Above that, the committee has to agree in writing.` : rise.pct <= 0 ? `${rise.pct === 0 ? 'The same as' : `${Math.abs(rise.pct)}% below`} the ${perFoot(rise.yearAgo)} charged a year earlier.` : rise.needsConsent ? `${rise.pct}% above the ${perFoot(rise.yearAgo)} charged a year earlier. That is past ${r.capPct}%, so the committee has to have agreed.` : `${rise.pct}% above the ${perFoot(rise.yearAgo)} charged a year earlier. The office can decide this.`}
            </p>
            <div className="relative mt-3.5 pb-6">
              <Meter value={Math.max(0, rise?.pct ?? 0)} max={r.capPct * 1.5} tone={rise?.needsConsent ? 'stop' : 'go'} label="Rise in a year" />
              {/* Two thirds along: where the office's say ends. */}
              <span className="absolute left-2/3 top-[-0.3rem] h-5 w-0.5 -translate-x-1/2 rounded-full bg-ink" aria-hidden />
              <span className="absolute left-2/3 top-5 -translate-x-1/2 whitespace-nowrap t-small font-[600]">{r.capPct}%, {perFoot(most)}</span>
              <span className="absolute left-0 top-5 t-small text-ink-2">No rise</span>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {rise?.needsConsent && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="overflow-hidden">
                <Field label={<span className="inline-flex items-center gap-1.5"><SealCheck size={18} weight="fill" className="text-bay-text" aria-hidden />When and how the committee agreed</span>} hint="This stays beside the change for anybody who asks.">
                  <Textarea value={consent} onChange={(e) => set({ consent: e.target.value })} maxLength={500} rows={2} placeholder="Meeting of 12 December, 7 of 9 members in favour" />
                </Field>
              </motion.div>
            )}
          </AnimatePresence>

          <Field label="Why" hint="Every resident reads this, so use the words you would use at the gate."><Textarea value={reason} onChange={(e) => set({ reason: e.target.value })} maxLength={300} rows={2} placeholder="Guards' wages went up in October" /></Field>

          {after && !same ? <Effect rates={r} flats={flats} from={rateAt(r, from)} to={after} /> : null}
          {after && !same ? <PhoneNote {...messages.rate_change({ month: fmtMonth(month), before: rupees(r.perSqftPaise), after: rupees(after), reason: reason.trim() || '...' }).en} lang="en" caption="What every resident gets" /> : null}
        </div>
      </Sheet>
      <Confirm
        open={sure}
        onClose={() => setSure(false)}
        tone="enamel"
        title={`Change the rate to ${after ? perFoot(after) : ''}?`}
        body={`From the ${fmtMonth(month)} bill. Every resident is told now, with your reason. Bills that are already out do not change.`}
        yes="Change the rate"
        busy={change.busy}
        onYes={() => void change.run({ perSqftPaise: after!, effectiveOn: from, reason: reason.trim(), consentNote: rise?.needsConsent ? consent.trim() : '' }).then((ok) => ok || setSure(false))}
      />
    </>
  )
}

/** The rate is a few paise. What people feel is the bill, so this shows it for the sizes of flat this society has. */
export function Effect({ rates: r, flats, from, to }: { rates: RatesData; flats: readonly Flat[]; /** Left out before the first bills: nobody has paid anything else. */ from?: Paise; to: Paise }) {
  const sizes = new Map<string, { layout: string; area: number; count: number }>()
  for (const f of flats) {
    if (!f.areaSqft) continue
    const key = `${f.layout}:${f.areaSqft}`
    const s = sizes.get(key) ?? { layout: f.layout, area: f.areaSqft, count: 0 }
    s.count++
    sizes.set(key, s)
  }
  const list = [...sizes.values()].sort((a, b) => b.count - a.count).slice(0, 4).sort((a, b) => a.area - b.area)
  if (!list.length) return null
  return (
    <section>
      <h3 className="mb-1.5 font-[660]">{from === undefined ? 'What a month comes to' : "What a month's bill becomes"}</h3>
      <ul>
        {list.map((s) => {
          const next = monthlyFor(r, s.area, to)
          return (
            <li key={`${s.layout}${s.area}`} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
              <span><span className="font-[620]">{s.layout}</span> <span className="t-small text-ink-3">{s.area} sq ft</span></span>
              <span className="text-right t-num"><b className="font-[680]">{rupees(next)}</b> {from !== undefined && <span className="ml-1.5 t-label text-ink-2">{rupees(next - monthlyFor(r, s.area, from), { sign: true })}</span>}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
