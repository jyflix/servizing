import { FilePdf } from '@phosphor-icons/react'
import { lazy, Suspense, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { framedDemo, inDemoFrame } from '@/lib/download'
import { useWords } from '@/lib/i18n'
import { Skeleton } from './Feedback'

const Paper = __DEMO_BUILD__ ? lazy(() => import('@/demo/Paper')) : null
/** iPhones show only the first page of a PDF inside another page, so there it opens on its own. */
const showsPdf = (): boolean => navigator.pdfViewerEnabled && !/iPhone|iPad|iPod/.test(navigator.userAgent)

/** A PDF drawn in place. Where the browser cannot draw one inside a page, reading it is one tap away. `url` is an object URL of `blob`. */
export function Pdf({ url, blob, title, note, className }: { url: string; blob: Blob; title: string; /** What it is, under the way to open it. */ note?: string; className?: string }) {
  const { t } = useWords()
  if (Paper && framedDemo())
    return (
      <div className={cx('overflow-y-auto rounded-2xl', className)}>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}><Paper blob={blob} title={title} /></Suspense>
      </div>
    )
  if (showsPdf()) return <iframe src={`${url}#view=FitH&navpanes=0&toolbar=0`} title={title} className={cx('w-full rounded-2xl border-0 bg-slab', className)} />
  return (
    <a href={url} target="_blank" rel="noreferrer" className="grid min-h-72 place-items-center rounded-2xl bg-slab/60 p-8 text-center active:bg-slab">
      <span>
        <FilePdf size={64} weight="duotone" className="mx-auto text-stop-text" aria-hidden />
        <span className="mt-3 block t-heading">{t('Open it to read', 'पढ़ने के लिए खोलें')}</span>
        {note && <span className="mt-1 block text-ink-2 t-label">{note}</span>}
      </span>
    </a>
  )
}

/** Opens a file in a tab of its own. */
export function OpenFile({ url, label, className, children }: { url: string | undefined; label?: string; className?: string; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" aria-label={label} aria-disabled={!url} className={cx(className, !url && 'pointer-events-none opacity-45')} onClick={(e) => { if (inDemoFrame()) e.preventDefault() }}>
      {children}
    </a>
  )
}
