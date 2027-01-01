import { PhoneCall, WifiSlash } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useStored } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { arrowKeys, fieldKeys } from '@/lib/keys'
import { spring } from '@/motion/tokens'
import { Await, Skeleton } from '@/ui/Feedback'

type Tower = Out['gate']['flats'][number]
export type PickedFlat = Tower['flats'][number]

/**
 * Choosing a flat the way you would point at one: the tower, then its window. Nothing to spell and nothing to type.
 * Each window shows who lives there, which catches a wrong house number before anyone is rung.
 */
export function FlatPicker({ picked, onPick, many, rings }: { picked: string[]; onPick: (flat: PickedFlat, on: boolean) => void; many?: boolean; /** For the guard, who has to know which flats will not hear the app. */ rings?: boolean }) {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.gate.flats.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  return (
    <Await query={q} skeleton={<div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>}>
      {(towers) => (towers.length ? <Facade towers={towers} picked={picked} onPick={onPick} many={many} rings={rings} /> : <p className="py-8 text-center text-ink-2">{t('No towers have been added yet.', 'अभी कोई टावर नहीं जोड़ा गया।')}</p>)}
    </Await>
  )
}

function Facade({ towers, picked, onPick, many, rings }: { towers: Tower[]; picked: string[]; onPick: (f: PickedFlat, on: boolean) => void; many?: boolean; rings?: boolean }) {
  const { t } = useWords()
  const [last, setLast] = useStored('guard-tower', '')
  const [tower, setTower] = useState(towers.find((x) => x.id === last)?.id ?? towers[0]!.id)
  const now = towers.find((x) => x.id === tower) ?? towers[0]!
  /** The window the Tab key goes to: where somebody was last, or what is picked. */
  const [stop, setStop] = useState('')
  const one = [stop, ...picked].find((id) => now.flats.some((f) => f.id === id))
  const floors = useMemo(() => {
    const by = new Map<number, PickedFlat[]>()
    for (const f of now.flats) by.set(f.floor, [...(by.get(f.floor) ?? []), f])
    return [...by.entries()].sort((a, b) => b[0] - a[0])
  }, [now])
  return (
    <div>
      <div role="tablist" aria-label={t('Tower', 'टावर')} onKeyDown={arrowKeys} className="scroll-x -mx-1 -mt-2 flex gap-2 px-1 pb-3 pt-2">
        {towers.map((x) => {
          const on = x.id === now.id
          const n = x.flats.filter((f) => picked.includes(f.id)).length
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => {
                haptic('tap')
                setTower(x.id)
                setLast(x.id)
              }}
              className={cx('relative grid h-14 min-w-16 flex-1 place-items-center rounded-2xl px-3 text-2xl font-[780] [font-stretch:92%] transition-transform active:scale-95', on ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}
            >
              <span className="pt-[0.08em]">{x.name}</span>
              {n > 0 && <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-go text-xs font-bold text-white">{n}</span>}
            </button>
          )
        })}
      </div>
      <motion.div key={now.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.base} role="group" aria-label={t(`Tower ${now.name}`, `टावर ${now.name}`)} onKeyDown={fieldKeys} className="space-y-1.5">
        {floors.map(([floor, flats], row) => (
          <div key={floor} data-row className="flex items-stretch gap-1.5">
            <span className="grid w-7 shrink-0 place-items-center text-ink-3 t-label t-num" aria-hidden>
              {floor}
            </span>
            <div className="grid min-w-0 flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(...floors.map(([, f]) => f.length))}, minmax(0, 1fr))` }}>
              {flats.map((f, i) => {
                const on = picked.includes(f.id)
                const empty = f.occupancy === 'vacant' && !f.names.length
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    tabIndex={(one ? f.id === one : !row && !i) ? 0 : -1}
                    onFocus={() => setStop(f.id)}
                    aria-label={`${f.label}, ${empty ? t('empty', 'खाली') : f.names[0] ?? ''}`}
                    onClick={() => {
                      haptic('light')
                      onPick(f, many ? !on : true)
                    }}
                    className={cx(
                      'relative flex h-[3.75rem] min-w-0 flex-col items-center justify-center rounded-xl px-1 transition-[transform,background-color] duration-75 active:scale-95',
                      on ? 'bg-[#1d3ba8] text-white shadow-[inset_0_0_0_3px_#1d3ba8,inset_0_0_0_4.5px_#fff]' : empty ? 'bg-slab text-ink-3' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]',
                    )}
                  >
                    <span className="text-xl font-[720] leading-none [font-stretch:86%] t-num">{f.number}</span>
                    <span className={cx('mt-1 w-full truncate text-center text-[length:min(0.75rem,3.4375vw)] leading-none', on ? 'text-white/85' : 'text-ink-3')}>{empty ? t('empty', 'खाली') : (f.names[0]?.split(' ')[0] ?? '')}</span>
                    {rings && !empty && !on && (f.callFirst ? <PhoneCall size={13} weight="fill" className="absolute right-1 top-1 text-enamel-text" aria-label={t('Call this flat', 'फ़ोन करें')} /> : !f.reach && <WifiSlash size={12} weight="bold" className="absolute right-1 top-1 text-ink-3" aria-label={t('App alerts are off', 'ऐप अलर्ट बंद')} />)}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </motion.div>
    </div>
  )
}
