import { ChartBar, Table as TableIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { IconButton } from './Button'

/**
 * Charts share one grammar: thin marks, 2px gaps, hairline grids, words in ink rather than in series colours,
 * a tooltip on every mark and the same numbers in a table one tap away. Never two scales on one chart.
 */
export const series = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'] as const

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current!
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Round axis steps: 0, 20, 40 rather than 0, 17, 34. */
export function ticks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1]
  const raw = max / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const clean = step < 1 && Number.isInteger(max) ? 1 : step
  const out: number[] = []
  for (let v = 0; v < max + clean * 0.999; v += clean) out.push(Math.round(v * 1000) / 1000)
  return out
}

export interface ChartTable {
  head: string[]
  rows: (string | number)[][]
}

/** Frame for one chart: what it says, the chart, and its numbers as a table. */
export function ChartCard({ title, sub, table, children, className, legend }: { title: ReactNode; sub?: ReactNode; table?: ChartTable; children: ReactNode; className?: string; legend?: { label: string; color: string }[] }) {
  const { t } = useWords()
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={cx('card flex min-w-0 flex-col p-5', className)}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="t-heading">{title}</h2>
          {sub && <p className="mt-0.5 t-small text-ink-2">{sub}</p>}
        </div>
        {table && <IconButton icon={asTable ? ChartBar : TableIcon} label={asTable ? t('Show the chart', 'चार्ट दिखाएं') : t('Show as a table', 'तालिका में दिखाएं')} size={36} onClick={() => setAsTable(!asTable)} className="-mr-2 -mt-1.5 text-ink-3" />}
      </header>
      {legend && legend.length > 1 && !asTable && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5 t-small text-ink-2">
              <span className="size-2.5 rounded-[3px]" style={{ background: l.color }} aria-hidden />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 min-w-0 flex-1">
        {asTable && table ? (
          <div className="max-h-72 overflow-auto">
            <table className="w-full t-label">
              <thead>
                <tr>
                  {table.head.map((h, i) => (
                    <th key={h} className={cx('sticky top-0 bg-card pb-2 font-[600] text-ink-3', i ? 'text-right' : 'text-left')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    {r.map((c, j) => (
                      <td key={j} className={cx('py-2', j ? 'text-right t-num' : 'text-left font-[600]')}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

interface Tip {
  x: number
  y: number
  title: string
  rows: { label: string; value: string; color?: string }[]
}
function TipBox({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null
  const left = Math.min(Math.max(tip.x, 78), width - 78)
  return (
    <div className="scheme-dark pointer-events-none absolute z-10 min-w-32 -translate-x-1/2 -translate-y-full rounded-xl bg-raised px-3 py-2 shadow-lift" style={{ left, top: Math.max(tip.y - 10, 8) }}>
      <p className="t-small text-ink-2">{tip.title}</p>
      {tip.rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 t-label">
          {r.color && <span className="h-0.5 w-3 rounded-full" style={{ background: r.color }} aria-hidden />}
          <span className="font-[700] text-ink t-num">{r.value}</span>
          <span className="text-ink-2">{r.label}</span>
        </p>
      ))}
    </div>
  )
}

export interface ColumnDatum {
  label: string
  /** One value per series, stacked. */
  values: number[]
  /** Longer name for the tooltip. */
  full?: string
  /** Greyed, for the period still running. */
  faint?: boolean
}

/** Columns over time. Several values stack. */
export function Columns({ data, names, height = 190, format = String, target, colors = series }: { data: ColumnDatum[]; names: string[]; height?: number; format?: (n: number) => string; target?: { value: number; label: string }; colors?: readonly string[] }) {
  const { t } = useWords()
  const [ref, width] = useWidth()
  const [tip, setTip] = useState<Tip | null>(null)
  const max = Math.max(...data.map((d) => d.values.reduce((a, b) => a + b, 0)), target?.value ?? 0, 0)
  const [from, till] = [data[0], data[data.length - 1]].map((d) => d?.full ?? d?.label)
  const marks = ticks(max)
  const top = marks[marks.length - 1]!
  const axis = 26
  const gutter = Math.max(...marks.map((m) => format(m).length)) * 7 + 10
  const plot = height - axis - 8
  const band = (width - gutter) / Math.max(1, data.length)
  const bar = Math.min(24, band * 0.62)
  const y = (v: number) => 8 + plot - (v / top) * plot
  const every = Math.ceil(data.length / Math.max(1, Math.floor((width - gutter) / 44)))
  const show = (d: ColumnDatum, i: number) => setTip({ x: gutter + band * (i + 0.5), y: y(d.values.reduce((a, b) => a + b, 0)), title: d.full ?? d.label, rows: d.values.map((v, k) => ({ label: names[k] ?? '', value: format(v), color: colors[k] })) })
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="group" aria-label={`${names.join(', ')}: ${from === till ? (from ?? '') : t(`${from} to ${till}`, `${from} से ${till}`)}`}>
          {marks.map((m) => (
            <g key={m}>
              <line x1={gutter} x2={width} y1={y(m)} y2={y(m)} stroke="var(--line)" />
              <text x={gutter - 8} y={y(m) + 4} textAnchor="end" className="fill-ink-3 text-[0.75rem] t-num">
                {format(m)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx0 = gutter + band * (i + 0.5)
            let base = 0
            return (
              <g key={i} opacity={d.faint ? 0.45 : 1} tabIndex={0} role="img" aria-label={`${d.full ?? d.label}: ${d.values.map((v, k) => `${names[k]} ${format(v)}`).join(', ')}`} onMouseEnter={() => show(d, i)} onFocus={() => show(d, i)} onBlur={() => setTip(null)} onClick={() => show(d, i)} className="outline-none [&:hover_.mark]:brightness-110 [&:focus-visible_.mark]:brightness-125">
                <rect x={cx0 - band / 2} y={0} width={band} height={height - axis} fill="transparent" />
                {d.values.map((v, k) => {
                  if (v <= 0) return null
                  const isTop = d.values.slice(k + 1).every((n) => n <= 0)
                  const y1 = y(base + v)
                  const h = Math.max(1.5, y(base) - y1 - (base > 0 ? 2 : 0))
                  base += v
                  const r = isTop ? Math.min(4, h, bar / 2) : 0
                  const x = cx0 - bar / 2
                  return <motion.path key={k} className="mark" fill={colors[k]} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...spring.calm, delay: Math.min(0.25, i * 0.018) }} style={{ transformOrigin: `${cx0}px ${y(0)}px`, transformBox: 'view-box' }} d={`M${x} ${y1 + h}V${y1 + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y1 + h}z`} />
                })}
                {i % every === 0 && (
                  <text x={cx0} y={height - 8} textAnchor="middle" className="fill-ink-3 text-[0.75rem]">
                    {d.label}
                  </text>
                )}
              </g>
            )
          })}
          {target && (
            <g>
              <line x1={gutter} x2={width} y1={y(target.value)} y2={y(target.value)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={width} y={y(target.value) - 6} textAnchor="end" className="fill-ink-2 text-[0.75rem] font-[600]">
                {target.label}
              </text>
            </g>
          )}
        </svg>
      )}
      <TipBox tip={tip} width={width} />
    </div>
  )
}

/**
 * Lines over time with one shared crosshair. `running` is for a last period that is not over yet: the way to it is only dotted, or a
 * month that has just begun would look like a fall.
 */
export function Lines({ labels, lines, height = 200, format = String, fullLabels, min0 = true, target, running }: { labels: string[]; lines: { name: string; values: (number | null)[]; color?: string }[]; height?: number; format?: (n: number) => string; fullLabels?: string[]; min0?: boolean; target?: { value: number; label: string }; running?: boolean }) {
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const all = lines.flatMap((l) => l.values.filter((v): v is number => v !== null))
  // Marks stand on round numbers, so that a line which dips below zero has a zero to be read against.
  const least = Math.min(...all, ...(target ? [target.value] : []), ...(min0 || !all.length ? [0] : []))
  const most = Math.max(...all, ...(target ? [target.value] : []), ...(min0 || !all.length ? [0] : []))
  const step = ticks(most - least)[1]!
  const first = Math.floor(least / step)
  const marks = Array.from({ length: Math.max(1, Math.ceil(most / step) - first) + 1 }, (_, i) => Math.round((first + i) * step * 1000) / 1000)
  const lo = marks[0]!
  const top = marks[marks.length - 1]!
  const gutter = Math.max(...marks.map((m) => format(m).length)) * 7 + 10
  const plot = height - 34
  const x = useCallback((i: number) => gutter + ((width - gutter - 12) * i) / Math.max(1, labels.length - 1), [gutter, width, labels.length])
  const y = (v: number) => 8 + plot - ((v - lo) / (top - lo || 1)) * plot
  const every = Math.ceil(labels.length / Math.max(1, Math.floor((width - gutter) / 48)))
  // The first label begins at its point and the last one ends there, so these two reach further towards their neighbours.
  const long = Math.max(0, ...labels.map((l) => l.length)) * 6.4
  const end = labels.length - 1
  const named = (i: number) => i % every === 0 && (i === 0 || x(i) - (i === end ? long : long / 2) > x(0) + long + 5) && (i === end || end % every !== 0 || x(i) + long / 2 < x(end) - long - 5)
  const find = (clientX: number, box: DOMRect) => setAt(Math.min(labels.length - 1, Math.max(0, Math.round(((clientX - box.left - gutter) / Math.max(1, width - gutter - 12)) * (labels.length - 1)))))
  const path = (values: (number | null)[]) => values.reduce((d, v, i) => (v === null ? d : `${d}${d && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`), '')
  return (
    <div ref={ref} className="relative touch-pan-y" onPointerMove={(e) => find(e.clientX, e.currentTarget.getBoundingClientRect())} onPointerLeave={() => setAt(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={lines.map((l) => l.name).join(', ')}>
          {marks.map((m) => (
            <g key={m}>
              <line x1={gutter} x2={width} y1={y(m)} y2={y(m)} stroke="var(--line)" />
              <text x={gutter - 8} y={y(m) + 4} textAnchor="end" className="fill-ink-3 text-[0.75rem] t-num">
                {format(m)}
              </text>
            </g>
          ))}
          {target && (
            <g>
              <line x1={gutter} x2={width} y1={y(target.value)} y2={y(target.value)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={gutter + 2} y={y(target.value) - 6} className="fill-ink-2 text-[0.75rem] font-[600]">
                {target.label}
              </text>
            </g>
          )}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={8} y2={8 + plot} stroke="var(--ink-3)" />}
          {lines.length === 1 && <path d={`${path(lines[0]!.values)}L${x(labels.length - 1)} ${y(lo)}L${x(0)} ${y(lo)}Z`} fill={lines[0]!.color ?? series[0]} opacity={0.1} />}
          {lines.map((l, k) => {
            const color = l.color ?? series[k]!
            const last = l.values.length - 1
            const open = running && last > 0
            const [from, to] = [l.values[last - 1], l.values[last]]
            return (
              <g key={l.name}>
                {open && from != null && to != null && <motion.path d={`M${x(last - 1)} ${y(from)}L${x(last)} ${y(to)}`} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray="0.1 6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: 0.55 }} />}
                <motion.path d={path(open ? l.values.slice(0, last) : l.values)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease: 'easeOut' }} />
                {[at ?? last].map((i) => (l.values[i] === null || l.values[i] === undefined ? null : <circle key={i} cx={x(i)} cy={y(l.values[i])} r={5} fill={color} stroke="var(--card)" strokeWidth={2} />))}
              </g>
            )
          })}
          {labels.map((l, i) =>
            named(i) ? (
              <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === end ? 'end' : 'middle'} className="fill-ink-3 text-[0.75rem]">
                {l}
              </text>
            ) : null,
          )}
        </svg>
      )}
      <TipBox width={width} tip={at === null ? null : { x: x(at), y: Math.min(...lines.map((l) => (l.values[at] == null ? height : y(l.values[at]!)))), title: fullLabels?.[at] ?? labels[at]!, rows: lines.map((l, k) => ({ label: l.name, value: l.values[at] == null ? 'no data' : format(l.values[at]!), color: l.color ?? series[k] })) }} />
    </div>
  )
}

export interface BarDatum {
  label: ReactNode
  value: number
  /** Shown at the end instead of the plain number. */
  text?: string
  tone?: 'plain' | 'go' | 'bay' | 'stop'
  onClick?: () => void
  key?: string
}
/** Ranked horizontal bars with their value at the end. */
export function Bars({ data, max, format = String }: { data: BarDatum[]; max?: number; format?: (n: number) => string }) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value))
  const fill = { plain: 'var(--chart-1)', go: 'var(--go)', bay: 'var(--bay)', stop: 'var(--stop)' }
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => {
        const inner = (
          <>
            <span className="flex items-baseline justify-between gap-3 t-label">
              <span className="min-w-0 truncate">{d.label}</span>
              <span className="shrink-0 font-[700] t-num">{d.text ?? format(d.value)}</span>
            </span>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slab">
              <motion.span className="block h-full origin-left rounded-r-[4px] rounded-l-full" style={{ background: fill[d.tone ?? 'plain'], width: `${Math.max(d.value > 0 ? 1.5 : 0, (d.value / top) * 100)}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...spring.calm, delay: Math.min(0.3, i * 0.03) }} />
            </span>
          </>
        )
        return (
          <li key={d.key ?? i}>
            {d.onClick ? (
              <button type="button" onClick={d.onClick} className="block w-full rounded-lg text-left hover:opacity-80">
                {inner}
              </button>
            ) : (
              inner
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** One whole in parts, with a legend that names each and its share. */
export function Split({ parts, format = String, tall }: { parts: { label: string; value: number; color?: string }[]; format?: (n: number) => string; tall?: boolean }) {
  const total = parts.reduce((a, p) => a + p.value, 0)
  const shown = parts.map((p, i) => ({ ...p, color: p.color ?? series[i % 5]! })).filter((p) => p.value > 0)
  return (
    <div>
      <div className={cx('flex gap-0.5 overflow-hidden', tall ? 'h-7' : 'h-2.5')} role="img" aria-label={shown.map((p) => `${p.label} ${format(p.value)}`).join(', ')}>
        {total === 0 && <span className="flex-1 rounded-md bg-slab" />}
        {shown.map((p, i) => (
          <motion.span key={p.label} title={`${p.label}: ${format(p.value)}`} className="origin-left rounded-[4px]" style={{ background: p.color, flexGrow: p.value, flexBasis: 0, minWidth: 4 }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...spring.calm, delay: i * 0.05 }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {shown.map((p) => (
          <li key={p.label} className="flex items-center gap-2 t-label">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-ink-2">{p.label}</span>
            <span className="font-[650] t-num">{format(p.value)}</span>
            <span className="w-10 text-right text-ink-3 t-num">{Math.round((p.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Spark({ values, width = 96, height = 28, color = 'var(--chart-1)' }: { values: (number | null)[]; width?: number; height?: number; color?: string }) {
  const nums = values.filter((v): v is number => v !== null)
  if (nums.length < 2) return <span style={{ width, height }} className="inline-block" />
  const lo = Math.min(...nums)
  const span = Math.max(...nums) - lo || 1
  const pts = values.map((v, i) => (v === null ? null : [2 + (i * (width - 8)) / (values.length - 1), 3 + (height - 8) * (1 - (v - lo) / span)] as const)).filter((p) => p !== null)
  const last = pts[pts.length - 1]!
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} />
    </svg>
  )
}

/** Progress towards a whole. Severity shows in the fill. */
export function Meter({ value, max = 100, tone = 'enamel', label, className }: { value: number; max?: number; tone?: 'enamel' | 'go' | 'bay' | 'stop'; label: string; className?: string }) {
  const track = { enamel: 'bg-enamel-soft', go: 'bg-go-soft', bay: 'bg-bay-soft', stop: 'bg-stop-soft' }[tone]
  const fill = { enamel: 'bg-enamel', go: 'bg-go', bay: 'bg-bay', stop: 'bg-stop' }[tone]
  const v = Math.min(1, Math.max(0, value / max))
  return (
    <span role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} className={cx('block h-2.5 overflow-hidden rounded-full', track, className)}>
      <motion.span className={cx('block h-full origin-left rounded-full', fill)} initial={{ scaleX: 0 }} animate={{ scaleX: v }} transition={spring.calm} />
    </span>
  )
}

/** One number that matters, what it is, and how it compares. */
export function Stat({ label, value, sub, delta, good = 'up', onClick, tone, children, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; delta?: { text: string; dir: 'up' | 'down' | 'flat' } | null; good?: 'up' | 'down'; onClick?: () => void; tone?: 'stop' | 'bay'; children?: ReactNode; className?: string }) {
  const inner = (
    <>
      <span className="block t-label text-ink-2">{label}</span>
      <span className={cx('mt-1.5 block text-[2rem] t-figure', tone === 'stop' && 'text-stop-text', tone === 'bay' && 'text-bay-text')}>{value}</span>
      {(sub || delta) && (
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 t-small text-ink-2">
          {delta && <span className={cx('font-[700]', delta.dir === 'flat' ? 'text-ink-3' : delta.dir === good ? 'text-go-text' : 'text-stop-text')}>{`${delta.dir === 'up' ? '▲' : delta.dir === 'down' ? '▼' : '●'} ${delta.text}`}</span>}
          {sub}
        </span>
      )}
      {children}
    </>
  )
  const base = cx('card block min-w-0 p-4 text-left', className)
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(base, 'transition-[transform,background-color] duration-100 hover:bg-slab/40 active:scale-[0.985]')}>
      {inner}
    </button>
  ) : (
    <div className={base}>{inner}</div>
  )
}
