import { Bicycle, Car, Lightning, Moped, Motorcycle, PencilSimple, type Icon } from '@phosphor-icons/react'
import { fmtVehicle } from '@shared/format'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { vehicleWords, type VehicleKind } from './words'

export const vehicleIcon: Record<VehicleKind, Icon> = { car: Car, bike: Motorcycle, scooter: Moped, cycle: Bicycle }

/** Taxis carry a T at the start of their series, and wear black on yellow. Electric vehicles wear white on green. */
const coat = (number: string, electric: boolean) => {
  if (electric) return { background: '#1f7a43', color: '#fff', edge: '#fff' }
  return /^[A-Z]{2}\d{1,2}T/.test(number) ? { background: '#f7c51e', color: '#17150c', edge: '#17150c' } : { background: '#fdfdfb', color: '#17150c', edge: '#17150c' }
}

/** A vehicle as anyone would recognise it: its own number plate. Two-wheelers have theirs in two lines. */
export function NumberPlate({ number, kind, electric, size = 'm', className }: { number: string; kind: VehicleKind; electric?: boolean; size?: 's' | 'm'; className?: string }) {
  const { t } = useWords()
  const I = vehicleIcon[kind]
  if (!number)
    return (
      <span className={cx('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slab font-[640]', size === 's' ? 'px-2 py-1 t-small' : 'px-3 py-2', className)}>
        <I size={size === 's' ? 16 : 20} weight="bold" aria-hidden />
        {t(vehicleWords[kind].en, vehicleWords[kind].hi)}
      </span>
    )
  const { background, color, edge } = coat(number, Boolean(electric))
  const parts = fmtVehicle(number).split(' ')
  const two = kind !== 'car' && size === 'm' && parts.length > 2
  return (
    <span
      style={{ background, color, boxShadow: `inset 0 0 0 1px ${background}, inset 0 0 0 ${size === 's' ? 2 : 2.5}px ${edge}, 0 1px 2px rgb(10 18 14 / 0.3)` }}
      className={cx('inline-flex shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded-[0.4rem] font-[780] leading-none tracking-[0.03em] [font-stretch:88%] t-num', size === 's' ? 'text-[0.875rem]' : 'text-[1.1875rem]', className)}
    >
      {size === 'm' && (
        <span className="my-[2.5px] ml-[2.5px] flex w-[1.05rem] flex-col items-center justify-end gap-0.5 rounded-l-[0.25rem] bg-[#1c49b8] pb-1 text-[0.4375rem] font-[700] tracking-normal text-white" aria-hidden>
          <span className="size-[0.45rem] rounded-full border border-[#cfe0ff] border-dotted" />
          IND
        </span>
      )}
      <span className={cx('relative top-[0.05em] text-center leading-none', size === 's' ? 'px-2 py-[0.3em]' : two ? 'px-2.5 py-1.5' : 'px-2.5 py-[0.5em]')}>
        {two ? (
          <>
            <span className="block leading-none">{parts.slice(0, 2).join(' ')}</span>
            <span className="mt-0.5 block leading-none">{parts.slice(2).join(' ')}</span>
          </>
        ) : (
          parts.join(' ')
        )}
      </span>
    </span>
  )
}

export interface VehicleLine {
  id: string
  kind: VehicleKind
  number: string
  model: string
  colour: string
  slot: string
  electric: boolean
}
/** What it is and where it stands: "White Creta. Parking B-12". */
export function vehicleLine(v: Pick<VehicleLine, 'kind' | 'model' | 'colour' | 'slot'>, t: (en: string, hi: string) => string): string {
  const what = [v.colour, v.model || t(vehicleWords[v.kind].en, vehicleWords[v.kind].hi).toLowerCase()].filter(Boolean).join(' ')
  const named = what.charAt(0).toUpperCase() + what.slice(1)
  return v.slot ? t(`${named}. Parking ${v.slot}`, `${named}। पार्किंग ${v.slot}`) : named
}

/** One vehicle in a list, by its plate. Tapping it opens it for changes. */
export function VehicleRow({ vehicle: v, onEdit }: { vehicle: VehicleLine; onEdit?: () => void }) {
  const { t } = useWords()
  const inner = (
    <>
      {/* The words stand beside the plate where there is room for them, and under it where there is not. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3.5 gap-y-2">
        <NumberPlate number={v.number} kind={v.kind} electric={v.electric} />
        <span className="min-w-0 flex-1 basis-36 t-label text-ink-2 [overflow-wrap:anywhere]">
          {vehicleLine(v, t)}
          {v.electric && <span className="mt-0.5 flex items-center gap-1 t-small text-go-text"><Lightning size={13} weight="fill" className="shrink-0" aria-hidden />{t('Electric', 'इलेक्ट्रिक')}</span>}
        </span>
      </span>
    </>
  )
  const line = 'flex min-h-[4.25rem] w-full items-center gap-3.5 px-4 py-3 text-left'
  return (
    <li>
      {onEdit ? (
        <button type="button" onClick={onEdit} aria-label={`${t(`Change ${v.number ? fmtVehicle(v.number) : 'the cycle'}`, `${v.number ? fmtVehicle(v.number) : 'साइकिल'} बदलें`)}. ${vehicleLine(v, t)}${v.electric ? `. ${t('Electric', 'इलेक्ट्रिक')}` : ''}`} className={cx(line, 'transition-colors duration-100 hover:bg-slab/50 active:bg-slab')}>
          {inner}
          <PencilSimple size={17} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
        </button>
      ) : (
        <div className={line}>{inner}</div>
      )}
    </li>
  )
}
