import { motion } from 'motion/react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { series } from '@/ui/charts'

export interface Band {
  from?: number
  to?: number
}
export const outside = (v: number | null | undefined, band: Band | null): boolean => v !== null && v !== undefined && band !== null && ((band.from !== undefined && v < band.from) || (band.to !== undefined && v > band.to))

/**
 * One reading over time against what is normal for it. The green band is normal; only a reading outside it gets a dot, so trouble is
 * found without reading a single number. The day under the pointer belongs to the page, which lets several of these be read together.
 */
export function BandChart({ values, band, height = 96, bars, at, onAt, label, say, ends, format = String, odd = 'stop', highIsFine }: { values: (number | null)[]; band: Band | null; height?: number; bars?: boolean; at: number | null; onAt: (i: number | null) => void; label: string; /** One reading in words, for people who listen. */ say: (i: number) => string; ends: [string, string]; format?: (n: number) => string; /** What a reading outside is: wrong, or only worth a question. */ odd?: 'stop' | 'bay'; /** More than usual is good news here. */ highIsFine?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const n = values.length
  const nums = values.filter((v): v is number => v !== null)
  const all = [...nums, band?.from, band?.to].filter((v): v is number => v !== undefined)
  const [min, max] = [Math.min(...all), Math.max(...all)]
  const pad = (max - min || Math.abs(max) || 1) * 0.14
  const lo = bars ? 0 : min - pad
  const hi = max + pad
  const plot = height - 22
  const right = 8
  // The two ends of the band are written beside it, where no line can cross them.
  const marks = [band?.to, band?.from].filter((v): v is number => v !== undefined)
  const inset = marks.length ? Math.max(...marks.map((v) => format(v).length)) * 6.6 + 13 : 8
  const room = width - inset - right
  const x = (i: number) => (bars ? inset + (room * (i + 0.5)) / n : inset + 6 + ((room - 6) * i) / Math.max(1, n - 1))
  const y = (v: number) => 4 + (plot - 8) * (1 - (v - lo) / (hi - lo || 1))
  const slot = room / n
  const off = (v: number | null | undefined) => outside(v, band) && !(highIsFine && band?.to !== undefined && v! > band.to)
  const wrong = `var(--${odd})`
  const find = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    const i = bars ? Math.floor((clientX - r.left - inset) / slot) : Math.round(((clientX - r.left - inset - 6) / Math.max(1, room - 6)) * (n - 1))
    onAt(Math.min(n - 1, Math.max(0, i)))
  }
  const path = values.reduce<string>((d, v, i) => (v === null ? d : `${d}${d && values[i - 1] !== null && values[i - 1] !== undefined ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`), '')
  const last = values.findLastIndex((v) => v !== null)
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    onAt(Math.min(n - 1, Math.max(0, (at ?? last) + step)))
  }
  if (!nums.length) return <div ref={box} style={{ height }} />
  const shown = at ?? last
  const top = band?.to === undefined ? 0 : y(band.to)
  const bottom = band?.from === undefined ? plot : y(band.from)
  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={n - 1}
      aria-valuenow={shown}
      aria-valuetext={say(shown)}
      onKeyDown={key}
      onPointerMove={(e) => find(e.clientX)}
      onPointerDown={(e) => find(e.clientX)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onAt(null)}
      onBlur={() => onAt(null)}
      className="relative touch-pan-y rounded-lg"
      style={{ height }}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden className="absolute inset-0">
          {band && <rect x={inset} width={Math.max(0, width - inset)} y={top} height={Math.max(3, bottom - top)} rx={3} fill="var(--go-soft)" />}
          {at !== null && <path d={`M${x(at)} 0V${plot}`} stroke="var(--ink-3)" />}
          {bars
            ? values.map((v, i) => {
                if (v === null || v === 0) return null
                const w = Math.min(14, slot * 0.6)
                const h = Math.max(2, y(0) - y(v))
                const r = Math.min(3, h, w / 2)
                return <path key={i} d={`M${x(i) - w / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill={off(v) ? wrong : series[0]} opacity={at === null || at === i ? 1 : 0.45} />
              })
            : <motion.path d={path} fill="none" stroke={series[0]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} />}
          {bars && <path d={`M${inset} ${y(0) + 0.5}H${width}`} stroke="var(--slab-2)" />}
          {!bars && values.map((v, i) => off(v) && <circle key={i} cx={x(i)} cy={y(v!)} r={4.5} fill={wrong} stroke="var(--card)" strokeWidth={2} />)}
          {!bars && values[shown] !== null && values[shown] !== undefined && <circle cx={x(shown)} cy={y(values[shown])} r={5} fill={off(values[shown]) ? wrong : series[0]} stroke="var(--card)" strokeWidth={2} />}
          {band?.to !== undefined && <text x={inset - 6} y={top + 9} textAnchor="end" className="fill-ink-2 text-[0.75rem] font-[560] t-num">{format(band.to)}</text>}
          {band?.from !== undefined && bottom - top > 22 && <text x={inset - 6} y={bottom} textAnchor="end" className="fill-ink-2 text-[0.75rem] font-[560] t-num">{format(band.from)}</text>}
          <text x={inset} y={height - 4} className="fill-ink-3 text-[0.75rem]">{ends[0]}</text>
          <text x={width} y={height - 4} textAnchor="end" className="fill-ink-3 text-[0.75rem]">{ends[1]}</text>
        </svg>
      )}
    </div>
  )
}
