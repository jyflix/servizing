import { PhoneCall, WifiSlash } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect } from 'react'
import type { MeData } from '@/app/me'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { session } from '@/lib/session'
import { spring } from '@/motion/tokens'
import { Spinner } from '@/ui/Button'
import { numberHi } from './words'

export interface HelpLine {
  label: string
  phone: string
}
/** The gate is one tap away for everybody except the guard, who answers there. */
export const helpLines = (me: Pick<MeData, 'active' | 'society'>): HelpLine[] =>
  me.society ? [...(me.society.gatePhone && me.active?.role !== 'guard' ? [{ label: 'Main gate', phone: me.society.gatePhone }] : []), ...me.society.emergency].slice(0, 4) : []

/** They are kept on the phone: whoever opens the app without a signal can still be told whom to phone. */
const SHELF = 'help-lines'
export function useKeptHelpLines(me: MeData | undefined): void {
  const text = me?.society ? JSON.stringify(helpLines(me)) : null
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
 * No signal, and somebody needs help. The one thing that must not happen is that they wait for people who know nothing about it, so
 * this says so first and puts the numbers that need no internet under the thumb. The phone keeps trying meanwhile, see `calling.ts`.
 */
export function NotSent({ why, lines, onStop }: { why: string; lines: HelpLine[]; onStop: () => void }) {
  const { t } = useWords()
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.calm} className="flex flex-1 flex-col items-center justify-between gap-5 px-6 pb-6 pt-1 text-center">
      <div className="flex flex-col items-center" role="alert">
        <span className="grid size-[min(6rem,11dvh)] place-items-center rounded-full bg-white text-[#a92414]"><WifiSlash weight="bold" className="size-[54%]" aria-hidden /></span>
        <h1 className="mt-4 t-display">{t('Nobody has been told yet', 'अभी किसी को खबर नहीं गई')}</h1>
        <p className="mt-3 max-w-[30ch] text-lg text-white/90">{why || t('There is no connection.', 'नेटवर्क नहीं है।')} {lines.length > 0 && t('Call one of these now.', 'अभी फ़ोन करें।')}</p>
      </div>
      <Numbers large lines={lines} />
      <div className="w-full max-w-md space-y-3">
        <p className="flex min-h-7 items-center justify-center gap-2.5 text-lg font-[620]" role="status"><Spinner size={22} />{t('We keep trying as well', 'हम भी भेजने की कोशिश कर रहे हैं')}</p>
        <button type="button" onClick={onStop} className="min-h-14 w-full rounded-2xl bg-white/15 font-[660]">{t('I am safe now', 'मैं अब ठीक हूं')}</button>
      </div>
    </motion.div>
  )
}

/** The numbers to call. `large` is for when they are the only way left. */
export function Numbers({ lines, large }: { lines: HelpLine[]; large?: boolean }) {
  const { t } = useWords()
  return (
    <div className="grid w-full max-w-md gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(large ? 2 : 4, Math.max(1, lines.length))}, minmax(0, 1fr))` }}>
      {lines.map((n) => (
        <a key={n.label + n.phone} href={`tel:${n.phone}`} className={large ? 'flex min-h-20 items-center gap-2.5 rounded-2xl bg-white px-3 text-left text-[#a92414] active:scale-[0.98]' : 'flex flex-col items-center rounded-2xl bg-black/20 px-1 py-3 text-center active:bg-black/35'}>
          <PhoneCall size={large ? 28 : 20} weight="fill" className="shrink-0" aria-hidden />
          <span className={cx('min-w-0 leading-tight', !large && 'mt-1 flex flex-1 flex-col justify-between')}>
            <span className={cx('block [overflow-wrap:anywhere]', large ? 'text-lg font-[720] [font-stretch:92%]' : 't-small [font-stretch:92%]')}>{t(n.label, numberHi(n.label))}</span>
            <span className={cx('block text-[0.9375rem] font-[720] t-num', large && 'text-[#14201a]')}>{n.phone.length > 5 ? t('Call', 'फ़ोन') : n.phone}</span>
          </span>
        </a>
      ))}
    </div>
  )
}
