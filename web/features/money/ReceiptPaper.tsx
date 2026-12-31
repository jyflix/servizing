import { rupees } from '@shared/money'
import { useWords } from '@/lib/i18n'
import { Stamp } from '@/ui/Moments'
import { hindiInWords } from './hindiNumbers'
import { Letterhead, Paper, Written } from './Paper'
import { methodName, readable, useDates, type Receipt } from './words'

/** A receipt in the words every Indian receipt book has used for a hundred years, filled in. */
export function ReceiptPaper({ receipt: r, landing }: { receipt: Receipt; landing?: boolean }) {
  const { t, lang } = useWords()
  const { date, bill } = useDates()
  return (
    <Paper torn="both" className="relative px-5 pb-8 pt-7 sm:px-8">
      <Letterhead society={r.society} unit={r.unit} what={t('Receipt', 'रसीद')} />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 pt-3.5 t-label">
        <span className="t-num">{t('No.', 'नं.')} <b className="font-[700]">{r.receiptNo}</b></span>
        <span>{date(r.paidOn, { year: true })}</span>
      </div>
      <div className="mt-1.5">
        <Written label={t('Received with thanks from', 'धन्यवाद सहित प्राप्त, श्री/श्रीमती')} strong>{r.from}</Written>
        <Written label={t('the sum of', 'रकम')}>{lang === 'hi' ? hindiInWords(r.amountPaise) : r.inWords}</Written>
        <Written label={t('by', 'किस तरह')}>
          {methodName(r.method, t)}
          {r.reference && <span className="ml-2 font-[560] text-ink-2 t-num">{readable(r.reference)}</span>}
        </Written>
        <Written label={t('towards', 'किस लिए')}>
          <span className="block space-y-1">
            {r.appliedTo.map((a) => (
              <span key={a.invoiceId} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">{bill(a)} <span className="whitespace-nowrap font-[500] text-ink-3 t-small t-num">{a.number}</span></span>
                <span className="shrink-0 whitespace-nowrap t-num">{rupees(a.amountPaise)}</span>
              </span>
            ))}
            {r.advancePaise > 0 && (
              <span className="flex items-baseline justify-between gap-3">
                <span>{t('Advance for the bills to come', 'आगे के बिलों के लिए एडवांस')}</span>
                <span className="shrink-0 whitespace-nowrap t-num">{rupees(r.advancePaise)}</span>
              </span>
            )}
          </span>
        </Written>
        {r.note && <Written label={t('Note', 'नोट')}>{r.note}</Written>}
      </div>
      <div className="mt-5 flex items-center justify-between gap-4">
        <span className="rounded-lg px-3.5 pb-2 pt-2.5 text-[1.75rem] t-figure shadow-[inset_0_0_0_2px_var(--ink)] t-num">{rupees(r.amountPaise)}</span>
        <Stamp land={landing ?? false} className="mr-2">{t('Paid', 'चुकता')}</Stamp>
      </div>
      {r.confirmedBy && r.confirmedAt && (
        <p className="mt-4 t-small text-ink-3">{t(`Confirmed by ${r.confirmedBy}, ${date(r.confirmedAt)}. Made by computer, so it carries no signature.`, `${r.confirmedBy} ने ${date(r.confirmedAt)} को पुष्टि की। कंप्यूटर से बनी है, इसलिए हस्ताक्षर नहीं हैं।`)}</p>
      )}
    </Paper>
  )
}
