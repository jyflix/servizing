import { Phone } from '@phosphor-icons/react'
import { fmtPhone } from '@shared/format'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'

/** Rings someone from the phone's own dialler. Shows nothing when there is no number, or only a masked one. */
export function CallButton({ phone, name, full, className }: { phone: string | null | undefined; name: string; full?: boolean; className?: string }) {
  const { t, lang } = useWords()
  if (!phone || !/^\d{10}$/.test(phone)) return null
  // `Meera`, but `the office` as it is.
  const who = name.startsWith('the ') ? name : name.split(' ')[0]!
  const icon = <Phone size={20} weight="fill" className="shrink-0" aria-hidden />
  const hi = lang === 'hi'
  return (
    <a
      href={`tel:+91${phone}`}
      onClick={(e) => e.stopPropagation()}
      aria-label={t(`Call ${name}`, `${name} को फ़ोन करें`)}
      title={fmtPhone(phone)}
      className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-go-soft font-[640] text-go-text transition-transform duration-100 active:scale-95', full ? 'w-full px-5' : 'size-11 shrink-0', className)}
    >
      {(!full || hi) && icon}
      {/* Where the button is too narrow for both, the name drops to a second line that is not shown, and never ends in dots. */}
      {full && (
        <span className={cx('flex h-[1.5em] min-w-0 flex-wrap justify-center gap-x-[0.28em] overflow-hidden leading-[1.5em]', hi && 'flex-row-reverse')}>
          <span className="flex items-center gap-2 whitespace-nowrap">{!hi && icon}{t('Call', 'फ़ोन करें')}</span>
          <span className="whitespace-nowrap">{t(who, `${who} को`)}</span>
        </span>
      )}
    </a>
  )
}
