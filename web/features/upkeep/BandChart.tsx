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
export function BandChart({ values, band, height = 96, bars, at, onAt, label, say, ends, format = String }: { values: (number | null)[]; band: Band | null; height?: number; bars?: boolean; at: number | null; onAt: (i: number | null) => void; label: string; /** One reading in words, for people who listen. */ say: (i: number) => string; ends: [string, string]; format?: (n: number) => string }) {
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
  const inset = 8
  const x = (i: number) => (bars ? inset + ((width - inset * 2) * (i + 0.5)) / n : inset + ((width - inset * 2) * i) / Math.max(1, n - 1))
  const y = (v: number) => 4 + (plot - 8) * (1 - (v - lo) / (hi - lo || 1))
  const slot = (width - inset * 2) / n
  const find = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    const i = bars ? Math.floor((clientX - r.left - inset) / slot) : Math.round(((clientX - r.left - inset) / Math.max(1, width - inset * 2)) * (n - 1))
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
          {band && <rect x={0} width={width} y={top} height={Math.max(3, bottom - top)} rx={3} fill="var(--go-soft)" />}
          {at !== null && <path d={`M${x(at)} 0V${plot}`} stroke="var(--ink-3)" />}
          {bars
            ? values.map((v, i) => {
                if (v === null || v === 0) return null
                const w = Math.min(14, slot * 0.6)
                const h = Math.max(2, y(0) - y(v))
                const r = Math.min(3, h, w / 2)
                return <path key={i} d={`M${x(i) - w / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill={outside(v, band) ? 'var(--stop)' : series[0]} opacity={at === null || at === i ? 1 : 0.45} />
              })
            : <motion.path d={path} fill="none" stroke={series[0]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} />}
          {bars && <path d={`M0 ${y(0) + 0.5}H${width}`} stroke="var(--line)" />}
          {!bars && values.map((v, i) => outside(v, band) && <circle key={i} cx={x(i)} cy={y(v!)} r={4.5} fill="var(--stop)" stroke="var(--card)" strokeWidth={2} />)}
          {!bars && values[shown] !== null && values[shown] !== undefined && <circle cx={x(shown)} cy={y(values[shown])} r={5} fill={outside(values[shown], band) ? 'var(--stop)' : series[0]} stroke="var(--card)" strokeWidth={2} />}
          {band?.to !== undefined && <text x={4} y={top + 13} className="fill-go-text text-[0.75rem] font-[600] t-num">{format(band.to)}</text>}
          {band?.from !== undefined && bottom - top > 32 && band.from !== 0 && <text x={4} y={bottom - 5} className="fill-go-text text-[0.75rem] font-[600] t-num">{format(band.from)}</text>}
          <text x={0} y={height - 4} className="fill-ink-3 text-[0.75rem]">{ends[0]}</text>
          <text x={width} y={height - 4} textAnchor="end" className="fill-ink-3 text-[0.75rem]">{ends[1]}</text>
        </svg>
      )}
    </div>
  )
}
