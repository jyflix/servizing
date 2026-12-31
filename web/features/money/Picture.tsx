import { ArrowSquareOut, FilePdf, ImageBroken } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { cx } from '@/lib/cx'
import { useFileUrl } from '@/lib/files'
import { useWords } from '@/lib/i18n'
import { Skeleton } from '@/ui/Feedback'
import { OpenFile } from '@/ui/Pdf'
import { Photo } from '@/ui/Photo'

/**
 * A picture sent as proof, whole and at its own shape: a payment screenshot is tall, a cheque is wide, and the sum may stand at any
 * edge of either. `most` is the tallest it may get, in rem. A tap opens it large. A file that is no picture gets a link instead.
 */
export function Picture({ id, alt, most, className }: { id: string; alt: string; most: number; className?: string }) {
  const { t } = useWords()
  const { url, failed } = useFileUrl(id)
  const [shape, setShape] = useState<number | 'file' | null>(null)
  useEffect(() => {
    if (!url) return
    let on = true
    const img = new Image()
    img.addEventListener('load', () => on && setShape(img.naturalWidth / Math.max(1, img.naturalHeight)))
    img.addEventListener('error', () => on && setShape('file'))
    img.src = url
    return () => {
      on = false
    }
  }, [url])
  if (failed) return <p className={cx('flex items-center gap-2.5 rounded-2xl bg-slab p-4 t-label text-ink-2', className)}><ImageBroken size={24} weight="duotone" className="shrink-0" aria-hidden />{t('This picture can no longer be opened.', 'यह फ़ोटो अब नहीं खुल सकती।')}</p>
  if (!url || shape === null) return <Skeleton className={cx('aspect-[3/4] w-full !rounded-2xl', className)} />
  if (shape === 'file')
    return (
      <OpenFile url={url} className={cx('flex min-h-16 items-center gap-3 rounded-2xl bg-slab p-4 font-[640] text-enamel-text hover:bg-slab-2', className)}>
        <FilePdf size={30} weight="duotone" className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{alt}</span>
        <ArrowSquareOut size={18} weight="bold" className="shrink-0" aria-label={t('opens in a new tab', 'नए टैब में खुलेगा')} />
      </OpenFile>
    )
  return (
    <span className={cx('block w-full [&>button]:size-full', className)} style={{ aspectRatio: shape, maxWidth: `${most * shape}rem` }}>
      <Photo id={id} alt={alt} className="size-full" />
    </span>
  )
}
