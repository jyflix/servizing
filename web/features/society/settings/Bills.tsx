import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { buildBill, type BillingRules } from '@shared/billing'
import { count, plural, rupees } from '@shared/money'
import { useBase } from '@/app/base'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { Choice, Field, Input, Select } from '@/ui/Form'
import { Changes, Group, NumberInput, Part, useDraft, useSave, type Saved } from './frame'

type Rules = Pick<BillingRules, 'fixedPaisePerSqft' | 'servicePct' | 'capitalPaisePerSqft' | 'commonPowerPaise' | 'waterPaise' | 'gst' | 'issueDay' | 'dueDays' | 'lateMonthlyPct' | 'prefix'>

const gstWords: Record<BillingRules['gst'], string> = { always: '18% on every bill', above_7500: '18% on bills above ₹7,500', none: 'Not charged' }
export const nth = (n: number): string => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`
const rate = (paise: number) => `${rupees(paise, { always2: true })} a sq ft`

/** Every rule in words, in the order of the page. */
const words: { key: keyof Rules; label: string; say: (r: Rules) => string }[] = [
  { key: 'fixedPaisePerSqft', label: 'Upkeep', say: (r) => rate(r.fixedPaisePerSqft) },
  { key: 'servicePct', label: 'Management fee', say: (r) => `${r.servicePct}% of upkeep` },
  { key: 'capitalPaisePerSqft', label: 'Repairs reserve', say: (r) => rate(r.capitalPaisePerSqft) },
  { key: 'commonPowerPaise', label: 'Shared electricity and diesel', say: (r) => `${rupees(r.commonPowerPaise)} a flat` },
  { key: 'waterPaise', label: 'Water', say: (r) => `${rupees(r.waterPaise)} a flat` },
  { key: 'gst', label: 'GST', say: (r) => gstWords[r.gst] },
  { key: 'issueDay', label: 'Bills go out on', say: (r) => `the ${nth(r.issueDay)}` },
  { key: 'dueDays', label: 'Time to pay', say: (r) => plural(r.dueDays, 'day') },
  { key: 'lateMonthlyPct', label: 'Late interest', say: (r) => `${r.lateMonthlyPct}% a month` },
  { key: 'prefix', label: 'Bill numbers start with', say: (r) => r.prefix },
]
const CHARGES: (keyof Rules)[] = ['fixedPaisePerSqft', 'servicePct', 'capitalPaisePerSqft', 'commonPowerPaise', 'waterPaise', 'gst']

/** What a flat is charged, worked out beside the fields as they change, on flats this society really has. */
export function Bills({ saved }: { saved: Saved }) {
  const { settings: s, ratesLocked: locked, lateInterestCap: cap } = saved
  const base = useBase()
  const api = useApi()
  const { upiId: _upi, payee: _payee, upiMerchant: _merchant, ...rules } = s.billing
  const d = useDraft<Rules>(rules)
  const save = useSave(s, () => { d.undo(); setConsent('') })
  const [consent, setConsent] = useState('')
  const { v, set } = d
  const flats = useQuery(api.people.flats.queryOptions())
  const sizes = useMemo(() => {
    const by = new Map<string, { layout: string; area: number; n: number }>()
    for (const f of flats.data ?? []) {
      const key = `${f.layout}|${f.areaSqft}`
      by.set(key, { layout: f.layout, area: f.areaSqft, n: (by.get(key)?.n ?? 0) + 1 })
    }
    return [...by.values()].sort((a, b) => b.n - a.n).slice(0, 3).sort((a, b) => a.area - b.area)
  }, [flats.data])
  const before = { ...s.billing }
  const after = { ...s.billing, ...v }
  const list = words.filter((w) => d.changed(w.key)).map((w) => ({ label: w.label, from: w.say(before), to: w.say(after) }))
  const dearer = CHARGES.some((k) => d.changed(k))
  // The server asks for the committee's word when what it takes for itself goes up, once people are being billed.
  const needsConsent = locked && (v.servicePct > before.servicePct || v.capitalPaisePerSqft > before.capitalPaisePerSqft)
  const total = (r: BillingRules, area: number) => buildBill(r, area).totalPaise
  return (
    <Group
      title="Bills"
      line="What each flat is charged and when. A change counts from the next bill; bills that have gone out stay as they are."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ billing: { ...s.billing, ...v }, ...(needsConsent ? { consentNote: consent } : {}) })}
      review={{
        title: dearer ? 'Change what every flat pays?' : 'Change the billing rules?',
        yes: 'Save the change',
        blocked: needsConsent && consent.trim().length < 5,
        body: (tried) => (
          <>
            <Changes list={list} />
            {dearer && sizes.length > 0 && (
              <div className="mt-3 rounded-control bg-bay-soft p-3.5 text-bay-text">
                <p className="font-[640]">From the next bill</p>
                {sizes.map((f) => <p key={`${f.layout}${f.area}`} className="mt-1 t-label">{f.layout}, {count(f.area)} sq ft: {rupees(total(before, f.area))} becomes {rupees(total(after, f.area))}</p>)}
              </div>
            )}
            {needsConsent && (
              <Field className="mt-4" label="When did the committee agree?" error={tried && consent.trim().length < 5 ? 'Write down when they agreed, such as the day of the meeting.' : null} hint="A higher management fee or reserve needs their consent. Residents can ask to see this note.">
                <Input value={consent} maxLength={200} onChange={(e) => setConsent(e.target.value)} placeholder="Committee meeting, 14 December" />
              </Field>
            )}
          </>
        ),
      }}
    >
      <div className="grid items-start gap-x-8 gap-y-7 @min-[42rem]:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="@container space-y-7">
          <Part title="What a flat pays each month">
            <div className="grid gap-4 @min-[22.5rem]:grid-cols-2">
              {locked ? (
                <div>
                  <p className="mb-1.5 t-label">Upkeep</p>
                  <p className="flex h-[3.125rem] items-center rounded-control bg-slab px-4 font-[620] t-num">{rate(v.fixedPaisePerSqft)}</p>
                  <p className="mt-1.5 t-small text-ink-3">Residents are told before this changes, so it has <Link to={`${base}/rates`} viewTransition onClick={() => goto('push')} className="font-[640] text-enamel-text underline-offset-2 hover:underline">a page of its own</Link>.</p>
                </div>
              ) : (
                <Field label="Upkeep" hint="For the size of the flat"><NumberInput before="₹" unit="a sq ft" digits={2} value={v.fixedPaisePerSqft / 100} onChange={(n) => set('fixedPaisePerSqft', Math.round(n * 100))} /></Field>
              )}
              <Field label="Management fee" hint="For running the society, on top of upkeep"><NumberInput unit="% of upkeep" value={v.servicePct} onChange={(n) => set('servicePct', n)} /></Field>
              <Field label="Repairs reserve" hint="Saved for lifts, painting and the like"><NumberInput before="₹" unit="a sq ft" digits={2} value={v.capitalPaisePerSqft / 100} onChange={(n) => set('capitalPaisePerSqft', Math.round(n * 100))} /></Field>
              <Field label="Shared electricity and diesel" hint="The same for every flat, at cost"><NumberInput before="₹" unit="a flat" value={v.commonPowerPaise / 100} onChange={(n) => set('commonPowerPaise', Math.round(n * 100))} /></Field>
              <Field label="Water" hint="The same for every flat, at cost"><NumberInput before="₹" unit="a flat" value={v.waterPaise / 100} onChange={(n) => set('waterPaise', Math.round(n * 100))} /></Field>
            </div>
            <Field label="GST" hint="An agency always charges it. A residents' association only has to above ₹7,500 a month for a flat.">
              <Choice label="GST" columns={3} value={v.gst} onChange={(g) => set('gst', g)} options={[{ value: 'always', label: 'On every bill' }, { value: 'above_7500', label: 'Above ₹7,500' }, { value: 'none', label: 'Not charged' }]} />
            </Field>
          </Part>
          <Part title="When">
            <div className="grid gap-4 @min-[22.5rem]:grid-cols-2">
              <Field label="Bills go out each month on"><Select value={v.issueDay} onChange={(e) => set('issueDay', Number(e.target.value))}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>the {nth(i + 1)}</option>)}</Select></Field>
              <Field label="Time to pay"><Select value={v.dueDays} onChange={(e) => set('dueDays', Number(e.target.value))}>{[...new Set([5, 7, 10, 12, 14, 15, 20, 21, 25, 30, 45, 60, v.dueDays])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{plural(n, 'day')}</option>)}</Select></Field>
              <Field label="Late interest" hint={`Counted by the day. ${cap}% a month is the most allowed here.`} error={v.lateMonthlyPct > cap ? `The most allowed here is ${cap}% a month.` : null}><NumberInput unit="% a month" value={v.lateMonthlyPct} onChange={(n) => set('lateMonthlyPct', n)} /></Field>
              <Field label="Bill numbers start with" hint={`Such as ${v.prefix.trim().toUpperCase() || 'GUL'}/26-27/00042`}><Input value={v.prefix} maxLength={4} autoCapitalize="characters" autoComplete="off" onChange={(e) => set('prefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} className="font-[620]" /></Field>
            </div>
          </Part>
        </div>
        {sizes.length > 0 && (
          <aside className="rounded-card bg-slab/70 p-5 @min-[42rem]:sticky @min-[42rem]:top-[calc(6rem+var(--strip,0px))]" aria-live="polite">
            <h3 className="t-heading">What that comes to</h3>
            <ul className="mt-3 space-y-4">
              {sizes.map((f) => {
                const [was, now] = [total(before, f.area), total(after, f.area)]
                return (
                  <li key={`${f.layout}${f.area}`}>
                    <p className="t-small text-ink-2">{f.layout}, {count(f.area)} sq ft, {plural(f.n, 'flat')}</p>
                    <p className="mt-1 text-[1.625rem] t-figure">{rupees(now)}</p>
                    {now !== was && <p className={cx('mt-1 t-label', now > was ? 'text-bay-text' : 'text-go-text')}>{rupees(Math.abs(now - was))} {now > was ? 'more' : 'less'} than now</p>}
                  </li>
                )
              })}
            </ul>
            <p className="mt-4 t-small text-ink-3">Each month, with GST. Repairs inside a flat and bookings are added to these.</p>
          </aside>
        )}
      </div>
    </Group>
  )
}
