import { fmtVehicle } from '@shared/format'
import { cx } from '@/lib/cx'

/** A vehicle's number the way it is painted on the vehicle, so it can be held against the one at the gate. Trucks and tempos carry yellow. */
export function NumberPlate({ no, size = 'm', className }: { no: string; size?: 'm' | 'l'; className?: string }) {
  return (
    <span className={cx('inline-block whitespace-nowrap rounded-lg bg-bay font-[760] leading-none tracking-[0.03em] text-bay-ink shadow-[inset_0_0_0_2px_var(--bay),inset_0_0_0_4px_var(--bay-ink)] [font-stretch:86%] t-num', size === 'l' ? 'px-5 py-3.5 text-[2rem]' : 'px-4 py-2.5 text-[1.4375rem]', className)}>
      <span className="relative top-[0.06em]">{fmtVehicle(no)}</span>
    </span>
  )
}
