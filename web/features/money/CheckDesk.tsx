import { ArrowsLeftRight, Check, CheckCircle, Copy, Equals, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { rupees } from '@shared/money'
import { daysBetween, fmtAgo, fmtDate, istDay } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia, useNow } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { useChosenInView, useKeys } from './hooks'
import { Kbd } from './Kbd'
import { NoSignal } from './NoSignal'
import { Picture } from './Picture'
import { ago, methodName, readable, referenceName, type OfficePayment } from './words'

const en = (s: string) => s
const USUAL = ['We cannot find it in the bank statement', 'The amount in the bank is different', 'The reference number does not match', 'It is already on your account'] as const

/**
 * Payments people say they have made, one at a time, against what they owe. The accountant has the bank statement on the other half
 * of the screen: read the reference, press Y or N, and the next one is there.
 */
export function CheckDesk({ claims, selected, onSelect, mayDecide }: { claims: readonly OfficePayment[]; selected: string | null; onSelect: (id: string | null) => void; mayDecide: boolean }) {
  const api = useApi()
  const now = useNow(60_000)
  const at = Math.max(0, claims.findIndex((c) => c.id === selected))
  const c = claims[at]!
  // What is being answered belongs to one payment. When another takes its place, the question goes with it.
  const [answer, setAnswer] = useState<{ to: string; own: string | null } | null>(null)
  const saying = answer?.to === c.id
  const own = saying ? answer.own : null
  const setSaying = (on: boolean) => setAnswer(on ? { to: c.id, own: null } : null)
  const setOwn = (text: string | null) => setAnswer({ to: c.id, own: text })
  const decide = useAct(api.billing.decide.mutationOptions(), { touch: ['billing'], feel: 'yes' })
  // Room for the picture beside the sums, or only under them.
  const beside = useMedia('(min-width: 1100px)')
  const list = useChosenInView<HTMLUListElement>(c.id)
  const reasons = useRef<HTMLDivElement>(null)
  const since = useRef(0)
  useEffect(() => {
    since.current = performance.now()
  }, [c.id])
  useEffect(() => {
    if (saying) reasons.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [saying])
  /** One press answers for the payment that was read, never for the one that has just taken its place. */
  const read = () => performance.now() - since.current > 450

  const step = (d: number) => {
    const next = claims[at + d]
    if (next) onSelect(next.id)
  }
  const done = async (decision: 'confirm' | 'reject', reason?: string) => {
    if (decide.busy || !mayDecide) return
    // Whoever comes next takes this one's place, so the hand never leaves the keys.
    const next = claims[at + 1] ?? claims[at - 1]
    const out = await decide.run({ paymentId: c.id, decision, reason })
    if (!out) return
    onSelect(next?.id ?? null)
    toast(out.receipt ? `${rupees(c.amountPaise)} from ${c.unit} is in. Receipt ${out.receipt.receiptNo}.` : `${c.unit} has been told: ${reason}.`, { tone: 'good' })
  }
  useKeys({
    ArrowDown: () => step(1), ArrowUp: () => step(-1),
    y: mayDecide && !saying ? () => read() && void done('confirm') : undefined,
    n: mayDecide && !saying ? () => setSaying(true) : undefined,
    Escape: saying ? () => setSaying(false) : undefined,
    ...(saying ? Object.fromEntries(USUAL.map((r, i) => [String(i + 1), () => void done('reject', r)])) : {}),
    ...(saying ? { 5: () => setOwn('') } : {}),
  })

  return (
    <div className="card grid overflow-clip min-[1000px]:grid-cols-[17.5rem_minmax(0,1fr)]">
      <ul ref={list} className={cx('min-[1000px]:max-h-[36rem] min-[1000px]:overflow-y-auto', claims.length < 2 && 'max-[999px]:hidden', 'max-[999px]:scroll-x max-[999px]:flex max-[999px]:border-b max-[999px]:border-line')} aria-label="Payments to check">
        <AnimatePresence initial={false}>
          {claims.map((x) => (
            <motion.li key={x.id} exit={{ opacity: 0, x: 40, transition: { duration: 0.14 } }} className="shrink-0 min-[1000px]:border-b min-[1000px]:border-line">
              <button type="button" aria-current={x.id === c.id} onClick={() => onSelect(x.id)} className={cx('flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-75', x.id === c.id ? 'bg-enamel-soft' : 'hover:bg-slab/50')}>
                <Plate label={x.unit} size="s" />
                <span className="min-w-0">
                  <span className="block font-[680] t-num">{rupees(x.amountPaise)}</span>
                  <span className="block whitespace-nowrap t-small text-ink-3">{fmtAgo(x.createdAt, now)}</span>
                </span>
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <div className={cx('min-w-0 p-5 min-[1000px]:border-l min-[1000px]:border-line min-[1000px]:p-7', c.photoId && 'min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1fr)_14.5rem] min-[1100px]:gap-9')}>
        <div className="min-w-0">
          {/* The next one steps into this one's place at once: an empty desk between two payments would be felt fifty times a morning. */}
          <motion.div key={c.id} initial={{ opacity: 0.4, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={spring.quick}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Plate label={c.unit} size="l" />
              <p className="min-w-0 flex-1 leading-tight"><span className="block font-[680] [overflow-wrap:anywhere]">{c.claimedBy ?? c.billedTo ?? c.unit}</span><span className="t-small text-ink-3">told us {ago(c.createdAt, now)}</span></p>
            </header>
            <Compare c={c} />
            <Proof c={c} />
            {c.photoId && !beside && (
              <figure className="mt-5 flex items-center gap-4 rounded-2xl bg-slab/60 p-3">
                <span className="shrink-0"><Picture id={c.photoId} alt={`${proofName(c)} from ${c.unit}`} most={9} className="min-w-16" /></span>
                <figcaption><span className="block font-[640]">{proofName(c)}</span><span className="t-small text-ink-2">Tap it to see it large.</span></figcaption>
              </figure>
            )}
          </motion.div>

          {!mayDecide ? (
            <p className="mt-6 t-label text-ink-3">Accounts and the society admin confirm payments.</p>
          ) : saying ? (
            <div ref={reasons} className="mt-6 scroll-mb-[calc(var(--tabbar)+0.75rem)] min-[1000px]:scroll-mb-4">
              <p className="mb-2 font-[640]">What should {c.unit} be told?</p>
              <ul className="space-y-1.5">
                {USUAL.map((r, i) => (
                  <li key={r}>
                    <button type="button" disabled={decide.busy} onClick={() => void done('reject', r)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control bg-slab px-4 text-left font-[560] hover:bg-slab-2 active:scale-[0.995] disabled:opacity-50">
                      {r}
                      <Kbd>{i + 1}</Kbd>
                    </button>
                  </li>
                ))}
                <li>
                  {own === null ? (
                    <button type="button" onClick={() => setOwn('')} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control px-4 text-left font-[560] text-enamel-text hover:bg-slab">
                      Something else
                      <Kbd>5</Kbd>
                    </button>
                  ) : (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (own.trim()) void done('reject', own.trim()) }}>
                      <span className="min-w-0 flex-1"><Input value={own} onChange={(e) => setOwn(e.target.value)} maxLength={200} aria-label="Reason" autoFocus onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOwn(null) } }} /></span>
                      <Button type="submit" tone="stop" busy={decide.busy} disabled={!own.trim()}>Send</Button>
                    </form>
                  )}
                </li>
              </ul>
              <Button tone="ghost" className="mt-1" onClick={() => setSaying(false)}>Go back<Kbd>Esc</Kbd></Button>
            </div>
          ) : (
            <div className="mt-7 flex flex-wrap gap-3 max-[1199px]:*:flex-1 max-[1199px]:*:basis-[8.25rem]">
              <Button tone="line" size="l" icon={X} disabled={decide.busy} onClick={() => setSaying(true)} className="whitespace-nowrap max-[1199px]:!px-2 min-[1200px]:min-w-48">Not found<Kbd>N</Kbd></Button>
              <Button tone="go" size="l" icon={Check} busy={decide.busy} onClick={() => void done('confirm')} className="whitespace-nowrap max-[1199px]:!px-2 min-[1200px]:min-w-60">In the bank<Kbd>Y</Kbd></Button>
            </div>
          )}
          <NoSignal sending={decide.busy} className="mt-3 max-w-lg" />
        </div>
        {c.photoId && beside && (
          <figure key={c.photoId} className="flex flex-col items-center">
            <Picture id={c.photoId} alt={`${proofName(c)} from ${c.unit}`} most={30} />
            <figcaption className="mt-2.5 text-center t-small text-ink-3">{proofName(c)}. Click to enlarge.</figcaption>
          </figure>
        )}
      </div>
    </div>
  )
}

const proofName = (c: OfficePayment) => (c.method === 'cheque' ? 'Photo of the cheque' : 'Their screenshot')

/** The two sums that have to agree, and in one word whether they do. */
function Compare({ c }: { c: OfficePayment }) {
  const owes = c.owesPaise ?? 0
  const over = c.amountPaise - owes
  const verdict = over === 0 ? { icon: Equals, tone: 'text-go-text bg-go-soft', words: 'The same' } : over < 0 ? { icon: ArrowsLeftRight, tone: 'text-bay-text bg-bay-soft', words: `${rupees(-over)} will still be owed` } : { icon: ArrowsLeftRight, tone: 'text-enamel-text bg-enamel-soft', words: owes ? `${rupees(over)} stays as advance` : 'Nothing owed: all of it stays as advance' }
  // Two sums side by side, at one size and as large as the longer of them allows.
  const said = rupees(c.amountPaise)
  const due = rupees(owes)
  const size = { fontSize: `min(2.75rem, calc((50cqi - 1.5rem) / ${Math.max(said.length, due.length) * 0.62}))` }
  return (
    <div className="@container mt-6">
      <div className="grid grid-cols-2 gap-x-6">
        <div>
          <p className="t-label text-ink-2">They say they paid</p>
          <p className="mt-1.5 t-figure t-num" style={size}>{said}</p>
        </div>
        <div className="border-l border-line pl-6">
          <p className="t-label text-ink-2">They owe</p>
          <p className="mt-1.5 t-figure text-ink-2 t-num" style={size}>{due}</p>
        </div>
      </div>
      <p className={cx('mt-4 inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 font-[640]', verdict.tone)}>
        <verdict.icon size={17} weight="bold" aria-hidden />
        {verdict.words}
      </p>
    </div>
  )
}

function Proof({ c }: { c: OfficePayment }) {
  const ago = daysBetween(c.paidOn, istDay())
  const [copied, setCopied] = useState(false)
  const copy = () => void navigator.clipboard?.writeText(c.reference).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }, () => toast('Select the number to copy it.'))
  return (
    <div className="mt-6 border-t border-line pt-5">
      <p className="t-label text-ink-2">{referenceName(c.method, en)}</p>
      <button type="button" onClick={copy} className="-ml-2 mt-0.5 flex items-center gap-3 rounded-xl px-2 py-1 text-left hover:bg-slab" aria-label={`Copy ${c.reference}`}>
        <span className="text-[clamp(1.5rem,6.2vw,2rem)] font-[720] tracking-[0.02em] [overflow-wrap:anywhere] t-num">{readable(c.reference) || 'None given'}</span>
        {c.reference && (copied ? <CheckCircle size={22} weight="fill" className="shrink-0 text-go-text" aria-label="Copied" /> : <Copy size={20} weight="bold" className="shrink-0 text-enamel-text" aria-hidden />)}
      </button>
      <p className="mt-2 text-ink-2">{methodName(c.method, en)}, {fmtDate(c.paidOn, { weekday: true })}{ago > 0 && `, ${ago === 1 ? 'yesterday' : `${ago} days ago`}`}</p>
    </div>
  )
}
