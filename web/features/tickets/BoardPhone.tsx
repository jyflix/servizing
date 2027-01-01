import { CheckCircle } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useAsLeft } from '@/app/asLeft'
import { useBase } from '@/app/base'
import { useWords } from '@/lib/i18n'
import { useMorph } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Segmented } from '@/ui/Segmented'
import { BoardCard } from './BoardCard'
import { LANES, type Lane } from './board'
import type { Item } from './words'

/** Cards drawn before it asks, so that a cheap phone stays quick on a bad day. */
const PAGE = 40

/** The board on a phone: the same four groups, one at a time, the most pressing complaint on top. */
export function BoardPhone({ lanes, lane, onLane, onOpen, onGive }: { lanes: Record<Lane, Item[]>; lane: Lane; onLane: (l: Lane) => void; onOpen: (x: Item) => void; onGive: (x: Item) => void }) {
  const { t } = useWords()
  const [shown, setShown] = useAsLeft('board shown', PAGE)
  const list = lanes[lane].slice(0, shown)
  const more = lanes[lane].length - list.length
  const info = LANES.find((l) => l.id === lane)!
  return (
    <div className="relative -mx-4 space-y-4 overflow-x-clip px-4">
      <Segmented<Lane> className="[&_button]:!px-1.5 max-[359px]:[&_button]:!px-0.5" label={t('Show', 'दिखाएं')} value={lane} onChange={onLane} options={LANES.map((l) => ({ value: l.id, label: t(l.short.en, l.short.hi), count: lanes[l.id].length }))} />
      {list.length ? (
        <ul className="space-y-2.5">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map((x) => (
              <motion.li key={x.id} layout="position" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.14 } }} transition={spring.calm}>
                <Travels ticket={x} onOpen={() => onOpen(x)} onGive={() => onGive(x)} />
              </motion.li>
            ))}
          </AnimatePresence>
          {more > 0 && <li><Button tone="slab" full onClick={() => setShown(shown + PAGE)}>{t(`Show ${Math.min(more, PAGE)} more`, `${Math.min(more, PAGE)} और दिखाएं`)}</Button></li>}
        </ul>
      ) : (
        <div className="card">
          <Empty icon={CheckCircle} title={t(info.clear.en, info.clear.hi)}>{t('New ones show up here by themselves.', 'नई शिकायतें यहां अपने आप आएंगी।')}</Empty>
        </div>
      )}
    </div>
  )
}

/** The card becomes the slip at the top of the page it opens. */
function Travels(card: { ticket: Item; onOpen: () => void; onGive: () => void }) {
  const morph = useMorph(`${useBase()}/complaints/${card.ticket.id}`)
  return <div style={morph}><BoardCard {...card} /></div>
}
