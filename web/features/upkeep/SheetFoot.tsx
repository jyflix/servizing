import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

/** The main button of a form in a sheet, always in view. It covers the padding under the scrolling part too, so nothing shows below it. */
export function SheetFoot({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('sticky bottom-[calc(-1rem-var(--safe-bottom))] z-[6] -mx-5 !-mb-[calc(1rem+var(--safe-bottom))] flex gap-3 border-t border-line bg-paper px-5 pb-[calc(0.875rem+var(--safe-bottom))] pt-3', className)}>{children}</div>
}
