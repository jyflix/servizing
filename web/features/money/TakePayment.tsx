import { Bank, CheckCircle, CreditCard, HandCoins, Money, QrCode, Signature, WarningCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { allocate, type PaymentMethod } from '@shared/billing'
import { plural, rupees, rupeesInWords, type Paise } from '@shared/money'
import { addDays, fmtDate, fmtTime, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi, useApiClient, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Meter } from '@/ui/charts'
import { Await, Skeleton, Trouble } from '@/ui/Feedback'
import { Chips, Choice, Field, Input, MoneyInput } from '@/ui/Form'
import { ActionBar, Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { FlatFinder } from './FlatFinder'
import { refusalOf, Refused, type Refusal } from './Refusal'
import { DocActions } from './Print'
import { ReceiptPaper } from './ReceiptPaper'
import { ReceiptSheet } from './ReceiptSheet'
import { ReferenceInput, referenceProblem } from './Reference'
import { useKeys } from './hooks'
import { Kbd } from './Kbd'
import { billState, dialable, firstName, type Receipt } from './words'

type Account = Out['billing']['account']
const en = (s: string) => s
const WAYS: { value: PaymentMethod; label: string; icon: typeof Money }[] = [
  { value: 'cash', label: 'Cash', icon: Money },
  { value: 'cheque', label: 'Cheque', icon: Signature },
  { value: 'upi', label: 'UPI', icon: QrCode },
  { value: 'bank', label: 'Transfer', icon: Bank },
  { value: 'card', label: 'Card', icon: CreditCard },
]

/** At the counter, with somebody waiting: which flat, how much, how. The receipt is ready before they have put their wallet away. */
export function TakePayment() {
  const me = useMe()
  const base = useBase()
  // The desk and accounts have a line for this in their menu. An admin comes from the payments.
  const back = me.active.role === 'admin' || me.active.role === 'hq' ? `${base}/payments` : undefined
  const [unitId, setUnitId] = useParam('flat')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const next = () => {
    setReceipt(null)
    setUnitId(null)
  }
  return (
    <Page title="Take a payment" back={back} wide={72} actions={<TopActions />}>
      {!me.can('payment.record') ? <Trouble error={new Error('Payments are taken by accounts, the helpdesk and the society admin.')} /> : receipt ? <Done receipt={receipt} onNext={next} /> : unitId ? <AtCounter key={unitId} unitId={unitId} onChange={next} onDone={setReceipt} /> : <Start onPick={setUnitId} />}
    </Page>
  )
}

function Start({ onPick }: { onPick: (unitId: string) => void }) {
  const me = useMe()
  return (
    <div className="grid items-start gap-9 min-[1000px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] min-[1000px]:gap-14">
      <div className="space-y-8">
        <div>
          <h2 className="mb-3.5 text-[1.75rem] font-[760] leading-tight">Who is paying?</h2>
          <FlatFinder autoFocus onPick={(f) => onPick(f.unitId)} />
        </div>
        {me.can('bill.view') && <Today />}
      </div>
      <Section title="Or point at the flat"><FlatPicker picked={[]} onPick={(f) => onPick(f.id)} /></Section>
    </div>
  )
}

/** What this person has taken today, to count the drawer against, or to print a receipt again. */
type Taken = Out['billing']['payments']['items'][number]
/** Everything entered today. The server answers sixty at a time, and on the day the bills fall due a counter takes more than that. */
function useEnteredToday() {
  const client = useApiClient()
  const today = istDay()
  return useQuery({
    queryKey: [['billing', 'enteredToday'], { input: { today }, type: 'query' }],
    queryFn: async () => {
      const found: Taken[] = []
      for (;;) {
        const page = await client.billing.payments.query({ status: 'confirmed', offset: found.length })
        found.push(...page.items)
        const oldest = page.items.at(-1)
        if (!page.more || !oldest || istDay(oldest.createdAt) < today) return found.filter((p) => istDay(p.createdAt) === today)
      }
    },
  })
}

function Today() {
  const me = useMe()
  const [open, setOpen] = useState<string | null>(null)
  const q = useEnteredToday()
  const mine = q.data?.filter((p) => p.decidedBy === me.user.name && !p.claimedBy) ?? []
  const of = (m: PaymentMethod) => mine.filter((p) => p.method === m)
  const cash = of('cash').reduce((n, p) => n + p.amountPaise, 0)
  const cheques = of('cheque')
  if (!mine.length) return null
  return (
    <Section title="Taken by you today" count={mine.length}>
      <p className="mb-3 px-1 text-ink-2">
        The drawer should hold <b className="font-[700] text-ink t-num">{rupees(cash)}</b> in cash{cheques.length > 0 && <> and {plural(cheques.length, 'cheque')} for <b className="font-[700] text-ink t-num">{rupees(cheques.reduce((n, p) => n + p.amountPaise, 0))}</b></>}.
      </p>
      <ul className="card ruled overflow-clip">
        {mine.slice(0, 12).map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(p.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slab/50 active:bg-slab">
              <Plate label={p.unit} size="s" />
              <span className="min-w-0 flex-1 truncate t-label text-ink-2">{p.methodLabel}, {fmtTime(p.decidedAt!)}</span>
              <span className="font-[660] t-num">{rupees(p.amountPaise)}</span>
            </button>
          </li>
        ))}
      </ul>
      <ReceiptSheet id={open} known={[]} onClose={() => setOpen(null)} />
    </Section>
  )
}

function AtCounter({ unitId, onChange, onDone }: { unitId: string; onChange: () => void; onDone: (r: Receipt) => void }) {
  const api = useApi()
  const q = useQuery(api.billing.account.queryOptions({ unitId }))
  return (
    <Await query={q} skeleton={<div className="grid gap-8 min-[1000px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><Skeleton className="h-96" /><Skeleton className="h-72" /></div>}>
      {(a) => <Form account={a} onChange={onChange} onDone={onDone} />}
    </Await>
  )
}

function Form({ account: a, onChange, onDone }: { account: Account; onChange: () => void; onDone: (r: Receipt) => void }) {
  const api = useApi()
  const today = istDay()
  const wide = useWide()
  // Five ways side by side need a wide desk; on a small laptop or a tablet the words would run into each other.
  const roomy = useMedia('(min-width: 1180px)')
  const due = a.toPayPaise || a.outstandingPaise
  const [amount, setAmount] = useState<Paise | null>(due || null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [reference, setReference] = useState('')
  const [on, setOn] = useState(today)
  const [note, setNote] = useState('')
  const field = useRef<HTMLDivElement>(null)
  const [no, setNo] = useState<Refusal | null>(null)
  const record = useAct(api.billing.record.mutationOptions({ onMutate: () => setNo(null), onError: (e) => setNo(refusalOf(e, en)) }), {
    touch: ['billing'], feel: 'yes', quiet: true, onDone,
    // The next one is at the counter by now, so the receipt does not come up by itself.
    done: (r, _, here) => (here ? null : [`${rupees(r.amountPaise)} from ${r.unit} is taken, receipt ${r.receiptNo}.`, { ms: 9000 }]),
  })
  // The sum is filled in and selected: right for most people, and typed over for the rest.
  useEffect(() => {
    if (wide) field.current?.querySelector('input')?.select()
  }, [wide])
  useKeys({ Escape: onChange })
  const ready = Boolean(amount) && !referenceProblem(method, reference, en)
  // Somebody is waiting at the counter: the button says what it is waiting for.
  const missing = !amount ? 'Enter the amount' : ready ? null : { cash: '', cheque: 'Enter the cheque number', upi: 'Enter the UPI reference', bank: 'Enter the bank reference', card: 'Enter the approval code' }[method]
  const how = { cash: 'in cash', cheque: 'by cheque', upi: 'by UPI', bank: 'by transfer', card: 'by card' }[method]
  // Cash has no number to stand beside.
  const atNumber = no?.number && method !== 'cash'
  const submit = (
    <div className="space-y-2.5">
      {no && !atNumber && <Refused words={no.words} />}
      <Button type="submit" size="xl" full busy={record.busy} disabled={!ready}>{missing ?? `Take ${rupees(amount!)} ${how}`}</Button>
    </div>
  )
  return (
    <form
      className="grid items-start gap-8 min-[1000px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[1000px]:gap-14"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !record.busy) void record.run({ unitId: a.unitId, amountPaise: amount!, method, reference, paidOn: on, note })
      }}
    >
      <div className="space-y-6">
        <header className="flex items-center gap-4">
          <Plate label={a.unit} size="l" />
          <p className="min-w-0 flex-1 leading-snug"><span className="line-clamp-2 text-lg font-[700] [overflow-wrap:anywhere]">{a.billedTo ?? a.left?.name ?? 'Nobody on record'}</span><span className="t-label text-ink-2">{a.layout}, Tower {a.tower}{!a.billedTo && a.left && '. Has moved out'}</span></p>
          <Button tone="slab" size="s" onClick={onChange}>Change<Kbd>Esc</Kbd></Button>
        </header>
        <Claims account={a} />
        <div>
          <div className="mb-2.5"><Sums account={a} value={amount} onPick={setAmount} /></div>
          <div ref={field}>
            <Field label="Amount" hint={amount ? rupeesInWords(amount) : ' '}>
              <MoneyInput value={amount} onChange={setAmount} autoFocus={wide} />
            </Field>
          </div>
        </div>
        <Field label="How">
          <Choice<PaymentMethod> label="How" columns={roomy ? 5 : 3} value={method} onChange={(m) => { setMethod(m); setNo(null) }} options={WAYS} />
        </Field>
        {/* On a phone the number is out of sight under the button, so choosing how brings it up. On a desk the arrow keys are still walking the choices. */}
        {method !== 'cash' && <ReferenceInput key={wide ? 'desk' : method} autoFocus={!wide} brief method={method} value={reference} onChange={(v) => { setReference(v); setNo(null) }} error={atNumber ? no.words : null} />}
        <div className="grid items-end gap-4 min-[700px]:grid-cols-2">
          <Field label="Paid on"><Input type="date" value={on} max={today} min={addDays(today, -365)} onChange={(e) => e.target.value && setOn(e.target.value)} /></Field>
          <Field label="Note for the receipt" optional><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder={method === 'cheque' ? 'Bank and date on the cheque' : ''} autoComplete="off" /></Field>
        </div>
        {wide ? submit : null}
      </div>
      <WhatItPays account={a} amount={amount ?? 0} />
      {!wide && <ActionBar>{submit}</ActionBar>}
    </form>
  )
}

/** The sums people usually hand over. Shown only when they differ, so nobody chooses between two of the same. */
function Sums({ account: a, value, onPick }: { account: Account; value: Paise | null; onPick: (p: Paise) => void }) {
  const oldest = [...a.bills].filter((b) => b.outstandingPaise > 0).sort((x, y) => x.dueOn.localeCompare(y.dueOn))[0]
  const sums: [string, Paise][] = [['Everything', a.toPayPaise || a.outstandingPaise], ['What is late', a.overduePaise], [oldest ? `Only ${oldest.title.split(' ')[0]}` : '', oldest?.outstandingPaise ?? 0]]
  const seen = new Set<Paise>()
  const shown = sums.filter(([, p]) => p > 0 && !seen.has(p) && seen.add(p))
  if (shown.length < 2) return null
  return <Chips<string> label="Usual sums" value={String(value ?? '')} onChange={(v) => onPick(Number(v))} options={shown.map(([label, p]) => ({ value: String(p), label: `${label}, ${rupees(p)}` }))} />
}

function Claims({ account: a }: { account: Account }) {
  const me = useMe()
  const base = useBase()
  const c = a.claims[0]
  if (!c) return null
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card bg-bay-soft p-4 text-bay-text">
      <WarningCircle size={24} weight="fill" className="shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-60 leading-snug"><b className="font-[700]">{firstName(c.claimedBy) || 'They'} told us about {rupees(c.amountPaise)} already</b>, {c.methodLabel === 'UPI' ? 'by UPI' : `by ${c.methodLabel.toLowerCase()}`} on {fmtDate(c.paidOn)}. It is not checked yet, so ask if this is the same money.</p>
      {me.can('bill.manage') && <ButtonLink to={`${base}/payments?id=${c.id}`} tone="line" size="s">Check it</ButtonLink>}
    </div>
  )
}

/** The open bills, filling up as the amount is typed, oldest first: exactly where the money will go. */
function WhatItPays({ account: a, amount }: { account: Account; amount: Paise }) {
  const open = useMemo(() => a.bills.filter((b) => b.outstandingPaise > 0).sort((x, y) => x.dueOn.localeCompare(y.dueOn) || x.month.localeCompare(y.month)), [a.bills])
  const { applied, advancePaise } = useMemo(() => allocate(amount, open), [amount, open])
  const got = new Map(applied.map((x) => [x.invoiceId, x.amountPaise]))
  return (
    <aside className="min-[1000px]:sticky min-[1000px]:top-[calc(5rem+var(--strip,0px))]">
      <p className="t-label text-ink-2">{a.unit} owes</p>
      <p className={cx('mt-1.5 text-[3rem] t-figure t-num', a.overduePaise > 0 && 'text-stop-text')}>{rupees(a.outstandingPaise)}</p>
      {a.latePaise > 0 && <p className="mt-2 t-label text-ink-2">{rupees(a.latePaise)} of it is late charge</p>}
      {a.advancePaise > 0 && <p className="mt-2 t-label text-ink-2">{rupees(a.advancePaise)} is already in advance</p>}
      {open.length > 0 && (
        <>
          <p className="mb-1 mt-6 font-[660]">The oldest bill is paid first</p>
          <ul>
            {open.map((b) => {
              const part = got.get(b.id) ?? 0
              const full = part >= b.outstandingPaise
              return (
                <li key={b.id} className="border-b border-line py-3">
                  <p className="flex items-baseline justify-between gap-3"><span className="font-[620]">{b.title}</span><span className="t-num">{rupees(b.outstandingPaise)}</span></p>
                  <Meter value={part} max={b.outstandingPaise} tone={full ? 'go' : 'bay'} label={`${b.title} paid`} className="my-2" />
                  <p className={cx('flex items-center gap-1.5 t-small', full ? 'font-[640] text-go-text' : 'text-ink-2')}>{full ? <><CheckCircle size={15} weight="fill" aria-hidden />This pays it in full</> : part ? `${rupees(part)} of it, ${rupees(b.outstandingPaise - part)} still to come` : billState(b, en, fmtDate).words}</p>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {advancePaise > 0 && <p className="mt-3.5 flex items-start gap-2 rounded-control bg-enamel-soft p-3.5 t-label text-enamel-text"><HandCoins size={19} weight="fill" className="shrink-0" aria-hidden />{rupees(advancePaise)} is more than they owe. It stays as advance and pays the next bill by itself.</p>}
    </aside>
  )
}

function Done({ receipt: r, onNext }: { receipt: Receipt; onNext: () => void }) {
  const api = useApi()
  const left = useQuery(api.billing.account.queryOptions({ unitId: r.unitId })).data
  const flat = useQuery(api.people.flat.queryOptions({ unitId: r.unitId })).data
  const phone = dialable((flat?.people.find((p) => p.name === r.from) ?? flat?.people.find((p) => p.primary))?.phone)
  return (
    <div className="grid items-start gap-8 min-[1000px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] min-[1000px]:gap-14">
      <motion.div initial={{ opacity: 0, y: -40 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="max-[999px]:order-2">
        <ReceiptPaper receipt={r} landing />
      </motion.div>
      <div className="space-y-6">
        <div role="status">
          <p className="flex items-center gap-2.5 text-xl font-[720] text-go-text"><CheckCircle size={28} weight="fill" aria-hidden />Received</p>
          <p className="mt-3 text-[3.25rem] t-figure t-num">{rupees(r.amountPaise)}</p>
          <p className="mt-2.5 text-ink-2">{left && !left.outstandingPaise ? `${r.unit} owes nothing now.` : left ? `${r.unit} still owes ${rupees(left.outstandingPaise)}.` : ' '}{Boolean(flat?.people.length) && ' The receipt is in their app too.'}</p>
        </div>
        <DocActions doc={{ kind: 'receipt', receipt: r }} phone={phone} />
        <Button size="l" full autoFocus onClick={onNext}>Next person<Kbd>Enter</Kbd></Button>
      </div>
    </div>
  )
}
