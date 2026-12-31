import { ArrowSquareOut, DownloadSimple, FilePdf } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { useScope } from '@/lib/api'
import { cx } from '@/lib/cx'
import { download } from '@/lib/download'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { authHeaders, session } from '@/lib/session'
import { Button, buttonClass } from '@/ui/Button'
import { Skeleton, Trouble } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { fileSize, isPdf, type StoredFile } from './words'

interface Got {
  url: string
  blob: Blob
}
/** The file fetched once, as an address this page may show, open or save. */
export function useFile(id: string | null): { file: Got | null; failed: boolean; retry: () => void } {
  const scope = useScope()
  const [state, setState] = useState<{ id: string; got: Got | null } | null>(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!id) return
    let on = true
    let url = ''
    session.transport
      .fetch(`/api/files/${id}`, { headers: authHeaders(scope) })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('missing'))))
      .then((blob) => {
        if (!on) return
        url = URL.createObjectURL(blob)
        setState({ id, got: { url, blob } })
      })
      .catch(() => on && setState({ id, got: null }))
    return () => {
      on = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, scope, again])
  const mine = state?.id === id ? state : null
  return { file: mine?.got ?? null, failed: Boolean(mine && !mine.got), retry: () => { setState(null); setAgain((n) => n + 1) } }
}

/** iPhones show only the first page of a PDF inside another page, so there it opens on its own. */
const showsPdf = (): boolean => navigator.pdfViewerEnabled && !/iPhone|iPad|iPod/.test(navigator.userAgent)

/** A document drawn in place. Where the browser cannot draw a PDF inside a page, reading it is one tap away. */
export function FileView({ file, got, failed, retry, className }: { file: StoredFile; got: Got | null; failed: boolean; retry: () => void; className?: string }) {
  const { t } = useWords()
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const on = (e: SecurityPolicyViolationEvent) => e.effectiveDirective === 'frame-src' && setBlocked(true)
    document.addEventListener('securitypolicyviolation', on)
    return () => document.removeEventListener('securitypolicyviolation', on)
  }, [])
  const name = file.name || t('The document', 'दस्तावेज़')
  if (failed) return <Trouble error={new Error(t('This file could not be opened. It may have been removed.', 'यह फ़ाइल नहीं खुली। शायद हटा दी गई है।'))} retry={retry} compact />
  if (!got) return <Skeleton className={cx('w-full', className)} />
  if (!isPdf(file.mime)) return <img src={got.url} alt={name} className="mx-auto w-full rounded-2xl" />
  if (showsPdf() && !blocked) return <iframe src={`${got.url}#view=FitH&navpanes=0`} title={name} className={cx('w-full rounded-2xl border-0 bg-slab', className)} />
  return (
    <a href={got.url} target="_blank" rel="noreferrer" className="grid min-h-72 place-items-center rounded-2xl bg-slab/60 p-8 text-center active:bg-slab">
      <span>
        <FilePdf size={64} weight="duotone" className="mx-auto text-stop-text" aria-hidden />
        <span className="mt-3 block t-heading">{t('Open it to read', 'पढ़ने के लिए खोलें')}</span>
        <span className="mt-1 block text-ink-2 t-label">PDF, {fileSize(file.size)}</span>
      </span>
    </a>
  )
}

export function FileActions({ got, name, size = 'm' }: { got: Got | null; name: string; size?: 's' | 'm' }) {
  const { t } = useWords()
  return (
    <>
      <a href={got?.url} target="_blank" rel="noreferrer" aria-disabled={!got} className={cx(buttonClass(size === 's' ? 'slab' : 'enamel', size), !got && 'pointer-events-none opacity-45')}>
        <ArrowSquareOut size={20} weight="bold" aria-hidden />
        <span className="pt-[0.1em]">{t('Open on its own', 'अलग से खोलें')}</span>
      </a>
      <Button tone="slab" size={size} icon={DownloadSimple} disabled={!got} onClick={() => got && download(name, got.blob, got.blob.type)}>{t('Save', 'सेव करें')}</Button>
    </>
  )
}

/** The same, over whatever page it was opened from. */
export function FileSheet({ file, title, sub, onClose, action }: { file: StoredFile | null; title: ReactNode; sub?: ReactNode; onClose: () => void; action?: ReactNode }) {
  const [kept, setKept] = useState(file)
  if (file && file !== kept) setKept(file)
  const { file: got, failed, retry } = useFile(file?.id ?? null)
  const name = kept?.name || (typeof title === 'string' ? title : 'document')
  // Just what is left of the sheet, so the page of the document scrolls and the sheet around it does not.
  const height = useWide() ? 'h-[calc(100dvh-13rem)]' : 'h-[calc(92dvh-14rem)]'
  return (
    <Sheet open={Boolean(file)} onClose={onClose} title={title} sub={sub} kind="side" width={820} footer={<div className="flex flex-wrap items-center gap-2.5 [&>*]:grow min-[600px]:[&>*]:grow-0"><FileActions got={got} name={name} />{action}</div>}>
      {kept && <FileView file={kept} got={got} failed={failed} retry={retry} className={height} />}
    </Sheet>
  )
}
