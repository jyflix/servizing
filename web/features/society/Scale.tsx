import { CurrencyInr, House, IdentificationCard, Wrench, type Icon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { count, plural } from '@shared/money'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Ticker } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Row, Rows } from '@/ui/Surface'
import { fillOf, questions, type FacadeData, type FlatData, type Lens } from './lens'

const icons: Record<Lens, Icon> = { complaints: Wrench, dues: CurrencyInr, occupancy: House, visitors: IdentificationCard }

/** The switchboard at the foot of the building. The light climbs from here. */
export function LensSwitch({ lens, lenses, onChange, onAim }: { lens: Lens; lenses: readonly Lens[]; onChange: (l: Lens) => void; onAim: (l: Lens) => void }) {
  const at = lenses.indexOf(lens)
  return (
    <div className="@container">
      <div role="radiogroup" aria-label="What the windows show" className="relative isolate grid auto-cols-fr grid-flow-col rounded-2xl bg-slab p-1">
        {/* Moved in its own track, as in `Segmented`. Measured on the page it flew down over the headline whenever the building above it got its height. */}
        {at >= 0 && <motion.span aria-hidden initial={false} animate={{ x: `${at * 100}%` }} transition={spring.lively} style={{ width: `calc((100% - 0.5rem) / ${lenses.length})` }} className="absolute inset-y-1 left-1 rounded-xl bg-[light-dark(#fff,#3b4a43)] shadow-[0_1px_3px_rgb(0_0_0/0.16)]" />}
        {lenses.map((l) => {
          const I = icons[l]
          const on = l === lens
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={on}
              onPointerDown={() => onAim(l)}
              onPointerEnter={() => onAim(l)}
              onFocus={() => onAim(l)}
              onClick={() => {
                if (on) return
                haptic('light')
                onChange(l)
              }}
              className={cx('relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition-colors duration-100 @min-[30rem]:min-h-11 @min-[30rem]:flex-row @min-[30rem]:gap-2 @min-[30rem]:py-1.5', on ? 'text-ink' : 'text-ink-2 hover:text-ink')}
            >
              {/* Above the plate, also while it slides across from the other end. */}
              <I size={20} weight={on ? 'fill' : 'regular'} className={cx('relative z-[1]', on && 'text-enamel-text')} aria-hidden />
              <span className="relative z-[1] truncate pt-[0.08em] t-small font-[600] @min-[30rem]:text-[0.875rem]">{questions[l].label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** One window as it looks on the building, for the scale. */
export function Pane({ lens, level, size = 24 }: { lens: Lens; level: number; size?: number }) {
  const q = questions[lens]
  const h = Math.round(size * 0.86)
  const tall = h * fillOf(level)
  return (
    <svg width={size + 4} height={h + 4} viewBox={`-2 -2 ${size + 4} ${h + 4}`} className="shrink-0" aria-hidden>
      <rect width={size} height={h} rx={1.5} fill="#1a3044" stroke="var(--slab-2)" strokeWidth={level ? 0 : 1} />
      {level > 0 && <rect y={h - tall} width={size} height={tall} rx={1.5} fill={q.lights[level - 1]} />}
      {level > 0 && <rect x={size / 2 - 0.5} y={h - tall} width={1} height={tall} fill="#0b1230" opacity={0.26} />}
      {q.alarm && level === 4 && <rect x={1.5} y={1.5} width={size - 3} height={h - 3} fill="none" stroke="#fff" strokeWidth={2} />}
    </svg>
  )
}

/**
 * What each light means and how many flats have it, from dark to full. Each step is also a button: it picks those flats out
 * on the building and lists them underneath, which is how to reach them without aiming at a window.
 */
export function Scale({ data, only, onOnly, words }: { data: FacadeData; only: number | null; onOnly: (level: number | null) => void; words: 'short' | 'full' }) {
  return (
    <div role="group" aria-label="Scale" className="grid" style={{ gridTemplateColumns: `repeat(${data.legend.length}, minmax(0, 1fr))` }}>
      {data.legend.map((l) => {
        const on = only === l.level
        return (
          <button
            key={`${data.lens}${l.level}`}
            type="button"
            aria-pressed={on}
            aria-label={`${l.label}: ${plural(l.flats, 'flat')}. ${on ? 'Show all flats again' : 'Show only these'}`}
            disabled={!l.flats}
            onClick={() => {
              haptic('tap')
              onOnly(on ? null : l.level)
            }}
            className={cx('flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-center transition-colors duration-100 disabled:cursor-default', on ? 'bg-enamel-soft' : 'enabled:hover:bg-slab/70', !l.flats && 'opacity-50')}
          >
            <span className="flex items-center gap-1.5">
              <Pane lens={data.lens} level={l.level} />
              <Ticker value={l.flats} className="text-[1.0625rem] font-[720]" />
            </span>
            <span className={cx('grid place-content-start text-balance !leading-[1.2] t-small', words === 'full' && 'min-h-[2.4em]', on ? 'text-enamel-text' : 'text-ink-2')}>{words === 'full' ? l.label : questions[data.lens].short[l.level]}</span>
          </button>
        )
      })}
    </div>
  )
}

const FEW = 6
const MOST = 60

/** The flats behind one step of the scale. */
export function FlatList({ data, level, link, all }: { data: FacadeData; level: number; link: (f: FlatData) => string; all: string }) {
  const [more, setMore] = useState(false)
  const flats = useMemo(() => data.towers.flatMap((t) => t.flats).filter((f) => f.level === level), [data, level])
  // When every line would say the same thing, the plates alone say it better. A single flat is said in full.
  const alike = flats.length > 1 && new Set(flats.map((f) => f.reason)).size === 1
  if (!flats.length) return null
  const shown = flats.slice(0, more ? MOST : alike ? 18 : FEW)
  const rest = flats.length - shown.length
  return (
    <div className="border-t border-line">
      {alike ? (
        <div className="px-3 pb-3 pt-3.5">
          <p className="mb-2.5 px-1 t-label"><b className="font-[660]">{data.legend.find((l) => l.level === level)?.label}</b> <span className="text-ink-2">{plural(flats.length, 'flat')}</span></p>
          <ul className="flex flex-wrap gap-2">
            {shown.map((f) => (
              <li key={f.id}>
                <Link to={link(f)} viewTransition onClick={() => goto('push')} className="grid min-h-9 place-items-center rounded-lg px-0.5 active:scale-95">
                  <Plate label={f.label} size="m" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Rows flush>
          {shown.map((f) => (
            <Row key={f.id} lead={<Plate label={f.label} size="s" />} title={<span className="font-[520]">{f.reason}</span>} to={link(f)} className="!min-h-12 !py-2" />
          ))}
        </Rows>
      )}
      {rest > 0 && (more ? <p className="border-t border-line px-4 py-3 t-label text-ink-2">And {count(rest)} more. <Link to={all} viewTransition onClick={() => goto('push')} className="font-[640] text-enamel-text">See every flat</Link></p> : <Button tone="ghost" size="s" full className="rounded-t-none" onClick={() => setMore(true)}>Show {count(Math.min(rest, MOST - shown.length))} more</Button>)}
    </div>
  )
}
