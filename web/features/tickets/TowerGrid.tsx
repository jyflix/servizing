import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { placeHi, type placesFor } from './places'

/** Lift, lobby, stairs and terrace down the side, the towers across: any of them in one tap, however many towers there are. */
export function TowerGrid({ groups, onPick, big }: { groups: ReturnType<typeof placesFor>; onPick: (place: string, first: string[]) => void; big?: boolean }) {
  const { t } = useWords()
  const rows = groups[0]?.list ?? []
  return (
    <div className={big ? 'space-y-2' : 'space-y-1.5'}>
      {rows.map((p, row) => (
        <div key={p.en} className="flex items-center gap-3">
          <span className={cx('flex shrink-0 items-center gap-2 font-[620]', big ? 'w-[5.75rem]' : 'w-24')}>
            <p.icon size={big ? 24 : 20} weight="duotone" className="text-ink-2" aria-hidden />
            {t(p.en, p.hi)}
          </span>
          <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {groups.map((g) => {
              const place = g.list[row]!
              return (
                <button
                  key={place.name}
                  type="button"
                  onClick={() => {
                    haptic('light')
                    onPick(place.name, place.first)
                  }}
                  aria-label={t(place.name, placeHi(place.name))}
                  className={cx('grid place-items-center rounded-xl px-3 font-[700] transition-transform duration-100 active:scale-95', big ? 'h-14 min-w-12 flex-1 bg-card text-lg shadow-[inset_0_0_0_1.5px_var(--slab-2)]' : 'h-11 min-w-12 bg-slab hover:bg-slab-2')}
                >
                  {g.title.replace('Tower ', '')}
                </button>
              )
            })}
          </span>
        </div>
      ))}
    </div>
  )
}
