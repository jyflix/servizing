import { Copy, ShareNetwork, WhatsappLogo } from '@phosphor-icons/react'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'

/** Where people open the app. A joining link is this with `/join/<token>` after it. */
export const appAddress = (): string => window.location.origin

export function useCopy() {
  const { t } = useWords()
  return async (text: string, said = t('Copied', 'कॉपी हो गया')) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(said, { tone: 'good' })
    } catch {
      toast(t('Press and hold the text to copy it.', 'कॉपी करने के लिए टेक्स्ट को दबाकर रखें।'))
    }
  }
}

export const whatsapp = (phone: string | null | undefined, text: string): string => `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`

/** A message as the other person will read it, and the ways to send it. */
export function SendMessage({ text, phone, copy, onSent }: { text: string; phone?: string | null; copy?: string; onSent?: () => void }) {
  const { t } = useWords()
  const copyText = useCopy()
  const share = async () => {
    try {
      await navigator.share({ text })
      onSent?.()
    } catch {
      /* closed without sharing */
    }
  }
  return (
    <div>
      <p className="ml-6 select-text whitespace-pre-line rounded-2xl rounded-tr-md bg-go-soft px-4 py-3 leading-snug [overflow-wrap:anywhere]">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <a href={whatsapp(phone, text)} target="_blank" rel="noreferrer" onClick={onSent} className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-go px-4 text-[1.0625rem] font-[640] leading-tight text-white enamelled active:translate-y-px">
          <WhatsappLogo size={24} weight="bold" aria-hidden />
          {t('Send on WhatsApp', 'व्हाट्सऐप पर भेजें')}
        </a>
        {typeof navigator.share === 'function' && <Button tone="slab" icon={ShareNetwork} className="flex-1" onClick={() => void share()}>{t('Share', 'शेयर')}</Button>}
        <Button tone="slab" icon={Copy} className="flex-1" onClick={() => void copyText(copy ?? text)}>{copy ? t('Copy the link', 'लिंक कॉपी करें') : t('Copy', 'कॉपी')}</Button>
      </div>
    </div>
  )
}
