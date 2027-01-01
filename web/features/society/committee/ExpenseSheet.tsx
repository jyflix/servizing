import { FilePdf, FileX, WarningCircle } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { rupees } from '@shared/money'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useFileUrl } from '@/lib/files'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Skeleton } from '@/ui/Feedback'
import { OpenFile } from '@/ui/Pdf'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Slide, Stamp } from '@/ui/Moments'
import { Photo } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { monthWord } from '../period'
import { kindOfSpending, spendingStates, type Expense } from './words'

/**
 * One request to spend: the bill, what this kind of thing usually costs here, and yes or no. It is there for as long as `id` asks for it,
 * and not for as long as the list has it: when somebody else is quicker, whoever is reading should see who decided.
 */
export function ExpenseSheet({ id, expense, onClose }: { id: string | null; expense: Expense | null; onClose: () => void }) {
  const { t, pick, date } = useWords()
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(expense)
  if (expense && expense !== kept) setKept(expense)
  const [no, setNo] = useState(false)
  const [approved, setApproved] = useState(false)
  const e = kept
  // A moment to see the stamp land. The list behind has moved on by then, so the sheet does not depend on it any more.
  useEffect(() => {
    if (!approved) return
    const timer = setTimeout(close, 2000)
    return () => clearTimeout(timer)
  }, [approved]) // eslint-disable-line react/exhaustive-deps
  const close = () => {
    onClose()
    setTimeout(() => {
      setNo(false)
      setApproved(false)
    }, 260)
  }
  return (
    <Sheet
      open={(e !== null && e.id === id) || approved}
      onClose={close}
      kind="side"
      title={e?.title ?? ''}
      sub={e && `${pick(kindOfSpending(e.category))}${e.vendor ? `, ${e.vendor}` : ''}`}
      footer={e && <Decide key={e.id} expense={e} no={no} onNo={setNo} approved={approved} onApproved={() => setApproved(true)} onClose={close} />}
    >
      {e && (
        <div className="space-y-6 pb-2">
          <p className="text-[2.75rem] t-figure">{rupees(e.amountPaise)}</p>
          <Usual expense={e} approved={approved} />
          <div className="relative">
            <BillPicture expense={e} />
            {(approved || e.status === 'approved' || e.status === 'paid') && (
              // It lands when this person says yes; a bill approved earlier simply carries it. The light round it keeps it readable on a dark photo.
              <span className="scheme-light pointer-events-none absolute inset-0 grid place-items-center [filter:drop-shadow(0_0_2px_#fff)_drop-shadow(0_0_9px_rgb(255_255_255/0.85))]">
                <Stamp size={approved ? 'l' : 'm'} land={approved}>{t('Approved', 'मंज़ूर')}</Stamp>
              </span>
            )}
          </div>
          <Facts
            items={[
              [t('Asked by', 'किसने मांगा'), e.by],
              [t('For the day', 'किस दिन का'), date(e.on, { weekday: true })],
              [t('Note', 'नोट'), e.note],
              [t('Decided by', 'किसने तय किया'), e.decidedBy && `${e.decidedBy}${e.decidedAt ? `, ${date(e.decidedAt)}` : ''}`],
            ]}
          />
          {e.ownApproval && <p className="flex gap-2.5 rounded-control bg-bay-soft p-3.5 text-bay-text t-label"><WarningCircle size={20} weight="fill" className="shrink-0" aria-hidden />{t(`${e.by} asked for this and approved it too. That is allowed, and it is shown here so that somebody else looks at it.`, `${e.by} ने ही मांगा और मंज़ूर भी किया। इसकी इजाज़त है, और यहां इसलिए दिखाया है कि कोई और भी देख ले।`)}</p>}
        </div>
      )}
    </Sheet>
  )
}

function Decide({ expense: e, no, onNo, approved, onApproved, onClose }: { expense: Expense; no: boolean; onNo: (v: boolean) => void; approved: boolean; onApproved: () => void; onClose: () => void }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const me = useMe()
  const { t, pick } = useWords()
  const [reason, setReason] = useState('')
  const refuse = useAct(api.expenses.decide.mutationOptions(), { touch: ['expenses'], done: t('Sent back with your reason', 'आपके कारण के साथ वापस भेज दिया'), onDone: onClose })
  const approve = useAct(api.expenses.decide.mutationOptions(), { touch: ['expenses'], feel: 'yes', done: (_out, _in, here) => (here ? null : t(`Approved: ${e.title}, ${rupees(e.amountPaise)}`, `मंज़ूर: ${e.title}, ${rupees(e.amountPaise)}`)), about: e.title })
  if (e.status !== 'pending' && !approved) return <Status tone={spendingStates[e.status].tone}>{pick(spendingStates[e.status])}</Status>
  if (!me.can('expense.approve')) return null
  const reasons: [string, string][] = [
    ['Please get a second quote.', 'कृपया एक और कोटेशन लें।'],
    ['Please add the bill.', 'कृपया बिल लगाएं।'],
    ['Let us talk about it in the next meeting.', 'अगली बैठक में बात करते हैं।'],
  ]
  return (
    <AnimatePresence mode="wait" initial={false}>
      {no ? (
        <motion.div key="no" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.calm} className="space-y-3.5">
          <Field label={t(`Why not? ${e.by.split(' ')[0]} reads this`, `क्यों नहीं? ${e.by.split(' ')[0]} यह पढ़ेंगे`)}>
            <Textarea value={reason} onChange={(x) => setReason(x.target.value)} rows={2} maxLength={200} autoFocus className="!min-h-16" />
          </Field>
          <Chips label={t('Usual reasons', 'आम कारण')} value={reason} onChange={setReason} options={reasons.map(([en, hi]) => ({ value: t(en, hi), label: t(en, hi).replace(/[.।]$/, '') }))} />
          <div className="grid grid-cols-2 gap-2.5">
            <Button tone="slab" disabled={refuse.busy} onClick={() => onNo(false)}>{t('Go back', 'वापस')}</Button>
            <Button tone="stop" busy={refuse.busy} disabled={reason.trim().length < 3} onClick={() => void refuse.run({ expenseId: e.id, decision: 'reject', reason: reason.trim() })}>{t('Do not approve', 'मंज़ूर न करें')}</Button>
          </div>
        </motion.div>
      ) : (
        <motion.div key="yes" exit={{ opacity: 0, transition: { duration: 0.1 } }} className="space-y-2.5">
          <Slide
            done={t('Approved', 'मंज़ूर हो गया')}
            onDone={async () => {
              const ok = await approve.run({ expenseId: e.id, decision: 'approve' })
              if (ok && !approve.left()) onApproved()
              // Most likely somebody else was quicker. Show how it stands now.
              else void queryClient.invalidateQueries({ queryKey: [['expenses']] })
              return ok
            }}
          >
            {t(`Slide to approve ${rupees(e.amountPaise)}`, `${rupees(e.amountPaise)} मंज़ूर करने के लिए सरकाएं`)}
          </Slide>
          {!approved && <Button tone="ghost" full className="text-stop-text" disabled={approve.busy} onClick={() => onNo(true)}>{t('Do not approve', 'मंज़ूर न करें')}</Button>}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** What this kind of thing has cost in the last months. A figure on its own is hard to judge. */
function Usual({ expense: e, approved }: { expense: Expense; approved: boolean }) {
  const api = useApi()
  const { t, pick, lang } = useWords()
  const month = e.on.slice(0, 7)
  const q = useQuery(api.expenses.summary.queryOptions({ to: month, months: 4 }))
  const row = q.data?.categories.find((c) => c.category === e.category)
  const before = q.data?.months.map((m, i) => row?.byMonth[i] ?? 0) ?? []
  const now = before.pop() ?? 0
  // While it waits it is not in the month's sum. Once approved it is, a moment later, so the figure on the screen is kept as it was.
  const shown = useRef(0)
  if (!approved) shown.current = now + (e.status === 'pending' ? e.amountPaise : 0)
  if (!q.data) return q.isPending ? <Skeleton className="h-20 !rounded-control" /> : null
  const past = before.filter((paise) => paise > 0)
  const usual = past.length ? Math.round(past.reduce((a, b) => a + b, 0) / past.length / 100) * 100 : 0
  const kind = pick(kindOfSpending(e.category))
  const about = e.category === 'other' ? 'other things' : e.category === 'admin' ? 'the office' : kind.toLowerCase()
  const name = monthWord(month, lang, false)
  return (
    <div className="rounded-control bg-slab/70 p-4">
      <p className="font-[620]">
        {e.status === 'pending' ? t(`With this, ${name} comes to ${rupees(shown.current)} for ${about}.`, `इसे मिलाकर ${name} में ${kind} पर ${rupees(shown.current)} होंगे।`) : t(`${name} came to ${rupees(shown.current)} for ${about}.`, `${name} में ${kind} पर ${rupees(shown.current)} खर्च हुए।`)}
      </p>
      <p className="mt-1 t-label text-ink-2">
        {usual ? t(past.length === 1 ? `The month before it was ${rupees(usual)}.` : `The ${past.length} months before, it was ${rupees(usual)} a month.`, past.length === 1 ? `उससे पहले के महीने में ${rupees(usual)} थे।` : `उससे पहले के ${past.length} महीनों में हर महीने ${rupees(usual)} थे।`) : t('Nothing was spent on this in the three months before.', 'उससे पहले के तीन महीनों में इस पर कुछ खर्च नहीं हुआ।')}
      </p>
    </div>
  )
}

/** The bill itself. It may be a photo or a PDF, and the list does not say which, so the picture is tried first. */
function BillPicture({ expense: e }: { expense: Expense }) {
  const { t } = useWords()
  const { url, failed } = useFileUrl(e.billFileId)
  const [kind, setKind] = useState<'file' | { shape: number } | null>(null)
  useEffect(() => {
    if (!url) return
    let on = true
    const img = new Image()
    img.src = url
    // Bills are tall. Shown at their own shape, neither the name at the top nor the total at the foot is cut off.
    img.decode().then(
      () => on && setKind({ shape: Math.min(1.6, Math.max(0.74, img.naturalWidth / Math.max(1, img.naturalHeight))) }),
      () => on && setKind('file'),
    )
    return () => {
      on = false
    }
  }, [url])
  if (!e.billFileId || failed)
    return (
      <div className="flex items-center gap-3.5 rounded-2xl border-2 border-dashed border-slab-2 p-4">
        <FileX size={30} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />
        <p className="t-label text-ink-2">{failed ? t('The bill could not be opened. Please try again later.', 'बिल नहीं खुला। थोड़ी देर बाद कोशिश करें।') : e.status === 'pending' ? t(`No bill was added. Ask ${e.by} for it if you want to see it first.`, `बिल नहीं लगाया गया। पहले देखना हो तो ${e.by} से मांगें।`) : t('No bill was added.', 'बिल नहीं लगाया गया।')}</p>
      </div>
    )
  if (!url || !kind) return <Skeleton className="aspect-[4/3] w-full !rounded-2xl" />
  if (kind !== 'file') return <span className="block [&>button]:size-full" style={{ aspectRatio: kind.shape }}><Photo id={e.billFileId} alt={t(`Bill for ${e.title}`, `${e.title} का बिल`)} className="size-full" /></span>
  return (
    <OpenFile url={url} className="flex min-h-16 items-center gap-3.5 rounded-2xl bg-slab p-4 font-[640] text-enamel-text active:scale-[0.99]">
      <FilePdf size={30} weight="duotone" className="shrink-0" aria-hidden />{t('Open the bill', 'बिल खोलें')}
    </OpenFile>
  )
}
