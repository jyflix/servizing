import { WifiSlash } from '@phosphor-icons/react'
import { useSyncExternalStore } from 'react'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'

const watch = (tell: () => void) => {
  window.addEventListener('online', tell)
  window.addEventListener('offline', tell)
  return () => {
    window.removeEventListener('online', tell)
    window.removeEventListener('offline', tell)
  }
}

/** Beside a button that keeps turning because the signal is gone. Money must not be sent twice, so it says that this goes by itself. */
export function NoSignal({ sending, className }: { sending: boolean; className?: string }) {
  const { t } = useWords()
  const online = useSyncExternalStore(watch, () => navigator.onLine)
  if (!sending || online) return null
  return (
    <p role="status" className={cx('flex items-start gap-2.5 rounded-control bg-bay-soft px-3.5 py-2.5 t-label text-bay-text', className)}>
      <WifiSlash size={19} weight="bold" className="shrink-0" aria-hidden />
      {t('No connection. This goes by itself when the signal is back. Keep the page open.', 'नेटवर्क नहीं है। सिग्नल आते ही यह अपने आप चला जाएगा। पेज खुला रखें।')}
    </p>
  )
}
