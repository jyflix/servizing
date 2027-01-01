import { TREES, type TreeId } from '@shared/catalog'
import { dayPart } from '@shared/time'
import { lights } from '@/art/light'
import { Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'

const ids = Object.keys(TREES) as TreeId[]

/** Eight trees to be known by. Those another society already stands under say so, but can still be chosen. */
export function TreePicker({ value, onChange, taken = {} }: { value: TreeId | null; onChange: (t: TreeId) => void; taken?: Partial<Record<TreeId, string>> }) {
  const light = lights[dayPart()]
  return (
    <div role="radiogroup" aria-label="Tree" className="grid grid-cols-4 gap-2">
      {ids.map((t) => {
        const on = t === value
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              haptic('tap')
              onChange(t)
            }}
            className={cx('flex min-w-0 flex-col items-center overflow-hidden rounded-control pb-1.5 transition-[transform,box-shadow] duration-100 active:scale-[0.97]', on ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab/60')}
          >
            <svg viewBox="-34 -74 68 80" className="h-[4.25rem] w-full" aria-hidden>
              <rect x={-60} y={-1} width={120} height={8} fill={light.ground} opacity={0.6} />
              <Tree x={0} kind={t} light={lights.day} seed={ids.indexOf(t) + 3} sway={false} />
            </svg>
            <span className="mt-1 max-w-full truncate px-1 t-small font-[620]">{TREES[t].name}</span>
            <span className={cx('line-clamp-2 h-8 max-w-full text-balance px-1 text-[0.75rem] leading-4', on ? 'opacity-75' : 'text-ink-3')}>{taken[t] ?? ''}</span>
          </button>
        )
      })}
    </div>
  )
}
