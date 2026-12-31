import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { useMedia } from '@/lib/hooks'

/** The key that does the same thing. Only shown where there is a keyboard. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  const keys = useMedia('(pointer: fine) and (min-width: 900px)')
  if (!keys) return null
  return <kbd className={cx('ml-2.5 inline-grid h-[1.375rem] min-w-[1.375rem] place-items-center rounded-md bg-current/15 px-1.5 align-middle font-sans text-[0.75rem] font-[700] leading-none', className)}><span className="relative top-[0.06em]">{children}</span></kbd>
}
