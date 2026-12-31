import { FilePdf, ImageSquare, Paperclip, X } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { useScope, sayUnreached } from '@/lib/api'
import { cx } from '@/lib/cx'
import { shrink } from '@/lib/files'
import { haptic } from '@/lib/haptics'
import { useWords, sayHere } from '@/lib/i18n'
import { authHeaders, session } from '@/lib/session'
import { toast } from '@/lib/toast'
import { IconButton, Spinner } from '@/ui/Button'
import { FileSheet } from './FileView'
import { fileSize, isPdf, type StoredFile } from './words'

const LIMIT = 4 * 1024 * 1024

/** The paper itself: a sheet with its corner turned, marked with what kind of file it is. */
export function PaperIcon({ mime, className }: { mime: string | null; className?: string }) {
  return (
    <span className={cx('relative grid h-12 w-10 shrink-0 place-items-center overflow-hidden rounded-md rounded-tr-[0.875rem] bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]', className)} aria-hidden>
      <span className="absolute right-0 top-0 size-3.5 rounded-bl-md bg-slab-2" />
      {isPdf(mime) ? <FilePdf size={22} weight="duotone" className="mt-1.5 text-stop-text" /> : <ImageSquare size={22} weight="duotone" className="mt-1.5 text-enamel-text" />}
    </span>
  )
}

/** Something attached. Opens over the page it belongs to, so nobody loses their place. */
export function FileRow({ file, title, still }: { file: StoredFile; title: string; still?: boolean }) {
  const { t } = useWords()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" disabled={still} onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl bg-slab/55 p-3 text-left transition-colors duration-100 enabled:hover:bg-slab enabled:active:bg-slab-2">
        <PaperIcon mime={file.mime} />
        <span className="min-w-0 flex-1">
          <span className="block font-[620] leading-snug [overflow-wrap:anywhere]">{file.name || title}</span>
          <span className="mt-0.5 block text-ink-3 t-small">{isPdf(file.mime) ? 'PDF' : t('Picture', 'तस्वीर')}, {fileSize(file.size)}</span>
        </span>
        <span className="shrink-0 pr-1 text-enamel-text t-label">{t('Open', 'खोलें')}</span>
      </button>
      <FileSheet file={open ? file : null} title={title} onClose={() => setOpen(false)} />
    </>
  )
}

/** Adds one PDF or picture. It uploads by itself while the rest of the form is filled in. */
export function FilePicker({ value, onChange, prompt }: { value: StoredFile | null; onChange: (f: StoredFile | null) => void; prompt?: string }) {
  const { t } = useWords()
  const scope = useScope()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = async (list: FileList | null) => {
    const file = list?.[0]
    if (!file) return
    setBusy(true)
    try {
      const body = await shrink(file, 2000).catch(() => { throw new Error(sayHere('We could not read that picture. Please try another.', 'यह फ़ोटो नहीं खुली। दूसरी चुनें।')) })
      if (body.size > LIMIT) throw new Error(sayHere(`That file is ${fileSize(body.size)}. The limit is 4 MB, so please save a smaller copy.`, `यह फ़ाइल ${fileSize(body.size)} की है। 4 MB तक की ही भेजी जा सकती है, इसलिए छोटी कॉपी बनाएं।`))
      // Sent with the society in the address, so head office can attach files to the society it is looking into.
      const res = await session.transport.fetch(`/api/files?kind=document&name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { ...authHeaders(scope), 'content-type': body.type || 'application/octet-stream' }, body })
      const out = (await res.json().catch(() => null)) as { id?: string; mime?: string; size?: number; message?: string } | null
      if (!res.ok || !out?.id) throw new Error(out?.message ?? sayHere('The upload did not go through. Please try again.', 'फ़ाइल नहीं पहुंची। फिर कोशिश करें।'))
      haptic('light')
      onChange({ id: out.id, name: file.name, mime: out.mime ?? body.type, size: out.size ?? body.size })
    } catch (e) {
      toast(e instanceof TypeError ? sayUnreached() : (e as Error).message, { tone: 'bad' })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div>
      {value ? (
        <div className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-[inset_0_0_0_1.5px_var(--slab-2)]">
          <PaperIcon mime={value.mime} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-[620]">{value.name}</span>
            <span className="block text-ink-3 t-small">{fileSize(value.size)}</span>
          </span>
          <IconButton icon={X} label={t('Remove the file', 'फ़ाइल हटाएं')} size={40} onClick={() => onChange(null)} />
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files) }}
          className="flex min-h-16 w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slab-2 px-4 text-ink-2 transition-colors hover:bg-slab/50 active:bg-slab"
        >
          {busy ? <Spinner size={22} /> : <Paperclip size={22} weight="bold" aria-hidden />}
          <span className="t-label">{busy ? t('Adding it', 'जोड़ रहे हैं') : (prompt ?? t('Add a PDF or a picture', 'PDF या तस्वीर जोड़ें'))}</span>
        </button>
      )}
      <input ref={input} type="file" accept="application/pdf,image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files)} />
    </div>
  )
}
