import { WarningCircle } from '@phosphor-icons/react'
import { cx } from '@/lib/cx'

/** Why money could not be sent or recorded. What is wrong with its number is said beside the number, and the rest beside the button. */
export interface Refusal {
  number: boolean
  words: string
}

/** The server answers in English. These are the answers somebody paying their bill can get. */
const HINDI: Record<string, string> = {
  'You have already told us about this payment. We are checking it.': 'यह भुगतान आप पहले ही बता चुके हैं। हम जांच रहे हैं।',
  'This payment is already on your account.': 'यह भुगतान आपके खाते में पहले से है।',
  'This reference has already been used. Check the number, or ask the office.': 'यह नंबर पहले इस्तेमाल हो चुका है। नंबर जांचें, या ऑफ़िस से पूछें।',
  'That is a lot of payments in one hour. Please wait a while, or call the office.': 'एक घंटे में बहुत सारे भुगतान हो गए। थोड़ी देर बाद कोशिश करें, या ऑफ़िस को फ़ोन करें।',
}

export function refusalOf(e: { message: string; data?: { code?: string } | null }, t: (en: string, hi: string) => string): Refusal {
  // Without data the server never answered. It may still have heard, so this asks to send it again and does not say that nothing was sent.
  if (!e.data) return { number: false, words: t('That did not go through. Check the signal and press again. What you typed is kept.', 'यह नहीं जा सका। नेटवर्क देखकर फिर दबाएं। आपका लिखा हुआ मिटेगा नहीं।') }
  return { number: e.data.code === 'CONFLICT', words: t(e.message, HINDI[e.message] ?? e.message) }
}

/** Beside the button, where the eye is when it did not work. */
export function Refused({ words, className }: { words: string; className?: string }) {
  return (
    <p role="alert" className={cx('flex items-start gap-2 font-[600] text-stop-text', className)}>
      <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
      {words}
    </p>
  )
}
