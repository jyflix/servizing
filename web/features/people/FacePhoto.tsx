import { Camera } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { useWords } from '@/lib/i18n'
import { upload } from '@/lib/files'
import { toast } from '@/lib/toast'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Button'

/** A helper's face, large enough to compare. Where there is none yet, tapping it takes one. */
export function FacePhoto({ name, photoId, size, onTaken }: { name: string; photoId: string | null; size: number; onTaken: (photoId: string) => Promise<unknown> }) {
  const { t } = useWords()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const take = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      await onTaken(await upload(file, 'helper', file.name))
    } catch (e) {
      toast((e as Error).message, { tone: 'bad' })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <Avatar name={name} photoId={photoId} size={size} className="!rounded-[1.5rem]" />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={photoId ? t(`Take a new photo of ${name}`, `${name} की नई फ़ोटो लें`) : t(`Take a photo of ${name}`, `${name} की फ़ोटो लें`)} className={photoId ? 'absolute -bottom-1.5 -right-1.5 grid size-11 place-items-center rounded-full bg-card shadow-lift active:scale-90' : 'absolute inset-0 flex items-end overflow-hidden rounded-[1.5rem] active:brightness-95'}>
        {photoId ? busy ? <Spinner size={20} /> : <Camera size={21} weight="bold" aria-hidden /> : <span className="flex w-full items-center justify-center gap-1.5 bg-ink/80 py-2 text-paper t-label">{busy ? <Spinner size={18} /> : <Camera size={18} weight="bold" aria-hidden />}{t('Take a photo', 'फ़ोटो लें')}</span>}
      </button>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
    </span>
  )
}
