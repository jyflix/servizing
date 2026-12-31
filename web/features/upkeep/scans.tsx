import { ArrowSquareOut, DownloadSimple, FilePdf, FileText, Paperclip, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { useScope } from '@/lib/api'
import { cx } from '@/lib/cx'
import { download } from '@/lib/download'
import { shrink } from '@/lib/files'
import { haptic } from '@/lib/haptics'
import { authHeaders, session } from '@/lib/session'
import { toast } from '@/lib/toast'
import { Button, buttonClass, IconButton, Spinner } from '@/ui/Button'
import { Skeleton, Trouble } from '@/ui/Feedback'
import { useUpkeepWords } from './words'

export interface Scan {
  id: string
  name: string
}
const LIMIT = 4 * 1024 * 1024

/**
 * Puts a scan or a photo of a paper on the server. It goes in as something of the plant room, which everyone who may see the licence
 * may open. The server takes only pictures there so far; a PDF it refuses is stored as a document, which others cannot open yet.
 */
async function send(body: Blob, name: string, scope: string | null): Promise<string> {
  const post = (kind: string) => session.transport.fetch(`/api/files?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...authHeaders(scope), 'content-type': body.type || 'application/octet-stream' }, body })
  let res = await post('upkeep')
  if (res.status === 415 && body.type === 'application/pdf') res = await post('document')
  const out = (await res.json().catch(() => null)) as { id?: string; message?: string } | null
  if (!res.ok || !out?.id) throw new Error(out?.message ?? 'The upload did not go through. Please try again.')
  return out.id
}

/** One PDF or picture. It goes up by itself while the rest of the form is filled in. */
export function ScanPicker({ value, onChange, prompt, tall }: { value: Scan | null; onChange: (s: Scan | null) => void; prompt?: string; tall?: boolean }) {
  const { t } = useUpkeepWords()
  const scope = useScope()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const body = await shrink(file, 2200).catch(() => { throw new Error(t('We could not read that picture. Please try another.', 'यह तस्वीर नहीं खुली। दूसरी चुनें।')) })
      if (body.size > LIMIT) throw new Error(t('That file is over 4 MB. Please save a smaller copy.', 'फ़ाइल 4 MB से बड़ी है। छोटी कॉपी चुनें।'))
      onChange({ id: await send(body, file.name, scope), name: file.name })
      haptic('light')
    } catch (e) {
      toast(e instanceof TypeError ? t('We could not reach the server. Please try again.', 'सर्वर तक नहीं पहुंचे। फिर कोशिश करें।') : (e as Error).message, { tone: 'bad' })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div>
      {value ? (
        <div className="flex items-center gap-3 rounded-2xl bg-card p-3 pl-4 shadow-[inset_0_0_0_1.5px_var(--go)]">
          <FileText size={28} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-[620]">{value.name || t('The paper', 'कागज़')}</span>
          <IconButton icon={X} label={t('Remove the file', 'फ़ाइल हटाएं')} size={40} onClick={() => onChange(null)} />
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files[0]) }} className={cx('flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slab-2 px-4 font-[620] text-ink-2 transition-colors hover:bg-slab/50 active:bg-slab', tall ? 'min-h-28' : 'min-h-16')}>
          {busy ? <Spinner size={24} /> : <Paperclip size={24} weight="bold" aria-hidden />}
          {busy ? t('Adding it', 'जोड़ रहे हैं') : (prompt ?? t('Add a photo or a PDF', 'फ़ोटो या PDF जोड़ें'))}
        </button>
      )}
      <input ref={input} type="file" accept="application/pdf,image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
    </div>
  )
}

/** iPhones show only the first page of a PDF inside another page, so there it opens on its own. */
const showsPdf = (): boolean => navigator.pdfViewerEnabled && !/iPhone|iPad|iPod/.test(navigator.userAgent)

/** The paper as it was scanned, with a way to open it large and to save it. */
export function ScanView({ id, title }: { id: string; title: string }) {
  const { t } = useUpkeepWords()
  const scope = useScope()
  const [got, setGot] = useState<{ id: string; url: string; blob: Blob } | 'gone' | null>(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let on = true
    let url = ''
    setGot(null)
    session.transport
      .fetch(`/api/files/${id}`, { headers: authHeaders(scope) })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('missing'))))
      .then((blob) => {
        if (!on) return
        url = URL.createObjectURL(blob)
        setGot({ id, url, blob })
      })
      .catch(() => on && setGot('gone'))
    return () => {
      on = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, scope, again])
  if (got === 'gone') return <div className="card"><Trouble compact error={new Error(t('This paper could not be opened. It was added by somebody else as a PDF, or it has been removed.', 'यह कागज़ नहीं खुला। शायद किसी और ने PDF में जोड़ा था, या हटा दिया गया है।'))} retry={() => setAgain(again + 1)} /></div>
  if (!got) return <Skeleton className="h-80 rounded-2xl" />
  const pdf = got.blob.type === 'application/pdf'
  return (
    <div>
      {!pdf ? (
        <a href={got.url} target="_blank" rel="noreferrer" aria-label={t('Open it large', 'बड़ा करके देखें')}><img src={got.url} alt={title} className="max-h-[30rem] w-full rounded-2xl bg-slab object-contain" /></a>
      ) : showsPdf() ? (
        <iframe src={`${got.url}#view=FitH&navpanes=0&toolbar=0`} title={title} className="h-[28rem] w-full rounded-2xl border-0 bg-slab" />
      ) : (
        <a href={got.url} target="_blank" rel="noreferrer" className="grid min-h-56 place-items-center rounded-2xl bg-slab/60 p-8 text-center active:bg-slab">
          <span><FilePdf size={60} weight="duotone" className="mx-auto text-stop-text" aria-hidden /><span className="mt-3 block t-heading">{t('Tap to read it', 'पढ़ने के लिए दबाएं')}</span></span>
        </a>
      )}
      <div className="mt-3 flex gap-2.5">
        <a href={got.url} target="_blank" rel="noreferrer" className={buttonClass('slab', 's')}><ArrowSquareOut size={19} weight="bold" aria-hidden /><span className="pt-[0.1em]">{t('Open large', 'बड़ा खोलें')}</span></a>
        <Button tone="slab" size="s" icon={DownloadSimple} onClick={() => download(`${title}${pdf ? '.pdf' : '.jpg'}`, got.blob, got.blob.type)}>{t('Save', 'सेव करें')}</Button>
      </div>
    </div>
  )
}
