import { MapPin } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { placeHi } from '@shared/placeWords'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Plate } from '@/ui/Plate'
import { CategoryIcon } from './face'
import type { Promise_ } from './promise'
import type { Problem } from './raise'
import { Paper } from './Slip'

export interface Spot {
  unit?: string
  place: string
}

const line = (key: string, node: ReactNode) => (
  <motion.div key={key} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={spring.base}>
    {node}
  </motion.div>
)

/** The slip so far, on a phone: one line per answer, each of them a way back to its question. */
export function SlipSoFar({ spot, category, sub, onWhere, onWhat }: { spot: Spot; category: Problem['category'] | null; sub: Problem['sub'] | null; onWhere: () => void; onWhat: () => void }) {
  const { t } = useWords()
  const row = 'flex min-h-12 w-full items-center gap-3 px-4 py-1.5 text-left active:bg-black/5'
  const change = <span className="ml-auto shrink-0 pl-2 t-small text-[#6b5a22] underline decoration-dotted underline-offset-4">{t('Change', 'बदलें')}</span>
  return (
    <Paper className="py-1.5">
      <AnimatePresence initial={false}>
        {line('where', <button type="button" onClick={onWhere} className={row}>{spot.unit ? <Plate label={spot.unit} /> : <><MapPin size={22} weight="duotone" className="shrink-0 text-[#6b5a22]" aria-hidden /><span className="min-w-0 truncate font-[640]">{t(spot.place, placeHi(spot.place))}</span></>}{change}</button>)}
        {category && line('what', <button type="button" onClick={onWhat} className={`${row} border-t-2 border-dotted border-[#c9b46a]`}><CategoryIcon id={category.id} size={22} className="shrink-0 text-[#6b5a22]" /><span className="min-w-0 font-[640] leading-tight [overflow-wrap:anywhere]">{sub ? t(sub.en, sub.hi) : t(category.en, category.hi)}</span>{change}</button>)}
      </AnimatePresence>
    </Paper>
  )
}

/** The slip as it will print, filling in as the answers come. For wide screens, beside the questions; the promise is said in full next to the button. */
export function DraftSlip({ spot, problem, promise }: { spot: Spot | null; problem: Problem | null; promise: Promise_ | null }) {
  const words = useWords()
  const { t } = words
  const blank = (w: string) => <span className={`my-1 block h-2.5 rounded-full bg-[#c9b46a]/35 ${w}`} aria-hidden />
  return (
    <Paper className="px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="t-small text-[#6b5a22]">{t('Complaint number', 'शिकायत नंबर')}</p>
          <p className="mt-2.5 flex gap-1.5" role="img" aria-label={t('Given when you send it', 'भेजने पर मिलेगा')}>{[0, 1, 2].map((i) => <span key={i} className="h-7 w-4 rounded-[4px] bg-[#c9b46a]/35" />)}</p>
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          {spot && (
            <motion.span key={spot.unit ?? spot.place} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={spring.lively} className="mt-0.5 max-w-[58%] text-right">
              {spot.unit ? <Plate label={spot.unit} size="l" /> : <span className="font-[680] leading-tight [overflow-wrap:anywhere]">{t(spot.place, placeHi(spot.place))}</span>}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="mt-3 space-y-3 border-t-2 border-dotted border-[#c9b46a] pt-3">
        <div className="flex min-h-11 gap-3">
          {problem && <CategoryIcon id={problem.category.id} size={26} className="mt-0.5 shrink-0 text-[#6b5a22]" />}
          <div className="min-w-0 flex-1">
            {problem ? line(problem.sub.id, <><p className="text-[1.1875rem] font-[720] leading-tight">{t(problem.sub.en, problem.sub.hi)}</p><p className="mt-1 t-small text-[#6b5a22]">{t(problem.category.en, problem.category.hi)}</p></>) : <>{blank('w-4/5')}{blank('w-2/5')}</>}
          </div>
        </div>
        <div className="border-t-2 border-dotted border-[#c9b46a] pt-3">{promise ? line(`p${promise.by.getTime()}`, <p className="flex items-baseline justify-between gap-3"><span className="text-[#6b5a22] t-small">{t('Fix by', 'कब तक')}</span><span className="text-right font-[660]">{words.day(promise.by)}, {words.time(promise.by)}</span></p>) : blank('w-3/5')}</div>
      </div>
    </Paper>
  )
}
