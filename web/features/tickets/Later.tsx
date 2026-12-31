import { WifiSlash } from '@phosphor-icons/react'
import { onlineManager } from '@tanstack/react-query'
import { useState, useSyncExternalStore } from 'react'
import { useSlow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { fade, rise } from '@/motion/tokens'
import { Skeleton } from '@/ui/Feedback'

const watch = (tell: () => void) => onlineManager.subscribe(tell)

/**
 * Keeps the room for something that is on its way, so nothing below it jumps. Only a slow answer gets to see the shimmer, and
 * without a signal the one that `says` so explains the wait.
 */
export function Later({ className, says }: { className: string; says?: boolean }) {
  const { t } = useWords()
  const slow = useSlow(true)
  const online = useSyncExternalStore(watch, () => onlineManager.isOnline())
  if (!online)
    return says ? (
      <p role="status" className="flex flex-col items-center gap-2 px-6 py-8 text-center text-ink-2 t-label">
        <WifiSlash size={30} weight="duotone" aria-hidden />
        {t('No signal. The rest shows here when it is back.', 'नेटवर्क नहीं है। आते ही बाकी जानकारी यहां दिखेगी।')}
      </p>
    ) : null
  return <div className={className} aria-busy={slow}>{slow && <Skeleton className="h-full !rounded-card" />}</div>
}

/**
 * How the parts of a complaint's page come in: one after the other below a slip that has just been printed, softly when they had
 * to be waited for, and not at all when they were there from the start.
 */
export function useArrive({ printing, early }: { printing: boolean; early: boolean }) {
  const [waited] = useState(early)
  return (i: number) => (printing ? rise(i) : waited && !early ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: fade } : { initial: false as const })
}
