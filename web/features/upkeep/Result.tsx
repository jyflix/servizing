import { ArrowRight, CellSignalSlash, WarningCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { daysBetween, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { useCalm } from '@/lib/hooks'
import { useGo } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { ToComplaint } from './Record'
import { InspectionTag, Room } from './Room'
import { isAsked, nameOf, useUpkeepWords, whereOf, type Outcome } from './words'
import { walkOf } from './walk'

/** Long enough to see the lamp still waiting, short enough not to wait for it. */
const HOLD = 420

/**
 * The check is in. A clean one turns the lamp of the machine from amber to green, and the tag that hangs beside it says when somebody
 * comes again. One that found something says where that went.
 */
export function Result({ outcome: o, onLeave }: { outcome: Outcome; onLeave: () => void }) {
  const words = useUpkeepWords()
  const { t, date, due } = words
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const go = useGo()
  const calm = useCalm()
  const clean = !o.problems.length
  const [turned, setTurned] = useState(calm)
  useEffect(() => {
    const timer = setTimeout(() => {
      setTurned(true)
      haptic(clean ? 'yes' : 'warn')
      if (clean) sound.yes()
    }, calm ? 0 : HOLD)
    return () => clearTimeout(timer)
  }, [clean, calm])
  const mine = useQuery(api.assets.myWork.queryOptions(undefined, { enabled: me.can('upkeep.work') }))
  const next = walkOf((mine.data?.items ?? []).filter((x) => x.id !== o.id && isAsked(x)))[0]?.list[0]
  const run = useAct(api.assets.setStatus.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: t('Marked as running', 'चालू लिख दिया') })
  // The lamp of the check is green, but the machine keeps the state somebody gave it until a supervisor changes that.
  const still = clean && (o.assetStatus === 'attention' || o.assetStatus === 'down')
  return (
    <div className="flex flex-1 flex-col" role="status">
      <Room kind={o.kind} height={clean ? 'clamp(16.25rem, 38dvh, 20rem)' : '13.5rem'} className="shrink-0 rounded-card" lamp={{ tone: !turned ? 'off' : clean ? 'go' : 'stop', flash: turned && !calm, large: clean }} code={clean ? null : o.assetCode}>
        {clean && turned && o.nextOn && <NextTag on={o.nextOn} />}
      </Room>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={turned ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }} transition={spring.calm} className="flex flex-1 flex-col pt-5">
        <h2 className="t-display">{clean ? t('All is well', 'सब ठीक है') : t('Reported', 'खबर भेज दी')}</h2>
        <p className="mt-1.5 text-lg text-ink-2">{nameOf(o, words)}{o.asset && `, ${whereOf(o, words)}`}</p>
        {o.nextOn && <p className="mt-1 text-lg">{t('Next check', 'अगली जांच')} <b className="font-[700]">{date(o.nextOn)}</b>, {due(daysBetween(istDay(), o.nextOn))}</p>}
        {!clean && (
          <ul className="mt-4 space-y-1.5">
            {o.problems.map((p) => <li key={p} className="flex items-start gap-2.5 font-[620] leading-snug text-stop-text"><WarningCircle size={22} weight="fill" className="shrink-0" aria-hidden />{words.problem(p)}</li>)}
          </ul>
        )}
        {o.ticket && <ToComplaint ticket={o.ticket} className="mt-5">{t('is with the supervisor now', 'सुपरवाइज़र के पास पहुंच गई')}</ToComplaint>}
        {still && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-bay-soft p-4 text-bay-text">
            <p className="min-w-0 flex-1 font-[600]">{o.assetStatus === 'down' ? t('The machine is still marked as not working.', 'मशीन अब भी "बंद" लिखी है।') : t('The machine is still marked as needing attention.', 'मशीन पर अब भी "ध्यान देना है" लिखा है।')} {!me.can('asset.manage') && t('Your supervisor changes that.', 'इसे सुपरवाइज़र बदलेंगे।')}</p>
            {me.can('asset.manage') && !run.last && <Button size="s" tone="go" busy={run.busy} onClick={() => o.assetId && void run.run({ assetId: o.assetId, status: 'running', note: '' })}>{t('Mark as running', 'चालू लिखें')}</Button>}
          </div>
        )}
        <div className="mt-auto space-y-2.5 pt-6">
          {next && (
            <Button size="xl" full after={ArrowRight} className="!justify-between !py-3 !text-left" onClick={() => { onLeave(); go(`${base}/upkeep/${next.id}`, 'push', { replace: true }) }}>
              <span className="block text-[0.9375rem] font-[600] opacity-85">{t('Next', 'आगे')}{next.place && `, ${words.place(next.place)}`}</span>
              <span className="block leading-tight">{nameOf(next, words)}</span>
            </Button>
          )}
          <Button size={next ? 'l' : 'xl'} tone={next ? 'slab' : 'enamel'} full onClick={() => { onLeave(); go(`${base}/upkeep`, 'pop') }}>{next ? t('Back to the list', 'सूची पर वापस') : t('Done', 'हो गया')}</Button>
        </div>
      </motion.div>
    </div>
  )
}

/** When somebody comes again, written on the tag the way it is written on a real one: the day large, and nothing else. */
function NextTag({ on }: { on: string }) {
  const { t, date } = useUpkeepWords()
  const [weekday = '', rest = ''] = date(on).split(', ')
  const [n, month] = rest.split(' ')
  return (
    <InspectionTag>
      <span className="block text-[0.8125rem] font-[600] leading-tight">{t('Next', 'अगली')}</span>
      <span className="block text-[2.125rem] font-[800] leading-[1.05] t-num">{n}</span>
      <span className="block text-[0.9375rem] font-[680] leading-tight">{month}, {weekday}</span>
    </InspectionTag>
  )
}

/** Handed in, or handed back, without a signal. It is safe, and it goes by itself. */
export function Kept({ name, back, busy, loose, onLeave, onAgain }: { name: string; back: boolean; /** It is on its way this very moment. */ busy: boolean; /** The phone had no room for it. */ loose: boolean; onLeave: () => void; /** The door has been opened after all, before anybody was told. */ onAgain: () => void }) {
  const { t } = useUpkeepWords()
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center" role="status">
      <span className="grid size-24 place-items-center rounded-[34%] bg-bay-soft text-bay-text"><CellSignalSlash size={52} weight="duotone" aria-hidden /></span>
      <div>
        <h2 className="t-title">{loose ? t('Keep the app open', 'ऐप खुला रखें') : t('Kept on this phone', 'फ़ोन में सुरक्षित है')}</h2>
        <p className="mx-auto mt-2 max-w-[30ch] text-lg text-ink-2">{back ? t(`There is no signal here. Your supervisor will hear about ${name} as soon as there is.`, `यहां नेटवर्क नहीं है। ${name} की खबर नेटवर्क आते ही सुपरवाइज़र को अपने आप चली जाएगी।`) : t(`There is no signal here. The check of ${name} goes in by itself as soon as there is.`, `यहां नेटवर्क नहीं है। ${name} की जांच नेटवर्क आते ही अपने आप चली जाएगी।`)} {loose && t('This phone is full, so please do not close the app before that.', 'फ़ोन भरा है, इसलिए तब तक ऐप बंद न करें।')}</p>
      </div>
      <div className="w-full space-y-2.5">
        <Button size="xl" full onClick={onLeave}>{t('Carry on', 'आगे बढ़ें')}</Button>
        {back && <Button size="l" tone="slab" full disabled={busy} onClick={onAgain}>{t('I can do it after all', 'अब हो सकती है')}</Button>}
      </div>
    </div>
  )
}
