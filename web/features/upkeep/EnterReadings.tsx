import { Check, Cylinder, Drop, GasPump, Lightning, Plus, Recycle, SolarPanel, TestTube, Timer, Truck, type Icon } from '@phosphor-icons/react'
import { useRef, useState, type CSSProperties } from 'react'
import { READING_KINDS, type ReadingKind } from '@shared/upkeep'
import { type Out, useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { Button, Spinner } from '@/ui/Button'
import { byDay, figure, isWild, usualOf, worthAsking, type Side } from './readings'
import { useUpkeepWords, type Reading } from './words'

export type Book = Out['assets']['readings']
export const meterIcon: Record<ReadingKind, Icon> = { grid_kwh: Lightning, dg_hours: Timer, diesel_l: GasPump, water_kl: Drop, tankers: Truck, tank_pct: Cylinder, chlorine_ppm: TestTube, stp_kl: Recycle, solar_kwh: SolarPanel }
/** What a place has: whatever has been written down in the last weeks, or everything when the book is still empty. */
export const inUse = (book: Book): Reading[] => {
  const used = book.kinds.filter((k) => k.points.length)
  return used.length ? used : book.kinds
}
export const useMeter = () => {
  const { t, lang } = useUpkeepWords()
  return {
    name: (k: ReadingKind) => READING_KINDS[k][lang],
    unit: (k: ReadingKind) => (lang === 'hi' ? READING_KINDS[k].unitHi : READING_KINDS[k].unit),
    /** A figure with its unit: `2,995 units`, `95%`. */
    amount: (k: ReadingKind, v: number) => `${figure(v)}${READING_KINDS[k].unit === '%' ? '%' : ` ${lang === 'hi' ? READING_KINDS[k].unitHi : READING_KINDS[k].unit}`}`,
    /** What a figure outside the green is: unlike the weeks before, or not what it should be in any place. */
    off: (k: ReadingKind, side: Side) => (READING_KINDS[k].normal ? (side === 'high' ? t('too high', 'ज़्यादा है') : t('too low', 'कम है')) : side === 'high' ? t('more than usual', 'आम से ज़्यादा') : t('less than usual', 'आम से कम')),
  }
}

/** Rows that come out even, or nearly: nine meters are three rows of three, or five above four, and never seven above two. */
const evenRows = (n: number): CSSProperties => ({ '--some': n % 4 === 0 || n % 4 === 3 ? 4 : 3, '--many': n <= 7 ? n : Math.ceil(n / 2) }) as CSSProperties

/** The meters of one day, side by side. Type a figure and press Enter: it is saved, and the next empty one is waiting. */
export function EnterReadings({ book, day, tall }: { book: Book; day: string; tall?: boolean }) {
  const { t } = useUpkeepWords()
  const box = useRef<HTMLDivElement>(null)
  const [all, setAll] = useState(false)
  const kinds = all ? book.kinds : inUse(book)
  const next = (from: HTMLInputElement) => {
    const inputs = [...box.current!.querySelectorAll<HTMLInputElement>('input')]
    const after = inputs.slice(inputs.indexOf(from) + 1).find((i) => !i.value) ?? inputs.find((i) => !i.value)
    if (after) after.focus()
    else from.blur()
  }
  return (
    <div>
      <div ref={box} style={evenRows(kinds.length)} className={cx('card grid overflow-clip [&>*]:shadow-[0_0_0_0.5px_var(--line)]', tall ? 'grid-cols-1' : 'grid-cols-2 min-[620px]:grid-cols-[repeat(var(--some),minmax(0,1fr))] min-[1250px]:grid-cols-[repeat(var(--many),minmax(0,1fr))]')}>
        {kinds.map((k) => <Meter key={`${k.kind}${day}`} reading={k} days={book.days} day={day} tall={tall} onNext={next} />)}
      </div>
      {!all && kinds.length < book.kinds.length && <Button size="s" tone="ghost" icon={Plus} className="mt-1" onClick={() => setAll(true)}>{t('Another meter', 'और मीटर')}</Button>}
    </div>
  )
}

function Meter({ reading: r, days, day, tall, onNext }: { reading: Reading; days: string[]; day: string; tall?: boolean; onNext: (from: HTMLInputElement) => void }) {
  const api = useApi()
  const { t } = useUpkeepWords()
  const meter = useMeter()
  const values = byDay(r, days)
  const i = days.indexOf(day)
  const saved = values[i] ?? null
  const before = values[i - 1] ?? null
  const [text, setText] = useState<string | null>(null)
  const [sure, setSure] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const save = useAct(api.assets.logReading.mutationOptions(), { touch: ['assets'], feel: 'light' })
  const band = usualOf(r)
  const typed = text === null || text === '' ? null : Number(text)
  const { most } = READING_KINDS[r.kind]
  const over = typed !== null && most !== undefined && typed > most
  const wrong = over || (typed !== null && !Number.isFinite(typed))
  const side = typed === null || wrong ? 'usual' : worthAsking(r.kind, typed, band)
  const wild = typed !== null && !wrong && isWild(r.kind, typed, band)
  const I = meterIcon[r.kind]
  const send = async (go: boolean) => {
    if (typed === null || wrong || save.busy) return
    if (typed === saved) return void (setText(null), go && input.current && onNext(input.current))
    if (wild && sure !== typed) {
      haptic('warn')
      setSure(typed)
      return
    }
    // What was typed stays in its box when it did not go in, so nobody has to walk back to the meter.
    if (!(await save.run({ kind: r.kind, value: typed, day }))) return
    setSure(null)
    // On a slow line they may have put it right since, or be at another meter by now.
    setText((now) => (now === text ? null : now))
    if (go && input.current && document.activeElement === input.current) onNext(input.current)
  }
  const shown = text ?? (saved === null ? '' : String(saved))
  return (
    <div className={cx('min-w-0', tall ? 'flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3' : 'px-4 pb-3 pt-3.5')}>
      <label className={cx('min-w-0', tall && 'flex-1')} htmlFor={`meter-${r.kind}`}>
        <span className={cx('flex items-center gap-1.5 text-ink-2', tall ? 'text-[1.0625rem] font-[620] !text-ink' : 't-label')}><I size={tall ? 24 : 18} weight="duotone" className={cx('shrink-0', !tall && 'min-[1250px]:hidden')} aria-hidden /><span className={tall ? 'leading-tight' : 'truncate'}>{meter.name(r.kind)}</span></span>
        {tall && <span className="block pl-[1.875rem] text-ink-3 t-small">{before === null ? meter.unit(r.kind) : t(`yesterday ${meter.amount(r.kind, before)}`, `कल ${meter.amount(r.kind, before)}`)}</span>}
      </label>
      <div className={cx('relative', tall ? 'w-36 shrink-0' : 'mt-1.5')}>
        <input
          ref={input}
          id={`meter-${r.kind}`}
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          placeholder="–"
          aria-invalid={wrong || undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => { setText(e.target.value.replace(/[^\d.]/g, '').slice(0, 9)); setSure(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void send(true) } else if (e.key === 'Escape') { setText(null); setSure(null) } }}
          onBlur={() => { if (!wild) void send(false) }}
          className={cx('w-full min-w-0 rounded-control bg-paper pr-9 outline-none transition-shadow duration-100 t-figure t-num placeholder:font-[500] placeholder:text-ink-3 focus:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]', tall ? 'h-14 px-3.5 text-2xl' : 'h-12 px-3 text-[1.375rem]', saved === null && text === null ? 'shadow-[inset_0_0_0_2px_var(--bay)]' : 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden>{save.busy ? <Spinner size={18} /> : saved !== null && text === null ? <Check size={18} weight="bold" className="text-go-text" /> : null}</span>
      </div>
      {!tall && <p className="mt-1.5 truncate text-ink-3 t-small">{meter.unit(r.kind)}{before !== null && t(`, ${figure(before)} before`, `, पहले ${figure(before)}`)}</p>}
      {(side !== 'usual' || sure !== null || over) && (
        <div className={cx('t-small', tall ? 'basis-full' : 'mt-1')} role="status">
          {over ? (
            <span className="font-[640] text-stop-text">{t(`It cannot be more than ${meter.amount(r.kind, most)}`, `${meter.amount(r.kind, most)} से ज़्यादा नहीं हो सकता`)}</span>
          ) : sure !== null ? (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void send(true)} className="min-h-10 w-full rounded-xl bg-bay px-2 font-[680] text-bay-ink">{t(`${figure(sure)}? Yes, save it`, `${figure(sure)}? हां, सेव करें`)}</button>
          ) : (
            <span className="inline-block font-[640] text-bay-text first-letter:uppercase">{meter.off(r.kind, side)}</span>
          )}
        </div>
      )}
    </div>
  )
}
