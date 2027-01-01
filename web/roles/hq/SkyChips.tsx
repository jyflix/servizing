import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'

/**
 * Chips that lie on the sky. The ordinary ones take their colours from the theme, and the sky takes its from the hour: by night a
 * dark chip would vanish, and the only one that is on would look like the only one that is off.
 */
export function SkyChips<T extends string>({ value, onChange, options, label, dark, className }: { value: T | null; onChange: (v: T) => void; options: readonly { value: T; label: string; count?: number }[]; label: string; dark: boolean; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cx('scroll-x flex gap-2 px-4 py-[5px] md:px-6', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              haptic('tap')
              onChange(o.value)
            }}
            className={cx(
              'inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 t-label transition-[transform,background-color,color] duration-100 active:scale-95',
              on ? 'font-[680]' : '',
              dark
                ? on ? 'bg-white text-[#14201a]' : 'bg-black/25 text-white shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.4)] hover:bg-black/40'
                : on ? 'bg-[#14201a] text-white' : 'bg-white/75 text-[#14201a] shadow-[inset_0_0_0_1.5px_rgb(20_32_26/0.14)] hover:bg-white',
            )}
          >
            <span className="pt-[0.08em]">{o.label}</span>
            {o.count !== undefined && <span className="opacity-65 t-num">{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
