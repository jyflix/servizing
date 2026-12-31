import { Phone } from '@phosphor-icons/react'
import { fmtPhone } from '@shared/format'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'

/** Rings a company. Many of them have a landline or a helpline, which the usual call button does not take. */
export function RingButton({ phone, name, full, className }: { phone: string | null | undefined; name: string; full?: boolean; className?: string }) {
  const { t } = useWords()
  if (!phone || !/^\+?\d{3,14}$/.test(phone)) return null
  const mobile = /^[5-9]\d{9}$/.test(phone)
  return (
    <a
      href={`tel:${mobile ? `+91${phone}` : phone}`}
      onClick={(e) => e.stopPropagation()}
      aria-label={t(`Call ${name}`, `${name} को फ़ोन करें`)}
      title={fmtPhone(phone)}
      className={cx('inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-go-soft font-[640] text-go-text transition-transform duration-100 active:scale-95', full ? 'w-full px-5' : 'size-12 shrink-0', className)}
    >
      <Phone size={21} weight="fill" className="shrink-0" aria-hidden />
      {full && <span className="min-w-0 truncate">{t(`Call ${name}`, `${name} को फ़ोन करें`)}</span>}
      {full && <span className="shrink-0 font-[560] t-label t-num">{fmtPhone(phone)}</span>}
    </a>
  )
}
