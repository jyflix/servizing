import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

/**
 * The button at the foot of a form inside a sheet, always in reach. It covers the sheet's own bottom padding too, so no line of
 * the form shows below it while scrolling.
 */
export const SheetFoot = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('sticky -bottom-[calc(1rem+var(--safe-bottom))] z-10 -mx-5 -mb-[calc(1rem+var(--safe-bottom))] bg-paper px-5 pb-[calc(1rem+var(--safe-bottom))] pt-3', className)}>{children}</div>
)
