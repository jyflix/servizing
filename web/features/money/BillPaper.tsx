import type { CSSProperties, ReactNode } from 'react'
import { count, rupees, rupeesInWords } from '@shared/money'
import { useWords } from '@/lib/i18n'
import { cx } from '@/lib/cx'
import { Stamp } from '@/ui/Moments'
import { hindiInWords } from './hindiNumbers'
import { Letterhead, MadeByComputer, Paper } from './Paper'
import { lateBasis, lineBasis, lineLabel, paidBy, readable, useDates, type Invoice } from './words'

/**
 * One bill as the office would print it. Every amount says how it was reached, and every payment says when it came and
 * which receipt it has, so there is nothing left to ring up about.
 */
export function BillPaper({ bill: b, onReceipt, morph }: { bill: Invoice; onReceipt?: (paymentId: string) => void; morph?: CSSProperties }) {
  const { t, lang } = useWords()
  const { date, bill: named } = useDates()
  const late = b.late.filter((s) => s.amountPaise > 0)
  const void_ = b.status === 'void'
  return (
    <div className="@container">
    <Paper className="relative px-5 pb-7 pt-7 @lg:px-9 @2xl:px-11 @2xl:pt-9">
      <Letterhead society={b.society} unit={b.unit} what={t('Maintenance bill', 'रखरखाव का बिल')} />
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="w-fit t-title" style={morph}>{named(b)}</h2>
          <p className="mt-1 t-label text-ink-2 t-num">{t('Bill', 'बिल')} {b.number}</p>
        </div>
        {b.status === 'paid' && <Stamp land={false} className="mr-1 mt-1">{t('Paid', 'चुकता')}</Stamp>}
        {void_ && <Stamp tone="stop" land={false} className="mr-1 mt-1">{t('Cancelled', 'रद्द')}</Stamp>}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3.5 @2xl:grid-cols-4">
        {(
          [
            [t('Billed to', 'किसके नाम'), b.billedTo ?? b.unit],
            [t('Flat', 'फ्लैट'), [b.flat.layout, b.flat.areaSqft && t(`${count(b.flat.areaSqft)} sq ft`, `${count(b.flat.areaSqft)} वर्ग फुट`)].filter(Boolean).join(', ')],
            [t('Sent on', 'भेजा गया'), date(b.issuedOn, { year: true })],
            [t('Pay by', 'अंतिम तारीख'), date(b.dueOn, { year: true })],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="t-small text-ink-3">{k}</dt>
            <dd className="m-0 mt-0.5 font-[640] leading-snug [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
      </dl>

      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-ink/80 text-left t-small text-ink-3">
            <th className="pb-2 pr-4 font-[600]">{t('What for', 'किस लिए')}</th>
            <th className="hidden pb-2 pr-4 font-[600] @2xl:table-cell">{t('How it was worked out', 'हिसाब')}</th>
            <th className="pb-2 text-right font-[600]">{t('Amount', 'रकम')}</th>
          </tr>
        </thead>
        <tbody className={cx(void_ && 'text-ink-3 line-through decoration-1')}>
          {b.lines.map((l) => (
            <tr key={l.key} className="border-b border-line align-top">
              <td className="py-2.5 pr-4">
                <span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{lineLabel(l, t)}</span>
                <span className="mt-0.5 block t-small text-ink-2 @2xl:hidden">{lineBasis(l.basis, t)}</span>
              </td>
              <td className="hidden py-2.5 pr-4 text-ink-2 @2xl:table-cell">{lineBasis(l.basis, t)}</td>
              <td className="whitespace-nowrap py-2.5 text-right font-[600] t-num">{rupees(l.amountPaise)}</td>
            </tr>
          ))}
          {b.gstBasis && (
            <tr className="border-b border-line align-top">
              <td className="py-2.5 pr-4">
                <span className="block font-[600] leading-snug">GST</span>
                <span className="mt-0.5 block t-small text-ink-2 @2xl:hidden">{lineBasis(b.gstBasis, t)}</span>
              </td>
              <td className="hidden py-2.5 pr-4 text-ink-2 @2xl:table-cell">{lineBasis(b.gstBasis, t)}</td>
              <td className="whitespace-nowrap py-2.5 text-right font-[600] t-num">{rupees(b.gstPaise)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <div className={cx('flex items-baseline justify-between gap-4 border-b-2 border-ink/80 py-3', void_ && 'text-ink-3 line-through decoration-1')}>
        <span className="t-heading">{t('This bill', 'कुल बिल')}</span>
        <span className="text-2xl t-figure t-num">{rupees(b.totalPaise)}</span>
      </div>
      <p className="mt-2 t-small text-ink-2">{lang === 'hi' ? hindiInWords(b.totalPaise) : rupeesInWords(b.totalPaise)}</p>

      {late.length > 0 && (
        <Block title={t('Late charge', 'देरी का शुल्क')} sub={t(`The bill was not fully paid by ${date(b.dueOn)}. This stops the day it is paid.`, `${date(b.dueOn)} तक पूरा भुगतान नहीं हुआ। भुगतान के दिन से यह रुक जाता है।`)}>
          {late.map((s) => (
            <Line key={s.from} title={t(`${date(s.from)} to ${date(s.to)}`, `${date(s.from)} से ${date(s.to)}`)} sub={lateBasis(s.basis, t)} amount={rupees(s.amountPaise)} />
          ))}
        </Block>
      )}

      {b.payments.length > 0 && (
        <Block title={t('What was paid', 'क्या भुगतान हुआ')}>
          {b.payments.map((p) => (
            <Line
              key={p.paymentId}
              title={`${date(p.paidOn)}, ${p.fromAdvance ? t('from the advance', 'एडवांस से') : paidBy(p.method, t)}`}
              sub={
                <>
                  {p.reference && <span className="mr-3 t-num">{readable(p.reference)}</span>}
                  {p.receiptNo &&
                    (onReceipt ? (
                      <button type="button" onClick={() => onReceipt(p.paymentId)} className="whitespace-nowrap py-1 font-[640] text-enamel-text underline decoration-1 underline-offset-[3px] print:no-underline">
                        {t('Receipt', 'रसीद')} {p.receiptNo}
                      </button>
                    ) : (
                      <span>{t('Receipt', 'रसीद')} {p.receiptNo}</span>
                    ))}
                  {p.toInterestPaise ? <span className="block">{t(`${rupees(p.toInterestPaise)} of it went to the late charge`, `इसमें से ${rupees(p.toInterestPaise)} देरी के शुल्क में गए`)}</span> : null}
                </>
              }
              amount={rupees(p.amountPaise)}
              good
            />
          ))}
        </Block>
      )}

      {!void_ && (
        <div className="mt-6 flex items-baseline justify-between gap-4 rounded-xl bg-slab/70 px-4 py-3.5 print:border print:border-line">
          <span className="font-[660]">{b.outstandingPaise > 0 ? t('Left to pay', 'बाकी') : t('Nothing left to pay', 'कुछ बाकी नहीं')}</span>
          <span className={cx('text-xl t-figure t-num', b.outstandingPaise > 0 && b.daysLate > 0 && 'text-stop-text')}>{rupees(b.outstandingPaise)}</span>
        </div>
      )}
      <div className="mt-5">
        <MadeByComputer />
      </div>
    </Paper>
    </div>
  )
}

function Block({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="t-heading">{title}</h3>
      {sub && <p className="mt-1 t-small text-ink-2">{sub}</p>}
      <ul className="mt-1.5">{children}</ul>
    </section>
  )
}
const Line = ({ title, sub, amount, good }: { title: string; sub?: ReactNode; amount: string; good?: boolean }) => (
  <li className="flex items-start justify-between gap-4 border-b border-line py-2.5">
    <span className="min-w-0">
      <span className="block font-[600] leading-snug">{title}</span>
      {sub && <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{sub}</span>}
    </span>
    <span className={cx('shrink-0 font-[640] t-num', good && 'text-go-text')}>{amount}</span>
  </li>
)
