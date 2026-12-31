import { cx } from '@/lib/cx'
import { Plate } from '@/ui/Plate'

/** Which of my flats this is for, as the plates on their doors. */
export function FlatChoice({ flats, value, onChange, label, className }: { flats: { unitId: string; unit: string; note?: string; off?: boolean }[]; value: string | undefined; onChange: (unitId: string) => void; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex flex-wrap items-center gap-2', className)}>
      {flats.map((f) => (
        <button key={f.unitId} type="button" role="radio" aria-checked={f.unitId === value} disabled={f.off} onClick={() => onChange(f.unitId)} className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-2.5 disabled:opacity-45', f.unitId === value ? 'bg-enamel-soft shadow-[inset_0_0_0_2px_var(--enamel-text)]' : 'bg-slab')}>
          <Plate label={f.unit} size={f.note ? 's' : 'm'} />
          {f.note && <span className="t-small">{f.note}</span>}
        </button>
      ))}
    </div>
  )
}
