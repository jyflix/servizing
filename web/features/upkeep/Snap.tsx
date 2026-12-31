import { Camera, CloudSlash, Trash } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { cx } from '@/lib/cx'
import { useFileUrl } from '@/lib/files'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Spinner } from '@/ui/Button'
import { keepShot, type Shot } from './answers'

/** One photo, straight from the camera. Without a signal it stays on the phone and goes up later, so nobody has to wait for it. */
export function Snap({ shot, onChange, prompt, tall }: { shot: Shot | null; onChange: (shot: Shot | null) => void; prompt?: string; tall?: boolean }) {
  const { t } = useWords()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const { url } = useFileUrl(shot?.id)
  const take = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await keepShot(file))
      haptic('light')
    } catch (e) {
      toast((e as Error).message, { tone: 'bad' })
    }
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  return (
    <div>
      {shot ? (
        <div className={cx('relative overflow-hidden rounded-2xl bg-slab', tall ? 'h-44' : 'h-32')}>
          {(url ?? shot.data) && <img src={url ?? shot.data} alt={t('Your photo', 'आपकी फ़ोटो')} className="size-full object-cover" />}
          {!shot.id && <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-1 text-white t-small"><CloudSlash size={16} weight="bold" aria-hidden />{t('On this phone, goes up later', 'फ़ोन में है, बाद में जाएगी')}</span>}
          <button type="button" aria-label={t('Remove photo', 'फ़ोटो हटाएं')} onClick={() => onChange(null)} className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-black/65 text-white active:scale-90">
            <Trash size={20} weight="bold" />
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={cx('flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slab-2 px-4 font-[620] text-ink-2 transition-colors active:bg-slab', tall ? 'min-h-24' : 'min-h-16')}>
          {busy ? <Spinner size={26} /> : <Camera size={30} weight="duotone" aria-hidden />}
          {prompt ?? t('Take a photo', 'फ़ोटो लें')}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
    </div>
  )
}
