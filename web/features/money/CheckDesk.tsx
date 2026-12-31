import { ArrowsLeftRight, Check, CheckCircle, Copy, Equals, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { rupees } from '@shared/money'
import { daysBetween, fmtAgo, fmtDate, istDay } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { useKeys } from './hooks'
import { Kbd } from './Kbd'
import { methodName, readable, referenceName, type OfficePayment } from './words'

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
  const [saying, setSaying] = useState(false)
  const [own, setOwn] = useState<string | null>(null)
  const decide = useAct(api.billing.decide.mutationOptions(), { touch: ['billing'], feel: 'yes' })
  useEffect(() => {
    setSaying(false)
    setOwn(null)
  }, [c.id])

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
    y: mayDecide ? () => void done('confirm') : undefined,
    n: mayDecide ? () => setSaying(true) : undefined,
    Escape: saying ? () => setSaying(false) : undefined,
    ...(saying ? Object.fromEntries(USUAL.map((r, i) => [String(i + 1), () => void done('reject', r)])) : {}),
    ...(saying ? { 5: () => setOwn('') } : {}),
  })

  return (
    <div className="card grid overflow-clip min-[900px]:grid-cols-[17.5rem_minmax(0,1fr)]">
      <ul className={cx('min-[900px]:max-h-[31rem] min-[900px]:overflow-y-auto', claims.length < 2 && 'max-[899px]:hidden', 'max-[899px]:scroll-x max-[899px]:flex max-[899px]:border-b max-[899px]:border-line')} aria-label="Payments to check">
        <AnimatePresence initial={false}>
          {claims.map((x) => (
            <motion.li key={x.id} exit={{ opacity: 0, x: 40, transition: { duration: 0.14 } }} className="shrink-0 min-[900px]:border-b min-[900px]:border-line">
              <button type="button" aria-current={x.id === c.id} onClick={() => onSelect(x.id)} className={cx('flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-75', x.id === c.id ? 'bg-enamel-soft' : 'hover:bg-slab/50')}>
                <Plate label={x.unit} size="s" />
                <span className="min-w-0">
                  <span className="block font-[680] t-num">{rupees(x.amountPaise)}</span>
                  <span className="block t-small text-ink-3">{fmtAgo(x.createdAt, now)}</span>
                </span>
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <div className="min-w-0 p-5 min-[900px]:border-l min-[900px]:border-line min-[900px]:p-7">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={c.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.06 } }} transition={spring.quick}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Plate label={c.unit} size="l" />
              <p className="min-w-0 flex-1 leading-tight"><span className="block font-[680] [overflow-wrap:anywhere]">{c.claimedBy ?? c.billedTo ?? c.unit}</span><span className="t-small text-ink-3">told us {fmtAgo(c.createdAt, now)}</span></p>
            </header>
            <div className={cx(c.photoId && 'grid grid-cols-[minmax(0,1fr)_auto] gap-5 min-[900px]:gap-9')}>
              <div className="min-w-0">
                <Compare c={c} />
                <Proof c={c} />
              </div>
              {c.photoId && (
                <figure className="mt-6 w-24 min-[900px]:w-44">
                  <Photo id={c.photoId} alt={`Screenshot from ${c.unit}`} className="aspect-[9/16] w-full" />
                  <figcaption className="mt-2 text-center t-small text-ink-3">Their screenshot</figcaption>
                </figure>
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        {!mayDecide ? (
          <p className="mt-6 t-label text-ink-3">Accounts and the society admin confirm payments.</p>
        ) : saying ? (
          <div className="mt-6">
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
            <Button tone="ghost" className="mt-2" onClick={() => setSaying(false)}>Go back</Button>
          </div>
        ) : (
          <div className="mt-7 grid grid-cols-2 gap-3 min-[900px]:flex">
            <Button tone="line" size="l" icon={X} disabled={decide.busy} onClick={() => setSaying(true)} className="min-[900px]:min-w-52">Not found<Kbd>N</Kbd></Button>
            <Button tone="go" size="l" icon={Check} busy={decide.busy} onClick={() => void done('confirm')} className="min-[900px]:min-w-64">In the bank<Kbd>Y</Kbd></Button>
          </div>
        )}
      </div>
    </div>
  )
}

/** The two sums that have to agree, and in one word whether they do. */
function Compare({ c }: { c: OfficePayment }) {
  const owes = c.owesPaise ?? 0
  const over = c.amountPaise - owes
  const verdict = over === 0 ? { icon: Equals, tone: 'text-go-text bg-go-soft', words: 'The same' } : over < 0 ? { icon: ArrowsLeftRight, tone: 'text-bay-text bg-bay-soft', words: `${rupees(-over)} will still be owed` } : { icon: ArrowsLeftRight, tone: 'text-enamel-text bg-enamel-soft', words: owes ? `${rupees(over)} stays as advance` : 'Nothing owed: all of it stays as advance' }
  return (
    <div className="mt-6 grid grid-cols-2 gap-x-6">
      <div>
        <p className="t-label text-ink-2">They say they paid</p>
        <p className="mt-1.5 text-[clamp(1.75rem,6.5vw,2.75rem)] t-figure t-num">{rupees(c.amountPaise)}</p>
      </div>
      <div className="border-l border-line pl-6">
        <p className="t-label text-ink-2">They owe</p>
        <p className="mt-1.5 text-[clamp(1.75rem,6.5vw,2.75rem)] t-figure text-ink-2 t-num">{rupees(owes)}</p>
      </div>
      <p className={cx('col-span-2 mt-4 inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 font-[640]', verdict.tone)}>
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
