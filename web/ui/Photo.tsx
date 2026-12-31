import { Camera, ImageBroken, Images, Trash } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, useState } from 'react'
import { cx } from '@/lib/cx'
import { upload, useFileUrl, type PhotoKind } from '@/lib/files'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Spinner } from './Button'
import { Sheet } from './Sheet'

/** A stored photo by id. Fades in, and opens large when tapped unless `still`. */
export function Photo({ id, alt, className, still }: { id: string; alt: string; className?: string; still?: boolean }) {
  const { t } = useWords()
  const { url, failed } = useFileUrl(id)
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const inner = (
    <>
      {failed ? <span className="absolute inset-0 grid place-items-center text-ink-3"><ImageBroken size={26} aria-label={t('Photo no longer available', 'फ़ोटो अब नहीं है')} /></span> : url && <img src={url} alt={alt} onLoad={() => setReady(true)} className={cx('absolute inset-0 size-full object-cover transition-opacity duration-200', ready ? 'opacity-100' : 'opacity-0')} />}
    </>
  )
  const box = cx('relative block overflow-hidden rounded-2xl bg-slab', className)
  if (still || failed) return <span className={box}>{inner}</span>
  return (
    <>
      <button type="button" className={cx(box, 'transition-transform active:scale-[0.98]')} onClick={() => setOpen(true)} aria-label={t(`Open photo: ${alt}`, `फ़ोटो खोलें: ${alt}`)}>
        {inner}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={alt} width={760}>
        {url && <img src={url} alt={alt} className="mx-auto max-h-[70dvh] w-auto rounded-2xl" />}
      </Sheet>
    </>
  )
}

/** Take or choose photos. Each uploads by itself while the person carries on with the form. */
export function PhotoPicker({ ids, onChange, kind, max = 4, label, prompt, onBusy }: { ids: string[]; onChange: (ids: string[]) => void; kind: PhotoKind; max?: number; label?: string; prompt?: string; /** True while a photo is going up: a form sent now would leave it out. */ onBusy?: (busy: boolean) => void }) {
  const { t } = useWords()
  const [busy, setBusy] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  // A photo takes a while to go up. By then the form around it has gone on, so its newest `onChange` is the one to call.
  const latest = useRef({ ids, onChange })
  latest.current = { ids, onChange }
  const id = useId()
  const going = busy > 0
  useEffect(() => onBusy?.(going), [going]) // eslint-disable-line react/exhaustive-deps
  const take = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, max - ids.length)
    setBusy((b) => b + files.length)
    for (const f of files) {
      try {
        const fileId = await upload(f, kind, f.name)
        haptic('light')
        latest.current.onChange([...latest.current.ids, fileId])
      } catch (e) {
        toast((e as Error).message, { tone: 'bad' })
      } finally {
        setBusy((b) => b - 1)
      }
    }
    if (input.current) input.current.value = ''
  }
  return (
    <div>
      {label && <p className="mb-1.5 t-label" id={id}>{label}</p>}
      <div className="flex flex-wrap gap-2.5" aria-labelledby={label ? id : undefined}>
        <AnimatePresence initial={false} mode="popLayout">
          {ids.map((x) => (
            <motion.div key={x} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring.lively} className="relative">
              <Photo id={x} alt={t('Your photo', 'आपकी फ़ोटो')} className="size-24" />
              <button type="button" aria-label={t('Remove photo', 'फ़ोटो हटाएं')} onClick={() => onChange(ids.filter((y) => y !== x))} className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full bg-ink text-paper shadow-lift before:absolute before:-inset-1.5 before:content-[''] active:scale-90">
                <Trash size={15} weight="bold" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        {Array.from({ length: busy }, (_, i) => (
          <span key={i} className="grid size-24 place-items-center rounded-2xl bg-slab text-ink-3">
            <Spinner size={26} />
          </span>
        ))}
        {ids.length + busy < max && (
          <button type="button" onClick={() => input.current?.click()} className="flex h-24 min-w-24 flex-1 items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slab-2 px-4 text-ink-2 transition-colors hover:bg-slab/50 active:bg-slab">
            {ids.length ? <Images size={26} weight="duotone" aria-hidden /> : <Camera size={28} weight="duotone" aria-hidden />}
            <span className="pt-[0.08em] t-label">{ids.length ? t('Add another', 'एक और') : (prompt ?? t('Take or choose a photo', 'फ़ोटो लें या चुनें'))}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple={max > 1} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files)} />
    </div>
  )
}

/** Drag the line to compare the work before and after. */
export function BeforeAfter({ before, after, className }: { before: string; after: string; className?: string }) {
  const { t } = useWords()
  const [at, setAt] = useState(50)
  const a = useFileUrl(before)
  const b = useFileUrl(after)
  return (
    <div className={cx('relative aspect-[4/3] select-none overflow-hidden rounded-2xl bg-slab', className)}>
      {b.url && <img src={b.url} alt={t('After the work', 'काम के बाद')} className="absolute inset-0 size-full object-cover" draggable={false} />}
      {a.url && <img src={a.url} alt={t('Before the work', 'काम से पहले')} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} draggable={false} />}
      <span className="absolute left-3 top-3 rounded-lg bg-black/60 px-2 py-0.5 text-white t-small">{t('Before', 'पहले')}</span>
      <span className="absolute right-3 top-3 rounded-lg bg-black/60 px-2 py-0.5 text-white t-small">{t('After', 'बाद में')}</span>
      <span className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow-[0_0_8px_rgb(0_0_0/0.5)]" style={{ left: `${at}%` }}>
        <span className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white font-bold text-[#14201a] shadow-lift">⇆</span>
      </span>
      <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={t('Compare before and after', 'पहले और बाद की तुलना')} className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0" />
    </div>
  )
}
