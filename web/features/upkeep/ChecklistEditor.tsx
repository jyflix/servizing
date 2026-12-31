import { CheckCircle, DotsSixVertical, Gauge as GaugeIcon, Plus, Trash } from '@phosphor-icons/react'
import { Reorder, useDragControls } from 'motion/react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { newId } from '@shared/ids'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { spring } from '@/motion/tokens'
import { Button, IconButton } from '@/ui/Button'
import { Field, Input } from '@/ui/Form'
import { Segmented } from '@/ui/Segmented'
import { Gauge } from './Gauge'
import { UNITS, type Draft } from './starters'
import { useUpkeepWords } from './words'

/** One line of the list while it is being written. The key stays with the line through every change of order. */
export interface LineDraft extends Draft {
  key: string
}
export const asLines = (checks: readonly Draft[]): LineDraft[] => checks.map((c) => ({ ...c, key: c.id ?? newId('new') }))

const asNumber = (s: string): number | undefined => {
  const n = Number(s.replace(',', '.'))
  return s.trim() === '' || !Number.isFinite(n) ? undefined : n
}

/** What has to be looked at, in the order somebody walks around the machine. Lines are dragged by their handle, or moved with the arrow keys. */
export function ChecklistEditor({ lines, onChange }: { lines: LineDraft[]; onChange: (lines: LineDraft[]) => void }) {
  const { t } = useUpkeepWords()
  const [open, setOpen] = useState<string | null>(null)
  const change = (key: string, next: Partial<LineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...next } : l)))
  const move = (key: string, by: number) => {
    const i = lines.findIndex((l) => l.key === key)
    const to = i + by
    if (to < 0 || to >= lines.length) return
    const next = [...lines]
    next.splice(to, 0, ...next.splice(i, 1))
    onChange(next)
  }
  const add = () => {
    const key = newId('new')
    onChange([...lines, { key, label: '', kind: 'tick' }])
    setOpen(key)
  }
  return (
    <div>
      <Reorder.Group axis="y" values={lines} onReorder={onChange} as="ol" className="space-y-2">
        {lines.map((l, i) => (
          <OneLine key={l.key} line={l} n={i + 1} open={open === l.key} onOpen={() => setOpen(open === l.key ? null : l.key)} onChange={(next) => change(l.key, next)} onMove={(by) => move(l.key, by)} onRemove={() => { onChange(lines.filter((x) => x.key !== l.key)); if (open === l.key) setOpen(null) }} onNext={add} />
        ))}
      </Reorder.Group>
      {lines.length < 40 && <Button tone="line" size="m" full icon={Plus} className="mt-2" onClick={add}>{t('Add a check', 'जांच जोड़ें')}</Button>}
    </div>
  )
}

function OneLine({ line: l, n, open, onOpen, onChange, onMove, onRemove, onNext }: { line: LineDraft; n: number; open: boolean; onOpen: () => void; onChange: (next: Partial<LineDraft>) => void; onMove: (by: number) => void; onRemove: () => void; onNext: () => void }) {
  const { t, range, say } = useUpkeepWords()
  const drag = useDragControls()
  const handle = useRef<HTMLButtonElement>(null)
  // What is typed is kept as text, so that "2." on the way to "2.5" does not turn into "2".
  const [min, setMin] = useState(l.min === undefined ? '' : String(l.min))
  const [max, setMax] = useState(l.max === undefined ? '' : String(l.max))
  const wrong = l.min !== undefined && l.max !== undefined && l.min > l.max
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    onMove(by)
    requestAnimationFrame(() => handle.current?.focus())
  }
  return (
    <Reorder.Item value={l} dragListener={false} dragControls={drag} transition={spring.base} as="li" className={cx('relative rounded-control bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]', open && 'shadow-[inset_0_0_0_2px_var(--enamel-text)]')} whileDrag={{ scale: 1.015, zIndex: 5, boxShadow: '0 10px 28px -10px rgb(0 0 0 / 0.4)' }}>
      <div className="flex items-center">
        <button ref={handle} type="button" aria-label={t(`Move line ${n}. Use the arrow keys.`, `लाइन ${n} को खिसकाएं`)} onPointerDown={(e) => { haptic('tap'); drag.start(e) }} onKeyDown={keys} className="grid h-14 w-11 shrink-0 cursor-grab touch-none place-items-center text-ink-3 active:cursor-grabbing">
          <DotsSixVertical size={22} weight="bold" />
        </button>
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pr-3 text-left">
          <span className={cx('min-w-0 flex-1 font-[600] leading-snug', !l.label && 'text-ink-3')}>{l.label ? say(l.label) : t('What to check', 'क्या देखना है')}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-ink-2 t-label t-num">
            {l.kind === 'number' ? <><GaugeIcon size={18} weight="duotone" aria-hidden />{range({ ...l, id: l.key }) || t('a number', 'नंबर')}</> : <><CheckCircle size={18} weight="duotone" aria-hidden />{t('OK or not', 'ठीक या नहीं')}</>}
          </span>
        </button>
      </div>
      {open && (
        <div className="space-y-4 border-t border-line px-4 pb-4 pt-4">
          <Field label={t('What to check', 'क्या देखना है')} hint={l.kind === 'tick' ? t('Written so that yes is good: "No leak at the seal".', 'ऐसे लिखें कि "ठीक है" अच्छा हो: "सील से पानी नहीं टपक रहा"।') : undefined}>
            <Input value={l.label} onChange={(e) => onChange({ label: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (l.label.trim()) onNext() } }} maxLength={100} autoFocus autoComplete="off" />
          </Field>
          <Segmented label={t('How it is answered', 'जवाब कैसे दें')} value={l.kind} onChange={(kind) => onChange({ kind })} options={[{ value: 'tick', label: t('OK or not OK', 'ठीक या ठीक नहीं') }, { value: 'number', label: t('A number', 'एक नंबर') }]} />
          {l.kind === 'number' && (
            <div className="grid grid-cols-2 items-end gap-x-3 gap-y-3 min-[480px]:grid-cols-[1fr_1fr_1.1fr]">
              <Field label={t('Lowest', 'कम से कम')}><Input inputMode="decimal" value={min} onChange={(e) => { setMin(e.target.value); onChange({ min: asNumber(e.target.value) }) }} maxLength={9} className="t-num" /></Field>
              <Field label={t('Highest', 'ज़्यादा से ज़्यादा')}><Input inputMode="decimal" value={max} onChange={(e) => { setMax(e.target.value); onChange({ max: asNumber(e.target.value) }) }} maxLength={9} className="t-num" /></Field>
              <div className="col-span-2 row-start-1 min-[480px]:col-span-1 min-[480px]:col-start-3 min-[480px]:row-span-2">
                <Gauge item={l} value={null} className="w-full max-w-[11rem]"><span className="text-lg font-[700]">{l.unit || ' '}</span></Gauge>
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('Unit', 'यूनिट')}>
                {UNITS.map((u) => <button key={u} type="button" aria-pressed={l.unit === u} onClick={() => onChange({ unit: l.unit === u ? '' : u })} className={cx('min-h-9 rounded-full px-3 t-label', l.unit === u ? 'bg-ink text-paper' : 'bg-slab hover:bg-slab-2')}>{u}</button>)}
                <input value={UNITS.some((u) => u === l.unit) ? '' : (l.unit ?? '')} onChange={(e) => onChange({ unit: e.target.value })} maxLength={12} aria-label={t('Another unit', 'दूसरी यूनिट')} placeholder={t('other', 'और')} className="min-h-9 w-20 rounded-full bg-slab px-3 outline-none t-label placeholder:text-ink-3 focus:shadow-[inset_0_0_0_2px_var(--enamel-text)]" />
              </div>
            </div>
          )}
          {wrong && <p role="alert" className="text-stop-text t-label">{t('The lowest is above the highest.', 'कम से कम वाला ज़्यादा से बड़ा है।')}</p>}
          <div className="flex justify-between">
            <IconButton icon={Trash} label={t('Remove this line', 'यह लाइन हटाएं')} tone="slab" onClick={onRemove} />
            <Button size="s" tone="slab" onClick={onOpen}>{t('Done', 'हो गया')}</Button>
          </div>
        </div>
      )}
    </Reorder.Item>
  )
}
