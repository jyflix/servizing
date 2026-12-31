import { Hourglass, PhoneCall, XCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { rupees } from '@shared/money'
import { useSociety } from '@/app/me'
import { useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button, buttonClass } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { Facts, Tile } from '@/ui/Surface'
import { useKept } from './hooks'
import { Picture } from './Picture'
import { DocActions } from './Print'
import { ReceiptPaper } from './ReceiptPaper'
import { methodName, readable, referenceName, useDates, type Payment } from './words'

/**
 * Whatever became of one payment: its receipt, or that it is still being checked, or why it did not count.
 * Messages open it by id, so the payment may be one this page has not loaded.
 */
export function ReceiptSheet({ id, known, onClose, onTellAgain }: { id: string | null; known: readonly Payment[]; onClose: () => void; onTellAgain?: () => void }) {
  const { t } = useWords()
  const kept = useKept(id)
  const mine = known.find((p) => p.id === kept)
  const waiting = mine?.status === 'submitted'
  const refused = mine?.status === 'rejected'
  return (
    <Sheet open={id !== null} onClose={onClose} title={waiting ? t('Being checked', 'जांच हो रही है') : refused ? t('This payment did not count', 'यह भुगतान नहीं जुड़ा') : t('Receipt', 'रसीद')} width={560}>
      <div className="pb-2">{kept && (waiting ? <Waiting p={mine} /> : refused ? <Refused p={mine} onTellAgain={onTellAgain && (() => { onClose(); onTellAgain() })} /> : <Found id={kept} />)}</div>
    </Sheet>
  )
}

function Found({ id }: { id: string }) {
  const api = useApi()
  const q = useQuery(api.billing.receipt.queryOptions({ paymentId: id }))
  return (
    <Await query={q} skeleton={<Skeleton className="h-96 rounded-none" />}>
      {(r) => (
        <div className="space-y-4">
          <ReceiptPaper receipt={r} />
          <DocActions doc={{ kind: 'receipt', receipt: r }} />
        </div>
      )}
    </Await>
  )
}

export function PaymentFacts({ p }: { p: Payment }) {
  const { t } = useWords()
  const { date } = useDates()
  return (
    <Facts
      items={[
        [t('Amount', 'रकम'), rupees(p.amountPaise)],
        [t('How', 'कैसे'), methodName(p.method, t)],
        [referenceName(p.method, t), p.reference && <span className="t-num">{readable(p.reference)}</span>],
        [t('Paid on', 'भुगतान का दिन'), date(p.paidOn)],
        [t('Told us by', 'किसने बताया'), p.claimedBy],
      ]}
    />
  )
}

function Waiting({ p }: { p: Payment }) {
  const { t } = useWords()
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Tile icon={Hourglass} tone="bay" size={52} />
        <p className="font-[560] leading-snug">{t('The office is matching it with the bank. The receipt comes here by itself. Please do not pay again.', 'ऑफ़िस इसे बैंक से मिला रहा है। रसीद अपने आप यहां आ जाएगी। कृपया दोबारा भुगतान न करें।')}</p>
      </div>
      <PaymentFacts p={p} />
      <Sent p={p} />
    </div>
  )
}

/** The picture that went with it, for whoever wants to see what they sent. */
export function Sent({ p, office }: { p: Payment; office?: boolean }) {
  const { t } = useWords()
  if (!p.photoId) return null
  const cheque = p.method === 'cheque'
  const name = office ? (cheque ? 'Photo of the cheque' : 'Their screenshot') : cheque ? t('Your photo of the cheque', 'आपकी चेक की फ़ोटो') : t('Your screenshot', 'आपका स्क्रीनशॉट')
  return (
    <figure>
      <figcaption className="mb-2 t-label">{name}</figcaption>
      <Picture id={p.photoId} alt={name} most={16} />
    </figure>
  )
}

function Refused({ p, onTellAgain }: { p: Payment; onTellAgain?: () => void }) {
  const { t } = useWords()
  const { helpdesk } = useSociety()
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <Tile icon={XCircle} tone="stop" size={52} />
        <div className="min-w-0 pt-1">
          <p className="font-[660] leading-snug [overflow-wrap:anywhere]">{p.note || t('The office could not match it.', 'ऑफ़िस इसे मिला नहीं पाया।')}</p>
          <p className="mt-1 t-label text-ink-2">
            {p.reversed && p.receiptNo
              ? t(`Receipt ${p.receiptNo} is cancelled, and the bill is open again.`, `रसीद ${p.receiptNo} रद्द हो गई है और बिल फिर से बाकी है।`)
              : p.method === 'cheque'
                ? t('Send the right number if this one was wrong, or give the office a new cheque.', 'नंबर गलत था तो सही नंबर भेजें, या ऑफ़िस को नया चेक दें।')
                : t('If the money has left your account, check the number and send it again, or call the office.', 'अगर पैसे कट गए हैं तो नंबर जांचकर फिर भेजें, या ऑफ़िस को फ़ोन करें।')}
          </p>
        </div>
      </div>
      <PaymentFacts p={p} />
      <Sent p={p} />
      <div className="grid gap-2.5">
        {onTellAgain && !p.reversed && <Button size="l" full onClick={onTellAgain}>{t('Send the number again', 'नंबर फिर से भेजें')}</Button>}
        {helpdesk.phone && (
          <a href={`tel:+91${helpdesk.phone}`} className={buttonClass('slab', 'm', true)}>
            <PhoneCall size={20} weight="bold" aria-hidden />
            <span className="pt-[0.1em]">{t('Call the office', 'ऑफ़िस को फ़ोन करें')}</span>
          </a>
        )}
      </div>
    </div>
  )
}
