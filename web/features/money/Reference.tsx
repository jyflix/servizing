import { CheckCircle } from '@phosphor-icons/react'
import type { PaymentMethod } from '@shared/billing'
import { useWords } from '@/lib/i18n'
import { cx } from '@/lib/cx'
import { Field, Input } from '@/ui/Form'
import { readable, referenceName } from './words'

type Say = (en: string, hi: string) => string

/** What is still wrong with a reference, or null when the server will take it. The rules are the server's own. */
export function referenceProblem(method: PaymentMethod, value: string, t: Say): string | null {
  const v = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (method === 'cash') return null
  if (method === 'upi') {
    if (/[A-Z]/.test(v)) return t('A UPI reference has no letters. In PhonePe, use the one called UTR.', 'UPI रेफ़रेंस में अक्षर नहीं होते। PhonePe में UTR वाला नंबर लिखें।')
    if (v.length > 12) return t(`That has ${v.length} digits. A UPI reference has exactly 12.`, `इसमें ${v.length} अंक हैं। UPI रेफ़रेंस में ठीक 12 अंक होते हैं।`)
    return v.length === 12 ? null : t(`${12 - v.length} more digits`, `${12 - v.length} अंक और`)
  }
  if (method === 'cheque') return /\d{6}/.test(v) ? null : t('A cheque number has six digits.', 'चेक नंबर में छह अंक होते हैं।')
  const least = method === 'card' ? 4 : 6
  return v.length >= least && v.length <= 30 ? null : t(`At least ${least} letters or digits.`, `कम से कम ${least} अक्षर या अंक।`)
}

const where: Partial<Record<PaymentMethod, [string, string]>> = {
  upi: ['Open the payment in your app. Google Pay calls it UPI transaction ID, PhonePe calls it UTR, Paytm calls it UPI Ref No.', 'अपने ऐप में वह भुगतान खोलें। Google Pay में इसे UPI transaction ID, PhonePe में UTR और Paytm में UPI Ref No कहते हैं।'],
  bank: ['The bank shows it as UTR or reference number once the transfer is done.', 'ट्रांसफ़र होने पर बैंक इसे UTR या reference number के नाम से दिखाता है।'],
  cheque: ['The first six digits at the foot of the cheque.', 'चेक के नीचे के पहले छह अंक।'],
  card: ['It is printed on the card slip.', 'यह कार्ड की पर्ची पर छपा होता है।'],
}

/**
 * The number that proves a payment. It checks itself as it is typed: twelve lamps fill, one for each digit, and a pasted number of
 * the wrong kind is named rather than cut short.
 */
export function ReferenceInput({ method, value, onChange, error, autoFocus, brief }: { method: PaymentMethod; value: string; onChange: (v: string) => void; error?: string | null; autoFocus?: boolean; brief?: boolean }) {
  const { t } = useWords()
  const problem = referenceProblem(method, value, t)
  const upi = method === 'upi'
  const wrong = value && upi && !/more digits|अंक और/.test(problem ?? '') ? problem : null
  const digits = value.replace(/\D/g, '').length
  return (
    <div>
      <Field label={referenceName(method, t)} hint={brief ? (value && !upi && problem) || undefined : t(...(where[method] ?? ['', '']))} error={error ?? wrong}>
        <Input
          value={value}
          onChange={(e) => onChange(upi && /^[\d\s-]*$/.test(e.target.value) ? e.target.value.replace(/\D/g, '') : e.target.value.toUpperCase())}
          inputMode={upi || method === 'cheque' ? 'numeric' : 'text'}
          autoCapitalize="characters"
          autoComplete="off"
          autoFocus={autoFocus}
          spellCheck={false}
          className={cx('font-[700] t-num', upi && 'text-xl tracking-[0.09em]')}
          end={value && !problem && !error ? <CheckCircle size={26} weight="fill" className="mr-1.5 text-go-text" aria-label={t('Looks right', 'ठीक है')} /> : undefined}
        />
      </Field>
      {upi && !wrong && !error && (
        <div className="mt-2.5 flex items-center gap-3">
          <span className="flex flex-1 gap-2.5" aria-hidden>
            {[0, 4, 8].map((g) => (
              <span key={g} className="flex flex-1 gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors duration-100', digits > g + i ? (problem ? 'bg-enamel-text' : 'bg-go') : 'bg-slab-2')} />
                ))}
              </span>
            ))}
          </span>
          <span className={cx('min-w-24 text-right t-small', problem ? 'text-ink-3' : 'font-[640] text-go-text')} aria-live="polite">
            {problem ? (value ? problem : t('12 digits', '12 अंक')) : readable(value)}
          </span>
        </div>
      )}
    </div>
  )
}
