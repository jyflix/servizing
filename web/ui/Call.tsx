import { Phone } from '@phosphor-icons/react'
import { fmtPhone } from '@shared/format'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'

/** Rings someone from the phone's own dialler. Shows nothing when there is no number, or only a masked one. */
export function CallButton({ phone, name, full, className }: { phone: string | null | undefined; name: string; full?: boolean; className?: string }) {
  const { t } = useWords()
  if (!phone || !/^\d{10}$/.test(phone)) return null
  return (
    <a
      href={`tel:+91${phone}`}
      onClick={(e) => e.stopPropagation()}
      aria-label={t(`Call ${name}`, `${name} को फ़ोन करें`)}
      title={fmtPhone(phone)}
      className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-go-soft font-[640] text-go-text transition-transform duration-100 active:scale-95', full ? 'w-full px-5' : 'size-11 shrink-0', className)}
    >
      <Phone size={20} weight="fill" className="shrink-0" aria-hidden />
      {full && <span className="truncate">{t(`Call ${name.split(' ')[0]}`, `${name.split(' ')[0]} को फ़ोन करें`)}</span>}
    </a>
  )
}
