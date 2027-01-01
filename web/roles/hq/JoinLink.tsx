import { Copy, ShareNetwork, WhatsappLogo } from '@phosphor-icons/react'
import { brand } from '@shared/brand'
import { fmtDate } from '@shared/time'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'

export interface Seat {
  name: string
  phone: string
  /** Null for somebody who already uses the app: they are told there instead. */
  token: string | null
  expiresAt: Date | null
}
export const joinUrl = (token: string): string => new URL(`/join/${token}`, window.location.origin).href

/** What to do with a joining link, for the admin of a society or, without one, for somebody at head office: send it to them, now, on the app they already read. */
export function JoinLink({ seat, society }: { seat: Seat; society: string | null }) {
  const first = seat.name.split(' ')[0]
  if (!seat.token)
    return (
      <p className="rounded-control bg-enamel-soft p-4 text-enamel-text">
        {first} already uses {brand.name}, so there is no link to send. {society ?? 'Head office'} is waiting in their app, and they have been told.
      </p>
    )
  const url = joinUrl(seat.token)
  const text = society ? `Hello ${first}, you now run ${society} on ${brand.name}. Open this link on your phone to start: ${url}` : `Hello ${first}, this link opens head office on ${brand.name} for you, once: ${url}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast('Link copied', { tone: 'good' })
    } catch {
      toast('Press and hold the link to copy it.')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ text })
    } catch {
      /* closed without sharing */
    }
  }
  return (
    <div>
      <p className="select-all break-all rounded-control bg-slab px-4 py-3 font-[560] leading-snug">{url}</p>
      <p className="mt-2 t-small text-ink-2">Works once{seat.expiresAt && `, until ${fmtDate(seat.expiresAt)}`}. Whoever opens it signs in as {first}, so send it only to them.</p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <a href={`https://wa.me/91${seat.phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="flex min-h-12 flex-1 basis-52 items-center justify-center gap-2 rounded-control bg-go px-4 font-[640] text-white enamelled active:translate-y-px">
          <WhatsappLogo size={22} weight="bold" aria-hidden />
          Send to {first} on WhatsApp
        </a>
        <Button tone="slab" icon={Copy} onClick={() => void copy()}>Copy</Button>
        {typeof navigator.share === 'function' && <Button tone="slab" icon={ShareNetwork} onClick={() => void share()}>Share</Button>}
      </div>
    </div>
  )
}
