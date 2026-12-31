import { PaperPlaneRight, PhoneCall, Siren } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useMe, useSociety } from '@/app/me'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Spinner } from '@/ui/Button'
import { BackButton } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import type { Spot } from './DraftSlip'
import { placeHi } from '@/features/gate/placeWords'
import type { Problem } from './raise'
import { safety } from './words'

/**
 * For the few problems that cannot wait. Nothing to fill in: ringing the office also sends the complaint, so the help is on
 * its way whichever of the two people think of first.
 */
export function Urgent({ spot, problem, busy, onSend, back }: { spot: Spot; problem: Problem; busy: boolean; onSend: () => void; back: string }) {
  const { t } = useWords()
  const me = useMe()
  const society = useSociety()
  const inside = me.active.role !== 'resident'
  const numbers = [
    { label: t('Call the office', 'ऑफिस को फ़ोन करें'), phone: society.helpdesk.phone },
    ...(me.active.role === 'guard' ? [] : [{ label: t('Call the main gate', 'मेन गेट को फ़ोन करें'), phone: society.gatePhone }]),
  ].filter((n) => n.phone)
  const tips = safety[`${problem.category.id}.${problem.sub.id}`] ?? []
  return (
    <motion.div initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={spring.calm} className="scheme-dark -mb-[calc(var(--tabbar)+0.5rem)] flex min-h-dvh flex-col bg-[#7c1509] pb-[calc(var(--tabbar)+1rem)] text-white min-[900px]:-mb-10 min-[900px]:pb-8">
      <header className="px-4 pt-[calc(0.75rem+var(--safe-top))] [&_button:hover]:bg-white/15 [&_button]:text-white"><BackButton to={back} /></header>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-6">
        <Siren size={64} weight="fill" className="mt-2" aria-hidden />
        <h1 className="mt-3 t-display">{t(problem.sub.en, problem.sub.hi)}</h1>
        <p className="mt-3 text-lg font-[600]">{spot.unit ? <Plate label={spot.unit} size="l" /> : t(spot.place, placeHi(spot.place))}</p>
        {tips.length > 0 && (
          <ul className="mt-6 space-y-2.5 border-l-4 border-white/40 pl-4 text-lg font-[560] leading-snug">
            {tips.map((x) => <li key={x.en}>{t(x.en, x.hi)}</li>)}
          </ul>
        )}
        <div className="mt-auto space-y-3 pt-8">
          {numbers.map((n, i) => (
            <a key={n.phone} href={`tel:+91${n.phone}`} onClick={onSend} className={cx('flex w-full items-center justify-center gap-3 rounded-[1.25rem] text-center font-[740] active:scale-[0.985]', i === 0 ? 'min-h-[4.75rem] bg-white text-xl text-[#a92414]' : 'min-h-14 bg-white/15 text-lg')}>
              <PhoneCall size={i === 0 ? 30 : 24} weight="fill" aria-hidden />
              {n.label}
            </a>
          ))}
          <button type="button" disabled={busy} onClick={onSend} className={cx('flex w-full items-center justify-center gap-3 rounded-[1.25rem] font-[720] active:scale-[0.985] disabled:opacity-70', numbers.length ? 'min-h-14 bg-white/15 text-lg' : 'min-h-[4.75rem] bg-white text-xl text-[#a92414]')}>
            {busy ? <Spinner size={24} /> : <PaperPlaneRight size={24} weight="fill" aria-hidden />}
            {t('Send without calling', 'बिना फ़ोन किए भेजें')}
          </button>
          <p className="pt-1 text-center t-label text-white/80">{inside ? t('Everyone on duty who can help is told at once.', 'ड्यूटी पर जो मदद कर सकते हैं, सबको तुरंत खबर जाएगी।') : t('Calling also sends it. Everyone on duty who can help is told at once.', 'फ़ोन करने से शिकायत भी चली जाएगी। ड्यूटी पर सबको तुरंत खबर मिलेगी।')}</p>
        </div>
      </div>
    </motion.div>
  )
}
