import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { dayPart } from '@shared/time'
import type { AssetKind } from '@shared/upkeep'
import { useBase } from '@/app/base'
import { lights, type Light } from '@/art/light'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { goto, useMorph } from '@/lib/nav'
import { PilotLamp, RatingPlate } from './fittings'
import { MachinePicture } from './machineArt'
import { MoreRows } from './MoreRows'
import { stateFace, useUpkeepWords, type Machine } from './words'

export interface Group {
  key: string
  title: string
  list: Machine[]
}
const OUTSIDE = new Set<AssetKind>(['solar', 'transformer', 'gate', 'pool', 'stp', 'hvac'])
const SLOT = 158
const GAP = 14
const PAGE = 60
const fit = (width: number) => Math.max(2, Math.floor((width + GAP) / (SLOT + GAP)))
/** The width before it can be measured. With it the page has its full height at once, and going back lands where one was. */
const roughly = () => (window.innerWidth < 900 ? window.innerWidth - 32 : Math.min(window.innerWidth - 248, 1440) - 48)

/** The wall behind a machine and the floor under it, painted in one background so that sixty of them cost nothing. */
function wall(list: Machine[], light: Light): CSSProperties {
  if (list.every((m) => OUTSIDE.has(m.kind))) return { background: `linear-gradient(to top, ${light.ground} 0 15px, ${light.groundEdge} 15px 17px, ${light.sky[2]} 17px, ${light.sky[1]} 70%, ${light.sky[0]})`, color: light.dark ? '#fff' : '#14201a' }
  if (list.some((m) => m.kind === 'lift')) return { background: 'linear-gradient(to top, light-dark(#b9b2a3,#2c2822) 0 15px, light-dark(#968e7d,#17140f) 15px 17px, light-dark(#e6d6bd,#332a20) 17px 74px, light-dark(#b6936a,#5a4530) 74px 76px, light-dark(#f4ecdc,#25201a) 76px)' }
  return { background: 'linear-gradient(to top, light-dark(#a6b5a9,#212c27) 0 15px, light-dark(#879a8d,#121915) 15px 17px, light-dark(#bcd2c3,#1e382c) 17px 74px, light-dark(#6d957f,#2f5a45) 74px 76px, light-dark(#eef0e5,#18221d) 76px)' }
}

/**
 * The place as it is: its rooms side by side, the machines standing in them, and a lamp over every one. A room is as wide as what
 * stands in it, so the page fills by itself on any screen.
 */
export function Rooms({ groups, by, apart }: { groups: Group[]; by: 'place' | 'kind'; /** What does not run also has a card of its own above, and that one travels to its page. Two of a name and nothing would move. */ apart: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState(() => fit(roughly()))
  const [most, setMost] = useState(PAGE)
  const part = dayPart(useNow(300_000))
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setCols(fit(el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const total = groups.reduce((n, g) => n + g.list.length, 0)
  const shown = useMemo(() => {
    if (total <= most) return groups
    let left = most
    return groups.flatMap((g) => {
      if (left <= 0) return []
      const list = g.list.slice(0, left)
      left -= list.length
      return [{ ...g, list }]
    })
  }, [groups, most, total])
  return (
    <div ref={box}>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: GAP, gridAutoFlow: 'dense' }}>
        {shown.map((g) => {
          const span = Math.min(cols, g.list.length)
          const look = wall(g.list, lights[part])
          return (
            <section key={g.key} aria-label={g.title} className="card flex flex-col overflow-clip" style={{ gridColumn: `span ${span}` }}>
              <div className="relative grid flex-1 content-start" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
                <h3 className={cx('pointer-events-none absolute inset-x-0 top-0 z-10 px-3.5 pt-2.5 font-[720]', span === 1 && g.title.length > 15 ? 'line-clamp-2 text-[0.875rem] leading-[1.1]' : 'truncate text-[1.0625rem] leading-tight')} style={{ color: look.color }}>{g.title}</h3>
                {g.list.map((m, i) => <Slot key={m.id} machine={m} look={look} by={by} under={i >= span} still={apart && m.status !== 'running'} />)}
                {/* The wall goes on where the last row has no more machines. */}
                {g.list.length % span > 0 && <span className="h-[calc(10.5rem+1px)] border-t border-line" style={{ ...look, gridColumn: `span ${span - (g.list.length % span)}` }} aria-hidden />}
              </div>
            </section>
          )
        })}
      </div>
      <MoreRows shown={most} total={total} step={PAGE} onMore={setMost} className="mt-3" />
    </div>
  )
}

function Slot({ machine: m, look, by, under, still }: { machine: Machine; look: CSSProperties; by: 'place' | 'kind'; under: boolean; still: boolean }) {
  const { t, name, place, due } = useUpkeepWords()
  const to = `${useBase()}/equipment/${m.id}`
  const morph = useMorph(to)
  const face = stateFace[m.status]
  const bad = m.status !== 'running'
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} className={cx('group flex min-w-0 flex-col outline-offset-[-3px]', under && 'border-t border-line')}>
      <span className="relative flex h-[10.5rem] items-end justify-center overflow-hidden px-1.5 transition-[filter] duration-100 group-hover:brightness-[1.04]" style={look}>
        <PilotLamp tone={face.tone} size={bad ? 30 : 22} className={cx('!absolute left-1/2 -translate-x-1/2', bad ? 'top-[2.6rem]' : 'top-[2.75rem]')} />
        <span style={still ? undefined : morph} className="relative mb-[7px] block max-w-full"><MachinePicture kind={m.kind} height={84} className="max-w-full" /></span>
      </span>
      <span className="flex flex-1 flex-col gap-1.5 px-3 pb-3 pt-2.5">
        <span className="font-[660] leading-[1.18] [overflow-wrap:anywhere]">{name(m.name)}</span>
        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
          <RatingPlate code={m.code} className="!text-[0.75rem]" />
          {by === 'kind' && m.place && <span className="min-w-0 truncate text-ink-2 t-small">{place(m.place)}</span>}
        </span>
        <span className={cx('t-small', bad ? cx('font-[660]', m.status === 'down' ? 'text-stop-text' : 'text-bay-text') : m.late ? 'font-[660] text-stop-text' : 'text-ink-2')}>
          {bad ? t(face.en, face.hi) : m.daysLeft === null ? t('No check planned', 'कोई जांच तय नहीं') : m.late ? t(`Check ${due(m.daysLeft)}`, `जांच में ${due(m.daysLeft)}`) : t(`Check ${due(m.daysLeft)}`, `जांच ${due(m.daysLeft)}`)}
        </span>
      </span>
    </Link>
  )
}
