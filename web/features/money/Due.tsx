import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { rupees } from '@shared/money'
import { daysBetween } from '@shared/time'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { fade, spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Lamp } from '@/ui/Lamp'
import { Stamp } from '@/ui/Moments'
import { BigAmount } from './Amount'
import { toPayBy, type Part } from './toPay'
import { firstName, paidBy, readable, useDates, type MyBillsData, type Payment } from './words'

type Mood = 'due' | 'late' | 'checking' | 'clear'

/** Everything has been sent and the office is matching it. Paying again is the one thing nobody should do now. */
export const allBeingChecked = (d: Pick<MyBillsData, 'toPayPaise' | 'checkingPaise' | 'outstandingPaise'>): boolean => d.toPayPaise === 0 && d.outstandingPaise > 0 && d.checkingPaise > 0

/**
 * The figure is the page: what to pay now, by when, and one button. When the office confirms a payment while this is open, the
 * figure runs down to zero and the stamp lands on it.
 */
export function Due({ data: d, news, onPay, onReceipt }: { data: MyBillsData; news: Payment | null; /** Nothing for a child, who sees the bill and does not pay it. */ onPay?: () => void; onReceipt: (id: string) => void }) {
  const { t } = useWords()
  const { date } = useDates()
  const calm = useCalm()
  const parts = toPayBy(d)
  const now = parts[0]
  const mood: Mood = allBeingChecked(d) ? 'checking' : d.toPayPaise === 0 ? 'clear' : now && now.daysLate > 0 ? 'late' : 'due'
  const figure = mood === 'checking' ? d.checkingPaise : d.toPayPaise
  const newest = d.bills.find((b) => b.status !== 'void')
  const paid = mood === 'clear' && newest?.status === 'paid'
  // On an ordinary visit the stamp is already there. It only lands when the figure has just reached zero.
  const [stamp, setStamp] = useState<'still' | 'land' | null>(paid ? 'still' : null)
  const last = d.payments.find((p) => p.status === 'confirmed')
  const claim = d.claims[0]
  const many = d.claims.length > 1
  const open = now?.bills ?? 0
  const left = now ? daysBetween(d.today, now.dueOn) : 0
  const lateCharge = d.latePaise ? t(`${rupees(d.latePaise)} of it is the late charge, which stops the day you pay.`, `इसमें ${rupees(d.latePaise)} देरी का शुल्क है, जो भुगतान के दिन रुक जाएगा।`) : t('Pay soon to avoid a late charge.', 'देरी के शुल्क से बचने के लिए जल्दी भुगतान करें।')

  const label: Record<Mood, ReactNode> = {
    due: now && (parts.length > 1 ? t('To pay', 'भुगतान बाकी') : t(`To pay by ${date(now.dueOn)}`, `${date(now.dueOn)} तक भुगतान करें`)),
    late: parts.length > 1 ? t('To pay', 'भुगतान बाकी') : <span className="text-stop-text">{t('To pay now', 'अभी भुगतान करें')}</span>,
    checking: <span className="flex items-center gap-2 text-bay-text"><Lamp tone="bay" live />{many ? t(`The office is checking your ${d.claims.length} payments`, `ऑफिस आपके ${d.claims.length} भुगतान जांच रहा है`) : t('The office is checking your payment', 'ऑफिस आपका भुगतान जांच रहा है')}</span>,
    clear: t('Nothing to pay', 'कुछ बाकी नहीं'),
  }
  const inParts = <Parts parts={parts} today={d.today} lateCharge={lateCharge} />
  const sub: Record<Mood, ReactNode> = {
    due: parts.length > 1 ? inParts : [left === 0 ? t('That is today', 'आज आखिरी दिन है') : left === 1 ? t('That is tomorrow', 'कल आखिरी दिन है') : t(`${left} days left`, `${left} दिन बाकी`), open > 1 && t(`for ${open} bills`, `${open} बिल`)].filter(Boolean).join(', '),
    late: parts.length > 1 ? inParts : t(`${now?.daysLate} ${now?.daysLate === 1 ? 'day' : 'days'} late${open > 1 ? `, ${open} bills` : ''}. ${lateCharge}`, `${now?.daysLate} दिन की देरी${open > 1 ? `, ${open} बिल` : ''}। ${lateCharge}`),
    checking: claim && (
      <>
        {!many && <>{t(`Paid ${paidBy(claim.method, t)} on ${date(claim.paidOn)}`, `${date(claim.paidOn)} को ${paidBy(claim.method, t)} भुगतान`)}{claim.reference && <span className="t-num">, {readable(claim.reference)}</span>}{t('. ', '। ')}</>}
        {t('You need not do anything more, and please do not pay again.', 'अब आपको कुछ नहीं करना है। कृपया दोबारा भुगतान न करें।')}
      </>
    ),
    clear: news
      ? t(`${firstName(news.decidedBy) || 'The office'} confirmed ${rupees(news.amountPaise)} just now.`, `${firstName(news.decidedBy) || 'ऑफिस'} ने अभी ${rupees(news.amountPaise)} की पुष्टि की।`)
      : [last && t(`Last paid on ${date(last.paidOn)}.`, `पिछला भुगतान ${date(last.paidOn)}।`), d.advancePaise > 0 && t(`${rupees(d.advancePaise)} is your advance. It pays the next bill by itself.`, `${rupees(d.advancePaise)} एडवांस है। अगला बिल इसी से भर जाएगा।`)].filter(Boolean).join(' '),
  }

  return (
    <section aria-live="polite" className="pt-1">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={mood} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="text-[1.0625rem] font-[620]">
          {label[mood]}
        </motion.p>
      </AnimatePresence>
      <div className="mt-1.5">
        <BigAmount
          paise={figure}
          onSettled={() => setStamp(paid ? 'land' : null)}
          className={cx('transition-colors duration-200', (mood === 'checking' || mood === 'clear') && 'text-ink-3')}
          after={paid && stamp && <Stamp size="l" land={stamp === 'land'}>{t('Paid', 'चुकता')}</Stamp>}
        />
      </div>
      <div className="mt-2.5 max-w-[46ch] leading-snug text-ink-2">{sub[mood]}</div>
      <AnimatePresence initial={false} mode="popLayout">
        {(mood === 'due' || mood === 'late') && (
          <motion.div key="pay" exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }}>
            {onPay ? <Button size="xl" full className="mt-5" onClick={onPay}>{d.checkingPaise > 0 ? t('Pay the rest', 'बाकी भुगतान करें') : t('Pay', 'भुगतान करें')}</Button> : <p className="mt-3 text-ink-2">{t('A grown-up at home pays this.', 'यह घर के बड़े देते हैं।')}</p>}
          </motion.div>
        )}
        {mood === 'clear' && last && (
          <motion.div key="clear" initial={news ? { opacity: 0, y: 12 } : false} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.calm, delay: calm ? 0 : 1.5 }} className="mt-4 flex flex-wrap gap-2.5">
            <Button tone="line" onClick={() => onReceipt((news ?? last).id)}>{t('See the receipt', 'रसीद देखें')}</Button>
            {onPay && <Button tone="ghost" onClick={onPay}>{t('Pay in advance', 'एडवांस में दें')}</Button>}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

/** Two bills with a month between them: how much is wanted now, and how much can wait. */
function Parts({ parts, today, lateCharge }: { parts: readonly Part[]; today: string; lateCharge: string }) {
  const { t } = useWords()
  const { date } = useDates()
  return (
    <ul className="space-y-1">
      {parts.map((p) => {
        const left = daysBetween(today, p.dueOn)
        const soon = left === 0 ? t(', that is today', ', यानी आज') : left === 1 ? t(', that is tomorrow', ', यानी कल') : ''
        return (
          <li key={p.dueOn}>
            <b className={cx('font-[700] t-num', p.daysLate > 0 ? 'text-stop-text' : 'text-ink')}>{rupees(p.paise)}</b>{' '}
            {p.daysLate > 0 ? <>{t(`now, ${p.daysLate} ${p.daysLate === 1 ? 'day' : 'days'} late.`, `अभी, ${p.daysLate} दिन की देरी।`)} {lateCharge}</> : t(`by ${date(p.dueOn)}${soon}`, `${date(p.dueOn)} तक${soon}`)}
          </li>
        )
      })}
    </ul>
  )
}
