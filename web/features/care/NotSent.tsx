import { PhoneCall, WifiSlash } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useState, type ComponentProps } from 'react'
import { fmtPhone } from '@shared/format'
import { placeHi } from '@shared/placeWords'
import { helpLines, type HelpLine } from '@shared/settings'
import type { MeData } from '@/app/me'
import type { Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { fit } from '@/lib/fit'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { session } from '@/lib/session'
import { spring } from '@/motion/tokens'
import { Spinner } from '@/ui/Button'
import { Confirm } from '@/ui/Sheet'
import { useMissed } from './calling'
import { numberHi } from './words'

/** Whom to phone in the society the app is on. */
export const linesOf = (me: Pick<MeData, 'active' | 'society'>): HelpLine[] => (me.society ? helpLines(me.society, me.active?.role) : [])

/** They are kept on the phone: whoever opens the app without a signal can still be told whom to phone. */
const SHELF = 'help-lines'
export function useKeptHelpLines(me: MeData | undefined): void {
  const text = me?.society ? JSON.stringify(linesOf(me)) : null
  useEffect(() => {
    if (!text || session.framed) return
    try {
      localStorage.setItem(SHELF, text)
    } catch {
      /* storage is blocked */
    }
  }, [text])
}
export function keptHelpLines(): HelpLine[] {
  try {
    return session.framed ? [] : (JSON.parse(localStorage.getItem(SHELF) ?? '[]') as HelpLine[])
  } catch {
    return []
  }
}
export function forgetHelpLines(): void {
  try {
    localStorage.removeItem(SHELF)
  } catch {
    /* storage is blocked */
  }
}

/**
 * For a page on which nothing else works: whom to phone, and the truth about a call for help that never got out. There is no button to
 * press for help there, and somebody may be standing in front of it who needs just that.
 */
export function KeptNumbers({ className }: { className?: string }) {
  const { t, time } = useWords()
  const [lines] = useState(keptHelpLines)
  const missed = useMissed()
  if (!lines.length && !missed) return null
  return (
    <div className={cx('w-full max-w-sm', className)}>
      {missed && <p className="mb-3 font-[640] text-stop-text" role="alert">{t(`Your SOS of ${time(missed)} was not sent. Nobody was told.`, `${time(missed)} का आपका SOS नहीं भेजा गया। किसी को खबर नहीं गई।`)}</p>}
      {lines.length > 0 && <p className="mb-2.5 t-label text-ink-2">{t('Need help now? Phone them.', 'अभी मदद चाहिए? फ़ोन करें।')}</p>}
      <div className="grid grid-cols-2 gap-2">
        {lines.map((n) => (
          <a key={n.label + n.phone} href={`tel:${n.phone}`} className="flex min-h-14 items-center gap-2.5 rounded-control bg-slab px-3 py-2 text-left font-[640] leading-tight active:scale-[0.985]">
            <PhoneCall size={20} weight="fill" className="shrink-0 text-stop-text" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{t(n.label, numberHi(n.label))}<span className="block t-small text-ink-2 t-num">{fmtPhone(n.phone)}</span></span>
          </a>
        ))}
      </div>
    </div>
  )
}

/**
 * No signal, and somebody needs help. The one thing that must not happen is that they wait for people who know nothing about it, so
 * this says so first and puts the numbers that need no internet under the thumb. The phone keeps trying meanwhile, see `calling.ts`.
 */
export function NotSent({ why, lines, before, onStop }: {
  why: string
  lines: HelpLine[]
  /** What they had called for before this, and everybody knows of: it still stands, but if they have `moved` since it sends people to the wrong place. */
  before?: { alert: Out['care']['mySos']['open'][number]; moved: boolean }
  onStop: () => void
}) {
  const { t } = useWords()
  const first = before?.alert
  // The number of a flat stays on one line, hyphen and all.
  const place = first && [first.unit, first.unitId ? first.unit : placeHi(first.unit)].map((p) => p.replaceAll('-', '-\u2060'))
  const [title, line] = !place
    ? [t('Nobody has been told yet', 'अभी किसी को खबर नहीं गई'), t('Call one of these now.', 'अभी फ़ोन करें।')]
    : before!.moved
      ? [t(`They only know of ${place[0]}`, `सबको सिर्फ़ ${place[1]} पता है`), t('Where you are now has not got through. Tell them by phone.', 'आप अब जहां हैं, वह खबर नहीं पहुंची। फ़ोन करके बताएं।')]
      : [t('They have not been told again yet', 'दोबारा खबर अभी नहीं गई'), t('Your first alert still stands. Phone one of these as well.', 'आपका पहला अलर्ट चालू है। इनमें से किसी को फ़ोन भी करें।')]
  // Whoever is on the way is the first who has to know.
  const all = first?.ackPhone ? [{ label: first.ackBy!.split(' ')[0]!, phone: first.ackPhone }, ...lines] : lines
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.calm} className="flex flex-1 flex-col items-center justify-between gap-4 px-6 pb-5 text-center">
      {/* Beside the way back, not below it: on a short phone every number has to be in sight. */}
      <div className="-mt-7 flex flex-col items-center" role="alert">
        <span className="grid size-[min(6rem,9.5dvh)] place-items-center rounded-full bg-white text-[#a92414]"><WifiSlash weight="bold" className="size-[54%]" aria-hidden /></span>
        <h1 className="mt-[min(1rem,2dvh)] t-display">{title}</h1>
        <p className="mt-[min(0.75rem,1.5dvh)] max-w-[32ch] text-balance text-lg leading-snug text-white/90">{why || t('There is no connection.', 'नेटवर्क नहीं है।')} {all.length > 0 && line}</p>
      </div>
      <Numbers large lines={all} />
      <div className="w-full max-w-md space-y-2.5">
        <p className="flex min-h-7 items-center justify-center gap-2.5 text-lg font-[620]" role="status"><Spinner size={22} />{t('We keep trying as well', 'हम भी भेजने की कोशिश कर रहे हैं')}</p>
        <button type="button" onClick={onStop} className="min-h-14 w-full rounded-2xl bg-white/15 font-[660]">{t('I am safe now', 'मैं अब ठीक हूं')}</button>
      </div>
    </motion.div>
  )
}

/** The numbers to call. `large` is for when they are the only way left. */
export function Numbers({ lines, large }: { lines: HelpLine[]; large?: boolean }) {
  const { t } = useWords()
  // A computer calls nobody, so there the number has to be read and typed into a phone.
  const wide = useWide()
  const shown = large ? lines : lines.slice(0, 4)
  return (
    <div className="@container w-full max-w-md">
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(large ? 2 : 4, Math.max(1, shown.length))}, minmax(0, 1fr))` }}>
        {shown.map((n) => (
          <a key={n.label + n.phone} href={`tel:${n.phone}`} className={large ? 'flex min-h-[3.875rem] items-center gap-2 rounded-2xl bg-white py-1.5 pl-2.5 pr-1.5 text-left text-[#a92414] active:scale-[0.98]' : 'flex flex-col items-center rounded-2xl bg-black/20 px-1 py-3 text-center active:bg-black/35'}>
            {/* On a small phone with large letters the words and the number need its place. */}
            <PhoneCall size={large ? 24 : 20} weight="fill" className={cx('shrink-0', large && 'hidden @min-[18rem]:block')} aria-hidden />
            <span className={cx('@container min-w-0 leading-tight', large ? 'flex-1' : 'mt-1 flex w-full flex-1 flex-col justify-between')}>
              <span className={cx('block [font-stretch:92%] [overflow-wrap:anywhere]', large ? 'font-[720]' : 'font-[500]')} style={fit(t(n.label, numberHi(n.label)), large ? 1.125 : 0.8125, 1.8)}>{t(n.label, numberHi(n.label))}</span>
              <span className={cx('block font-[720] t-num', large ? 'whitespace-nowrap text-[0.9375rem] text-[#14201a] [font-stretch:90%]' : wide ? 'text-sm' : 'text-[0.9375rem]')}>{large || wide || n.phone.length <= 5 ? fmtPhone(n.phone) : t('Call', 'फ़ोन')}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  )
}

/** A call for help that is still on its way ends with the session, so whoever signs out in the middle of one is asked. */
export function StillUnsent(p: Pick<ComponentProps<typeof Confirm>, 'open' | 'onClose' | 'onYes' | 'busy'>) {
  const { t } = useWords()
  return <Confirm {...p} title={t('Your SOS has not been sent yet', 'आपका SOS अभी नहीं भेजा गया')} body={t('If you sign out, this phone stops trying and nobody is told.', 'साइन आउट करने पर यह फ़ोन कोशिश बंद कर देगा और किसी को खबर नहीं जाएगी।')} yes={t('Sign out all the same', 'फिर भी साइन आउट करें')} />
}
