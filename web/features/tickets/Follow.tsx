import { Check, HandWaving } from '@phosphor-icons/react'
import { useState } from 'react'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Button, Spinner } from '@/ui/Button'
import { Ticker } from '@/ui/Moments'

/** "Me too." One tap instead of a second complaint about the same lift, and a message when it is fixed. */
export function MeToo({ ticketId, following, followers, big, onDone }: { ticketId: string; following: boolean; followers: number; big?: boolean; onDone?: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const follow = useAct(api.tickets.follow.mutationOptions(), { touch: ['tickets'], feel: 'yes', done: t('You will hear when it is fixed', 'ठीक होने पर आपको खबर मिलेगी'), onDone })
  const leave = useAct(api.tickets.unfollow.mutationOptions(), { touch: ['tickets'], done: t('You will not get updates on this', 'अब इसकी सूचना नहीं मिलेगी') })
  const busy = follow.busy || leave.busy
  // What the server said last stands until the list has caught up with it.
  const [told, setTold] = useState<{ following: boolean; followers: number } | null>(null)
  if (told && told.following === following) setTold(null)
  const said = told?.following ?? following
  const n = told?.followers ?? followers
  const tap = () => void (said ? leave : follow).run({ ticketId }).then((now) => now && setTold(now))
  if (big)
    return (
      <Button size="l" full icon={HandWaving} busy={busy} onClick={tap}>
        {t('Me too', 'मुझे भी')}
      </Button>
    )
  return (
    <button type="button" aria-pressed={said} disabled={busy} onClick={tap} className={cx('flex min-h-14 min-w-[4.25rem] shrink-0 select-none flex-col items-center justify-center rounded-2xl px-2 font-[640] leading-tight transition-[transform,background-color] duration-100 active:scale-95 disabled:opacity-60 t-small', said ? 'bg-enamel text-white' : 'bg-enamel-soft text-enamel-text')}>
      <span className="flex h-5 items-center gap-1 text-base font-[720]">
        {busy ? <Spinner size={16} /> : said ? <Check size={16} weight="bold" aria-hidden /> : <HandWaving size={17} weight="fill" aria-hidden />}
        {n > 0 && <Ticker value={n} />}
      </span>
      <span className="mt-0.5">{said ? t('Following', 'फ़ॉलो') : t('Me too', 'मुझे भी')}</span>
    </button>
  )
}

export const followWords = (n: number, t: (en: string, hi: string) => string): string => (n === 0 ? t('One person has reported this', 'एक व्यक्ति ने बताया है') : n === 1 ? t('One neighbour follows this', 'एक पड़ोसी फ़ॉलो कर रहे हैं') : t(`${n} neighbours follow this`, `${n} पड़ोसी फ़ॉलो कर रहे हैं`))
